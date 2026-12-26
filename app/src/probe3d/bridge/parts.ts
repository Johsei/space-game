// What the bridges are furnished with (AP-33): windows, consoles, seats, crew, walls. Real sizes in
// metres. A room looks along -z, up is y, starboard x; the floor under the player's seat is y = 0.
import type { Seat } from "../inside/walkers";
import * as THREE from "three/webgpu";

import { type CabinMat, glassMaterial, upholstery } from "../cabin";
import { Kit, type V3 } from "../kit";
import type { PersonKey } from "../people/person";
import { NEARER } from "../people/places";
import type { Duty, Post } from "./crew";
import type { ScreenKey } from "./paint";

export type Room3 = Kit<CabinMat>;
export type Mats = Record<CabinMat, THREE.MeshStandardMaterial>;

/** A screen: what it shows, its size, where its middle is and what it looks at. */
export interface ScreenAt {
  shows: ScreenKey;
  w: number;
  h: number;
  at: V3;
  to: V3;
  /** Only light on a clear pane: one sees through it what is behind. */
  clear?: boolean;
}

/** Seen through one's own eyes: where they are, how far down one looks and the angle of the view,
 *  degrees. The buttons cover the lower third of a phone, so in every room there stand above them, from
 *  top to bottom: the view ahead, the hologram (about 8° down), the main display (about 25° down). */
export interface EyeView {
  eye: V3;
  pitch: number;
  fov: number;
}

export interface Room {
  /** Of the seat of the player. */
  belts: THREE.Group;
  /** Its origin in the plan of the ship (sim::inside): along the nose and up, m. */
  origin: { x: number; y: number };
  /** The player's own place. */
  seat: Seat;
  group: THREE.Group;
  glass: THREE.Mesh;
  screens: ScreenAt[];
  crew: Post[];
  /** What the crew looks at besides its displays. */
  sights: THREE.Vector3[];
  tall: EyeView;
  wide: EyeView;
  /** Middle of the hologram, how wide it is and how high its projector stands, m. */
  holo: { at: THREE.Vector3; size: number; foot: number };
  lamps: { color: string; power: number; reach: number; at: V3 }[];
  /** How bright it is where no lamp reaches. */
  ambient: number;
  /** Half the width of what the Sun can throw shadows in, m. */
  half: number;
  /** Something that follows the thrust, 0..1. */
  lever?: (x: number) => void;
}

const at3 = (v: THREE.Vector3): V3 => [v.x, v.y, v.z];

/** Builds something mounted at `at` that faces `to`: x to its right as one looks at it, z out of it. */
export function facing(k: Room3, at: V3, to: V3, build: () => void): void {
  const z = new THREE.Vector3(...to).sub(new THREE.Vector3(...at)).normalize();
  const x = new THREE.Vector3(0, 1, 0).cross(z).normalize();
  k.frame(at, at3(x), at3(z), build);
}

/** Frame and back of a screen; the picture itself is a mesh of its own. */
export function monitor(k: Room3, s: ScreenAt, screens: ScreenAt[], trim: CabinMat = "cyan", deep = 0.05): void {
  screens.push(s);
  facing(k, s.at, s.to, () => {
    const e = Math.min(0.03, s.h * 0.06);
    if (s.clear) {
      k.box("steel", s.w + 0.03, 0.014, 0.016, [0, -s.h / 2 - 0.008, 0], [0, 0, 0], 0.004);
      k.box(trim, s.w, 0.003, 0.004, [0, -s.h / 2 - 0.0005, 0.007]);
      for (const x of [1, -1]) k.box("steel", 0.006, s.h + 0.01, 0.01, [x * (s.w / 2 + 0.004), 0, 0]);
      return;
    }
    k.box("black", s.w + 2 * e, s.h + 2 * e, deep, [0, 0, -deep / 2 - 0.004], [0, 0, 0], Math.min(0.012, e / 2));
    for (const y of [1, -1]) k.box("black", s.w + 2 * e, e, 0.02, [0, y * (s.h / 2 + e / 2), 0.004], [0, 0, 0], e / 4);
    for (const x of [1, -1]) k.box("black", e, s.h, 0.02, [x * (s.w / 2 + e / 2), 0, 0.004], [0, 0, 0], e / 4);
    k.box(trim, s.w * 0.5, 0.004, 0.004, [0, -s.h / 2 - e, 0.006]);
    for (const x of [1, -1]) for (const y of [1, -1]) k.tube("steel", e * 0.2, e * 0.2, 0.006, [x * (s.w / 2 + e / 2), y * (s.h / 2 + e / 2), 0.014], [Math.PI / 2, 0, 0], 6);
  });
}

