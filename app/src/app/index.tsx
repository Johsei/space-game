// The bridge: what matters now, most urgent first. An open question, then news, then the
// voyage or the next job. Everything about ship and crew has its own tab. All numbers come
// from the core (src/core/game.ts); this screen only arranges and words them.
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";

import { arrivalReminder, calendarFile, callReminder, handOver, type Reminder } from "@/calendar";
import { Button } from "@/components/button";
import { Card, Row } from "@/components/card";
import { Foldable, Tag } from "@/components/controls";
import { RegionMap } from "@/components/region-map";
import { Screen } from "@/components/screen";
import { etToDate } from "@/core";
import {
  callsOf,
  chartPlaces,
  chartRouteOf,
  chartShip,
  contactsOf,
  type ContractView,
  ContractKind,
  type GameView,
  newSave,
  offerKey,
  offersAt,
  type OfferView,
  placeKey,
  reportAt,
  type SavedCommand,
  type SaveGame,
} from "@/core/game";
import { credits, distance, duration, gForce, mass, num, shortTime, speed } from "@/format";
import {
  CATEGORY_TITLE,
  contactLine,
  eventOf,
  morningReport,
  NEXT_STEP_TEXT,
  OFFER_HINT,
  OFFER_TITLE,
  offerProblemText,
  openEvent,
  optionEffects,
  PHASE_TEXT,
  PLACE_INFO,
  PLACE_NAMES,
  PLACE_SHORT,
  rejectionText,
  SHIP_CLASS,
} from "@/game-text";
import { loadSettings, randomSeed, saveChange } from "@/save";
import { countReportRead } from "@/test-stats";
import { text } from "@/text-styles";
import { colors, maxContentWidth, space } from "@/theme";
import { hasNews, useGame } from "@/use-game";

type Give = (c: SavedCommand) => void;

