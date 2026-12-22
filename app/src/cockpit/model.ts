// What the cockpit's instruments say (AP-16). Numbers come from the core's view of the game, this
// file only picks and words them. No three.js, no canvas: easy to test.
import {
  type ContactView, type GameView, heightOfShip, offerKey, type OfferKey, type OfferView, Phase, Reaction, StrainLevel,
} from "@/core/game";
import { credits, distance, duration, gForce, mass, speed } from "@/format";
import {
  CATEGORIES, CATEGORY_TITLE, NEXT_STEP_TEXT, OFFER_TITLE, openEvent, PHASE_TEXT, PLACE_NAMES, PLACE_SHORT, STRAIN_TEXT,
} from "@/game-text";

export type Tone = "plain" | "good" | "warn" | "dim";

export interface CockpitData {
  ship: string;
  /** Time in the ship's log, already worded. */
  clock: string;
  /** A look into the future: nothing may be operated. */
  preview: boolean;
  state: string;
  headline: { label: string; value: string; note: string };
  /** The voyage's phases with their share of the time, and how much is done. */
  bar?: { parts: { share: number; burn: boolean }[]; done: number };
  facts: [name: string, value: string][];
  next?: string;
  /** A question waits for an answer. */
  alarm?: { title: string; left: string };
  /** Something happened that was not read yet. */
  news: boolean;
  /** What a tap on the main display opens. */
  opens?: { action: "decision" | "report" | "jobs" | "departure"; text: string };
  offers: { key: OfferKey; title: string; time: string; cost: string; possible: boolean; selected: boolean }[];
  /** The lever casts off. */
  leverReady: boolean;
  tank: { share: number; text: string; of: string };
  hold: [name: string, value: string][];
  crew: { name: string; state: string; share: number; tone: Tone }[];
  contacts: { id: number; name: string; note: string }[];
  underWay: number;
  orders: Reaction[];
  lamps: { thrust: boolean; weightless: boolean; turning: boolean; asks: boolean; news: boolean; docked: boolean };
  /** Share of 1 g, signed values do not occur. */
  g: number;
}

export interface Extras {
  clock: string;
  /** Wording of a moment, e.g. "heute 14:20". */
  when: (et: number) => string;
  preview: boolean;
  news: boolean;
  contacts: readonly ContactView[];
  offers: readonly OfferView[];
  picked?: OfferKey;
}

const G0 = 9.80665;

