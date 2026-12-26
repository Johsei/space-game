// Ships and stations from inside, as the player walks through them (AP-41): which rooms are to be seen, their
// doors, lifts, lamps and people. The core says where everybody is and how the places lie to each other
// (sim::inside, sim::visit); the rooms are built from the same plans.
import * as THREE from "three/webgpu";

import { type BoatView, type FootView, type GunShot, type NearPerson, type NearPlace, PersonRole, type PlanBreach, RoomKind, shipPlan, ShipModel, SortieStation, stationPlan } from "@/core/sortie";
import { FIGURES } from "@/flight/setup";
import { SHIP_NAME, STATION_NAME } from "@/flight/words";

import { punch } from "../breach";
import { buildCabinMaterials, type CabinMat, type cabinSurfaces, glassMaterial } from "../cabin";
import type { Ink } from "../bridge/paint";
import { holoCone, holoGlobe } from "../holo";
import { detail, forget, Kit } from "../kit";
import { seam } from "../lines";
import type { People } from "../people/person";
import { Things } from "../people/things";
import { qualityOf, type QualityKey } from "../quality";
import { Board } from "./board";
import type { RoomMat } from "./furniture";
import { type Cell, cellAt, layout, type Layout, type Portal, seen, toRoom, turnedAbout, type V3 } from "./layout";
import { type Glow, Lit } from "./light";
import { buildRoom, type Built, hasWindows, PORT_WALL, ROOM_NAME, type Taste } from "./rooms";
import { buildHole, DEEPEST, HOLE, layPlate, MIDDLE, Skirmish, type Wound } from "./skirmish";
import { OwnBody, type Seat, type Someone, Walkers, type Weapon } from "./walkers";

/** How the rooms of a ship or station look. */
export interface Style extends Taste {
  tint: Partial<Record<CabinMat, string>>;
  ink: Ink;
}

/** The hulls of the stations around their axis, as in `buildStation` and `buildLongshore` (models.ts): place along it and radius, m.
 *  Behind Highwatch's hangar floor (50 m) one would look past it into the rooms below. */
const HULL: Partial<Record<SortieStation, readonly (readonly [number, number])[]>> = {
  [SortieStation.Highwatch]: [[22, 17], [25.6, 22], [27.8, 32], [29.4, 44], [31.4, 48.6], [34, 50], [36.6, 48.6], [38.4, 44], [41.4, 35], [44.6, 31.4], [48.2, 31], [54, 31], [54.01, 6], [110, 6]],
  [SortieStation.Longshore]: [[16, 4.4], [31.6, 4.4]],
};

export const STATIONS: Record<SortieStation, Style & { cloth: readonly string[] }> = {
  [SortieStation.Carillon]: {
    wall: "pale", low: "base", floor: "black", deck: "#a9adb0", base: "#5f6a76", cool: "#f0f4fa", warm: "#ffe0b8", tint: { panel: "#8c97a5", pale: "#d2d1cb", strip: "#6fd2ff", leather: "#7a4a2c" },
    ink: { top: "#0a2233", back: "#05101a", line: "#2f6d8c", dim: "#8ab8cc", text: "#eefaff", accent: "#7fdcff" }, cloth: ["#2f4a66", "#5b4a3a", "#3f5a4c", "#6a3b34", "#4a4d55"],
  },
  [SortieStation.Highwatch]: {
    wall: "pale", low: "base", floor: "leather", deck: "#9ba4a8", base: "#51605f", cool: "#eff4fa", warm: "#ffe6c4", tint: { panel: "#808b97", pale: "#c2c6ca", strip: "#8fe3c0", leather: "#33404a" },
    ink: { top: "#08241e", back: "#03110d", line: "#2b7a62", dim: "#7fbfa8", text: "#eafff6", accent: "#7dffc4" }, cloth: ["#26564a", "#3a4656", "#26564a", "#55504a"],
  },
  [SortieStation.Longshore]: {
    wall: "panel", low: "base", floor: "black", deck: "#8f8878", base: "#5c5342", cool: "#fff0d8", warm: "#ffd49a", tint: { panel: "#8f8574", pale: "#a39c8c", strip: "#ffb347", orange: "#d9861f" },
    ink: { top: "#251a05", back: "#110b02", line: "#80601f", dim: "#c7a462", text: "#fff0cf", accent: "#ffc04d" }, cloth: ["#7a5a24", "#4a4438", "#7a5a24"],
  },
};

export const TASTES: Record<ShipModel, Taste> = {
  [ShipModel.Kestrel]: { wall: "pale", low: "base", floor: "black", deck: "#7f8790", base: "#3d4753", cool: "#e8f0fa", warm: "#ffdcb0" },
  [ShipModel.Heron]: { wall: "panel", low: "base", floor: "black", deck: "#6d6a66", base: "#34383d", cool: "#ffe6c8", warm: "#ffc98a" },
  [ShipModel.Albatross]: { wall: "pale", low: "base", floor: "leather", deck: "#a7adb3", base: "#5a6876", cool: "#eef4fa", warm: "#ffe2bd" },
};

/** What a ship's class brings along from its bridge (bridge.ts). */
export interface ClassStyle {
  tint: Partial<Record<CabinMat, string>>;
  ink: Ink;
  cloth: string;
}

/** The part of a bridge that belongs to the plan of the ship. */
export interface BridgePlace {
  /** Origin of the bridge's room in the plan's room axes. */
  at: V3;
  seat: Seat;
}

