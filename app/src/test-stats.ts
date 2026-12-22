// Usage counters for the fun test (AP-10): kept on the device only, never sent. The player can
// read them and copy them into a message, or not.

import { DecidedBy, type GameView, HappeningKind } from "./core/game";
import { storage } from "./save";

const KEY = "spacegame.stats.v1";
const DAYS = 60;

export interface Stats {
  /** Visits per local day, key YYYY-MM-DD. */
  visits: Record<string, number>;
  reportsRead: number;
}

export function loadStats(): Stats {
  try {
    const s = JSON.parse(storage()?.getItem(KEY) ?? "null") as Stats | null;
    return { visits: s?.visits ?? {}, reportsRead: s?.reportsRead ?? 0 };
  } catch {
    return { visits: {}, reportsRead: 0 };
  }
}

const store = (s: Stats) => storage()?.setItem(KEY, JSON.stringify(s));

export function dayKey(d: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
}

/** Count a visit: the app was opened or came back to the front. */
export function countVisit(now: Date): void {
  const s = loadStats();
  const day = dayKey(now);
  s.visits[day] = (s.visits[day] ?? 0) + 1;
  for (const old of Object.keys(s.visits).sort().slice(0, -DAYS)) delete s.visits[old];
  store(s);
}

export function countReportRead(): void {
  const s = loadStats();
  store({ ...s, reportsRead: s.reportsRead + 1 });
}

/** The test report as text to copy. No names, no save game. */
export function testReport(view: GameView, s: Stats): string {
  const days = Object.entries(s.visits).sort();
  const total = days.reduce((n, [, v]) => n + v, 0);
  const voyages = view.history.filter((h) => h.kind === HappeningKind.Arrived).length;
  const by = (d: DecidedBy) => view.events.filter((e) => e.resolution?.by === d).length;
  return [
    "Testbericht Lichtminuten",
    `Tage gespielt: ${days.length}, Besuche: ${total}`,
    `Reisen beendet: ${voyages}, Berichte gelesen: ${s.reportsRead}`,
    `Entscheidungen: selbst ${by(DecidedBy.Player)}, Standard ${by(DecidedBy.Default)}, ` +
      `Dauerbefehl ${by(DecidedBy.Orders)}`,
    `Besuche je Tag: ${days.map(([d, v]) => `${d.slice(5)}: ${v}`).join(", ")}`,
    ...view.events
      .filter((e) => e.resolution !== undefined)
      .map((e) => `- ${e.title}: ${e.options[e.resolution!.option].label} (${
        ["selbst", "Standard", "Dauerbefehl"][[DecidedBy.Player, DecidedBy.Default, DecidedBy.Orders]
          .indexOf(e.resolution!.by)]
      })`),
  ].join("\n");
}
