// What picture, gauges and controls need from a flight, whether the core runs here alone
// (sortie.ts) or a room on the server decides (online/session.ts). No physics here.
import { type CombatInput, type FightSource, Inputs, isIdle, type Moment } from "@/combat/session";
import { type Fate, LastWords } from "@/combat/fate";
import { type CombatControls, type CombatEvent, type CrewGear, type CombatScene, combatScene, type CombatView, type HelmRules, type ScarView } from "@/core/combat";
import type { Quaternion, Vector } from "@/core/pilot";
import type { RoomSky } from "@/core/room";
import {
  type BoatView, footScene, type FootScene, type FootWalk, type GunShot, type Hunt, type Lesson, SortieClearance, SortieMark, type SortieOrbit, type SortieOrders, SortiePhase, SortiePointing, SortieReference, type SortieScene,
  sortieScene, type SortieShip, SortieStation, type ShipModel, type SortieView, type TripView, type Troupe,
} from "@/core/sortie";

import { blend, turn } from "./blend";
import { Bodies } from "./bodies";
import { boardersOf, inCall, markOf, stationKey, stationOf, STATIONS_AT } from "./contacts";
import { hunted } from "./stealth";
import { DEFAULT_SETUP, rulesOf } from "./setup";

/** What the picture needs besides the fight: where things are at this very moment, from the ship, m. */
export interface Surroundings {
  /** Centres of the stations; those at the other body are far off and nothing to look at. */
  stations: Record<SortieStation, Vector>;
  /** The civil vessels and the player's ships that lie docked, in the order of the view. */
  traffic: readonly Vector[];
  parked: readonly Vector[];
  /** The player's feet in the axes of the place they are in, and that place: its origin from the ship. */
  feet: { at: Vector; origin: Vector; attitude: Quaternion };
  /** Their way in a cabin, and what is left of the turn of the last step, rad: over a hundred metres in a second and round
   *  in the middle, one would see every step of the core. */
  trip?: TripView;
  lag: number;
  /** The other ships as they are at this moment, and the pods and suits at them: whoever looks at them from two metres
   *  away sees every step of the core. */
  ships: readonly SortieShip[];
  boats: readonly BoatView[];
  seconds: number;
}

/** What the player on foot can want for a moment: a button or key each. */
export type Grip = "sprint" | "jump" | "duck" | "aim" | "fire" | "load";

/** Nobody walks this far in a step, m: they went through a port or sat down. */
const STRIDE = 0.5;

/** The same angle between -π and π. */
const around = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** A cabin between two steps. Its two ends are alike, and at a bend another stretch begins. */
function along(a: TripView, b: TripView, t: number): TripView {
  const u = t - 1;
  const bends = around(b.cabinRad - a.cabinRad);
  const goes = b.behindM !== undefined && a.behindM !== undefined && b.behindM >= a.behindM ? u * (b.behindM - a.behindM) : 0;
  return {
    ...b, leftS: b.leftS + u * (b.leftS - a.leftS), courseRad: b.courseRad + u * around(b.courseRad - a.courseRad),
    cabinRad: b.cabinRad + u * (Math.abs(bends) > 1 ? 0 : bends), open: b.open + u * (b.open - a.open),
    ...(b.behindM !== undefined && { behindM: b.behindM + goes, aheadM: b.aheadM! - goes }),
  };
}

