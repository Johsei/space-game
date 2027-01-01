// The start page: how the own ship is right now, the ways on board, and everything else that can
// be flown (E-051). Whatever happens under "Simulator" does not touch the ship.
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Segmented } from "@/components/controls";
import { Doors, IconButton, Newcomer, Section, ShipPicture, ShipState, type Tile, Tiles, Way, whereabouts } from "@/components/home-parts";
import { Scroll } from "@/components/scroll";
import { lastShip } from "@/components/ship-picker";
import { Joining, ShipArrives, UniverseCard } from "@/components/universe-parts";
import { combatScene } from "@/core/combat";
import type { UniverseGlance } from "@/core/room";
import { business } from "@/core/trade";
import { loadSetup, storeSetup } from "@/flight/setup";
import { jobTitle, taskTime } from "@/flight/trade";
import { SHIP_NAME } from "@/flight/words";
import { credits, duration } from "@/format";
import { PLACE_NAMES } from "@/game-text";
import { loadPlayer, storePlayer } from "@/online/link";
import { enterUniverse, readShipKey, readUniverse, type Universe, universes } from "@/online/universe";
import { type Link, useUniverse } from "@/online/use-universe";
import { usePageSize } from "@/page-size";
import { loadSettings } from "@/save";
import { text } from "@/text-styles";
import { colors, maxContentWidth, space, typeface } from "@/theme";
import { hasNews, useGame } from "@/use-game";

/** From this width on the picture stands beside everything else, px; a phone lying down is wide
 *  enough earlier, and too low for both in one column. */
const WIDE = 900;
const LYING = 640;

export default function StartScreen() {
  const { width, height } = usePageSize();
  const insets = useSafeAreaInsets();
  const [active, setActive] = useState(true);
  // Tabs stay mounted when left: elsewhere nothing here need move or ask.
  useFocusEffect(useCallback(() => {
    setActive(true);
    return () => setActive(false);
  }, []));
  const { universe, now, link, refresh } = useUniverse(active);
  const own = now?.ships.find((s) => s.own);
  const { invited, moving, taken, decline } = useInvitation(universe);
  const wide = width >= WIDE || (width > height && width >= LYING);
  const openMap = () => router.navigate("/sonnensystem");
  const picture = <ShipPicture ship={own} active={active} onOpen={openMap} tall={wide} />;
  const onBoard = (view: "bridge" | "chase") => {
    storeSetup({ ...loadSetup(), view });
    router.navigate("/universum");
  };

  const column = (
    <>
      <View style={styles.top}>
        <Text style={styles.name}>Lichtminuten</Text>
        <Presence link={universe && link} now={now} />
        <IconButton icon="settings" label="Einstellungen" testID="open-settings" onPress={() => router.navigate("/einstellungen")} />
      </View>
      {moving ? <ShipArrives {...moving} /> : invited ? <Joining code={invited} here={universe?.code} onDone={decline} />
        : taken && <Text style={text.body} testID="ship-taken">Dein Schiff ist jetzt auf diesem Gerät.</Text>}
      {universe && own ? (
        <>
          <View>
            <Text style={styles.ship} accessibilityRole="header" testID="ship-class">{SHIP_NAME[own.model]}</Text>
            <Text style={styles.where} testID="ship-where">{whereabouts(own)}</Text>
          </View>
          <ShipState ship={own} decoys={combatScene().decoys} />
          {!wide && picture}
          {link === "none"
            ? <Text style={text.warn}>Dieses Universum gibt es auf dem Server nicht mehr. Beginne unten ein neues oder lass dich einladen.</Text>
            : <Doors onBoard={onBoard} />}
          <Money own={universe.own} />
        </>
      ) : !invited && (!universe || now) && (
        <>
          {!wide && picture}
          <Newcomer title="Dein Schiff wartet an Carillon" button="Übernehmen" onGo={(m) => enterUniverse(loadPlayer(), m)}
            words="400 Kilometer über der Erde, vollgetankt, die Crew ist an Bord. Es gehört dir und bleibt, wo du es lässt, auch wenn die App zu ist.">
            <Joining />
          </Newcomer>
        </>
      )}
      <Voyage />
      <Simulator />
      {universe && now && (
        <Section title="Dein Universum">
          <UniverseCard universe={universe} now={now} link={link} onChange={refresh} />
        </Section>
      )}
      <Pressable accessibilityRole="link" onPress={() => router.navigate("/einstellungen")} style={styles.foot}>
        <Text style={text.note}>Einstellungen, Hilfe und Bildnachweis</Text>
      </Pressable>
    </>
  );
  const room = { paddingTop: insets.top + space.m, paddingBottom: insets.bottom + space.xl };
  return wide ? (
    <View style={styles.wide}>
      <View style={[styles.left, { paddingTop: insets.top + space.m }]}>{picture}</View>
      <Scroll style={[styles.right, { width: Math.min(480, 0.54 * width) }]} contentContainerStyle={[styles.content, room]} keyboardShouldPersistTaps="handled">
        <View style={styles.inner}>{column}</View>
      </Scroll>
    </View>
  ) : (
    <Scroll style={styles.root} contentContainerStyle={[styles.content, room]} keyboardShouldPersistTaps="handled">
      <View style={styles.inner}>{column}</View>
    </Scroll>
  );
}

