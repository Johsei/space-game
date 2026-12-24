// The game's gateway to the core (AP-12c). Architecture rule 1: nothing here computes the
// game. The app keeps the save game (setup and commands, Konzept 8.7) and asks the core for
// the state at a moment. These functions translate between the stored JSON and the core's
// types, nothing else.

import {
  type BodyState,
  type Call,
  type ChartPoint,
  chartPoint,
  type ContactView,
  equatorialToEcliptic,
  GameCommand,
  GameError,
  GameSession,
  type GameSetup,
  type GameView,
  type LogEntry,
  moonState,
  type Orders,
  type Point3,
  OfferKind,
  type OfferView,
  Place,
  placeState,
  RejectionKind,
  type ReportView,
  type RouteChartPoint,
  type HeightView,
  heightOf,
  rulesVersion,
  Traffic,
  Phase,
} from "./generated/index";
import { dateToEt } from "./index";

export {
  type Call,
  type ChartPoint,
  type RouteChartPoint,
  type HeightView,
  type ContactView,
  ContractKind,
  type ContractView,
  type CrewView,
  DecidedBy,
  EventCategory,
  type EventOptionView,
  type EventView,
  type GameView,
  HappeningKind,
  type LogItemView,
  Milestone,
  NextStepKind,
  OfferKind,
  OfferProblem,
  type OfferView,
  type Orders,
  Phase,
  Place,
  Reaction,
  RejectionKind,
  type ReportView,
  Role,
  ShipClass,
  StrainLevel,
  type VoyageView,
} from "./generated/index";

export type PlaceKey = "highwatch" | "moorings" | "fulcrum" | "selene";
export type OfferKey = "fast" | "economical" | "gentle";

export const PLACE_KEYS: readonly PlaceKey[] = ["highwatch", "moorings", "fulcrum", "selene"];

