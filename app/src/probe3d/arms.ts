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

/** Point defence: a ball with a short bundle of barrels on a ring, `out` away from the hull. */
export function pointDefence(k: Kit<Mat>, at: V3, out: V3, f = 1): void {
  k.frame(at, [0, 1, 0], out, () => {
    k.tube("dark", 0.95 * f, 0.8 * f, 0.5 * f, [0, 0, 0.2 * f], [Math.PI / 2, 0, 0], 20);
    k.lathe("armor", Array.from({ length: 9 }, (_, i) => [0.72 * f * Math.sin((i / 8) * Math.PI) + 0.001, 0.72 * f * Math.cos((i / 8) * Math.PI)] as const), [0, 0, 0.85 * f], [0, 0, 0], 18);
    for (const [y, z] of [[0.13, 0], [-0.13, 0], [0, 0.15]]) k.rod("gun", [0.4 * f, y * f, (0.95 + z) * f], [2.1 * f, y * f, (1.15 + z) * f], 0.075 * f, 8);
    k.box("red", 0.14 * f, 0.14 * f, 0.1 * f, [-0.2 * f, 0, 1.56 * f]);
  });
}

/** Missile tubes with their lids flush in the deck: `n` in a row along y, `out` away from it. */
export function silos(k: Kit<Mat>, at: V3, out: V3, n: number, f = 1): void {
  k.frame(at, [0, 1, 0], out, () => {
    k.box("gun", (n * 2.7 + 0.6) * f, 3.1 * f, 0.4 * f, [0, 0, 0], [0, 0, 0], 0.1 * f);
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * 2.7 * f;
      k.tube("armor", 1.05 * f, 1.05 * f, 0.3 * f, [x, 0, 0.18 * f], [Math.PI / 2, 0, 0], 8);
      k.torus("orange", 1.12 * f, 0.07 * f, [x, 0, 0.24 * f], [0, 0, 0], 6, 8);
      k.box("dark", 0.3 * f, 1.7 * f, 0.16 * f, [x, 0, 0.36 * f]);
    }
  });
}
