// Scale and directions of the hologram map (scope.ts), without graphics.
import { Matrix4, Quaternion, Vector3 } from "three";

/** How far things on the edge are away, m; the map takes the next larger one. */
const RANGES = [60, 90, 140, 200, 300, 500, 1000, 2000, 3500, 5000, 10_000];

export const rangeFor = (metres: number): number => RANGES.find((r) => r >= metres) ?? RANGES[RANGES.length - 1];

export const rangeText = (m: number): string => (m < 1000 ? `${m} m` : `${(m / 1000).toLocaleString("de-DE")} km`);

/** Fights stretch from metres to kilometres: near things get more room. 0 at the ship, 1 at `range`. */
export const squeeze = (metres: number, range: number, near = 350): number =>
  Math.min(1, Math.log1p(metres / near) / Math.log1p(range / near));

/** The ship's frame (x ahead, y up, z right) in the map's (right, up, towards the viewer). */
export const toMap = (v: Vector3): Vector3 => new Vector3(v.z, v.y, -v.x);

/** Steps of the hologram's scale in a fight, m; a tap takes the next. */
const STEPS = [5000, 10_000, 500, 1500];

export const stepFor = (taps: number): number => STEPS[taps % STEPS.length];

/** Rotation from a map frame (x ahead, y up, z right) into the fight's frame. `orbit`: ahead
 *  along the orbit, up away from the Earth, as given by `local`. `ecliptic`: up is the ecliptic's north and ahead is
 *  the orbit's direction as far as it lies in the ecliptic. */
export function axesFor(kind: "ship" | "orbit" | "ecliptic", attitude: Quaternion, north: Vector3,
  local = new Quaternion()): Quaternion {
  if (kind === "ship") return attitude.clone();
  if (kind === "orbit") return local.clone();
  const ahead = new Vector3(1, 0, 0).applyQuaternion(local);
  ahead.addScaledVector(north, -ahead.dot(north)).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(ahead, north, ahead.clone().cross(north)));
}
