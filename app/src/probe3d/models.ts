// Ship and stations of flight mode and graphics probe, built from parts at real size in metres. The outline
// follows the simple models of the map (scene3d/models.ts): ship 60 m long, thrust axis y, nose
// up; the station's ring has a radius of 170 m. A proposal for the look, not a decided design.
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three";

import { gunRing, silos } from "./arms";
import type { WoundPlace } from "./damage";
import { Kit, type V3 } from "./kit";
import { country, foil, lettering, plates, plating, random, solarCells, type Surface } from "./textures";

export type Mat =
  | "hull" | "dark" | "steel" | "orange" | "blue" | "sand" | "foil" | "gold" | "radiator" | "solar"
  | "nozzle" | "window" | "lamp" | "red" | "green"
  | "shell" | "bay" | "panel" | "garden" | "ember" | "glass" | "armor" | "gun" | "meadow" | "pane";

export type Materials = Record<Mat, THREE.MeshStandardMaterial>;

/** All surfaces; `size` is the side of the hull textures in texels. */
export function buildMaterials(size: number): { materials: Materials; dispose: () => void } {
  const hull = plating(11, size);
  const foilMaps = foil(3, size / 2);
  const cells = solarCells(size / 2);
  for (const t of Object.values(cells)) t.repeat.set(4, 4); // one tile of cells is 2 m
  const calm = plates(21, size);
  for (const t of Object.values(calm)) t.repeat.set(0.25, 0.25); // one tile of plates is 32 m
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
  // Hangar walls: lit by many lamps that are not worth a light source each.
  const bay = painted(hull, "#aeb6c0", 0.8);
  bay.emissive.set("#ffe9cc");
  bay.emissiveMap = hull.map;
  bay.emissiveIntensity = 0.42;
  bay.side = THREE.DoubleSide;
  // Lit by the tube in the axis of the cylinder, which is no lamp of the scene.
  const land = country(5, size / 2);
  const meadow = new THREE.MeshStandardMaterial({ map: land, roughness: 0.95, metalness: 0, emissive: "#fff3df", emissiveMap: land, emissiveIntensity: 0.6 });
  const pane = new THREE.MeshStandardMaterial({ color: "#8fb0c8", roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide });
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
    shell: painted(calm, "#c4c9d0", 0.5),
    bay,
    panel: glow("#dcebff", 3.2),
    garden: glow("#8fc98a", 0.2, "#0d1f16"),
    armor: painted(calm, "#7f878e", 0.7),
    gun: painted(calm, "#3a3f46", 0.6),
    glass: new THREE.MeshStandardMaterial({ color: "#101c2b", roughness: 0.06, metalness: 0.9 }),
    ember: glow("#ff5a1a", 2.2, "#120904"),
    meadow,
    pane,
  };
  // Thin panels: with the default (back faces cast) light would leak through them.
  for (const m of Object.values(materials)) m.shadowSide = THREE.FrontSide;
  return {
    materials,
    dispose: () => {
      land.dispose();
      for (const s of [hull, calm, foilMaps, cells]) for (const t of Object.values(s)) t.dispose();
      for (const m of Object.values(materials)) m.dispose();
    },
  };
}

/** Small boxes and pipes around a cylinder, the clutter of a real spacecraft. */
export function clutter(k: Kit<Mat>, seed: number, r: number, y0: number, y1: number, count: number): void {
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
export function decal(text: string, color: string, r: number, size: number): THREE.Mesh {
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

/** Flat text, `size` m high, on a wall that looks along z; it reads along x. */
export function sign(text: string, color: string, size: number, texels?: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size * 6.4, size), new THREE.MeshStandardMaterial({
    map: lettering(text, color, texels), transparent: true, roughness: 0.6, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  }));
  mesh.receiveShadow = true;
  return mesh;
}

export const SHIP_NOZZLE_Y = -33;

