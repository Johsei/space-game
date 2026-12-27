// Works out how much of the light is kept from the floor of every room by the walls and by what stands there: the soft dark
// line where surfaces meet (AP-65, E-066). Writes src/probe3d/inside/floors.json and public/light/floors.<hash>.bin; runs
// with `npm run light` and takes about a minute.
import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";

import { initCore } from "@/core";
import type { Floor, Floors } from "@/probe3d/inside/floors";

import { CORE } from "../test/core-file";
import { pack } from "./floor-plan";
import { type Site, sites } from "./light-rooms";
import { Triangles } from "./rays";

/** Side of a texel, and how far things keep light away, m: as far as the shadows worked out in the picture reach. */
const TEXEL = 0.08;
const REACH = 0.3;
const RAYS = 48;
/** Over the floor, m: it has seams and thresholds. */
const OVER = 0.015;
const WIDE = 1024;

/** Of the rays of a point, evenly over the light that falls on it: sideways, up, sideways. */
const WAYS = Array.from({ length: RAYS }, (_, i) => {
  const [r, a] = [Math.sqrt((i + 0.5) / RAYS), i * Math.PI * (3 - Math.sqrt(5))];
  return [r * Math.cos(a), Math.sqrt(1 - r * r), r * Math.sin(a)] as const;
});

function trace({ corners, made, colors, a, way: [wx, wz], slope, low, size }: Site): { n: [number, number]; left: Uint8Array } {
  // Doors and openings are shut for the light, with a colour of their own that comes last. Somebody walks through there.
  const open = made.flatMap((m, i) => (m === colors.length - 1 ? [] : [i]));
  const tri = new Triangles(open.flatMap((i) => corners.slice(9 * i, 9 * i + 9)), open.map(() => 0));
  const n: [number, number] = [Math.ceil(size[0] / TEXEL), Math.ceil(size[2] / TEXEL)];
  const left = new Uint8Array(n[0] * n[1]).fill(255);
  // Only where something is near: most of a floor is free.
  const near = new Uint8Array(n[0] * n[1]);
  for (const t of open) {
    const [lo, hi] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
    for (let c = 9 * t; c < 9 * t + 9; c += 3) {
      const [x, y, z] = [corners[c] - a[0], corners[c + 1] - a[1], corners[c + 2] - a[2]];
      const along = x * wx + z * wz;
      [x * wz - z * wx, y - slope * along, along].forEach((v, k) => ([lo[k], hi[k]] = [Math.min(lo[k], v), Math.max(hi[k], v)]));
    }
    if (hi[1] <= OVER || lo[1] > REACH + OVER) continue;
    const span = (k: 0 | 1) => [Math.floor(((lo[2 * k] - REACH - low[2 * k]) / size[2 * k]) * n[k]), Math.ceil(((hi[2 * k] + REACH - low[2 * k]) / size[2 * k]) * n[k])];
    const [[i0, i1], [j0, j1]] = [span(0), span(1)];
    for (let j = Math.max(0, j0); j < Math.min(n[1], j1); j++) near.fill(1, j * n[0] + Math.max(0, i0), j * n[0] + Math.max(0, Math.min(n[0], i1)));
  }
  for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) {
    if (!near[j * n[0] + i]) continue;
    const [x, z] = [low[0] + ((i + 0.5) / n[0]) * size[0], low[2] + ((j + 0.5) / n[1]) * size[2]];
    const p = [a[0] + wz * x + wx * z, a[1] + slope * z + OVER, a[2] - wx * x + wz * z];
    let [dark, inside] = [0, 0];
    for (const [dx, dy, dz] of WAYS) {
      if (!tri.cast(p[0], p[1], p[2], dx, dy, dz, REACH)) continue;
      if (tri.behind) inside++;
      dark += 1 - (tri.t / REACH) ** 2;
    }
    // Under a thing without a bottom: nobody sees it, but its edge would draw the darkness out.
    left[j * n[0] + i] = inside > RAYS / 2 ? 128 : Math.round(255 * (1 - dark / RAYS));
  }
  return { n, left };
}

async function main(): Promise<void> {
  await initCore(CORE);
  const all = sites().filter((s) => s.corners.length > 0 && !s.key.startsWith("bridge"));
  const done = all.map(trace);
  const { at, size } = pack(done.map((d) => d.n), WIDE);
  const blocks = all.map(({ key, of }, i): Floor => ({ key, at: at[i], n: done[i].n, of }));
  // Most of a floor is free. That is not written out: after 255 comes how many of them there are, in two bytes.
  const file: number[] = [];
  for (const { left } of done) {
    for (let i = 0; i < left.length;) {
      file.push(left[i]);
      if (left[i++] < 255) continue;
      let run = 1;
      while (run < 65535 && left[i] === 255) [run, i] = [run + 1, i + 1];
      file.push(run & 255, run >> 8);
    }
  }
  const bytes = Buffer.from(file);
  const dir = path.join(import.meta.dirname, "../public/light");
  for (const f of fs.readdirSync(dir)) if (f.startsWith("floors.")) fs.rmSync(path.join(dir, f));
  const name = `floors.${createHash("sha256").update(bytes).digest("hex").slice(0, 10)}.bin`;
  fs.writeFileSync(path.join(dir, name), bytes);
  const plan: Floors = { size, file: `/light/${name}`, blocks };
  const { blocks: list, ...head } = plan;
  fs.writeFileSync(path.join(import.meta.dirname, "../src/probe3d/inside/floors.json"),
    `${JSON.stringify(head).slice(0, -1)},"blocks":[\n${list.map((b) => JSON.stringify(b)).join(",\n")}\n]}\n`);
  console.log(`${name}: ${Math.round(bytes.length / 1000)} kB, texture ${size.join(" x ")}`);
}

void main();
