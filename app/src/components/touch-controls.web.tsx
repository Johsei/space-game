// Thumb pads and buttons on plain pointer events. React Native's press handling follows only
// one finger at a time; flying needs two thumbs at once.
import { type CSSProperties, type PointerEvent, use, useEffect, useRef, useState } from "react";

import { soften } from "@/combat/keys";
import { fingers, LONG_PRESS, onceHeld } from "@/flight/fingers";
import { colors, typeface } from "@/theme";

import { frame, type FrameLook, heat, LOOKS } from "./frame";
import { Icon } from "./icon";
import { LEVER, Named, Scrolled, type PressAreaProps, STICK, type ThrottleLeverProps, type ThumbStickProps, type TouchButtonProps } from "./touch-controls-types";

export { Named, Scrolled, type PressAreaProps, type ThrottleLeverProps, type ThumbStickProps, type TouchButtonProps } from "./touch-controls-types";

const BASE: CSSProperties = {
  touchAction: "none", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none",
  boxSizing: "border-box", fontFamily: typeface, WebkitTapHighlightColor: "transparent",
};

const DARK = "#06101f";

/** One finger on a control: `follow` while it is down, `gone` once when it is over, however it
 *  ends. A finger that comes later takes over. Answers the handlers for the element. */
function useFinger<E extends HTMLElement>(down: (e: PointerEvent<E>) => void, follow: (e: PointerEvent<E>) => void, gone: () => void) {
  const element = useRef<E>(null);
  const latest = useRef(gone);
  latest.current = gone;
  // Taken off the screen while held: let go.
  useEffect(() => () => fingers.dropWhere((h) => h.on === element.current), []);
  const over = (e: PointerEvent<E>) => {
    if (fingers.holds(e.pointerId, e.currentTarget)) fingers.drop(e.pointerId);
  };
  return {
    onPointerDown: (e: PointerEvent<E>) => {
      element.current = e.currentTarget;
      fingers.take(e, e.currentTarget, () => latest.current());
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Already lifted again: the window still hears about it.
      }
      down(e);
    },
    onPointerMove: (e: PointerEvent<E>) => {
      if (!fingers.holds(e.pointerId, e.currentTarget)) return;
      if (e.pointerType === "mouse" && e.buttons === 0) fingers.drop(e.pointerId);
      else follow(e);
    },
    onPointerUp: over, onPointerCancel: over, onLostPointerCapture: over,
    onContextMenu: (e: { preventDefault(): void }) => e.preventDefault(),
  };
}

/** How far the knob goes, px. */
const REACH = 40;

/** A stick with a fixed place. Only its circle takes a finger; everything around it belongs to
 *  the picture, where fingers turn the camera. */
export function ThumbStick({ label, icon, words, testID, onMove, onSwipe }: ThumbStickProps) {
  const named = use(Named);
  const [knob, setKnob] = useState<{ dx: number; dy: number }>();
  const from = useRef({ x: 0, y: 0 });
  const move = useRef(onMove);
  move.current = onMove;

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
  const finger = useFinger<HTMLDivElement>((e) => {
    from.current = { x: e.clientX, y: e.clientY };
    follow(e);
  }, follow, () => {
    setKnob(undefined);
    if (!onSwipe) move.current(0, 0);
  });
  const word = (text: string | undefined, style: CSSProperties) => named && text && !knob && (
    <span style={{
      position: "absolute", left: 0, right: 0, textAlign: "center", fontSize: 11, fontWeight: 700, color: colors.text,
      textShadow: "0 0 5px #000, 0 0 2px #000", pointerEvents: "none", ...style,
    }}>{text}</span>
  );
  const mid = STICK / 2;
  return (
    <div data-testid={testID} role="application" aria-label={label}
      {...finger}
      style={{
        ...BASE, position: "relative", width: STICK, height: STICK, borderRadius: STICK / 2, cursor: "grab",
        background: "rgba(9, 14, 30, 0.26)", border: `1.25px solid rgba(158, 184, 238, ${knob ? 0.85 : 0.42})`,
      }}>
      <svg width={STICK} height={STICK} viewBox={`${-mid} ${-mid} ${STICK} ${STICK}`} style={{ position: "absolute", left: -1.25, top: -1.25, pointerEvents: "none" }}>
        {/* Where it can be pushed */}
        {[0, 90, 180, 270].map((turn) => (named && turn % 180 === 0 && (turn ? words?.down : words?.up) ? null : (
          <path key={turn} d={`M-6 ${7 - mid + 6}l6-6 6 6`} transform={`rotate(${turn})`} fill="none" stroke={LOOKS.glass.edge}
            strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" opacity={knob ? 0.4 : 0.8} />
        )))}
      </svg>
      <div style={{
        position: "absolute", left: mid - 26.25 + (knob?.dx ?? 0), top: mid - 26.25 + (knob?.dy ?? 0), width: 50, height: 50,
        borderRadius: 25, background: `rgba(190, 210, 255, ${knob ? 0.5 : 0.2})`, border: "1.25px solid rgba(214, 228, 255, 0.8)",
        boxSizing: "border-box", pointerEvents: "none", display: "flex", alignItems: "center", justifyContent: "center",
      }}><Icon name={icon} size={26} color={colors.text} /></div>
      {word(words?.up, { top: 7 })}
      {word(words?.down, { bottom: 7 })}
    </div>
  );
}