/** What the rooms need to know besides the core's view. */
export interface Afoot {
  foot: FootView;
  /** Where the feet are, softened between two steps of the core. */
  at: { x: number; y: number; z: number };
  ship: number;
  model: ShipModel;
  figure: number;
  /** Looks of the other players by the number of their ship. */
  figures: (ship: number) => number;
  /** Shots with handguns since the last picture, and the pods and suits at hulls (E-064). */
  shots: readonly GunShot[];
  boats: readonly BoatView[];
  /** The player comes through the hole that this pod or suit has made, 0..1. */
  enters?: { boat: number; ship: number; t: number };
  /** The crew of this ship is, or was, on the other side. */
  hostile: (ship: number) => boolean;
  /** The gun of the player, while it is in the hand. */
  weapon?: Weapon;
}

/** What enemies wear: dark, also their suits, so that nobody takes them for friends. */
const FOE = { cloth: "#4a2024", mark: "#d0342c", suitCloth: "#3a3b41" };

/** All of one kind share their rooms. */
interface Kind {
  taste: Style;
  layout: Layout;
  mats: Record<RoomMat, THREE.Material>;
  board: Board;
  built: Map<number, Built>;
  leaves: Map<string, THREE.Group>;
  breaches: readonly PlanBreach[];
  /** What is in and behind a hole, by its place and by pod or suit. */
  holes: Map<string, THREE.Group>;
  cloth: readonly string[];
  name: string;
  free: () => void;
}

interface Door {
  portal: Portal;
  mid: V3;
  open: number;
  wanted: number;
  group: THREE.Group;
  leaves: [THREE.Object3D, THREE.Object3D];
}

/** A hole in the hull: what is behind it, and the walls as they were and as they are with it. */
interface Hole {
  group: THREE.Object3D;
  cell?: number;
  pod: boolean;
  walls: { mesh: THREE.Mesh; whole: THREE.BufferGeometry; cut: THREE.BufferGeometry }[];
  shown: boolean;
  /** When it was opened before the player's eyes, s of the own clock. */
  since?: number;
}

interface Place {
  key: string;
  kind: Kind;
  model?: ShipModel;
  root: THREE.Group;
  cells: (THREE.Object3D | undefined)[];
  doors: Door[];
  discs: THREE.Object3D[];
  /** Of the hull, by the number of the pod or suit. */
  holes: Map<number, Hole>;
  /** Those who sit at their desks there, if nobody else is on that bridge. */
  crew?: THREE.Object3D;
  ship?: number;
  angle: number;
  at: V3;
  /** The player's ship: its lamps turn red when somebody shoots. */
  own: boolean;
  /** Light of every room, as soon as something in it needs it. */
  lits: Lit[];
}

/** Doors open for somebody at this distance, m, and take so long, s. */
const NEAR_DOOR = 2.1;
const DOOR_S = 0.42;
/** Small parts are drawn from this distance on, m, times the share of the quality. */
const FINE = 17;

/** The edge of a fresh hole glows for so long, s, and to climb through takes so long. */
const EDGE_S = 6;
const CLIMB_S = 0.9;

const hashed = (n: number, m: number) => ((n * 7919 + 13) % 104729) % m;

export class Interior {
  readonly group = new THREE.Group();
  private readonly seam = seam(true);
  private readonly groove = seam(false);
  /** Of what is seen now: whether anything shows the outside, and whether the own bridge is among it. */
  windows = true;
  /** The Sun shines into the room where the player is. */
  sunny = true;
  bridge = true;
  /** From the axes of the own bridge's room to those of the scene. */
  readonly home = new THREE.Matrix4();
  /** Of the scene from the axes of the place where the player is, m. */
  readonly offset = new THREE.Vector3();
  private readonly kinds = new Map<string, Kind>();
  private readonly known = new Map<string, Place>();
  /** Those around the player now, the one they are in first. */
  private near: readonly NearPlace[] = [];
  private places: readonly Place[] = [];
  private readonly walkers: Walkers;
  private readonly body: OwnBody;
  private readonly things = new Things();
  private readonly skirmish = new Skirmish();
  /** What the player wears, like the whole crew: 0 uniform, 1 suit. */
  dressed = 0;
  private readonly glass = glassMaterial();
  private readonly land: THREE.Texture;
  private readonly globes: THREE.Object3D[] = [];
  private cell = -1;
  private here = "";

  constructor(people: People, private readonly quality: QualityKey, private readonly surfaces: ReturnType<typeof cabinSurfaces>,
    private readonly classes: Record<ShipModel, ClassStyle>, private readonly bridges: (m: ShipModel) => BridgePlace,
    private readonly furnish: (m: ShipModel, board: Board) => THREE.Object3D, stirred: () => void, private readonly glow: Glow) {
    this.walkers = new Walkers(people, quality, this.things);
    this.body = new OwnBody(people, quality, stirred, this.things);
    this.land = new THREE.TextureLoader().load("/textures/earth-land.png");
    this.group.add(this.walkers.group, this.body.group, this.skirmish.group, this.rack);
    // Drawn once before anybody needs them.
    this.rack.add(this.things.make("gun"), this.things.make("cup"));
    this.rack.scale.setScalar(1e-4);
  }

  /** Pods and suits whose cut the player has seen: they see it open, too. */
  private readonly watched = new Set<number>();
  /** Boarders on their way in, and since when. */
  private readonly entering = new Map<string, number>();
  private clock = 0;

  /** Stands there only to be made ready, see `expect`. */
  private model?: THREE.Group;

  /** What people take into their hands, too small to be seen. */
  private readonly rack = new THREE.Group();

