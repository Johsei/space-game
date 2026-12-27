// What people do with their hands (E-064): what the core says somebody does, turned into places for wrists and hips. All
// in the person's own axes: feet at the origin, y up, looking along +z, so +x is on their left. Plain numbers.
import { PersonDoing } from "@/core/sortie";

import type { Doing, HandAt } from "../people/person";
import { LAP } from "../people/places";
import { held, type Vec } from "../people/rig";

/** Height of the shoulders, m. */
export const SHOULDER = { f: 1.36, m: 1.41 } as const;
/** How far the hips sink of somebody who has ducked, m, and how far they lean then, rad. */
export const SINK = 0.46;
const BOW = 0.5;
/** Around a grip: thumb, trigger finger, the others. */
const FIRM = [0.35, 0.3, 1.15, 1.2, 1.2] as const;
const LOOSE = [0.2, 0.35, 0.4, 0.45, 0.5] as const;

export interface Stance {
  doing: PersonDoing;
  sex: "f" | "m";
  /** Where they look, up, rad. */
  pitch: number;
  /** How far they have ducked, 0..1. */
  low: number;
  loading: boolean;
  /** m/s over the floor. */
  speed: number;
  /** Their own clock, s. */
  time: number;
}

/** Both hands at a gun that points along `way`; `at` is the right wrist, `up` where the thumb is. */
export function grip(at: Vec, way: Vec, up: Vec, side: Vec): { left: HandAt; right: HandAt } {
  const on = (a: number, b: number, c: number): Vec => [0, 1, 2].map((i) => at[i] + a * way[i] + b * up[i] + c * side[i]) as unknown as Vec;
  const mix = (a: number, b: number, c: number): Vec => [0, 1, 2].map((i) => a * way[i] + b * up[i] + c * side[i]) as unknown as Vec;
  return {
    right: { at, share: 1, hold: held(way, side), fingers: FIRM },
    left: { at: on(-0.012, -0.05, 0.085), share: 1, hold: held(mix(0.86, 0.12, -0.5), mix(-0.5, 0.1, -0.86)), fingers: [0.3, 0.9, 1.05, 1.1, 1.1] },
  };
}

const wave = (t: number, every: number) => Math.sin((2 * Math.PI * t) / every);
/** 0 most of the time, and 1 for a while once every `every` seconds. */
const now = (t: number, every: number, share: number) => {
  const x = ((t / every) % 1) / share;
  return x < 1 ? Math.min(1, 4 * x, 4 * (1 - x)) : 0;
};

/** So far the knees of somebody afloat come up, m: that is how the body rests when nothing pulls at it. */
export const AFLOAT = 0.3;

/** Afloat: the arms rise before the chest by themselves. With `pulls` one hand after the other takes hold ahead and passes
 *  the bar down along the body; `along`: how far they have come, m. */
export function drift(sex: "f" | "m", t: number, pulls: number, along: number): Doing {
  const high = SHOULDER[sex] - AFLOAT;
  const arm = (k: 1 | -1): HandAt => {
    const rest: Vec = [k * (0.3 + 0.02 * wave(t + k, 5.3)), high - 0.17 + 0.025 * wave(t + 2 * k, 4.1), 0.37 + 0.02 * wave(t, 6.7)];
    const x = ((along / 1.1 + (k > 0 ? 0 : 0.5)) % 1 + 1) % 1;
    // Two thirds of the time it holds on and moves back, then it swings ahead again.
    const back = x < 0.66 ? x / 0.66 : 1 - (x - 0.66) / 0.34;
    const s = back * back * (3 - 2 * back);
    const pull: Vec = [k * 0.24, high + 0.2 - 0.5 * s, 0.5 - 0.22 * s];
    const at = rest.map((r, i) => r + (pull[i] - r) * pulls) as unknown as Vec;
    const firm = pulls * (x < 0.66 ? 1 : 0.35);
    return {
      at, share: 1, hold: held([k * (-0.35 + 0.1 * pulls), 0.35 + 0.4 * pulls, 0.85], [-0.55 * k * (1 - pulls), -0.8, 0.2 + 0.4 * pulls]),
      fingers: LOOSE.map((l, i) => l + (FIRM[i] - l) * firm),
    };
  };
  return { left: arm(1), right: arm(-1), low: AFLOAT, lean: [0.12, 0] };
}

/** On a ladder: left hand and right foot hold on while the others go one rung on, then the other way round. `y`: how high
 *  the feet are in the axes in which the rungs are multiples of `rung`; `far`: from the body to the ladder, m. */
export function climb(y: number, rung: number, far: number, share: number): Doing {
  const round = 2 * rung;
  /** How high above the feet a hand or foot is that takes hold `high` above them. */
  const above = (first: boolean, high: number) => {
    const turn = y / round + (first ? 0 : 0.5);
    const x = turn - Math.floor(turn);
    // A little more than half the time it holds on.
    const t = Math.max(0, (x - 0.55) / 0.45);
    const swings = t * t * (3 - 2 * t);
    return { up: high + round * (swings - x), off: Math.sin(Math.PI * t) };
  };
  const hand = (k: 1 | -1): HandAt => {
    const { up, off } = above(k > 0, 6 * rung);
    return {
      at: [k * 0.14, up - 0.05, far - 0.065 - 0.07 * off], share, hold: held([-0.05 * k, 0.85, 0.5], [0, -0.5, 0.85]),
      fingers: FIRM.map((f) => f * (1 - 0.7 * off)),
    };
  };
  const foot = (k: 1 | -1): Vec => {
    const { up, off } = above(k < 0, rung);
    return [k * 0.1, up + 0.1, far - 0.1 - 0.1 * off];
  };
  return { left: hand(1), right: hand(-1), feet: { left: foot(1), right: foot(-1), share }, low: 0.07 * share, lean: [0.06 * share, 0] };
}

