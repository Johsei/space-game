// The cabin around the pilot's seat (AP-16): window frames, dashboard, seat and clutter, built
// from parts at real size in metres. The eye sits at (0, 1.2, 0) and looks along -z. A proposal
// for the look, not a decided design.
import { dot, float, Fn, normalize, normalView, positionViewDirection, smoothstep, texture, uv, vec3 } from "three/tsl";
import * as THREE from "three/webgpu";

import { Kit, type V3 } from "./kit";
import { LightLine } from "./lines";
import { leather, paintwork, plating, random, type Surface } from "./textures";
import { ADDED, KEEP_NORMALS } from "./normals";

export type CabinMat =
  | "panel" | "pale" | "black" | "steel" | "orange" | "leather" | "cyan" | "amber" | "green" | "white" | "red" | "strip";

export const EYE = new THREE.Vector3(0, 1.2, 0);
/** Lean of the dashboard's displays, from the horizontal. */
const LEAN = Math.atan2(0.265, 0.2);
/** Where on the slope the displays sit: distance from the axis and height of their middle. */
const SLOPE = { r: 0.93, y: 0.737 };
export const HOLO_AT = new THREE.Vector3(0, 0.93, -1.42);
/** `out` is how far they stand out: the dashboard is curved, the displays are flat. */
export const DISPLAY = {
  main: { angle: 0, w: 0.5, h: 0.333, out: 0.047 }, ship: { angle: 41, w: 0.4, h: 0.327, out: 0.032 }, scope: { angle: -41, w: 0.4, h: 0.327, out: 0.032 },
};
/** Angles are counted to the left, in degrees. */
export const SWITCH_ANGLES = [13.8, 8.6, 3.4, -1.8, -7];
const LEVER_ANGLE = -15.2;

const RAD = Math.PI / 180;

/** A point at `angle` degrees to the left of straight ahead. */
export function around(angle: number, r: number, y: number): THREE.Vector3 {
  return new THREE.Vector3(-r * Math.sin(angle * RAD), y, -r * Math.cos(angle * RAD));
}

type Surfaces = Record<"plates" | "smooth" | "hide", Surface> & { dispose: () => void };

/** What everything on board is painted with; several ships can share it. */
export function cabinSurfaces(size: number): Surfaces {
  const plates = plating(29, size);
  const smooth = paintwork(7, 512);
  const hide = leather(11, 256);
  for (const [s, times] of [[plates, 5], [smooth, 8], [hide, 56]] as const) for (const t of Object.values(s)) t.repeat.set(times, times);
  return { plates, smooth, hide, dispose: () => [plates, smooth, hide].forEach((s) => Object.values(s).forEach((t) => t.dispose())) };
}

/** `tint`: other colours for paint and light strips, for another ship. */
export function buildCabinMaterials(size: number, tint: Partial<Record<CabinMat, string>> = {}, shared?: Surfaces): { materials: Record<CabinMat, THREE.MeshStandardMaterial>; dispose: () => void } {
  const surfaces = shared ?? cabinSurfaces(size);
  const { plates, smooth, hide } = surfaces;
  const coat = (s: Surface, color: string, normal: number, roughness = 1) => new THREE.MeshStandardMaterial({
    color, map: s.map, normalMap: s.normalMap, normalScale: new THREE.Vector2(normal, normal), roughnessMap: s.orm, aoMap: s.orm,
    roughness, metalness: 0.15,
  });
  const glow = (color: string, power: number) =>
    new THREE.MeshStandardMaterial({ color: "#05080a", emissive: color, emissiveIntensity: power, roughness: 0.4 });
  const materials: Record<CabinMat, THREE.MeshStandardMaterial> = {
    panel: coat(plates, "#4a525d", 0.7),
    pale: coat(smooth, "#b3b6ba", 0.5),
    // Grained plastic
    black: coat(hide, "#1f2227", 0.3, 0.95),
    steel: new THREE.MeshStandardMaterial({ color: "#9aa0a9", roughness: 0.36, metalness: 0.9 }),
    orange: coat(smooth, "#c9571f", 0.4, 0.8),
    leather: coat(hide, "#5b3a27", 0.8),
    cyan: glow("#46c6ff", 2.2),
    amber: glow("#ffa63d", 2.2),
    green: glow("#5dff9d", 1.8),
    white: glow("#fff1da", 3.2),
    red: glow("#ff3a26", 2),
    strip: new LightLine("#3fb6ff", 1.5) as unknown as THREE.MeshStandardMaterial,
  };
  for (const [name, color] of Object.entries(tint) as [CabinMat, string][]) {
    const m = materials[name];
    (m.emissiveIntensity > 1 ? m.emissive : m.color).set(color);
  }
  for (const m of Object.values(materials)) {
    m.side = THREE.DoubleSide;
    m.shadowSide = THREE.DoubleSide;
  }
  return {
    materials,
    dispose: () => {
      if (!shared) surfaces.dispose();
      for (const m of Object.values(materials)) m.dispose();
    },
  };
}

