// The civil vessels between the stations (AP-32, sim::civil): seven kinds, each with the outline
// the core knows (`Kind::hull`), so that nobody touches what cannot be seen. Built with y ahead,
// x up and z to port like the big ships; `buildVessel` turns them to the axes of the game's
// models. Docking port at the nose.
import * as THREE from "three/webgpu";

import { VesselKind } from "@/core/sortie";

import { pointDefence } from "./arms";
import { armour, both, onHull, outline, type Section } from "./hulls";
import { Kit, type V3 } from "./kit";
import { clutter, type Mat, type Materials, sign } from "./models";

const FLAT: V3 = [Math.PI / 2, 0, 0];
const TAU = 2 * Math.PI;

export interface VesselLook {
  /** Where the engines blow, in the model's axes, and how big their flames are. */
  engines: V3[];
  flame: number;
  /** Lights at the sides: how far out, m. */
  beam: number;
  /** Length, m. */
  long: number;
}

export const VESSELS: Record<VesselKind, VesselLook> = {
  [VesselKind.Ferry]: { engines: [[0, -13, 3.2], [0, -13, -3.2]], flame: 0.22, beam: 5, long: 26 },
  [VesselKind.Hauler]: { engines: [[0, -24, 0]], flame: 0.4, beam: 7.6, long: 48 },
  [VesselKind.Tanker]: { engines: [[0, -22, 2.4], [0, -22, -2.4]], flame: 0.3, beam: 7.2, long: 44 },
  [VesselKind.Tug]: { engines: [[2.6, -9, 2.6], [2.6, -9, -2.6], [-2.6, -9, 2.6], [-2.6, -9, -2.6]], flame: 0.2, beam: 4.6, long: 18 },
  [VesselKind.Freighter]: { engines: [[0, -76, 6], [0, -76, -6]], flame: 0.9, beam: 16.4, long: 150 },
  [VesselKind.Pod]: { engines: [[0, -3.6, 0]], flame: 0.08, beam: 2.4, long: 7 },
  [VesselKind.Patrol]: { engines: [[0, -16, 2.7], [0, -16, -2.7]], flame: 0.32, beam: 5.4, long: 32 },
};

const around = (k: Kit<Mat>, n: number, build: (i: number) => void, start = 0) => {
  for (let i = 0; i < n; i++) k.within([0, 0, 0], [0, start + (i * TAU) / n, 0], () => build(i));
};
const loft = (k: Kit<Mat>, m: Mat, hull: readonly Section[]) => k.loft(m, hull.map(outline));

/** Docking port that ends at `y`, `r` wide. */
function port(k: Kit<Mat>, y: number, r = 1.4, long = 1.6): void {
  k.lathe("steel", [[r * 0.8, y - long], [r, y - long + 0.2], [r, y - 0.35], [r * 0.82, y], [r * 0.62, y], [r * 0.55, y - 0.3], [0, y - 0.3]], [0, 0, 0], [0, 0, 0], 24);
  k.torus("dark", r * 0.9, 0.09, [0, y - 0.1, 0], FLAT, 6, 24);
  k.torus("orange", r * 1.03, 0.1, [0, y - long + 0.35, 0], FLAT, 6, 24);
}

/** Bell with its throat at `y`, opening backwards. */
function bell(k: Kit<Mat>, x: number, y: number, z: number, r: number, long: number): void {
  k.lathe("nozzle", Array.from({ length: 8 }, (_, i) => {
    const t = i / 7;
    return [r * (0.32 + 0.68 * Math.sqrt(t)), y - long * t] as const;
  }), [x, 0, z], [0, 0, 0], 24);
  k.torus("steel", r * 0.75, r * 0.07, [x, y - long * 0.4, z], FLAT, 6, 24);
  k.lathe("ember", [[r * 0.3, y - long * 0.06], [0, y - long * 0.05]], [x, 0, z], [0, 0, 0], 12);
}

/** A pressed box with ribs, doors at one end; `at` is its middle. */
function container(k: Kit<Mat>, m: Mat, at: V3, w: number, h: number, long: number): void {
  k.box(m, h, long, w, at, [0, 0, 0], 0.08);
  for (const s of [-1, 1]) {
    k.box("steel", h + 0.14, 0.18, w + 0.14, [at[0], at[1] + s * (long / 2 - 0.1), at[2]]);
  }
}

const PAINT: Mat[] = ["orange", "sand", "blue", "hull", "sand", "dark", "hull", "orange", "blue", "hull", "steel"];

