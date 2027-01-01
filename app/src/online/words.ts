// German words for the rooms (E-017: the core only gives facts).
import { VESSELS } from "@/combat/words";
import { type CombatEvent, CombatHappening } from "@/core/combat";
import { type RoomEntry, RoomMode, RoomPilot, RoomRefusal, type RoomSetup, RoomSkill, type RoomView } from "@/core/room";

export const MODES: { value: RoomMode; label: string }[] = [
  { value: RoomMode.Everyone, label: "Gegeneinander" }, { value: RoomMode.Together, label: "Zusammen gegen Wellen" },
];
export const SKILLS: { value: RoomSkill; label: string }[] = [
  { value: RoomSkill.Easy, label: "Leicht" }, { value: RoomSkill.Medium, label: "Mittel" }, { value: RoomSkill.Hard, label: "Schwer" },
];

/** Call signs of the computer opponents; more than there can be at once. */
const BIRDS = [
  "Kiebitz", "Dohle", "Elster", "Bussard", "Milan", "Häher", "Kranich", "Sperber", "Drossel", "Reiher", "Würger", "Kauz", "Rabe",
];

export const botName = (id: number): string => BIRDS[id % BIRDS.length];

export function setupText(s: RoomSetup): string {
  const skill = SKILLS.find((x) => x.value === s.skill)!.label.toLowerCase();
  if (s.mode === RoomMode.Together) return `Alle zusammen gegen Wellen, ${skill}`;
  return s.bots === 0 ? "Jeder gegen jeden" : `Jeder gegen jeden, dazu ${s.bots} Computergegner, ${skill}`;
}

export const REFUSED: Record<RoomRefusal, [title: string, text: string]> = {
  [RoomRefusal.Version]: ["Neue Fassung", "Deine App und der Server haben verschiedene Fassungen. Lade die Seite neu, dann passt es wieder."],
  [RoomRefusal.Full]: ["Der Raum ist voll", "Alle acht Plätze sind besetzt."],
  [RoomRefusal.Elsewhere]: ["Du fliegst schon woanders", "Dieser Browser ist in einem anderen Fenster im Raum. Hol dir das Schiff hierher, oder öffne für einen zweiten Spieler ein privates Fenster."],
  [RoomRefusal.Unknown]: ["Diesen Raum gibt es nicht", "Vielleicht ein Tippfehler im Code?"],
};

/** The same for the universe, where it means something else. */
export const TURNED_AWAY: Record<RoomRefusal, [title: string, text: string]> = {
  ...REFUSED,
  [RoomRefusal.Full]: ["Gerade ist kein Platz frei", "Acht Spieler können zugleich fliegen, hundert Schiffe gehören höchstens zu einem Universum. Deinem Schiff passiert solange nichts."],
  [RoomRefusal.Elsewhere]: ["Du bist schon an Bord", "Dein Schiff wird in einem anderen Fenster oder auf einem anderen Gerät geflogen. Hol es dir hierher, oder lass es dort weiterfliegen."],
  [RoomRefusal.Unknown]: ["Dieses Universum gibt es nicht", "Unter diesem Code ist keins zu finden. Vielleicht ein Tippfehler?"],
};

/** Who joined, left or lost the connection between two moments. */
export function changes(before: readonly RoomEntry[], after: readonly RoomEntry[], me: number | undefined): string | undefined {
  for (const e of after) {
    if (e.id === me || e.pilot === RoomPilot.Bot) continue;
    const old = before.find((x) => x.id === e.id);
    if (old === undefined) return `${e.name} ist da`;
    if (old.pilot !== e.pilot) return e.pilot === RoomPilot.Away ? `${e.name}: Verbindung weg` : `${e.name} ist zurück`;
  }
  const gone = before.find((x) => x.id !== me && x.pilot !== RoomPilot.Bot && !after.some((e) => e.id === x.id));
  return gone && `${gone.name} ist gegangen`;
}

/** Who shot down whom; `undefined` when nobody was. */
export function shotDown(events: readonly CombatEvent[], me: number | undefined, nameOf: (id: number) => string):
  { text: string; bad: boolean } | undefined {
  const downs = events.filter((e) => e.what === CombatHappening.ShipDown);
  const e = downs.find((x) => x.to === me) ?? downs.find((x) => x.by === me) ?? downs[0];
  if (e === undefined) return undefined;
  const [victim, by] = [e.to >= VESSELS ? "Ziviles Schiff" : nameOf(e.to), nameOf(e.by)];
  if (e.to === me) return { text: by === "" ? "Schiff verloren" : `${by} hat dich abgeschossen`, bad: true };
  if (e.by === me) return { text: `${victim} abgeschossen!`, bad: false };
  return { text: by === "" ? `${victim} ist verloren` : `${by} hat ${victim} abgeschossen`, bad: false };
}

/** How the waves stand. */
export function waveLine(wave: number, pauseS: number, raid = false): string {
  if (raid) return pauseS > 0 ? "Beute in Sicht" : `Beute ${wave}`;
  // The core holds the last moment before a wave until somebody can be attacked.
  if (pauseS > 0 && pauseS < 0.1) return `Welle ${wave + 1} wartet, bis du weiter draußen bist`;
  if (pauseS <= 0) return `Welle ${wave}`;
  return `Welle ${wave + 1} in ${Math.ceil(pauseS)} s`;
}

/** A wave begins, with so many ships. */
export const waveNews = (wave: number, ships: number): string =>
  `Welle ${wave}: ${ships === 0 ? "Drohnen" : ships === 1 ? "ein Kriegsschiff" : `${ships} Kriegsschiffe`}`;

/** One line under the speed: how it stands. */
export function standing(r: RoomView): string {
  if (r.setup.mode === RoomMode.Together) return waveLine(r.wave, r.pauseS);
  const me = r.entries.find((e) => e.id === r.me);
  return `${me?.ships ?? 0} : ${me?.lost ?? 0}`;
}