const PLACES: Record<PlaceKey, Place> = {
  highwatch: Place.Highwatch,
  moorings: Place.Moorings,
  fulcrum: Place.Fulcrum,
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
  | { type: "decide"; event: number; option: number }
  | { type: "orders"; orders: Orders };

export interface SavedEntry {
  atEt: number;
  command: SavedCommand;
}

/** The save game as stored in the browser: everything else is computed by the core. */
export interface SaveGame {
  version: 3;
  /** Version of the core's rules that wrote the log, see `repairSave`. */
  rules: number;
  setup: { seed: number; shipName: string; startEt: number; home: PlaceKey; credits?: number };
  entries: SavedEntry[];
  /** Log book lines up to here have been read (morning report). */
  reportSeenEt: number;
  /** Where the ship is (or will arrive) and its credits then, as of the last command. If the
   *  log no longer fits after an update of the rules, the game goes on from here. */
  port?: { place: PlaceKey; credits: number };
}

export function newSave(shipName: string, seed: number, now: Date): SaveGame {
  const startEt = dateToEt(now);
  return {
    version: 3,
    rules: rulesVersion(),
    setup: { seed: seed >>> 0, shipName, startEt, home: "highwatch" },
    entries: [],
    reportSeenEt: startEt,
  };
}

function setup(save: SaveGame): GameSetup {
  return { ...save.setup, home: PLACES[save.setup.home], credits: save.setup.credits };
}

function command(c: SavedCommand): GameCommand {
  switch (c.type) {
    case "accept":
      return new GameCommand.Accept({ contract: c.contract });
    case "depart":
      return new GameCommand.Depart({ destination: PLACES[c.destination], offer: OFFERS[c.offer] });
    case "decide":
      return new GameCommand.Decide({ event: c.event, option: c.option });
    case "orders":
      return new GameCommand.SetOrders({ orders: c.orders });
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

// Opening a save plans its voyages again (some milliseconds each), so the last session is
// kept. It is a pure function of the log: the cache changes nothing but the time it takes.
type Session = Pick<GameSession, "view" | "offers" | "route" | "withCommand" | "report" | "calls" | "chartRoute">;
let opened: { key: string; session: Session } | undefined;

const logKey = (save: SaveGame) => JSON.stringify([save.setup, save.entries]);

function session(save: SaveGame): Session {
  const key = logKey(save);
  if (opened?.key === key) return opened.session;
  const s: Session = GameSession.open(setup(save), entries(save));
  opened = { key, session: s };
  return s;
}

/** The game at `et` (TDB seconds since J2000). A save the core rejects (corrupted, foreign)
 *  comes back as an error. */
export function viewAtEt(save: SaveGame, et: number): ViewResult {
  try {
    return { ok: true, view: session(save).view(et) };
  } catch (e) {
    return rejected(e);
  }
}

/** The game at `now`. */
export function viewAt(save: SaveGame, now: Date): ViewResult {
  return viewAtEt(save, dateToEt(now));
}

function lastEt(save: SaveGame): number {
  return save.entries.at(-1)?.atEt ?? save.setup.startEt;
}

/** The three offers to `destination` now. */
export function offersAt(save: SaveGame, now: Date, destination: Place): OfferView[] {
  return session(save).offers(dateToEt(now), destination);
}

/** The path on the chart of the region, with phases (empty when docked). */
export function chartRouteOf(save: SaveGame, samples: number): RouteChartPoint[] {
  return session(save).chartRoute(samples);
}

/** Height of the ship above the Earth or, close to it, the Moon. */
export function heightOfShip(view: GameView): HeightView {
  const { xM, yM, zM } = view.position;
  return heightOf({ xM, yM, zM }, view.nowEt);
}

/** Path of the current voyage, geocentric in the ecliptic of J2000 (empty when docked). */
export function routeOf(save: SaveGame, samples: number): Point3[] {
  return session(save).route(samples);
}

/** What happened since the player last read the report. */
export function reportAt(save: SaveGame, now: Date): ReportView {
  return session(save).report(dateToEt(now), save.reportSeenEt);
}

/** When the ship's computer will ask for a decision before the arrival. */
export function callsOf(save: SaveGame, now: Date): Call[] {
  return session(save).calls(dateToEt(now));
}

// The traffic is planned for two hours at a time, like the session a pure function.
let traffic: { seed: number; around: Pick<Traffic, "covers" | "seenFrom"> } | undefined;

/** The other ships as the own ship sees them at `view.nowEt`. */
export function contactsOf(save: SaveGame, view: GameView): ContactView[] {
  const seed = save.setup.seed;
  if (traffic?.seed !== seed || !traffic.around.covers(view.nowEt)) {
    traffic = { seed, around: Traffic.around(seed, view.nowEt) };
  }
  const { xM, yM, zM } = view.position;
  return traffic.around.seenFrom({ xM, yM, zM }, view.nowEt);
}

/** Where the game stands once the current voyage is over. */
function portOf(s: Session, atEt: number): SaveGame["port"] {
  const now = s.view(atEt);
  const v = now.voyage === undefined ? now : s.view(now.voyage.arriveEt);
  return { place: placeKey(v.dockedAt!), credits: v.credits };
}

export interface Repaired {
  save: SaveGame;
  /** What the update changed: nothing, only decisions, or the game goes on from its port. */
  change: "none" | "decisions" | "port";
}

/** Bring a save game to the current rules (E-025). An update may bring other events, so old
 *  decisions no longer fit; the voyages usually do. If the log cannot be replayed at all, the
 *  game goes on docked at the last port with its credits. Nothing is ever lost beyond that. */
export function repairSave(save: SaveGame, now: Date): Repaired {
  const rules = rulesVersion();
  if (save.rules === rules) return { save, change: "none" };
  const rest: SaveGame = {
    ...save,
    rules,
    entries: save.entries.filter((e) => e.command.type !== "decide"),
  };
  if (viewAt(rest, now).ok) return { save: rest, change: "decisions" };
  const fresh = newSave(save.setup.shipName, save.setup.seed, now);
  return {
    save: {
      ...fresh,
      setup: {
        ...fresh.setup,
        home: save.port?.place ?? fresh.setup.home,
        credits: save.port?.credits,
      },
      port: save.port,
    },
    change: "port",
  };
}

export type CommandResult = { ok: true; save: SaveGame; view: GameView } | { ok: false; kind: RejectionKind };

/** Give a command now. The core checks it; only accepted commands enter the save game. */
export function giveCommand(save: SaveGame, c: SavedCommand, now: Date): CommandResult {
  const atEt = Math.max(dateToEt(now), lastEt(save));
  try {
    const after = session(save).withCommand({ atEt, command: command(c) });
    const next: SaveGame = {
      ...save,
      entries: [...save.entries, { atEt, command: c }],
      port: portOf(after, atEt),
    };
    opened = { key: logKey(next), session: after };
    return { ok: true, save: next, view: after.view(atEt) };
  } catch (e) {
    const r = rejected(e);
    return { ok: false, kind: r.kind };
  }
}

/** The places on the chart at one instant. The Moon is always at (0, 1). */
export function chartPlaces(et: number): Record<PlaceKey, ChartPoint> {
  const at = (k: PlaceKey) => {
    const { xM, yM, zM } = placeState(PLACES[k], et);
    return chartPoint({ xM, yM, zM }, et);
  };
  return Object.fromEntries(PLACE_KEYS.map((k) => [k, at(k)])) as Record<PlaceKey, ChartPoint>;
}

export function chartShip(view: GameView): ChartPoint {
  const { xM, yM, zM } = view.position;
  return chartPoint({ xM, yM, zM }, view.nowEt);
}

/** The place whose orbit the ship is on: docked, or cast off and waiting for its window. */
export function orbitOfShip(view: GameView): PlaceKey | undefined {
  if (view.dockedAt !== undefined) return placeKey(view.dockedAt);
  return view.phase === Phase.Holding ? placeKey(view.voyage!.origin) : undefined;
}