/** Part of a body of revolution around the seat, from `a0` to `a1` degrees to the left. */
function sweep(k: Kit<CabinMat>, mat: CabinMat, profile: readonly (readonly [number, number])[], a0: number, a1: number, seg = 40): void {
  const pts = profile.map(([r, y]) => new THREE.Vector2(r, y));
  const g = new THREE.LatheGeometry(pts, seg, Math.PI + a0 * RAD, (a1 - a0) * RAD);
  const uvs = g.getAttribute("uv");
  const length = pts.reduce((s, p, i) => (i ? s + p.distanceTo(pts[i - 1]) : 0), 0);
  const wide = Math.max(...pts.map((p) => p.x)) * (a1 - a0) * RAD;
  for (let i = 0; i < uvs.count; i++) uvs.setXY(i, (uvs.getX(i) * wide) / 8, (uvs.getY(i) * length) / 8);
  k.add(mat, g);
}

/** Glass: clear, only at a flat angle it shows a little of the light inside. */
export function glassMaterial(): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({ ...ADDED, side: THREE.DoubleSide, mrtNode: KEEP_NORMALS });
  const smear = plating(3, 256).orm;
  mat.colorNode = Fn(() => {
    const flat = float(1).sub(dot(normalize(normalView), positionViewDirection).abs());
    return vec3(0.12, 0.2, 0.26).mul(flat.pow(3).mul(0.35).add(0.012)).mul(texture(smear, uv().mul(3)).g.mul(0.8).add(0.5));
  })();
  return mat;
}

/** Lines of the window: distance from the axis and height, from the sill to the ceiling. */
const PANE = [[2.0, 0.93], [1.93, 1.45], [1.72, 1.95], [1.25, 2.4], [0.7, 2.62]] as const;
const STRUTS = [82, 50, 18, -18, -50, -82];

export interface Cabin {
  group: THREE.Group;
  glass: THREE.Mesh;
  /** Knobs of the standing orders, turning about their own y. */
  knobs: THREE.Object3D[];
  /** Lever to cast off; `pull` 0..1 moves it forward. */
  lever: { grip: THREE.Object3D; pull: (x: number) => void; lamp: THREE.MeshStandardMaterial };
}

/** Seat and back of a chair in padded segments, 0.5 m wide; `at` on the floor under the middle of the
 *  seat, looks along -z, the back reaches up to `top`. */
