// Ship and stations of flight mode and graphics probe, built from parts at real size in metres. The outline
// follows the simple models of the map (scene3d/models.ts): ship 60 m long, thrust axis y, nose
// up; the station's ring has a radius of 90 m. A proposal for the look, not a decided design.
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three/webgpu";

import { Kit } from "./kit";
import { foil, lettering, plating, random, solarCells, type Surface } from "./textures";

type Mat =
  | "hull" | "dark" | "steel" | "orange" | "blue" | "sand" | "foil" | "gold" | "radiator" | "solar"
  | "nozzle" | "window" | "lamp" | "red" | "green";

export type Materials = Record<Mat, THREE.MeshStandardMaterial>;

/** All surfaces; `size` is the side of the hull textures in texels. */
export function buildMaterials(size: number): { materials: Materials; dispose: () => void } {
  const hull = plating(11, size);
  const foilMaps = foil(3, size / 2);
  const cells = solarCells(size / 2);
  for (const t of Object.values(cells)) t.repeat.set(4, 4); // one tile of cells is 2 m
  const painted = (s: Surface, color: string, normal = 1) =>
    new THREE.MeshStandardMaterial({
      color, map: s.map, normalMap: s.normalMap, normalScale: new THREE.Vector2(normal, normal),
      roughnessMap: s.orm, metalnessMap: s.orm, aoMap: s.orm, metalness: 1, roughness: 1,
    });
  const bare = (color: string, roughness: number) =>
    new THREE.MeshStandardMaterial({ color, map: hull.map, normalMap: hull.normalMap, roughness, metalness: 0.92 });
  const glow = (color: string, power: number, base = "#000") =>
    new THREE.MeshStandardMaterial({ color: base, emissive: color, emissiveIntensity: power, roughness: 0.12 });
  const nozzle = bare("#8a7f78", 0.38);
  nozzle.side = THREE.DoubleSide;
  const radiator = painted(hull, "#3b3d40", 0.6);
  radiator.emissive.set("#ff4a1c");
  radiator.emissiveIntensity = 0.007;
  const materials: Materials = {
    hull: painted(hull, "#e9eaec"),
    dark: painted(hull, "#565b63"),
    steel: bare("#b9bdc4", 0.45),
    orange: painted(hull, "#d2622a"),
    blue: painted(hull, "#3f5f86"),
    sand: painted(hull, "#a58f6c"),
    foil: painted(foilMaps, "#c9cacc", 1.4),
    gold: painted(foilMaps, "#e2a94a", 1.2),
    radiator,
    solar: painted(cells, "#2c4a86", 0.6),
    nozzle,
    window: glow("#ffd9a0", 3, "#0b0d11"),
    lamp: glow("#e8f1ff", 14),
    red: glow("#ff2a1a", 10),
    green: glow("#20ff60", 8),
  };
  // Thin panels: with the default (back faces cast) light would leak through them.
  for (const m of Object.values(materials)) m.shadowSide = THREE.FrontSide;
  return {
    materials,
    dispose: () => {
      for (const s of [hull, foilMaps, cells]) for (const t of Object.values(s)) t.dispose();
      for (const m of Object.values(materials)) m.dispose();
    },
  };
}

/** Small boxes and pipes around a cylinder, the clutter of a real spacecraft. */
function clutter(k: Kit<Mat>, seed: number, r: number, y0: number, y1: number, count: number): void {
  const rnd = random(seed);
  for (let i = 0; i < count; i++) {
    const a = rnd() * Math.PI * 2;
    const y = y0 + (y1 - y0) * rnd();
    const depth = 0.12 + 0.3 * rnd();
    const mat: Mat = rnd() < 0.25 ? "gold" : rnd() < 0.5 ? "dark" : "hull";
    k.within([0, y, 0], [0, a, 0], () => {
      const h = 0.3 + 1.1 * rnd();
      k.box(mat, 0.3 + 0.9 * rnd(), h, depth * 2, [0, 0, r], [0, 0, 0], 0.04);
      if (rnd() < 0.3) k.rod("steel", [0.6, -h, r + 0.12], [0.6, h * 1.6, r + 0.12], 0.05);
    });
  }
}