export function cockpitData(view: GameView, x: Extras): CockpitData {
  const v = view.voyage;
  const event = x.preview ? undefined : openEvent(view);
  const thrust = Math.abs(view.accelerationMPerS2);
  const height = heightOfShip(view);
  const pace = Math.hypot(view.position.vxMPerS, view.position.vyMPerS, view.position.vzMPerS);
  const base = {
    ship: view.ship.name,
    clock: x.clock,
    preview: x.preview,
    alarm: event && { title: event.title, left: duration(event.deadlineEt - view.nowEt) },
    news: x.news && !x.preview,
    state: PHASE_TEXT[view.phase],
    facts: [
      ["Tempo", speed(pace)],
      ["Schub", thrust === 0 ? "schwerelos" : gForce(thrust)],
      [height.overMoon ? "über Mond" : "über Erde", distance(height.heightM)],
    ] as [string, string][],
    tank: {
      share: view.ship.reactionMassKg / view.ship.reactionMassCapacityKg,
      text: mass(view.ship.reactionMassKg),
      of: mass(view.ship.reactionMassCapacityKg),
    },
    hold: [
      ["Fracht", view.ship.cargoKg === 0 ? "leer" : mass(view.ship.cargoKg)],
      ["Kasse", credits(view.credits)],
    ] as [string, string][],
    crew: view.crew.map((c) => ({
      name: c.name.split(" ")[0],
      state: STRAIN_TEXT[c.level],
      share: c.level === StrainLevel.Fine ? 1 : c.level === StrainLevel.Strained ? 0.55 : 0.2,
      tone: (c.level === StrainLevel.Fine ? "good" : "warn") as Tone,
    })),
    contacts: [...x.contacts].filter((c) => c.dockedAt === undefined).sort((a, b) => a.distanceM - b.distanceM).slice(0, 4)
      .map((c) => ({ id: c.id, name: c.name ?? "Unbekannt", note: distance(c.distanceM) })),
    underWay: x.contacts.filter((c) => c.dockedAt === undefined).length,
    orders: CATEGORIES.map((c) => view.orders[c.key]),
    lamps: {
      thrust: thrust > 0, weightless: thrust === 0, turning: view.phase === Phase.Flip, asks: event !== undefined,
      news: x.news && !x.preview, docked: view.dockedAt !== undefined,
    },
    g: thrust / G0,
  };
  const opens: CockpitData["opens"] = x.preview ? undefined
    : event ? { action: "decision", text: `${CATEGORY_TITLE[event.category]}: jetzt entscheiden` }
    : x.news ? { action: "report", text: "Bericht lesen" }
    : v ? undefined
    : view.accepted ? { action: "departure", text: "Angebote vergleichen" }
    : { action: "jobs", text: view.board.length === 0 ? "Auftragsbrett" : `${view.board.length} Aufträge ansehen` };

  if (v) {
    const total = v.arriveEt - v.departEt;
    const p = v.profile;
    return {
      ...base,
      headline: {
        label: view.nowEt >= v.arriveEt ? "Angekommen" : "Ankunft in",
        value: duration(Math.max(0, v.arriveEt - view.nowEt)),
        note: `${PLACE_NAMES[v.destination]} · ${x.when(v.arriveEt)}`,
      },
      // Display only: widths of the bar from the core's times.
      bar: {
        parts: [
          { share: (v.ignitionEt - v.departEt) / total, burn: false },
          { share: p.burnTimeS / total, burn: true },
          { share: p.coastTimeS / total, burn: false },
          { share: p.burnTimeS / total, burn: true },
        ],
        done: Math.min(1, Math.max(0, (view.nowEt - v.departEt) / total)),
      },
      next: view.nextStep !== undefined && view.nextStepEt !== undefined
        ? `${NEXT_STEP_TEXT[view.nextStep]} ${x.when(view.nextStepEt)}` : undefined,
      opens, offers: [], leverReady: false,
    };
  }
  const job = view.accepted;
  const here = view.dockedAt !== undefined ? PLACE_NAMES[view.dockedAt] : "";
  if (!job) {
    const best = view.board[0];
    return {
      ...base,
      headline: {
        label: "Angedockt", value: here,
        note: best ? `Neu am Brett: ${PLACE_SHORT[best.destination]}, ${credits(best.pay)}` : "Gerade hängt nichts am Brett.",
      },
      opens, offers: [], leverReady: false,
    };
  }
  const offers = x.offers.map((o) => ({
    key: offerKey(o.kind),
    title: OFFER_TITLE[o.kind],
    time: o.voyage ? duration(o.voyage.arriveEt - o.voyage.departEt) : "geht nicht",
    cost: o.voyage ? credits(o.cost) : "",
    possible: o.voyage !== undefined,
    selected: offerKey(o.kind) === x.picked,
  }));
  return {
    ...base,
    headline: { label: "Bereit zum Ablegen", value: PLACE_SHORT[job.destination], note: `${credits(job.pay)} · Frist ${x.when(job.deadlineEt)}` },
    opens, offers,
    leverReady: !x.preview && offers.some((o) => o.selected && o.possible),
  };
}

const CYCLE: Record<Reaction, Reaction> = {
  [Reaction.Ask]: Reaction.Safe,
  [Reaction.Safe]: Reaction.Bold,
  [Reaction.Bold]: Reaction.Ask,
};

/** The position a switch goes to when tapped. */
export const nextReaction = (r: Reaction): Reaction => CYCLE[r];

/** The offer that is set when the player has not picked one: the last that keeps the deadline. */
export function defaultOffer(offers: readonly OfferView[]): OfferKey | undefined {
  const o = offers.findLast((x) => x.voyage !== undefined && x.meetsDeadline !== false) ?? offers.find((x) => x.voyage !== undefined);
  return o && offerKey(o.kind);
}
