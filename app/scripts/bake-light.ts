// Works out the light of all rooms (AP-51, E-062) and writes src/probe3d/inside/light.json and public/light/rooms.<hash>.bin.
// Needed after every change to rooms, furniture, lamps or colours; the test `light` says so. All rooms take about three minutes
// on four cores; what has been worked out before is kept in target/light, so that mostly a few rooms are left:
//
//   cd app && npm run light
//
// For every point of a room's grid: the lamps it sees (parts of them by lot, so that shadows have soft edges), and rays into all
// directions to what the lamps light. What walls and floors throw back is taken from the grid itself, three times over.
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { Color, DataUtils } from "three/webgpu";

import { initCore } from "@/core";
import type { Block, Plan } from "@/probe3d/inside/light";

import { CORE } from "../test/core-file";
import { type Site, sites } from "./light-rooms";
import { Triangles } from "./rays";

/** Rays of a point, and shadow rays to every lamp from there. */
const RAYS = 192;
const PLATE = 12;
/** Half the size of a lamp, m: small rooms have small ones. */
const LAMP = [0.18, 0.02, 0.5];
const BOUNCES = 3;
/** How bright the lamps in the rooms are: light per square metre of them. */
const SHINE = 20;
/** Lamps are chosen for their room, and eyes get used to the rest: so bright is every room in the middle, nearly. */
const USUAL = 7.5;
const USED = 0.85;
/** Lamps closer together than this count as one, m; shadow rays go to any part of it. */
const NEAR = 0.6;
/** More of it than there really would be: the ceilings and lower walls are nearly black. */
const THROWN = 1.8;
/** Colour of the light that is everywhere on a bridge, for a `Room` with `ambient` 1. */
const PLAIN = [0.24, 0.28, 0.32];
/** Fall-off of the lamps, as with three.js' `PointLight`. */
const DECAY = 1.8;
const MOST = [30, 9, 48];
const WIDE = 64;

const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b;

function random(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Points so close that a door casts a shadow in a small room, and few enough in a hall. */
const points = (size: number, most: number) => Math.min(most, Math.max(3, Math.round(size / Math.min(2, Math.max(0.55, size / 12)))));

interface Lit3 {
  n: [number, number, number];
  /** Per point: colour of the mean light, then the way it comes from. */
  mean: Float64Array;
  from: Float64Array;
}

/** Parts of the lamps that lie together: middle, area, and which way they look on the whole (area times normal). */
interface Plate {
  at: [number, number, number];
  area: number;
  to: [number, number, number];
  /** Where in the corners their triangles begin. */
  parts: number[];
}

function shining({ corners, made, shines }: Site): Plate[] {
  const all = new Map<string, Plate>();
  made.forEach((m, i) => {
    if (m !== shines?.made) return;
    const o = 9 * i;
    const [u, v] = [3, 6].map((e) => [0, 1, 2].map((k) => corners[o + e + k] - corners[o + k]));
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]].map((x) => x / 2);
    const area = Math.hypot(...n);
    const mid = [0, 1, 2].map((k) => (corners[o + k] + corners[o + 3 + k] + corners[o + 6 + k]) / 3);
    const key = mid.map((x) => Math.floor(x / NEAR)).join();
    const p = all.get(key) ?? { at: [0, 0, 0], area: 0, to: [0, 0, 0], parts: [] };
    all.set(key, p);
    for (let k = 0; k < 3; k++) {
      p.at[k] = (p.at[k] * p.area + mid[k] * area) / (p.area + area || 1);
      p.to[k] += n[k];
    }
    p.area += area;
    p.parts.push(o);
  });
  return [...all.values()].filter((p) => p.area > 1e-4);
}

