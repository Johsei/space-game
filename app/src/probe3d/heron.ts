// Heron, 140 m, after "Schiff 1" by CHS (docs/bilder/skizzen/schiff-1.jpg). What is what:
// the bundle of tubes is the backbone and holds the reaction mass; the sail above carries bridge
// and cabins, high up where the crew sees over its own ship; the keel below is the hold. The long
// neck keeps docking port and air lock clear of all that. The cone of rings at the stern is the
// magnetic nozzle: the coils hold the plasma off the plug it flows along. What a side view cannot
// show: the ship is broad, with armoured shoulders, three engines side by side and radiators like
// swept wings (Jojo, 24.12.2026: much broader, more of a warship).
import * as THREE from "three";

import { gunRing, silos, turret } from "./arms";
import { armour, both, onHull, outline, type Section, side, top } from "./hulls";
import { Kit, type V3 } from "./kit";
import { clutter, FINE, type Mat, type Materials, sign } from "./models";

/** Size of the turrets and lids (arms.ts); the turning parts are drawn by batteries.ts. */
export const HERON_GUN = 1.15;
export const HERON_TUBE = 1.05;

/** Bridge and cabins. */
export const SAIL: Section[] = [
  [38, 4.2, 4.9, 0.7, 0.4, 0.2], [30, 3.9, 9.3, 3.6, 1.1], [22, 3.9, 12.8, 6.4, 1.9], [12.5, 4, 16.9, 8.6, 3], [9, 4, 18.4, 9, 3.4],
  [-17, 4, 18.4, 9.6, 3.8], [-19.5, 4, 17.2, 9.4, 3.8], [-22, 4, 12.8, 9, 4.2], [-27, 4, 9.4, 8, 5], [-34, 4, 7.9, 6.6, 5], [-47, 4, 7.4, 5, 4],
];
/** The broad main hull under it; in the side view it is the foot of the sail. */
export const BODY: Section[] = [
  [41, 3, 3.9, 0.9, 0.6, 0.2], [31, 2.4, 5.8, 6, 3.6, 0.9], [14, 1.9, 7.8, 15.4, 10, 1.3], [3, 1.8, 8.3, 20.4, 14.4, 1.6], [-15, 1.8, 8.3, 21.6, 15.4, 1.6],
  [-22, 1.9, 7.8, 19.4, 14.4, 1.4], [-34, 2, 7.2, 18.4, 14.6, 1.2], [-47, 2, 7, 20.4, 16.6, 1.2],
];
/** Around tubes and keel. */
const CUFF: Section[] = [[-1, -3.4, 2.4, 14.6, 15.4, 1], [-3.4, -3.8, 2.6, 16, 17, 1.2], [-18.4, -3.8, 2.6, 16, 17, 1.2], [-20.8, -3.4, 2.4, 14.6, 15.4, 1]];
/** The hold. */
export const KEEL: Section[] = [
  [23, -5, -4.2, 0.9, 3, 0.2], [12, -8, -3.2, 4.4, 10.4], [1, -12.4, -2.6, 7, 15.4, 1.2], [-17, -12.6, -2.6, 7.4, 16, 1.2], [-21.5, -11.4, -2.8, 6.8, 14.6, 1.2],
  [-35, -4.7, -3.2, 1.4, 7, 0.3],
];
/** The engines side by side: where across the ship, and how big. */
export const HERON_ENGINES: readonly { z: number; size: number }[] = [{ z: 0, size: 1 }, { z: 16.4, size: 0.8 }, { z: -16.4, size: 0.8 }];
const FLAT: V3 = [Math.PI / 2, 0, 0];

