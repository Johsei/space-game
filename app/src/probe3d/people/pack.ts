// Files with people (AP-34), written by tools/make_people.py: a header in JSON and arrays, packed with
// gzip. Format: docs/FORMATE.md. Plain data, no three.js.

/** Where an array lies in the file. */
interface At {
  type: "uint8" | "int8" | "uint16" | "int16";
  at: number;
  n: number;
}

export interface MeshHead {
  low: number[];
  size: number[];
  place: At;
  normal: At;
  uv: At;
  bones: At;
  weights: At;
  ao: At;
  index: At;
}

/** One surface at rest. Four bones pull at each vertex; `ao` says how open it lies, 0..255. */
export interface Shape {
  place: Float32Array;
  normal: Float32Array;
  uv: Float32Array;
  bones: Uint8Array;
  weights: Uint8Array;
  ao: Uint8Array;
  index: Uint16Array | Uint32Array;
}

/** The skeleton at rest: each bone against its parent, parents first. */
export interface Frame {
  names: string[];
  parents: number[];
  at: Float32Array;
  turn: Float32Array;
}

/** A recorded motion: `poses` moments, `rate` per second. Bones not in `turn` keep `still`; only
 *  the bones in `move` (hips, face) also shift against the rest pose. */
export interface Motion {
  poses: number;
  rate: number;
  /** Of walking: how far one gets in a round, m. */
  stride?: number;
  turn: number[];
  turns: Int16Array;
  fixed: number[];
  still: Int16Array;
  move: number[];
  shifts: Int16Array;
}

interface MotionHead {
  poses: number;
  rate: number;
  stride?: number;
  turn: number[];
  fixed: number[];
  move: number[];
  turns: At;
  still: At;
  shifts: At;
}

const TYPES = { uint8: Uint8Array, int8: Int8Array, uint16: Uint16Array, int16: Int16Array };

export class Pack {
  private constructor(readonly head: Record<string, unknown>, private readonly data: ArrayBuffer) {}

