// German words for the one flight near the Earth. The core only gives facts (E-017).
import {
  PassageHindrance, PassageLeg, type PassageOffer, PassagePace, type PassageView, RoomKind, type ShipFacts, ShipModel, SortieBody, type SortieOrbit, SortiePhase, SortieClearance, SortiePointing, SortieStation, type SortieView, SortieWarning, VesselKind,
} from "@/core/sortie";
import { Danger, type Passing } from "@/core/combat";
import { distance, duration as long, gForce, shortTime } from "@/format";

export const STATION_NAME: Record<SortieStation, string> = {
  [SortieStation.Carillon]: "Carillon", [SortieStation.Highwatch]: "Highwatch", [SortieStation.Longshore]: "Longshore",
  [SortieStation.Tidewater]: "Tidewater",
};

/** What a ship flies round. */
export const BODY_NAME: Record<SortieBody, string> = { [SortieBody.Earth]: "Erde", [SortieBody.Moon]: "Mond" };

export const SHIP_NAME: Record<ShipModel, string> = {
  [ShipModel.Kestrel]: "Kestrel", [ShipModel.Heron]: "Heron", [ShipModel.Albatross]: "Albatross",
};

/** What each class is for, in a few words. */
export const SHIP_KIND: Record<ShipModel, string> = {
  [ShipModel.Kestrel]: "Klein und wendig", [ShipModel.Heron]: "Von allem etwas", [ShipModel.Albatross]: "Träge, aber zäh",
};

export const VESSEL_KIND: Record<VesselKind, string> = {
  [VesselKind.Ferry]: "Fähre", [VesselKind.Hauler]: "Frachter", [VesselKind.Tanker]: "Tanker", [VesselKind.Tug]: "Schlepper",
  [VesselKind.Freighter]: "Großfrachter", [VesselKind.Pod]: "Arbeitskapsel", [VesselKind.Patrol]: "Patrouille",
};

/** Rooms aboard and in stations, as it says over their doors. */
export const ROOM_NAME: Partial<Record<RoomKind, string>> = {
  [RoomKind.Lock]: "Schleuse", [RoomKind.Airlock]: "Anzüge", [RoomKind.Bridge]: "Brücke", [RoomKind.Lobby]: "Aufzug", [RoomKind.Mess]: "Messe",
  [RoomKind.Quarters]: "Kabinen", [RoomKind.Clinic]: "Krankenstation", [RoomKind.Hold]: "Fracht", [RoomKind.Hall]: "Halle", [RoomKind.Office]: "Leitstand",
  [RoomKind.Corridor]: "Gang", [RoomKind.Gallery]: "Galerie", [RoomKind.Park]: "Park", [RoomKind.Garden]: "Gärten",
};

/** What a class can do, in one line. */
export function shipFactsLine(f: ShipFacts): string {
  const g = (f.engineMPerS2 / 9.81).toLocaleString("de-DE", { maximumFractionDigits: 1 });
  const turn = Math.round((f.turnRadPerS * 180) / Math.PI);
  return `${Math.round(f.lengthM)} m lang · bis ${g} g Schub · dreht ${turn}° pro Sekunde · übersteht ${f.stands} Lenkwaffen`;
}

/** Where the computer can hold the nose. */
export const pointings = (body: SortieBody): [SortiePointing, string][] => [
 
  [SortiePointing.Free, "Frei"], [SortiePointing.Ahead, "Voraus"], [SortiePointing.Back, "Zurück"],
  [SortiePointing.Out, "Außen"], [SortiePointing.In, BODY_NAME[body]], [SortiePointing.Against, "Bremsen"], [SortiePointing.Goal, "Dock"],
];

/** Metres with as many digits as help while docking. */
export function metres(m: number): string {
  const a = Math.abs(m);
  if (a >= 100_000) return `${Math.round(m / 1000).toLocaleString("de-DE")} km`;
  if (a >= 1000) return `${(m / 1000).toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} km`;
  const digits = a < 20 ? 1 : 0;
  return `${m.toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits })} m`;
}

export function pace(mPerS: number): string {
  // No "-0,00"
  const v = Math.abs(mPerS) < 0.005 ? 0 : mPerS;
  const a = Math.abs(v);
  const [x, digits, unit] = a >= 1000 ? [v / 1000, 2, "km/s"] : [v, a < 10 ? 2 : a < 100 ? 1 : 0, "m/s"];
  return `${x.toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits })} ${unit}`;
}

/** Short lengths as in the flight, long ones as on the way to the planets. */
export const mapLength = (m: number): string => (m < 1e9 ? metres(m) : distance(m));

/** So slow that the distance stays what it is. */
export const isStill = (p: Passing): boolean => Math.abs(p.closingMPerS) < 0.05;

