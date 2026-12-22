// The game's gateway to the core (AP-12c). Architecture rule 1: nothing here computes the
// game. The app keeps the save game (setup and commands, Konzept 8.7) and asks the core for
// the state at a moment. These functions translate between the stored JSON and the core's
// types, nothing else.

import {
  type BodyState,
  equatorialToEcliptic,
  GameCommand,
  GameError,
  gameOffers,
  type GameSetup,
  gameView,
  type GameView,
  type LogEntry,
  moonState,
  OfferKind,
  type OfferView,
  Place,
  placeState,
  RejectionKind,
} from "./generated/index";
import { dateToEt } from "./index";

export {
  ContractKind,
  type ContractView,
  type CrewView,
  EventKind,
  type EventView,
  type GameView,
  HappeningKind,
  type LogItemView,
  Milestone,
  NextStepKind,
  OfferKind,
  OfferProblem,
  type OfferView,
  Phase,
  Place,
  RejectionKind,
  Role,
  StrainLevel,
  type VoyageView,
} from "./generated/index";

export type PlaceKey = "hochwacht" | "ankerring" | "waage" | "selene";
export type OfferKey = "fast" | "economical" | "gentle";

export const PLACE_KEYS: readonly PlaceKey[] = ["hochwacht", "ankerring", "waage", "selene"];

const PLACES: Record<PlaceKey, Place> = {
  hochwacht: Place.Hochwacht,
  ankerring: Place.Ankerring,
  waage: Place.Waage,
  selene: Place.Selene,
};

const OFFERS: Record<OfferKey, OfferKind> = {
  fast: OfferKind.Fast,
  economical: OfferKind.Economical,
  gentle: OfferKind.Gentle,
};

export function placeKey(p: Place): PlaceKey {
  return PLACE_KEYS.find((k) => PLACES[k] === p)!;
}

export function offerKey(o: OfferKind): OfferKey {
  return (Object.keys(OFFERS) as OfferKey[]).find((k) => OFFERS[k] === o)!;
}

export type SavedCommand =
  | { type: "accept"; contract: number }
  | { type: "depart"; destination: PlaceKey; offer: OfferKey }
  | { type: "decide"; event: number; option: number };

export interface SavedEntry {
  atEt: number;
  command: SavedCommand;
}

/** The save game as stored in the browser: everything else is computed by the core. */
export interface SaveGame {
  version: 1;
  setup: { seed: number; shipName: string; startEt: number; home: PlaceKey };
  entries: SavedEntry[];
  /** Log book lines up to here have been read (morning report). */
  reportSeenEt: number;
}

export function newSave(shipName: string, seed: number, now: Date): SaveGame {
  const startEt = dateToEt(now);
  return {
    version: 1,
    setup: { seed: seed >>> 0, shipName, startEt, home: "hochwacht" },
    entries: [],
    reportSeenEt: startEt,
  };
}

function setup(save: SaveGame): GameSetup {
  return { ...save.setup, home: PLACES[save.setup.home] };
}

function command(c: SavedCommand): GameCommand {
  switch (c.type) {
    case "accept":
      return new GameCommand.Accept({ contract: c.contract });
    case "depart":
      return new GameCommand.Depart({ destination: PLACES[c.destination], offer: OFFERS[c.offer] });
    case "decide":
      return new GameCommand.Decide({ event: c.event, option: c.option });
  }
}

function entries(save: SaveGame): LogEntry[] {
  return save.entries.map((e) => ({ atEt: e.atEt, command: command(e.command) }));
}

export type ViewResult = { ok: true; view: GameView } | { ok: false; index: number; kind: RejectionKind };

function rejected(e: unknown): { ok: false; index: number; kind: RejectionKind } {
  if (GameError.Rejected.instanceOf(e)) return { ok: false, index: e.inner.index, kind: e.inner.kind };
  throw e;
}

/** The game at `now`. A save the core rejects (corrupted, foreign) comes back as an error. */
export function viewAt(save: SaveGame, now: Date): ViewResult {
  try {
    return { ok: true, view: gameView(setup(save), entries(save), Math.max(dateToEt(now), lastEt(save))) };
  } catch (e) {
    return rejected(e);
  }
}

/** The game at `et` (TDB seconds since J2000), for views that sample by et. */
export function viewAtEt(save: SaveGame, et: number): ViewResult {
  try {
    return { ok: true, view: gameView(setup(save), entries(save), Math.max(et, lastEt(save))) };
  } catch (e) {
    return rejected(e);
  }
}

function lastEt(save: SaveGame): number {
  return save.entries.at(-1)?.atEt ?? save.setup.startEt;
}

/** The three offers to `destination` now. */
export function offersAt(save: SaveGame, now: Date, destination: Place): OfferView[] {
  return gameOffers(setup(save), entries(save), Math.max(dateToEt(now), lastEt(save)), destination);
}

export type CommandResult = { ok: true; save: SaveGame } | { ok: false; kind: RejectionKind };

/** Give a command now. The core checks it; only accepted commands enter the save game. */
export function giveCommand(save: SaveGame, c: SavedCommand, now: Date): CommandResult {
  const atEt = Math.max(dateToEt(now), lastEt(save));
  const next: SaveGame = { ...save, entries: [...save.entries, { atEt, command: c }] };
  try {
    gameView(setup(next), entries(next), atEt);
    return { ok: true, save: next };
  } catch (e) {
    const r = rejected(e);
    return { ok: false, kind: r.kind };
  }
}

export interface RegionPoint {
  key: PlaceKey | "moon" | "ship";
  /** Geocentric position in the ecliptic of J2000, in m. */
  xM: number;
  yM: number;
}

function ecliptic(key: RegionPoint["key"], s: BodyState): RegionPoint {
  const e = equatorialToEcliptic(s);
  return { key, xM: e.xM, yM: e.yM };
}

/** Moon and places for the region map at one instant (ecliptic of J2000, geocentric). */
export function regionPoints(et: number): RegionPoint[] {
  return [
    ecliptic("moon", moonState(et)),
    ...PLACE_KEYS.map((k) => ecliptic(k, placeState(PLACES[k], et))),
  ];
}

/** The ship for the region map. */
export function shipPoint(view: GameView): RegionPoint {
  return ecliptic("ship", view.position);
}

/** One place for the region map. */
export function placePoint(place: Place, et: number): RegionPoint {
  return ecliptic(placeKey(place), placeState(place, et));
}