/** Text running along y on both sides (+z and -z) of a cylinder, `size` m high. */
function decal(text: string, color: string, r: number, size: number): THREE.Mesh {
  const angle = size / r;
  const side = (back: boolean) => {
    const g = new THREE.CylinderGeometry(r, r, size * 6.4, 12, 1, true, -angle / 2, angle);
    const uv = g.getAttribute("uv");
    for (let i = 0; i < uv.count; i++) {
      const u = uv.getX(i);
      const v = uv.getY(i);
      if (back) uv.setXY(i, 1 - v, u);
      else uv.setXY(i, v, 1 - u);
    }
    return back ? g.rotateY(Math.PI) : g;
  };
  const g = mergeGeometries([side(false), side(true)]);
  const mat = new THREE.MeshStandardMaterial({
    map: lettering(text, color), transparent: true, roughness: 0.6, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(g, mat);
  mesh.receiveShadow = true;
  return mesh;
}

export const SHIP_NOZZLE_Y = -33;

/** The freighter: bridge and habitat at the nose, containers and tanks along a lattice spine,
 *  radiators, shadow shield, drive. */
export function buildShip(m: Materials, name: string): THREE.Group {
  const k = new Kit<Mat>();
  // Docking port and bridge
  k.lathe("steel", [[0, 28.2], [0.75, 28.2], [0.95, 28], [0.95, 27.4], [1.25, 27.2], [1.25, 26.6]]);
  k.torus("dark", 0.95, 0.1, [0, 28.1, 0], [Math.PI / 2, 0, 0]);
  k.lathe("hull", [[1.25, 26.6], [2.1, 26], [2.75, 24.9], [3.15, 23.6], [3.25, 22.6]]);
  k.lathe("dark", [[3.3, 22.7], [3.42, 22.55], [3.42, 22.1], [3.3, 21.95]]);
  for (let i = 0; i < 9; i++) {
    const a = ((i - 4) * Math.PI) / 11;
    k.within([0, 24.4, 0], [0, a, 0], () => {
      k.box("dark", 0.78, 1.0, 0.12, [0, 0, 2.95], [-0.32, 0, 0], 0.04);
      k.box("window", 0.6, 0.78, 0.06, [0, 0, 3.0], [-0.32, 0, 0]);
    });
  }
  // Habitat with two rows of windows
  k.tube("hull", 3.55, 3.3, 3, [0, 20.5, 0]);
  k.torus("steel", 3.62, 0.09, [0, 18.95, 0], [Math.PI / 2, 0, 0]);
  k.tube("hull", 4.15, 3.65, 4.6, [0, 16.65, 0]);
  k.tube("orange", 4.2, 4.17, 0.7, [0, 14.4, 0]);
  k.lathe("dark", [[1.4, 13], [3.6, 13], [4.2, 13.5], [4.2, 14.05]]);
  for (const [y, r] of [[20.8, 3.42], [17.6, 3.86]] as const) {
    for (let i = 0; i < 18; i++) {
      const a = (i * Math.PI) / 9 + 0.09;
      if (Math.abs(Math.sin(a / 2)) < 0.42 && y < 18) continue; // room for the name
      k.within([0, y, 0], [0, a, 0], () => {
        k.box("dark", 0.62, 0.78, 0.14, [0, 0, r], [0, 0, 0], 0.05);
        k.box(i % 5 === 2 ? "dark" : "window", 0.42, 0.56, 0.06, [0, 0, r + 0.07]);
      });
    }
  }
  clutter(k, 21, 3.5, 19.3, 21.6, 14);
  clutter(k, 22, 4.0, 14.9, 16.4, 16);
  // Antenna dish and mast
  k.within([-3.9, 19.6, -1.2], [0.5, 0, 1.1], () => {
    k.rod("steel", [0, 0, 0], [0, 3.4, 0], 0.09, 8);
    k.lathe("foil", [[0.05, 3.41], [0.7, 3.55], [1.2, 3.95], [1.45, 4.35], [1.5, 4.36], [1.24, 3.86], [0.72, 3.44], [0.05, 3.3]], [0, 0, 0], [0, 0, 0], 36);
    k.rod("steel", [0, 3.4, 0], [0, 4.7, 0], 0.04);
  });
  k.rod("steel", [2.4, 22, -2.2], [3.6, 27.5, -3.2], 0.05);
  // Spine
  k.truss("steel", -22, 13, 1.15, 0.075);
  k.tube("dark", 0.42, 0.42, 35, [0, -4.5, 0], [0, 0, 0], 16);
  for (const [x, z] of [[0.75, 0.6], [-0.7, 0.75], [0.6, -0.8]]) k.rod("gold", [x, -21, z], [x, 13, z], 0.13, 10);
  for (const y of [11.6, 1.4, -11.4]) k.tube("dark", 2, 2, 0.5, [0, y, 0], [0, 0, 0], 8);
  // Containers: two rings of four
  const paint: Mat[] = ["blue", "sand", "hull", "orange", "sand", "hull", "blue", "dark"];
  for (let i = 0; i < 8; i++) {
    const a = ((i % 4) * Math.PI) / 2;
    const y = i < 4 ? 9.1 : 4.1;
    k.within([0, y, 0], [0, a, 0], () => {
      k.box(paint[i], 4.4, 4.6, 4.4, [0, 0, 4.1], [0, 0, 0], 0.12);
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) k.box("steel", 0.22, 4.72, 0.22, [sx * 2.16, 0, 4.1 + sz * 2.16]);
      }
      for (const sy of [-1, 1]) k.box("steel", 4.5, 0.18, 0.16, [0, sy * 2.24, 6.3]);
      for (let c = 0; c < 9; c++) k.box(paint[i], 0.2, 4.1, 0.14, [-1.6 + c * 0.4, 0, 6.32]); // ribs
      k.rod("steel", [-1, -1.6, 1.15], [-1, -1.6, 2], 0.12);
      k.rod("steel", [1, 1.6, 1.15], [1, 1.6, 2], 0.12);
    });
  }
  // Tanks in insulation with straps
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2 + Math.PI / 4;
    const at = (y: number): [number, number, number] => [4.5 * Math.cos(a), y, 4.5 * Math.sin(a)];
    const cap = Array.from({ length: 13 }, (_, j) => {
      const t = (j / 12) * Math.PI - Math.PI / 2;
      return [2.75 * Math.cos(t), 2.75 * Math.sin(t) + (j > 6 ? 3.2 : -3.2)] as const;
    });
    k.lathe("foil", cap, at(-5.2));
    for (const y of [-7.9, -5.2, -2.5]) k.torus("dark", 2.8, 0.09, at(y), [Math.PI / 2, 0, 0], 8);
    k.tube("steel", 0.35, 0.35, 0.9, at(1), [0, 0, 0], 16);
    for (const y of [-7.6, -2.8]) k.rod("steel", [1.1 * Math.cos(a), y, 1.1 * Math.sin(a)], [2.2 * Math.cos(a), y, 2.2 * Math.sin(a)], 0.16, 8);
  }
  // Radiators: panels with coolant pipes
  for (const side of [-1, 1]) {
    for (let p = 0; p < 4; p++) {
      const x = side * (3.6 + p * 4);
      k.box("radiator", 3.8, 9.4, 0.14, [x, -16.4, 0], [0, 0, 0], 0.03);
      for (let j = 0; j < 9; j++) k.rod("dark", [x - 1.75, -20.4 + j, 0.09], [x + 1.75, -20.4 + j, 0.09], 0.05);
      for (let j = 0; j < 9; j++) k.rod("dark", [x - 1.75, -20.4 + j, -0.09], [x + 1.75, -20.4 + j, -0.09], 0.05);
    }
    for (const y of [-21.2, -11.6]) k.rod("steel", [side * 1, y, 0], [side * 17.6, y, 0], 0.16, 10);
    k.rod("steel", [side * 17.6, -21.2, 0], [side * 17.6, -11.6, 0], 0.1);
    k.rod("steel", [0, -11, 1.1], [side * 12, -11.6, 0], 0.07);
    k.rod("steel", [0, -11, -1.1], [side * 12, -11.6, 0], 0.07);
  }
  // Shadow shield, reactor, engine
  k.lathe("dark", [[0, -22], [4.9, -22], [5.6, -22.4], [5.6, -23.3], [4.4, -23.7], [0, -23.7]]);
  k.torus("steel", 5.62, 0.12, [0, -22.85, 0], [Math.PI / 2, 0, 0], 8);
  k.tube("gold", 2.1, 2.1, 3.2, [0, -25.2, 0]);
  k.lathe("steel", [[1.2, -27.8], [2, -27.6], [2.35, -27.1], [2.35, -26.6], [2.1, -26.3]]);
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    k.rod("steel", [4.6 * Math.cos(a), -23.6, 4.6 * Math.sin(a)], [2.2 * Math.cos(a + 0.4), -27, 2.2 * Math.sin(a + 0.4)], 0.1);
    k.rod("dark", [2.15 * Math.cos(a), -23.7, 2.15 * Math.sin(a)], [2.15 * Math.cos(a), -26.7, 2.15 * Math.sin(a)], 0.12, 8);
  }
  const bell = Array.from({ length: 15 }, (_, i) => {
    const t = i / 14;
    return [1.05 + 2.75 * Math.pow(1 - t, 0.62) * (1 - 0.12 * t), SHIP_NOZZLE_Y + 5.4 * t] as const;
  });
  k.lathe("nozzle", bell);
  for (let i = 1; i < 13; i += 2) k.torus("steel", bell[i][0] + 0.05, 0.05, [0, bell[i][1], 0], [Math.PI / 2, 0, 0], 6);
  // Thruster blocks, navigation lights
  for (const y of [15.6, -10.2]) {
    const r = y > 0 ? 4.1 : 2;
    for (let i = 0; i < 4; i++) {
      k.within([0, y, 0], [0, (i * Math.PI) / 2 + Math.PI / 4, 0], () => {
        if (y < 0) k.rod("steel", [0, 0, 1], [0, 0, 7.6], 0.12, 8);
        const z = y < 0 ? 7.9 : r + 0.35;
        k.box("hull", 0.8, 0.8, 0.8, [0, 0, z], [0, 0, 0], 0.08);
        k.tube("nozzle", 0.24, 0.08, 0.45, [0, -0.6, z], [0, 0, 0], 16, true);
        k.tube("nozzle", 0.08, 0.24, 0.45, [0, 0.6, z], [0, 0, 0], 16, true);
        k.tube("nozzle", 0.24, 0.08, 0.45, [0.6, 0, z], [0, 0, Math.PI / 2], 16, true);
        k.tube("nozzle", 0.24, 0.08, 0.45, [-0.6, 0, z], [0, 0, -Math.PI / 2], 16, true);
      });
    }
  }
  k.box("red", 0.18, 0.18, 0.18, [-17.75, -11.6, 0]);
  k.box("green", 0.18, 0.18, 0.18, [17.75, -11.6, 0]);
  k.box("lamp", 0.2, 0.12, 0.2, [0, 26.2, 2.2]);
  k.box("lamp", 0.2, 0.12, 0.2, [0, 26.2, -2.2]);
  const group = k.build(m);
  const label = decal(name.toUpperCase(), "#27303d", 4.03, 0.62);
  label.position.y = 16.75;
  group.add(label);
  return group;
}

