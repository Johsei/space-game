// Flying with others (AP-27): open a room or join one with its link, then the flight itself.
// The room on the server decides everything (net::host), this page only asks and shows.
import { router, useLocalSearchParams } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from "react-native";

import { weapon } from "@/combat/fate";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { type Banner, FlightDeck, type Panel } from "@/components/flight-deck";
import { LinkRow } from "@/components/controls";
import { flightStyles } from "@/components/flight-parts";
import { frame, LOOKS } from "@/components/frame";
import { Invitation, SetupPicker, Table } from "@/components/room-parts";
import { Screen } from "@/components/screen";
import { Scroll } from "@/components/scroll";
import { lastShip, ShipPicker } from "@/components/ship-picker";
import type { CombatEvent } from "@/core/combat";
import { type RoomEntry, RoomMode, RoomRefusal, roomScene, type RoomSetup, RoomSkill } from "@/core/room";
import { SortiePhase } from "@/core/sortie";
import { figureOf, loadSetup } from "@/flight/setup";
import { useFlightSound } from "@/flight/use-sound";
import { ENDS, metres } from "@/flight/words";
import { inviteLink, loadPlayer, newCode, readCode, roomUrl, storePlayer } from "@/online/link";
import { RoomSession } from "@/online/session";
import { useSession } from "@/online/use-session";
import { changes, REFUSED, setupText, shotDown, standing } from "@/online/words";
import { usePageSize } from "@/page-size";
import { loadSettings } from "@/save";
import { text } from "@/text-styles";
import { colors, space } from "@/theme";
import { TouchButton } from "@/components/touch-controls";
import { useQuality } from "@/use-quality";

const START: RoomSetup = { mode: RoomMode.Everyone, bots: 2, skill: RoomSkill.Medium };

