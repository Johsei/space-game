// The skeleton of a person in motion (AP-34): poses from recorded motions, mixed, then corrected so
// that the head follows what the person looks at and the hands reach what they work on. Plain
// numbers without three.js: seven people cost less than 1 ms per picture, and it can be tested.
import type { Frame, Motion } from "./pack";

export type Vec = readonly [number, number, number];
/** x, y, z, w */
export type Quat = readonly [number, number, number, number];

export const mul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
export const conj = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];
export function turn(q: Quat, v: Vec): Vec {
  const [x, y, z, w] = q;
  const tx = 2 * (y * v[2] - z * v[1]);
  const ty = 2 * (z * v[0] - x * v[2]);
  const tz = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
}
export const about = (axis: Vec, angle: number): Quat => {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
};
const sub = (a: Vec, b: Vec): Vec => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec, b: Vec, k = 1): Vec => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
const dot = (a: Vec, b: Vec) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec, b: Vec): Vec => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: Vec): Vec => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
/** The shortest turn that brings direction `a` to `b`. */
export function between(a: Vec, b: Vec): Quat {
  const [u, v] = [unit(a), unit(b)];
  const c = cross(u, v);
  const w = 1 + dot(u, v);
  if (w < 1e-6) return about(unit(Math.abs(u[0]) < 0.9 ? cross(u, [1, 0, 0]) : cross(u, [0, 1, 0])), Math.PI);
  const l = Math.hypot(c[0], c[1], c[2], w);
  return [c[0] / l, c[1] / l, c[2] / l, w / l];
}
/** How a hand is turned whose fingers point along `fingers` and whose palm faces `palm`. Same bone axes
 *  on both sides: x to the fingertips, y out of the palm. */
export function held(fingers: Vec, palm: Vec): Quat {
  const x = unit(fingers);
  const y = unit(add(palm, x, -dot(palm, x)));
  const z = cross(x, y);
  // From the three axes as columns
  const trace = x[0] + y[1] + z[2];
  if (trace > 0) {
    const s = 2 * Math.sqrt(trace + 1);
    return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4];
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = 2 * Math.sqrt(1 + x[0] - y[1] - z[2]);
    return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  }
  if (y[1] > z[2]) {
    const s = 2 * Math.sqrt(1 + y[1] - x[0] - z[2]);
    return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  }
  const s = 2 * Math.sqrt(1 + z[2] - x[0] - y[1]);
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}
const part = (q: Quat, share: number): Quat => {
  const s = q[3] < 0 ? -1 : 1;
  const angle = 2 * Math.acos(Math.min(1, Math.abs(q[3])));
  const l = Math.hypot(q[0], q[1], q[2]);
  return l < 1e-9 ? [0, 0, 0, 1] : about([(s * q[0]) / l, (s * q[1]) / l, (s * q[2]) / l], angle * share);
};

/** Between two turns, 0..1; good enough for the small ones here. */
function towards(a: Quat, b: Quat, share: number): Quat {
  const k = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -share : share;
  const v = [0, 1, 2, 3].map((i) => a[i] * (1 - share) + b[i] * k);
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l, v[3] / l];
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export type Side = "L" | "R";

/** The joints of a computed body, in the order of `sim::limbs`; where there are two, the left one comes first. */
const J = { hips: 0, chest: 1, head: 2, shoulder: 3, elbow: 5, hand: 7, hip: 9, knee: 11, ankle: 13, toes: 15 } as const;

/** How somebody holds themselves, as the core has worked it out (AP-88). */
export interface Posture {
  /** x, y, z of every joint, m, in the axes of the person … */
  joints: ArrayLike<number>;
  /** … once this has been added. */
  shift: Vec;
  /** Nobody is at home: the head hangs, the feet lie as they fall. */
  limp: boolean;
  /** How much of it counts, 0..1; the rest is the recorded pose. */
  share: number;
}

/** Where joint `j` is. */
export const jointOf = ({ joints, shift }: Pick<Posture, "joints" | "shift">, j: number): Vec => [joints[3 * j] + shift[0], joints[3 * j + 1] + shift[1], joints[3 * j + 2] + shift[2]];
/** Between the shoulders. */
export const chestOf = (p: Pick<Posture, "joints" | "shift">): Vec => jointOf(p, J.chest);