function parts(k: Kit<Mat>): void {
  // Neck: docking port with its claws, a node with two side hatches, tunnel to the hull
  k.lathe("steel", [[0, 69.6], [1.25, 69.6], [1.6, 70], [1.85, 69.8], [1.85, 68.6], [1.55, 67.8], [1.55, 60]]);
  for (let i = 0; i < 3; i++) {
    k.within([0, 0, 0], [0, (i * 2 * Math.PI) / 3, 0], () => {
      k.pipe("dark", [[1.7, 66, 0], [2.9, 67.6, 0], [2.6, 69.7, 0]], 0.24, 8);
      k.box("orange", 0.5, 0.9, 0.7, [2.55, 69.3, 0], [0, 0, 0], 0.1);
    });
  }
  k.tube("hull", 1.55, 1.55, 28, [0, 46, 0], [0, 0, 0], 24);
  k.lathe("shell", Array.from({ length: 17 }, (_, i) => {
    const a = (i / 16) * Math.PI - Math.PI / 2;
    return [3.25 * Math.cos(a), 56 + 3.25 * Math.sin(a)] as const;
  }));
  both((s) => {
    for (const [r, z, m] of [[2.1, 2.52, "dark"], [1.5, 2.95, "steel"], [0.95, 3.22, "dark"]] as const) k.torus(m, r, 0.2, [0, 56, s * z], [0, 0, 0], 8, 36);
    k.tube("glass", 0.7, 0.7, 0.3, [0, 56, s * 3.2], FLAT, 24);
  });
  for (let y = 36; y < 53; y += 4) k.torus("dark", 1.58, 0.12, [0, y, 0], FLAT, 6, 24);

  // Backbone: three long tubes above, three shorter ones below
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 6;
    const [x, z] = [2.75 * Math.sin(a), 2.75 * Math.cos(a)];
    const front = x > 0.1 ? 58.6 : x < -2 ? 34 : 44;
    const m: Mat = i % 2 ? "foil" : "hull";
    k.lathe(m, [[0, front], [0.7, front - 0.15], [1.15, front - 0.8], [1.25, front - 1.6], [1.25, x > 2 ? 44 : -47]], [x, 0, z], [0, 0, 0], 24);
    for (let y = front - 6; y > (x > 2 ? 44 : -46); y -= 6) if (y > -1 || y < -21) k.torus("dark", 1.28, 0.08, [x, y, z], FLAT, 6, 20);
    if (x > 0.1) k.rod("dark", [x, front - 1, z], [x, front + 1.4, z], 0.1);
  }
  // Around the ramp from the neck up into the hull, where the uppermost tube ends
  k.loft("armor", ([[45, -1.4, 3.6, 1.6, 1.2, 0.4], [41, -1.6, 4.3, 1.8, 1.7, 0.4], [30, 0.6, 5.7, 1.8, 1.7, 0.4], [27, 1.6, 5.2, 1.6, 1.4, 0.4]] as Section[]).map(outline));
  for (const y of [50, 41, 32, 23]) {
    // Frames hold tubes and neck together
    for (let i = 0; i < 6; i++) {
      const [a, b] = [i, i + 1].map((n) => (n * Math.PI) / 3 + Math.PI / 6);
      if (y > 43 && (Math.sin(a) < 0 || Math.sin(b) < 0)) continue;
      k.rod("steel", [4.05 * Math.sin(a), y, 4.05 * Math.cos(a)], [4.05 * Math.sin(b), y, 4.05 * Math.cos(b)], 0.2, 8);
      k.rod("steel", [1.1 * Math.sin(a), y, 1.1 * Math.cos(a)], [4.05 * Math.sin(a), y, 4.05 * Math.cos(a)], 0.14);
    }
  }
  // Two more bundles under the shoulders
  both((s) => {
    for (const [x, z, front, m] of [[0.6, 7.2, 27, "hull"], [-1.8, 9.2, 22, "foil"], [0.6, 11.4, 17, "hull"]] as const) {
      k.lathe(m, [[0, front], [0.7, front - 0.15], [1.2, front - 0.9], [1.3, front - 1.8], [1.3, -47]], [x, 0, s * z], [0, 0, 0], 24);
      for (let y = front - 5; y > -46; y -= 6) if (y > -1 || y < -21) k.torus("dark", 1.33, 0.08, [x, y, s * z], FLAT, 6, 20);
    }
  });
  // Bow gun: two long rails between the upper tubes
  for (const z of [0.55, -0.55]) k.box("gun", 0.9, 27, 0.42, [4.4, 50.5, z], [0, 0, 0], 0.08);
  for (let y = 38; y < 64; y += 3.4) k.box("steel", 1.3, 0.5, 2, [4.4, y, 0], [0, 0, 0], 0.1);
  k.box("gun", 1.6, 2.6, 2.4, [4.4, 63, 0], [0, 0, 0], 0.25);

  // Radar under the neck
  k.box("dark", 0.35, 13, 2.2, [-4.7, 39, 0], [0, 0, 0], 0.12);
  k.lathe("shell", [[0, 28.4], [0.6, 29.6], [0.95, 32], [0.9, 36], [0.5, 38.2], [0, 39]], [-5.9, 0, 0], [0, 0, 0], 20);
  k.rod("steel", [-4.6, 34, 0], [-3.6, 34, 0], 0.4, 8);

  // Sail
  k.loft("armor", BODY.map(outline));
  k.loft("shell", SAIL.map(outline));
  // Its front is glass: the bridge looks ahead over the neck
  const canopy = SAIL.slice(0, 3).map(([y, lo, hi, wl, wh, cut]) => {
    const mid = lo + (hi - lo) * 0.45;
    return [y - 0.4, mid, hi + 0.12, side(SAIL, y, mid).z + 0.12, wh + 0.12, cut] as Section;
  });
  k.loft("glass", canopy.map(outline));
  for (let i = 1; i < 6; i++) {
    const y = 38 - i * 2.75;
    const at = (x: number, s: number): V3 => [x, y, s * (side(SAIL, y, x).z + 0.2)];
    const [a, b] = SAIL[1][0] < y ? [SAIL[0], SAIL[1]] : [SAIL[1], SAIL[2]];
    const t = (y - a[0]) / (b[0] - a[0]);
    const top = a[2] + (b[2] - a[2]) * t;
    const mid = 4 + (top - 4) * 0.45;
    both((s) => k.rod("dark", at(mid, s), at(top - 0.5, s), 0.14));
    k.rod("dark", at(top - 0.5, 1), at(top - 0.5, -1), 0.14);
  }
  both((s) => {
    const row = (m: Mat, x: number, y0: number, y1: number, n: number, w: number, h: number, up = 0.02) => onHull(k, m, SAIL, s, x, y0, y1, n, w, h, up);
    // The long band of windows from the sketch, behind an armoured frame
    row("gun", 15.9, 1.4, 1.4, 1, 16, 2.7, 0.06);
    row("window", 15.9, 7.7, -4.9, 11, 1.02, 1.1, 0.16);
    for (const [x, y0, y1, n] of [[13.4, 11, -15, 17]] as const) {
      for (let i = 0; i < n; i++) {
        const y = y0 + ((y1 - y0) * i) / (n - 1);
        if ((i * 7 + n) % 5 < 3) row("window", x, y, y, 1, 0.9, 0.3); // slits, and not every light is on
      }
    }
    row("dark", 14.8, -13, -13, 1, 3.4, 2.2);
    row("orange", 17.3, -9.5, -13.5, 2, 2.6, 0.7);
    row("lamp", 17.4, 7, -16, 2, 0.4, 0.24, 0.1);
    armour(k, SAIL, s, 9.6, 17, -20, 6, 2.2, "armor", 0.5);
    // The bridge behind the glass
    for (let i = 0; i < 6; i++) row("window", 5.6 + i * 0.4, 31 - i * 1.8, 31 - i * 1.8, 1, 1.2, 0.26, 0.18);

    // Shoulders: two layers of armour, darker plates at the edge
    armour(k, BODY, s, 5.6, 27, -44, 11, 3.6, "armor", 0.7);
    armour(k, BODY, s, 3.6, 24, -43, 9, 0.9, "gun", 1.3);
    onHull(k, "orange", BODY, s, 6.4, 8, 8, 1, 1.2, 2, 0.5);
    onHull(k, "lamp", BODY, s, 3.6, 12, -40, 3, 0.5, 0.3, 0.9);
    for (const [y, z, w, d] of [[-20, 12.4, 6, 3], [-27, 11, 5, 4.4], [-36, 11.4, 9, 4.6]]) k.box("gun", 0.5, w, d, [top(BODY, y) + 0.05, y, s * z], [0, 0, 0], 0.15);
    turret(k, [8.2, -1.5, s * 13], 1.12);
    silos(k, [8.4, -11.6, s * 12.8], [1, 0, 0], 3, HERON_TUBE);
    gunRing(k, [6.9, 15.5, s * 9.6], [1, 0, s * 0.3], HERON_GUN);
    gunRing(k, [7.1, -43, s * 13.6], [1, 0, s * 0.3], HERON_GUN);
    gunRing(k, [-3.4, 15.4, s * 6.6], [-0.4, 0, s], HERON_GUN);
  });
  // Decks on top: sensors, the fork is an antenna
  k.loft("dark", ([[12.8, 18.2, 18.9, 1.5, 1.2, 0.3], [9.5, 18.2, 20, 2.2, 1.9, 0.3], [-9, 18.2, 20, 2.2, 1.9, 0.3], [-10.5, 18.2, 19.2, 2, 1.7, 0.3]] as Section[]).map(outline));
  k.loft("armor", ([[10.4, 20, 20.6, 1, 0.8, 0.2], [8, 20, 21.6, 1.4, 1.1, 0.3], [-4.6, 20, 21.6, 1.4, 1.1, 0.3], [-5.6, 20, 20.8, 1.3, 1, 0.2]] as Section[]).map(outline));
  gunRing(k, [18.5, -11.4, 0], [1, 0, 0], HERON_GUN);
  k.rod("steel", [20.9, 8, 0], [20.9, 12.2, 0], 0.16, 8);
  k.pipe("steel", [[22.1, 13.6, 0], [21.3, 12.7, 0], [20.9, 12.2, 0], [20.5, 12.7, 0], [19.7, 13.6, 0]], 0.13, 8);
  k.rod("steel", [19.3, -2, 2.5], [19.3, 21.5, 2.5], 0.14, 8);
  k.lathe("shell", [[0, 11.6], [0.45, 12.6], [0.45, 15.4], [0, 16.8]], [18.9, 0, 2.5], [0, 0, 0], 14);
  k.rod("steel", [18, -12, -1.6], [24.5, -13.5, -1.6], 0.08);
  k.rod("steel", [18, -15, 1.2], [22.5, -15.5, 1.2], 0.07);
  k.box("red", 0.3, 0.3, 0.3, [24.6, -13.5, -1.6]);
  // A dish behind the decks
  k.within([19.8, -15, -1.6], [0.5, 0, -0.5], () => {
    k.lathe("foil", [[0.05, 0.01], [0.9, 0.2], [1.6, 0.75], [1.65, 0.74], [0.95, 0.1], [0.05, -0.1]], [0, 0, 0], [0, 0, 0], 28);
    k.rod("steel", [0, 0, 0], [0, 1.5, 0], 0.05);
  });

  // Collar between shoulders, tubes and keel: air lock and machinery
  k.loft("shell", CUFF.map(outline));
  for (const y of [-2.6, -19.2]) k.loft("gun", ([[y + 1.4, -3.6, 2.6, 15.6, 16.6, 1], [y + 0.9, -4.2, 3, 16.8, 17.8, 1.3], [y - 0.9, -4.2, 3, 16.8, 17.8, 1.3], [y - 1.4, -3.6, 2.6, 15.6, 16.6, 1]] as Section[]).map(outline));
  both((s) => {
    for (const [x, long] of [[1.1, 5.4], [0, 3], [-1.1, 3], [-2.2, 5.4]]) {
      onHull(k, "gun", CUFF, s, x, -10.9, -10.9, 1, long + 0.6, 0.85, 0.05, 0.3);
      onHull(k, "window", CUFF, s, x, -10.9, -10.9, 1, long, 0.36, 0.2, 0.14);
    }
  });

  // Keel with the gate of the hold
  k.loft("armor", KEEL.map(outline));
  k.loft("gun", ([[1.6, -13, -12, 6.4, 7.2, 0.3], [-17.4, -13.2, -12.1, 6.8, 7.6, 0.3]] as Section[]).map(outline));
  both((s) => {
    const { z, out } = side(KEEL, -8, -8);
    k.frame([-8, -9.5, s * z], [0, 1, 0], [out[0], 0, s], () => {
      const trapeze = (grow: number, deep: number): V3[] => [[-8.8 - grow, 1.7 + grow, deep], [8.8 + grow, 1.7 + grow, deep], [6 + grow, -1.7 - grow, deep], [-6 - grow, -1.7 - grow, deep]];
      const m = s > 0 ? 1 : -1;
      const turned = (p: V3[]) => p.map(([x, y, d]) => [x, y * m, d] as V3);
      k.loft("dark", [turned(trapeze(0.6, -0.4)), turned(trapeze(0.45, 0.28))]);
      k.loft("bay", [turned(trapeze(0, 0.2)), turned(trapeze(-0.1, 0.32))]);
      for (let i = -3; i <= 3; i++) k.box("dark", 0.22, 3.1, 0.24, [i * 1.75, 0, 0.36]);
      for (const x of [-7.6, 7.6]) k.box("lamp", 0.5, 0.18, 0.12, [x, m * 1.35, 0.4]);
    });
    armour(k, KEEL, s, -5, 14, -28, 7, 1.7, "armor", 0.6);
    armour(k, KEEL, s, -11.3, 0.6, -17, 3, 1.1, "gun", 0.6);
    onHull(k, "lamp", KEEL, s, -6.6, 11, -25, 2, 0.4, 0.3, 0.1);
  });
  turret(k, [-9.6, 7, 0], 0.95, -1);
  gunRing(k, [-13.2, -13, 0], [-1, 0, 0], HERON_GUN);

  // Radiators like swept wings, hanging a little, behind an armoured edge
  both((s) => {
    const [c, d] = [Math.cos(0.16), -Math.sin(0.16)];
    const at = (out: number, y: number): V3 => [4.4 + out * d, y, s * (17 + out * c)];
    for (let p = 0; p < 4; p++) {
      const m = 2.9 + p * 3.3;
      const [front, back] = [-22.5 - p * 4.4, -47 - p * 1.7];
      k.frame(at(m, (front + back) / 2), [0, 1, 0], [c, 0, -s * d], () => {
        const long = front - back;
        k.box("radiator", long, 3.1, 0.24, [0, 0, 0], [0, 0, 0], 0.05);
        for (let j = 0; j < 7; j++) for (const f of [-0.15, 0.15]) k.rod("dark", [long * (j / 6 - 0.5) * 0.92, -1.45, f], [long * (j / 6 - 0.5) * 0.92, 1.45, f], 0.06);
      });
    }
    const edge = (out: number, y: number, deep: number, half: number): V3[] => {
      const [x, , z] = at(out, y);
      return [[x - half, y, z], [x, y + deep, z], [x + half, y, z], [x, y - deep, z]];
    };
    k.loft("armor", [edge(-1, -17.4, 2.6, 0.9), edge(8, -29, 1.8, 0.6), edge(16.4, -40.4, 1.2, 0.4)]);
    k.loft("gun", [edge(15.4, -39.4, 1.3, 0.5), edge(16.2, -46, 6.4, 0.55), edge(16.8, -46.4, 5.8, 0.3)]);
    k.rod("steel", at(0, -46.6), at(15.8, -52), 0.2, 8);
    k.box(s > 0 ? "red" : "green", 0.45, 0.9, 0.45, at(16.9, -41.6));
  });

  // Engines: shield, drums with their coils, plug nozzles
  k.loft("gun", ([[-43, 0.4, 8, 13, 11, 1], [-47.4, -1.4, 8.8, 20, 17, 1.6], [-49, -1.4, 8.8, 20, 17, 1.6]] as Section[]).map(outline));
  for (const { z, size } of HERON_ENGINES) engine(k, z, size);
  clutter(k, 71, 1.25, 45, 52, 12);
  thrusters(k);
}

