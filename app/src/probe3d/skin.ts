// The outside of a model as plain triangles, to find the place where something hit it. The core calculates with a few
// balls; the picture needs the plate that is really there. Plain logic, no three.js.

export type P3 = [number, number, number];

/** Thickness of the slices along y in which triangles are looked up, m. */
const SLICE = 2;

export class Skin {
  private readonly slices = new Map<number, number[]>();

  /** Corners and triangles in the axes of the model, normals outwards by the order of the corners. */
  constructor(private readonly at: ArrayLike<number>, private readonly index: ArrayLike<number>) {
    for (let t = 0; t < index.length; t += 3) {
      const y = [0, 1, 2].map((k) => at[3 * index[t + k] + 1]);
      for (let s = Math.floor(Math.min(...y) / SLICE); s <= Math.floor(Math.max(...y) / SLICE); s++) {
        const list = this.slices.get(s);
        if (list) list.push(t);
        else this.slices.set(s, [t]);
      }
    }
  }

  private corner(i: number): P3 {
    const k = 3 * this.index[i];
    return [this.at[k], this.at[k + 1], this.at[k + 2]];
  }

  /** The first plate on the way `way` (length 1), within `reach` m before and behind `near`, and which way it faces. */
  meet(near: P3, way: P3, reach: number): { at: P3; out: P3 } | undefined {
    const from: P3 = [near[0] - way[0] * reach, near[1] - way[1] * reach, near[2] - way[2] * reach];
    const [y0, y1] = [from[1], from[1] + 2 * reach * way[1]];
    let best = 2 * reach;
    let out: P3 | undefined;
    for (let s = Math.floor(Math.min(y0, y1) / SLICE); s <= Math.floor(Math.max(y0, y1) / SLICE); s++) {
      for (const t of this.slices.get(s) ?? []) {
        const [a, b, c] = [this.corner(t), this.corner(t + 1), this.corner(t + 2)];
        const [e, f] = [sub(b, a), sub(c, a)];
        const n = cross(e, f);
        const facing = dot(n, way);
        // Only what looks at whoever comes; a plate seen edge on is no target.
        if (facing >= -1e-9) continue;
        const d = dot(sub(a, from), n) / facing;
        if (d < 0 || d >= best) continue;
        const p: P3 = [from[0] + way[0] * d, from[1] + way[1] * d, from[2] + way[2] * d];
        const inside = (u: P3, v: P3) => dot(cross(sub(v, u), sub(p, u)), n) >= 0;
        if (!inside(a, b) || !inside(b, c) || !inside(c, a)) continue;
        best = d;
        const size = Math.hypot(...n);
        out = [n[0] / size, n[1] / size, n[2] / size];
      }
    }
    return out && { at: [from[0] + way[0] * best, from[1] + way[1] * best, from[2] + way[2] * best], out };
  }
}

const sub = (a: P3, b: P3): P3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const dot = (a: P3, b: P3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: P3, b: P3): P3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
