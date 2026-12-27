// The capsules in which one gets through the big stations (AP-64), and the rail they hang on. One lies in them, feet first,
// under a clear canopy. Where they are and how they move says the core (sim::rail).
import * as THREE from "three/webgpu";

import type { V3 } from "../kit";
import type { RoomKit } from "./furniture";

/** The rail over the middle of a capsule, m. */
const OVER = 0.62;

/** A stretch of the rail: a beam with two lines of light. */
export function runway(k: RoomKit, from: V3, to: V3): void {
  const d = [to[0] - from[0], to[1] - from[1], to[2] - from[2]];
  const long = Math.hypot(...d);
  const [x, z] = [d[0] / long, d[2] / long];
  k.frame([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2 + OVER, (from[2] + to[2]) / 2], [z, 0, -x], [x, 0, z], () => {
    k.box("steel", 0.3, 0.05, long, [0, 0.02, 0]);
    k.box("panel", 0.18, 0.1, long, [0, 0.09, 0]);
    for (const s of [1, -1]) k.box("strip", 0.014, 0.012, long, [s * 0.157, 0.02, 0]);
    // It hangs from the ceiling.
    const n = Math.max(1, Math.round(long / 4.8));
    for (let i = 0; i < n; i++) k.rod("steel", [0, 0.12, ((i + 0.5) / n - 0.5) * long], [0, 0.7, ((i + 0.5) / n - 0.5) * long], 0.03, 6);
  });
}

/** Half its length, width and height, m. */
const [LONG, WIDE, HIGH] = [1.25, 0.5, 0.46];

/** A capsule around the origin, the feet towards -z; `hangs` on the rail over it, or on the one of the spoke at its side. */
export function capsule(k: RoomKit): void {
  // The shell: a trough with round ends, open from the shoulders up
  const rim = 0.02;
  const outline = (grow: number) => {
    const s = new THREE.Shape();
    const [w, l, r] = [WIDE + grow, LONG + grow, 0.36];
    s.moveTo(-w + r, -l);
    s.lineTo(w - r, -l);
    s.quadraticCurveTo(w, -l, w, -l + r);
    s.lineTo(w, l - r);
    s.quadraticCurveTo(w, l, w - r, l);
    s.lineTo(-w + r, l);
    s.quadraticCurveTo(-w, l, -w, l - r);
    s.lineTo(-w, -l + r);
    s.quadraticCurveTo(-w, -l, -w + r, -l);
    return s;
  };
  const wall = outline(0);
  wall.holes.push(new THREE.Path(outline(-0.05).getPoints(8).reverse()));
  const trough = new THREE.ExtrudeGeometry(wall, { depth: HIGH + rim, bevelEnabled: false, curveSegments: 8 });
  k.add("pale", trough, [0, rim, 0], [Math.PI / 2, 0, 0]);
  k.add("panel", new THREE.ExtrudeGeometry(outline(-0.03), { depth: 0.06, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.05, bevelSegments: 2, curveSegments: 8 }), [0, -HIGH + 0.02, 0], [Math.PI / 2, 0, 0]);
  const lip = outline(0.012).getPoints(8).map((p): V3 => [p.x, rim, p.y]);
  k.pipe("orange", [...lip, lip[0]], 0.018, 6);
  // What one lies on, a pillow, and a cover over the legs
  k.box("leather", 2 * WIDE - 0.14, 0.14, 1.5, [0, -0.3, 0.38], [0.1, 0, 0], 0.05);
  k.box("leather", 0.44, 0.13, 0.24, [0, -0.12, 0.98], [0.25, 0, 0], 0.05);
  k.box("base", 2 * WIDE - 0.08, 0.16, 1.3, [0, -0.07, -0.54], [-0.04, 0, 0], 0.06);
  k.box("black", 2 * WIDE - 0.3, 0.012, 0.9, [0, 0.018, -0.5], [-0.04, 0, 0], 0);
  for (const s of [1, -1]) {
    k.rod("orange", [s * (WIDE - 0.09), -0.02, 0.05], [s * (WIDE - 0.09), -0.02, 0.42], 0.018, 8);
    k.box("strip", 0.01, 0.01, 1.7, [s * (WIDE + 0.004), -0.14, 0]);
    // Arms up to the rail
    k.rod("steel", [s * (WIDE - 0.02), 0, 0.72], [s * 0.2, OVER - 0.02, 0.72], 0.022, 8);
    k.rod("steel", [s * (WIDE - 0.02), 0, -0.8], [s * 0.2, OVER - 0.02, -0.8], 0.022, 8);
  }
  for (const z of [0.72, -0.8]) k.box("panel", 0.46, 0.07, 0.24, [0, OVER - 0.045, z], [0, 0, 0], 0.02);
  // Lamps at both ends
  for (const s of [1, -1]) k.box("white", 0.34, 0.03, 0.012, [0, -0.1, s * (LONG + 0.006)]);
}

/** Its canopy, for the glass. */
export function canopy(): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(WIDE - 0.02, WIDE - 0.02, 1.2, 20, 1, true, -Math.PI / 2, Math.PI);
  g.rotateX(Math.PI / 2);
  g.scale(1, 0.62, 1);
  g.translate(0, 0.02, 0.62);
  return g;
}
