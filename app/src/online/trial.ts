// The board of the docking task (E-046): asks how it stands and hands in flights. The server
// flies every flight again, so nothing here has to be trusted.
import { roomScene } from "@/core/room";

import { type Player, SERVER } from "./link";

export interface Board {
  count: number;
  entries: { name: string; steps: number; me: boolean }[];
  own?: { steps: number; place: number };
}

/** The day of the task, the same for everybody on Earth: it changes at midnight UTC. */
export const today = (): number => Math.floor(Date.now() / 86_400_000);

export const NO_BOARD = "Die Bestenliste ist gerade nicht erreichbar.";
const WHY: Record<string, string> = {
  version: "Es gibt eine neue Fassung des Spiels. Lade die Seite neu, dann zählen deine Flüge wieder.",
  over: "Diese Aufgabe ist vorbei. Es gibt eine neue.",
  again: "Das ging zu schnell hintereinander. Versuch es in ein paar Sekunden noch einmal.",
  wrong: "Der Server ist beim Nachrechnen nicht am Dock angekommen. Der Flug zählt nicht.",
  full: "Die Bestenliste ist voll.",
};

const base64 = (b: ArrayBuffer): string => {
  let s = "";
  for (const x of new Uint8Array(b)) s += String.fromCharCode(x);
  return btoa(s);
};

/** How it stands, after handing in `tape` if there is one. Fails with words to show. */
export async function board(day: number, player: Player, tape?: ArrayBuffer): Promise<Board> {
  let body: Board & { error?: string };
  try {
    const r = await fetch(`${SERVER.replace(/^ws/, "http")}/trial/${day}`, {
      method: "POST",
      body: JSON.stringify({ key: player.key, name: player.name, version: roomScene().version, tape: tape ? base64(tape) : "" }),
      signal: AbortSignal.timeout(15_000),
    });
    body = await r.json() as typeof body;
  } catch {
    throw new Error(NO_BOARD);
  }
  if (body.error !== undefined) throw new Error(WHY[body.error] ?? NO_BOARD);
  return body;
}