  /** To find out what they cost: nobody moves. */
  still = false;

  get persons(): THREE.Object3D[] {
    return [this.walkers.group, this.body.group];
  }

  /** Ship or station and the room, in words. */
  get whereabouts(): string {
    const p = this.known.get(this.here);
    const c = p?.kind.layout.cells[this.cell];
    return p && c ? `${p.kind.name} · ${ROOM_NAME[c.kind] ?? ""}` : "";
  }

  private kind(near: Pick<NearPlace, "station" | "model">): Kind {
    const { station, model } = near;
    const key = station !== undefined ? `station-${station}` : `ship-${model}`;
    let k = this.kinds.get(key);
    if (k) return k;
    const { tint, ink, ...rest } = station !== undefined ? STATIONS[station] : { ...TASTES[model!], ...this.classes[model!] };
    const { materials, dispose } = buildCabinMaterials(qualityOf(this.quality).texels, tint, this.surfaces);
    const board = new Board(ink);
    const { map, normalMap, orm } = this.surfaces.smooth;
    const coat = (color: string, roughness: number) => new THREE.MeshStandardMaterial({ color, map, normalMap, normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: orm, aoMap: orm, roughness, metalness: 0.1 });
    const [deck, base] = [coat(rest.deck, 0.8), coat(rest.base, 1)];
    const leaf = new THREE.MeshStandardMaterial({ color: "#4a8238", roughness: 0.6, side: THREE.DoubleSide });
    const plan = station !== undefined ? stationPlan(station) : shipPlan(model!);
    k = {
      taste: { ...rest, tint, ink, hull: station === undefined ? undefined : HULL[station] }, layout: layout(plan), breaches: plan.breaches, holes: new Map(), board,
      mats: { ...materials, leaf, deck, base, screen: board.material, seam: this.seam, groove: this.groove }, built: new Map(), leaves: new Map(),
      cloth: typeof rest.cloth === "string" ? [rest.cloth] : rest.cloth, name: station !== undefined ? STATION_NAME[station] : SHIP_NAME[model!],
      free: () => {
        dispose();
        board.dispose();
        for (const m of [leaf, deck, base]) m.dispose();
      },
    };
    this.kinds.set(key, k);
    return k;
  }

  /** What stands over the door from one room into another. */
  private title(k: Kind, p: Portal, from: Cell): string {
    const other = p.cells[0] === from.index ? p.cells[1] : p.cells[0];
    if (other === undefined) return "Ausgang";
    const c = k.layout.cells[other];
    if (from.kind === RoomKind.Hall) return `Liegeplatz ${p.arm + 1}`;
    // From a corridor one wants to know what comes at its end.
    if (c.kind === RoomKind.Corridor || c.kind === RoomKind.Gallery) {
      const back = Math.hypot(c.a[0], c.a[2]) + Math.hypot(c.b[0], c.b[2]) < Math.hypot(from.a[0], from.a[2]) + Math.hypot(from.b[0], from.b[2]);
      return back ? (k.layout.cells.some((x) => x.kind === RoomKind.Hall) ? "Zur Halle" : "Weiter ins Innere") : "Zur Schleuse";
    }
    return ROOM_NAME[c.kind] ?? "";
  }

  private leaf(k: Kind, p: Portal): THREE.Group {
    const key = `${p.kind} ${p.half} ${p.high}`;
    let g = k.leaves.get(key);
    if (g) return g;
    // The right one, its edge at x = 0; the left one is the same turned around
    const kit = new Kit<RoomMat>();
    const [w, h] = [p.half + 0.01, p.high];
    const port = p.kind === "port";
    const mat = port ? "orange" : "panel";
    kit.box(mat, w, h, 0.055, [w / 2, h / 2, 0], [0, 0, 0], 0.012);
    for (const s of [1, -1]) {
      kit.box("black", w * 0.7, h * 0.3, 0.012, [w * 0.52, h * 0.66, s * 0.029], [0, 0, 0], 0.004);
      kit.box(port ? "black" : "orange", w * 0.8, 0.05, 0.012, [w * 0.5, h * 0.42, s * 0.029]);
      kit.box("strip", 0.008, h * 0.86, 0.008, [0.03, h / 2, s * 0.029]);
      kit.rod("steel", [w * 0.24, h * 0.32, s * 0.06], [w * 0.24, h * 0.52, s * 0.06], 0.012, 8);
      if (port) for (let i = 0; i < 4; i++) kit.box("black", w * 0.9, 0.05, 0.014, [w * 0.5, 0.12 + i * 0.11, s * 0.029], [0, 0, 0.5]);
    }
    g = kit.build(k.mats);
    k.leaves.set(key, g);
    return g;
  }

