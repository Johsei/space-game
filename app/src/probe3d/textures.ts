// Surface textures of ship and station, computed at start: hull plates with seams, rivets,
// scratches and wear, crinkled foil, solar cells. Seeded, so they look the same every time.
import * as THREE from "three";

/** Small seeded generator (mulberry32). */
export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Surface {
  /** Multiplies the colour of the material. */
  map: THREE.DataTexture;
  normalMap: THREE.DataTexture;
  /** Red: occlusion, green: roughness, blue: metalness. */
  orm: THREE.DataTexture;
}

/** One tile covers this many metres of hull. */
export const TILE_M = 8;

/** Fields, woods, paths and water from above, for the country in the cylinder of Tidewater: one tile is about 400 m. */
export function country(seed: number, n: number): THREE.DataTexture {
  const rnd = random(seed);
  const [soft, fine] = [noise(rnd, 7), noise(rnd, 60)];
  const plots = Array.from({ length: 36 }, () => rnd());
  const greens = [[72, 104, 44], [96, 122, 52], [128, 132, 62], [58, 92, 42], [150, 140, 74], [84, 116, 58]];
  const data = new Uint8Array(n * n * 4);
  let sum = [0, 0, 0];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const [u, v] = [x / n, y / n];
      const w = soft(u, v);
      const f = fine(u, v);
      const [gu, gv] = [u * 6, v * 6];
      const plot = plots[Math.floor(gv) * 6 + Math.floor(gu)];
      const edge = Math.min(gu % 1, 1 - (gu % 1), gv % 1, 1 - (gv % 1));
      let c = greens[Math.floor(plot * greens.length)].map((k) => k * (0.82 + 0.36 * f));
      if (plot > 0.4 && w > 0.56) c = [38 + 30 * f, 62 + 34 * f, 30 + 16 * f]; // woods
      if (w < 0.24) c = [52, 88 + 14 * f, 104 + 18 * f]; // a pond
      else if (edge < 0.022) c = [176, 166, 146];
      data.set([...c.map((k) => Math.max(0, Math.min(255, k))), 255], 4 * (y * n + x));
      sum = sum.map((s, i) => s + (c[i] / 255) ** 2.2);
    }
  }
  const t = texture(data, n, true);
  t.userData.mean = sum.map((s) => s / (n * n));
  return t;
}

/** Tiling value noise in 0..1 with `cells` cells per side. */
function noise(rnd: () => number, cells: number): (u: number, v: number) => number {
  const g = Float32Array.from({ length: cells * cells }, rnd);
  return (u, v) => {
    const x = u * cells;
    const y = v * cells;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    let fx = x - x0;
    let fy = y - y0;
    fx = fx * fx * (3 - 2 * fx);
    fy = fy * fy * (3 - 2 * fy);
    const at = (i: number, j: number) => g[((j % cells) + cells) % cells * cells + ((i % cells) + cells) % cells];
    const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
    const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
    return a + (b - a) * fy;
  };
}

function texture(data: Uint8Array<ArrayBuffer>, n: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

const byte = (x: number) => Math.max(0, Math.min(255, Math.round(x * 255)));

/** Packs fields of n x n values; `height` is in texels. */
function pack(n: number, height: Float32Array, tint: Float32Array, rough: Float32Array, metal: Float32Array, occ: Float32Array): Surface {
  const map = new Uint8Array(n * n * 4);
  const nor = new Uint8Array(n * n * 4);
  const orm = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const dx = height[y * n + ((x + 1) % n)] - height[y * n + ((x + n - 1) % n)];
      const dy = height[((y + 1) % n) * n + x] - height[((y + n - 1) % n) * n + x];
      const l = Math.hypot(dx, dy, 2);
      nor.set([byte(0.5 - (0.5 * dx) / l), byte(0.5 - (0.5 * dy) / l), byte(0.5 + 1 / l), 255], 4 * i);
      const c = byte(tint[i]);
      map.set([c, c, c, 255], 4 * i);
      orm.set([byte(occ[i]), byte(rough[i]), byte(metal[i]), 255], 4 * i);
    }
  }
  const made = { map: texture(map, n, true), normalMap: texture(nor, n, false), orm: texture(orm, n, false) };
  // What is left of them from afar (far.ts)
  const mean = (of: (i: number) => number) => tint.reduce((s, _, i) => s + of(i), 0) / tint.length;
  const light = mean((i) => Math.max(0, Math.min(1, tint[i])) ** 2.2);
  made.map.userData.mean = [light, light, light];
  made.orm.userData.mean = [mean((i) => occ[i]), mean((i) => rough[i]), mean((i) => metal[i])];
  return made;
}

