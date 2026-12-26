// What boarders fly in (E-064), nose along x, true to size: a pod for a handful of people with a cutting collar at its
// bow, somebody alone in a suit with a pack of thrusters, and the pod's cabin around whoever sits in it.
import * as THREE from "three";

import { Kit, type V3 } from "./kit";
import type { Mat, Materials } from "./models";

/** From the place the core moves to the edge that lies against the hull, m. */
export const POD_BOW = 2.1;
const FLAT: V3 = [0, 0, -Math.PI / 2];

/** `y` of the outlines runs along the nose. */
function along(build: (k: Kit<Mat>) => void, m: Materials): THREE.Group {
  const k = new Kit<Mat>(true);
  k.within([0, 0, 0], FLAT, () => build(k));
  return k.build(m);
}

/** 4.6 m long, 2.3 m thick. */
export function buildPod(m: Materials): THREE.Group {
  return along((k) => {
    // The collar that burns itself through, on its shock absorbers
    k.lathe("gun", [[0.98, POD_BOW], [0.92, POD_BOW], [0.88, 1.66], [1.0, 1.66]], [0, 0, 0], [0, 0, 0], 40);
    k.torus("orange", 0.99, 0.035, [0, POD_BOW - 0.2, 0], [Math.PI / 2, 0, 0], 8, 40);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI) / 6;
      k.rod("steel", [0.95 * Math.cos(a), 1.2, 0.95 * Math.sin(a)], [0.95 * Math.cos(a), 1.72, 0.95 * Math.sin(a)], 0.035, 8);
      k.box("nozzle", 0.06, 0.16, 0.12, [0.97 * Math.cos(a + 0.26), POD_BOW - 0.05, 0.97 * Math.sin(a + 0.26)], [0, -a - 0.26, 0]);
    }
    k.lathe("dark", [[0, 1.62], [0.5, 1.58], [0.84, 1.4], [0.86, 1.2]], [0, 0, 0], [0, 0, 0], 40);
    k.lathe("armor", [[0.9, 1.34], [1.12, 1.02], [1.15, 0.7], [1.15, -1.0], [1.05, -1.36], [0.7, -1.52], [0, -1.55]], [0, 0, 0], [0, 0, 0], 40);
    k.tube("orange", 1.158, 1.158, 0.12, [0, 0.62, 0], [0, 0, 0], 40);
    k.tube("dark", 1.156, 1.156, 0.05, [0, -0.86, 0], [0, 0, 0], 40);
    for (let i = 0; i < 4; i++) {
      k.within([0, 0, 0], [0, (i * Math.PI) / 2 + Math.PI / 4, 0], () => {
        // Engines on short arms, small thrusters beside them, and a claw that holds on to the hull
        k.box("hull", 0.5, 0.9, 0.34, [1.26, -0.86, 0], [0, 0, 0], 0.06);
        k.tube("steel", 0.17, 0.15, 0.5, [1.34, -1.36, 0], [0, 0, 0], 20);
        k.lathe("nozzle", [[0.25, -1.98], [0.21, -1.8], [0.12, -1.62], [0.08, -1.56]], [1.34, 0, 0], [0, 0, 0], 22);
        for (const s of [1, -1]) k.tube("nozzle", 0.05, 0.03, 0.08, [1.3, -0.62, s * 0.2], [Math.PI / 2, 0, 0], 10);
        k.rod("steel", [1.16, 0.9, 0], [1.42, 1.72, 0], 0.045, 10);
        k.rod("gun", [1.42, 1.72, 0], [1.14, POD_BOW - 0.02, 0], 0.04, 10);
      });
      // Slits to look out, and seams
      const a = (i * Math.PI) / 2;
      k.box("window", 0.03, 0.12, 0.46, [1.145 * Math.cos(a), 0.86, 1.145 * Math.sin(a)], [0, -a, 0]);
      k.box("dark", 0.03, 1.5, 0.03, [1.152 * Math.cos(a), -0.1, 1.152 * Math.sin(a)], [0, -a, 0]);
    }
    k.box("foil", 0.7, 0.4, 0.7, [0, -1.66, 0], [0, 0.4, 0], 0.08);
    k.rod("lamp", [0.5, -1.62, 0.5], [0.5, -1.7, 0.5], 0.05, 10);
  }, m);
}

