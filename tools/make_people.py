#!/usr/bin/env python3
"""People for the bridges (AP-34), from the Microsoft Rocketbox avatar library (MIT licence).

    python3 -I tools/make_people.py ROCKETBOX app/public/people app/src/probe3d/people/files.ts [--size 1024]

ROCKETBOX is a checkout of github.com/microsoft/microsoft-rocketbox that holds the avatars and
animations named below (the whole library has several GB, so fetch single paths:
`git clone --depth 1 --filter=blob:none --no-checkout …`, then `git checkout HEAD -- <paths>`).
Needs Blender as a module (`pip install bpy`, Python 3.13), numpy and Pillow.

All avatars of the library share one skeleton for women and one for men, face included. So one uniform
fits every head and one motion fits every person. This tool writes, with the checksum in the name:

* body-f, body-m    skeleton at rest and the uniform, which the app colours (docs/FORMATE.md)
* head-<key>        head and hair of one person
* moves-f, moves-m  motions, about 15 poses per second
* *.jpg, *.webp     textures: colour, normals with roughness, colour zones of the uniform

The axes are those of three.js: y up, the person looks along +z, metres.
"""
import gzip
import hashlib
import io
import json
import os
import pathlib
import pickle
import struct
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor

import bpy
import numpy as np
from mathutils import Matrix, Vector
from mathutils.bvhtree import BVHTree
from PIL import Image, ImageDraw, ImageFilter

BODIES = {"f": "Professions/Medical_Female_03", "m": "Professions/Medical_Male_02"}
# Invented people; names are up to Jojo. Hair is short or tied back: there is no weight on board.
HEADS = {
    "f1": "Professions/Medical_Female_03",
    "f2": "Professions/Business_Female_01",
    "f3": "Adults/Female_Adult_13",
    "f4": "Adults/Female_Adult_11",
    "m1": "Adults/Male_Adult_05",
    "m2": "Adults/Male_Adult_12",
    "m3": "Adults/Male_Adult_07",
    "m4": "Adults/Male_Adult_10",
    "m5": "Professions/Business_Male_04",
}
MOVES = {
    # name in the app: file; the first part is replaced by f or m
    "rest": "all_animations_max_motextr_static/{}_sit_table_idle_neutral_01",
    "calm": "all_animations_max_motextr_static/{}_sit_table_breathe_01",
    "look": "all_animations_max_motextr_static/{}_sit_table_idle_look_around",
    "think": "all_animations_max_motextr_static/{}_sit_table_gestic_thoughtful",
    "stand": "all_animations_max_motextr_static/{}_idle_neutral_01",
    "walk": "all_animations_max_motextr_xy/{}_walk_neutral_01",
    "run": "all_animations_max_motextr_xy/{}_run_slow_01",
}
# Two steps that go on without a seam; the way they lead is taken out and written down.
LOOPS = ("walk", "run")
STEP = 2  # every second picture of 30 per second
TO_THREE = Matrix.Rotation(-np.pi / 2, 4, "X")


def rigid(m):
    """Without the scale: rotation and place only."""
    t, q, _ = m.decompose()
    r = q.to_matrix().to_4x4()
    r.translation = t
    return r


def load(path):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.wm.fbx_import(filepath=str(path))
    return next(o for o in bpy.data.objects if o.type == "ARMATURE")


def short(name):
    return name.replace("Bip01 ", "")


def skeleton(arm):
    """Names, parents and the resting pose, in the axes of three.js."""
    bones = arm.data.bones
    names = [b.name for b in bones]
    world = {b.name: TO_THREE @ rigid(arm.matrix_world @ b.matrix_local) for b in bones}
    parents = [names.index(b.parent.name) if b.parent else -1 for b in bones]
    return names, parents, world


