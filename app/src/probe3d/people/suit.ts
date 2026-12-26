// Pressure suits and helmets (AP-48). The suit is grown out of the uniform every body already has: blown up a little,
// drawn in at the waist, with gloves, boots, folds at the joints, rings at neck and wrists and a control unit on the
// chest. So it moves with the same bones and fits everybody. The helmet is one stiff piece that sits on the neck ring.
import * as THREE from "three";

import type { Frame, Shape } from "./pack";
import { conj, mul, type Quat, type Rig, turn, type Vec } from "./rig";

/** What a part of the suit is made of: decides its colour in the material. */
const CLOTH = 0;
const RUBBER = 1;
const METAL = 2;
const LIT = 3;

/** How far the suit stands off the uniform, m. */
const LOOSE = { hand: 0.0035, foot: 0.009, limb: 0.012, trunk: 0.014 } as const;
/** The neck ring rests on the shoulders and gives a little when the neck bends. */
const RING = ["Spine2", "Neck"] as const;
/** Distance between two folds at a joint, m. */
const FOLD = 0.021;

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const length = (a: Vec) => Math.hypot(...a);

/** Normals that are the same for all corners at one place, or seams would open when the suit is blown up. */
function wholeNormals(s: Shape): Float32Array {
  const sums = new Map<string, Vec>();
  const n = s.place.length / 3;
  const key = (i: number) => `${Math.round(s.place[3 * i] * 5e3)},${Math.round(s.place[3 * i + 1] * 5e3)},${Math.round(s.place[3 * i + 2] * 5e3)}`;
  for (let i = 0; i < n; i++) {
    const v = sums.get(key(i)) ?? [0, 0, 0];
    sums.set(key(i), [v[0] + s.normal[3 * i], v[1] + s.normal[3 * i + 1], v[2] + s.normal[3 * i + 2]]);
  }
  const out = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) {
    const v = sums.get(key(i))!;
    const l = length(v) || 1;
    for (let k = 0; k < 3; k++) out[3 * i + k] = v[k] / l;
  }
  return out;
}

/** Where along the bone from `a` to `b` a point lies, m, and how far from it. */
function along(p: Vec, a: Vec, b: Vec): { at: number; off: number; long: number } {
  const way = sub(b, a);
  const long = length(way);
  const at = dot(sub(p, a), way) / long;
  const foot = way.map((x, k) => a[k] + (x * at) / long) as unknown as Vec;
  return { at, off: length(sub(p, foot)), long };
}

