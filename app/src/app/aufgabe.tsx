// The docking task of the day (E-046): the same for everybody, flown by hand, with a board of
// the best times. The core sets the task, the server flies every flight again.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";

import { FlightDeck } from "@/components/flight-deck";
import { flightStyles as styles } from "@/components/flight-parts";
import { TouchButton } from "@/components/touch-controls";
import { roomScene } from "@/core/room";
import { trialScene } from "@/core/sortie";
import { SortieSession } from "@/flight/sortie";
import { useFlightSound } from "@/flight/use-sound";
import { ENDS, PORT_NAME, stopwatch } from "@/flight/words";
import { loadPlayer, storePlayer } from "@/online/link";
import { board, type Board, today } from "@/online/trial";
import { bestQuality } from "@/probe3d/quality";
import { loadSave, loadSettings } from "@/save";
import { colors, space } from "@/theme";

const STEPS = 60;

export default function TrialScreen() {
  const { height } = useWindowDimensions();
  const [shipName] = useState(() => loadSave()?.setup.shipName ?? "Lichtbote");
  const [quality] = useState(() => loadSettings().graphics ?? bestQuality(typeof navigator !== "undefined" && "gpu" in navigator));
  const [player, setPlayer] = useState(loadPlayer);
  const [day, setDay] = useState(today);
  const [session, setSession] = useState(() => SortieSession.trial(day));
  const [scene, setScene] = useState(() => trialScene(day));
  const [begun, setBegun] = useState(false);
  const [list, setList] = useState<Board>();
  const [problem, setProblem] = useState("");
  const [asking, setAsking] = useState(false);
  const [, redraw] = useState(0);
  const handed = useRef<SortieSession>(undefined);
  const drawn = useRef(0);

  const ask = useCallback(async (d: number, tape?: ArrayBuffer) => {
    setAsking(true);
    setProblem("");
    try {
      setList(await board(d, loadPlayer(), tape));
    } catch (e) {
      setProblem((e as Error).message);
    }
    setAsking(false);
  }, []);

  const fresh = useCallback(() => {
    const d = today();
    setDay(d);
    setScene(trialScene(d));
    setSession(SortieSession.trial(d));
    return d;
  }, []);

  // Tabs stay mounted when left: coming back may be another day.
  const [visible, setVisible] = useState(true);
  useFocusEffect(useCallback(() => {
    setVisible(true);
    setBegun(false);
    void ask(fresh());
    return () => setVisible(false);
  }, [ask, fresh]));
  const sound = useFlightSound(visible);

  useEffect(() => {
    session.onChange = () => redraw((n) => n + 1);
  }, [session]);

  const time = session.trialTime;
  const docked = begun && session.docked;
  const counts = docked && time <= scene.limitS;
  const hand = useCallback(() => {
    handed.current = session;
    void ask(day, session.tape());
  }, [ask, day, session]);
  useEffect(() => {
    if (counts && handed.current !== session) hand();
  }, [counts, hand, session]);

  const name = player.name.trim();
  const start = () => {
    storePlayer({ ...player, name });
    sound.wake();
    if (begun || day !== today()) fresh();
    setBegun(true);
  };

  // The clock of the task runs on this page, the rest of the gauges in the deck.
  const onFrame = () => {
    const t = performance.now();
    if (!session.running || t - drawn.current < 90) return;
    drawn.current = t;
    redraw((n) => n + 1);
  };

  const card = (
    <ScrollView style={{ maxHeight: height * 0.72 }} contentContainerStyle={own.card} keyboardShouldPersistTaps="handled">
      {!begun ? (
        <>
          <Text style={styles.title}>Aufgabe des Tages</Text>
          <Text style={styles.body}>
            Ziel ist heute: {PORT_NAME[scene.goal]}. Dock von Hand an, so schnell du kannst. Alle fliegen heute dieselbe Aufgabe,
            du darfst es beliebig oft versuchen.{scene.parS !== undefined && ` Der Autopilot braucht ${stopwatch(scene.parS)}.`} Ohne Andockhilfe geht es schneller, ist aber schwerer.
          </Text>
          <TextInput value={player.name} onChangeText={(n) => setPlayer({ ...player, name: n })} placeholder="Dein Name für die Bestenliste"
            placeholderTextColor={colors.muted} maxLength={roomScene().nameLength} style={own.input} testID="trial-name"
            accessibilityLabel="Dein Name für die Bestenliste" autoComplete="nickname" autoCorrect={false} />
        </>
      ) : docked ? (
        <>
          <Text style={styles.title} testID="trial-time">{stopwatch(time)}</Text>
          <Text style={styles.body}>
            {!counts ? `Angedockt, aber über ${scene.limitS / 60} Minuten zählen nicht.`
              : scene.parS !== undefined && time < scene.parS ? "Angedockt, schneller als der Autopilot!" : "Angedockt."}
            {list?.own && ` Deine Bestzeit: ${stopwatch(list.own.steps / STEPS)}, Platz ${list.own.place} von ${list.count}.`}
          </Text>
        </>
      ) : (
        <>
          <Text style={styles.title}>{ENDS[session.now.phase]?.[0]}</Text>
          <Text style={styles.body}>{ENDS[session.now.phase]?.[1]}</Text>
        </>
      )}
      <View style={[styles.row, { flexWrap: "wrap" }]}>
        <TouchButton label={begun ? "Noch einmal" : "Los"} testID="trial-start" height={48} active disabled={name === ""} onTap={start} />
        {problem !== "" && <TouchButton label={counts ? "Noch einmal senden" : "Neu laden"} testID="trial-again" height={48} disabled={asking}
          onTap={() => (counts ? hand() : void ask(day))} />}
      </View>
      {problem !== "" ? <Text style={styles.warn} testID="trial-problem">{problem}</Text>
        : list ? <Best board={list} /> : <Text style={styles.small}>Die Bestenliste lädt …</Text>}
      <Text style={styles.small}>Dein Name ist für alle sichtbar, die hier spielen. Nach einer Woche wird er gelöscht.</Text>
    </ScrollView>
  );

  return (
    <FlightDeck session={session} begun={begun} visible={visible} quality={quality} light="day" shipName={shipName} sound={sound}
      card={card} panels={{}} leave={{ label: "Aufgabe verlassen", go: () => router.navigate("/schiff") }}
      onFrame={onFrame} notes={[`Zeit ${stopwatch(time, 1)}`]}
      items={() => [{ label: "Neuer Versuch", testID: "trial-restart", onTap: start }]} />
  );
}

