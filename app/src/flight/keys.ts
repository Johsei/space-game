// Keyboard and gamepad for the flight mode. Only turns keys into input; plain logic, testable
// without a browser.
import type { Input } from "./session";

/** Single key presses besides the axes. */
export type Action = "target" | "brake" | "dock" | "assist" | "autopilot" | "camera" | "undock";

const ACTIONS: Record<string, Action> = {
  KeyT: "target", KeyB: "brake", KeyG: "dock", KeyX: "assist", KeyP: "autopilot", KeyC: "camera", Enter: "undock",
};

const AXES: Record<string, Partial<Input>> = {
  KeyW: { forward: 1 }, KeyS: { forward: -1 }, KeyD: { right: 1 }, KeyA: { right: -1 },
  KeyR: { up: 1 }, KeyF: { up: -1 }, KeyE: { roll: 1 }, KeyQ: { roll: -1 },
  ArrowRight: { yaw: 1 }, ArrowLeft: { yaw: -1 }, ArrowUp: { pitch: 1 }, ArrowDown: { pitch: -1 },
  ShiftLeft: { main: true }, ShiftRight: { main: true },
};

export function keyAction(code: string): Action | undefined {
  return ACTIONS[code];
}

export function isAxisKey(code: string): boolean {
  return code in AXES;
}

/** Input of all keys held down. */
export function keyInput(held: ReadonlySet<string>): Input {
  const out: Input = { forward: 0, up: 0, right: 0, roll: 0, yaw: 0, pitch: 0, main: false };
  for (const code of held) {
    const a = AXES[code];
    if (!a) continue;
    for (const k of ["forward", "up", "right", "roll", "yaw", "pitch"] as const) out[k] += a[k] ?? 0;
    if (a.main) out.main = true;
  }
  return out;
}

export interface PadState {
  axes: readonly number[];
  buttons: readonly { pressed: boolean; value: number }[];
}

/** Without the play of worn sticks, and gentler near the middle. */
export function soften(x: number): number {
  const dead = 0.12;
  const a = Math.abs(x);
  if (!(a > dead)) return 0;
  const t = Math.min(1, (a - dead) / (1 - dead));
  return Math.sign(x) * t * (0.35 + 0.65 * t);
}

/** Standard mapping: left stick sideways and up, right stick turns, triggers forward and back,
 *  shoulder buttons roll, A main engine. */
export function padInput(p: PadState): Input {
  const b = (i: number) => p.buttons[i]?.value ?? 0;
  return {
    right: soften(p.axes[0] ?? 0), up: soften(-(p.axes[1] ?? 0)),
    yaw: soften(p.axes[2] ?? 0), pitch: soften(-(p.axes[3] ?? 0)),
    forward: soften(b(7) - b(6)), roll: b(5) - b(4), main: b(0) > 0.5,
  };
}

/** Buttons that were just pressed: X target, B brake, Y dock, cross up camera, cross down
 *  assist, menu autopilot, view undock. */
export function padActions(now: PadState, before: ReadonlySet<number>): { actions: Action[]; held: Set<number> } {
  const map: Record<number, Action> = {
    2: "target", 1: "brake", 3: "dock", 12: "camera", 13: "assist", 9: "autopilot", 8: "undock",
  };
  const held = new Set<number>();
  const actions: Action[] = [];
  now.buttons.forEach((b, i) => {
    if (!b.pressed) return;
    held.add(i);
    if (!before.has(i) && map[i]) actions.push(map[i]);
  });
  return { actions, held };
}