/** All of the suit but the helmet, bound to the bones of `frame`. `s` is the uniform at rest. */
export function suitGeometry(s: Shape, frame: Frame, rig: Rig): THREE.BufferGeometry {
  const at = (bone: string) => rig.joint(bone);
  const out = wholeNormals(s);
  const n = s.place.length / 3;
  const place = new Float32Array(s.place);
  /** Phase of the folds, how deep they are, what it is made of, and when it closes as the suit goes on, 0..1. */
  const make = new Float32Array(4 * n);
  /** Where a limb folds, along it from shoulder or hip, m, and how far to each side. */
  const folds = (["L", "R"] as const).map((side) => {
    const arm = length(sub(at(`${side} Forearm`), at(`${side} UpperArm`)));
    const thigh = length(sub(at(`${side} Calf`), at(`${side} Thigh`)));
    const calf = length(sub(at(`${side} Foot`), at(`${side} Calf`)));
    return { arm: [[0.06, 0.05], [arm, 0.085]], leg: [[thigh, 0.11], [thigh + calf - 0.03, 0.05]] } as const;
  });
  const waist = at("Spine")[1];
  const neck = at("Neck");
  for (let i = 0; i < n; i++) {
    const p: Vec = [s.place[3 * i], s.place[3 * i + 1], s.place[3 * i + 2]];
    const side = p[0] > 0 ? "L" : "R";
    const [elbow, wrist] = [at(`${side} Forearm`), at(`${side} Hand`)];
    const arm = along(p, elbow, wrist);
    const beyond = arm.at - arm.long;
    const onArm = along(p, at(`${side} UpperArm`), elbow);
    const isArm = Math.abs(p[0]) > Math.abs(at("L UpperArm")[0]) + 0.02 && p[1] > 0.7;
    const hand = isArm ? smooth(-0.035, -0.015, beyond) : 0;
    const boot = 1 - smooth(at("L Foot")[1] + 0.1, at("L Foot")[1] + 0.13, p[1]);
    const trunk = !isArm && p[1] > waist - 0.2 ? 1 : 0;
    let off: number = LOOSE.limb + (LOOSE.trunk - LOOSE.limb) * trunk;
    off += (LOOSE.hand - off) * hand;
    off += (LOOSE.foot - off) * boot;
    // The jacket ends in a wide hem. A suit is one piece: from the waist down it lies close.
    const hem = trunk * (1 - smooth(waist - 0.06, waist + 0.05, p[1])) * smooth(waist - 0.22, waist - 0.19, p[1]);
    const belly = trunk * Math.exp(-(((p[1] - waist) / 0.05) ** 2));
    const draw = 1 - 0.06 * hem - 0.045 * belly;
    place[3 * i] = p[0] * (trunk ? draw : 1) + out[3 * i] * off;
    place[3 * i + 1] = p[1] + out[3 * i + 1] * off;
    place[3 * i + 2] = p[2] * (trunk ? draw : 1) + out[3 * i + 2] * off;
    let deep = 0;
    let phase = 0;
    const limb = isArm ? [onArm, arm] : [along(p, at(`${side} Thigh`), at(`${side} Calf`)), along(p, at(`${side} Calf`), at(`${side} Foot`))];
    if (isArm || p[1] < waist - 0.2) {
      const far = limb[0].at < limb[0].long ? limb[0].at : limb[0].long + Math.max(0, limb[1].at);
      phase = far / FOLD;
      for (const [where, reach] of folds[side === "L" ? 0 : 1][isArm ? "arm" : "leg"]) deep = Math.max(deep, Math.exp(-(((far - where) / reach) ** 2) * 1.6));
      deep *= (1 - hand) * (1 - boot);
    }
    if (belly > deep && !isArm) {
      deep = belly;
      phase = p[1] / FOLD;
    }
    make[4 * i] = phase;
    make[4 * i + 1] = deep;
    // Runs evenly over the edge of glove and boot: the picture finds a straight line in it, whatever the corners are.
    const edge = isArm ? (beyond + 0.035) / 0.12 : (at("L Foot")[1] + 0.12 - p[1]) / 0.2;
    make[4 * i + 2] = CLOTH + (RUBBER - CLOTH) * Math.min(1, Math.max(0, 0.5 + edge));
    // Legs first, then the trunk, the sleeves from the shoulder down, at last the gloves.
    make[4 * i + 3] = isArm ? 0.62 + 0.3 * Math.min(1, (Math.max(0, onArm.at) + Math.max(0, arm.at)) / 0.62) : 0.6 * Math.min(1, p[1] / neck[1]);
  }

  // The stiff parts
  const parts: { g: THREE.BufferGeometry; bone: string | readonly [string, string]; kind: number; when: number }[] = [];
  const add = (g: THREE.BufferGeometry, bone: string | readonly [string, string], kind: number, when: number) => parts.push({ g: g.index ? g.toNonIndexed() : g, bone, kind, when });
  const ring = ringAt(rig);
  const placed = (g: THREE.BufferGeometry, p: Vec, axis: Vec) =>
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(...axis).normalize())).translate(...p);
  add(placed(new THREE.TorusGeometry(ring.radius, 0.0125, 10, 48), ring.at, ring.axis), RING, METAL, 0.6);
  add(placed(new THREE.CylinderGeometry(ring.radius + 0.006, ring.radius + 0.03, 0.05, 48, 1, true).rotateX(Math.PI / 2), [ring.at[0], ring.at[1] - 0.026, ring.at[2]], ring.axis), RING, RUBBER, 0.6);
  // Control unit on the chest with two hoses to the ring
  const chest: Vec = [0, at("Spine1")[1] + 0.045, 0];
  const z = front(s, chest, 0.1) + 0.012;
  const box = (w: number, h: number, d: number, x: number, y: number, dz: number, kind: number) => add(softBox(w, h, d).translate(x, chest[1] + y, z + dz), "Spine1", kind, 0.55);
  box(0.17, 0.1, 0.045, 0, 0, 0.004, METAL);
  box(0.152, 0.082, 0.01, 0, 0, 0.026, RUBBER);
  box(0.062, 0.03, 0.004, -0.036, 0.016, 0.031, LIT);
  for (let i = 0; i < 3; i++) box(0.014, 0.014, 0.012, 0.018 + 0.022 * i, 0.018, 0.031, METAL);
  add(new THREE.CylinderGeometry(0.015, 0.017, 0.016, 20).rotateX(Math.PI / 2).translate(0.045, chest[1] - 0.018, z + 0.036), "Spine1", METAL, 0.55);
  for (const x of [-1, 1]) {
    const start = new THREE.Vector3(x * 0.062, chest[1] + 0.048, z + 0.004);
    const end = new THREE.Vector3(x * ring.radius * 0.86, ring.at[1] - 0.02, ring.at[2] + ring.radius * 0.62);
    const bow = new THREE.CubicBezierCurve3(start, start.clone().add(new THREE.Vector3(x * 0.028, 0.09, 0.035)), end.clone().add(new THREE.Vector3(x * 0.03, -0.09, 0.05)), end);
    add(new THREE.TubeGeometry(bow, 22, 0.0105, 10), "Spine2", RUBBER, 0.58);
  }

  const extra = parts.reduce((x, p) => x + p.g.getAttribute("position").count, 0);
  const total = n + extra;
  const grown = <T extends Float32Array | Uint8Array>(of: T, wide: number): T => {
    const a = new (of.constructor as new (n: number) => T)(total * wide);
    a.set(of as never);
    return a;
  };
  const all = {
    place: grown(place, 3), normal: grown(out, 3), uv: grown(s.uv, 2), bones: grown(s.bones, 4), weights: grown(s.weights, 4),
    ao: grown(Float32Array.from(s.ao, (x) => x / 255), 1), make: grown(make, 4),
  };
  const index = [...s.index];
  let o = n;
  for (const { g, bone, kind, when } of parts) {
    const count = g.getAttribute("position").count;
    all.place.set(g.getAttribute("position").array as Float32Array, 3 * o);
    all.normal.set(g.getAttribute("normal").array as Float32Array, 3 * o);
    const pulls = typeof bone === "string" ? [bone, bone] : bone;
    for (let i = 0; i < count; i++) {
      pulls.forEach((b, k) => {
        all.bones[4 * (o + i) + k] = frame.names.indexOf(b);
        all.weights[4 * (o + i) + k] = 127 + k;
      });
      all.ao[o + i] = 1;
      all.make.set([0, 0, kind, when], 4 * (o + i));
      index.push(o + i);
    }
    o += count;
    g.dispose();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(all.place, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(all.normal, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(all.uv, 2));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(all.bones, 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(all.weights, 4, true));
  g.setAttribute("ao", new THREE.BufferAttribute(all.ao, 1));
  g.setAttribute("make", new THREE.BufferAttribute(all.make, 4));
  g.setIndex(index);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.4);
  return g;
}

