// Weapons to mount on a hull: what the core gives every ship (bow gun, six missile tubes, point
// defence, decoys; sim::combat) made visible. Only for the eye. Built with y ahead, x away from
// the hull.
import { outline, type Section } from "./hulls";
import type { Kit, V3 } from "./kit";
import type { Mat } from "./models";

const loft = (k: Kit<Mat>, m: Mat, hull: Section[]) => k.loft(m, hull.map(outline));

/** Twin rail gun in a flat armoured turret, `f` times 10 m long; `up` is 1 on deck and -1 below. */
export function turret(k: Kit<Mat>, at: V3, f: number, up: 1 | -1 = 1): void {
  k.within(at, [0, up < 0 ? Math.PI : 0, 0], () => {
    k.tube("dark", 2.5 * f, 2.5 * f, 0.6 * f, [0.3 * f, 0, 0], [0, 0, Math.PI / 2], 28);
    const hull = (y: number, hi: number, wl: number, wh: number): Section => [y * f, 0.55 * f, hi * f, wl * f, wh * f, 0.3 * f];
    loft(k, "armor", [hull(3.1, 1, 1.5, 1.1), hull(1.2, 2.2, 2.3, 1.6), hull(-1.6, 2.4, 2.4, 1.7), hull(-3, 1.7, 1.9, 1.5)]);
    k.box("gun", 0.3 * f, 2 * f, 1.8 * f, [2.35 * f, -0.8 * f, 0], [0, 0, 0], 0.08 * f);
    k.box("glass", 0.5 * f, 0.5 * f, 0.7 * f, [2.5 * f, 0.7 * f, 0], [0, 0, 0], 0.1 * f);
    for (const s of [1, -1]) {
      const z = s * 0.82 * f;
      k.box("gun", 0.85 * f, 3 * f, 0.75 * f, [1.35 * f, 3 * f, z], [0, 0, 0], 0.1 * f);
      // Two rails with a gap between them, held by clamps
      for (const x of [1.12, 1.58]) k.box("gun", 0.2 * f, 5.4 * f, 0.34 * f, [x * f, 6.6 * f, z]);
      for (let i = 0; i < 5; i++) k.box("steel", 0.82 * f, 0.22 * f, 0.56 * f, [1.35 * f, (4.8 + i * 1.05) * f, z], [0, 0, 0], 0.04 * f);
    }
  });
}

/** How high the ball of a turret of size 1 sits on its ring, and how far its muzzles are from there, m. */
export const GUN_HEIGHT = 0.95;
export const GUN_REACH = 2.75;

/** The ring a turret of the point defence turns on. */
export function gunRing(k: Kit<Mat>, at: V3, out: V3, f = 1): void {
  k.frame(at, [0, 1, 0], out, () => {
    k.tube("dark", 1.2 * f, 1.05 * f, 0.36 * f, [0, 0, 0.1 * f], [Math.PI / 2, 0, 0], 24);
    k.tube("steel", 0.86 * f, 0.94 * f, 0.34 * f, [0, 0, 0.42 * f], [Math.PI / 2, 0, 0], 24);
  });
}

/** The turning part: six barrels in a drum, magazine and radar. The barrels point along x, the hull is towards -z. */
export function gunHead(k: Kit<Mat>, f = 1): void {
  const ball = Array.from({ length: 11 }, (_, i) => [0.6 * f * Math.sin((i / 10) * Math.PI) + 0.001, 0.6 * f * Math.cos((i / 10) * Math.PI)] as const);
  k.lathe("armor", ball, [0, 0, 0], [Math.PI / 2, 0, 0], 20);
  k.box("armor", 1.15 * f, 0.62 * f, 0.66 * f, [0.28 * f, 0, 0], [0, 0, 0], 0.1 * f);
  // Magazines on both sides, the radar on top
  for (const s of [1, -1]) k.box("gun", 0.95 * f, 0.34 * f, 0.72 * f, [-0.12 * f, s * 0.62 * f, 0], [0, 0, 0], 0.1 * f);
  k.box("gun", 0.42 * f, 0.4 * f, 0.36 * f, [-0.14 * f, 0, 0.68 * f], [0, 0, 0], 0.06 * f);
  k.tube("glass", 0.15 * f, 0.15 * f, 0.08 * f, [0.09 * f, 0, 0.7 * f], [0, 0, Math.PI / 2], 14);
  // The barrels: six around a shaft, held by two discs, the last one right behind the muzzles
  k.tube("gun", 0.27 * f, 0.31 * f, 0.7 * f, [1.05 * f, 0, 0], [0, 0, Math.PI / 2], 18);
  for (let i = 0; i < 6; i++) {
    const [y, z] = [Math.cos((i * Math.PI) / 3) * 0.14 * f, Math.sin((i * Math.PI) / 3) * 0.14 * f];
    k.rod("steel", [1.3 * f, y, z], [GUN_REACH * f, y, z], 0.045 * f, 8);
  }
  for (const x of [1.95, 2.62]) k.tube("gun", 0.215 * f, 0.215 * f, 0.09 * f, [x * f, 0, 0], [0, 0, Math.PI / 2], 16);
  k.box("red", 0.1 * f, 0.1 * f, 0.08 * f, [-0.45 * f, 0, 0.6 * f]);
}

/** Point defence that does not move: ring and turret, `out` away from the hull. */
export function pointDefence(k: Kit<Mat>, at: V3, out: V3, f = 1): void {
  gunRing(k, at, out, f);
  k.frame(at, [0, 1, 0], out, () => k.within([0, 0, GUN_HEIGHT * f], [0, -0.12, 0], () => gunHead(k, f)));
}

/** Between the middles of neighbouring tubes of size 1, m. */
const TUBE_STEP = 2.7;

/** Missile tubes in the deck: `n` in a row along y, `out` away from it. The lids move and are not part of it. */
export function silos(k: Kit<Mat>, at: V3, out: V3, n: number, f = 1): void {
  k.frame(at, [0, 1, 0], out, () => {
    k.box("gun", (n * TUBE_STEP + 0.6) * f, 3.1 * f, 0.4 * f, [0, 0, 0], [0, 0, 0], 0.1 * f);
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * TUBE_STEP * f;
      // What one sees with the lid open: a dark hole with a rim
      k.tube("dark", 0.86 * f, 0.86 * f, 0.04 * f, [x, 0, 0.215 * f], [Math.PI / 2, 0, 0], 20);
      k.torus("steel", 0.93 * f, 0.09 * f, [x, 0, 0.24 * f], [0, 0, 0], 8, 24);
      k.torus("orange", 1.16 * f, 0.05 * f, [x, 0, 0.215 * f], [0, 0, 0], 6, 8);
      k.box("dark", 0.5 * f, 0.34 * f, 0.26 * f, [x, 1.18 * f, 0.24 * f], [0, 0, 0], 0.05 * f);
    }
  });
}

/** The hinge of a lid from the middle of its tube, across the hull and out of it. */
export const HINGE = [1.12, 0.36] as const;

/** The lid of a tube of size 1; its hinge is at the origin, closed it lies towards -y, out of the hull is z. */
export function lid(k: Kit<Mat>, f = 1): void {
  k.tube("armor", 1.03 * f, 1.03 * f, 0.2 * f, [0, -HINGE[0] * f, 0], [Math.PI / 2, 0, 0], 8);
  k.box("dark", 0.26 * f, 1.5 * f, 0.1 * f, [0, -HINGE[0] * f, 0.12 * f]);
  k.box("steel", 0.36 * f, 0.4 * f, 0.16 * f, [0, -0.1 * f, 0], [0, 0, 0], 0.04 * f);
}
