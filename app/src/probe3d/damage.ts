// Where a ship shows its hits. Plain logic, no three.js: how many wounds a hull has follows from
// the core's number alone, so a player who joins later sees the same battered ship.

export interface WoundPlace {
  /** On the model: nose along y, metres. */
  at: readonly [number, number, number];
  /** Out of the hull, length 1. */
  out: readonly [number, number, number];
}

const S = Math.SQRT1_2;

/** How many wounds a ship can show. */
export const WOUNDS = 8;

/** The Kestrel's: tanks, containers, habitat, radiators; in the order in which they show without
 *  a better idea. Those of the other classes lie on their hulls, see ships.ts. */
export const WOUND_PLACES: readonly WoundPlace[] = [
  { at: [7.24 * S, -5.2, 7.24 * S], out: [S, 0, S] },
  { at: [-6.34, 10.2, 1.5], out: [-1, 0, 0] },
  { at: [-9.6, -16.8, 0.1], out: [0, 0, 1] },
  { at: [1.4, 8, 6.34], out: [0, 0, 1] },
  { at: [-7.24 * S, -3.6, -7.24 * S], out: [-S, 0, -S] },
  { at: [4.02, 16.6, 0], out: [1, 0, 0] },
  { at: [6.34, 4.1, 0], out: [1, 0, 0] },
  { at: [11.4, -15.2, -0.1], out: [0, 0, -1] },
];

/** How many wounds a hull of this strength (1 whole, 0 lost) has. */
export function woundCount(hull: number): number {
  if (hull > 0.93) return 0;
  return Math.min(WOUNDS, Math.ceil((1 - hull) * WOUNDS));
}

/** The next place to break open: the free one nearest to the hit, or simply the next. */
export function nextWound(open: readonly number[], hit?: readonly [number, number, number],
  places: readonly WoundPlace[] = WOUND_PLACES): number | undefined {
  const free = places.map((_, i) => i).filter((i) => !open.includes(i));
  if (!hit) return free[0];
  const far = (i: number) => Math.hypot(...places[i].at.map((x, k) => x - hit[k]));
  return free.sort((a, b) => far(a) - far(b))[0];
}

/** How hard gas still blows out of a wound after `age` seconds, 0 to 1: the tank behind it empties. */
export const leak = (age: number): number => (age > 45 ? 0 : Math.exp(-age / 14));
