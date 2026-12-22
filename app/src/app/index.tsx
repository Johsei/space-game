// The bridge (AP-12c/d): ship, crew, contract board, the three offers, the voyage in real
// time, the event underway and the morning report. All numbers come from the core
// (src/core/game.ts); this screen only arranges and words them.
import { useMemo, useState } from "react";
import { StyleSheet, Text, TextInput, useWindowDimensions, View } from "react-native";

import { Button } from "@/components/button";
import { Card, Row } from "@/components/card";
import { RegionMap } from "@/components/region-map";
import { Screen } from "@/components/screen";
import { etToDate } from "@/core";
import {
  ContractKind,
  type ContractView,
  type GameView,
  HappeningKind,
  newSave,
  offerKey,
  offersAt,
  placeKey,
  regionPoints,
  routeOf,
  type SaveGame,
  type SavedCommand,
  shipPoint,
  StrainLevel,
  giveCommand,
  viewAt,
} from "@/core/game";
import { credits, distance, duration, gForce, mass, num, shortTime, speed } from "@/format";
import {
  crewText,
  EVENT_BODY,
  EVENT_OPTIONS,
  EVENT_TITLE,
  historyLine,
  morningReport,
  NEXT_STEP_TEXT,
  OFFER_HINT,
  OFFER_TITLE,
  offerProblemText,
  optionEffects,
  PHASE_TEXT,
  PLACE_INFO,
  PLACE_NAMES,
  rejectionText,
  ROLE_TEXT,
  STRAIN_TEXT,
} from "@/game-text";
import { oldShipName, randomSeed, useSave } from "@/save";
import { colors, maxContentWidth, space } from "@/theme";
import { useNow } from "@/use-now";

export default function BridgeScreen() {
  const [save, setSave] = useSave();
  if (save === undefined) return <NewGame onStart={setSave} />;
  return <Bridge save={save} setSave={setSave} />;
}

function NewGame({ onStart }: { onStart: (s: SaveGame) => void }) {
  const old = oldShipName();
  const [name, setName] = useState(old ?? "");
  const shipName = name.trim();
  return (
    <Screen title="Brücke" subtitle="Ein Schiff im Erdorbit wartet auf sein Kommando.">
      <Card title="Neues Kommando">
        <Text style={styles.text}>
          Du übernimmst einen kleinen Frachter an der Station Hochwacht, 400 km über der Erde.
          Drei Leute Crew, volle Tanks, 5.000 Cr in der Kasse. Das Schiff fliegt in Echtzeit,
          auch wenn die App zu ist.
        </Text>
        {old !== undefined && (
          <Text style={styles.note}>
            Die Schiffe fliegen jetzt unter echter Schwerkraft. Der alte Spielstand passt nicht
            mehr dazu, deshalb beginnt das Kommando neu.
          </Text>
        )}
        <TextInput value={name} onChangeText={setName} placeholder="Name deines Schiffs"
          placeholderTextColor={colors.muted} style={styles.input} maxLength={40}
          testID="ship-name" autoCapitalize="words" />
        <Button title="Kommando übernehmen" disabled={shipName === ""} testID="start-game"
          onPress={() => onStart(newSave(shipName, randomSeed(), new Date()))} />
      </Card>
    </Screen>
  );
}

