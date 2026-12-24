// German wording of the game (E-017: the core delivers kinds and numbers, the app words
// them). Names of places, crew roles and events are provisional (E-018, Konzept §13).

import {
  type ContactView,
  DecidedBy,
  EventCategory,
  type EventOptionView,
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
  Reaction,
  RejectionKind,
  type ReportView,
  Role,
  ShipClass,
  StrainLevel,
} from "./core/game";
import { credits, distance, duration, gForce, mass, shortTime } from "./format";

export const PLACE_NAMES: Record<Place, string> = {
  [Place.Highwatch]: "Station Highwatch",
  [Place.Moorings]: "Werft Moorings",
  [Place.Fulcrum]: "Depot Fulcrum",
  [Place.Selene]: "Station Selene",
};

export const PLACE_SHORT: Record<Place, string> = {
  [Place.Highwatch]: "Highwatch",
  [Place.Moorings]: "Moorings",
  [Place.Fulcrum]: "Fulcrum",
  [Place.Selene]: "Selene",
};

/** Short place names by key, for the 3D view's labels. */
export const PLACE_SHORT_BY_KEY: Record<PlaceKey, string> = {
  highwatch: PLACE_SHORT[Place.Highwatch],
  moorings: PLACE_SHORT[Place.Moorings],
  fulcrum: PLACE_SHORT[Place.Fulcrum],
  selene: PLACE_SHORT[Place.Selene],
};