export class Rig {
  readonly count: number;
  /** The pose: each bone against its parent. */
  private readonly q: Float32Array;
  private readonly t: Float32Array;
  /** The same in the axes of the person: feet at the origin, looking along +z. */
  readonly wq: Float32Array;
  readonly wt: Float32Array;
  private readonly restQ: Float32Array;
  private readonly restT: Float32Array;
  private readonly bone: Record<string, number>;
  /** What is ahead of the face, in the axes of the head. */
  private readonly ahead: Vec;
  /** How the feet lie at rest, the left one first. */
  private readonly soles: readonly [Quat, Quat];

  constructor(private readonly frame: Frame) {
    const n = (this.count = frame.names.length);
    this.q = new Float32Array(frame.turn);
    this.t = new Float32Array(frame.at);
    this.wq = new Float32Array(4 * n);
    this.wt = new Float32Array(3 * n);
    this.bone = Object.fromEntries(frame.names.map((name, i) => [name, i]));
    this.solve();
    this.restQ = this.wq.slice();
    this.restT = this.wt.slice();
    this.ahead = turn(conj(this.worldTurn("Head")), [0, 0, 1]);
    const sole = (s: Side) => this.sole(this.joint(`${s} Foot`), this.joint(`${s} Toe0`), this.joint(`${s} Calf`), false);
    this.soles = [sole("L"), sole("R")];
  }

  private index(bone: string): number {
    const i = this.bone[bone];
    if (i === undefined) throw new Error(`no bone ${bone}`);
    return i;
  }

  private getQ(a: Float32Array, i: number): Quat {
    return [a[4 * i], a[4 * i + 1], a[4 * i + 2], a[4 * i + 3]];
  }

  private getT(a: Float32Array, i: number): Vec {
    return [a[3 * i], a[3 * i + 1], a[3 * i + 2]];
  }

  worldTurn(bone: string): Quat {
    return this.getQ(this.wq, this.index(bone));
  }

  /** Where a joint is, m. */
  joint(bone: string): Vec {
    return this.getT(this.wt, this.index(bone));
  }

  /** Halfway between the eyes. */
  eyes(): Vec {
    const [a, b] = [this.joint("LEye"), this.joint("REye")];
    return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  }

  /** Where the face points. */
  facing(): Vec {
    return turn(this.worldTurn("Head"), this.ahead);
  }

  /** Mixes a moment of a recorded motion into the pose; the first of a picture with share 1. Motions
   *  repeat. */
  play(m: Motion, time: number, share = 1): void {
    if (share <= 0) return;
    const { q, t, frame } = this;
    const at = ((time * m.rate) % m.poses + m.poses) % m.poses;
    const i = Math.floor(at);
    const j = (i + 1) % m.poses;
    const f = at - i;
    const wide = m.turn.length * 4;
    const mix = (b: number, x: number, y: number, z: number, w: number) => {
      const o = 4 * b;
      const sign = q[o] * x + q[o + 1] * y + q[o + 2] * z + q[o + 3] * w < 0 ? -share : share;
      const keep = 1 - share;
      q[o] = q[o] * keep + x * sign;
      q[o + 1] = q[o + 1] * keep + y * sign;
      q[o + 2] = q[o + 2] * keep + z * sign;
      q[o + 3] = q[o + 3] * keep + w * sign;
      const l = Math.sqrt(q[o] * q[o] + q[o + 1] * q[o + 1] + q[o + 2] * q[o + 2] + q[o + 3] * q[o + 3]) || 1;
      for (let k = 0; k < 4; k++) q[o + k] /= l;
    };
    const s = m.turns;
    for (let b = 0; b < m.turn.length; b++) {
      const [a, c] = [i * wide + 4 * b, j * wide + 4 * b];
      // The last pose may be stored the long way round.
      const g = s[a] * s[c] + s[a + 1] * s[c + 1] + s[a + 2] * s[c + 2] + s[a + 3] * s[c + 3] < 0 ? -f : f;
      const e = 1 - f;
      const [x, y, z, w] = [s[a] * e + s[c] * g, s[a + 1] * e + s[c + 1] * g, s[a + 2] * e + s[c + 2] * g, s[a + 3] * e + s[c + 3] * g];
      const l = Math.sqrt(x * x + y * y + z * z + w * w) || 1;
      mix(m.turn[b], x / l, y / l, z / l, w / l);
    }
    for (let b = 0, o = 0; b < m.fixed.length; b++, o += 4) mix(m.fixed[b], m.still[o] / 32767, m.still[o + 1] / 32767, m.still[o + 2] / 32767, m.still[o + 3] / 32767);
    if (share >= 1) t.set(frame.at);
    const high = m.move.length * 3;
    for (let b = 0; b < m.move.length; b++) {
      for (let k = 0; k < 3; k++) {
        const o = 3 * m.move[b] + k;
        const shift = (m.shifts[i * high + 3 * b + k] * (1 - f) + m.shifts[j * high + 3 * b + k] * f) * 1e-4;
        t[o] += (frame.at[o] + shift - t[o]) * share;
      }
    }
  }