function Bridge({ save, setSave }: { save: SaveGame; setSave: (s: SaveGame | undefined) => void }) {
  const now = useNow(5_000);
  const [message, setMessage] = useState<string>();
  const result = useMemo(() => viewAt(save, now), [save, now]);

  const command = (c: SavedCommand) => {
    const r = giveCommand(save, c, new Date());
    if (r.ok) {
      setMessage(undefined);
      // The player's own commands are no news for the morning report.
      const at = r.save.entries.at(-1)!.atEt;
      setSave({ ...r.save, reportSeenEt: Math.max(r.save.reportSeenEt, at) });
    } else {
      setMessage(rejectionText(r.kind));
    }
  };

  if (!result.ok) {
    return (
      <Screen title="Brücke">
        <Card title="Spielstand beschädigt">
          <Text style={styles.text}>
            Der Bordcomputer kann den gespeicherten Spielstand nicht nachrechnen (Eintrag
            {" "}{result.index + 1}).
          </Text>
          <Button title="Neues Spiel" onPress={() => setSave(undefined)} />
        </Card>
      </Screen>
    );
  }
  const view = result.view;
  const subtitle = view.dockedAt !== undefined
    ? `Angedockt an ${PLACE_NAMES[view.dockedAt]} · ${credits(view.credits)}`
    : `Unterwegs nach ${PLACE_NAMES[view.voyage!.destination]} · ${PHASE_TEXT[view.phase]}`;

  return (
    <Screen title={view.ship.name} subtitle={subtitle}>
      <ReportCard view={view} save={save} setSave={setSave} now={now} />
      <MapCard view={view} save={save} />
      {message !== undefined && <Text style={styles.warn}>{message}</Text>}
      {view.voyage !== undefined ? (
        <>
          <VoyageCard view={view} now={now} />
          <EventCard view={view} now={now} onDecide={command} />
        </>
      ) : (
        <>
          {view.accepted !== undefined && (
            <OffersCard view={view} save={save} now={now} onDepart={command} />
          )}
          <BoardCard view={view} now={now} onAccept={command} />
        </>
      )}
      <ShipCard view={view} />
      <CrewCard view={view} />
      <LogCard view={view} now={now} />
      <Button title="Neues Spiel beginnen" kind="secondary" onPress={() => setSave(undefined)} />
    </Screen>
  );
}

function ReportCard({ view, save, setSave, now }: {
  view: GameView;
  save: SaveGame;
  setSave: (s: SaveGame) => void;
  now: Date;
}) {
  const unread = view.history.some((h) => h.atEt > save.reportSeenEt && h.kind !== HappeningKind.Started);
  if (!unread) return null;
  const r = morningReport(view, save.reportSeenEt, etToDate, now);
  return (
    <Card title={r.title}>
      <Text style={styles.lead}>{r.position}</Text>
      {r.happened.map((line, i) => (
        <Text key={i} style={styles.text}>{line}</Text>
      ))}
      <Text style={styles.text}>{r.open}</Text>
      <Text style={styles.text}>{r.crew}</Text>
      <Button title="Gelesen" kind="secondary" testID="report-read"
        onPress={() => setSave({ ...save, reportSeenEt: view.nowEt })} />
    </Card>
  );
}

function MapCard({ view, save }: { view: GameView; save: SaveGame }) {
  const { width } = useWindowDimensions();
  const size = Math.min(width, maxContentWidth) - 2 * space.l;
  const points = regionPoints(view.nowEt);
  const departEt = view.voyage?.departEt;
  // The path only changes with a new voyage.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const route = useMemo(() => routeOf(save, 300), [departEt]);
  return (
    <View style={styles.map}>
      <RegionMap points={points} ship={shipPoint(view)} route={route} size={size}
        docked={view.dockedAt !== undefined ? placeKey(view.dockedAt) : undefined} />
      <Text style={styles.note}>
        Blick von Norden auf die Ekliptik, Abstände zur Erde wurzelskaliert. Die Bahn folgt der
        Schwerkraft von Erde, Mond und Sonne.
      </Text>
    </View>
  );
}

function VoyageCard({ view, now }: { view: GameView; now: Date }) {
  const v = view.voyage!;
  const left = v.arriveEt - view.nowEt;
  const progress = view.flownM / v.profile.distanceM;
  return (
    <Card title="Laufende Reise">
      <Row label="Ziel" value={PLACE_NAMES[v.destination]} />
      <Row label="Phase" value={PHASE_TEXT[view.phase]} testID="phase" />
      {view.nextStep !== undefined && view.nextStepEt !== undefined && (
        <Row label={NEXT_STEP_TEXT[view.nextStep]}
          value={`in ${duration(view.nextStepEt - view.nowEt)} · ${shortTime(etToDate(view.nextStepEt), now)}`} />
      )}
      <Row label="Ankunft" value={`${shortTime(etToDate(v.arriveEt), now)} · in ${duration(left)}`}
        testID="arrival" />
      <View style={styles.bar}>
        <View style={[styles.barFill, { width: `${Math.min(100, progress * 100)}%` }]} />
      </View>
      <Row label="Geflogen" value={`${distance(view.flownM)} von ${distance(v.profile.distanceM)}`} />
      <Row label="Geschwindigkeit"
        value={speed(Math.hypot(view.position.vxMPerS, view.position.vyMPerS, view.position.vzMPerS))} />
      <Row label="Schub" value={view.accelerationMPerS2 === 0
        ? "schwerelos" : gForce(Math.abs(view.accelerationMPerS2))} />
    </Card>
  );
}

