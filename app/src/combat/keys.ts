// Keyboard and gamepad for flight and fight. Plain logic, testable without a browser.
import { type CombatInput, IDLE } from "./session";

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

/** Keys that mean the same with lever and assistant. */
const KEYS: Record<string, Partial<CombatInput>> = {
  KeyA: { right: -1 }, KeyD: { right: 1 }, KeyR: { up: 1 }, KeyF: { up: -1 }, KeyT: { forward: 1 }, KeyG: { forward: -1 },
  KeyQ: { roll: -1 }, KeyE: { roll: 1 }, KeyX: { stop: true },
  ArrowLeft: { yaw: -1 }, ArrowRight: { yaw: 1 }, ArrowUp: { pitch: 1 }, ArrowDown: { pitch: -1 },
  Space: { decoy: true }, KeyV: { missile: true }, KeyZ: { fire: true },
};
const ASSIST: Record<string, Partial<CombatInput>> = {
  KeyW: { boost: true }, KeyS: { brake: true }, ShiftLeft: { drift: true }, ShiftRight: { drift: true },
};
/** With the lever W and S move it (see `leverKeys`) and Shift is full thrust while held. */
const LEVER: Record<string, Partial<CombatInput>> = { KeyW: {}, KeyS: {}, ShiftLeft: { boost: true }, ShiftRight: { boost: true } };

export const isCombatKey = (code: string) => code in KEYS || code in ASSIST;

/** Input of all keys held down. */
export function combatKeys(held: ReadonlySet<string>, lever = false): CombatInput {
  const out = { ...IDLE };
  for (const code of held) {
    for (const [k, v] of Object.entries(KEYS[code] ?? (lever ? LEVER : ASSIST)[code] ?? {})) {
      const key = k as keyof CombatInput;
      if (typeof v === "boolean") (out[key] as boolean) ||= v;
      else (out[key] as number) += v as number;
    }
  }
  return out;
}

/** Which way the keyboard moves the lever: 1, 0 or -1. */
export const leverKeys = (held: ReadonlySet<string>) => Number(held.has("KeyW")) - Number(held.has("KeyS"));

/** Standard mapping: left stick thrusters, right stick turns, A decoy, right shoulder guns, X a missile. With
 *  the assistant the triggers are full thrust and brake and B or the left shoulder drifts; with
 *  the lever the right trigger is the main engine, the left one stops the ship and the D-pad
 *  rolls and pushes ahead and back. */
export function combatPad(p: PadState, lever = false): CombatInput {
  const v = (i: number) => p.buttons[i]?.value ?? 0;
  const b = (i: number) => v(i) > 0.4;
  const a = (i: number) => soften(p.axes[i] ?? 0);
  const sticks = { ...IDLE, right: a(0), up: -a(1) || 0, yaw: a(2), pitch: -a(3) || 0, decoy: b(0), fire: b(5), missile: b(2) };
  if (!lever) return { ...sticks, boost: b(7), brake: b(6), drift: b(1) || b(4) };
  return {
    ...sticks, throttle: v(7) > 0.05 ? v(7) : 0, stop: b(6),
    forward: Number(b(12)) - Number(b(13)), roll: Number(b(15)) - Number(b(14)),
  };
}
