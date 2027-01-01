// On board the own ship in the universe (AP-35, E-051): always at the place where it is right now,
// under way or docked, on the bridge or from outside. The server decides everything (net::host).
import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/button";
import { type Banner, FlightDeck, type Panel } from "@/components/flight-deck";
import { flightStyles } from "@/components/flight-parts";
import { Crowd, UniverseInvitation } from "@/components/universe-parts";
import { PassageBar, PassagePanel } from "@/components/passage-parts";
import { Screen } from "@/components/screen";
import { Scroll } from "@/components/scroll";
import { lastShip, ShipPicker } from "@/components/ship-picker";
import { TouchButton } from "@/components/touch-controls";
import { type RoomEntry, RoomPilot, RoomRefusal } from "@/core/room";
import { SortieBody, SortiePhase, SortieStation } from "@/core/sortie";
import { figureOf, loadSetup } from "@/flight/setup";
import { useFlightSound } from "@/flight/use-sound";
import { ENDS, SHIP_NAME, STATION_NAME } from "@/flight/words";
import { loadPlayer, universeUrl } from "@/online/link";
import { UniverseSession } from "@/online/session";
import { storeUniverse, universe } from "@/online/universe";
import { useSession } from "@/online/use-session";
import { useStoredUniverse } from "@/online/use-universe";
import { changes, TURNED_AWAY } from "@/online/words";
import { usePageSize } from "@/page-size";
import { text } from "@/text-styles";
import { colors, space } from "@/theme";
import { useQuality } from "@/use-quality";

/** Whoever comes off board leaves word how the ship is: the start page need not wait for the server. */
const leaveWord = (s: UniverseSession) => {
  const [u, own] = [universe(), s.kept];
  if (u?.code === s.code && own) storeUniverse({ ...u, own, heard: Date.now() });
};

export default function UniverseScreen() {
  const u = useStoredUniverse();
  const { session, visible, enter, quit } = useSession<UniverseSession>(leaveWord);
  const sound = useFlightSound(visible);
  const code = u?.code;
  const found = u?.found ?? false;

  const board = useCallback(() => {
    if (code === undefined) return;
    const player = loadPlayer();
    enter(new UniverseSession(code, universeUrl(code), { ...player, model: lastShip(), figure: figureOf(loadSetup().figure, player.key) }, found));
  }, [code, found, enter]);
  useEffect(() => {
    if (!visible) return;
    if (code === undefined) router.replace("/");
    else board();
  }, [visible, code, board]);

  const leave = () => router.navigate("/");
  if (session?.line === "refused") {
    const why = session.room.refused ?? RoomRefusal.Full;
    const [title, words] = TURNED_AWAY[why];
    return (
      <Screen title={title}>
        <Text style={text.body} testID="universe-refused">{words}</Text>
        {why === RoomRefusal.Version ? <Button title="Neu laden" onPress={() => window.location.reload()} />
          : <Button title={why === RoomRefusal.Elsewhere ? "Schiff hierher holen" : "Noch einmal versuchen"} testID="universe-again" onPress={board} />}
        <Button title="Zurück" kind="secondary" onPress={() => {
          quit();
          leave();
        }} />
      </Screen>
    );
  }
  if (!session?.ready) {
    return (
      <View style={flightStyles.root}>
        <View style={flightStyles.loading}>
          <ActivityIndicator color={colors.accent} />
          <Text style={flightStyles.body} testID="universe-joining">Verbindet mit deinem Schiff …</Text>
          <Button title="Zurück" kind="secondary" onPress={leave} />
        </View>
      </View>
    );
  }
  return <OnBoard session={session} visible={visible} sound={sound} onLeave={leave} />;
}