function EventCard({ view, now, onDecide }: {
  view: GameView;
  now: Date;
  onDecide: (c: SavedCommand) => void;
}) {
  const e = view.event;
  if (e === undefined || view.openEvent !== e.id) return null;
  const labels = EVENT_OPTIONS[e.kind];
  return (
    <Card title="Entscheidung">
      <Text style={styles.lead}>{EVENT_TITLE[e.kind]}</Text>
      <Text style={styles.text}>{EVENT_BODY[e.kind]}</Text>
      <Text style={styles.note}>
        Zeit bis {shortTime(etToDate(e.deadlineEt), now)} (noch {duration(e.deadlineEt - view.nowEt)}).
        Ohne Antwort gilt „{labels[e.defaultOption]}“.
      </Text>
      {e.options.map((_, i) => (
        <View key={i} style={styles.option}>
          <Text style={styles.optionTitle}>
            {labels[i]}{i === e.defaultOption ? " (sicherer Standard)" : ""}
          </Text>
          <Text style={styles.note}>{optionEffects(e, i)}</Text>
          <Button title="So machen wir es" kind={i === e.defaultOption ? "secondary" : "primary"}
            testID={`decide-${i}`} onPress={() => onDecide({ type: "decide", event: e.id, option: i })} />
        </View>
      ))}
    </Card>
  );
}

function OffersCard({ view, save, now, onDepart }: {
  view: GameView;
  save: SaveGame;
  now: Date;
  onDepart: (c: SavedCommand) => void;
}) {
  const c = view.accepted!;
  // Offers depend on the minute of departure; recomputing them every few seconds is not needed.
  const minute = Math.floor(now.getTime() / 60_000);
  const offers = useMemo(() => offersAt(save, new Date(minute * 60_000), c.destination),
    [save, minute, c.destination]);
  return (
    <Card title={`Auftrag nach ${PLACE_NAMES[c.destination]}`}>
      <Text style={styles.text}>
        {contractLine(c)} · Frist {shortTime(etToDate(c.deadlineEt), now)} · Lohn {credits(c.pay)}
      </Text>
      <Text style={styles.note}>Drei Angebote des Bordcomputers. Ablegen startet die Reise sofort.</Text>
      {offers.map((o) => {
        const key = offerKey(o.kind);
        const worst = Math.max(0, ...o.strain);
        return (
          <View key={key} style={styles.option} testID={`offer-${key}`}>
            <Text style={styles.optionTitle}>{OFFER_TITLE[o.kind]}</Text>
            <Text style={styles.note}>{OFFER_HINT[o.kind]}</Text>
            {o.voyage === undefined ? (
              <Text style={styles.warn}>{offerProblemText(o)}</Text>
            ) : (
              <>
                <Row label="Ankunft" value={`${shortTime(etToDate(o.voyage.arriveEt), now)} · ${duration(o.voyage.arriveEt - o.voyage.departEt)}`} />
                <Row label="Schub" value={gForce(o.voyage.profile.accelerationMPerS2)} />
                <Row label="Δv" value={speed(o.voyage.profile.deltaVMPerS)} />
                <Row label="Reaktionsmasse" value={`${mass(o.reactionMassKg)} · ${credits(o.cost)}`} />
                <Row label="Crew" value={worst === 0 ? "keine Belastung" : `bis ${num(worst, 1)} g·h über Komfort`} />
                {o.meetsDeadline === false && <Text style={styles.warn}>Verpasst die Frist: halber Lohn.</Text>}
                <Button title={`Ablegen · ${OFFER_TITLE[o.kind]}`} testID={`depart-${key}`}
                  onPress={() => onDepart({ type: "depart", destination: placeKey(c.destination), offer: key })} />
              </>
            )}
          </View>
        );
      })}
    </Card>
  );
}

