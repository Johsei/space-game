// What the displays on a bridge say (AP-33). Everything comes from the core's view of the flight;
// this only picks, sorts and words it. The same state feeds the gauges outside, so both agree.
import type { Quaternion, Vector } from "@/core/pilot";
import { factsOf, type ShipModel, type SortieOrbit, SortiePhase, SortieReference } from "@/core/sortie";

import { boardersOf, contactOf, STATIONS_AT } from "./contacts";
import type { Flight } from "./flight";
import { alarm, metres, pace, SHIP_NAME, STATION_NAME, VESSEL_KIND } from "./words";

export type BlipKind = "station" | "goal" | "vessel" | "friend" | "foe" | "missile" | "drone" | "pod";

/** Something on the scope: across and ahead, both -1..1, and whether it is above the ship. */
export interface BridgeBlip {
  kind: BlipKind;
  x: number;
  y: number;
  above: boolean;
}

export interface BridgeData {
  model: ShipModel;
  ship: string;
  /** Speed, and against what. */
  speed: string;
  against: string;
  height: string;
  /** Main engine: in g, and as a share of its most. */
  push: number;
  engine: number;
  goal: string;
  distance: string;
  closing: string;
  /** The way to the port, when it is close: offsets as shares of the gauge. */
  dock?: { x: number; y: number; ring: number; angle: number; offsetOk: boolean; angleOk: boolean; speedOk: boolean };
  docked?: string;
  state: string;
  alarm?: { text: string; bad: boolean };
  hull: number;
  tank: number;
  crew: number;
  guns?: { heat: number; on: boolean };
  /** Missiles in the tubes and in the magazine, and how far the next one is loaded, 0 to 1. */
  tubes: number;
  stock: number;
  loading?: number;
  decoys: number;
  /** Tubes, and decoys with the magazine full. */
  most: { tubes: number; decoys: number };
  /** Missiles on their way to this ship, and when the first one is here. */
  threat?: { count: number; inS?: number };
  threatened: boolean;
  /** What the crew wears, 0..2, and who is out, one bit a seat. */
  dressed: number;
  out: number;
  blips: BridgeBlip[];
  range: string;
  /** Who is near, nearest first. */
  near: { name: string; note: string; kind: BlipKind }[];
  orbit?: {
    low: string; high: string; period: string;
    /** Outline in the plane of the orbit, 1 = radius of the Earth or the Moon, and where the ship is. */
    path: [number, number][];
    ship: [number, number];
    burns: boolean;
  };
}

const apply = (q: Quaternion, v: Vector): Vector => {
  // v + 2 w (u × v) + 2 u × (u × v)
  const c = { x: q.y * v.z - q.z * v.y, y: q.z * v.x - q.x * v.z, z: q.x * v.y - q.y * v.x };
  return {
    x: v.x + 2 * (q.w * c.x + q.y * c.z - q.z * c.y),
    y: v.y + 2 * (q.w * c.y + q.z * c.x - q.x * c.z),
    z: v.z + 2 * (q.w * c.z + q.x * c.y - q.y * c.x),
  };
};
const back = (q: Quaternion): Quaternion => ({ ...q, x: -q.x, y: -q.y, z: -q.z });
const size = (v: Vector) => Math.hypot(v.x, v.y, v.z);

/** Steps of the scope: the first one that shows the goal and everything dangerous. */
const RANGES = [2_000, 5_000, 20_000, 100_000, 1_000_000];

/** The orbit seen from above its plane, with the ship at the right. Points come from the core. */
export function orbitPicture(o: SortieOrbit, position: Vector, velocity: Vector, bodyM: number, name: string): BridgeData["orbit"] {
  const r = size(position);
  const ex = { x: position.x / r, y: position.y / r, z: position.z / r };
  const along = (velocity.x * ex.x + velocity.y * ex.y + velocity.z * ex.z);
  const side = { x: velocity.x - along * ex.x, y: velocity.y - along * ex.y, z: velocity.z - along * ex.z };
  const n = size(side) || 1;
  const flat = (p: Vector): [number, number] => [
    (p.x * ex.x + p.y * ex.y + p.z * ex.z) / bodyM, (p.x * side.x + p.y * side.y + p.z * side.z) / n / bodyM,
  ];
  return {
    low: o.lowM < 0 ? `in ${name}` : metres(o.lowM), high: o.highM === undefined ? "keiner" : metres(o.highM),
    period: o.periodS === undefined ? "–" : `${Math.round(o.periodS / 60)} min`,
    path: o.points.map(flat), ship: flat(position), burns: o.burns,
  };
}

/** What the main display says about what is chosen. */
function chosen(session: Flight): Pick<BridgeData, "goal" | "distance" | "closing"> {
  const { approach, goal } = session.now;
  if (session.seeks) return { goal: STATION_NAME[goal], distance: metres(approach.distanceM), closing: pace(approach.closingMPerS) };
  const contact = session.picked === undefined ? undefined : contactOf(session, session.picked);
  if (!contact) return { goal: "keins gewählt", distance: "", closing: "" };
  return { goal: contact.name, distance: metres(contact.passing.distanceM), closing: pace(contact.passing.closingMPerS) };
}

