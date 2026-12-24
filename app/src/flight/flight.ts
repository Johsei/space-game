// What picture, gauges and controls need from a flight, whether the core runs here alone
// (sortie.ts) or a room on the server decides (online/session.ts). No physics here.
import { type CombatInput, type FightSource, Inputs, isIdle, type Moment } from "@/combat/session";
import { type Fate, LastWords } from "@/combat/fate";
import { type CombatControls, type CombatEvent, type CombatScene, combatScene, type CombatView, type HelmRules } from "@/core/combat";
import type { Vector } from "@/core/pilot";
import type { RoomSky } from "@/core/room";
import {
  type Lesson, type SortieOrbit, type SortieOrders, SortiePhase, SortiePointing, SortieReference, type SortieScene,
  sortieScene, SortieStation, type ShipModel, type SortieView,
} from "@/core/sortie";

import { blend } from "./blend";
import { DEFAULT_SETUP, rulesOf } from "./setup";

/** What the picture needs besides the fight: where things are at this very moment, from the ship, m. */
export interface Surroundings {
  /** Centres of the stations. */
  stations: Record<SortieStation, Vector>;
  /** The civil vessels and the player's ships that lie docked, in the order of the view. */
  traffic: readonly Vector[];
  parked: readonly Vector[];
  seconds: number;
}

/** The surroundings the share `t` of the way from one step to the next. */
export function surroundings(a: SortieView, b: SortieView, t: number): Surroundings {
  const between = (p: Vector, q: Vector) => (t === 1 ? q : blend(p, q, t));
  return {
    stations: {
      [SortieStation.Carillon]: between(a.carillon, b.carillon), [SortieStation.Highwatch]: between(a.highwatch, b.highwatch),
      [SortieStation.Longshore]: between(a.longshore, b.longshore),
    },
    traffic: b.traffic.map(({ name, position }, i) => (a.traffic[i]?.name === name ? between(a.traffic[i].position, position) : position)),
    parked: b.parked.map(({ model, position }, i) => (a.parked[i]?.model === model ? between(a.parked[i].position, position) : position)),
    seconds: b.timeS,
  };
}

export abstract class Flight implements FightSource {
  readonly scene: CombatScene = combatScene();
  readonly place: SortieScene = sortieScene();
  now!: SortieView;
  around!: Surroundings;
  /** The guided first flight, in that one only. */
  lesson?: Lesson;
  /** How often the ship was suddenly somewhere else: the picture jumps there instead of gliding. */
  jumps = 0;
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
  /** What the player wants to know more about, by its name on the map; the same there and here. */
  picked?: string;
  onChange: () => void = () => {};
  private readonly lastWords = new LastWords();
  private decoyAsked = false;
  private readonly inputs = new Inputs();

  abstract undock(): void;
  /** Chooses the station to dock at. */
  abstract aimFor(station: SortieStation): void;
  /** Goes over to another ship; only docked at Carillon. */
  abstract board(model: ShipModel): void;
  abstract orbit(points: number): SortieOrbit;
  /** Lets `dt` seconds pass; answers what to draw. */
  abstract advance(dt: number): Moment;
  protected abstract launch(target: number): void;

  /** Sun, stars and ground of a real date; without one those of the light the player has chosen. */
  get sky(): RoomSky | undefined {
    return undefined;
  }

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

  /** Somebody is at work on board. Where the player only begins a flight that is while it flies. */
  get manned(): boolean {
    return this.running;
  }

  /** Docked where the other ships are, so that the player may take another one. */
  get mayBoard(): boolean {
    return this.now.dockedAt === SortieStation.Carillon;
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

  /** A hand is on the lever, wherever it stands: the ship no longer stops or flies by itself. */
  takeOver(): void {
    if (this.inputs.release() || this.orders.autopilot) this.order({ autopilot: false });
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
