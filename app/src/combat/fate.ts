// What cost the ship: remembered from the core's events for the card and the last camera ride.
import { type CombatEvent, CombatHappening } from "@/core/combat";

export interface Fate {
  /** The last thing that harmed the ship, if anything did. */
  what?: CombatHappening;
  /** The ship that did it, 0 for none. */
  by: number;
  /** How far away that ship was, m. */
  distanceM?: number;
}

const HARM = [CombatHappening.MissileHit, CombatHappening.RoundHit, CombatHappening.Rammed, CombatHappening.ReactorHit];

export class LastWords {
  /** Set from the loss of the ship until the next one. */
  fate?: Fate;
  private harm?: CombatHappening;

  hear(events: readonly CombatEvent[], me: number, distance: (id: number) => number | undefined): void {
    for (const e of events) {
      if (e.to !== me) continue;
      if (HARM.includes(e.what)) this.harm = e.what;
      if (e.what === CombatHappening.ShipDown) this.fate = { what: this.harm, by: e.by, distanceM: distance(e.by) };
    }
  }

  /** A new ship. */
  clear(): void {
    this.fate = this.harm = undefined;
  }
}

const WITH: Partial<Record<CombatHappening, string>> = {
  [CombatHappening.MissileHit]: "Lenkwaffe", [CombatHappening.RoundHit]: "Geschützfeuer", [CombatHappening.Rammed]: "Zusammenstoß",
  [CombatHappening.ReactorHit]: "Treffer im Reaktor",
};

/** "Lenkwaffe aus 3,2 km"; empty when nothing is known. */
export function weapon(f: Fate | undefined, metres: (m: number) => string): string {
  const what = f?.what !== undefined ? WITH[f.what] : undefined;
  if (what === undefined) return "";
  return f?.distanceM !== undefined && f.what !== CombatHappening.Rammed ? `${what} aus ${metres(f.distanceM)}` : what;
}