/** Links to this page: into somebody's universe, or with the own ship from another device. */
function useInvitation(universe: Universe | undefined) {
  const params = useLocalSearchParams<{ universum?: string; "#"?: string }>();
  const [moving, setMoving] = useState<{ code: string; key: string }>();
  const [taken, setTaken] = useState(false);
  const code = readUniverse(params.universum ?? "");
  const key = readShipKey(`#${params["#"] ?? ""}`);
  // The key is not to be seen, nor to be left in the history.
  const decline = useCallback(() => router.setParams({ universum: undefined, "#": undefined } as object), []);
  const take = useCallback((ship: { code: string; key: string }) => {
    storePlayer({ key: ship.key, name: ship.key === loadPlayer().key ? loadPlayer().name : "" });
    enterUniverse(loadPlayer(), lastShip(), ship.code);
    setMoving(undefined);
    setTaken(true);
  }, []);
  useEffect(() => {
    if (!code || !key) return;
    decline();
    // Whoever has a ship here is asked: it would be out of reach for this device.
    if (universes().length > 0 && key !== loadPlayer().key) setMoving({ code, key });
    else take({ code, key });
  }, [code, key, decline, take]);
  useEffect(() => {
    if (code && !key && code === universe?.code) decline();
  }, [code, key, universe?.code, decline]);
  return {
    invited: code && !key && code !== universe?.code ? code : undefined, decline, taken,
    moving: moving && { take: () => take(moving), stay: () => setMoving(undefined) },
  };
}

/** What the player has and has to do; the rest is a tap away. */
function Money({ own }: { own: string }) {
  const mine = business(own, Date.now() / 1000);
  if (!mine) return null;
  const [first] = [...mine.tasks].sort((a, b) => a.leftS - b.leftS);
  const more = mine.tasks.length - 1;
  const hint = first ? `${jobTitle(first.job)}, ${taskTime(first)}${more > 0 ? ` · und ${more} weitere${more === 1 ? "r" : ""}` : ""}` : "Kein Auftrag. Jede Station hat welche.";
  return <Way icon="account" title={credits(mine.balance)} testID="open-account" hint={hint} onPress={() => router.navigate("/konto")} />;
}

/** Who else is flying, and whether the server answers. */
function Presence({ link, now }: { link?: Link; now?: UniverseGlance }) {
  if (!link || link === "asking") return <View style={styles.grow} />;
  const others = now?.ships.filter((s) => !s.own && s.there).length ?? 0;
  const words = link === "off" ? "offline" : others === 0 ? "online" : others === 1 ? "1 fliegt gerade" : `${others} fliegen gerade`;
  return (
    <View style={[styles.grow, styles.presence]} testID="presence">
      <View style={[styles.dot, link === "on" && styles.on]} />
      <Text style={text.note}>{words}</Text>
    </View>
  );
}

/** The freight voyage goes on by itself; here stands how. */
function Voyage() {
  const { save, result } = useGame();
  const go = () => router.navigate("/reise");
  if (!save || !result) {
    return <Way icon="freight" title="Frachtfahrt" testID="open-voyage" onPress={go}
      hint="Übernimm einen Frachter. Er fährt in echter Zeit, auch wenn die App zu ist." />;
  }
  if (!result.ok) return <Way icon="freight" title="Frachtfahrt" testID="open-voyage" onPress={go} hint="Der Spielstand ist beschädigt." alert />;
  const { view } = result;
  const asks = view.openEvent !== undefined;
  const hint = asks ? "Der Bordcomputer braucht eine Entscheidung."
    : view.voyage ? `Unterwegs nach ${PLACE_NAMES[view.voyage.destination]}, Ankunft in ${duration(view.voyage.arriveEt - view.nowEt)}`
    : `Angedockt an ${PLACE_NAMES[view.dockedAt!]}`;
  return <Way icon="freight" title={`Frachtfahrt mit ${view.ship.name}`} testID="open-voyage" onPress={go} hint={hint} alert={asks || hasNews(save, view)} />;
}

