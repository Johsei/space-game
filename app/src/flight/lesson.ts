// German words for the guided first flight. What is to be done, and when it is done, is up to
// the core (sim::school).
import { type Lesson, LessonStep } from "@/core/sortie";

import type { Flight } from "./flight";
import type { HelmSetup } from "./setup";

/** Which control the words are about. */
export type Shown = "steer" | "lever" | "thrust" | "halt" | "fire" | "berth";

export interface Coach {
  /** Step, counted from 1. */
  n: number;
  title: string;
  text: string;
  show?: Shown;
  /** The ship's own pilot may do the rest. */
  autopilot?: boolean;
}

/** Steps with something to do. */
export const LESSONS = 6;

/** Slower than this nobody is told to brake, m/s; when the pilot can take over decides the core. */
const SLOW = 30;

/** What to tell the pupil now. `keys`: there is a keyboard rather than thumbs. */
export function coach(f: Flight, { step, fastMPerS }: Lesson, setup: HelmSetup, keys: boolean): Coach | undefined {
  const lever = setup.control !== "assist";
  const key = (k: string) => (keys ? ` (${k})` : "");
  const fast = `${fastMPerS} m/s`;
  const { now, view } = f;
  switch (step) {
    case LessonStep.Undock:
      return { n: 1, title: "Ablegen", text: "Das Schiff schiebt sich von selbst aus dem Dock. Einen Moment …" };
    case LessonStep.Turn:
      return {
        n: 2, title: "Lenken", show: "steer",
        text: `Dreh die Nase mit dem rechten Stick${key("Pfeiltasten")} auf den gelben Kreis. Ist er nicht im Bild, zeigt ein Pfeil hin.`,
      };
    case LessonStep.Thrust:
      return {
        n: 3, title: "Schub", ...(lever ? {
          show: "lever" as const, text: `Schieb den Hebel links hoch${key("W")}, bis du ${fast} schnell bist. Oben links steht dein Tempo.`,
        } : { show: "thrust" as const, text: `Schieb den linken Stick nach oben${key("W")}, bis du ${fast} schnell bist. Oben links steht dein Tempo.` }),
      };
    case LessonStep.Halt:
      return {
        n: 4, title: "Anhalten", ...(lever ? {
          show: "halt" as const, text: `Im All bremst nichts von selbst. Halte „Halt“${key("X")} gedrückt, bis das Schiff steht.`,
        } : { show: "thrust" as const, text: `Im All bremst nichts von selbst. Zieh den linken Stick nach unten${key("S")}, bis das Schiff nur noch kriecht.` }),
      };
    case LessonStep.Shoot:
      if (view.own.length > 0) return { n: 5, title: "Übungsdrohne", text: "Lenkwaffe unterwegs. Sie findet ihr Ziel allein." };
      if (now.targets.length === 0) return { n: 5, title: "Übungsdrohne", show: "steer", text: "Dreh die Nase zur Drohne, sie ist rechts von dir. Sie schießt nicht zurück." };
      return { n: 5, title: "Übungsdrohne", show: "fire", text: `Sie ist vor dem Bug: Drück „Rakete“${key("V")}. Bei mehreren Gegnern tippst du vorher an, wen du meinst.` };
    case LessonStep.Dock:
      if (f.orders.autopilot) return { n: 6, title: "Andocken", text: "Der Autopilot bringt dich ins Dock. Ein Finger auf die Steuerung, und du fliegst wieder selbst." };
      if (now.berthing) return { n: 6, title: "Andocken", text: "Die Andockhilfe hält das Schiff gerade. Schieben musst du.", autopilot: true };
      if (!now.canAutopilot && view.speedMPerS > SLOW) return {
        n: 6, title: "Andocken", show: lever ? "halt" : "thrust",
        text: `Du bist zu schnell zum Andocken. ${lever ? `Halte „Halt“${key("X")}` : `Zieh den linken Stick nach unten${key("S")}`}, dann kann der Autopilot übernehmen.`,
      };
      return {
        n: 6, title: "Andocken", autopilot: true, ...(now.canBerth
          ? { show: "berth" as const, text: `Drück „Andockhilfe“${key("B")} und dock selbst an, oder überlass es dem Autopiloten.` }
          : { text: "Flieg zurück nach Hochwacht und halte davor an, oder überlass es dem Autopiloten." }),
      };
    default:
      return undefined;
  }
}
