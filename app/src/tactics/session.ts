// One fight over long distances: keeps the core's state, lets time run faster or stand still and
// passes on orders. No rules here.
import type { Vector } from "@/core/pilot";
import {
  Tactics, TacticsHappening, TacticsKind, type TacticsOrders, TacticsOutcome, TacticsPower, tacticsScene, type TacticsView,
} from "@/core/tactics";

type Handle = ReturnType<typeof Tactics.start>;

/** Seconds of the fight per second on the clock; the first one stands still. */
export const PACES = [0, 20, 60, 180] as const;
export type Pace = (typeof PACES)[number];

/** Things that want a decision: time stands still when they happen. */
const STOPS: readonly TacticsHappening[] = [TacticsHappening.Raider, TacticsHappening.Launch, TacticsHappening.Pinged];

/** How far the way ahead is drawn: a point every so many seconds. */
const EVERY_S = 120;
const POINTS = 40;

export interface Note {
  what: TacticsHappening;
  timeS: number;
}

export class TacticsSession {
  readonly scene = tacticsScene();
  view: TacticsView;
  pace: Pace = 0;
  /** The ship's computer gives the orders. */
  computer = false;
  /** Newest first. */
  readonly log: Note[] = [];
  /** The last thing that stopped the clock. */
  stopped?: TacticsHappening;
  /** Points of the way ahead under the present orders, `EVERY_S` apart. */
  ahead: Vector[] = [];
  onChange: () => void = () => {};
  private fight: Handle;
  private rest = 0;
  private aheadAt = -1;

  constructor(readonly seed: number) {
    this.fight = Tactics.start(seed);
    this.view = this.fight.view();
    this.look();
  }

  get running(): boolean {
    return this.view.outcome === TacticsOutcome.Running;
  }

  setPace(p: Pace): void {
    this.pace = p;
    this.stopped = undefined;
    this.onChange();
  }

  setComputer(on: boolean): void {
    this.computer = on;
    this.onChange();
  }

  /** Changes some orders; whoever gives orders takes over from the computer. */
  order(part: Partial<TacticsOrders>): void {
    this.computer = false;
    this.take(this.fight.order({ ...this.view.orders, ...part }));
    this.look();
    this.onChange();
  }

  decoy(): void {
    this.computer = false;
    this.take(this.fight.dropDecoy());
    this.onChange();
  }

  fire(contact: number): void {
    this.take(this.fight.fire(contact));
    this.onChange();
  }

  /** Whom to fire at without choosing: the raider known best. */
  target(): number | undefined {
    return this.view.contacts.filter((c) => c.kind === TacticsKind.Hostile)
      .sort((a, b) => a.track.sigmaM - b.track.sigmaM)[0]?.id;
  }

  /** Lets `dt` seconds pass; answers how many seconds the picture is ahead of `view`. */
  advance(dt: number): number {
    if (!this.running || this.pace === 0) return this.running ? this.rest : 0;
    this.rest += dt * this.pace;
    const steps = Math.floor(this.rest / this.scene.stepS);
    if (steps > 0) {
      this.rest -= steps * this.scene.stepS;
      if (this.computer) this.obey();
      this.take(this.fight.advance(steps));
      this.tell();
      if (this.view.timeS - this.aheadAt > 20) this.look();
    }
    return this.rest;
  }

  /** The fight close by; unset unless missiles have come through. */
  closeFight() {
    return this.fight.closeFight();
  }

  /** Goes on after the fight close by. */
  resolve(hull: number): void {
    this.settle(this.fight.resolve(hull));
  }

  resolveByComputer(): void {
    this.settle(this.fight.resolveByComputer());
  }

  private settle(next: Handle): void {
    this.take(next);
    this.rest = 0;
    this.pace = 0;
    this.look();
    this.onChange();
  }

  private obey(): void {
    const { orders, decoy, fireAt } = this.fight.advice();
    this.take(this.fight.order(orders));
    if (decoy) this.take(this.fight.dropDecoy());
    if (fireAt !== undefined) this.take(this.fight.fire(fireAt));
  }

  private tell(): void {
    const { happenings, timeS } = this.view;
    for (const what of happenings) this.log.unshift({ what, timeS });
    this.log.length = Math.min(this.log.length, 40);
    const stop = this.computer ? undefined : happenings.find((h) => STOPS.includes(h));
    if (stop !== undefined) {
      this.pace = 0;
      this.stopped = stop;
    }
    if (happenings.length > 0 || !this.running) this.onChange();
  }

  private look(): void {
    this.ahead = this.view.orders.power === TacticsPower.Off && this.view.timeS === 0
      ? this.fight.forecast({ ...this.view.orders, power: TacticsPower.Cruise }, EVERY_S, POINTS)
      : this.fight.forecast(this.view.orders, EVERY_S, POINTS);
    this.aheadAt = this.view.timeS;
  }

  private take(next: Handle): void {
    (this.fight as { uniffiDestroy?: () => void }).uniffiDestroy?.();
    this.fight = next;
    this.view = next.view();
  }
}