/** The first places, and the own one if it is farther down. */
function Best({ board: { entries, own: mine, count } }: { board: Board }) {
  const top = entries.slice(0, 8);
  if (count === 0) return <Text style={styles.small} testID="trial-board">Heute ist noch niemand angekommen. Der erste Platz ist frei.</Text>;
  const line = (place: number, name: string, steps: number, me: boolean) => (
    <View key={place} style={own.line}>
      <Text style={[own.place, me && own.me]}>{place}</Text>
      <Text style={[own.name, me && own.me]} numberOfLines={1}>{name}</Text>
      <Text style={[own.time, me && own.me]}>{stopwatch(steps / STEPS)}</Text>
    </View>
  );
  return (
    <View testID="trial-board">
      {top.map((e, i) => line(i + 1, e.name, e.steps, e.me))}
      {mine && mine.place > top.length && line(mine.place, "Du", mine.steps, true)}
    </View>
  );
}

const own = StyleSheet.create({
  card: { gap: space.m },
  input: {
    color: colors.text, fontSize: 17, minHeight: 46, paddingHorizontal: space.m, borderRadius: 10, borderWidth: 1,
    borderColor: colors.cardBorder, backgroundColor: "rgba(0, 0, 0, 0.3)",
  },
  line: { flexDirection: "row", gap: space.s, paddingVertical: 3 },
  place: { color: colors.muted, width: 32, fontSize: 15, fontVariant: ["tabular-nums"] },
  name: { color: colors.text, flex: 1, fontSize: 15 },
  time: { color: colors.text, fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] },
  me: { color: colors.sun, fontWeight: "700" },
});