const SIDES: { value: "alone" | "together"; label: string }[] = [{ value: "alone", label: "Allein" }, { value: "together", label: "Zusammen" }];

function Simulator() {
  const [side, setSide] = useState<"alone" | "together">("alone");
  const { schooled } = loadSettings();
  const tiles = useMemo((): Tile[] => side === "together" ? [
    { icon: "duel", title: "Gegeneinander", hint: "Gefecht mit Freunden und Computergegnern", testID: "open-duel", go: () => router.navigate({ pathname: "/raum", params: { art: "duell" } }) },
    { icon: "waves", title: "Gegen Wellen", hint: "Gemeinsam gegen immer mehr Schiffe", testID: "open-waves", go: () => router.navigate({ pathname: "/raum", params: { art: "wellen" } }) },
    { icon: "door", title: "Raum beitreten", hint: "Mit einem Code von Freunden", testID: "open-room", go: () => router.navigate({ pathname: "/raum", params: { art: "beitreten" } }) },
  ] : [
    { icon: "learn", title: "Einstieg", hint: "In drei Minuten fliegen lernen", testID: "open-lesson", bright: !schooled, go: () => router.navigate({ pathname: "/flug", params: { einstieg: "1" } }) },
    { icon: "free", title: "Freier Flug", hint: "Ablegen, Umlaufbahn ändern, ausprobieren", testID: "open-flight", go: () => router.navigate("/flug") },
    { icon: "dock", title: "Andocken", hint: "Kurz vor dem Liegeplatz, mit oder ohne Hilfe", testID: "open-docking", go: () => router.navigate({ pathname: "/flug", params: { start: "andocken" } }) },
    { icon: "fight", title: "Gefecht", hint: "Gegen immer mehr Schiffe, Welle um Welle", testID: "open-fight", go: () => router.navigate({ pathname: "/flug", params: { start: "gefecht" } }) },
    { icon: "pod", title: "Entern", hint: "Hinüber auf ein feindliches Schiff, durch die Hülle, zur Brücke", testID: "open-boarding", go: () => router.navigate({ pathname: "/flug", params: { start: "entern" } }) },
    { icon: "trophy", title: "Aufgabe des Tages", hint: "Andocken auf Zeit, mit Bestenliste", testID: "open-trial", go: () => router.navigate("/aufgabe") },
    { icon: "radar", title: "Schleichfahrt", hint: "Ungesehen an Jägern vorbei in den Hafen", testID: "open-stealth", go: () => router.navigate("/schleichfahrt") },
    { icon: "route", title: "Reiseplaner", hint: "Reisen zwischen den Planeten durchrechnen", testID: "open-planner", go: () => router.navigate("/planer") },
  ], [side, schooled]);
  return (
    <Section title="Simulator">
      <Text style={[text.note, styles.tight]}>Üben und kämpfen. Deinem Schiff passiert dabei nichts.</Text>
      <Segmented label="Allein oder zusammen" options={SIDES} value={side} onChange={setSide} testID="simulator" />
      <Tiles tiles={tiles} />
    </Section>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  wide: { flex: 1, flexDirection: "row", backgroundColor: colors.background },
  left: { flex: 1, padding: space.l, paddingRight: 0 },
  right: { flexGrow: 0 },
  content: { alignItems: "center", paddingHorizontal: space.l },
  inner: { width: "100%", maxWidth: maxContentWidth, gap: space.l },
  top: { flexDirection: "row", alignItems: "center", gap: space.m },
  name: { color: colors.muted, fontFamily: typeface, fontSize: 15, letterSpacing: 1 },
  grow: { flex: 1 },
  presence: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: colors.muted },
  on: { backgroundColor: colors.good, borderColor: colors.good },
  ship: { color: colors.text, fontFamily: typeface, fontSize: 32, fontWeight: "700" },
  where: { color: colors.muted, fontSize: 15, marginTop: 2 },
  tight: { marginTop: -space.s },
  foot: { minHeight: 44, alignItems: "center", justifyContent: "center" },
});