function OnBoard({ session, visible, sound, onLeave }: {
  session: UniverseSession;
  visible: boolean;
  sound: ReturnType<typeof useFlightSound>;
  onLeave: () => void;
}) {
  const { height } = usePageSize();
  const graphics = useQuality(session.running || session.onFoot);
  const [, redraw] = useState(0);
  const last = useRef({ entries: session.room.entries as readonly RoomEntry[], drawn: 0 });
  const { room, now } = session;
  const { fight } = now;

  const tell = (): Banner | undefined => {
    const news = changes(last.current.entries, session.room.entries, session.room.me);
    last.current.entries = session.room.entries;
    return news === undefined ? undefined : { text: news, bad: false };
  };
  const onFrame = () => {
    const t = performance.now();
    if (t - last.current.drawn < 250) return;
    last.current.drawn = t;
    redraw((n) => n + 1);
  };

  const long = (body: Panel["body"]): Panel["body"] => (close) => (
    <Scroll style={{ maxHeight: height * 0.55 }} contentContainerStyle={styles.list}>{body(close)}</Scroll>
  );
  const panels: Record<string, Panel> = {
    universe: {
      title: "Dein Universum",
      body: long(() => (
        <>
          <Crowd people={[
            ...room.entries.map((e) => ({ name: e.name, own: e.id === room.me, there: e.pilot !== RoomPilot.Away, note: e.id === room.me ? "du" : e.pilot === RoomPilot.Away ? "Verbindung weg" : "fliegt gerade" })),
            ...room.away.map((a) => ({
              name: a.name, own: false, there: false,
              note: `${SHIP_NAME[a.model]}, ${a.dockedAt === undefined ? "im Flug" : `an ${STATION_NAME[a.dockedAt]}`}`,
            })),
          ]} />
          <UniverseInvitation code={session.code} />
        </>
      )),
    },
    passage: {
      title: now.body === SortieBody.Moon ? "Reise zur Erde" : "Reise zum Mond",
      broad: true,
      body: (close) => <PassagePanel session={session} onLeave={() => {
        sound.wake();
        close();
      }} />,
    },
    test: {
      title: "Zum Testen",
      body: (close) => (
        <>
          <View style={flightStyles.row}>
            <TouchButton label="Tank und Hülle voll" testID="universe-refit" height={44} onTap={() => {
              session.refit();
              close();
            }} />
            <TouchButton label="Zurück nach Carillon" testID="universe-home" height={44} onTap={() => {
              session.travel(SortieStation.Carillon);
              close();
            }} />
            <TouchButton label="Zum Mond: Tidewater" testID="universe-moon" height={44} onTap={() => {
              session.travel(SortieStation.Tidewater);
              close();
            }} />
          </View>
          <Text style={flightStyles.small}>
            Dein Schiff behält alles, was ihm zustößt. Solange das Spiel im Bau ist, setzt du es hier zurück.
          </Text>
        </>
      ),
    },
    ship: {
      title: "Anderes Schiff",
      body: () => (
        <>
          <ShipPicker model={now.model} onPick={(m) => session.board(m)} />
          <Text style={flightStyles.small}>Tank, Hülle und Munition bleiben, wie sie sind.</Text>
        </>
      ),
    },
  };

  const full = fight.hull > 0.995 && fight.fuel > 0.995;
  const lost = now.phase !== SortiePhase.Free && now.phase !== SortiePhase.Docked;
  const status: Banner | undefined = session.line !== "on"
    ? { text: "Verbindung weg. Der Bordcomputer fliegt, bis du wieder da bist …", bad: true } : undefined;
  return (
    <FlightDeck session={session} begun visible={visible} graphics={graphics} light="day" sound={sound}
      onReady={() => {
        session.waiting = false;
        sound.wake();
      }}
      berth={(open) => (
        <View style={styles.bar}>
          <TouchButton label="Ablegen" testID="universe-undock" height={48} main onTap={() => {
            sound.wake();
            session.undock();
          }} />
          <TouchButton label="Reise" testID="universe-passage" height={48} onTap={() => open("passage")} />
          {!full && <TouchButton label="Versorgen" testID="universe-supply" height={48} onTap={() => session.refit()} />}
          {session.mayBoard && <TouchButton label="Anderes Schiff" testID="universe-ship" height={48} onTap={() => open("ship")} />}
        </View>
      )}
      voyage={now.passage && <PassageBar passage={now.passage} onCallOff={() => session.callOff()} />}
      card={lost && (
        <>
          <Text style={flightStyles.title} testID="universe-lost">{ENDS[now.phase]?.[0]}</Text>
          <Text style={flightStyles.body}>{ENDS[now.phase]?.[1]} In {Math.ceil(room.backS)} s wartet an Carillon ein neues auf dich.</Text>
        </>
      )}
      panels={panels} leave={{ label: "Von Bord", go: onLeave }} status={status} tell={tell} onFrame={onFrame}
      items={(open) => [
        ...(now.passage ? [] : [{
          icon: "route" as const, label: now.body === SortieBody.Moon ? "Reise zur Erde" : "Reise zum Mond", testID: "flight-passage", onTap: () => open("passage"),
        }]),
        { icon: "people", label: "Universum", testID: "flight-universe", onTap: () => open("universe") },
        { icon: "wrench", label: "Zum Testen", testID: "flight-test", onTap: () => open("test") },
      ]} />
  );
}

const styles = StyleSheet.create({
  list: { gap: space.m },
  bar: { flexDirection: "row", flexWrap: "wrap", gap: space.s, justifyContent: "center" },
});