export const PLACE_INFO: Record<Place, string> = {
  [Place.Highwatch]: "Erdorbit, 400 km",
  [Place.Moorings]: "geostationär über 10° Ost",
  [Place.Fulcrum]: "Lagrange-Punkt L1 zwischen Erde und Mond",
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

/** Categories of the standing orders, in display order. */
export const CATEGORIES: { key: "systems" | "find" | "radio" | "people" | "contact"; title: string; hint: string }[] = [
  { key: "systems", title: "Schiff und Technik", hint: "Lecks, Einschläge, Sonnensturm" },
  { key: "find", title: "Funde", hint: "Treibgut am Weg" },
  { key: "radio", title: "Funk und Angebote", hint: "Notrufe, Geschäfte" },
  { key: "people", title: "Menschen an Bord", hint: "Crew, Passagiere" },
  { key: "contact", title: "Fremde Schiffe", hint: "Wer euch zu nahe kommt" },
];

export const CATEGORY_TITLE: Record<EventCategory, string> = {
  [EventCategory.Systems]: "Schiff",
  [EventCategory.Find]: "Fund",
  [EventCategory.Radio]: "Funk",
  [EventCategory.People]: "Menschen",
  [EventCategory.Contact]: "Kontakt",
};

export const REACTION_TITLE: Record<Reaction, string> = {
  [Reaction.Ask]: "Fragen",
  [Reaction.Safe]: "Sicher",
  [Reaction.Bold]: "Zugreifen",
};

export const SHIP_CLASS: Record<ShipClass, string> = {
  [ShipClass.Freighter]: "Frachter",
  [ShipClass.Liner]: "Passagierschiff",
  [ShipClass.Tug]: "Schlepper",
  [ShipClass.Patrol]: "Patrouille",
};

/** One line about another ship. */
export function contactLine(c: ContactView): string {
  const parts = [distance(c.distanceM)];
  if (c.dockedAt !== undefined) parts.push(`liegt an ${PLACE_SHORT[c.dockedAt]}`);
  if (c.destination !== undefined) parts.push(`nach ${PLACE_SHORT[c.destination]}`);
  if (c.burning) parts.push("Triebwerk läuft");
  return parts.join(" · ");
}

const signed = (x: number) => `${x > 0 ? "+" : x < 0 ? "−" : "±"}${credits(Math.abs(x))}`;

/** Effects of an option in short pieces, from the core's numbers. */
export function optionEffects(o: EventOptionView): { text: string; good: boolean }[] {
  const parts: { text: string; good: boolean }[] = [];
  if (o.creditsMin === o.creditsMax) {
    if (o.creditsMin !== 0) parts.push({ text: signed(o.creditsMin), good: o.creditsMin > 0 });
  } else {
    parts.push({ text: `${signed(o.creditsMin)} bis ${signed(o.creditsMax)}`, good: o.creditsMin >= 0 });
  }
  if (o.reactionMassKg > 0) parts.push({ text: `${mass(o.reactionMassKg)} Reaktionsmasse`, good: false });
  const names = (list: typeof o.strain) =>
    list.length === 3 ? "alle" : list.map((s) => ROLE_TEXT[s.role]).join(", ");
  const tired = o.strain.filter((s) => s.strain > 0);
  const rested = o.strain.filter((s) => s.strain < 0);
  if (tired.length > 0) parts.push({ text: `strengt an: ${names(tired)}`, good: false });
  if (rested.length > 0) parts.push({ text: `tut gut: ${names(rested)}`, good: true });
  if (parts.length === 0) parts.push({ text: "kostet nichts", good: true });
  return parts;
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
    case RejectionKind.OptionUnaffordable:
      return "Dafür reicht das Guthaben nicht.";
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

export function eventOf(view: GameView, id: number | undefined): EventView | undefined {
  return view.events.find((e) => e.id === id);
}

export function openEvent(view: GameView): EventView | undefined {
  return eventOf(view, view.openEvent);
}

export const DECIDED_BY: Record<DecidedBy, string> = {
  [DecidedBy.Player]: "Deine Entscheidung",
  [DecidedBy.Default]: "Ohne Antwort galt der Standard",
  [DecidedBy.Orders]: "Dein Dauerbefehl entschied",
};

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
    case HappeningKind.EventRaised:
      return `${eventOf(view, item.event)?.title ?? "Meldung"}.`;
    case HappeningKind.EventResolved: {
      const e = eventOf(view, item.event);
      if (!e) return "Entschieden.";
      const money = item.credits ? ` (${signed(item.credits)})` : "";
      return `${e.title}. ${DECIDED_BY[item.by!]}: „${e.options[item.option!].label}“${money}.`;
    }
    case HappeningKind.EventOutcome: {
      const money = item.credits ? ` (${signed(item.credits)})` : "";
      return `${eventOf(view, item.event)?.resolution?.outcome ?? "Folge bekannt."}${money}`;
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
  /** Heading, e.g. "Seit Fr., 22:10". */
  title: string;
  /** Where the ship is. */
  position: string;
  /** What happened, oldest first. */
  happened: { time: string; text: string }[];
  /** Credits gained or lost, if any. */
  balance?: string;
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
  const e = openEvent(view);
  if (e) {
    const def = e.options[e.defaultOption].label;
    return (
      `Offen bis ${shortTime(toDate(e.deadlineEt), now)}: ${e.title}. ` +
      `Ohne Antwort gilt „${def}“.`
    );
  }
  if (view.accepted !== undefined) {
    const c = view.accepted;
    return `Auftrag nach ${PLACE_NAMES[c.destination]}, Frist ${shortTime(toDate(c.deadlineEt), now)}.`;
  }
  return view.dockedAt !== undefined ? "Nichts offen. Das Auftragsbrett wartet." : "Nichts offen.";
}

/** The morning report (AP-12d, AP-05), worded from the core's data. */
export function morningReport(view: GameView, data: ReportView, sinceEt: number, toDate: ToDate, now: Date): Report {
  // A decision names its event, and an open question has its own card.
  const items = data.items.filter((h) => h.kind !== HappeningKind.EventRaised);
  return {
    title: `Seit ${shortTime(toDate(sinceEt), now)}`,
    position: positionText(view, toDate, now),
    happened: items.map((h) => ({ time: shortTime(toDate(h.atEt), now), text: historyLine(h, view) })),
    balance: Math.round(data.credits) === 0 ? undefined : signed(data.credits),
    open: openText(view, toDate, now),
    crew: crewText(view),
  };
}
