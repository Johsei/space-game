// Fingers on the picture: one looks around, two or the wheel zoom, a short tap picks something, a
// finger that rests asks for more.
import { MathUtils } from "three";

import { LONG_PRESS, onceHeld } from "@/flight/fingers";

export interface Look {
  yaw: number;
  pitch: number;
  /** Share of the usual distance. */
  zoom: number;
}

export const STRAIGHT: Look = { yaw: 0, pitch: 0, zoom: 1 };

/** What a mouse does that belongs to the picture alone. */
export interface Mouse {
  /** Whether a click on the picture catches it now. */
  catches: () => boolean;
  press: (button: number, down: boolean) => void;
  /** Share of the usual speed at which one turns, with fingers, too. */
  pace: () => number;
}

export function watchFingers(canvas: HTMLElement, look: () => Look, range: () => [number, number], changed: () => void,
  tapped: (x: number, y: number) => void, rested: (x: number, y: number) => void, mouse?: Mouse): void {
  const turn = (dx: number, dy: number, rad = 0.006) => {
    const l = look();
    const k = rad * (mouse?.pace() ?? 1);
    l.yaw -= dx * k;
    l.pitch = MathUtils.clamp(l.pitch - dy * k, -1.3, 1.3);
    changed();
  };
  // Whoever has a gun in the hand aims with the mouse alone, until Escape.
  const caught = () => mouse !== undefined && document.pointerLockElement === canvas;
  canvas.addEventListener("mousemove", (e) => caught() && turn(e.movementX, e.movementY, 0.0022));
  for (const [kind, down] of [["mousedown", true], ["mouseup", false]] as const) {
    canvas.addEventListener(kind, (e) => caught() && mouse!.press(e.button, down));
  }
  canvas.addEventListener("contextmenu", (e) => mouse?.catches() && e.preventDefault());
  let moved = () => {};
  const place = (e: PointerEvent): [number, number] => {
    const box = canvas.getBoundingClientRect();
    return [e.clientX - box.left, e.clientY - box.top];
  };
  const at = new Map<number, { x: number; y: number }>();
  let way = 0;
  let since = 0;
  const spread = () => {
    const [a, b] = [...at.values()];
    return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
  };
  const zoom = (factor: number) => {
    const l = look();
    l.zoom = MathUtils.clamp(l.zoom * factor, ...range());
    changed();
  };
  canvas.addEventListener("pointerdown", (e) => {
    if (e.pointerType === "mouse" && mouse?.catches()) {
      if (!caught()) void Promise.resolve(canvas.requestPointerLock?.()).catch(() => {});
      return;
    }
    // The first finger on the glass: the browser has kept the end of the others to itself.
    if (e.isPrimary) at.clear();
    if (at.size === 2) return;
    if (at.size === 0) {
      way = 0;
      since = e.timeStamp;
    }
    at.set(e.pointerId, { x: e.clientX, y: e.clientY });
    moved();
    if (at.size === 1) moved = onceHeld(() => way < 8 && rested(...place(e)));
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    const p = at.get(e.pointerId);
    if (!p) return;
    const before = at.size === 2 ? spread() : 0;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    way += Math.hypot(dx, dy);
    p.x = e.clientX;
    p.y = e.clientY;
    if (before) zoom(before / spread());
    else if (way > 8) {
      turn(dx, dy);
    }
  });
  const up = (e: PointerEvent) => {
    moved();
    if (at.delete(e.pointerId) && at.size === 0 && way < 8 && e.timeStamp - since < LONG_PRESS) {
      tapped(...place(e));
    }
  };
  canvas.addEventListener("pointerup", up);
  for (const lost of ["pointercancel", "lostpointercapture"] as const) {
    canvas.addEventListener(lost, (e) => {
      at.delete(e.pointerId);
      moved();
    });
  }
  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    zoom(Math.exp(MathUtils.clamp(e.deltaY, -100, 100) * 0.002));
  }, { passive: false });
}
