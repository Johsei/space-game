// Cards of the bridge that the cockpit shows too: the open question, the report, the job board
// and the departure. They arrange and word what the core says.
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/button";
import { Card, Row } from "@/components/card";
import { Tag } from "@/components/controls";
import { etToDate } from "@/core";
import {
  type ContractView, ContractKind, type GameView, type OfferKey, offerKey, offersAt, type OfferView, placeKey, reportAt,
  type SavedCommand, type SaveGame,
} from "@/core/game";
import { credits, distance, duration, gForce, mass, num, shortTime } from "@/format";
import {
  CATEGORY_TITLE, morningReport, OFFER_HINT, OFFER_TITLE, offerProblemText, openEvent, optionEffects, PLACE_INFO, PLACE_NAMES, PLACE_SHORT,
} from "@/game-text";
import { countReportRead } from "@/test-stats";
import { text } from "@/text-styles";
import { colors, space } from "@/theme";
import { hasNews } from "@/use-game";

export type Give = (c: SavedCommand) => void;

/** The open question. Tap an option to weigh it, then confirm: nothing is decided by accident. */
export function DecisionCard({ view, now, give }: { view: GameView; now: Date; give: Give }) {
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

export function ReportCard({ view, save, setSave, now }: {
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

/** The accepted job: compare the three offers, then cast off. */
export function DepartCard({ view, save, now, give, picked: preset, onPick }: {
  view: GameView;
  save: SaveGame;
  now: Date;
  give: Give;
  /** Choice made elsewhere, and who to tell about a new one. */
  picked?: OfferKey;
  onPick?: (o: OfferKey) => void;
}) {
  const c = view.accepted!;
  // Offers depend on the minute of departure; recomputing them every few seconds is not needed.
  const minute = Math.floor(now.getTime() / 60_000);
  const offers = useMemo(() => offersAt(save, new Date(minute * 60_000), c.destination),
    [save, minute, c.destination]);
  const fits = (o: OfferView) => o.voyage !== undefined && o.meetsDeadline !== false;
  const [picked, setPicked] = useState<OfferKey | undefined>(preset);
  const chosen = offers.find((o) => offerKey(o.kind) === picked) ??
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
            <Pressable key={o.kind} onPress={() => {
              setPicked(offerKey(o.kind));
              onPick?.(offerKey(o.kind));
            }} testID={`offer-${offerKey(o.kind)}`}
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

export function BoardCard({ view, now, give }: { view: GameView; now: Date; give: Give }) {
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

const styles = StyleSheet.create({
  grow: { flex: 1 },
  gap: { marginTop: space.s },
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
});
