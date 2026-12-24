// What picture, gauges and controls need from a flight, whether the core runs here alone
// (sortie.ts) or a room on the server decides (online/session.ts). No physics here.
import { type CombatInput, type FightSource, Inputs, isIdle, type Moment } from "@/combat/session";
import { type Fate, LastWords } from "@/combat/fate";
import { type CombatControls, type CombatEvent, type CombatScene, combatScene, type CombatView, type HelmRules } from "@/core/combat";
import type { Vector } from "@/core/pilot";
import {
  type Lesson, type SortieOrbit, type SortieOrders, SortiePhase, SortiePointing, type SortiePort, SortieReference, type SortieScene,
  sortieScene, type SortieView,
} from "@/core/sortie";

import { DEFAULT_SETUP, rulesOf } from "./setup";

/** What the picture needs besides the fight. */
export interface Surroundings {
  /** Centres of the two stations from the ship, m. */
  highwatch: Vector;
  depot: Vector;
  seconds: number;
}

export abstract class Flight implements FightSource {
  readonly scene: CombatScene = combatScene();
  readonly place: SortieScene = sortieScene();
  now!: SortieView;
  around: Surroundings = { highwatch: { x: 0, y: 0, z: 0 }, depot: { x: 0, y: 0, z: 0 }, seconds: 0 };
  /** The guided first flight, in that one only. */
  lesson?: Lesson;
  /** Nobody else is in this world: time may stand still or run faster. */
  readonly alone: boolean = true;
  /** The ship's own pilot may fly. */
  readonly pilot: boolean = true;
  /** The menu is open. */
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
  /** Drones and ships marked for guided missiles. */
  readonly marked = new Set<number>();
  onChange: () => void = () => {};
  private readonly lastWords = new LastWords();
  private decoyAsked = false;
  private readonly inputs = new Inputs();

  abstract undock(): void;
  abstract aimFor(port: SortiePort): void;
  abstract orbit(points: number): SortieOrbit;
  /** Lets `dt` seconds pass; answers what to draw. */
  abstract advance(dt: number): Moment;
  protected abstract launch(target: number): void;

  /** What to call the ship with this number; empty when it has no name. */
  nameOf(_id: number): string {
    return "";
  }

  /** What cost the ship; there until the next one flies. */
  get fate(): Fate | undefined {
    return this.lastWords.fate;
  }

  protected hear(events: readonly CombatEvent[]): void {
    this.lastWords.hear(events, this.view.id, (id) => {
      const s = this.now.ships.find((x) => x.id === id);
      const own = this.view.position;
      return s && Math.hypot(s.position.x - own.x, s.position.y - own.y, s.position.z - own.z);
    });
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

  /** The ship is coming to rest by itself. */
  get stopping(): boolean {
    return this.inputs.stopping;
  }

  setInput(source: string, input: CombatInput): void {
    if (input.fire && !this.inputs.of(source).fire && this.armed) this.fire();
    const stopped = this.stopping;
    this.inputs.set(source, input);
    this.decoyAsked ||= input.decoy;
    // A decoy may be dropped while the pilot flies; everything else takes over.
    if (this.orders.autopilot && !isIdle({ ...input, decoy: false })) this.order({ autopilot: false });
    if ((input.throttle > 0 || input.boost || this.stopping) && (this.orders.berth || this.warp > 1)) {
      this.warp = 1;
      this.order({ berth: false });
    }
    if (this.stopping !== stopped) this.onChange();
  }

  order(o: Partial<SortieOrders>): void {
    if (o.autopilot || o.berth) this.inputs.release();
    Object.assign(this.orders, o);
    this.onChange();
  }

  setWarp(x: number): void {
    this.warp = x;
    this.onChange();
  }

  /** Marks a drone or ship, or takes the mark away. */
  mark(id: number): void {
    if (!this.marked.delete(id)) this.marked.add(id);
    this.onChange();
  }

  /** One missile for every marked target; without a mark for the first one in reach. */
  fire(): void {
    const ready = this.now.targets;
    const chosen = ready.filter((id) => this.marked.has(id));
    for (const id of chosen.length > 0 ? chosen : ready.slice(0, 1)) this.launch(id);
    this.marked.clear();
  }

  /** All sources of input together. `taken`: a decoy that was asked for is dropped with this. */
  protected controls(taken: boolean): CombatControls {
    const controls = { ...this.inputs.all, autopilot: false };
    controls.decoy ||= this.decoyAsked;
    controls.decoy &&= this.armed;
    if (taken) this.decoyAsked = false;
    return controls;
  }

  protected ordersNow(): SortieOrders {
    return { ...this.orders, defence: this.armed && this.guns };
  }

  /** The flight has begun or ended: nothing that was ordered goes on. */
  protected arrive(): void {
    Object.assign(this.orders, { berth: false, autopilot: false, pointing: SortiePointing.Free });
    this.inputs.release();
    this.warp = 1;
    this.marked.clear();
    if (this.running) this.lastWords.clear();
    this.onChange();
  }
}
