// Albatross, 220 m, after the second ship by CHS (docs/bilder/skizzen/schiff-2.jpg). What is
// what: the long flat blade is deck and armour at once, everybody lives in the three houses on
// it. Below the bow hang the ribbed pressure tanks of the bow section with docking port and air
// lock. The second hull below, on its neck, holds the hangar and, ahead, the heavy gun with its
// ribs. At the stern three engines lie side by side; the staggered blades of the sketch became
// radiators that spread like tail feathers, so that they do not heat each other and the exhaust
// passes between them.
import * as THREE from "three";

import { gunRing, silos, turret } from "./arms";
import { armour, both, onHull, outline, type Section, side, top } from "./hulls";
import { Kit, type V3 } from "./kit";
import { clutter, FINE, type Mat, type Materials, sign } from "./models";

/** Size of the turrets and lids (arms.ts); the turning parts are drawn by batteries.ts. */
export const ALBATROSS_GUN = 1.4;
export const ALBATROSS_TUBE = 1.15;

export const BLADE: Section[] = [
  [105, 3.2, 3.7, 0.7, 0.5, 0.2], [98, 3.7, 7.2, 4.6, 2.6, 0.6], [90, 4.8, 11.6, 8.6, 5.6, 1], [80, 6, 12.6, 12, 9.4, 1.4], [50, 7.2, 13.8, 16, 13, 1.6],
  [0, 8.6, 14.4, 17.2, 14, 1.6], [-45, 9.8, 14.7, 15.6, 12.6, 1.6], [-60.5, 10.2, 14.7, 13.6, 11.2, 1.4],
];
export const BRIDGE: Section[] = [
  [66, 13.4, 14.4, 5, 4.4, 0.4], [51, 13.4, 28.6, 7.6, 3.4, 1], [48, 13.4, 29.8, 7.8, 3.6, 1], [19, 13.4, 30.6, 8.4, 4, 1], [16.5, 13.4, 29.4, 8.4, 4, 1],
  [3.6, 13.6, 15, 7.6, 6.8, 0.4],
];
export const HOUSE: Section[] = [[-7.5, 14, 18.6, 7.4, 6.4], [-10.8, 14, 25.4, 7.6, 4.6], [-46.8, 14, 24.6, 7.2, 4.4], [-50.2, 14, 15, 6.8, 6.2, 0.4]];
const TAIL: Section[] = [
  [-53.4, 14, 14.9, 6, 5.4, 0.4], [-58.6, 14, 17.4, 6, 4.4], [-60, 14, 23, 6, 3.2], [-84.6, 13.6, 23, 5, 2.6], [-87.4, 13.5, 18, 4.8, 2.8], [-92, 13.5, 15.6, 4.4, 3],
  [-104.6, 13.4, 14, 3.2, 2.6, 0.2],
];
/** The bridge on top of the first house. */
const HEAD: Section[] = [
  [57.9, 25.2, 31.6, 4.4, 4.1, 0.4], [55.4, 25, 32, 6.6, 6.2, 0.6], [51.4, 24.9, 32.2, 8.3, 7.7, 0.7], [47.2, 24.9, 32.2, 8.3, 7.7, 0.7], [44.2, 25, 31.2, 7.2, 6, 0.8],
];
/** Below the bow. */
export const CHIN: Section[] = [
  [80.6, -1.2, 8, 7.8, 9, 1.2], [76, -2, 8, 8.2, 10, 1.2], [26, -3.6, 9, 7.4, 11, 1.2], [20, -0.5, 9, 6, 10, 1], [15, 6.5, 9, 5, 9, 0.4],
];
/** The freight hull, from its neck to the stern. */
export const FREIGHT: Section[] = [
  [61, -34.6, -28.8, 3.4, 3.4, 1], [38, -35, -27.8, 5, 4.4, 1.2], [28, -35, -23, 7.6, 5, 1.6], [18, -35, -15.4, 9, 6, 2], [11, -35, -9.4, 9.4, 6.4, 2],
  [-14, -34.6, -9.2, 9.4, 6.4, 2], [-24, -33.6, -9.2, 9, 6.2, 2], [-29.6, -30.4, -9.6, 8, 5.8, 2], [-31.6, -26, -10.6, 7, 5.4, 1.6],
];
const FLAT: V3 = [Math.PI / 2, 0, 0];
export const ALBATROSS_ENGINES: readonly V3[] = [[0.6, -94, 0], [0.6, -88, 11], [0.6, -88, -11]];

