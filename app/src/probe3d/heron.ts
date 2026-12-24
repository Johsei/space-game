// Heron, 140 m, after "Schiff 1" by CHS (docs/bilder/skizzen/schiff-1.jpg). What is what:
// the bundle of tubes is the backbone and holds the reaction mass; the sail above carries bridge
// and cabins, high up where the crew sees over its own ship; the keel below is the hold. The long
// neck keeps docking port and air lock clear of all that. The cone of rings at the stern is the
// magnetic nozzle: the coils hold the plasma off the plug it flows along. The radiators lie flat
// and are hidden in a side view.
import * as THREE from "three/webgpu";

import { both, onHull, outline, type Section, side } from "./hulls";
import { Kit, type V3 } from "./kit";
import { clutter, type Mat, type Materials, sign } from "./models";

/** Bridge and cabins. */
const SAIL: Section[] = [
  [38, 4.2, 4.9, 0.7, 0.4, 0.2], [30, 3.9, 9.3, 2.7, 0.9], [22, 3.7, 12.8, 4.3, 1.5], [12.5, 3.5, 16.9, 5.6, 2.4], [9, 3.5, 18.4, 6, 2.8],
  [-17, 3.5, 18.4, 6.4, 3], [-19.5, 3.5, 17.2, 6.3, 2.9], [-22, 3.5, 12.8, 6, 3], [-27, 3.5, 8.9, 5.3, 3.2], [-34, 3.4, 7.1, 4.6, 3.3],
  [-47, 3.4, 6.7, 4, 3.1],
];
/** The hold. */
const KEEL: Section[] = [
  [21, -5.1, -4.4, 0.4, 0.9, 0.2], [12, -7.9, -4, 1.7, 4], [1, -12.4, -3.4, 3, 6.4], [-17, -12.6, -3.4, 3, 6.4], [-21, -11.4, -3.5, 2.8, 5.9],
  [-33.5, -4.7, -3.8, 0.5, 1.6, 0.2],
];
const FLAT: V3 = [Math.PI / 2, 0, 0];

