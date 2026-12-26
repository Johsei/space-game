// The freight voyage: what matters now, most urgent first. An open question, then news, then the
// voyage or the next job. Everything about ship and crew has its own tab. All numbers come
// from the core (src/core/game.ts); this screen only arranges and words them.
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { arrivalReminder, calendarFile, callReminder, handOver, type Reminder } from "@/calendar";
import { BoardCard, DecisionCard, DepartCard, type Give, ReportCard } from "@/components/bridge-cards";
import { Button } from "@/components/button";
import { Card, Row } from "@/components/card";
import { Foldable, LinkRow } from "@/components/controls";
import { frame, LOOKS } from "@/components/frame";
import { Icon } from "@/components/icon";
import { RegionMap } from "@/components/region-map";
import { Screen } from "@/components/screen";
import { etToDate } from "@/core";
import {
  callsOf,
  chartPlaces,
  chartRouteOf,
  chartShip,
  contactsOf,
  type GameView,
  newSave,
  placeKey,
  type SaveGame,
} from "@/core/game";
import { credits, distance, duration, gForce, shortTime, speed } from "@/format";
import {
  contactLine,
  eventOf,
  NEXT_STEP_TEXT,
  PHASE_TEXT,
  PLACE_NAMES,
  rejectionText,
  SHIP_CLASS,
} from "@/game-text";
import { usePageSize } from "@/page-size";
import { loadSettings, randomSeed, saveChange } from "@/save";
import { text } from "@/text-styles";
import { colors, maxContentWidth, space } from "@/theme";
import { useGame } from "@/use-game";

export default function VoyageScreen() {
  const { save, setSave, now, result, command } = useGame();
  const [notice, setNotice] = useState<{ text: string; warn: boolean }>();
  if (save === undefined || result === undefined) return <NewGame onStart={setSave} />;
  if (!result.ok) {
    return (
      <Screen title="Reise">
        <Card title="Spielstand beschädigt">
          <Text style={text.body}>
            Der Bordcomputer kann den gespeicherten Spielstand nicht nachrechnen (Eintrag
            {" "}{result.index + 1}).
          </Text>
          <Button title="Neues Spiel" onPress={() => setSave(undefined)} />
        </Card>
      </Screen>
    );
  }

  const view = result.view;
  const give: Give = (c) => {
    const r = command(c);
    if (!r.ok) {
      setNotice({ text: rejectionText(r.kind), warn: true });
    } else if (c.type === "decide") {
      const outcome = eventOf(r.view, c.event)?.resolution?.outcome;
      setNotice({ text: outcome ?? "Entschieden. Was daraus wird, meldet der Bordcomputer.", warn: false });
    } else {
      setNotice(undefined);
    }
  };
  const subtitle = view.dockedAt !== undefined
    ? `Angedockt an ${PLACE_NAMES[view.dockedAt]}`
    : `Unterwegs nach ${PLACE_NAMES[view.voyage!.destination]}`;
  const change = saveChange();

  return (
    <Screen title={view.ship.name} subtitle={subtitle} aside={credits(view.credits)}>
      {change !== "none" && (
        <Text style={text.note}>
          {change === "decisions"
            ? "Das Spiel wurde erweitert. Deine Reisen gelten weiter, frühere Zwischenfälle können anders verlaufen sein."
            : "Das Spiel wurde erweitert. Dein Schiff liegt am letzten Hafen, das Guthaben ist geblieben."}
        </Text>
      )}
      {notice !== undefined && (
        <Pressable onPress={() => setNotice(undefined)} style={styles.notice} testID="notice"
          accessibilityRole="button" accessibilityLabel={`${notice.text} Schließen`}>
          <Text style={[notice.warn ? text.warn : text.body, styles.grow]}>{notice.text}</Text>
          <Icon name="close" color={colors.muted} size={18} />
        </Pressable>
      )}
      <LinkRow title="Ins Cockpit" hint="Setz dich hinein: Blick nach draußen, Hologramm, alle Anzeigen" testID="open-cockpit"
        onPress={() => router.navigate("/cockpit")} />
      <DecisionCard key={view.openEvent} view={view} now={now} give={give} />
      <ReportCard view={view} save={save} setSave={setSave} now={now} />
      {view.voyage !== undefined ? (
        <>
          <VoyageCard view={view} save={save} now={now} />
          <MapCard view={view} save={save} now={now} />
        </>
      ) : view.accepted !== undefined ? (
        <DepartCard view={view} save={save} now={now} give={give} />
      ) : (
        <BoardCard view={view} now={now} give={give} />
      )}
      {view.voyage === undefined && <MapCard view={view} save={save} now={now} />}
    </Screen>
  );
}

