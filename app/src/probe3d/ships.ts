// What the picture has to know about each class of ships: its model and where engines, side
// engines, wounds and guns sit on it. What a ship can do and where its port is comes from the
// core. Everything is in the model's axes (nose along y, top along -x) unless it says otherwise.
import * as THREE from "three/webgpu";

import { type Hardpoint, type ShipFacts, shipFacts, ShipModel } from "@/core/sortie";

import { ALBATROSS_BLOCKS, ALBATROSS_ENGINES, ALBATROSS_GUN, ALBATROSS_TUBE, buildAlbatross, BLADE, BRIDGE, CHIN, FREIGHT, HOUSE } from "./albatross";
import { WOUND_PLACES, type WoundPlace } from "./damage";
import { BODY, buildHeron, HERON_BLOCKS, HERON_ENGINES, HERON_GUN, HERON_TUBE, KEEL, SAIL } from "./heron";
import { type Section, side } from "./hulls";
import type { V3 } from "./kit";
import { KESTREL_GUN, KESTREL_TUBE, buildShip, buildWounds, buildWreck, burnt, type Materials, SHIP_NOZZLE_Y, shipNozzles, type WreckPart } from "./models";
import type { Nozzle } from "./plumes";

export interface Mount {
  at: THREE.Vector3;
  /** Away from the hull, length 1. */
  out: THREE.Vector3;
}

export interface ShipLook {
  model: ShipModel;
  name: string;
  build: (m: Materials) => THREE.Group;
  /** From the middle to the port at the nose, m. */
  port: number;
  /** Main engine and side engines at their most, m/s². */
  enginePush: number;
  sidePush: number;
  /** Main engines, and how big their flames are; 1 is the Kestrel's. */
  engines: Nozzle[];
  flame: number;
  /** Side engines, how big their puffs are, and how far from the middle they sit, m. */
  jets: Nozzle[];
  jet: number;
  arm: number;
  /** Where hits show, and how big the holes are. */
  wounds: readonly WoundPlace[];
  leaks: Nozzle[];
  hole: number;
  /** To which block of thrusters each side engine belongs, by the core's numbers. */
  blocks: readonly number[];
  /** Turrets of the point defence and missile tubes, in the ship's axes (x nose, y up, z right), and their sizes. */
  guns: readonly Mount[];
  gun: number;
  tubes: readonly Mount[];
  tube: number;
  /** How much farther away than for a Kestrel the camera stands. */
  back: number;
  /** How big its end is. */
  blast: number;
  /** Behind the windows of the bridge, in the ship's axes: from here one sees out, over the own bow. */
  seat: THREE.Vector3;
}

const BACK = new THREE.Vector3(0, -1, 0);

/** The hulls of Heron and Albatross are built with the top along x; in the game it is -x. */
const turned = ([x, y, z]: V3): V3 => [-x, y, -z];

/** Four nozzles around each block of side engines. */
function blockJets(blocks: readonly V3[], out: number): Nozzle[] {
  return blocks.flatMap(([x, y, z]) => ([[0, 1, 0], [0, -1, 0], [Math.sign(x), 0, 0], [0, 0, Math.sign(z)]] as V3[]).map((d) => ({
    at: new THREE.Vector3(...turned([x + d[0] * out, y + d[1] * out, z + d[2] * out])), blow: new THREE.Vector3(...turned(d)),
  })));
}

/** A wound on the side `s` of a hull at `y` and height `x`. */
function onSide(hull: readonly Section[], y: number, x: number, s: 1 | -1): WoundPlace {
  const { z, out } = side(hull, y, x);
  const n = Math.hypot(...out);
  return { at: turned([x, y, s * (z + 0.7)]), out: turned([out[0] / n, out[1] / n, (s * out[2]) / n]) };
}

const KESTREL = {
  name: "Kestrel", build: (m: Materials) => buildShip(m, "Kestrel"),
  engines: [{ at: new THREE.Vector3(0, SHIP_NOZZLE_Y + 1, 0), blow: BACK }], flame: 1,
  jets: shipNozzles(), jet: 1, arm: 13, wounds: WOUND_PLACES, hole: 1,
  gun: KESTREL_GUN, tube: KESTREL_TUBE, back: 1, blast: 1, seat: new THREE.Vector3(24.6, 3.6, 0),
};

