// What stands in the rooms of ships and stations (AP-41). Nobody weighs anything here: whatever could
// float away is closed, strapped down or behind a net, and everywhere there is something to hold on to.
import * as THREE from "three/webgpu";

import { FurnitureKind } from "@/core/sortie";

import type { CabinMat } from "../cabin";
import type { Kit, V3 } from "../kit";
import type { Board } from "./board";

export type RoomMat = CabinMat | "leaf" | "screen" | "deck" | "base" | "seam" | "groove" | "grass" | "bark";
export type RoomKit = Kit<RoomMat>;

/** What builds a thing: `w` along the wall, `d` out of it, both m; x along, y up, z into the room. */
type Make = (k: RoomKit, w: number, d: number, rnd: () => number, board: Board) => void;

/** A bar to hold on to along x, on brackets. */
export function rail(k: RoomKit, w: number, y: number, z: number, mat: RoomMat = "orange"): void {
  k.rod(mat, [-w / 2, y, z + 0.075], [w / 2, y, z + 0.075], 0.016, 8);
  const n = Math.max(1, Math.round(w / 1.2));
  for (let i = 0; i <= n; i++) k.rod("steel", [(i / n - 0.5) * (w - 0.08), y, z], [(i / n - 0.5) * (w - 0.08), y, z + 0.075], 0.011, 6);
}

const cup = (k: RoomKit, at: V3, mat: RoomMat): void => {
  k.tube(mat, 0.032, 0.036, 0.09, [at[0], at[1] + 0.045, at[2]], [0, 0, 0], 14);
  k.tube("black", 0.038, 0.034, 0.014, [at[0], at[1] + 0.097, at[2]], [0, 0, 0], 14);
};

const table: Make = (k, w, _d, rnd) => {
  const r = w / 2;
  k.lathe("panel", [[r * 0.5, 0], [r * 0.45, 0.05], [0.09, 0.12], [0.07, 0.9], [r * 0.4, 1.0]], [0, 0, 0], [0, 0, 0], 28);
  k.lathe("pale", [[0, 1.0], [r * 0.94, 1.0], [r, 1.02], [r, 1.045], [r * 0.95, 1.055], [0, 1.055]], [0, 0, 0], [0, 0, 0], 40);
  k.torus("steel", r + 0.055, 0.014, [0, 1.03, 0], [Math.PI / 2, 0, 0], 8, 40);
  k.torus("strip", r * 0.42, 0.006, [0, 0.998, 0], [Math.PI / 2, 0, 0], 6, 32);
  // Under the bar go the toes
  k.torus("steel", r * 0.8, 0.016, [0, 0.16, 0], [Math.PI / 2, 0, 0], 8, 36);
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + rnd();
    k.rod("steel", [0.07 * Math.sin(a), 0.16, 0.07 * Math.cos(a)], [r * 0.8 * Math.sin(a), 0.16, r * 0.8 * Math.cos(a)], 0.01, 6);
    k.rod("steel", [r * Math.sin(a), 1.03, r * Math.cos(a)], [(r + 0.055) * Math.sin(a), 1.03, (r + 0.055) * Math.cos(a)], 0.009, 6);
    if (i < 3) cup(k, [r * 0.6 * Math.sin(a + 0.6), 1.055, r * 0.6 * Math.cos(a + 0.6)], (["orange", "leather", "pale"] as const)[i]);
  }
};

const bench: Make = (k, w, d) => {
  k.box("panel", w, 0.34, d * 0.9, [0, 0.19, 0], [0, 0, 0], 0.03);
  const n = Math.max(1, Math.round(w / 0.62));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * w;
    k.box("leather", w / n - 0.02, 0.1, d * 0.96, [x, 0.41, 0], [0, 0, 0], 0.035);
    k.box("leather", w / n - 0.02, 0.44, 0.09, [x, 0.74, -d / 2 + 0.05], [-0.1, 0, 0], 0.035);
    k.box("black", 0.045, 0.012, d * 0.9, [x, 0.463, 0.01]);
  }
  k.box("strip", w * 0.96, 0.01, 0.01, [0, 0.045, d * 0.45]);
};

