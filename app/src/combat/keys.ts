// Keyboard and gamepad for the fight. Plain logic, testable without a browser.
import { type PadState, soften } from "@/flight/keys";

import { type CombatInput, IDLE } from "./session";

const KEYS: Record<string, Partial<CombatInput>> = {
  KeyW: { boost: true }, KeyS: { brake: true }, KeyA: { right: -1 }, KeyD: { right: 1 },
  KeyR: { up: 1 }, KeyF: { up: -1 },
  ArrowLeft: { yaw: -1 }, ArrowRight: { yaw: 1 }, ArrowUp: { pitch: 1 }, ArrowDown: { pitch: -1 },
  Space: { decoy: true }, ShiftLeft: { drift: true }, ShiftRight: { drift: true }, KeyE: { fire: true },
};

export const isCombatKey = (code: string) => code in KEYS;

/** Input of all keys held down. */
export function combatKeys(held: ReadonlySet<string>): CombatInput {
  const out = { ...IDLE };
  for (const code of held) {
    const k = KEYS[code];
    if (!k) continue;
    out.yaw += k.yaw ?? 0;
    out.pitch += k.pitch ?? 0;
    out.right += k.right ?? 0;
    out.up += k.up ?? 0;
    out.boost ||= !!k.boost;
    out.brake ||= !!k.brake;
    out.drift ||= !!k.drift;
    out.decoy ||= !!k.decoy;
    out.fire ||= !!k.fire;
  }
  return out;
}

/** Standard mapping: left stick dodges, right stick turns, triggers full thrust and brake,
 *  A decoy, B or left shoulder drift, right shoulder fire. */
export function combatPad(p: PadState): CombatInput {
  const b = (i: number) => (p.buttons[i]?.value ?? 0) > 0.4;
  const a = (i: number) => soften(p.axes[i] ?? 0);
  return {
    right: a(0), up: -a(1) || 0, yaw: a(2), pitch: -a(3) || 0,
    boost: b(7), brake: b(6), decoy: b(0), drift: b(1) || b(4), fire: b(5),
  };
}