/** The surroundings the share `t` of the way from one step to the next. */
export function surroundings(a: SortieView, b: SortieView, t: number): Surroundings {
  const between = (p: Vector, q: Vector) => (t === 1 ? q : blend(p, q, t));
  const [f, g] = [a.foot, b.foot];
  // Cabins are faster, and turn. Where the cylinder begins their axes have other names.
  const rides = f.trip !== undefined && g.trip !== undefined && f.places[0]?.quarter === g.places[0]?.quarter;
  const most = rides ? 6 : STRIDE;
  const same = (rides || f.turnedRad === g.turnedRad) && Math.hypot(f.at.x - g.at.x, f.at.y - g.at.y, f.at.z - g.at.z) < most;
  return {
    feet: same ? { at: between(f.at, g.at), origin: between(f.origin, g.origin), attitude: t === 1 ? g.attitude : turn(f.attitude, g.attitude, t) }
      : { at: g.at, origin: g.origin, attitude: g.attitude },
    ...(rides && same && t < 1 ? { trip: along(f.trip!, g.trip!, t), lag: (1 - t) * around(f.turnedRad - g.turnedRad) } : { trip: g.trip, lag: 0 }),
    stations: {
      [SortieStation.Carillon]: between(a.carillon, b.carillon), [SortieStation.Highwatch]: between(a.highwatch, b.highwatch),
      [SortieStation.Longshore]: between(a.longshore, b.longshore), [SortieStation.Tidewater]: between(a.tidewater, b.tidewater),
    },
    traffic: b.traffic.map(({ name, position }, i) => (a.traffic[i]?.name === name ? between(a.traffic[i].position, position) : position)),
    parked: b.parked.map(({ model, position }, i) => (a.parked[i]?.model === model ? between(a.parked[i].position, position) : position)),
    ships: b.ships.map((s) => {
      const was = t === 1 ? undefined : a.ships.find((x) => x.id === s.id);
      if (!was) return s;
      // As seen from the ship, whose place in the view stays that of the last step.
      const [p, q, o, n] = [was.position, s.position, a.fight.position, b.fight.position];
      const rel = (x: Vector, y: Vector) => ({ x: x.x - y.x, y: x.y - y.y, z: x.z - y.z });
      const at = blend(rel(p, o), rel(q, n), t);
      return { ...s, position: { x: n.x + at.x, y: n.y + at.y, z: n.z + at.z }, attitude: turn(was.attitude, s.attitude, t) };
    }),
    // Whoever is through is inside at once: then the hole has to be there, too.
    boats: b.boats.map((s) => {
      const was = t === 1 ? undefined : a.boats.find((x) => x.id === s.id);
      return was ? { ...s, position: blend(was.position, s.position, t), attitude: turn(was.attitude, s.attitude, t), burnt: s.burnt < 1 ? was.burnt + (s.burnt - was.burnt) * t : 1 } : s;
    }),
    seconds: b.timeS,
  };
}

/** Stick this far out is steering, not a thumb that rests on it. */
const BY_HAND = 0.05;

export abstract class Flight implements FightSource {
  readonly scene: CombatScene = combatScene();
  readonly place: SortieScene = sortieScene();
  readonly body: FootScene = footScene();
  now!: SortieView;
  around!: Surroundings;
  /** The guided first flight, in that one only. */
  lesson?: Lesson;
  /** Who looks for the ship and what they see; in the stealth practice only (AP-50). */
  hunt?: Hunt;
  /** How often the ship was suddenly somewhere else: the picture jumps there instead of gliding. */
  jumps = 0;
  /** Nobody else is in this world: time may stand still or run faster. */
  readonly alone: boolean = true;
  /** The ship's own pilot may fly. */
  readonly pilot: boolean = true;
  /** The world goes on without the player, and what the crew takes would, too: nothing of the kind there. */
  readonly lasting: boolean = false;
  /** The menu is open. */
  paused = false;
  /** A card asks what to do next: the clock stands. */
  waiting = false;
  rules: HelmRules = rulesOf(DEFAULT_SETUP);
  readonly orders: SortieOrders = {
    berth: false, autopilot: false, defence: true, reference: SortieReference.Auto, pointing: SortiePointing.Free, mark: undefined,
  };
  /** Weapons are unlocked. */
  armed = false;
  /** They soon will be: the picture gets the ships of the others ready. */
  expecting = false;
  /** The point defence may fire while they are. */
  guns = true;
  warp = 1;
  /** Where the player walks and looks; the core hears it only while they are on foot. */
  readonly walk: FootWalk = {
    ahead: 0, aside: 0, facingRad: 0, pitchRad: 0, sprint: false, jump: false, duck: false, armed: false, aim: false, fire: false, load: false, loose: false,
  };
  /** The player wants the handgun in their hand; there it is where one may shoot (E-064). */
  gunOut = false;
  /** Shots with handguns since the last picture. */
  shots: GunShot[] = [];
  /** How everybody around the player holds themselves (AP-88); nothing until a picture has asked for it. */
  bodies?: Bodies;
  /** Which of the `FIGURES` the player is. */
  figure = 0;
  /** Drones and ships marked for guided missiles. */
  readonly marked = new Set<number>();
  /** What the player has chosen, by its name on the map; the same there and here. The ship tells more about it, can turn
   *  its nose there, and if it is an enemy the guns fire at it. */
  picked?: string;
  onChange: () => void = () => {};
  private readonly lastWords = new LastWords();
  private staying = false;
  private decoyAsked = false;
  private readonly inputs = new Inputs();
  /** Pressed since the core last heard of it, and of those the ones already let go: a short tap counts, too. */
  private readonly due = new Set<Grip>();
  private readonly gone = new Set<Grip>();
  private danger = false;

