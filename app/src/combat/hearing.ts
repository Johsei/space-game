// What the player's character hears (E-072), and by which way: through the air around them, through what they touch, or
// from a loudspeaker. Space is silent. The camera does not matter: nothing here knows about it. The sounds themselves
// are made in sound.ts.
import { type CombatEvent, CombatHappening, CrewGear } from "@/core/combat";
import {
  factsOf, type FloorPlan, type FootView, type NearPerson, PersonDoing, PersonRole, quarterPlan, RoomKind, SortiePhase, type SortieShip, SortieStation, stationPlan, shipPlan,
} from "@/core/sortie";
import type { Flight } from "@/flight/flight";
import { outdoors } from "@/flight/roll";

const G = 9.80665;

/** `air`: only where there is air. `hull`: what one touches; dull without air. `radio`: a loudspeaker on board or in the suit. */
export type Through = "air" | "hull" | "radio";

export type Sound =
  // The hull is hit, or something of the ship breaks
  | "hit" | "round" | "ram" | "wreck" | "crack" | "burst" | "groan"
  // The ship works
  | "launch" | "pod" | "latch" | "through" | "clamp" | "release" | "bump" | "lift"
  // On foot
  | "step" | "boot" | "grass" | "rung" | "door" | "shot" | "recoil" | "chip" | "magazine" | "struck" | "breath"
  // The ship's computer
  | "tone-hit" | "tone-kill" | "tone-fault" | "tone-air" | "tone-crew" | "tone-boarding" | "tone-boarders" | "tone-missile" | "tone-near" | "tone-near-late"
  | "tone-taken" | "tone-lost" | "tone-hull" | "tone-aim" | "tone-down" | "tone-struck";

export interface Cue {
  sound: Sound;
  through: Through;
  /** 1 is as loud as it gets, right beside it. */
  loud: number;
}

/** Where the character's ears are. */
export interface Ears {
  /** The ship they are on board of; none in a station or on the way to another ship. */
  ship?: number;
  /** That is the player's own. */
  home: boolean;
  station?: SortieStation;
  /** Among trees and meadows, inside of Tidewater. */
  park: boolean;
  /** In a pod or suit between the ships. */
  ride?: "pod" | "suit";
  /** Air around the head, share of the usual. In the suit there is none outside. */
  air: number;
  /** The helmet is closed. */
  sealed: boolean;
}

/** What goes on without a break, each 0 to 1 unless it says otherwise. */
export interface Hum {
  /** Main engine, g. */
  engine: number;
  /** Small thrusters. */
  jets: number;
  guns: number;
  /** Ventilation and pumps. */
  fans: number;
  /** The deep tone of a station that turns. */
  station: number;
  /** Wind in the trees of Tidewater. */
  park: number;
  /** Clamps that draw the ship in, and the lift. */
  motor: number;
  /** A capsule under way. */
  rail: number;
  /** Boarders burn through the hull. */
  cutter: number;
  /** Air that escapes. */
  leak: number;
}

/** How a way sounds: how loud, and the highest tone that comes through, Hz. */
export interface Way {
  gain: number;
  hz: number;
}

export interface Heard {
  ways: Record<Through, Way>;
  hum: Hum;
  cues: Cue[];
}

const NONE: Hum = { engine: 0, jets: 0, guns: 0, fans: 0, station: 0, park: 0, motor: 0, rail: 0, cutter: 0, leak: 0 };
const OPEN_HZ = 16_000;
/** Bones and boots carry only what is deep, and a closed helmet takes away what is high. */
const TOUCH_HZ = 320;
const HELMET_HZ = 2_200;
/** Doors open for somebody this near, m; as in the core. */
const DOOR_OPENS = 2.1;
/** Steps of others and doors are lost in the hum of the ship from here on, m. */
const FAR_STEP = 9;
const FAR_DOOR = 14;
const RUNG = 0.3;
/** Turning up so fast takes all thrusters, rad/s². */
const FULL_TWIST = 1;

export function earsOf({ now }: Pick<Flight, "now">): Ears {
  const { foot, fight } = now;
  const [here] = foot.places;
  const ride = foot.ride && (foot.ride.pod ? "pod" : "suit");
  if (ride) return { home: false, park: false, ride, air: ride === "pod" ? 1 : 0, sealed: true };
  if (foot.seated || foot.atHome) return { ship: fight.id, home: true, park: false, air: fight.damage.air, sealed: fight.crew.gear === CrewGear.Sealed };
  if (here?.station !== undefined) return { home: false, station: here.station, park: here.quarter && outdoors(foot.at), air: 1, sealed: false };
  const on = now.ships.find((s) => s.id === here?.ship);
  return { ship: here?.ship, home: false, park: false, air: on?.damage.air ?? 1, sealed: foot.onFoe };
}

