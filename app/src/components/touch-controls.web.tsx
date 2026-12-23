// Thumb pads and buttons on plain pointer events. React Native's press handling follows only
// one finger at a time; flying needs two thumbs at once.
import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from "react";

import { soften } from "@/combat/keys";
import { colors } from "@/theme";

import type { ThrottleLeverProps, ThumbPadProps, ThumbZoneProps, TouchButtonProps } from "./touch-controls";

export type { ThrottleLeverProps, ThumbPadProps, ThumbZoneProps, TouchButtonProps } from "./touch-controls";

const BASE: CSSProperties = {
  touchAction: "none", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none",
  boxSizing: "border-box", fontFamily: "system-ui, -apple-system, sans-serif", WebkitTapHighlightColor: "transparent",
};

export function ThumbPad({ size, label, testID, lit = false, onMove }: ThumbPadProps) {
  const finger = useRef<number>(undefined);
  const [at, setAt] = useState({ x: 0, y: 0 });
  const move = useRef(onMove);
  move.current = onMove;
  // Taken off the screen while held: let go.
  useEffect(() => () => move.current(0, 0), []);

  const reach = size * 0.36;
  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    let x = (e.clientX - box.left - box.width / 2) / reach;
    let y = (box.top + box.height / 2 - e.clientY) / reach;
    const far = Math.hypot(x, y);
    if (far > 1) {
      x /= far;
      y /= far;
    }
    setAt({ x, y });
    move.current(soften(x), soften(y));
  };
  const letGo = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== finger.current) return;
    finger.current = undefined;
    setAt({ x: 0, y: 0 });
    move.current(0, 0);
  };
  const knob = size * 0.4;
  return (
    <div data-testid={testID} role="application" aria-label={label}
      onPointerDown={(e) => {
        if (finger.current !== undefined) return;
        finger.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        follow(e);
      }}
      onPointerMove={(e) => {
        if (e.pointerId === finger.current) follow(e);
      }}
      onPointerUp={letGo} onPointerCancel={letGo} onContextMenu={(e) => e.preventDefault()}
      style={{
        ...BASE, position: "relative", width: size, height: size, borderRadius: size / 2,
        background: "rgba(10, 16, 34, 0.38)", border: `1.5px solid ${lit ? colors.sun : "rgba(200, 215, 255, 0.38)"}`,
        cursor: "grab",
      }}>
      <div style={{
        position: "absolute", width: knob, height: knob, borderRadius: knob, pointerEvents: "none",
        left: size / 2 - knob / 2 + at.x * reach, top: size / 2 - knob / 2 - at.y * reach,
        background: "rgba(214, 226, 255, 0.34)", border: "1.5px solid rgba(230, 238, 255, 0.7)", boxSizing: "border-box",
      }} />
      <span style={{
        position: "absolute", left: 0, right: 0, bottom: size * 0.05, textAlign: "center", fontSize: 11,
        color: colors.text, textShadow: "0 0 5px #000", pointerEvents: "none",
      }}>{label}</span>
    </div>
  );
}

const REACH = 58;

/** A whole area for one thumb. The stick appears where the thumb lands and follows it when it
 *  goes too far, so nobody has to look for it. */
export function ThumbZone({ label, words, testID, shift = 0, lift = 0, onMove, onSwipe, onTap }: ThumbZoneProps) {
  const finger = useRef<number>(undefined);
  const [stick, setStick] = useState<{ x: number; y: number; dx: number; dy: number }>();
  const middle = useRef({ x: 0, y: 0 });
  const began = useRef({ x: 0, y: 0, at: 0 });
  const move = useRef(onMove);
  move.current = onMove;
  useEffect(() => () => move.current(0, 0), []);

  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const [x, y] = [e.clientX - box.left, e.clientY - box.top];
    const m = middle.current;
    if (onSwipe) {
      const long = Math.hypot(x - m.x, y - m.y);
      if (long < 34) return;
      onSwipe((x - m.x) / long, (m.y - y) / long);
      // The next swipe starts here, without lifting the thumb.
      middle.current = { x, y };
      return;
    }
    const far = Math.hypot(x - m.x, y - m.y);
    if (far > REACH) {
      m.x = x - ((x - m.x) * REACH) / far;
      m.y = y - ((y - m.y) * REACH) / far;
    }
    const [dx, dy] = [x - m.x, y - m.y];
    setStick({ x: m.x, y: m.y, dx, dy });
    move.current(soften(dx / REACH), soften(-dy / REACH));
  };
  const letGo = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== finger.current) return;
    finger.current = undefined;
    setStick(undefined);
    if (!onSwipe) move.current(0, 0);
    const b = began.current;
    if (e.type === "pointerup" && e.timeStamp - b.at < 250 && Math.hypot(e.clientX - b.x, e.clientY - b.y) < 9) onTap?.(b.x, b.y);
  };
  const word = (text: string | undefined, style: CSSProperties) => text && (
    <span style={{ position: "absolute", fontSize: 12, fontWeight: 600, color: colors.text, textShadow: "0 0 5px #000", ...style }}>
      {text}
    </span>
  );
  const ring = (x: number | string, y: number | string, faint: boolean, dx = 0, dy = 0) => (
    <div style={{
      position: "absolute", left: x, top: y, width: 2 * REACH, height: 2 * REACH, marginLeft: -REACH, marginTop: -REACH,
      borderRadius: REACH, border: "1.5px solid rgba(200, 215, 255, 0.4)", boxSizing: "border-box", pointerEvents: "none",
      background: "rgba(10, 16, 34, 0.22)", opacity: faint ? 0.75 : 1,
    }}>
      <div style={{
        position: "absolute", left: REACH - 25 + dx, top: REACH - 25 + dy, width: 48, height: 48, borderRadius: 24,
        background: "rgba(214, 226, 255, 0.34)", border: "1.5px solid rgba(230, 238, 255, 0.7)", boxSizing: "border-box",
      }} />
      {faint && word(words?.up, { left: 0, right: 0, top: -20, textAlign: "center" })}
      {faint && word(words?.down, { left: 0, right: 0, bottom: -20, textAlign: "center" })}
      {faint && word(words?.side, { left: 0, right: 0, top: REACH - 9, textAlign: "center", fontSize: 11 })}
    </div>
  );
  return (
    <div data-testid={testID} role="application" aria-label={label}
      onPointerDown={(e) => {
        if (finger.current !== undefined) return;
        finger.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        const box = e.currentTarget.getBoundingClientRect();
        middle.current = { x: e.clientX - box.left, y: e.clientY - box.top };
        began.current = { x: e.clientX, y: e.clientY, at: e.timeStamp };
        follow(e);
      }}
      onPointerMove={(e) => {
        if (e.pointerId === finger.current) follow(e);
      }}
      onPointerUp={letGo} onPointerCancel={letGo} onContextMenu={(e) => e.preventDefault()}
      style={{ ...BASE, position: "relative", width: "100%", height: "100%" }}>
      {onSwipe ? word(words?.side, { left: `calc(50% - 40px + ${shift}px)`, width: 80, bottom: 96, textAlign: "center" })
        : stick ? ring(stick.x, stick.y, false, stick.dx, stick.dy)
          : ring(`calc(50% + ${shift}px)`, `calc(100% - ${96 + lift}px)`, true)}
    </div>
  );
}