const HERON = {
  name: "Heron", build: (m: Materials) => buildHeron(m, "Heron"),
  engines: HERON_ENGINES.map(({ z, size }) => ({ at: new THREE.Vector3(0, -45.8 - 22 * size, -z), blow: BACK })), flame: 1.6,
  jets: blockJets(HERON_BLOCKS, 1.3), jet: 1.7, arm: 40,
  wounds: [
    onSide(BODY, -4, 5, 1), onSide(SAIL, 6, 11, -1), onSide(KEEL, 9, -5.6, -1), onSide(BODY, -36, 5, -1),
    onSide(SAIL, -14, 12, 1), onSide(BODY, 18, 4.6, -1), onSide(KEEL, -20, -8, 1), onSide(SAIL, 24, 7, 1),
  ],
  hole: 1.5, gun: HERON_GUN, tube: HERON_TUBE, back: 1.85, blast: 1.7, seat: new THREE.Vector3(23.4, 10.6, 0),
};

const ALBATROSS = {
  name: "Albatross", build: (m: Materials) => buildAlbatross(m, "Albatross"),
  engines: ALBATROSS_ENGINES.map((at) => ({ at: new THREE.Vector3(...turned(at)).setY(at[1] + 1), blow: BACK })), flame: 1.5,
  jets: blockJets(ALBATROSS_BLOCKS, 1.9), jet: 2.3, arm: 70,
  wounds: [
    onSide(BRIDGE, 30, 20, 1), onSide(BLADE, -20, 11, -1), onSide(FREIGHT, 2, -23, -1), onSide(HOUSE, -30, 19, 1),
    onSide(CHIN, 50, 3, -1), onSide(BLADE, 40, 10.6, 1), onSide(FREIGHT, -18, -20, 1), onSide(HOUSE, -16, 22, -1),
  ],
  hole: 1.9, gun: ALBATROSS_GUN, tube: ALBATROSS_TUBE, back: 2.6, blast: 2.3, seat: new THREE.Vector3(50, 28.4, 0),
};

const LOOKS = { [ShipModel.Kestrel]: KESTREL, [ShipModel.Heron]: HERON, [ShipModel.Albatross]: ALBATROSS };
const known = new Map<ShipModel, ShipLook>();

export function lookOf(model: ShipModel): ShipLook {
  let look = known.get(model);
  if (!look) {
    const facts = shipFacts().find((f: ShipFacts) => f.model === model)!;
    const own = LOOKS[model];
    const mounts = (all: readonly Hardpoint[]): Mount[] => all.map(({ at, out }) => ({
      at: new THREE.Vector3(at.x, at.y, at.z), out: new THREE.Vector3(out.x, out.y, out.z),
    }));
    // The block a nozzle sits on: the nearest one. The model's top is -x, its nose y.
    const block = ({ at }: Nozzle) => {
      const far = facts.jets.map((j) => Math.hypot(at.y - j.x, -at.x - j.y, at.z - j.z));
      return far.indexOf(Math.min(...far));
    };
    look = {
      ...own, guns: mounts(facts.guns), tubes: mounts(facts.tubes), blocks: own.jets.map(block), model, port: facts.portM, enginePush: facts.engineMPerS2, sidePush: facts.sideMPerS2,
      leaks: own.wounds.map(({ at, out }) => ({ at: new THREE.Vector3(...at), blow: new THREE.Vector3(...out) })),
    };
    known.set(model, look);
  }
  return look;
}

/** Most nozzles of a kind that any class has. */
export const MOST_ENGINES = 3;

/** Flames of main engines, for a Kestrel; `Plumes.place` makes them fit others. */
export const FLAME = {
  length: 90, spread: 0.42, focus: 34, throat: 1.2, power: 11, speed: 260, glow: "#6f9cff", glowPower: 7, glowReach: 5,
} as const;