def parts(names):
    """The mesh, cut by material: name of the part -> arrays with one entry per vertex."""
    out = {}
    for o in [o for o in bpy.data.objects if o.type == "MESH"]:
        mesh = o.data
        mesh.calc_loop_triangles()
        m = TO_THREE @ o.matrix_world
        rot = np.array(m.to_3x3().inverted().transposed())
        place = np.empty(len(mesh.vertices) * 3, np.float32)
        mesh.vertices.foreach_get("co", place)
        place = place.reshape(-1, 3) @ np.array(m.to_3x3()).T + np.array(m.translation)
        normal = np.empty(len(mesh.loops) * 3, np.float32)
        mesh.corner_normals.foreach_get("vector", normal)
        normal = normal.reshape(-1, 3) @ rot.T
        long = np.linalg.norm(normal, axis=1, keepdims=True)
        normal = np.where(long > 1e-6, normal / np.maximum(long, 1e-6), [0, 1, 0]).astype(np.float32)
        uv = np.empty(len(mesh.loops) * 2, np.float32)
        mesh.uv_layers[0].uv.foreach_get("vector", uv)
        uv = uv.reshape(-1, 2)
        groups = [names.index(g.name) for g in o.vertex_groups]
        weights = np.zeros((len(mesh.vertices), len(names)), np.float32)
        for v in mesh.vertices:
            for g in v.groups:
                weights[v.index, groups[g.group]] += g.weight
        for slot, material in enumerate(mesh.materials):
            kind = material.name.split("_", 1)[1] if "_" in material.name else material.name
            tris = [t for t in mesh.loop_triangles if t.material_index == slot]
            if not tris:
                continue
            seen, index, rows = {}, [], []
            for t in tris:
                for loop, vertex in zip(t.loops, t.vertices):
                    key = (vertex, *np.round(uv[loop], 5), *np.round(normal[loop], 2))
                    if key not in seen:
                        seen[key] = len(rows)
                        rows.append((vertex, loop))
                    index.append(seen[key])
            v, l = np.array(rows).T
            part = out.setdefault(kind, [])
            part.append({"place": place[v], "normal": normal[l], "uv": uv[l], "weights": weights[v], "index": np.array(index, np.int64)})
    return {k: merge(v) for k, v in out.items()}


def merge(pieces):
    start, index = 0, []
    for p in pieces:
        index.append(p["index"] + start)
        start += len(p["place"])
    return {k: np.concatenate([p[k] for p in pieces]) for k in ("place", "normal", "uv", "weights")} | {"index": np.concatenate(index)}


def shade(part, others, rays=64, reach=0.35):
    """How open each vertex is, 0..1: rays into the half space above it that hit nothing near."""
    tree = BVHTree.FromPolygons(*soup(others))
    rnd = np.random.default_rng(7)
    way = rnd.normal(size=(rays, 3))
    way /= np.linalg.norm(way, axis=1, keepdims=True)
    out = np.empty(len(part["place"]), np.float32)
    for i, (p, n) in enumerate(zip(part["place"], part["normal"])):
        up = way * np.sign(way @ n)[:, None] + n * 0.35
        up /= np.linalg.norm(up, axis=1, keepdims=True)
        start = Vector(p + n * 0.003)
        light = 0.0
        for w in up:
            hit = tree.ray_cast(start, Vector(w), reach)[3]
            light += 1.0 if hit is None else (hit / reach) ** 1.5
        out[i] = light / rays
    return out


def soup(all_parts):
    places, faces, start = [], [], 0
    for p in all_parts:
        places += [tuple(map(float, v)) for v in p["place"]]
        faces += (p["index"].reshape(-1, 3) + start).tolist()
        start += len(p["place"])
    return places, faces


class Pack:
    """Arrays in one file: length of the header, header as JSON, arrays; packed with gzip."""

    def __init__(self):
        self.head, self.data = {}, b""

    def add(self, array):
        self.data += b"\0" * (-len(self.data) % 4)
        at = {"type": array.dtype.name, "at": len(self.data), "n": int(array.size)}
        self.data += array.astype(array.dtype.newbyteorder("<")).tobytes()
        return at

    def mesh(self, part, ao):
        low, high = part["place"].min(0), part["place"].max(0)
        order = np.argsort(-part["weights"], axis=1)[:, :4]
        w = np.take_along_axis(part["weights"], order, 1)
        w = w / w.sum(1, keepdims=True)
        w8 = np.floor(w * 255 + 0.5).astype(np.int64)
        w8[:, 0] += 255 - w8.sum(1)
        assert len(part["place"]) < 65536
        return {
            "low": low.round(5).tolist(), "size": (high - low).round(5).tolist(),
            "place": self.add(((part["place"] - low) / (high - low) * 65535).round().astype(np.uint16).ravel()),
            "normal": self.add((part["normal"] * 127).round().astype(np.int8).ravel()),
            "uv": self.add((np.clip(part["uv"], 0, 1) * 65535).round().astype(np.uint16).ravel()),
            "bones": self.add(order.astype(np.uint8).ravel()), "weights": self.add(w8.astype(np.uint8).ravel()),
            "ao": self.add((ao * 255).round().astype(np.uint8)), "index": self.add(part["index"].astype(np.uint16)),
        }

    def bytes(self):
        head = json.dumps(self.head, separators=(",", ":")).encode()
        head += b" " * (-(len(head) + 4) % 4)
        return gzip.compress(struct.pack("<I", len(head)) + head + self.data, 9, mtime=0)


