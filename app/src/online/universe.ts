// The universe the player's ship is in (E-051), as far as this device knows it: the code, and how
// the server has last seen everybody. How things have gone on since then is worked out by the
// core (`glance`), so nothing here has to stay connected.
import { glance, newMember, type ShipGlance, type UniverseGlance } from "@/core/room";
import type { ShipModel } from "@/core/sortie";
import { storage } from "@/save";

import { newCode, type Player, SERVER } from "./link";

const KEY = "spacegame.universe.v1";

export interface Universe {
  /** Eight signs: whoever knows them may come in. */
  code: string;
  /** Begun on this device; whoever comes first creates it on the server. */
  found: boolean;
  /** The own ship, a text of the core. */
  own: string;
  /** The other ships, and who of all was there. */
  others: string[];
  there: string[];
  /** When the server has said so last, ms; 0 = it has not yet. */
  heard: number;
}

/** What the server tells about a universe. */
export interface Answer {
  ships: string[];
  there: string[];
}

interface Known {
  /** Code of the one the player is in now. */
  active?: string;
  all: Universe[];
}

const sane = (u: Partial<Universe>): u is Universe => readUniverse(u.code ?? "") === u.code && typeof u.found === "boolean"
  && typeof u.own === "string" && Array.isArray(u.others) && Array.isArray(u.there) && typeof u.heard === "number";

const listeners = new Set<() => void>();
let known: Known | undefined;

function read(): Known {
  if (!known) {
    let raw: Partial<Known> = {};
    try {
      raw = (JSON.parse(storage()?.getItem(KEY) ?? "{}") ?? {}) as Partial<Known>;
    } catch {
      // Unreadable: the ships are safe on the server, only the way there has to be asked for again.
    }
    known = { active: raw.active, all: Array.isArray(raw.all) ? raw.all.filter(sane) : [] };
  }
  return known;
}

function write(next: Known): void {
  known = next;
  try {
    storage()?.setItem(KEY, JSON.stringify(next));
  } catch {
    // Storage full or blocked: until the page is closed it is known.
  }
  for (const l of listeners) l();
}

/** For `useSyncExternalStore`. */
export function subscribeUniverse(l: () => void): () => void {
  listeners.add(l);
  return () => void listeners.delete(l);
}

/** The one the player is in now. */
export const universe = (): Universe | undefined => read().all.find((u) => u.code === read().active);

/** All this device has been in. */
export const universes = (): readonly Universe[] => read().all;

/** Changes one or adds it; `enter`: from now on the player is in this one. */
export function storeUniverse(u: Universe, enter = false): void {
  const { active, all } = read();
  write({ active: enter ? u.code : active, all: [...all.filter((x) => x.code !== u.code), u] });
}

/** The player is nowhere for now. The ships stay where they are. */
export function leaveUniverse(): void {
  write({ ...read(), active: undefined });
}

/** Only for tests. */
export function forgetUniverses(): void {
  known = undefined;
}

/** The code of a universe as typed or pasted, also a whole link; undefined if it cannot be one. */
export function readUniverse(text: string): string | undefined {
  const t = (/[?&]universum=([^&#]*)/.exec(text)?.[1] ?? text).toUpperCase().replace(/[\s-]/g, "");
  return /^[A-HJ-NP-Z2-9]{8}$/.test(t) ? t : undefined;
}

/** In two halves, to read it out. */
export const spoken = (code: string): string => `${code.slice(0, 4)}-${code.slice(4)}`;

export const universeLink = (origin: string, code: string): string => `${origin}/?universum=${spoken(code)}`;

/** Takes the own ship along: whoever has this link flies it. The key stands behind the #, which
 *  browsers keep to themselves. */
export const shipLink = (origin: string, code: string, key: string): string => `${universeLink(origin, code)}#schiff=${key}`;

/** The key in such a link; undefined if there is none. */
export const readShipKey = (text: string): string | undefined => /#schiff=([0-9a-f]{16,64})$/.exec(text.trim())?.[1];

/** Goes into a universe: a new one, or with `code` that of somebody else. There waits the ship the
 *  player had there, or a new one at Carillon. */
export function enterUniverse(player: Player, model: ShipModel, code?: string): Universe {
  const old = read().all.find((u) => u.code === code && look(u.own, [], player.key, Date.now() / 1000)?.own);
  const u = old ?? {
    code: code ?? newCode(8), found: code === undefined, own: newMember(player.key, player.name, model, Date.now() / 1000),
    others: [], there: [], heard: 0,
  };
  storeUniverse(u, true);
  return u;
}

const look = (text: string, there: string[], key: string, unixS: number): ShipGlance | undefined => glance([text], there, key, unixS, 0).ships[0];

/** What is known after the server has answered. */
export function withAnswer(u: Universe, a: Answer, key: string, nowMs: number): Universe {
  const [mine, others]: string[][] = [[], []];
  for (const text of a.ships) {
    const s = look(text, a.there, key, nowMs / 1000);
    if (s) (s.own ? mine : others).push(text);
  }
  const [here, there] = [look(u.own, [], key, nowMs / 1000), mine[0] ? look(mine[0], a.there, key, nowMs / 1000) : undefined];
  // Whoever has just come off board knows more than the server a moment before.
  // Before the first answer there is only a guess: this player may have had a ship there for long.
  const newer = there && (!here || u.heard === 0 || there.seenUnixS >= here.seenUnixS);
  return { ...u, own: newer ? mine[0] : u.own, others, there: a.there, heard: nowMs };
}

/** The server knows this universe, but not yet the player's ship in it. */
export const unknownThere = (a: Answer, key: string): boolean => !a.ships.some((t) => look(t, [], key, Date.now() / 1000)?.own);

/** Everything as it is at a moment; the own ship comes first. Orbits come as `points` + 1 places. */
export const at = (u: Universe, key: string, unixS: number, points = 0): UniverseGlance =>
  glance([u.own, ...u.others], u.there, key, unixS, points);

/** The same for the universe the player is in; the stations alone if there is none. */
export const around = (key: string, unixS: number, points = 0): UniverseGlance => {
  const u = universe();
  return u ? at(u, key, unixS, points) : glance([], [], key, unixS, points);
};

/** Asks the server. The key tells it whose money and jobs to add. Fails if it cannot be reached. */
export async function ask(code: string, key: string): Promise<Answer> {
  const r = await fetch(`${SERVER.replace(/^ws/, "http")}/universe/${code}`, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(10_000) });
  if (!r.ok) throw new Error(String(r.status));
  const a = await r.json() as Partial<Answer>;
  if (!Array.isArray(a.ships) || !Array.isArray(a.there)) throw new Error("not understood");
  return { ships: a.ships, there: a.there };
}
