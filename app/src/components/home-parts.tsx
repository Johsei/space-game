// Building blocks of the start page: the ship's state, its picture, the ways in.
import { type ComponentRef, type ReactNode, useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { SCENE_NAMES } from "@/bodies";
import { Button } from "@/components/button";
import { cutOff, frame, LOOKS } from "@/components/frame";
import { Gauge } from "@/components/gauge";
import { Icon, type IconName } from "@/components/icon";
import { lastShip, ShipPicker } from "@/components/ship-picker";
import { SolarSystem3D } from "@/components/solar-system-3d";
import { roomScene, type ShipGlance } from "@/core/room";
import { STATION_LABELS } from "@/core/scene";
import { factsOf, type ShipModel, SortieBody } from "@/core/sortie";
import { legWords, SHIP_NAME, STATION_NAME } from "@/flight/words";
import { distance, duration, num, shortTime, speed } from "@/format";
import { PLACE_SHORT_BY_KEY } from "@/game-text";
import { loadPlayer, storePlayer } from "@/online/link";
import type { FocusKey } from "@/scene3d/renderer";
import { text } from "@/text-styles";
import { colors, space, typeface } from "@/theme";

/** A heading over a part of the page. */
export function Section({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Text style={styles.heading} accessibilityRole="header">{title}</Text>
        {aside}
      </View>
      {children}
    </View>
  );
}

export function IconButton({ icon, label, onPress, testID }: { icon: IconName; label: string; onPress: () => void; testID?: string }) {
  return (
    <Pressable onPress={onPress} testID={testID} accessibilityRole="button" accessibilityLabel={label}
      style={({ pressed }) => [styles.iconButton, pressed && styles.pressed]}>
      <Icon name={icon} color={colors.text} size={22} />
    </Pressable>
  );
}

/** Where the ship is, in words. */
export function whereabouts(s: ShipGlance): string {
  if (s.dockedAt !== undefined) return `Angedockt an ${STATION_NAME[s.dockedAt]}, Liegeplatz ${s.berth + 1}`;
  if (s.passage) return `Unterwegs nach ${STATION_NAME[s.passage.goal]}, Ankunft ${shortTime(new Date(s.passage.arriveUnixS * 1000), new Date())} Uhr`;
  return s.there ? "Im Flug, jemand ist an Bord" : `Zieht allein seine Bahn um ${s.place.body === SortieBody.Moon ? "den Mond" : "die Erde"}`;
}

const whole = (x: number) => `${num(100 * x)} %`;

export function ShipState({ ship, decoys }: { ship: ShipGlance; decoys: number }) {
  const facts = factsOf(ship.model);
  const [missiles, most] = [ship.tubesLeft + ship.stock, facts.tubes.length + facts.stock];
  return (
    <View style={styles.gauges} testID="ship-state">
      <Gauge icon="hull" label="Hülle" value={whole(ship.hull)} share={ship.hull} color={colors.good} testID="state-hull" />
      <Gauge icon="tank" label="Tank" value={whole(ship.fuel)} share={ship.fuel} color="#5cb8ff" testID="state-tank" />
      <Gauge icon="missile" label="Lenkwaffen" value={String(missiles)} share={missiles / most} color={colors.sun} />
      <Gauge icon="decoy" label="Köder" value={String(ship.decoysLeft)} share={ship.decoysLeft / decoys} color="#c9a2ff" />
    </View>
  );
}

const degrees = (rad: number, plus: string, minus: string) => `${num(Math.abs(rad * 180) / Math.PI)}° ${rad < 0 ? minus : plus}`;

/** Pace, and time of one turn. */
export function orbitWords({ orbit: { periodS }, place: { velocity: v }, passage }: ShipGlance): string {
  if (passage) return `${speed(Math.hypot(v.x, v.y, v.z))} · ${legWords(passage)}`;
  return `${speed(Math.hypot(v.x, v.y, v.z))}${periodS === undefined ? "" : ` · ein Umlauf in ${duration(periodS)}`}`;
}

/** Height, time of one turn and the ground below. */
function OrbitLine({ ship }: { ship: ShipGlance }) {
  return (
    <View style={styles.facts}>
      <Text style={styles.fact} testID="state-height">{ship.passage ? `In ${duration(ship.passage.arriveS)} am Ziel` : `Höhe ${distance(ship.heightM)}`}</Text>
      <Text style={styles.small}>{orbitWords(ship)}</Text>
      {ship.passage ? undefined : <Text style={styles.small}>über {ship.place.body === SortieBody.Moon ? "dem Mond, " : ""}{degrees(ship.latitudeRad, "N", "S")}, {degrees(ship.longitudeRad, "O", "W")}</Text>}
    </View>
  );
}

const VIEWS = [["near", "Umgebung"], ["orbit", "Umlaufbahn"]] as const;

/** The surroundings of the ship in 3D, or its orbit; a tap opens the map. */
export function ShipPicture({ ship, active, onOpen, tall = false }: { ship?: ShipGlance; active: boolean; onOpen: () => void; tall?: boolean }) {
  const [view, setView] = useState<(typeof VIEWS)[number][0]>("near");
  const box = useRef<ComponentRef<typeof View>>(null);
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    // Scrolled away it need not be drawn.
    const el = box.current as unknown as Element | null;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const watch = new IntersectionObserver((e) => setSeen(e.at(-1)!.isIntersecting));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  const focus: FocusKey = view === "orbit" ? (ship?.place.body === SortieBody.Moon ? "moon" : "earth") : ship ? "own" : "carillon";
  const names = { ...SCENE_NAMES, ...PLACE_SHORT_BY_KEY, ship: "", own: ship ? SHIP_NAME[ship.model] : "", ...STATION_LABELS };
  return (
    <View ref={box} style={[styles.picture, tall && styles.tall]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onOpen} testID="open-map" accessibilityRole="button" accessibilityLabel="Karte öffnen">
        {/* Built anew for another ship: its name is part of it. */}
        {active && <SolarSystem3D key={names.own} initialFocus={focus} names={names} picture={{ focus, running: seen }} />}
      </Pressable>
      <View style={styles.rim} pointerEvents="none" />
      <View style={styles.over} pointerEvents="box-none">
        <View style={styles.switch}>
          {VIEWS.map(([v, name]) => (
            <Pressable key={v} onPress={() => setView(v)} testID={`picture-${v}`} accessibilityRole="button" accessibilityState={{ selected: v === view }}
              style={[styles.switchPart, v === view && styles.switchOn]}>
              <Text style={[styles.switchText, v === view && styles.switchTextOn]}>{name}</Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.below} pointerEvents="none">
          {ship ? <OrbitLine ship={ship} /> : <View />}
          <View style={styles.mapSign}>
            <Icon name="map" color={colors.text} size={18} />
            <Text style={styles.switchText}>Karte</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

/** The two ways on board. */
export function Doors({ onBoard }: { onBoard: (view: "bridge" | "chase") => void }) {
  const door = (icon: IconName, title: string, view: "bridge" | "chase") => (
    <Pressable onPress={() => onBoard(view)} testID={`board-${view}`} accessibilityRole="button"
      style={({ pressed }) => [styles.door, view === "bridge" && styles.doorMain, pressed && styles.pressed]}>
      <Icon name={icon} color={view === "bridge" ? "#06101f" : colors.text} size={30} />
      <Text style={[styles.doorText, view === "bridge" && styles.doorTextMain]}>{title}</Text>
    </Pressable>
  );
  return <View style={styles.doors}>{door("bridge", "Brücke", "bridge")}{door("outside", "Außenansicht", "chase")}</View>;
}

export interface Tile {
  icon: IconName;
  title: string;
  hint: string;
  testID: string;
  go: () => void;
  /** Meant for whoever is new here. */
  bright?: boolean;
}

export function Tiles({ tiles }: { tiles: readonly Tile[] }) {
  return (
    <View style={styles.tiles}>
      {tiles.map((t) => (
        <Pressable key={t.testID} onPress={t.go} testID={t.testID} accessibilityRole="link"
          style={({ pressed }) => [styles.tile, t.bright && styles.tileBright, pressed && styles.pressed]}>
          <Icon name={t.icon} color={t.bright ? colors.sun : colors.accent} size={26} />
          <View style={styles.tileWords}>
            <Text style={styles.tileTitle}>{t.title}</Text>
            <Text style={styles.small}>{t.hint}</Text>
          </View>
        </Pressable>
      ))}
    </View>
  );
}

/** One line that leads somewhere. */
export function Way({ icon, title, hint, alert, testID, onPress }: {
  icon: IconName;
  title: string;
  hint: string;
  /** Something waits there. */
  alert?: boolean;
  testID?: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} testID={testID} accessibilityRole="link" style={({ pressed }) => [styles.way, pressed && styles.pressed]}>
      <View>
        <Icon name={icon} color={alert ? colors.warn : colors.accent} size={26} />
        {alert && <View style={styles.badge} accessibilityLabel="Etwas wartet" />}
      </View>
      <View style={styles.tileWords}>
        <Text style={styles.tileTitle}>{title}</Text>
        <Text style={[styles.small, alert && styles.warn]}>{hint}</Text>
      </View>
      <Icon name="forth" color={colors.muted} size={20} />
    </Pressable>
  );
}

/** Name and ship of somebody who goes into a universe for the first time. */
export function Newcomer({ title, words, button, onGo, children }: {
  title: string;
  words: string;
  button: string;
  onGo: (model: ShipModel) => void;
  children?: ReactNode;
}) {
  const [name, setName] = useState(() => loadPlayer().name);
  const [model, setModel] = useState(lastShip);
  return (
    <View style={styles.card} testID="newcomer">
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={text.body}>{words}</Text>
      <NameField value={name} onChange={setName} />
      <ShipPicker model={model} onPick={setModel} />
      <Button title={button} testID="newcomer-go" disabled={name.trim() === ""} onPress={() => {
        storePlayer({ ...loadPlayer(), name: name.trim() });
        onGo(model);
      }} />
      {children}
    </View>
  );
}

export function NameField({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  return (
    <TextInput value={value} onChangeText={onChange} placeholder="Dein Name, wie ihn die anderen sehen" placeholderTextColor={colors.muted}
      maxLength={roomScene().nameLength} style={styles.input} testID="player-name" accessibilityLabel="Dein Name" autoComplete="nickname" autoCorrect={false} />
  );
}

const styles = StyleSheet.create({
  section: { gap: space.m },
  head: { flexDirection: "row", alignItems: "center", gap: space.m, minHeight: 32 },
  heading: { color: colors.text, fontFamily: typeface, fontSize: 17, fontWeight: "700", flex: 1 },
  iconButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", ...frame({ ...LOOKS.card, cut: 10 }) },
  pressed: { opacity: 0.7 },
  gauges: { flexDirection: "row", justifyContent: "space-between" },
  picture: { height: 300, overflow: "hidden", backgroundColor: "#000", ...cutOff(16) },
  rim: { ...StyleSheet.absoluteFill, ...frame({ ...LOOKS.card, fill: "none", cut: 16 }) },
  tall: { flex: 1, height: undefined },
  over: { ...StyleSheet.absoluteFill, justifyContent: "space-between", padding: 10 },
  switch: { flexDirection: "row", alignSelf: "flex-end", ...frame(LOOKS.glass) },
  switchPart: { minHeight: 36, margin: -1, paddingHorizontal: space.m, justifyContent: "center", borderWidth: 1, borderColor: "transparent" },
  switchOn: frame(LOOKS.on),
  switchText: { color: colors.text, fontFamily: typeface, fontSize: 13 },
  switchTextOn: { color: colors.text },
  below: { flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" },
  mapSign: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: space.m, minHeight: 36, ...frame(LOOKS.glass) },
  facts: { gap: 1, paddingHorizontal: 10, paddingVertical: 6, flexShrink: 1, ...frame({ ...LOOKS.glass, line: "none", edge: "none" }) },
  fact: { color: colors.text, fontFamily: typeface, fontSize: 15, fontWeight: "700" },
  small: { color: colors.muted, fontSize: 12.5, lineHeight: 17 },
  warn: { color: colors.warn },
  doors: { flexDirection: "row", gap: space.m },
  door: { flex: 1, minHeight: 84, alignItems: "center", justifyContent: "center", gap: 6, ...frame({ ...LOOKS.glass, fill: colors.card, cut: 16 }) },
  doorMain: frame({ ...LOOKS.main, cut: 16 }),
  doorText: { color: colors.text, fontFamily: typeface, fontSize: 16, fontWeight: "700" },
  doorTextMain: { color: "#06101f" },
  tiles: { flexDirection: "row", flexWrap: "wrap", gap: space.s },
  tile: { flexGrow: 1, flexBasis: "46%", minHeight: 92, padding: space.m, gap: space.s, ...frame(LOOKS.card) },
  tileBright: frame(LOOKS.cardBright),
  tileWords: { flex: 1, gap: 1 },
  tileTitle: { color: colors.text, fontFamily: typeface, fontSize: 15, fontWeight: "700" },
  way: { flexDirection: "row", alignItems: "center", gap: space.m, minHeight: 64, paddingHorizontal: space.m, paddingVertical: space.s, ...frame(LOOKS.card) },
  badge: { position: "absolute", top: -2, right: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: colors.warn },
  card: { gap: space.m, padding: space.l, ...frame(LOOKS.card) },
  cardTitle: { color: colors.text, fontFamily: typeface, fontSize: 18, fontWeight: "700" },
  input: { minHeight: 48, color: colors.text, paddingHorizontal: space.m, fontSize: 16, ...frame(LOOKS.field) },
});