export function upholstery(k: Kit<CabinMat>, at: V3, top: number): void {
  k.within(at, [0, 0, 0], () => {
    k.box("black", 0.52, 0.05, 0.5, [0, 0.4, -0.02], [0.05, 0, 0], 0.02);
    for (const [z, d] of [[-0.18, 0.17], [-0.01, 0.17], [0.15, 0.15]]) k.box("leather", 0.43, 0.09, d, [0, 0.455 + (z < -0.1 ? 0.008 : 0), z], [0.05, 0, 0], 0.036);
    for (const s of [1, -1]) k.box("leather", 0.05, 0.11, 0.46, [s * 0.235, 0.465, -0.01], [0.05, 0, 0], 0.024);
    k.within([0, 0.5, 0.215], [-0.12, 0, 0], () => {
      const high = (top - 0.5) / Math.cos(0.12);
      const n = Math.round(high / 0.115);
      k.box("black", 0.5, high, 0.045, [0, high / 2, 0.065], [0, 0, 0], 0.02);
      for (let i = 0; i < n; i++) k.box("leather", 0.38, high / n + 0.004, 0.09, [0, ((i + 0.5) * high) / n, 0.02], [0, 0, 0], 0.036);
      for (const s of [1, -1]) k.box("leather", 0.065, high * 0.9, 0.12, [s * 0.215, high * 0.46, 0.005], [0, s * -0.35, 0], 0.03);
    });
  });
}

