// What to do next, in words. The core gives the advice (sim::pilot::advice), here is the text.
import { FlightAdvice, type FlightInstruments, FlightPointing, FlightStation } from "@/core/pilot";

export const STATION_NAME: Record<FlightStation, string> = {
  [FlightStation.Hochwacht]: "Hochwacht",
  [FlightStation.Depot]: "Kontor",
};

/** The control that the hint is about, to highlight it. */
export type Highlight = "undock" | "back" | "forward" | "engine" | "target" | "brake" | "dock" | "assist" | "slide";

export interface Hint { text: string; light?: Highlight }

export function hint(i: FlightInstruments, pointing: FlightPointing, assist: boolean, target: FlightStation): Hint {
  const name = STATION_NAME[target];
  switch (i.advice) {
    case undefined:
      return { text: "Das Schiff ist verloren." };
    case FlightAdvice.Undock:
      return { text: `Ziel: ${name}, drei Kilometer entfernt. Bereit zum Ablegen.`, light: "undock" };
    case FlightAdvice.BackOut:
      return { text: "Halte „Zurück“, bis wir 200 Meter Abstand haben. Dann ist das Triebwerk frei.", light: "back" };
    case FlightAdvice.Burn:
      return pointing === FlightPointing.Target
        ? { text: "Zeigt die Nase zum Ziel, halte „Triebwerk“, bis hier „Treiben lassen“ steht.", light: "engine" }
        : { text: `Tippe „Ziel“: Der Bordcomputer dreht die Nase zu ${name}.`, light: "target" };
    case FlightAdvice.Coast:
      return assist
        ? { text: "Treiben lassen. Die Flughilfe hält den Kurs, gleich bremsen wir." }
        : { text: "Treiben lassen. Ohne Flughilfe biegt die Umlaufbahn den Kurs: selbst nachsteuern." };
    case FlightAdvice.Brake:
      return pointing === FlightPointing.Brake
        ? { text: "Halte „Triebwerk“. Es zündet, sobald das Schiff gedreht ist.", light: "engine" }
        : { text: "Jetzt „Bremsen“ tippen: Das Schiff dreht das Heck in Flugrichtung.", light: "brake" };
    case FlightAdvice.SlowDown:
      return assist
        ? { text: "Zu schnell. Loslassen, die Flughilfe bremst." }
        : { text: "Zu schnell. Schalte die Flughilfe ein oder bremse mit „Zurück“.", light: "assist" };
    case FlightAdvice.Dock:
      if (pointing !== FlightPointing.Dock) {
        return { text: "Tippe „Andocken“: Das Schiff richtet sich zum Dock aus.", light: "dock" };
      }
      if (!i.angleOk) return { text: "Einen Moment: Das Schiff dreht sich zum Dock." };
      if (i.aheadM < 0) return { text: "Wir sind hinter dem Dock. Halte „Zurück“ und seitlich Abstand.", light: "back" };
      return i.offsetOk || i.aheadM > 12 * Math.hypot(i.rightM, i.upM)
        ? { text: "Halte „Vor“ bis zum Einrasten. Der Punkt bleibt dabei in der Mitte.", light: "forward" }
        : { text: "Schiebe links in Richtung des Punkts, bis er in der Mitte steht.", light: "slide" };
  }
}

/** Metres with as many digits as help while docking. */
export function metres(m: number): string {
  const a = Math.abs(m);
  const digits = a < 20 ? 1 : 0;
  if (a >= 1000) return `${(m / 1000).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
  return `${m.toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits })} m`;
}

export function pace(mPerS: number): string {
  const digits = Math.abs(mPerS) < 10 ? 2 : 1;
  // No "-0,00"
  const v = Math.abs(mPerS) < 0.005 ? 0 : mPerS;
  return `${v.toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits })} m/s`;
}
