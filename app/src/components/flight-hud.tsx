// The corner instrument of flight and fight (E-038): speed in the middle, around it one arc each
// for hull, tank, crew and guns. Words appear only when something needs attention; everything
// else is in the menu that folds out beside it.
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, G, Path, Rect } from "react-native-svg";

import { frame, LOOKS } from "@/components/frame";
import type { IconName } from "@/components/icon";
import { Scroll } from "@/components/scroll";
import { TouchButton } from "@/components/touch-controls";
import { CONTROL_HINT, CONTROLS, type HelmSetup } from "@/flight/setup";
import { colors, space, typeface } from "@/theme";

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

export function StatusDial({ speed, notes, arcs, rack, onTap }: {
  /** Number and unit with a blank between. */
  speed: string;
  /** Left out where they stand beside the dial. */
  notes?: string[];
  arcs: Arc[];
  /** Right below the dial. */
  rack?: ReactNode;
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
      {rack}
      {notes && <DialNotes notes={notes} arcs={arcs} />}
    </View>
  );
}

/** Words of the dial: under it, or beside it where height is scarce. */
export function DialNotes({ notes, arcs }: { notes: string[]; arcs: Arc[] }) {
  return (
    <View pointerEvents="none">
      {notes.map((n) => <Text key={n} style={styles.note} testID="flight-note">{n}</Text>)}
      {arcs.map((a) => a.alert && <Text key={a.key} style={[styles.note, styles.alert]} testID={`alert-${a.key}`}>{a.alert}</Text>)}
    </View>
  );
}

/** Missiles, small: one stroke for every tube, full, empty or being loaded, and how many are left in the magazine. */
export function MissileRack({ tubes, loaded, loading, stock }: { tubes: number; loaded: number; loading?: number; stock: number }) {
  const [wide, high] = [5, 13];
  const low = loaded + stock <= tubes / 2;
  return (
    <View style={styles.rack} pointerEvents="none" testID="missile-rack" accessibilityLabel={`${loaded} von ${tubes} Raketenrohren geladen, ${stock} Raketen im Magazin`}>
      <Svg width={tubes * (wide + 2)} height={high}>
        {Array.from({ length: tubes }, (_, i) => {
          const full = i < loaded ? 1 : i === loaded && loading !== undefined ? loading : 0;
          return (
            <G key={i}>
              <Rect x={i * (wide + 2)} y={0} width={wide} height={high} rx={1.6} fill="rgba(150, 170, 220, 0.24)" />
              {full > 0.02 && <Rect x={i * (wide + 2)} y={high * (1 - full)} width={wide} height={high * full} rx={1.6} fill={full < 1 ? "rgba(255, 210, 120, 0.55)" : colors.sun} />}
            </G>
          );
        })}
      </Svg>
      <Text style={[styles.note, low && styles.alert]} testID="missile-stock">+{stock}</Text>
    </View>
  );
}

export interface MenuItem {
  icon: IconName;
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
      <Scroll contentContainerStyle={styles.list}>
        <View style={styles.head}>
          <View style={styles.legend}>
            {arcs.map((a) => (
              <View key={a.key} style={styles.key}>
                <Svg width={12} height={12} viewBox="-5 -5 10 10"><Path d={SIGN[a.key]} fill={a.alert ? colors.warn : COLOR[a.key]} fillRule="evenodd" /></Svg>
                <Text style={styles.keyText}>{a.name} {Math.round(a.value * 100)} %</Text>
              </View>
            ))}
          </View>
          <TouchButton icon="close" label="Schließen" testID="flight-menu-close" height={40} onTap={onClose} />
        </View>
        <View style={styles.wrap}>
          {items.map((m) => (
            <View key={m.testID} style={styles.item}>
              <TouchButton icon={m.icon} both label={m.label} testID={m.testID} height={44} width="100%" active={m.active} onTap={() => {
                if (!m.stay) onClose();
                m.onTap();
              }} />
            </View>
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
      </Scroll>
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
  speed: { color: colors.text, fontFamily: typeface, fontSize: 20, lineHeight: 23, fontWeight: "700", ...shade },
  unit: { color: colors.text, fontFamily: typeface, fontSize: 11, lineHeight: 13, opacity: 0.85, ...shade },
  rack: { flexDirection: "row", alignItems: "center", gap: 5, height: 17, marginTop: 1 },
  note: { color: colors.text, fontFamily: typeface, fontSize: 11, lineHeight: 14.5, ...shade },
  alert: { color: colors.warn, fontSize: 12, fontWeight: "700" },
  menu: { position: "absolute", ...frame(LOOKS.plate) },
  list: { padding: space.m, gap: 10 },
  head: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: space.s },
  legend: { flex: 1, flexDirection: "row", flexWrap: "wrap", columnGap: 12, rowGap: 2 },
  key: { flexDirection: "row", alignItems: "center", gap: 5 },
  keyText: { color: colors.text, fontFamily: typeface, fontSize: 12, lineHeight: 17 },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  item: { flexGrow: 1, flexBasis: "46%" },
  title: { color: colors.muted, fontFamily: typeface, fontSize: 12, fontWeight: "700" },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 16 },
});