export function waysOf(e: Ears): Record<Through, Way> {
  const air = Math.min(1, Math.max(0, e.air));
  // Thin air carries less, and less of what is high.
  const hz = Math.min(e.sealed ? HELMET_HZ : OPEN_HZ, TOUCH_HZ * (OPEN_HZ / TOUCH_HZ) ** Math.sqrt(air));
  const dull = e.sealed ? 0.6 : 1;
  return {
    air: { gain: air < 0.01 ? 0 : Math.sqrt(air) * dull, hz },
    hull: { gain: 0.6 + 0.4 * Math.sqrt(air) * dull, hz },
    // In a station nobody tells what goes on at the own ship.
    radio: { gain: e.station === undefined ? 1 : 0, hz: OPEN_HZ },
  };
}

/** The list: what of an event reaches the ears. `me` is the player's own ship. What happens elsewhere is not heard, however
 *  near and however large; at most the ship's computer tells of it, and that sounds like a computer. */
export function cuesOf(e: Pick<CombatEvent, "what" | "to" | "by">, ears: Ears, me: number): Cue[] {
  const here = ears.ship !== undefined && e.to === ears.ship;
  const ours = e.to === me;
  const byUs = e.by === me;
  const cue = (yes: boolean, sound: Sound, through: Through, loud = 1): Cue[] => (yes ? [{ sound, through, loud }] : []);
  switch (e.what) {
    case CombatHappening.MissileHit:
      return [...cue(here, "hit", "hull"), ...cue(!ours && byUs, "tone-hit", "radio")];
    case CombatHappening.RoundHit:
      return cue(here, "round", "hull");
    case CombatHappening.Rammed:
      return cue(here, "ram", "hull");
    case CombatHappening.ShipDown:
      return [...cue(here, "wreck", "hull"), ...cue(!ours && byUs, "tone-kill", "radio")];
    case CombatHappening.JetOut:
    case CombatHappening.EngineOut:
    case CombatHappening.GunOut:
    case CombatHappening.TubeOut:
    case CombatHappening.TankHit:
      return [...cue(here, "crack", "hull"), ...cue(ours, "tone-fault", "radio")];
    case CombatHappening.Breach:
      return [...cue(here, "burst", "air"), ...cue(ours, "tone-air", "radio")];
    case CombatHappening.CrewHit:
    case CombatHappening.CrewOut:
      return cue(ours, "tone-crew", "radio");
    case CombatHappening.Struck:
      return cue(byUs, "tone-struck", "radio");
    case CombatHappening.Boarding:
      // It leaves its hangar: heard in that ship, and in the pod itself.
      return [...cue(e.by === ears.ship || (byUs && ears.ride !== undefined), "pod", "hull"), ...cue(ours && !byUs, "tone-boarding", "radio")];
    case CombatHappening.Latched:
      return cue(here || (byUs && ears.ride !== undefined), "latch", "hull");
    case CombatHappening.BrokenIn:
      return cue(here || (byUs && ears.ride !== undefined), "through", "hull");
    case CombatHappening.Taken:
      return [...cue(byUs, "tone-taken", "radio"), ...cue(ours && !byUs, "tone-lost", "radio")];
    case CombatHappening.MissilesLaunched:
      // The own ship tells by its tubes.
      return [...cue(ears.ship !== me && e.by === ears.ship, "launch", "hull"), ...cue(ours, "tone-missile", "radio")];
    default:
      return [];
  }
}

const PLANS = new Map<string, { x: number; y: number; z: number }[]>();