/** Leaves on a stem, each a bent sheet. */
function plant(k: RoomKit, at: V3, high: number, rnd: () => number): void {
  const n = 5 + Math.floor(rnd() * 4);
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + rnd();
    const lean = 0.35 + 0.75 * rnd();
    const long = high * (0.55 + 0.45 * rnd());
    const leaf = new THREE.PlaneGeometry(long * (0.2 + 0.12 * rnd()), long, 2, 4);
    const p = leaf.getAttribute("position");
    for (let j = 0; j < p.count; j++) {
      const t = p.getY(j) / long + 0.5;
      const taper = Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)) ** 0.7;
      p.setXYZ(j, p.getX(j) * taper, long * t * Math.cos(lean * t), long * t * Math.sin(lean * t) + Math.abs(p.getX(j)) * 0.4);
    }
    leaf.computeVertexNormals();
    k.add("leaf", leaf, at, [0, a, 0]);
  }
}

const planter: Make = (k, w, d, rnd) => {
  const round = d === 0;
  if (round) {
    const r = w / 2;
    k.lathe("pale", [[r * 0.9, 0], [r, 0.1], [r, 0.55], [r * 0.93, 0.6], [r * 0.86, 0.52]], [0, 0, 0], [0, 0, 0], 44);
    k.tube("black", r * 0.88, r * 0.88, 0.02, [0, 0.5, 0], [0, 0, 0], 40);
    k.torus("strip", r + 0.008, 0.01, [0, 0.12, 0], [Math.PI / 2, 0, 0], 6, 56);
    k.torus("steel", r + 0.09, 0.018, [0, 0.98, 0], [Math.PI / 2, 0, 0], 8, 56);
    for (let i = 0; i < 6; i++) k.rod("steel", [r * Math.sin(i * 1.047), 0.5, r * Math.cos(i * 1.047)], [(r + 0.09) * Math.sin(i * 1.047), 0.98, (r + 0.09) * Math.cos(i * 1.047)], 0.012, 6);
    k.lathe("leather", [[0.16, 0.5], [0.09, 0.9], [0.07, 1.9], [0.04, 2.5]], [0, 0, 0], [0, 0, 0], 12);
    for (let i = 0; i < 16; i++) plant(k, [0.3 * Math.sin(i * 2.4) * (i % 3), 1.5 + (i % 5) * 0.3, 0.3 * Math.cos(i * 2.4) * (i % 3)], 1.1, rnd);
    for (let i = 0; i < 22; i++) plant(k, [r * 0.74 * Math.sqrt(rnd()) * Math.sin(i * 2.4), 0.5, r * 0.74 * Math.sqrt(rnd()) * Math.cos(i * 2.4)], 0.55, rnd);
    return;
  }
  k.box("pale", w, 0.6, d, [0, 0.3, 0], [0, 0, 0], 0.05);
  k.box("black", w - 0.1, 0.02, d - 0.1, [0, 0.6, 0]);
  k.box("strip", w * 0.94, 0.012, 0.012, [0, 0.1, d / 2]);
  const n = Math.round(w / 0.17);
  for (let i = 0; i < n; i++) plant(k, [((i + 0.5) / n - 0.5) * (w - 0.2), 0.58, (rnd() - 0.5) * (d - 0.2)], 0.5 + 0.45 * rnd(), rnd);
  // Its lamp
  for (const s of [1, -1]) k.rod("steel", [s * (w / 2 - 0.06), 0.55, 0], [s * (w / 2 - 0.06), 1.75, 0], 0.018, 8);
  k.box("panel", w, 0.05, 0.16, [0, 1.77, 0], [0, 0, 0], 0.02);
  k.box("white", w * 0.94, 0.012, 0.07, [0, 1.74, 0]);
};

