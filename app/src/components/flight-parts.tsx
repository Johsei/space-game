// Small instruments and shared styles of the flight screens.
import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { frame, LOOKS } from "@/components/frame";
import { TouchButton } from "@/components/touch-controls";
import { SortieBody, type SortieOrbit } from "@/core/sortie";
import type { Flight } from "@/flight/flight";
import { duration, metres, pace } from "@/flight/words";
import { colors, space, typeface } from "@/theme";

export function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.choice}>
      <Text style={styles.label}>{title}</Text>
      <View style={styles.wrap}>{children}</View>
    </View>
  );
}

export function OrbitTable({ orbit, body }: { orbit: SortieOrbit; body: SortieBody }) {
  const moon = body === SortieBody.Moon;
  const lines: [string, string][] = [
    ["Höchster Punkt", orbit.highM === undefined ? `keiner: verlässt ${moon ? "den Mond" : "die Erde"}` : metres(orbit.highM)],
    ["Tiefster Punkt", orbit.lowM < 0 ? `in ${moon ? "dem Mond" : "der Erde"}` : metres(orbit.lowM)],
    ...(orbit.periodS === undefined ? [] : [["Ein Umlauf", duration(orbit.periodS).replace("in ", "")] as [string, string]]),
  ];
  return (
    <View style={styles.table} testID="orbit-table" pointerEvents="none">
      {lines.map(([name, value]) => <Text key={name} style={styles.small}>{name} <Text style={styles.strong}>{value}</Text></Text>)}
    </View>
  );
}

const GAUGE = 88;

/** Docking gauge: the dot is the station's port as seen from the ship's; push towards it. */
export function DockGauge({ session, hint }: { session: Flight; hint?: string }) {
  const { approach: a } = session.now;
  // Finer the closer we are.
  const full = Math.max(3, a.distanceM * 0.2);
  const far = Math.hypot(a.rightM, a.upM);
  const k = (far > full ? full / far : 1) / full;
  const spot = (m: number) => m * k * (GAUGE / 2 - 8);
  const goal = Math.max(8, (session.place.offsetLimitM / full) * (GAUGE - 16));
  const row = (name: string, value: string, ok: boolean) => (
    <Text style={styles.value}>{name} <Text style={ok ? styles.good : styles.warn}>{value}</Text></Text>
  );
  return (
    <View style={styles.dock} pointerEvents="none" testID="flight-gauge">
      <View style={styles.row}>
        <View style={styles.gauge}>
          <View style={[styles.line, { left: 0, right: 0, top: GAUGE / 2 - 1.5, height: 1 }]} />
          <View style={[styles.line, { top: 0, bottom: 0, left: GAUGE / 2 - 1.5, width: 1 }]} />
          <View style={[styles.goal, {
            width: goal, height: goal, borderRadius: goal, left: GAUGE / 2 - goal / 2 - 1, top: GAUGE / 2 - goal / 2 - 1,
          }]} />
          <View style={[styles.dot, a.offsetOk && styles.dotGood, {
            left: GAUGE / 2 - 6 + spot(a.rightM), top: GAUGE / 2 - 6 - spot(a.upM),
          }]} />
        </View>
        <View>
          {row("Dock", metres(a.distanceM), true)}
          {row("Tempo", pace(a.closingMPerS), a.speedOk)}
          {row("Versatz", metres(far), a.offsetOk)}
          {row("Winkel", `${Math.round((a.angleRad * 180) / Math.PI)}°`, a.angleOk)}
        </View>
      </View>
      {hint && <Text style={styles.hint}>{hint}</Text>}
    </View>
  );
}

/** Opening of the bow camera, degrees from top to bottom, as in `probe3d/stage.ts`. */
const BOW_FOV = 58;
/** Frame, cross hairs and numbers over the picture of the bow camera. The ring lies on the station's
 *  port; the ship is right when it is around the cross. */
export function BowCamera({ session, width, height, onClose }: { session: Flight; width: number; height: number; onClose: () => void }) {
  const { approach: a, clamps } = session.now;
  const ahead = Math.max(0.6, a.distanceM);
  const px = height / 2 / Math.tan((BOW_FOV * Math.PI) / 360);
  const off = Math.hypot(a.rightM, a.upM);
  const ring = Math.max(14, Math.min(height * 0.72, (2 * 3.2 * px) / ahead));
  // Beside the ring's edge there is nothing to aim at: keep it in the picture.
  const spot = (m: number, half: number) => Math.max(-half, Math.min(half, (m / ahead) * px));
  const good = a.offsetOk && a.angleOk;
  const value = (name: string, text: string, ok: boolean) => (
    <Text style={styles.value}>{name} <Text style={ok ? styles.good : styles.warn}>{text}</Text></Text>
  );
  return (
    <View testID="bow-camera" pointerEvents="box-none">
      <View style={[styles.bow, { width, height }]} pointerEvents="box-none">
        {clamps === 0 && <>
          <View style={[styles.line, { left: width / 2 - 14, width: 28, top: height / 2 - 1.5, height: 1 }]} pointerEvents="none" />
          <View style={[styles.line, { top: height / 2 - 14, height: 28, left: width / 2 - 1.5, width: 1 }]} pointerEvents="none" />
          <View pointerEvents="none" style={[styles.goal, !good && { borderColor: colors.warn }, {
            width: ring, height: ring, borderRadius: ring, left: width / 2 - ring / 2 - 1 + spot(a.rightM, width / 2 - 10), top: height / 2 - ring / 2 - 1 - spot(a.upM, height / 2 - 10),
          }]} />
        </>}
        <Text style={[styles.small, { position: "absolute", left: 7, top: 4 }]}>{clamps > 0 ? "Klammern greifen" : "Bug"}</Text>
        <View style={{ position: "absolute", right: 0, top: 0 }}>
          <TouchButton icon="close" label="Bugkamera aus" testID="bow-close" width={34} height={34} onTap={onClose} />
        </View>
      </View>
      <View style={[styles.bowNotes, { width }]} pointerEvents="none" testID="flight-gauge">
        {value("Dock", metres(a.distanceM), true)}
        {value("Tempo", pace(a.closingMPerS), a.speedOk)}
        {value("Versatz", metres(off), a.offsetOk)}
        {value("Winkel", `${Math.round((a.angleRad * 180) / Math.PI)}°`, a.angleOk)}
      </View>
    </View>
  );
}