/** A lever that stays where it is put; close to the bottom it snaps to off. Where it stands says
 *  what was asked for, its glow how hard the main engine burns: orange, and red at full thrust. */
export function ThrottleLever({ height, value, burn, auto = false, note, testID, onChange }: ThrottleLeverProps) {
  const grip = 32;
  const travel = height - grip - 8;
  const [held, setHeld] = useState(false);
  const follow = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = (box.bottom - 4 - grip / 2 - e.clientY) / travel;
    onChange(x < 0.05 ? 0 : Math.min(1, x));
  };
  const finger = useFinger<HTMLDivElement>((e) => {
    setHeld(true);
    follow(e);
  }, follow, () => setHeld(false));
  const hot = burn > 0.01;
  const color = hot ? heat(burn) : undefined;
  const fill = value * travel + grip / 2 + 4;
  return (
    <div data-testid={testID} role="slider" aria-label="Schub des Haupttriebwerks" aria-orientation="vertical"
      aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)}
      {...finger}
      style={{
        ...BASE, position: "relative", width: LEVER, height, cursor: "grab",
        ...(frame({ ...LOOKS.glass, ...(color && { line: color, edge: color }) }) as CSSProperties),
        ...(color && { filter: `drop-shadow(0 0 ${3 + 5 * burn}px ${color})` }),
      }}>
      {/* Quarters, and what is under the grip */}
      <svg width={LEVER} height={height} style={{ position: "absolute", left: -1, top: -1, pointerEvents: "none" }}>
        <defs>
          <linearGradient id={`${testID}-glow`} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={height} y2={0}>
            <stop offset="0" stopColor={hot ? heat(0) : "#5aa0ff"} stopOpacity={0.3} />
            <stop offset="1" stopColor={hot ? heat(1) : "#5aa0ff"} stopOpacity={0.95} />
          </linearGradient>
        </defs>
        {value > 0 && <rect x={5} width={LEVER - 10} y={height - fill} height={fill - 5} fill={`url(#${testID}-glow)`} />}
        {[0, 0.25, 0.5, 0.75, 1].map((q) => {
          const y = height - 4 - grip / 2 - q * travel;
          const long = q % 0.5 === 0 ? 9 : 6;
          return <path key={q} d={`M4 ${y}h${long}M${LEVER - 4} ${y}h${-long}`} stroke="rgba(214, 228, 255, 0.7)" strokeWidth={1.25} />;
        })}
      </svg>
      <div data-testid={`${testID}-grip`} style={{
        position: "absolute", left: 1, right: 1, bottom: 3 + value * travel, height: grip, pointerEvents: "none", boxSizing: "border-box",
        ...(frame({
          line: held ? "#ffffff" : "rgba(230, 238, 255, 0.85)", edge: "#ffffff", cut: 7,
          fill: color ?? (value > 0 ? colors.accent : "rgb(52, 64, 98)"),
        }) as CSSProperties),
        color: color || value > 0 ? DARK : colors.text, fontSize: 13, fontWeight: 700, lineHeight: `${grip - 2}px`, textAlign: "center",
      }}>{value > 0.005 ? Math.round(value * 100) : <Icon name="burn" size={19} color={colors.text} />}</div>
      <span style={{
        position: "absolute", left: 0, right: 0, textAlign: "center", fontSize: 11, fontWeight: 700, pointerEvents: "none",
        color: colors.text, textShadow: "0 0 4px #000, 0 0 2px #000", ...(value > 0.55 ? { bottom: 9 } : { top: 9 }),
      }}>{note}{auto && value > 0.005 ? <><br />auto</> : null}</span>
    </div>
  );
}

/** A round place on the picture: a short tap does one thing, holding it another. A ring closes
 *  around it meanwhile, so that one finds out by oneself. */
