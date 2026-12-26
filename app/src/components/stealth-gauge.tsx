// The gauge of the stealth practice (AP-50): how far the ship's own light reaches, and where the
// hunters are. A hunter inside the light sees the ship. What to do now stands below it for a moment
// whenever that changes; a tap brings it back or puts it away.
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { frame } from "@/components/frame";
import type { Hunt } from "@/core/sortie";
import { type Advice, gauge, GAUGE_M, MOOD_COLOR } from "@/flight/stealth";
import { metres } from "@/flight/words";
import { colors, typeface } from "@/theme";

/** So long the words stay, ms. */
const READ = 9000;
const TICKS = [4000, 8000, 12_000];

export function StealthGauge({ hunt, advice, brief = false }: { hunt: Hunt; advice: Advice; brief?: boolean }) {
  const [open, setOpen] = useState(true);
  useEffect(() => {
    setOpen(true);
    const t = setTimeout(() => setOpen(false), READ);
    return () => clearTimeout(t);
  }, [advice.title]);
  const g = gauge(hunt);
  const percent = (x: number) => `${(100 * x).toFixed(1)}%` as const;
  return (
    <Pressable style={styles.box} testID="stealth" onPress={() => setOpen(!open)}
      accessibilityLabel={`${advice.title}. ${advice.text}`} accessibilityHint="Tippen klappt die Hinweise ein und aus">
      <View style={styles.head}>
        <Text style={[styles.title, { color: g.color }]} numberOfLines={1} testID="stealth-title">{advice.title}</Text>
        <Text style={styles.small} testID="stealth-way">Hafen {metres(Math.max(0, hunt.wayM))}</Text>
      </View>
      <View style={styles.bar}>
        <View style={styles.track}>
          <View style={[styles.light, { width: percent(g.light), backgroundColor: g.color }]} />
          {TICKS.map((m) => <View key={m} style={[styles.tick, { left: percent(m / GAUGE_M) }]} />)}
        </View>
        {g.hunters.map((h) => (
          <View key={h.id} style={[styles.hunter, { left: percent(h.at), backgroundColor: MOOD_COLOR[h.mood] }]} />
        ))}
      </View>
      <View style={styles.head}>
        <Text style={styles.scale}>du</Text>
        {TICKS.map((m) => <Text key={m} style={[styles.scale, styles.at, { left: percent(m / GAUGE_M) }]}>{m / 1000} km</Text>)}
      </View>
      {open && !brief && <Text style={styles.text} testID="stealth-text">{advice.text}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    width: "100%", maxWidth: 340, gap: 4, paddingHorizontal: 14, paddingVertical: 8,
    ...frame({ line: "rgba(169, 200, 255, 0.45)", edge: colors.accent, fill: "rgba(9, 14, 30, 0.8)", cut: 12 }),
  },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  title: { fontFamily: typeface, fontSize: 14.5, fontWeight: "700", flexShrink: 1 },
  small: { color: colors.text, fontFamily: typeface, fontSize: 12, fontVariant: ["tabular-nums"] },
  bar: { height: 18, justifyContent: "center" },
  track: { height: 7, borderRadius: 4, backgroundColor: "rgba(200, 215, 255, 0.18)", overflow: "hidden" },
  light: { position: "absolute", left: 0, top: 0, bottom: 0, opacity: 0.85 },
  tick: { position: "absolute", top: 0, bottom: 0, width: 1, backgroundColor: "rgba(6, 10, 24, 0.7)" },
  hunter: { position: "absolute", width: 9, height: 9, marginLeft: -4.5, transform: [{ rotate: "45deg" }], borderWidth: 1.5, borderColor: "#060a18" },
  scale: { color: colors.muted, fontSize: 10, lineHeight: 12 },
  at: { position: "absolute", width: 40, marginLeft: -20, textAlign: "center" },
  text: { color: colors.text, fontSize: 13.5, lineHeight: 18 },
});