function parts(k: Kit<Mat>): void {
  // Neck: docking port with its claws, a node with two side hatches, tunnel to the hull
  k.lathe("steel", [[0, 69.6], [1.1, 69.6], [1.45, 70], [1.7, 69.8], [1.7, 68.6], [1.2, 67.8], [1.2, 60]]);
  for (let i = 0; i < 3; i++) {
    k.within([0, 0, 0], [0, (i * 2 * Math.PI) / 3, 0], () => {
      k.pipe("dark", [[1.7, 66, 0], [2.9, 67.6, 0], [2.6, 69.7, 0]], 0.24, 8);
      k.box("orange", 0.5, 0.9, 0.7, [2.55, 69.3, 0], [0, 0, 0], 0.1);
    });
  }
  k.tube("hull", 1.2, 1.2, 28, [0, 46, 0], [0, 0, 0], 24);
  k.lathe("shell", Array.from({ length: 17 }, (_, i) => {
    const a = (i / 16) * Math.PI - Math.PI / 2;
    return [3.05 * Math.cos(a), 56 + 3.05 * Math.sin(a)] as const;
  }));
  both((s) => {
    for (const [r, z, m] of [[2.1, 2.3, "dark"], [1.5, 2.75, "steel"], [0.95, 3.05, "dark"]] as const) k.torus(m, r, 0.2, [0, 56, s * z], [0, 0, 0], 8, 36);
    k.tube("glass", 0.7, 0.7, 0.3, [0, 56, s * 3.02], FLAT, 24);
  });
  for (let y = 36; y < 53; y += 4) k.torus("dark", 1.25, 0.12, [0, y, 0], FLAT, 6, 24);

  // Backbone: three long tubes above, three shorter ones below
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + Math.PI / 6;
    const [x, z] = [2.75 * Math.sin(a), 2.75 * Math.cos(a)];
    const front = x > 0.1 ? 58.6 : x < -2 ? 34 : 44;
    const m: Mat = i % 2 ? "foil" : "hull";
    k.lathe(m, [[0, front], [0.7, front - 0.15], [1.15, front - 0.8], [1.25, front - 1.6], [1.25, -47]], [x, 0, z], [0, 0, 0], 24);
    for (let y = front - 6; y > -46; y -= 6) if (y > -1 || y < -21) k.torus("dark", 1.28, 0.08, [x, y, z], FLAT, 6, 20);
    if (x > 0.1) k.rod("dark", [x, front - 1, z], [x, front + 1.4, z], 0.1);
  }
  for (const y of [50, 41, 32, 23]) {
    // Frames hold tubes and neck together
    for (let i = 0; i < 6; i++) {
      const [a, b] = [i, i + 1].map((n) => (n * Math.PI) / 3 + Math.PI / 6);
      if (y > 43 && (Math.sin(a) < 0 || Math.sin(b) < 0)) continue;
      k.rod("steel", [4.05 * Math.sin(a), y, 4.05 * Math.cos(a)], [4.05 * Math.sin(b), y, 4.05 * Math.cos(b)], 0.2, 8);
      k.rod("steel", [1.1 * Math.sin(a), y, 1.1 * Math.cos(a)], [4.05 * Math.sin(a), y, 4.05 * Math.cos(a)], 0.14);
    }
  }
  // Radar under the neck
  k.box("dark", 0.35, 13, 2.2, [-4.7, 39, 0], [0, 0, 0], 0.12);
  k.lathe("shell", [[0, 28.4], [0.6, 29.6], [0.95, 32], [0.9, 36], [0.5, 38.2], [0, 39]], [-5.9, 0, 0], [0, 0, 0], 20);
  k.rod("steel", [-4.6, 34, 0], [-3.6, 34, 0], 0.4, 8);

  // Sail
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
    // The long band of windows from the sketch, rows of cabins below
    row("dark", 15.9, 1.4, 1.4, 1, 15, 2.4);
    row("window", 15.9, 7.7, -4.9, 11, 1.02, 1.55, 0.08);
    for (const [x, y0, y1, n] of [[13.1, 13, -16, 21], [11.7, 15, -16, 22], [9.4, 20, -18, 26]] as const) {
      for (let i = 0; i < n; i++) {
        const y = y0 + ((y1 - y0) * i) / (n - 1);
        if ((i * 7 + n) % 5 < 2) continue; // not every cabin has a light on
        row("window", x, y, y, 1, 0.62, 0.62);
      }
    }
    // Hatches and plates that can be taken off
    for (const [x, y, w, h] of [[6.2, 24, 5, 1.5], [6.1, -5, 3, 2.2], [6.1, -8.6, 3, 2.2], [11, -19.5, 2, 3], [5.4, -30, 6, 1.4], [5.4, -39, 6, 1.4]]) row("hull", x, y, y, 1, w, h);
    for (const [x, y, w, h] of [[14.6, -13, 3.4, 2.2], [5.6, 15.5, 4, 1.4], [5.3, -24.5, 2.6, 1.4]]) row("dark", x, y, y, 1, w, h);
    // Colour along the foot of the sail
    row("blue", 4.9, 13, -15, 8, 4.02, 0.9);
    row("blue", 17.3, -9.5, -13.5, 2, 2.6, 0.8);
    row("lamp", 17.6, 7.6, -16, 2, 0.4, 0.24, 0.1);
    // The bridge behind the glass
    for (let i = 0; i < 6; i++) row("window", 5.1 + i * 0.35, 32 - i * 2.1, 32 - i * 2.1, 1, 1.3, 0.3, 0.16);
  });
  // Decks on top: sensors, the fork is an antenna
  k.loft("dark", ([[12.8, 18.2, 18.9, 1.5, 1.2, 0.3], [9.5, 18.2, 20, 2.2, 1.9, 0.3], [-9, 18.2, 20, 2.2, 1.9, 0.3], [-10.5, 18.2, 19.2, 2, 1.7, 0.3]] as Section[]).map(outline));
  k.loft("shell", ([[10.4, 20, 20.6, 1, 0.8, 0.2], [8, 20, 21.6, 1.4, 1.1, 0.3], [-4.6, 20, 21.6, 1.4, 1.1, 0.3], [-5.6, 20, 20.8, 1.3, 1, 0.2]] as Section[]).map(outline));
  k.rod("steel", [20.9, 8, 0], [20.9, 12.2, 0], 0.16, 8);
  k.pipe("steel", [[22.1, 13.6, 0], [21.3, 12.7, 0], [20.9, 12.2, 0], [20.5, 12.7, 0], [19.7, 13.6, 0]], 0.13, 8);
  k.rod("steel", [19.3, -2, 2.5], [19.3, 21.5, 2.5], 0.14, 8);
  k.lathe("shell", [[0, 11.6], [0.45, 12.6], [0.45, 15.4], [0, 16.8]], [18.9, 0, 2.5], [0, 0, 0], 14);
  k.rod("steel", [18, -12, -1.6], [24.5, -13.5, -1.6], 0.08);
  k.rod("steel", [18, -15, 1.2], [22.5, -15.5, 1.2], 0.07);
  k.box("red", 0.3, 0.3, 0.3, [24.6, -13.5, -1.6]);
  // A dish behind the decks
  k.within([20.2, -13.2, 0.9], [0.5, 0, -0.5], () => {
    k.lathe("foil", [[0.05, 0.01], [0.9, 0.2], [1.6, 0.75], [1.65, 0.74], [0.95, 0.1], [0.05, -0.1]], [0, 0, 0], [0, 0, 0], 28);
    k.rod("steel", [0, 0, 0], [0, 1.5, 0], 0.05);
  });

  // Collar between sail, backbone and keel: air lock and machinery
  k.lathe("dark", [[4.2, -1.4], [5.7, -2], [5.7, -3.4], [5, -4.4], [5, -17.4], [5.7, -18.4], [5.7, -19.8], [4.2, -20.4]]);
  k.tube("shell", 5.12, 5.12, 11.6, [0, -10.9, 0]);
  both((s) => {
    for (const [x, long] of [[2.7, 5], [1, 2.6], [-0.7, 2.6], [-2.6, 5.4]]) {
      const z = s * Math.sqrt(5.12 ** 2 - x * x);
      k.frame([x, -10.9, z], [0, 1, 0], [x, 0, z], () => {
        k.box("dark", long + 0.5, 1.15, 0.3, [0, 0, 0], [0, 0, 0], 0.14);
        k.box("window", long, 0.65, 0.12, [0, 0, 0.14]);
      });
    }
  });

  // Keel with the gate of the hold
  k.loft("shell", KEEL.map(outline));
  k.loft("blue", ([[1.4, -12.75, -12.1, 2.9, 3.1, 0.2], [-17.2, -12.95, -12.2, 2.9, 3.1, 0.2]] as Section[]).map(outline));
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
    onHull(k, "window", KEEL, s, -5.2, 4, -20, 14, 0.62, 0.5, 0.02);
    onHull(k, "lamp", KEEL, s, -5.6, 11, -25, 2, 0.4, 0.3, 0.05);
    onHull(k, "hull", KEEL, s, -7, 7, 7, 1, 5, 2.2, 0.02);
    onHull(k, "dark", KEEL, s, -6.6, -24.5, -24.5, 1, 4, 1.4, 0.02);
  });

  // Radiators, flat on both sides of the stern
  both((s) => {
    for (let p = 0; p < 4; p++) {
      const z = s * (5.4 + p * 3.1);
      const [front, back] = [-23.5 - p * 1.6, -45];
      const mid = (front + back) / 2;
      k.box("radiator", 0.16, front - back, 2.9, [0, mid, z], [0, 0, 0], 0.04);
      for (let j = 0; j < 7; j++) for (const x of [0.1, -0.1]) k.rod("dark", [x, front - 1.4 - j * 3, z - 1.3], [x, front - 1.4 - j * 3, z + 1.3], 0.05);
    }
    k.rod("steel", [0, -22.6, s * 3.6], [0, -28.4, s * 16.3], 0.18, 8);
    k.rod("steel", [0, -45.1, s * 3.6], [0, -45.1, s * 16.3], 0.18, 8);
    k.rod("steel", [3, -34, s * 3], [0, -36, s * 11], 0.1);
    k.box(s > 0 ? "red" : "green", 0.35, 0.35, 0.35, [0, -28.4, s * 16.4]);
  });

  // Engine: shield, drum with its coils, plug nozzle
  k.lathe("dark", [[0, -43.5], [4.6, -44], [6.6, -45.2], [7.4, -47], [7.4, -47.8]]);
  k.loft("dark", ([[-43.5, 5, 8.9, 2.6, 1.8, 0.4], [-48.5, 5, 9.2, 2.8, 2, 0.4]] as Section[]).map(outline));
  k.lathe("hull", [[7.2, -47.8], [7.2, -56.4], [6.7, -58]]);
  for (const y of [-48.6, -52, -55.6]) k.torus("steel", 7.25, 0.2, [0, y, 0], FLAT, 8);
  for (let i = 0; i < 12; i++) {
    k.within([0, 0, 0], [0, (i * Math.PI) / 6, 0], () => {
      k.box(i % 3 ? "dark" : "gold", 1.7, 2.4, 0.5, [0, -50.3, 7.2], [0, 0, 0], 0.12);
      k.box("dark", 0.5, 2.6, 0.5, [0, -53.8, 7.2], [0, 0, 0], 0.1);
      k.rod("steel", [1.1, -48, 7.3], [1.1, -56, 7.3], 0.09);
    });
  }
  k.lathe("ember", [[6.6, -58.05], [5.3, -58.05]]);
  k.lathe("nozzle", Array.from({ length: 13 }, (_, i) => {
    const t = i / 12;
    return [0.35 + 5.1 * Math.pow(1 - t, 1.5), -57.8 - 12 * t] as const;
  }));
  const coils: [number, number][] = [[10, -60.2], [9, -61.7], [7.9, -63.1], [6.7, -64.4], [5.5, -65.6], [4.3, -66.7], [3.2, -67.7], [2.2, -68.6], [1.3, -69.5]];
  for (const [r, y] of coils) k.torus(r > 9.5 ? "dark" : "steel", r, 0.24 + r * 0.024, [0, y, 0], FLAT, 10, 56);
  for (let i = 0; i < 6; i++) {
    k.within([0, 0, 0], [0, (i * Math.PI) / 3, 0], () => {
      k.rod("dark", [0, -56.6, 7], [0, -60.4, 10], 0.22, 8);
      coils.slice(1).forEach(([r, y], j) => k.rod("dark", [0, coils[j][1], coils[j][0]], [0, y, r], 0.15));
    });
  }

  clutter(k, 71, 1.25, 45, 52, 12);
  thrusters(k);
}

