// One fight: hands the player's input to the core in whole steps and gives the picture a moment
// between the last two. No physics here.
import {
  Combat, type CombatControls, type CombatEvent, CombatOutcome, type CombatScene, combatScene, type CombatView, HelmMode, type HelmRules,
} from "@/core/combat";
import type { Quaternion, Vector } from "@/core/pilot";
import { blend, turn } from "@/flight/blend";

/** What one source of input asks for; sticks from -1 to 1. `fire` is the point defence by hand, as long as it is held;
 *  `missile` sends one when it is pressed. */
export type CombatInput = Omit<CombatControls, "autopilot"> & { missile: boolean };

export const IDLE: CombatInput = {
  yaw: 0, pitch: 0, roll: 0, right: 0, up: 0, forward: 0, throttle: 0,
  halt: false, stop: false, boost: false, brake: false, drift: false, decoy: false, fire: false, missile: false,
};

const STICKS = ["yaw", "pitch", "roll", "right", "up", "forward", "throttle"] as const;
const SWITCHES = ["halt", "stop", "boost", "brake", "drift", "decoy", "fire", "missile"] as const;

/** Adds up several sources, each stick at most 1. */
export function combineInputs(all: readonly CombatInput[]): CombatInput {
  const out = { ...IDLE };
  for (const i of all) {
    for (const k of STICKS) out[k] = Math.max(-1, Math.min(1, out[k] + i[k]));
    for (const k of SWITCHES) out[k] ||= i[k];
  }
  return out;
}

export const isIdle = (i: CombatInput) => STICKS.every((k) => i[k] === 0) && SWITCHES.every((k) => !i[k]);

/** What one thumb or hand does at a time. */
const HANDS: readonly (keyof CombatInput)[][] = [
  ["right", "up", "forward", "boost", "brake"], ["yaw", "pitch"], ["roll"], ["throttle"], ["drift"], ["halt"],
];

/** Everything that steers at once, and the stop button: it is pressed once, and the ship then
 *  comes to rest by itself until a hand steers anew. A thumb that was already on a stick does not
 *  count, so that one can press stop while the other still steers. */
export class Inputs {
  private readonly sources = new Map<string, CombatInput>();
  private on = false;

  get stopping(): boolean {
    return this.on;
  }

  /** Stop is over; answers whether it was on. */
  release(): boolean {
    const was = this.on;
    this.on = false;
    return was;
  }

  /** What a source asked for last. */
  of(source: string): CombatInput {
    return this.sources.get(source) ?? IDLE;
  }

  set(source: string, input: CombatInput): void {
    const before = this.of(source);
    this.sources.set(source, input);
    if (input.stop && !before.stop) this.on = !this.on;
    else if (HANDS.some((hand) => hand.some((k) => input[k]) && !hand.some((k) => before[k]))) this.on = false;
  }

  /** All sources together. */
  get all(): CombatInput {
    const all = combineInputs([...this.sources.values()]);
    return this.on ? { ...IDLE, stop: true, decoy: all.decoy, fire: all.fire, missile: all.missile } : { ...all, stop: false };
  }
}

/** With the assistant the left thumb does three things: sideways dodges, up is full thrust, down brakes. */
export function thrustThumb(x: number, y: number): Pick<CombatInput, "right" | "boost" | "brake"> {
  // Far up or down wins over a little sideways, so that thrust alone does not drift off.
  const right = Math.abs(x) > 0.25 ? x : 0;
  return { right, boost: y > 0.45, brake: y < -0.45 };
}

export interface Moment {
  view: CombatView;
  position: Vector;
  attitude: Quaternion;
  /** Seconds from this moment to `view`: things there are drawn that much further back. */
  ahead: number;
  /** What happened since the last picture. */
  events: CombatEvent[];
}

/** What the picture of a fight needs. */
export interface FightSource {
  readonly scene: CombatScene;
  readonly view: CombatView;
  readonly running: boolean;
  advance(dt: number): Moment;
}

export type Handle = ReturnType<typeof Combat.start>;

export class CombatSession implements FightSource {
  readonly scene: CombatScene = combatScene();
  view: CombatView;
  autopilot = false;
  /** The clock stands until the player starts. */
  running = false;
  /** The menu is open: the clock waits. */
  paused = false;
  rules: HelmRules = {
    mode: HelmMode.Assist, realisticJets: false, stopTurning: true, manualRoll: false, fine: true, engineBurn: 0, jetBurn: 0,
  };
  /** Called when the screen has to show something else. */
  onChange: () => void = () => {};
  private fight: Handle;
  private before: CombatView;
  private rest = 0;
  /** A tap may begin and end between two pictures; it still counts. */
  private decoyAsked = false;
  private readonly inputs = new Inputs();

  /** A seed for the trial, or a fight that is under way already. `moving`: at the assistant's
   *  cruising speed from the start, otherwise at rest against the orbit. */
  constructor(from: number | Handle, moving = true) {
    this.fight = typeof from === "number" ? Combat.start(from, moving) : from;
    this.view = this.before = this.fight.view();
  }

  setInput(source: string, input: CombatInput): void {
    const stopped = this.stopping;
    this.inputs.set(source, input);
    this.decoyAsked ||= input.decoy;
    const pilot = this.autopilot && !isIdle(input);
    if (pilot) this.autopilot = false;
    if (pilot || this.stopping !== stopped) this.onChange();
  }

  /** The ship is coming to rest by itself. */
  get stopping(): boolean {
    return this.inputs.stopping;
  }

  /** A hand is on the lever, wherever it stands: the ship does nothing by itself any more. */
  takeOver(): void {
    if (!this.inputs.release() && !this.autopilot) return;
    this.autopilot = false;
    this.onChange();
  }

  start(autopilot: boolean): void {
    this.autopilot = autopilot;
    this.running = true;
    this.onChange();
  }

  setAutopilot(on: boolean): void {
    if (on) this.inputs.release();
    this.autopilot = on;
    this.onChange();
  }

  /** Lets `dt` seconds pass; answers what to draw. */
  advance(dt: number): Moment {
    const step = this.scene.stepS;
    const events: CombatEvent[] = [];
    if (this.running && !this.paused) {
      this.rest += dt;
      const steps = Math.floor(this.rest / step);
      this.rest -= steps * step;
      const controls = { ...this.inputs.all, autopilot: this.autopilot };
      controls.decoy ||= this.decoyAsked;
      if (steps > 0) this.decoyAsked = false;
      // The last step separately: the picture lies between it and the one before.
      if (steps > 1) this.move(controls, steps - 1, events);
      if (steps > 0) this.move(controls, 1, events);
      if (this.view.outcome !== CombatOutcome.Fighting) {
        this.running = false;
        this.autopilot = false;
        this.onChange();
      }
    }
    const t = this.running ? this.rest / step : 1;
    return {
      view: this.view,
      position: blend(this.before.position, this.view.position, t),
      attitude: turn(this.before.attitude, this.view.attitude, t),
      ahead: (1 - t) * step,
      events,
    };
  }

  private move(controls: CombatControls, steps: number, events: CombatEvent[]): void {
    const next = this.fight.advance(controls, this.rules, steps);
    (this.fight as { uniffiDestroy?: () => void }).uniffiDestroy?.();
    this.fight = next;
    this.before = this.view;
    this.view = next.view();
    events.push(...this.view.events);
  }
}
