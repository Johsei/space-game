// Everything the thumbs hold on to in a flight with the lever or with the assistant (E-035).
// The layout follows the player's choices; what the input does is decided by the core.
import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";

import { type CombatInput, thrustThumb } from "@/combat/session";
import { ThrottleLever, ThumbStick, TouchButton } from "@/components/touch-controls";
import { STICK } from "@/components/touch-controls-types";
import type { Shown } from "@/flight/lesson";
import type { HelmSetup } from "@/flight/setup";
import { colors, space } from "@/theme";

/** How long a swipe fires the thrusters, ms. */
const SWIPE_MS = 700;

export interface HelmControlsProps {
  setup: HelmSetup;
  wide: boolean;
  /** Width of the screen. */
  width: number;
  bottom: number;
  /** Lever position, 0 to 1. */
  throttle: number;
  onThrottle: (x: number) => void;
  /** Under the lever: acceleration, or the speed asked for. */
  note: string;
  /** Close to a station: the left stick asks for speeds. */
  fine?: boolean;
  /** The ship is coming to rest by itself. */
  stopping: boolean;
  /** Ring around the control a pupil needs now. */
  show?: Shown;
  /** Only what has changed. */
  onInput: (part: Partial<CombatInput>) => void;
  /** Further buttons in the middle. */
  children?: React.ReactNode;
}

export function HelmControls({ setup, wide, width, bottom, throttle, onThrottle, note, fine, stopping, show, onInput, children }: HelmControlsProps) {
  const lever = setup.control !== "assist";
  const swipe = lever && setup.stick === "swipe";
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const left = (x: number, y: number) => {
    if (!lever) onInput(thrustThumb(x, y));
    else onInput(setup.stick === "height" ? { right: x, up: y } : { right: x, forward: y });
  };
  const flick = (x: number, y: number) => {
    onInput({ right: x, up: y });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onInput({ right: 0, up: 0 }), SWIPE_MS);
  };
  const words = !lever && fine ? { up: "vor", down: "zurück", side: "‹            ›" } : !lever ? { up: "Vollschub", down: "Bremsen", side: "‹            ›" }
    : setup.stick === "height" ? { up: "hoch", down: "runter", side: "‹            ›" }
      : swipe ? { side: "Wischen" } : { up: "vor", down: "zurück", side: "‹            ›" };
  const pair: [string, string, Partial<CombatInput>, Partial<CombatInput>, keyof CombatInput] | undefined =
    !lever ? undefined : setup.stick === "ahead" ? ["Hoch", "Runter", { up: 1 }, { up: -1 }, "up"]
      : ["Vor", "Zurück", { forward: 1 }, { forward: -1 }, "forward"];
  const side = setup.invert ? -1 : 1;
  const height = wide ? 170 : 210;
  // On a wide screen the sticks are near the edges, where the thumbs are. The left one keeps
  // clear of the lever.
  const middle = lever ? (wide ? 150 : Math.max(136, width / 4 + 26)) : wide ? 110 : width / 4;
  const across = wide ? 110 : width / 4;
  const ring = (what: Shown) => show === what && <View style={styles.ring} pointerEvents="none" testID={`show-${what}`} />;
  return (
    <View style={styles.controls} pointerEvents="box-none">
      <View style={[styles.stick, { left: middle - STICK / 2, bottom: bottom + 34 }]} pointerEvents="box-none">
        <ThumbStick label={lever ? "Kleine Schubdüsen" : "Schub und Ausweichen"} testID="combat-thrust" words={words}
          onMove={left} onSwipe={swipe ? flick : undefined} />
        {ring("thrust")}
      </View>
      <View style={[styles.stick, { right: across - STICK / 2, bottom: bottom + (setup.roll ? 56 : 34) }]} pointerEvents="box-none">
        <ThumbStick label="Lenken" testID="combat-steer" words={{ up: "Lenken" }} onMove={(x, y) => onInput({ yaw: x, pitch: y * side })} />
        {ring("steer")}
      </View>
      {lever && (
        <View style={[styles.lever, { bottom: bottom + 10 }]}>
          <ThrottleLever height={height} value={throttle} note={note} testID="helm-throttle"
            onChange={onThrottle} />
          {ring("lever")}
        </View>
      )}
      {setup.roll && (
        <View style={[styles.roll, { bottom: bottom + 6 }, wide && { width: 208, right: 6 }]} pointerEvents="box-none">
          <TouchButton label="⟲" testID="helm-roll-left" width={50} height={44} onHold={(d) => onInput({ roll: d ? -1 : 0 })} />
          <TouchButton label="⟳" testID="helm-roll-right" width={50} height={44} onHold={(d) => onInput({ roll: d ? 1 : 0 })} />
        </View>
      )}
      <View style={[styles.buttons, { bottom: bottom + (wide ? 24 : 196) }, wide && styles.middle]} pointerEvents="box-none">
        <View style={[styles.group, lever && !wide && { marginLeft: 56 }]} pointerEvents="box-none">
          {pair && ([[pair[0], pair[2], "a"], [pair[1], pair[3], "b"]] as const).map(([name, on, id]) => (
            <TouchButton key={id} label={name} testID={`helm-pair-${id}`} height={46}
              onHold={(d) => onInput(d ? on : { [pair[4]]: 0 })} />
          ))}
          {!lever && <TouchButton label="Drift" testID="combat-drift" height={50} onHold={(d) => onInput({ drift: d })} />}
        </View>
        <View style={styles.group} pointerEvents="box-none">
          <TouchButton label="Stopp" testID="helm-stop" height={46} active={stopping} lit={show === "stop"} onHold={(d) => {
            if (d && !stopping) onThrottle(0);
            onInput({ stop: d });
          }} />
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  controls: { position: "absolute", left: 0, right: 0, bottom: 0, top: 0 },
  stick: { position: "absolute" },
  lever: { position: "absolute", left: 10 },
  roll: { position: "absolute", right: 0, width: "50%", flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 6 },
  buttons: { position: "absolute", left: 0, right: 0, flexDirection: "row", justifyContent: "space-between", paddingHorizontal: space.s },
  middle: { left: 236, right: 256 },
  ring: { position: "absolute", inset: -7, borderRadius: 999, borderWidth: 3, borderColor: colors.sun },
  group: { flexDirection: "row", gap: 6 },
});