/** Passengers sit in two decks behind round windows; the pilots look out over the port. */
function ferry(k: Kit<Mat>): void {
  port(k, 13, 1.4, 2);
  k.lathe("hull", [[1.3, 11.4], [2.3, 10.8], [3.3, 9.4], [3.9, 7.4], [4.2, 5], [4.2, -6.4], [3.9, -7.4], [2.6, -8.4], [0, -8.6]], [0, 0, 0], [0, 0, 0], 40);
  for (const [y, h, m] of [[6.4, 0.5, "orange"], [-6, 0.7, "orange"], [-0.2, 0.22, "dark"]] as const) k.tube(m, 4.24, 4.24, h, [0, y, 0], [0, 0, 0], 40, true);
  // Glass of the cockpit on top
  for (let i = -2; i <= 2; i++) {
    k.within([0, 0, 0], [0, Math.PI / 2 + i * 0.36, 0], () => {
      k.box("dark", 1.2, 1.7, 0.14, [0, 9, 3.5], [-0.62, 0, 0], 0.05);
      k.pane("window", 0.95, 1.35, [0, 9, 3.6], [-0.62, 0, 0]);
    });
  }
  // Two decks of windows on both sides
  for (const s of [0, Math.PI]) {
    for (const [a, n] of [[0.24, 11], [-0.24, 11]] as const) {
      for (let i = 0; i < n; i++) {
        k.within([0, 4.7 - i, 0], [0, s + a, 0], () => k.pane((i * 5 + n) % 9 === 4 ? "dark" : "window", 0.55, 0.6, [0, 0, 4.23]));
      }
    }
    // Door, wing root and engine
    k.within([0, 0, 0], [0, s, 0], () => {
      k.loft("armor", [[[-0.5, -3, 3.8], [0.5, -3, 3.8], [0.5, -9.6, 3.6], [-0.5, -9.6, 3.6]], [[-0.3, -5, 5], [0.3, -5, 5], [0.3, -10, 5], [-0.3, -10, 5]]]);
      k.lathe("gun", [[0, -3.4], [0.9, -4], [1.35, -5.2], [1.4, -9.4], [1.1, -10.4]], [0, 0, 3.2], [0, 0, 0], 20);
      bell(k, 0, -10.3, 3.2, 1.2, 2.5);
    });
  }
  for (const s of [-1, 1]) {
    k.box("radiator", 4.4, 6, 0.14, [s * 5, -5.4, 0], [0, 0, 0], 0.04);
    k.rod("steel", [s * 3.6, -2.6, 0], [s * 7.2, -2.6, 0], 0.09);
  }
  clutter(k, 301, 4.2, -5, 2, 7);
  k.box("lamp", 0.3, 0.2, 0.3, [2.2, 11, 0]);
}

/** Cab, girder, three rings of containers, one engine far behind them. */
function hauler(k: Kit<Mat>): void {
  port(k, 24, 1.4, 2.4);
  k.lathe("hull", [[1.3, 21.8], [2.2, 21.4], [2.9, 20], [3, 18], [3, 15.6], [2.2, 14.8], [0, 14.6]], [0, 0, 0], [0, 0, 0], 8);
  for (let i = -1; i <= 1; i++) {
    k.within([0, 0, 0], [0, Math.PI / 2 + i * (Math.PI / 4), 0], () => {
      k.box("dark", 1.9, 1.5, 0.2, [0, 18.6, 2.85], [0, 0, 0], 0.05);
      k.pane("window", 1.5, 1.1, [0, 18.6, 2.98]);
    });
  }
  k.tube("orange", 3.06, 3.06, 0.5, [0, 16.2, 0], [0, 0, 0], 8, true);
  k.truss("steel", -16, 15, 1.1, 0.09);
  k.tube("dark", 0.5, 0.5, 31, [0, -0.5, 0], [0, 0, 0], 10);
  for (let r = 0; r < 3; r++) {
    const y = 9.6 - r * 8.2;
    k.tube("dark", 1.9, 1.9, 0.4, [0, y + 4, 0], [0, 0, 0], 8);
    around(k, 4, (i) => {
      const m = PAINT[(r * 5 + i * 3) % PAINT.length];
      // Not every place is taken.
      if (r === 2 && i === 1) {
        k.box("steel", 0.3, 7.4, 0.3, [2, y, 1.4]);
        return;
      }
      container(k, m, [4.4, y, 0], 4.6, 4.4, 7.4);
      for (let c = 0; c < 6; c++) k.box(m, 0.12, 0.3, 4.3, [6.66, y - 2.9 + c * 1.16, 0]);
      if ((r + i) % 3 === 0) k.box("lamp", 0.2, 0.2, 0.2, [6.8, y + 3.4, 1.9]);
    });
  }
  // Shield, tanks, engine
  k.lathe("dark", [[0, -15.8], [4.6, -16], [4.9, -16.6], [3.4, -17.2], [0, -17.2]], [0, 0, 0], [0, 0, 0], 24);
  around(k, 4, () => k.lathe("foil", [[0, -14.4], [1.1, -14.8], [1.4, -15.8], [1.4, -19], [1.1, -20], [0, -20.4]], [3, 0, 0], [0, 0, 0], 16), Math.PI / 4);
  k.tube("gun", 1.6, 1.6, 4, [0, -18.6, 0], [0, 0, 0], 16);
  bell(k, 0, -20.4, 0, 2.2, 3.6);
  both((s) => {
    for (let p = 0; p < 2; p++) k.box("radiator", 0.14, 5.4, 2.4, [0, -18.4, s * (4.6 + p * 2.55)], [0, 0, 0], 0.04);
    k.rod("steel", [0, -15.9, s * 3], [0, -15.9, s * 8.4], 0.1);
  });
}