function trace(site: Site): Lit3 {
  if (site.open) {
    const c = new Color(site.open.light);
    return { n: [1, 1, 1], mean: Float64Array.of(c.r, c.g, c.b).map((x) => x * site.open!.power), from: Float64Array.of(0, site.open.from, 0) };
  }
  const { size, low, a, way: [wx, wz], slope } = site;
  const n = [0, 1, 2].map((k) => points(size[k], MOST[k])) as [number, number, number];
  const count = n[0] * n[1] * n[2];
  const tri = new Triangles(site.corners, site.made);
  const rnd = random(count);
  const linear = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
  const lamps = site.lamps.map(({ at, color, power, reach }) => {
    const c = parseInt(color.length === 4 ? [...color.slice(1)].map((x) => x + x).join("") : color.slice(1), 16);
    return { at, reach, rgb: [16, 8, 0].map((s) => linear(((c >> s) & 255) / 255) * power) };
  });
  const plates = shining(site);
  const glow = [0, 0, 0];
  if (site.shines) {
    const c = parseInt(site.shines.light.slice(1), 16);
    [16, 8, 0].forEach((s, k) => (glow[k] = linear(((c >> s) & 255) / 255) * SHINE));
  }
  const share = new Float64Array(plates.length);
  /** How much the plates give at a point, `turned` to where; `got` is one of them by lot, its share being the bigger the
   *  more it gives. Returns what all of them give if one sees them as well as that one. */
  const one = { x: 0, y: 0, z: 0, far: 0 };
  const lot = (p: readonly number[], m?: readonly number[]): number => {
    let all = 0;
    for (let i = 0; i < plates.length; i++) {
      const q = plates[i];
      const dx = q.at[0] - p[0], dy = q.at[1] - p[1], dz = q.at[2] - p[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      const d = Math.sqrt(d2);
      const cos = m ? (dx * m[0] + dy * m[1] + dz * m[2]) / d : 1;
      const out = q.area / 4 - (q.to[0] * dx + q.to[1] * dy + q.to[2] * dz) / d / 2;
      all += cos > 0 && out > 0 ? (cos * out) / (d2 + q.area / 4) : 0;
      share[i] = all;
    }
    if (all === 0) return 0;
    const x = rnd() * all;
    const parts = plates[share.findIndex((s) => s > x)].parts;
    const o = parts[Math.floor(rnd() * parts.length)];
    let [u, v] = [rnd(), rnd()];
    if (u + v > 1) [u, v] = [1 - u, 1 - v];
    const at = [0, 1, 2].map((k) => site.corners[o + k] * (1 - u - v) + site.corners[o + 3 + k] * u + site.corners[o + 6 + k] * v - p[k]);
    one.far = Math.hypot(...at) || 1e-9;
    [one.x, one.y, one.z] = at.map((q) => q / one.far);
    return all;
  };
  /** What a lamp gives at a distance, before the angle. */
  const strength = (d: number, reach: number) => (d >= reach ? 0 : (1 - (d / reach) ** 4) ** 2 / Math.max(d ** DECAY, 0.01));

  const place = (x: number, y: number, z: number): [number, number, number] => {
    const s = low[0] + ((x + 0.5) / n[0]) * size[0];
    const h = low[1] + ((y + 0.5) / n[1]) * size[1];
    const t = low[2] + ((z + 0.5) / n[2]) * size[2];
    return [a[0] + s * wz + t * wx, a[1] + h + slope * t, a[2] - s * wx + t * wz];
  };
  /** The other way round, in points from the first one. */
  const back = (p: ArrayLike<number>): [number, number, number] => {
    const [dx, dz] = [p[0] - a[0], p[2] - a[2]];
    const s = dx * wz - dz * wx;
    const t = dx * wx + dz * wz;
    const h = p[1] - a[1] - slope * t;
    return [((s - low[0]) / size[0]) * n[0] - 0.5, ((h - low[1]) / size[1]) * n[1] - 0.5, ((t - low[2]) / size[2]) * n[2] - 0.5];
  };

  const direct = { mean: new Float64Array(3 * count), from: new Float64Array(3 * count) };
  /** Inside a cupboard or behind the wall: no use, filled from its neighbours. */
  const blind = new Uint8Array(count);
  /** What the rays of every point hit: its colour times what lamps throw there, the colour, where in the grid, and its normal. */
  const total = count * RAYS;
  const own = new Float32Array(3 * total), color = new Float32Array(3 * total), cell = new Float32Array(3 * total), up = new Float32Array(3 * total);
  const ways: [number, number, number][] = Array.from({ length: RAYS }, (_, i) => {
    const y = 1 - (2 * i + 1) / RAYS;
    const r = Math.sqrt(1 - y * y);
    return [r * Math.cos(i * 2.399963), y, r * Math.sin(i * 2.399963)];
  });
  for (let i = 0; i < count; i++) {
    const [x, y, z] = place(i % n[0], Math.floor(i / n[0]) % n[1], Math.floor(i / n[0] / n[1]));
    for (const l of lamps) {
      const wide = Math.min(1, l.reach / 6);
      for (let j = 0; j < PLATE; j++) {
        const at = l.at.map((q, k) => q + (rnd() * 2 - 1) * LAMP[k] * wide);
        const d = [at[0] - x, at[1] - y, at[2] - z];
        const far = Math.hypot(...d);
        const e = strength(far, l.reach) / PLATE;
        if (e === 0 || tri.cast(x, y, z, d[0] / far, d[1] / far, d[2] / far, far - 0.02, true)) continue;
        for (let c = 0; c < 3; c++) direct.mean[3 * i + c] += (l.rgb[c] * e) / 4;
        const w = (lum(l.rgb[0], l.rgb[1], l.rgb[2]) * e) / 2 / far;
        for (let c = 0; c < 3; c++) direct.from[3 * i + c] += d[c] * w;
      }
    }
    if (plates.length > 0) for (let j = 0; j < 4 * PLATE; j++) {
      const e = lot([x, y, z]) / (4 * PLATE);
      if (e === 0 || tri.cast(x, y, z, one.x, one.y, one.z, one.far - 0.03, true)) continue;
      for (let c = 0; c < 3; c++) direct.mean[3 * i + c] += (glow[c] * e) / 4;
      const w = (lum(glow[0], glow[1], glow[2]) * e) / 2;
      direct.from[3 * i] += one.x * w;
      direct.from[3 * i + 1] += one.y * w;
      direct.from[3 * i + 2] += one.z * w;
    }
    // Turned for every point, or all would have the same gaps
    const turn = rnd() * 2 * Math.PI;
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    let behind = 0;
    for (let j = 0; j < RAYS; j++) {
      const [ux, uy, uz] = ways[j];
      const [dx, dy, dz] = [ux * c + uz * s, uy, uz * c - ux * s];
      const o = 3 * (i * RAYS + j);
      if (!tri.cast(x, y, z, dx, dy, dz, 200)) continue;
      if (tri.behind && (tri.t < 0.5 || y + dy * tri.t < a[1] + (site.dome ?? Infinity))) behind++;
      const { hit, t } = tri;
      const side = tri.normal[3 * hit] * dx + tri.normal[3 * hit + 1] * dy + tri.normal[3 * hit + 2] * dz > 0 ? -1 : 1;
      const nx = side * tri.normal[3 * hit], ny = side * tri.normal[3 * hit + 1], nz = side * tri.normal[3 * hit + 2];
      const p = [x + dx * t + nx * 2e-3, y + dy * t + ny * 2e-3, z + dz * t + nz * 2e-3];
      const { r, g, b } = site.colors[tri.of[hit]];
      const e = [0, 0, 0];
      for (const l of lamps) {
        const at = l.at.map((q, k) => q + (rnd() * 2 - 1) * LAMP[k]);
        const v = [at[0] - p[0], at[1] - p[1], at[2] - p[2]];
        const far = Math.hypot(...v);
        const w = (strength(far, l.reach) * (v[0] * nx + v[1] * ny + v[2] * nz)) / far;
        if (w <= 0 || tri.cast(p[0], p[1], p[2], v[0] / far, v[1] / far, v[2] / far, far - 0.02, true)) continue;
        for (let k = 0; k < 3; k++) e[k] += l.rgb[k] * w;
      }
      if (plates.length > 0) {
        const w = lot(p, [nx, ny, nz]);
        if (w > 0 && !tri.cast(p[0], p[1], p[2], one.x, one.y, one.z, one.far - 0.03, true)) for (let k = 0; k < 3; k++) e[k] += glow[k] * w;
      }
      [r, g, b].forEach((q, k) => {
        color[o + k] = q / Math.PI;
        own[o + k] = (q / Math.PI) * e[k];
      });
      cell.set(back(p), o);
      up.set([nx, ny, nz], o);
    }
    if (behind > 0.4 * RAYS || (site.dome && !tri.cast(x, y, z, 0, 1, 0, 200))) blind[i] = 1;
  }

  // A blind point gets the mean of those around it that see, ring by ring
  const fill = (v: { mean: Float64Array; from: Float64Array }) => {
    const known = blind.map((q) => 1 - q);
    for (let round = 0; round < 60 && known.includes(0); round++) {
      const was = known.slice();
      if (!was.includes(1)) throw new Error(`${site.key}: every point is inside something`);
      for (let i = 0; i < count; i++) {
        if (was[i]) continue;
        const [x, y, z] = [i % n[0], Math.floor(i / n[0]) % n[1], Math.floor(i / n[0] / n[1])];
        const sum = new Float64Array(6);
        let many = 0;
        for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const [p, q, r] = [x + dx, y + dy, z + dz];
          if (p < 0 || q < 0 || r < 0 || p >= n[0] || q >= n[1] || r >= n[2]) continue;
          const j = p + n[0] * (q + n[1] * r);
          if (!was[j]) continue;
          many++;
          for (let c = 0; c < 3; c++) {
            sum[c] += v.mean[3 * j + c];
            sum[c + 3] += v.from[3 * j + c];
          }
        }
        if (many === 0) continue;
        known[i] = 1;
        for (let c = 0; c < 3; c++) {
          v.mean[3 * i + c] = sum[c] / many;
          v.from[3 * i + c] = sum[c + 3] / many;
        }
      }
    }
  };

  // The light of the grid at a surface; what lamps give there is known exactly, so only what is thrown back is read.
  const bounced = { mean: new Float64Array(3 * count), from: new Float64Array(3 * count) };
  const got = [0, 0, 0];
  const read = (g: typeof bounced, o: number) => {
    const at = [0, 1, 2].map((k) => Math.min(n[k] - 1, Math.max(0, cell[o + k])));
    const lo = at.map(Math.floor);
    const v = new Float64Array(6);
    for (let c = 0; c < 8; c++) {
      let w = 1;
      let i = 0;
      for (let k = 2; k >= 0; k--) {
        const f = at[k] - lo[k];
        const over = (c >> k) & 1;
        w *= over ? f : 1 - f;
        i = i * n[k] + Math.min(n[k] - 1, lo[k] + over);
      }
      if (w === 0) continue;
      for (let q = 0; q < 3; q++) {
        v[q] += w * g.mean[3 * i + q];
        v[q + 3] += w * g.from[3 * i + q];
      }
    }
    const l = lum(v[0], v[1], v[2]) || 1e-9;
    const e = Math.max(0, 1 + (v[3] * up[o] + v[4] * up[o + 1] + v[5] * up[o + 2]) / l);
    for (let q = 0; q < 3; q++) got[q] = v[q] * e;
  };
  for (let round = 0; round < BOUNCES; round++) {
    const next = { mean: new Float64Array(3 * count), from: new Float64Array(3 * count) };
    for (let i = 0; i < count; i++) {
      if (blind[i]) continue;
      const [x, y, z] = place(i % n[0], Math.floor(i / n[0]) % n[1], Math.floor(i / n[0] / n[1]));
      for (let j = 0; j < RAYS; j++) {
        const o = 3 * (i * RAYS + j);
        if (color[o] + color[o + 1] + color[o + 2] === 0) continue;
        if (round > 0) read(bounced, o);
        else got.fill(0);
        const rgb = [0, 1, 2].map((k) => ((own[o + k] + color[o + k] * got[k]) * 4 * Math.PI) / RAYS);
        for (let k = 0; k < 3; k++) next.mean[3 * i + k] += rgb[k] / 4;
        // Where it was hit says from where it comes
        const q = [0, 1, 2].map((k) => ((cell[o + k] + 0.5) / n[k]) * size[k] + low[k]);
        const d = [a[0] + q[0] * wz + q[2] * wx - x, a[1] + q[1] + slope * q[2] - y, a[2] - q[0] * wx + q[2] * wz - z];
        const w = lum(rgb[0], rgb[1], rgb[2]) / 2 / (Math.hypot(...d) || 1);
        for (let k = 0; k < 3; k++) next.from[3 * i + k] += d[k] * w;
      }
    }
    fill(next);
    bounced.mean.set(next.mean);
    bounced.from.set(next.from);
  }

  fill(direct);
  const [mean, from] = [new Float64Array(3 * count), new Float64Array(3 * count)];
  for (let i = 0; i < count; i++) {
    const v = [0, 1, 2].map((k) => direct.mean[3 * i + k] + THROWN * bounced.mean[3 * i + k] + site.plain * PLAIN[k]);
    const l = lum(v[0], v[1], v[2]) || 1e-9;
    for (let k = 0; k < 3; k++) {
      mean[3 * i + k] = v[k];
      from[3 * i + k] = (direct.from[3 * i + k] + THROWN * bounced.from[3 * i + k]) / l;
    }
  }
  // Its lamps run along the dome, closer to some points than to others by chance: as seen from below that makes blots.
  if (site.dome) for (let round = 0; round < 2; round++) for (const v of [mean, from]) {
    const was = v.slice();
    for (let i = 0; i < count; i++) {
      const [x, y, z] = [i % n[0], Math.floor(i / n[0]) % n[1], Math.floor(i / n[0] / n[1])];
      if (place(x, y, z)[1] < a[1] + site.dome) continue;
      const near = [[-1, 0], [1, 0], [0, -1], [0, 1], [0, 0]].map(([dx, dz]) => Math.min(n[0] - 1, Math.max(0, x + dx)) + n[0] * (y + n[1] * Math.min(n[2] - 1, Math.max(0, z + dz))));
      for (let k = 0; k < 3; k++) v[3 * i + k] = near.reduce((sum, j) => sum + was[3 * j + k], 0) / near.length;
    }
  }
  const dark = blind.reduce((x, q) => x + q, 0);
  const all = Array.from({ length: count }, (_, i) => i).filter((i) => !blind[i]).map((i) => lum(mean[3 * i], mean[3 * i + 1], mean[3 * i + 2])).sort((p, q) => p - q);
  const many = all.length;
  const scale = site.shines ? (USUAL / (4 * all[many >> 1])) ** USED : 1;
  for (let i = 0; i < mean.length; i++) mean[i] *= scale;
  console.log(`${site.key.padEnd(12)} ${n.join(" x ").padEnd(12)} ${dark} blind, light ${[0.05, 0.5, 0.95].map((q) => (4 * scale * all[Math.floor(q * many)]).toFixed(2)).join(" / ")}, times ${scale.toFixed(2)}`);
  return { n, mean, from };
}

