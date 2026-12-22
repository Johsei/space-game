// Trial fight (AP-15): hold out for two minutes against missiles and drones. The core decides
// everything (sim::combat), this screen shows gauges and passes on thumbs, keys and gamepad.
// Practice only: it has nothing to do with the game's save.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { combatKeys, combatPad, isCombatKey } from "@/combat/keys";
import { headline, verdict } from "@/combat/words";
import { type CombatInput, CombatSession, IDLE, thrustThumb } from "@/combat/session";
import { CombatSound } from "@/combat/sound";
import { CombatView } from "@/components/combat-view";
import { ThumbZone, TouchButton } from "@/components/touch-controls";
import { type CombatEvent, CombatOutcome, type CombatView as Fight } from "@/core/combat";
import { bestQuality, type QualityKey } from "@/probe3d/quality";
import type { LightKey } from "@/probe3d/stage";
import { loadSave, loadSettings, storeSettings } from "@/save";
import { colors, space } from "@/theme";

const LIGHTS: [LightKey, string][] = [["day", "Tag"], ["dawn", "Morgen"], ["night", "Nacht"]];

/** How the hologram map is shown. */
const SCOPES: ["off" | "small" | "large", string][] = [["off", "Aus"], ["small", "Klein"], ["large", "Groß"]];

/** Any number will do as a seed; the core turns it into the course of the attack. */
const newSeed = () => Math.floor(Math.random() * 2 ** 31);