/** A lever that stays where it is put. Close to the bottom it snaps to off. */
export function ThrottleLever({ height, value, note, testID, onChange }: ThrottleLeverProps) {
  const finger = useRef<number>(undefined);
  const grip = 34;
  const travel = height - grip - 8;
  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = (box.bottom - 4 - grip / 2 - e.clientY) / travel;
    onChange(x < 0.05 ? 0 : Math.min(1, x));
  };
  const letGo = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerId === finger.current) finger.current = undefined;
  };
  return (
    <div data-testid={testID} role="slider" aria-label="Schub des Haupttriebwerks" aria-orientation="vertical"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}
      onPointerDown={(e) => {
        if (finger.current !== undefined) return;
        finger.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        follow(e);
      }}
      onPointerMove={(e) => {
        if (e.pointerId === finger.current) follow(e);
      }}
      onPointerUp={letGo} onPointerCancel={letGo} onContextMenu={(e) => e.preventDefault()}
      style={{
        ...BASE, position: "relative", width: 52, height, borderRadius: 16, overflow: "hidden", cursor: "grab",
        background: "rgba(10, 16, 34, 0.5)", border: "1.5px solid rgba(200, 215, 255, 0.4)",
      }}>
      <div style={{
        position: "absolute", left: 0, right: 0, bottom: 0, height: value * travel + grip / 2, pointerEvents: "none",
        background: "linear-gradient(to top, rgba(110, 160, 255, 0.25), rgba(130, 180, 255, 0.6))",
      }} />
      <div style={{
        position: "absolute", left: 3, right: 3, bottom: 3 + value * travel, height: grip, borderRadius: 12, pointerEvents: "none",
        boxSizing: "border-box", background: value > 0 ? colors.accent : "rgba(214, 226, 255, 0.34)",
        border: "1.5px solid rgba(230, 238, 255, 0.8)", color: value > 0 ? "#06101f" : colors.text,
        fontSize: 12, fontWeight: 700, lineHeight: "31px", textAlign: "center",
      }}>{value > 0 ? `${Math.round(value * 100)} %` : "Aus"}</div>
      <span style={{
        position: "absolute", left: 0, right: 0, textAlign: "center", fontSize: 11, fontWeight: 600, pointerEvents: "none",
        color: colors.text, textShadow: "0 0 5px #000", ...(value > 0.5 ? { bottom: 8 } : { top: 8 }),
      }}>{note}</span>
    </div>
  );
}

export function TouchButton({
  label, testID, width, height = 42, active = false, lit = false, disabled = false, onHold, onTap,
}: TouchButtonProps) {
  const finger = useRef<number>(undefined);
  const [down, setDown] = useState(false);
  const hold = useRef(onHold);
  hold.current = onHold;
  useEffect(() => () => {
    if (finger.current !== undefined) hold.current?.(false);
  }, []);
  const letGo = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.pointerId !== finger.current) return;
    finger.current = undefined;
    setDown(false);
    hold.current?.(false);
  };
  const on = active || down;
  return (
    <button type="button" data-testid={testID} disabled={disabled} aria-pressed={onHold ? down : active}
      onPointerDown={(e) => {
        if (finger.current !== undefined) return;
        finger.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        setDown(true);
        onHold?.(true);
        onTap?.();
      }}
      onPointerUp={letGo} onPointerCancel={letGo} onContextMenu={(e) => e.preventDefault()}
      // From the keyboard or a screen reader: a click without a pointer.
      onClick={(e) => {
        if (e.detail === 0) onTap?.();
      }}
      style={{
        ...BASE, width, height, padding: "0 12px", borderRadius: 14, fontSize: 14, fontWeight: 600, whiteSpace: "nowrap",
        opacity: disabled ? 0.4 : 1, cursor: "pointer",
        color: on ? "#06101f" : lit ? colors.sun : colors.text,
        background: on ? colors.accent : "rgba(12, 18, 38, 0.72)",
        border: `1.5px solid ${lit ? colors.sun : on ? colors.accent : "rgba(150, 170, 220, 0.38)"}`,
      }}>{label}</button>
  );
}
