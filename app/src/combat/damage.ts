// What is broken and how the crew is, in German words and as places on a sketch of the ship. The core
// only gives facts (sim::condition); this neither counts nor decides anything.
import { type CombatScene, type CombatView, CrewGear, type CrewState, type DamageView } from "@/core/combat";
import type { ShipFacts } from "@/core/sortie";

const bits = (x: number) => Array.from({ length: 32 }, (_, i) => i).filter((i) => (x >>> i) & 1);
const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** Everything that is out, one line each, the worst first. */
export function losses(d: DamageView, crew: CrewState): string[] {
  const lines: string[] = [];
  if (d.breached) lines.push(`Kabine undicht: Luft ${Math.round(100 * d.air)} %`);
  if (crew.out > 0) lines.push(count(crew.out, "Crewmitglied ausgefallen", "Crewmitglieder ausgefallen"));
  if (crew.hurt > 0) lines.push(count(crew.hurt, "Crewmitglied verletzt", "Crewmitglieder verletzt"));
  if (d.engines) lines.push(d.engine <= 0 ? "Haupttriebwerk aus" : `Triebwerk aus: noch ${Math.round(100 * d.engine)} % Schub`);
  if (d.frames < 0.995) lines.push(`Gerippe geschwächt: trägt ${Math.round(100 * d.frames)} % Schub`);
  if (d.leaking) lines.push("Tank leckt");
  if (d.guns) lines.push(count(bits(d.guns).length, "Geschützturm aus", "Geschütztürme aus"));
  if (d.tubes) lines.push(count(bits(d.tubes).length, "Raketenrohr aus", "Raketenrohre aus"));
  if (d.jets) lines.push(`${count(bits(d.jets).length, "Düsenblock", "Düsenblöcke")} aus: dreht mit ${Math.round(100 * d.turning)} %`);
  return lines;
}

export interface Alerts {
  hull?: string;
  tank?: string;
  crew?: string;
}

/** What belongs beside the dial: only what needs a hand now. */
export function alerts(v: CombatView): Alerts {
  const { damage: d, crew } = v;
  return {
    hull: d.breached ? `Luft ${Math.round(100 * d.air)} %` : undefined,
    tank: d.leaking ? "Tank leckt" : undefined,
    crew: crew.faint > 0.25 ? "Crew: Atemnot" : crew.out > 0 ? `Crew: ${crew.out} ausgefallen` : undefined,
  };
}

export const GEARS: [CrewGear, string][] = [[CrewGear.Plain, "Overall"], [CrewGear.Suit, "Anzug"], [CrewGear.Sealed, "Anzug + Helm"]];

/** What the crew is doing about its clothes. */
export function gearLine(v: CombatView, scene: CombatScene): string {
  const { told, dressed, gear } = v.crew;
  const goal = GEARS.findIndex(([g]) => g === told);
  if (Math.abs(dressed - goal) > 0.01) {
    if (dressed < goal ? dressed < 1 : dressed <= 1) {
      const load = Math.hypot(v.thrust.x, v.thrust.y, v.thrust.z) / 9.80665;
      if (load > scene.suitLoadG) return `Unter Schub kommt niemand in den Anzug: erst unter ${scene.suitLoadG.toFixed(1).replace(".", ",")} g geht es weiter.`;
      return dressed < goal ? `Crew zieht Anzüge an: ${Math.round(100 * Math.min(1, dressed))} %` : `Crew zieht Anzüge aus: ${Math.round(100 * (1 - dressed))} %`;
    }
    return dressed < goal ? "Helme werden geschlossen …" : "Helme werden abgenommen …";
  }
  if (gear === CrewGear.Sealed) return "Helme zu: Ein Leck in der Kabine ist jetzt keine Gefahr mehr.";
  if (gear === CrewGear.Suit) return "Bei Druckverlust schließt sich der Helm von selbst.";
  return "Ohne Anzug bleiben bei einem Leck nur Sekunden.";
}

export function stimLine(v: CombatView, scene: CombatScene): string {
  const { stimS, doses } = v.crew;
  const g = v.crew.bearsG.toFixed(1).replace(".", ",");
  if (stimS > 0) return `Wirkt noch ${Math.ceil(stimS)} s: mehr Schub, schnellere Drehung, bis ${g} g auf Dauer.`;
  if (stimS < 0) return `Nachwirkung noch ${Math.ceil(-stimS)} s: Die Crew hält nur ${g} g auf Dauer aus.`;
  if (doses === 0) return "Keine Dosis mehr an Bord.";
  return `Hält jetzt ${g} g auf Dauer aus. Der Cocktail wirkt ${Math.round(scene.stimTimeS)} s, danach ist die Crew eine Minute lang schwächer.`;
}

/** A part of the ship on the sketch: nose up, seen from above; 0 to 1 across the longer side. */
export interface Spot {
  key: string;
  what: "gun" | "tube" | "jet" | "engine";
  x: number;
  y: number;
  out: boolean;
}

export interface Sketch {
  /** Outline from the nose clockwise. */
  hull: [number, number][];
  spots: Spot[];
}

/** The ship from above. What sits right below something else is moved aside a little. */
export function sketch(f: ShipFacts, d: DamageView): Sketch {
  const half = f.lengthM / 2;
  const at = (x: number, z: number): [number, number] => [0.5 + z / f.lengthM, 0.5 - x / f.lengthM];
  const spots: Spot[] = [];
  const add = (what: Spot["what"], all: readonly { x: number; y: number; z: number }[], broken: number) => all.forEach((p, i) => {
    let [x, y] = at(p.x, p.z);
    while (spots.some((s) => Math.hypot(s.x - x, s.y - y) < 0.045)) [x, y] = [x + (p.y < 0 ? 0.03 : -0.03), y + 0.035];
    spots.push({ key: `${what}${i}`, what, x, y, out: ((broken >>> i) & 1) === 1 });
  });
  add("gun", f.guns.map((g) => g.at), d.guns);
  add("tube", f.tubes.map((t) => t.at), d.tubes);
  add("jet", f.jets, d.jets);
  add("engine", f.engines, d.engines);
  // Around everything that sits on it, wider at the shoulders than at the nose.
  const wide = (x: number) => Math.max(...f.jets.concat(f.guns.map((g) => g.at)).filter((p) => Math.abs(p.x - x) < half * 0.42).map((p) => Math.abs(p.z)), 2.4) + 2;
  const steps = [0.98, 0.8, 0.45, 0.1, -0.35, -0.7, -0.94];
  const right = steps.map((k) => at(k * half, k > 0.9 ? 1.6 : wide(k * half)));
  return { hull: [...right, ...right.map(([x, y]): [number, number] => [1 - x, y]).reverse()], spots };
}
