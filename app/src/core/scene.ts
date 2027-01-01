// Gateway of the 3D view to the core (AP-13). Architecture rule 1: positions, orientations,
// radii and orbit lines all come from the core (sim::scene). This file only gathers them into
// one snapshot per moment and translates keys.
//
// Frame: heliocentric, ecliptic of J2000, metres (x to the vernal equinox, z to ecliptic north).

import {
  type BodyFacts,
  bodyFacts,
  type BodyWay,
  bodyWays,
  type GameView,
  type MapPlace,
  type Point3,
  type Quaternion,
  type ShipGlance,
  type ShipModel,
  shipFacts,
  type UniverseGlance,
  placeState,
  saturnRings,
  SceneBody,
  SortieBody,
  sceneBodies,
  sceneFromRegion,
  sceneOrbit,
  placeOrbit,
} from "./generated/index";
import { PLACE_KEYS, type PlaceKey, type SaveGame, placeKey, routeOf, viewAtEt, contactsOf, orbitOfShip } from "./game";
import { Place } from "./generated/index";

export type SceneKey =
  | "sun" | "mercury" | "venus" | "earth" | "moon" | "mars" | "jupiter" | "saturn" | "uranus"
  | "neptune" | MoonKey;

/** Large moons of the giant planets. */
export type MoonKey = "io" | "europa" | "ganymede" | "callisto" | "titan" | "titania" | "triton";

/** Which planet a moon circles (presentation: labels and lines appear near the planet). */
export const MOON_PARENT: Record<MoonKey | "moon", SceneKey> = {
  moon: "earth",
  io: "jupiter",
  europa: "jupiter",
  ganymede: "jupiter",
  callisto: "jupiter",
  titan: "saturn",
  titania: "uranus",
  triton: "neptune",
};

export const parentOf = (key: string): SceneKey | undefined =>
  (MOON_PARENT as Record<string, SceneKey | undefined>)[key];

export const SCENE_KEYS: readonly SceneKey[] = [
  "sun", "mercury", "venus", "earth", "moon", "mars", "jupiter", "saturn", "uranus", "neptune",
  "io", "europa", "ganymede", "callisto", "titan", "titania", "triton",
];

const BODY: Record<SceneKey, SceneBody> = {
  sun: SceneBody.Sun,
  mercury: SceneBody.Mercury,
  venus: SceneBody.Venus,
  earth: SceneBody.Earth,
  moon: SceneBody.Moon,
  mars: SceneBody.Mars,
  jupiter: SceneBody.Jupiter,
  saturn: SceneBody.Saturn,
  uranus: SceneBody.Uranus,
  neptune: SceneBody.Neptune,
  io: SceneBody.Io,
  europa: SceneBody.Europa,
  ganymede: SceneBody.Ganymede,
  callisto: SceneBody.Callisto,
  titan: SceneBody.Titan,
  titania: SceneBody.Titania,
  triton: SceneBody.Triton,
};

const KEY = new Map<SceneBody, SceneKey>(SCENE_KEYS.map((k) => [BODY[k], k]));

let told: Map<SceneKey, BodyFacts> | undefined;
/** Size, gravity, day and year of a body. They never change, so the core is asked once. */
export const factsOf = (key: SceneKey): BodyFacts => (told ??= new Map(bodyFacts().map((f) => [KEY.get(f.body)!, f]))).get(key)!;

/** How far all bodies are from a place, m from the middle of the Earth in the axes of the map. */
export function waysFrom({ x, y, z }: Vec, et: number): Map<SceneKey, BodyWay> {
  const earth = sceneBodies(et).find((b) => b.body === SceneBody.Earth)!.position;
  return new Map(bodyWays({ xM: earth.xM + x, yM: earth.yM + y, zM: earth.zM + z }, et).map((w) => [KEY.get(w.body)!, w]));
}

export type Vec = { x: number; y: number; z: number };

const vec = (p: Point3): Vec => ({ x: p.xM, y: p.yM, z: p.zM });

export interface BodySnapshot {
  key: SceneKey;
  position: Vec;
  equatorialRadiusM: number;
  polarRadiusM: number;
  pole: Vec;
  primeMeridian: Vec;
}

