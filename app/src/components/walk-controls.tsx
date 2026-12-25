// What is on the screen while the player walks about (AP-41): a stick for the feet, and what they can do where
// they stand. The head turns with a finger on the picture.
import { useEffect, useRef } from "react";
import { StyleSheet, Text, View } from "react-native";

import { ThumbStick, TouchButton } from "@/components/touch-controls";
import type { Flight } from "@/flight/flight";
import { STRIDES } from "@/flight/walk";
import { colors } from "@/theme";

export interface WalkControlsProps {
  session: Flight;
  /** Ship or station and the room. */
  where: string;
  top: number;
  bottom: number;
  wide: boolean;
}

export function WalkControls({ session, where, top, bottom, wide }: WalkControlsProps) {
  const { foot } = session.now;
  const act = useRef(() => {});
  act.current = () => {
    if (foot.canSit) session.sitDown();
    else if (foot.canRideUp || foot.canRideDown) session.ride(foot.canRideUp);
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const held = new Set<string>();
    const go = () => {
      const [ahead, aside] = STRIDES.reduce(([a, b], [codes, x, y]) => (codes.some((c) => held.has(c)) ? [a + x, b + y] : [a, b]), [0, 0]);
      // Without a stick one walks; with the shift key one runs.
      const pace = (held.has("ShiftLeft") || held.has("ShiftRight") ? 1 : 0.45) / Math.max(1, Math.hypot(ahead, aside));
      Object.assign(session.walk, { ahead: ahead * pace, aside: aside * pace });
    };
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === "KeyE" && !e.repeat) act.current();
      held.add(e.code);
      go();
    };
    const up = (e: KeyboardEvent) => {
      held.delete(e.code);
      go();
    };
    const clear = () => {
      held.clear();
      go();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      clear();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, [session]);

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" testID="walk-controls">
      <View style={[styles.where, { top: top + 16 }]} pointerEvents="none"><Text style={styles.place} testID="walk-where">{where}</Text></View>
      <View style={[styles.stick, { left: wide ? 40 : 24, bottom: bottom + 34 }]} pointerEvents="box-none">
        <ThumbStick label="Gehen" icon="walk" testID="walk-stick" words={{ up: "vor", down: "zurück" }}
          onMove={(x, y) => Object.assign(session.walk, { ahead: y, aside: x })} />
      </View>
      <View style={[styles.acts, { bottom: bottom + 46 }]} pointerEvents="box-none">
        {foot.canRideUp && <TouchButton both main icon="rise" label="Nach oben" testID="walk-up" height={50} onTap={() => session.ride(true)} />}
        {foot.canRideDown && <TouchButton both main icon="sink" label="Nach unten" testID="walk-down" height={50} onTap={() => session.ride(false)} />}
        {foot.canSit ? <TouchButton both main icon="sit" label="Hinsetzen" testID="walk-sit" height={50} onTap={() => session.sitDown()} />
          : <TouchButton both icon="steer" label="Zurück ans Steuer" testID="walk-helm" height={44} onTap={() => session.toHelm()} />}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  where: { position: "absolute", left: 70, right: 70, alignItems: "center" },
  place: { color: colors.text, fontSize: 15, fontWeight: "700", textShadowColor: "#000", textShadowRadius: 6 },
  stick: { position: "absolute" },
  acts: { position: "absolute", right: 16, alignItems: "flex-end", gap: 10 },
});
