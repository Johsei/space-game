// The fight over long distances (AP-18): orders instead of a stick. Bring the freighter to the
// guard ship past two raiders. When missiles come through, the last seconds are flown by hand or
// by the ship's computer. The core decides everything (sim::tactics, sim::combat). Practice only:
// it has nothing to do with the game's save.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CombatSession } from "@/combat/session";
import { CombatSound } from "@/combat/sound";
import { verdict } from "@/combat/words";
import { Fight } from "@/components/fight";
import { frame, LOOKS } from "@/components/frame";
import { TacticsMap } from "@/components/tactics-view";
import { TouchButton } from "@/components/touch-controls";
import { TacticsKind, TacticsOutcome, TacticsPower } from "@/core/tactics";
import { distance } from "@/format";
import type { TacticsRenderer } from "@/probe3d/tactics";
import { loadSave } from "@/save";
import { type Pace, TacticsSession } from "@/tactics/session";
import { ADVICE, clock, KIND, LINES, result, secrecy } from "@/tactics/words";
import { colors, space, typeface } from "@/theme";
import { useQuality } from "@/use-quality";

const POWERS: [TacticsPower, string, string][] = [
  [TacticsPower.Off, "Dunkel", "off"], [TacticsPower.Cruise, "Reise", "cruise"], [TacticsPower.Full, "Voll", "full"],
];
const TIMES: [Pace, string, string][] = [[0, "❚❚", "pause"], [20, "▸", "slow"], [60, "▸▸", "medium"], [180, "▸▸▸", "fast"]];
const TONES = { good: colors.good, warn: colors.warn, bad: "#ff7a6b" };

const newSeed = () => Math.floor(Math.random() * 2 ** 31);