/** Side by side in the plane, rows of blocks of like height. */
function pack(lit: Lit3[]): { at: [number, number, number][]; size: [number, number, number] } {
  const order = lit.map((_, i) => i).sort((p, q) => lit[q].n[1] - lit[p].n[1] || lit[q].n[0] - lit[p].n[0]);
  const at: [number, number, number][] = lit.map(() => [0, 0, 0]);
  let [x, y, high] = [0, 0, 0];
  for (const i of order) {
    const { n } = lit[i];
    if (x + n[0] > WIDE) [x, y, high] = [0, y + high, 0];
    at[i] = [x, y, 0];
    x += n[0];
    high = Math.max(high, n[1]);
  }
  return { at, size: [WIDE, y + high, Math.max(...lit.map((l) => l.n[2]))] };
}

/** Kept results: a room that has not changed under the same way to work it out has the same light. */
const KEPT = path.join(import.meta.dirname, "../../target/light");
const METHOD = createHash("sha256").update(["bake-light.ts", "rays.ts"].map((f) => fs.readFileSync(path.join(import.meta.dirname, f), "utf8")).join()).digest("hex").slice(0, 12);
const keptAt = (s: Site) => path.join(KEPT, `${METHOD}-${s.of}`);

function keep(s: Site, { n, mean, from }: Lit3): void {
  const at = keptAt(s);
  fs.writeFileSync(`${at}.part`, Buffer.concat([new Float64Array(n), mean, from].map((x) => Buffer.from(x.buffer, x.byteOffset, x.byteLength))));
  fs.renameSync(`${at}.part`, at);
}