  private place(near: NearPlace, own: boolean): Place {
    const key = near.station !== undefined ? `station-${near.station}` : `ship-${near.ship}-${near.model}`;
    let p = this.known.get(key);
    if (!p) {
      const kind = this.kind(near);
      const { layout: l } = kind;
      const root = new THREE.Group();
      const doors = l.portals.filter((x) => x.kind !== "gap").map((portal): Door => {
        const { from, to } = portal;
        const c = l.cells[portal.cells[0]];
        const port = portal.kind === "port";
        const way = port ? c.way : [to[0] - from[0], to[2] - from[2]];
        const back = port ? PORT_WALL * 0.35 : 0;
        const mid: V3 = port ? [from[0] - way[0] * back, from[1], from[2] - way[1] * back] : [(from[0] + to[0]) / 2, Math.max(from[1], to[1]), (from[2] + to[2]) / 2];
        const group = new THREE.Group();
        const leaf = this.leaf(kind, portal);
        const [one, two] = [leaf.clone(), leaf.clone()];
        two.rotation.y = Math.PI;
        group.add(one, two);
        group.position.set(...mid);
        group.rotation.y = Math.atan2(way[0], way[1]);
        root.add(group);
        return { portal, mid, open: 0, wanted: 0, group, leaves: [one, two] };
      });
      const discs: THREE.Object3D[] = [];
      if (l.lift) discs.push(...this.shaft(kind, l, root));
      p = { key, kind, model: near.model, ship: near.ship, root, cells: [], doors, discs, holes: new Map(), angle: 0, at: [0, 0, 0], own, lits: [] };
      for (const d of doors) d.group.userData.lit = this.lit(p, d.portal.cells[0]);
      const stops = l.cells.filter((c) => c.lift);
      discs.forEach((o, i) => {
        const y = l.lift!.stops[i] ?? 0;
        const c = stops.reduce((a, b) => (Math.abs(b.a[1] - y) < Math.abs(a.a[1] - y) ? b : a));
        o.userData.lit = this.lit(p!, c.index);
      });
      this.known.set(key, p);
      this.group.add(root);
    }
    p.angle = near.angleRad;
    p.at = toRoom(near.at);
    return p;
  }

  /** The light of a room, in the axes in which it was worked out. */
  private lit(p: Place, index: number): Lit {
    let lit = p.lits[index];
    if (lit) return lit;
    const c = p.kind.layout.cells[index];
    const frame = new THREE.Object3D();
    frame.rotation.y = c.angle;
    if (c.kind === RoomKind.Bridge) frame.position.set(...this.bridges(p.model!).at);
    p.root.add(frame);
    frame.updateWorldMatrix(true, false);
    const key = c.kind === RoomKind.Bridge ? `bridge-${p.model}` : `${p.model === undefined ? p.key : `ship-${p.model}`}/${c.like}`;
    return (p.lits[index] = new Lit(key, frame, p.own ? this.glow : undefined));
  }

  /** Platform at every stop, and the shaft between them. */
  private shaft(k: Kind, l: Layout, root: THREE.Group): THREE.Object3D[] {
    const { at, radius: r, stops } = l.lift!;
    const disc = new Kit<RoomMat>();
    disc.lathe("panel", [[0, -0.1], [r * 0.8, -0.1], [r - 0.01, -0.04], [r - 0.01, 0], [0, 0.002]], [0, 0, 0], [0, 0, 0], 40);
    disc.torus("strip", r * 0.86, 0.007, [0, 0.004, 0], [Math.PI / 2, 0, 0], 6, 48);
    disc.torus("orange", r - 0.03, 0.01, [0, 0.002, 0], [Math.PI / 2, 0, 0], 6, 48);
    const floor = disc.build(k.mats);
    const walls = new Kit<RoomMat>();
    for (let i = 0; i + 1 < stops.length; i++) {
      const below = l.cells.filter((c) => c.lift?.up).sort((a, b) => Math.abs(a.a[1] - stops[i]) - Math.abs(b.a[1] - stops[i]))[0];
      const [y0, y1] = [stops[i] + (below?.high ?? 2.2), stops[i + 1]];
      if (y1 - y0 < 0.1) continue;
      walls.tube("panel", r + 0.06, r + 0.06, y1 - y0, [at[0], (y0 + y1) / 2, at[2]], [0, 0, 0], 40, true);
      const n = Math.max(1, Math.round((y1 - y0) / 1.6));
      for (let j = 0; j < n; j++) walls.torus("white", r + 0.045, 0.014, [at[0], y0 + ((j + 0.5) * (y1 - y0)) / n, at[2]], [Math.PI / 2, 0, 0], 6, 40);
      for (const a of [0.6, 2.2, 3.8, 5.4]) walls.rod("steel", [at[0] + (r + 0.03) * Math.sin(a), y0, at[2] + (r + 0.03) * Math.cos(a)], [at[0] + (r + 0.03) * Math.sin(a), y1, at[2] + (r + 0.03) * Math.cos(a)], 0.02, 8);
    }
    const tube = walls.build(k.mats, false);
    root.add(tube);
    const discs = stops.map((y) => {
      const d = floor.clone();
      d.position.set(at[0], y, at[2]);
      root.add(d);
      return d;
    });
    return [...discs, tube];
  }

  /** The rooms of a kind are built when somebody first sees them; the arms of a station share theirs. */
  private room(p: Place, index: number): THREE.Object3D {
    const known = p.cells[index];
    if (known) return known;
    const { kind } = p;
    const c = kind.layout.cells[index];
    let o: THREE.Object3D;
    if (c.kind === RoomKind.Bridge) {
      o = this.furnish(p.model!, kind.board);
      p.crew = o.getObjectByName("crew");
      o.position.set(...this.bridges(p.model!).at);
    } else {
      const first = kind.layout.cells[c.like];
      let b = kind.built.get(c.like);
      if (!b) {
        b = buildRoom(kind.layout, first, kind.taste, kind.board, kind.mats, (q, from) => this.title(kind, q, from));
        if (b.panes) {
          const pane = new THREE.Mesh(b.panes, this.glass);
          pane.renderOrder = 5;
          b.group.add(pane);
        }
        for (const { at, r } of b.globes) {
          const globe = holoGlobe(r, this.land, "#58c0ff");
          globe.position.set(...at);
          const cone = holoCone(r * 0.5, r * 1.02, at[1] - r * 0.4 - (c.a[1] + 0.78));
          cone.position.set(at[0], c.a[1] + 0.78, at[2]);
          globe.name = "globe";
          b.group.add(globe, cone);
        }
        kind.built.set(c.like, b);
      }
      o = b.group.clone();
      o.traverse((x) => x.name === "globe" && this.globes.push(x));
      o.rotation.y = c.angle;
    }
    o.userData.lit = this.lit(p, index);
    p.cells[index] = o;
    p.root.add(o);
    return o;
  }