/** How something moves against the own ship. */
export function bearing(p: Passing): string {
  const { closingMPerS: v, timeS } = p;
  if (isStill(p)) return "Abstand bleibt";
  if (v < 0) return `entfernt sich mit ${pace(-v)}`;
  return `kommt näher mit ${pace(v)}${timeS === undefined ? "" : `, ${nearing(p)}`}`;
}

/** How close it is going to come, and when. */
export const nearing = ({ nearestM, timeS }: Passing): string => (timeS === undefined ? "" : `${duration(timeS)} auf ${metres(nearestM)}`);

/** What to do about it. */
export const FEAR: Record<Danger, string> = { [Danger.Clear]: "", [Danger.Brake]: "Jetzt bremsen", [Danger.Late]: "Ausweichen!" };

/** A time to the hundredth: 1:43,27. */
export function stopwatch(s: number, digits = 2): string {
  const all = Math.round(s * 10 ** digits);
  const rest = all % (60 * 10 ** digits);
  const [whole, part] = [Math.floor(rest / 10 ** digits), rest % 10 ** digits];
  return `${Math.floor(all / (60 * 10 ** digits))}:${String(whole).padStart(2, "0")},${String(part).padStart(digits, "0")}`;
}

/** Minutes, or hours and minutes. */
export function duration(s: number): string {
  if (s < 0) return "vorbei";
  if (s < 90) return `in ${Math.round(s)} s`;
  const min = Math.round(s / 60);
  return min < 100 ? `in ${min} min` : `in ${Math.floor(min / 60)} h ${String(min % 60).padStart(2, "0")} min`;
}

/** The station the ship comes close to first. */
function ahead(v: SortieView): string {
  const [i] = v.passingStations.map((p, i) => [i, p.distanceM] as const).sort((a, b) => a[1] - b[1])[0];
  return STATION_NAME[[SortieStation.Carillon, SortieStation.Highwatch, SortieStation.Longshore, SortieStation.Tidewater][i]];
}

/** What the player must know now; `bad` in red, `calm` only by the way. */
export function alarm(v: SortieView, orbit: SortieOrbit | undefined): { text: string; bad: boolean; calm?: boolean } | undefined {
  if (v.phase !== SortiePhase.Free) return undefined;
  if (v.warning === SortieWarning.Collision) return { text: "KOLLISION – ausweichen!", bad: true };
  if (v.intruders && v.losing > 0) return { text: `Enterer übernehmen die Brücke: ${Math.round(100 * v.losing)} %`, bad: true };
  const coming = v.boats.filter((b) => !b.friend && b.on === v.fight.id && b.burnt < 1);
  if (coming.some((b) => !b.flying)) return { text: "Enterer brennen sich durch die Hülle!", bad: true };
  if (coming.length > 0) return { text: `${coming.length > 1 ? `${coming.length} Enterkapseln` : coming[0].pod ? "Enterkapsel" : "Enteranzug"}! Antippen: alle PDC darauf`, bad: true };
  if (v.intruders && v.foot.seated) return { text: "Enterer an Bord – steh auf und wehr dich!", bad: true };
  if (v.warning === SortieWarning.Brake) return { text: `${ahead(v)} voraus: jetzt bremsen`, bad: false };
  if (v.warning === SortieWarning.Avoiding) return { text: "Kollisionsschutz hält Abstand", bad: false };
  if (v.heat > 0.6) return { text: "Das Schiff verglüht – hochziehen!", bad: true };
  if (v.heat > 0.02) return { text: `Atmosphäre: Hitzeschild bei ${Math.round(v.heat * 100)} %`, bad: v.heat > 0.3 };
  // In a fight only what comes soon matters.
  if (orbit?.burns && (!v.threatened || orbit.toLowS < 600)) return { text: `Diese Bahn führt in die Atmosphäre (${duration(orbit.toLowS)})`, bad: orbit.toLowS < 600 };
  if (v.fight.fuel <= 0) return { text: "Tank leer", bad: true };
  if (v.warning === SortieWarning.Approach) return { text: `Annäherung an ${ahead(v)}`, bad: false, calm: true };
  return undefined;
}

/** The ways to fly between the Earth and the Moon. */
export const PASSAGE: Record<PassagePace, string> = {
  [PassagePace.Fast]: "Schnell", [PassagePace.Gentle]: "Schonend", [PassagePace.Coasting]: "Sparsam",
};