interface Rect { x: number; y: number; w: number; h: number }

/** Painted hull plates of different size with seams, rivets, scratches and grime. */
export function plating(seed: number, n: number): Surface {
  const rnd = random(seed);
  const height = new Float32Array(n * n);
  const tint = new Float32Array(n * n);
  const rough = new Float32Array(n * n);
  const metal = new Float32Array(n * n);
  const occ = new Float32Array(n * n).fill(1);
  const px = n / TILE_M;
  const rects: Rect[] = [];
  const cut = (r: Rect, depth: number) => {
    const long = Math.max(r.w, r.h);
    if (depth === 0 || long < 1.3 * px || (depth < 5 && rnd() < 0.25)) {
      rects.push(r);
      return;
    }
    const t = 0.3 + 0.4 * rnd();
    if (r.w > r.h) {
      const w = Math.round(r.w * t);
      cut({ ...r, w }, depth - 1);
      cut({ ...r, x: r.x + w, w: r.w - w }, depth - 1);
    } else {
      const h = Math.round(r.h * t);
      cut({ ...r, h }, depth - 1);
      cut({ ...r, y: r.y + h, h: r.h - h }, depth - 1);
    }
  };
  cut({ x: 0, y: 0, w: n, h: n }, 7);
  const coarse = noise(rnd, 5);
  const mid = noise(rnd, 23);
  const fine = noise(rnd, 128);
  const streak = noise(rnd, 60);
  const seam = 0.018 * px;
  for (const r of rects) {
    const shade = rnd() < 0.07 ? 0.74 : 0.88 + 0.08 * rnd();
    const lift = rnd() * 1.2;
    const plateRough = 0.42 + 0.22 * rnd();
    const bolts = rnd() < 0.7;
    const pitch = 0.22 * px;
    const inset = 0.07 * px;
    for (let y = r.y; y < r.y + r.h; y++) {
      for (let x = r.x; x < r.x + r.w; x++) {
        const i = y * n + x;
        const u = x / n;
        const v = y / n;
        const ex = Math.min(x - r.x, r.x + r.w - 1 - x);
        const ey = Math.min(y - r.y, r.y + r.h - 1 - y);
        const edge = Math.min(ex, ey);
        const grime = 0.6 * coarse(u, v) + 0.4 * mid(u, v);
        // Paint worn off along the edges.
        const worn = edge < 0.05 * px && fine(u, v) * (0.5 + grime) > 0.62 ? 1 : 0;
        const groove = Math.max(0, 1 - edge / seam);
        height[i] = lift - 2.6 * groove + 0.12 * fine(u, v);
        const run = streak(u, v * 0.12) * Math.max(0, 1 - ey / (0.9 * px));
        tint[i] = shade * (1 - 0.16 * grime - 0.12 * run) * (1 - 0.38 * groove) + 0.05 * (fine(u, v) - 0.5) - 0.12 * worn;
        rough[i] = plateRough + 0.22 * (grime - 0.5) + 0.12 * run - 0.12 * worn + 0.3 * groove;
        metal[i] = worn ? 0.9 : 0.12;
        occ[i] = 1 - 0.7 * groove;
        if (bolts && r.w > 4 * inset && r.h > 4 * inset) {
          const along = ex < ey ? y - r.y : x - r.x;
          const d = Math.hypot(edge - inset, ((along + pitch / 2) % pitch) - pitch / 2);
          const rad = 0.016 * px;
          if (d < rad) {
            height[i] += 1.1 * (1 - d / rad);
            tint[i] *= 0.9;
          }
        }
      }
    }
    // A hatch or a vent on some of the larger plates.
    if (r.w > 1.1 * px && r.h > 1.1 * px && rnd() < 0.45) {
      const w = Math.round((0.35 + 0.3 * rnd()) * px);
      const h = Math.round((0.3 + 0.3 * rnd()) * px);
      const x0 = r.x + Math.round((r.w - w) * (0.3 + 0.4 * rnd()));
      const y0 = r.y + Math.round((r.h - h) * (0.3 + 0.4 * rnd()));
      const slats = rnd() < 0.5;
      for (let y = y0; y < y0 + h; y++) {
        for (let x = x0; x < x0 + w; x++) {
          const i = y * n + x;
          const edge = Math.min(x - x0, x0 + w - 1 - x, y - y0, y0 + h - 1 - y);
          const frame = Math.max(0, 1 - Math.abs(edge - 1) / 2);
          height[i] -= 1.8 * frame;
          occ[i] *= 1 - 0.5 * frame;
          if (slats && edge > 4) {
            const s = ((y - y0) % (0.06 * px)) / (0.06 * px);
            height[i] += 2.5 * s;
            tint[i] *= 0.45 + 0.35 * s;
          } else tint[i] *= 0.94;
        }
      }
    }
  }
  // Long fine scratches.
  for (let k = 0; k < 70; k++) {
    let x = rnd() * n;
    let y = rnd() * n;
    const a = rnd() * Math.PI * 2;
    const steps = (0.2 + rnd()) * px;
    for (let s = 0; s < steps; s++) {
      x += Math.cos(a);
      y += Math.sin(a);
      const i = (((Math.floor(y) % n) + n) % n) * n + (((Math.floor(x) % n) + n) % n);
      tint[i] = Math.min(1, tint[i] * 1.12);
      rough[i] -= 0.12;
      height[i] -= 0.35;
    }
  }
  return pack(n, height, tint, rough, metal, occ);
}

