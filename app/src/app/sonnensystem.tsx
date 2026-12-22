// The solar system in 3D (AP-13): real positions right now, the own ship in focus. Drag to
// turn, pinch or scroll to zoom from the ship's hull out to Neptune's orbit.
import { useMemo, useRef, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SCENE_NAMES } from "@/bodies";
import { SolarSystem3D } from "@/components/solar-system-3d";
import { PLACE_SHORT_BY_KEY } from "@/game-text";
import { heightOfShip, orbitOfShip, type SaveGame, viewAt } from "@/core/game";
import { orbitMotion } from "@/core/scene";
import { dateTime, distance, duration, speed } from "@/format";
import type { FocusKey, SolarRenderer } from "@/scene3d/renderer";
import { loadSave } from "@/save";
import { colors, space } from "@/theme";
import { useNow } from "@/use-now";

type Chip = { key: FocusKey | "overview"; label: string };

export default function SolarSystemScreen() {
  const insets = useSafeAreaInsets();
  const now = useNow(1_000);
  const renderer = useRef<SolarRenderer>(null);
  // Read on every render (once a second): a game started on the bridge shows up here.
  const save = loadSave();
  const shipName = save?.setup.shipName;
  const where = save && whereabouts(save, now);
  const [focus, setFocus] = useState<FocusKey | "overview">(shipName ? "ship" : "earth");

  const names = useMemo(
    () => ({ ...SCENE_NAMES, ...PLACE_SHORT_BY_KEY, ship: shipName ?? "Schiff" }) as Record<FocusKey, string>,
    [shipName],
  );
  const chips: Chip[] = [
    ...(shipName ? [{ key: "ship" as const, label: shipName }] : []),
    { key: "earth", label: "Erde" },
    { key: "moon", label: "Mond" },
    { key: "sun", label: "Sonne" },
    { key: "overview", label: "Übersicht" },
    { key: "mercury", label: "Merkur" },
    { key: "venus", label: "Venus" },
    { key: "mars", label: "Mars" },
    { key: "jupiter", label: "Jupiter" },
    { key: "saturn", label: "Saturn" },
    { key: "uranus", label: "Uranus" },
    { key: "neptune", label: "Neptun" },
  ];

  const choose = (key: FocusKey | "overview") => {
    setFocus(key);
    if (key === "overview") renderer.current?.overview();
    else renderer.current?.setFocus(key);
  };

  return (
    <View style={styles.root}>
      <SolarSystem3D
        initialFocus={shipName ? "ship" : "earth"}
        names={names}
        onReady={(r) => {
          renderer.current = r;
        }}
        onFocus={setFocus}
      />
      <View style={[styles.top, { paddingTop: insets.top + space.s }]} pointerEvents="box-none">
        <Text style={styles.title}>Karte</Text>
        <Text style={styles.time}>Jetzt: {dateTime(now)}</Text>
        {focus === "ship" && where !== undefined && (
          <Text style={styles.where} testID="ship-where">{where}</Text>
        )}
      </View>
      <View style={styles.bottom} pointerEvents="box-none">
        <ScrollView horizontal showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}>
          {chips.map((c) => (
            <Pressable key={c.key} onPress={() => choose(c.key)} testID={`focus-${c.key}`}
              style={[styles.chip, focus === c.key && styles.chipActive]}>
              <Text style={[styles.chipText, focus === c.key && styles.chipTextActive]}>{c.label}</Text>
            </Pressable>
          ))}
        </ScrollView>
        <Text style={styles.hint}>
          Ziehen dreht, zwei Finger zoomen, Namen antippen.{" "}
          <Text
            accessibilityRole="link"
            style={styles.link}
            onPress={() => void Linking.openURL("/textures/CREDITS.md")}
          >
            Bildnachweis
          </Text>
        </Text>
      </View>
    </View>
  );
}

/** Where the ship is, in a line: height and, on an orbit, the time of one turn. */
function whereabouts(save: SaveGame, now: Date): string | undefined {
  const r = viewAt(save, now);
  if (!r.ok) return undefined;
  const h = heightOfShip(r.view);
  const orbit = orbitOfShip(r.view);
  const motion = orbit && orbitMotion(orbit, r.view.nowEt);
  const height = `${distance(h.heightM)} über ${h.overMoon ? "dem Mond" : "der Erde"}`;
  return motion ? `${height} · ${speed(motion.speedMPerS)} · Umlauf in ${duration(motion.periodS)}` : height;
}

const styles = StyleSheet.create({
  link: { textDecorationLine: "underline" },
  root: { flex: 1, backgroundColor: "#000" },
  top: { position: "absolute", left: 0, right: 0, top: 0, paddingHorizontal: space.l },
  title: { color: colors.text, fontSize: 22, fontWeight: "700" },
  time: { color: colors.text, textShadowColor: "#000", textShadowRadius: 5, fontSize: 13, marginTop: 2 },
  where: { color: colors.good, fontSize: 13, marginTop: 2 },
  bottom: { position: "absolute", left: 0, right: 0, bottom: space.s, gap: space.xs },
  chips: { paddingHorizontal: space.l, gap: space.s },
  chip: {
    minHeight: 36,
    paddingHorizontal: space.m,
    borderRadius: 18,
    justifyContent: "center",
    backgroundColor: "rgba(16, 22, 42, 0.85)",
    borderWidth: 1,
    borderColor: colors.cardBorder,
  },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontSize: 14, fontWeight: "600" },
  chipTextActive: { color: "#06101f" },
  hint: { color: colors.text, textShadowColor: "#000", textShadowRadius: 5, fontSize: 11, paddingHorizontal: space.l, textAlign: "center" },
});
