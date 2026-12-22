// German wording of the game (E-017: the core delivers kinds and numbers, the app words
// them). Names of places, crew roles and events are provisional (E-018, Konzept §13).

import {
  EventKind,
  type EventView,
  type GameView,
  HappeningKind,
  type LogItemView,
  Milestone,
  NextStepKind,
  OfferKind,
  OfferProblem,
  type OfferView,
  Phase,
  Place,
  type PlaceKey,
  RejectionKind,
  Role,
  StrainLevel,
} from "./core/game";
import { credits, distance, duration, gForce, mass, shortTime } from "./format";

export const PLACE_NAMES: Record<Place, string> = {
  [Place.Hochwacht]: "Station Hochwacht",
  [Place.Ankerring]: "Werft Ankerring",
  [Place.Waage]: "Depot Waage",
  [Place.Selene]: "Station Selene",
};

export const PLACE_SHORT: Record<Place, string> = {
  [Place.Hochwacht]: "Hochwacht",
  [Place.Ankerring]: "Ankerring",
  [Place.Waage]: "Waage",
  [Place.Selene]: "Selene",
};

/** Short place names by key, for the 3D view's labels. */
export const PLACE_SHORT_BY_KEY: Record<PlaceKey, string> = {
  hochwacht: PLACE_SHORT[Place.Hochwacht],
  ankerring: PLACE_SHORT[Place.Ankerring],
  waage: PLACE_SHORT[Place.Waage],
  selene: PLACE_SHORT[Place.Selene],
};

export const PLACE_INFO: Record<Place, string> = {
  [Place.Hochwacht]: "Erdorbit, 400 km",
  [Place.Ankerring]: "geostationär über 10° Ost",
  [Place.Waage]: "Lagrange-Punkt L1 zwischen Erde und Mond",
  [Place.Selene]: "Mondorbit, 100 km",
};

export const PHASE_TEXT: Record<Phase, string> = {
  [Phase.Docked]: "angedockt",
  [Phase.Holding]: "wartet auf Zündfenster",
  [Phase.Burn]: "Brennen",
  [Phase.Coast]: "Gleitflug",
  [Phase.Flip]: "Wende",
  [Phase.Braking]: "Bremsen",
  [Phase.Arrived]: "angekommen",
};

export const OFFER_TITLE: Record<OfferKind, string> = {
  [OfferKind.Fast]: "Schnell",
  [OfferKind.Economical]: "Sparsam",
  [OfferKind.Gentle]: "Schonend",
};

export const OFFER_HINT: Record<OfferKind, string> = {
  [OfferKind.Fast]: "So früh wie möglich, so hart wie die Crew es aushält.",
  [OfferKind.Economical]: "Kurz und hart brennen, lange gleiten, rechtzeitig vor der Frist da.",
  [OfferKind.Gentle]: "So früh wie möglich, ohne dass jemand über die Komfortgrenze muss.",
};

export const ROLE_TEXT: Record<Role, string> = {
  [Role.Pilot]: "Pilotin",
  [Role.Engineer]: "Ingenieur",
  [Role.Medic]: "Bordärztin",
};

export const STRAIN_TEXT: Record<StrainLevel, string> = {
  [StrainLevel.Fine]: "wohlauf",
  [StrainLevel.Strained]: "angestrengt",
  [StrainLevel.Exhausted]: "erschöpft",
};

export const NEXT_STEP_TEXT: Record<NextStepKind, string> = {
  [NextStepKind.Ignition]: "Zündung",
  [NextStepKind.BurnEnd]: "Brennschluss",
  [NextStepKind.Flip]: "Wende",
  [NextStepKind.Braking]: "Bremsbeginn",
  [NextStepKind.EventDeadline]: "Entscheidung fällig",
  [NextStepKind.Arrival]: "Ankunft",
};

const MILESTONE_TEXT: Record<Milestone, string> = {
  [Milestone.Ignition]: "Zündung: Das Schiff verlässt seine Bahn",
  [Milestone.BurnEnd]: "Brennschluss, ab jetzt schwerelos",
  [Milestone.Flip]: "Wende: Das Schiff dreht das Triebwerk in Flugrichtung",
  [Milestone.Braking]: "Bremsbrennen begonnen",
};

export const EVENT_TITLE: Record<EventKind, string> = {
  [EventKind.CoolantLeak]: "Kühlmitteldruck fällt",
  [EventKind.DriftingContainer]: "Treibender Frachtcontainer",
};