/** `way`: an opening in the floor behind the seat, up to the aft wall at `to`, on which one stands under thrust. */
export function buildCabin(m: Record<CabinMat, THREE.MeshStandardMaterial>, way?: { from: number; to: number; half: number }): Cabin {
  const k = new Kit<CabinMat>();
  const rnd = random(77);

  // Shell: below the window, behind it, floor and ceiling
  sweep(k, "panel", [[2.02, 0], [2.02, 0.95]], -84, 84);
  sweep(k, "pale", [[2.05, 0], [2.05, 0.9], [2.0, 1.0], [1.95, 1.9], [1.3, 2.5], [0.7, 2.64]], 82, 278, 60);
  const floor = new THREE.Shape().absarc(0, 0, 2.1, 0, 2 * Math.PI);
  if (way) {
    const { from, to, half } = way;
    floor.holes.push(new THREE.Path([[-half, -from], [half, -from], [half, -to], [-half, -to]].map(([x, y]) => new THREE.Vector2(x, y))));
  }
  k.add("black", new THREE.ShapeGeometry(floor, 24), [0, 0, 0], [-Math.PI / 2, 0, 0]);
  k.add("panel", new THREE.CircleGeometry(0.75, 32), [0, 2.63, 0], [Math.PI / 2, 0, 0]);

  // Window frame: struts with a gasket and bolts, sill and head
  for (const a of STRUTS) {
    for (let i = 0; i + 1 < PANE.length; i++) {
      const p = around(a, PANE[i][0], PANE[i][1]);
      const q = around(a, PANE[i + 1][0], PANE[i + 1][1]);
      k.rod("panel", p.toArray(), q.toArray(), 0.036, 10);
      const inward = (v: THREE.Vector3) => v.clone().add(new THREE.Vector3(-v.x, 1.4 - v.y, -v.z).normalize().multiplyScalar(0.026));
      k.rod("black", inward(p).toArray(), inward(q).toArray(), 0.022, 8);
      // A line of light along the frame, on the side away from the pilot's straight view
      const beside = (v: THREE.Vector3) => inward(v).add(around(a + 90 * Math.sign(a), 0.03, 0));
      if (Math.abs(a) < 60) k.rod("strip", beside(p).toArray(), beside(q).toArray(), 0.0028, 6);
      for (let b = 1; b < 5; b++) {
        const at = p.clone().lerp(q, b / 5);
        const inn = new THREE.Vector3(-at.x, 1.3 - at.y, -at.z).normalize();
        k.add("steel", new THREE.SphereGeometry(0.008, 8, 6), at.addScaledVector(inn, 0.046).toArray());
      }
    }
  }
  const beam = (r: number, y: number, thick: number, a0: number, a1: number) =>
    sweep(k, "panel", [[r - thick, y - thick], [r - thick, y + thick], [r + thick, y + thick], [r + thick, y - thick], [r - thick, y - thick]], a0, a1);
  beam(1.98, 0.93, 0.045, -84, 84);
  beam(1.72, 1.95, 0.026, 18, 82);
  beam(1.72, 1.95, 0.026, -82, -18);
  beam(0.72, 2.6, 0.05, -84, 84);
  // Handrails along the outer struts
  for (const s of [1, -1]) {
    const rail = [1.2, 1.5, 1.8].map((y, i) => around(66 * s, 1.8 - 0.06 * i, y));
    k.add("orange", new THREE.TubeGeometry(new THREE.CatmullRomCurve3([around(66 * s, 1.93, 1.12), ...rail, around(66 * s, 1.72, 1.92)]), 24, 0.014, 8));
  }

  // Dashboard: edge towards the pilot, shelf, slope with the displays, hood, deck
  sweep(k, "black", [[0.57, 0.34], [0.56, 0.44], [0.58, 0.51], [0.62, 0.538], [0.645, 0.54]], -80, 80, 60);
  sweep(k, "panel", [[0.645, 0.54], [0.815, 0.575]], -80, 80, 60);
  sweep(k, "panel", [[0.815, 0.575], [1.05, 0.887]], -80, 80, 60);
  sweep(k, "black", [[1.05, 0.887], [1.005, 0.902], [1.0, 0.918], [1.02, 0.934], [1.12, 0.955], [1.24, 0.95], [1.27, 0.92]], -80, 80, 60);
  sweep(k, "panel", [[1.27, 0.92], [2.0, 0.93]], -84, 84, 60);
  sweep(k, "cyan", [[0.5575, 0.449], [0.5585, 0.456]], -80, 80, 60);
  sweep(k, "black", [[0.57, 0.34], [0.95, 0.3], [1.0, 0]], -80, 80, 40);
  for (const s of [1, -1]) k.add("panel", new THREE.BoxGeometry(0.75, 0.6, 0.02), around(80 * s, 0.93, 0.62).toArray(), [0, 80 * s * RAD + Math.PI / 2, 0]);

  /** Something mounted on the slope: x across, y up the slope, z out of it. */
  const onSlope = (angle: number, up: number, build: () => void) => {
    const at = around(angle, SLOPE.r + up * Math.cos(LEAN), SLOPE.y + up * Math.sin(LEAN));
    k.within([0, 0, 0], [0, angle * RAD, 0], () => {
      k.within([0, at.y, -(SLOPE.r + up * Math.cos(LEAN))], [LEAN - Math.PI / 2, 0, 0], build);
    });
  };
  for (const d of Object.values(DISPLAY)) {
    onSlope(d.angle, 0, () => k.within([0, 0, d.out - 0.012], [0, 0, 0], () => {
      k.box("black", d.w + 0.03, d.h + 0.03, 0.07, [0, 0, -0.026], [0, 0, 0], 0.01);
      k.box("cyan", d.w + 0.04, 0.003, 0.003, [0, -d.h / 2 - 0.02, 0.014]);
      k.box("black", d.w + 0.036, 0.018, 0.03, [0, d.h / 2 + 0.009, 0.012], [0, 0, 0], 0.006);
      k.box("black", d.w + 0.036, 0.018, 0.03, [0, -d.h / 2 - 0.009, 0.012], [0, 0, 0], 0.006);
      for (const s of [1, -1]) {
        k.box("black", 0.018, d.h, 0.03, [s * (d.w / 2 + 0.009), 0, 0.012], [0, 0, 0], 0.006);
        for (const t of [1, -1]) k.add("steel", new THREE.CylinderGeometry(0.005, 0.005, 0.004, 6), [s * (d.w / 2 + 0.009), t * (d.h / 2 + 0.009), 0.029], [Math.PI / 2, 0, 0]);
      }
    }));
  }
  // Between and beside the displays: buttons, small lamps, dials
  const lampMats: CabinMat[] = ["cyan", "cyan", "green", "amber", "white"];
  for (const angle of [22.2, -22.2, 59, 66, 73, -59, -66, -73]) {
    onSlope(angle, 0, () => {
      k.box("black", 0.09, 0.32, 0.01, [0, 0, 0.004], [0, 0, 0], 0.004);
      for (let row = 0; row < 7; row++) {
        const y = 0.132 - row * 0.044;
        const kind = rnd();
        if (kind < 0.3) {
          k.add("steel", new THREE.CylinderGeometry(0.013, 0.015, 0.018, 20), [-0.018, y, 0.018], [Math.PI / 2, 0, 0]);
          k.box("white", 0.002, 0.01, 0.002, [-0.018, y + 0.006, 0.028]);
          k.add(lampMats[Math.floor(rnd() * 5)], new THREE.SphereGeometry(0.0042, 10, 8), [0.026, y, 0.01]);
        } else {
          for (let i = 0; i < 3; i++) {
            const lit = rnd() < 0.3;
            k.box(lit ? lampMats[Math.floor(rnd() * 5)] : "panel", 0.019, 0.014, 0.01, [(i - 1) * 0.026, y, 0.012], [0, 0, 0], 0.002);
          }
        }
      }
    });
  }
  // Sockets of the switches and the lever's slot on the shelf
  const onShelf = (angle: number, r: number, build: () => void) =>
    k.within([0, 0, 0], [0, angle * RAD, 0], () => k.within([0, 0.54 + (r - 0.645) * 0.206, -r], [0.2, 0, 0], build));
  for (const a of SWITCH_ANGLES) onShelf(a, 0.695, () => k.tube("black", 0.027, 0.025, 0.008, [0, 0.004, 0], [0, 0, 0], 28));
  onShelf(LEVER_ANGLE, 0.73, () => {
    k.box("black", 0.062, 0.012, 0.17, [0, 0.004, 0], [0, 0, 0], 0.005);
    k.box("orange", 0.006, 0.014, 0.17, [0.034, 0.005, 0]);
    k.box("orange", 0.006, 0.014, 0.17, [-0.034, 0.005, 0]);
  });

  // Projector of the hologram
  k.within(HOLO_AT.toArray(), [0, 0, 0], () => {
    k.lathe("black", [[0.215, -0.01], [0.225, 0.012], [0.205, 0.026], [0.17, 0.028], [0.155, 0.012], [0, 0.01]]);
    k.torus("cyan", 0.187, 0.0035, [0, 0.0285, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + 0.3;
      k.box("steel", 0.018, 0.02, 0.03, [0.212 * Math.sin(a), 0.016, 0.212 * Math.cos(a)], [0, a, 0], 0.004);
    }
  });
  // On the deck beside it: boxes, cables, a cup with a lid
  for (const [a, r, w, h, d] of [[34, 1.5, 0.3, 0.05, 0.2], [-36, 1.52, 0.26, 0.07, 0.22], [58, 1.6, 0.3, 0.09, 0.2], [-60, 1.58, 0.32, 0.06, 0.24]]) {
    k.within(around(a, r, 0.93 + h / 2).toArray(), [0, a * RAD, 0], () => {
      k.box("panel", w, h, d, [0, 0, 0], [0, 0, 0], 0.012);
      for (let i = 0; i < 4; i++) k.box("black", w * 0.8, 0.004, 0.008, [0, h / 2, -d / 3 + i * 0.03]);
      k.add("green", new THREE.SphereGeometry(0.004, 8, 6), [w * 0.4, h * 0.2, d / 2]);
    });
  }
  for (const s of [1, -1]) {
    for (let i = 0; i < 3; i++) {
      const pts = [around(12 * s, 1.55 + i * 0.03, 0.945), around(22 * s, 1.62 + i * 0.03, 0.955), around(33 * s, 1.66 + i * 0.02, 0.945), around(48 * s, 1.75, 0.945)];
      k.add(i === 1 ? "orange" : "black", new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 30, 0.008, 7));
    }
  }
  k.within(around(-26, 1.27, 0.955).toArray(), [0, 0.4, 0], () => {
    k.tube("orange", 0.031, 0.035, 0.085, [0, 0.043, 0], [0, 0, 0], 28);
    k.tube("black", 0.037, 0.035, 0.014, [0, 0.092, 0], [0, 0, 0], 28);
    k.add("orange", new THREE.TorusGeometry(0.022, 0.0055, 8, 20), [0.044, 0.045, 0]);
  });

  // Overhead: rows of switches between two light strips
  k.within([0, 2.42, -0.35], [0.42, 0, 0], () => {
    k.box("panel", 0.86, 0.09, 0.62, [0, 0.02, 0], [0, 0, 0], 0.025);
    for (const s of [1, -1]) k.box("white", 0.014, 0.012, 0.52, [s * 0.39, -0.03, 0], [0, 0, 0], 0.004);
    for (let row = 0; row < 6; row++) {
      for (let i = 0; i < 11; i++) {
        const x = (i - 5) * 0.062;
        const z = -0.24 + row * 0.095;
        if (rnd() < 0.2) continue;
        k.box("black", 0.044, 0.008, 0.06, [x, -0.027, z], [0, 0, 0], 0.003);
        k.rod("steel", [x, -0.028, z], [x, -0.052, z + (rnd() < 0.5 ? 0.012 : -0.012)], 0.0045, 7);
        if (rnd() < 0.45) k.box(lampMats[Math.floor(rnd() * 5)], 0.012, 0.004, 0.006, [x, -0.032, z + 0.022]);
      }
    }
  });

  // Walls at the sides and behind: padding, lockers, vents, a hatch
  for (const s of [1, -1]) {
    for (let i = 0; i < 4; i++) {
      const a = s * (98 + i * 21);
      for (const [y, h] of [[0.55, 0.62], [1.32, 0.66]]) {
        k.within(around(a, 1.93, y).toArray(), [0, a * RAD, 0], () => {
          k.box(i % 2 ? "pale" : "panel", 0.6, h, 0.06, [0, 0, 0], [0, 0, 0], 0.028);
          k.rod("steel", [-0.09, h * 0.33, 0.05], [0.09, h * 0.33, 0.05], 0.008);
          if (i === 1) for (let v = 0; v < 6; v++) k.box("black", 0.4, 0.012, 0.01, [0, -0.05 - v * 0.03, 0.03]);
          if (rnd() < 0.6) k.box("amber", 0.03, 0.006, 0.004, [0.2, h * 0.4, 0.031]);
        });
      }
    }
  }
  k.within([0, 1.15, 1.9], [0, Math.PI, 0], () => {
    k.torus("steel", 0.52, 0.04, [0, 0, 0.02], [0, 0, 0]);
    k.add("orange", new THREE.CircleGeometry(0.5, 40), [0, 0, 0.02]);
    k.torus("black", 0.16, 0.016, [0, 0, 0.07], [0, 0, 0]);
  });

  // The seat: arm rests and the edge of the cushion
  for (const s of [1, -1]) {
    k.box("leather", 0.085, 0.05, 0.4, [s * 0.33, 0.66, -0.12], [0, 0, 0], 0.02);
    k.box("black", 0.05, 0.4, 0.06, [s * 0.34, 0.44, 0], [0, 0, 0], 0.012);
    k.box("panel", 0.075, 0.018, 0.1, [s * 0.33, 0.69, -0.26], [0, 0, 0], 0.008);
    for (let i = 0; i < 3; i++) k.box(i === 1 ? "cyan" : "steel", 0.014, 0.007, 0.014, [s * 0.33 + (i - 1) * 0.021, 0.701, -0.27], [0, 0, 0], 0.003);
  }
  upholstery(k, [0, 0, 0.09], 1.36);

  const group = k.build(m);

  const glass = new THREE.Mesh(new THREE.LatheGeometry(PANE.map(([r, y]) => new THREE.Vector2(r, y)), 60, Math.PI - 82 * RAD, 164 * RAD), glassMaterial());
  glass.renderOrder = 5;

  // Moving parts
  const knobs = SWITCH_ANGLES.map((a) => {
    const kit = new Kit<CabinMat>();
    kit.tube("steel", 0.019, 0.0165, 0.024, [0, 0.018, 0], [0, 0, 0], 24);
    kit.box("white", 0.004, 0.003, 0.016, [0, 0.0315, -0.008]);
    const knob = new THREE.Group();
    knob.add(kit.build(m));
    const seat = new THREE.Group();
    seat.position.copy(around(a, 0.695, 0.5503));
    seat.rotation.set(0.2, a * RAD, 0, "YXZ");
    seat.add(knob);
    group.add(seat);
    return knob;
  });
  const arm = new Kit<CabinMat>();
  arm.rod("steel", [0, -0.02, 0], [0, 0.085, 0], 0.007, 10);
  arm.box("orange", 0.075, 0.03, 0.032, [0, 0.095, 0], [0, 0, 0], 0.013);
  const grip = new THREE.Group();
  grip.add(arm.build(m));
  const lamp = m.green.clone();
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.004, 0.005), lamp);
  led.position.set(0, 0.1115, 0);
  grip.add(led);
  const track = new THREE.Group();
  track.rotation.set(0.2, LEVER_ANGLE * RAD, 0, "YXZ");
  track.position.copy(around(LEVER_ANGLE, 0.73, 0.56));
  track.add(grip);
  group.add(track);
  const pull = (x: number) => {
    grip.position.z = 0.062 - 0.124 * x;
    grip.rotation.x = -(x - 0.5) * 0.5;
  };
  pull(0);
  return { group, glass, knobs, lever: { grip, pull, lamp } };
}