function kept(s: Site): Lit3 {
  const bytes = fs.readFileSync(keptAt(s));
  const all = new Float64Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
  const half = 3 + (all.length - 3) / 2;
  return { n: [all[0], all[1], all[2]], mean: all.slice(3, half), from: all.slice(half) };
}

/** One of several at work: takes the next room that none of the others has taken; `claims` is a directory of this run. */
function work(all: readonly Site[], claims: string): void {
  for (const s of all) {
    if (fs.existsSync(keptAt(s))) continue;
    try {
      fs.closeSync(fs.openSync(path.join(claims, s.of), "wx"));
    } catch {
      continue;
    }
    keep(s, trace(s));
  }
}

async function main(): Promise<void> {
  await initCore(CORE);
  const all = sites();
  const claims = process.argv[2];
  // The big ones first, or in the end one works alone.
  const big = [...all].sort((a, b) => b.made.length * b.size[0] * b.size[2] - a.made.length * a.size[0] * a.size[2]);
  if (claims) return work(big, claims);
  fs.mkdirSync(KEPT, { recursive: true });
  const missing = new Set(all.filter((s) => !fs.existsSync(keptAt(s))).map((s) => s.of)).size;
  console.log(`${missing} of ${all.length} rooms to work out`);
  if (missing > 0) {
    const run = fs.mkdtempSync(path.join(os.tmpdir(), "light-"));
    const ends = await Promise.all(Array.from({ length: Math.min(missing, os.availableParallelism()) }, () => new Promise<number | null>((done) => {
      spawn(process.execPath, ["--import", "tsx", process.argv[1], run], { stdio: "inherit" }).on("exit", done);
    })));
    fs.rmSync(run, { recursive: true });
    if (ends.some((e) => e !== 0)) throw new Error("not all rooms have light");
  }
  const lit = all.map(kept);
  const { at, size } = pack(lit);
  const round = (x: number) => Math.round(x * 1e4) / 1e4;
  const blocks = all.map(({ key, a, way, slope, low, size: wide, of }, i): Block => ({
    key, at: at[i], n: lit[i].n, a: a.map(round) as unknown as Block["a"], way: way.map(round) as unknown as Block["way"], slope: round(slope), low: low.map(round) as unknown as Block["low"], size: wide.map(round) as unknown as Block["size"], of,
  }));
  const file = new Uint16Array(lit.reduce((s, l) => s + 2 * l.mean.length, 0));
  let i = 0;
  for (const l of lit) for (const part of [l.mean, l.from]) for (const v of part) file[i++] = DataUtils.toHalfFloat(v);
  const bytes = Buffer.from(file.buffer);
  const dir = path.join(import.meta.dirname, "../public/light");
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  const name = `rooms.${createHash("sha256").update(bytes).digest("hex").slice(0, 10)}.bin`;
  fs.writeFileSync(path.join(dir, name), bytes);
  const plan: Plan = { size, file: `/light/${name}`, blocks };
  const { blocks: list, ...head } = plan;
  fs.writeFileSync(path.join(import.meta.dirname, "../src/probe3d/inside/light.json"),
    `${JSON.stringify(head).slice(0, -1)},"blocks":[\n${list.map((b) => JSON.stringify(b)).join(",\n")}\n]}\n`);
  console.log(`${name}: ${Math.round(bytes.length / 1000)} kB, texture ${size.join(" x ")} x 2`);
}

void main();
