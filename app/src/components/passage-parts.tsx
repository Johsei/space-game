// The way to the Moon and back (AP-36a, E-075): the three ways to fly there, and how the one under
// way stands. Every number comes from the core.
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { frame, LOOKS } from "@/components/frame";
import { flightStyles, Row } from "@/components/flight-parts";
import { TouchButton } from "@/components/touch-controls";
import { type PassageOffer, type PassageView, SortieBody, type SortieStation } from "@/core/sortie";
import { STATIONS_AT } from "@/flight/contacts";
import { HINDRANCE, legWords, offerWords, PASSAGE, STATION_NAME } from "@/flight/words";
import { clock, duration } from "@/format";
import type { UniverseSession } from "@/online/session";
import { usePageSize } from "@/page-size";
import { colors, space, typeface } from "@/theme";

/** Offers hold for so long: then the Moon has moved on, and the numbers are worked out again, ms. */
const FRESH = 15_000;

/** Where to, and how. */
export function PassagePanel({ session, onLeave }: { session: UniverseSession; onLeave: () => void }) {
  const { now } = session;
  const { width, height } = usePageSize();
  const wide = width > height;
  const goals = STATIONS_AT[now.body === SortieBody.Moon ? SortieBody.Earth : SortieBody.Moon];
  const [goal, setGoal] = useState<SortieStation>(goals[0]);
  const [told, setTold] = useState<{ goal: SortieStation; at: number; offers: PassageOffer[] }>();
  const t = Date.now();
  let offers = told?.offers ?? [];
  if (!told || told.goal !== goal || t - told.at > FRESH) {
    offers = session.offers(goal);
    setTold({ goal, at: t, offers });
  }
  // What holds for all of them is said once.
  const [first] = offers;
  const why = first?.hindrance !== undefined && offers.every((o) => o.hindrance === first.hindrance) ? first.hindrance : undefined;
  return (
    <>
      {goals.length > 1 && (
        <Row title="Wohin">
          {goals.map((s) => <TouchButton key={s} label={STATION_NAME[s]} testID={`passage-to-${s}`} height={40} active={goal === s} onTap={() => setGoal(s)} />)}
        </Row>
      )}
      {why !== undefined ? <Text style={flightStyles.body} testID="passage-why">{HINDRANCE[why]}</Text> : <View style={wide ? styles.across : styles.down}>{offers.map((o) => (
        <View key={o.pace} style={[styles.offer, wide && styles.tall]} testID={`offer-${o.pace}`}>
          <View style={wide ? styles.high : styles.words}>
            <Text style={styles.name}>{PASSAGE[o.pace]}{o.hindrance === undefined && `${wide ? "\n" : " · "}${duration(o.longS)}`}</Text>
            {o.hindrance === undefined ? offerWords(o).map((w) => <Text key={w} style={styles.text}>{w}</Text>)
              : <Text style={[styles.text, { color: colors.warn }]}>{HINDRANCE[o.hindrance]}</Text>}
          </View>
          <TouchButton label="Los" testID={`passage-go-${o.pace}`} width={wide ? undefined : 64} height={wide ? 40 : 48} main disabled={o.hindrance !== undefined} onTap={() => {
            if (session.depart(goal, o.pace)) onLeave();
            else setTold(undefined);
          }} />
        </View>
      ))}</View>}
      {why === undefined && <Text style={flightStyles.small}>
        {session.docked ? "Das Schiff legt von selbst ab und" : "Das Schiff"} fliegt auch weiter, wenn du die App schließt. Nach der Zündung gibt es kein Zurück.
        Andocken kannst du am Ende selbst, sonst macht es der Bordcomputer.
      </Text>}
    </>
  );
}

/** At the bottom of the screen on the way. */
export function PassageBar({ passage: p, onCallOff }: { passage: PassageView; onCallOff: () => void }) {
  return (
    <>
      <View style={flightStyles.between}>
        <Text style={styles.name}>Nach {STATION_NAME[p.goal]}</Text>
        <Text style={styles.text} testID="passage-arrive">an {clock(new Date(p.arriveUnixS * 1000))} Uhr, in {duration(p.arriveS)}</Text>
      </View>
      <PassageLine passage={p} />
      <View style={flightStyles.between}>
        <Text style={[styles.text, styles.leg]} testID="passage-leg">{legWords(p)}</Text>
        {p.canCallOff && <TouchButton label="Abbrechen" testID="passage-call-off" height={40} onTap={onCallOff} />}
      </View>
    </>
  );
}

/** How much is over, and where the engine burns. */
export function PassageLine({ passage: p }: { passage: PassageView }) {
  // Times count from now on, and the whole follows from what is over.
  const whole = p.arriveS / Math.max(1e-6, 1 - p.done);
  const at = (s: number) => Math.max(0, Math.min(1, p.done + s / whole));
  const burn = (from: number, to: number) => <View style={[styles.burn, { left: `${100 * at(from)}%`, width: `${100 * (at(to) - at(from))}%` }]} />;
  return (
    <View style={styles.line} accessibilityLabel={`${Math.round(100 * p.done)} Prozent der Reise`} testID="passage-line">
      {burn(p.ignitionS, p.burnEndS)}
      {burn(p.brakingS, p.arriveS)}
      <View style={[styles.here, { left: `${100 * p.done}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  offer: { flexDirection: "row", alignItems: "center", gap: space.m, padding: space.s, paddingLeft: space.m, ...frame(LOOKS.glass) },
  down: { gap: space.m },
  across: { flexDirection: "row", gap: space.s },
  tall: { flex: 1, flexDirection: "column", alignItems: "stretch", gap: space.s, paddingLeft: space.s },
  high: { flexGrow: 1, gap: 1 },
  words: { flex: 1, gap: 1 },
  name: { color: colors.text, fontFamily: typeface, fontSize: 15, fontWeight: "700" },
  text: { color: colors.text, fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"] },
  leg: { flex: 1 },
  line: { height: 6, marginVertical: 5, borderRadius: 3, backgroundColor: "rgba(150, 170, 220, 0.24)" },
  burn: { position: "absolute", top: 0, bottom: 0, borderRadius: 3, backgroundColor: "rgba(255, 160, 84, 0.75)" },
  here: { position: "absolute", top: -4, width: 4, height: 14, marginLeft: -2, borderRadius: 2, backgroundColor: colors.text },
});
