// Scale and directions of the hologram map (scope.ts), without graphics.
import { Vector3 } from "three";

/** How far things on the edge are away, m; the map takes the next larger one. */
const RANGES = [60, 90, 140, 200, 300, 500, 1000, 2000, 3500, 5000, 10_000];

export const rangeFor = (metres: number): number => RANGES.find((r) => r >= metres) ?? RANGES[RANGES.length - 1];

export const rangeText = (m: number): string => (m < 1000 ? `${m} m` : `${(m / 1000).toLocaleString("de-DE")} km`);

/** Fights stretch from metres to kilometres: near things get more room. 0 at the ship, 1 at `range`. */
export const squeeze = (metres: number, range: number, near = 350): number =>
  Math.min(1, Math.log1p(metres / near) / Math.log1p(range / near));

/** The ship's frame (x ahead, y up, z right) in the map's (right, up, towards the viewer). */
export const toMap = (v: Vector3): Vector3 => new Vector3(v.z, v.y, -v.x);
