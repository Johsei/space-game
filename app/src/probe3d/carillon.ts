// Carillon, the main station, 1.3 km tall and 800 m wide, after the sketch by CHS
// (docs/bilder/skizzen/station.jpg): a control tower on a mast, four turning levels that hang
// from it like bells, a foot. The mast points away from Earth and does not turn; neither do the
// head and the foot. That is why the harbour is there (Jojo, 24.12.2026): eight arms, each with
// a port, and a bay for boats underneath.
//
// Every level is a wheel with three pointed houses. Neighbours turn against each other, so that
// the station keeps no spin of its own. Weight points outwards, so the floors stand upright in
// the picture and the ring is the ceiling. The dark fields of the sketch are hangar gates.
import * as THREE from "three";

import { pointDefence } from "./arms";
import { chunk, Kit, type V3 } from "./kit";
import { FINE, type Mat, type Materials, sign } from "./models";

const FLAT: V3 = [Math.PI / 2, 0, 0];
const TAU = Math.PI * 2;
const MAST = 14;

/** Height of its ring, radius of the tips, m. */
export const CARILLON_LEVELS = [{ y: 330, r: 400 }, { y: 175, r: 310 }, { y: 30, r: 232 }, { y: -100, r: 172 }] as const;
/** Where the eight ports are: distance from the axis and height, m. */
export const CARILLON_PORTS = { r: 172, y: -606, n: 8 } as const;

/** Where a ship lies whose port is `nose` ahead of its middle: at port `i`, upright. */
export function berth(i: number, nose: number): THREE.Matrix4 {
  const a = (i * TAU) / CARILLON_PORTS.n;
  const out = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
  const [x, y] = [new THREE.Vector3(0, -1, 0), out.clone().negate()];
  const at = out.clone().multiplyScalar(CARILLON_PORTS.r + nose).setY(CARILLON_PORTS.y);
  return new THREE.Matrix4().makeBasis(x, y, new THREE.Vector3().crossVectors(x, y)).setPosition(at);
}

type P2 = readonly [number, number];

/** The pointed house from above, tip towards +x, for a level of radius `r`: tip, long side with
 *  a slight hollow, corner, the arc along the ring, and back. */
function house(r: number): P2[] {
  const corner = (a: number): P2 => [0.62 * r * Math.cos(a), 0.62 * r * Math.sin(a)];
  const half = 0.64;
  const edge = (from: P2, to: P2, t: number): P2 => {
    const sag = 0.022 * r * Math.sin(Math.PI * t);
    const [x, z] = [from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t];
    return [x - sag, z - Math.sign(z) * sag];
  };
  const tip: P2 = [r, 0];
  const points: P2[] = [tip];
  for (const t of [0.25, 0.5, 0.75]) points.push(edge(tip, corner(half), t));
  for (let i = 0; i <= 8; i++) points.push(corner(half - (2 * half * i) / 8));
  for (const t of [0.25, 0.5, 0.75]) points.push(edge(corner(-half), tip, t));
  return points;
}

/** The outline shrunk by `f` around the middle of the house and moved to height `y`. */
const ring = (o: readonly P2[], cx: number, f: number, y: number, to = cx): V3[] => o.map(([x, z]) => [to + (x - cx) * f, y, z * f]);

