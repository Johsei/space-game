// The solar system in 3D (AP-13): real positions right now, the own ship in focus. Drag to
// turn, pinch or scroll to zoom from the ship's hull out to Neptune's orbit.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SCENE_NAMES } from "@/bodies";
import { IconButton, orbitWords } from "@/components/home-parts";
import { PLANES, scaleLine } from "@/components/flight-chart";
import { Icon } from "@/components/icon";
import { SolarSystem3D } from "@/components/solar-system-3d";
import { SHIP_NAME } from "@/flight/words";
import { PLACE_SHORT_BY_KEY } from "@/game-text";
import { loadPlayer } from "@/online/link";
import { around } from "@/online/universe";
import { useStoredUniverse } from "@/online/use-universe";
import { heightOfShip, orbitOfShip, type SaveGame, viewAt } from "@/core/game";
import { orbitMotion } from "@/core/scene";
import { dateTime, distance, duration, speed } from "@/format";
import type { FixedKey, FocusKey, PlaneKey, SolarRenderer } from "@/scene3d/renderer";
import { loadSave } from "@/save";
import { colors, space, typeface } from "@/theme";
import { useNow } from "@/use-now";

type Chip = { key: FocusKey | "overview"; label: string };

export default function SolarSystemScreen() {
  const insets = useSafeAreaInsets();
  const now = useNow(1_000);
  const renderer = useRef<SolarRenderer>(null);
  // Read on every render (once a second): a game started on the bridge shows up here.
  const save = loadSave();
  const shipName = save?.setup.shipName;
  const inUniverse = useStoredUniverse();
  const own = inUniverse && around(loadPlayer().key, now.getTime() / 1000).ships.find((s) => s.own);
  const ownName = own && SHIP_NAME[own.model];
  const first: FocusKey = own ? "own" : shipName ? "ship" : "carillon";
  const [focus, setFocus] = useState<FocusKey | "overview">(first);
  const where = focus === "own" && own ? orbitWords(own) : focus === "ship" && save ? whereabouts(save, now) : undefined;

  const names = useMemo((): Record<FixedKey, string> => ({
    ...SCENE_NAMES, ...PLACE_SHORT_BY_KEY, ship: shipName ?? "Schiff", own: ownName ?? "", carillon: "Carillon", longshore: "Longshore",
  }), [shipName, ownName]);
  const chips: Chip[] = [
    ...(ownName ? [{ key: "own" as const, label: ownName }] : []),
    { key: "carillon", label: "Carillon" },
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

  const [plane, setPlane] = useState<PlaneKey>();
  const [scale, setScale] = useState<{ rings?: number; arrows?: number }>({});
  const lie = (key: PlaneKey) => {
    const next = plane === key ? undefined : key;
    setPlane(next);
    renderer.current?.setPlane(next);
  };

  const [visible, setVisible] = useState(true);
  useFocusEffect(useCallback(() => {
    setVisible(true);
    return () => setVisible(false);
  }, []));

  const choose = (key: FocusKey | "overview") => {
    setFocus(key);
    if (key === "overview") renderer.current?.overview();
    else renderer.current?.setFocus(key);
  };

  return (
    <View style={styles.root}>
      {/* Tabs stay mounted when left. A map nobody looks at keeps the memory the flight needs. */}
      {visible && <SolarSystem3D
        initialFocus={focus === "overview" ? "sun" : focus}
        names={names}
        onReady={(r) => {
          renderer.current = r;
          r.setPlane(plane);
        }}
        onFocus={setFocus}
        onScale={(rings, arrows) => setScale({ rings, arrows })}
      />}
      <View style={[styles.top, { paddingTop: insets.top + space.s }]} pointerEvents="box-none">
        <View style={styles.head}>
          <IconButton icon="back" label="Zurück" testID="map-back" onPress={() => (router.canGoBack() ? router.back() : router.navigate("/"))} />
          <View>
            <Text style={styles.title}>Karte</Text>
            <Text style={styles.time}>Jetzt: {dateTime(now)}</Text>
          </View>
        </View>
        {where !== undefined && (
          <Text style={styles.where} testID="ship-where">{where}</Text>
        )}
      </View>
      <View style={[styles.side, { top: insets.top + space.s, right: insets.right + space.m }]} pointerEvents="box-none">
        {PLANES.filter((p) => own || p.key !== "ship").map((p) => (
          <Pressable key={p.key} onPress={() => lie(p.key)} testID={`plane-${p.key}`} accessibilityRole="button" accessibilityLabel={`Ebene: ${p.name}`}
            style={[styles.plane, plane === p.key && styles.chipActive]}>
            <Icon name={p.icon} color={plane === p.key ? "#06101f" : colors.text} />
          </Pressable>
        ))}
      </View>
      <View style={styles.bottom} pointerEvents="box-none">
        {plane !== undefined && <Text style={[styles.hint, { textAlign: "left" }]} testID="chart-scale">{scaleLine(plane, scale.rings, scale.arrows)}</Text>}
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
  head: { flexDirection: "row", alignItems: "center", gap: space.m },
  title: { color: colors.text, fontFamily: typeface, fontSize: 20, fontWeight: "700" },
  time: { color: colors.text, textShadowColor: "#000", textShadowRadius: 5, fontSize: 13, marginTop: 2 },
  where: { color: colors.good, fontSize: 13, marginTop: 2 },
  side: { position: "absolute", gap: 6 },
  plane: {
    width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(16, 22, 42, 0.85)", borderWidth: 1, borderColor: colors.cardBorder,
  },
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
