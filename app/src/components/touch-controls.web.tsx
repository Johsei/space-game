// Thumb pads and buttons on plain pointer events. React Native's press handling follows only
// one finger at a time; flying needs two thumbs at once.
import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from "react";

import { soften } from "@/combat/keys";
import { colors } from "@/theme";

import { STICK, type ThrottleLeverProps, type ThumbPadProps, type ThumbStickProps, type TouchButtonProps } from "./touch-controls-types";

export type { ThrottleLeverProps, ThumbPadProps, ThumbStickProps, TouchButtonProps } from "./touch-controls-types";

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
      onPointerUp={letGo} onPointerCancel={letGo} onLostPointerCapture={letGo} onContextMenu={(e) => e.preventDefault()}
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

/** How far the knob goes, px. */
const REACH = 40;

/** A stick with a fixed place. Only its circle takes a finger; everything around it belongs to
 *  the picture, where fingers turn the camera. */
export function ThumbStick({ label, words, testID, onMove, onSwipe }: ThumbStickProps) {
  const finger = useRef<number>(undefined);
  const [knob, setKnob] = useState<{ dx: number; dy: number }>();
  const from = useRef({ x: 0, y: 0 });
  const move = useRef(onMove);
  move.current = onMove;
  useEffect(() => () => move.current(0, 0), []);

  const follow = (e: PointerEvent<HTMLDivElement>) => {
    if (onSwipe) {
      const { x, y } = from.current;
      const long = Math.hypot(e.clientX - x, e.clientY - y);
      if (long < 30) return;
      onSwipe((e.clientX - x) / long, (y - e.clientY) / long);
      // The next swipe starts here, without lifting the thumb.
      from.current = { x: e.clientX, y: e.clientY };
      return;
    }
    const box = e.currentTarget.getBoundingClientRect();
    let dx = e.clientX - box.left - box.width / 2;
    let dy = e.clientY - box.top - box.height / 2;
    const far = Math.hypot(dx, dy);
    if (far > REACH) {
      dx *= REACH / far;
      dy *= REACH / far;
    }
    setKnob({ dx, dy });
    move.current(soften(dx / REACH), soften(-dy / REACH));
  };
  const letGo = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== finger.current) return;
    finger.current = undefined;
    setKnob(undefined);
    if (!onSwipe) move.current(0, 0);
  };
  const word = (text: string | undefined, style: CSSProperties) => text && !knob && (
    <span style={{
      position: "absolute", left: 0, right: 0, textAlign: "center", fontSize: 11, fontWeight: 600, color: colors.text,
      textShadow: "0 0 5px #000", pointerEvents: "none", ...style,
    }}>{text}</span>
  );
  return (
    <div data-testid={testID} role="application" aria-label={label}
      onPointerDown={(e) => {
        if (finger.current !== undefined) return;
        finger.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        from.current = { x: e.clientX, y: e.clientY };
        follow(e);
      }}
      onPointerMove={(e) => {
        if (e.pointerId === finger.current) follow(e);
      }}
      onPointerUp={letGo} onPointerCancel={letGo} onLostPointerCapture={letGo} onContextMenu={(e) => e.preventDefault()}
      style={{
        ...BASE, position: "relative", width: STICK, height: STICK, borderRadius: STICK / 2, cursor: "grab",
        background: "rgba(10, 16, 34, 0.24)", border: `1.5px solid rgba(200, 215, 255, ${knob ? 0.75 : 0.4})`,
      }}>
      {!onSwipe && (
        <div style={{
          position: "absolute", left: STICK / 2 - 24 + (knob?.dx ?? 0), top: STICK / 2 - 24 + (knob?.dy ?? 0), width: 46, height: 46,
          borderRadius: 23, background: `rgba(214, 226, 255, ${knob ? 0.55 : 0.3})`, border: "1.5px solid rgba(230, 238, 255, 0.7)",
          boxSizing: "border-box", pointerEvents: "none",
        }} />
      )}
      {word(words?.up, { top: 6 })}
      {word(words?.down, { bottom: 6 })}
      {word(words?.side, { top: STICK / 2 - 9 })}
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
      onPointerUp={letGo} onPointerCancel={letGo} onLostPointerCapture={letGo} onContextMenu={(e) => e.preventDefault()}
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
      onPointerUp={letGo} onPointerCancel={letGo} onLostPointerCapture={letGo} onContextMenu={(e) => e.preventDefault()}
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
