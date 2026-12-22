// One flight: keeps the core's state, hands it the player's input in whole steps and gives the
// picture a position between the last two steps. No physics here.
import {
  type FlightCoast, type FlightControls, FlightPointing, type FlightScene, type FlightState, FlightStation, FlightStatus,
  flightAdvance, flightCoast, flightDocked, flightScene, flightUndock, type Quaternion, type Vector,
} from "@/core/pilot";

/** What one source of input (thumb pads, keyboard, gamepad) asks for, all from -1 to 1. */
export interface Input {
  forward: number;
  up: number;
  right: number;
  roll: number;
  /** To the right. */
  yaw: number;
  /** Nose up. */
  pitch: number;
  main: boolean;
}

export const NO_INPUT: Input = { forward: 0, up: 0, right: 0, roll: 0, yaw: 0, pitch: 0, main: false };

/** Adds up several sources, each axis at most 1. */
export function combine(inputs: readonly Input[]): Input {
  const sum = (k: Exclude<keyof Input, "main">) =>
    Math.max(-1, Math.min(1, inputs.reduce((a, i) => a + i[k], 0)));
  return {
    forward: sum("forward"), up: sum("up"), right: sum("right"),
    roll: sum("roll"), yaw: sum("yaw"), pitch: sum("pitch"),
    main: inputs.some((i) => i.main),
  };
}

export function isIdle(i: Input): boolean {
  return !i.main && !i.forward && !i.up && !i.right && !i.roll && !i.yaw && !i.pitch;
}

export interface Leg {
  from: FlightStation;
  seconds: number;
  /** Velocity change spent, m/s. */
  spent: number;
  /** Speed when the latches closed, m/s. */
  touch: number;
  autopilot: boolean;
}

export class FlightSession {
  readonly scene: FlightScene = flightScene();
  state: FlightState;
  assist = true;
  autopilot = false;
  pointing = FlightPointing.Free;
  /** The last completed crossing. */
  leg?: Leg;
  /** Called when something changed that the screen shows as a choice. */
  onChange: () => void = () => {};
  private before: FlightState;
  private rest = 0;
  private start: { steps: number; spent: number; autopilot: boolean } = { steps: 0, spent: 0, autopilot: false };
  private readonly sources = new Map<string, Input>();

  constructor(from: FlightStation = FlightStation.Hochwacht) {
    this.state = this.before = flightDocked(from);
  }

  /** Where the ship goes with all engines off, for as long as the crossing would still take. */
  ahead(): FlightCoast {
    const { position: r, velocity: v } = this.state;
    const goal = this.scene.depot;
    const far = this.state.target === FlightStation.Depot ? Math.hypot(r.x - goal.x, r.y - goal.y, r.z - goal.z) : Math.hypot(r.x, r.y, r.z);
    const time = Math.min(300, Math.max(20, (1.3 * far) / Math.max(1, Math.hypot(v.x, v.y, v.z))));
    return flightCoast(this.state, time / 40, 40);
  }

  setInput(source: string, input: Input): void {
    this.sources.set(source, input);
    if (isIdle(input)) return;
    // Whoever touches the controls flies.
    if (this.autopilot) {
      this.autopilot = false;
      this.onChange();
    }
    const turning = input.roll !== 0 || input.yaw !== 0 || input.pitch !== 0;
    if (turning && this.pointing !== FlightPointing.Free) {
      this.pointing = FlightPointing.Free;
      this.onChange();
    }
  }

  input(): Input {
    return combine([...this.sources.values()]);
  }

  undock(): void {
    if (this.state.status !== FlightStatus.Docked) return;
    this.start = { steps: this.state.steps, spent: this.state.spentMPerS, autopilot: false };
    this.leg = undefined;
    this.pointing = FlightPointing.Free;
    this.state = this.before = flightUndock(this.state);
    this.onChange();
  }

  setPointing(p: FlightPointing): void {
    this.pointing = p;
    this.autopilot = false;
    this.onChange();
  }

  setAssist(on: boolean): void {
    this.assist = on;
    this.onChange();
  }

  setAutopilot(on: boolean): void {
    if (on && this.state.status === FlightStatus.Docked) this.undock();
    this.autopilot = on;
    if (!on) this.pointing = FlightPointing.Free;
    this.onChange();
  }

  /** Lets `dt` seconds pass; answers what to draw. */
  advance(dt: number): { state: FlightState; position: Vector; attitude: Quaternion } {
    const step = this.scene.stepS;
    this.rest += dt;
    const steps = Math.floor(this.rest / step);
    this.rest -= steps * step;
    if (steps > 0) {
      const from = this.state;
      const controls = this.controls();
      if (this.autopilot) this.start.autopilot = true;
      // The last step separately: the picture lies between it and the one before.
      this.before = steps > 1 ? flightAdvance(from, controls, steps - 1) : from;
      this.state = flightAdvance(this.before, controls, 1);
      if (from.status === FlightStatus.Free && this.state.status !== FlightStatus.Free) this.arrived(from.velocity);
    }
    const a = this.state.status === this.before.status ? this.rest / step : 1;
    return {
      state: this.state,
      position: blend(this.before.position, this.state.position, a),
      attitude: turn(this.before.attitude, this.state.attitude, a),
    };
  }

  private arrived(v: Vector): void {
    this.autopilot = false;
    this.pointing = FlightPointing.Free;
    if (this.state.status === FlightStatus.Docked) {
      this.leg = {
        from: this.state.target,
        seconds: (this.state.steps - this.start.steps) * this.scene.stepS,
        spent: this.state.spentMPerS - this.start.spent,
        touch: Math.hypot(v.x, v.y, v.z),
        autopilot: this.start.autopilot,
      };
    }
    this.onChange();
  }

  private controls(): FlightControls {
    const i = this.input();
    return {
      push: { x: i.forward, y: i.up, z: i.right },
      turn: { x: i.roll, y: -i.yaw, z: i.pitch }, // the core counts yaw to the left
      main: i.main,
      assist: this.assist,
      pointing: this.pointing,
      autopilot: this.autopilot,
    };
  }
}

export function blend(a: Vector, b: Vector, t: number): Vector {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
}

/** Between two attitudes one step apart a straight line is as good as an arc. */
export function turn(a: Quaternion, b: Quaternion, t: number): Quaternion {
  const s = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w < 0 ? -1 : 1;
  const q = { ...blend(a, { x: s * b.x, y: s * b.y, z: s * b.z }, t), w: a.w + (s * b.w - a.w) * t };
  const n = Math.hypot(q.x, q.y, q.z, q.w);
  return { x: q.x / n, y: q.y / n, z: q.z / n, w: q.w / n };
}
