// Everything the thumbs hold on to in a flight with the lever or with the assistant (E-035).
// The layout follows the player's choices; what the input does is decided by the core.
import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";

import { type CombatInput, thrustThumb } from "@/combat/session";
import { ThrottleLever, ThumbZone, TouchButton } from "@/components/touch-controls";
import type { HelmSetup } from "@/flight/setup";
import { space } from "@/theme";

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
  /** Acceleration by the main engine now, in g, under the lever. */
  g: number;
  /** Only what has changed. */
  onInput: (part: Partial<CombatInput>) => void;
  /** A short touch where the thumbs are; CSS pixels in the window. */
  onTap?: (x: number, y: number) => void;
  /** Further buttons in the middle. */
  children?: React.ReactNode;
}

export function HelmControls({ setup, wide, width, bottom, throttle, onThrottle, g, onInput, onTap, children }: HelmControlsProps) {
  const lever = setup.control === "lever";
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
  const words = !lever ? { up: "Vollschub", down: "Bremsen", side: "‹  ausweichen  ›" }
    : setup.stick === "height" ? { up: "hoch", down: "runter", side: "‹    ›" }
      : swipe ? { side: "Wischen: ausweichen" } : { up: "vor", down: "zurück", side: "‹    ›" };
  const pair: [string, string, Partial<CombatInput>, Partial<CombatInput>, keyof CombatInput] | undefined =
    !lever ? undefined : setup.stick === "ahead" ? ["Hoch", "Runter", { up: 1 }, { up: -1 }, "up"]
      : ["Vor", "Zurück", { forward: 1 }, { forward: -1 }, "forward"];
  const side = setup.invert ? -1 : 1;
  const height = wide ? 170 : 210;
  // On a wide screen the sticks rest near the edges, where the thumbs are.
  const edge = wide ? 128 - width / 4 : 0;
  return (
    <View style={[styles.controls, { paddingBottom: bottom, height: wide ? "78%" : "52%" }]} pointerEvents="box-none">
      <View style={styles.zone}>
        <ThumbZone label={lever ? "Kleine Schubdüsen" : "Schub und Ausweichen"} testID="combat-thrust" words={words}
          shift={edge + (lever ? 26 : 0)} onMove={left} onTap={onTap} onSwipe={swipe ? flick : undefined} />
      </View>
      <View style={styles.zone}>
        <ThumbZone label="Lenken" testID="combat-steer" words={{ up: "Lenken" }} shift={-edge} lift={setup.roll ? 18 : 0} onTap={onTap}
          onMove={(x, y) => onInput({ yaw: x, pitch: y * side })} />
      </View>
      {lever && (
        <View style={[styles.lever, { bottom: bottom + 10 }]}>
          <ThrottleLever height={height} value={throttle} note={`${g.toFixed(1).replace(".", ",")} g`} testID="helm-throttle"
            onChange={onThrottle} />
        </View>
      )}
      {setup.roll && (
        <View style={[styles.roll, { bottom: bottom + 6 }, wide && { width: 244, right: 6 }]} pointerEvents="box-none">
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
          {lever && <TouchButton label="Halt" testID="helm-halt" height={46} onHold={(d) => {
            if (d) onThrottle(0);
            onInput({ halt: d });
          }} />}
          {children}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  controls: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row" },
  zone: { flex: 1 },
  lever: { position: "absolute", left: 10 },
  roll: { position: "absolute", right: 0, width: "50%", flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 6 },
  buttons: { position: "absolute", left: 0, right: 0, flexDirection: "row", justifyContent: "space-between", paddingHorizontal: space.s },
  middle: { left: 236, right: 256 },
  group: { flexDirection: "row", gap: 6 },
});
