// One flight near the Earth: hands the player's input to the core in whole steps and gives the
// picture a moment between the last two. No physics here.
import { type CombatInput, combineInputs, type FightSource, isIdle, type Moment } from "@/combat/session";
import { type CombatEvent, type CombatScene, combatScene, type CombatView, type HelmRules } from "@/core/combat";
import {
  Sortie, type SortieAttack, type SortieOrbit, type SortieOrders, SortiePhase, SortiePointing, SortiePort, SortieReference,
  type SortieScene, sortieScene, SortieStart, type SortieView,
} from "@/core/sortie";
import type { Vector } from "@/core/pilot";
import { blend, turn } from "./blend";

import { DEFAULT_SETUP, rulesOf } from "./setup";

/** Steps of the time-lapse. */
export const WARPS = [1, 10, 100, 1000] as const;

type Handle = ReturnType<typeof Sortie.start>;

/** What the picture needs besides the fight. */
export interface Surroundings {
  /** Centres of the two stations from the ship, m. */
  hochwacht: Vector;
  depot: Vector;
  seconds: number;
}

export class SortieSession implements FightSource {
  readonly scene: CombatScene = combatScene();
  readonly place: SortieScene = sortieScene();
  now: SortieView;
  /** The menu is open: the clock waits. */
  paused = false;
  rules: HelmRules = rulesOf(DEFAULT_SETUP);
  readonly orders: SortieOrders = {
    berth: false, autopilot: false, defence: true, reference: SortieReference.Auto, pointing: SortiePointing.Free,
  };
  /** Weapons are unlocked. */
  armed = false;
  /** The point defence may fire while they are. */
  guns = true;
  warp = 1;
  /** Drones marked for guided missiles. */
  readonly marked = new Set<number>();
  onChange: () => void = () => {};
  private flight: Handle;
  private before: SortieView;
  private rest = 0;
  private decoyAsked = false;
  private readonly sources = new Map<string, CombatInput>();

  constructor(seed: number, start: SortieStart) {
    this.flight = Sortie.start(seed, start);
    this.now = this.before = this.flight.view();
    this.armed = start === SortieStart.Raid;
  }

  get view(): CombatView {
    return this.now.fight;
  }

  get running(): boolean {
    return this.now.phase === SortiePhase.Free;
  }

  get docked(): boolean {
    return this.now.phase === SortiePhase.Docked;
  }

  setInput(source: string, input: CombatInput): void {
    if (input.fire && !this.sources.get(source)?.fire && this.armed) this.fire();
    this.sources.set(source, input);
    this.decoyAsked ||= input.decoy;
    // A decoy may be dropped while the pilot flies; everything else takes over.
    if (this.orders.autopilot && !isIdle({ ...input, decoy: false })) this.order({ autopilot: false });
    if ((input.throttle > 0 || input.boost) && (this.orders.berth || this.warp > 1)) {
      this.warp = 1;
      this.order({ berth: false });
    }
  }

  order(o: Partial<SortieOrders>): void {
    Object.assign(this.orders, o);
    this.onChange();
  }

  setWarp(x: number): void {
    this.warp = x;
    this.onChange();
  }

  undock(): void {
    this.become(this.flight.undock());
  }

  aimFor(port: SortiePort): void {
    this.become(this.flight.aimFor(port));
  }

  call(attack: SortieAttack): void {
    this.armed = true;
    this.warp = 1;
    this.become(this.flight.call(attack));
  }

  /** Marks a drone, or takes the mark away. */
  mark(id: number): void {
    if (!this.marked.delete(id)) this.marked.add(id);
    this.onChange();
  }

  /** One missile for every marked drone; without a mark for the first one in reach. */
  fire(): void {
    const ready = this.now.targets;
    const chosen = ready.filter((id) => this.marked.has(id));
    for (const id of chosen.length > 0 ? chosen : ready.slice(0, 1)) this.become(this.flight.launch(id));
    this.marked.clear();
  }

  orbit(points: number): SortieOrbit {
    return this.flight.orbit(points);
  }

  /** Lets `dt` seconds pass; answers what to draw. */
  advance(dt: number): Moment {
    const step = this.scene.stepS;
    const events: CombatEvent[] = [];
    let t = 1;
    if (!this.paused) {
      if (this.warp > 1 && !this.now.canWarp) this.setWarp(1);
      if (this.warp > 1) {
        this.rest = 0;
        this.become(this.flight.coast(dt * this.warp));
        if (!this.now.canWarp) this.setWarp(1);
      } else {
        this.rest += dt;
        const steps = Math.floor(this.rest / step);
        this.rest -= steps * step;
        const controls = { ...combineInputs([...this.sources.values()]), autopilot: false };
        controls.decoy ||= this.decoyAsked;
        controls.decoy &&= this.armed;
        if (steps > 0) this.decoyAsked = false;
        const orders = { ...this.orders, defence: this.armed && this.guns };
        // The last step separately: the picture lies between it and the one before.
        for (const n of [steps - 1, Math.min(steps, 1)]) {
          if (n <= 0) continue;
          const phase = this.now.phase;
          this.become(this.flight.advance(controls, this.rules, orders, n), true);
          events.push(...this.view.events);
          if (this.now.phase !== phase) this.arrive();
        }
        t = this.rest / step;
      }
    }
    const [a, b] = [this.before, this.now];
    this.around = {
      hochwacht: blend(a.hochwacht, b.hochwacht, t), depot: blend(a.depot, b.depot, t), seconds: b.timeS,
    };
    return {
      view: b.fight,
      position: blend(a.fight.position, b.fight.position, t),
      attitude: turn(a.fight.attitude, b.fight.attitude, t),
      ahead: (1 - t) * step,
      events,
    };
  }

  around: Surroundings = { hochwacht: { x: 0, y: 0, z: 0 }, depot: { x: 0, y: 0, z: 0 }, seconds: 0 };

  private arrive(): void {
    Object.assign(this.orders, { berth: false, autopilot: false, pointing: SortiePointing.Free });
    this.warp = 1;
    this.marked.clear();
    this.onChange();
  }

  private become(next: Handle, smooth = false): void {
    (this.flight as { uniffiDestroy?: () => void }).uniffiDestroy?.();
    this.flight = next;
    const view = next.view();
    this.before = smooth ? this.now : view;
    this.now = view;
    if (!smooth && this.warp === 1) this.onChange();
  }
}