export default function RoomScreen() {
  // `art`: what the start page was tapped for.
  const params = useLocalSearchParams<{ code?: string; art?: string }>();
  const invited = readCode(params.code ?? "");
  const [player, setPlayer] = useState(loadPlayer);
  const [setup, setSetup] = useState(START);
  useEffect(() => {
    const mode = params.art === "wellen" ? RoomMode.Together : params.art === "duell" ? RoomMode.Everyone : undefined;
    if (mode !== undefined) setSetup((s) => ({ ...s, mode }));
  }, [params.art]);
  const [typed, setTyped] = useState("");
  const [model, setModel] = useState(lastShip);
  const { session, visible, enter: open, quit } = useSession<RoomSession>();
  const sound = useFlightSound(visible);

  const name = player.name.trim();
  const firstTime = !loadSettings().schooled;
  const enter = (code: string) => {
    storePlayer({ ...player, name });
    sound.wake();
    open(new RoomSession(code, roomUrl(code), { ...player, name, model, figure: figureOf(loadSetup().figure, player.key) }, setup));
    router.setParams({ code });
  };

  if (session?.line === "refused") {
    const why = session.room.refused ?? RoomRefusal.Full;
    const [title, words] = REFUSED[why];
    return (
      <Screen title={title}>
        <Text style={text.body} testID="room-refused">{words}</Text>
        {why === RoomRefusal.Version ? <Button title="Neu laden" testID="room-reload" onPress={() => window.location.reload()} />
          : <Button title={why === RoomRefusal.Elsewhere ? "Hier weiterfliegen" : "Noch einmal versuchen"} testID="room-again"
            onPress={() => enter(session.code)} />}
        <Button title="Zurück" kind="secondary" onPress={quit} />
      </Screen>
    );
  }
  if (session?.ready) return <RoomFlight session={session} visible={visible} sound={sound} onLeave={quit} />;
  if (session) {
    return (
      <Screen title={`Raum ${session.code}`}>
        <ActivityIndicator color={colors.accent} />
        <Text style={text.body} testID="room-joining">Verbindet mit dem Raum …</Text>
        <Button title="Abbrechen" kind="secondary" onPress={quit} />
      </Screen>
    );
  }
  const other = readCode(typed);
  const nameField = (
    <TextInput value={player.name} onChangeText={(n) => setPlayer({ ...player, name: n })} placeholder="Dein Name"
      placeholderTextColor={colors.muted} maxLength={roomScene().nameLength} style={styles.input} testID="room-name" accessibilityLabel="Dein Name"
      autoComplete="nickname" autoCorrect={false} />
  );
  if (invited) {
    return (
      <Screen title={`Raum ${invited}`} subtitle="Du bist eingeladen">
        <Card title="Wie heißt du?">
          {nameField}
          <ShipPicker model={model} onPick={setModel} />
          <Button title="Beitreten" disabled={name === ""} testID="room-join" onPress={() => enter(invited)} />
        </Card>
        {firstTime && <LinkRow title="Noch nie geflogen?" hint="Drei Minuten Einstieg, danach geht es in diesen Raum" testID="room-lesson"
          onPress={() => router.navigate({ pathname: "/flug", params: { einstieg: "1", raum: invited } })} />}
        <Text style={text.note}>
          Dein Schiff wartet angedockt an Carillon, in der Umlaufbahn der Erde. Ein Konto brauchst du nicht. Bist du der Erste im Raum, legst du die Regeln fest.
        </Text>
        <Button title="Eigenen Raum öffnen" kind="secondary" testID="room-own" onPress={() => router.setParams({ code: "" })} />
      </Screen>
    );
  }
  const joins = params.art === "beitreten";
  return (
    <Screen title={joins ? "Raum beitreten" : "Zusammen fliegen"} subtitle={`Bis zu ${roomScene().seats} Spieler, jeder an seinem Handy oder Computer`}
      onBack={() => router.navigate("/")}>
      <Card title="Wie heißt du?">{nameField}</Card>
      <Card title="Dein Schiff"><ShipPicker model={model} onPick={setModel} /></Card>
      {firstTime && <LinkRow title="Noch nie geflogen?" hint="Drei Minuten Einstieg: lenken, schießen, andocken" testID="room-lesson"
        onPress={() => router.navigate({ pathname: "/flug", params: { einstieg: "1" } })} />}
      {!joins && <Card title="Raum öffnen">
        <SetupPicker setup={setup} onChange={setSetup} />
        <Button title="Raum öffnen" disabled={name === ""} testID="room-create" onPress={() => enter(newCode())} />
        <Text style={text.note}>Du bekommst einen Link zum Verschicken. Allein gegen den Computer geht auch.</Text>
      </Card>}
      <Card title="Mit Code beitreten">
        <TextInput value={typed} onChangeText={setTyped} placeholder="Code oder Link" placeholderTextColor={colors.muted}
          style={styles.input} autoCapitalize="characters" autoCorrect={false} testID="room-typed" accessibilityLabel="Code oder Link" />
        <Button title="Beitreten" kind="secondary" disabled={name === "" || !other} testID="room-join" onPress={() => other && enter(other)} />
      </Card>
    </Screen>
  );
}

