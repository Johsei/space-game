// One flight near the Earth, alone (AP-20, AP-21): leave the station, dock, fight, change the
// orbit. Practice only: it has nothing to do with the game's save.
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Text, View } from "react-native";

import { type Banner, FlightDeck, type Panel } from "@/components/flight-deck";
import { flightStyles as styles, Row } from "@/components/flight-parts";
import { GraphicsChoice } from "@/components/graphics-choice";
import { lastShip, ShipPicker } from "@/components/ship-picker";
import { TouchButton } from "@/components/touch-controls";
import type { CombatEvent } from "@/core/combat";
import { RoomSkill } from "@/core/room";
import { LessonStep, ShipModel, SortieAttack, SortieStart } from "@/core/sortie";
import { SortieSession } from "@/flight/sortie";
import { useFlightSound } from "@/flight/use-sound";
import { ENDS, STATION_NAME } from "@/flight/words";
import { readCode } from "@/online/link";
import { shotDown, SKILLS, waveLine, waveNews } from "@/online/words";
import { usePageSize } from "@/page-size";
import type { LightKey } from "@/probe3d/stage";
import { loadSettings, storeSettings } from "@/save";
import { useQuality } from "@/use-quality";

const LIGHTS: [LightKey, string][] = [["day", "Tag"], ["dawn", "Morgen"], ["night", "Nacht"]];
const ATTACKS: [SortieAttack, string][] = [
  [SortieAttack.Missiles, "3 Lenkwaffen"], [SortieAttack.Drones, "2 Drohnen"],
];

/** What the start page may ask for in the address. */
const STARTS: Record<string, SortieStart | undefined> = { andocken: SortieStart.Approach, gefecht: SortieStart.Raid, entern: SortieStart.Raid };

const raiders = () => loadSettings().raiders ?? RoomSkill.Easy;

/** Any number will do as a seed; the core turns it into the course of the attacks. */
const newFlight = (start: SortieStart, boarding = false) => {
  const seed = Math.floor(Math.random() * 2 ** 31);
  return boarding ? SortieSession.prey(seed, lastShip() ?? ShipModel.Kestrel, raiders()) : start === SortieStart.Raid ? SortieSession.raid(seed, lastShip() ?? ShipModel.Kestrel, raiders())
    : new SortieSession(seed, start, start === SortieStart.School ? undefined : lastShip());
};

const heldText = (n: number) =>
  n === 0 ? "Keine Welle überstanden." : n === 1 ? "Eine Welle überstanden." : `${n}\u00a0Wellen überstanden.`;