  /** Works out where all bones are, from the joint `from` on. */
  solve(from = 0): void {
    // Every bone of everybody, many times a second: written out, as the short way left 200 kB a picture to clean up.
    const { frame: { parents }, q, t, wq, wt } = this;
    for (let i = from; i < this.count; i++) {
      const p = parents[i];
      const a = 4 * i;
      const b = 3 * i;
      const x = q[a];
      const y = q[a + 1];
      const z = q[a + 2];
      const w = q[a + 3];
      if (p < 0) {
        for (let k = 0; k < 4; k++) wq[a + k] = q[a + k];
        for (let k = 0; k < 3; k++) wt[b + k] = t[b + k];
        continue;
      }
      const c = 4 * p;
      const d = 3 * p;
      const ux = wq[c];
      const uy = wq[c + 1];
      const uz = wq[c + 2];
      const uw = wq[c + 3];
      wq[a] = uw * x + ux * w + uy * z - uz * y;
      wq[a + 1] = uw * y - ux * z + uy * w + uz * x;
      wq[a + 2] = uw * z + ux * y - uy * x + uz * w;
      wq[a + 3] = uw * w - ux * x - uy * y - uz * z;
      const vx = t[b];
      const vy = t[b + 1];
      const vz = t[b + 2];
      const cx = 2 * (uy * vz - uz * vy);
      const cy = 2 * (uz * vx - ux * vz);
      const cz = 2 * (ux * vy - uy * vx);
      wt[b] = wt[d] + vx + uw * cx + uy * cz - uz * cy;
      wt[b + 1] = wt[d + 1] + vy + uw * cy + uz * cx - ux * cz;
      wt[b + 2] = wt[d + 2] + vz + uw * cz + ux * cy - uy * cx;
    }
  }

  /** Turns a bone in the axes of the person; what hangs on it follows after `solve`. */
  private setTurn(i: number, q: Quat): void {
    this.q.set(mul(conj(this.getQ(this.wq, this.frame.parents[i])), q), 4 * i);
  }

  /** Turns the head towards a place, as far as a neck allows, `share` 0..1 of the way, and the eyes to
   *  `see`: eyes are quicker than heads. */
  lookAt(target: Vec, share: number, see: Vec = target): void {
    if (share <= 0) return;
    const { index } = this;
    const head = index.call(this, "Head");
    const from = this.facing();
    const to = unit(sub(target, this.eyes()));
    const flat = (v: Vec) => Math.atan2(v[0], v[2]);
    const steep = (v: Vec) => Math.asin(clamp(v[1], -1, 1));
    // The chest sets the limits: 70° to the side, 35° up, 40° down.
    const chest = flat(turn(mul(this.worldTurn("Spine2"), conj(this.getQ(this.restQ, index.call(this, "Spine2")))), [0, 0, 1]));
    const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
    const yaw = clamp(wrap(flat(to) - chest), -1.22, 1.22) - wrap(flat(from) - chest);
    const pitch = clamp(steep(to), -0.7, 0.6) - steep(from);
    const side = unit(cross([0, 1, 0], from));
    const way = mul(about([0, 1, 0], yaw * share), about(side, -pitch * share));
    this.nod(way);
    // Eyes go the rest of the way, at most 25°.
    const left = between(this.facing(), unit(sub(see, this.eyes())));
    const angle = 2 * Math.acos(Math.min(1, Math.abs(left[3])));
    const eyes = part(left, Math.min(1, 0.44 / Math.max(angle, 1e-6)));
    for (const eye of ["LEye", "REye"]) {
      const i = index.call(this, eye);
      const straight = mul(this.getQ(this.wq, head), this.getQ(this.frame.turn, i));
      this.setTurn(i, mul(eyes, straight));
      this.wq.set(mul(eyes, straight), 4 * i);
    }
  }

