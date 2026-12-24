// Where the rooms are, their codes and links, and who the player is on this device.
import { storage } from "@/save";

/** Without the letters and digits that look alike. */
const SIGNS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const PLAYER = "spacegame.player.v1";

/** The CI sets the preview server for the previews of the app. */
export const SERVER = process.env.EXPO_PUBLIC_SERVER ?? "wss://spacegame.lichtminuten-gamy.workers.dev";

export const roomUrl = (code: string): string => `${SERVER}/room/${code}`;
export const universeUrl = (code: string): string => `${SERVER}/universe/${code}`;

/** Many enough that nobody finds a room by chance; a universe lasts and gets more. */
export function newCode(signs = 6): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(signs)), (b) => SIGNS[b % SIGNS.length]).join("");
}

/** A code as typed or pasted, also a whole link; undefined if it cannot be one. */
export function readCode(text: string): string | undefined {
  const t = (/[?&]code=([^&#]*)/.exec(text)?.[1] ?? text).toUpperCase().replace(/[\s-]/g, "");
  return /^[A-HJ-NP-Z2-9]{4,8}$/.test(t) ? t : undefined;
}

export const inviteLink = (origin: string, code: string): string => `${origin}/raum?code=${code}`;

export interface Player {
  /** Secret of this device: gets the own ship back after a broken connection. */
  key: string;
  name: string;
}

export function loadPlayer(): Player {
  let known: Partial<Player> = {};
  try {
    known = (JSON.parse(storage()?.getItem(PLAYER) ?? "{}") ?? {}) as Partial<Player>;
  } catch {
    // Unreadable: a new player.
  }
  if (typeof known.key === "string" && known.key.length >= 8) return { key: known.key, name: known.name ?? "" };
  const key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  const player = { key, name: "" };
  storePlayer(player);
  return player;
}

export function storePlayer(p: Player): void {
  try {
    storage()?.setItem(PLAYER, JSON.stringify(p));
  } catch {
    // Storage full or blocked: this player is new next time.
  }
}