const LIT: CabinMat[] = ["cyan", "cyan", "green", "amber", "white"];

/** Rows of buttons on a plate `w` × `h`, lying in the plane of the present frame. */
export function keys(k: Room3, rnd: () => number, w: number, h: number, size = 0.022): void {
  k.box("black", w, h, 0.01, [0, 0, 0.002], [0, 0, 0], 0.004);
  const [nx, ny] = [Math.floor((w - 0.01) / (size * 1.35)), Math.floor((h - 0.01) / (size * 1.35))];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < nx; i++) {
      if (rnd() < 0.12) continue;
      const lit = rnd() < 0.2;
      k.box(lit ? LIT[Math.floor(rnd() * 5)] : rnd() < 0.3 ? "pale" : "panel", size, size * 0.75, 0.01,
        [(i - (nx - 1) / 2) * size * 1.35, (j - (ny - 1) / 2) * size * 1.35, 0.01]);
    }
  }
}

/** A chair on a column; `at` on the floor, looks along -z. The rest for the neck is slim, so that one
 *  sees from behind who sits there. */
export function chair(k: Room3, at: V3, yaw: number, stripe: CabinMat = "orange"): void {
  k.within(at, [0, yaw, 0], () => {
    k.lathe("steel", [[0.05, 0.02], [0.05, 0.3], [0.075, 0.38]], [0, 0, 0], [0, 0, 0], 20);
    k.lathe("black", [[0.27, 0], [0.26, 0.025], [0.1, 0.05], [0.05, 0.07]], [0, 0, 0], [0, 0, 0], 28);
    upholstery(k, [0, 0.01, 0], 1.0);
    k.within([0, 0.76, 0.322], [-0.12, 0, 0], () => {
      k.box(stripe, 0.05, 0.36, 0.008, [0, 0, 0], [0, 0, 0], 0.003);
      for (const s of [1, -1]) k.box("steel", 0.022, 0.42, 0.016, [s * 0.17, 0, 0], [0, 0, 0], 0.005);
    });
    for (const s of [1, -1]) {
      k.rod("steel", [s * 0.07, 0.94, 0.325], [s * 0.07, 1.14, 0.3], 0.008, 8);
      k.box("leather", 0.07, 0.045, 0.3, [s * 0.32, 0.66, 0.02], [0, 0, 0], 0.02);
      k.pipe("steel", [[s * 0.32, 0.64, 0.1], [s * 0.32, 0.5, 0.13], [s * 0.22, 0.41, 0.12]], 0.014, 8);
    }
    k.box("leather", 0.25, 0.09, 0.055, [0, 1.155, 0.275], [-0.12, 0, 0], 0.026);
  });
}

/** A place for one of the crew: chair, desk and who sits there. */
export function post(k: Room3, rnd: () => number, room: { screens: ScreenAt[]; crew: Post[] }, person: PersonKey, duty: Duty, at: V3, yaw: number, w: number, shows: readonly ScreenKey[], trim: CabinMat = "cyan", clear = false): void {
  const nearer = NEARER[person[0] as "f" | "m"];
  const seat: V3 = [at[0] - Math.sin(yaw) * nearer, at[1], at[2] - Math.cos(yaw) * nearer];
  chair(k, seat, yaw, trim === "amber" ? "orange" : "pale");
  belts(k, seat, yaw);
  room.crew.push({ person, duty, at: seat, yaw, displays: desk(k, rnd, room.screens, at, yaw, w, shows, trim, clear) });
}

/** A console: desk with keys, `n` screens leaning towards the seat, side lights. Whoever sits in front of
 *  it at `at` looks along -z; the desk begins 0.42 m ahead. With `clear` panes nothing stands in the
 *  way of those behind. Returns where its screens are. */