  /** On a passage the ship's computer flies all the way, whatever the sticks say. */
  get carried(): boolean {
    return this.now.passage !== undefined;
  }

  /** The ship as a universe keeps it, with money and jobs; only there. */
  get kept(): string | undefined {
    return undefined;
  }

  /** Whether one may be anywhere at once here, for testing. */
  get travels(): boolean {
    return false;
  }

  /** To a berth of a station at the Earth or the Moon; not under fire. */
  travel(_: SortieStation): void {}

  abstract undock(): void;
  /** Chooses the station to dock at. */
  abstract aimFor(station: SortieStation): void;
  /** Asks a station for a port and heads for it; the answer takes a moment. */
  abstract ask(station: SortieStation): void;
  /** Goes over to another ship; only docked at Carillon. */
  abstract board(model: ShipModel): void;
  /** Tells the crew what to wear. */
  abstract dressCrew(gear: CrewGear): void;
  /** Gives the crew something to bear more g; answers in the view. */
  abstract dose(): void;
  /** Leaves the seat at the helm; the ship's computer takes over. */
  abstract getUp(): void;
  /** Takes the seat again, close to it. */
  abstract sitDown(): void;
  /** Back in the own seat from anywhere. */
  abstract toHelm(): void;
  /** The lift the player stands on starts. */
  abstract ride(up: boolean): void;
  /** The cab around the player goes to this deck, counted from the lowest. */
  abstract rideTo(deck: number): void;
  /** Gets into the capsule beside the player, which takes them to this stop of the rail (sim::rail). */
  abstract getIn(stop: number): void;
  abstract orbit(points: number): SortieOrbit;
  abstract scars(id: number): ScarView[];
  /** Lets `dt` seconds pass; answers what to draw. */
  abstract advance(dt: number): Moment;
  protected abstract launch(target: number): void;
  /** Sends the player over to an enemy ship: in a pod with companions, or alone in a suit (E-064). */
  abstract goOver(target: number, pod: boolean): void;

  /** Sun, stars and ground of a real date; without one those of the light the player has chosen. */
  get sky(): RoomSky | undefined {
    return undefined;
  }

  /** What to call the ship with this number; empty when it has no name. */
  nameOf(_id: number): string {
    return "";
  }

  /** The bodies go on by `dt`, s: once a picture, for whoever shows them. */
  move(dt: number): Bodies {
    this.bodies ??= new Bodies();
    this.bodies.step(this.shots, (troupe) => this.follow(troupe, this.alone && (this.paused || this.waiting) ? 0 : dt));
    return this.bodies;
  }

  /** Asks the core for it. */
  protected abstract follow(troupe: Troupe, seconds: number): readonly number[];