function NewGame({ onStart }: { onStart: (s: SaveGame) => void }) {
  const [name, setName] = useState("");
  const shipName = name.trim();
  return (
    <Screen title="Frachtfahrt" subtitle="Ein Frachter im Erdorbit wartet auf sein Kommando.">
      <Card>
        <Text style={text.body}>
          Du übernimmst einen kleinen Frachter an der Station Highwatch, 400 km über der Erde.
          Drei Leute Crew, volle Tanks, 5.000 Cr in der Kasse.
        </Text>
        <Text style={text.body}>
          Alles passiert in echter Zeit: Eine Reise zum Mond dauert Stunden, auch wenn die App zu
          ist. Schau vorbei, wann du magst. Ohne dich bringt der Bordcomputer das Schiff sicher ans
          Ziel.
        </Text>
        <TextInput value={name} onChangeText={setName} placeholder="Name deines Schiffs"
          placeholderTextColor={colors.muted} style={styles.input} maxLength={40}
          testID="ship-name" autoCapitalize="words" accessibilityLabel="Name deines Schiffs" />
        <Button title="Kommando übernehmen" disabled={shipName === ""} testID="start-game"
          onPress={() => onStart(newSave(shipName, randomSeed(), new Date()))} />
      </Card>
    </Screen>
  );
}

function VoyageCard({ view, save, now }: { view: GameView; save: SaveGame; now: Date }) {
  const v = view.voyage!;
  const p = v.profile;
  const total = v.arriveEt - v.departEt;
  // Display only: widths of the bar from the core's times.
  const phases = [
    { key: "hold", s: v.ignitionEt - v.departEt, color: colors.cardBorder },
    { key: "burn", s: p.burnTimeS, color: "#ffb35c" },
    { key: "coast", s: p.coastTimeS, color: "#3b5487" },
    { key: "brake", s: p.burnTimeS, color: "#ffb35c" },
  ];
  const done = Math.min(100, Math.max(0, (100 * (view.nowEt - v.departEt)) / total));
  return (
    <Card>
      <View>
        <Text style={text.note}>Ankunft in</Text>
        <Text style={styles.big} testID="arrival">{duration(v.arriveEt - view.nowEt)}</Text>
        <Text style={text.note}>
          {shortTime(etToDate(v.arriveEt), now)} an {PLACE_NAMES[v.destination]}
        </Text>
      </View>
      <View style={styles.track} accessibilityLabel={`${Math.round(done)} Prozent der Reisezeit`}>
        <View style={styles.bar}>
          {phases.map((x) => <View key={x.key} style={{ flex: Math.max(x.s, 0), backgroundColor: x.color }} />)}
        </View>
        <View style={[styles.marker, { left: `${done}%` }]} />
      </View>
      <Row label="Jetzt" testID="phase"
        value={`${PHASE_TEXT[view.phase]} · ${view.accelerationMPerS2 === 0 ? "schwerelos" : gForce(Math.abs(view.accelerationMPerS2))}`} />
      {view.nextStep !== undefined && view.nextStepEt !== undefined && (
        <Row label="Als Nächstes"
          value={`${NEXT_STEP_TEXT[view.nextStep]} ${shortTime(etToDate(view.nextStepEt), now)}`} />
      )}
      <Row label="Geschwindigkeit"
        value={speed(Math.hypot(view.position.vxMPerS, view.position.vyMPerS, view.position.vzMPerS))} />
      <Row label="Geflogen" value={`${distance(view.flownM)} von ${distance(p.distanceM)}`} />
      <Button title="Im Kalender erinnern" kind="secondary" testID="calendar"
        onPress={() => void remind(view, save)} />
      <Text style={text.note}>
        Trägt die Ankunft ein und wann der Bordcomputer dich etwas fragt. Freiwillig: Das Schiff kommt
        auch ohne dich an.
      </Text>
    </Card>
  );
}

