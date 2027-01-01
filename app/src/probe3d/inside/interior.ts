// Ships and stations from inside, as the player walks through them (AP-41): which rooms are to be seen, their
// doors, lifts, lamps and people. The core says where everybody is and how the places lie to each other
// (sim::inside, sim::visit); the rooms are built from the same plans.
import { color } from "three/tsl";
import * as THREE from "three/webgpu";

import { type BoatView, type FootView, type GunShot, type NearPerson, type NearPlace, PersonRole, type PlanBreach, railParts, railStops, RoomKind, shipPlan, ShipModel, SortieStation, stationPlan, type TripView } from "@/core/sortie";
import type { ScarView, WearView } from "@/core/combat";
import type { Quaternion } from "@/core/pilot";
import { outdoors } from "@/flight/roll";
import { type Bodies } from "@/flight/bodies";
import { FIGURES } from "@/flight/setup";
import { ROOM_NAME, SHIP_NAME, STATION_NAME } from "@/flight/words";

import { punch } from "../breach";
import { buildCabinMaterials, type CabinMat, type cabinSurfaces, glassMaterial } from "../cabin";
import type { Ink } from "../bridge/paint";
import { holoCone, holoGlobe } from "../holo";
import { Ready } from "../ready";
import { MOONLIT } from "../tidewater";
import { forget, Kit } from "../kit";
import { seam } from "../lines";
import type { People } from "../people/person";
import { Things } from "../people/things";
import { qualityOf, type QualityKey } from "../quality";
import { Board } from "./board";
import { Country } from "./country";
import type { RoomMat } from "./furniture";
import { type Cell, cellAt, layout, type Layout, type Portal, seen, stationLayout, toRoom, turnedAbout, type V3 } from "./layout";
import { buildLift, CAB, mark } from "./lift";
import { type Glow, Lit } from "./light";
import { alike, Cabin, CabinForm, DEEP, Pit, place, seatOf, Tunnel, TunnelForm } from "./rail";
import { buildRoom, type Built, hasWindows, LADDER, ladder, PORT_WALL, type Taste, NOTCH } from "./rooms";
import { buildGash, buildHole, DEEPEST, GASH, HOLE, layPlate, MIDDLE, Skirmish, type Wound } from "./skirmish";
import { OwnBody, type Seat, type Someone, Walkers, type Weapon, TO_LADDER } from "./walkers";

/** How the rooms of a ship or station look. */
export interface Style extends Taste {
  tint: Partial<Record<CabinMat, string>>;
  ink: Ink;
}

/** The hulls of the stations around their axis, as in `buildStation` and `buildLongshore` (models.ts): place along it and radius, m.
 *  Behind Highwatch's hangar floor (50 m) one would look past it into the rooms below. */
const HULL: Partial<Record<SortieStation, Taste["hull"]>> = {
  [SortieStation.Highwatch]: [[22, 17], [25.6, 22], [27.8, 32], [29.4, 44], [31.4, 48.6], [34, 50], [36.6, 48.6], [38.4, 44], [41.4, 35], [44.6, 31.4], [48.2, 31], [54, 31], [54.01, 6], [110, 6]],
  [SortieStation.Longshore]: [[16, 4.4], [31.6, 4.4]],
  // Its tubes; what goes through the strut has thin walls.
  [SortieStation.Tidewater]: (p) => Math.abs(p.z) > 9 && Math.abs(p.z) < 345 && TUBES.some((z) => Math.hypot(p.x - z, p.y) < 9),
};

/** Middles of Tidewater's tubes in the axes of the rooms, x, m. */
const TUBES = [-150, 350, 850, 1350];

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
  [SortieStation.Tidewater]: {
    wall: "pale", low: "base", floor: "black", deck: "#b4b2aa", base: "#6d6a60", cool: "#f3f6fa", warm: "#ffe4c0", tint: { panel: "#97958c", pale: "#dad7cd", strip: "#ffd48a", leather: "#6b4a2f" },
    ink: { top: "#241c0c", back: "#0f0c06", line: "#7d6a3c", dim: "#c2b083", text: "#fff7e4", accent: "#ffdc8f" }, cloth: ["#3b5563", "#6a5a3c", "#4c5a42", "#5a3f3a", "#54565c"],
  },
};

/** Where people live in Tidewater, everything is a little warmer and softer. */
export const QUARTER: Style & { cloth: readonly string[] } = {
  ...STATIONS[SortieStation.Tidewater], floor: "leather", deck: "#c3b79f", base: "#7d6b52", tint: { panel: "#a1957f", pale: "#e2dccd", strip: "#ffd48a", leather: "#7b5533" },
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
  /** Origin of the bridge's room in the axes of the decks. It lies there on its back: what is aft in it is down on board. */
  at: V3;
  turn: THREE.Quaternion;
  seat: Seat;
}

/** What the rooms need to know besides the core's view. */
export interface Afoot {
  foot: FootView;
  /** Where the feet are (1 m below the middle of somebody adrift), softened between two steps of the core. */
  at: { x: number; y: number; z: number };
  ship: number;
  model: ShipModel;
  figure: number;
  /** Looks of the other players by the number of their ship. */
  figures: (ship: number) => number;
  /** Shots with handguns since the last picture, and the pods and suits at hulls (E-064). */
  shots: readonly GunShot[];
  boats: readonly BoatView[];
  /** Who has scars, and which (E-078). */
  worn: readonly WearView[];
  scars: (ship: number) => readonly ScarView[];
  /** How everybody holds themselves (AP-88). */
  bodies?: Bodies;
  /** The player comes through the hole that this pod or suit has made, 0..1. */
  enters?: { boat: number; ship: number; t: number };
  /** The crew of this ship is, or was, on the other side. */
  hostile: (ship: number) => boolean;
  /** Their way in a cabin, softened like `at`. */
  trip?: TripView;
  /** The gun of the player, while it is in the hand. */
  weapon?: Weapon;
  /** Where they look, up, rad, and how much of them floats, 0..1. */
  pitch: number;
  floats: number;
  /** How firmly the player holds a ladder, 0..1. */
  climbs: number;
  /** Their eyes are still on the way to where they belong, and would see their own collar. */
  slips: boolean;
}

/** What enemies wear: dark, also their suits, so that nobody takes them for friends. */
const FOE = { cloth: "#4a2024", mark: "#d0342c", suitCloth: "#3a3b41" };

/** Of a ship's lift: a cab with doors of its own, and one more pair on every deck (AP-67). */
interface Cab {
  group: THREE.Group;
  markers: readonly THREE.Object3D[];
  shaft: THREE.Object3D;
  leaves: readonly THREE.Object3D[];
  decks: { group: THREE.Group; leaves: readonly THREE.Object3D[]; open: number }[];
  /** Its own lamp: the light of the rooms was worked out without it. */
  lit: Lit;
}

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

/** A hole in the hull that boarders have made, with what is behind it. */
interface Hole {
  group: THREE.Object3D;
  cell?: number;
  pod: boolean;
  /** Whether the wall is cut there. */
  shown: boolean;
  /** When it was opened before the player's eyes, s of the own clock. */
  since?: number;
}

/** Where a shot has come in; `out` leads out of the room. */
interface Gash {
  key: string;
  group: THREE.Group;
  cell: number;
  r: number;
  out: THREE.Vector3;
  /** s of the own clock. */
  since: number;
}

interface Place {
  key: string;
  kind: Kind;
  model?: ShipModel;
  root: THREE.Group;
  cells: (THREE.Object3D | undefined)[];
  doors: Door[];
  /** Hatches of the lift at its stops, and how far they are open. */
  discs: THREE.Object3D[];
  ajar: number[];
  /** The cab of the lift, and its doors on every deck. */
  cab?: Cab;
  /** Of the hull, by the number of the pod or suit. */
  holes: Map<number, Hole>;
  /** What shots have torn open, as of this version of the core's list, and the rooms where the walls do not show it yet. */
  gashes: Gash[];
  worn: number;
  toCut: Set<number>;
  /** Walls with holes, as they were. */
  whole: Map<THREE.Mesh, THREE.BufferGeometry>;
  /** Which holes the walls of a room have. */
  done: Map<number, object[]>;
  /** Those who sit at their desks there, if nobody else is on that bridge. */
  crew?: THREE.Object3D;
  ship?: number;
  turn: THREE.Quaternion;
  at: V3;
  /** The player's ship: its lamps turn red when somebody shoots. */
  own: boolean;
  /** Cabins that wait at the stops of the rail. */
  cabs: Waiting[];
  /** Their light, that of their tunnel, and the height of it. */
  cabLit?: Lit;
  tubeLit?: Lit;
  deep: number;
  /** Light of every room, as soon as something in it needs it. */
  lits: Lit[];
  /** That over the country for whoever walks there: above is where they have it. */
  open?: Lit;
}

/** A cabin that waits at a stop of the rail, and the hole in the floor through which it came up. */
interface Waiting {
  stop: number;
  /** The middle of its floor, how it lies: its +x is where one gets out. */
  at: V3;
  angle: number;
  /** Where its seats look, and how far its doors at +x and -x are open. */
  looks: number;
  doors: [number, number];
  cell?: number;
  one?: Cabin;
  /** None where it stands on the ground, at the spoke. */
  pit?: Pit;
  /** How far it has come up, or down the spoke, and how far the lid is open. */
  up: number;
  lid: number;
  /** How far below the floor somebody last was in the one here, m. */
  gone?: number;
}

/** The player in a cabin, in the axes of the place. */
export interface Riding {
  place: string;
  /** Middle of the floor of the cabin, and how it lies, about y from -z. */
  at: V3;
  angle: number;
  /** Their seat is at this end of it, on its z; its place, and where it looks. */
  end: number;
  seat: V3;
  looks: number;
  /** One gets in and out on this side, on its x, and through here. */
  side: number;
  door: V3;
}

