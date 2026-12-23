// A fight by hand on the screen: picture, gauges, thumbs, keys and gamepad. Used by the trial
// fight (AP-15) and by the last minute of a fight over long distances (AP-18). The core decides
// everything (sim::combat).
import { type ReactNode, type RefObject, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { CombatSession } from "@/combat/session";
import type { CombatSound } from "@/combat/sound";
import { headline } from "@/combat/words";
import { CombatView } from "@/components/combat-view";
import { HelmControls } from "@/components/helm-controls";
import { HelmMenu } from "@/components/helm-menu";
import { TouchButton } from "@/components/touch-controls";
import type { CombatEvent, CombatView as Moment } from "@/core/combat";
import { scopeSpot, useHelm } from "@/flight/use-helm";
import { pace } from "@/flight/words";
import type { QualityKey } from "@/probe3d/quality";
import type { LightKey } from "@/probe3d/stage";
import { colors, space } from "@/theme";

export interface FightProps {
  /** Give every session its own React key. */
  session: CombatSession;
  quality: QualityKey;
  light: LightKey;
  shipName: string;
  /** False while the screen is hidden: the fight stands still. */
  visible: boolean;
  /** The picture is there. */
  ready: boolean;
  onReady: () => void;
  onBack: () => void;
  /** Sound may only start from a tap, so the screen makes it. */
  audio: RefObject<CombatSound | undefined>;
  /** Cards over the picture. */
  children?: ReactNode;
}

export function Fight({ session, quality, light, shipName, visible, ready, onReady, onBack, audio, children }: FightProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width > height;
  const [live, setLive] = useState<Moment>(session.view);
  const view = session.running ? live : session.view;
  const [sound, setSound] = useState(audio.current?.on ?? true);
  const [banner, setBanner] = useState<{ text: string; bad: boolean }>();
  const [problem, setProblem] = useState<{ text: string; fatal: boolean }>();
  const clock = useRef({ shown: 0, banner: 0 });
  const helm = useHelm(session, visible);
  const { setup, menu, lever, throttle, setLever, thumbs } = helm;
  const [zoom, setZoom] = useState(0);

  const onFrame = (v: Moment, events: readonly CombatEvent[]) => {
    audio.current?.update(v, events, session.running);
    const now = performance.now();
    helm.poll(now);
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
    if (session.running) setLive(v);
  };

  const spot = scopeSpot(setup, width, height, insets, zoom);

  const left = Math.max(0, Math.ceil(view.durationS - view.timeS));
  const low = view.hull < 0.35;

  return (
    <View style={styles.root}>
      {visible && (
        <CombatView session={session} quality={quality} light={light} scope={spot} shipName={shipName} onFrame={onFrame}
          onReady={onReady} onProblem={(text, fatal) => setProblem({ text, fatal })} />
      )}
      {!ready && !problem?.fatal && (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.body}>Baut die Szene …</Text>
        </View>
      )}
      <View style={[styles.top, { paddingTop: insets.top + space.s }]} pointerEvents="box-none">
        <View style={styles.row} pointerEvents="box-none">
          <TouchButton label="‹" testID="combat-back" width={42} onTap={onBack} />
          <View style={styles.gauges} pointerEvents="none">
            <Gauge name="Hülle" value={view.hull} color={low ? colors.warn : colors.good} testID="combat-hull" />
            <Gauge name={view.overheated ? "Abwehr heiß" : "Abwehr"} value={1 - view.heat} testID="combat-heat"
              color={view.overheated ? colors.warn : colors.accent} />
            <Gauge name={view.exhausted ? "Crew: Pause" : "Crew"} value={1 - view.strain} testID="combat-strain"
              color={view.exhausted ? colors.warn : colors.accent} />
            <Gauge name={view.fuel > 0 ? "Tank" : "Tank leer"} value={view.fuel} testID="helm-fuel"
              color={view.fuel < 0.2 ? colors.warn : colors.accent} />
          </View>
          <TouchButton label="⚙" testID="helm-menu-open" width={42} height={38} active={menu} onTap={() => helm.setMenu(!menu)} />
          <Text style={styles.clock} testID="combat-clock">{Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}</Text>
          <TouchButton label={sound ? "♪" : "♪̸"} testID="combat-sound" width={42} height={38} active={sound}
            onTap={() => {
              setSound(!sound);
              audio.current?.setOn(!sound);
            }} />
        </View>
        {ready && session.running && (
          <Text style={[styles.speed, setup.holo !== "off" && setup.holoPlace === "left" && { marginLeft: (spot?.size ?? 0) + 8 }]} testID="helm-speed">
            {pace(view.speedMPerS)}<Text style={styles.small}>  gegen die Umlaufbahn</Text>
          </Text>
        )}
        {problem && <Text style={styles.problem}>{problem.text}</Text>}
        {banner && session.running && (
          <Text style={[styles.banner, banner.bad && styles.bad]} testID="combat-banner">{banner.text}</Text>
        )}
        {session.autopilot && <Text style={styles.small}>Der Bordpilot fliegt. Ein Finger auf die Steuerung übernimmt.</Text>}
      </View>

      {spot && ready && session.running && !menu && (
        <View style={{ position: "absolute", left: spot.x - spot.size / 2, top: spot.y - spot.size / 2, width: spot.size, height: spot.size }} testID="scope-zoom"
          accessibilityRole="button" accessibilityLabel="Maßstab des Hologramms ändern" onPointerDown={() => setZoom(zoom + 1)} />
      )}
      {ready && session.running && !menu && (
        <HelmControls setup={setup} wide={wide} width={width} bottom={insets.bottom} throttle={throttle} onThrottle={setLever}
          g={view.engineMPerS2 / 9.80665} onInput={thumbs}>
          <TouchButton label={`Köder ${view.decoysLeft}`} testID="combat-decoy" height={lever ? 46 : 50} disabled={view.decoysLeft === 0}
            onHold={(d) => thumbs({ decoy: d })} />
        </HelmControls>
      )}
      {!menu && children}
      {menu && <HelmMenu setup={setup} onChange={helm.change} onClose={() => helm.setMenu(false)} bottom={insets.bottom} />}
    </View>
  );
}

export function Gauge({ name, value, color, testID }: { name: string; value: number; color: string; testID: string }) {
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
  speed: { color: colors.text, fontSize: 17, fontWeight: "700", fontVariant: ["tabular-nums"], ...shade },
  banner: { alignSelf: "center", color: colors.text, fontSize: 18, fontWeight: "700", ...shade },
  bad: { color: "#ff7a6b" },
  small: { color: colors.text, fontSize: 11, ...shade },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  problem: { color: colors.warn, backgroundColor: colors.warnBackground, padding: space.s, borderRadius: 8 },
});