/** Middle of the thruster blocks. */
const BLOCKS: V3[] = [[3.4, 47, 4.2], [3.4, 47, -4.2], [-3.6, 42, 3.6], [-3.6, 42, -3.6], [7.6, -40, 4.4], [7.6, -40, -4.4], [-4.6, -40, 3.4], [-4.6, -40, -3.4]];

function thrusters(k: Kit<Mat>): void {
  for (const [x, y, z] of BLOCKS) {
    k.within([x, y, z], [0, 0, 0], () => {
      k.box("hull", 1.3, 1.6, 1.3, [0, 0, 0], [0, 0, 0], 0.15);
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
  const k = new Kit<Mat>();
  parts(k);
  const inner = k.build(m);
  for (const s of [1, -1]) {
    const label = sign(name.toUpperCase(), "#27405e", 2.6);
    const { z, out } = side(SAIL, 2, 7.5);
    const normal = new THREE.Vector3(out[0], 0, s).normalize();
    const along = new THREE.Vector3(0, -s, 0);
    label.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(along, new THREE.Vector3().crossVectors(normal, along), normal));
    label.position.set(7.5, 2, s * z).addScaledVector(normal, 0.05);
    inner.add(label);
  }
  // From the sketch's axes to those of the game's models: up is -x there.
  inner.rotation.y = Math.PI;
  const group = new THREE.Group();
  group.add(inner);
  return group;
}