  /** Turns the head, and the neck with it. */
  private nod(way: Quat): void {
    const [neck, head] = [this.index("Neck"), this.index("Head")];
    // The collar bones hang on the neck; the arms must not follow the head.
    const kept = (["L", "R"] as const).map((s) => {
      const i = this.index(`${s} Clavicle`);
      return { i, q: this.getQ(this.wq, i), t: this.getT(this.wt, i) };
    });
    const headTurn = mul(way, this.getQ(this.wq, head));
    this.setTurn(neck, mul(part(way, 0.35), this.getQ(this.wq, neck)));
    this.solve(neck);
    this.setTurn(head, headTurn);
    const back = conj(this.getQ(this.wq, neck));
    for (const { i, q, t } of kept) {
      this.q.set(mul(back, q), 4 * i);
      this.t.set(turn(back, sub(t, this.getT(this.wt, neck))), 3 * i);
    }
    this.solve(neck);
  }

  /** Takes on a computed posture. What was played before still counts for what the core does not know: fingers, breathing,
   *  the curve of the back. After `solve`. */
  pose(p: Posture): void {
    if (p.share <= 0) return;
    const { q, t, wq, wt } = this;
    const before = p.share < 1 ? { q: q.slice(), t: t.slice() } : undefined;
    const at = (j: number) => jointOf(p, j);
    const [hips, chest] = [at(J.hips), at(J.chest)];
    const up = unit(sub(chest, hips));
    // Whoever stands bends in the back, not only in the hips.
    const low = p.limp ? up : unit(add(up, [0, 1, 0], 0.8 * Math.max(0, up[1])));
    const pelvis = held(sub(at(J.hip), at(J.hip + 1)), low);
    const ribs = held(sub(at(J.shoulder), at(J.shoulder + 1)), up);
    for (const [name, way] of [["Pelvis", pelvis], ["Spine", pelvis], ["Spine1", towards(pelvis, ribs, 0.5)], ["Spine2", ribs]] as const) {
      const i = this.index(name);
      const own = mul(way, this.getQ(wq, i));
      if (this.frame.parents[i] < 0) q.set(own, 4 * i);
      else this.setTurn(i, own);
      // The next one hangs on it.
      wq.set(own, 4 * i);
    }
    this.solve();
    const [l, r] = [this.joint("L Thigh"), this.joint("R Thigh")];
    const root = this.index("Pelvis");
    // The pelvis hangs on nothing that turns.
    for (let k = 0; k < 3; k++) {
      const by = hips[k] - (l[k] + r[k]) / 2;
      t[3 * root + k] += by;
      for (let i = 0; i < this.count; i++) wt[3 * i + k] += by;
    }
    if (p.limp) this.nod(mul(held(sub(at(J.shoulder), at(J.shoulder + 1)), sub(at(J.head), chest)), conj(ribs)));
    (["L", "R"] as const).forEach((side, k) => {
      const shoulder = at(J.shoulder + k);
      const own = this.joint(`${side} UpperArm`);
      this.limb([`${side} UpperArm`, `${side} Forearm`, `${side} Hand`], add(own, sub(at(J.hand + k), shoulder)), 1, undefined, sub(at(J.elbow + k), shoulder), true);
      const [hip, knee, ankle, toes] = [J.hip, J.knee, J.ankle, J.toes].map((j) => at(j + k));
      const foot = this.index(`${side} Foot`);
      const flat = this.soles[k];
      const sole = this.sole(ankle, toes, knee, p.limp);
      this.limb([`${side} Thigh`, `${side} Calf`, `${side} Foot`], ankle, 1, mul(mul(sole, conj(flat)), this.getQ(this.restQ, foot)), sub(knee, hip));
      const toe = this.bone[`${side} Toe0`];
      if (toe === undefined || p.limp) return;
      // With the heel up the toes stay flat on the floor.
      const across = turn(sole, [1, 0, 0]);
      const ahead = cross(unit([across[0], 0, across[2]]), [0, 1, 0]);
      if (turn(sole, [0, 0, 1])[1] < turn(flat, [0, 0, 1])[1] - 0.03) {
        this.setTurn(toe, mul(held(cross([0, 1, 0], ahead), [0, 1, 0]), this.getQ(this.restQ, toe)));
        this.solve(foot);
      }
    });
    if (!before) return;
    for (let i = 0; i < this.count; i++) q.set(towards(this.getQ(before.q, i), this.getQ(q, i), p.share), 4 * i);
    for (let k = 0; k < t.length; k++) t[k] = before.t[k] + (t[k] - before.t[k]) * p.share;
    this.solve();
  }