/** Three tanks behind a cab, in a cage; water shines through frost and foil. */
function tanker(k: Kit<Mat>): void {
  port(k, 22, 1.4, 2.4);
  loft(k, "hull", [[20, -1.6, 1.6, 1.6, 1.4, 0.4], [18.4, -2.6, 3.2, 2.8, 2.2, 0.6], [14.6, -3, 3.6, 3.2, 2.6, 0.6], [13, -2, 2.4, 2.2, 1.8, 0.5]]);
  k.box("dark", 1.5, 1.4, 3.6, [3, 17.4, 0], [0, 0, 0.36], 0.1);
  k.box("window", 1, 0.3, 3, [3.2, 18.1, 0], [0, 0, 0.36]);
  k.truss("steel", -15.4, 13.4, 0.9, 0.09);
  ([["foil", 7.6], ["hull", -1.8], ["foil", -10.6]] as const).forEach(([m, y], i) => {
    const r = i === 1 ? 5.4 : 4.7;
    k.lathe(m, Array.from({ length: 15 }, (_, j) => [r * Math.sin((j / 14) * Math.PI) + 0.01, y + r * Math.cos((j / 14) * Math.PI)] as const), [0, 0, 0], [0, 0, 0], 32);
    k.torus("dark", r * 1.01, 0.16, [0, y, 0], FLAT, 6, 32);
    k.torus("gold", r * 0.8, 0.12, [0, y + r * 0.62, 0], FLAT, 6, 28);
    around(k, 4, () => k.rod("steel", [r * 1.02, y, 0], [6.3, y, 0], 0.16));
  });
  // Cage
  around(k, 4, () => {
    k.rod("steel", [6.3, 13, 0], [6.3, -15.4, 0], 0.22, 8);
    k.rod("steel", [6.3, 13, 0], [2.4, 15, 0], 0.18);
    k.rod("steel", [6.3, -15.4, 0], [2.4, -17, 0], 0.18);
  }, Math.PI / 4);
  for (const y of [13, -15.4, -1.8]) for (let i = 0; i < 4; i++) {
    const [a, b] = [i, i + 1].map((n) => (n * Math.PI) / 2 + Math.PI / 4);
    k.rod("steel", [6.3 * Math.cos(a), y, 6.3 * Math.sin(a)], [6.3 * Math.cos(b), y, 6.3 * Math.sin(b)], 0.16);
  }
  k.pipe("orange", [[2.6, 13, 1.6], [5.4, 10, 1.4], [5.9, 0, 1.4], [5.4, -10, 1.4], [2.6, -15, 1.2]], 0.26, 8);
  k.box("dark", 4.6, 3.4, 7.4, [0, -17.4, 0], [0, 0, 0], 0.4);
  both((s) => {
    bell(k, 0, -19, s * 2.4, 1.5, 3);
    k.box("radiator", 0.14, 7, 2.6, [0, -14.6, s * 5.8], [0, 0, 0], 0.04);
  });
}