/** Builds each model once and hands out copies that share it. */
export class Shipyard {
  private readonly hulls = new Map<ShipModel, THREE.Group>();
  private readonly holes = new Map<ShipModel, THREE.Group>();

  constructor(private readonly materials: Materials) {}

  private static once(all: Map<ShipModel, THREE.Group>, look: ShipLook, build: () => THREE.Group): THREE.Group {
    let g = all.get(look.model);
    if (!g) all.set(look.model, g = build());
    return g;
  }

  hull(look: ShipLook): THREE.Group {
    return Shipyard.once(this.hulls, look, () => look.build(this.materials)).clone();
  }

  /** One hole for every place, to copy. */
  wounds(look: ShipLook): THREE.Group {
    return Shipyard.once(this.holes, look, () => buildWounds(this.materials, look.wounds, look.hole));
  }

  wreck(look: ShipLook): WreckPart[] {
    if (look.model === ShipModel.Kestrel) return buildWreck(this.materials);
    return shatter(this.hull(look), burnt(this.materials), this.materials, look.port);
  }
}

/** Tears a model into pieces: slices across it, the outer parts of the stern for themselves. The
 *  pieces share the corners of the model, each only has a list of its own triangles. */
function shatter(hull: THREE.Group, dark: Materials, m: Materials, half: number): WreckPart[] {
  const names = new Map(Object.entries(m).map(([name, material]) => [material as THREE.Material, name as keyof Materials]));
  const cells = new Map<string, { group: THREE.Group; box: THREE.Box3 }>();
  hull.updateMatrixWorld(true);
  const a = new THREE.Vector3();
  hull.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const name = names.get(o.material as THREE.Material);
    if (!name || o.userData.fine) return;
    const from = o.geometry as THREE.BufferGeometry;
    const pos = from.getAttribute("position");
    const index = from.index!;
    const lists = new Map<string, { list: number[]; box: THREE.Box3 }>();
    // Every corner once: a big ship has a hundred thousand triangles, and a phone would stop for them.
    const at = new Float32Array(3 * pos.count);
    for (let i = 0; i < pos.count; i++) a.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).toArray(at, 3 * i);
    for (let i = 0; i < index.count; i += 3) {
      const ids = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      const [p, q, r] = ids.map((id) => 3 * id);
      const y = (at[p + 1] + at[q + 1] + at[r + 1]) / 3;
      const z = (at[p + 2] + at[q + 2] + at[r + 2]) / 3;
      // A ragged edge: neighbours do not agree about where it runs.
      const slice = Math.floor(((y / half + 1) * 2.5) + 0.12 * Math.sin(z * 1.7 + at[p] * 2.3));
      const key = slice < 2 && Math.abs(z) > 0.17 * half ? `${slice > 0 ? 1 : 0}${Math.sign(z)}` : `${Math.min(4, Math.max(0, slice))}`;
      let cell = lists.get(key);
      if (!cell) lists.set(key, cell = { list: [], box: new THREE.Box3() });
      cell.list.push(...ids);
      for (const k of [p, q, r]) cell.box.expandByPoint(a.fromArray(at, k));
    }
    for (const [key, { list, box }] of lists) {
      const g = new THREE.BufferGeometry();
      for (const n of Object.keys(from.attributes)) g.setAttribute(n, from.getAttribute(n));
      g.setIndex(list);
      const mesh = new THREE.Mesh(g, dark[name]);
      mesh.matrix.copy(o.matrixWorld);
      mesh.matrixAutoUpdate = false;
      mesh.receiveShadow = true;
      let part = cells.get(key);
      if (!part) cells.set(key, part = { group: new THREE.Group(), box: new THREE.Box3() });
      part.group.add(mesh);
      part.box.union(box);
    }
  });
  return [...cells.values()].map(({ group, box }) => {
    const middle = box.getCenter(new THREE.Vector3());
    for (const mesh of group.children) mesh.matrix.premultiply(new THREE.Matrix4().makeTranslation(-middle.x, -middle.y, -middle.z));
    return { group, middle };
  });
}