/** How far ahead the uniform reaches near a point, m. */
function front(s: Shape, p: Vec, near: number): number {
  let z = -1;
  for (let i = 0; i < s.place.length; i += 3) {
    if (Math.abs(s.place[i] - p[0]) < near && Math.abs(s.place[i + 1] - p[1]) < 0.05) z = Math.max(z, s.place[i + 2]);
  }
  return z;
}

/** A box with its edges taken off. */
function softBox(w: number, h: number, d: number): THREE.BufferGeometry {
  const r = Math.min(w, h, d) * 0.28;
  const g = new THREE.BoxGeometry(w, h, d, 6, 6, 6);
  const p = g.getAttribute("position");
  const nrm = g.getAttribute("normal");
  const v = new THREE.Vector3();
  const core = new THREE.Vector3(w / 2 - r, h / 2 - r, d / 2 - r);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const c = v.clone().clamp(core.clone().negate(), core);
    const way = v.sub(c);
    if (way.lengthSq() < 1e-12) continue;
    way.normalize();
    nrm.setXYZ(i, way.x, way.y, way.z);
    p.setXYZ(i, c.x + way.x * r, c.y + way.y * r, c.z + way.z * r);
  }
  return g;
}

/** The ring the helmet locks into: around the collar, tilted a little forwards. */
function ringAt(rig: Rig): { at: Vec; axis: Vec; radius: number } {
  const [nx, ny, nz] = rig.joint("Neck");
  const [, hy, hz] = rig.joint("Head");
  return { at: [nx, (ny + hy) / 2 - 0.004, (nz + hz) / 2 + 0.022], axis: [0, 0.975, 0.222], radius: 0.128 };
}