/** Tank with ribs along y. */
function ribbed(k: Kit<Mat>, m: Mat, at: V3, r: number, y0: number, y1: number, every: number): void {
  k.lathe(m, [[0, y1], [r * 0.6, y1 - r * 0.12], [r * 0.92, y1 - r * 0.45], [r, y1 - r], [r, y0 + r], [r * 0.92, y0 + r * 0.45], [r * 0.6, y0 + r * 0.12], [0, y0]], at, [0, 0, 0], 28);
  for (let y = y0 + r * 0.8; y < y1 - r * 0.6; y += every) k.torus("dark", r * 1.02, r * 0.07, [at[0], y, at[2]], FLAT, 6, 28);
}

/** A frame around a lit bay on the side of a hull. */
function bay(k: Kit<Mat>, hull: Section[], s: 1 | -1, x: number, y: number, w: number, h: number, posts: number): void {
  onHull(k, "dark", hull, s, x, y, y, 1, w + 1.4, h + 1.4, 0.05, 0.5);
  onHull(k, "bay", hull, s, x, y, y, 1, w, h, 0.28, 0.2);
  onHull(k, "dark", hull, s, x, y + w / 2 - w / posts / 2, y - w / 2 + w / posts / 2, posts, 0.3, h, 0.34, 0.24);
}

