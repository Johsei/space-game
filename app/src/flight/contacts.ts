// What the ship knows of the things in sight, by the names the map has for them.
import type { Passing } from "@/core/combat";
import type { StationKey } from "@/core/scene";
import { SortieStation } from "@/core/sortie";

import type { Flight } from "./flight";
import { SHIP_NAME, STATION_NAME, VESSEL_KIND } from "./words";

/** The order of `passingStations`. */
const PASSING_ORDER = [SortieStation.Carillon, SortieStation.Highwatch, SortieStation.Longshore] as const;
const STATIONS: Record<SortieStation, StationKey> = {
  [SortieStation.Carillon]: "carillon", [SortieStation.Highwatch]: "highwatch", [SortieStation.Longshore]: "longshore",
};
export const stationKey = (s: SortieStation): StationKey => STATIONS[s];
export const stationOf = (key: string): SortieStation | undefined => PASSING_ORDER.find((s) => STATIONS[s] === key);
export const passingStation = (session: Flight, s: SortieStation): Passing => session.now.passingStations[PASSING_ORDER.indexOf(s)];

export interface Contact {
  name: string;
  passing: Passing;
}

/** Something in sight; nothing once it is gone. */
export function contactOf(session: Flight, key: string): Contact | undefined {
  const { now, view } = session;
  const station = stationOf(key);
  if (station !== undefined) return { name: STATION_NAME[station], passing: passingStation(session, station) };
  const [, kind, id] = /^craft:(\w+?)-(.*)$/.exec(key) ?? [];
  if (kind === "ship") {
    const s = now.ships.find((x) => String(x.id) === id);
    const name = s && session.nameOf(s.id);
    return s && { name: name ? `${name} · ${SHIP_NAME[s.model]}` : SHIP_NAME[s.model], passing: s.passing };
  }
  if (kind === "vessel") {
    const v = now.traffic.find((x) => x.name === id);
    return v && { name: `${v.name} · ${VESSEL_KIND[v.kind]}`, passing: v.passing };
  }
  const [name, all] = kind === "drone" ? ["Drohne", view.drones] : ["Lenkwaffe", view.missiles];
  const passing = all.find((x) => String(x.id) === id)?.passing;
  return passing && { name, passing };
}