export function desk(k: Room3, rnd: () => number, screens: ScreenAt[], at: V3, yaw: number, w: number, shows: readonly ScreenKey[], trim: CabinMat = "cyan", clear = false): V3[] {
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
  const out = (x: number, y: number, z: number): V3 => at3(new THREE.Vector3(x, y, z).applyQuaternion(turn).add(new THREE.Vector3(...at)));
  k.within(at, [0, yaw, 0], () => {
    // Foot, shelf, hood
    k.box("panel", w, 0.62, 0.3, [0, 0.31, -0.78], [0, 0, 0], 0.03);
    k.box("black", w * 0.94, 0.06, 0.28, [0, 0.04, -0.62], [0, 0, 0], 0.02);
    k.box("panel", w, 0.05, 0.46, [0, 0.7, -0.62], [0.09, 0, 0], 0.018);
    k.box("black", w * 1.01, 0.03, 0.03, [0, 0.698, -0.39], [0, 0, 0], 0.012);
    k.box(trim, w * 0.96, 0.006, 0.006, [0, 0.673, -0.385]);
    if (clear) {
      k.box("black", w * 0.98, 0.04, 0.1, [0, 0.745, -0.86], [0, 0, 0], 0.015);
      k.box(trim, w * 0.9, 0.005, 0.005, [0, 0.767, -0.812]);
    } else {
      k.box("panel", w, 0.42, 0.1, [0, 0.89, -0.93], [-0.24, 0, 0], 0.03);
      k.box("black", w * 1.02, 0.035, 0.2, [0, 1.115, -0.93], [0.06, 0, 0], 0.014);
    }
    for (const s of [1, -1]) {
      k.box("panel", 0.035, 0.78, 0.56, [s * (w / 2 + 0.012), 0.48, -0.72], [0, 0, 0], 0.012);
      k.box("strip", 0.005, 0.5, 0.006, [s * (w / 2 + 0.032), 0.46, -0.5]);
    }
    const n = Math.max(2, Math.round(w / 0.32));
    for (let i = 0; i < n; i++) {
      k.within([((i + 0.5) / n - 0.5) * (w - 0.06), 0.728, -0.6], [-Math.PI / 2 + 0.09, 0, 0], () => keys(k, rnd, (w - 0.06) / n - 0.03, 0.2));
    }
    // Vents at the back, where others look at it
    for (let i = 0; i < 5; i++) k.box("black", w * 0.7, 0.012, 0.01, [0, 0.24 + i * 0.045, -0.935]);
  });
  const sw = (w - 0.1) / shows.length - 0.04;
  const sh = Math.min(0.34, sw * 0.667);
  return shows.map((key, i) => {
    const x = ((i + 0.5) / shows.length - 0.5) * (w - 0.06);
    const middle = out(x, clear ? 0.775 + sh / 2 : 0.915, -0.865);
    monitor(k, { shows: key, w: Math.min(sw, sh * 1.5), h: sh, at: middle, to: out(x, 1.16, 0.1), clear }, screens, trim, 0.03);
    return middle;
  });
}

/** Window band through corners along the sill and along the head: glass, armoured struts between the
 *  panes, bars across at the shares `bars` of the height. */
