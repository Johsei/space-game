// Save game storage (AP-12c): the log as JSON in the browser's localStorage. The state is
// never stored, the core rebuilds it from the log (Konzept 8.7). Native storage comes with
// the native app (AP-07b); until then other platforms keep the game in memory only.
//
// One store for all screens: a decision on the bridge shows up in the log book at once.

import { useSyncExternalStore } from "react";

import { type Repaired, repairSave, type SaveGame } from "./core/game";
import type { RoomSkill } from "./core/room";
import type { ShipModel } from "./core/sortie";
import type { HelmSetup } from "./flight/setup";
import type { Profile } from "./probe3d/profile";
import type { Held, QualityKey } from "./probe3d/quality";

const KEY = "spacegame.save.v3";
/** Before AP-05 and AP-04: same log, other rules. `repairSave` takes it over. */
const OLD_KEYS = ["spacegame.save.v2", "spacegame.save.v1"];
const SETTINGS_KEY = "spacegame.settings.v1";

export function storage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined; // e.g. blocked in private mode
  }
}

function read<T>(key: string): T | undefined {
  try {
    return (JSON.parse(storage()?.getItem(key) ?? "null") as T | null) ?? undefined;
  } catch {
    return undefined;
  }
}

/** The places have had English names since AP-32; the keys in older logs are German. */
const RENAMED: Record<string, string> = { hochwacht: "highwatch", ankerring: "moorings", waage: "fulcrum" };

/** Read a save game text (storage or backup) into the current version, without repairing. */
export function parseSave(text: string): SaveGame | undefined {
  try {
    const now = text.replace(/"(hochwacht|ankerring|waage)"/g, (_, key: string) => `"${RENAMED[key]}"`);
    const s = JSON.parse(now) as SaveGame & { version: number };
    const sane = typeof s.setup?.seed === "number" && typeof s.setup.shipName === "string" &&
      typeof s.setup.startEt === "number" && Array.isArray(s.entries) &&
      typeof s.reportSeenEt === "number";
    if (!sane) return undefined;
    if (s.version === 3) return s;
    const old = s.version as number;
    return old === 1 || old === 2 ? { ...s, version: 3, rules: old } : undefined;
  } catch {
    return undefined;
  }
}

type Listener = () => void;
const listeners = new Set<Listener>();
let current: { save: SaveGame | undefined; change: Repaired["change"] } | undefined;

function open(): { save: SaveGame | undefined; change: Repaired["change"] } {
  if (current === undefined) {
    const text = [KEY, ...OLD_KEYS].map((k) => storage()?.getItem(k)).find((t) => t);
    const stored = text ? parseSave(text) : undefined;
    current = stored ? repairSave(stored, new Date()) : { save: undefined, change: "none" };
    if (stored && current.save !== stored) write(current.save);
  }
  return current;
}

function write(save: SaveGame | undefined) {
  const s = storage();
  if (save === undefined) {
    for (const k of [KEY, ...OLD_KEYS]) s?.removeItem(k);
  } else {
    s?.setItem(KEY, JSON.stringify(save));
  }
}

/** The save game now. */
export function loadSave(): SaveGame | undefined {
  return open().save;
}

/** What the last update of the game did to the save game. */
export function saveChange(): Repaired["change"] {
  return open().change;
}

export function storeSave(save: SaveGame | undefined): void {
  current = { save, change: "none" };
  write(save);
  for (const l of listeners) l();
}

/** Take over a backup. `false`: not a save game. */
export function importSave(text: string): boolean {
  const s = parseSave(text.trim());
  if (!s) return false;
  storeSave(repairSave(s, new Date()).save);
  return true;
}

const subscribe = (l: Listener) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The save game with write-through to storage. */
export function useSave(): [SaveGame | undefined, (s: SaveGame | undefined) => void] {
  return [useSyncExternalStore(subscribe, loadSave), storeSave];
}

export interface Settings {
  /** Hours of the day in which reminders stay silent. */
  quietFrom: number;
  quietTo: number;
  /** Graphics level the player has chosen; unset = by itself. */
  graphics?: QualityKey;
  /** What it has come down to by itself on this device, and when. (`graphicsHeld` came from a wrong reading of phones that
   *  save power and is no longer looked at.) */
  graphicsLimit?: Held;
  /** What the test of this device has found, see `probe3d/profile.ts`. */
  graphicsProfile?: Profile;
  /** The level that made the browser close the page, until the player chooses again. */
  graphicsFell?: QualityKey;
  /** Every pixel of the screen is drawn; the same with it. */
  fullResolution?: boolean;
  fullFell?: boolean;
  /** Hologram map in flight and fight; unset = small. */
  scope?: "off" | "small" | "large";
  /** The guided first flight has been flown to its end. */
  schooled?: boolean;
  /** How good the attackers in the fight alone are. */
  raiders?: RoomSkill;
  /** The class of ship flown last. */
  ship?: ShipModel;
  /** How the ship is flown and what the screen shows; missing parts have their defaults. */
  helm?: Partial<HelmSetup>;
}

export function loadSettings(): Settings {
  return { quietFrom: 22, quietTo: 7, ...read<Partial<Settings>>(SETTINGS_KEY) };
}

export function storeSettings(s: Settings): void {
  storage()?.setItem(SETTINGS_KEY, JSON.stringify(s));
}

/** A fresh seed for a new game. Randomness at the edge is fine: the seed is stored. */
export function randomSeed(): number {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0];
}