export const HINDRANCE: Record<PassageHindrance, string> = {
  [PassageHindrance.Here]: "Dort bist du schon.",
  [PassageHindrance.Far]: "Zu weit weg: Reisen beginnen höchstens 20 km von einer Station.",
  [PassageHindrance.Close]: "Zu dicht an der Station. Entferne dich ein Stück, oder docke an und starte von dort.",
  [PassageHindrance.Fast]: "Zu schnell. Halte erst an.",
  [PassageHindrance.Fuel]: "Dafür reicht der Tank nicht.",
  [PassageHindrance.NoWay]: "Im Moment findet der Bordcomputer keinen Weg. Versuch es in ein paar Minuten noch einmal.",
};

/** When it is there and how full the tank is then; the weight on board. */
export const offerWords = (o: PassageOffer): string[] => [
  `an ${shortTime(new Date(o.arriveUnixS * 1000), new Date())}, Tank ${Math.round(100 * o.fuelLeft)} %`,
  `${gForce(o.pushMPerS2)}${o.weightlessS > 600 ? `, schwerelos ${long(o.weightlessS)}` : ""}`,
];

/** What the ship does on its way, and for how long yet. */
export function legWords(p: PassageView): string {
  switch (p.leg) {
    case PassageLeg.Leaving: return `Ablegen und Abstand gewinnen. Zündung in ${long(Math.max(0, p.ignitionS))}`;
    case PassageLeg.Burn: return `Beschleunigt noch ${long(p.burnEndS)}. Noch ${distance(p.leftM)}`;
    case PassageLeg.Coast: return `Schwerelos, Triebwerk aus. Bremst in ${long(p.brakingS)}. Noch ${distance(p.leftM)}`;
    case PassageLeg.Flip: return "Triebwerk aus. Das Schiff dreht um";
    case PassageLeg.Braking: return `Bremst noch ${long(p.arriveS)}. Noch ${distance(p.leftM)}`;
    case PassageLeg.There: return "Angekommen";
  }
}

/** What the station has said to the request for a port. */
export function clearance(v: SortieView): { text: string; brief: string; tone: "wait" | "good" | "bad" } | undefined {
  const station = STATION_NAME[v.goal];
  if (v.phase !== SortiePhase.Free) return undefined;
  const said = (brief: string, tone: "wait" | "good" | "bad") => ({ text: `${station}: ${brief}`, brief, tone });
  if (v.clearance === SortieClearance.Asked) return said("Anfrage läuft …", "wait");
  if (v.clearance === SortieClearance.Full) return said("kein Platz frei", "bad");
  if (v.clearance === SortieClearance.Granted) return said(`Andocken frei${v.goal === SortieStation.Carillon || v.goal === SortieStation.Tidewater ? `, Platz ${v.berth + 1}` : ""}`, "good");
  return undefined;
}

export const ENDS: Partial<Record<SortiePhase, [title: string, text: string]>> = {
  [SortiePhase.BurntUp]: ["Verglüht", "Zu tief in die Atmosphäre. Unter 100 Kilometern Höhe heizt die Luft das Schiff bei diesem Tempo auf über 1000 Grad."],
  [SortiePhase.Ground]: ["Aufgeschlagen", "Das Schiff ist auf den Boden gestürzt."],
  [SortiePhase.Crash]: ["Zerschellt", "Zu schnell in die Station geflogen. Der Kollisionsschutz hält nur, was er noch bremsen kann."],
  [SortiePhase.CrewLost]: ["Crew verloren", "Das Schiff fliegt noch, aber an Bord kann niemand mehr handeln. Mit Anzug und geschlossenem Helm übersteht die Crew auch ein Leck."],
  [SortiePhase.Taken]: ["Gekapert", "Enterer haben deine Brücke übernommen. Tippe Enterkapseln früh an, dann feuern alle PDC darauf, und verteidige die Brücke zu Fuß."],
  [SortiePhase.Shot]: ["Schiff verloren", "Die Hülle hat zu viele Treffer abbekommen."],
};

/** The next move on the way to the port. */
export function dockHint(v: SortieView, camera = false): string {
  const a = v.approach;
  if (v.clamps > 0) return "Die Klammern haben das Schiff und ziehen es ins Dock.";
  if (!v.berthing) return a.distanceM < 60 && a.angleRad < 0.4 ? "Langsam vor: Der Leitstrahl hält dich in der Mitte." : `„Andockhilfe“ stoppt das Schiff und richtet es aus.`;
  if (!a.angleOk) return "Einen Moment: Das Schiff richtet sich zum Dock aus.";
  if (!a.offsetOk && a.distanceM < 12 * Math.hypot(a.rightM, a.upM)) return camera ? "Schiebe links zum Ring, bis er ums Kreuz liegt." : "Schiebe links zum Punkt, bis er in der Mitte steht.";
  return "Halte „Vor“, bis die Klammern zugreifen.";
}
