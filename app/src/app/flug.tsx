// One flight near the Earth, alone (AP-20, AP-21): leave the station, dock, fight, change the
// orbit. Practice only: it has nothing to do with the game's save.
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";

import { FlightDeck, type Panel } from "@/components/flight-deck";
import { flightStyles as styles, Row } from "@/components/flight-parts";
import { GraphicsChoice } from "@/components/graphics-choice";
import { lastShip, ShipPicker } from "@/components/ship-picker";
import { TouchButton } from "@/components/touch-controls";
import { LessonStep, SortieAttack, SortiePhase, SortieStart } from "@/core/sortie";
import { SortieSession } from "@/flight/sortie";
import { useFlightSound } from "@/flight/use-sound";
import { ENDS, pace, STATION_NAME } from "@/flight/words";
import { readCode } from "@/online/link";
import type { LightKey } from "@/probe3d/stage";
import { loadSettings, storeSettings } from "@/save";
import { useQuality } from "@/use-quality";

const LIGHTS: [LightKey, string][] = [["day", "Tag"], ["dawn", "Morgen"], ["night", "Nacht"]];
const ATTACKS: [SortieAttack, string][] = [
  [SortieAttack.Missiles, "3 Lenkwaffen"], [SortieAttack.Drones, "2 Drohnen"], [SortieAttack.Raid, "Angriff"],
];

/** What the start page may ask for in the address. */
const STARTS: Record<string, SortieStart | undefined> = { andocken: SortieStart.Approach, gefecht: SortieStart.Raid };

/** Any number will do as a seed; the core turns it into the course of the attacks. */
const newFlight = (start: SortieStart) =>
  new SortieSession(Math.floor(Math.random() * 2 ** 31), start, start === SortieStart.School ? undefined : lastShip());