/** The middles of all doors of the place where the player is. */
function doorsOf({ places: [here] }: FootView): { key: string; doors: { x: number; y: number; z: number }[] } | undefined {
  if (!here) return undefined;
  const key = here.station !== undefined ? `${here.station}/${here.quarter}` : `ship-${here.model}`;
  let doors = PLANS.get(key);
  if (!doors) {
    const plan: FloorPlan | undefined = here.station !== undefined ? (here.quarter ? quarterPlan() : stationPlan(here.station)) : here.model !== undefined ? shipPlan(here.model) : undefined;
    doors = [];
    for (const a of plan?.areas ?? []) {
      if (a.kind !== RoomKind.Door) continue;
      const [x, y, z] = [(a.start.x + a.end.x) / 2, (a.start.y + a.end.y) / 2, (a.start.z + a.end.z) / 2];
      for (let k = 0; k < plan!.ways; k++) {
        const [c, s] = [Math.cos((2 * Math.PI * k) / plan!.ways), Math.sin((2 * Math.PI * k) / plan!.ways)];
        doors.push({ x: x * c + z * s, y, z: z * c - x * s });
      }
    }
    PLANS.set(key, doors);
  }
  return { key: `${key}/${here.ship ?? ""}`, doors };
}

const far = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** Steps for a second, times π: as the weapon sways (bridge.ts). */
const cadence = (pace: number) => (pace > 0.25 ? 5.2 + 1.5 * pace : 0);

/** Listens to a flight, picture by picture. */
export class Hearing {
  private t = 0;
  private tubes?: number;
  private rate = { x: 0, y: 0, z: 0 };
  private jets = 0;
  private on?: number;
  private clamps?: number;
  private bumped?: number;
  private loading = false;
  private riding = false;
  private tripOpen?: boolean;
  private climbed?: number;
  private doors?: { key: string; open: Set<number> };
  private readonly strides = new Map<number | "me", number>();
  private readonly feet = new Map<number | "me", number>();
  private warnAt = 0;
  private boardAt = 0;
  private creakAt = 0;
  private breathAt = 0;

  /** `dt` seconds after the last time. */
  hear(session: Pick<Flight, "now" | "shots" | "boarders" | "paused" | "waiting" | "alone" | "warp"> & Partial<Pick<Flight, "bodies">>, events: readonly CombatEvent[], dt: number): Heard {
    this.t += dt;
    const { now } = session;
    const { foot, fight } = now;
    const ears = earsOf(session);
    const ways = waysOf(ears);
    const cues = events.flatMap((e) => cuesOf(e, ears, fight.id));
    const still = session.alone && (session.paused || session.waiting);
    const gone = ears.home && now.phase !== SortiePhase.Free && now.phase !== SortiePhase.Docked;
    // Nothing goes on, or a hundred times too fast to listen to.
    if (still || gone || session.warp !== 1) {
      this.tubes = this.clamps = this.bumped = undefined;
      return { ways, hum: { ...NONE, fans: still || gone ? 0 : ears.air }, cues: gone ? cues : [] };
    }
    this.ship(session, ears, cues);
    this.warn(session, cues);
    this.walk(session, ears, cues, dt);
    return { ways, hum: this.hum(session, ears, dt), cues };
  }

  private hum({ now }: Pick<Flight, "now">, ears: Ears, dt: number): Hum {
    const { foot, fight, boats } = now;
    const hum = { ...NONE };
    const own = { ...fight, model: now.model };
    const on: Pick<SortieShip, "thrust" | "engineMPerS2" | "rate" | "guns" | "damage" | "model"> | undefined = ears.home ? own : now.ships.find((s) => s.id === ears.ship);
    if (on) {
      hum.engine = on.engineMPerS2 / G;
      const { thrust: a, rate: w } = on;
      const push = Math.hypot(a.x - on.engineMPerS2, a.y, a.z) / factsOf(on.model).sideMPerS2;
      const twist = this.on === ears.ship && dt > 0 ? far(w, this.rate) / dt / FULL_TWIST : 0;
      // The core moves in steps, not in pictures: without this the thrusters would crackle.
      this.jets += (Math.min(1, push + twist) - this.jets) * Math.min(1, dt / 0.06);
      this.rate = { x: w.x, y: w.y, z: w.z };
      hum.jets = this.jets < 0.04 ? 0 : this.jets;
      hum.guns = on.guns.some((g) => g.firing) ? 1 : 0;
      hum.fans = 1;
      hum.leak = on.damage.breached && on.damage.air > 0.02 ? Math.min(1, on.damage.air) : 0;
      if (ears.home) hum.motor = now.clamps > 0 && now.clamps < 1 ? 1 : 0;
    } else this.jets = 0;
    this.on = ears.ship;
    if (ears.ride) {
      hum.jets = Math.abs(boats.find((b) => b.id === foot.ride!.id)?.push ?? 0);
      hum.fans = ears.ride === "pod" ? 0.6 : 0;
      hum.cutter = foot.ride!.burnt !== undefined && foot.ride!.burnt < 1 ? 1 : 0;
    } else if (boats.some((b) => !b.flying && b.on === ears.ship && b.burnt > 0 && b.burnt < 1)) hum.cutter = 1;
    if (ears.station !== undefined) {
      hum.park = ears.park ? 1 : 0;
      hum.fans = ears.park ? 0.15 : 0.8;
      hum.station = ears.park ? 0.3 : 1;
    }
    // The cab: a motor that works harder the faster it goes.
    if (foot.riding && !foot.atLadder) hum.motor = Math.max(hum.motor, Math.min(1, 0.3 * Math.abs(foot.velocity.y)));
    if (foot.trip) {
      const { leftS, lastsS } = foot.trip;
      hum.rail = Math.sin(Math.PI * Math.min(1, Math.max(0, 1 - leftS / lastsS))) ** 0.5;
      hum.park = 0;
    }
    return hum;
  }