const crate: Make = (k, w, d, rnd) => {
  // Two layers of cases in a frame, under a net of straps
  const cols = Math.max(1, Math.round(w / 0.85));
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < cols; i++) {
      if (j === 1 && rnd() < 0.3) continue;
      const mat = (["orange", "pale", "panel", "panel"] as const)[Math.floor(rnd() * 4)];
      const [cw, ch] = [w / cols - 0.05, 0.66];
      k.within([((i + 0.5) / cols - 0.5) * w, 0.09 + ch / 2 + j * (ch + 0.04), 0], [0, 0, 0], () => {
        k.box(mat, cw, ch, d - 0.06, [0, 0, 0], [0, 0, 0], 0.03);
        for (const s of [1, -1]) k.box("black", 0.05, ch + 0.012, d - 0.04, [s * cw * 0.32, 0, 0], [0, 0, 0], 0.01);
        for (const s of [1, -1]) {
          k.box("steel", 0.16, 0.05, 0.03, [0, ch * 0.18, s * (d / 2 - 0.02)], [0, 0, 0], 0.01);
          k.box("black", cw * 0.34, 0.12, 0.012, [0, -ch * 0.2, s * (d / 2 - 0.026)]);
          k.box("white", cw * 0.2, 0.012, 0.006, [0, -ch * 0.2, s * (d / 2 - 0.018)]);
        }
      });
    }
  }
  k.box("black", w, 0.08, d, [0, 0.04, 0], [0, 0, 0], 0.015);
  for (const x of [-0.34, 0.34]) for (const s of [1, -1]) k.rod("orange", [x * w, 0.08, (s * d) / 2], [x * w, 0.76, (s * d) / 2 + s * 0.012], 0.012, 6);
};

const console_: Make = (k, w, d, rnd, board) => {
  k.box("panel", w, 0.94, d * 0.62, [0, 0.47, -d * 0.16], [0, 0, 0], 0.03);
  k.box("black", w * 0.94, 0.08, d * 0.5, [0, 0.05, -d * 0.02]);
  k.box("panel", w + 0.02, 0.05, d, [0, 0.97, 0.02], [0.1, 0, 0], 0.02);
  k.box("strip", w * 0.96, 0.008, 0.008, [0, 0.935, d / 2 + 0.015]);
  rail(k, w * 0.96, 0.9, d / 2 - 0.02, "steel");
  const n = Math.max(1, Math.round(w / 0.8));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * w;
    const sw = w / n - 0.1;
    k.within([x, 1.34, -d * 0.3], [-0.16, 0, 0], () => {
      k.box("black", sw + 0.05, sw * 0.66 + 0.05, 0.05, [0, 0, -0.03], [0, 0, 0], 0.012);
      k.add("screen", board.picture(Math.floor(rnd() * 6), sw));
      k.rod("steel", [0, -sw * 0.3, -0.05], [0, -0.42, -0.05], 0.025, 8);
    });
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 10; c++) {
        const lit = rnd() < 0.16;
        k.box(lit ? (rnd() < 0.5 ? "amber" : "cyan") : "black", 0.032, 0.012, 0.026, [x + (c - 4.5) * 0.045, 0.996 - r * 0.004, 0.06 + r * 0.04], [0.1, 0, 0]);
      }
    }
  }
};