export default function FlightScreen() {
  const { width } = useWindowDimensions();
  const [session, setSession] = useState(() => newFlight(SortieStart.Docked));
  const [light, setLight] = useState<LightKey>("day");
  const [begun, setBegun] = useState(false);
  const graphics = useQuality(begun && (session.running || session.onFoot));
  const [tuning, setTuning] = useState(false);
  const [schooled, setSchooled] = useState(() => loadSettings().schooled ?? false);
  const [, redraw] = useState(0);
  // Whoever was invited to a room learns to fly first and goes there afterwards.
  const params = useLocalSearchParams<{ einstieg?: string; raum?: string; start?: string }>();
  const room = readCode(params.raum ?? "");
  useEffect(() => {
    if (!params.einstieg) return;
    setSession(newFlight(SortieStart.School));
    setBegun(false);
  }, [params.einstieg, params.raum]);

  // Tabs stay mounted when left. Without the picture the flight stands still.
  const [visible, setVisible] = useState(true);
  useFocusEffect(useCallback(() => {
    setVisible(true);
    return () => setVisible(false);
  }, []));
  const sound = useFlightSound(visible);

  // From the start page straight into it. Once: coming back is not beginning again.
  useEffect(() => {
    const start = params.start && STARTS[params.start];
    if (!start) return;
    setSession(newFlight(start));
    setBegun(true);
    router.setParams({ start: undefined });
  }, [params.start]);

  useEffect(() => {
    session.onChange = () => redraw((n) => n + 1);
  }, [session]);

  const { now, docked, lesson } = session;
  const done = lesson?.step === LessonStep.Done;
  useEffect(() => {
    if (!done) return;
    storeSettings({ ...loadSettings(), schooled: true });
    setSchooled(true);
  }, [done]);
  const begin = (start: SortieStart) => {
    sound.wake();
    setBegun(true);
    // Where the ship lies docked anyway, the flight goes on.
    if (docked && !lesson && start === SortieStart.Docked) return session.undock();
    const s = newFlight(start);
    if (start === SortieStart.Docked || start === SortieStart.School) s.undock();
    setSession(s);
  };

  const toRoom = () => {
    leaveLesson();
    router.navigate(room ? { pathname: "/raum", params: { code: room } } : "/raum");
  };
  const leaveLesson = () => {
    router.setParams({ einstieg: undefined, raum: undefined });
    if (room && !done) router.navigate({ pathname: "/raum", params: { code: room } });
    setSession(newFlight(SortieStart.Docked));
    setBegun(false);
  };

  const enemies: Panel = {
    title: "Gegner rufen",
    body: (close) => (
      <>
        <View style={styles.row}>
          {ATTACKS.map(([a, name]) => (
            <TouchButton key={name} label={name} testID={`call-${a}`} height={44} onTap={() => {
              session.call(a);
              close();
            }} />
          ))}
        </View>
        <Text style={styles.small}>
          Die PDCs schießen von selbst auf Lenkwaffen. Drohnen: antippen und „Rakete“ drücken. Der Angriff kommt in Wellen.
        </Text>
      </>
    ),
  };

  const card = (
    <>
      {lesson && docked && !done ? (
        <>
          <Text style={styles.title}>Einstieg in drei Minuten</Text>
          <Text style={styles.body} testID="lesson-intro">
            {begun ? "Schon wieder angedockt. Leg noch einmal ab, dann geht es weiter."
              : "Ablegen, lenken, Schub geben, anhalten, eine Übungsdrohne abschießen, andocken. Kaputtgehen kann dabei fast nichts."}
          </Text>
        </>
      ) : done && docked ? (
        <>
          <Text style={styles.title}>Geschafft</Text>
          <Text style={styles.body} testID="lesson-done">
            Mehr brauchst du nicht. Im Gefecht schießen die PDCs von selbst auf anfliegende Lenkwaffen, und „Köder“ lenkt welche ab.
            Wie sich das Schiff steuert, stellst du im Menü oben links ein.
          </Text>
        </>
      ) : !begun ? (
        <>
          <Text style={styles.title}>Flug um die Erde</Text>
          <Text style={styles.body}>
            Du liegst an Carillon, 400 Kilometer über der Erde. Such dir ein Schiff aus.
          </Text>
          <ShipPicker model={now.model} onPick={(m) => session.board(m)} />
          {tuning && <><Row title="Licht">
            {LIGHTS.map(([k, name]) => (
              <TouchButton key={k} label={name} testID={`light-${k}`} height={38} active={light === k} onTap={() => setLight(k)} />
            ))}
          </Row>
          <Row title="Grafik">
            <GraphicsChoice graphics={graphics} />
          </Row></>}
        </>
      ) : docked ? (
        <>
          <Text style={styles.title}>Angedockt</Text>
          <Text style={styles.body} testID="flight-docked">
            Eingerastet mit {pace(now.bumpMPerS)}. Tank, Hülle und Munition sind wieder voll. Nächstes Ziel: {STATION_NAME[now.goal]}.
          </Text>
          {session.mayBoard && <ShipPicker model={now.model} onPick={(m) => session.board(m)} />}
        </>
      ) : (
        <>
          <Text style={styles.title}>{ENDS[now.phase]?.[0]}</Text>
          <Text style={styles.body} testID="flight-end">{ENDS[now.phase]?.[1]}</Text>
        </>
      )}
      {lesson && !done ? (
        <View style={[styles.row, { flexWrap: "wrap" }]}>
          <TouchButton label={docked ? "Ablegen" : "Noch einmal"} testID="lesson-start" height={48} main onTap={() => {
            // Docked in between: the lesson goes on where it was.
            if (docked && begun) session.undock();
            else begin(SortieStart.School);
          }} />
          <TouchButton label="Überspringen" testID="lesson-skip" height={48} onTap={leaveLesson} />
        </View>
      ) : (
      <View style={[styles.row, { flexWrap: "wrap" }]}>
        {done && <TouchButton label={room ? `Zum Raum ${room}` : "Zusammen fliegen"} testID="lesson-room" height={48} main onTap={toRoom} />}
        {!lesson && !schooled && (
          <TouchButton label="Einstieg, 3 Minuten" testID="flight-lesson" height={48} main onTap={() => begin(SortieStart.School)} />
        )}
        <TouchButton label={docked ? "Ablegen" : "Neu ab Carillon"} testID="flight-start" height={48} main={!done && (schooled || begun)}
          onTap={() => begin(SortieStart.Docked)} />
        {!lesson && docked && <TouchButton label="Herumlaufen" testID="flight-stay" height={48} onTap={() => {
          sound.wake();
          setBegun(true);
          session.stay();
        }} />}
        <TouchButton label="Andocken" testID="flight-start-dock" height={48} onTap={() => begin(SortieStart.Approach)} />
        <TouchButton label="Gefecht" testID="flight-start-fight" height={48} onTap={() => begin(SortieStart.Raid)} />
        {!begun && !lesson && !tuning && <TouchButton label="Bild" testID="flight-tuning" height={48} onTap={() => setTuning(true)} />}
        {!lesson && schooled && <TouchButton label="Einstieg" testID="flight-lesson" height={48} onTap={() => begin(SortieStart.School)} />}
      </View>
      )}
      {width > 900 && (
        <Text style={styles.small}>
          Tastatur: Pfeile lenken, W/S Schubhebel, Umschalt Vollschub, A/D/R/F/T/G Düsen, Q/E rollen, X Stopp, N auf die Markierung ausrichten, H Andocken anfragen, B Andockhilfe,
          P Autopilot, M Karte, C Blick, Leertaste Köder, V Rakete. Ein Gamepad geht auch.
        </Text>
      )}
    </>
  );

  return (
    <FlightDeck session={session} begun={begun} visible={visible} graphics={graphics} light={light} sound={sound}
      card={card} berth={() => <TouchButton label="Ablegen" testID="flight-undock" height={48} main onTap={() => begin(SortieStart.Docked)} />}
      panels={{ enemies }} leave={{ label: "Flug verlassen", go: () => router.navigate("/") }}
      items={(open) => lesson ? [{ icon: "close", label: "Einstieg beenden", testID: "lesson-leave", onTap: leaveLesson }] : [{
        icon: "fight", label: session.armed ? "Gefecht an" : "Gefecht", testID: "flight-armed", active: session.armed, onTap: () => {
          session.armed = !session.armed;
          open(session.armed ? "enemies" : undefined);
          redraw((n) => n + 1);
        },
      }, ...(session.armed ? [{ icon: "radar" as const, label: "Gegner rufen", testID: "flight-enemies", onTap: () => open("enemies") }] : [])]} />
  );
}
