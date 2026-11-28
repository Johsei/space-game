// German wording for the core's reasons (E-017: the core delivers kind and numbers).
import { type Infeasibility, InfeasibleKind, type PlanResult } from "./core";
import { gForce } from "./format";

export function infeasibleText(i: Infeasibility): string {
  if (i.kind === InfeasibleKind.ArrivalTooEarly) {
    return (
      `Ankunft zu früh: Diese Reise braucht mindestens ${gForce(i.neededMPerS2!)}, ` +
      `erlaubt sind ${gForce(i.limitMPerS2!)}.`
    );
  }
  return "Strecke, Dauer und Beschleunigung müssen größer als null sein.";
}

export function planErrorText(error: Extract<PlanResult, { ok: false }>["error"]): string {
  switch (error) {
    case "same-body":
      return "Start und Ziel sind derselbe Körper.";
    case "arrival-not-after-departure":
      return "Die Ankunft liegt in der Vergangenheit. Wähle einen späteren Zeitpunkt.";
    case "out-of-range":
      return "Für diesen Zeitpunkt hat der Bordcomputer keine Bahndaten (gültig 1800–2050).";
  }
}
