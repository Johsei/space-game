// The Heron's bridge: a warship's command post. The commander sits a step above the crew: the two
// pilots left and right ahead, sensors and weapons further out, all in one arc before a low band of
// armoured windows that leans back like the sail outside.
import * as THREE from "three/webgpu";

import type { CabinMat } from "../cabin";
import { Kit, type V3 } from "../kit";
import { random } from "../textures";
import type { Post } from "./crew";
import { aftDeck, belted, chair, facing, keys, type Mats, monitor, plate, post, projector, type Room, type ScreenAt, tiles, wall, wayIn, windows } from "./parts";

const LOW = -0.12;
const TOP = 2.42;
/** Where the way from the decks comes up: from here to the aft deck, half as wide; as in core/src/inside.rs. */
const IN = { from: 0.46, half: 0.53 };
/** Corners of the window band from port to starboard: along the sill and along the head. */
const mirror = (p: readonly V3[]): V3[] => [...p, ...[...p].reverse().map(([x, y, z]) => [-x, y, z] as V3)];
const SILL = mirror([[-3.6, 0.62, -0.9], [-3.1, 0.56, -3.1], [-1.2, 0.52, -4.5]]);
const HEAD = mirror([[-3.05, TOP, -0.7], [-2.5, TOP, -2.3], [-0.98, TOP, -3.0]]);

