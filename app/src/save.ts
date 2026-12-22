// Save game storage (AP-12c): the log as JSON in the browser's localStorage. The state is
// never stored, the core rebuilds it from the log (Konzept 8.7). Native storage comes with
// the native app (AP-07b); until then other platforms keep the game in memory only.

import { useCallback, useState } from "react";

import type { SaveGame } from "./core/game";

const KEY = "spacegame.save.v1";

function storage(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage;
  } catch {
    return undefined; // e.g. blocked in private mode
  }
}

export function loadSave(): SaveGame | undefined {
  const text = storage()?.getItem(KEY);
  if (!text) return undefined;
  try {
    const save = JSON.parse(text) as SaveGame;
    return save.version === 1 ? save : undefined;
  } catch {
    return undefined;
  }
}

export function storeSave(save: SaveGame | undefined): void {
  const s = storage();
  if (s === undefined) return;
  if (save === undefined) s.removeItem(KEY);
  else s.setItem(KEY, JSON.stringify(save));
}

/** The save game with write-through to storage. */
export function useSave(): [SaveGame | undefined, (s: SaveGame | undefined) => void] {
  const [save, setSave] = useState<SaveGame | undefined>(() => loadSave());
  const update = useCallback((s: SaveGame | undefined) => {
    storeSave(s);
    setSave(s);
  }, []);
  return [save, update];
}

/** A fresh seed for a new game. Randomness at the edge is fine: the seed is stored. */
export function randomSeed(): number {
  const a = new Uint32Array(1);
  globalThis.crypto.getRandomValues(a);
  return a[0];
}