/** Somebody who flies head first, a ring of cutters before them. */
export function buildSuit(m: Materials): THREE.Group {
  return along((k) => {
    k.lathe("hull", [[0.15, -0.28], [0.21, -0.1], [0.24, 0.2], [0.17, 0.36], [0.1, 0.4]], [0, 0, 0], [0, 0, 0], 20);
    // Helmet with its visor to the front and down
    k.lathe("hull", [[0, 0.72], [0.09, 0.7], [0.15, 0.62], [0.165, 0.53], [0.14, 0.42], [0.1, 0.37]], [0, 0, 0], [0, 0, 0], 22);
    k.lathe("window", [[0, 0.735], [0.075, 0.71], [0.12, 0.64], [0.13, 0.56]], [-0.035, 0, 0], [0, 0, 0.25], 18);
    for (const s of [1, -1]) {
      k.rod("hull", [0, 0.28, s * 0.24], [-0.14, 0.5, s * 0.36], 0.065, 12);
      k.rod("hull", [-0.14, 0.5, s * 0.36], [-0.18, 0.84, s * 0.32], 0.055, 12);
      k.rod("dark", [-0.18, 0.84, s * 0.32], [-0.18, 0.96, s * 0.3], 0.05, 10);
      k.rod("hull", [0, -0.24, s * 0.1], [-0.05, -0.66, s * 0.14], 0.085, 12);
      k.rod("hull", [-0.05, -0.66, s * 0.14], [0.04, -1.08, s * 0.14], 0.07, 12);
      k.box("dark", 0.12, 0.1, 0.1, [0.0, -1.13, s * 0.14], [0, 0, 0], 0.02);
      // The pack burns past the legs
      k.tube("nozzle", 0.085, 0.045, 0.14, [0.29, -0.36, s * 0.17], [0, 0, 0], 14);
      k.tube("steel", 0.08, 0.08, 0.5, [0.29, -0.02, s * 0.17], [0, 0, 0], 14);
      k.rod("steel", [-0.18, 0.96, s * 0.3], [-0.06, 1.12, s * 0.42], 0.018, 8);
    }
    k.box("armor", 0.16, 0.62, 0.42, [0.25, 0.06, 0], [0, 0, 0], 0.04);
    k.box("orange", 0.165, 0.05, 0.43, [0.25, 0.22, 0]);
    k.torus("gun", 0.52, 0.03, [0, 1.14, 0], [Math.PI / 2, 0, 0], 8, 36);
    k.torus("orange", 0.52, 0.014, [0, 1.1, 0], [Math.PI / 2, 0, 0], 6, 36);
    for (let i = 0; i < 6; i++) k.box("nozzle", 0.05, 0.1, 0.09, [0.52 * Math.cos((i * Math.PI) / 3), 1.15, 0.52 * Math.sin((i * Math.PI) / 3)], [0, (-i * Math.PI) / 3, 0]);
  }, m);
}

/** What one sees of the pod from its middle: a round window at the bow between ribs, lights, handles. */
export function buildCabin(m: Materials): THREE.Group {
  return along((k) => {
    const [r, bow] = [1.02, 1.18];
    const n = 16;
    for (let i = 0; i < n; i++) {
      const a = (2 * Math.PI * i) / n;
      const w = 2 * r * Math.tan(Math.PI / n);
      k.box(i % 4 === 2 ? "armor" : "dark", 0.05, 2.6, w * 1.02, [r * Math.cos(a), -0.1, r * Math.sin(a)], [0, -a, 0]);
      // The bow narrows to the window.
      k.box("dark", 0.05, 0.62, w * 0.92, [(r - 0.2) * Math.cos(a), bow - 0.08, (r - 0.2) * Math.sin(a)], [0, -a, 0.72]);
      if (i % 4 === 0) {
        k.box("steel", 0.09, 1.9, 0.07, [(r - 0.05) * Math.cos(a), 0, (r - 0.05) * Math.sin(a)], [0, -a, 0], 0.02);
        k.box("lamp", 0.012, 0.34, 0.03, [(r - 0.1) * Math.cos(a), 0.62, (r - 0.1) * Math.sin(a)], [0, -a, 0]);
      }
      if (i % 4 === 2) k.box("orange", 0.02, 0.05, 0.3, [(r - 0.035) * Math.cos(a), 0.4, (r - 0.035) * Math.sin(a)], [0, -a, 0]);
    }
    k.torus("steel", 0.6, 0.05, [0, bow + 0.12, 0], [Math.PI / 2, 0, 0], 12, 48);
    k.torus("orange", 0.55, 0.012, [0, bow + 0.08, 0], [Math.PI / 2, 0, 0], 8, 48);
    k.torus("steel", 0.74, 0.022, [0, 0.72, 0], [Math.PI / 2, 0, 0], 10, 48);
    // Bars across the glass
    for (const a of [Math.PI / 4, (3 * Math.PI) / 4]) {
      k.rod("steel", [0.6 * Math.cos(a), bow + 0.13, 0.6 * Math.sin(a)], [-0.6 * Math.cos(a), bow + 0.13, -0.6 * Math.sin(a)], 0.014, 8);
    }
    k.tube("dark", r, r, 0.05, [0, -1.4, 0], [0, 0, 0], 32);
  }, m);
}