export default function CombatScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width > height;
  const [shipName] = useState(() => loadSave()?.setup.shipName ?? "Lichtbote");
  const [session, setSession] = useState(() => new CombatSession(newSeed()));
  const [quality] = useState<QualityKey>(
    () => loadSettings().graphics ?? bestQuality(typeof navigator !== "undefined" && "gpu" in navigator));
  const [light, setLight] = useState<LightKey>("day");
  const [view, setView] = useState<Fight>(session.view);
  const [ready, setReady] = useState(false);
  const [scope, setScope] = useState(() => loadSettings().scope ?? "small");
  const [round, setRound] = useState(0);
  const [sound, setSound] = useState(true);
  const [banner, setBanner] = useState<{ text: string; bad: boolean }>();
  const [problem, setProblem] = useState<{ text: string; fatal: boolean }>();
  const [, redraw] = useState(0);
  const touch = useRef<CombatInput>(IDLE);
  const audio = useRef<CombatSound>(undefined);
  const clock = useRef({ shown: 0, banner: 0 });

  // Tabs stay mounted when left. Without the picture the fight stands still.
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
    session.onChange = () => {
      setView(session.view);
      redraw((n) => n + 1);
    };
  }, [session]);

  useEffect(() => {
    if (!visible || typeof window === "undefined") return;
    const held = new Set<string>();
    const send = () => session.setInput("keys", combatKeys(held));
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || !isCombatKey(e.code) || e.target instanceof HTMLButtonElement) return;
      e.preventDefault();
      if (e.repeat) return;
      held.add(e.code);
      send();
    };
    const up = (e: KeyboardEvent) => {
      if (held.delete(e.code)) send();
    };
    const clear = () => {
      held.clear();
      send();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      clear();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, [visible, session]);

  const thumbs = (part: Partial<CombatInput>) => {
    touch.current = { ...touch.current, ...part };
    session.setInput("touch", touch.current);
  };

  const onFrame = (v: Fight, events: readonly CombatEvent[]) => {
    const pad = navigator.getGamepads?.().find((p) => p?.mapping === "standard");
    if (pad) session.setInput("gamepad", combatPad(pad));
    audio.current?.update(v, events, session.running);
    const now = performance.now();
    const text = headline(events);
    if (text) {
      setBanner(text);
      clock.current.banner = now + 1500;
    } else if (clock.current.banner && now > clock.current.banner) {
      setBanner(undefined);
      clock.current.banner = 0;
    }
    if (now - clock.current.shown < 90) return;
    clock.current.shown = now;
    if (session.running) setView(v);
  };

  const begin = (autopilot: boolean) => {
    let s = session;
    if (s.view.timeS > 0) {
      s = new CombatSession(newSeed());
      s.onChange = () => redraw((n) => n + 1);
      setSession(s);
      setReady(false);
      setRound((n) => n + 1);
    }
    touch.current = IDLE;
    // Sound may only start from a tap.
    try {
      audio.current ??= new CombatSound();
      audio.current.setOn(sound);
    } catch {
      // No sound here; the fight works without.
    }
    setBanner(undefined);
    s.start(autopilot);
  };

  // Low in the middle, between the thumbs, where the eye finds it without searching.
  const size = scope === "large" ? Math.min(260, width * 0.56, height * 0.46) : Math.min(180, width * 0.4, height * 0.36);
  const spot = scope === "off" ? undefined : { size, x: width / 2, y: height - insets.bottom - (wide ? 12 : 64) - size / 2 };

  const over = view.outcome !== CombatOutcome.Fighting && !session.running;
  const left = Math.max(0, Math.ceil(session.scene.durationS - view.timeS));
  const low = view.hull < 0.35;

  return (
    <View style={styles.root}>
      {visible && (
        <CombatView key={round} session={session} quality={quality} light={light} scope={spot} shipName={shipName} onFrame={onFrame}
          onReady={() => setReady(true)} onProblem={(text, fatal) => setProblem({ text, fatal })} />
      )}
      {!ready && !problem?.fatal && (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.body}>Baut die Szene …</Text>
        </View>
      )}
      <View style={[styles.top, { paddingTop: insets.top + space.s }]} pointerEvents="box-none">
        <View style={styles.row} pointerEvents="box-none">
          <TouchButton label="‹" testID="combat-back" width={42} onTap={() => router.navigate("/schiff")} />
          <View style={styles.gauges} pointerEvents="none">
            <Gauge name="Hülle" value={view.hull} color={low ? colors.warn : colors.good} testID="combat-hull" />
            <Gauge name={view.overheated ? "Abwehr heiß" : "Abwehr"} value={1 - view.heat} testID="combat-heat"
              color={view.overheated ? colors.warn : colors.accent} />
            <Gauge name={view.exhausted ? "Crew: Pause" : "Crew"} value={1 - view.strain} testID="combat-strain"
              color={view.exhausted ? colors.warn : colors.accent} />
          </View>
          <Text style={styles.clock} testID="combat-clock">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</Text>
          <TouchButton label={sound ? "♪" : "♪̸"} testID="combat-sound" width={42} height={38} active={sound}
            onTap={() => {
              setSound(!sound);
              audio.current?.setOn(!sound);
            }} />
        </View>
        {problem && <Text style={styles.problem}>{problem.text}</Text>}
        {banner && session.running && (
          <Text style={[styles.banner, banner.bad && styles.bad]} testID="combat-banner">{banner.text}</Text>
        )}
        {session.autopilot && <Text style={styles.small}>Der Bordpilot fliegt. Ein Finger auf die Steuerung übernimmt.</Text>}
      </View>

      {ready && session.running && (
        <View style={[styles.controls, { paddingBottom: insets.bottom, height: wide ? "78%" : "52%" }]} pointerEvents="box-none">
          <View style={styles.zone}>
            <ThumbZone label="Schub und Ausweichen" testID="combat-thrust"
              words={{ up: "Vollschub", down: "Bremsen", side: "‹  ausweichen  ›" }}
              onMove={(x, y) => thumbs(thrustThumb(x, y))} />
          </View>
          <View style={styles.zone}>
            <ThumbZone label="Lenken" testID="combat-steer" words={{ up: "Lenken" }} onMove={(x, y) => thumbs({ yaw: x, pitch: y })} />
          </View>
          <View style={[styles.buttons, { bottom: insets.bottom + (wide ? 24 : 176) }]} pointerEvents="box-none">
            <TouchButton label="Drift" testID="combat-drift" height={52} onHold={(d) => thumbs({ drift: d })} />
            <TouchButton label={`Köder ${view.decoysLeft}`} testID="combat-decoy" height={52} disabled={view.decoysLeft === 0}
              onHold={(d) => thumbs({ decoy: d })} />
          </View>
        </View>
      )}

      {ready && !session.running && (
        <View style={[styles.cardBox, { paddingBottom: insets.bottom + space.l }]} pointerEvents="box-none">
          <View style={styles.card} testID="combat-card">
            {over ? (
              <>
                <Text style={styles.title}>{view.outcome === CombatOutcome.Survived ? "Durchgehalten" : "Schiff verloren"}</Text>
                <Text style={styles.body} testID="combat-result">{verdict(view)}</Text>
              </>
            ) : (
              <>
                <Text style={styles.title}>Gefechtsprobe</Text>
                <Text style={styles.body}>
                  Zwei Minuten durchhalten. Rechts lenken, das Schiff fliegt der Nase nach. Links ausweichen und Schub geben.
                </Text>
                <Text style={styles.body}>
                  Lenkwaffen kommen quer kaum hinterher: Flieg im letzten Moment quer zu ihnen, mit Vollschub. Die Abwehrkanone
                  schießt von selbst, nur nicht nach hinten. Das Buggeschütz feuert, sobald der Kreis auf dem Ziel liegt.
                </Text>
                <View style={styles.row}>
                  {LIGHTS.map(([k, name]) => (
                    <TouchButton key={k} label={name} testID={`light-${k}`} height={38} active={light === k} onTap={() => setLight(k)} />
                  ))}
                </View>
                <View style={styles.row}>
                  <Text style={styles.body}>Holo</Text>
                  {SCOPES.map(([k, name]) => (
                    <TouchButton key={k} label={name} testID={`scope-${k}`} height={38} active={scope === k} onTap={() => {
                      setScope(k);
                      storeSettings({ ...loadSettings(), scope: k });
                    }} />
                  ))}
                </View>
              </>
            )}
            <View style={styles.row}>
              <TouchButton label={over ? "Noch einmal" : "Los"} testID="combat-start" height={48} active onTap={() => begin(false)} />
              <TouchButton label="Vorführen" testID="combat-demo" height={48} onTap={() => begin(true)} />
            </View>
            {width > 900 && (
              <Text style={styles.small}>
                Tastatur: Pfeile lenken, W Vollschub, S bremsen, A/D/R/F ausweichen, Leertaste Köder, Umschalt Drift, E feuern.
                Ein Gamepad geht auch.
              </Text>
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
  root: { flex: 1, backgroundColor: "#000", overflow: "hidden" },
  loading: { position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", gap: space.m },
  top: { position: "absolute", left: 0, right: 0, top: 0, gap: space.s, paddingHorizontal: space.m },
  row: { flexDirection: "row", alignItems: "center", gap: space.s },
  gauges: { flex: 1, flexDirection: "row", gap: space.s },
  gauge: { flex: 1, maxWidth: 150, gap: 3 },
  bar: { height: 7, borderRadius: 4, backgroundColor: "rgba(20, 28, 52, 0.8)", overflow: "hidden" },
  fill: { height: 7, borderRadius: 4 },
  clock: { color: colors.text, fontSize: 19, fontWeight: "700", fontVariant: ["tabular-nums"], ...shade },
  banner: { alignSelf: "center", color: colors.text, fontSize: 18, fontWeight: "700", ...shade },
  bad: { color: "#ff7a6b" },
  small: { color: colors.text, fontSize: 11, ...shade },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  problem: { color: colors.warn, backgroundColor: colors.warnBackground, padding: space.s, borderRadius: 8 },
  controls: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row" },
  zone: { flex: 1 },
  buttons: { position: "absolute", left: 0, right: 0, flexDirection: "row", justifyContent: "space-between", paddingHorizontal: space.m },
  cardBox: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center", paddingHorizontal: space.m },
  card: {
    width: "100%", maxWidth: 460, gap: space.m, padding: space.l, borderRadius: 16,
    backgroundColor: "rgba(12, 18, 38, 0.86)", borderWidth: 1, borderColor: colors.cardBorder,
  },
  title: { color: colors.text, fontSize: 19, fontWeight: "700" },
});
