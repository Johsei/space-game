// A running flight as the map wants it (AP-37): the same places as in the flight's picture, turned
// into the axes of the map. How far that turn goes and which date it is, says the core.
import { dateToEt } from "@/core";
import type { Quaternion, Vector } from "@/core/pilot";
import { type RoomSky, skyForLight } from "@/core/room";
import { type Blip, type CraftSnapshot, type NearSnapshot, type OwnSnapshot, type Reach, shipLength, type Vec } from "@/core/scene";
import { SortieBody, SortiePhase, SortieStation, type ShipModel, type SortieOrbit } from "@/core/sortie";

import { boatName, passingStation, stationKey, stationOf, STATIONS_AT } from "./contacts";
import type { Flight } from "./flight";
import { MOOD_COLOR, MOOD_NAME } from "./stealth";
import { AWAY } from "./signs";
import { SHIP_NAME } from "./words";

/** How high the Sun stands in each light of the simulator, degrees: as in the picture (probe3d/stage.ts). */
export const SUN_HEIGHT = { day: 34.1, dawn: -18.4, night: -64.8 } as const;

/** From here the way of the stealth practice fits into the picture, m. */
const STEALTH_REACH = 46_000;
/** Where hunters look for the ship, as a circle, m. */
const GUESS = 500;

/** What the map shows of a flight; everything from the centre of the Earth, m; the own orbit from that of the body it goes round. */
export interface LiveMap {
  et: number;
  near: NearSnapshot;
}

const apply = (q: Quaternion, v: Vec): Vec => {
  const tx = 2 * (q.y * v.z - q.z * v.y);
  const ty = 2 * (q.z * v.x - q.x * v.z);
  const tz = 2 * (q.x * v.y - q.y * v.x);
  return {
    x: v.x + q.w * tx + q.y * tz - q.z * ty,
    y: v.y + q.w * ty + q.z * tx - q.x * tz,
    z: v.z + q.w * tz + q.x * ty - q.y * tx,
  };
};
const times = (a: Quaternion, b: Quaternion): Quaternion => ({
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
});
const plus = (a: Vec, b: Vec): Vec => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });
const minus = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const NONE: Vec = { x: 0, y: 0, z: 0 };

export class FlightChart {
  private beginning?: RoomSky;

  constructor(readonly session: Flight, private readonly light: keyof typeof SUN_HEIGHT, private readonly unixS = Date.now() / 1000) {}

  /** The sky a flight without a date begins with: a light somebody chose has one all the same. */
  private get began(): RoomSky {
    return (this.beginning ??= skyForLight(this.unixS, (SUN_HEIGHT[this.light] * Math.PI) / 180)!);
  }

  /** Date and time on board, and the turn from the axes of the flight to those of the map. */
  private get sky(): { et: number; turn: Quaternion; other: Vec } {
    const { sky, now } = this.session;
    const { x, y, z, w } = (sky ?? this.began).stars;
    return {
      et: dateToEt(new Date(1000 * (sky ? sky.unixS : this.began.unixS + now.timeS))),
      turn: { x: -x, y: -y, z: -z, w },
      other: (sky ?? this.began).other,
    };
  }

  get et(): number {
    return this.sky.et;
  }

