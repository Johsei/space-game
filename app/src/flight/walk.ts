// Keys for walking, and words for what goes on around somebody on foot (E-064).
import { railSeconds, ShipWatch, SortiePhase, SortieStation } from "@/core/sortie";

import type { Flight, Grip } from "./flight";
import { metres, pace, ROOM_NAME } from "./words";

/** Which keys, and how far ahead and to the right each of them goes. */
export const STRIDES = [
  [["KeyW", "ArrowUp"], 1, 0], [["KeyS", "ArrowDown"], -1, 0], [["KeyD", "ArrowRight"], 0, 1], [["KeyA", "ArrowLeft"], 0, -1],
] as const satisfies readonly (readonly [readonly string[], number, number])[];

export const GRIPS: Record<string, Grip | undefined> = {
  ShiftLeft: "sprint", ShiftRight: "sprint", Space: "jump", KeyC: "duck", ControlLeft: "duck", KeyR: "load", KeyF: "fire", KeyV: "aim",
};

/** Standard gravity, m/s²: only to write a weight as a multiple of it. */
const G = 9.80665;

/** A weight as people say it. */
export const inG = (weight: number) => `${(weight / G).toFixed(1).replace(".", ",")} g`;

/** What the player weighs where they are and what keeps them on the floor; empty on the way to another ship. */
export function weightWords(foot: Flight["now"]["foot"], loose: boolean, flying = false): string {
  if (foot.ride || foot.trip || foot.outS > 0) return "";
  const { x, y, z } = foot.weight;
  const g = Math.hypot(x, y, z) / G;
  const much = g < 0.02 ? "Schwerelos" : `${g.toFixed(g < 0.095 ? 2 : 1).replace(".", ",")} g`;
  if (foot.adrift) return g < 0.02 ? `${much} · ${foot.inReach ? "Griff in Reichweite" : "kleine Gasdüse"}` : `${much} · du fällst`;
  if (foot.atHome && flying && g >= 0.02) return `${much} · ${foot.watch === ShipWatch.Burn ? "Schub bleibt an" : "Schiff bremst"}`;
  if (foot.booted) return `${much} · Magnetschuhe halten`;
  return loose ? `${much} · Magnetschuhe aus` : much;
}

export interface RailGoal {
  stop: number;
  label: string;
  seconds: number;
  /** There lies the own ship. */
  own?: boolean;
}

/** Stops of Tidewater's rail after those at its 24 pairs of berths (sim::rail). */
const [HUB, PARK, YARD] = [24, 25, 26];
/** Berths of a tube: pairs along it, and as many again on its other side. */
const PAIRS = 6;

/** Where the capsule beside the player goes: the ways one wants first. Nothing without a capsule. */
export function railGoals(session: Pick<Flight, "now">): RailGoal[] {
  const { foot, phase, berth } = session.now;
  const station = foot.places[0]?.station;
  const from = foot.stop;
  if (from === undefined || station === undefined) return [];
  const all: Omit<RailGoal, "seconds">[] = [];
  if (station === SortieStation.Carillon) all.push({ stop: from ^ 1, label: from % 2 ? "Kapsel zur Schleuse" : "Kapsel zur Halle" });
  else {
    const pair = Math.floor(berth / (2 * PAIRS)) * PAIRS + (berth % PAIRS);
    const own = phase === SortiePhase.Docked;
    const plain = (label: string, stop: number) => !(own && stop === pair) && all.push({ stop, label });
    if (own) all.push({ stop: pair, label: `Mein Schiff, Platz ${berth + 1}`, own });
    plain("Wohnzylinder, Park", PARK);
    plain("Nabe des Zylinders", HUB);
    plain("Werft", YARD);
    const dock = from < HUB ? Math.floor(from / PAIRS) : -1;
    for (let k = 1; dock >= 0 && k < PAIRS; k++) {
      const n = dock * PAIRS + ((from % PAIRS) + k) % PAIRS;
      plain(`Plätze ${berths(n)}`, n);
    }
    for (let d = 0; d < 4; d++) if (d !== dock) plain(`Dock ${d + 1}`, d * PAIRS);
  }
  return all.flatMap((g) => {
    const seconds = railSeconds(station, from, g.stop);
    return seconds === undefined ? [] : [{ ...g, seconds }];
  });
}

/** The two berths at a stop. */
const berths = (stop: number) => `${2 * PAIRS * Math.floor(stop / PAIRS) + (stop % PAIRS) + 1} und ${2 * PAIRS * Math.floor(stop / PAIRS) + (stop % PAIRS) + PAIRS + 1}`;

/** What one reads in a capsule on its way. */
export function tripWords(session: Pick<Flight, "now">): { text: string; share: number } | undefined {
  const { trip, places } = session.now.foot;
  if (!trip) return undefined;
  const { to, leftS, lastsS } = trip;
  const where = places[0]?.station === SortieStation.Carillon ? (to % 2 ? "Zur Halle" : "Zur Schleuse")
    : to === HUB ? "Zur Nabe" : to === PARK ? "Zum Park" : to === YARD ? "Zur Werft" : `Zu Dock ${Math.floor(to / PAIRS) + 1}, Plätze ${berths(to)}`;
  return { text: `${where} · noch ${Math.max(1, Math.ceil(leftS))} s`, share: 1 - leftS / lastsS };
}

export interface DeckGoal {
  /** Counted from the lowest, as the core does … */
  n: number;
  /** … and from the highest, as it is written on the walls. */
  name: string;
  rooms: string;
  /** The cab stands there now. */
  here: boolean;
}

/** Where the cab around the player can go, the highest deck first. */
export function deckGoals({ cab, at }: Flight["now"]["foot"]): DeckGoal[] {
  if (!cab) return [];
  return cab.decks.map(({ yM, rooms }, n) => ({
    n, name: `Deck ${cab.decks.length - n}`, rooms: rooms.flatMap((r) => ROOM_NAME[r] ?? []).join(", "), here: cab.goal === undefined && Math.abs(yM - at.y) < 0.1,
  })).reverse();
}

/** What one reads in a cab on its way, and how much of the way is done. */
export function cabWords(foot: Flight["now"]["foot"]): string | undefined {
  const goal = deckGoals(foot).find(({ n }) => n === foot.cab?.goal);
  return goal && `Zu ${goal.name}${goal.rooms && ` · ${goal.rooms}`}`;
}

/** What the player on foot has to know now: the way over, the fight for a bridge. */
export function boardingNews(session: Pick<Flight, "now">): { text: string; bad?: boolean; share?: number } | undefined {
  const { foot, intruders } = session.now;
  if (foot.outS > 0) return { text: `Kampfunfähig. In ${Math.ceil(foot.outS)} s bist du wieder am Steuer.`, bad: true };
  const { ride } = foot;
  if (ride) {
    if (ride.burnt !== undefined) return { text: "Brennt sich durch die Hülle", share: ride.burnt };
    return { text: `${ride.pod ? "Enterkapsel" : "Enteranzug"} · ${metres(ride.distanceM)} · ${pace(Math.max(0, ride.closingMPerS))}` };
  }
  if (foot.atFoeHelm) return foot.held ? { text: "Die Brücke wird noch verteidigt", bad: true, share: foot.taking } : { text: "Du übernimmst das Schiff", share: foot.taking };
  if (foot.onFoe) return { text: "Bring die Brücke in deine Hand", share: foot.taking > 0 ? foot.taking : undefined };
  if (intruders && foot.atHome) return session.now.losing > 0 ? { text: "Enterer übernehmen die Brücke", bad: true, share: session.now.losing } : { text: "Enterer an Bord", bad: true };
  return undefined;
}