export const EVENT_BODY: Record<EventKind, string> = {
  [EventKind.CoolantLeak]:
    "Im Kühlkreis des Antriebs fällt der Druck langsam. Gefährlich ist das nicht, die " +
    "Reserven reichen bis zur Ankunft. Tomás kann das Leck unterwegs abdichten, das sind " +
    "Stunden Arbeit in der Schwerelosigkeit. Oder die Werft macht es bei Ankunft.",
  [EventKind.DriftingContainer]:
    "Die Sensoren melden einen treibenden Container nahe am Kurs, ohne Transponder. Ilka " +
    "könnte ihn beim Vorbeiflug einfangen. Das kostet Reaktionsmasse und Nerven, was drin " +
    "ist, weiß niemand.",
};

/** Option labels: [option 0, option 1] per kind (option 1 is the safe default). */
export const EVENT_OPTIONS: Record<EventKind, [string, string]> = {
  [EventKind.CoolantLeak]: ["Unterwegs reparieren", "Werft bei Ankunft"],
  [EventKind.DriftingContainer]: ["Container bergen", "Weiterfliegen"],
};

/** Effects of an option in words, from the core's numbers. */
export function optionEffects(e: EventView, option: number): string {
  const o = e.options[option];
  const parts: string[] = [];
  if (o.credits !== 0) parts.push(`${o.credits > 0 ? "+" : "−"}${credits(Math.abs(o.credits))}`);
  if (o.salvageMin !== undefined && o.salvageMax !== undefined) {
    parts.push(`Bergegut ${credits(o.salvageMin)} bis ${credits(o.salvageMax)}`);
  }
  if (o.reactionMassKg > 0) parts.push(`${mass(o.reactionMassKg)} Reaktionsmasse`);
  for (const s of o.strain) parts.push(`Belastung für die ${ROLE_TEXT[s.role]}`);
  return parts.length === 0 ? "keine Kosten" : parts.join(" · ");
}

export function rejectionText(kind: RejectionKind): string {
  switch (kind) {
    case RejectionKind.NotDocked:
      return "Das geht nur angedockt.";
    case RejectionKind.UnknownContract:
      return "Dieser Auftrag ist nicht mehr auf dem Brett.";
    case RejectionKind.ContractAlreadyAccepted:
      return "Es ist schon ein Auftrag angenommen.";
    case RejectionKind.ContractElsewhere:
      return "Der angenommene Auftrag führt woandershin.";
    case RejectionKind.NotEnoughReactionMass:
      return "Dafür reicht die Reaktionsmasse nicht.";
    case RejectionKind.ArrivalTooEarly:
      return "Diese Ankunft schafft die Crew nicht.";
    case RejectionKind.NoOpenEvent:
      return "Diese Entscheidung ist schon gefallen.";
    case RejectionKind.OptionUnavailable:
      return "Dafür reicht die Reaktionsmasse nicht.";
    default:
      return "Der Bordcomputer hat den Befehl abgelehnt.";
  }
}

/** Why an offer cannot be flown, from the core's numbers. */
export function offerProblemText(o: OfferView): string {
  const i = o.infeasible!;
  switch (i.problem) {
    case OfferProblem.ReactionMass:
      return `Braucht ${mass(i.neededKg!)} Reaktionsmasse, an Bord sind ${mass(i.availableKg!)}.`;
    case OfferProblem.ArrivalTooEarly:
      return (
        `Die Frist ist zu knapp: Das bräuchte ${gForce(i.neededMPerS2!)}, ` +
        `die Crew verträgt höchstens ${gForce(i.limitMPerS2!)}.`
      );
    default:
      return "Nicht möglich.";
  }
}

type ToDate = (et: number) => Date;

function eventOf(view: GameView, id: number | undefined): EventView | undefined {
  return view.event !== undefined && view.event.id === id ? view.event : undefined;
}