  /** Into the axes of the place itself. */
  private inside(p: Place, at: V3): V3 {
    return turnedAbout([at[0] - p.at[0], at[1] - p.at[1], at[2] - p.at[2]], -p.angle);
  }

  private outside(p: Place, at: V3): V3 {
    const t = turnedAbout(at, p.angle);
    return [t[0] + p.at[0], t[1] + p.at[1], t[2] + p.at[2]];
  }

  /** Where the places stand in this picture. Comes before anybody asks where the eyes are: whoever changes the ship
   *  changes the axes of the scene, and with those of the last picture one would look out of nowhere for a moment. */
  settle(w: Afoot): void {
    const { foot } = w;
    this.near = foot.places.length > 0 && !foot.ride ? foot.places : [{ ship: w.ship, model: w.model, angleRad: 0, at: { x: 0, y: 0, z: 0 } }];
    this.places = this.near.map((n) => this.place(n, n.ship === w.ship));
    // On board of the own ship the scene has the axes of its bridge, or everything there would have to move.
    this.offset.set(...(foot.atHome ? this.bridges(w.model).at : [0, 0, 0] as V3)).negate();
    this.group.position.copy(this.offset);
    for (const p of this.places) {
      p.root.position.set(...p.at);
      p.root.rotation.y = p.angle;
      const boat = w.enters && p.ship === w.enters.ship && w.boats.find((b) => b.id === w.enters!.boat);
      if (boat) this.hole(p, boat);
    }
  }

  /** `yaw` is where the player looks, `eye` their eyes, both in the axes of the scene. */
  update(dt: number, w: Afoot, yaw: number, eye: THREE.Vector3, camera: THREE.PerspectiveCamera): void {
    const { foot } = w;
    this.clock += dt;
    // Between two ships one is in none of them; the own one may be made ready just then.
    const { near, places } = this;
    const own = this.bridges(w.model);
    const [here] = places;
    for (const p of this.known.values()) p.root.visible = places.includes(p);
    if (this.model) this.model.visible = false;
    const home = places.find((p) => p.key === `ship-${w.ship}-${w.model}`);
    if (home) this.home.makeRotationY(home.angle).setPosition(new THREE.Vector3(...this.outside(home, own.at)).add(this.offset));
    const me = toRoom(w.at);
    const looks: V3 = [eye.x - this.offset.x, eye.y - this.offset.y, eye.z - this.offset.z];

    const people = foot.people.map((x) => ({ x, at: toRoom(x.at) }));
    this.slide(dt, places, [me, ...people.map((q) => q.at)]);

    // What is to be seen: from room to room through everything open, also into other places
    const cell = cellAt(here.kind.layout, foot.seated ? toRoomOf(own) : [me[0], me[1] + 0.05, me[2]]);
    if (here.key !== this.here) this.cell = -1;
    this.here = here.key;
    if (cell !== undefined) this.cell = cell;
    const shown = new Map<Place, Set<number>>();
    const queue: { p: Place; from: number[] }[] = [{ p: here, from: this.cell < 0 ? [0] : [this.cell] }];
    if (foot.riding) queue[0].from.push(...here.kind.layout.cells.filter((c) => c.lift).map((c) => c.index));
    while (queue.length > 0) {
      const { p, from } = queue.pop()!;
      const was = shown.get(p) ?? new Set<number>();
      const doorOf = (portal: Portal) => p.doors.find((d) => d.portal === portal)!;
      const now = seen(p.kind.layout, from, this.inside(p, looks), (portal) => doorOf(portal).open > 0.01);
      for (const n of was) now.add(n);
      shown.set(p, now);
      for (const d of p.doors) {
        if (d.portal.kind !== "port" || d.open < 0.01 || !now.has(d.portal.cells[0])) continue;
        const other = this.across(places, p, d);
        if (other && !shown.get(other.p)?.has(other.d.portal.cells[0])) queue.push({ p: other.p, from: [other.d.portal.cells[0]] });
      }
    }
    for (const p of places) {
      this.scar(p, w.boats, shown.get(p));
      // The core puts the people of enemy ships where they fight.
      if (p.crew) p.crew.visible = p.ship === undefined || !w.hostile(p.ship);
    }
    this.windows = false;
    this.bridge = false;
    const room = here.kind.layout.cells[this.cell];
    this.sunny = !room || room.kind === RoomKind.Bridge || hasWindows(room);
    const reach = FINE * qualityOf(this.quality).detail;
    for (const p of places) {
      const now = shown.get(p) ?? new Set<number>();
      const { cells } = p.kind.layout;
      for (const c of cells) {
        const on = now.has(c.index);
        const isOwn = p === home && c.kind === RoomKind.Bridge;
        if (on && (c.kind === RoomKind.Bridge || hasWindows(c))) this.windows = true;
        if (isOwn) this.bridge ||= on;
        const o = on && !isOwn ? this.room(p, c.index) : p.cells[c.index];
        if (o) {
          o.visible = on;
          if (on) detail(o, this.far(c, this.inside(p, looks)) < reach);
        }
      }
      for (const d of p.doors) d.group.visible = d.portal.cells.some((n) => n !== undefined && now.has(n));
      const lift = p.kind.layout.lift;
      if (lift) {
        const riding = p === here && foot.riding;
        p.discs.forEach((o, i) => {
          if (i === lift.stops.length) o.visible = riding;
          else {
            o.visible = !riding || i === 0;
            o.position.y = riding ? me[1] : lift.stops[i];
          }
        });
      }
    }
    // The next room is made ready while nobody waits for it.
    if (!foot.seated) this.prepare(places);
    for (const g of this.globes) g.rotation.y += dt * 0.05;

    // Everybody else, nearest first
    const list = people.map(({ x, at }) => ({ x, at, far: Math.hypot(at[0] - me[0], (at[1] - me[1]) * 3, at[2] - me[2]) }))
      .flatMap((q) => {
        for (const p of places) {
          const n = cellAt(p.kind.layout, this.inside(p, [q.at[0], q.at[1] + 0.05, q.at[2]]));
          if (n !== undefined && shown.get(p)?.has(n)) return [{ ...q, lit: this.lit(p, n) }];
        }
        return [];
      }).sort((a, b) => a.far - b.far).flatMap(({ x, at, lit }) => {
        const one = this.someone(x, at, near, w);
        return this.climb(one, x, here, w.enters !== undefined) ? [{ ...one, lit }] : [];
      });
    const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    // They live in the axes of the place, like the rooms.
    view.planes.forEach((q) => q.translate(this.offset.clone().negate()));
    if (this.still) return;
    this.walkers.update(dt, list, new THREE.Vector3(...looks), view);
    this.fight(dt, w, places, camera, people);

    this.body.group.visible = !w.enters;
    this.body.dress(FIGURES[w.figure] ?? "f1", this.classes[w.model].cloth, "#b9741f");
    const seat = foot.seated ? own.seat : undefined;
    if (this.cell >= 0) this.body.group.userData.lit = this.lit(here, this.cell);
    this.body.update(dt, seat ? new THREE.Vector3(...own.at).add(new THREE.Vector3(...seat.at)) : new THREE.Vector3(me[0], me[1] + foot.upM, me[2]), seat ? 0 : yaw,
      Math.hypot(foot.velocity.x, foot.velocity.z), new THREE.Vector3(...looks), foot.low, seat, seat ? yaw : 0, foot.onFoe ? 1 : this.dressed, w.weapon);
  }