  /** How a foot lies: from the ankle to its ball, and not tipped to the side. */
  private sole(ankle: Vec, toes: Vec, knee: Vec, limp: boolean): Quat {
    const way = unit(sub(toes, ankle));
    const shin = unit(sub(knee, ankle));
    const across = cross(limp ? shin : add(shin, [0, 1, 0]), way);
    return held(across, cross(way, across));
  }

  /** Brings a wrist to a place; the elbow stays on its side of the arm. `hold`: how the hand is
   *  turned there, from `held`. */
  reach(side: Side, target: Vec, share: number, hold?: Quat): void {
    this.limb([`${side} UpperArm`, `${side} Forearm`, `${side} Hand`], target, share, hold);
  }

  /** Bends down by `depth`, m: the hips sink, the feet stay where they are. After `solve`; `lean` before it brings the
   *  weight back over the feet. */
  crouch(depth: number): void {
    if (depth <= 0) return;
    const feet = (["L", "R"] as const).map((s) => ({ s, at: this.joint(`${s} Foot`), turn: this.worldTurn(`${s} Foot`) }));
    this.t[1] -= depth;
    // Backwards a little: nobody can bend only their knees.
    this.t[2] -= 0.28 * depth;
    this.solve();
    for (const { s, at, turn: q } of feet) this.limb([`${s} Thigh`, `${s} Calf`, `${s} Foot`], at, 1, q, [s === "L" ? 0.25 : -0.25, 0, 1]);
  }

  /** Brings an ankle to a place; the foot stays turned as it is, the knee goes ahead and outwards. */
  step(side: Side, target: Vec, share: number): void {
    const hold = this.worldTurn(`${side} Foot`);
    this.limb([`${side} Thigh`, `${side} Calf`, `${side} Foot`], target, share, hold, [side === "L" ? 0.5 : -0.5, 0, 1]);
  }

  /** Two bones that end at a place. `knee`: the way they bend; without one the way they already do. What is at their end
   *  stays turned as it is, or `follows` the second bone. */
  private limb(bones: readonly [string, string, string], target: Vec, share: number, hold?: Quat, knee?: Vec, follows = false): void {
    if (share <= 0) return;
    const [upper, fore, hand] = bones.map((b) => this.index(b));
    const [s, e, w] = [upper, fore, hand].map((i) => this.getT(this.wt, i));
    const goal = add(w, sub(target, w), share);
    const [a, b] = [Math.hypot(...sub(e, s)), Math.hypot(...sub(w, e))];
    const line = sub(goal, s);
    const d = clamp(Math.hypot(...line), Math.abs(a - b) + 0.01, a + b - 0.005);
    const dir = unit(line);
    const out = knee ?? sub(e, s);
    const bend = unit(add(out, dir, -dot(out, dir)));
    const along = (a * a - b * b + d * d) / (2 * d);
    const elbow = add(add(s, dir, along), bend, Math.sqrt(Math.max(0, a * a - along * along)));
    const end = add(s, dir, d);
    const handTurn = this.getQ(this.wq, hand);
    const upperTurn = mul(between(sub(e, s), sub(elbow, s)), this.getQ(this.wq, upper));
    const bends = between(sub(w, e), sub(end, elbow));
    const foreTurn = mul(bends, this.getQ(this.wq, fore));
    this.setTurn(upper, upperTurn);
    this.wq.set(upperTurn, 4 * upper);
    this.setTurn(fore, foreTurn);
    this.wq.set(foreTurn, 4 * fore);
    this.setTurn(hand, hold ? mul(part(mul(hold, conj(handTurn)), share), handTurn) : follows ? mul(bends, handTurn) : handTurn);
    this.solve(upper);
  }