export interface Station {
  group: THREE.Group;
  /** The part that turns for artificial gravity. */
  spin: THREE.Group;
}

/** Hochwacht: turning ring with spokes, fixed hub with solar wings; docking port at +y. */
export function buildStation(m: Materials): Station {
  const ring = new Kit<Mat>();
  const R = 90;
  const rnd = random(4);
  const segments = 24;
  // Ring along y as axis: pressure modules with joints between them
  for (let i = 0; i < segments; i++) {
    const a = (i * 2 * Math.PI) / segments;
    ring.within([R * Math.sin(a), 0, R * Math.cos(a)], [0, a, 0], () => {
      const length = (2 * Math.PI * R) / segments;
      const mat: Mat = i % 6 === 0 ? "orange" : i % 3 === 1 ? "sand" : "hull";
      ring.tube(mat, 6.4, 6.4, length - 2.6, [0, 0, 0], [0, 0, Math.PI / 2], 28);
      for (const s of [-1, 1]) {
        ring.lathe("dark", [[6.4, 0], [5.4, 1], [5.2, 1.4]], [s * (length / 2 - 1.3), 0, 0], [0, 0, (-s * Math.PI) / 2], 28);
        ring.torus("steel", 6.5, 0.18, [s * (length / 2 - 2), 0, 0], [0, Math.PI / 2, 0], 6, 28);
      }
      ring.torus("dark", 5.5, 0.4, [length / 2, 0, 0.2], [0, Math.PI / 2, 0], 6, 24);
      // Windows look sideways, towards both faces of the ring; the floor is outside.
      for (const face of [-1, 1]) {
        for (const z of [-2.4, 0.2, 2.8]) {
          for (let w = 0; w < 9; w++) {
            if (rnd() < 0.42) continue;
            const y = face * Math.sqrt(6.4 * 6.4 - z * z);
            ring.box("window", 1.1, 0.12, 0.75, [(w - 4) * 2.1, y, z], [(face * z) / 6.4, 0, 0]);
          }
        }
        for (let b = 0; b < 5; b++) {
          ring.box(rnd() < 0.3 ? "gold" : "dark", 0.8 + 2.4 * rnd(), 0.6 + rnd(), 0.8 + 1.4 * rnd(),
            [(rnd() - 0.5) * (length - 5), face * 4.6, 4.7 * (rnd() < 0.5 ? 1 : -1)], [0.7 * face, 0, 0], 0.08);
        }
      }
      ring.box("steel", length - 4, 0.5, 0.7, [0, 0, -6.6]);
      ring.box("foil", length - 3.4, 7.5, 0.5, [0, 0, 6.7], [0, 0, 0], 0.1);
    });
  }
  for (let i = 0; i < 6; i++) {
    ring.within([0, 0, 0], [0, (i * Math.PI) / 3, 0], () => {
      ring.within([0, 0, 0], [Math.PI / 2, 0, 0], () => {
        if (i % 2) ring.truss("steel", 13, 84, 1.8, 0.16);
        else {
          ring.tube("hull", 2.4, 2.4, 71, [0, 48.5, 0], [0, 0, 0], 24);
          for (let j = 0; j < 7; j++) ring.torus("dark", 2.5, 0.2, [0, 18 + j * 10, 0], [Math.PI / 2, 0, 0], 6, 24);
        }
        ring.tube("dark", 3.6, 3, 3, [0, 82.6, 0], [0, 0, 0], 20);
      });
    });
  }
  ring.lathe("hull", [[11, -9], [14, -8], [14.4, -3], [14.4, 3], [14, 8], [11, 9]]);
  ring.torus("orange", 14.5, 0.35, [0, 0, 0], [Math.PI / 2, 0, 0], 8);
  clutter(ring, 31, 14.4, -7, 7, 40);

  const hub = new Kit<Mat>();
  hub.lathe("hull", [[10, 9.4], [11, 10], [11, 24], [9.4, 27], [6, 28.5], [6, 38]]);
  hub.lathe("steel", [[6, 38], [5, 39.6], [3.2, 40.2], [3.2, 42.4], [2.7, 42.6], [2.2, 42.6], [1.6, 41.4], [0, 41.4]]);
  hub.torus("orange", 6.05, 0.28, [0, 36.4, 0], [Math.PI / 2, 0, 0], 8);
  hub.torus("dark", 3.2, 0.24, [0, 42.3, 0], [Math.PI / 2, 0, 0], 8);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    hub.box(i % 3 ? "lamp" : "green", 0.3, 0.16, 0.3, [4.4 * Math.sin(a), 40.1, 4.4 * Math.cos(a)]);
    hub.within([0, 0, 0], [0, a, 0], () => {
      if (i % 2) hub.box("window", 1.4, 0.9, 0.12, [0, 25.6, 10.35], [-0.5, 0, 0]);
      hub.box("window", 0.8, 0.8, 0.12, [0, 21, 11]);
    });
  }
  clutter(hub, 33, 11, 11, 23, 46);
  clutter(hub, 34, 6, 29.5, 35.5, 26);
  hub.lathe("hull", [[7, -60], [8.6, -58], [8.6, -30], [11, -26], [11, -10], [10, -9.4]]);
  hub.lathe("dark", [[0, -62], [5, -62], [7, -60]]);
  clutter(hub, 35, 8.6, -56, -31, 46);
  // Solar wings on a cross beam
  for (const y of [-40, -53]) {
    for (const side of [-1, 1]) {
      hub.within([0, y, 0], [0, 0, (-side * Math.PI) / 2], () => {
        hub.truss("steel", 8, 78, 0.9, 0.09);
        for (let p = 0; p < 8; p++) {
          for (const s of [-1, 1]) {
            hub.box("solar", 0.12, 7.6, 11.5, [0, 18 + p * 8, s * 7.4]);
            hub.box("gold", 0.2, 7.8, 0.3, [0, 18 + p * 8, s * 7.4]);
            hub.rod("steel", [0, 14.1 + p * 8, s * 1], [0, 14.1 + p * 8, s * 13.3], 0.07);
          }
        }
        for (const s of [-1, 1]) hub.rod("steel", [0, 14, s * 13.3], [0, 78, s * 13.3], 0.09);
      });
    }
  }
  const spin = ring.build(m);
  const group = hub.build(m);
  const label = decal("HOCHWACHT", "#2a3442", 11.06, 2);
  label.position.y = 17.2;
  group.add(label, spin);
  return { group, spin };
}