/** Where a display's picture goes: a plane facing the pilot. */
export function placeOnSlope(o: THREE.Object3D, angle: number, out: number): void {
  o.position.copy(around(angle, SLOPE.r, SLOPE.y));
  o.rotation.set(LEAN - Math.PI / 2, angle * RAD, 0, "YXZ");
  o.translateZ(out);
}

/** A little figure on a string: it floats when the ship coasts and is pulled aft under thrust. */
export function buildMascot(m: Record<CabinMat, THREE.MeshStandardMaterial>): THREE.Group {
  const k = new Kit<CabinMat>();
  k.add("pale", new THREE.SphereGeometry(0.027, 24, 18), [0, -0.03, 0]);
  k.add("black", new THREE.SphereGeometry(0.0205, 20, 14), [0, -0.031, 0.0095]);
  k.box("orange", 0.042, 0.046, 0.032, [0, -0.077, 0], [0, 0, 0], 0.013);
  k.box("pale", 0.034, 0.036, 0.016, [0, -0.075, -0.021], [0, 0, 0], 0.006);
  for (const s of [1, -1]) {
    k.add("pale", new THREE.CapsuleGeometry(0.0085, 0.026, 4, 10), [s * 0.029, -0.075, 0.004], [0.2, 0, s * 0.6]);
    k.add("pale", new THREE.CapsuleGeometry(0.0105, 0.024, 4, 10), [s * 0.012, -0.116, 0], [0, 0, s * 0.12]);
  }
  return k.build(m);
}

/** What polished parts in a cabin reflect: dim walls with light strips. */
export function cabinReflections(gl: THREE.WebGPURenderer): THREE.RenderTarget {
  const room = new THREE.Scene();
  const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
  mat.colorNode = Fn(() => {
    const at = uv();
    const strip = smoothstep(0.03, 0.0, at.y.sub(0.86).abs()).mul(1.6);
    const console = smoothstep(0.06, 0.0, at.y.sub(0.34).abs()).mul(0.5);
    return vec3(1, 0.93, 0.82).mul(strip).add(vec3(0.2, 0.6, 1).mul(console)).add(float(0.035));
  })();
  const ball = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 24), mat);
  room.add(ball);
  const generator = new THREE.PMREMGenerator(gl);
  const target = generator.fromScene(room, 0.02);
  generator.dispose();
  ball.geometry.dispose();
  mat.dispose();
  return target;
}