/** Size of the turrets and lids (arms.ts); the turning parts are drawn by batteries.ts. */
export const KESTREL_GUN = 0.8;
export const KESTREL_TUBE = 0.537;

type Part = "bow" | "front" | "tanks" | "left" | "right" | "drive" | `box${number}`;

/** The freighter: bridge and habitat at the nose, containers and tanks along a lattice spine,
 *  radiators, shadow shield, drive. `of` answers where a part is built. */
function shipParts(of: (part: Part) => Kit<Mat>): void {
  let k = of("bow");
  // Docking port and bridge
  // Wide enough to walk through (core/src/inside.rs)
  k.lathe("steel", [[0, 28.2], [1.25, 28.2], [1.45, 28], [1.45, 27.4], [1.65, 27.2], [1.65, 26.5]]);
  k.torus("dark", 1.45, 0.1, [0, 28.1, 0], [Math.PI / 2, 0, 0]);
  k.lathe("hull", [[1.65, 26.5], [2.2, 26], [2.75, 24.9], [3.15, 23.6], [3.25, 22.6]]);
  k.lathe("dark", [[3.3, 22.7], [3.42, 22.55], [3.42, 22.1], [3.3, 21.95]]);
  for (let i = 0; i < 9; i++) {
    const a = ((i - 4) * Math.PI) / 11;
    k.within([0, 24.4, 0], [0, a, 0], () => {
      k.box("dark", 0.78, 1.0, 0.12, [0, 0, 2.95], [-0.32, 0, 0], 0.04);
      k.box("window", 0.6, 0.78, 0.06, [0, 0, 3.0], [-0.32, 0, 0]);
    });
  }
  // The cockpit: a glass dome that looks out over the bow
  k.within([-2.1, 24.5, 0], [0, 0, Math.PI / 2], () => {
    const dome = (r: number, from = 0): [number, number][] => Array.from({ length: 9 }, (_, i) => {
      const a = from + (i / 8) * (Math.PI / 2 - from);
      return [r * Math.cos(a), 0.5 + 1.12 * r * Math.sin(a)];
    });
    k.lathe("steel", [[2.35, -0.6], [2.25, 0.35], [2.0, 0.6]], [0, 0, 0], [0, 0, 0], 32);
    k.lathe("glass", dome(1.95).map(([r, h]) => [r, h] as const), [0, 0, 0], [0, 0, 0], 32);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 4 + Math.PI / 8;
      const arc = dome(1.98).map(([r, h]): V3 => [r * Math.cos(a), h, r * Math.sin(a)]);
      k.pipe("dark", [...arc, ...arc.slice(0, -1).reverse().map(([x, h, z]): V3 => [-x, h, -z])], 0.055, 5);
    }
  });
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
  k.box("lamp", 0.2, 0.12, 0.2, [0, 26.2, 2.2]);
  k.box("lamp", 0.2, 0.12, 0.2, [0, 26.2, -2.2]);
  // Spine
  for (const [part, from, to] of [["front", 1.4, 13], ["tanks", -22, 1.4]] as const) {
    k = of(part);
    k.truss("steel", from, to, 1.15, 0.075);
    k.tube("dark", 0.42, 0.42, to - from, [0, (from + to) / 2, 0], [0, 0, 0], 16);
    for (const [x, z] of [[0.75, 0.6], [-0.7, 0.75], [0.6, -0.8]]) k.rod("gold", [x, Math.max(from, -21), z], [x, to, z], 0.13, 10);
  }
  for (const y of [1.4, -11.4]) k.tube("dark", 2, 2, 0.5, [0, y, 0], [0, 0, 0], 8);
  of("front").tube("dark", 2, 2, 0.5, [0, 11.6, 0], [0, 0, 0], 8);
  // Containers: two rings of four
  const paint: Mat[] = ["blue", "sand", "hull", "orange", "sand", "hull", "blue", "dark"];
  for (let i = 0; i < 8; i++) {
    const a = ((i % 4) * Math.PI) / 2;
    const y = i < 4 ? 9.1 : 4.1;
    k = of(`box${i}`);
    // Two of them hold missiles: three tubes each, one ahead of the other
    if (i === 4 || i === 6) {
      k.within([0, y, 0], [0, a, 0], () => {
        k.box("armor", 3.5, 4.7, 5.1, [0, 0, 4.4], [0, 0, 0], 0.3);
        for (const s of [1, -1]) {
          k.box("gun", 0.5, 4.3, 3.6, [s * 1.85, 0, 4.7], [0, 0, 0], 0.12);
          k.box("orange", 0.06, 0.5, 2.6, [s * 2.12, 1.4, 4.7]);
          k.rod("steel", [s, -1.6, 1.15], [s, -1.6, 2], 0.12);
        }
      });
      silos(k, [0, y, i === 4 ? 7.22 : -7.22], [0, 0, i === 4 ? 1 : -1], 3, KESTREL_TUBE);
      continue;
    }
    // The other ring carries the turrets
    if (i < 4) {
      const out: V3 = ([[0, 0, 1], [1, 0, 0], [0, 0, -1], [-1, 0, 0]] as V3[])[i];
      k.within([0, y, 0], [0, a, 0], () => k.box("steel", 2.3, 2.3, 0.34, [0, 0, 6.42], [0, 0, 0], 0.08));
      gunRing(k, [6.6 * out[0], y, 6.6 * out[2]], out, KESTREL_GUN);
    }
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
  k = of("tanks");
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
    k = of(side < 0 ? "left" : "right");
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
  k = of("drive");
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
    k = of(y > 0 ? "bow" : "tanks");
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
  of("left").box("red", 0.18, 0.18, 0.18, [-17.75, -11.6, 0]);
  of("right").box("green", 0.18, 0.18, 0.18, [17.75, -11.6, 0]);
}