  /** The holes in the walls of a place that boarders have made. */
  private scar(p: Place, boats: readonly BoatView[], now?: ReadonlySet<number>): void {
    const here = boats.filter((b) => b.on === p.ship && !b.flying);
    for (const [id, h] of p.holes) {
      if (here.some((b) => b.id === id)) continue;
      // Welded up again
      this.show(h, false);
      p.holes.delete(id);
      forget(h.group);
      for (const { cut } of h.walls) cut.dispose();
    }
    for (const b of here) {
      if (b.burnt < 1) {
        this.watched.add(b.id);
        continue;
      }
      const h = this.hole(p, b);
      if (!h) continue;
      if (h.cell !== undefined && h.walls.length === 0) this.pierce(p, h);
      if (h.since === undefined) h.since = this.watched.has(b.id) ? this.clock : -1e3;
      this.show(h, true);
      h.group.visible = h.cell === undefined || now?.has(h.cell) === true;
      const t = this.clock - h.since;
      h.group.traverse((o) => {
        if (o.name === "plate") layPlate(o, h.pod, t);
        if (o.name === "edge") (o.userData.cut as THREE.Vector4).set(1, 0, Math.min(1, t / EDGE_S), 0);
      });
    }
  }

  /** The wall as it is with or without the hole. */
  private show(h: Hole, open: boolean): void {
    h.group.visible = open;
    if (h.shown === open) return;
    h.shown = open;
    for (const { mesh, whole, cut } of h.walls) mesh.geometry = open ? cut : whole;
  }