function contractLine(c: ContractView): string {
  return c.kind === ContractKind.Passengers
    ? `${c.passengers} Passagiere (${mass(c.massKg)})`
    : `Fracht, ${mass(c.massKg)}`;
}

function BoardCard({ view, now, onAccept }: {
  view: GameView;
  now: Date;
  onAccept: (c: SavedCommand) => void;
}) {
  return (
    <Card title={`Auftragsbrett ${PLACE_NAMES[view.dockedAt!]}`}>
      {view.board.length === 0 && <Text style={styles.note}>Keine weiteren Aufträge.</Text>}
      {view.board.map((c) => (
        <View key={c.id} style={styles.option} testID={`contract-${c.id}`}>
          <Text style={styles.optionTitle}>{PLACE_NAMES[c.destination]} · {credits(c.pay)}</Text>
          <Text style={styles.note}>
            {contractLine(c)} · {distance(c.distanceNowM)} · Frist {shortTime(etToDate(c.deadlineEt), now)}
            {" "}(in {duration(c.deadlineEt - view.nowEt)})
          </Text>
          <Text style={styles.note}>{PLACE_INFO[c.destination]}</Text>
          <Button title="Annehmen" kind="secondary" disabled={view.accepted !== undefined}
            testID={`accept-${c.id}`} onPress={() => onAccept({ type: "accept", contract: c.id })} />
        </View>
      ))}
    </Card>
  );
}

function ShipCard({ view }: { view: GameView }) {
  const s = view.ship;
  return (
    <Card title="Schiff">
      <Row label="Guthaben" value={credits(view.credits)} testID="credits" />
      <Row label="Reaktionsmasse"
        value={`${mass(s.reactionMassKg)} von ${mass(s.reactionMassCapacityKg)}`} />
      <Row label="Fracht" value={s.cargoKg === 0 ? "leer" : mass(s.cargoKg)} />
      <Row label="Trockenmasse" value={mass(s.dryMassKg)} />
      <Row label="Ausströmgeschwindigkeit" value={speed(s.exhaustVelocityMPerS)} />
    </Card>
  );
}

function CrewCard({ view }: { view: GameView }) {
  return (
    <Card title="Crew">
      {view.crew.map((c) => (
        <View key={c.name} style={styles.crew}>
          <Text style={styles.optionTitle}>{c.name} · {ROLE_TEXT[c.role]}</Text>
          <Text style={[styles.note, c.level !== StrainLevel.Fine && styles.warnText]}>
            {STRAIN_TEXT[c.level]} · Komfort bis {gForce(c.comfortMPerS2)}, höchstens {gForce(c.maxMPerS2)}
          </Text>
        </View>
      ))}
      <Text style={styles.note}>{crewText(view)}</Text>
    </Card>
  );
}

function LogCard({ view, now }: { view: GameView; now: Date }) {
  const lines = view.history.slice(-8).reverse();
  return (
    <Card title="Logbuch">
      {lines.map((h, i) => (
        <Text key={i} style={styles.note}>
          {shortTime(etToDate(h.atEt), now)} · {historyLine(h, view)}
        </Text>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  map: { alignItems: "center", gap: space.s },
  text: { color: colors.text, fontSize: 15, lineHeight: 21 },
  lead: { color: colors.text, fontSize: 16, lineHeight: 22, fontWeight: "600" },
  note: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  warn: { color: colors.warn, fontSize: 14, lineHeight: 19 },
  warnText: { color: colors.warn },
  input: {
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    color: colors.text,
    paddingHorizontal: space.m,
    fontSize: 16,
  },
  option: {
    gap: space.xs,
    paddingTop: space.m,
    borderTopWidth: 1,
    borderTopColor: colors.cardBorder,
  },
  optionTitle: { color: colors.text, fontSize: 15, fontWeight: "600" },
  crew: { gap: 2 },
  bar: { height: 6, borderRadius: 3, backgroundColor: colors.cardBorder, overflow: "hidden" },
  barFill: { height: 6, backgroundColor: "#7dffb0" },
});