export function buildShip(m: Materials, name: string): THREE.Group {
  const k = new Kit<Mat>(true);
  shipParts(() => k);
  const group = k.build(m, true, FINE.ship);
  const label = decal(name.toUpperCase(), "#27303d", 4.03, 0.62);
  label.position.y = 16.75;
  group.add(label);
  return group;
}

/** A part of a lost ship around its own middle, and where that was in the model. */
export interface WreckPart {
  group: THREE.Group;
  middle: THREE.Vector3;
}

/** Surfaces after a fire, without any light. */
export function burnt(m: Materials): Materials {
  const all = { ...m, window: m.dark, lamp: m.dark, red: m.dark, green: m.dark, ember: m.dark };
  for (const name of ["hull", "orange", "blue", "sand", "foil", "gold", "steel", "shell", "armor"] as const) {
    all[name] = m[name].clone();
    all[name].color.multiplyScalar(0.42);
  }
  return all;
}

/** The Kestrel's parts one by one, burnt and dark. */
export function buildWreck(m: Materials): WreckPart[] {
  const kits = new Map<Part, Kit<Mat>>();
  shipParts((part) => {
    let k = kits.get(part);
    if (!k) kits.set(part, k = new Kit<Mat>(true));
    return k;
  });
  const dark = burnt(m);
  return [...kits.values()].map((k) => {
    const group = k.build(dark, false);
    const middle = new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3());
    for (const mesh of group.children) (mesh as THREE.Mesh).geometry.translate(-middle.x, -middle.y, -middle.z);
    return { group, middle };
  });
}

