// German words for what happens in a fight. The core only gives facts (E-017).
import { type CombatEvent, CombatHappening, CombatOutcome, type CombatView } from "@/core/combat";

const LINES: [CombatHappening, string, boolean][] = [
  [CombatHappening.MissileHit, "Treffer!", true],
  [CombatHappening.Rammed, "Zusammenstoß!", true],
  [CombatHappening.ShipDown, "Schiff abgeschossen", false],
  [CombatHappening.MissilesLaunched, "Lenkwaffen im Anflug", true],
  [CombatHappening.DronesComing, "Kampfdrohnen", true],
  [CombatHappening.DroneDown, "Drohne zerstört", false],
  [CombatHappening.MissileDown, "Lenkwaffe abgeschossen", false],
  [CombatHappening.Decoyed, "Auf den Köder hereingefallen", false],
  [CombatHappening.Dodged, "Ausgewichen", false],
];

/** The most important of these happenings in words, if any is worth it. */
export function headline(events: readonly CombatEvent[]): { text: string; bad: boolean } | undefined {
  const found = LINES.find(([what]) => events.some((e) => e.what === what));
  return found && { text: found[1], bad: found[2] };
}

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

export function verdict(v: CombatView): string {
  const parts = [
    `${count(v.missilesDown, "Lenkwaffe", "Lenkwaffen")} abgeschossen`,
    `${v.missilesDodged} ausgewichen oder getäuscht`,
    `${count(v.missilesHit, "Treffer", "Treffer")} kassiert`,
    `${count(v.dronesDown, "Drohne", "Drohnen")} zerstört`,
  ];
  const state = v.outcome === CombatOutcome.Survived ? `Hülle noch ${Math.round(v.hull * 100)} %.` : `Nach ${Math.round(v.timeS)} s.`;
  return `${state} ${parts.join(", ")}.`;
}