/** Crinkled insulation foil: facets around random points. */
export function foil(seed: number, n: number): Surface {
  const rnd = random(seed);
  const cells = 26;
  const pts = Array.from({ length: cells * cells }, () => [rnd(), rnd(), rnd()]);
  const height = new Float32Array(n * n);
  const tint = new Float32Array(n * n);
  const rough = new Float32Array(n * n);
  const metal = new Float32Array(n * n).fill(1);
  const occ = new Float32Array(n * n).fill(1);
  const soft = noise(rnd, 9);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const gx = (x / n) * cells;
      const gy = (y / n) * cells;
      let d1 = 9;
      let d2 = 9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const cx = Math.floor(gx) + i;
          const cy = Math.floor(gy) + j;
          const p = pts[((cy + cells) % cells) * cells + ((cx + cells) % cells)];
          const d = Math.hypot(cx + p[0] - gx, cy + p[1] - gy) + 0.25 * p[2];
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) d2 = d;
        }
      }
      const i = y * n + x;
      height[i] = (d2 - d1) * 0.16 * (n / cells) + soft(x / n, y / n) * 0.1 * (n / cells);
      tint[i] = 0.82 + 0.18 * Math.min(1, (d2 - d1) * 3);
      rough[i] = 0.4 + 0.2 * soft(x / n, y / n);
    }
  }
  return pack(n, height, tint, rough, metal, occ);
}

/** Smooth paint indoors: hardly any relief, wiped and touched in places, a few fine scratches. The
 *  seams come from the parts themselves. */
export function paintwork(seed: number, n: number): Surface {
  const rnd = random(seed);
  const [wide, mid, fine] = [3, 11, 64].map((c) => noise(rnd, c));
  const height = new Float32Array(n * n);
  const tint = new Float32Array(n * n);
  const rough = new Float32Array(n * n);
  const metal = new Float32Array(n * n).fill(0.05);
  const occ = new Float32Array(n * n).fill(1);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const [u, v] = [x / n, y / n];
      const used = 0.6 * wide(u, v) + 0.4 * mid(u, v);
      height[i] = 0.22 * fine(u, v);
      tint[i] = 0.98 - 0.1 * used;
      rough[i] = 0.4 + 0.26 * used + 0.05 * (fine(u, v) - 0.5);
    }
  }
  for (let k = 0; k < 40; k++) {
    let [x, y] = [rnd() * n, rnd() * n];
    const a = rnd() * Math.PI * 2;
    for (let s = (0.02 + 0.1 * rnd()) * n; s > 0; s--) {
      x += Math.cos(a);
      y += Math.sin(a);
      const i = (((Math.floor(y) % n) + n) % n) * n + (((Math.floor(x) % n) + n) % n);
      tint[i] *= 0.95;
      rough[i] -= 0.1;
      height[i] -= 0.25;
    }
  }
  return pack(n, height, tint, rough, metal, occ);
}

/** Leather: fine grain of little cushions with creases between them, worn a bit shiny in places. One
 *  tile is meant for about 25 cm. */
