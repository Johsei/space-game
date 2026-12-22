// German words for the fight over long distances. The core only gives facts (E-017).
import { TacticsHappening, TacticsKind, TacticsOutcome, TacticsPower, type TacticsView } from "@/core/tactics";
import { distance } from "@/format";

/** What happened, and whether it is bad. */
export const LINES: Record<TacticsHappening, [string, boolean]> = {
  [TacticsHappening.NewContact]: ["Neuer Kontakt", false],
  [TacticsHappening.Raider]: ["Angreifer erkannt", true],
  [TacticsHappening.Harmless]: ["Kontakt ist ein Frachter", false],
  [TacticsHappening.Seen]: ["Sie sehen dich", true],
  [TacticsHappening.Hidden]: ["Sie haben dich verloren", false],
  [TacticsHappening.Pinged]: ["Fremdes Radar hat dich erfasst", true],
  [TacticsHappening.Launch]: ["Lenkwaffen gestartet", true],
  [TacticsHappening.Locked]: ["Eine Lenkwaffe hat dich gefunden", true],
  [TacticsHappening.Missed]: ["Lenkwaffe vorbei", false],
  [TacticsHappening.Fooled]: ["Sie folgen dem Köder", false],
  [TacticsHappening.Through]: ["Lenkwaffen sind durch", true],
  [TacticsHappening.Hit]: ["Treffer: Angreifer gibt auf", false],
  [TacticsHappening.OwnMissed]: ["Eigene Lenkwaffe verfehlt", false],
  [TacticsHappening.Exhausted]: ["Die Crew braucht eine Pause", true],
  [TacticsHappening.Dry]: ["Tanks leer", true],
};

/** What can be done about it; shown while the clock stands. */
export const ADVICE: Partial<Record<TacticsHappening, string>> = {
  [TacticsHappening.Raider]: "Du kannst jetzt auf ihn feuern. Oder du gehst ihm aus dem Weg.",
  [TacticsHappening.Launch]:
    "Sie fliegen dorthin, wo der Gegner dich vermutet. Wirf einen Köder ab, geh auf „Dunkel“ und lass sie vorbei.",
  [TacticsHappening.Pinged]: "Jetzt kennen sie deinen Ort genau. Ändere kurz den Kurs, dann geh wieder auf „Dunkel“.",
};

export const KIND: Record<TacticsKind, string> = {
  [TacticsKind.Unknown]: "Unbekannt",
  [TacticsKind.Harmless]: "Frachter",
  [TacticsKind.Hostile]: "Angreifer",
  [TacticsKind.Beaten]: "Gibt auf",
};

export const clock = (s: number) => {
  const m = Math.max(0, Math.floor(s / 60));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
};

/** What the raiders know, in one sentence. */
export function secrecy(v: TacticsView): { text: string; tone: "good" | "warn" | "bad" } {
  if (v.fooled) return { text: "Sie jagen deinen Köder", tone: "good" };
  if (!v.plot) return { text: "Niemand weiß, wo du bist", tone: "good" };
  if (v.plot.seen) {
    return { text: v.orders.power === TacticsPower.Off && !v.orders.radar ? "Sie sehen dich" : "Dein Licht verrät dich", tone: "bad" };
  }
  return { text: `Sie vermuten dich auf ${distance(v.plot.sigmaM)} genau`, tone: "warn" };
}

export function result(v: TacticsView): { title: string; text: string } {
  const hull = `Hülle ${Math.round(v.hull * 100)} %`;
  switch (v.outcome) {
    case TacticsOutcome.Reached:
      return { title: "In Sicherheit", text: `Du bist beim Wachschiff, nach ${clock(v.timeS)} Stunden. ${hull}, Reaktionsmasse ${Math.round(v.fuel * 100)} %.` };
    case TacticsOutcome.Lost:
      return { title: "Schiff verloren", text: "Zu viele Lenkwaffen sind durchgekommen. Zum Glück nur eine Übung." };
    case TacticsOutcome.TooLate:
      return { title: "Zu spät", text: "Das Wachschiff musste weiter. Wer sich nur versteckt, kommt nicht an." };
    default:
      return { title: "", text: "" };
  }
}
