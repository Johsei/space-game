// What the ship knows of the things in sight, by the names the map has for them.
import type { Passing } from "@/core/combat";
import type { StationKey } from "@/core/scene";
import { type BoatView, SortieBody, SortieClearance, SortieMark, SortieStation, type SortieView } from "@/core/sortie";

import type { Flight } from "./flight";
import { SHIP_NAME, STATION_NAME, VESSEL_KIND } from "./words";

/** The order of `passingStations`. */
const PASSING_ORDER = [SortieStation.Carillon, SortieStation.Highwatch, SortieStation.Longshore, SortieStation.Tidewater] as const;
/** What there is to dock at, by what it flies round. */
export const STATIONS_AT: Record<SortieBody, readonly SortieStation[]> = {
  [SortieBody.Earth]: PASSING_ORDER.slice(0, 3), [SortieBody.Moon]: PASSING_ORDER.slice(3),
};
/** What a station flies round. */
export const homeOf = (s: SortieStation): SortieBody => (STATIONS_AT[SortieBody.Moon].includes(s) ? SortieBody.Moon : SortieBody.Earth);
const STATIONS: Record<SortieStation, StationKey> = {
  [SortieStation.Carillon]: "carillon", [SortieStation.Highwatch]: "highwatch", [SortieStation.Longshore]: "longshore",
  [SortieStation.Tidewater]: "tidewater",
};
export const stationKey = (s: SortieStation): StationKey => STATIONS[s];
export const stationOf = (key: string): SortieStation | undefined => PASSING_ORDER.find((s) => STATIONS[s] === key);
/** Whether it is near enough for the radio. */
export const inCall = (now: SortieView, s: SortieStation): boolean => now.canAsk[PASSING_ORDER.indexOf(s)];
export const passingStation = (session: Flight, s: SortieStation): Passing => session.now.passingStations[PASSING_ORDER.indexOf(s)];

/** Boarders of an enemy that fly to this ship or burn through its hull, the nearest first. */
export const boardersOf = ({ view, around }: Pick<Flight, "view" | "around">): BoatView[] =>
  around.boats.filter((b) => !b.friend && b.on === view.id && b.burnt < 1).sort((a, b) => away(a) - away(b));
const away = ({ position: p }: BoatView) => Math.hypot(p.x, p.y, p.z);
export const boatName = (b: Pick<BoatView, "pod">): string => (b.pod ? "Enterkapsel" : "Enteranzug");

/** What the nose can be turned to, for the core; missiles and what is gone it cannot. */
export function markOf(session: Flight, key: string | undefined): SortieMark | undefined {
  if (key === undefined) return undefined;
  const station = stationOf(key);
  if (station !== undefined) return STATIONS_AT[session.now.body].includes(station) ? new SortieMark.Station({ station }) : undefined;
  const [, kind, id] = /^craft:(\w+?)-(.*)$/.exec(key) ?? [];
  if (kind === "ship") return session.now.ships.some((x) => String(x.id) === id) ? new SortieMark.Ship({ id: Number(id) }) : undefined;
  if (kind === "drone") return session.view.drones.some((x) => String(x.id) === id) ? new SortieMark.Ship({ id: Number(id) }) : undefined;
  if (kind === "pod") return session.view.missiles.some((x) => String(x.id) === id) ? new SortieMark.Ship({ id: Number(id) }) : undefined;
  const vessel = kind === "vessel" ? session.now.traffic.find((x) => x.name === id) : undefined;
  return vessel && new SortieMark.Vessel({ number: vessel.number });
}

/** The chosen station, if it is one that is round here. */
export function passable({ picked, now }: Flight): SortieStation | undefined {
  const s = stationOf(picked ?? "");
  return s !== undefined && STATIONS_AT[now.body].includes(s) ? s : undefined;
}

/** The station a request for a port would go to: the chosen one. Nothing if it would not hear it or has said yes. */
export function hailed(session: Flight): SortieStation | undefined {
  const { now } = session;
  const s = passable(session);
  if (s === undefined) return undefined;
  if (s === now.goal && now.clearance === SortieClearance.Granted) return undefined;
  return session.hears(s) ? s : undefined;
}

export interface Contact {
  name: string;
  passing: Passing;
}

/** What another ship is called; in the universe also that its player wants to fight. */
export function callSign(session: Flight, s: { id: number; armed: boolean; friend: boolean }): string {
  const name = session.nameOf(s.id);
  return s.armed && s.friend && name ? `${name} · Waffen frei` : name;
}

/** Something in sight; nothing once it is gone. */
export function contactOf(session: Flight, key: string): Contact | undefined {
  const { now, view } = session;
  const station = stationOf(key);
  if (station !== undefined) return STATIONS_AT[now.body].includes(station) ? { name: STATION_NAME[station], passing: passingStation(session, station) } : undefined;
  const [, kind, id] = /^craft:(\w+?)-(.*)$/.exec(key) ?? [];
  if (kind === "ship") {
    const s = now.ships.find((x) => String(x.id) === id);
    const name = s && callSign(session, s);
    return s && { name: name ? `${name} · ${SHIP_NAME[s.model]}` : SHIP_NAME[s.model], passing: s.passing };
  }
  if (kind === "vessel") {
    const v = now.traffic.find((x) => x.name === id);
    return v && { name: `${v.name} · ${VESSEL_KIND[v.kind]}`, passing: v.passing };
  }
  if (kind === "pod") {
    const m = [...view.missiles, ...view.own].find((x) => String(x.id) === id);
    return m?.passing && { name: boatName(m), passing: m.passing };
  }
  const [name, all] = kind === "drone" ? ["Drohne", view.drones] : ["Lenkwaffe", view.missiles];
  const passing = all.find((x) => String(x.id) === id)?.passing;
  return passing && { name, passing };
}
