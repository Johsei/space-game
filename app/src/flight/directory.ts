// What there is on the map, in order: stations, ships and bodies, each with a small picture, what it is and a few facts
// (AP-87). The core says how far and how fast, this file only sorts and finds the words (E-017).
import { SCENE_NAMES } from "@/bodies";
import { etToDate } from "@/core";
import type { Passing } from "@/core/combat";
import { type StationWay, stationWays } from "@/core/room";
import { factsOf, MOON_PARENT, type SceneKey, type Vec, waysFrom } from "@/core/scene";
import { type ShipFacts, shipFacts, SortieBody, SortiePhase, SortieStation, type SortieVessel, type ShipModel } from "@/core/sortie";
import { credits, distance, duration, gForce, num, speed } from "@/format";
import { business, jobBoard } from "@/core/trade";
import type { FocusKey } from "@/scene3d/renderer";

import type { FlightChart } from "./chart";
import { homeOf, passingStation, stationKey, STATIONS_AT } from "./contacts";
import { type Mini, SHIP_MINI, VESSEL_MINI } from "./minis";
import { goalWords } from "./trade";
import { metres, SHIP_KIND, SHIP_NAME, STATION_NAME, VESSEL_KIND } from "./words";

export interface Entry {
  id: string;
  /** Where the map goes; for something too far away to be drawn the body it flies round. */
  go: FocusKey;
  mini: Mini;
  name: string;
  /** What it is, in a few words. */
  kind: string;
  /** What it goes round, in small letters. */
  orbit?: string;
  station?: SortieStation;
  /** A job leads there. */
  goal?: string;
  /** How far away. */
  far?: string;
  /** How it moves against the own ship. */
  passing?: Passing;
  /** One or two sentences about it. */
  text?: string;
  facts: readonly (readonly [name: string, value: string])[];
  /** What flies round it. */
  inner?: readonly Entry[];
}

export type Shelf = "foes" | "stations" | "ships" | "bodies";
export interface Group {
  id: Shelf;
  title: string;
  entries: readonly Entry[];
}
const TITLE: Record<Shelf, string> = { foes: "Gegner", stations: "Stationen", ships: "Schiffe", bodies: "Himmelskörper" };
const group = (id: Shelf, entries: readonly Entry[]): Group => ({ id, title: TITLE[id], entries });

/** Provisional, like the names (E-048). */
const STATION_TEXT: Record<SortieStation, { kind: string; text: string; facts: Entry["facts"] }> = {
  [SortieStation.Carillon]: {
    kind: "Hauptstation", text: "Ihre bewohnten Ebenen drehen sich gegeneinander. Am ruhenden Fuß liegen die Arme mit den Liegeplätzen.",
    facts: [["Größe", "1,3 km hoch, 800 m breit"], ["Liegeplätze", "8"]],
  },
  [SortieStation.Highwatch]: {
    kind: "Wachposten", text: "Ein Rad, das sich dreht, damit man darin stehen kann. Fliegt auf derselben Bahn vor Carillon.",
    facts: [["Abstand zu Carillon", "5 km"]],
  },
  [SortieStation.Longshore]: {
    kind: "Frachtlager", text: "Tanks und Container. Hier laden die Frachter um.",
    facts: [["Abstand zu Carillon", "8 km"]],
  },
  [SortieStation.Tidewater]: {
    kind: "Stadt und Werft", text: "In ihrem Wohnzylinder liegt ein ganzes Land mit Dörfern, Wäldern und Seen. In der Werft entstehen Schiffe.",
    facts: [["Liegeplätze", "48"]],
  },
};
const STATION_MINI: Record<SortieStation, Mini> = {
  [SortieStation.Carillon]: "carillon", [SortieStation.Highwatch]: "highwatch", [SortieStation.Longshore]: "longshore", [SortieStation.Tidewater]: "tidewater",
};
const ALL_STATIONS = [SortieStation.Carillon, SortieStation.Highwatch, SortieStation.Longshore, SortieStation.Tidewater] as const;

const BODY_TEXT: Record<SceneKey, string> = {
  sun: "Fast 99,9 Prozent der Masse des Sonnensystems stecken in ihr.",
  mercury: "Der kleinste Planet, ohne Luft: am Tag über 400 °C, in der Nacht unter minus 170.",
  venus: "Fast so groß wie die Erde und unter dichten Wolken über 450 °C heiß.",
  earth: "Der einzige Ort, an dem man ohne Anzug vor die Tür gehen kann.",
  moon: "Wendet der Erde immer dieselbe Seite zu.",
  mars: "Kalt und trocken, mit dünner Luft aus Kohlendioxid.",
  jupiter: "Der größte Planet: Alle anderen zusammen hätten in ihm Platz.",
  io: "Nirgendwo sonst sind so viele Vulkane tätig.",
  europa: "Unter ihrem Eis liegt sehr wahrscheinlich ein Ozean.",
  ganymede: "Der größte aller Monde, größer als Merkur.",
  callisto: "Uralter Boden, Krater an Krater.",
  saturn: "Seine Ringe bestehen aus Eis und sind meist nur einige zehn Meter dick.",
  titan: "Der einzige Mond mit dichter Luft und mit Seen, aus flüssigem Methan.",
  uranus: "Liegt auf der Seite: Seine Achse ist um 98 Grad gekippt.",
  titania: "Der größte Mond des Uranus, aus Eis und Gestein.",
  neptune: "Der fernste Planet, mit Stürmen von über 2.000 km/h.",
  triton: "Kreist verkehrt herum um Neptun und spuckt Stickstoff aus seinem Eis.",
};
const PLANETS: readonly SceneKey[] = ["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"];