/** Radii and places of the coils behind an engine of size 1, m behind its drum's front. */
const COILS = [[8.6, 14.4], [7.9, 15.9], [7.1, 17.3], [6.2, 18.6], [5.2, 19.8], [4.2, 20.9], [3.2, 21.9], [2.2, 22.8], [1.3, 23.6]] as const;

function engine(k: Kit<Mat>, z: number, f: number): void {
  k.within([0, -45.8, z], [0, 0, 0], () => {
    k.lathe("dark", [[0, 2.3 * f], [4.6 * f, 1.8 * f], [6.6 * f, 0.6 * f], [7.4 * f, -1.2 * f], [7.4 * f, -2 * f]]);
    k.lathe("armor", [[7.2 * f, -2 * f], [7.2 * f, -10.6 * f], [6.7 * f, -12.2 * f]]);
    for (const y of [-2.8, -6.2, -9.8]) k.torus("gun", 7.25 * f, 0.28 * f, [0, y * f, 0], FLAT, 8);
    for (let i = 0; i < 12; i++) {
      k.within([0, 0, 0], [0, (i * Math.PI) / 6, 0], () => {
        // Armour petals over the drum
        k.box(i % 2 ? "armor" : "gun", 2.9 * f, 6.4 * f, 0.6 * f, [0, -6 * f, 7.3 * f], [0, 0, 0], 0.18 * f);
        if (i % 3 === 0) k.box("gold", 1.2 * f, 1.4 * f, 0.5 * f, [0, -10 * f, 7 * f], [0, 0, 0], 0.1 * f);
      });
    }
    k.lathe("ember", [[6.6 * f, -12.25 * f], [5.3 * f, -12.25 * f]]);
    k.lathe("nozzle", Array.from({ length: 13 }, (_, i) => {
      const t = i / 12;
      return [(0.35 + 5.1 * Math.pow(1 - t, 1.5)) * f, (-12 - 12 * t) * f] as const;
    }));
    for (const [r, y] of COILS) k.torus(r > 8 ? "gun" : "steel", r * f, (0.24 + r * 0.026) * f, [0, -y * f, 0], FLAT, 8, 40);
    for (let i = 0; i < 6; i++) {
      k.within([0, 0, 0], [0, (i * Math.PI) / 3, 0], () => {
        k.rod("dark", [0, -10.8 * f, 7 * f], [0, -COILS[0][1] * f, COILS[0][0] * f], 0.24 * f, 8);
        COILS.slice(1).forEach(([r, y], j) => k.rod("dark", [0, -COILS[j][1] * f, COILS[j][0] * f], [0, -y * f, r * f], 0.16 * f));
      });
    }
  });
}

