// Keys for walking, and words for what goes on around somebody on foot (E-064).
import type { Flight, Grip } from "./flight";
import { metres, pace } from "./words";

/** Which keys, and how far ahead and to the right each of them goes. */
export const STRIDES = [
  [["KeyW", "ArrowUp"], 1, 0], [["KeyS", "ArrowDown"], -1, 0], [["KeyD", "ArrowRight"], 0, 1], [["KeyA", "ArrowLeft"], 0, -1],
] as const satisfies readonly (readonly [readonly string[], number, number])[];

export const GRIPS: Record<string, Grip | undefined> = {
  ShiftLeft: "sprint", ShiftRight: "sprint", Space: "jump", KeyC: "duck", ControlLeft: "duck", KeyR: "load", KeyF: "fire", KeyV: "aim",
};

/** What the player on foot has to know now: the way over, the fight for a bridge. */
export function boardingNews(session: Pick<Flight, "now">): { text: string; bad?: boolean; share?: number } | undefined {
  const { foot, intruders } = session.now;
  if (foot.outS > 0) return { text: `Kampfunfähig. In ${Math.ceil(foot.outS)} s bist du wieder am Steuer.`, bad: true };
  const { ride } = foot;
  if (ride) {
    if (ride.burnt !== undefined) return { text: "Brennt sich durch die Hülle", share: ride.burnt };
    return { text: `${ride.pod ? "Enterkapsel" : "Enteranzug"} · ${metres(ride.distanceM)} · ${pace(Math.max(0, ride.closingMPerS))}` };
  }
  if (foot.atFoeHelm) return foot.held ? { text: "Die Brücke wird noch verteidigt", bad: true, share: foot.taking } : { text: "Du übernimmst das Schiff", share: foot.taking };
  if (foot.onFoe) return { text: "Bring die Brücke in deine Hand", share: foot.taking > 0 ? foot.taking : undefined };
  if (intruders && foot.atHome) return session.now.losing > 0 ? { text: "Enterer übernehmen die Brücke", bad: true, share: session.now.losing } : { text: "Enterer an Bord", bad: true };
  return undefined;
}
