// What the country in Tidewater's cylinder looks like from above (E-068): one picture of all of it, painted from the plan of
// the core (sim::country). Seen from outside through the panes (tidewater.ts) and from within (country.ts) it is the same
// country. Plain numbers and one texture, no light.
import * as THREE from "three";

import { CountryGround, type CountryScene, countryScene, FurnitureKind } from "@/core/sortie";

import { noise, random } from "./textures";

let scene: CountryScene | undefined;
/** The plan never changes. */
export const plan = (): CountryScene => (scene ??= countryScene());

/** Texels around the axis and along it, and half the length that the picture covers, m. */
const [AROUND, ALONG] = [1024, 512];
export const REACH = 500;
/** Water in the last channel: m from its shore times this, around the middle. */
export const SHORE = 8;

type Rgb = readonly [number, number, number];
const { Meadow, Village, Wood, Lake, Orchard, Field } = CountryGround;
/** Two shades each, between which the ground changes. */
const SHADES: Record<CountryGround, readonly [Rgb, Rgb]> = {
  [Meadow]: [[92, 122, 54], [126, 140, 68]], [Village]: [[88, 120, 58], [108, 134, 66]], [Wood]: [[54, 72, 34], [80, 88, 46]],
  [Lake]: [[80, 114, 54], [104, 130, 62]], [Orchard]: [[100, 128, 58], [122, 142, 70]], [Field]: [[98, 126, 56], [114, 134, 64]],
};
const CROPS: readonly Rgb[] = [[186, 164, 88], [92, 128, 48], [140, 112, 74], [122, 146, 62], [200, 182, 104], [74, 108, 52]];

/** Which plot is at a place of the unrolled ground: column along the axis, row around it. */
export function plotAt(s: CountryScene, x: number, z: number): { column: number; row: number; ground: CountryGround } {
  const columns = 6;
  const rows = s.plots.length / columns;
  const column = Math.max(0, Math.min(columns - 1, Math.floor(x / s.plotXM) + columns / 2));
  const row = ((Math.floor(z / s.plotZM) % rows) + rows) % rows;
  return { column, row, ground: s.plots[row * columns + column] };
}

let pixels: Uint8Array<ArrayBuffer> | undefined;

function paint(): Uint8Array<ArrayBuffer> {
  const s = plan();
  const rnd = random(5);
  const [soft, fine] = [noise(rnd, 23), noise(rnd, 140)];
  const [dz, dx] = [s.roundM / AROUND, (2 * REACH) / ALONG];
  const data = new Uint8Array(AROUND * ALONG * 4);
  const color = new Float32Array(AROUND * ALONG * 3);
  const water = new Float32Array(AROUND * ALONG).fill(99);
  for (let j = 0; j < ALONG; j++) {
    const x = (j + 0.5) * dx - REACH;
    for (let i = 0; i < AROUND; i++) {
      const z = (i + 0.5) * dz;
      const { column, row, ground } = plotAt(s, x, z);
      const w = soft(i / AROUND, j / AROUND);
      const f = fine(i / AROUND, j / AROUND);
      let [a, b] = SHADES[ground];
      if (ground === Field) {
        const [u, v] = [x - (column - 3) * s.plotXM, z - row * s.plotZM];
        // Strips along the axis, with grass around them and between them
        const strip = Math.floor((v - 12) / 19);
        if (u > 32 && u < 112 && v > 12 && v < s.plotZM - 12 && (v - 12) % 19 > 2) a = b = CROPS[(strip * 5 + column + row) % CROPS.length];
      }
      const k = 0.86 + 0.28 * f;
      for (let c = 0; c < 3; c++) color[3 * (j * AROUND + i) + c] = (a[c] + (b[c] - a[c]) * w) * k;
    }
  }
  /** Every texel within `r` of a place, with its distance. */
  const near = (x: number, z: number, r: number, each: (n: number, d: number) => void) => {
    const [i0, i1] = [Math.floor((z - r) / dz), Math.ceil((z + r) / dz)];
    const [j0, j1] = [Math.max(0, Math.floor((x + REACH - r) / dx)), Math.min(ALONG - 1, Math.ceil((x + REACH + r) / dx))];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      each(j * AROUND + ((i % AROUND) + AROUND) % AROUND, Math.hypot((j + 0.5) * dx - REACH - x, (i + 0.5) * dz - z));
    }
  };
  const blend = (n: number, [r, g, b]: Rgb, share: number) => [r, g, b].forEach((v, c) => (color[3 * n + c] += (v - color[3 * n + c]) * share));
  for (const { kind, at, halfXM, halfZM } of s.things) {
    if (kind === FurnitureKind.Water) near(at.x, at.z, halfXM + 16, (n, d) => (water[n] = Math.min(water[n], d - halfXM)));
    // The light comes from straight above: the shadow of a crown lies right under it. The ground around a house is trodden.
    if (kind === FurnitureKind.Tree) near(at.x, at.z, 6, (n, d) => blend(n, [40, 54, 28], 0.6 * Math.max(0, Math.min(1, (5.2 - d) / 2.4))));
    if (kind === FurnitureKind.House) near(at.x, at.z, Math.hypot(halfXM, halfZM) + 4, (n, d) => blend(n, [150, 140, 116], 0.55 * Math.max(0, Math.min(1, (Math.hypot(halfXM, halfZM) + 3 - d) / 3))));
  }
  for (let n = 0; n < water.length; n++) {
    if (water[n] < 2.4) blend(n, [146, 132, 98], Math.min(1, (2.4 - water[n]) / 1.6));
    for (let c = 0; c < 3; c++) data[4 * n + c] = Math.max(0, Math.min(255, color[3 * n + c]));
    data[4 * n + 3] = Math.max(0, Math.min(255, 128 + SHORE * water[n]));
  }
  return data;
}

/** The picture: once around the axis from z = 0 on across, from one end to the other up. */
export function countryPicture(): THREE.DataTexture {
  const t = new THREE.DataTexture((pixels ??= paint()), AROUND, ALONG, THREE.RGBAFormat);
  t.wrapS = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}