/** The window of the helmet: half its width and its lower and upper edge, rad, seen from the middle. */
const WINDOW = { wide: 1.22, low: -0.62, high: 0.66 } as const;

/** How far the helmet reaches back, m: women wear their hair tied up. */
export const DEEP = { f: 0.224, m: 0.178 } as const;

/** The helmet at rest, in the axes of the person: shell, frame and visor. */
export function helmetGeometry(rig: Rig, deep: number): { shell: THREE.BufferGeometry; trim: THREE.BufferGeometry; glass: THREE.BufferGeometry; lamps: THREE.BufferGeometry } {
  const eyes = rig.eyes();
  const ring = ringAt(rig);
  const mid = new THREE.Vector3(0, eyes[1] + 0.012, eyes[2] - 0.085);
  /** Point of the shell: `az` 0 is ahead, positive to the left; `el` up. */
  const point = (az: number, el: number, more = 0): THREE.Vector3 => {
    const back = Math.cos(az) < 0 ? deep : 0.158;
    const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
    const r = 1 / ((Math.abs(dir.x) / 0.136) ** 2.25 + (Math.abs(dir.y) / (dir.y > 0 ? 0.152 : 0.17)) ** 2.25 + (Math.abs(dir.z) / back) ** 2.25) ** (1 / 2.25);
    return dir.multiplyScalar(r + more).add(mid);
  };
  // How far out in the window, 1 at its edge; its corners are round.
  const inside = (az: number, el: number) => {
    const c = (WINDOW.high + WINDOW.low) / 2;
    return ((Math.abs(az) / WINDOW.wide) ** 4 + (Math.abs(el - c) / ((WINDOW.high - WINDOW.low) / 2)) ** 4) ** 0.25;
  };
  /** Grid over the sphere whose lines bend along the edge of the window: `t` 0 in its middle, 1 at the edge, 2 at the back. */
  const patch = (from: number, to: number, steps: number, around: number, more: (t: number) => number): THREE.BufferGeometry => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= steps; i++) {
      const t = from + ((to - from) * i) / steps;
      for (let j = 0; j <= around; j++) {
        const a = (j / around) * 2 * Math.PI;
        const edge = 1 / inside(Math.cos(a), (WINDOW.high + WINDOW.low) / 2 + Math.sin(a));
        let az = Math.cos(a) * edge * Math.min(t, 1);
        let el = (WINDOW.high + WINDOW.low) / 2 + Math.sin(a) * edge * Math.min(t, 1);
        let p = point(az, el, more(t));
        if (t > 1) {
          // On from the edge along a great circle to the point opposite the window
          const dir = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el));
          const pole = new THREE.Vector3(0, 0, -1);
          const angle = dir.angleTo(pole);
          const axis = new THREE.Vector3().crossVectors(dir, pole).normalize();
          dir.applyAxisAngle(axis, angle * (t - 1));
          az = Math.atan2(dir.x, dir.z);
          el = Math.asin(THREE.MathUtils.clamp(dir.y, -1, 1));
          p = point(az, el, more(t));
          // Below, the shell runs down into the ring.
          const base = ring.at[1] + 0.006;
          if (p.y < base + 0.035) {
            const r = Math.hypot(p.x, p.z - ring.at[2]) || 1;
            const k = smooth(base + 0.035, base, p.y);
            p.x += ((p.x / r) * (ring.radius - 0.006) - p.x) * k;
            p.z += (ring.at[2] + ((p.z - ring.at[2]) / r) * (ring.radius - 0.006) - p.z) * k;
            p.y = Math.max(p.y, base);
          }
        }
        pos.push(p.x, p.y, p.z);
        uv.push(j / around, t);
        if (i < steps && j < around) {
          const q = i * (around + 1) + j;
          idx.push(q, q + around + 1, q + 1, q + 1, q + around + 1, q + around + 2);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    // The first and the last corner of a round are the same place.
    const nm = g.getAttribute("normal");
    for (let i = 0; i <= steps; i++) {
      const [a, b] = [i * (around + 1), i * (around + 1) + around];
      const v = new THREE.Vector3().fromBufferAttribute(nm, a).add(new THREE.Vector3().fromBufferAttribute(nm, b)).normalize();
      nm.setXYZ(a, v.x, v.y, v.z);
      nm.setXYZ(b, v.x, v.y, v.z);
    }
    return g;
  };
  const shell = patch(1, 2, 26, 72, () => 0.003);
  const glass = patch(0.0001, 1, 12, 72, (t) => 0.004 * (1 - t * t));
  const edge: THREE.Vector3[] = [];
  for (let j = 0; j < 72; j++) {
    const a = (j / 72) * 2 * Math.PI;
    const e = 1 / inside(Math.cos(a), (WINDOW.high + WINDOW.low) / 2 + Math.sin(a));
    edge.push(point(Math.cos(a) * e, (WINDOW.high + WINDOW.low) / 2 + Math.sin(a) * e, 0.004));
  }
  const trims: THREE.BufferGeometry[] = [new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge, true), 144, 0.0062, 8, true)];
  const lamps: THREE.BufferGeometry[] = [];
  // A soft skirt closes the gap to the ring, whichever way the head turns.
  const skirt = new THREE.LatheGeometry(Array.from({ length: 13 }, (_, i) => new THREE.Vector2(ring.radius - 0.007 + 0.003 * Math.sin(i * 2.1), 0.012 - i * 0.0062)), 48);
  trims.push(skirt.translate(ring.at[0], ring.at[1], ring.at[2]));
  for (const x of [-1, 1]) {
    // Hinge of the visor, with a lamp above it
    const ear = point(x * 1.5, -0.02, 0);
    trims.push(new THREE.CylinderGeometry(0.03, 0.034, 0.016, 28).rotateZ(Math.PI / 2).translate(ear.x + x * 0.004, ear.y, ear.z));
    trims.push(new THREE.CylinderGeometry(0.011, 0.011, 0.024, 16).rotateZ(Math.PI / 2).translate(ear.x + x * 0.004, ear.y, ear.z));
    const top = point(x * 1.28, 0.62, 0.006);
    trims.push(softBox(0.026, 0.024, 0.046).translate(top.x, top.y, top.z));
    lamps.push(new THREE.CylinderGeometry(0.0085, 0.0085, 0.004, 16).rotateX(Math.PI / 2).translate(top.x, top.y, top.z + 0.024));
  }
  return { shell, glass, trim: joined(trims), lamps: joined(lamps) };
}

function joined(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const flat = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const g = new THREE.BufferGeometry();
  for (const [name, wide] of [["position", 3], ["normal", 3]] as const) {
    g.setAttribute(name, new THREE.Float32BufferAttribute(flat.flatMap((x) => [...x.getAttribute(name).array]), wide));
  }
  for (const x of [...list, ...flat]) x.dispose();
  return g;
}

/** Turns what was built around the head at rest to where the head is now: turn and shift. */
export class HeadAt {
  private readonly turn: Quat;
  private readonly at: Vec;

  /** `rig` has to be at rest still. */
  constructor(rig: Rig) {
    this.turn = conj(rig.worldTurn("Head"));
    this.at = rig.joint("Head");
  }

  place(rig: Rig): { turn: Quat; at: Vec } {
    const q = mul(rig.worldTurn("Head"), this.turn);
    const p = turn(q, this.at);
    const now = rig.joint("Head");
    return { turn: q, at: [now[0] - p[0], now[1] - p[1], now[2] - p[2]] };
  }
}
