// Rays against triangles for the light worked out beforehand (bake-light.ts): a tree of boxes in flat arrays.

const LEAF = 4;

export class Triangles {
  /** Per triangle its first corner and two edges, in the order of the tree. */
  private readonly at: Float64Array;
  readonly normal: Float64Array;
  /** What each is made of. */
  readonly of: Int32Array;
  private readonly box: number[] = [];
  /** Of a node: first triangle and number of them, or -1 and the second child. */
  private readonly node: number[] = [];
  /** The last hit: how far, which triangle, and whether from behind. */
  t = 0;
  hit = -1;
  behind = false;

  constructor(corners: ArrayLike<number>, of: ArrayLike<number>) {
    const n = of.length;
    const order = Array.from({ length: n }, (_, i) => i);
    const middle = new Float64Array(3 * n);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) middle[3 * i + k] = (corners[9 * i + k] + corners[9 * i + 3 + k] + corners[9 * i + 6 + k]) / 3;
    this.build(corners, middle, order, 0, n);
    this.at = new Float64Array(9 * n);
    this.normal = new Float64Array(3 * n);
    this.of = new Int32Array(n);
    order.forEach((from, i) => {
      const [a, b] = [9 * from, 9 * i];
      for (let k = 0; k < 3; k++) {
        this.at[b + k] = corners[a + k];
        this.at[b + 3 + k] = corners[a + 3 + k] - corners[a + k];
        this.at[b + 6 + k] = corners[a + 6 + k] - corners[a + k];
      }
      const [ux, uy, uz, vx, vy, vz] = this.at.subarray(b + 3, b + 9);
      const m = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const long = Math.hypot(...m) || 1;
      for (let k = 0; k < 3; k++) this.normal[3 * i + k] = m[k] / long;
      this.of[i] = of[from];
    });
  }

  private build(corners: ArrayLike<number>, middle: Float64Array, order: number[], from: number, to: number): void {
    const me = this.node.length / 2;
    const [lo, hi, mlo, mhi] = [[1e9, 1e9, 1e9], [-1e9, -1e9, -1e9], [1e9, 1e9, 1e9], [-1e9, -1e9, -1e9]];
    for (let i = from; i < to; i++) {
      for (let k = 0; k < 9; k++) {
        const x = corners[9 * order[i] + k];
        if (x < lo[k % 3]) lo[k % 3] = x;
        if (x > hi[k % 3]) hi[k % 3] = x;
      }
      for (let k = 0; k < 3; k++) {
        const x = middle[3 * order[i] + k];
        if (x < mlo[k]) mlo[k] = x;
        if (x > mhi[k]) mhi[k] = x;
      }
    }
    this.box.push(...lo, ...hi);
    const wide = mhi.map((x, k) => x - mlo[k]);
    const axis = wide.indexOf(Math.max(...wide));
    if (to - from <= LEAF || wide[axis] < 1e-9) {
      this.node.push(from, to - from);
      return;
    }
    this.node.push(-1, 0);
    // In the middle of the space; where all lie on one side, in the middle of the list
    const cut = (mlo[axis] + mhi[axis]) / 2;
    const part = order.slice(from, to);
    const left = part.filter((i) => middle[3 * i + axis] < cut);
    const right = part.filter((i) => middle[3 * i + axis] >= cut);
    [...left, ...right].forEach((x, i) => (order[from + i] = x));
    const mid = from + left.length;
    this.build(corners, middle, order, from, mid);
    this.node[2 * me + 1] = this.node.length / 2;
    this.build(corners, middle, order, mid, to);
  }

  private readonly stack = new Int32Array(128);

  /** The nearest triangle along a ray up to `far`; with `any`, whether there is one at all. */
  cast(x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number, any = false): boolean {
    const { box, node, at, stack } = this;
    const [ix, iy, iz] = [1 / dx, 1 / dy, 1 / dz];
    this.hit = -1;
    this.t = far;
    let top = 0;
    stack[top++] = 0;
    while (top > 0) {
      const n = stack[--top];
      const b = 6 * n;
      let a0 = (box[b] - x) * ix, a1 = (box[b + 3] - x) * ix;
      let near = Math.min(a0, a1), end = Math.max(a0, a1);
      a0 = (box[b + 1] - y) * iy; a1 = (box[b + 4] - y) * iy;
      near = Math.max(near, Math.min(a0, a1)); end = Math.min(end, Math.max(a0, a1));
      a0 = (box[b + 2] - z) * iz; a1 = (box[b + 5] - z) * iz;
      near = Math.max(near, Math.min(a0, a1)); end = Math.min(end, Math.max(a0, a1));
      if (!(end >= Math.max(near, 0)) || near > this.t) continue;
      const from = node[2 * n];
      if (from < 0) {
        stack[top++] = node[2 * n + 1];
        stack[top++] = n + 1;
        continue;
      }
      for (let i = from; i < from + node[2 * n + 1]; i++) {
        const q = 9 * i;
        const ux = at[q + 3], uy = at[q + 4], uz = at[q + 5], vx = at[q + 6], vy = at[q + 7], vz = at[q + 8];
        const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx;
        const det = ux * px + uy * py + uz * pz;
        if (Math.abs(det) < 1e-12) continue;
        const sx = x - at[q], sy = y - at[q + 1], sz = z - at[q + 2];
        const u = (sx * px + sy * py + sz * pz) / det;
        if (u < 0 || u > 1) continue;
        const wx = sy * uz - sz * uy, wy = sz * ux - sx * uz, wz = sx * uy - sy * ux;
        const v = (dx * wx + dy * wy + dz * wz) / det;
        if (v < 0 || u + v > 1) continue;
        const t = (vx * wx + vy * wy + vz * wz) / det;
        if (t <= 1e-4 || t >= this.t) continue;
        if (any) return true;
        this.t = t;
        this.hit = i;
        this.behind = det < 0;
      }
    }
    return this.hit >= 0;
  }
}