export function heron(m: Mats): Room {
  const k = new Kit<CabinMat>();
  const rnd = random(1912);
  const screens: ScreenAt[] = [];
  const crew: Post[] = [];

  const glass = windows(k, SILL, HEAD, 0.13, [0.84]);
  // Hull below the sill and the ledge in front of it
  for (let i = 0; i + 1 < SILL.length; i++) {
    const [a, b] = [SILL[i], SILL[i + 1]];
    plate(k, "panel", [[a[0], LOW, a[2]], [b[0], LOW, b[2]], b, a]);
    const mid: V3 = [(a[0] + b[0]) / 2, 0.44, (a[2] + b[2]) / 2];
    facing(k, mid, [0, 0.44, 0], () => {
      const w = Math.hypot(a[0] - b[0], a[2] - b[2]);
      k.box("black", w * 0.98, 0.09, 0.34, [0, 0, 0.12], [0, 0, 0], 0.03);
      k.box("strip", w * 0.9, 0.008, 0.008, [0, -0.02, 0.292]);
      for (let v = 0; v < 9; v++) k.box("panel", w * 0.07, 0.012, 0.2, [(v - 4) * w * 0.1, 0.048, 0.12], [0, 0, 0], 0.003);
      k.within([0, -0.3, 0.03], [0, 0, 0], () => keys(k, rnd, w * 0.5, 0.26, 0.032));
    });
  }

  // Floor in two heights
  tiles(k, -3.6, -4.6, 3.6, IN.from, LOW);
  k.box("panel", 2.5, -LOW, IN.from + 1.1, [0, LOW / 2 - 0.01, (IN.from - 1.1) / 2], [0, 0, 0], 0.03);
  tiles(k, -1.2, -1.05, 1.2, IN.from - 0.02, 0.01);
  // Behind the commander one comes in from the decks.
  for (const s of [1, -1]) {
    tiles(k, s > 0 ? IN.half + 0.1 : -3.6, IN.from, s > 0 ? 3.6 : -IN.half - 0.1, 2.5, LOW);
  }
  wayIn(k, LOW, 2.5, IN.half, 2.5 - IN.from);
  k.box("strip", 2.3, 0.012, 0.012, [0, -0.06, -1.108]);
  k.box("orange", 2.5, 0.03, 0.02, [0, -0.012, -1.1]);
  for (const s of [1, -1]) k.box("strip", 0.012, 0.012, IN.from + 1, [s * 1.258, -0.05, (IN.from - 1.1) / 2]);

  // Walls, ceiling with heavy ribs
  for (const s of [1, -1] as const) {
    const [a, b] = [[s * 3.6, -0.9], [s * 3.6, 2.5]] as const;
    if (s > 0) wall(k, rnd, b, a, LOW, TOP, "panel");
    else wall(k, rnd, a, b, LOW, TOP, "panel");
  }
  aftDeck(k, -3.6, 3.6, LOW, TOP, 2.5);
  plate(k, "black", [...HEAD.map(([x, z]) => [x, TOP + 0.05, z] as V3), [3.7, TOP + 0.05, 2.6], [-3.7, TOP + 0.05, 2.6]]);
  for (let i = 0; i < 6; i++) {
    const z = 2.2 - i * 0.8;
    const wide = z < -0.8 ? 6 - (-0.8 - z) * 1.1 : 7.2;
    k.box("panel", wide, 0.16, 0.18, [0, TOP - 0.05, z], [0, 0, 0], 0.03);
    k.box("black", wide * 0.98, 0.03, 0.08, [0, TOP - 0.14, z], [0, 0, 0], 0.01);
    for (const s of [1, -1]) if (i < 5) k.box(i % 2 ? "white" : "amber", 0.035, 0.014, 0.52, [s * 1.12, TOP - 0.05, z - 0.4], [0, 0, 0], 0.004);
  }
  for (const [x, r, mat] of [[-0.5, 0.05, "steel"], [-0.36, 0.032, "orange"], [0.42, 0.045, "steel"], [0.55, 0.03, "black"]] as const) {
    k.rod(mat, [x, TOP - 0.17, 2.5], [x, TOP - 0.17, -2.6], r, 12);
  }
  // Beam over the window with breakers and two hanging screens
  k.box("panel", 1.5, 0.2, 0.3, [0, TOP - 0.16, -2.5], [0.3, 0, 0], 0.04);
  k.within([0, TOP - 0.24, -2.36], [0.5, 0, 0], () => keys(k, rnd, 1.2, 0.12, 0.03));
  for (const [s, shows] of [[-1, "orbit"], [1, "near"]] as const) {
    const at: V3 = [s * 1.42, 1.98, -1.75];
    monitor(k, { shows, w: 0.78, h: 0.52, at, to: [0, 1.55, 0.2] }, screens, "amber", 0.07);
    for (const dx of [-0.22, 0.22]) k.rod("steel", [at[0] + dx, at[1] + 0.24, at[2] - 0.05], [at[0] + dx, TOP, at[2] - 0.05], 0.018, 8);
  }

  // Behind the commander: state of the ship at the sides, stowage
  for (const [s, shows] of [[-1, "ship"], [1, "orbit"]] as const) {
    monitor(k, { shows, w: 0.96, h: 0.64, at: [s * 3.46, 1.45, 1.1], to: [0, 1.45, 0.4] }, screens, "amber", 0.07);
    for (let i = 0; i < 3; i++) {
      k.box("pale", 0.44, 0.5, 0.42, [s * (1.62 + i * 0.5), LOW + 0.26, 2.2], [0, 0, 0], 0.03);
      k.box("black", 0.2, 0.03, 0.012, [s * (1.62 + i * 0.5), LOW + 0.4, 1.985]);
      k.box("orange", 0.36, 0.02, 0.012, [s * (1.62 + i * 0.5), LOW + 0.08, 1.985]);
    }
  }

  // The two pilots ahead, sensors and weapons further out
  for (const [x, z, yaw, w, person, duty, shows] of [
    [-0.88, -2.35, 0.06, 1.2, "f1", "helm", ["flight", "scope"]], [0.88, -2.35, -0.06, 1.2, "m3", "helm", ["scope", "ship"]],
    [-2.1, -1.5, 0.75, 1.16, "f4", "sensors", ["near", "scope"]], [2.1, -1.5, -0.75, 1.16, "m1", "weapons", ["ship", "scope"]],
  ] as const) post(k, rnd, { screens, crew }, person, duty, [x, LOW, z], yaw, w, shows, "amber");

  // The commander's place: a console around the seat
  projector(k, [0, 0.98, -1.72], 0.26, 1.1, "amber");
  const eye: V3 = [0, 1.6, 0.15];
  for (const s of [1, -1]) {
    k.box("panel", 0.12, 0.9, 0.46, [s * 0.66, 0.45, -0.74], [0, 0, 0], 0.03);
    k.box("panel", 0.42, 0.05, 0.62, [s * 0.84, 0.8, -0.24], [0, s * -0.3, 0], 0.02);
    k.within([s * 0.84, 0.83, -0.24], [-Math.PI / 2, 0, s * -0.3], () => keys(k, rnd, 0.34, 0.5, 0.026));
    // Grips to hold on to in a fight
    k.pipe("orange", [[s * 0.62, 0.86, -0.58], [s * 0.62, 0.97, -0.55], [s * 0.62, 0.97, -0.4], [s * 0.62, 0.82, -0.36]], 0.017, 10);
  }
  k.box("panel", 1.5, 0.1, 0.46, [0, 0.89, -0.78], [0.35, 0, 0], 0.03);
  k.box("amber", 1.4, 0.006, 0.006, [0, 0.83, -0.555]);
  monitor(k, { shows: "flight", w: 0.44, h: 0.293, at: [0, 1.1, -0.9], to: eye }, screens, "amber");
  monitor(k, { shows: "ship", w: 0.36, h: 0.24, at: [-0.425, 1.106, -0.82], to: eye }, screens, "amber");
  monitor(k, { shows: "scope", w: 0.36, h: 0.24, at: [0.425, 1.106, -0.82], to: eye }, screens, "amber");
  screens.push({ shows: "lamps", w: 0.6, h: 0.04, at: [0, 0.885, -0.6], to: eye });
  k.box("black", 0.64, 0.06, 0.03, [0, 0.875, -0.62], [-0.8, 0, 0], 0.008);
  chair(k, [0, 0.01, 0.12], 0);

  const table = new THREE.Vector3(0, 1.32, -1.72);
  return {
    origin: { x: 23.55, y: 9 },
    seat: { at: [0, 0.01, 0.12], hand: [0.3, 0.78, 0.42], fingers: [-0.1, 0.1, 0.95], palm: [0, -1, 0.1], grip: 0.25, lean: 0.05, up: 0, back: 0 },
    belts: belted(m, [0, 0.01, 0.12]), group: k.build(m), glass, screens, crew, sights: [table, new THREE.Vector3(0, 1.6, -12), new THREE.Vector3(...eye)],
    tall: { eye, pitch: -20, fov: 78 }, wide: { eye, pitch: -14, fov: 64 },
    holo: { at: table, size: 0.52, foot: 0.99 },
    lamps: [
      { color: "#ffbf73", power: 14, reach: 8, at: [0, 2.05, -1.2] },
      { color: "#ffa04a", power: 5, reach: 5, at: [0, 0.75, -2.5] },
      { color: "#ff8a3a", power: 5, reach: 4, at: [-2.4, 1.0, -0.4] },
      { color: "#ff6a4a", power: 5, reach: 4, at: [2.4, 1.0, -0.4] },
      { color: "#ffd9a8", power: 12, reach: 8, at: [0, 2.05, 1.5] },
    ],
    ambient: 1.7, half: 4.6,
  };
}
