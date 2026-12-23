// One fight: hands the player's input to the core in whole steps and gives the picture a moment
// between the last two. No physics here.
import {
  Combat, type CombatControls, type CombatEvent, CombatOutcome, type CombatScene, combatScene, type CombatView, HelmMode, type HelmRules,
} from "@/core/combat";
import type { Quaternion, Vector } from "@/core/pilot";
import { blend, turn } from "@/flight/blend";

/** What one source of input asks for; sticks from -1 to 1. */
export type CombatInput = Omit<CombatControls, "autopilot">;

export const IDLE: CombatInput = {
  yaw: 0, pitch: 0, roll: 0, right: 0, up: 0, forward: 0, throttle: 0,
  halt: false, boost: false, brake: false, drift: false, decoy: false, fire: false,
};

const STICKS = ["yaw", "pitch", "roll", "right", "up", "forward", "throttle"] as const;
const SWITCHES = ["halt", "boost", "brake", "drift", "decoy", "fire"] as const;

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
  private readonly sources = new Map<string, CombatInput>();

  /** A seed for the trial, or a fight that is under way already. `moving`: at the assistant's
   *  cruising speed from the start, otherwise at rest against the orbit. */
  constructor(from: number | Handle, moving = true) {
    this.fight = typeof from === "number" ? Combat.start(from, moving) : from;
    this.view = this.before = this.fight.view();
  }

  setInput(source: string, input: CombatInput): void {
    this.sources.set(source, input);
    this.decoyAsked ||= input.decoy;
    if (this.autopilot && !isIdle(input)) {
      this.autopilot = false;
      this.onChange();
    }
  }

  start(autopilot: boolean): void {
    this.autopilot = autopilot;
    this.running = true;
    this.onChange();
  }

  setAutopilot(on: boolean): void {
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
      const controls = { ...combineInputs([...this.sources.values()]), autopilot: this.autopilot };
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