export default function BridgeScreen() {
  const { save, setSave, now, result, command } = useGame();
  const [notice, setNotice] = useState<{ text: string; warn: boolean }>();
  if (save === undefined || result === undefined) return <NewGame onStart={setSave} />;
  if (!result.ok) {
    return (
      <Screen title="Brücke">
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
          <Text style={text.note}>✕</Text>
        </Pressable>
      )}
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
    <Screen title="Lichtminuten" subtitle="Ein Schiff im Erdorbit wartet auf sein Kommando.">
      <Card>
        <Text style={text.body}>
          Du übernimmst einen kleinen Frachter an der Station Hochwacht, 400 km über der Erde.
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

/** The open question. Tap an option to weigh it, then confirm: nothing is decided by accident. */
function DecisionCard({ view, now, give }: { view: GameView; now: Date; give: Give }) {
  const [chosen, setChosen] = useState<number>();
  const e = openEvent(view);
  if (e === undefined) return null;
  const light = e.lightTimeS >= 1 ? ` · Signal ${duration(e.lightTimeS)} unterwegs` : "";
  return (
    <View style={styles.decision} testID="decision">
      <Text style={styles.kicker}>
        {CATEGORY_TITLE[e.category]} · noch {duration(e.deadlineEt - view.nowEt)}{light}
      </Text>
      <Text style={styles.decisionTitle}>{e.title}</Text>
      {e.text.split("\n\n").map((p) => <Text key={p} style={text.body}>{p}</Text>)}
      <View accessibilityRole="radiogroup" style={styles.options}>
        {e.options.map((o, i) => (
          <Pressable key={o.label} onPress={() => setChosen(i)} disabled={!o.possible}
            testID={`option-${i}`} accessibilityRole="radio"
            accessibilityState={{ selected: chosen === i, checked: chosen === i, disabled: !o.possible }}
            style={[styles.option, chosen === i && styles.selected, !o.possible && styles.off]}>
            <Text style={styles.optionTitle}>{o.label}</Text>
            <View style={styles.tags}>
              {i === e.defaultOption && <Tag text="gilt ohne Antwort" />}
              {optionEffects(o).map((f) => (
                <Tag key={f.text} text={f.text} tone={f.good ? "good" : "warn"} />
              ))}
              {o.uncertain && <Tag text="Ausgang offen" />}
              {!o.possible && <Tag text="reicht nicht" tone="warn" />}
            </View>
          </Pressable>
        ))}
      </View>
      <Button title={chosen === undefined ? "Wähle eine Antwort" : "Bestätigen"} testID="decide"
        disabled={chosen === undefined}
        onPress={() => give({ type: "decide", event: e.id, option: chosen! })} />
      <Text style={text.note}>
        Bis {shortTime(etToDate(e.deadlineEt), now)}. Ohne Antwort gilt
        {" "}„{e.options[e.defaultOption].label}“.
      </Text>
    </View>
  );
}

function ReportCard({ view, save, setSave, now }: {
  view: GameView;
  save: SaveGame;
  setSave: (s: SaveGame) => void;
  now: Date;
}) {
  if (!hasNews(save, view)) return null;
  const r = morningReport(view, reportAt(save, now), save.reportSeenEt, etToDate, now);
  return (
    <Card title={r.title}>
      {r.happened.map((line, i) => (
        <View key={i} style={styles.line}>
          <Text style={styles.time}>{line.time}</Text>
          <Text style={[text.body, styles.grow]}>{line.text}</Text>
        </View>
      ))}
      {r.balance !== undefined && <Row label="Kasse" value={r.balance} />}
      <Text style={text.note}>{r.crew}</Text>
      <Button title="Gelesen" kind="secondary" testID="report-read"
        onPress={() => {
          countReportRead();
          setSave({ ...save, reportSeenEt: view.nowEt });
        }} />
    </Card>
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

/** The accepted job: compare the three offers, then cast off. */
function DepartCard({ view, save, now, give }: { view: GameView; save: SaveGame; now: Date; give: Give }) {
  const c = view.accepted!;
  // Offers depend on the minute of departure; recomputing them every few seconds is not needed.
  const minute = Math.floor(now.getTime() / 60_000);
  const offers = useMemo(() => offersAt(save, new Date(minute * 60_000), c.destination),
    [save, minute, c.destination]);
  const fits = (o: OfferView) => o.voyage !== undefined && o.meetsDeadline !== false;
  const [picked, setPicked] = useState<OfferView["kind"]>();
  const chosen = offers.find((o) => o.kind === picked) ??
    offers.findLast(fits) ?? offers.find((o) => o.voyage !== undefined) ?? offers[0];
  const key = offerKey(chosen.kind);
  const worst = Math.max(0, ...chosen.strain);
  return (
    <Card title="Bereit zum Ablegen">
      <Text style={text.lead}>{PLACE_NAMES[c.destination]} · {credits(c.pay)}</Text>
      <Text style={text.note}>
        {contractLine(c)} · Frist {shortTime(etToDate(c.deadlineEt), now)}
      </Text>
      <Text style={[text.body, styles.gap]}>Wie wollt ihr fliegen?</Text>
      <View style={styles.offers} accessibilityRole="radiogroup">
        {offers.map((o) => {
          const selected = o === chosen;
          return (
            <Pressable key={o.kind} onPress={() => setPicked(o.kind)} testID={`offer-${offerKey(o.kind)}`}
              accessibilityRole="radio" accessibilityState={{ selected, checked: selected }}
              style={[styles.offer, selected && styles.selected]}>
              <Text style={styles.optionTitle}>{OFFER_TITLE[o.kind]}</Text>
              {o.voyage === undefined ? <Text style={text.warn}>geht nicht</Text> : (
                <>
                  <Text style={text.body}>{duration(o.voyage.arriveEt - o.voyage.departEt)}</Text>
                  <Text style={text.note}>{credits(o.cost)}</Text>
                </>
              )}
            </Pressable>
          );
        })}
      </View>
      <Text style={text.note}>{OFFER_HINT[chosen.kind]}</Text>
      {chosen.voyage === undefined ? (
        <Text style={text.warn}>{offerProblemText(chosen)}</Text>
      ) : (
        <>
          <Row label="Ankunft" value={shortTime(etToDate(chosen.voyage.arriveEt), now)} />
          <Row label="Schub" value={gForce(chosen.voyage.profile.accelerationMPerS2)} />
          <Row label="Reaktionsmasse" value={`${mass(chosen.reactionMassKg)} · ${credits(chosen.cost)}`} />
          <Row label="Crew" value={worst === 0 ? "keine Belastung" : `bis ${num(worst, 1)} g·h über Komfort`} />
          {chosen.meetsDeadline === false && <Text style={text.warn}>Verpasst die Frist: halber Lohn.</Text>}
        </>
      )}
      <Button title={`Ablegen nach ${PLACE_SHORT[c.destination]}`} testID="depart"
        disabled={chosen.voyage === undefined}
        onPress={() => give({ type: "depart", destination: placeKey(c.destination), offer: key })} />
    </Card>
  );
}

function contractLine(c: ContractView): string {
  return c.kind === ContractKind.Passengers
    ? `${c.passengers} Passagiere (${mass(c.massKg)})`
    : `Fracht, ${mass(c.massKg)}`;
}

function BoardCard({ view, now, give }: { view: GameView; now: Date; give: Give }) {
  return (
    <Card title="Aufträge">
      {view.board.length === 0 && <Text style={text.note}>Gerade hängt nichts am Brett.</Text>}
      {view.board.map((c) => (
        <View key={c.id} style={styles.job} testID={`contract-${c.id}`}>
          <View style={styles.jobHead}>
            <Text style={[text.lead, styles.grow]}>{PLACE_NAMES[c.destination]}</Text>
            <Text style={styles.pay}>{credits(c.pay)}</Text>
          </View>
          <Text style={text.note}>{PLACE_INFO[c.destination]} · {distance(c.distanceNowM)}</Text>
          <Text style={text.note}>
            {contractLine(c)} · bis {shortTime(etToDate(c.deadlineEt), now)}
            {" "}(in {duration(c.deadlineEt - view.nowEt)})
          </Text>
          <Button title="Annehmen" kind="secondary" testID={`accept-${c.id}`}
            onPress={() => give({ type: "accept", contract: c.id })} />
        </View>
      ))}
    </Card>
  );
}

function MapCard({ view, save, now }: { view: GameView; save: SaveGame; now: Date }) {
  const { width } = useWindowDimensions();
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
  gap: { marginTop: space.s },
  notice: {
    flexDirection: "row",
    gap: space.m,
    borderRadius: 14,
    padding: space.l,
    backgroundColor: colors.selected,
  },
  decision: {
    backgroundColor: colors.warnBackground,
    borderColor: colors.warn,
    borderWidth: 1,
    borderRadius: 14,
    padding: space.l,
    gap: space.m,
  },
  kicker: { color: colors.warn, fontSize: 13, fontWeight: "700" },
  decisionTitle: { color: colors.text, fontSize: 21, fontWeight: "700", lineHeight: 26 },
  options: { gap: space.s },
  option: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "#4a3a1c",
    backgroundColor: colors.background,
    padding: space.m,
    gap: space.s,
    minHeight: 44,
  },
  selected: { borderColor: colors.accent, backgroundColor: colors.selected },
  off: { opacity: 0.5 },
  optionTitle: { color: colors.text, fontSize: 15, fontWeight: "600" },
  tags: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  line: { flexDirection: "row", gap: space.m },
  time: { color: colors.muted, fontSize: 13, lineHeight: 21, width: 68, fontVariant: ["tabular-nums"] },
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
  offers: { flexDirection: "row", gap: space.s },
  offer: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    padding: space.s,
    gap: 2,
    minHeight: 44,
  },
  job: { gap: space.xs, paddingBottom: space.m },
  jobHead: { flexDirection: "row", gap: space.m, alignItems: "baseline" },
  pay: { color: colors.good, fontSize: 16, fontWeight: "700", fontVariant: ["tabular-nums"] },
  input: {
    minHeight: 48,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    color: colors.text,
    paddingHorizontal: space.m,
    fontSize: 16,
  },
});