const bunk: Make = (k, w, d) => {
  k.box("panel", w, 0.12, d, [0, 0.06, 0], [0, 0, 0], 0.02);
  for (const y of [0.14, 1.16]) {
    // A sleeping bag on straps under a lamp, a half drawn blind before it
    k.box("pale", w - 0.04, 0.05, d - 0.06, [0, y + 0.02, 0], [0, 0, 0], 0.02);
    k.box("leather", w * 0.72, 0.13, d * 0.62, [w * 0.08, y + 0.11, 0], [0, 0, 0], 0.06);
    k.box("pale", w * 0.17, 0.09, d * 0.5, [-w * 0.37, y + 0.1, 0], [0, 0, 0], 0.04);
    for (const x of [-0.1, 0.16, 0.36]) k.box("black", 0.04, 0.142, d * 0.64, [x * w, y + 0.11, 0], [0, 0, 0], 0.02);
    k.box("white", 0.2, 0.012, 0.03, [-w * 0.33, y + 0.9, -d * 0.36]);
    k.box("black", w * 0.98, 0.03, 0.03, [0, y + 0.95, d / 2 - 0.03]);
    for (let i = 0; i < 7; i++) k.box(i % 2 ? "panel" : "leather", 0.055, 0.9, 0.018, [w * 0.47 - i * 0.05, y + 0.48, d / 2 - 0.035 - (i % 2) * 0.016]);
    rail(k, w * 0.4, y + 0.3, d / 2 - 0.05);
  }
  for (const s of [1, -1]) k.box("panel", 0.05, 2.16, d, [s * (w / 2 - 0.02), 1.1, 0], [0, 0, 0], 0.02);
  k.box("panel", w, 2.1, 0.04, [0, 1.08, -d / 2 + 0.02]);
  k.box("panel", w, 0.06, d, [0, 2.16, 0], [0, 0, 0], 0.02);
};

const counter: Make = (k, w, d, rnd, board) => {
  k.box("panel", w, 0.92, d * 0.86, [0, 0.46, -d * 0.05], [0, 0, 0], 0.02);
  k.box("pale", w + 0.03, 0.05, d, [0, 0.955, 0], [0, 0, 0], 0.02);
  k.box("strip", w * 0.96, 0.008, 0.008, [0, 0.92, d / 2 - 0.02]);
  k.box("panel", w, 1.0, 0.08, [0, 1.5, -d / 2 + 0.04]);
  rail(k, w * 0.98, 0.84, d / 2 - 0.05, "steel");
  const n = Math.max(2, Math.round(w / 0.55));
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * w;
    const cw = w / n;
    k.box("pale", cw - 0.03, 0.6, 0.02, [x, 0.48, d * 0.38], [0, 0, 0], 0.008);
    k.box("steel", cw * 0.5, 0.018, 0.02, [x, 0.7, d * 0.4]);
    if (i % 3 === 1) {
      // Hot water and coffee out of the wall
      k.box("black", cw * 0.7, 0.42, 0.16, [x, 1.3, -d / 2 + 0.14], [0, 0, 0], 0.02);
      k.box("amber", cw * 0.3, 0.01, 0.004, [x, 1.44, -d / 2 + 0.222]);
      for (const s of [1, -1]) cup(k, [x + s * 0.06, 0.98, -d / 2 + 0.17], s > 0 ? "orange" : "pale");
    } else if (i % 3 === 0) k.add("screen", board.picture(Math.floor(rnd() * 6), cw * 0.8), [x, 1.42, -d / 2 + 0.09]);
    else {
      for (let j = 0; j < 2; j++) k.box("pale", cw - 0.05, 0.3, 0.2, [x, 1.3 + j * 0.34, -d / 2 + 0.16], [0, 0, 0], 0.02);
    }
  }
};

/** A suit for outside, hung up in a locker. */
function suit(k: RoomKit, x: number, z: number, stripe: RoomMat): void {
  k.within([x, 0.16, z], [0, 0, 0], () => {
    k.box("pale", 0.42, 0.56, 0.26, [0, 1.12, 0], [0, 0, 0], 0.1);
    k.box("pale", 0.36, 0.18, 0.24, [0, 0.8, 0], [0, 0, 0], 0.08);
    k.box("black", 0.24, 0.16, 0.06, [0, 1.16, 0.13], [0, 0, 0], 0.02);
    k.box(stripe, 0.43, 0.05, 0.265, [0, 1.3, 0], [0, 0, 0], 0.02);
    k.add("pale", new THREE.SphereGeometry(0.165, 24, 18), [0, 1.56, 0]);
    k.add("black", new THREE.SphereGeometry(0.14, 22, 14), [0, 1.55, 0.05]);
    for (const s of [1, -1]) {
      k.add("pale", new THREE.CapsuleGeometry(0.07, 0.5, 4, 12), [s * 0.27, 1.03, 0.01], [0, 0, s * 0.08]);
      k.add(stripe, new THREE.CapsuleGeometry(0.052, 0.08, 4, 10), [s * 0.295, 0.7, 0.02]);
      k.add("pale", new THREE.CapsuleGeometry(0.09, 0.56, 4, 12), [s * 0.11, 0.42, 0]);
      k.box("panel", 0.14, 0.1, 0.27, [s * 0.11, 0.05, 0.03], [0, 0, 0], 0.03);
    }
  });
}