/** The freight depot ("Kontor"): tanks and containers along a spine, docking port at +y. Its
 *  outline for contacts is in the core (sim::pilot, `solids`). */
export function buildDepot(m: Materials): THREE.Group {
  const k = new Kit<Mat>();
  k.lathe("steel", [[4.4, 31.6], [3.6, 33.4], [3.2, 34.2], [3.2, 36.4], [2.7, 36.6], [2.2, 36.6], [1.6, 35.4], [0, 35.4]]);
  k.torus("dark", 3.2, 0.24, [0, 36.3, 0], [Math.PI / 2, 0, 0], 8);
  k.torus("orange", 4.45, 0.24, [0, 29.4, 0], [Math.PI / 2, 0, 0], 8);
  k.tube("hull", 4.4, 4.4, 15.6, [0, 23.8, 0]);
  k.lathe("dark", [[2, 14.6], [3.8, 14.8], [4.4, 16]]);
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    k.box(i % 3 ? "lamp" : "green", 0.26, 0.16, 0.26, [3.7 * Math.sin(a), 33.5, 3.7 * Math.cos(a)]);
    k.within([0, 27.2, 0], [0, a, 0], () => k.box("window", 0.9, 0.7, 0.12, [0, 0, 4.4]));
  }
  clutter(k, 51, 4.4, 17, 25.5, 30);
  k.truss("steel", -46, 15, 2, 0.13);
  k.tube("dark", 0.9, 0.9, 60, [0, -15.5, 0], [0, 0, 0], 16);
  // Four big tanks
  for (const [x, z, mat] of [[1, 1, "foil"], [1, -1, "hull"], [-1, 1, "hull"], [-1, -1, "gold"]] as const) {
    const at = (y: number): [number, number, number] => [9.5 * x, y, 9.5 * z];
    const cap = Array.from({ length: 17 }, (_, j) => {
      const t = (j / 16) * Math.PI - Math.PI / 2;
      return [7 * Math.cos(t), 7 * Math.sin(t) + (j > 8 ? 14 : -14)] as const;
    });
    k.lathe(mat, cap, at(-8));
    for (const y of [-20, -14, -8, -2, 4]) k.torus("dark", 7.05, 0.16, at(y), [Math.PI / 2, 0, 0], 8, 48);
    for (const y of [-20, 4]) k.rod("steel", [1.8 * x, y, 1.8 * z], [4.8 * x, y, 4.8 * z], 0.4, 10);
    k.rod("steel", at(13), [2 * x, 15.4, 2 * z], 0.2, 8);
  }
  // Containers behind the tanks
  const paint: Mat[] = ["orange", "sand", "blue", "hull", "sand", "dark", "hull", "orange"];
  for (let i = 0; i < 4; i++) {
    k.within([0, -32.6, 0], [0, (i * Math.PI) / 2, 0], () => {
      k.box(paint[i], 4.2, 4.6, 2.4, [0, 0, 3.3], [0, 0, 0], 0.1);
      k.box("steel", 4.3, 0.16, 2.5, [0, 1.6, 3.3]);
      k.box("steel", 4.3, 0.16, 2.5, [0, -1.6, 3.3]);
    });
  }
  // Solar wings
  for (const side of [-1, 1]) {
    k.within([0, -38, 0], [0, 0, (-side * Math.PI) / 2], () => {
      k.truss("steel", 2, 58, 0.6, 0.07);
      for (let p = 0; p < 6; p++) {
        for (const s of [-1, 1]) k.box("solar", 0.12, 7.4, 5.4, [0, 14 + p * 8, s * 3.6]);
      }
      for (const s of [-1, 1]) k.rod("steel", [0, 10, s * 6.4], [0, 58, s * 6.4], 0.08);
    });
  }
  k.lathe("dark", [[0, -46], [2.4, -46], [2.4, -45], [0, -45]]);
  const group = k.build(m);
  const label = decal("KONTOR", "#2a3442", 4.46, 1.3);
  label.position.y = 21;
  group.add(label);
  return group;
}