  /** What the own ship does without an event. */
  private ship({ now }: Pick<Flight, "now">, ears: Ears, cues: Cue[]): void {
    const { fight } = now;
    const heard = (yes: boolean, sound: Sound, loud = 1) => yes && ears.home && cues.push({ sound, through: "hull", loud });
    heard(this.tubes !== undefined && fight.tubesLeft < this.tubes, "launch");
    this.tubes = fight.tubesLeft;
    if (this.clamps !== undefined) {
      heard(now.clamps >= 1 && this.clamps < 1, "clamp");
      heard(now.clamps < 1 && this.clamps >= 1, "release");
    }
    this.clamps = now.clamps;
    heard(this.bumped !== undefined && now.bumpMPerS > this.bumped + 0.01, "bump", Math.min(1, 0.3 + now.bumpMPerS / 2));
    this.bumped = now.bumpMPerS;
    // A hull that will not bear another hit complains.
    if (fight.hull > 0 && fight.hull < 0.35 && this.t > this.creakAt) {
      heard(true, "groan", 0.4);
      cues.push({ sound: "tone-hull", through: "radio", loud: 1 });
      this.creakAt = this.t + 3.2;
    }
  }

  private warn(session: Pick<Flight, "now" | "boarders">, cues: Cue[]): void {
    const { fight, phase } = session.now;
    if (phase !== SortiePhase.Free) return;
    // The nearer the missile, the faster the warning.
    const first = Math.min(...fight.missiles.filter((m) => m.flag && !m.pod && !m.suit).map((m) => m.timeToGoS ?? 99));
    if (first < 9 && this.t > this.warnAt) {
      cues.push({ sound: first < 3 ? "tone-near-late" : "tone-near", through: "radio", loud: 1 });
      this.warnAt = this.t + Math.max(0.1, first * 0.11);
    }
    const b = session.boarders;
    if (b && this.t > this.boardAt) {
      cues.push({ sound: "tone-boarders", through: "radio", loud: 1 });
      this.boardAt = this.t + (b.burnt === undefined ? 2.2 : 1.1);
    }
  }

  private walk(session: Pick<Flight, "now" | "shots"> & Partial<Pick<Flight, "bodies">>, ears: Ears, cues: Cue[], dt: number): void {
    const { now: { foot, fight }, shots } = session;
    const add = (sound: Sound, through: Through, loud = 1) => cues.push({ sound, through, loud });
    for (const s of shots) {
      const d = s.mine ? 0 : far(s.start, foot.at);
      const loud = 1 / (1 + d / 7);
      add("shot", "air", loud);
      if (s.mine) add("recoil", "hull");
      if (s.hitMe) add("struck", "hull");
      else if (s.mine && s.hit) add(s.down || s.head ? "tone-down" : "tone-aim", "radio");
      else if (!s.hit && d < 14) add("chip", "air", loud);
    }
    // A click as the magazine goes out, one as it goes in
    const loading = foot.loading !== undefined;
    if (loading !== this.loading) add("magazine", "hull");
    this.loading = loading;

    if (ears.sealed && this.t > this.breathAt) {
      const pace = foot.seated ? fight.strain : Math.min(1, Math.hypot(foot.velocity.x, foot.velocity.z) / 5);
      add("breath", "radio", 0.5 + 0.5 * pace);
      this.breathAt = this.t + 4.4 - 2.4 * pace;
    }

    // The lift jerks as it starts and stops. Its doors close before and open after that, like those of a capsule.
    const riding = foot.riding && !foot.atLadder && Math.abs(foot.velocity.y) > 0.01;
    if (riding !== this.riding) add("lift", "hull");
    this.riding = riding;
    const open = foot.trip ? foot.trip.open > 0.5 : foot.cab && foot.cab.shut < 0.5;
    if (open !== undefined && this.tripOpen !== undefined && open !== this.tripOpen) add("door", "air");
    this.tripOpen = open;

    const climbed = foot.climbsUp === undefined ? undefined : Math.floor(foot.at.y / RUNG);
    if (climbed !== undefined && this.climbed !== undefined && climbed !== this.climbed) add("rung", "hull", 0.7);
    this.climbed = climbed;
    this.steps(session, ears, add, dt);
    this.slide(foot, add);
  }