const suits: Make = (k, w, d) => {
  const n = Math.max(2, Math.round(w / 0.82));
  k.box("panel", w, 0.12, d, [0, 0.06, 0], [0, 0, 0], 0.02);
  k.box("panel", w, 0.12, d, [0, 2.02, 0], [0, 0, 0], 0.02);
  k.box("black", w, 1.9, 0.03, [0, 1.04, -d / 2 + 0.015]);
  for (let i = 0; i <= n; i++) k.box("panel", 0.05, 1.9, d, [(i / n - 0.5) * (w - 0.05), 1.04, 0], [0, 0, 0], 0.012);
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n - 0.5) * (w - 0.05);
    suit(k, x, 0.02, i % 2 ? "orange" : "leather");
    k.box("white", w / n - 0.14, 0.014, 0.03, [x, 1.955, d * 0.28]);
    k.box("green", 0.05, 0.012, 0.006, [x, 2.03, d / 2 + 0.002]);
  }
};

/** The table under the hologram; the globe itself is light, see `rooms.ts`. */
const globe: Make = (k, w) => {
  const r = w / 2;
  k.lathe("panel", [[r * 0.55, 0], [r * 0.5, 0.2], [r * 0.86, 0.5], [r, 0.62], [r, 0.74], [r * 0.95, 0.78], [r * 0.9, 0.72]], [0, 0, 0], [0, 0, 0], 72);
  k.tube("black", r * 0.91, r * 0.91, 0.02, [0, 0.7, 0], [0, 0, 0], 72);
  k.torus("cyan", r * 0.93, 0.014, [0, 0.775, 0], [Math.PI / 2, 0, 0], 8, 96);
  k.torus("strip", r * 0.62, 0.01, [0, 0.22, 0], [Math.PI / 2, 0, 0], 6, 72);
  k.torus("steel", r + 0.12, 0.024, [0, 0.98, 0], [Math.PI / 2, 0, 0], 8, 96);
  const n = Math.round(r * 5);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 2 * Math.PI;
    k.rod("steel", [r * Math.sin(a), 0.68, r * Math.cos(a)], [(r + 0.12) * Math.sin(a), 0.98, (r + 0.12) * Math.cos(a)], 0.013, 6);
  }
};