function parts(k: Kit<Mat>): void {
  // The blade, with a darker keel strip and plates on deck
  k.loft("armor", BLADE.map(outline));
  both((s) => {
    // Two layers of armour along the edge, slits between them
    armour(k, BLADE, s, 12.2, 72, -54, 12, 2, "armor", 0.9);
    armour(k, BLADE, s, 9.2, 76, -54, 9, 1.5, "gun", 1.7);
    onHull(k, "window", BLADE, s, 10.7, 70, -52, 40, 1.4, 0.26, 0.05);
    onHull(k, "orange", BLADE, s, 9.6, 84, 84, 1, 1.4, 2.6, 0.03);
    turret(k, [13.6, 82, 0], 1.25);
    turret(k, [14.1, 12, s * 13.4], 1.35);
    silos(k, [14.7, -37.45, s * 11.6], [1, 0, 0], 5, ALBATROSS_TUBE);
    gunRing(k, [12.9, 60, s * 13], [1, 0, s * 0.35], ALBATROSS_GUN);
    gunRing(k, [14.3, -13, s * 13.2], [1, 0, s * 0.35], ALBATROSS_GUN);
    gunRing(k, [6.4, 86, s * 5], [-0.8, 0, s], ALBATROSS_GUN);
    for (let i = 0; i < 9; i++) {
      const y = 74 - i * 15;
      if (i > 0 && i !== 4 && i < 7) k.box(i % 3 === 1 ? "gun" : "armor", 0.7, 9, 4.4, [top(BLADE, y) + 0.02, y, s * (i < 2 ? 8 : 11.2)], [0, 0, 0], 0.1);
    }
  });

  // Three houses on deck, the first one is the bridge
  k.loft("shell", BRIDGE.map(outline));
  // The bridge itself: a head across the tower, glass all around the front (core/src/inside.rs)
  k.loft("gun", ([[57, 23.4, 25.2, 3.4, 4.6, 0.4], [51, 22.6, 25.2, 5, 8, 0.5], [44.6, 22.6, 25.2, 5, 7.4, 0.5]] as Section[]).map(outline));
  k.loft("shell", HEAD.map(outline));
  k.loft("glass", HEAD.slice(0, 4).map(([y, , , wl, wh, cut = 0.4], i) => outline([y + (i < 3 ? 0.12 : 0), 26.9, 30.6, wl + 0.1, wh + 0.14, cut * 0.4])));
  for (const [y, , , wl, wh] of HEAD.slice(0, 4)) both((s) => k.rod("dark", [26.8, y + 0.2, s * (wl + 0.12)], [30.7, y + 0.2, s * (wh + 0.12)], 0.13));
  for (const z of [-2.1, -0.7, 0.7, 2.1]) k.rod("dark", [26.8, HEAD[0][0] + 0.2, z], [30.7, HEAD[0][0] + 0.2, z], 0.11);
  k.loft("shell", HOUSE.map(outline));
  k.loft("armor", TAIL.map(outline));
  both((s) => {
    onHull(k, "gun", BRIDGE, s, 26.2, 47.5, 41, 2, 3.8, 1.9, 0.1, 0.3);
    onHull(k, "window", BRIDGE, s, 26.2, 47.5, 41, 2, 3, 1.1, 0.24);
    armour(k, BRIDGE, s, 28.6, 47, 20, 5, 1.6, "armor", 0.6);
    armour(k, HOUSE, s, 18.6, -12, -26, 2, 2.6, "armor", 0.6);
    onHull(k, "gun", BRIDGE, s, 26.4, 26.6, 26.6, 1, 18.6, 2.9, 0.1, 0.3);
    onHull(k, "window", BRIDGE, s, 26.4, 34, 19.4, 12, 1.05, 1.1, 0.24);
    for (const [x, y0, y1, n] of [[24, 48, 14, 15]] as const) {
      for (let i = 0; i < n; i++) {
        const y = y0 + ((y1 - y0) * i) / (n - 1);
        if ((i * 5 + n) % 7 > 2) onHull(k, "window", BRIDGE, s, x, y, y, 1, 1.1, 0.34, 0.02);
      }
    }
    onHull(k, "orange", BRIDGE, s, 29, 40, 40, 1, 6, 0.7, 0.03);
    // Low block with rounded shoulder at the foot of the bridge
    k.loft("armor", ([[74, 13.2, 14.4, 6.6, 6, 0.3], [70.5, 13.2, 17.4, 9.6, 8.8, 1], [40, 13.6, 18.2, 10.4, 9.6, 1.4], [38.6, 13.6, 17, 10.2, 9.6, 0.8]] as Section[]).map(outline));
    k.loft("armor", ([[2.6, 14, 17.6, 9.6, 8.8, 0.8], [1, 14, 18.4, 10, 9.2, 1.4], [-26.4, 14, 18, 10, 9.2, 1.4], [-28, 14, 15.4, 9.8, 9.2, 0.5]] as Section[]).map(outline));
    // Heat exchangers between the houses, with the pipes from the sketch
    ribbed(k, "steel", [16.1, 0, s * 8.6], 1.9, 23.4, 34.4, 1.5);
    ribbed(k, "steel", [16.1, 0, s * 8.4], 1.9, -46.4, -28.8, 1.7);
    k.pipe("dark", [[18, 46, s * 8.4], [19.6, 45.4, s * 8.7], [19.8, 43, s * 8.7], [19.8, 26, s * 8.6], [19.6, 24.4, s * 8.6], [17.6, 23.6, s * 8.6]], 0.45, 10);
    k.pipe("dark", [[17, 24.4, s * 9.6], [16.8, 18, s * 10], [16, 15.6, s * 10], [13.8, 15, s * 10]], 0.42, 10);
    k.pipe("dark", [[17.4, -18, s * 9], [20.4, -18.6, s * 8.4], [21, -20.6, s * 8.2], [21, -33, s * 8], [20.2, -34.6, s * 8.2], [17.6, -35, s * 8.4]], 0.45, 10);
    onHull(k, "dark", HOUSE, s, 21, -28, -28, 1, 15, 3.4, 0.02);
    onHull(k, "window", HOUSE, s, 21, -22.4, -33.6, 9, 1, 1.4, 0.08);
    onHull(k, "window", HOUSE, s, 23.4, -14, -44, 14, 0.8, 0.6, 0.03);
    onHull(k, "dark", TAIL, s, 20, -72, -72, 1, 15, 2.6, 0.02);
    onHull(k, "radiator", TAIL, s, 20, -66.6, -77.4, 5, 2.4, 2.2, 0.08);
  });
  for (const [x, y, h] of [[30.4, 24, 8], [30.4, 27, 5], [25, -40, 6]]) {
    k.rod("steel", [x, y, 1.2], [x + h, y - 0.8, 1.2], 0.12);
    k.box("red", 0.4, 0.4, 0.4, [x + h, y - 0.8, 1.2]);
  }
  k.within([30.8, 34, 0], [0, 0, -Math.PI / 2 + 0.5], () => {
    k.rod("steel", [0, 0, 0], [0, 2, 0], 0.2);
    k.lathe("foil", [[0.05, 2.01], [1.6, 2.3], [2.9, 3.3], [2.95, 3.28], [1.7, 2.15], [0.05, 1.85]], [0, 0, 0], [0, 0, 0], 32);
    k.rod("steel", [0, 2, 0], [0, 4.6, 0], 0.07);
  });
  k.loft("dark", ([[42, 29.4, 30.4, 2, 1.6, 0.2], [38, 29.6, 32, 2.6, 1.8, 0.4], [22, 30, 32.2, 2.6, 1.8, 0.4], [20, 30, 31, 2.2, 1.8, 0.2]] as Section[]).map(outline));

  // Bow section below the blade: ribbed tank in front, windows, the docking port on the axis
  k.loft("gun", CHIN.map(outline));
  k.lathe("foil", Array.from({ length: 19 }, (_, i) => {
    const t = i / 18;
    return [7.8 * Math.sin(Math.PI * Math.pow(t, 0.8)) + 0.05, 66 + 28 * t] as const;
  }), [-6.4, 0, 0], [0, 0, 0], 40);
  for (let i = 3; i < 18; i++) {
    const t = i / 18;
    k.torus("dark", 7.85 * Math.sin(Math.PI * Math.pow(t, 0.8)), 0.24, [-6.4, 66 + 28 * t, 0], FLAT, 6, 40);
  }
  k.tube("hull", 1.9, 1.9, 24, [0, 94, 0], [0, 0, 0], 28);
  k.lathe("steel", [[1.9, 105], [2.5, 105.6], [2.5, 107.4], [1.7, 108.2], [1.3, 108], [1.1, 107.4], [0, 107.4]], [0, 0, 0], [0, 0, 0], 36);
  for (const y of [86, 91, 96, 101]) k.torus("dark", 1.95, 0.16, [0, y, 0], FLAT, 6, 28);
  for (let i = 0; i < 4; i++) k.within([0, 0, 0], [0, (i * Math.PI) / 2 + Math.PI / 4, 0], () => k.box("orange", 0.5, 1.6, 0.9, [2.6, 106.4, 0], [0, 0, 0], 0.1));
  both((s) => {
    onHull(k, "window", CHIN, s, 4.8, 73.4, 66.6, 2, 3.2, 1.7, 0.03);
    onHull(k, "window", CHIN, s, 4.8, 60, 30, 12, 1.2, 0.34, 0.02);
    armour(k, CHIN, s, 6.6, 74, 28, 6, 1.8, "armor", 0.7);
    onHull(k, "dark", CHIN, s, 1.2, 50, 50, 1, 46, 2.6, 0.02);
    ribbed(k, "hull", [-3.4, 0, s * 6.6], 2.5, 25, 66, 3.2);
    ribbed(k, "foil", [-8, 0, s * 3.4], 2.9, 28, 62, 3.4);
    k.pipe("dark", [[1.6, 24, s * 9], [0.6, 17.6, s * 9.6], [2.4, 12.4, s * 9.8], [8.4, 10.4, s * 10]], 0.5, 10);
  });
  // Two long booms ahead: particle counters far from the ship
  both((s) => {
    k.pipe("steel", [[-5, 28, s * 2.4], [-9, 33, s * 2.8], [-14.8, 37, s * 3], [-16.4, 42, s * 3], [-17.6, 100, s * 3]], 0.34, 8);
    for (const [y, r] of [[96, 1.3], [99, 1], [101.4, 0.7]]) k.torus("steel", r, 0.16, [-17.6, y, s * 3], FLAT, 8, 20);
    k.box("lamp", 0.3, 0.3, 0.3, [-17.6, 100.4, s * 3]);
  });

  // Ribbed belly between the hulls: the main tank
  ribbed(k, "foil", [4.6, 0, 0], 6.6, -32, 6, 3.4);
  k.loft("hull", ([[42, 4.6, 8.6, 6.4, 7, 0.6], [5, 4.4, 9, 7.4, 8, 0.6]] as Section[]).map(outline));
  k.loft("dark", ([[-30, 5.6, 10.4, 8, 9, 0.8], [-59, 7, 10.8, 9, 10, 0.8]] as Section[]).map(outline));

  // Neck and freight hull
  k.loft("armor", FREIGHT.map(outline));
  both((s) => {
    for (let i = 0; i < 4; i++) k.rod("steel", [-5.2 - i * 1.15, 12, s * (4.2 + i * 0.35)], [-5.2 - i * 1.15, -27, s * (4.2 + i * 0.35)], 0.5, 12);
    // Pylons up to the blade, curved like in the sketch
    k.loft("shell", ([[17.4, 1, 9.4, 1.6, 3, 0.4], [12.4, -11.4, 9.4, 2.4, 4, 0.6], [6, -10.4, 9.4, 3, 4.6, 0.6], [1, -10, 9.4, 1.6, 3, 0.4]] as Section[]).map((c) => outline(c).map(([x, y, z]) => [x, y, z + s * 3] as V3)));
    k.loft("shell", ([[-24, -10, 9.6, 3, 5, 0.6], [-31, -10, 10, 3, 5, 0.6], [-37, -3, 10.2, 2.6, 5, 0.6], [-44, 4, 10.4, 2, 5, 0.6], [-52, 8.6, 10.6, 1.6, 4, 0.3]] as Section[])
      .map((c) => outline(c).map(([x, y, z]) => [x, y, z + s * 4.6] as V3)));
    ribbed(k, "hull", [-15.2, 0, s * 7.4], 2.1, -28, 9, 2.4);
    k.loft("gun", ([[23, -23, -21.8, 9.4, 9, 0.3], [18, -23.4, -21, 10.8, 10.4, 0.5], [-27, -23.4, -21, 10.4, 10, 0.5]] as Section[]).map(outline));
    bay(k, FREIGHT, s, -28.4, -8, 28, 4.4, 8);
    onHull(k, "window", FREIGHT, s, -19.2, 12, -24, 14, 1.2, 0.34, 0.03);
    armour(k, FREIGHT, s, -32.4, 27, -22, 6, 1.8, "gun", 0.8);
    armour(k, FREIGHT, s, -30.6, 56, 34, 4, 2.6, "armor", 0.7);
    gunRing(k, [-20.6, 14, s * 10], [0.3, 0, s], ALBATROSS_GUN);
    onHull(k, "orange", FREIGHT, s, -28.4, 8.6, 8.6, 1, 1, 5, 0.1);
    k.pipe("dark", [[-13.4, 16, s * 6.6], [-13.4, 20, s * 7], [-15, 21, s * 7.2], [-20.6, 21, s * 8.4]], 0.5, 10);
    onHull(k, "lamp", FREIGHT, s, -25.4, 6.6, -22.6, 2, 0.5, 0.3, 0.3);
    // Pumps beside the loading tube
    for (let i = 0; i < 4; i++) k.pipe("dark", [[-28.6 + i * 1.1, 34 - i * 1.2, s * 4.6], [-28 + i * 1.1, 27, s * (6.6 + i * 0.1)], [-29.6 + i * 0.9, 21 - i, s * 8.4]], 0.4, 8);
  });
  // The heavy gun: ribbed barrel, rails that reach out of it
  k.tube("gun", 3.3, 2.8, 26, [-31.7, 72, 0], [0, 0, 0], 12);
  for (let y = 61; y < 85; y += 2.9) k.torus("steel", 3.25 - (y - 61) * 0.018, 0.36, [-31.7, y, 0], FLAT, 8, 12);
  k.lathe("armor", [[3.4, 57], [4.4, 58], [4.4, 62], [3.6, 63]], [-31.7, 0, 0], [0, 0, 0], 12);
  for (const x of [-30.3, -33.1]) k.box("gun", 1, 16, 1.5, [x, 90, 0], [0, 0, 0], 0.15);
  for (const y of [86, 90, 94]) k.box("steel", 4.4, 0.9, 2.4, [-31.7, y, 0], [0, 0, 0], 0.2);
  k.lathe("ember", [[1.4, 85.1], [0, 85.1]], [-31.7, 0, 0], [0, 0, 0], 12);
  turret(k, [-34.9, 6, 0], 1.2, -1);
  // Stern of the freight hull: fins and lights
  for (const x of [-15, -19, -23]) k.box("dark", 0.5, 4, 9.6, [x, -31.6, 0], [0, 0, 0], 0.1);
  k.loft("dark", ([[-26, -33, -31.6, 5, 4.4, 0.3], [-38, -31, -30.2, 2.6, 2.2, 0.2]] as Section[]).map(outline));

  // Engines side by side: shield, long barrel with coils, bell
  k.loft("dark", ([[-50, -3.6, 8, 13, 13, 1.4], [-58, -4, 7.6, 15.8, 15.2, 1.6], [-61, -4, 7.6, 15.8, 15.2, 1.6]] as Section[]).map(outline));
  for (const [x, end, z] of ALBATROSS_ENGINES) {
    k.within([x, 0, z], [0, 0, 0], () => {
      k.lathe("hull", [[3.4, -60], [3.4, -66], [2.7, -67.4], [2.7, end + 8.6], [2.2, end + 7.4]], [0, 0, 0], [0, 0, 0], 32);
      for (let y = -69; y > end + 9; y -= 2.6) k.torus("steel", 2.85, 0.34, [0, y, 0], FLAT, 8, 32);
      k.lathe("gold", [[2.9, -62], [3.6, -62.6], [3.6, -64], [2.9, -64.6]], [0, 0, 0], [0, 0, 0], 32);
      k.lathe("nozzle", Array.from({ length: 13 }, (_, i) => {
        const t = i / 12;
        return [1.5 + 3.5 * Math.pow(1 - t, 0.6), end + 7.8 * t] as const;
      }), [0, 0, 0], [0, 0, 0], 40);
      for (const t of [0.05, 0.3, 0.55]) k.torus("dark", 1.6 + 3.5 * Math.pow(1 - t, 0.6), 0.13, [0, end + 7.8 * t, 0], FLAT, 6, 40);
      k.lathe("ember", [[1.5, end + 7.6], [0, end + 7.6]], [0, 0, 0], [0, 0, 0], 24);
      for (let i = 0; i < 6; i++) k.within([0, 0, 0], [0, (i * Math.PI) / 3, 0], () => k.rod("steel", [0, -60, 3.7], [0, end + 8, 2.9], 0.14));
    });
  }

  // Radiators: four feathers on each side, the upper ones longest
  both((s) => {
    [[10.6, -106, 0.34], [6.6, -99.5, 0.1], [2.2, -94, -0.14], [-2.2, -88.5, -0.38]].forEach(([x, end, lift], i) => {
      k.within([x, 0, s * (i === 0 || i === 3 ? 12.8 : 15.2)], [0, 0, 0], () => {
        const [c, d] = [Math.cos(lift), Math.sin(lift)];
        for (let p = 0; p < 4; p++) {
          const w = 5.2;
          const from = -47 - p * 3.4;
          const to = end + p * 2.2;
          const m = 2.4 + p * (w + 0.35);
          k.frame([m * d, (from + to) / 2, s * m * c], [0, 1, 0], [c, 0, -s * d], () => {
            k.box("radiator", from - to, w, 0.22, [0, 0, 0], [0, 0, 0], 0.05);
            for (let j = 0; j < 9; j++) for (const f of [-0.14, 0.14]) k.rod("dark", [(from - to) * (j / 8 - 0.5) * 0.94, -w / 2 + 0.2, f], [(from - to) * (j / 8 - 0.5) * 0.94, w / 2 - 0.2, f], 0.07);
          });
        }
        const far = 2.4 + 3 * 5.55 + 2.6;
        k.rod("steel", [0, -46.4, 0], [far * d, -57.2, s * far * c], 0.3, 8);
        if (i === 1) k.box(s > 0 ? "red" : "green", 0.6, 0.6, 0.6, [far * d, -57.2, s * far * c]);
      });
    });
    // Feed lines from the blade
    k.pipe("dark", [[10, -52, s * 13], [7, -54, s * 14.4], [3.4, -55, s * 15], [2.4, -60, s * 15], [6, -66, s * 14.6], [10, -72, s * 13.6]], 0.5, 10);
  });

  // Masts at the stern of the neck: antennas with their small gear
  for (const [x, end, z] of [[-10.4, -95, 0], [-13, -78, 1.6], [-13, -66, -1.8]]) {
    k.rod("steel", [x, -28, z], [x, end, z], 0.24, 8);
    for (let i = 0; i < 4; i++) {
      const y = end + 2 + i * 5.4;
      k.rod("steel", [x - (i % 2 ? 1.6 : 0.8), y, z], [x + (i % 2 ? 0.8 : 1.8), y, z], 0.12);
      k.box(i % 2 ? "dark" : "foil", 0.6, 1.4, 0.6, [x + (i % 2 ? 0.8 : 1.8), y, z], [0, 0, 0], 0.1);
    }
    for (let i = 0; i < 3; i++) k.torus("steel", 0.9 - i * 0.2, 0.1, [x, end - i * 1.2, z], FLAT, 6, 16);
  }
  clutter(k, 91, 3.1, 34, 62, 14);
  thrusters(k);
}