/** One torn hole for every place, `size` times that of a Kestrel, in the frame of the ship's model. */
export function buildWounds(m: Materials, places: readonly WoundPlace[], size: number): THREE.Group {
  const all = new THREE.Group();
  const rnd = random(5150);
  for (const { at, out } of places) {
    const k = new Kit<Mat>(true);
    k.lathe("dark", [[1.75, 0.02], [1.2, 0.12], [0.9, 0.05]], [0, 0, 0], [0, 0, 0], 11);
    k.lathe("ember", [[1.0, 0.07], [0, 0.09]], [0, 0, 0], [0, 0, 0], 9);
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * 2 * Math.PI + 0.3 * rnd();
      const long = 0.7 + 1.1 * rnd();
      // Plates bent outwards around the hole
      k.within([0, 0, 0], [0, a, 0], () => {
        k.box(i % 3 ? "dark" : "steel", 0.35 + 0.5 * rnd(), 0.05, long, [0, 0.18 + 0.2 * rnd(), 1.0 + long * 0.32], [-0.35 - 0.8 * rnd(), 0, 0.5 * (rnd() - 0.5)]);
      });
    }
    for (let i = 0; i < 4; i++) k.rod("steel", [rnd() - 0.5, 0, rnd() - 0.5], [2 * rnd() - 1, 0.9 + rnd(), 2 * rnd() - 1], 0.04);
    const g = k.build(m, false);
    g.position.set(...at);
    g.scale.setScalar(size);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...out));
    all.add(g);
  }
  return all;
}

/** Parts smaller than this across, m, are not worth drawing from afar (kit.ts, `detail`). */
export const FINE = { ship: 1.8, station: 4.5, carillon: 8 } as const;

export interface Station {
  group: THREE.Group;
  /** The part that turns for artificial gravity. */
  spin: THREE.Group;
}

/** Radius of Highwatch's ring, m (sim::station, `RING_RADIUS`). */
export const RING_M = 170;

/** What the camera must not get into: drums about the axis, from, to and radius in m, and the
 *  ring's section. Only for the picture; contacts are the core's (sim::station, `solids`). */
export const HIGHWATCH_DRUMS: readonly (readonly [number, number, number])[] =
  [[48, 93, 34], [26, 48, 53], [-66, 26, 31], [-194, -66, 23]];

/** Shuttle, 9 m long, nose along y. */
function shuttle(k: Kit<Mat>, at: [number, number, number], stripe: Mat): void {
  k.within(at, [0, 0, 0], () => {
    k.lathe("hull", [[1.1, -4], [1.9, -3.4], [1.9, 2], [1.5, 3.8], [0.7, 4.9], [0, 5.1]], [0, 0, 0], [0, 0, 0], 20);
    k.lathe("nozzle", [[0.5, -4], [0.6, -4.4], [1, -5.2]], [0, 0, 0], [0, 0, 0], 16);
    k.torus(stripe, 1.92, 0.08, [0, 0.8, 0], [Math.PI / 2, 0, 0], 6, 24);
    k.box("window", 1.3, 0.5, 0.1, [0, 3.1, 1.6], [-0.35, 0, 0]);
    for (const s of [-1, 1]) {
      k.lathe("dark", [[0, -3], [0.7, -2.6], [0.7, 0.6], [0, 1.2]], [s * 2.3, 0, 0], [0, 0, 0], 12);
      k.box(s < 0 ? "red" : "green", 0.2, 0.2, 0.2, [s * 3.05, 0, 0]);
    }
  });
}

/** Windows are panes that show only outwards: from the rooms inside one looks through the hull, and boxes would float there.
 *  Highwatch, 310 m long: hangar with docking neck at +y, command deck, turning ring where
 *  people live, tanks, and far behind them the reactor with its radiators. */
