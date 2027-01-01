// German words for what happens in a fight. The core only gives facts (E-017).
import { type CombatEvent, CombatHappening } from "@/core/combat";

/** What to say when it happened to the own ship, when the own ship did it, and otherwise. */
type Line = [what: CombatHappening, ours?: string, byUs?: string, others?: string];

const LINES: Line[] = [
  [CombatHappening.MissileHit, "Treffer!", "Getroffen!"],
  [CombatHappening.Rammed, "Zusammenstoß!"],
  [CombatHappening.ShipDown, "Schiff verloren", "Schiff abgeschossen", "Schiff abgeschossen"],
  [CombatHappening.Taken, "Das Schiff ist gekapert worden", "Schiff gekapert!", "Ein Schiff ist gekapert"],
  [CombatHappening.BrokenIn, "Enterer an Bord!", "Durch die Hülle!"],
  [CombatHappening.Latched, "Enterer an der Hülle!", "Angelegt, der Schneidring brennt"],
  [CombatHappening.TurnedBack, "Entern abgebrochen"],
  [CombatHappening.Boarding, "Enterer im Anflug!", "Entern läuft"],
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
  CombatHappening.Taken, CombatHappening.BrokenIn, CombatHappening.Latched, CombatHappening.Boarding,
  CombatHappening.TankHit, CombatHappening.GunOut, CombatHappening.TubeOut, CombatHappening.JetOut, CombatHappening.Found,
];

/** Numbers from here on are stations, from the second one on civil vessels (sim::scenery). */
const STATIONS = 0xe0000000;
export const VESSELS = 0xf0000000;

/** The most important of these happenings in words for the ship `me`, if any is worth it. */
export function headline(events: readonly CombatEvent[], me: number): { text: string; bad: boolean } | undefined {
  for (const [what, ours, byUs, others] of LINES) {
    for (const e of events) {
      if (e.what !== what) continue;
      if (e.to >= STATIONS) continue;
      const text = e.to === me ? ours : e.by === me ? byUs : others;
      if (text !== undefined) return { text, bad: e.to === me && BAD.includes(what) };
    }
  }
  // Somebody who has nothing to do with it
  const hit = events.find((e) => e.by === me && e.to >= STATIONS);
  const gone = events.some((e) => e.what === CombatHappening.ShipDown && e.by === me && e.to >= VESSELS);
  if (gone) return { text: "Ziviles Schiff zerstört", bad: true };
  return hit && { text: hit.to >= VESSELS ? "Ziviles Schiff getroffen!" : "Station getroffen!", bad: true };
}