/** Middle of the thruster blocks. */
export const ALBATROSS_BLOCKS: readonly V3[] = [[13.4, 84, 7.4], [13.4, 84, -7.4], [-1.4, 76, 9.4], [-1.4, 76, -9.4], [15.6, -56, 11], [15.6, -56, -11], [-27, -31, 6.6], [-27, -31, -6.6]];

function thrusters(k: Kit<Mat>): void {
  for (const [x, y, z] of ALBATROSS_BLOCKS) {
    k.within([x, y, z], [0, 0, 0], () => {
      k.box("gun", 1.9, 2.4, 1.9, [0, 0, 0], [0, 0, 0], 0.2);
      const out = (at: V3, rot: V3) => k.tube("nozzle", 0.2, 0.6, 1, at, rot, 14, true);
      out([0, 1.6, 0], [0, 0, 0]);
      out([0, -1.6, 0], [Math.PI, 0, 0]);
      out([Math.sign(x) * 1.4, 0, 0], [0, 0, -Math.sign(x) * Math.PI / 2]);
      out([0, 0, Math.sign(z) * 1.4], [Math.sign(z) * Math.PI / 2, 0, 0]);
    });
  }
}

export function buildAlbatross(m: Materials, name: string): THREE.Group {
  const k = new Kit<Mat>(true);
  parts(k);
  const inner = k.build(m, true, FINE.ship);
  for (const s of [1, -1] as const) {
    const label = sign(name.toUpperCase(), "#232a33", 4);
    const { z, out } = side(BRIDGE, 28, 21.6);
    const normal = new THREE.Vector3(out[0], out[1], s).normalize();
    const along = new THREE.Vector3(0, -s, 0);
    label.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, new THREE.Vector3().crossVectors(normal, along), normal));
    label.position.set(21.6, 28, s * z).addScaledVector(normal, 0.06);
    inner.add(label);
  }
  inner.rotation.y = Math.PI;
  const group = new THREE.Group();
  group.add(inner);
  return group;
}