export function leather(seed: number, n: number): Surface {
  const rnd = random(seed);
  const cells = Math.round(n / 7);
  const pts = Float32Array.from({ length: cells * cells * 2 }, rnd);
  const height = new Float32Array(n * n);
  const tint = new Float32Array(n * n);
  const rough = new Float32Array(n * n);
  const metal = new Float32Array(n * n);
  const occ = new Float32Array(n * n);
  const wear = noise(rnd, 5);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const gx = (x / n) * cells;
      const gy = (y / n) * cells;
      let d1 = 9;
      let d2 = 9;
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const cx = Math.floor(gx) + i;
          const cy = Math.floor(gy) + j;
          const p = 2 * (((cy + cells) % cells) * cells + ((cx + cells) % cells));
          const d = Math.hypot(cx + pts[p] - gx, cy + pts[p + 1] - gy);
          if (d < d1) {
            d2 = d1;
            d1 = d;
          } else if (d < d2) d2 = d;
        }
      }
      const i = y * n + x;
      const crease = Math.max(0, 1 - (d2 - d1) * 3.5);
      const w = wear(x / n, y / n);
      height[i] = -0.9 * crease;
      tint[i] = 0.86 + 0.12 * w - 0.22 * crease;
      rough[i] = 0.62 - 0.16 * w + 0.2 * crease;
      occ[i] = 1 - 0.35 * crease;
    }
  }
  return pack(n, height, tint, rough, metal, occ);
}

/** Solar cells: dark glassy squares between silver conductors; one tile is 2 x 2 m. */
export function solarCells(n: number): Surface {
  const height = new Float32Array(n * n);
  const tint = new Float32Array(n * n);
  const rough = new Float32Array(n * n);
  const metal = new Float32Array(n * n);
  const occ = new Float32Array(n * n).fill(1);
  const rnd = random(5);
  const shades = Float32Array.from({ length: 64 }, () => 0.42 + 0.12 * rnd());
  const cell = n / 8;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const cx = x % cell;
      const cy = y % cell;
      const e = Math.min(cx, cy, cell - 1 - cx, cell - 1 - cy);
      const gap = e < cell * 0.03;
      const wire = Math.abs(cx - cell / 2) < 0.8 || cy % (cell / 8) < 0.7;
      tint[i] = gap ? 0.95 : wire ? 0.62 : shades[Math.floor(y / cell) * 8 + Math.floor(x / cell)];
      rough[i] = gap ? 0.5 : 0.16;
      metal[i] = gap ? 0.8 : 0.35;
      height[i] = gap ? 0 : 0.8;
    }
  }
  return pack(n, height, tint, rough, metal, occ);
}

/** Clean painted hull: big plates in slightly different tones with fine seams, for large calm
 *  surfaces. One tile holds rows of long plates, each row shifted. */
export function plates(seed: number, n: number): Surface {
  const maps = Array.from({ length: 4 }, () => new Float32Array(n * n)) as [Float32Array, Float32Array, Float32Array, Float32Array];
  const [height, tint, rough, metal] = maps;
  const occ = new Float32Array(n * n).fill(1);
  const rnd = random(seed);
  const rows = 6;
  const layout = Array.from({ length: rows }, () => {
    const cuts = [0];
    while (cuts.at(-1)! < 0.72) cuts.push(cuts.at(-1)! + 0.14 + 0.2 * rnd());
    cuts.push(1);
    return { shift: rnd(), cuts, tones: cuts.map(() => (rnd() < 0.12 ? 0.82 : 0.9) + 0.1 * rnd()) };
  });
  const soil = noise(rnd, 9);
  const line = 1.2 / n;
  for (let y = 0; y < n; y++) {
    const v = y / n;
    const row = Math.floor(v * rows);
    const { shift, cuts, tones } = layout[row];
    const dv = Math.min(v * rows - row, row + 1 - v * rows) / rows;
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const u = (x / n + shift) % 1;
      let k = 0;
      while (u >= cuts[k + 1]) k++;
      const edge = Math.min(dv, u - cuts[k], cuts[k + 1] - u);
      const seam = edge < line;
      const dirt = soil(x / n, v);
      height[i] = seam ? 0 : 0.6;
      tint[i] = seam ? 0.5 : tones[k] * (0.94 + 0.06 * dirt);
      rough[i] = seam ? 0.8 : 0.36 + 0.16 * dirt + (1 - tones[k]) * 0.3;
      metal[i] = 0.1;
    }
  }
  return pack(n, height, tint, rough, metal, occ);
}

/** Lets go of the picture as soon as the graphics chip has its own copy. Otherwise every picture lies in the memory
 *  twice, and that is what a phone has least of (docs/LEISTUNG.md). Not for what is drawn again. */
export function handOver<T extends THREE.Texture>(t: T): T {
  const drop = () => {
    const image = t.image as ImageBitmap | HTMLCanvasElement | { width: number; height: number };
    const { width, height } = image;
    t.image = { width, height } as never;
    if (typeof ImageBitmap !== "undefined" && image instanceof ImageBitmap) image.close();
    else if (typeof HTMLCanvasElement !== "undefined" && image instanceof HTMLCanvasElement) image.width = image.height = 0;
  };
  t.onUpdate = () => {
    t.onUpdate = null;
    drop();
  };
  // Never drawn
  t.addEventListener("dispose", () => t.onUpdate && drop());
  return t;
}

