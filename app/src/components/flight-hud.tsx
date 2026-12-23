// The corner instrument of flight and fight (E-038): speed in the middle, around it one arc each
// for hull, tank, crew and guns. Words appear only when something needs attention; everything
// else is in the menu that folds out beside it.
import type { ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Path } from "react-native-svg";

import { TouchButton } from "@/components/touch-controls";
import { CONTROL_HINT, CONTROLS, type HelmSetup } from "@/flight/setup";
import { colors, space } from "@/theme";

export const DIAL = 92;
const R = 41;
const MID = DIAL / 2;

export type ArcKey = "hull" | "tank" | "crew" | "guns";

export interface Arc {
  key: ArcKey;
  name: string;
  /** 0 to 1. */
  value: number;
  /** Too low, too hot: red, and named beside the dial. */
  alert?: string;
}

const COLOR: Record<ArcKey, string> = { hull: colors.good, tank: "#5cb8ff", crew: "#c9a2ff", guns: colors.sun };

/** Signs 8 units wide around (0, 0): shield, drop, person, crosshair. */
const SIGN: Record<ArcKey, string> = {
  hull: "M0 -4 L3.4 -2.7 V0.3 C3.4 2.4 1.6 3.6 0 4.3 C-1.6 3.6 -3.4 2.4 -3.4 0.3 V-2.7 Z",
  tank: "M0 -4.3 C1.7 -1.7 3 -0.2 3 1.4 A3 3 0 0 1 -3 1.4 C-3 -0.2 -1.7 -1.7 0 -4.3 Z",
  crew: "M0 -4 A1.9 1.9 0 1 1 0 -0.2 A1.9 1.9 0 1 1 0 -4 Z M-3.4 4 C-3.4 1.7 -1.9 0.7 0 0.7 C1.9 0.7 3.4 1.7 3.4 4 Z",
  guns: "M-0.7 -4.2 H0.7 V-1.6 H-0.7 Z M-0.7 1.6 H0.7 V4.2 H-0.7 Z M-4.2 -0.7 H-1.6 V0.7 H-4.2 Z M1.6 -0.7 H4.2 V0.7 H1.6 Z",
};

const on = (deg: number, r = R): [number, number] => {
  const a = ((deg - 90) * Math.PI) / 180;
  return [MID + r * Math.cos(a), MID + r * Math.sin(a)];
};