/** Middle of the thruster blocks. */
export const HERON_BLOCKS: readonly V3[] = [[3.4, 47, 4.2], [3.4, 47, -4.2], [-3.6, 42, 3.6], [-3.6, 42, -3.6], [8, -31, 13], [8, -31, -13], [1, -30, 16], [1, -30, -16]];

function thrusters(k: Kit<Mat>): void {
  for (const [x, y, z] of HERON_BLOCKS) {
    k.within([x, y, z], [0, 0, 0], () => {
      k.box("gun", 1.3, 1.6, 1.3, [0, 0, 0], [0, 0, 0], 0.15);
      k.rod("steel", [0, 0, 0], [-x * 0.35, 0, -z * 0.35], 0.2, 8);
      const out = (at: V3, rot: V3) => k.tube("nozzle", 0.14, 0.4, 0.7, at, rot, 14, true);
      out([0, 1.1, 0], [0, 0, 0]);
      out([0, -1.1, 0], [Math.PI, 0, 0]);
      out([Math.sign(x) * 0.95, 0, 0], [0, 0, -Math.sign(x) * Math.PI / 2]);
      out([0, 0, Math.sign(z) * 0.95], [Math.sign(z) * Math.PI / 2, 0, 0]);
    });
  }
}

export function buildHeron(m: Materials, name: string): THREE.Group {
  const k = new Kit<Mat>(true);
  parts(k);
  const inner = k.build(m, true, FINE.ship);
  for (const s of [1, -1]) {
    const label = sign(name.toUpperCase(), "#232a33", 2.5);
    const { z, out } = side(SAIL, -3, 11.8);
    const normal = new THREE.Vector3(out[0], 0, s).normalize();
    const along = new THREE.Vector3(0, -s, 0);
    label.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, new THREE.Vector3().crossVectors(normal, along), normal));
    label.position.set(11.8, -3, s * z).addScaledVector(normal, 0.05);
    inner.add(label);
  }
  // From the sketch's axes to those of the game's models: up is -x there.
  inner.rotation.y = Math.PI;
  const group = new THREE.Group();
  group.add(inner);
  return group;
}
