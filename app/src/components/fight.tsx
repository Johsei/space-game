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
import { type Arc, FlightMenu, HudCorner, StatusDial } from "@/components/flight-hud";
import { FrameRate } from "@/components/frame-rate";
import { HelmControls } from "@/components/helm-controls";
import { HelmMenu } from "@/components/helm-menu";
import { TouchButton } from "@/components/touch-controls";
import type { CombatEvent, CombatView as Moment } from "@/core/combat";
import { leverNote, scopeSpot, useHelm } from "@/flight/use-helm";
import { pace } from "@/flight/words";
import type { LightKey } from "@/probe3d/stage";
import { colors, space } from "@/theme";
import type { Graphics } from "@/use-quality";

export interface FightProps {
  /** Give every session its own React key. */
  session: CombatSession;
  graphics: Graphics;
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

export function Fight({ session, graphics, light, shipName, visible, ready, onReady, onBack, audio, children }: FightProps) {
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
  const [fold, setFold] = useState(false);

  const onFrame = (v: Moment, events: readonly CombatEvent[]) => {
    audio.current?.update(v, events, session.running);
    const now = performance.now();
    helm.poll(now);
    const text = headline(events, v.id);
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
  const mirrored = setup.holo !== "off" && setup.holoPlace === "left";
  const arcs: Arc[] = [
    { key: "hull", name: "Hülle", value: view.hull, alert: view.hull < 0.35 ? `Hülle ${Math.round(view.hull * 100)} %` : undefined },
    { key: "tank", name: "Tank", value: view.fuel, alert: view.fuel < 0.2 ? `Tank ${Math.round(view.fuel * 100)} %` : undefined },
    { key: "crew", name: "Crew", value: 1 - view.strain, alert: view.exhausted ? "Crew: Pause" : undefined },
    { key: "guns", name: "PDC", value: 1 - view.heat, alert: view.overheated ? "PDC heiß" : undefined },
  ];
  const top = insets.top + (wide ? 8 : Math.max(150, spot && setup.holoPlace !== "bottom" ? 14 + spot.size : 0));

  return (
    <View style={styles.root}>
      {visible && (
        <CombatView key={graphics.picture} session={session} quality={graphics.quality} full={graphics.full} light={light} scope={spot} shipName={shipName}
          onFrame={onFrame} onReady={onReady} onProblem={(text, fatal) => setProblem({ text, fatal })} onLost={graphics.lost} />
      )}
      {!ready && !problem?.fatal && (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.body}>Baut die Szene …</Text>
        </View>
      )}
      <View style={[styles.top, { paddingTop: insets.top + space.s, paddingLeft: insets.left + 10, paddingRight: insets.right + 10 }]} pointerEvents="box-none">
        {ready && session.running && !menu ? (
          <HudCorner mirrored={mirrored}>
            <StatusDial speed={pace(view.speedMPerS)} notes={[`noch ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`]} arcs={arcs}
              onTap={() => setFold(!fold)} />
            <TouchButton icon="menu" label="Menü" testID="combat-menu" active={fold} onTap={() => setFold(!fold)} />
          </HudCorner>
        ) : !menu && <TouchButton icon="back" label="Zurück" testID="combat-back" onTap={onBack} />}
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
        <HelmControls setup={setup} view={view} wide={wide} width={width} height={height} bottom={insets.bottom} throttle={throttle}
          onThrottle={helm.grab} onStop={helm.stop} stopping={session.stopping} auto={session.autopilot} onInput={thumbs}>
          <TouchButton icon="decoy" label="Köder" count={view.decoysLeft} testID="combat-decoy" height={46} fight disabled={view.decoysLeft === 0}
            onHold={(d) => thumbs({ decoy: d })} />
          <TouchButton icon="gun" label="PDC feuern" testID="combat-guns" height={46} fight lit={view.aim?.ready} disabled={view.overheated}
            onHold={(d) => thumbs({ fire: d })} />
        </HelmControls>
      )}
      {fold && ready && session.running && !menu && (
        <FlightMenu arcs={arcs} setup={setup} onSetup={helm.change} onClose={() => setFold(false)} maxHeight={height - top - insets.bottom - 12}
          style={wide ? { top, width: 330, [mirrored ? "right" : "left"]: 180 + (mirrored ? insets.right : insets.left) } : { top, left: 12, right: 12 }}
          items={[
            { icon: "settings", label: "Einstellungen", testID: "helm-menu-open", onTap: () => helm.setMenu(true) },
            {
              icon: sound ? "sound" : "mute", label: sound ? "Ton an" : "Ton aus", testID: "combat-sound", active: sound, stay: true, onTap: () => {
                setSound(!sound);
                audio.current?.setOn(!sound);
              },
            },
            { icon: "door", label: "Verlassen", testID: "combat-back", onTap: onBack },
          ]} />
      )}
      {!menu && children}
      {visible && ready && setup.frameRate && <FrameRate top={insets.top + 2} right={insets.right + 6} />}
      {menu && <HelmMenu setup={setup} graphics={graphics} onChange={helm.change} onClose={() => helm.setMenu(false)} bottom={insets.bottom} />}
    </View>
  );
}

const shade = { textShadowColor: "#000", textShadowRadius: 6 };

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000", overflow: "hidden" },
  loading: { position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", gap: space.m },
  top: { position: "absolute", left: 0, right: 0, top: 0, gap: space.s, paddingHorizontal: space.m },
  banner: { alignSelf: "center", color: colors.text, fontSize: 18, fontWeight: "700", ...shade },
  bad: { color: "#ff7a6b" },
  small: { color: colors.text, fontSize: 11, ...shade },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  problem: { color: colors.warn, backgroundColor: colors.warnBackground, padding: space.s, borderRadius: 8 },
});