  /** Cuts the hole through everything that stands at the wall there. */
  private pierce(p: Place, h: Hole): void {
    const room = this.room(p, h.cell!);
    p.root.updateWorldMatrix(true, true);
    const r = h.pod ? HOLE.pod : HOLE.suit;
    const into = h.group.matrixWorld.clone().multiply(new THREE.Matrix4().makeTranslation(0, h.pod ? MIDDLE.pod : MIDDLE.suit, 0)).invert();
    room.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh) return;
      const whole = o.geometry as THREE.BufferGeometry;
      const cut = punch(whole, into.clone().multiply(o.matrixWorld), r, -0.6, 0.45);
      if (cut) h.walls.push({ mesh: o, whole, cut });
    });
  }

  private hole(p: Place, b: BoatView): Hole | undefined {
    const { kind } = p;
    const known = p.holes.get(b.id);
    const hole = kind.breaches[b.hole];
    if (known || !hole) return known;
    const at = toRoom(hole.at);
    const cell = cellAt(kind.layout, [at[0], at[1] + 0.05, at[2]]);
    const wall = this.wall(kind, cell, hole.side, at);
    const deep = THREE.MathUtils.clamp(Math.abs(toRoom(hole.skin)[0] - wall), 0.9, DEEPEST);
    const key = `${b.pod} ${b.hole}`;
    let model = kind.holes.get(key);
    if (!model) kind.holes.set(key, model = buildHole(b.pod, deep, kind.mats));
    const group = model.clone();
    // A copy only gets the words of what an object says about itself.
    group.traverse((o) => {
      if (o.name === "edge") o.userData.cut = new THREE.Vector4(1, 0, 1, 0);
    });
    group.position.set(wall, at[1], at[2]);
    group.rotation.y = -hole.side * Math.PI / 2;
    group.userData.deep = deep;
    if (cell !== undefined) group.userData.lit = this.lit(p, cell);
    p.root.add(group);
    const h: Hole = { group, cell, pod: b.pod, walls: [], shown: false };
    p.holes.set(b.id, h);
    return h;
  }

  /** The way in through the hole of a pod or suit in the axes of the scene: where it begins outside, and its middle in the
   *  wall. */
  way(ship: number, boat: number): { from: THREE.Vector3; through: THREE.Vector3 } | undefined {
    for (const p of this.known.values()) {
      const h = p.ship === ship ? p.holes.get(boat) : undefined;
      if (!h) continue;
      p.root.updateWorldMatrix(true, true);
      const y = h.pod ? MIDDLE.pod : MIDDLE.suit;
      const at = (z: number) => h.group.localToWorld(new THREE.Vector3(0, y, z));
      return { from: at(-(h.group.userData.deep as number) - (h.pod ? 1.1 : 0.1)), through: at(0) };
    }
    return undefined;
  }

  /** Whoever has just come through a hole climbs out of it, one after the other and
   *  behind the player, if that is who came `first`. Whether they are to be seen. */
  private climb(one: Omit<Someone, "lit">, x: NearPerson, here: Place, first: boolean): boolean {
    if (x.role !== PersonRole.Boarder) return true;
    let since = this.entering.get(one.key);
    if (since === undefined) {
      const near = [...here.holes.values()].filter((h) => h.since !== undefined && this.clock - h.since < 0.5);
      since = near.length > 0 ? this.clock + (first ? 1 : 0.2) + 0.45 * [...this.entering.values()].filter((t) => t > this.clock - 0.5).length : -1e3;
      this.entering.set(one.key, since);
    }
    const t = (this.clock - since) / CLIMB_S;
    if (t >= 1) return true;
    if (t < 0) return false;
    const h = [...here.holes.values()].reduce((a, b) => ((b.since ?? -1e3) > (a.since ?? -1e3) ? b : a));
    const from = h.group.localToWorld(new THREE.Vector3(0, 0.25, -1.2)).sub(this.offset);
    const step = h.group.localToWorld(new THREE.Vector3(0, 0.2, 0.15)).sub(this.offset);
    const goal = one.at.clone();
    if (t < 0.6) one.at.lerpVectors(from, step, t / 0.6);
    else one.at.lerpVectors(step, goal, (t - 0.6) / 0.4);
    one.low = Math.max(one.low, 1 - Math.max(0, t - 0.6) / 0.4);
    one.speed = 1.6;
    const inward = step.clone().sub(from);
    one.yaw = Math.atan2(-inward.x, -inward.z);
    return true;
  }

  /** The player is on the way into this ship: builds one more of its rooms, so that the picture does not stand still when
   *  the hull is open. All of it stays to be seen for whoever makes it ready to be drawn (`rehearse` in stage.ts). */
  expect(ship: number, model: ShipModel, boat?: BoatView): void {
    const p = this.place({ station: undefined, ship, model, angleRad: 0, at: { x: 0, y: 0, z: 0 } }, false);
    p.root.visible = true;
    // Somebody with a face: on the own bridge there may be nobody one looks at.
    if (!this.model) {
      const model = this.model = new THREE.Group();
      this.group.add(model);
      void this.walkers.sample().then((o) => model.add(o));
    }
    this.model.visible = true;
    const next = p.kind.layout.cells.find((c) => !p.cells[c.index]);
    if (next) this.room(p, next.index);
    if (!boat || boat.flying) return;
    this.watched.add(boat.id);
    const h = this.hole(p, boat);
    if (!h || (h.cell !== undefined && !p.cells[h.cell])) return;
    if (h.cell !== undefined && h.walls.length === 0) this.pierce(p, h);
    h.group.visible = true;
  }

  /** Where the wall beside a hole is, x. */
  private wall(k: Kind, cell: number | undefined, side: number, at: V3): number {
    const c = cell === undefined ? undefined : k.layout.cells[cell];
    return c && c.long > 0 && Math.abs(c.way[1]) > 0.7 ? c.a[0] + side * c.half : c && c.long === 0 ? c.a[0] + side * Math.sqrt(Math.max(0, c.half ** 2 - (at[2] - c.a[2]) ** 2)) : at[0] + side * 0.5;
  }

  /** Shots, and hulls that somebody burns through. */
  private fight(dt: number, w: Afoot, places: readonly Place[], camera: THREE.Camera, people: readonly { x: NearPerson; at: V3 }[]): void {
    for (const s of w.shots) {
      const from = s.mine ? this.body.muzzle : this.walkers.muzzle(keyOf(people.find(({ x }) => x.id === s.by && (x.role === PersonRole.Player) === s.byPlayer)?.x, w));
      const start = from ? from.sub(this.offset) : new THREE.Vector3(...toRoom(s.start)).add(new THREE.Vector3(0, -0.12, 0));
      this.skirmish.shot(s, start, new THREE.Vector3(...toRoom(s.end)));
    }
    const wounds: Wound[] = [];
    for (const p of places) {
      for (const b of w.boats) {
        const hole = b.on === p.ship && !b.flying ? p.kind.breaches[b.hole] : undefined;
        if (!hole) continue;
        const at = toRoom(hole.at);
        const cell = cellAt(p.kind.layout, [at[0], at[1] + 0.05, at[2]]);
        const out = turnedAbout([hole.side, 0, 0], p.angle);
        wounds.push({
          key: `${b.on} ${b.id}`, at: new THREE.Vector3(...this.outside(p, [this.wall(p.kind, cell, hole.side, at), at[1], at[2]])), out: new THREE.Vector3(...out), pod: b.pod, burnt: b.burnt,
          open: b.burnt < 1 ? undefined : this.clock - (p.holes.get(b.id)?.since ?? -1e3),
        });
      }
    }
    this.skirmish.update(dt, camera, wounds);
  }

  private someone(x: NearPerson, at: V3, near: readonly NearPlace[], w: Afoot): Omit<Someone, "lit"> {
    const all = {
      key: keyOf(x, w), at: new THREE.Vector3(...at), yaw: x.headingRad, speed: Math.hypot(x.velocity.x, x.velocity.z),
      doing: x.doing, pitch: x.pitchRad, up: x.upM, low: x.low, loading: x.loading, suit: false,
    };
    if (x.role === PersonRole.Local) {
      const station = near.find((n) => n.station !== undefined)?.station;
      const cloths = STATIONS[station ?? SortieStation.Carillon].cloth;
      return { ...all, figure: FIGURES[hashed(x.id, FIGURES.length)], cloth: cloths[hashed(x.id + 5, cloths.length)], mark: "#7d8590" };
    }
    // Whoever fights wears a suit: the air may be gone any moment.
    const fighting = w.foot.onFoe || w.boats.some((b) => !b.flying && near[0]?.ship === b.on);
    if (x.role !== PersonRole.Player) {
      const cloth = this.classes[near[0]?.model ?? w.model].cloth;
      return { ...all, figure: FIGURES[hashed(x.id, FIGURES.length)], ...(x.foe ? FOE : { cloth, mark: "#b9741f" }), suit: x.role === PersonRole.Boarder || fighting };
    }
    const model = near.find((n) => n.ship === x.id)?.model;
    return {
      ...all, figure: FIGURES[w.figures(x.id)] ?? "f1", ...(x.foe ? FOE : { cloth: this.classes[model ?? w.model].cloth, mark: "#b9741f" }),
      seat: x.seated && model !== undefined ? this.bridges(model).seat : undefined, suit: !x.seated && fighting,
    };
  }

  private far(c: Cell, p: V3): number {
    const t = c.long === 0 ? 0 : THREE.MathUtils.clamp((p[0] - c.a[0]) * c.way[0] + (p[2] - c.a[2]) * c.way[1], 0, c.long);
    return Math.max(0, Math.hypot(p[0] - c.a[0] - c.way[0] * t, p[1] - c.a[1] - 1.5, p[2] - c.a[2] - c.way[1] * t) - c.half);
  }

  /** The hatch of another place right before this one. */
  private across(places: readonly Place[], p: Place, d: Door): { p: Place; d: Door } | undefined {
    const at = this.outside(p, d.portal.from);
    for (const q of places) {
      if (q === p) continue;
      for (const e of q.doors) {
        if (e.portal.kind !== "port") continue;
        const b = this.outside(q, e.portal.from);
        if (Math.hypot(at[0] - b[0], at[1] - b[1], at[2] - b[2]) < 0.6) return { p: q, d: e };
      }
    }
    return undefined;
  }

  /** Doors open for whoever comes near; hatches only where another place lies behind them. */
  private slide(dt: number, places: readonly Place[], people: readonly V3[]): void {
    for (const p of places) {
      const list = people.map((q) => this.inside(p, q));
      for (const d of p.doors) {
        const close = list.some((q) => Math.abs(q[1] - d.mid[1]) < 1 && Math.hypot(q[0] - d.mid[0], q[2] - d.mid[2]) < NEAR_DOOR);
        d.wanted = close && (d.portal.kind === "door" || this.across(places, p, d)) ? 1 : 0;
        const step = dt / DOOR_S;
        d.open = THREE.MathUtils.clamp(d.wanted, d.open - step, d.open + step);
        const x = THREE.MathUtils.smootherstep(d.open, 0, 1) * (d.portal.half + 0.02);
        d.leaves[0].position.x = x;
        d.leaves[1].position.x = -x;
      }
    }
  }

  private prepare(places: readonly Place[]): void {
    for (const p of places) {
      const { cells } = p.kind.layout;
      const next = cells.find((c) => c.kind !== RoomKind.Bridge && !p.cells[c.index] && p.kind.built.get(c.like) === undefined);
      if (!next) continue;
      this.room(p, next.index).visible = false;
      return;
    }
  }

  dispose(): void {
    this.seam.dispose();
    this.groove.dispose();
    this.walkers.dispose();
    this.body.dispose();
    this.skirmish.dispose();
    this.things.dispose();
    for (const k of this.kinds.values()) {
      for (const b of k.built.values()) b.group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
      k.free();
    }
    this.glass.dispose();
    this.land.dispose();
  }
}

/** Somebody by the same name from picture to picture. */
function keyOf(x: NearPerson | undefined, w: Afoot): string {
  if (!x) return "";
  return x.role === PersonRole.Player ? `ship ${x.id} ${w.figures(x.id)} ${x.foe}` : `folk ${x.id} ${x.foe}`;
}

/** Somebody in the seat is on the bridge. */
const toRoomOf = (b: BridgePlace): V3 => [b.at[0] + b.seat.at[0], b.at[1] + b.seat.at[1] + 0.05, b.at[2] + b.seat.at[2]];