/** Attack drone, 26 m long, nose along x: a gun with engine, tanks and radiators around it. */
export function buildDrone(m: Materials): THREE.Group {
  const k = new Kit<Mat>();
  k.lathe("dark", [[1.6, -9], [2.6, -8], [2.6, 3], [1.9, 7], [0.9, 8.6], [0, 8.6]], [0, 0, 0], [0, 0, 0], 6);
  k.tube("steel", 0.34, 0.28, 9, [0, 10, 1.3], [0, 0, 0], 12);
  k.tube("dark", 0.6, 0.6, 2.4, [0, 8.2, 1.3], [0, 0, 0], 12);
  k.lathe("nozzle", [[0.9, -9], [1.3, -10.4], [2.1, -13]], [0, 0, 0], [0, 0, 0], 28);
  for (let i = 0; i < 3; i++) {
    k.within([0, 0, 0], [0, (i * 2 * Math.PI) / 3, 0], () => {
      k.lathe("orange", [[0, -7.4], [1.1, -6.6], [1.1, -1], [0, -0.2]], [0, 0, 3.3], [0, 0, 0], 20);
      k.box("radiator", 0.14, 7.5, 3.2, [0, -4, -4.1], [0.12, 0, 0]);
      k.rod("steel", [0, 1, 2.2], [0, 3.4, 5.2], 0.14);
      k.box("red", 0.4, 0.4, 0.4, [0, 3.6, 5.3]);
    });
  }
  const inner = k.build(m);
  inner.rotation.z = -Math.PI / 2;
  const group = new THREE.Group();
  group.add(inner);
  return group;
}