function RoomFlight({ session, visible, sound, onLeave }: {
  session: RoomSession;
  visible: boolean;
  sound: ReturnType<typeof useFlightSound>;
  onLeave: () => void;
}) {
  const { height } = usePageSize();
  const [begun, setBegun] = useState(false);
  const graphics = useQuality(begun && (session.running || session.onFoot));
  const [draft, setDraft] = useState<RoomSetup>();
  const [killer, setKiller] = useState("");
  const [, redraw] = useState(0);
  const last = useRef({ entries: session.room.entries as readonly RoomEntry[], drawn: 0, sheltered: true });
  const { room, now } = session;
  const nameOf = (id: number) => session.nameOf(id);
  const link = inviteLink(typeof window === "undefined" ? "" : window.location.origin, session.code);

  const tell = (events: readonly CombatEvent[]): Banner | undefined => {
    const down = shotDown(events, session.room.me, nameOf);
    if (down?.bad) setKiller(down.text);
    const news = changes(last.current.entries, session.room.entries, session.room.me);
    last.current.entries = session.room.entries;
    const out = last.current.sheltered && !session.now.sheltered && session.running;
    last.current.sheltered = session.now.sheltered;
    if (down) return down;
    if (news !== undefined) return { text: news, bad: false };
    return out ? { text: "Der Schutz ist vorbei: Ab jetzt wird geschossen", bad: true } : undefined;
  };
  const onFrame = () => {
    const t = performance.now();
    if (t - last.current.drawn < 250) return;
    last.current.drawn = t;
    redraw((n) => n + 1);
  };

  const rules = room.captain && (draft ? (
    <>
      <SetupPicker setup={draft} onChange={setDraft} />
      <View style={styles.row}>
        <Button title="Neu starten" testID="room-restart" onPress={() => {
          session.restart(draft);
          setDraft(undefined);
        }} />
        <Button title="Abbrechen" kind="secondary" onPress={() => setDraft(undefined)} />
      </View>
    </>
  ) : <Button title="Regeln ändern" kind="secondary" testID="room-rules" onPress={() => setDraft(room.setup)} />);

  const panel: Panel = {
    title: setupText(room.setup),
    body: () => (
      <Scroll style={{ maxHeight: height * 0.55 }} contentContainerStyle={styles.list}>
        <Table room={room} nameOf={nameOf} />
        <Invitation code={session.code} link={link} small />
        {rules}
      </Scroll>
    ),
  };

  const lost = now.phase !== SortiePhase.Free && now.phase !== SortiePhase.Docked;
  /** Through the lock and into the others' ships instead of away from the station. */
  const stay = () => {
    sound.wake();
    session.waiting = false;
    setBegun(true);
    session.stay();
  };
  const card = !begun ? (
    <>
      <Scroll style={{ maxHeight: height * 0.72 - 60 }} contentContainerStyle={styles.list}>
        <Text style={flightStyles.title}>{setupText(room.setup)}</Text>
        <Invitation code={session.code} link={link} />
        {session.mayBoard && <ShipPicker model={now.model} onPick={(m) => session.board(m)} />}
        <Table room={room} nameOf={nameOf} />
        {rules}
        <Text style={text.note}>
          Du startest angedockt an Carillon, im Schutz der Station. Er endet zweieinhalb Kilometer weiter oder sobald du schießt. Zurück bekommst du ihn nur angedockt. Gegner antippen, dann „Rakete“.
        </Text>
      </Scroll>
      <Button title="Losfliegen" testID="room-start" onPress={() => {
        sound.wake();
        session.waiting = false;
        if (session.docked) session.undock();
        setBegun(true);
      }} />
      {session.docked && <Button title="Herumlaufen" kind="secondary" testID="room-stay" onPress={stay} />}
    </>
  ) : lost ? (
    <>
      <Text style={flightStyles.title} testID="room-lost">{killer || ENDS[now.phase]?.[0]}</Text>
      <Text style={flightStyles.body}>
        {weapon(session.fate, metres) && `${weapon(session.fate, metres)}. `}
        Neues Schiff in {Math.ceil(room.backS)} s, wieder im Schutz der Station.
      </Text>
      <Table room={room} nameOf={nameOf} />
    </>
  ) : (
    <>
      <Text style={flightStyles.title}>Angedockt</Text>
      <Text style={flightStyles.body}>Die Klammern halten das Schiff. Tank, Hülle und Munition sind voll.</Text>
      {session.mayBoard && <ShipPicker model={now.model} onPick={(m) => session.board(m)} />}
      <Button title="Ablegen" testID="room-undock" onPress={() => session.undock()} />
      <Button title="Herumlaufen" kind="secondary" testID="room-walk" onPress={stay} />
    </>
  );

  const status: Banner | undefined = session.line !== "on"
    ? { text: "Verbindung weg. Der Bordcomputer fliegt, bis du wieder da bist …", bad: true } : undefined;
  return (
    <FlightDeck session={session} begun={begun} visible={visible} graphics={graphics} light="day" sound={sound}
      card={card} berth={() => <TouchButton label="Ablegen" testID="room-cast-off" height={48} main onTap={() => session.undock()} />}
      panels={{ room: panel }} leave={{ label: "Raum verlassen", go: onLeave }} notes={[standing(room), ...(now.sheltered ? ["Geschützt"] : [])]}
      status={status} tell={tell} onFrame={onFrame}
      items={(open) => [{ icon: "people", label: "Raum", testID: "flight-room", onTap: () => open("room") }]} />
  );
}

const styles = StyleSheet.create({
  input: {
    minHeight: 46, paddingHorizontal: space.m, color: colors.text, fontSize: 17, ...frame(LOOKS.field),
  },
  list: { gap: space.m },
  row: { flexDirection: "row", gap: space.s, flexWrap: "wrap" },
});