export function buildStation(m: Materials): Station {
  const spin = buildRing().build(m, true, FINE.station);
  spin.userData.turns = true;
  const k = new Kit<Mat>(true);
  const flat: [number, number, number] = [Math.PI / 2, 0, 0];
  const around = (n: number, build: (i: number) => void) => {
    for (let i = 0; i < n; i++) k.within([0, 0, 0], [0, (i * 2 * Math.PI) / n, 0], () => build(i));
  };

  // Docking neck
  k.tube("shell", 6, 6, 60, [0, 80, 0]);
  k.lathe("steel", [[6, 110], [5, 111.6], [3.2, 112.2], [3.2, 114.4], [2.7, 114.6], [2.2, 114.6], [1.6, 113.4], [0, 113.4]]);
  k.torus("orange", 6.05, 0.28, [0, 108.4, 0], flat, 8);
  k.torus("dark", 3.2, 0.24, [0, 114.3, 0], flat, 8);
  around(12, (i) => {
    k.box(i % 3 ? "lamp" : "green", 0.3, 0.16, 0.3, [0, 112.1, 4.4]);
    for (const y of [96, 100, 104]) k.pane("window", 1.1, 0.7, [0, y, 6.06]);
  });

  // Hangar, open towards whoever arrives
  k.lathe("shell", [[31, 48], [31, 88], [30.7, 89.3], [29.6, 90], [28.4, 89.3], [28, 88]], [0, 0, 0], [0, 0, 0], 96);
  k.lathe("bay", [[28, 50], [28, 88.2]], [0, 0, 0], [0, 0, 0], 96);
  k.lathe("bay", [[28, 50], [6, 50.01]], [0, 0, 0], [0, 0, 0], 96);
  k.torus("orange", 31.05, 0.3, [0, 85.5, 0], flat, 8, 96);
  k.torus("dark", 31.05, 0.24, [0, 52, 0], flat, 8, 96);
  around(16, (i) => {
    k.box("panel", 0.7, 31, 0.3, [0, 69, 27.8]);
    k.box("steel", 0.5, 36, 0.7, [2.6, 69, 27.7]);
    k.box("lamp", 0.5, 0.3, 0.5, [0, 90, 29.6]);
    // Galleries above the hangar floor
    k.box("dark", 5.2, 0.3, 2.6, [5.4, 60, 26.6]);
    if (i % 4 !== 2) k.pane("window", 4, 1.6, [5.4, 62, 27.3], [0, Math.PI, 0]);
    // Crew quarters in the outer wall
    if (i % 4) for (const y of [58, 63]) k.pane("window", 5.6, 0.9, [0, y, 31.1]);
  });
  around(5, (i) => {
    k.torus("orange", 4.4, 0.14, [0, 50.2, 17.5], flat, 6, 40);
    if (i !== 2) shuttle(k, [0, 56, 17.5], i % 2 ? "orange" : "blue");
    k.box("lamp", 0.3, 0.2, 0.3, [4, 50.3, 13]);
  });

  // Command deck: the wide saucer under the hangar
  k.lathe("shell", [[17, 22], [22, 25.6], [32, 27.8], [44, 29.4], [48.6, 31.4], [50, 34], [48.6, 36.6], [44, 38.4], [35, 41.4], [31.4, 44.6], [31, 48.2]],
    [0, 0, 0], [0, 0, 0], 128);
  k.torus("dark", 49.75, 0.5, [0, 34, 0], flat, 8, 128);
  around(48, (i) => {
    if (i % 8) {
      k.pane("window", 4.6, 1, [0, 32.04, 49.04], [0.42, 0, 0]);
      if (i % 3) k.pane("window", 4.6, 1, [0, 35.96, 49.04], [-0.42, 0, 0]);
    }
    if (i % 4 === 0) k.box("panel", 0.5, 0.2, 5, [0, 39.6, 40.5], [0.32, 0, 0]);
  });
  // Dome of the search radar in front, antenna dish at the back
  k.within([0, 0, 0], [0, 0.4, 0], () => {
    k.lathe("shell", [[5.4, 0], [4.6, 1.8], [2.6, 3], [0, 3.4]], [0, 38.6, 41], [0, 0, 0], 32);
    k.torus("dark", 5.5, 0.3, [0, 38.6, 41], flat, 8, 40);
    for (const x of [-3, 0, 3]) k.rod("steel", [x, 30, -43], [x, 18 - Math.abs(x), -47], 0.14);
    k.lathe("shell", [[0, 0], [3, 0.5], [4.6, 1.8]], [0, 18, -43], [-2.4, 0, 0], 32);
  });

  // Fixed hub on both sides of the turning collar
  k.lathe("dark", [[17, -14], [17, 22]], [0, 0, 0], [0, 0, 0], 64);
  k.lathe("shell", [[17, 11.4], [21.4, 11.8], [22, 13], [22, 18], [17, 22.4]], [0, 0, 0], [0, 0, 0], 96);
  k.lathe("shell", [[12, -16.4], [21, -15.6], [22, -14.6], [22, -12.6], [17, -11.4]], [0, 0, 0], [0, 0, 0], 96);
  around(24, (i) => { if (i % 6) k.pane("window", 3.4, 0.9, [0, 15.5, 22.1]); });

  // Tanks: six in a ring around the spine
  around(6, (i) => {
    const cap = Array.from({ length: 21 }, (_, j) => {
      const t = (j / 20) * Math.PI - Math.PI / 2;
      return [9 * Math.cos(t), 9 * Math.sin(t) + (j > 10 ? 13 : -13)] as const;
    });
    k.lathe(i % 3 ? "shell" : "foil", cap, [0, -39.5, 18]);
    for (const y of [-52.5, -26.5]) {
      k.torus("dark", 9.05, 0.18, [0, y, 18], flat, 8, 48);
      k.rod("steel", [0, y, 3], [0, y, 9.4], 0.5, 10);
    }
    k.rod("steel", [2.2, -62, 6], [2.2, -17, 6], 0.35, 8);
  });
  k.lathe("shell", [[4, -68], [9, -66.6], [9.6, -65], [6, -62]]);

  // Spine: keeps the reactor away from the people
  k.tube("dark", 2.6, 2.6, 140, [0, -84, 0], [0, 0, 0], 24);
  k.truss("steel", -150, -64, 5, 0.22);
  for (const y of [-84, -107, -130]) {
    k.lathe("shell", [[7.4, -3], [8.6, -2.2], [8.6, 2.2], [7.4, 3]], [0, y, 0], [0, 0, 0], 48);
    around(4, () => k.box("lamp", 0.4, 0.2, 0.4, [0, y, 8.7]));
  }

  // Radiators: the reactor's waste heat has nowhere else to go
  around(4, () => {
    for (const y of [-71.4, -107, -142.6]) k.rod("steel", [0, y, 7], [0, y, 112], 0.45, 10);
    for (let p = 0; p < 7; p++) {
      for (const y of [-89.2, -124.8]) {
        k.box("radiator", 0.3, 34, 13.4, [0, y, 19 + p * 14.4], [0, 0, 0], 0.1);
        for (const e of [-1, 1]) k.box("steel", 0.5, 34, 0.24, [0, y, 19 + p * 14.4 + e * 6.8]);
      }
    }
    k.box("red", 0.6, 0.6, 0.6, [0, -71.4, 112.2]);
    k.box("red", 0.6, 0.6, 0.6, [0, -142.6, 112.2]);
  });

  // Reactor behind its shield
  k.lathe("dark", [[5, -154], [19, -153], [20, -151.6], [19, -150.4], [6, -148]], [0, 0, 0], [0, 0, 0], 72);
  k.lathe("shell", [[0, -190], [5, -189.4], [11, -186], [14, -180], [14, -168], [11, -161], [6, -156], [5, -153]], [0, 0, 0], [0, 0, 0], 72);
  k.torus("orange", 14.1, 0.35, [0, -168, 0], flat, 8, 72);
  k.torus("steel", 16.6, 0.9, [0, -174, 0], flat, 12, 72);
  around(6, () => {
    k.rod("steel", [0, -153, 16], [0, -174, 16.6], 0.4, 8);
    k.rod("steel", [0, -174, 14], [0, -174, 16.6], 0.5, 8);
    k.box("dark", 3, 7, 1.4, [0, -180, 14], [0, 0, 0], 0.3);
  });
  k.box("red", 0.7, 0.7, 0.7, [0, -190.4, 0]);

  clutter(k, 33, 22, 13, 17, 20);
  clutter(k, 34, 6, 92, 107, 26);
  clutter(k, 35, 14, -182, -166, 24);

  const group = k.build(m, true, FINE.station);
  const label = decal("HIGHWATCH", "#2a3442", 31.08, 5);
  label.position.y = 69;
  group.add(label, spin);
  return { group, spin };
}