/** A tree: a trunk that forks, and a crown of leaves in clumps around the ends of its boughs. */
const tree: Make = (k, w, _d, rnd) => {
  const high = 6.5 + 4 * rnd();
  const lean = (r: number): V3 => [(rnd() - 0.5) * r, 0, (rnd() - 0.5) * r];
  const fork: V3 = [lean(0.6)[0], high * 0.36, lean(0.6)[2]];
  k.pipe("bark", [[0, -0.1, 0], [fork[0] * 0.3, high * 0.18, fork[2] * 0.3], fork], w * 0.42, 8);
  k.lathe("bark", [[w * 0.8, -0.05], [w * 0.5, 0.3], [w * 0.42, 0.7]], [0, 0, 0], [0, 0, 0], 10);
  const leaf = new THREE.PlaneGeometry(1, 1);
  const p = leaf.getAttribute("position");
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.abs(p.getX(i)) * 0.5);
  leaf.computeVertexNormals();
  const boughs = 6;
  for (let i = 0; i < boughs; i++) {
    const a = (i * 2 * Math.PI) / boughs + rnd() * 0.8;
    const out = i === 0 ? 0.2 : 1.1 + 1.5 * rnd();
    const end: V3 = [fork[0] + out * Math.sin(a), high * (0.62 + 0.24 * rnd() + (i === 0 ? 0.1 : 0)), fork[2] + out * Math.cos(a)];
    k.pipe("bark", [fork, [(fork[0] + end[0]) / 2, (fork[1] + end[1]) / 2 - 0.2, (fork[2] + end[2]) / 2], end], w * 0.17, 5);
    // Most leaves hang at the rim of a clump, where the light is
    const r = 1.3 + 0.7 * rnd();
    for (let j = 0; j < 62; j++) {
      const up = 1 - 2 * ((j + 0.5) / 62);
      const b = j * 2.4 + a;
      const far = r * (0.62 + 0.42 * rnd());
      const flat = Math.sqrt(1 - up * up);
      const size = 0.34 + 0.34 * rnd();
      k.add("leaf", leaf.clone().scale(size, size * 1.25, size), [end[0] + far * flat * Math.sin(b), end[1] + 0.3 + far * up * 0.75, end[2] + far * flat * Math.cos(b)], [rnd() * 3, rnd() * 6.28, rnd() * 3]);
    }
  }
};

/** The foot of a spoke: a pillar up to the axis, with the rail of the cabins at its side. */
const pillar: Make = (k, w) => {
  const r = w / 2;
  k.lathe("pale", [[r + 0.9, 0], [r + 0.9, 0.35], [r + 0.75, 0.42], [r + 0.12, 0.5], [r, 0.9], [r, PILLAR]], [0, 0, 0], [0, 0, 0], 48);
  k.torus("strip", r + 0.86, 0.014, [0, 0.36, 0], [Math.PI / 2, 0, 0], 6, 64);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 + 0.5;
    k.box("panel", 0.3, PILLAR, 0.16, [(r + 0.02) * Math.sin(a), PILLAR / 2, (r + 0.02) * Math.cos(a)], [0, a, 0], 0);
  }
  // The rail of the capsules, on the side where one gets in
  k.box("panel", 0.1, PILLAR, 0.44, [RAIL_AT, PILLAR / 2, 0], [0, 0, 0], 0);
  k.box("steel", 0.05, PILLAR, 0.14, [RAIL_AT + 0.05, PILLAR / 2, 0], [0, 0, 0], 0);
  for (const s of [1, -1]) k.box("strip", 0.012, PILLAR, 0.014, [RAIL_AT + 0.055, PILLAR / 2, s * 0.19], [0, 0, 0], 0);
  for (let y = 1.2; y < PILLAR; y += 3) for (const s of [1, -1]) k.box("steel", RAIL_AT - r + 0.1, 0.12, 0.08, [(RAIL_AT + r) / 2, y, s * 0.17], [0, 0, 0], 0);
  for (let y = 3; y < PILLAR; y += 6) {
    k.torus("steel", r + 0.05, 0.05, [0, y, 0], [Math.PI / 2, 0, 0], 8, 48);
    k.torus("white", r + 0.03, 0.03, [0, y + 0.3, 0], [Math.PI / 2, 0, 0], 6, 48);
  }
};
/** The rail of the cabins is so far from its middle, m: they reach to 2.46 m from there (sim::rail::SPOKE). */
export const RAIL_AT = 2.36;
/** So high it is drawn in the park, m; what is above belongs to the picture of the station. */
export const PILLAR = 40;

export const FURNITURE: Partial<Record<FurnitureKind, Make>> = {
  [FurnitureKind.Table]: table, [FurnitureKind.Bench]: bench, [FurnitureKind.Planter]: planter, [FurnitureKind.Crate]: crate,
  [FurnitureKind.Console]: console_, [FurnitureKind.Bunk]: bunk, [FurnitureKind.Counter]: counter, [FurnitureKind.Suits]: suits,
  [FurnitureKind.Globe]: globe, [FurnitureKind.Tree]: tree, [FurnitureKind.Spoke]: pillar,
};