function sweep(from: number, to: number): string {
  const [x0, y0] = on(from);
  const [x1, y1] = on(to);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${R} ${R} 0 ${to - from > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

export function StatusDial({ speed, notes, arcs, onTap }: {
  /** Number and unit with a blank between. */
  speed: string;
  notes: string[];
  arcs: Arc[];
  onTap: () => void;
}) {
  const [number, unit] = speed.split(" ");
  const part = 360 / arcs.length;
  return (
    <View testID="flight-dial" accessibilityRole="button" onPointerDown={onTap} style={styles.dialBox}
      accessibilityLabel={`${speed}. ${arcs.map((a) => `${a.name} ${Math.round(a.value * 100)} Prozent`).join(", ")}. Menü öffnen`}>
      <View style={styles.dial}>
        <Svg width={DIAL} height={DIAL} style={StyleSheet.absoluteFill}>
          <Circle cx={MID} cy={MID} r={MID - 1} fill="rgba(8, 13, 30, 0.6)" />
          {Array.from({ length: 24 }, (_, i) => (
            <Path key={i} d={`M${on(i * 15, 33).join(" ")} L${on(i * 15, i % 6 ? 34.5 : 36).join(" ")}`} stroke="rgba(190, 210, 255, 0.35)" strokeWidth={1} />
          ))}
          {arcs.map((a, i) => {
            const from = i * part + 13;
            const to = (i + 1) * part - 13;
            const color = a.alert ? colors.warn : COLOR[a.key];
            const [x, y] = on(i * part);
            const full = Math.max(0, Math.min(1, a.value));
            return (
              <G key={a.key}>
                <Path d={sweep(from, to)} stroke="rgba(150, 170, 220, 0.24)" strokeWidth={4} fill="none" strokeLinecap="round" />
                {full > 0.01 && <Path d={sweep(from, from + (to - from) * full)} stroke={color} strokeWidth={4} fill="none" strokeLinecap="round" />}
                <Path d={SIGN[a.key]} fill={color} fillRule="evenodd" transform={`translate(${x.toFixed(2)} ${y.toFixed(2)})`} />
              </G>
            );
          })}
        </Svg>
        <Text style={styles.speed} testID="helm-speed">{number}</Text>
        <Text style={styles.unit}>{unit}</Text>
      </View>
      {notes.map((n) => <Text key={n} style={styles.note} testID="flight-note">{n}</Text>)}
      {arcs.map((a) => a.alert && <Text key={a.key} style={[styles.note, styles.alert]} testID={`alert-${a.key}`}>{a.alert}</Text>)}
    </View>
  );
}

export interface MenuItem {
  label: string;
  testID: string;
  active?: boolean;
  /** The menu stays open. */
  stay?: boolean;
  onTap: () => void;
}

/** What folds out beside the dial. */
export function FlightMenu({ arcs, items, setup, onSetup, onClose, style, maxHeight }: {
  arcs: Arc[];
  items: MenuItem[];
  setup: HelmSetup;
  onSetup: (s: HelmSetup) => void;
  onClose: () => void;
  style: object;
  maxHeight: number;
}) {
  return (
    <View style={[styles.menu, style, { maxHeight }]} testID="flight-menu-panel">
      <ScrollView contentContainerStyle={styles.list}>
        <View style={styles.head}>
          <View style={styles.legend}>
            {arcs.map((a) => (
              <Text key={a.key} style={styles.key}>
                <Text style={{ color: a.alert ? colors.warn : COLOR[a.key] }}>● </Text>{a.name} {Math.round(a.value * 100)} %
              </Text>
            ))}
          </View>
          <TouchButton label="✕" testID="flight-menu-close" width={40} height={36} onTap={onClose} />
        </View>
        <View style={styles.wrap}>
          {items.map((m) => (
            <TouchButton key={m.testID} label={m.label} testID={m.testID} height={42} active={m.active} onTap={() => {
              if (!m.stay) onClose();
              m.onTap();
            }} />
          ))}
        </View>
        <Text style={styles.title}>Gas geben</Text>
        <View style={styles.wrap}>
          {CONTROLS.map(([key, name]) => (
            <TouchButton key={key} label={name} testID={`mode-${key}`} height={40} active={setup.control === key}
              onTap={() => onSetup({ ...setup, control: key })} />
          ))}
        </View>
        <Text style={styles.hint}>{CONTROL_HINT[setup.control]}</Text>
      </ScrollView>
    </View>
  );
}

/** A row in the corner: the dial and what stands beside it; `mirrored` when the hologram is left. */
export function HudCorner({ mirrored, children }: { mirrored: boolean; children: ReactNode }) {
  return <View style={[styles.corner, mirrored && { flexDirection: "row-reverse" }]} pointerEvents="box-none">{children}</View>;
}

const shade = { textShadowColor: "#000", textShadowRadius: 6 };

const styles = StyleSheet.create({
  corner: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
  dialBox: { width: 116, alignItems: "flex-start", gap: 1, cursor: "pointer" },
  dial: { width: DIAL, height: DIAL, alignItems: "center", justifyContent: "center", marginBottom: 2 },
  speed: { color: colors.text, fontSize: 21, lineHeight: 23, fontWeight: "700", fontVariant: ["tabular-nums"], ...shade },
  unit: { color: colors.text, fontSize: 11, lineHeight: 13, opacity: 0.85, ...shade },
  note: { color: colors.text, fontSize: 11, lineHeight: 14, fontWeight: "600", fontVariant: ["tabular-nums"], ...shade },
  alert: { color: colors.warn, fontSize: 12, fontWeight: "700" },
  menu: {
    position: "absolute", borderRadius: 16, backgroundColor: "rgba(12, 18, 38, 0.93)", borderWidth: 1, borderColor: colors.cardBorder,
  },
  list: { padding: space.m, gap: 10 },
  head: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: space.s },
  legend: { flex: 1, flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 2 },
  key: { color: colors.text, fontSize: 12, lineHeight: 17, fontVariant: ["tabular-nums"] },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  title: { color: colors.text, fontSize: 12, fontWeight: "600" },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 16 },
});