/** Doors open for somebody at this distance, m, and take so long, s. */
const NEAR_DOOR = 2.1;
const DOOR_S = 0.42;
/** Small parts are drawn from this distance on, m, times the share of the quality. */
const FINE = 17;

/** The edge of a fresh hole glows for so long, s, and to climb through takes so long. */
const EDGE_S = 6;
/** Most holes of shots in a ship, the biggest, and so long air is seen to go out through a fresh one, s. */
const MOST_GASHES = 12;
const DRAUGHT_S = 14;
/** Farther from the hull one does not see out through them, m. */
const OUTSIDE = 5;
const CLIMB_S = 0.9;

/** Below this weight, m/s², the hatches in the decks open for whoever floats there; as in the core. */
const CALM = 0.5;
const ONE = new THREE.Vector3(1, 1, 1);
const STILL = { x: 0, y: 0, z: 0, w: 1 } as const;
/** How somebody lies in the axes of the rooms, from the core's. */
export const turnOf = (q: Quaternion) => new THREE.Quaternion(q.z, q.y, -q.x, q.w);
const v3 = (v: THREE.Vector3): V3 => [v.x, v.y, v.z];
const [SPOT, BACK] = [new THREE.Vector3(), new THREE.Quaternion()];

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
  /** From the axes of the place where the player is to those of the scene, and back. */
  readonly frame = new THREE.Matrix4();
  readonly back = new THREE.Matrix4();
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
  /** Cabins on their way: the one of the player, and those of others by who sits in them, and how they lay last. */
  ride?: Riding;
  private readonly cabs = new Map<Kind, { form: CabinForm; own: Cabin; bore: TunnelForm; tunnel: Tunnel }>();
  private readonly others = new Map<string, { one: Cabin; angle: number; end: number }>();
  /** The country in Tidewater's cylinder, and whether it is to be seen. */
  private country?: Country;
  private readonly ready = new Ready();
  /** The cylinder, while it is made ready for somebody on the way there. */
  private coming?: Place;
  open = false;
  /** The light there. */
  private readonly day: Glow = { power: 1, red: 0 };

  constructor(people: People, private readonly quality: QualityKey, private readonly surfaces: ReturnType<typeof cabinSurfaces>,
    private readonly classes: Record<ShipModel, ClassStyle>, private readonly bridges: (m: ShipModel) => BridgePlace,
    private readonly furnish: (m: ShipModel, board: Board) => THREE.Object3D, stirred: () => void, private readonly glow: Glow, private readonly feet: THREE.Node) {
    this.walkers = new Walkers(people, quality, this.things);
    this.body = new OwnBody(people, quality, stirred, this.things);
    this.land = new THREE.TextureLoader().load("/textures/earth-land.png");
    this.group.add(this.walkers.group, this.body.group, this.skirmish.group, this.rack);
    // Drawn once before anybody needs them, wherever one looks.
    this.rack.add(this.things.make("gun"), this.things.make("cup"));
    this.rack.visible = false;
    this.ready.add(this.rack);
  }

  /** Pods and suits whose cut the player has seen: they see it open, too. */
  private readonly watched = new Set<number>();
  /** Boarders on their way in, and since when. */
  private readonly entering = new Map<string, number>();
  private clock = 0;

  /** Stands there only to be made ready, see `expect`. */
  private model?: THREE.Group;

  /** What people take into their hands, only there to be made ready. */
  private readonly rack = new THREE.Group();

  /** To find out what they cost: nobody moves. */
  still = false;

  /** Name of the place where the player is, and how a place around them lies in its axes. After `settle`. */
  get place(): string {
    return this.places[0]?.key ?? "";
  }

  placed(key: string): THREE.Matrix4 | undefined {
    const p = this.places.find((q) => q.key === key);
    return p && new THREE.Matrix4().compose(new THREE.Vector3(...p.at), p.turn, ONE);
  }

  get persons(): THREE.Object3D[] {
    return [this.walkers.group, this.body.group];
  }

  /** Height of the player over the floor of the place, m. */
  private height = 0;
  private me: V3 = [0, 0, 0];

  /** Ship or station and the room, in words. */
  get whereabouts(): string {
    const p = this.known.get(this.here);
    const c = p?.kind.layout.cells[this.cell];
    if (!p || !c) return "";
    return `${p.kind.name} · ${p.key === DOCKS ? whichDock(c) : p.key === CYLINDER ? (c.kind === RoomKind.Park && this.country?.whereabouts(this.me)) || whichLevel(c, this.height) : nameOf(p.kind.layout, c)}`;
  }

  private kind(near: Pick<NearPlace, "station" | "model" | "quarter">): Kind {
    const { station, model, quarter } = near;
    const key = keyFor(near) ?? `ship-${model}`;
    let k = this.kinds.get(key);
    if (k) return k;
    const { tint, ink, ...rest } = quarter ? QUARTER : station !== undefined ? STATIONS[station] : { ...TASTES[model!], ...this.classes[model!] };
    const { materials, dispose } = buildCabinMaterials(qualityOf(this.quality).texels, tint, this.surfaces);
    const board = new Board(ink);
    const { map, normalMap, orm } = this.surfaces.smooth;
    const coat = (color: string, roughness: number) => new THREE.MeshStandardMaterial({ color, map, normalMap, normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: orm, aoMap: orm, roughness, metalness: 0.1 });
    const [deck, base] = [coat(rest.deck, 0.8), coat(rest.base, 1)];
    const leaf = new THREE.MeshStandardNodeMaterial({ roughness: 0.6, side: THREE.DoubleSide });
    // As a node: without any, three.js takes new light only once the object moves.
    leaf.colorNode = color("#4a8238");
    const [grass, bark] = [coat("#5d7a35", 1), coat("#6a5238", 1)];
    const rooms = station !== undefined ? stationLayout(station, quarter) : layout(shipPlan(model!));
    const breaches = station !== undefined ? stationPlan(station).breaches : shipPlan(model!).breaches;
    k = {
      taste: { ...rest, tint, ink, hull: station === undefined || quarter ? undefined : HULL[station] }, layout: rooms, breaches, holes: new Map(), board,
      mats: { ...materials, leaf, deck, base, grass, bark, screen: board.material, seam: this.seam, groove: this.groove }, built: new Map(), leaves: new Map(),
      cloth: typeof rest.cloth === "string" ? [rest.cloth] : rest.cloth, name: station !== undefined ? STATION_NAME[station] : SHIP_NAME[model!],
      free: () => {
        dispose();
        board.dispose();
        for (const m of [leaf, deck, base, grass, bark]) m.dispose();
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
    if (k.layout.reach > 100) return this.gateway(k, from, c, p);
    if (from.kind === RoomKind.Hall) return `Liegeplatz ${p.arm + 1}`;
    // From a corridor one wants to know what comes at its end.
    if (c.kind === RoomKind.Corridor || c.kind === RoomKind.Gallery) {
      const back = Math.hypot(c.a[0], c.a[2]) + Math.hypot(c.b[0], c.b[2]) < Math.hypot(from.a[0], from.a[2]) + Math.hypot(from.b[0], from.b[2]);
      return back ? (k.layout.cells.some((x) => x.kind === RoomKind.Hall) ? "Zur Halle" : "Weiter ins Innere") : "Zur Schleuse";
    }
    return nameOf(k.layout, c);
  }

  /** The same in Tidewater. */
  private gateway(k: Kind, from: Cell, to: Cell, p: Portal): string {
    if (k.layout.lift) return to.kind === RoomKind.Corridor ? (from.kind === RoomKind.Lobby ? "Zu den Räumen" : "Zum Aufzug") : ROOM_NAME[to.kind] ?? "";
    if (to.kind !== RoomKind.Corridor) return ROOM_NAME[to.kind] ?? "";
    // Along the tube, or along the strut: x is where the yard is.
    const x = (p.to[0] + p.from[0]) / 2 - (from.a[0] + from.b[0]) / 2;
    return Math.abs(x) < 1 ? "Liegeplätze" : x > 0 ? "Zur Werft" : "Zum Wohnzylinder";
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

  private build(near: NearPlace, own: boolean): Place {
    const key = keyFor(near) ?? `ship-${near.ship}-${near.model}`;
    let p = this.known.get(key);
    if (!p) {
      const kind = this.kind(near);
      const { layout: l } = kind;
      const root = new THREE.Group();
      const doors = l.portals.filter((x) => x.kind !== "gap").map((portal): Door => {
        const { from, to } = portal;
        const c = l.cells[portal.cells[0]];
        const port = portal.kind === "port";
        if (portal.flat) {
          const group = new THREE.Group();
          const leaf = this.leaf(kind, portal);
          const [one, two] = [leaf.clone(), leaf.clone()];
          two.rotation.y = Math.PI;
          group.add(one, two);
          group.position.set(from[0], from[1] - 0.08, from[2] + portal.half);
          group.rotation.x = -Math.PI / 2;
          root.add(group);
          return { portal, mid: from, open: 0, wanted: 0, group, leaves: [one, two] };
        }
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
      const cab = l.cab && this.lift(kind, l.cab, root, own, `ship-${near.model}`);
      p = { key, kind, model: near.model, ship: near.ship, root, cells: [], doors, discs, ajar: discs.map(() => 0), cab, holes: new Map(), gashes: [], worn: 0, toCut: new Set(), whole: new Map(), done: new Map(), turn: new THREE.Quaternion(), at: [0, 0, 0], own, cabs: [], deep: 0, lits: [] };
      if (near.station !== undefined) this.stops(p, near.station, near.quarter);
      for (const d of doors) d.group.userData.lit = this.lit(p, d.portal.cells[0]);
      cab?.decks.forEach((d, i) => (d.group.userData.lit = this.lit(p!, this.deckOf(l, i))));
      const stops = l.cells.filter((c) => c.lift);
      // They show only where one sees their deck: without this their shaders would be made while one climbs.
      this.ready.add(...discs);
      discs.forEach((o, i) => {
        const y = l.lift!.stops[i] ?? 0;
        const c = stops.reduce((a, b) => (Math.abs(b.a[1] - y) < Math.abs(a.a[1] - y) ? b : a));
        o.userData.lit = this.lit(p!, c.index);
      });
      this.known.set(key, p);
      this.group.add(root);
    }
    p.turn = turnOf(near.turn);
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
    frame.position.set(...c.shift);
    if (c.kind === RoomKind.Bridge) {
      const b = this.bridges(p.model!);
      frame.position.set(...b.at);
      frame.quaternion.copy(b.turn);
    }
    p.root.add(frame);
    frame.updateWorldMatrix(true, false);
    const key = c.kind === RoomKind.Bridge ? `bridge-${p.model}` : `${p.model === undefined ? p.key : `ship-${p.model}`}/${c.like}`;
    return (p.lits[index] = new Lit(key, frame, p.own ? this.glow : c.kind === RoomKind.Park ? this.day : undefined));
  }

  /** The light for somebody or something that moves about in a room. */
  private lightAt(p: Place, index: number): Lit {
    const c = p.kind.layout.cells[index];
    if (c.kind !== RoomKind.Park) return this.lit(p, index);
    if (!p.open) {
      const frame = new THREE.Object3D();
      this.group.add(frame);
      p.open = new Lit(`${p.key}/${c.like}`, frame, this.day);
    }
    return p.open;
  }

  /** Builds the country when somebody comes there. */
  private landOf(p: Place): Country {
    if (this.country) return this.country;
    const { mats, board } = p.kind;
    this.country = new Country(this.quality, mats, board, this.glass, this.feet);
    const park = p.kind.layout.cells.findIndex((c) => c.kind === RoomKind.Park);
    for (const o of this.country.furniture) o.userData.lit = this.lit(p, park);
    p.root.add(this.country.group);
    return this.country;
  }

  /** Where cabins wait. */
  private stops(p: Place, station: SortieStation, quarter: boolean): void {
    const [part] = railParts(station, quarter);
    if (!part) return;
    p.deep = toRoom(part.start)[1] - CAB_MIDDLE;
    p.cabs = railStops(station).flatMap((s, stop): Waiting[] => {
      if (s.quarter !== quarter) return [];
      const [middle, foot] = [toRoom(s.waits), toRoom(s.foot)];
      const at: V3 = [middle[0], middle[1] - CAB_MIDDLE, middle[2]];
      const angle = Math.atan2(at[2] - foot[2], foot[0] - at[0]);
      const cell = cellAt(p.kind.layout, [foot[0], foot[1] + 0.05, foot[2]]);
      return [{ stop, at, angle, looks: angle, doors: [0, 0], cell, up: 1, lid: 1, pit: at[1] > p.deep ? this.cabsOf(p.kind).pit() : undefined }];
    });
    for (const c of p.cabs) if (c.pit) {
      c.pit.group.position.set(...c.at);
      c.pit.group.rotation.y = c.angle;
      if (c.cell !== undefined) c.pit.group.userData.lit = this.lit(p, c.cell);
      p.root.add(c.pit.group);
    }
    // Everywhere as bright as beside the first of them; the tunnel is darker.
    const first = p.cabs.find((c) => c.cell !== undefined);
    if (!first) return;
    const c = p.kind.layout.cells[first.cell!];
    const beside = turnedAbout([first.at[0] + 1.4 * Math.cos(first.angle) - c.shift[0], first.at[1] + 1.4 - c.shift[1], first.at[2] - 1.4 * Math.sin(first.angle) - c.shift[2]], -c.angle);
    const lamp = (power: number) => new Lit(`${p.key}/${c.like}`, p.root, { power, red: 0 }, beside);
    [p.cabLit, p.tubeLit] = [lamp(CABIN_LIGHT), lamp(TUNNEL_LIGHT)];
  }

  /** What belongs to the rail of a station, built when somebody first comes to one of its stops. */
  private cabsOf(k: Kind) {
    let c = this.cabs.get(k);
    if (!c) {
      const [form, bore] = [new CabinForm(k.mats, this.glass), new TunnelForm(k.mats)];
      const [own, tunnel] = [new Cabin(form), new Tunnel(bore)];
      own.group.visible = tunnel.group.visible = false;
      this.group.add(own.group, tunnel.group);
      this.ready.add(tunnel.group);
      this.cabs.set(k, c = { form, own, bore, tunnel });
    }
    const { form, bore } = c;
    return { ...c, pit: () => new Pit(bore), cabin: () => new Cabin(form) };
  }

  /** The room in which the cab stops for the i-th time. */
  private deckOf(l: Layout, i: number): number {
    const y = l.cab!.stops[i];
    return l.cells.find((c) => c.cab && Math.abs(c.a[1] - y) < 0.1)!.index;
  }

  /** The cab of a ship's lift with its shaft, and the doors before it on every deck. */
  private lift(k: Kind, { at, radius: r, stops, door }: NonNullable<Layout["cab"]>, root: THREE.Group, own: boolean, light: string): Cab {
    const { cab: group, markers, leaves, shaft } = buildLift(k.mats, this.glass, k.taste.low, r, door, stops);
    group.position.set(...at);
    shaft.position.set(at[0], 0, at[2]);
    root.add(group, shaft);
    const leaf = this.leaf(k, { kind: "door", half: door, high: CAB.door } as Portal);
    const decks = stops.map((y) => {
      const g = new THREE.Group();
      g.position.set(at[0], y, at[2]);
      const pair = [leaf.clone(), leaf.clone()] as const;
      pair[1].rotation.y = Math.PI;
      for (const x of pair) x.position.z = r + 0.09;
      g.add(...pair);
      root.add(g);
      return { group: g, leaves: pair, open: 0 };
    });
    // As bright as before its doors on the second deck, wherever it is; the shaft is darker.
    const { glow } = this;
    const room = this.deckOf(k.layout, 1);
    const lit = (share: number, frame: THREE.Object3D, y: number) =>
      new Lit(`${light}/${k.layout.cells[room].like}`, frame, own ? { get power() { return share * glow.power; }, get red() { return glow.red; } } : { power: share, red: 0 }, [at[0], stops[1] + y, at[2] + r + 0.9]);
    shaft.userData.lit = lit(SHAFT_LIGHT, shaft, 1.2);
    return { group, markers, leaves, shaft, decks, lit: (group.userData.lit = lit(CAB_LIGHT, group, 1.7)) };
  }

  /** Doors of the lift open for whoever stands before them or in the cab, which waits on every deck. */
  private hoist(dt: number, p: Place, now: ReadonlySet<number>, me: V3, shut: number | undefined, near: readonly V3[]): void {
    const [{ cab }, l] = [p, p.kind.layout];
    if (!cab || !l.cab) return;
    const { at, radius: r, stops } = l.cab;
    const deck = stops.reduce((a, y, i) => (Math.abs(y - me[1]) < Math.abs(stops[a] - me[1]) ? i : a), 0);
    const rides = shut !== undefined;
    const closed = rides && shut >= 1;
    cab.decks.forEach((d, i) => {
      const wanted = !rides && near.some((q) => Math.abs(q[1] - 1 - stops[i]) < 0.6 && Math.abs(q[0] - at[0]) < r + 0.3 && q[2] - at[2] > -r && q[2] - at[2] < r + 1.3) ? 1 : 0;
      d.open = rides && i === deck ? 1 - shut : THREE.MathUtils.clamp(wanted, d.open - dt / DOOR_S, d.open + dt / DOOR_S);
      const x = THREE.MathUtils.smootherstep(d.open, 0, 1) * (l.cab!.door - 0.03);
      const slide = (leaves: readonly THREE.Object3D[]) => leaves.forEach((o, k) => (o.position.x = k ? -x : x));
      slide(d.leaves);
      if (i === deck) slide(cab.leaves);
      // From the shaft one sees them from behind.
      d.group.visible = closed || now.has(this.deckOf(l, i));
    });
    cab.group.position.y = rides ? me[1] : stops[deck];
    cab.group.visible = cab.shaft.visible = rides || (cab.decks[deck].group.visible && cab.decks[deck].open > 0.01);
    mark(cab.markers, stops, cab.group.position.y);
  }

  /** Platform at every stop, of two halves that slide apart where nothing weighs anything, and the shaft between them. */
  private shaft(k: Kind, l: Layout, root: THREE.Group): THREE.Object3D[] {
    const { at, radius: r, stops } = l.lift!;
    const disc = new Kit<RoomMat>();
    const half = (points: readonly (readonly [number, number])[]) => new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), 24, 0, Math.PI);
    if (l.tower) return this.hatches(k, l, root);
    disc.add("panel", half([[0, -0.1], [r * 0.8, -0.1], [r - 0.01, -0.04], [r - 0.01, 0], [0, 0.002]]));
    disc.add("orange", new THREE.TorusGeometry(r - 0.03, 0.01, 6, 24, Math.PI), [0, 0.002, 0], [Math.PI / 2, 0, -Math.PI / 2]);
    disc.box("black", 0.02, 0.1, 2 * r - 0.06, [0.012, -0.045, 0]);
    disc.box("steel", 0.05, 0.02, 0.5 * r, [0.12, 0.006, 0], [0, 0, 0], 0.006);
    const leaf = disc.build(k.mats);
    const floor = new THREE.Group();
    const other = leaf.clone();
    other.rotation.y = Math.PI;
    floor.add(leaf, other);
    const tube = this.tube(k, l, root);
    const discs = stops.map((y) => {
      const d = floor.clone();
      d.position.set(at[0], y, at[2]);
      root.add(d);
      return d;
    });
    return [...discs, tube];
  }

  /** The shaft of a ship: a hatch in every deck, of two halves that slide apart beside the ladder and
   *  leave it its place. */
  private hatches(k: Kind, l: Layout, root: THREE.Group): THREE.Object3D[] {
    const { at, radius: r, stops } = l.lift!;
    const [deep, side] = NOTCH;
    const edge = r - 0.01;
    // One half, seen from above: x to the ladder, y to the side it slides to
    const from = Math.acos((edge - deep) / edge);
    const bends = from < Math.asin(side / edge) ? Math.asin(side / edge) : from;
    const rim = Array.from({ length: 21 }, (_, i) => bends + ((Math.PI - bends) * i) / 20).map((a) => new THREE.Vector2(edge * Math.cos(a), edge * Math.sin(a)));
    const outline = [new THREE.Vector2(edge - deep, 0.004), new THREE.Vector2(edge - deep, side), ...(rim[0].x > edge - deep ? [new THREE.Vector2(rim[0].x, side)] : []), ...rim.slice(0, -1), new THREE.Vector2(-edge, 0.004)];
    const plate = new THREE.ExtrudeGeometry(new THREE.Shape(outline), { depth: 0.07, bevelEnabled: false });
    const kit = new Kit<RoomMat>();
    kit.add("panel", plate, [0, 0, 0], [Math.PI / 2, 0, 0]);
    kit.box("black", 2 * r - deep - 0.16, 0.006, 0.03, [-deep / 2, 0.001, 0.022]);
    // Treads
    for (const z of [0.3, 0.45, 0.6]) kit.box("black", (z < 0.5 ? 1.1 : 0.9) * r, 0.006, 0.06 * r, [-0.1 * r, 0.002, z * r], [0, 0, 0], 0.002);
    kit.box("orange", 0.05, 0.008, side - 0.05, [edge - deep - 0.05, 0.002, side / 2]);
    kit.box("steel", 0.2, 0.018, 0.03, [-0.2 * r, 0.006, 0.1], [0, 0, 0], 0.006);
    const one = kit.build(k.mats);
    const other = one.clone();
    // Mirrored, not turned: the ladder is on the same side of both.
    other.scale.z = -1;
    const tube = this.tube(k, l, root);
    const discs = stops.map((y) => {
      const d = new THREE.Group();
      d.add(one.clone(), other.clone());
      d.position.set(at[0], y, at[2]);
      root.add(d);
      return d;
    });
    return [...discs, tube];
  }

  /** The walls of the shaft between the rooms, and in a ship its ladder. */
  private tube(k: Kind, l: Layout, root: THREE.Group): THREE.Object3D {
    const { at, radius: r, stops, end } = l.lift!;
    const walls = new Kit<RoomMat>();
    if (l.tower) {
      // Out through the nose, where the station begins
      const flange = new THREE.RingGeometry(r + 0.02, r + 1.4, 48);
      walls.add("panel", flange, [at[0], end - 0.02, at[2]], [Math.PI / 2, 0, 0]);
      walls.torus("orange", r + 0.04, 0.03, [at[0], end - 0.03, at[2]], [Math.PI / 2, 0, 0], 8, 48);
    }
    for (let i = 0; i + 1 < stops.length + Number(l.tower); i++) {
      const below = l.cells.filter((c) => c.lift?.up).sort((a, b) => Math.abs(a.a[1] - stops[i]) - Math.abs(b.a[1] - stops[i]))[0];
      const [y0, y1] = [stops[i] + (below?.high ?? 2.2), stops[i + 1] ?? end];
      if (y1 - y0 < 0.1) continue;
      walls.tube("panel", r + 0.06, r + 0.06, y1 - y0, [at[0], (y0 + y1) / 2, at[2]], [0, 0, 0], 40, true);
      const n = Math.max(1, Math.round((y1 - y0) / 1.6));
      for (let j = 0; j < n; j++) walls.torus("white", r + 0.045, 0.014, [at[0], y0 + ((j + 0.5) * (y1 - y0)) / n, at[2]], [Math.PI / 2, 0, 0], 6, 40);
      for (const a of [0.4, 2.7, 3.6, 5.9]) walls.rod("orange", [at[0] + (r - 0.02) * Math.sin(a), y0 + 0.05, at[2] + (r - 0.02) * Math.cos(a)], [at[0] + (r - 0.02) * Math.sin(a), y1 - 0.14, at[2] + (r - 0.02) * Math.cos(a)], 0.017, 8);
      if (l.tower) ladder(walls, [at[0] + r - LADDER.off, at[2]], [-1, 0], y0, y1 - 0.12);
    }
    const tube = walls.build(k.mats, false);
    root.add(tube);
    return tube;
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
      const b = this.bridges(p.model!);
      o.position.set(...b.at);
      o.quaternion.copy(b.turn);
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
      o.position.set(...c.shift);
    }
    o.userData.lit = this.lit(p, index);
    p.cells[index] = o;
    p.root.add(o);
    return o;
  }

  /** Into the axes of the place itself. */
  private inside(p: Place, at: V3): V3 {
    return v3(SPOT.set(at[0] - p.at[0], at[1] - p.at[1], at[2] - p.at[2]).applyQuaternion(BACK.copy(p.turn).conjugate()));
  }

  private outside(p: Place, at: V3): V3 {
    const t = SPOT.set(...at).applyQuaternion(p.turn);
    return [t.x + p.at[0], t.y + p.at[1], t.z + p.at[2]];
  }

  /** Where the places stand in this picture. Comes before anybody asks where the eyes are: whoever changes the ship
   *  changes the axes of the scene, and with those of the last picture one would look out of nowhere for a moment. */
  settle(w: Omit<Afoot, "floats" | "climbs" | "slips">): void {
    const { foot } = w;
    this.near = foot.places.length > 0 && !foot.ride ? foot.places : [{ ship: w.ship, model: w.model, quarter: false, turn: STILL, at: { x: 0, y: 0, z: 0 } }];
    this.places = this.near.map((n) => this.build(n, n.ship === w.ship));
    // On board of the own ship the scene has the axes of its bridge, or everything there would have to move.
    if (foot.atHome) {
      const b = this.bridges(w.model);
      this.back.compose(new THREE.Vector3(...b.at), b.turn, ONE);
    } else this.back.identity();
    this.frame.copy(this.back).invert();
    this.frame.decompose(this.group.position, this.group.quaternion, this.group.scale);
    this.group.updateMatrixWorld();
    for (const p of this.places) {
      p.root.position.set(...p.at);
      p.root.quaternion.copy(p.turn);
      const boat = w.enters && p.ship === w.enters.ship && w.boats.find((b) => b.id === w.enters!.boat);
      if (boat) this.hole(p, boat);
    }
    const ride = this.seat(toRoom(w.at), w.trip);
    if (!ride && this.ride) this.arrive(this.ride);
    this.ride = ride;
  }

  /** The cabin in which the player came is the one that waits there now. */
  private arrive({ at, angle, looks, side }: Riding): void {
    const c = this.places[0].cabs.find((x) => Math.hypot(...x.at.map((v, i) => v - at[i])) < 1);
    if (!c) return;
    const same = Math.cos(c.angle - angle) >= 0 ? side : -side;
    [c.looks, c.up, c.lid, c.doors] = [looks, 1, 1, same > 0 ? [1, 0] : [0, 1]];
  }

  /** Where the player sits in their cabin. It lies on as it lay, though its two ends are alike for the core. */
  private seat(at: V3, trip?: TripView): Riding | undefined {
    if (!trip) return undefined;
    const [here] = this.places;
    const was = this.ride;
    const stop = (n?: number) => here.cabs.find((c) => (n === undefined ? Math.hypot(...c.at.map((x, i) => x - this.inside(here, at)[i])) < 1 : c.stop === n));
    // Where the cylinder begins the axes have other names, and nothing turns.
    const before = was && was.place !== here.key ? was.angle + trip.courseRad - was.looks : was?.angle ?? stop()?.angle;
    const angle = alike(trip.cabinRad, before);
    const end = was?.end ?? (Math.cos(trip.courseRad - angle) >= 0 ? -1 : 1);
    const right = [Math.cos(angle), -Math.sin(angle)];
    const beside = (p: V3) => ((p[0] - at[0]) * right[0] + (p[2] - at[2]) * right[1] >= 0 ? 1 : -1);
    const goal = trip.leftS < trip.lastsS / 2 ? stop(trip.to) : undefined;
    // In through the door before which they stood, and out where the stop is.
    const side = goal ? Math.sign(Math.cos(goal.angle - angle)) || 1 : was?.side ?? beside(this.me);
    return {
      place: here.key, at, angle, end, side, looks: trip.courseRad, seat: seatOf(at, angle, end),
      door: [at[0] + side * right[0] * DOORSTEP, at[1], at[2] + side * right[1] * DOORSTEP],
    };
  }

  /** `yaw` is where the player looks in their seat, or on foot in the axes of the place; `eye` their eyes in the scene. */
  update(dt: number, w: Afoot, yaw: number, eye: THREE.Vector3, camera: THREE.PerspectiveCamera): void {
    const { foot } = w;
    this.clock += dt;
    // Between two ships one is in none of them; the own one may be made ready just then.
    const { near, places } = this;
    const own = this.bridges(w.model);
    const [here] = places;
    this.ready.end();
    if (this.coming && places.includes(this.coming)) this.coming = undefined;
    for (const p of this.known.values()) p.root.visible = places.includes(p) || p === this.coming;
    if (this.model) this.model.visible = false;
    const home = places.find((p) => p.key === `ship-${w.ship}-${w.model}`);
    if (home) this.home.compose(new THREE.Vector3(...home.at), home.turn, ONE).multiply(new THREE.Matrix4().compose(new THREE.Vector3(...own.at), own.turn, ONE)).premultiply(this.frame);
    const me = toRoom(w.at);
    this.me = me;
    const middle: V3 = [me[0], me[1] + 1, me[2]];
    const looks = v3(eye.clone().applyMatrix4(this.back));
    this.height = w.at.y;
    this.day.power = MOONLIT + (1 - MOONLIT) * foot.daylight;

    const people = foot.people.map((x) => {
      const [at, turn] = [toRoom(x.at), turnOf(x.turn)];
      const up = new THREE.Vector3(0, 1, 0).applyQuaternion(turn);
      return { x, at, turn, middle: [at[0] + up.x, at[1] + up.y, at[2] + up.z] as V3 };
    });
    this.slide(dt, places, [middle, ...people.map((q) => q.middle)]);
    const light = Math.hypot(foot.weight.x, foot.weight.y, foot.weight.z) < CALM;
    const climbers = [{ x: foot, at: me }, ...people].flatMap(({ x, at }) => (x.climbsUp === undefined ? [] : [{ at, up: x.climbsUp }]));
    this.unlock(dt, here, light ? [...(foot.adrift ? [middle] : []), ...people.filter((q) => q.x.adrift).map((q) => q.middle)] : [], climbers);
    const inCab = foot.riding && foot.climbsUp === undefined && here.cab !== undefined;
    const { ride } = this;
    // Under the lid nobody sees anything of the halls.
    const below = ride !== undefined && ride.at[1] > here.deep - 0.02 && !here.cabs.some((c) => c.pit && c.lid > 0 && Math.hypot(c.at[0] - ride.at[0], c.at[2] - ride.at[2]) < 1);

    // What is to be seen: from room to room through everything open, also into other places
    const cell = cellAt(here.kind.layout, foot.seated ? toRoomOf(own) : this.inside(here, foot.adrift ? middle : [me[0], me[1] + 0.05, me[2]]));
    if (here.key !== this.here) this.cell = -1;
    this.here = here.key;
    if (cell !== undefined) this.cell = cell;
    const shown = new Map<Place, Set<number>>();
    const queue: { p: Place; from: number[] }[] = [{ p: here, from: this.cell < 0 ? [0] : [this.cell] }];
    const { lift } = here.kind.layout;
    const inShaft = lift !== undefined && foot.adrift && me[1] < 4 && Math.hypot(me[0] - lift.at[0], me[2] - lift.at[2]) < lift.radius + 0.4;
    if ((foot.riding && !inCab) || inShaft || here.ajar.some((x) => x > 0.01)) queue[0].from.push(...here.kind.layout.cells.filter((c) => c.lift).map((c) => c.index));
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
    if (below) shown.clear();
    if (inCab) {
      // Behind closed doors there is nothing else to be seen; where they open next is made ready on the way.
      const { stops } = here.kind.layout.cab!;
      const i = stops.reduce((a, y, k) => (Math.abs(y - me[1]) < Math.abs(stops[a] - me[1]) ? k : a), 0);
      const next = this.deckOf(here.kind.layout, i);
      if (here.cab!.decks.every((d) => d.open < 0.01)) {
        shown.clear();
        if (here.kind.layout.cells[next].kind !== RoomKind.Bridge) this.room(here, next);
      }
    }
    for (const p of places) {
      this.scar(p, w.boats, shown.get(p));
      this.tear(p, w, dt, shown.get(p));
      // The core puts the people of enemy ships where they fight.
      if (p.crew) p.crew.visible = p.ship === undefined || !w.hostile(p.ship);
    }
    this.windows = false;
    this.bridge = false;
    // Over the ground, also on the way down along a spoke, and through the shaft from below
    const park = here.key === CYLINDER ? here.kind.layout.cells.findIndex((c) => c.kind === RoomKind.Park) : -1;
    this.open = park >= 0 && (outdoors(w.at) || shown.get(here)?.has(park) === true);
    if (this.open) {
      const country = this.landOf(here);
      country.update(dt, me, this.inside(here, looks), foot.daylight);
      this.windows = true;
    }
    this.country?.show(this.open);
    const room = here.kind.layout.cells[this.cell];
    this.sunny = here.key !== CYLINDER && (!room || room.kind === RoomKind.Bridge || hasWindows(room));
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
        const riding = p === here && foot.riding && !p.kind.layout.tower;
        const shaft = cells.some((c) => c.lift && now.has(c.index));
        const decks = lift.stops.map((y) => cells.some((c) => now.has(c.index) && y > c.a[1] - 1 && y < c.b[1] + 1));
        p.discs.forEach((o, i) => {
          if (i === lift.stops.length) {
            o.visible = shaft;
            return;
          }
          o.visible = riding ? i === 0 : shaft || decks[i] || decks[i + 1] === true;
          const open = THREE.MathUtils.smootherstep(p.ajar[i], 0, 1);
          o.position.y = riding ? me[1] : lift.stops[i] - 0.05 * Math.min(1, 8 * open);
          const axis = p.kind.layout.tower ? "z" : "x";
          o.children[0].position[axis] = open * (lift.radius + 0.05);
          o.children[1].position[axis] = -open * (lift.radius + 0.05);
        });
      }
    }
    for (const p of places) this.hoist(dt, p, shown.get(p) ?? new Set(), p === here ? me : this.inside(p, me), p === here && inCab ? foot.cab?.shut ?? 0 : undefined, [middle, ...people.filter((q) => q.x.cabShut === undefined).map((q) => q.middle)].map((q) => this.inside(p, q)));
    this.cabins(dt, places, shown, w, me, [middle, ...people.filter((q) => !q.x.rides).map((q) => q.middle)], people.filter((q) => q.x.rides));
    // The next room is made ready while nobody waits for it.
    if (foot.trip) this.foresee(places, foot.trip.to);
    if (!foot.seated) this.prepare(places);
    this.ready.begin(this.group as unknown as THREE.Scene);
    for (const g of this.globes) g.rotation.y += dt * 0.05;

    // Everybody else, nearest first
    const list = people.map(({ x, at, turn, middle: mid }) => ({ x, at, turn, mid, far: Math.hypot(at[0] - me[0], (at[1] - me[1]) * 3, at[2] - me[2]) }))
      .flatMap((q) => {
        for (const p of places) {
          const [k, m] = q.x.adrift ? [0, 1] : [0.95, 0.05];
          const n = cellAt(p.kind.layout, this.inside(p, [q.at[0] * k + q.mid[0] * m, q.at[1] * k + q.mid[1] * m, q.at[2] * k + q.mid[2] * m]));
          if (n !== undefined && shown.get(p)?.has(n)) return [{ ...q, lit: this.lightAt(p, n) }];
        }
        return [];
      }).filter((q) => !lifted(q.x) || here.kind.layout.cab === undefined || (inCab && q.far < 1.5)).sort((a, b) => a.far - b.far).flatMap(({ x, at, turn, lit }) => {
        const one = this.someone(x, at, turn, near, w);
        const isPlayer = x.role === PersonRole.Player;
        w.bodies?.build(isPlayer, x.id, one.figure[0] === "m");
        one.body = w.bodies?.of(isPlayer, x.id);
        if (x.rides) return [{ ...one, ...this.sits(x, at, turn), lit }];
        return this.climb(one, x, here, w.enters !== undefined) ? [{ ...one, lit }] : [];
      });
    const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    // They live in the axes of the place, like the rooms.
    view.planes.forEach((q) => q.applyMatrix4(this.back));
    if (this.still) return;
    w.bodies?.build(true, w.ship, FIGURES[w.figure]?.[0] === "m");
    this.walkers.update(dt, list, new THREE.Vector3(...looks), view);
    this.fight(dt, w, places, camera, people);

    this.body.group.visible = !w.enters;
    this.body.dress(FIGURES[w.figure] ?? "f1", this.classes[w.model].cloth, "#b9741f");
    const seat = foot.seated ? own.seat : ride ? ARMCHAIR : undefined;
    if (this.cell >= 0) this.body.group.userData.lit = inCab ? here.cab!.lit : (ride && here.cabLit) || this.lightAt(here, this.cell);
    if (ride) this.body.hang(new THREE.Vector3(...ride.seat), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ride.looks, 0)));
    else if (seat) this.body.hang(new THREE.Vector3(...own.at), own.turn);
    else this.body.hang(new THREE.Vector3(), new THREE.Quaternion());
    const { x, y, z } = foot.velocity;
    this.body.group.visible = !w.slips;
    this.body.update(dt, {
      at: seat ? new THREE.Vector3(...seat.at) : new THREE.Vector3(me[0], me[1] + foot.upM, me[2]), yaw: seat ? 0 : yaw + Math.atan2(Math.sin(TO_LADDER - yaw), Math.cos(TO_LADDER - yaw)) * w.climbs, eye: new THREE.Vector3(...looks), seat,
      speed: ride ? 0 : foot.adrift ? Math.hypot(x, y, z) : Math.hypot(x, z), low: foot.low, looks: ride ? yaw - ride.looks : seat ? yaw : (yaw - TO_LADDER) * w.climbs, dressed: foot.onFoe ? 1 : this.dressed, weapon: w.weapon,
      floats: w.floats, pitch: w.pitch, pulls: foot.inReach, climbs: w.climbs, body: w.bodies?.of(true, w.ship),
    });
  }

  /** The holes in the walls of a place that boarders have made. */
  private scar(p: Place, boats: readonly BoatView[], now?: ReadonlySet<number>): void {
    const here = boats.filter((b) => b.on === p.ship && !b.flying);
    for (const [id, h] of p.holes) {
      if (here.some((b) => b.id === id)) continue;
      // Welded up again
      p.holes.delete(id);
      forget(h.group);
      if (h.shown) this.cut(p, h.cell);
    }
    for (const b of here) {
      if (b.burnt < 1) {
        this.watched.add(b.id);
        continue;
      }
      const h = this.hole(p, b);
      if (!h) continue;
      if (h.since === undefined) h.since = this.watched.has(b.id) ? this.clock : -1e3;
      if (!h.shown) this.breach(p, h);
      h.group.visible = h.cell === undefined || now?.has(h.cell) === true;
      const t = this.clock - h.since;
      h.group.traverse((o) => {
        if (o.name === "plate") layPlate(o, h.pod, t);
        if (o.name === "edge") (o.userData.cut as THREE.Vector4).set(1, 0, Math.min(1, t / EDGE_S), 0);
      });
    }
  }

  private breach(p: Place, h: Hole): void {
    if (h.cell !== undefined) this.room(p, h.cell);
    h.shown = true;
    this.cut(p, h.cell);
  }

  /** The holes that shots have made (AP-91), as the core says where they come into a room. */
  private tear(p: Place, w: Afoot, dt: number, now?: ReadonlySet<number>): void {
    const version = w.worn.find((x) => x.id === p.ship)?.version ?? 0;
    if (p.ship !== undefined && version !== p.worn) {
      p.worn = version;
      const old = p.gashes;
      const all = w.scars(p.ship).filter((s) => s.inside && s.size >= GASH.least).sort((a, b) => b.size - a.size).slice(0, MOST_GASHES);
      p.gashes = all.flatMap((s) => {
        const key = `${Object.values(s.inside!.at).map((x) => x.toFixed(1)).join()} ${s.size.toFixed(2)}`;
        const known = old.find((g) => g.key === key);
        if (known) known.since = this.clock - s.ageS;
        return known ?? this.gash(p, key, s) ?? [];
      });
      const changed = new Set<number>();
      for (const g of p.gashes) if (!old.includes(g)) changed.add(g.cell);
      for (const g of old) {
        if (p.gashes.includes(g)) continue;
        changed.add(g.cell);
        unmake(g);
      }
      for (const cell of changed) p.toCut.add(cell);
    }
    for (const cell of p.toCut) {
      // A room that nobody has seen yet is cut as soon as there is one.
      if (!now?.has(cell) || !p.cells[cell]) continue;
      p.toCut.delete(cell);
      this.cut(p, cell);
    }
    for (const g of p.gashes) {
      g.group.visible = now?.has(g.cell) === true;
      if (!g.group.visible) continue;
      const t = this.clock - g.since;
      for (const o of g.group.children) {
        if (o.name === "edge") (o.userData.cut as THREE.Vector4).set(1, 0, Math.min(1, t / EDGE_S), 0);
        if (o.name === "soot") (o.userData.cut as THREE.Vector4).set(1.1, 0, Math.min(1, t / EDGE_S), 0);
      }
      if (t < DRAUGHT_S) this.skirmish.draw(new THREE.Vector3(...this.outside(p, v3(g.group.position))), g.out.clone().negate().applyQuaternion(p.turn), g.r * (1 - t / DRAUGHT_S), dt);
    }
  }

  private gash(p: Place, key: string, { inside, size, ageS }: ScarView): Gash | undefined {
    const { at, out, deep } = inside!;
    const [spot, away] = [new THREE.Vector3(...toRoom(at)), new THREE.Vector3(...toRoom(out))];
    const cell = cellAt(p.kind.layout, v3(spot.clone().addScaledVector(away, -0.1)));
    // The bridge has walls of its own, no plan knows where they are, and seated one sees another picture of it.
    if (cell === undefined || p.kind.layout.cells[cell].kind === RoomKind.Bridge) return undefined;
    const r = Math.min(size, GASH.most);
    // Below a floor and above a ceiling is the next deck or a tank.
    const sky = deep <= OUTSIDE && Math.abs(out.y) < 0.5;
    const group = buildGash(r, THREE.MathUtils.clamp(deep, 0.9, DEEPEST), sky, hashed(Math.round(97 * (at.x + 3 * at.y + 7 * at.z)) + 5000, 1000) / 50, p.kind.mats);
    group.position.copy(spot);
    group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), away);
    group.userData.lit = this.lit(p, cell);
    for (const o of group.children) if (o.name) o.userData.cut = new THREE.Vector4(1, 0, 1, 0);
    p.root.add(group);
    return { key, group, cell, r, out: away, since: this.clock - ageS };
  }

  /** The walls of a room with all the holes that are in it now. */
  private cut(p: Place, cell: number | undefined): void {
    const room = cell === undefined ? undefined : p.cells[cell];
    if (!room) return;
    p.root.updateWorldMatrix(true, true);
    const into = (group: THREE.Object3D, y: number) => group.matrixWorld.clone().multiply(new THREE.Matrix4().makeTranslation(0, y, 0)).invert();
    const holes = [
      ...[...p.holes.values()].filter((h) => h.shown && h.cell === cell).map((h) => ({ of: h as object, into: into(h.group, h.pod ? MIDDLE.pod : MIDDLE.suit), r: h.pod ? HOLE.pod : HOLE.suit })),
      ...p.gashes.filter((g) => g.cell === cell).map((g) => ({ of: g as object, into: into(g.group, 0), r: g.r })),
    ];
    const done = p.done.get(cell!) ?? [];
    p.done.set(cell!, holes.map((h) => h.of));
    // One more hole goes into the walls as they are; only when one is mended they are cut from the start.
    const grown = done.every((of) => holes.some((h) => h.of === of));
    const fresh = grown ? holes.filter((h) => !done.includes(h.of)) : holes;
    room.traverse((o) => {
      if (!(o instanceof THREE.Mesh) || o instanceof THREE.InstancedMesh || o instanceof THREE.SkinnedMesh) return;
      const before = o.geometry as THREE.BufferGeometry;
      const whole = p.whole.get(o) ?? before;
      let now = grown ? before : whole;
      if (!whole.boundingBox) whole.computeBoundingBox();
      for (const h of fresh) {
        const to = h.into.clone().multiply(o.matrixWorld);
        const box = whole.boundingBox!.clone().applyMatrix4(to);
        if (!box.intersectsBox(new THREE.Box3(new THREE.Vector3(-h.r, -h.r, -0.6), new THREE.Vector3(h.r, h.r, 0.45)))) continue;
        const next = punch(now, to, h.r, -0.6, 0.45);
        if (!next) continue;
        if (now !== whole && now !== before) now.dispose();
        now = next;
      }
      if (now === before) return;
      if (before !== whole) before.dispose();
      o.geometry = now;
      if (now === whole) p.whole.delete(o);
      else p.whole.set(o, whole);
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
    const h: Hole = { group, cell, pod: b.pod, shown: false };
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
    const from = h.group.localToWorld(new THREE.Vector3(0, 0.25, -1.2)).applyMatrix4(this.back);
    const step = h.group.localToWorld(new THREE.Vector3(0, 0.2, 0.15)).applyMatrix4(this.back);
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
    const p = this.build({ station: undefined, ship, model, quarter: false, turn: STILL, at: { x: 0, y: 0, z: 0 } }, false);
    p.root.visible = true;
    this.face().visible = true;
    const next = p.kind.layout.cells.find((c) => !p.cells[c.index]);
    if (next) this.room(p, next.index);
    if (!boat || boat.flying) return;
    this.watched.add(boat.id);
    const h = this.hole(p, boat);
    if (!h || (h.cell !== undefined && !p.cells[h.cell])) return;
    if (!h.shown) this.breach(p, h);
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
      const start = from ? from.applyMatrix4(this.back) : new THREE.Vector3(...toRoom(s.start)).add(new THREE.Vector3(0, -0.12, 0));
      this.skirmish.shot(s, start, new THREE.Vector3(...toRoom(s.end)));
    }
    const wounds: Wound[] = [];
    for (const p of places) {
      for (const b of w.boats) {
        const hole = b.on === p.ship && !b.flying ? p.kind.breaches[b.hole] : undefined;
        if (!hole) continue;
        const at = toRoom(hole.at);
        const cell = cellAt(p.kind.layout, [at[0], at[1] + 0.05, at[2]]);
        const out = new THREE.Vector3(hole.side, 0, 0).applyQuaternion(p.turn);
        wounds.push({
          key: `${b.on} ${b.id}`, at: new THREE.Vector3(...this.outside(p, [this.wall(p.kind, cell, hole.side, at), at[1], at[2]])), out, pod: b.pod, burnt: b.burnt,
          open: b.burnt < 1 ? undefined : this.clock - (p.holes.get(b.id)?.since ?? -1e3),
        });
      }
    }
    this.skirmish.update(dt, camera, wounds);
  }

  private someone(x: NearPerson, at: V3, turn: THREE.Quaternion, near: readonly NearPlace[], w: Afoot): Omit<Someone, "lit"> {
    const all = {
      key: keyOf(x, w), at: new THREE.Vector3(...at), turn, yaw: x.headingRad, adrift: x.adrift, climbs: x.climbsUp !== undefined,
      speed: x.adrift ? Math.hypot(x.velocity.x, x.velocity.y, x.velocity.z) : Math.hypot(...planar(x.velocity, turn)),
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
    if (x.seated && model !== undefined) all.turn = turn.clone().multiply(this.bridges(model).turn);
    return {
      ...all, figure: FIGURES[w.figures(x.id)] ?? "f1", ...(x.foe ? FOE : { cloth: this.classes[model ?? w.model].cloth, mark: "#b9741f" }),
      seat: x.seated && model !== undefined ? this.bridges(model).seat : undefined, suit: !x.seated && fighting,
    };
  }

  /** Cabins: those that wait, the one of the player with its tunnel, and those of others. */
  private cabins(dt: number, places: readonly Place[], shown: ReadonlyMap<Place, ReadonlySet<number>>, { foot, trip }: Afoot, me: V3, people: readonly V3[], riders: readonly { x: NearPerson; at: V3; turn: THREE.Quaternion }[]): void {
    const { ride } = this;
    const [here] = places;
    const slow = (x: number, goal: number, s: number) => THREE.MathUtils.clamp(goal, x - dt / s, x + dt / s);
    for (const p of places) {
      const now = shown.get(p);
      const [from, ...feet] = [me, ...(ride ? [me] : []), ...riders.map((r) => r.at)].map((q) => this.inside(p, q));
      const near = people.map((q) => this.inside(p, q));
      for (const c of p.cabs) {
        // In sight, or the player is just on their way through its lid
        const [far, over] = [Math.hypot(c.at[0] - from[0], c.at[2] - from[2]), from[1] - c.at[1]];
        const seen = c.cell !== undefined && now?.has(c.cell) === true && Math.hypot(far, over) < CAB_SEEN;
        const busy = feet.find((q) => Math.hypot(q[0] - c.at[0], q[2] - c.at[2]) < 1 && Math.abs(q[1] - c.at[1]) < DEEP + 0.3);
        if (!busy) c.gone = undefined;
        if (busy) {
          const gone = Math.abs(busy[1] - c.at[1]);
          c.up = gone < 0.4 ? 1 : 0;
          // It closes over the roof of one that is down, and is open again before one comes up.
          c.lid = slow(c.lid, gone < LID_AT || (c.gone !== undefined && gone < c.gone - 1e-4) ? 1 : 0, LID_S);
          c.gone = gone;
        } else if (!seen) [c.up, c.lid] = [1, 1];
        else {
          c.lid = slow(c.lid, 1, LID_S);
          if (c.lid === 1) c.up = slow(c.up, 1, c.pit ? RISE_S : 2 * RISE_S);
        }
        const [cos, sin] = [Math.cos(c.angle), Math.sin(c.angle)];
        [1, -1].forEach((side, i) => {
          const wanted = !busy && c.up === 1 && near.some((q) => Math.abs(q[1] - 1 - c.at[1]) < 0.8 && Math.hypot(q[0] - c.at[0] - side * cos * DOORSTEP, q[2] - c.at[2] + side * sin * DOORSTEP) < AT_DOOR);
          c.doors[i] = slow(c.doors[i], wanted ? 1 : 0, CABIN_DOOR_S);
        });
        if (c.pit) {
          // From the tunnel one sees the lid from below.
          c.pit.group.visible = seen || (ride !== undefined && far < PIT_SEEN && Math.abs(over) < DEEP + 0.3);
          c.pit.put(c.lid, busy ? (Math.hypot(busy[0] - c.at[0], busy[2] - c.at[2]) < 0.1 ? Math.min(DEEP, Math.abs(busy[1] - c.at[1])) : DEEP) : DEEP * (1 - THREE.MathUtils.smootherstep(c.up, 0, 1)));
        }
        const stands = seen && !busy && c.up > 0;
        if (stands && !c.one) {
          c.one = this.cabsOf(p.kind).cabin();
          c.one.group.userData.lit = p.cabLit;
          p.root.add(c.one.group);
        }
        if (!c.one) continue;
        c.one.group.visible = stands;
        const way = 1 - THREE.MathUtils.smootherstep(c.up, 0, 1);
        if (stands) c.one.put([c.at[0], c.at[1] + way * (c.pit ? -DEEP : FROM_ABOVE), c.at[2]], c.angle, c.looks, c.doors);
      }
    }
    for (const [k, { own, tunnel }] of this.cabs) if (k !== here.kind || !ride) own.group.visible = tunnel.group.visible = false;
    if (ride && trip) {
      const { own, tunnel } = this.cabsOf(here.kind);
      own.group.visible = true;
      [own.group.userData.lit, tunnel.group.userData.lit] = [here.cabLit, here.tubeLit];
      // The seats of the one that waited come round while one sits down.
      const gone = trip.lastsS - trip.leftS;
      if (gone < SIT_S) {
        const c = here.cabs.find((x) => Math.hypot(x.at[0] - me[0], x.at[2] - me[2]) < 1);
        this.turnsFrom ??= c?.looks ?? ride.looks;
      } else this.turnsFrom = undefined;
      const off = this.turnsFrom === undefined ? 0 : Math.atan2(Math.sin(this.turnsFrom - ride.looks), Math.cos(this.turnsFrom - ride.looks));
      const open = Math.min(1, trip.open * (gone < trip.lastsS / 2 ? 1.7 : 1));
      own.put(ride.at, ride.angle, ride.looks + off * (1 - THREE.MathUtils.smootherstep(gone, 0, SIT_S)), ride.side > 0 ? [open, 0] : [0, open]);
      const { x, y, z } = foot.velocity;
      const lone = here.cabs.find((c) => !c.pit);
      const shift = place(trip.behindM, trip.aheadM).at;
      const begins = [ride.at[0] - Math.sin(trip.cabinRad) * shift, ride.at[2] - Math.cos(trip.cabinRad) * shift];
      tunnel.put({
        at: ride.at, level: here.deep, angle: trip.cabinRad, behind: trip.behindM, ahead: trip.aheadM, speed: Math.hypot(x, z),
        stop: here.cabs.some((c) => c.pit && Math.hypot(c.at[0] - begins[0], c.at[2] - begins[1]) < 1.5),
        free: lone !== undefined && Math.hypot(lone.at[0] - ride.at[0], lone.at[2] - ride.at[2]) < 1 && (Math.abs(y) > 0.01 || ride.at[1] < here.deep - 0.01),
      });
    } else this.turnsFrom = undefined;
    const gone = new Set(this.others.keys());
    for (const { x, at, turn } of riders) {
      const { courseRad, cabinRad, open } = x.rides!;
      const key = `${x.role} ${x.id}`;
      // Under the floor nobody sees them.
      const p = places.find((q) => q.cabs.length > 0 && this.inside(q, at)[1] > q.deep - 40);
      const deep = p ? this.inside(p, at)[1] - p.deep : 0;
      if (!p || (deep > -2 && deep < DEEP - LID_AT)) continue;
      gone.delete(key);
      const was = this.others.get(key);
      const angle = alike(cabinRad, was?.angle);
      const end = was?.end ?? (Math.cos(courseRad - angle) >= 0 ? -1 : 1);
      const one = was?.one ?? this.cabsOf(p.kind).cabin();
      if (!was) this.group.add(one.group);
      this.others.set(key, { one, angle, end });
      one.put(at, angle, courseRad, [open, open]);
      one.group.quaternion.premultiply(turn);
      one.group.userData.lit = p.cabLit;
    }
    for (const key of gone) {
      this.others.get(key)!.one.group.removeFromParent();
      this.others.delete(key);
    }
  }

  /** Where the seats of a cabin looked before the player sat down. */
  private turnsFrom?: number;

  /** Somebody else in their seat in a cabin. */
  private sits(x: NearPerson, at: V3, turn: THREE.Quaternion): Pick<Someone, "at" | "yaw" | "seat" | "speed"> {
    const { angle, end } = this.others.get(`${x.role} ${x.id}`) ?? { angle: x.rides!.cabinRad, end: -1 };
    const off = new THREE.Vector3(...seatOf([0, 0, 0], angle, end)).applyQuaternion(turn);
    return { at: off.add(new THREE.Vector3(...at)), yaw: x.rides!.courseRad, seat: ARMCHAIR, speed: 0 };
  }

  private far(c: Cell, p: V3): number {
    const t = c.long === 0 ? 0 : THREE.MathUtils.clamp((p[0] - c.a[0]) * c.way[0] + (p[2] - c.a[2]) * c.way[1], 0, c.long);
    return Math.max(0, Math.hypot(p[0] - c.a[0] - c.way[0] * t, p[1] - c.a[1] - 1.5, p[2] - c.a[2] - c.way[1] * t) - c.half);
  }

  /** The hatch of another place right before this one. */
  private across(places: readonly Place[], p: Place, d: Door): { p: Place; d: Door } | undefined {
    const at = this.outside(p, heart(d.portal));
    for (const q of places) {
      if (q === p) continue;
      for (const e of q.doors) {
        if (e.portal.kind !== "port") continue;
        const b = this.outside(q, heart(e.portal));
        if (Math.hypot(at[0] - b[0], at[1] - b[1], at[2] - b[2]) < 0.8) return { p: q, d: e };
      }
    }
    return undefined;
  }

  /** The hatches between the decks open for whoever floats close to one: `near` are their middles. */
  private unlock(dt: number, p: Place, near: readonly V3[], climbers: readonly { at: V3; up: boolean }[]): void {
    const { lift } = p.kind.layout;
    if (!lift) return;
    lift.stops.forEach((y, i) => {
      const wanted = near.some((q) => Math.hypot(q[0] - lift.at[0], q[2] - lift.at[2]) < lift.radius + 0.7 && Math.abs(q[1] - y) < 2)
        // From before a head or a foot gets there until the rest of them is through
        || climbers.some(({ at: q, up }) => Math.hypot(q[0] - lift.at[0], q[2] - lift.at[2]) < lift.radius && (up ? y > q[1] + 0.05 && y < q[1] + 2.9 : y < q[1] + 2 && y > q[1] - 0.9)) ? 1 : 0;
      const step = dt / DOOR_S;
      p.ajar[i] = THREE.MathUtils.clamp(wanted, p.ajar[i] - step, p.ajar[i] + step);
    });
  }

  /** Doors open for whoever comes near, which their middles say; hatches only where another place lies behind them. */
  private slide(dt: number, places: readonly Place[], people: readonly V3[]): void {
    for (const p of places) {
      const list = people.map((q) => this.inside(p, q));
      for (const d of p.doors) {
        const { flat, high } = d.portal;
        const close = list.some((q) => (flat ? Math.hypot(q[0] - d.mid[0], q[1] - d.mid[1], q[2] - d.mid[2]) < NEAR_DOOR
          : Math.abs(q[1] - d.mid[1] - high / 2) < 0.75 + high / 2 && Math.hypot(q[0] - d.mid[0], q[2] - d.mid[2]) < NEAR_DOOR));
        d.wanted = close && (d.portal.kind === "door" || this.across(places, p, d)) ? 1 : 0;
        const step = dt / DOOR_S;
        d.open = THREE.MathUtils.clamp(d.wanted, d.open - step, d.open + step);
        const x = THREE.MathUtils.smootherstep(d.open, 0, 1) * (d.portal.half + 0.02);
        d.leaves[0].position.x = x;
        d.leaves[1].position.x = -x;
      }
    }
  }

  /** Somebody with a face, never seen: on the own bridge there may be nobody one looks at, and the first one met shall
   *  not make the picture stand still. */
  private face(): THREE.Group {
    if (!this.model) {
      const model = this.model = new THREE.Group();
      model.visible = false;
      this.group.add(model);
      void this.walkers.sample().then((o) => {
        model.add(o);
        this.ready.add(model);
      });
    }
    return this.model;
  }

  /** A capsule to the cylinder arrives in its park: all of that is built and drawn once on the way, one thing a picture. */
  private foresee(places: readonly Place[], stop: number): void {
    if (stop < FIRST_IN_CYLINDER || !places.some((p) => p.key === DOCKS)) return;
    if (this.coming) {
      this.next(this.coming);
      return;
    }
    if (this.known.has(CYLINDER)) return;
    // Far below, where nobody looks
    const p = this.build({ station: SortieStation.Tidewater, quarter: true, at: { x: 0, y: -1e5, z: 0 }, turn: STILL }, false);
    p.root.position.set(...p.at);
    this.coming = p;
  }

  /** Builds one thing that is still missing in a place and has it drawn once, unseen; false if there is none. */
  private next(p: Place): boolean {
    if (p.key === CYLINDER && !this.country) {
      this.offer(p);
      return true;
    }
    const { cells } = p.kind.layout;
    const c = cells.find((x) => x.kind !== RoomKind.Bridge && !p.cells[x.index] && p.kind.built.get(x.like) === undefined);
    if (!c) return false;
    const room = this.room(p, c.index);
    room.visible = false;
    this.ready.add(room);
    return true;
  }

  /** The country, unseen, among what is to be drawn once. Its shaders are its own: nobody shall wait for them up there. */
  private offer(p: Place): void {
    const country = this.landOf(p);
    country.show(false);
    this.ready.add(...country.pieces);
  }

  private prepare(places: readonly Place[]): void {
    this.face();
    places.some((p) => this.next(p));
  }

  dispose(): void {
    this.seam.dispose();
    this.groove.dispose();
    this.walkers.dispose();
    this.body.dispose();
    this.skirmish.dispose();
    this.country?.dispose();
    this.things.dispose();
    for (const p of this.known.values()) {
      for (const [o, whole] of p.whole) {
        (o.geometry as THREE.BufferGeometry).dispose();
        o.geometry = whole;
      }
      for (const g of p.gashes) unmake(g);
    }
    for (const k of this.kinds.values()) {
      for (const b of k.built.values()) b.group.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
      k.free();
    }
    for (const c of this.cabs.values()) {
      c.form.dispose();
      c.bore.dispose();
    }
    this.glass.dispose();
    this.land.dispose();
  }
}

/** The disc of the soot is everybody's, all else belongs to this hole. */
function unmake({ group }: Gash): void {
  forget(group);
  group.traverse((o) => o instanceof THREE.Mesh && o.name !== "soot" && o.geometry.dispose());
}

/** How bright the cab of a lift is, against the room before it. */
const CAB_LIGHT = 1.9;
const SHAFT_LIGHT = 1.7;
/** In the cab of a lift, on the way. */
const lifted = (x: NearPerson) => x.cabShut !== undefined && x.cabShut >= 1;

/** In a ship the way up is a ladder, and the lift has a door of its own. */
const nameOf = (l: Layout, c: Cell) => (l.tower && c.kind === RoomKind.Lobby ? "Vorraum" : ROOM_NAME[c.kind] ?? "");

/** Names of the two halves of Tidewater. */
const DOCKS = `station-${SortieStation.Tidewater}`;
const CYLINDER = `${DOCKS}-quarter`;
/** Stops of the rail from this one on lie in the cylinder: its hub and its park (sim::rail). */
const FIRST_IN_CYLINDER = 24;
/** From farther away a waiting cabin is only a dot, m. */
const CAB_SEEN = 90;
/** The core gives the middle of a cabin, so high over its floor, m. */
const CAB_MIDDLE = 1;
/** Before its door, from its middle, m; so near somebody has to be there for it to open, and how long that takes, s. */
const DOORSTEP = 1.3;
const AT_DOOR = 1.5;
const CABIN_DOOR_S = 0.8;
/** So deep a cabin has to be for the lid over it to close, m; how long that takes, and until the next one is up, s. */
const LID_AT = 2.45;
const LID_S = 0.7;
/** From so far away in the tunnel one sees a stop from below, m. */
const PIT_SEEN = 12;
const RISE_S = 4.5;
/** In the park the next one comes down the spoke from here, m. */
const FROM_ABOVE = 30;
/** How long it takes to sit down, s. */
export const SIT_S = 1.3;
/** Light in the cabins and in their tunnel, against the hall beside the first of them. */
const CABIN_LIGHT = 1.5;
const TUNNEL_LIGHT = 0.7;
/** How one sits in a cabin, the arms on the rests. */
const ARMCHAIR: Seat = { at: [0, 0, 0], hand: [0.29, 0.72, 0.24], fingers: [-0.05, -0.05, 1], palm: [0, -1, 0], grip: 0.25, lean: 0, up: 0, back: 0 };

/** Name of a station's rooms. */
const keyFor = ({ station, quarter }: Pick<NearPlace, "station" | "quarter">) => (station === undefined ? undefined : `station-${station}${quarter ? "-quarter" : ""}`);

/** Where one is in the docks of Tidewater: x leads to the yard, z along the tubes. */
function whichDock(c: Cell): string {
  const x = (c.a[0] + c.b[0]) / 2;
  const z = (c.a[2] + c.b[2]) / 2;
  const tube = TUBES.findIndex((t) => Math.abs(x - t) < 17);
  if (tube < 0) return c.kind === RoomKind.Office ? "Leitstand der Werft" : c.kind === RoomKind.Gallery ? "Blick in die Werft" : x < TUBES[0] ? "Gang zum Wohnzylinder" : "Verbindungsgang";
  const dock = `Dock ${tube + 1}`;
  // Berths in pairs outwards from the middle, first the side of positive x of the plan, which is negative z here
  const [far, side] = [[75, 190, 305].findIndex((b) => Math.abs(Math.abs(z) - b) < 14), z < 0 ? 0 : 1];
  if (far < 0) return dock;
  const first = 12 * tube + 2 * far + side + 1;
  return c.kind === RoomKind.Lock ? `${dock} · Platz ${x < TUBES[tube] ? first : first + 6}` : `${dock} · Plätze ${first} und ${first + 6}`;
}

/** Where one is in the cylinder: the axis is far above the park, the levels are below it. */
function whichLevel(c: Cell, height: number): string {
  if (c.kind === RoomKind.Gallery) return height < 360 ? "In der Speiche" : Math.abs(c.a[2] + c.b[2]) < 30 ? "Nabe" : "Gang in der Achse";
  const level = c.kind === RoomKind.Park ? 0 : Math.round(-c.a[1] / 4.5);
  return level > 0 ? `Ebene ${level} · ${ROOM_NAME[c.kind] ?? ""}` : ROOM_NAME[c.kind] ?? "";
}

/** Somebody by the same name from picture to picture. */
function keyOf(x: NearPerson | undefined, w: Afoot): string {
  if (!x) return "";
  return x.role === PersonRole.Player ? `ship ${x.id} ${w.figures(x.id)} ${x.foe}` : `folk ${x.id} ${x.foe}`;
}

/** Somebody in the seat is on the bridge. */
const toRoomOf = (b: BridgePlace): V3 => v3(new THREE.Vector3(...b.seat.at).add(new THREE.Vector3(0, 0.6, 0)).applyQuaternion(b.turn).add(new THREE.Vector3(...b.at)));

/** The middle of an opening. */
const heart = (p: Portal): V3 => (p.flat ? p.from : [p.from[0], p.from[1] + p.high / 2, p.from[2]]);

/** How somebody moves over their own floor. */
function planar(v: { x: number; y: number; z: number }, turn: THREE.Quaternion): [number, number] {
  const own = new THREE.Vector3(...toRoom(v)).applyQuaternion(BACK.copy(turn).conjugate());
  return [own.x, own.z];
}

/** Shows or hides the small parts of a room. */
function detail(room: THREE.Object3D, on: boolean): void {
  if (room.userData.detail === on) return;
  room.userData.detail = on;
  room.traverse((o) => {
    if (o.userData.fine) o.visible = on;
  });
}