/** The ring where people live. Its floor is outside; half of Earth's weight at 1.6 turns a minute. */
function buildRing(): Kit<Mat> {
  const k = new Kit<Mat>(true);
  const R = RING_M;
  const flat: [number, number, number] = [Math.PI / 2, 0, 0];
  // Rounded section, 30 m wide and 16 m high
  const section: [number, number][] = [[R + 8, 0]];
  for (const [y, z, from] of [[8.5, 1.5, 0], [8.5, -1.5, 1], [-8.5, -1.5, 2], [-8.5, 1.5, 3]] as const) {
    for (let j = 0; j <= 7; j++) {
      const a = ((from + j / 7) * Math.PI) / 2;
      section.push([R + z + 6.5 * Math.cos(a), y + 6.5 * Math.sin(a)]);
    }
  }
  section.push([R + 8, 0]);
  k.lathe("shell", section, [0, 0, 0], [0, 0, 0], 192);
  // Shield against dust under the floor, and a stripe on each face
  k.lathe("dark", [[R + 8, -9], [R + 8.7, -8], [R + 8.7, 8], [R + 8, 9]], [0, 0, 0], [0, 0, 0], 192);
  for (const y of [-15, 15]) k.torus("orange", R + 4.4, 0.22, [0, y - Math.sign(y) * 0.75, 0], flat, 6, 192);
  const rnd = random(4);
  const segments = 48;
  const length = (2 * Math.PI * R) / segments;
  for (let i = 0; i < segments; i++) {
    const a = (i * 2 * Math.PI) / segments;
    k.within([R * Math.sin(a), 0, R * Math.cos(a)], [0, a, 0], () => {
      // Two decks of windows on both faces
      for (const face of [-1, 1]) {
        for (const z of [-0.9, 1.5]) {
          for (let w = 0; w < 5; w++) {
            if (rnd() < 0.3) continue;
            k.pane("window", 3.4, 1.05, [(w - 2) * 4.1, face * 15.08, z], [-face * Math.PI / 2, 0, 0]);
          }
        }
      }
      // Glass roof over the gardens; between them the spokes come in
      if (i % 12 > 1 && i % 12 < 11) {
        k.box("garden", length - 1.2, 0.3, 11, [0, 0, -8.35], flat);
        for (const y of [-5.6, 0, 5.6]) k.box("steel", length + 0.4, 0.5, 0.5, [0, y, -8.45]);
        k.box("steel", 0.6, 11.6, 0.6, [length / 2, 0, -8.3]);
        for (const x of [-0.25, 0, 0.25]) k.box("steel", 0.25, 11.2, 0.3, [x * length, 0, -8.5]);
      }
      k.box("dark", 0.5, 30.2, 0.4, [length / 2, 0, 5.4]);
      if (i % 6 === 0) {
        for (const face of [-1, 1]) k.box("lamp", 0.5, 0.3, 0.5, [length / 2, face * 15.1, 4]);
      }
    });
  }
  for (let i = 0; i < 4; i++) {
    k.within([0, 0, 0], [0, (i * Math.PI) / 2, 0], () => {
      k.within([0, 0, 0], flat, () => {
        k.lathe("shell", [[7.6, 20], [6, 27], [4.6, 40], [4.2, 91], [4.6, 142], [6, 155], [8, 163]], [0, 0, 0], [0, 0, 0], 40);
        for (const y of [44, 91, 138]) k.torus("dark", 4.5, 0.3, [0, y, 0], flat, 8, 40);
        // Lift shaft with windows
        for (let j = 0; j < 9; j++) {
          for (const s of [-1, 1]) k.pane("window", 0.9, 5, [0, 49 + j * 10.5, s * 4.35], [0, s > 0 ? 0 : Math.PI, 0]);
        }
      });
    });
  }
  k.lathe("shell", [[17, -11], [21.6, -10.4], [22.6, -9], [22.6, 9], [21.6, 10.4], [17, 11]], [0, 0, 0], [0, 0, 0], 96);
  k.torus("orange", 22.65, 0.3, [0, 0, 0], flat, 8, 96);
  return k;
}

