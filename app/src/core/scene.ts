// Gateway of the 3D view to the core (AP-13). Architecture rule 1: positions, orientations,
// radii and orbit lines all come from the core (sim::scene). This file only gathers them into
// one snapshot per moment and translates keys.
//
// Frame: heliocentric, ecliptic of J2000, metres (x to the vernal equinox, z to ecliptic north).

import {
  type GameView,
  type Point3,
  placeState,
  saturnRings,
  SceneBody,
  sceneBodies,
  sceneFromRegion,
  sceneOrbit,
} from "./generated/index";
import { PLACE_KEYS, type PlaceKey, type SaveGame, placeKey, routeOf, viewAtEt, contactsOf } from "./game";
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
}

export interface ContactSnapshot {
  id: number;
  /** Name from the transponder. */
  name?: string;
  position: Vec;
  burning: boolean;
}

export interface SceneSnapshot {
  et: number;
  bodies: BodySnapshot[];
  places: { key: PlaceKey; position: Vec }[];
  ship?: ShipSnapshot;
  /** Other ships under way, as seen from the own ship. */
  contacts: ContactSnapshot[];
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
  };
}

const PLACE: Record<PlaceKey, Place> = {
  hochwacht: Place.Hochwacht,
  ankerring: Place.Ankerring,
  waage: Place.Waage,
  selene: Place.Selene,
};

/** Everything the 3D view draws at `et`. With a save game, the own ship too. */
export function sceneAt(et: number, save?: SaveGame): SceneSnapshot {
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
  let ship: ShipSnapshot | undefined;
  let contacts: ContactSnapshot[] = [];
  if (save) {
    const r = viewAtEt(save, et);
    if (r.ok) {
      ship = shipOf(save, r.view, et);
      const earth = bodies.find((b) => b.key === "earth")!.position;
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
  return { et, bodies, places, ship, contacts };
}

export interface OrbitLine {
  key: SceneKey;
  /** x, y, z in m, closed polyline. */
  points: Float64Array;
  /** The body the line is relative to: the Sun for planets, the planet for moons. */
  around: SceneKey;
}

/** Orbit lines of all bodies but the Sun, computed by the core at `et`. */
export function orbitLines(et: number, samples = 512): OrbitLine[] {
  return SCENE_KEYS.filter((k) => k !== "sun").map((key) => {
    const pts = sceneOrbit(BODY[key], et, samples);
    const points = new Float64Array(pts.length * 3);
    pts.forEach((p, i) => {
      points[3 * i] = p.xM;
      points[3 * i + 1] = p.yM;
      points[3 * i + 2] = p.zM;
    });
    return { key, points, around: parentOf(key) ?? "sun" };
  });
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