/** Answers what the limbs do and what is in the right hand. */
export function stance(s: Stance): Doing & { holds?: "gun" | "cup" } {
  const { sex, low, time: t } = s;
  const sink = SINK * low;
  const high = SHOULDER[sex] - sink * 1.12;
  const down = { low: sink, lean: [BOW * low, 0] as const };
  const side: Vec = [1, 0, 0];
  switch (s.doing) {
    case PersonDoing.Aim:
    case PersonDoing.Guard: {
      // Ready is lower than aimed, and the muzzle looks at the floor ahead. Looking down or ducked the arms reach less far.
      const aims = s.doing === PersonDoing.Aim;
      const a = aims ? s.pitch : -0.62;
      const way: Vec = [0, Math.sin(a), Math.cos(a)];
      const up: Vec = [0, Math.cos(a), -Math.sin(a)];
      const [far, rise] = aims ? [0.37 + 0.2 * Math.min(0, a) - 0.07 * Math.min(1, 2 * low), 0.09] : [0.3, -0.16];
      const hands = grip([-0.03 + (aims ? 0 : 0.02), high + far * way[1] + rise * up[1], 0.06 + far * way[2] + rise * up[2]], way, up, side);
      if (s.loading) {
        // The left hand gets a magazine from the belt.
        const k = 0.5 + 0.5 * wave(t, 1.1);
        const [x, y, z] = hands.left.at;
        hands.left = { ...hands.left, at: [x + 0.12 * k, y + (high - 0.42 - y) * k, z + (0.1 - z) * k] };
      }
      return { ...hands, ...down, holds: "gun" };
    }
    case PersonDoing.Yield:
      return {
        left: { at: [0.27, high + 0.24, 0.12], share: 1, hold: held([0.1, 1, 0], [0, 0, 1]), fingers: [0, 0.1, 0.1, 0.1, 0.1] },
        right: { at: [-0.27, high + 0.24, 0.12], share: 1, hold: held([-0.1, 1, 0], [0, 0, 1]), fingers: [0, 0.1, 0.1, 0.1, 0.1] },
      };
    case PersonDoing.Down:
      return {
        left: { at: [0.46, high - 0.35, 0.02], share: 1, fingers: LOOSE }, right: { at: [-0.4, high + 0.12, 0.06], share: 1, fingers: LOOSE },
      };
    case PersonDoing.Work: {
      // Over the keys, one hand after the other, and now and then both rest.
      const busy = 1 - now(t, 9, 0.3);
      const key = (phase: number): Vec => [0.15 + 0.05 * wave(t + phase, 1.7), 1.03 + 0.012 * busy * wave(t + phase, 0.31), 0.4 + 0.03 * wave(t + phase, 2.3)];
      const [l, r] = [key(0), key(1.1)];
      return {
        left: { at: l, share: 1, hold: held([-0.1, -0.12, 1], [0, -1, -0.1]), fingers: [0.2, 0.45, 0.5, 0.5, 0.5] },
        right: { at: [-r[0], r[1], r[2]], share: 1, hold: held([0.1, -0.12, 1], [0, -1, -0.1]), fingers: [0.2, 0.45, 0.5, 0.5, 0.5] },
        lean: [0.12, 0],
      };
    }
    case PersonDoing.Drink: {
      const k = now(t, 8, 0.36);
      const e = k * k * (3 - 2 * k);
      const at: Vec = [-0.17 + 0.11 * e, 1.08 + (high + 0.14 - 1.08) * e, 0.27 - 0.02 * e];
      return { right: { at, share: 1, hold: held([0.75, 0.1 + 0.2 * e, 0.6], [0.6, 0, -0.75]), fingers: [0.3, 0.75, 0.8, 0.85, 0.85] }, holds: "cup" };
    }
    case PersonDoing.Talk: {
      // Whoever has something to say uses a hand for it.
      const k = now(t, 7, 0.5);
      const beat = 0.035 * wave(t, 0.9);
      return k > 0 ? {
        right: { at: [-0.2 + beat, 1.12 + beat, 0.3], share: k, hold: held([0.3, 0.25, 1], [0.5, 0.85, 0]), fingers: [0.1, 0.2, 0.25, 0.3, 0.35] },
      } : {};
    }
    case PersonDoing.Brace: {
      // Bent, wide, both hands around a bar at the wall
      const shake = 0.006 * wave(t, 0.23);
      const bar = (k: number): HandAt => ({ at: [k * 0.26, high - 0.32 + shake, 0.4], share: 1, hold: held([-0.2 * k, 0.1, 1], [0, -1, 0]), fingers: FIRM });
      return { left: bar(1), right: bar(-1), low: 0.24, lean: [0.34, 0.05 * wave(t, 1.9)] };
    }
    case PersonDoing.Sit: {
      const [x, y, z] = LAP[sex];
      const palm = (k: number): HandAt => ({ at: [k * x, y, z + 0.05], share: 1, hold: held([-0.35 * k, -0.1, 1], [0, -1, 0]), fingers: LOOSE });
      return { left: palm(1), right: palm(-1) };
    }
    default:
      return down;
  }
}