/** Guided missile, 5 m long but drawn twice as big so that it can be seen; nose along x. */
export function buildMissile(m: Materials): THREE.Group {
  const k = new Kit<Mat>();
  k.lathe("hull", [[0.42, -4.6], [0.5, -4.4], [0.5, 3.4], [0.34, 4.6], [0, 5.1]], [0, 0, 0], [0, 0, 0], 16);
  k.torus("orange", 0.5, 0.06, [0, 2.8, 0], [Math.PI / 2, 0, 0], 6, 20);
  for (let i = 0; i < 4; i++) {
    k.within([0, 0, 0], [0, (i * Math.PI) / 2, 0], () => k.box("dark", 0.08, 1.5, 1, [0, -3.6, 0.9]));
  }
  const inner = k.build(m, false);
  inner.rotation.z = -Math.PI / 2;
  const group = new THREE.Group();
  group.add(inner);
  return group;
}

/** Where the ship's thruster nozzles sit and which way they blow, in the model's axes. */
export function shipNozzles(): { at: THREE.Vector3; blow: THREE.Vector3 }[] {
  const all: { at: THREE.Vector3; blow: THREE.Vector3 }[] = [];
  for (const [y, z] of [[15.6, 4.45], [-10.2, 7.9]]) {
    for (let i = 0; i < 4; i++) {
      const turn = new THREE.Euler(0, (i * Math.PI) / 2 + Math.PI / 4, 0);
      for (const [x, up] of [[0, -1], [0, 1], [1, 0], [-1, 0]]) {
        all.push({
          at: new THREE.Vector3(0.85 * x, 0.85 * up, z).applyEuler(turn).add(new THREE.Vector3(0, y, 0)),
          blow: new THREE.Vector3(x, up, 0).applyEuler(turn),
        });
      }
    }
  }
  return all;
}