  private steps({ now: { foot, fight: { id: own } }, bodies }: Pick<Flight, "now"> & Partial<Pick<Flight, "bodies">>, ears: Ears, add: (s: Sound, t: Through, loud?: number) => void, dt: number): void {
    /** Whether a foot has come down: the one to be seen, if there is one. */
    const falls = (who: number | "me", pace: number, seen?: { steps: number }): boolean => {
      if (seen) {
        const last = this.feet.get(who);
        this.feet.set(who, seen.steps);
        return last !== undefined && seen.steps > last;
      }
      const was = this.strides.get(who) ?? 0;
      const is = cadence(pace) === 0 ? 0 : was + cadence(pace) * dt;
      this.strides.set(who, is);
      return Math.floor(is / Math.PI) > Math.floor(was / Math.PI);
    };
    const sound: Sound = ears.park ? "grass" : foot.booted ? "boot" : "step";
    const free = !foot.seated && !foot.adrift && !foot.riding && foot.climbsUp === undefined && !foot.trip && !foot.ride && foot.upM < 0.05 && foot.outS <= 0;
    const pace = free ? Math.hypot(foot.velocity.x, foot.velocity.z) : 0;
    if (falls("me", pace, bodies?.of(true, own)) && pace > 0) add(sound, "hull", (0.45 + 0.11 * Math.min(5, pace)) * (1 - 0.6 * foot.low));
    // Somebody at the helm does not listen to who walks about behind them; and in a suit there is nobody beside one.
    const near = foot.seated || foot.ride ? [] : foot.people.filter((p) => walks(p) && far(p.at, foot.at) < FAR_STEP);
    for (const p of near) {
      const d = far(p.at, foot.at);
      if (falls(p.id, Math.hypot(p.velocity.x, p.velocity.z), bodies?.of(p.role === PersonRole.Player, p.id))) add(sound, "air", (0.5 * (1 - 0.6 * p.low) * (1 - d / FAR_STEP)) / (1 + d / 2));
    }
    for (const id of this.strides.keys()) if (id !== "me" && !near.some((p) => p.id === id)) this.strides.delete(id);
    for (const id of this.feet.keys()) if (id !== "me" && !near.some((p) => p.id === id)) this.feet.delete(id);
  }

  /** Doors open and close for whoever comes near, as the core has it. */
  private slide(foot: FootView, add: (s: Sound, t: Through, loud?: number) => void): void {
    const place = foot.seated || foot.ride ? undefined : doorsOf(foot);
    if (!place) {
      this.doors = undefined;
      return;
    }
    const there = [foot.at, ...foot.people.filter((p) => !p.seated).map((p) => p.at)];
    const open = new Set<number>();
    place.doors.forEach((d, i) => {
      if (Math.abs(d.y - foot.at.y) < 2.5 && far(d, foot.at) < FAR_DOOR && there.some((p) => Math.abs(p.y - d.y) < 1 && far(p, d) < DOOR_OPENS)) open.add(i);
    });
    const was = this.doors;
    this.doors = { key: place.key, open };
    if (was?.key !== place.key) return;
    for (const i of new Set([...open, ...was.open])) {
      const d = far(place.doors[i], foot.at);
      if (open.has(i) !== was.open.has(i) && d < FAR_DOOR) add("door", "air", 1 / (1 + d / 3));
    }
  }
}

const walks = (p: NearPerson) => !p.adrift && !p.rides && !p.seated && p.climbsUp === undefined && p.health > 0 && p.doing !== PersonDoing.Down;
