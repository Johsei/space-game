// What lies under a hole in a hull: a dark space that follows the plates around the hole, and before it frames and stringers,
// torn off and bent inwards. Built for each hole by feeling for the plates around it. Plain logic, no three.js.
import { cross, dot, type P3, type Skin } from "./skin";

/** Corners against the middle of the hole, in the axes of the model. `what`: 0 the dark space, 1 frames. */
export interface Pit {
  at: number[];
  out: number[];
  what: number[];
  index: number[];
}

const SIDES = 24;
/** Where one feels for the plates around the middle, in radii of the hole. The edge is ragged and reaches a little beyond 1. */
const FELT = [0.35, 0.7, 1, 1.22] as const;
/** Rings of the dark space from outside: number of `FELT`, and which share of its depth they have. */
const RINGS: readonly [felt: number, deep: number][] = [[3, 0], [2, 0.45], [1, 0.9], [0, 1]];
const GAP = 0.06;
/** From outside one feels for plates at most so high above the middle, m, and as deep below it. */
const FEEL = 2.5;
/** What is thinner than this is not hollow: one looks through, m. */
export const THIN = 0.5;
const DEEPEST = 2.4;
/** Distance of stringers and of frames, width and height of each, m. */
const GRID = [0.62, 0.95] as const;
const BAR = [0.05, 0.16] as const;

const add = (a: P3, b: P3, k: number): P3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const unit = (a: P3): P3 => {
  const n = Math.hypot(...a) || 1;
  return [a[0] / n, a[1] / n, a[2] / n];
};

/** Repeats itself for the same number. */
const dice = (x: number): number => {
  const s = Math.sin(x * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

/** For a hole of radius `r` at `at` in plates that look along `out`; nothing where there is no room behind them. */
export function pitOf(skin: Skin, at: P3, out: P3, r: number, seed: number): Pit | undefined {
  const into: P3 = [-out[0], -out[1], -out[2]];
  // The next plate behind this one that looks the other way
  const half = (DEEPEST + 0.2) / 2;
  const back = skin.meet(add(at, out, -half - 0.02), out, half);
  const room = back ? Math.abs(dot([back.at[0] - at[0], back.at[1] - at[1], back.at[2] - at[2]], out)) : Infinity;
  if (room < THIN) return undefined;
  const deep = Math.min(DEEPEST, 0.5 + r, room - 0.12);
  // Along the ship, and around it
  const axis: P3 = Math.abs(out[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const v = unit(cross(out, axis));
  const u = cross(v, out);
  /** How far the plates have gone down around the middle. */
  const rim = Array.from({ length: SIDES }, (_, i) => {
    const a = (i / SIDES) * 2 * Math.PI;
    const way = add([u[0] * Math.cos(a), u[1] * Math.cos(a), u[2] * Math.cos(a)], v, Math.sin(a));
    let last = 0;
    const down = FELT.map((k) => {
      const met = skin.meet(add(at, way, k * r), into, FEEL);
      const low = met ? -dot([met.at[0] - at[0], met.at[1] - at[1], met.at[2] - at[2]], out) : last + 0.3 * r;
      // Past the edge of a plate what lies far behind it does not count, and neither does what stands on it.
      return (last = Math.max(0, Math.min(low, last + 0.5 * r)));
    });
    return { way, down };
  });
  /** How far below the middle the plate lies there. */
  const sag = (x: number, y: number): number => {
    const d = Math.hypot(x, y) / r;
    const { down } = rim[Math.round(((Math.atan2(y, x) / (2 * Math.PI) + 1) % 1) * SIDES) % SIDES];
    const k = FELT.findIndex((f) => f >= d);
    if (k < 0) return down[FELT.length - 1];
    const [from, to] = [k ? FELT[k - 1] : 0, FELT[k]];
    const was = k ? down[k - 1] : 0;
    return was + ((down[k] - was) * (d - from)) / (to - from);
  };
  const pit: Pit = { at: [], out: [], what: [], index: [] };
  const corner = (p: P3, n: P3, what: number): number => {
    pit.at.push(...p);
    pit.out.push(...n);
    pit.what.push(what);
    return pit.what.length - 1;
  };
  const under = (down: number, share: number): number => Math.min(room - 0.1, down + GAP + share * deep);
  for (const [k, [felt, share]] of RINGS.entries()) {
    const far = FELT[felt] * r;
    rim.forEach(({ way, down }, i) => {
      const n = unit(add([-way[0], -way[1], -way[2]], out, 0.3 + 2 * share));
      corner(add([way[0] * far, way[1] * far, way[2] * far], out, -under(down[felt], share)), n, 0);
      if (k === 0) return;
      const [a, b, c, d] = [(k - 1) * SIDES + i, (k - 1) * SIDES + ((i + 1) % SIDES), k * SIDES + i, k * SIDES + ((i + 1) % SIDES)];
      pit.index.push(a, b, c, b, d, c);
    });
  }
  const floor = corner([-out[0] * under(0, 1), -out[1] * under(0, 1), -out[2] * under(0, 1)], out, 0);
  for (let i = 0; i < SIDES; i++) pit.index.push((RINGS.length - 1) * SIDES + i, (RINGS.length - 1) * SIDES + ((i + 1) % SIDES), floor);
  // Frames: as far as they still stand, bent inwards where they were torn.
  const bar = (along: P3, beside: P3, off: number, turned: boolean, number: number): void => {
    const long = Math.sqrt(Math.max(0, (1.15 * r) ** 2 - off * off));
    if (long < 0.15) return;
    const torn = Math.max(0, Math.sqrt(Math.max(0, (r * 0.8) ** 2 - off * off)));
    for (const side of [-1, 1]) {
      const end = torn * (0.25 + 0.75 * dice(seed + number * 3.7 + side));
      const steps = Math.max(2, Math.ceil((long - end) / 0.28));
      let last: number[] | undefined;
      for (let s = 0; s <= steps; s++) {
        const t = long - ((long - end) * s) / steps;
        const [x, y] = turned ? [off, side * t] : [side * t, off];
        const bend = Math.max(0, 1 - (t - end) / (0.55 * r)) ** 2 * (0.25 + 0.35 * dice(seed + number * 9.1 + side)) * r;
        const low = Math.min(deep - 0.1, sag(x, y) + 0.1 + bend);
        const middle = add([along[0] * side * t + beside[0] * off, along[1] * side * t + beside[1] * off, along[2] * side * t + beside[2] * off], out, -low);
        const [wide, high] = BAR;
        const top = (k: number): P3 => add(middle, beside, k * wide);
        const foot = (k: number): P3 => add(top(k), out, -high);
        const other: P3 = [-beside[0], -beside[1], -beside[2]];
        const now = [corner(top(-1), out, 1), corner(top(1), out, 1), corner(top(1), beside, 1), corner(foot(1), beside, 1), corner(foot(-1), other, 1), corner(top(-1), other, 1)];
        if (last) for (const k of [0, 2, 4]) pit.index.push(last[k], last[k + 1], now[k], last[k + 1], now[k + 1], now[k]);
        last = now;
      }
    }
  };
  const many = (every: number) => Math.floor((1.1 * r) / every);
  for (let i = -many(GRID[0]); i <= many(GRID[0]); i++) bar(u, v, (i + 0.3 * dice(seed)) * GRID[0], false, i);
  for (let i = -many(GRID[1]); i <= many(GRID[1]); i++) bar(v, u, (i + 0.5 * dice(seed + 5)) * GRID[1], true, 40 + i);
  return pit;
}