/** Torn plates and struts, tumbling freely around the scene. */
export class Debris {
  readonly group = new THREE.Group();
  private readonly meshes: THREE.InstancedMesh[] = [];
  private readonly bits: { p: THREE.Vector3; axis: THREE.Vector3; rate: number; phase: number; size: THREE.Vector3 }[][] = [];

  constructor(m: Materials, count: number) {
    const rnd = random(99);
    const shapes = [torn(1), torn(2), torn(3), new THREE.CylinderGeometry(0.05, 0.05, 2.4, 6)];
    const mats = [m.hull, m.dark, m.foil, m.steel];
    shapes.forEach((g, s) => {
      const n = Math.ceil(count / shapes.length);
      const mesh = new THREE.InstancedMesh(g, mats[s], n);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.meshes.push(mesh);
      this.group.add(mesh);
      this.bits.push(Array.from({ length: n }, () => {
        const p = new THREE.Vector3();
        do {
          p.set((rnd() - 0.5) * 420, (rnd() - 0.5) * 170, (rnd() - 0.5) * 420);
        } while (Math.hypot(p.y, p.z) < 26 && p.x > -60 && p.x < 230);
        const big = rnd() < 0.04 ? 3 : 1;
        const size = 0.15 + 0.75 * rnd() * rnd() * big;
        return {
          p,
          axis: new THREE.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize(),
          rate: (rnd() - 0.5) * 0.9,
          phase: rnd() * 6.28,
          size: new THREE.Vector3(size, size * (0.6 + rnd()), size),
        };
      }));
    });
  }