# --- textures ---------------------------------------------------------------------------------

def picture(folder, end):
    found = sorted(p for p in folder.glob("*.tga") if end in p.stem)
    if not found:
        raise SystemExit(f"no texture *{end}* in {folder}")
    return Image.open(found[0])


def linear(a):
    a = np.asarray(a, np.float32) / 255
    return np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)


def display(a):
    a = np.clip(a, 0, 1)
    return (np.where(a <= 0.0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - 0.055) * 255 + 0.5).astype(np.uint8)


def blurred(mask, r):
    return np.asarray(Image.fromarray((np.clip(mask, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32) / 255


def fill(a, hole, rounds=60):
    """Closes a hole in a picture from its rim inwards."""
    a = a.copy()
    open_ = hole.copy()
    a[open_] = 0
    known = (~open_).astype(np.float32)
    im, k = a * known, known.copy()
    for r in (2, 4, 8, 16, 32, 64):
        im2 = np.asarray(Image.fromarray(im.astype(np.float32)).resize((a.shape[1] // r, a.shape[0] // r), Image.BOX).resize(a.shape[::-1], Image.BILINEAR))
        k2 = np.asarray(Image.fromarray(k).resize((a.shape[1] // r, a.shape[0] // r), Image.BOX).resize(a.shape[::-1], Image.BILINEAR))
        now = open_ & (k2 > 0.02)
        a[now] = im2[now] / k2[now]
        open_ &= ~now
    return a


def padded(im, part, shrink=2):
    """The picture with every piece of the surface running on over its edge. Otherwise bright or black
    seams show as soon as the picture is drawn small."""
    n = im.width
    mask = Image.new("L", (n, n))
    d = ImageDraw.Draw(mask)
    uv = part["uv"][part["index"]].reshape(-1, 6)
    for x0, y0, x1, y1, x2, y2 in np.column_stack([uv[:, 0], 1 - uv[:, 1], uv[:, 2], 1 - uv[:, 3], uv[:, 4], 1 - uv[:, 5]]) * n:
        d.polygon([(x0, y0), (x1, y1), (x2, y2)], fill=255)
    inside = np.asarray(mask.filter(ImageFilter.MinFilter(2 * shrink + 1))) > 127
    a = np.asarray(im.convert("RGB"), np.float32)
    out = np.dstack([fill(a[..., i], ~inside) for i in range(3)])
    return Image.fromarray(out.clip(0, 255).astype(np.uint8))


def emblem(size):
    """The badge of the crew: an orbit around a planet, own drawing, as if embroidered."""
    s = size * 4
    im = Image.new("RGBA", (s, s))
    d = ImageDraw.Draw(im)
    d.ellipse([s * 0.02, s * 0.02, s * 0.98, s * 0.98], fill=(12, 15, 21, 255), outline=(92, 98, 106, 255), width=s // 26)
    d.ellipse([s * 0.33, s * 0.35, s * 0.67, s * 0.69], fill=(58, 104, 140, 255))
    d.chord([s * 0.33, s * 0.35, s * 0.67, s * 0.69], 20, 200, fill=(30, 56, 82, 255))
    ring = Image.new("RGBA", (s, s))
    ImageDraw.Draw(ring).ellipse([s * 0.13, s * 0.38, s * 0.87, s * 0.66], outline=(176, 122, 58, 255), width=s // 24)
    im.alpha_composite(ring.rotate(24, Image.BICUBIC))
    ImageDraw.Draw(im).ellipse([s * 0.71, s * 0.26, s * 0.8, s * 0.35], fill=(196, 196, 190, 255))
    im = im.resize((size, size), Image.LANCZOS)
    a = np.asarray(im, np.float32).copy()
    y, x = np.mgrid[0:size, 0:size]
    a[..., :3] *= (0.86 + 0.14 * np.sin((x + y) * 1.9))[..., None] * np.random.default_rng(5).normal(1, 0.06, (size, size, 1))
    return Image.fromarray(a.clip(0, 255).astype(np.uint8))


def grown(mask, r):
    """The mask, `r` texels wider on all sides."""
    return np.asarray(Image.fromarray(mask.astype(np.uint8) * 255).filter(ImageFilter.MaxFilter(2 * r + 1))) > 127


def uniform(folder, body, size):
    """The jacket without its first owner. Colour: where the app paints, only light and dark of the folds,
    half grey on average. Zones: red cloth, green colour of the duty (shoulders and a band on the sleeve),
    blue skin. Then the relief, and the mean colour of the hands."""
    colour = padded(picture(folder, "body_color"), body)
    n = colour.width
    rgb = linear(colour)
    hsv = np.asarray(colour.convert("HSV"), np.float32) / 255
    h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    y, x = np.mgrid[0:n, 0:n] / n
    hands = (y > 0.8) & ((x < 0.256) | (x > 0.744))
    skin = hands & (rgb[..., 0] > rgb[..., 2] * 1.15) & (v > 0.28)
    stripe = (s < 0.25) & (v > 0.52) & (y < 0.8)
    cloth = (h > 0.55) & (h < 0.72) & (s > 0.35) & (v > 0.12) & ~hands
    yoke = (x > 0.375) & (x < 0.625) & (y > 0.335) & (y < 0.49) & (v < 0.3) & ~cloth
    light = rgb.max(-1)
    # What stood on the back, and the badges on chest and arm
    back = (x > 0.385) & (x < 0.605) & (y > 0.274) & (y < 0.342)
    badges = [(0.575, 0.515, 0.032), (0.853, 0.541, 0.036)]
    hole = grown(back & ((s < 0.5) | (v < 0.3)), 5)
    for cx, cy, r in badges:
        hole |= ((x - cx) / 0.027) ** 2 + ((y - cy) / 0.034) ** 2 < 1
    stripe &= ~hole
    cloth = (cloth | hole) & ~stripe & ~yoke
    # Only the band on the sleeves keeps a colour of its own; the others are darker cloth.
    sleeve = ((x < 0.31) | (x > 0.69)) & (y > 0.44) & (y < 0.68)
    band = stripe & sleeve
    # Light and dark of the folds, about 1 on average, separately for each material
    folds = np.ones((n, n), np.float32)
    c = cloth & ~hole
    for where, by, power in ((c, light, 1), (stripe & ~band, rgb[..., 1], 0.66), (band, rgb[..., 1], 0.9), (yoke, light, 0.42)):
        folds[where] = np.clip(by[where] / np.median(by[where]), 0, 2) * power
    grain = np.random.default_rng(3).normal(1, 0.05, (n, n)).astype(np.float32)
    folds[hole] = (fill(np.where(c, folds, 0).astype(np.float32), ~c) * grain)[hole]
    paint = cloth | stripe | yoke
    im = Image.fromarray(display(np.where(paint[..., None], folds[..., None] * 0.5, rgb)))
    patch = np.zeros((n, n), bool)
    for cx, cy, r in badges:
        e = emblem(int(r * 2 * n))
        im.paste(e, (int((cx - r) * n), int((cy - r) * n)), e)
        patch |= (x - cx) ** 2 + (y - cy) ** 2 < r * r
    # The zones reach a little over their edges, where the picture is dark: no pale rims.
    duty = (band | yoke) & ~patch
    zones = np.stack([grown(cloth | (stripe & ~band), 7) & ~patch & ~skin, grown(duty, 3) & ~patch, grown(skin, 7)], -1)
    zones[..., 0] &= ~zones[..., 1]
    zone = Image.fromarray((zones * 255).astype(np.uint8)).resize((size // 2, size // 2), Image.BOX)
    spec = np.asarray(picture(folder, "body_specular").convert("L").resize((n, n)), np.float32) / 255
    rough = np.where(skin, 0.62 - 0.5 * spec, np.where(paint | patch, 0.92 - 0.25 * spec, 0.8 - 0.6 * spec))
    rough[band] = 0.55
    bumps = np.asarray(picture(folder, "body_normal").convert("RGB"), np.float32).copy()
    flat = np.dstack([fill(bumps[..., i], hole) for i in range(3)])
    bumps[hole] = flat[hole]
    # Stitched rims of the badges
    for cx, cy, r in badges:
        dx, dy = (x - cx) / r, (y - cy) / r
        d = np.hypot(dx, dy)
        rim = np.exp(-((d - 1) / 0.05) ** 2) * 60
        bumps[..., 0] += rim * dx / np.maximum(d, 1e-6)
        bumps[..., 1] -= rim * dy / np.maximum(d, 1e-6)
    normal = Image.fromarray(bumps.clip(0, 255).astype(np.uint8))
    return im.resize((size, size), Image.LANCZOS), zone, relief(normal, rough, size), rgb[skin].mean(0)


def relief(normal, rough, size):
    """Normals in red and green, roughness in blue."""
    a = np.asarray(normal.convert("RGB").resize((size, size), Image.LANCZOS))
    r = Image.fromarray((np.clip(rough, 0.04, 1) * 255).astype(np.uint8)).resize((size, size), Image.LANCZOS)
    return Image.fromarray(np.dstack([a[..., 0], a[..., 1], np.asarray(r)]))


def face(folder, head, size):
    colour = picture(folder, "head_color").convert("RGB")
    n = colour.width
    if folder.parent.name == "Medical_Female_03":  # a golden pin and a green tie in her hair look like faults
        hsv = np.asarray(colour.convert("HSV"), np.float32) / 255
        y, x = np.mgrid[0:n, 0:n] / n
        pin = (x > 0.655) & (x < 0.692) & (y > 0.03) & (y < 0.128) & (hsv[..., 2] > 0.36)
        tie = (y > 0.7) & (hsv[..., 0] > 0.36) & (hsv[..., 0] < 0.56) & (hsv[..., 1] > 0.3)
        a = np.asarray(colour, np.float32).copy()
        a[grown(pin, 3)] = 26
        a[tie] = a[tie].mean(-1, keepdims=True) * 0.25
        colour = Image.fromarray(a.astype(np.uint8))
    colour = padded(colour, head)
    y, x = np.mgrid[0:n, 0:n] / n
    spec = np.asarray(picture(folder, "head_specular").convert("L").resize((n, n)), np.float32) / 255
    rough = np.clip(0.66 - 0.55 * spec, 0.3, 0.8)
    eye = (x - 0.26) ** 2 + (y - 0.93) ** 2 < 0.06 ** 2
    rough[eye] = 0.07
    rgb = linear(colour)
    cheek = rgb[(abs(x - 0.5) > 0.09) & (abs(x - 0.5) < 0.17) & (y > 0.36) & (y < 0.44)].mean(0)
    return colour.resize((size, size), Image.LANCZOS), relief(picture(folder, "head_normal"), rough, size), cheek


def strands(im, size):
    """Hair: the colour runs on where the strands end, so that they get no dark rims."""
    im = im.convert("RGBA").resize((size, size), Image.LANCZOS)
    a = np.asarray(im, np.float32)
    hole = a[..., 3] < 100
    rgb = np.dstack([fill(a[..., i], hole) for i in range(3)])
    return Image.fromarray(np.dstack([rgb, a[..., 3]]).clip(0, 255).astype(np.uint8))


def rounded(part, head):
    """Hair is made of flat cards that lie criss-cross. Lit as a round whole it looks like hair."""
    top = head["place"][:, 1].max()
    centre = np.array([0, top - 0.115, head["place"][head["place"][:, 1] > top - 0.2][:, 2].mean()])
    out = part["place"] - centre
    out /= np.linalg.norm(out, axis=1, keepdims=True)
    n = part["normal"] * np.where((part["normal"] * out).sum(1, keepdims=True) < 0, -1, 1)
    n = 0.4 * n + 0.6 * out
    return part | {"normal": (n / np.linalg.norm(n, axis=1, keepdims=True)).astype(np.float32)}


# --- motions ------------------------------------------------------------------------------------

def motion(path, names, parents, rest, loop):
    """Turns of all bones against their parents, and the shifts of those that move (hips and face). With
    `loop` the last picture is the first one again, further on."""
    arm = load(path)
    first, last = map(int, bpy.data.actions[0].frame_range)
    turns, shifts = [], []
    bones = [arm.pose.bones[n] for n in names]
    count = round((last - first) / STEP) if loop else (last - first) // STEP + 1
    step = (last - first) / count if loop else STEP
    for i in range(count + loop):
        whole, share = divmod(first + i * step, 1)
        bpy.context.scene.frame_set(int(whole), subframe=share)
        world = [TO_THREE @ rigid(arm.matrix_world @ b.matrix) for b in bones]
        local = [world[p].inverted() @ w if p >= 0 else w for w, p in zip(world, parents)]
        turns.append([[q.x, q.y, q.z, q.w] for q in (m.to_quaternion() for m in local)])
        shifts.append([list(m.translation) for m in local])
    q, t = np.array(turns, np.float32), np.array(shifts, np.float32)
    stride = 0.0
    if loop:
        assert np.abs((q[-1] * q[0]).sum(-1)).min() > 0.995, f"{path.name} does not go round"
        stride = float(t[-1, 0, 2] - t[0, 0, 2])
        q, t = q[:-1], t[:-1]
        t[:, 0, 2] -= stride * np.arange(count, dtype=np.float32) / count
    for i in range(1, len(q)):  # the short way round, so that neighbours are alike
        q[i] *= np.where((q[i] * q[i - 1]).sum(-1, keepdims=True) < 0, -1, 1)
    base = np.array([list((rest[names[p]].inverted() @ rest[n]).translation if p >= 0 else rest[n].translation)
                     for n, p in zip(names, parents)], np.float32)
    still = np.abs(t - base).max((0, 2)) < 2e-4
    return q, t, base, still, 30 / step, stride


def add_motion(pack, q, t, base, still, rate, stride):
    turning = np.ptp(q, 0).max(-1) > 2e-4
    q16 = (q * 32767).round().astype(np.int16)
    move = np.flatnonzero(~still)
    t16 = ((t - base)[:, move] * 1e4).round().clip(-32767, 32767).astype(np.int16)  # steps of 0.1 mm
    # Differences from pose to pose pack much better.
    delta = lambda a: np.concatenate([a[:1], np.diff(a.astype(np.int32), axis=0).astype(np.int16)])
    turn = np.flatnonzero(turning)
    fixed = np.flatnonzero(~turning)
    return {"poses": len(q), "rate": round(rate, 4), **({"stride": round(stride, 4)} if stride else {}), "turn": turn.tolist(), "fixed": fixed.tolist(), "move": move.tolist(),
            "turns": pack.add(delta(q16[:, turn]).ravel()), "still": pack.add(q16[0, fixed].ravel()),
            "shifts": pack.add(delta(t16).ravel())}


def body_job(src, sex, size):
    folder = src / "Assets/Avatars" / BODIES[sex]
    names, parents, rest = skeleton(load(avatar(folder)))
    cut = parts(names)
    local = [rest[names[p]].inverted() @ rest[n] if p >= 0 else rest[n] for n, p in zip(names, parents)]
    pack = Pack()
    pack.head = {
        "names": [short(n) for n in names], "parents": parents,
        "at": [round(float(x), 5) for m in local for x in m.translation],
        "turn": [round(float(x), 6) for m in local for x in (lambda q: (q.x, q.y, q.z, q.w))(m.to_quaternion())],
    }
    pack.head["body"] = pack.mesh(cut["body"], shade(cut["body"], [cut["body"], cut["head"]]))
    colour, zone, normal, hands = uniform(folder / "Textures", cut["body"], size)
    return {
        f"body-{sex}": pack.bytes(), f"body-{sex}-colour.webp": packed(colour, "WEBP", quality=82, method=6),
        f"body-{sex}-zones.jpg": packed(zone, "JPEG", quality=82, optimize=True, subsampling=0),
        f"body-{sex}-relief.jpg": packed(normal, "JPEG", quality=84, optimize=True, subsampling=0),
    }, [float(x) for x in hands]


def move_job(src, sex, key):
    folder = src / "Assets/Avatars" / BODIES[sex]
    names, parents, rest = skeleton(load(avatar(folder)))
    return motion(src / "Assets/Animations" / f"{MOVES[key].format(sex)}.max.fbx", names, parents, rest, key in LOOPS)


def head_job(src, key, path, size):
    names, _, rest = skeleton(load(avatar(src / "Assets/Avatars" / BODIES[key[0]])))
    wear = parts(names)["body"]
    folder = src / "Assets/Avatars" / path
    mine, _, own = skeleton(load(avatar(folder)))
    far = max((own[n].translation - rest[n].translation).length for n in names)
    assert mine == names and far < 0.002, f"{key}: another skeleton, {far * 1000:.1f} mm"
    cut = parts(names)
    pack = Pack()
    pack.head["head"] = pack.mesh(cut["head"], shade(cut["head"], [wear, cut["head"]]))
    colour, normal, cheek = face(folder / "Textures", cut["head"], size)
    out = {
        f"head-{key}-colour.webp": packed(colour, "WEBP", quality=86, method=6),
        f"head-{key}-relief.jpg": packed(normal.resize((size // 2, size // 2), Image.LANCZOS), "JPEG", quality=84, optimize=True, subsampling=0),
    }
    if "opacity" in cut:
        hair = rounded(cut["opacity"], cut["head"])
        pack.head["hair"] = pack.mesh(hair, shade(hair, [wear, cut["head"]]))
        out[f"head-{key}-hair.webp"] = packed(strands(picture(folder / "Textures", "opacity_color"), size // 2), "WEBP", quality=80, method=6)
    out[f"head-{key}"] = pack.bytes()
    return out, [float(x) for x in cheek]


def avatar(folder):
    return folder / "Export" / f"{folder.name}.fbx"


def packed(im, kind, **how):
    b = io.BytesIO()
    im.save(b, kind, **how)
    return b.getvalue()


def elsewhere(name, *what):
    """Runs one of the jobs above in a process of its own."""
    with tempfile.TemporaryDirectory() as d:
        ask, answer = pathlib.Path(d) / "ask", pathlib.Path(d) / "answer"
        ask.write_bytes(pickle.dumps((name, what)))
        done = subprocess.run([sys.executable, "-I", __file__, "--job", ask, answer], capture_output=True, text=True)
        if done.returncode or not answer.exists():
            raise SystemExit(f"{name} {what[1:]}\n{done.stdout[-2000:]}\n{done.stderr[-4000:]}")
        return pickle.loads(answer.read_bytes())


def main():
    args = sys.argv[1:]
    if args[0] == "--job":
        name, what = pickle.loads(pathlib.Path(args[1]).read_bytes())
        pathlib.Path(args[2]).write_bytes(pickle.dumps(globals()[name](*what)))
        return
    option = lambda k, or_: args[args.index(k) + 1] if k in args else or_
    src, out, table = pathlib.Path(args[0]), pathlib.Path(args[1]), pathlib.Path(args[2])
    size = int(option("--size", "1024"))
    # Other people to choose from: --heads f5=Adults/Female_Adult_11,m5=…
    heads = dict(h.split("=") for h in option("--heads", "").split(",") if h) or HEADS
    out.mkdir(parents=True, exist_ok=True)
    # Blender knows only one scene per process, so every piece of work gets a process of its own.
    with ThreadPoolExecutor(os.cpu_count()) as pool:
        bodies = {s: pool.submit(elsewhere, "body_job", src, s, size) for s in BODIES}
        faces = {k: pool.submit(elsewhere, "head_job", src, k, p, size) for k, p in heads.items()}
        moves = {(s, k): pool.submit(elsewhere, "move_job", src, s, k) for s in BODIES for k in MOVES}
        made, hands, cheeks = {}, {}, {}
        for sex, job in bodies.items():
            files, hands[sex] = job.result()
            made |= files
        for key, job in faces.items():
            files, cheeks[key] = job.result()
            made |= files
        for sex in BODIES:
            pack = Pack()
            pack.head["moves"] = {k: add_motion(pack, *moves[sex, k].result()) for k in MOVES}
            made[f"moves-{sex}"] = pack.bytes()

    files = {}
    for key, data in sorted(made.items()):
        stem, _, end = key.partition(".")
        files[key] = f"{stem}.{hashlib.sha256(data).hexdigest()[:10]}.{end or 'bin'}"
        (out / files[key]).write_bytes(data)
        print(f"{files[key]:40} {len(data) / 1024:7.0f} kB")
    print(f"{'together':40} {sum(map(len, made.values())) / 1024:7.0f} kB")
    for old in set(out.iterdir()) - {out / f for f in files.values()} - {table}:
        if old.suffix in (".bin", ".webp", ".jpg"):
            old.unlink()
    skin = {k: [round(c / h, 3) for c, h in zip(cheek, hands[k[0]])] for k, cheek in cheeks.items()}
    table.write_text("\n".join([
        "// Written by tools/make_people.py: the files with their checksums, and how the hands of the uniform",
        "// have to be tinted to go with each face.",
        "export const FILES: Record<string, string> = " + json.dumps(files, indent=2) + ";", "",
        "export const SKIN: Record<string, readonly [number, number, number]> = " + json.dumps(skin) + ";", ""]))


if __name__ == "__main__":
    main()