/** Decks of small windows along the walls between two outlines, with ribs in front. */
function windows(k: Kit<Mat>, low: readonly V3[], high: readonly V3[], decks: number, seed: number, arc = true): void {
  const n = low.length;
  for (let i = 0; i < n; i++) {
    const inner = i >= 4 && i < 12;
    if (inner && !arc) continue;
    const j = (i + 1) % n;
    const mid = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    const [a, b] = [mid(low[i], low[j], 0.5), mid(high[i], high[j], 0.5)];
    const along = new THREE.Vector3(low[j][0] - low[i][0], 0, low[j][2] - low[i][2]);
    const up = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const out = new THREE.Vector3().crossVectors(up, along).normalize();
    if (out.x * (inner ? -1 : 1) < 0) out.negate();
    const o: V3 = [out.x, out.y, out.z];
    for (let d = 0; d < decks; d++) {
      const t = (d + 0.5) / decks;
      const [p, q] = [mid(low[i], high[i], t), mid(low[j], high[j], t)];
      const long = Math.hypot(q[0] - p[0], q[2] - p[2]);
      const count = Math.floor(long / 5.4);
      for (let c = 0; c < count; c++) {
        // Three in ten are dark, always the same ones.
        if ((c * 37 + d * 61 + i * 17 + seed * 29) % 10 < 3) continue;
        const at = mid(p, q, (c + 0.5) / count);
        k.frame(at, [along.x, 0, along.z], o, () => k.pane("window", 3.2, 1.5, [0, 0, 0.25]));
      }
    }
    const ribs = Math.max(1, Math.round(Math.hypot(along.x, along.z) / 22));
    for (let c = 0; c < ribs; c++) {
      const [p, q] = [mid(low[i], low[j], c / ribs), mid(high[i], high[j], c / ribs)];
      k.rod("armor", [p[0] + o[0], p[1], p[2] + o[2]], [q[0] + o[0], q[1], q[2] + o[2]], 1.1, 6);
    }
  }
}

/** Ridges down a roof to its three corners, the Y of the sketch. */
function ridges(k: Kit<Mat>, high: readonly V3[], eave: readonly V3[], r: number): void {
  for (const i of [0, 4, 12]) k.rod("gold", high[i], eave[i], r, 8);
}

/** A hangar gate in a wall, half open: frame, light from inside, two leaves and lamps. */
function gate(k: Kit<Mat>, at: V3, x: V3, out: V3, w: number, h: number): void {
  k.frame(at, x, out, () => {
    k.box("dark", w + 5, h + 5, 2.4, [0, 0, 0], [0, 0, 0], 0.5);
    k.box("bay", w, h, 0.5, [0, 0, 1.3]);
    for (const s of [1, -1]) {
      k.box("gun", w * 0.36, h, 1, [s * w * 0.32, 0, 1.7]);
      for (let i = 0; i < 3; i++) k.box("dark", 0.7, h, 0.5, [s * w * (0.2 + i * 0.12), 0, 2.3]);
      for (const y of [-1, 1]) k.box("lamp", 1.4, 1.4, 1, [s * (w / 2 + 1.3), y * (h / 2 + 1.3), 1.6]);
    }
    k.box("orange", w * 0.9, 0.9, 0.5, [0, h / 2 + 1.4, 1.4]);
  });
}