export interface ShipSnapshot {
  name: string;
  position: Vec;
  /** Thrust at this moment in m/s² (0 when docked or coasting). */
  accelerationMPerS2: number;
  /** Direction of the nose, unit vector. */
  nose: Vec;
  /** The voyage's path, relative to the Earth. The same array as long as the voyage is the
   *  same. */
  route?: Vec[];
  dockedAt?: PlaceKey;
  /** The place whose orbit it is on, docked or waiting for ignition. */
  orbitOf?: PlaceKey;
}

export interface ContactSnapshot {
  id: number;
  /** Name from the transponder. */
  name?: string;
  position: Vec;
  burning: boolean;
}

/** The stations of the flight. Highwatch is a place of the voyages, too. */
export const STATION_KEYS = ["carillon", "highwatch", "longshore", "tidewater"] as const;
export type StationKey = (typeof STATION_KEYS)[number];
/** Those no voyage goes to, by name. */
export const STATION_LABELS = { carillon: "Carillon", longshore: "Longshore", tidewater: "Tidewater" } as const;

/** Something with a model of its own. */
export interface CraftSnapshot {
  position: Vec;
  /** Around the Earth, m/s. */
  velocity: Vec;
  /** Against what stands still where it is, m/s: the arrow on the map. */
  drift?: Vec;
  attitude: Quaternion;
}

export interface OwnSnapshot extends CraftSnapshot {
  /** Stays the same as long as the ship is there. */
  id: string;
  foe?: boolean;
  name: string;
  model: ShipModel;
  lengthM: number;
  /** Its player is flying it. */
  there: boolean;
  docked: boolean;
  /** Instead of the usual one. */
  color?: string;
}

/** A sphere on the map, drawn as a circle. */
export interface Reach {
  position: Vec;
  radiusM: number;
  color: string;
  /** Broken: nobody knows for sure. */
  vague?: boolean;
  text?: string;
}

/** Something the map shows with a sign only. */
export interface Blip {
  id: string;
  kind: "vessel" | "drone" | "missile" | "decoy" | "pod";
  /** After the own ship. */
  foe: boolean;
  name: string;
  position: Vec;
  drift: Vec;
}

/** The universe the player's own ship is in (AP-35), or the flight it is on (AP-37). */
export interface NearSnapshot {
  /** What the own ship, or whoever looks, flies round. */
  body: "earth" | "moon";
  own?: OwnSnapshot;
  others: OwnSnapshot[];
  blips: Blip[];
  reaches?: Reach[];
  /** In a flight only those at the same body. */
  stations: Partial<Record<StationKey, CraftSnapshot>>;
  /** How far Highwatch's ring and Carillon's levels have turned, rad. */
  ringRad: number;
  levelsRad: number[];
  /** The same of Tidewater's cylinder and solar fields. */
  cylinderRad: number;
  fieldsRad: number;
}

export interface SceneSnapshot {
  et: number;
  bodies: BodySnapshot[];
  places: { key: PlaceKey; position: Vec }[];
  ship?: ShipSnapshot;
  /** Other ships under way, as seen from the own ship. */
  contacts: ContactSnapshot[];
  near?: NearSnapshot;
}

let lengths: Map<ShipModel, number> | undefined;

export function shipLength(model: ShipModel): number {
  lengths ??= new Map(shipFacts().map((f) => [f.model, f.lengthM]));
  return lengths.get(model)!;
}

function nearOf(g: UniverseGlance, earth: Vec): NearSnapshot {
  const craft = ({ position: p, velocity, attitude }: MapPlace): CraftSnapshot =>
    ({ position: { x: earth.x + p.x, y: earth.y + p.y, z: earth.z + p.z }, velocity, attitude });
  const ship = (s: ShipGlance): OwnSnapshot =>
    ({ ...craft(s.place), id: s.name, name: s.name, model: s.model, lengthM: shipLength(s.model), there: s.there, docked: s.dockedAt !== undefined });
  const own = g.ships.find((s) => s.own);
  return {
    body: own?.place.body === SortieBody.Moon ? "moon" : "earth",
    own: own && ship(own),
    others: g.ships.filter((s) => !s.own).map(ship),
    blips: [],
    stations: { carillon: craft(g.carillon), highwatch: craft(g.highwatch), longshore: craft(g.longshore), tidewater: craft(g.tidewater) },
    ringRad: g.ringRad,
    levelsRad: g.levelsRad,
    cylinderRad: g.cylinderRad,
    fieldsRad: g.fieldsRad,
  };
}

