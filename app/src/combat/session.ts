// What a hand asks for, and what the picture of a fight needs. No physics here.
import type { CombatControls, CombatEvent, CombatScene, CombatView, ScarView } from "@/core/combat";
import type { Quaternion, Vector } from "@/core/pilot";

/** What one source of input asks for; sticks from -1 to 1. `fire` is the point defence by hand, as long as it is held;
 *  `missile` sends one when it is pressed. */
export type CombatInput = Omit<CombatControls, "autopilot" | "target"> & { missile: boolean };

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
  /** What hits have left on a ship, see `CombatView.worn`. */
  scars(id: number): ScarView[];
  advance(dt: number): Moment;
}
