// Moments between two steps of the core, for smooth pictures.
import type { Quaternion, Vector } from "@/core/pilot";

export function blend(a: Vector, b: Vector, t: number): Vector {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

/** Between two attitudes one step apart a straight line is as good as an arc. */
export function turn(a: Quaternion, b: Quaternion, t: number): Quaternion {
  const s = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1;
  const q = { ...blend(a, { x: s * b.x, y: s * b.y, z: s * b.z }, t), w: a.w + (s * b.w - a.w) * t };
  const n = Math.hypot(q.x, q.y, q.z, q.w);
  return { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n };
}
