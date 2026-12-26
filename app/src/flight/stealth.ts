// German words for the stealth practice (AP-50, E-061), and what its gauge shows. Who sees what
// from where is decided by the core (sim::stealth).
import { type Hunt, type Hunter, HunterMood, HuntLevel } from "@/core/sortie";

import type { Flight } from "./flight";
import type { HelmSetup } from "./setup";
import { AWAY, BRAKE, LATE } from "./signs";
import { metres } from "./words";

export const LEVELS: [HuntLevel, string][] = [
  [HuntLevel.Calm, "Zwei Jäger"], [HuntLevel.Alert, "Drei Jäger"], [HuntLevel.Alarm, "Vier Jäger"],
];

export const LEVEL_HINT: Record<HuntLevel, string> = {
  [HuntLevel.Calm]: "Sie schießen schlecht. Gut zum Kennenlernen.",
  [HuntLevel.Alert]: "Weniger Lücken, und sie treffen besser.",
  [HuntLevel.Alarm]: "Gute Schützen. Wer hier entdeckt wird, kommt selten durch.",
};

/** What a hunter does, beside its mark. */
export const MOOD_NAME: Record<HunterMood, string> = {
  [HunterMood.Calm]: "Jäger", [HunterMood.Curious]: "Jäger sucht", [HunterMood.Hunting]: "Jäger greift an",
};

export const MOOD_COLOR: Record<HunterMood, string> = {
  [HunterMood.Calm]: "#a9c8ff", [HunterMood.Curious]: BRAKE, [HunterMood.Hunting]: LATE,
};

/** Slower than this one has not left yet, and as fast as this one can coast, m/s. */
const [SLOW, FAST] = [60, 180];
/** Within this share of the distance to a hunter the light is close to giving the ship away. */
const NEAR = 0.8;

const share = (h: Hunter) => h.sightM / h.distanceM;

/** The hunter that decides: whoever is most certain, and then whoever is closest to seeing the ship. */
export function foremost(hunt: Hunt): Hunter | undefined {
  return [...hunt.hunters].sort((a, b) => b.mood - a.mood || Number(b.sees) - Number(a.sees) || share(b) - share(a))[0];
}

/** Somebody attacks the ship. */
export const hunted = (hunt: Hunt): boolean => hunt.hunters.some((h) => h.mood === HunterMood.Hunting);

/** The whole gauge, m. */
export const GAUGE_M = 16_000;

export interface Gauge {
  /** From how far away the ship is seen now, 0 to 1 of the gauge. */
  light: number;
  /** The hunters: inside the light they see the ship. From ahead a plume shows less, so each stands
   *  where it would be if it saw as well as the foremost. */
  hunters: { id: number; at: number; mood: HunterMood; notice: number }[];
  color: string;
}

export function gauge(hunt: Hunt): Gauge {
  const first = foremost(hunt);
  const light = first?.sightM ?? 0;
  const at = (m: number) => Math.min(1, m / GAUGE_M);
  return {
    light: at(light),
    hunters: hunt.hunters.map((h) => ({ id: h.id, at: at(light / share(h)), mood: h.mood, notice: h.notice })),
    color: !first ? AWAY : first.mood === HunterMood.Hunting ? LATE : first.sees || first.mood === HunterMood.Curious ? BRAKE : AWAY,
  };
}

export interface Advice {
  title: string;
  text: string;
  show?: "lever" | "thrust" | "stop";
}

/** What to do now, for whoever has never played this. */
export function advise(f: Flight, hunt: Hunt, setup: HelmSetup): Advice {
  const first = foremost(hunt);
  const speed = f.view.speedMPerS;
  const auto = setup.control === "assist" || setup.control === "cruise";
  // Where the computer works the engine it is dark only as long as nobody asks for anything new.
  const dark = auto ? "Lass Hebel und Nase in Ruhe" : "Hebel auf Aus";
  const light = first && `Man sieht dich aus ${metres(first.sightM)}, der nächste Jäger ist ${metres(first.distanceM)} weg.`;
  if (first?.mood === HunterMood.Hunting) {
    return first.sees ? { title: "Entdeckt!", text: `${dark}, wirf Köder und schieb mit dem linken Stick zur Seite. Auf Lenkwaffen schießen die PDCs von selbst.` }
      : { title: "Sie haben dich verloren", text: "Sie suchen dort, wohin du geflogen bist. Bleib dunkel und ändere sanft den Kurs." };
  }
  if (first?.mood === HunterMood.Curious) {
    return { title: "Ein Jäger wird neugierig", text: `${first.sees ? `${dark}. Er sieht dich noch. ` : ""}Weich mit dem linken Stick sanft zur Seite aus: Er sucht dich auf deinem alten Kurs.` };
  }
  if (hunt.wayM < 0) return { title: "Im Hafen", text: `Langsamer als ${Math.round(hunt.limitMPerS)} m/s, dann bist du in Sicherheit.`, show: "stop" };
  if (hunt.brake) {
    return {
      title: "Zeit zum Bremsen", show: "stop",
      text: `Der Hafen nimmt dich nur unter ${Math.round(hunt.limitMPerS)} m/s. „Stopp“ bremst hart und leuchtet weit. Leiser: Nase gegen die Fahrt drehen, ganz wenig Schub.`,
    };
  }
  if (first?.sees) return { title: "Man sieht dich!", text: `${light} ${dark}, bevor er sich sicher ist.` };
  if (first && f.view.engineMPerS2 > 0.5 && share(first) > NEAR) return { title: "Vorsicht, du leuchtest", text: `${light} Weniger Schub.` };
  if (speed < SLOW) {
    return setup.control === "assist" ? { title: "Losfliegen", show: "thrust", text: "Das Schiff fliegt von selbst mit 130 m/s der Nase nach. Halte auf den Hafen zu und meide die Jäger." }
      : { title: "Losfliegen", show: "lever", text: "Schieb den Hebel ein kleines Stück hoch. Je mehr Schub, desto weiter sieht man dein Triebwerk." };
  }
  if (speed < FAST && f.view.engineMPerS2 > 0.5) return { title: "Noch sieht dich keiner", text: `${light} Bei 200 m/s: ${dark} und treiben lassen.` };
  if (f.view.engineMPerS2 > 0.5) return { title: "Schnell genug", text: `${light} ${dark}: Im All fliegst du ohne Schub weiter.` };
  return { title: "Du treibst im Dunkeln", text: `${light} Halte mit dem linken Stick sanft Abstand.` };
}

/** How it went, at the end. */
export function report(hunt: Hunt): { title: string; text: string } {
  const s = Math.round(hunt.doneS ?? 0);
  const time = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")} Minuten`;
  return hunt.found === 0 ? { title: "Ungesehen im Hafen", text: `Niemand weiß, dass du da bist. Du hast ${time} gebraucht.` }
    : { title: "Im Hafen", text: `Du bist durch, aber sie haben dich ${hunt.found === 1 ? "einmal" : `${hunt.found}-mal`} entdeckt. Du hast ${time} gebraucht.` };
}