export function PressArea({ size, label, testID, onTap, onLong }: PressAreaProps) {
  const [down, setDown] = useState(false);
  const waiting = useRef<() => void>(undefined);
  const from = useRef({ x: 0, y: 0 });
  const latest = useRef({ onTap, onLong });
  latest.current = { onTap, onLong };
  const stop = () => {
    waiting.current?.();
    waiting.current = undefined;
    setDown(false);
  };
  useEffect(() => () => waiting.current?.(), []);
  const finger = useFinger<HTMLButtonElement>((e) => {
    from.current = { x: e.clientX, y: e.clientY };
    waiting.current?.();
    setDown(true);
    waiting.current = onceHeld(() => {
      stop();
      latest.current.onLong();
    });
  }, (e) => {
    // It wanted something else.
    if (Math.hypot(e.clientX - from.current.x, e.clientY - from.current.y) > 14) stop();
  }, () => {
    const short = waiting.current !== undefined;
    stop();
    if (short) latest.current.onTap();
  });
  const r = size / 2 - 3;
  return (
    <button type="button" data-testid={testID} aria-label={label} {...finger}
      onClick={(e) => {
        if (e.detail === 0) onTap();
      }}
      style={{ ...BASE, width: size, height: size, padding: 0, borderRadius: size / 2, background: "none", border: "none", cursor: "pointer" }}>
      <svg width={size} height={size} style={{ display: "block", pointerEvents: "none", transform: "rotate(-90deg)" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={colors.accent} strokeWidth={3} strokeLinecap="round" pathLength={1}
          style={{
            strokeDasharray: 1, strokeDashoffset: down ? 0 : 1, opacity: down ? 1 : 0,
            // Not at once: a short tap is none.
            transition: down ? `stroke-dashoffset ${LONG_PRESS - 120}ms linear 120ms, opacity 0s 120ms` : "none",
          }} />
      </svg>
    </button>
  );
}

const TEXT: Partial<Record<keyof typeof LOOKS, string>> = { main: DARK, on: "#ffffff", lit: colors.sun, fight: "#ffd0b0", barred: "#ffc4bb" };

export function TouchButton({
  label, icon, both = false, count, fight = false, main = false, testID, width, height = 44, active = false, lit = false, disabled = false, barred, onHold, onDrag, onTap,
}: TouchButtonProps) {
  const [down, setDown] = useState(false);
  const named = use(Named) && icon !== undefined && !both;
  const listed = use(Scrolled) && !onHold;
  const hold = useRef(onHold);
  hold.current = onHold;
  const from = useRef({ x: 0, y: 0 });
  const finger = useFinger<HTMLButtonElement>((e) => {
    from.current = { x: e.clientX, y: e.clientY };
    setDown(true);
    onHold?.(true);
    onTap?.();
  }, (e) => {
    onDrag?.(e.clientX - from.current.x, e.clientY - from.current.y);
    from.current = { x: e.clientX, y: e.clientY };
  }, () => {
    setDown(false);
    hold.current?.(false);
  });
  const look: keyof typeof LOOKS = barred !== undefined ? "barred" : main ? "main" : active || down ? "on" : lit ? "lit" : fight && !disabled ? "fight" : "glass";
  const color = TEXT[look] ?? colors.text;
  const alone = icon !== undefined && !both;
  const shape: FrameLook = LOOKS[look];
  return (
    <button type="button" data-testid={testID} disabled={disabled} aria-pressed={onHold ? down : active}
      aria-label={alone || count !== undefined ? (count === undefined && barred === undefined ? label : `${label}: ${count ?? barred}`) : undefined}
      {...(listed ? {
        onPointerDown: () => setDown(true), onPointerUp: () => setDown(false), onPointerCancel: () => setDown(false), onPointerLeave: () => setDown(false),
      } : finger)}
      // From the keyboard or a screen reader: a click without a pointer. In a list every click counts: there is none after scrolling.
      onClick={(e) => {
        if (listed || e.detail === 0) onTap?.();
      }}
      style={{
        ...BASE, ...(listed && { touchAction: "manipulation" }), width: width ?? (alone && !named ? Math.max(46, height) : undefined), minWidth: alone ? 46 : undefined, height,
        alignSelf: named ? "flex-start" : undefined, padding: named ? "0 6px" : alone ? 0 : both ? "0 14px 0 10px" : "0 13px", fontSize: 14, fontWeight: 700, whiteSpace: "nowrap",
        opacity: disabled ? 0.42 : 1, cursor: "pointer", color, position: "relative",
        display: "flex", alignItems: "center", justifyContent: both ? "flex-start" : "center", gap: both ? 9 : 0, paddingBottom: barred !== undefined && !named ? 10 : undefined,
        flexDirection: named ? "column" : "row", ...(frame(shape) as CSSProperties),
      }}>
      {icon && <Icon name={icon} size={named || both || barred !== undefined ? 21 : 25} color={color} />}
      {!alone && <span>{label}</span>}
      {barred !== undefined && !named && <span style={{ position: "absolute", left: 0, right: 0, bottom: 1, fontSize: 10, lineHeight: "12px", textAlign: "center" }}>{barred}</span>}
      {named && <span style={{ fontSize: 9.5, lineHeight: "11px" }}>{barred ?? label}</span>}
      {count !== undefined && <span style={{
        position: "absolute", right: 5, bottom: named ? undefined : 2, top: named ? 2 : undefined, fontSize: 12, lineHeight: "14px", textShadow: "0 0 3px #000",
      }}>{count}</span>}
    </button>
  );
}