function remind(view: GameView, save: SaveGame): Promise<void> {
  const now = new Date();
  const quiet = loadSettings();
  const v = view.voyage!;
  const list: (Reminder | undefined)[] = [
    ...callsOf(save, now).map((c) => callReminder(etToDate(c.atEt), etToDate(c.untilEt), view.ship.name, quiet)),
    arrivalReminder(etToDate(v.arriveEt), view.ship.name, PLACE_NAMES[v.destination], quiet),
  ];
  const text = calendarFile(list.filter((r) => r !== undefined), now);
  return handOver("reise.ics", "text/calendar", text);
}

function MapCard({ view, save, now }: { view: GameView; save: SaveGame; now: Date }) {
  const { width } = usePageSize();
  const size = Math.min(width, maxContentWidth) - 4 * space.l - 2;
  const departEt = view.voyage?.departEt;
  // The path only changes with a new voyage.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const route = useMemo(() => chartRouteOf(save, 400), [departEt]);
  const goal = view.voyage?.destination ?? view.accepted?.destination;
  const contacts = useMemo(() => contactsOf(save, view), [save, view]);
  const moving = contacts.filter((c) => c.dockedAt === undefined);
  const near = [...contacts].sort((a, b) => a.distanceM - b.distanceM);
  return (
    <>
      <Card title="Übersicht">
        <RegionMap width={size} places={chartPlaces(view.nowEt)} ship={chartShip(view)} route={route}
          nowEt={view.nowEt} contacts={moving.map((c) => c.chart)}
          docked={view.dockedAt !== undefined ? placeKey(view.dockedAt) : undefined}
          destination={goal !== undefined ? placeKey(goal) : undefined}
          destinationNote={view.voyage && `Ankunft ${shortTime(etToDate(view.voyage.arriveEt), now)}`} />
        <Text style={text.note}>Blick von Norden, der Mond ist immer oben. Abstände sind gestaucht.</Text>
      </Card>
      <Foldable title="Schiffe in der Umgebung" testID="contacts"
        summary={`${moving.length} unterwegs, ${contacts.length - moving.length} angedockt`}>
        {near.map((c) => (
          <View key={c.id}>
            <Text style={styles.optionTitle}>
              {c.name ?? "Kontakt ohne Transponder"}
              {c.class !== undefined && <Text style={text.note}> · {SHIP_CLASS[c.class]}</Text>}
            </Text>
            <Text style={text.note}>{contactLine(c)}</Text>
          </View>
        ))}
      </Foldable>
    </>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  notice: {
    flexDirection: "row",
    gap: space.m,
    padding: space.l,
    ...frame({ line: colors.accent, fill: colors.selected, cut: 14 }),
  },
  optionTitle: { color: colors.text, fontSize: 15, fontWeight: "600" },
  big: { color: colors.text, fontSize: 34, fontWeight: "700", fontVariant: ["tabular-nums"] },
  track: { height: 16, justifyContent: "center", marginVertical: space.xs },
  bar: { flexDirection: "row", height: 6, borderRadius: 3, overflow: "hidden", gap: 2 },
  marker: {
    position: "absolute",
    width: 14,
    height: 14,
    marginLeft: -7,
    borderRadius: 7,
    backgroundColor: colors.good,
    borderWidth: 2,
    borderColor: colors.card,
  },
  input: {
    minHeight: 48,
    ...frame(LOOKS.field),
    color: colors.text,
    paddingHorizontal: space.m,
    fontSize: 16,
  },
});