  /** Which of the `FIGURES` the player of the ship with this number is. */
  figureAt(_id: number): number {
    return 0;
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

  /** Somebody is at work on board. Where the player only begins a flight that is while it flies, or while they
   *  stay on board of the docked ship (`stay`). */
  get manned(): boolean {
    return this.running || (this.docked && this.staying);
  }

  /** Docked, the player leaves the seat and has a look around; until the ship casts off. */
  stay(): void {
    this.staying = true;
    this.getUp();
  }

  /** The player is not at the helm but walks about, on board or elsewhere. */
  get onFoot(): boolean {
    return !this.now.foot.seated;
  }

  /** The player holds something or lets it go. */
  grip(what: Grip, down: boolean): void {
    if (down) {
      this.walk[what] = true;
      this.due.add(what);
      this.gone.delete(what);
    } else if (this.due.has(what)) this.gone.add(what);
    else this.walk[what] = false;
  }

  /** Puts the handgun into the hand or away. */
  draw(out: boolean): void {
    this.gunOut = out;
    if (!out) {
      this.grip("aim", false);
      this.grip("fire", false);
    }
    this.onChange();
  }

  /** What the player on foot wants now. Among enemies the gun comes out by itself. */
  protected step(): FootWalk {
    const { foot, intruders } = this.now;
    const danger = foot.onFoe || foot.ride !== undefined || intruders;
    if (danger && !this.danger) this.gunOut = true;
    this.danger = danger;
    this.walk.armed = this.gunOut && foot.mayShoot && !foot.seated;
    return this.walk;
  }

  /** The core has heard it. */
  protected stepped(): void {
    for (const g of this.gone) this.walk[g] = false;
    this.due.clear();
    this.gone.clear();
  }

  /** How many boarders fly to this ship or burn through its hull, and how soon the first is there, s. */
  get boarders(): { count: number; pod: boolean; inS?: number; burnt?: number; id: number } | undefined {
    const all = boardersOf(this);
    if (all.length === 0) return undefined;
    const [first] = all;
    const at = this.view.missiles.find((m) => m.id === first.id);
    return { count: all.length, pod: first.pod, id: first.id, inS: at?.timeToGoS, burnt: first.flying ? undefined : first.burnt };
  }

  /** The enemy ship one could send boarders to: the chosen one, else the nearest. */
  get prey(): number | undefined {
    const { target } = this;
    const own = this.view.position;
    const ready = this.now.ships.filter((s) => s.canBoard);
    if (ready.some((s) => s.id === target)) return target;
    const far = (p: Vector) => Math.hypot(p.x - own.x, p.y - own.y, p.z - own.z);
    return ready.sort((a, b) => far(a.position) - far(b.position))[0]?.id;
  }

  /** The player may leave the seat: not in school, nor in the docking task. */
  get mayWalk(): boolean {
    return this.manned && this.pilot && this.lesson === undefined;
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
    if (input.missile && !this.inputs.of(source).missile && this.armed) this.fire();
    const stopped = this.stopping;
    this.inputs.set(source, input);
    this.decoyAsked ||= input.decoy;
    // The weapons may be used while the pilot flies; everything else takes over.
    // Whoever steers takes the nose from the computer for good, or it would turn back as soon as the stick is let go.
    if (this.orders.pointing !== SortiePointing.Free && Math.max(Math.abs(input.yaw), Math.abs(input.pitch)) > BY_HAND) {
      this.order({ pointing: SortiePointing.Free });
    }
    if (this.orders.autopilot && !isIdle({ ...input, decoy: false, fire: false, missile: false })) this.order({ autopilot: false });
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
    if (o.autopilot || o.berth) {
      this.inputs.release();
      if (!this.now.threatened) this.picked = stationKey(this.now.goal);
    }
    // Both turn the nose: the way into the port comes first.
    Object.assign(this.orders, o, o.berth && { pointing: SortiePointing.Free });
    this.onChange();
  }

  setWarp(x: number): void {
    this.warp = x;
    this.onChange();
  }

  /** Chooses an enemy, a drone, a ship or its boarders: the guns take it first, and the next missile is for it, too. Once more, and it is neither. */
  mark(id: number): void {
    const key = this.keyOf(id);
    if (this.picked === key && this.marked.delete(id)) this.picked = undefined;
    else {
      this.marked.add(id);
      this.picked = key;
    }
    this.onChange();
  }

  private keyOf(id: number): string {
    return `craft:${this.now.boats.some((b) => b.id === id) ? "pod" : this.view.drones.some((d) => d.id === id) ? "drone" : "ship"}-${id}`;
  }

  /** What the nose can be turned to: what is chosen, else the enemy the guns would take. */
  get heading(): string | undefined {
    if (markOf(this, this.picked)) return this.picked;
    const { aim } = this.view;
    return this.armed && aim && (!this.hunt || hunted(this.hunt)) ? this.keyOf(aim.id) : undefined;
  }

  /** Chooses anything in sight by its name on the map, or nothing. A station becomes the one the ship's pilot flies to,
   *  unless another one has already been asked for a port. */
  pick(key: string | undefined): void {
    if (key === undefined) this.marked.clear();
    this.picked = key;
    const station = key === undefined ? undefined : stationOf(key);
    if (station !== undefined && station !== this.now.goal && this.pilot && this.lesson === undefined
      && this.now.clearance === SortieClearance.None && STATIONS_AT[this.now.body].includes(station)) this.aimFor(station);
    this.onChange();
  }

  /** Whether the station the ship's pilot would fly to is what the player has chosen. */
  get seeks(): boolean {
    return this.picked !== undefined && this.picked === stationKey(this.now.goal);
  }

  /** Whether a station would hear a call. */
  hears(station: SortieStation): boolean {
    return inCall(this.now, station);
  }

  /** Permission to dock was given before the player could ask for it: then that station is chosen from the start.
   *  Otherwise nothing is, also after undocking. */
  protected expected(): void {
    if (this.running && this.now.clearance !== SortieClearance.None) this.picked = stationKey(this.now.goal);
  }

  /** The nose goes to it and stays there; again, and it is free. */
  align(): void {
    const { heading } = this;
    if (this.orders.pointing === SortiePointing.Mark) this.order({ pointing: SortiePointing.Free });
    else if (heading !== undefined) {
      this.picked = heading;
      this.order({ pointing: SortiePointing.Mark });
    }
  }

  /** The number of the chosen ship, drone, pod or civil vessel, if it is one. */
  get target(): number | undefined {
    const mark = markOf(this, this.picked);
    if (!mark || SortieMark.Station.instanceOf(mark)) return undefined;
    if (SortieMark.Ship.instanceOf(mark)) return mark.inner.id;
    return this.now.traffic.find((v) => v.number === mark.inner.number)?.id;
  }

  /** One missile for every marked target; without a mark for the chosen one, else the first in reach, else straight
   *  ahead. The guns keep theirs. */
  fire(): void {
    const ready = this.now.targets;
    const { target } = this;
    const chosen = ready.filter((id) => this.marked.has(id));
    const next = target !== undefined && ready.includes(target) ? [target] : ready.slice(0, 1);
    for (const id of chosen.length > 0 ? chosen : next) this.launch(id);
    // Not where one still learns to aim, nor where silence counts.
    if (ready.length === 0 && !this.lesson && !this.hunt) this.launch(0);
    this.marked.clear();
  }

  /** All sources of input together. `taken`: a decoy that was asked for is dropped with this. */
  protected controls(taken: boolean): CombatControls {
    const controls = { ...this.inputs.all, autopilot: false, target: this.target ?? 0 };
    controls.decoy ||= this.decoyAsked;
    controls.decoy &&= this.armed;
    controls.fire &&= this.armed;
    if (taken) this.decoyAsked = false;
    return controls;
  }

  protected ordersNow(): SortieOrders {
    // The nose follows whatever is marked now; without a mark it is free again.
    this.orders.mark = markOf(this, this.picked);
    if (this.orders.pointing === SortiePointing.Mark && !this.orders.mark) this.order({ pointing: SortiePointing.Free });
    return { ...this.orders, defence: this.armed && this.guns };
  }

  /** The flight has begun or ended: nothing that was ordered goes on. */
  protected arrive(): void {
    Object.assign(this.orders, { berth: false, autopilot: false, pointing: SortiePointing.Free });
    this.inputs.release();
    this.warp = 1;
    this.marked.clear();
    this.staying = false;
    if (this.running) this.lastWords.clear();
    else this.picked = undefined;
    this.expected();
    this.onChange();
  }
}