  /** Lays the fingers of a hand loosely and bends each one towards the palm, rad, thumb first. After
   *  `play`, before `solve`. */
  fingers(side: Side, angles: readonly number[], share: number): void {
    if (share <= 0) return;
    angles.forEach((angle, finger) => {
      for (const joint of ["", "1", "2"]) {
        const i = this.index(`${side} Finger${finger}${joint}`);
        const loose = mul(this.getQ(this.frame.turn, i), about([0, 0, 1], angle * (joint ? 0.7 : 1)));
        this.q.set(towards(this.getQ(this.q, i), loose, share), 4 * i);
      }
    });
  }

  /** Leans the upper body, as thrust does; angles in rad: forwards, to the left. After `play`. */
  lean(forward: number, left: number): void {
    const { restQ } = this;
    for (const bone of ["Spine1", "Spine2"]) {
      const i = this.index(bone);
      // In the axes of the bone, x of the person and z of the person
      const back = conj(this.getQ(restQ, i));
      const way = mul(about(turn(back, [1, 0, 0]), forward / 2), about(turn(back, [0, 0, 1]), -left / 2));
      this.q.set(mul(this.getQ(this.q, i), way), 4 * i);
    }
  }

  /** Writes for each bone how it has moved since the rest pose, as 4 × 4 matrices by columns. */
  write(out: Float32Array): void {
    const { wq, wt, restQ, restT } = this;
    for (let i = 0; i < this.count; i++) {
      const a = 4 * i;
      const b = 3 * i;
      const ax = wq[a];
      const ay = wq[a + 1];
      const az = wq[a + 2];
      const aw = wq[a + 3];
      const bx = -restQ[a];
      const by = -restQ[a + 1];
      const bz = -restQ[a + 2];
      const bw = restQ[a + 3];
      const x = aw * bx + ax * bw + ay * bz - az * by;
      const y = aw * by - ax * bz + ay * bw + az * bx;
      const z = aw * bz + ax * by - ay * bx + az * bw;
      const w = aw * bw - ax * bx - ay * by - az * bz;
      const vx = restT[b];
      const vy = restT[b + 1];
      const vz = restT[b + 2];
      const cx = 2 * (y * vz - z * vy);
      const cy = 2 * (z * vx - x * vz);
      const cz = 2 * (x * vy - y * vx);
      const o = 16 * i;
      out[o] = 1 - 2 * (y * y + z * z);
      out[o + 1] = 2 * (x * y + z * w);
      out[o + 2] = 2 * (x * z - y * w);
      out[o + 3] = 0;
      out[o + 4] = 2 * (x * y - z * w);
      out[o + 5] = 1 - 2 * (x * x + z * z);
      out[o + 6] = 2 * (y * z + x * w);
      out[o + 7] = 0;
      out[o + 8] = 2 * (x * z + y * w);
      out[o + 9] = 2 * (y * z - x * w);
      out[o + 10] = 1 - 2 * (x * x + y * y);
      out[o + 11] = 0;
      out[o + 12] = wt[b] - (vx + w * cx + y * cz - z * cy);
      out[o + 13] = wt[b + 1] - (vy + w * cy + z * cx - x * cz);
      out[o + 14] = wt[b + 2] - (vz + w * cz + x * cy - y * cx);
      out[o + 15] = 1;
    }
  }
}