let classes: Map<ShipModel, ShipFacts> | undefined;
type Ways = ReturnType<typeof waysFrom>;

/** Time of light; short ones with a decimal. */
const light = (s: number) => (s < 10 ? `${num(s, 1)} s` : duration(s));
const days = (s: number) => (s < 2 * 86_400 ? duration(s) : s < 1000 * 86_400 ? `${num(s / 86_400, s < 100 * 86_400 ? 1 : 0)} Tage` : `${num(s / (365.25 * 86_400), 1)} Jahre`);

const shipEntry = (model: ShipModel) => {
  const f = (classes ??= new Map(shipFacts().map((x) => [x.model, x]))).get(model)!;
  return { mini: SHIP_MINI[model], facts: [["Klasse", `${SHIP_NAME[model]}, ${SHIP_KIND[model].toLowerCase()}`], ["Länge", `${num(f.lengthM)} m`], ["Schub", `bis ${gForce(f.engineMPerS2)}`]] } as const;
};

function wayOf({ docked, from, to }: SortieVessel): string {
  const name = (s?: SortieStation) => (s === undefined ? "Reede" : STATION_NAME[s]);
  return docked ? `liegt an ${name(from)}, dann ${to === undefined ? "zur Reede" : `nach ${name(to)}`}` : from === to ? `bei ${name(from)}` : `${name(from)} → ${name(to)}`;
}

const nearest = (a: { passing?: Passing }, b: { passing?: Passing }) => (a.passing?.distanceM ?? 0) - (b.passing?.distanceM ?? 0);
const far = (p: Passing) => ({ far: metres(p.distanceM), passing: p });

/** Around what it flies, and with which planet that goes round the Sun. */
export const orbitAt = (body: SortieBody): string => (body === SortieBody.Moon ? "Orbit: Mond der Erde" : "Orbit: Erde");

/** A station with its way. `go`: another place for the camera, if the map does not draw it. */
function stationEntry(w: StationWay, go: FocusKey = stationKey(w.station), passing?: Passing): Entry {
  const { text, facts, kind } = STATION_TEXT[w.station];
  const away = passing ? passing.distanceM : w.distanceM;
  return {
    id: stationKey(w.station), go, mini: STATION_MINI[w.station], name: STATION_NAME[w.station], station: w.station, kind, text, orbit: orbitAt(w.body),
    far: away < 1e8 ? metres(away) : distance(away), passing,
    facts: [["Höhe", `${distance(w.heightM)} über ${w.body === SortieBody.Moon ? "dem Mond" : "der Erde"}`], ["Umlauf", duration(w.periodS)], ["Tempo", speed(w.speedMPerS)], ...facts],
  };
}

/** The same once more under the body it flies round. */
const under = (body: SortieBody, stations: readonly Entry[]): Entry[] =>
  stations.filter((e) => homeOf(e.station!) === body).map((e) => ({ ...e, id: `at-${e.id}`, orbit: undefined }));

/** All bodies as a tree, seen from a place of the scene, with what people have built there. */
function bodies(ways: Ways, stations: readonly Entry[]): Entry[] {
  const one = (key: SceneKey, moons: readonly Entry[] = [], built: readonly Entry[] = []): Entry => {
    const f = factsOf(key);
    const w = ways.get(key);
    const parent = (MOON_PARENT as Partial<Record<SceneKey, SceneKey>>)[key];
    return {
      id: key, go: key, mini: key, name: SCENE_NAMES[key], text: BODY_TEXT[key], inner: [...moons, ...built],
      kind: key === "sun" ? "Stern" : parent ? `Mond ${parent === "earth" ? "der Erde" : `von ${SCENE_NAMES[parent]}`}` : moons.length ? `Planet, ${key === "earth" ? "ein Mond" : moons.length === 1 ? `Mond ${moons[0].name}` : `${moons.length} große Monde`}` : "Planet",
      far: w && (w.distanceM < 1e8 ? metres(w.distanceM) : distance(w.distanceM)),
      facts: [
        ...(w && w.distanceM > 1e6 ? [["Licht dorthin", light(w.lightS)] as const] : []),
        ["Durchmesser", distance(2 * f.radiusM)], ["Schwere", gForce(f.gravityMPerS2)],
        ["Dreht sich in", `${days(Math.abs(f.turnS))}${f.turnS < 0 ? ", rückwärts" : ""}`],
        ...(f.orbitS === undefined ? [] : [["Umlauf", days(f.orbitS)] as const]),
      ],
    };
  };
  const moons = (key: SceneKey) => (Object.keys(MOON_PARENT) as (keyof typeof MOON_PARENT)[]).filter((m) => MOON_PARENT[m] === key)
    .map((m) => one(m, [], m === "moon" ? under(SortieBody.Moon, stations) : []));
  return [one("sun"), ...PLANETS.map((p) => one(p, moons(p), p === "earth" ? under(SortieBody.Earth, stations) : []))];
}

