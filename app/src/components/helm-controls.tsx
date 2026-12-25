// Everything the thumbs hold on to in a flight with the lever or with the assistant (E-035).
// The layout follows the player's choices; what the input does is decided by the core.
import { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";

import { type CombatInput, thrustThumb } from "@/combat/session";
import { ThrottleLever, ThumbStick, TouchButton } from "@/components/touch-controls";
import { LEVER, STICK } from "@/components/touch-controls-types";
import type { CombatView } from "@/core/combat";
import type { Shown } from "@/flight/lesson";
import type { HelmSetup } from "@/flight/setup";
import { leverNote } from "@/flight/use-helm";
import { colors } from "@/theme";

/** How long a swipe fires the thrusters, ms. */
const SWIPE_MS = 700;

/** Height of the button under the lever and of the gap between them, px. */
const STOP = 44;
const GAP = 6;

export interface LeverProps {
  setup: HelmSetup;
  view: CombatView;
  /** Lever position, 0 to 1. */
  throttle: number;
  /** A finger is on the lever. */
  onThrottle: (x: number) => void;
  /** Stop is pressed (true) and let go. */
  onStop: (down: boolean) => void;
  /** The ship is coming to rest by itself. */
  stopping: boolean;
  /** Its computer flies it. */
  auto?: boolean;
  /** Ring around the control a pupil needs now. */
  show?: Shown;
}

/** The lever of the main engine with the stop button under it. While the ship brakes, flies by itself
 *  or leaves the engine to the assistant the lever moves along with what the engine does; a finger on it takes over. */
export function EngineLever({ setup, view, throttle, onThrottle, onStop, stopping, auto = false, show, height }: LeverProps & { height: number }) {
  // The assistant works the engine itself. Its lever used to be missing, and whoever had not chosen that looked for it.
  const alone = stopping || auto || setup.control === "assist";
  return (
    <View style={styles.engine} pointerEvents="box-none">
      <View>
        <ThrottleLever height={height - STOP - GAP} value={alone ? view.lever : throttle} burn={view.lever} auto={alone}
          note={leverNote(setup, throttle, view.engineMPerS2, alone)} testID="helm-throttle" onChange={onThrottle} />
        {show === "lever" && <View style={styles.frame} pointerEvents="none" testID="show-lever" />}
      </View>
      <TouchButton label="Stopp" testID="helm-stop" width={LEVER} height={STOP} active={stopping} lit={show === "stop"} onHold={onStop} />
    </View>
  );
}

export interface HelmControlsProps extends LeverProps {
  wide: boolean;
  /** Width and height of the screen. */
  width: number;
  height: number;
  bottom: number;
  /** Close to a station: the left stick asks for speeds. */
  fine?: boolean;
  /** Only what has changed. */
  onInput: (part: Partial<CombatInput>) => void;
  /** Beside the right stick: what the moment needs. */
  children?: React.ReactNode;
  /** In a row of its own above that: what there is to do with the thing that is marked. */
  marked?: React.ReactNode;
}

export function HelmControls({ wide, width, height, bottom, fine, onInput, children, marked, ...engine }: HelmControlsProps) {
  const { setup, show } = engine;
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
  const words = !lever && !fine ? { up: "Vollschub", down: "Bremsen" } : lever && setup.stick === "height" ? { up: "hoch", down: "runter" }
    : swipe ? undefined : { up: "vor", down: "zurück" };
  const pair = setup.stick === "ahead"
    ? [["rise", "Hoch", { up: 1 }], ["sink", "Runter", { up: -1 }]] as const
    : [["fore", "Vor", { forward: 1 }], ["aft", "Zurück", { forward: -1 }]] as const;
  const side = setup.invert ? -1 : 1;
  // On a wide screen the sticks are near the edges, where the thumbs are. The left one keeps
  // clear of the lever.
  const middle = wide ? 152 : Math.max(140, width / 4 + 30);
  const across = wide ? 110 : width / 4;
  const ring = (what: Shown) => show === what && <View style={styles.ring} pointerEvents="none" testID={`show-${what}`} />;
  return (
    <View style={styles.controls} pointerEvents="box-none">
      <View style={[styles.stick, { left: middle - STICK / 2, bottom: bottom + 34 }]} pointerEvents="box-none">
        <ThumbStick label={lever ? "Kleine Schubdüsen" : "Schub und Ausweichen"} icon={lever ? "jets" : "burn"} testID="combat-thrust" words={words}
          onMove={left} onSwipe={swipe ? flick : undefined} />
        {ring("thrust")}
      </View>
      <View style={[styles.stick, { right: across - STICK / 2, bottom: bottom + (setup.roll ? 58 : 34) }]} pointerEvents="box-none">
        <ThumbStick label="Lenken" icon="steer" testID="combat-steer" onMove={(x, y) => onInput({ yaw: x, pitch: y * side })} />
        {ring("steer")}
      </View>
      <View style={[styles.lever, { bottom: bottom + 10 }]} pointerEvents="box-none">
        <EngineLever {...engine} height={wide ? Math.min(230, height - bottom - 122) : 268} />
      </View>
      {setup.roll && (
        <View style={[styles.roll, { bottom: bottom + 8 }, wide && { width: 208, right: 6 }]} pointerEvents="box-none">
          <TouchButton icon="rollLeft" label="Links" testID="helm-roll-left" height={44} onHold={(d) => onInput({ roll: d ? -1 : 0 })} />
          <TouchButton icon="rollRight" label="Rechts" testID="helm-roll-right" height={44} onHold={(d) => onInput({ roll: d ? 1 : 0 })} />
        </View>
      )}
      <View style={[styles.buttons, { bottom: bottom + (wide ? 24 : 196) + (setup.roll && !wide ? 24 : 0) }, wide && styles.middle, wide && setup.roll && { right: 224 }]} pointerEvents="box-none">
        <View style={styles.group} pointerEvents="box-none">
          {lever ? pair.map(([icon, name, on], i) => (
            <TouchButton key={icon} icon={icon} label={name} testID={`helm-pair-${"ab"[i]}`} height={46}
              onHold={(d) => onInput(d ? on : { [Object.keys(on)[0]!]: 0 })} />
          )) : <TouchButton icon="drift" label="Drift" testID="combat-drift" height={46} onHold={(d) => onInput({ drift: d })} />}
        </View>
        <View style={styles.rows} pointerEvents="box-none">
          <View style={styles.group} pointerEvents="box-none">{marked}</View>
          <View style={styles.group} pointerEvents="box-none">{children}</View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  controls: { position: "absolute", left: 0, right: 0, bottom: 0, top: 0 },
  stick: { position: "absolute" },
  lever: { position: "absolute", left: 10 },
  engine: { gap: GAP, width: LEVER },
  roll: { position: "absolute", right: 0, width: "50%", flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 6 },
  buttons: { position: "absolute", left: 0, right: 0, flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between", paddingLeft: 10 + LEVER + 10, paddingRight: 10 },
  middle: { left: 228, right: 184, paddingLeft: 0, paddingRight: 0 },
  ring: { position: "absolute", inset: -7, borderRadius: 999, borderWidth: 3, borderColor: colors.sun },
  frame: { position: "absolute", inset: -5, borderWidth: 3, borderColor: colors.sun },
  rows: { alignItems: "flex-end", gap: 6 },
  group: { flexDirection: "row", gap: 6 },
});
