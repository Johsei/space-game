// The Albatross's bridge: a hall on two levels behind a wall of glass. The captain sits on the
// gallery, whose middle juts out over the pit with the two at the helm; below, four people work
// around the big projection table, two more at the ends of the gallery.
import * as THREE from "three/webgpu";

import type { CabinMat } from "../cabin";
import { Kit, type V3 } from "../kit";
import type { PersonKey } from "../people/person";
import { random } from "../textures";
import type { Duty, Post } from "./crew";
import { aftDeck, belted, chair, facing, keys, type Mats, monitor, plate, post, projector, railing, type Room, type ScreenAt, tiles, wall, wayIn, windows } from "./parts";

const PIT = -0.95;
/** How far the gallery juts out over the pit, and half its width there. */
const NOSE = { z: -4.0, half: 1.75 };
/** Where the way from the decks comes up: from here to the aft deck, half as wide; as in core/src/inside.rs. */
const IN = { from: 1.46, half: 0.53 };
/** The captain sits higher than the two at the helm. */
const CHAIR = { y: 0.13, z: 0.12 };
const SILL_Y = -0.55;
const TOP = 4.3;
const RAD = Math.PI / 180;
/** Middle of the curve the window wall follows, on the z axis. */
const C = 1.2;
const on = (deg: number, r: number, y: number): V3 => [r * Math.sin(deg * RAD), y, C - r * Math.cos(deg * RAD)];
const ANGLES = [-75, -55, -37, -20.5, -6.8, 6.8, 20.5, 37, 55, 75];

