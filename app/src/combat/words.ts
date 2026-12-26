// German words for what happens in a fight. The core only gives facts (E-017).
import { type CombatEvent, CombatHappening, CombatOutcome, type CombatView } from "@/core/combat";

/** What to say when it happened to the own ship, when the own ship did it, and otherwise. */
type Line = [what: CombatHappening, ours?: string, byUs?: string, others?: string];

const LINES: Line[] = [
  [CombatHappening.MissileHit, "Treffer!", "Getroffen!"],
  [CombatHappening.Rammed, "Zusammenstoß!"],
  [CombatHappening.ShipDown, "Schiff verloren", "Schiff abgeschossen", "Schiff abgeschossen"],
  [CombatHappening.ReactorHit, "Reaktortreffer!", "Reaktor getroffen!"],
  [CombatHappening.CrewOut, "Niemand mehr handlungsfähig", "Gegnerische Crew ausgefallen"],
  [CombatHappening.Breach, "Druckverlust!", "Kabine durchschlagen"],
  [CombatHappening.CrewHit, "Crewmitglied getroffen"],
  [CombatHappening.EngineOut, "Haupttriebwerk ausgefallen", "Triebwerk des Gegners aus"],
  [CombatHappening.MissilesLaunched, "Lenkwaffen im Anflug"],
  [CombatHappening.TankHit, "Tank leckt", "Tank des Gegners leckt"],
  [CombatHappening.GunOut, "Geschützturm ausgefallen", "Geschütz des Gegners aus"],
  [CombatHappening.TubeOut, "Raketenrohr ausgefallen"],
  [CombatHappening.JetOut, "Schubdüse ausgefallen"],
  [CombatHappening.DronesComing, "Kampfdrohnen", undefined, "Kampfdrohnen"],
  [CombatHappening.DroneDown, undefined, "Drohne zerstört"],
  [CombatHappening.MissileDown, "Lenkwaffe abgeschossen"],
  [CombatHappening.Found, "Rakete hat uns wieder", undefined],
  [CombatHappening.Fooled, "Rakete folgt dem Köder", "Rakete folgt einem Köder"],
  [CombatHappening.Decoyed, "Auf den Köder hereingefallen"],
  [CombatHappening.Dodged, "Ausgewichen", "Rakete vorbei"],
];
const BAD = [
  CombatHappening.MissileHit, CombatHappening.Rammed, CombatHappening.ShipDown, CombatHappening.MissilesLaunched,
  CombatHappening.ReactorHit, CombatHappening.CrewOut, CombatHappening.Breach, CombatHappening.CrewHit, CombatHappening.EngineOut,
  CombatHappening.TankHit, CombatHappening.GunOut, CombatHappening.TubeOut, CombatHappening.JetOut, CombatHappening.Found,
];

/** The most important of these happenings in words for the ship `me`, if any is worth it. */
export function headline(events: readonly CombatEvent[], me: number): { text: string; bad: boolean } | undefined {
  for (const [what, ours, byUs, others] of LINES) {
    for (const e of events) {
      if (e.what !== what) continue;
      const text = e.to === me ? ours : e.by === me ? byUs : others;
      if (text !== undefined) return { text, bad: e.to === me && BAD.includes(what) };
    }
  }
  return undefined;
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