export default function FlightScreen() {
  const { width } = usePageSize();
  const [session, setSession] = useState(() => newFlight(SortieStart.Docked));
  const [light, setLight] = useState<LightKey>("day");
  const [begun, setBegun] = useState(false);
  const graphics = useQuality(begun && (session.running || session.onFoot));
  const [tuning, setTuning] = useState(false);
  const [choosing, setChoosing] = useState(false);
  /** The fight is about boarding ships (E-064). */
  const [boarding, setBoarding] = useState(false);
  const [skill, setSkill] = useState(raiders);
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
    // Before a fight the player chooses ship and enemies.
    const fight = start === SortieStart.Raid;
    const s = newFlight(fight ? SortieStart.Docked : start);
    s.expecting = fight;
    setSession(s);
    setChoosing(fight);
    setBoarding(params.start === "entern");
    setBegun(!fight);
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
  const begin = (start: SortieStart, prey = false) => {
    sound.wake();
    setBegun(true);
    setChoosing(false);
    // Where the ship lies docked anyway, the flight goes on.
    if (docked && !lesson && start === SortieStart.Docked) return session.undock();
    setBoarding(prey);
    const s = newFlight(start, prey);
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

  const levels = (
    <Row title="Gegner">
      {SKILLS.map(({ value, label }) => (
        <TouchButton key={value} label={label} testID={`raiders-${value}`} height={42} active={skill === value} onTap={() => {
          storeSettings({ ...loadSettings(), raiders: value });
          setSkill(value);
        }} />
      ))}
    </Row>
  );
  const { waves } = session;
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
          {!waves && <TouchButton label="Wellen" testID="call-waves" height={44} onTap={() => {
            session.assail(skill);
            close();
          }} />}
        </View>
        {!waves && levels}
        <Text style={styles.small}>
          Die PDCs schießen von selbst auf Lenkwaffen. Drohnen: antippen und „Rakete“ drücken. In den Wellen kommen auch Kriegsschiffe, immer mehr.
        </Text>
      </>
    ),
  };

  // The lines under the speed count down between two waves.
  const drawn = useRef(0);
  const onFrame = () => {
    if (!session.waves || performance.now() - drawn.current < 250) return;
    drawn.current = performance.now();
    redraw((n) => n + 1);
  };
  /** Which wave has been announced. */
  const announced = useRef<{ session: SortieSession; wave: number; held: number }>(undefined);
  const tell = (events: readonly CombatEvent[]): Banner | undefined => {
    const w = session.waves;
    if (!w) return undefined;
    const last = announced.current?.session === session ? announced.current : { wave: 0, held: 0 };
    announced.current = { session, wave: w.wave, held: w.held };
    if (w.held > last.held) return { text: w.raid ? "Geschafft" : `Welle ${w.held} geschafft`, bad: false };
    if (w.wave > last.wave) return w.raid ? { text: "Ein feindliches Schiff treibt vor dir", bad: false } : { text: waveNews(w.wave, session.now.ships.length), bad: true };
    return shotDown(events, session.view.id, (id) => session.nameOf(id));
  };

  /** What the button for the waves says, where they are the main thing. */
  const raid = choosing ? "Los" : waves && !docked ? "Noch einmal" : undefined;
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
      ) : choosing ? (
        <>
          <Text style={styles.title}>{boarding ? "Entern" : "Gefecht"}</Text>
          <Text style={styles.body} testID="fight-intro">
            {boarding ? "Ein feindliches Schiff treibt ohne Antrieb vor dir. Flieg heran und setz über: in der Enterkapsel mit Begleitern oder allein im Anzug. Drinnen räumst du die Brücke und hältst sie, bis das Schiff dir gehört."
              : "Erst kommen Drohnen, dann Kriegsschiffe, immer mehr und immer bessere. Nach jeder Welle flickt die Crew das Schiff und lädt nach."}
          </Text>
          <ShipPicker model={now.model} onPick={(m) => session.board(m)} />
          {levels}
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
            Die Klammern halten das Schiff. Tank, Hülle und Munition sind wieder voll. {waves ? "Die nächste Welle wartet, bis du ablegst." : `Nächstes Ziel: ${STATION_NAME[now.goal]}.`}
          </Text>
          {session.mayBoard && <ShipPicker model={now.model} onPick={(m) => session.board(m)} />}
        </>
      ) : (
        <>
          <Text style={styles.title}>{ENDS[now.phase]?.[0]}</Text>
          <Text style={styles.body} testID="flight-end">{ENDS[now.phase]?.[1]}{waves && ` ${heldText(waves.held)}`}</Text>
          {waves && levels}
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
          <TouchButton label="Einstieg, 3 Minuten" testID="flight-lesson" height={48} main={!raid} onTap={() => begin(SortieStart.School)} />
        )}
        {raid && <TouchButton label={raid} testID="flight-start-fight" height={48} main onTap={() => begin(SortieStart.Raid, boarding)} />}
        {/* Who has come for a fight needs nothing else. */}
        {!choosing && <>
          <TouchButton label={docked ? "Ablegen" : "Neu ab Carillon"} testID="flight-start" height={48} main={!done && !raid && (schooled || begun)}
            onTap={() => begin(SortieStart.Docked)} />
          {!lesson && docked && <TouchButton label="Herumlaufen" testID="flight-stay" height={48} onTap={() => {
            sound.wake();
            setBegun(true);
            session.stay();
          }} />}
          <TouchButton label="Andocken" testID="flight-start-dock" height={48} onTap={() => begin(SortieStart.Approach)} />
          {!raid && !waves && <TouchButton label="Gefecht" testID="flight-start-fight" height={48} onTap={() => begin(SortieStart.Raid)} />}
          {!begun && !lesson && !tuning && <TouchButton label="Bild" testID="flight-tuning" height={48} onTap={() => setTuning(true)} />}
        </>}
        {!lesson && schooled && <TouchButton label="Einstieg" testID="flight-lesson" height={48} onTap={() => begin(SortieStart.School)} />}
      </View>
      )}
      {width > 900 && (
        <Text style={styles.small}>
          Tastatur: Pfeile lenken, W/S Schubhebel, Umschalt Vollschub, A/D/R/F/T/G Düsen, Q/E rollen, X Stopp, N auf die Markierung ausrichten, H Andocken anfragen, B Andockhilfe,
          P Autopilot, M Karte, C Blick, Leertaste Köder, V Rakete. Ein Gamepad geht auch.
          Zu Fuß: WASD laufen, Maus umsehen, Umschalt rennen, Leertaste springen, C ducken, Q Waffe, R nachladen, E Aufzug und Steuer.
        </Text>
      )}
    </>
  );

  return (
    <FlightDeck session={session} begun={begun} visible={visible} graphics={graphics} light={light} sound={sound}
      card={card} berth={() => <TouchButton label="Ablegen" testID="flight-undock" height={48} main onTap={() => begin(SortieStart.Docked)} />}
      notes={waves && !docked ? [waveLine(waves.wave, waves.pauseS, waves.raid), ...(now.sheltered ? ["Schutzzone"] : [])] : undefined}
      tell={tell} onFrame={onFrame} panels={{ enemies }} leave={{ label: "Flug verlassen", go: () => router.navigate("/") }}
      items={(open) => lesson ? [{ icon: "close", label: "Einstieg beenden", testID: "lesson-leave", onTap: leaveLesson }] : [{
        icon: "fight", label: session.armed ? "Gefecht an" : "Gefecht", testID: "flight-armed", active: session.armed, onTap: () => {
          session.armed = !session.armed;
          open(session.armed ? "enemies" : undefined);
          redraw((n) => n + 1);
        },
      }, ...(session.armed ? [{ icon: "radar" as const, label: "Gegner rufen", testID: "flight-enemies", onTap: () => open("enemies") }] : [])]} />
  );
}
