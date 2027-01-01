// Money and jobs in words (E-077). Names of the bank and the clients are provisional (Konzept §2).
import type { SortieStation } from "@/core/sortie";
import { type AccountEntry, type BusinessView, JobHindrance, type JobView, PaidFor_Tags, type TaskView, TradeBank, TradeClient, TradeGood, type TradeLoad, TradeWare } from "@/core/trade";
import { credits, duration } from "@/format";

import { STATION_NAME } from "./words";

export const BANK_NAME: Record<TradeBank, string> = { [TradeBank.Perigee]: "Perigäum-Bank" };
export const CLIENT_NAME: Record<TradeClient, string> = {
  [TradeClient.Charter]: "Charta", [TradeClient.League]: "Hanse der Freihäfen", [TradeClient.Yards]: "Werften und Konsortien",
};
const GOOD_NAME: Record<TradeGood, string> = {
  [TradeGood.Food]: "Lebensmittel", [TradeGood.Water]: "Wasser", [TradeGood.Medicine]: "Medikamente", [TradeGood.Mail]: "Post",
  [TradeGood.Metal]: "Altmetall", [TradeGood.Instruments]: "Messgeräte", [TradeGood.Parts]: "Ersatzteile", [TradeGood.Machines]: "Maschinen",
  [TradeGood.Plates]: "Rumpfplatten", [TradeGood.Glass]: "Mondglas",
};
/** Name, what it is called on a bill, and its symbol. */
export const WARE: Record<TradeWare, { name: string; bill: string; icon: "tank" | "hull" | "missile" | "decoy" }> = {
  [TradeWare.Fuel]: { name: "Tank", bill: "Treibstoff", icon: "tank" },
  [TradeWare.Repairs]: { name: "Hülle", bill: "Reparatur", icon: "hull" },
  [TradeWare.Missiles]: { name: "Lenkwaffen", bill: "Lenkwaffen", icon: "missile" },
  [TradeWare.Decoys]: { name: "Köder", bill: "Köder", icon: "decoy" },
};

/** What is on board: "12 t Wasser", "3 Passagiere". */
export const loadWords = ({ good, tonnes, people }: TradeLoad): string =>
  good !== undefined ? `${tonnes} t ${GOOD_NAME[good]}` : people === 1 ? "1 Passagier" : people > 1 ? `${people} Passagiere` : "";

/** A job as a heading. */
export const jobTitle = (j: JobView): string =>
  j.inspect !== undefined ? `${STATION_NAME[j.inspect]} besichtigen` : `${loadWords(j.load)} nach ${STATION_NAME[j.to]}`;

/** What is to be done, where the heading does not say it. */
export const jobText = (j: JobView): string | undefined =>
  j.inspect === undefined ? undefined : `Langsam und nah vorbeifliegen (300 m, höchstens 20 m/s), dann zurück nach ${STATION_NAME[j.to]}.`;

/** What comes next. */
export const taskNext = (t: TaskView): string =>
  t.pass ? `An ${STATION_NAME[t.next]} vorbeifliegen, unter 300 m und 20 m/s` : `An ${STATION_NAME[t.next]} anlegen`;

/** Time for the whole pay. Nobody is punished for being away: late is half, and that is all. */
export const taskTime = (t: TaskView): string => (t.leftS > 0 ? `noch ${duration(t.leftS)}` : "zu spät: halber Lohn");

export const JOB_HINDRANCE: Record<JobHindrance, string> = {
  [JobHindrance.Gone]: "Vergeben", [JobHindrance.Elsewhere]: "Nur vor Ort", [JobHindrance.Taken]: "Angenommen",
  [JobHindrance.Full]: "Kein Platz an Bord", [JobHindrance.Busy]: "Zu viele Aufträge",
};

/** A line of the account: what for, and where. */
export function entryWords({ reason }: AccountEntry): [title: string, place?: string] {
  if (reason.tag === PaidFor_Tags.Opening) return ["Startguthaben"];
  if (reason.tag === PaidFor_Tags.Bought) return [WARE[reason.inner.ware].bill, STATION_NAME[reason.inner.at]];
  const { from, to, load, late } = reason.inner;
  const what = loadWords(load);
  const way = what ? `${STATION_NAME[from]} → ${STATION_NAME[to]}` : STATION_NAME[to];
  return [`Auftrag: ${what || "Besichtigung"}`, late ? `${way}, zu spät` : way];
}

/** With its sign. */
export const signed = (x: number): string => `${x < 0 ? "−" : "+"}${credits(Math.abs(x))}`;

/** What has happened between two looks at it, for a banner; undefined if nothing that one would not know anyway. */
export function businessNews(before: BusinessView | undefined, now: BusinessView | undefined): string | undefined {
  if (!before || !now) return undefined;
  const [e] = now.entries;
  if (e?.reason.tag === PaidFor_Tags.Job && e.atUnixS > (before.entries[0]?.atUnixS ?? 0)) {
    return `Auftrag erledigt: ${signed(e.amount)}${e.reason.inner.late ? " (zu spät)" : ""}`;
  }
  const on = now.tasks.find((t) => before.tasks.some((b) => b.job.id === t.job.id && b.pass && !t.pass));
  return on && `Besichtigt. Zurück nach ${STATION_NAME[on.next]}.`;
}

/** What is waited for at a station, if anything. */
export function goalWords(tasks: readonly TaskView[], station: SortieStation): string | undefined {
  const here = tasks.filter((t) => t.next === station);
  if (here.length === 0) return undefined;
  const [t] = here;
  return here.length > 1 ? `Ziel von ${here.length} Aufträgen` : t.pass ? "Ziel: besichtigen" : `Ziel: ${loadWords(t.job.load) || "zurückmelden"}`;
}