/** One of the three houses of a level, tip towards +x. */
function module(k: Kit<Mat>, r: number, last: boolean, seed: number): void {
  const o = house(r);
  const cx = 0.72 * r;
  const h = 26 + r * 0.075;
  const eave = ring(o, cx, 1, h * 0.42);
  const at = (f: number, y: number, to = cx) => ring(o, cx, f, y, to);

  // Roof: flat pyramid under a small tower
  k.loft("shell", [eave, at(1, h * 0.5), at(0.3, h * 0.98), at(0.22, h * 1.02)]);
  k.loft("armor", [at(0.23, h), at(0.23, h * 1.12), at(0.13, h * 1.22)]);
  ridges(k, at(0.3, h * 0.98), at(1, h * 0.5), 1.5);
  k.rod("steel", [cx, h * 1.2, 0], [cx, h * 1.2 + r * 0.09, 0], 0.7);
  k.box("red", 2, 2, 2, [cx, h * 1.2 + r * 0.09, 0]);
  // Skylights and machinery on the roof
  for (const s of [1, -1]) {
    k.within([cx + r * 0.07, h * 0.84, s * r * 0.045], [s * 0.2, s * 0.5, -0.18], () => k.box("dark", r * 0.075, 2, r * 0.035, [0, 0, 0], [0, 0, 0], 0.4));
    k.within([cx - r * 0.06, h * 0.78, s * r * 0.1], [s * 0.2, 0, 0.1], () => k.box("armor", r * 0.05, 5, r * 0.05, [0, 0, 0], [0, 0, 0], 0.5));
  }
  // Eaves, walls that lean in, and the lower rim
  k.loft("armor", [at(0.99, h * 0.44), at(1.015, h * 0.38), at(0.93, h * 0.28)]);
  if (last) {
    // The lowest level runs out into three long points, with rooms in three bands.
    const spike = (t: number): V3[] => at(0.86 * (1 - t) + 0.012, h * 0.3 - t * (h * 0.3 + 336), cx - 0.09 * r * t);
    const T = [0, 0.05, 0.22, 0.27, 0.4, 0.45, 0.6, 0.64, 0.76, 1];
    k.loft("shell", T.map(spike));
    for (const [a, b, decks] of [[0.05, 0.22, 7], [0.4 - 0.13, 0.4, 5], [0.45 + 0.02, 0.6, 5]] as const) windows(k, spike(b), spike(a), decks, seed + decks);
    for (const t of [0.035, 0.245, 0.425, 0.62, 0.77]) k.loft("armor", [t - 0.012, t, t + 0.012].map((u, i) => ring(o, cx, (0.86 * (1 - u) + 0.012) * (i === 1 ? 1.07 : 1.01), h * 0.3 - u * (h * 0.3 + 336), cx - 0.09 * r * u)));
    const end = spike(1)[0];
    k.rod("steel", [cx - 0.09 * r, end[1] + 6, 0], [cx - 0.09 * r, end[1] - 26, 0], 0.8);
    k.box("red", 2, 2, 2, [cx - 0.09 * r, end[1] - 26, 0]);
  } else {
    const [low, high] = [at(0.88, -h * 0.34), at(0.9, h * 0.3)];
    k.loft("shell", [at(0.9, h * 0.34), low]);
    windows(k, low, high, Math.floor((h * 0.6) / 5), seed);
    k.loft("armor", [at(0.88, -h * 0.32), at(0.97, -h * 0.42), at(0.97, -h * 0.5), at(0.8, -h * 0.56)]);
    // Underside with the great gate, the dark field of the sketch
    gate(k, [cx + r * 0.02, -h * 0.57, 0], [0, 0, 1], [0, -1, 0], r * 0.2, r * 0.15);
    for (const s of [1, -1]) {
      const [a, b] = [o[1], o[2]];
      const dir: V3 = [b[0] - a[0], 0, s * (b[1] - a[1])];
      const m: V3 = [cx + ((a[0] + b[0]) / 2 - cx) * 0.89, -h * 0.02, (s * (a[1] + b[1]) * 0.89) / 2];
      const n = new THREE.Vector3(dir[0], 0, dir[2]).cross(new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(s < 0 ? 1 : -1);
      if (n.x < 0) n.negate();
      gate(k, [m[0] + n.x * 1.4, m[1], m[2] + n.z * 1.4], dir, [n.x, 0, n.z], r * 0.12, h * 0.4);
      k.rod("steel", [cx - r * 0.06, -h * 0.56, s * r * 0.14], [cx - r * 0.06, -h * 0.56 - 9, s * r * 0.14], 2.6, 10);
      k.lathe("foil", [[0, -8], [6, -9], [8, -13], [6, -17], [0, -18]], [cx - r * 0.06, -h * 0.56, s * r * 0.14], [0, 0, 0], 20);
    }
  }
  const tip = at(1.02, h * 0.41)[0];
  k.box("lamp", 2.4, 2.4, 2.4, tip);

  // Clamp to the ring: the connector drawn beside the plan
  k.loft("armor", [[-1, 0.545], [0, 0.6], [1, 0.66]].map(([, f], i) => {
    const [w, d] = [[r * 0.05, h * 0.2], [r * 0.035, h * 0.15], [r * 0.06, h * 0.25]][i];
    return [[f * r, -d, -w], [f * r, -d, w], [f * r, d, w], [f * r, d, -w]] as V3[];
  }));
  for (const s of [1, -1]) {
    k.within([0, 0, 0], [0, s * 0.32, 0], () => {
      k.box("gun", r * 0.1, h * 0.2, r * 0.03, [r * 0.58, 0, 0], [0, 0, 0], 1);
      k.box("orange", r * 0.02, h * 0.21, r * 0.032, [r * 0.565, 0, 0], [0, 0, 0], 0.4);
    });
  }
}

/** One wheel with its three houses around its own middle. */
function level(m: Materials, r: number, last: boolean, seed: number): THREE.Group {
  const k = new Kit<Mat>(true);
  const t = 5 + r * 0.017;
  const R = 0.52 * r;
  // Ring with windows, three spokes with lifts, hub
  k.lathe("shell", [[R - t, -t * 0.7], [R + t * 0.6, -t], [R + t, -t * 0.6], [R + t, t * 0.6], [R + t * 0.6, t], [R - t, t * 0.7], [R - t, -t * 0.7]], [0, 0, 0], [0, 0, 0], 96);
  for (const y of [-0.62, 0.62]) k.torus("armor", R + t, t * 0.14, [0, y * t, 0], FLAT, 6, 96);
  const n = Math.floor((TAU * R) / 8);
  for (let i = 0; i < n; i++) {
    const a = (i * TAU) / n;
    if ((i * 7) % 10 < 3) continue;
    for (const f of [1, -1]) k.within([0, 0, 0], [0, a, 0], () => k.pane("window", 4, 1.6, [R + f * (t + 0.25), f > 0 ? 0 : t * 0.1, 0], [0, (f * Math.PI) / 2, 0]));
  }
  k.lathe("armor", [[MAST + 3, -16], [MAST + 14, -13], [MAST + 16, -8], [MAST + 16, 8], [MAST + 14, 13], [MAST + 3, 16]], [0, 0, 0], [0, 0, 0], 40);
  for (const y of [-14, 14]) k.torus("gold", MAST + 9, 1.3, [0, y, 0], FLAT, 8, 48);
  for (let i = 0; i < 3; i++) {
    k.within([0, 0, 0], [0, (i * TAU) / 3, 0], () => {
      const s = r * 0.017 + 1.4;
      k.tube("hull", s, s, R - MAST - 12, [(R + MAST + 12) / 2, 0, 0], [0, 0, Math.PI / 2], 20);
      for (const z of [-1, 1]) {
        k.rod("steel", [MAST + 12, 8, z * s * 1.2], [R - t, 2, z * s * 3.4], 1, 8);
        k.rod("steel", [MAST + 12, -8, z * s * 1.2], [R - t, -2, z * s * 3.4], 1, 8);
      }
      for (let x = MAST + 24; x < R - 12; x += 16) k.torus("dark", s * 1.05, 0.7, [x, 0, 0], [0, Math.PI / 2, 0], 6, 20);
      module(k, r, last, seed + i);
    });
  }
  return k.build(m, true, FINE.carillon);
}

/** Point on the frustum given by two rings (radius, height), `t` from the first to the second. */
type Band = readonly [number, number, number, number];

/** Decks of windows around a cone; `skip` in ten are dark. */
function around(k: Kit<Mat>, [r0, y0, r1, y1]: Band, decks: number, w: number, h: number, gap: number, skip = 3): void {
  const tilt = Math.atan2(r1 - r0, y1 - y0);
  for (let d = 0; d < decks; d++) {
    const t = (d + 0.5) / decks;
    const r = r0 + (r1 - r0) * t;
    const n = Math.floor((TAU * r) / (w + gap));
    for (let i = 0; i < n; i++) {
      if ((i * 37 + d * 61) % 10 < skip) continue;
      k.within([0, y0 + (y1 - y0) * t, 0], [0, (i * TAU) / n, 0], () => k.pane("window", w, h, [0, 0, r + 0.35], [tilt, 0, 0]));
    }
  }
}

function core(k: Kit<Mat>): void {
  // Mast with lifts and lines, bearings at the levels
  k.tube("hull", MAST, MAST, 960, [0, -45, 0], [0, 0, 0], 32);
  for (let i = 0; i < 6; i++) {
    k.within([0, 0, 0], [0, (i * TAU) / 6, 0], () => {
      k.tube(i % 2 ? "dark" : "foil", 2.6, 2.6, 950, [0, -45, MAST + 0.6], [0, 0, 0], 10);
    });
  }
  for (let y = -470; y < 420; y += 31) k.torus("armor", MAST + 2.4, 1.6, [0, y, 0], FLAT, 8, 32);
  for (const { y } of CARILLON_LEVELS) for (const s of [1, -1]) k.lathe("gun", [[MAST, y + s * 28], [MAST + 7, y + s * 25], [MAST + 9, y + s * 17], [MAST, y + s * 17]], [0, 0, 0], [0, 0, 0], 32);
  // Radiators along the mast: edge on to each other's gap
  for (const [y0, y1, w] of [[208, 292, 58], [64, 140, 48], [-68, -4, 38], [-480, -190, 34]] as const) {
    for (let i = 0; i < 4; i++) {
      k.within([0, 0, 0], [0, (i * TAU) / 4 + TAU / 8, 0], () => {
        const parts = Math.max(2, Math.round((y1 - y0) / 34));
        for (let j = 0; j < parts; j++) {
          const h = (y1 - y0) / parts;
          k.box("radiator", w, h - 2.5, 0.9, [MAST + 5 + w / 2, y0 + (j + 0.5) * h, 0]);
          k.rod("steel", [MAST, y0 + (j + 0.5) * h, 0], [MAST + 5 + w, y0 + (j + 0.5) * h, 0], 0.8, 8);
        }
        k.rod("dark", [MAST + 5 + w, y0, 0], [MAST + 5 + w, y1, 0], 0.7, 8);
      });
    }
  }

  // Head: bowl in three bands, great panes in the middle one
  k.lathe("shell", [[MAST, 419], [36, 422], [40, 427], [50, 460], [50.6, 462]], [0, 0, 0], [0, 0, 0], 48);
  k.lathe("glass", [[49.6, 462], [61.4, 501]], [0, 0, 0], [0, 0, 0], 48);
  around(k, [50, 464, 60.6, 499.5], 3, 4.2, 5.4, 2.6, 4);
  for (let i = 0; i < 24; i++) k.within([0, 0, 0], [0, (i * TAU) / 24, 0], () => k.rod("armor", [0, 461, 50.6], [0, 502, 62.8], 1.1, 8));
  for (const [y, r] of [[461, 51], [474.5, 54.8], [488, 58.8], [502, 63]]) k.torus("armor", r, 1.4, [0, y, 0], FLAT, 8, 64);
  k.lathe("shell", [[62.4, 502], [71, 531], [71, 533]], [0, 0, 0], [0, 0, 0], 48);
  around(k, [41, 430, 49.6, 458], 5, 2.6, 1.3, 3.2);
  around(k, [64, 506, 70.6, 529], 4, 2.6, 1.3, 3.2);
  // Rim and deck with the round hatch
  k.lathe("armor", [[70, 531], [76, 533], [78.5, 537], [78.5, 543], [75, 547], [68, 547], [68, 543], [0, 543]], [0, 0, 0], [0, 0, 0], 64);
  for (let i = 0; i < 16; i++) k.within([0, 0, 0], [0, (i * TAU) / 16, 0], () => k.box(i % 4 ? "dark" : "lamp", i % 4 ? 9 : 2, 2.4, 1, [0, 540, 78.4], [0, 0, 0], 0.3));
  // Closed cone with rows of windows between its ribs
  const cone = (t: number): P2 => [63 - 38 * t - 6 * Math.sin(Math.PI * t), 545 + 92 * t];
  k.lathe("shell", Array.from({ length: 9 }, (_, i) => cone(i / 8)), [0, 0, 0], [0, 0, 0], 48);
  for (let i = 0; i < 8; i++) {
    const [a, b] = [cone(i / 8), cone((i + 1) / 8)];
    if (i !== 3) around(k, [a[0], a[1], b[0], b[1]], 2, 2.4, 1.4, 3, i === 2 || i === 5 ? 0 : 5);
  }
  for (let i = 0; i < 12; i++) k.within([0, 0, 0], [0, (i * TAU) / 12, 0], () => k.pipe("armor", Array.from({ length: 5 }, (_, j) => [0, cone(j / 4)[1], cone(j / 4)[0] + 0.6] as V3), 1.3, 8));
  k.torus("gold", cone(0.43)[0] + 1, 1.5, [0, cone(0.43)[1], 0], FLAT, 8, 64);
  k.lathe("armor", [[25, 635], [28, 637], [28, 641], [23, 645], [0, 645]], [0, 0, 0], [0, 0, 0], 40);
  // Masts and dishes
  for (const [x, z, y, r] of [[0, 0, 706, 1.6], [6, 3, 694, 1], [-8, 4, 688, 1], [3, -9, 680, 0.8], [-14, -8, 672, 0.7]]) {
    k.rod("steel", [x, 640, z], [x, y, z], r, 8);
    k.box("red", 2, 2, 2, [x, y, z]);
  }
  for (let y = 655; y < 700; y += 9) k.rod("steel", [-6 + (y - 655) * 0.08, y, 0], [6 - (y - 655) * 0.08, y, 0], 0.5);
  for (const [a, y, r, tilt] of [[0.4, 652, 15, 1.35], [2.5, 648, 11, 1.1], [4.4, 655, 9, 1.5]]) {
    k.within([0, 0, 0], [0, a, 0], () => {
      k.rod("steel", [16, 640, 0], [27, y, 0], 1.1, 8);
      k.within([27, y, 0], [0, 0, -tilt], () => {
        k.lathe("hull", Array.from({ length: 9 }, (_, i) => [0.02 + (r * i) / 8, 2 + (r * i * i) / 64 * 0.32] as const), [0, 0, 0], [0, 0, 0], 40);
        k.lathe("dark", Array.from({ length: 9 }, (_, i) => [0.02 + (r * (8 - i)) / 8, 1.4 + (r * (8 - i) ** 2) / 64 * 0.32] as const), [0, 0, 0], [0, 0, 0], 40);
        k.rod("steel", [0, 0, 0], [0, r * 0.75, 0], 0.4);
      });
    });
  }
  for (let i = 0; i < 4; i++) k.within([0, 0, 0], [0, (i * TAU) / 4 + 0.4, 0], () => pointDefence(k, [72, 547, 0], [0.2, 1, 0], 4));
}

/** The foot that does not turn: rooms, eight arms with ports, a bay for boats underneath. */
function harbour(k: Kit<Mat>): void {
  k.lathe("shell", [[MAST, -496], [24, -500], [26, -506], [50, -551], [52, -553]], [0, 0, 0], [0, 0, 0], 48);
  around(k, [27.6, -509, 49, -549], 6, 2.8, 1.4, 3.4);
  k.torus("gold", 53, 1.8, [0, -554, 0], FLAT, 8, 64);
  k.lathe("glass", [[53, -556], [64, -576]], [0, 0, 0], [0, 0, 0], 48);
  around(k, [53.6, -557, 63.4, -575], 2, 4.2, 4.6, 2.6, 4);
  for (let i = 0; i < 24; i++) k.within([0, 0, 0], [0, (i * TAU) / 24, 0], () => k.rod("armor", [0, -555, 53.6], [0, -577, 65.4], 1.1, 8));
  k.lathe("armor", [[62, -576], [78, -579], [84, -586], [84, -626], [78, -633], [62, -633]], [0, 0, 0], [0, 0, 0], 64);
  k.lathe("shell", [[70, -632], [92, -646], [96, -652], [96, -660], [90, -666], [72, -666], [60, -646]], [0, 0, 0], [0, 0, 0], 64);
  around(k, [73, -634.6, 90, -645.4], 2, 2.8, 1.4, 3.4);
  // Bay for boats, open towards Earth
  k.lathe("bay", [[60, -647], [0, -647]], [0, 0, 0], [0, 0, 0], 48);
  for (let i = 0; i < 6; i++) {
    k.within([0, 0, 0], [0, (i * TAU) / 6, 0], () => {
      k.box("gun", 5, 16, 5, [58, -656, 0], [0, 0, 0], 0.6);
      k.box("dark", 52, 2.4, 2.4, [31, -649, 0]);
      k.box("lamp", 3, 1.4, 3, [74, -666.6, 0]);
    });
  }
  k.torus("orange", 72, 1.4, [0, -666.4, 0], FLAT, 6, 64);

  const { r, y, n } = CARILLON_PORTS;
  for (let i = 0; i < n; i++) {
    k.within([0, y, 0], [0, (i * TAU) / n, 0], () => {
      // Lattice arm with a covered way, and the port at its end
      k.box("gun", 8, 28, 30, [85, 0, 0], [0, 0, 0], 1.5);
      k.within([0, 0, 0], [0, 0, -Math.PI / 2], () => k.truss("steel", 88, r - 12, 8.5, 0.9));
      k.tube("hull", 4.4, 4.4, r - 98, [(r + 82) / 2 - 4, 0, 0], [0, 0, Math.PI / 2], 24);
      for (let x = 96; x < r - 14; x += 13) {
        k.torus("dark", 4.6, 0.6, [x, 0, 0], [0, Math.PI / 2, 0], 6, 24);
        for (const s of [1, -1]) k.box("window", 4, 1.2, 0.4, [x + 6.5, 0.4, s * 4.3]);
      }
      k.box("armor", 13, 22, 22, [r - 11, 0, 0], [0, 0, 0], 2);
      k.lathe("steel", [[7, 0], [7, 4], [5, 4.6], [3, 4.6], [2.6, 3.6], [0, 3.6]], [r - 4.6, 0, 0], [0, 0, -Math.PI / 2], 32);
      k.torus("orange", 7.6, 0.8, [r - 4, 0, 0], [0, Math.PI / 2, 0], 8, 40);
      for (const [dy, dz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        k.rod("gun", [r - 8, dy * 9, dz * 9], [r + 3, dy * 10.5, dz * 10.5], 1, 8);
        k.box(dy > 0 ? "lamp" : "red", 1.5, 1.5, 1.5, [r + 3.4, dy * 10.5, dz * 10.5]);
      }
      // Fuel tanks under every arm, floodlights above
      for (const s of [1, -1]) k.lathe("foil", [[0, -17], [4, -16], [5.4, -12], [5.4, 12], [4, 16], [0, 17]], [118, -13, s * 7], [0, 0, Math.PI / 2], 20);
      k.rod("steel", [r - 14, 8, 0], [r - 14, 24, 0], 0.8, 8);
      k.box("lamp", 1.2, 2.4, 7, [r - 13, 24, 0]);
    });
  }
}

export interface Carillon {
  group: THREE.Group;
  /** The turning levels from top to bottom. */
  levels: THREE.Group[];
}

export function buildCarillon(m: Materials): Carillon {
  const group = new THREE.Group();
  // Apart, so that whatever is out of the picture or of the shadow's reach costs nothing.
  for (const part of [core, harbour]) {
    const k = new Kit<Mat>(true);
    part(k);
    group.add(chunk(k.build(m, true, FINE.carillon)));
  }
  const levels = CARILLON_LEVELS.map(({ y, r }, i) => {
    const g = level(m, r, i === CARILLON_LEVELS.length - 1, i * 3);
    g.position.y = y;
    g.rotation.y = i * 0.55 + 0.35;
    g.userData.turns = true;
    group.add(g);
    return g;
  });
  for (const a of [0, 1, 2]) {
    const label = sign("CARILLON", "#232a33", 9.5);
    const turn = new THREE.Group();
    turn.rotation.y = (a * TAU) / 3 + 0.4;
    label.position.set(0, -656, 96.3);
    turn.add(label);
    group.add(turn);
  }
  return { group, levels };
}