export function windows(k: Room3, sill: readonly V3[], head: readonly V3[], thick: number, bars: readonly number[], strip: CabinMat = "strip"): THREE.Mesh {
  const [lo, hi] = [sill, head].map((c) => c.map((p) => new THREE.Vector3(...p)));
  const eye = new THREE.Vector3(0, 1.4, 0);
  const inward = (p: THREE.Vector3) => eye.clone().sub(p).setY(0).normalize();
  const beam = (a: THREE.Vector3, b: THREE.Vector3, w: number, d: number, light: boolean) => {
    const y = b.clone().sub(a);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const z = inward(mid);
    z.addScaledVector(y, -z.dot(y) / y.lengthSq()).normalize();
    const x = y.clone().normalize().cross(z);
    k.frame(at3(mid), at3(x), at3(z), () => {
      const long = y.length();
      k.box("panel", w, long, d, [0, 0, 0], [0, 0, 0], w * 0.18);
      k.box("black", w * 1.35, long, d * 0.4, [0, 0, -d * 0.3]);
      k.box("black", w * 0.5, long * 0.96, 0.012, [0, 0, d / 2]);
      const n = Math.max(2, Math.round(long / 0.32));
      for (let i = 0; i < n; i++) for (const s of [1, -1]) k.tube("steel", w * 0.07, w * 0.07, 0.012, [s * w * 0.36, ((i + 0.5) / n - 0.5) * long, d / 2 + 0.003], [Math.PI / 2, 0, 0], 6);
      if (light) for (const s of [1, -1]) k.box(strip, 0.006, long * 0.9, 0.006, [s * (w / 2 + 0.004), 0, d * 0.36]);
    });
  };
  for (let i = 0; i < lo.length; i++) beam(lo[i], hi[i], thick, thick * 1.5, i > 0 && i < lo.length - 1);
  const pos: number[] = [];
  const uv: number[] = [];
  for (let i = 0; i + 1 < lo.length; i++) {
    beam(lo[i], lo[i + 1], thick * 1.2, thick * 1.5, false);
    beam(hi[i], hi[i + 1], thick * 1.2, thick * 1.5, false);
    for (const t of bars) beam(lo[i].clone().lerp(hi[i], t), lo[i + 1].clone().lerp(hi[i + 1], t), thick * 0.55, thick, false);
    for (const [p, u, v] of [[lo[i], 0, 0], [lo[i + 1], 1, 0], [hi[i + 1], 1, 1], [lo[i], 0, 0], [hi[i + 1], 1, 1], [hi[i], 0, 1]] as const) {
      pos.push(p.x, p.y, p.z);
      uv.push(u + i, v);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const glass = new THREE.Mesh(g, glassMaterial());
  glass.renderOrder = 5;
  return glass;
}

/** A flat face through corners, in the order round it. */
export function plate(k: Room3, mat: CabinMat, corners: readonly V3[]): void {
  const p = corners.map((c) => new THREE.Vector3(...c));
  const x = p[1].clone().sub(p[0]).normalize();
  const n = x.clone().cross(p[2].clone().sub(p[0])).normalize();
  const y = n.clone().cross(x);
  const pos: number[] = [];
  const uv: number[] = [];
  for (let i = 1; i + 1 < p.length; i++) {
    for (const v of [p[0], p[i], p[i + 1]]) {
      pos.push(v.x, v.y, v.z);
      uv.push(v.dot(x) / 8, v.dot(y) / 8);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  k.add(mat, g);
}

/** An upright wall from `a` to `b` (x, z) between two heights, clad in panels, lockers, vents and lamps.
 *  Its good side is to the left as one goes from `a` to `b`. */
export function wall(k: Room3, rnd: () => number, a: readonly [number, number], b: readonly [number, number], y0: number, y1: number, paint: CabinMat = "pale"): void {
  const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const x: V3 = [(b[0] - a[0]) / long, 0, (b[1] - a[1]) / long];
  const z: V3 = [x[2], 0, -x[0]];
  k.frame([(a[0] + b[0]) / 2, (y0 + y1) / 2, (a[1] + b[1]) / 2], x, z, () => {
    const h = y1 - y0;
    k.box("black", long, h, 0.04, [0, 0, -0.05]);
    const cols = Math.max(1, Math.round(long / 0.85));
    const rows = Math.max(1, Math.round(h / 0.8));
    const [w, t] = [long / cols, h / rows];
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        k.within([(i + 0.5) * w - long / 2, (j + 0.5) * t - h / 2, 0], [0, 0, 0], () => {
          const kind = rnd();
          k.box(kind < 0.3 ? "panel" : paint, w - 0.03, t - 0.03, 0.05, [0, 0, 0], [0, 0, 0], 0.02);
          if (kind < 0.3) {
            for (let v = 0; v < 6; v++) k.box("black", w * 0.66, 0.014, 0.01, [0, t * 0.2 - v * 0.035, 0.027]);
          } else if (kind < 0.55) {
            k.box("black", w * 0.8, t * 0.74, 0.008, [0, 0, 0.026], [0, 0, 0], 0.003);
            k.box(paint, w * 0.77, t * 0.71, 0.014, [0, 0, 0.028], [0, 0, 0], 0.006);
            k.rod("steel", [w * 0.28, -0.07, 0.06], [w * 0.28, 0.07, 0.06], 0.008, 8);
            k.box("amber", 0.05, 0.01, 0.004, [-w * 0.26, t * 0.28, 0.037]);
          } else if (kind < 0.7) {
            k.within([0, t * 0.05, 0.026], [0, 0, 0], () => keys(k, rnd, Math.min(0.42, w * 0.6), t * 0.4, 0.026));
          }
          if (rnd() < 0.35) k.box(LIT[Math.floor(rnd() * 5)], 0.03, 0.008, 0.004, [w * 0.3, -t * 0.38, 0.028]);
        });
      }
    }
    k.box("strip", long * 0.98, 0.012, 0.01, [0, -h / 2 + 0.05, 0.03]);
    // Pipes and a cable run under the ceiling
    for (const [r, y, m] of [[0.028, 0.09, "steel"], [0.02, 0.16, "orange"], [0.024, 0.215, "black"]] as const) {
      k.rod(m, [-long / 2, h / 2 - y, 0.06], [long / 2, h / 2 - y, 0.06], r, 10);
    }
    for (let i = 0; i <= cols; i++) k.box("black", 0.05, 0.24, 0.06, [i * w - long / 2, h / 2 - 0.15, 0.05], [0, 0, 0], 0.012);
  });
}

/** Floor tiles from `x0`, `z0` to `x1`, `z1` at height `y`. */
export function tiles(k: Room3, x0: number, z0: number, x1: number, z1: number, y: number, paint: CabinMat = "black"): void {
  k.box("panel", x1 - x0, 0.06, z1 - z0, [(x0 + x1) / 2, y - 0.045, (z0 + z1) / 2]);
  const nx = Math.round((x1 - x0) / 0.6);
  const nz = Math.round((z1 - z0) / 0.6);
  for (let i = 0; i < nx; i++) {
    for (let j = 0; j < nz; j++) {
      const [w, d] = [(x1 - x0) / nx, (z1 - z0) / nz];
      k.box(paint, w - 0.025, 0.02, d - 0.025, [x0 + (i + 0.5) * w, y - 0.012, z0 + (j + 0.5) * d]);
    }
  }
}

/** The aft wall of a bridge from `x0` to `x1` and from `y0` up to `y1`: under thrust it is the floor on which one stands. */
export function aftDeck(k: Room3, x0: number, x1: number, y0: number, y1: number, z: number, paint: CabinMat = "black"): void {
  // Its tiles look ahead: their z is the height.
  k.within([0, 0, z], [-Math.PI / 2, 0, 0], () => {
    tiles(k, x0, y0, x1, y1, 0, paint);
    for (const x of [x0 + 0.06, x1 - 0.06]) k.box("strip", 0.012, 0.012, y1 - y0 - 0.1, [x, 0.012, (y0 + y1) / 2]);
  });
}

/** The way onto a bridge from the decks: an opening `long` m from the aft deck at `z` on, in what the crew in their seats
 *  have under their feet at `y`. */
export function wayIn(k: Room3, y: number, z: number, half: number, long: number): void {
  k.within([0, y, z], [-Math.PI / 2, 0, 0], () => {
    for (const s of [1, -1]) {
      k.box("steel", 0.1, long, 0.06, [s * (half + 0.05), long / 2, 0], [0, 0, 0], 0.02);
      k.box("strip", 0.012, long - 0.1, 0.01, [s * (half + 0.012), long / 2, 0.034]);
      k.pipe("orange", [[s * (half + 0.16), long * 0.4, 0], [s * (half + 0.16), long * 0.42, 0.08], [s * (half + 0.16), long * 0.68, 0.08], [s * (half + 0.16), long * 0.7, 0]], 0.016, 8);
    }
    k.box("steel", 2 * half + 0.2, 0.1, 0.06, [0, long + 0.05, 0], [0, 0, 0], 0.02);
  });
}

/** Belts over the shoulders and the lap of whoever sits in the chair at `at`. */
export function belts(k: Room3, at: V3, yaw: number, mat: CabinMat = "black"): void {
  k.within(at, [0, yaw, 0], () => {
    for (const s of [1, -1]) {
      // From the back of the seat over the shoulder down to the buckle
      const way: V3[] = [[s * 0.1, 1.12, 0.2], [s * 0.115, 1.13, 0.1], [s * 0.115, 1.06, -0.035], [s * 0.1, 0.9, -0.105], [s * 0.05, 0.72, -0.1]];
      strap(k, mat, way);
      strap(k, mat, [[s * 0.25, 0.5, 0.12], [s * 0.2, 0.6, 0.0], [s * 0.1, 0.665, -0.085], [0.0, 0.68, -0.105]]);
    }
    k.box("steel", 0.07, 0.07, 0.018, [0, 0.69, -0.112], [0.1, 0, 0], 0.01);
    k.box("orange", 0.035, 0.035, 0.008, [0, 0.69, -0.124], [0.1, 0, 0], 0.004);
  });
}

/** The belts of the player's own chair: they are only to be seen while somebody wears them. */
export function belted(m: Mats, at: V3): THREE.Group {
  const k = new Kit<CabinMat>();
  belts(k, at, 0);
  const group = k.build(m);
  group.name = "belts";
  return group;
}

/** A band 4.5 cm wide along the points, flat towards the middle of the seat. */
function strap(k: Room3, mat: CabinMat, way: readonly V3[]): void {
  const line = new THREE.CatmullRomCurve3(way.map((p) => new THREE.Vector3(...p)), false, "centripetal").getPoints(14);
  const middle = new THREE.Vector3(0, 0.75, 0.12);
  const at: number[] = [], uv: number[] = [], index: number[] = [];
  line.forEach((p, i) => {
    const along = line[Math.min(i + 1, line.length - 1)].clone().sub(line[Math.max(0, i - 1)]);
    const out = p.clone().sub(middle).setY(0.4 * (p.y - middle.y));
    const side = along.cross(out).normalize().multiplyScalar(0.0225);
    for (const s of [-1, 1]) {
      at.push(p.x + s * side.x, p.y + s * side.y, p.z + s * side.z);
      uv.push(0.3 + 0.02 * s, i * 0.05);
    }
    if (i > 0) index.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  k.add(mat, g);
}

/** The projector: a round table with light at its rim; `at` is the middle of its top. */
export function projector(k: Room3, at: V3, r: number, high: number, trim: CabinMat = "cyan"): void {
  k.within(at, [0, 0, 0], () => {
    k.lathe("panel", [[r * 0.5, -high], [r * 0.46, -high * 0.5], [r * 0.7, -0.14], [r, -0.09], [r * 1.04, -0.03], [r, 0.012], [r * 0.9, 0.016]], [0, 0, 0], [0, 0, 0], 48);
    k.lathe("black", [[r * 0.9, 0.012], [r * 0.86, -0.004], [0, -0.006]], [0, 0, 0], [0, 0, 0], 48);
    k.torus(trim, r * 0.88, 0.006, [0, 0.012, 0], [Math.PI / 2, 0, 0], 8, 72);
    k.torus(trim, r * 0.3, 0.004, [0, 0.002, 0], [Math.PI / 2, 0, 0], 8, 48);
    const n = Math.round(r * 16);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * 2 * Math.PI;
      k.box(i % 4 ? "steel" : "amber", 0.035, 0.012, 0.05, [r * 0.97 * Math.sin(a), 0.006, r * 0.97 * Math.cos(a)], [0, a, 0], 0.004);
    }
  });
}

/** A railing with two bars along points at floor height. */
export function railing(k: Room3, points: readonly V3[], high = 1.02): void {
  const up = (p: V3, y: number): V3 => [p[0], p[1] + y, p[2]];
  points.forEach((p) => {
    k.rod("steel", p, up(p, high), 0.022, 10);
    k.tube("black", 0.05, 0.04, 0.03, up(p, 0.015), [0, 0, 0], 14);
  });
  k.pipe("steel", points.map((p) => up(p, high)), 0.03, 12);
  k.pipe("steel", points.map((p) => up(p, high * 0.55)), 0.015, 8);
  k.pipe("strip", points.map((p) => up(p, high - 0.045)), 0.006, 6);
}