export default function TacticsScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width > height;
  const [shipName] = useState(() => loadSave()?.setup.shipName ?? "Lichtbote");
  const graphics = useQuality(true);
  const [session, setSession] = useState(() => new TacticsSession(newSeed()));
  const [round, setRound] = useState(0);
  const [begun, setBegun] = useState(false);
  const [ready, setReady] = useState(false);
  const [moved, setMoved] = useState(false);
  const [chosen, setChosen] = useState<number>();
  const [problem, setProblem] = useState<{ text: string; fatal: boolean }>();
  /** The last seconds by hand. */
  const [fight, setFight] = useState<CombatSession>();
  const [, redraw] = useState(0);
  const map = useRef<TacticsRenderer>(undefined);
  const audio = useRef<CombatSound>(undefined);
  const shown = useRef(0);

  // Tabs stay mounted when left. Without the picture time stands still.
  const [visible, setVisible] = useState(true);
  useFocusEffect(useCallback(() => {
    setVisible(true);
    return () => {
      setVisible(false);
      setReady(false);
      audio.current?.dispose();
      audio.current = undefined;
    };
  }, []));
  useEffect(() => {
    session.onChange = () => redraw((n) => n + 1);
  }, [session]);

  const { view } = session;
  const back = () => router.navigate("/");

  const again = () => {
    setSession(new TacticsSession(newSeed()));
    setRound((n) => n + 1);
    setReady(false);
    setMoved(false);
    setChosen(undefined);
  };
  const start = (computer: boolean) => {
    setBegun(true);
    session.setComputer(computer);
    if (!computer) session.order({ power: TacticsPower.Cruise });
    session.setPace(60);
  };
  const byHand = () => {
    const close = session.closeFight();
    if (!close) return;
    // Sound may only start from a tap.
    try {
      audio.current ??= new CombatSound();
    } catch {
      // No sound here; the fight works without.
    }
    const s = new CombatSession(close);
    s.onChange = () => redraw((n) => n + 1);
    setReady(false);
    setFight(s);
  };

  if (fight) {
    const over = !fight.running && fight.view.timeS > 0;
    return (
      <Fight session={fight} graphics={graphics} light="day" shipName={shipName}
        visible={visible} ready={ready} onBack={back} audio={audio} onReady={() => {
          setReady(true);
          if (fight.view.timeS === 0) fight.start(false);
        }}>
        {over && (
          <View style={[styles.cardBox, { paddingBottom: insets.bottom + space.l }]} pointerEvents="box-none">
            <View style={styles.card} testID="tactics-close-result">
              <Text style={styles.title}>{fight.view.hull > 0 ? "Überstanden" : "Schiff verloren"}</Text>
              <Text style={styles.body}>{verdict(fight.view)}</Text>
              <TouchButton label="Zurück zum Lagebild" testID="tactics-resolve" height={48} main onTap={() => {
                session.resolve(fight.view.hull);
                setReady(false);
                setFight(undefined);
              }} />
            </View>
          </View>
        )}
      </Fight>
    );
  }

  const hidden = secrecy(view);
  const { orders } = view;
  const contact = view.contacts.find((c) => c.id === chosen);
  const target = contact?.kind === TacticsKind.Hostile ? contact.id : session.target();
  const last = session.log[0];
  const news = last && view.timeS - last.timeS < 240 ? LINES[last.what] : undefined;
  const advice = session.stopped !== undefined && session.pace === 0 ? ADVICE[session.stopped] : undefined;
  const running = session.running && begun;
  const panel = wide ? Math.min(330, width * 0.42) : 214 + insets.bottom;
  const margins = {
    top: insets.top + (wide ? 92 : 112), right: wide ? panel : 0,
    bottom: wide ? insets.bottom + 34 : !running ? 300 : panel + (advice ? 124 : contact ? 84 : 0),
  };
  const end = result(view);

  return (
    <View style={styles.root}>
      {visible && (
        <TacticsMap key={`${round} ${graphics.picture}`} session={session} quality={graphics.quality} full={graphics.full} margins={margins} onMoved={setMoved}
          onLost={graphics.lost}
          onFrame={() => {
            const now = performance.now();
            if (now - shown.current < 200) return;
            shown.current = now;
            if (session.pace > 0) redraw((n) => n + 1);
          }}
          onTap={({ contact: id, x, y }) => {
            if (!begun || !session.running) return;
            setChosen(id);
            if (id === undefined && chosen === undefined) {
              session.order({ headingRad: Math.atan2(y - view.position.y, x - view.position.x) });
            }
          }}
          onReady={(r) => {
            map.current = r;
            setReady(true);
          }} onProblem={(text, fatal) => setProblem({ text, fatal })} />
      )}
      {!ready && !problem?.fatal && (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.body}>Lagebild baut sich auf …</Text>
        </View>
      )}

      <View style={[styles.top, { paddingTop: insets.top + space.s, right: wide ? panel : 0 }]} pointerEvents="box-none">
        <View style={styles.row} pointerEvents="box-none">
          <TouchButton icon="back" label="Zurück" testID="tactics-back" onTap={back} />
          <View style={styles.gauges} pointerEvents="none">
            <Gauge name="Hülle" value={view.hull} color={view.hull < 0.35 ? colors.warn : colors.good} testID="tactics-hull" />
            <Gauge name="Tank" value={view.fuel} color={view.fuel < 0.2 ? colors.warn : colors.accent} testID="tactics-fuel" />
            <Gauge name={view.exhausted ? "Crew: Pause" : "Crew"} value={1 - view.strain} testID="tactics-strain"
              color={view.exhausted ? colors.warn : colors.accent} />
          </View>
          <View pointerEvents="none">
            <Text style={styles.small}>Wache geht in</Text>
            <Text style={[styles.clock, view.leftS < 1200 && { color: colors.warn }]} testID="tactics-left">{clock(view.leftS)}</Text>
          </View>
        </View>
        {begun && (
          <View style={styles.status} pointerEvents="none">
            <View style={styles.standing}>
              <View style={[styles.dot, { backgroundColor: TONES[hidden.tone] }]} />
              <Text style={[styles.secrecy, { color: TONES[hidden.tone] }]} testID="tactics-secrecy">{hidden.text}</Text>
            </View>
            {news && <Text style={[styles.small, news[1] && { color: TONES.bad }]} testID="tactics-news">{news[0]}</Text>}
          </View>
        )}
        {problem && <Text style={styles.problem}>{problem.text}</Text>}
        {moved && ready && (
          <View style={{ alignSelf: "flex-end" }}>
            <TouchButton label="Alles zeigen" testID="tactics-fit" height={34} onTap={() => map.current?.fitAll()} />
          </View>
        )}
      </View>

      {running && ready && (
        <View style={[styles.panel, wide
          ? { right: 0, top: 0, bottom: 0, width: panel, justifyContent: "flex-end", paddingBottom: insets.bottom + space.m, paddingRight: insets.right + space.m }
          : { left: 0, right: 0, bottom: 0, paddingBottom: insets.bottom + space.s }]} pointerEvents="box-none">
          {advice && (
            <View style={styles.advice} testID="tactics-advice">
              <Text style={styles.adviceTitle}>{LINES[session.stopped!][0]}</Text>
              <Text style={styles.body}>{advice}</Text>
            </View>
          )}
          {contact && !advice && (
            <View style={styles.advice} testID="tactics-contact">
              <Text style={styles.adviceTitle}>
                {KIND[contact.kind]} {contact.id} · {distance(Math.hypot(
                  contact.track.position.x - view.position.x, contact.track.position.y - view.position.y))} entfernt
              </Text>
              <Text style={styles.body}>
                {contact.kind === TacticsKind.Unknown ? "Radar verrät, wer das ist. Es verrät aber auch dich."
                  : contact.kind === TacticsKind.Hostile ? `Ort auf ${distance(contact.track.sigmaM)} genau bekannt.`
                    : contact.kind === TacticsKind.Harmless ? "Harmlos." : "Kein Gegner mehr."}
              </Text>
            </View>
          )}
          <View style={styles.wrap}>
            {POWERS.map(([p, name, id]) => (
              <TouchButton key={id} label={name} testID={`tactics-${id}`} height={44} active={orders.power === p}
                disabled={p === TacticsPower.Full && view.exhausted} onTap={() => session.order({ power: p })} />
            ))}
            <TouchButton label="Zum Ziel" testID="tactics-goal" height={44} active={orders.headingRad === undefined}
              onTap={() => session.order({ headingRad: undefined })} />
          </View>
          <View style={styles.wrap}>
            <TouchButton label="Haken" testID="tactics-weave" height={44} active={orders.weave}
              onTap={() => session.order({ weave: !orders.weave })} />
            <TouchButton label="Radar" testID="tactics-radar" height={44} active={orders.radar}
              onTap={() => session.order({ radar: !orders.radar })} />
            <TouchButton icon="decoy" both label="Köder" count={view.decoysLeft} testID="tactics-decoy" height={44} disabled={view.decoysLeft === 0}
              onTap={() => session.decoy()} />
            <TouchButton icon="missile" both label="Feuer" count={view.missilesLeft} testID="tactics-fire" height={44}
              disabled={view.missilesLeft === 0 || target === undefined} onTap={() => target !== undefined && session.fire(target)} />
          </View>
          <View style={styles.wrap}>
            {TIMES.map(([p, name, id]) => (
              <TouchButton key={id} label={name} testID={`tactics-${id}`} height={44} active={session.pace === p}
                lit={p === 60 && session.pace === 0} onTap={() => session.setPace(p)} />
            ))}
            <TouchButton label="Computer" testID="tactics-computer" height={44} active={session.computer}
              onTap={() => session.setComputer(!session.computer)} />
          </View>
        </View>
      )}

      {ready && !running && (
        <View style={[styles.cardBox, { paddingBottom: insets.bottom + space.l }]} pointerEvents="box-none">
          <View style={styles.card} testID="tactics-card">
            {view.outcome === TacticsOutcome.Close ? (
              <>
                <Text style={styles.title}>
                  {view.close === 1 ? "Eine Lenkwaffe ist durch" : `${view.close} Lenkwaffen sind durch`}
                </Text>
                <Text style={styles.body}>
                  Jetzt zählen Sekunden. Flieg selbst und weiche aus, oder überlass es dem Bordcomputer. Er ist ordentlich,
                  aber nicht der Beste.
                </Text>
                <View style={styles.row}>
                  <TouchButton label="Von Hand" testID="tactics-by-hand" height={48} main onTap={byHand} />
                  <TouchButton label="Bordcomputer" testID="tactics-by-computer" height={48} onTap={() => {
                    session.resolveByComputer();
                    if (session.running) session.setPace(20);
                  }} />
                </View>
              </>
            ) : !session.running ? (
              <>
                <Text style={styles.title}>{end.title}</Text>
                <Text style={styles.body} testID="tactics-result">{end.text}</Text>
                <TouchButton label="Neue Lage" testID="tactics-again" height={48} main onTap={again} />
              </>
            ) : (
              <>
                <Text style={styles.title}>Lagebild</Text>
                <Text style={styles.body}>
                  Bring dein Schiff zum Wachschiff, 50.000 km weit. Zwei Angreifer lauern irgendwo zwischen den Frachtern.
                </Text>
                <Text style={styles.body}>
                  Wer brennt oder das Radar anhat, wird gesehen. Wer dunkel gleitet, verschwindet. Lenkwaffen fliegen dorthin,
                  wo der Gegner dich vermutet: Der gelbe Kreis zeigt es dir. Tippe auf die Karte, um den Kurs zu ändern.
                </Text>
                <View style={styles.row}>
                  <TouchButton label="Los" testID="tactics-start" height={48} main onTap={() => start(false)} />
                  <TouchButton label="Vorführen" testID="tactics-demo" height={48} onTap={() => start(true)} />
                </View>
              </>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

function Gauge({ name, value, color, testID }: { name: string; value: number; color: string; testID: string }) {
  return (
    <View style={styles.gauge} testID={testID} accessibilityLabel={`${name}: ${Math.round(value * 100)} Prozent`}>
      <Text style={styles.small} numberOfLines={1}>{name}</Text>
      <View style={styles.bar}>
        <View style={[styles.fill, { width: `${Math.round(value * 100)}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

const shade = { textShadowColor: "#000", textShadowRadius: 6 };

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#01040b", overflow: "hidden" },
  loading: { position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", gap: space.m },
  top: { position: "absolute", left: 0, top: 0, gap: space.s, paddingHorizontal: space.m },
  row: { flexDirection: "row", alignItems: "center", gap: space.s },
  gauges: { flex: 1, flexDirection: "row", gap: space.s },
  gauge: { flex: 1, maxWidth: 150, gap: 3 },
  bar: { height: 7, borderRadius: 4, backgroundColor: "rgba(20, 28, 52, 0.8)", overflow: "hidden" },
  fill: { height: 7, borderRadius: 4 },
  clock: { color: colors.text, fontSize: 19, fontWeight: "700", fontVariant: ["tabular-nums"], ...shade },
  status: { gap: 2, paddingLeft: space.xs },
  standing: { flexDirection: "row", alignItems: "center", gap: 6 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  secrecy: { fontSize: 15, fontWeight: "700", ...shade },
  small: { color: colors.text, fontSize: 12, ...shade },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  problem: { color: colors.warn, backgroundColor: colors.warnBackground, padding: space.s, borderRadius: 8 },
  panel: { position: "absolute", gap: space.s, paddingHorizontal: space.m },
  wrap: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6 },
  advice: {
    alignSelf: "center", width: "100%", maxWidth: 460, padding: space.m, gap: space.xs, ...frame(LOOKS.plate),
  },
  adviceTitle: { color: colors.text, fontSize: 15, fontWeight: "700" },
  cardBox: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center", paddingHorizontal: space.m },
  card: {
    width: "100%", maxWidth: 460, gap: space.m, padding: space.l, ...frame({ ...LOOKS.plate, fill: "rgba(9, 14, 30, 0.86)" }),
  },
  title: { color: colors.text, fontFamily: typeface, fontSize: 18, fontWeight: "700" },
});