/** The freight depot Longshore: tanks and containers along a spine, docking port at +y. Its
 *  outline for contacts is in the core (sim::station, `solids`). */
export function buildLongshore(m: Materials): THREE.Group {
  const k = new Kit<Mat>(true);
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
  const group = k.build(m, true, FINE.station);
  const label = decal("LONGSHORE", "#2a3442", 4.46, 1.3);
  label.position.y = 21;
  group.add(label);
  return group;
}

/** Attack drone, 26 m long, nose along x: a gun with engine, tanks and radiators around it. */
export function buildDrone(m: Materials): THREE.Group {
  const k = new Kit<Mat>(true);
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

/** From the middle of a guided missile to its nozzle, m. */
export const MISSILE_TAIL = 2.6;

/** Guided missile, 5.2 m long and 0.6 m thick, nose along x. Seeker, warhead, two tanks, engine; it steers
 *  by its swivelling nozzle and by small jets behind the nose, since there is no air for fins. */
export function buildMissile(m: Materials): THREE.Group {
  const k = new Kit<Mat>(true);
  // Seeker behind glass, warhead with its warning band
  k.lathe("glass", [[0.17, 2.38], [0.15, 2.5], [0.09, 2.58], [0, 2.6]], [0, 0, 0], [0, 0, 0], 20);
  k.lathe("gun", [[0.3, 1.72], [0.285, 1.95], [0.23, 2.2], [0.17, 2.39]], [0, 0, 0], [0, 0, 0], 24);
  k.tube("armor", 0.3, 0.3, 0.72, [0, 1.36, 0], [0, 0, 0], 24);
  k.tube("orange", 0.304, 0.304, 0.1, [0, 1.16, 0], [0, 0, 0], 24);
  // Ring of jets that turn it, and two cable ducts along the tanks
  k.tube("dark", 0.31, 0.31, 0.2, [0, 0.9, 0], [0, 0, 0], 24);
  k.lathe("hull", [[0.29, 0.8], [0.3, 0.74], [0.3, -0.56], [0.285, -0.62]], [0, 0, 0], [0, 0, 0], 24);
  k.lathe("hull", [[0.285, -0.66], [0.3, -0.72], [0.3, -1.78], [0.27, -1.9]], [0, 0, 0], [0, 0, 0], 24);
  k.tube("steel", 0.28, 0.28, 0.06, [0, -0.64, 0], [0, 0, 0], 24);
  k.tube("orange", 0.303, 0.303, 0.05, [0, 0.4, 0], [0, 0, 0], 24);
  for (let i = 0; i < 4; i++) {
    k.within([0, 0, 0], [0, (i * Math.PI) / 2, 0], () => {
      k.tube("nozzle", 0.05, 0.03, 0.05, [0, 0.9, 0.325], [Math.PI / 2, 0, 0], 10);
      if (i % 2 === 0) k.box("dark", 0.07, 2.4, 0.05, [0, -0.5, 0.31], [0, 0, 0], 0.015);
      // Struts from the last tank to the engine
      k.rod("steel", [0.17, -1.85, 0.17], [0.08, -2.12, 0.08], 0.016, 6);
    });
  }
  k.tube("gold", 0.12, 0.15, 0.24, [0, -2.02, 0], [0, 0, 0], 18);
  k.lathe("nozzle", [[0.26, -MISSILE_TAIL], [0.235, -2.46], [0.19, -2.32], [0.12, -2.19], [0.075, -2.12]], [0, 0, 0], [0, 0, 0], 24);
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