/** Mostly engine: four of them around a cab of glass, bumpers in front, two arms. */
function tug(k: Kit<Mat>): void {
  port(k, 9, 1.4, 1.8);
  k.lathe("orange", [[1.4, 7.2], [2.3, 6.8], [2.9, 5.4], [2.9, 1.4], [2.4, 0.6], [2.4, -6], [1.8, -6.8], [0, -7]], [0, 0, 0], [0, 0, 0], 12);
  around(k, 12, (i) => {
    if (i % 3 === 1) return;
    k.box("dark", 0.95, 1.5, 0.12, [0, 5, 2.86], [0, 0, 0], 0.04);
    k.pane("window", 0.75, 1.2, [0, 5, 2.95]);
  });
  for (const y of [2.6, -1.4]) k.tube("hull", 2.96, 2.96, 0.5, [0, y, 0], [0, 0, 0], 12, true);
  around(k, 4, (i) => {
    // Engine on its arm; the bumper reaches past the cab
    k.lathe("gun", [[0, 0.8], [0.8, 0.4], [1.1, -0.8], [1.1, -5], [0.8, -5.8]], [3.7, 0, 0], [0, 0, 0], 16);
    k.box("steel", 1.6, 1.2, 0.8, [2.6, -2.6, 0], [0, 0, 0], 0.1);
    bell(k, 3.7, -5.7, 0, 1, 2.6);
    k.rod("steel", [2.6, 3, 0], [3.4, 7.2, 0], 0.18, 8);
    k.box("dark", 1.1, 0.7, 2.2, [3.5, 7.4, 0], [0, 0, 0.2], 0.25);
    k.box("lamp", 0.3, 0.2, 0.5, [3.1, 6.6, i % 2 ? 0.8 : -0.8]);
  }, Math.PI / 4);
  both((s) => {
    k.pipe("steel", [[0, 1, s * 2.8], [0.8, 3, s * 4.2], [0.4, 6.4, s * 3.8]], 0.2, 8);
    k.box("sand", 0.5, 0.8, 0.5, [0.4, 6.8, s * 3.75], [0, 0, 0], 0.1);
  });
}

/** From the outer planets: rows of containers on a long keel, people in front, fire far behind. */
function freighter(k: Kit<Mat>): void {
  port(k, 75, 2, 3);
  loft(k, "shell", [[72.4, -2.4, 2.4, 2.4, 2, 0.5], [69, -5, 5.6, 5, 4, 1.2], [58, -6, 8.6, 6.8, 5, 1.4], [52, -6, 8.6, 6.8, 5, 1.4], [49, -4.4, 6, 5, 4, 1]]);
  const front: Section[] = [[69, -5, 5.6, 5, 4, 1.2], [58, -6, 8.6, 6.8, 5, 1.4], [52, -6, 8.6, 6.8, 5, 1.4]];
  both((s) => {
    onHull(k, "dark", front, s, 5.4, 63, 63, 1, 7, 1.6, 0.02);
    onHull(k, "window", front, s, 5.4, 65.4, 60.6, 5, 1, 1, 0.1);
    for (const x of [-1.6, 1.6]) onHull(k, "window", front, s, x, 65, 53, 9, 0.8, 0.45, 0.02);
    onHull(k, "blue", front, s, -4, 60, 60, 1, 14, 1.2, 0.02);
  });
  k.box("dark", 0.5, 4, 5, [8.6, 55, 0], [0, 0, 0], 0.1);
  k.rod("steel", [8, 53, 1.6], [14, 52, 1.6], 0.14);
  k.truss("steel", -52, 49, 2.2, 0.2);
  k.tube("dark", 1, 1, 100, [0, -1, 0], [0, 0, 0], 12);
  // Eight rows, two deep on every side of the keel; some places are empty
  for (let r = 0; r < 8; r++) {
    const y = 40.6 - r * 11.2;
    k.tube("dark", 3.4, 3.4, 0.7, [0, y + 5.6, 0], [0, 0, 0], 8);
    around(k, 4, (i) => {
      k.rod("steel", [3, y + 5.6, 0], [13.6, y + 5.6, 0], 0.3, 6);
      for (const [j, x] of [5, 10.4].entries()) {
        for (const z of [-2.7, 2.7]) {
          const n = r * 7 + i * 5 + j * 3 + (z > 0 ? 4 : 0);
          if (n % 13 === 5 || (j === 1 && n % 5 === 2)) continue;
          container(k, PAINT[n % PAINT.length], [x + 0.1, y, z], 5, 5, 10.2);
        }
      }
      if (r % 3 === 0) k.box("lamp", 0.4, 0.4, 0.4, [13.8, y + 5.6, 0]);
    });
  }
  // Tanks, shield, reactor, two engines
  k.lathe("shell", [[0, -50], [9.6, -51], [10.4, -52.4], [7, -54], [0, -54]], [0, 0, 0], [0, 0, 0], 32);
  around(k, 6, () => k.lathe("foil", [[0, -52.6], [2.2, -53.4], [3, -55.6], [3, -62], [2.2, -64.2], [0, -65]], [6.6, 0, 0], [0, 0, 0], 20));
  k.tube("gun", 3.6, 3.6, 14, [0, -60, 0], [0, 0, 0], 20);
  k.box("dark", 6, 4, 17, [0, -66.6, 0], [0, 0, 0], 0.5);
  both((s) => {
    k.tube("hull", 2.4, 2.4, 4, [0, -66.4, s * 6], [0, 0, 0], 20);
    bell(k, 0, -68.4, s * 6, 3.6, 6.6);
    for (let p = 0; p < 3; p++) {
      k.box("radiator", 4, 13, 0.24, [s * (10.6 + p * 4.3), -59, 0], [0, 0, 0], 0.06);
      k.rod("steel", [s * (10.6 + p * 4.3), -65.4, 0], [s * (10.6 + p * 4.3), -52.6, 0], 0.14);
    }
    k.rod("steel", [s * 7, -53, 0], [s * 21, -53, 0], 0.24);
  });
}