function fromRegion(local: { xM: number; yM: number; zM: number }, et: number): Vec {
  return vec(sceneFromRegion({ xM: local.xM, yM: local.yM, zM: local.zM }, et));
}

/** Points on the path: one every few minutes on the longest voyages. */
const ROUTE_SAMPLES = 400;
let route: { departEt: number; points: Vec[] } | undefined;

function routeFor(save: SaveGame, departEt: number): Vec[] {
  if (route?.departEt !== departEt) {
    route = { departEt, points: routeOf(save, ROUTE_SAMPLES).map(vec) };
  }
  return route.points;
}

function shipOf(save: SaveGame, view: GameView, et: number): ShipSnapshot {
  const v = view.voyage;
  return {
    name: view.ship.name,
    position: fromRegion(view.position, et),
    accelerationMPerS2: view.accelerationMPerS2,
    nose: vec(view.nose),
    route: v ? routeFor(save, v.departEt) : undefined,
    dockedAt: view.dockedAt !== undefined ? placeKey(view.dockedAt) : undefined,
    orbitOf: orbitOfShip(view),
  };
}

const PLACE: Record<PlaceKey, Place> = {
  highwatch: Place.Highwatch,
  moorings: Place.Moorings,
  fulcrum: Place.Fulcrum,
  selene: Place.Selene,
};

/** Everything the 3D view draws at `et`. With a save game the freighter on its voyage, too, and with
 *  a glance at the same moment what is in the universe. */
export function sceneAt(et: number, save?: SaveGame, glance?: UniverseGlance): SceneSnapshot {
  const bodies = sceneBodies(et).map((b) => ({
    key: KEY.get(b.body)!,
    position: vec(b.position),
    equatorialRadiusM: b.equatorialRadiusM,
    polarRadiusM: b.polarRadiusM,
    pole: vec(b.pole),
    primeMeridian: vec(b.primeMeridian),
  }));
  const places = PLACE_KEYS.map((key) => ({
    key,
    position: fromRegion(placeState(PLACE[key], et), et),
  }));
  const earth = bodies.find((b) => b.key === "earth")!.position;
  let ship: ShipSnapshot | undefined;
  let contacts: ContactSnapshot[] = [];
  if (save) {
    const r = viewAtEt(save, et);
    if (r.ok) {
      ship = shipOf(save, r.view, et);
      contacts = contactsOf(save, r.view)
        .filter((c) => c.dockedAt === undefined)
        .map((c) => ({
          id: c.id,
          name: c.name,
          position: {
            x: earth.x + c.position.xM,
            y: earth.y + c.position.yM,
            z: earth.z + c.position.zM,
          },
          burning: c.burning,
        }));
    }
  }
  return { et, bodies, places, ship, contacts, near: glance && nearOf(glance, earth) };
}

export interface OrbitLine {
  key: SceneKey | PlaceKey;
  /** x, y, z in m, closed polyline. */
  points: Float64Array;
  /** The body the line is relative to: the Sun for planets, the planet for moons. */
  around: SceneKey;
}

/** Time of one turn around the Earth or the Moon in s and speed; `undefined` for Fulcrum. */
export function orbitMotion(key: PlaceKey, et: number): { periodS: number; speedMPerS: number } | undefined {
  return placeOrbit(PLACE[key], et, 1);
}

/** Orbit lines of all bodies but the Sun and of the places, computed by the core at `et`. */
export function orbitLines(et: number, samples = 512): OrbitLine[] {
  const flat = (pts: Point3[]) => Float64Array.from(pts.flatMap((p) => [p.xM, p.yM, p.zM]));
  const bodies = SCENE_KEYS.filter((k) => k !== "sun").map((key): OrbitLine => ({
    key,
    points: flat(sceneOrbit(BODY[key], et, samples)),
    around: parentOf(key) ?? "sun",
  }));
  const places = PLACE_KEYS.flatMap((key): OrbitLine[] => {
    const o = placeOrbit(PLACE[key], et, samples);
    return o ? [{ key, points: flat(o.points), around: o.aroundMoon ? "moon" : "earth" }] : [];
  });
  return [...bodies, ...places];
}

/** Saturn's ring radii in m. */
export function ringRadii() {
  const r = saturnRings();
  return {
    innerM: r.innerM,
    outerM: r.outerM,
    cassiniInnerM: r.cassiniInnerM,
    cassiniOuterM: r.cassiniOuterM,
  };
}