export function bridgeData(session: Flight, enginePush: number, orbit?: BridgeData["orbit"], path?: SortieOrbit): BridgeData {
  const { now, around, view } = session;
  const { fight, approach: a } = now;
  const turn = back(view.attitude);
  const rel = (p: Vector): Vector => ({ x: p.x - view.position.x, y: p.y - view.position.y, z: p.z - view.position.z });
  const missiles = view.missiles.filter((m) => m.flag && !m.pod && !m.suit);
  const ships = now.ships.filter((s) => s.phase === SortiePhase.Free);
  const things: { kind: BlipKind; at: Vector }[] = [
    ...STATIONS_AT[now.body].map((s) => ({
      kind: s === now.goal && session.seeks ? "goal" as const : "station" as const, at: around.stations[s],
    })),
    ...around.traffic.map((at) => ({ kind: "vessel" as const, at })),
    ...ships.map((s) => ({ kind: s.friend ? "friend" as const : "foe" as const, at: rel(s.position) })),
    ...view.drones.map((d) => ({ kind: "drone" as const, at: rel(d.position) })),
    ...missiles.map((m) => ({ kind: "missile" as const, at: rel(m.position) })),
    ...boardersOf(session).map((b) => ({ kind: "pod" as const, at: b.position })),
  ];
  // The station one is at or was heading for last is always on it.
  const need = Math.max(size(around.stations[now.goal]), ...things.filter(({ kind }) => kind === "goal" || kind === "foe" || kind === "missile" || kind === "drone" || kind === "pod").map(({ at }) => size(at)));
  const range = now.threatened ? RANGES.find((r) => r > Math.min(need, 19_000))! : RANGES.find((r) => r > need) ?? RANGES.at(-1)!;
  const blips = things.flatMap(({ kind, at }): BridgeBlip[] => {
    const p = apply(turn, at);
    const flat = Math.hypot(p.x, p.z) || 1;
    // Squeezed like the hologram: near things must not all sit in the middle.
    const far = Math.sqrt(size(at) / range);
    return far > 1 ? [] : [{ kind, x: (p.z / flat) * far, y: (p.x / flat) * far, above: p.y > 0 }];
  });
  const near = [
    ...ships.map((s) => ({ name: session.nameOf(s.id) || SHIP_NAME[s.model], d: size(rel(s.position)), kind: s.friend ? "friend" as const : "foe" as const, what: s.friend ? "Verbündet" : "Feindlich" })),
    ...now.traffic.map((v, i) => ({ name: v.name, d: size(around.traffic[i]), kind: "vessel" as const, what: v.docked ? "am Pier" : VESSEL_KIND[v.kind] })),
  ].sort((p, q) => p.d - q.d).slice(0, 7).map(({ name, d, kind, what }) => ({ name, kind, note: `${what} · ${metres(d)}` }));
  const station = session.orders.reference === SortieReference.Station || (session.orders.reference === SortieReference.Auto && now.nearStation);
  const full = Math.max(3, a.distanceM * 0.2);
  const off = Math.hypot(a.rightM, a.upM);
  const k = (off > full ? full / off : 1) / full;
  return {
    model: now.model, ship: SHIP_NAME[now.model],
    speed: pace(fight.speedMPerS), against: station ? "gegen Station" : "gegen Umlaufbahn", height: metres(now.heightM),
    push: fight.engineMPerS2 / 9.80665, engine: fight.engineMPerS2 / enginePush,
    ...chosen(session),
    dock: now.guided && !now.threatened ? {
      x: a.rightM * k, y: a.upM * k, ring: Math.max(0.08, session.place.offsetLimitM / full), angle: a.angleRad,
      offsetOk: a.offsetOk, angleOk: a.angleOk, speedOk: a.speedOk,
    } : undefined,
    docked: now.dockedAt === undefined ? undefined : STATION_NAME[now.dockedAt],
    state: now.leaving ? "Legt ab" : session.orders.autopilot ? "Autopilot" : now.berthing ? "Andockhilfe" : session.stopping ? "Stoppt"
      : now.fine ? "Feinsteuerung" : fight.engineMPerS2 > 0.5 ? "Schub" : "Freier Flug",
    alarm: alarm(now, path),
    hull: Math.max(0, fight.hull), tank: fight.fuel, crew: 1 - fight.strain,
    guns: session.armed ? { heat: fight.heat, on: session.guns } : undefined,
    tubes: fight.tubesLeft, stock: fight.stock, loading: fight.tubeLoading, decoys: fight.decoysLeft,
    most: { tubes: factsOf(now.model).tubes.length, decoys: session.scene.decoys },
    threat: missiles.length === 0 ? undefined
      : { count: missiles.length, inS: missiles.reduce<number | undefined>((t, m) => (m.timeToGoS === undefined ? t : Math.min(t ?? Infinity, m.timeToGoS)), undefined) },
    threatened: now.threatened, dressed: fight.crew.dressed, out: fight.crew.out, blips, range: `${(range / 1000).toLocaleString("de-DE")} km`, near, orbit,
  };
}
