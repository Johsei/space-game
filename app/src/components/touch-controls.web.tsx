// Thumb pads and buttons on plain pointer events. React Native's press handling follows only
// one finger at a time; flying needs two thumbs at once.
import { type CSSProperties, type PointerEvent, useEffect, useRef, useState } from "react";

import { soften } from "@/flight/keys";
import { colors } from "@/theme";

import type { ThumbPadProps, TouchButtonProps } from "./touch-controls";

export type { ThumbPadProps, TouchButtonProps } from "./touch-controls";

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