  now(): LiveMap {
    const { session } = this;
    const { sky } = this;
    const { et, turn } = sky;
    const { now, around, view } = session;
    const moon = now.body === SortieBody.Moon;
    // The map counts from the middle of the Earth.
    const at = moon ? minus(now.position, sky.other) : now.position;
    const place = (fromShip: Vector) => apply(turn, plus(at, fromShip));
    const fight = (p: Vector) => place(minus(p, view.position));
    // Drones and missiles are told against the ship's reference; close by, that is the same as their own.
    const loose = (v: Vector) => apply(turn, plus(minus(v, view.velocity), now.drift));
    const station = (s: SortieStation): CraftSnapshot =>
      ({ position: place(around.stations[s]), velocity: NONE, drift: NONE, attitude: times(turn, now.stationAttitude) });
    const ship = (model: ShipModel) => ({ model, lengthM: shipLength(model), there: true });
    const blip = (kind: Blip["kind"], name: string, foe: boolean) => (b: { id: number; position: Vector; velocity: Vector }): Blip =>
      ({ id: `${kind}-${b.id}`, kind, name, foe, position: fight(b.position), drift: loose(b.velocity) });
    const hunt = session.hunt?.doneS === undefined ? session.hunt : undefined;
    const hunter = (id: number) => hunt?.hunters.find((h) => h.id === id);
    const others = now.ships.filter((s) => s.phase === SortiePhase.Free || s.phase === SortiePhase.Docked).map((s): OwnSnapshot => ({
      ...ship(s.model), id: `ship-${s.id}`, foe: !s.friend, color: hunter(s.id) && MOOD_COLOR[hunter(s.id)!.mood],
      name: hunter(s.id) ? MOOD_NAME[hunter(s.id)!.mood] : session.nameOf(s.id) || SHIP_NAME[s.model], docked: s.phase === SortiePhase.Docked,
      position: fight(s.position), velocity: apply(turn, plus(now.velocity, minus(s.velocity, view.velocity))), drift: apply(turn, s.drift),
      attitude: times(turn, s.attitude),
    }));
    // Inside its circle a hunter sees the ship as it is now.
    const reaches = hunt && [
      { position: place(around.stations[SortieStation.Carillon]), radiusM: hunt.harbourM, color: AWAY, text: "Hafen" },
      ...hunt.hunters.flatMap((h): Reach[] => {
        const ship = now.ships.find((s) => s.id === h.id);
        return ship ? [{ position: fight(ship.position), radiusM: h.sightM, color: MOOD_COLOR[h.mood] }] : [];
      }),
      ...hunt.hunters.flatMap((h): Reach[] => (h.guess && !h.sees
        ? [{ position: place(h.guess), radiusM: GUESS, color: MOOD_COLOR[h.mood], vague: true, text: "sucht dich hier" }] : [])),
    ];
    return {
      et,
      near: {
        body: moon ? "moon" : "earth",
        reaches,
        own: {
          ...ship(now.model), id: "own", name: SHIP_NAME[now.model], docked: session.docked,
          position: apply(turn, at), velocity: apply(turn, now.velocity), drift: apply(turn, now.drift), attitude: times(turn, view.attitude),
        },
        others,
        blips: [
          ...view.missiles.filter((m) => !m.pod && !m.suit).map(blip("missile", "Lenkwaffe", true)),
          ...view.drones.map(blip("drone", "Drohne", true)),
          ...view.own.filter((m) => !m.pod && !m.suit).map(blip("missile", "", false)),
          ...around.boats.filter((b) => b.flying).map((b): Blip =>
            ({ id: `pod-${b.id}`, kind: "pod", foe: !b.friend, name: boatName(b), position: place(b.position), drift: loose(b.velocity) })),
          ...view.decoys.map(blip("decoy", "", false)),
          ...now.traffic.map((v, i): Blip => ({
            id: `vessel-${v.name}`, kind: "vessel", foe: false, name: v.name,
            position: place(around.traffic[i]), drift: apply(turn, v.velocity),
          })),
        ],
        stations: Object.fromEntries(STATIONS_AT[now.body].map((s) => [stationKey(s), station(s)])),
        ringRad: now.ringRad,
        levelsRad: now.levelsRad,
        cylinderRad: now.cylinderRad,
        fieldsRad: now.fieldsRad,
      },
    };
  }

  isGoal(key: string): boolean {
    return stationOf(key) === this.session.now.goal;
  }

  /** How far away the camera begins, m: so that whoever attacks is in the picture. In peace the two
   *  nearest stations, the nearest alone when the others are far, or the whole Earth. */
  get reach(): number {
    const { now, place, view } = this.session;
    if (this.session.hunt?.doneS === undefined && this.session.hunt) return STEALTH_REACH;
    // On a passage the whole way.
    if (now.passage) return 2.4 * Math.max(now.passage.leftM, Math.hypot(now.position.x, now.position.y, now.position.z));
    const foes = [...view.missiles, ...view.drones, ...now.ships.filter((s) => !s.friend && s.phase === SortiePhase.Free)]
      .map((x) => x.passing!.distanceM).filter((d) => d < 20_000);
    if (now.threatened && foes.length > 0) return Math.max(3_000, 3 * Math.max(...foes));
    const radius = now.body === SortieBody.Moon ? place.moonRadiusM : place.earthRadiusM;
    const [first, second] = STATIONS_AT[now.body].map((s) => passingStation(this.session, s).distanceM).sort((a, b) => a - b);
    if (now.body === SortieBody.Moon) return first < 100_000 ? Math.max(9_000, 3 * first) : 2.6 * (radius + Math.max(now.heightM, 0));
    if (second < 20_000) return Math.max(5_000, 3 * second);
    return first < 100_000 ? Math.max(5_000, 3 * first) : 2.6 * (radius + Math.max(now.heightM, 0));
  }

  /** The own ship's orbit, in the axes of the map. */
  orbit(points: number): SortieOrbit {
    return this.path(this.session.orbit(points));
  }

  private path(o: SortieOrbit): SortieOrbit {
    const { turn: q } = this.sky;
    const turn = (v: Vector) => apply(q, v);
    return { ...o, lowAt: turn(o.lowAt), highAt: o.highAt && turn(o.highAt), points: o.points.map(turn) };
  }
}