export function albatross(m: Mats): Room {
  const k = new Kit<CabinMat>();
  const rnd = random(2203);
  const screens: ScreenAt[] = [];
  const crew: Post[] = [];

  const glass = windows(k, ANGLES.map((a) => on(a, 9.2, SILL_Y)), ANGLES.map((a) => on(a, 7.4, TOP)), 0.16, [0.36, 0.78]);
  for (let i = 0; i + 1 < ANGLES.length; i++) {
    const [a, b] = [ANGLES[i], ANGLES[i + 1]];
    plate(k, "pale", [on(a, 9.2, PIT), on(b, 9.2, PIT), on(b, 9.2, SILL_Y), on(a, 9.2, SILL_Y)]);
    const w = 2 * 9 * Math.sin(((b - a) / 2) * RAD);
    facing(k, on((a + b) / 2, 9, SILL_Y - 0.1), [0, SILL_Y - 0.1, C], () => {
      k.box("panel", w * 0.99, 0.12, 0.5, [0, 0, 0.1], [0, 0, 0], 0.04);
      k.box("strip", w * 0.92, 0.012, 0.012, [0, -0.03, 0.352]);
      k.box("panel", w * 0.8, 0.44, 0.06, [0, -0.36, 0.0], [0, 0, 0], 0.03);
      for (let v = 0; v < 6; v++) k.box("black", w * 0.6, 0.018, 0.02, [0, -0.25 - v * 0.045, 0.03]);
    });
    // Ribs of the ceiling run from the window back over the gallery
    const from = new THREE.Vector3(...on(a, 7.4, TOP));
    const to = new THREE.Vector3(from.x * 0.42, TOP + 0.35, 3.4);
    k.rod("pale", from.toArray(), to.toArray(), 0.1, 10);
    k.rod("white", from.clone().lerp(to, 0.06).add(new THREE.Vector3(0.0, -0.105, 0)).toArray(), from.clone().lerp(to, 0.94).add(new THREE.Vector3(0, -0.105, 0)).toArray(), 0.014, 6);
  }
  plate(k, "panel", [...ANGLES.map((a) => on(a, 7.6, TOP + 0.12)), [7.4, TOP + 0.5, 3.6], [-7.4, TOP + 0.5, 3.6]]);
  k.torus("pale", 4.3, 0.11, [0, TOP + 0.06, C], [Math.PI / 2, 0, 0], 10, 64);
  k.torus("strip", 4.3, 0.02, [0, TOP - 0.06, C], [Math.PI / 2, 0, 0], 8, 64);

  // The pit
  tiles(k, -8.8, -8, 8.8, -1.9, PIT);
  k.box("pale", 17, -PIT - 0.04, 0.1, [0, PIT / 2, -1.9]);
  for (let i = -5; i <= 5; i++) k.box("panel", 1.2, -PIT - 0.4, 0.05, [i * 1.36, PIT / 2, -1.97], [0, 0, 0], 0.03);
  // The gallery with its railing, stairs at both sides
  k.box("pale", 17, 0.16, IN.from + 1.9, [0, -0.09, (IN.from - 1.9) / 2], [0, 0, 0], 0.03);
  tiles(k, -7.6, -1.75, 7.6, IN.from, 0.02, "panel");
  for (const s of [1, -1]) {
    const [x0, x1] = s > 0 ? [IN.half + 0.1, 7.6] : [-7.6, -IN.half - 0.1];
    k.box("pale", x1 - x0 + 0.9, 0.16, 3.7 - IN.from, [(x0 + x1 + s * 0.9) / 2, -0.09, (IN.from + 3.7) / 2], [0, 0, 0], 0.03);
    tiles(k, x0, IN.from, x1, 3.5, 0.02, "panel");
  }
  wayIn(k, 0.02, 3.5, IN.half, 3.5 - IN.from);
  // Where the captain sits: a dark disc in a ring of light, a step up
  k.tube("leather", 1.05, 1.05, 0.012, [0, 0.03, -0.35], [0, 0, 0], 64);
  k.torus("strip", 1.07, 0.012, [0, 0.03, -0.35], [Math.PI / 2, 0, 0], 8, 72);
  k.tube("pale", 0.46, 0.5, CHAIR.y, [0, CHAIR.y / 2 + 0.02, CHAIR.z], [0, 0, 0], 40);
  k.torus("strip", 0.47, 0.008, [0, CHAIR.y + 0.012, CHAIR.z], [Math.PI / 2, 0, 0], 8, 48);
  for (const s of [1, -1]) {
    // Benches along the back
    k.box("pale", 3.2, 0.36, 0.5, [s * 4, 0.2, 3.1], [0, 0, 0], 0.04);
    k.box("leather", 3.1, 0.1, 0.5, [s * 4, 0.42, 3.08], [0, 0, 0], 0.04);
    k.box("leather", 3.1, 0.42, 0.08, [s * 4, 0.72, 3.36], [-0.1, 0, 0], 0.035);
    k.box("strip", 3, 0.012, 0.012, [s * 4, 0.05, 2.845]);
  }
  k.box("strip", 15, 0.016, 0.016, [0, -0.06, -1.905]);
  const deep = -1.9 - NOSE.z;
  k.box("pale", 2 * NOSE.half, 0.16, deep, [0, -0.09, NOSE.z + deep / 2], [0, 0, 0], 0.03);
  tiles(k, -NOSE.half + 0.05, NOSE.z + 0.05, NOSE.half - 0.05, -1.75, 0.02, "panel");
  k.box("strip", 2 * NOSE.half - 0.1, 0.016, 0.016, [0, -0.06, NOSE.z - 0.005]);
  for (const s of [1, -1]) {
    k.box("strip", 0.016, 0.016, deep, [s * (NOSE.half + 0.005), -0.06, NOSE.z + deep / 2]);
    k.rod("pale", [s * (NOSE.half - 0.2), -0.1, NOSE.z + 0.3], [s * (NOSE.half - 0.5), PIT, -2.1], 0.06, 10);
  }
  for (const s of [1, -1]) {
    railing(k, [[s * (NOSE.half - 0.06), 0.02, NOSE.z + 0.15], [s * (NOSE.half - 0.06), 0.02, -2.9], [s * (NOSE.half - 0.06), 0.02, -1.8], [s * 2.8, 0.02, -1.8], [s * 3.9, 0.02, -1.8]]);
    railing(k, [[s * 5.3, 0.02, -1.8], [s * 6.3, 0.02, -1.8], [s * 7.2, 0.02, -1.8]]);
    for (let i = 0; i < 4; i++) k.box("panel", 1.2, 0.05, 0.3, [s * 4.6, -0.19 - i * 0.19, -2.05 - i * 0.26], [0, 0, 0], 0.012);
    for (const d of [-0.62, 0.62]) {
      k.rod("pale", [s * 4.6 + d, -0.1, -1.9], [s * 4.6 + d, PIT, -3.1], 0.05, 8);
      k.rod("steel", [s * 4.6 + d, 0.95, -1.9], [s * 4.6 + d, PIT + 1, -3.1], 0.026, 10);
      k.rod("steel", [s * 4.6 + d, PIT, -3.1], [s * 4.6 + d, PIT + 1, -3.1], 0.022, 8);
    }
  }

  // Walls behind and at the sides of the gallery
  const end = on(75, 8.5, 0);
  wall(k, rnd, [-end[0], end[2]], [-7.4, 3.5], 0.02, TOP + 0.4);
  wall(k, rnd, [7.4, 3.5], [end[0], end[2]], 0.02, TOP + 0.4);
  aftDeck(k, -7.4, 7.4, 0.02, TOP + 0.42, 3.5, "panel");

  // Big screens: two hang over the pit, two stand on the gallery
  for (const [s, shows] of [[-1, "orbit"], [1, "scope"]] as const) {
    const at: V3 = [s * 2.75, 3.15, -4.3];
    monitor(k, { shows, w: 1.62, h: 1.08, at, to: [0, 1.7, 0.4] }, screens, "cyan", 0.1);
    for (const dx of [-0.5, 0.5]) k.rod("steel", [at[0] + dx, at[1] + 0.5, at[2] - 0.08], [at[0] + dx, TOP + 0.3, at[2] - 0.08], 0.03, 8);
  }
  for (const [s, shows] of [[-1, "near"], [1, "ship"]] as const) monitor(k, { shows, w: 1.5, h: 1, at: [s * 5.6, 1.75, 0.6], to: [0, 1.7, 0.2] }, screens, "cyan", 0.1);

  const table: V3 = [0, PIT + 0.8, -5.5];
  projector(k, table, 0.82, 0.8);
  type At = readonly [number, number, number, number, PersonKey, Duty, ScreenAt["shows"][]];
  // The helm, with clear panes: the captain looks past them
  const helm: At[] = [[-1.0, 0.02, -2.7, 0.05, "f3", "helm", ["flight", "scope"]], [1.0, 0.02, -2.7, -0.05, "m4", "helm", ["orbit", "flight"]]];
  for (const [x, y, z, yaw, person, duty, shows] of helm) post(k, rnd, { screens, crew }, person, duty, [x, y, z], yaw, 1.1, shows, "cyan", true);
  // Around the table in the pit, and at the ends of the gallery
  const posts: At[] = [
    [-1.5, PIT, -6.45, 0.1, "f2", "comms", ["near", "scope"]], [1.5, PIT, -6.45, -0.1, "m2", "systems", ["ship", "flight"]],
    [-3.1, PIT, -4.6, 0.5, "m5", "sensors", ["scope", "near"]], [3.1, PIT, -4.6, -0.5, "m1", "weapons", ["scope", "ship"]],
    [-3.5, 0.02, -0.4, 0.45, "f1", "sensors", ["near", "orbit"]], [3.5, 0.02, -0.4, -0.45, "f4", "systems", ["ship", "scope"]],
  ];
  for (const [x, y, z, yaw, person, duty, shows] of posts) post(k, rnd, { screens, crew }, person, duty, [x, y, z], yaw, 1.3, shows);

  chair(k, [0, CHAIR.y, CHAIR.z], 0, "pale");
  // The captain's desk at the edge of the gallery
  const eye: V3 = [0, 1.72, 0.1];
  k.box("pale", 0.5, 1.0, 0.24, [0, 0.5, -1.16], [0, 0, 0], 0.05);
  for (const x of [-0.2, 0.2]) k.box("strip", 0.012, 0.8, 0.01, [x, 0.5, -1.038]);
  k.box("panel", 0.3, 0.76, 0.02, [0, 0.5, -1.036], [0, 0, 0], 0.01);
  k.box("panel", 1.7, 0.07, 0.42, [0, 1.02, -1.04], [0.3, 0, 0], 0.03);
  k.box("leather", 1.74, 0.045, 0.06, [0, 0.965, -0.82], [0, 0, 0], 0.02);
  k.box("cyan", 1.6, 0.006, 0.006, [0, 0.935, -0.805]);
  // A rail to hold on to, within reach
  k.pipe("pale", [[-0.7, 0.97, -0.8], [-0.62, 1.0, -0.5], [-0.4, 1.01, -0.42], [0.4, 1.01, -0.42], [0.62, 1.0, -0.5], [0.7, 0.97, -0.8]], 0.02, 10);
  for (const s of [1, -1]) {
    k.within([s * 0.66, 1.06, -0.98], [-Math.PI / 2 + 0.3, 0, 0], () => keys(k, rnd, 0.36, 0.26, 0.026));
    k.pipe("steel", [[s * 0.86, 0.97, -0.84], [s * 0.92, 1.07, -0.92], [s * 0.92, 1.07, -1.14], [s * 0.86, 1.02, -1.22]], 0.02, 10);
  }
  monitor(k, { shows: "flight", w: 0.46, h: 0.307, at: [0, 1.195, -1.0], to: eye }, screens);
  monitor(k, { shows: "ship", w: 0.37, h: 0.247, at: [-0.44, 1.207, -0.91], to: eye }, screens);
  monitor(k, { shows: "scope", w: 0.37, h: 0.247, at: [0.44, 1.207, -0.91], to: eye }, screens);
  screens.push({ shows: "lamps", w: 0.6, h: 0.04, at: [0, 0.985, -0.79], to: eye });

  const above = new THREE.Vector3(0, 0.95, -5.5);
  return {
    origin: { x: 50.1, y: 26.68 },
    seat: { at: [0, CHAIR.y, CHAIR.z], hand: [0.3, 0.78, 0.42], fingers: [-0.1, 0.1, 0.95], palm: [0, -1, 0.1], grip: 0.25, lean: 0.05, up: 0, back: 0 },
    belts: belted(m, [0, CHAIR.y, CHAIR.z]), group: k.build(m), glass, screens, crew, sights: [above, new THREE.Vector3(0, 1.2, -30), new THREE.Vector3(...eye)],
    tall: { eye, pitch: -20, fov: 78 }, wide: { eye, pitch: -14, fov: 64 },
    holo: { at: above, size: 1.5, foot: table[1] + 0.01 },
    lamps: [
      { color: "#dff1ff", power: 40, reach: 18, at: [0, 3.9, -2.4] },
      { color: "#5fc6ff", power: 14, reach: 8, at: [0, -0.2, -6.2] },
      { color: "#ffe2bd", power: 14, reach: 9, at: [-4.2, 3.3, 0.8] },
      { color: "#ffe2bd", power: 14, reach: 9, at: [4.2, 3.3, 0.8] },
      { color: "#8fd4ff", power: 0.7, reach: 2.2, at: [0, 1.4, -0.7] },
    ],
    ambient: 1.9, half: 9.5,
  };
}