/** White or coloured lettering on a transparent ground, `width` texels wide. */
export function lettering(text: string, color: string, width = 1024): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = Math.round(width / 6.4);
  const g = c.getContext("2d")!;
  g.scale(width / 1024, width / 1024);
  g.fillStyle = color;
  g.textAlign = "center";
  g.textBaseline = "middle";
  let size = 130;
  do {
    g.font = `700 ${size}px "Helvetica Neue", Arial, sans-serif`;
    size -= 6;
  } while (g.measureText(text).width > 980 && size > 20);
  g.fillText(text, 512, 86);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return handOver(t);
}

/** Tiling noise in four independent channels for the clouds. */
export function noiseTexture(n: number): THREE.DataTexture {
  const rnd = random(77);
  const data = new Uint8Array(n * n * 4);
  for (let ch = 0; ch < 4; ch++) {
    const octaves = [4, 8, 16, 32, 64, 128].map((c) => noise(rnd, c));
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        let a = 0.5;
        let s = 0;
        for (const o of octaves) {
          s += a * o(x / n, y / n);
          a *= 0.55;
        }
        data[4 * (y * n + x) + ch] = byte((s / 1.05 - 0.5) * 1.6 + 0.5);
      }
    }
  }
  return texture(data, n, false);
}

/** Distance to the nearest of `cells` x `cells` scattered points, 1 on a point and 0 half-way between two: heaps. */
function heaps(rnd: () => number, cells: number): (u: number, v: number) => number {
  const at = Float32Array.from({ length: cells * cells * 2 }, rnd);
  return (u, v) => {
    const [x, y] = [u * cells, v * cells];
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    let near = 9;
    for (let j = -1; j <= 1; j++) {
      for (let i = -1; i <= 1; i++) {
        const k = 2 * (((y0 + j + cells) % cells) * cells + ((x0 + i + cells) % cells));
        const dx = x0 + i + at[k] - x;
        const dy = y0 + j + at[k + 1] - y;
        near = Math.min(near, dx * dx + dy * dy);
      }
    }
    return Math.max(0, 1 - Math.sqrt(near));
  };
}

/** Tiling noise for clouds and ground, mean 0.5. Red: veils, green: heaps of cloud, blue: fine grain, alpha: streaks. */
export function cloudNoise(n: number): THREE.DataTexture {
  const rnd = random(41);
  const veil = [3, 6, 12, 24, 48, 96].map((c) => noise(rnd, c));
  const heap = [7, 15, 31, 62].map((c) => heaps(rnd, c));
  const grain = [32, 64, 128].map((c) => noise(rnd, c));
  const streak = [[4, 16], [9, 40], [20, 90]].map(([a, b]) => [noise(rnd, a), noise(rnd, b)]);
  const sum = (parts: number[], fall: number) => {
    let [s, a, all] = [0, 1, 0];
    for (const x of parts) {
      s += a * x;
      all += a;
      a *= fall;
    }
    return s / all;
  };
  const data = new Float32Array(n * n * 4);
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      // Bent a little by the veils: nothing in the sky is round.
      const [u, v] = [x / n, y / n];
      const bend = 0.03 * (veil[1](u, v) - 0.5);
      const turn = 0.03 * (veil[2](v, u) - 0.5);
      const [p, q] = [(u + bend + 1) % 1, (v + turn + 1) % 1];
      data.set([
        sum(veil.map((f) => f(u, v)), 0.58), sum(heap.map((f) => f(p, q)), 0.6), sum(grain.map((f) => f(u, v)), 0.7),
        sum(streak.map(([f, g]) => (f(u, v) + g(v, u)) / 2), 0.7),
      ], 4 * (y * n + x));
    }
  }
  // Every channel fills the same range.
  const out = new Uint8Array(n * n * 4);
  for (let ch = 0; ch < 4; ch++) {
    let [mean, spread] = [0, 0];
    for (let i = ch; i < data.length; i += 4) mean += data[i] / (n * n);
    for (let i = ch; i < data.length; i += 4) spread += (data[i] - mean) ** 2 / (n * n);
    const k = 0.2 / Math.sqrt(spread);
    for (let i = ch; i < data.length; i += 4) out[i] = byte(0.5 + (data[i] - mean) * k);
  }
  return texture(out, n, false);
}