/** One seat behind a bubble of glass, tanks on the back, two arms with grippers. */
function pod(k: Kit<Mat>): void {
  k.lathe("orange", Array.from({ length: 11 }, (_, i) => [2 * Math.sin((i / 10) * Math.PI) + 0.01, 2 * Math.cos((i / 10) * Math.PI)] as const), [0, 0, 0], [0, 0, 0], 24);
  k.lathe("glass", [[1.24, 1.62], [0.9, 1.86], [0.4, 2.02], [0, 2.06]], [0, 0, 0], [0, 0, 0], 20);
  k.torus("dark", 1.3, 0.14, [0, 1.58, 0], FLAT, 6, 24);
  for (const a of [0, Math.PI / 2]) k.within([0, 0, 0], [0, a, 0], () => k.rod("dark", [1.2, 1.7, 0], [-1.2, 1.7, 0], 0.05));
  k.torus("steel", 2.15, 0.1, [0, 0, 0], FLAT, 6, 28);
  k.box("gun", 2.6, 1.6, 2, [0, -2.3, 0], [0, 0, 0], 0.2);
  both((s) => {
    k.lathe("foil", [[0, -1], [0.6, -1.3], [0.6, -3.2], [0, -3.5]], [0, 0, s * 1.5], [0, 0, 0], 14);
    k.pipe("steel", [[-0.6, 0.8, s * 1.9], [-0.8, 2.2, s * 2.7], [-0.4, 3.4, s * 1.9]], 0.12, 8);
    for (const d of [-0.16, 0.16]) k.rod("dark", [-0.4 + d, 3.4, s * 1.9], [-0.4 + d * 1.6, 3.9, s * 1.7], 0.06);
    k.box("lamp", 0.3, 0.2, 0.3, [1.5, 1.4, s * 0.9]);
  });
  k.tube("nozzle", 0.5, 0.25, 0.5, [0, -3.3, 0], [0, 0, 0], 14, true);
}

/** Small and angular, blue and white, with a turret and a searchlight. */
function patrol(k: Kit<Mat>): void {
  const hull: Section[] = [
    [15.4, -1.2, 1, 1.2, 1, 0.3], [12, -2, 1.8, 2.4, 1.8, 0.5], [6, -2.6, 2.6, 3.6, 2.8, 0.7], [-2, -3, 3, 4.6, 3.6, 0.8], [-10, -3, 3, 4.6, 3.6, 0.8],
    [-13, -2.4, 2.4, 4, 3.2, 0.6],
  ];
  loft(k, "armor", hull);
  port(k, 16.2, 1.1, 1.2);
  loft(k, "shell", [[8.6, 1.4, 2.4, 1.6, 1.2, 0.2], [4.6, 1.6, 5, 2.4, 1.6, 0.5], [-3, 2, 5.2, 2.6, 1.8, 0.5], [-6, 2.4, 3.4, 2.2, 1.6, 0.3]]);
  loft(k, "glass", [[8.2, 2, 2.7, 1.5, 1.2, 0.2], [4.9, 3, 5.06, 2.2, 1.6, 0.4], [3.8, 3.2, 5.1, 2.2, 1.66, 0.4]]);
  both((s) => {
    onHull(k, "blue", hull, s, 0.4, 4, -10, 4, 3.6, 1.5, 0.02);
    armour(k, hull, s, -1.6, 8, -12, 5, 1.2, "gun", 0.3);
    onHull(k, "window", hull, s, 1.8, -1, -8, 5, 0.8, 0.3, 0.02);
    k.loft("armor", [[[-0.4, 0, s * 4], [0.4, 0, s * 4], [0.4, -12, s * 4], [-0.4, -12, s * 4]], [[-0.2, -7, s * 6.4], [0.2, -7, s * 6.4], [0.2, -13, s * 6.4], [-0.2, -13, s * 6.4]]]);
    k.tube("gun", 1.7, 1.7, 3, [0, -13, s * 2.7], [0, 0, 0], 18);
    bell(k, 0, -13.6, s * 2.7, 1.6, 2.6);
    k.box("panel", 0.5, 1.6, 0.5, [5.4, -1.2, s * 0.8], [0, 0, 0], 0.1);
  });
  pointDefence(k, [2.4, 9.6, 0], [1, 0, 0], 0.9);
  k.rod("steel", [5, -3.4, 0], [8.4, -4.2, 0], 0.08);
  k.box("red", 0.24, 0.24, 0.24, [8.4, -4.2, 0]);
}