/** What there is during a flight. Foes only while there are some. */
export function onFlight(chart: FlightChart): Group[] {
  const { session } = chart;
  const { now, view } = session;
  const { et, near } = chart.now();
  const ways = waysFrom(near.own!.position, et);
  const ships = now.ships.filter((s) => s.phase === SortiePhase.Free || s.phase === SortiePhase.Docked).map((s): Entry & { foe: boolean } => {
    const name = session.nameOf(s.id);
    return {
      id: `ship-${s.id}`, go: `craft:ship-${s.id}`, name: name || SHIP_NAME[s.model], kind: s.phase === SortiePhase.Docked ? "Liegt an einer Station" : SHIP_KIND[s.model], foe: !s.friend,
      ...shipEntry(s.model), ...far(s.passing),
    };
  }).sort(nearest);
  const drones = view.drones.flatMap((d): Entry[] => (d.passing ? [{ id: `drone-${d.id}`, go: `craft:drone-${d.id}`, mini: "drone", name: "Drohne", kind: "Greift an", facts: [], ...far(d.passing) }] : [])).sort(nearest);
  const traffic = now.traffic.map((v): Entry => ({
    id: `vessel-${v.name}`, go: `craft:vessel-${v.name}`, mini: VESSEL_MINI[v.kind], name: v.name, kind: `${VESSEL_KIND[v.kind]} · ${v.docked ? "angelegt" : "unterwegs"}`,
    facts: [["Länge", `${num(v.lengthM)} m`], ["Weg", wayOf(v)]], ...far(v.passing),
  })).sort(nearest);
  const foes = [...ships.filter((s) => s.foe), ...drones];
  const here = STATIONS_AT[now.body];
  const { x, y, z } = near.own!.position;
  const all = stationWays({ x, y, z }, etToDate(et).getTime() / 1000);
  const stations = [
    ...all.filter((w) => here.includes(w.station)).map((w) => stationEntry(w, undefined, passingStation(session, w.station))).sort(nearest),
    // The map of a flight has only those at the same body; the others are near the one they fly round.
    ...all.filter((w) => !here.includes(w.station)).map((w) => stationEntry(w, w.body === SortieBody.Moon ? "moon" : "earth")),
  ];
  return [
    ...(foes.length > 0 ? [group("foes", foes)] : []),
    group("stations", stations),
    group("ships", [...ships.filter((s) => !s.foe), ...traffic]),
    group("bodies", bodies(ways, stations)),
  ];
}

/** A ship on the map outside of a flight. */
export interface Anchored {
  go: FocusKey;
  name: string;
  model: ShipModel;
  kind: string;
  body: SortieBody;
}

/** What there is on the map of the start page, seen from a place, m from the middle of the Earth. */
export function atHome(et: number, from: Vec, ships: readonly Anchored[]): Group[] {
  const stations = stationWays(from, etToDate(et).getTime() / 1000).map((w) => stationEntry(w));
  return [
    group("stations", stations),
    ...(ships.length > 0 ? [group("ships", ships.map(({ go, name, model, kind, body }): Entry => ({ id: go, go, name, kind, orbit: orbitAt(body), ...shipEntry(model) })))] : []),
    group("bodies", bodies(waysFrom(from, et), stations)),
  ];
}

/** The same with what the player has to do at the stations, and what is offered there. `member`: the own ship as it is kept. */
export function withJobs(groups: Group[], member: string | undefined, unixS: number): Group[] {
  const mine = member === undefined ? undefined : business(member, unixS);
  if (!mine) return groups;
  const told = (e: Entry): Entry => {
    if (e.station === undefined) return e;
    const offers = jobBoard(member!, e.station, unixS);
    const best = Math.max(...offers.map((o) => o.job.pay));
    return { ...e, goal: goalWords(mine.tasks, e.station), facts: [...e.facts, ["Aufträge dort", `${offers.length}, bis ${credits(best)}`]] };
  };
  return groups.map((g) => (g.id === "stations" ? { ...g, entries: g.entries.map(told) } : g));
}