const shade = { textShadowColor: "#000", textShadowRadius: 6 };

export const flightStyles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000", overflow: "hidden" },
  loading: { position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", gap: space.m },
  top: { position: "absolute", left: 0, right: 0, top: 0, gap: space.s, alignItems: "stretch" },
  row: { flexDirection: "row", alignItems: "center", gap: space.s },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  beside: { alignItems: "flex-start", gap: 6, paddingTop: 2 },
  table: { paddingTop: 4, gap: 1 },
  strong: { fontWeight: "700", fontSize: 13 },
  alarm: { position: "absolute", left: 0, right: 0, alignItems: "center", gap: 4, paddingHorizontal: space.m },
  coach: {
    width: "100%", maxWidth: 340, gap: 6, paddingHorizontal: 14, paddingVertical: 10,
    ...frame({ line: "rgba(255, 196, 84, 0.6)", edge: colors.sun, fill: "rgba(12, 16, 30, 0.86)", cut: 12 }),
  },
  coachTitle: { color: colors.sun, fontFamily: typeface, fontSize: 15, fontWeight: "700" },
  coachText: { color: colors.text, fontSize: 14, lineHeight: 19 },
  banner: { color: colors.text, fontFamily: typeface, fontSize: 14.5, lineHeight: 19, fontWeight: "700", textAlign: "center", ...shade },
  bad: { color: "#ff7a6b" },
  calm: { color: colors.text, fontSize: 12.5, fontWeight: "600" },
  clearance: { flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 12, paddingVertical: 5, ...frame({ ...LOOKS.glass, fill: "rgba(9, 14, 30, 0.6)" }) },
  lampOf: { width: 8, height: 8, borderRadius: 4 },
  bow: { borderWidth: 1.5, borderColor: "rgba(169, 200, 255, 0.75)", overflow: "hidden" },
  bowNotes: { flexDirection: "row", flexWrap: "wrap", columnGap: 10, justifyContent: "space-between", paddingTop: 2, paddingHorizontal: 2 },
  small: { color: colors.text, fontSize: 12, lineHeight: 16, fontVariant: ["tabular-nums"], ...shade },
  hint: { color: colors.text, fontFamily: typeface, fontSize: 12, lineHeight: 17, ...shade },
  good: { color: colors.good, fontWeight: "700" },
  warn: { color: colors.warn, fontWeight: "700" },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  problem: { color: colors.warn, backgroundColor: colors.warnBackground, padding: space.s, borderRadius: 8 },
  actions: { position: "absolute", left: 76, right: 10, gap: 6, alignItems: "flex-start" },
  middle: { left: 228, right: 184 },
  mapBar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "flex-end", gap: space.m, paddingHorizontal: 10 },
  mapSide: { flex: 1, gap: space.s, maxWidth: 460 },
  choice: { gap: 4 },
  label: { color: colors.text, fontFamily: typeface, fontSize: 12, fontWeight: "700", ...shade },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  panel: {
    position: "absolute", maxWidth: 420, gap: space.m, padding: space.m, ...frame(LOOKS.plate),
  },
  cardBox: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center", paddingHorizontal: space.m },
  cardAside: { top: 0, alignItems: "flex-end", justifyContent: "center", paddingBottom: 0 },
  card: {
    width: "100%", maxWidth: 460, gap: space.m, padding: space.l, ...frame({ ...LOOKS.plate, fill: "rgba(9, 14, 30, 0.86)" }),
  },
  berth: {
    width: "100%", maxWidth: 460, gap: space.s, padding: space.m, ...frame({ ...LOOKS.plate, fill: "rgba(9, 14, 30, 0.8)" }),
  },
  title: { color: colors.text, fontFamily: typeface, fontSize: 18, fontWeight: "700" },
  value: { color: colors.text, fontFamily: typeface, fontSize: 12, lineHeight: 18, ...shade },
  dock: { maxWidth: 304, gap: 6, padding: 8, paddingLeft: 10, paddingRight: 12, ...frame({ ...LOOKS.glass, fill: "rgba(9, 14, 30, 0.55)" }) },
  gauge: {
    width: GAUGE, height: GAUGE, borderRadius: GAUGE, borderWidth: 1, borderColor: "rgba(200, 215, 255, 0.5)",
    backgroundColor: "rgba(10, 16, 34, 0.6)", overflow: "hidden",
  },
  line: { position: "absolute", backgroundColor: "rgba(200, 215, 255, 0.35)" },
  goal: { position: "absolute", borderWidth: 1.5, borderColor: colors.good },
  dot: { position: "absolute", width: 10, height: 10, borderRadius: 5, backgroundColor: colors.warn },
  dotGood: { backgroundColor: colors.good },
});

const styles = flightStyles;