const BUILD: Record<VesselKind, (k: Kit<Mat>) => void> = {
  [VesselKind.Ferry]: ferry, [VesselKind.Hauler]: hauler, [VesselKind.Tanker]: tanker, [VesselKind.Tug]: tug,
  [VesselKind.Freighter]: freighter, [VesselKind.Pod]: pod, [VesselKind.Patrol]: patrol,
};

/** Where the name is painted on the port side: height, along, out, size, and how far the wall
 *  there leans back, rad. */
const NAME: Partial<Record<VesselKind, [number, number, number, number, number]>> = {
  [VesselKind.Ferry]: [2.62, -2.4, 3.33, 0.8, 0.667], [VesselKind.Freighter]: [-2.8, 57, 6.9, 1.7, -0.09], [VesselKind.Patrol]: [3.6, -0.6, 2.24, 0.8, 0.25],
};

export function buildVessel(m: Materials, kind: VesselKind): THREE.Group {
  const k = new Kit<Mat>(true);
  BUILD[kind](k);
  const inner = k.build(m, kind !== VesselKind.Pod, kind === VesselKind.Freighter ? 2.5 : 1.2);
  // From the builders' axes to those of the game's models: up is -x there.
  inner.rotation.y = Math.PI;
  const group = new THREE.Group();
  group.add(inner);
  return group;
}

/** The vessel's name on both sides, to add to its model. */
export function vesselName(kind: VesselKind, name: string): THREE.Group {
  const group = new THREE.Group();
  const place = NAME[kind];
  if (!place) return group;
  const [x, y, z, size, lean] = place;
  both((s) => {
    const label = sign(name.toUpperCase(), "#232a33", size);
    const along = new THREE.Vector3(0, -s, 0);
    const out = new THREE.Vector3(Math.sin(lean), 0, s * Math.cos(lean));
    label.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, new THREE.Vector3().crossVectors(out, along), out));
    label.position.set(x, y, s * z);
    group.add(label);
  });
  group.rotation.y = Math.PI;
  return group;
}

/** A small pier for them, `long` m from the station's wall to its tip at the origin, outwards along y. */
export function buildPier(m: Materials, long: number): THREE.Group {
  const k = new Kit<Mat>(true);
  k.truss("steel", -long, -3, 1.6, 0.12);
  k.tube("hull", 1.2, 1.2, long - 2, [0, -long / 2 - 1, 0], [0, 0, 0], 16);
  k.box("armor", 4.6, 2.4, 4.6, [0, -2.2, 0], [0, 0, 0], 0.4);
  k.lathe("steel", [[2, -1.2], [2, -0.3], [1.5, 0], [1.1, 0], [1, -0.4], [0, -0.4]], [0, 0, 0], [0, 0, 0], 28);
  k.torus("orange", 2.1, 0.2, [0, -0.9, 0], FLAT, 6, 28);
  for (let i = 0; i < 4; i++) {
    k.within([0, 0, 0], [0, (i * Math.PI) / 2 + Math.PI / 4, 0], () => {
      k.rod("gun", [2.6, -2, 0], [3, 0.8, 0], 0.2, 8);
      k.box(i % 2 ? "lamp" : "green", 0.4, 0.4, 0.4, [3, 1, 0]);
    });
  }
  return k.build(m, true, 2);
}