/** One log book line in words. */
export function historyLine(item: LogItemView, view: GameView): string {
  const place = item.place !== undefined ? PLACE_NAMES[item.place] : "";
  switch (item.kind) {
    case HappeningKind.Started:
      return `Kommando übernommen an ${place}.`;
    case HappeningKind.Accepted:
      return `Auftrag nach ${place} angenommen.`;
    case HappeningKind.Departed:
      return `Abgelegt Richtung ${place}, Profil „${OFFER_TITLE[item.offer!]}“.`;
    case HappeningKind.Milestone:
      return `${MILESTONE_TEXT[item.milestone!]}.`;
    case HappeningKind.EventRaised: {
      const e = eventOf(view, item.event);
      return e ? `${EVENT_TITLE[e.kind]}.` : "Meldung der Sensoren.";
    }
    case HappeningKind.EventResolved: {
      const e = eventOf(view, item.event);
      const choice = e ? `„${EVENT_OPTIONS[e.kind][item.option!]}“` : "eine Option";
      const money = item.credits ? ` (${item.credits > 0 ? "+" : "−"}${credits(Math.abs(item.credits))})` : "";
      return item.byDefault
        ? `Ohne Antwort hat der Bordcomputer den sicheren Standard gewählt: ${choice}${money}.`
        : `Entschieden: ${choice}${money}.`;
    }
    case HappeningKind.Arrived: {
      const pay = item.pay ?? 0;
      const paid = item.contract === undefined
        ? ""
        : item.late
          ? ` Verspätet, halber Lohn: ${credits(pay)}.`
          : ` Lohn: ${credits(pay)}.`;
      const fuel = (item.refuelKg ?? 0) > 0
        ? ` Nachgetankt: ${mass(item.refuelKg!)} für ${credits(item.credits ?? 0)}.`
        : "";
      return `Angedockt an ${place}.${paid}${fuel}`;
    }
  }
}

export interface Report {
  /** Heading, e.g. "Bericht seit Fr., 22:10". */
  title: string;
  /** Where the ship is. */
  position: string;
  /** What happened, oldest first, with times. */
  happened: string[];
  /** What is open and until when. */
  open: string;
  /** One sentence about the crew. */
  crew: string;
}

/** Position sentence. */
export function positionText(view: GameView, toDate: ToDate, now: Date): string {
  const ship = `Die ${view.ship.name}`;
  if (view.dockedAt !== undefined) return `${ship} liegt angedockt an ${PLACE_NAMES[view.dockedAt]}.`;
  const v = view.voyage!;
  const flown = view.flownM / v.profile.distanceM;
  return (
    `${ship} ist unterwegs nach ${PLACE_NAMES[v.destination]}: ${distance(view.flownM)} von ` +
    `${distance(v.profile.distanceM)} geflogen (${Math.round(flown * 100)} %), ` +
    `${PHASE_TEXT[view.phase]}. Ankunft ${shortTime(toDate(v.arriveEt), now)}, ` +
    `in ${duration(v.arriveEt - view.nowEt)}.`
  );
}

/** Crew sentence: the person under the most strain. */
export function crewText(view: GameView): string {
  const worst = [...view.crew].sort((a, b) => b.strain - a.strain)[0];
  if (worst === undefined || worst.level === StrainLevel.Fine) return "Die Crew ist wohlauf.";
  const first = worst.name.split(" ")[0];
  return worst.level === StrainLevel.Exhausted
    ? `${first} ist erschöpft und braucht Ruhe unter ${gForce(worst.comfortMPerS2)}.`
    : `${first} ist angestrengt, die Belastung baut sich in Ruhe wieder ab.`;
}

/** Open decisions or deadlines. */
export function openText(view: GameView, toDate: ToDate, now: Date): string {
  const e = view.openEvent !== undefined ? eventOf(view, view.openEvent) : undefined;
  if (e) {
    const def = EVENT_OPTIONS[e.kind][e.defaultOption];
    return (
      `Offen bis ${shortTime(toDate(e.deadlineEt), now)}: ${EVENT_TITLE[e.kind]}. ` +
      `Ohne Antwort gilt „${def}“.`
    );
  }
  if (view.accepted !== undefined) {
    const c = view.accepted;
    return `Auftrag nach ${PLACE_NAMES[c.destination]}, Frist ${shortTime(toDate(c.deadlineEt), now)}.`;
  }
  return view.dockedAt !== undefined ? "Nichts offen. Das Auftragsbrett wartet." : "Nichts offen.";
}

/** The morning report (AP-12d): everything since `sinceEt`, worded from the core's data. */
export function morningReport(view: GameView, sinceEt: number, toDate: ToDate, now: Date): Report {
  const items = view.history.filter((h) => h.atEt > sinceEt && h.kind !== HappeningKind.Started);
  return {
    title: `Bericht seit ${shortTime(toDate(sinceEt), now)}`,
    position: positionText(view, toDate, now),
    happened: items.map((h) => `${shortTime(toDate(h.atEt), now)} · ${historyLine(h, view)}`),
    open: openText(view, toDate, now),
    crew: crewText(view),
  };
}