  static async open(file: ArrayBuffer): Promise<Pack> {
    const first = new Uint8Array(file, 0, 2);
    // A server may already have unpacked it.
    const plain = first[0] === 0x1f && first[1] === 0x8b
      ? await new Response(new Blob([file]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()
      : file;
    const n = new DataView(plain).getUint32(0, true);
    return new Pack(JSON.parse(new TextDecoder().decode(new Uint8Array(plain, 4, n))) as Record<string, unknown>, plain.slice(4 + n));
  }

  private array<T extends Uint8Array | Int8Array | Uint16Array | Int16Array>(a: At): T {
    return new TYPES[a.type](this.data, a.at, a.n) as unknown as T;
  }

  frame(): Frame {
    const h = this.head as unknown as { names: string[]; parents: number[]; at: number[]; turn: number[] };
    return { names: h.names, parents: h.parents, at: new Float32Array(h.at), turn: new Float32Array(h.turn) };
  }

  shape(key: string): Shape | undefined {
    const h = this.head[key] as MeshHead | undefined;
    if (!h) return undefined;
    const p = this.array<Uint16Array>(h.place);
    const place = Float32Array.from(p, (x, i) => h.low[i % 3] + (x / 65535) * h.size[i % 3]);
    const normal = Float32Array.from(this.array<Int8Array>(h.normal), (x) => x / 127);
    const uv = Float32Array.from(this.array<Uint16Array>(h.uv), (x) => x / 65535);
    return { place, normal, uv, bones: this.array(h.bones), weights: this.array(h.weights), ao: this.array(h.ao), index: this.array<Uint16Array>(h.index) };
  }

  motions(): Record<string, Motion> {
    const all = this.head.moves as Record<string, MotionHead>;
    return Object.fromEntries(Object.entries(all).map(([key, m]) => [key, {
      ...m, still: this.array<Int16Array>(m.still),
      turns: summed(this.array(m.turns), m.turn.length * 4), shifts: summed(this.array(m.shifts), m.move.length * 3),
    }]));
  }
}

/** Undoes the differences from pose to pose. */
function summed(d: Int16Array, wide: number): Int16Array {
  const out = new Int16Array(d);
  for (let i = wide; i < out.length; i++) out[i] += out[i - wide];
  return out;
}

/** Four triangles for each one, bulged so that outlines look round (Phong tessellation). Costs no
 *  download; for phones that can afford it. */
export function refine(s: Shape, bulge = 0.7): Shape {
  const n = s.place.length / 3;
  const smooth = meanNormals(s);
  const place = [...s.place];
  const normal = [...s.normal];
  const uv = [...s.uv];
  const bones = [...s.bones];
  const weights = [...s.weights];
  const ao = [...s.ao];
  const index: number[] = [];
  const middle = new Map<number, number>();
  const between = (a: number, b: number): number => {
    const key = a < b ? a * n + b : b * n + a;
    const known = middle.get(key);
    if (known !== undefined) return known;
    const i = place.length / 3;
    middle.set(key, i);
    // Halfway, pulled towards the tangent planes of both ends
    const pull = [0, 0, 0];
    const d = [0, 1, 2].map((k) => (s.place[3 * b + k] - s.place[3 * a + k]) / 2);
    const [da, db] = [a, b].map((v, side) => (side ? -1 : 1) * (d[0] * smooth[3 * v] + d[1] * smooth[3 * v + 1] + d[2] * smooth[3 * v + 2]));
    for (let k = 0; k < 3; k++) pull[k] = -(da * smooth[3 * a + k] + db * smooth[3 * b + k]) / 2;
    for (let k = 0; k < 3; k++) place.push(s.place[3 * a + k] + d[k] + bulge * pull[k]);
    const m = [0, 1, 2].map((k) => s.normal[3 * a + k] + s.normal[3 * b + k]);
    const long = Math.hypot(...m) || 1;
    normal.push(...m.map((x) => x / long));
    uv.push((s.uv[2 * a] + s.uv[2 * b]) / 2, (s.uv[2 * a + 1] + s.uv[2 * b + 1]) / 2);
    ao.push((s.ao[a] + s.ao[b]) / 2);
    const pulls = new Map<number, number>();
    for (const v of [a, b]) for (let k = 0; k < 4; k++) pulls.set(s.bones[4 * v + k], (pulls.get(s.bones[4 * v + k]) ?? 0) + s.weights[4 * v + k]);
    const top = [...pulls].sort((x, y) => y[1] - x[1]).slice(0, 4);
    const sum = top.reduce((x, [, w]) => x + w, 0);
    const w = top.map(([, x]) => Math.round((x / sum) * 255));
    w[0] += 255 - w.reduce((x, y) => x + y, 0);
    for (let k = 0; k < 4; k++) {
      bones.push(top[k]?.[0] ?? 0);
      weights.push(w[k] ?? 0);
    }
    return i;
  };
  for (let t = 0; t < s.index.length; t += 3) {
    const [a, b, c] = [s.index[t], s.index[t + 1], s.index[t + 2]];
    const [ab, bc, ca] = [between(a, b), between(b, c), between(c, a)];
    index.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca);
  }
  return {
    place: new Float32Array(place), normal: new Float32Array(normal), uv: new Float32Array(uv), bones: new Uint8Array(bones),
    weights: new Uint8Array(weights), ao: new Uint8Array(ao), index: place.length / 3 > 65535 ? new Uint32Array(index) : new Uint16Array(index),
  };
}

/** Normals that are equal for all vertices at the same place, or seams would tear open. */
function meanNormals(s: Shape): Float32Array {
  const sums = new Map<string, [number, number, number]>();
  const key = (i: number) => `${s.place[3 * i].toFixed(4)},${s.place[3 * i + 1].toFixed(4)},${s.place[3 * i + 2].toFixed(4)}`;
  const n = s.place.length / 3;
  for (let i = 0; i < n; i++) {
    const sum = sums.get(key(i)) ?? [0, 0, 0];
    for (let k = 0; k < 3; k++) sum[k] += s.normal[3 * i + k];
    sums.set(key(i), sum);
  }
  const out = new Float32Array(s.normal.length);
  for (let i = 0; i < n; i++) {
    const sum = sums.get(key(i))!;
    const long = Math.hypot(...sum) || 1;
    for (let k = 0; k < 3; k++) out[3 * i + k] = sum[k] / long;
  }
  return out;
}
