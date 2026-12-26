// What a test flight has found, as words for the player and as numbers for whoever works on the speed. The numbers
// carry nothing that tells who it was: kind of device and browser, no name, no address (docs/LEISTUNG.md).
import { chip } from "@/probe3d/chip";
import { SERVER } from "@/online/link";
import type { Gauge } from "@/probe3d/gauge";
import type { Hitch } from "@/probe3d/hitches";
import type { Profile } from "@/probe3d/profile";
import type { FrameStats, QualityKey } from "@/probe3d/quality";

import type { Costs } from "./bench";

export interface Measured extends Costs {
  scene: string;
  /** In real life, with the screen setting the pace. */
  pace?: Pick<FrameStats, "fps" | "low">;
  /** The longest waits for a picture meanwhile: when, how long, and how much of it were scripts, s and ms. */
  worst?: FrameStats["worst"];
  /** What the same work took right after it, ms: tells a slower game from a slower phone. */
  gauge?: Gauge;
  draws: number;
  corners: number;
  /** Pictures left out meanwhile because the graphics chip was behind. */
  skipped?: number;
}

/** Pictures that came much too late in real flights since the page was opened. */
export interface Stutter { minutes: number; pictures: number; list: readonly Hitch[] }

export interface Report {
  v: 1;
  build: string;
  device: Device;
  level: QualityKey;
  width: number;
  height: number;
  /** Pictures a second the browser allows, with nothing to draw. */
  hz?: number;
  scenes: Measured[];
  /** What the test of this device has chosen, if the player has not. */
  profile?: Profile;
  stutter?: Stutter;
  /** Minutes on end: seconds since the beginning, ms for a picture then, pictures a second just before. */
  heat?: { s: number; ms: number; fps: number }[];
}

export interface Device { os: string; version: string; browser: string; gpu: string; /** What the pictures were really drawn with. */ backend: string; /** So often the graphics chip gave up on this page. */ losses: number; /** What the browser said to the last one, and when it came, see `chip`. */ why?: string[]; lost?: typeof chip.lost; screen: string; ratio: number }

const PARTS: Record<string, string> = {
  scene: "Alles in der Szene", room: "Raum", shadows: "Schatten der Sonne", contact: "Kontaktschatten", glow: "Leuchten",
  edges: "Kantenglättung", enlarge: "Scharf hochrechnen", people: "Menschen", displays: "Bordanzeigen", earth: "Erde und Himmel", stations: "Stationen", pixels: "Hälfte der Bildpunkte",
};
export const partName = (key: string): string => PARTS[key] ?? key;

const short = (s: string) => s.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "unknown";

/** A sentence of the browser in pieces the server takes. */
export const pieces = (s: string): string[] => (s.match(/.{1,24}/g) ?? []).slice(0, 6).map(short);

/** From what a browser says about itself, only the kind of system and browser. */
export function systemOf(agent: string, touch: boolean): Pick<Device, "os" | "version" | "browser"> {
  const os = /iPhone|iPad/.test(agent) || (/Macintosh/.test(agent) && touch) ? "iOS" : /Android/.test(agent) ? "Android"
    : /Mac/.test(agent) ? "macOS" : /Windows/.test(agent) ? "Windows" : /Linux/.test(agent) ? "Linux" : "unknown";
  // Safari stopped telling the true version of iOS, but its own goes with it.
  const version = (os === "iOS" ? /Version\/(\d+(\.\d+)?)/ : os === "Android" ? /Android (\d+)/ : /$^/).exec(agent)?.[1] ?? "unknown";
  const browser = /(Edg|SamsungBrowser|CriOS|FxiOS|Firefox|Chrome)\w*\/(\d+)/.exec(agent);
  return { os, version, browser: browser ? `${browser[1]}-${browser[2]}` : /Safari/.test(agent) ? "Safari" : "unknown" };
}

/** `backend`: as the renderer names it. A phone may know WebGPU and refuse it for a while, after its graphics have crashed. */
export async function device(backend: string): Promise<Device> {
  const adapter = await navigator.gpu?.requestAdapter().catch(() => null);
  const { vendor = "", architecture = "" } = adapter?.info ?? {};
  return {
    ...systemOf(navigator.userAgent, navigator.maxTouchPoints > 1),
    gpu: adapter ? short(`${vendor}-${architecture}`) : navigator.gpu ? "refused" : "none", backend: short(backend), losses: chip.losses,
    ...(chip.losses > 0 && { why: pieces(chip.why), lost: chip.lost }),
    screen: `${screen.width}x${screen.height}`, ratio: devicePixelRatio,
  };
}

/** Two digits after the point are more than a phone can tell. */
export const rounded = (r: Report): Report =>
  JSON.parse(JSON.stringify(r, (_, x: unknown) => (typeof x === "number" ? Math.round(x * 100) / 100 : x))) as Report;

const WHY: Record<string, string> = {
  again: "Gerade kam schon etwas an. Versuch es in ein paar Sekunden noch einmal.",
  full: "Heute ist genug angekommen, danke. Kopiere es stattdessen.",
};

/** Fails with words to show. */
export async function send(r: Report): Promise<void> {
  let body: { error?: string };
  try {
    const answer = await fetch(`${SERVER.replace(/^ws/, "http")}/lab`, { method: "POST", body: JSON.stringify(rounded(r)), signal: AbortSignal.timeout(15_000) });
    body = await answer.json() as typeof body;
  } catch {
    throw new Error("Der Server ist nicht erreichbar.");
  }
  if (body.error !== undefined) throw new Error(WHY[body.error] ?? `Der Server hat es nicht angenommen (${body.error}).`);
}
