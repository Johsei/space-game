// The solar system in 3D (AP-13): real positions right now, the own ship in focus. Drag to
// turn, pinch or scroll to zoom from the ship's hull out to Neptune's orbit.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { SCENE_NAMES } from "@/bodies";
import { frame, LOOKS } from "@/components/frame";
import { IconButton, orbitWords } from "@/components/home-parts";
import { Directory } from "@/components/directory";
import { directoryRoom, orbits, PLANES, scaleLine } from "@/components/flight-chart";
import { Icon } from "@/components/icon";
import { SolarSystem3D } from "@/components/solar-system-3d";
import { TouchButton } from "@/components/touch-controls";
import { dateToEt } from "@/core";
import type { SortieStation } from "@/core/sortie";
import { atHome, withJobs } from "@/flight/directory";
import { SHIP_NAME, STATION_NAME } from "@/flight/words";
import { PLACE_SHORT_BY_KEY } from "@/game-text";
import { loadPlayer } from "@/online/link";
import { around } from "@/online/universe";
import { moveShip, useStoredUniverse } from "@/online/use-universe";
import { heightOfShip, orbitOfShip, type SaveGame, viewAt } from "@/core/game";
import { orbitMotion, STATION_LABELS } from "@/core/scene";
import { dateTime, distance, duration, speed } from "@/format";
import type { FixedKey, FocusKey, PlaneKey, SolarRenderer } from "@/scene3d/renderer";
import { usePageSize } from "@/page-size";
import { loadSave } from "@/save";
import { colors, space, typeface } from "@/theme";
import { useNow } from "@/use-now";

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
    ...SCENE_NAMES, ...PLACE_SHORT_BY_KEY, ship: shipName ?? "Schiff", own: ownName ?? "", ...STATION_LABELS,
  }), [shipName, ownName]);
  const [listed, setListed] = useState(false);
  const size = usePageSize();
  const list = directoryRoom(size.width, size.height);
  const et = Math.floor(now.getTime() / 10_000) * 10;
  const groups = useMemo(() => {
    if (!listed) return [];
    const ships = inUniverse ? around(loadPlayer().key, et).ships : [];
    const anchored = ships.filter((s) => !s.own).map((s) => ({ go: `craft:${s.name}` as const, name: s.name, model: s.model, body: s.place.body, kind: s.there ? "wird gerade geflogen" : s.dockedAt === undefined ? "allein unterwegs" : `liegt an ${STATION_NAME[s.dockedAt]}` }));
    const all = atHome(dateToEt(new Date(1000 * et)), ships.find((s) => s.own)?.place.position ?? { x: 0, y: 0, z: 0 }, anchored);
    return withJobs(all, inUniverse?.own, et);
  }, [listed, et, inUniverse]);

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

  useEffect(() => renderer.current?.setCovered(listed && list.wide ? insets.left + 10 + list.px : 0, listed && !list.wide ? 10 + list.px : 0), [listed, list.wide, list.px, insets.left]);

  const [travelling, setTravelling] = useState<SortieStation>();
  const [said, setSaid] = useState<string>();
  const travel = (station: SortieStation) => {
    setTravelling(station);
    setSaid(undefined);
    void moveShip(inUniverse!, station).then((ok) => {
      setTravelling(undefined);
      if (ok) {
        renderer.current?.lookAgain();
        choose("own");
      } else setSaid("Versetzen hat nicht geklappt. Bist du online, und wird dein Schiff gerade nicht beschossen?");
    });
  };
  const choose = (key: FocusKey | "overview") => {
    setFocus(key);
    renderer.current?.setPicked(key === "overview" ? undefined : key);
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
        onFocus={(key) => {
          setFocus(key);
          renderer.current?.setPicked(key);
        }}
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
        {said !== undefined && <Text style={styles.said} testID="map-said">{said}</Text>}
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
      {!listed && <View style={styles.bottom} pointerEvents="box-none">
        {plane !== undefined && <Text style={[styles.hint, { textAlign: "left" }]} testID="chart-scale">{scaleLine(plane, scale.rings, scale.arrows)}</Text>}
        <View style={styles.foot}>
          <Pressable style={styles.list} testID="chart-list" accessibilityRole="button" onPress={() => setListed(true)}>
            <Icon name="list" size={20} color={colors.text} />
            <Text style={styles.listText}>Verzeichnis</Text>
          </Pressable>
        </View>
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
      </View>}
      {listed && <Directory groups={groups} focus={focus} own={own ? { go: "own", name: ownName! } : shipName ? { go: "ship", name: shipName } : undefined}
        onGo={choose} onClose={() => setListed(false)} onTravel={own && travel} travelling={travelling} berth={own?.dockedAt}
        actions={(e) => orbits(e.go) && <View style={styles.deeds}><TouchButton icon="orbit" label="Ganze Bahn" testID="chart-orbit" height={40} both onTap={() => renderer.current?.showOrbit(e.go)} /></View>}
        style={list.wide ? { left: insets.left + 10, top: insets.top + 64, bottom: 10, width: list.px } : { left: 10, right: 10, bottom: 10, height: list.px }} />}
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
  said: { color: "#ffb1a6", fontSize: 13, marginTop: 2, textShadowColor: "#000", textShadowRadius: 5 },
  deeds: { flexDirection: "row" },
  side: { position: "absolute", gap: 6 },
  plane: {
    width: 44, height: 44, alignItems: "center", justifyContent: "center", ...frame(LOOKS.glass),
  },
  bottom: { position: "absolute", left: 0, right: 0, bottom: space.s, gap: space.xs },
  foot: { flexDirection: "row", paddingHorizontal: space.l },
  list: { flexDirection: "row", alignItems: "center", gap: 8, height: 42, paddingHorizontal: space.m, ...frame(LOOKS.glass) },
  listText: { color: colors.text, fontFamily: typeface, fontSize: 13, fontWeight: "700" },
  chipActive: frame(LOOKS.on),
  hint: { color: colors.text, textShadowColor: "#000", textShadowRadius: 5, fontSize: 11, paddingHorizontal: space.l, textAlign: "center" },
});