  private readonly q = new THREE.Quaternion();
  private readonly m4 = new THREE.Matrix4();

  update(t: number): void {
    this.meshes.forEach((mesh, s) => {
      this.bits[s].forEach((b, i) => {
        this.q.setFromAxisAngle(b.axis, b.phase + b.rate * t);
        mesh.setMatrixAt(i, this.m4.compose(b.p, this.q, b.size));
      });
      mesh.instanceMatrix.needsUpdate = true;
    });
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
  }
}

/** A bent plate with ragged outline. */
function torn(seed: number): THREE.BufferGeometry {
  const rnd = random(seed * 31);
  const g = new THREE.BoxGeometry(2, 2, 0.06, 5, 5, 1);
  const pos = g.getAttribute("position");
  const shift = new Map<string, [number, number]>();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const id = `${x.toFixed(2)}/${y.toFixed(2)}`;
    let s = shift.get(id);
    if (!s) shift.set(id, (s = [1 - 0.45 * rnd(), 1 - 0.45 * rnd()]));
    const rim = Math.max(Math.abs(x), Math.abs(y)) > 0.99;
    pos.setXYZ(i, x * (rim ? s[0] : 1), y * (rim ? s[1] : 1), pos.getZ(i) + 0.35 * Math.sin(x * 1.4 + seed) * y + 0.2 * x * x);
  }
  const uv = g.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.25 + seed * 0.3, uv.getY(i) * 0.25);
  g.computeVertexNormals();
  return g;
}
