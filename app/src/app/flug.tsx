// Flight mode (AP-11): undock from Hochwacht, cross to the Kontor and dock, by hand. The core
// flies (sim::pilot), this screen shows its instruments and passes on thumbs, keys and gamepad.
// A practice flight: it has nothing to do with the game's save and costs nothing.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FlightView } from "@/components/flight-view";
import { ThumbPad, TouchButton } from "@/components/touch-controls";
import { FlightAdvice, type FlightInstruments, flightInstruments, FlightPointing, FlightStation, FlightStatus } from "@/core/pilot";
import { hint, metres, pace, STATION_NAME } from "@/flight/hints";
import { type Action, isAxisKey, keyAction, keyInput, padActions, padInput } from "@/flight/keys";
import { FlightSession, type Input, NO_INPUT } from "@/flight/session";
import { duration } from "@/format";
import type { CameraKey, FlightRenderer } from "@/probe3d/flight";
import { bestQuality, type QualityKey } from "@/probe3d/quality";
import type { LightKey, StageInfo } from "@/probe3d/stage";
import { loadSave, loadSettings, storeSettings } from "@/save";
import { colors, space } from "@/theme";

const LIGHTS: [LightKey, string][] = [["day", "Tag"], ["dawn", "Morgen"], ["night", "Nacht"]];
const QUALITIES: [QualityKey, string][] = [["low", "Niedrig"], ["medium", "Mittel"], ["high", "Hoch"]];
const POINTINGS: [FlightPointing, string, Action & ("target" | "brake" | "dock")][] = [
  [FlightPointing.Target, "Ziel", "target"],
  [FlightPointing.Brake, "Bremsen", "brake"],
  [FlightPointing.Dock, "Andocken", "dock"],
];
/** How the hologram map is shown. */
const SCOPES: ["off" | "small" | "large", string][] = [["off", "Aus"], ["small", "Klein"], ["large", "Groß"]];
/** Closer than this the nose camera helps more than the view from behind. */
const NOSE_CAMERA_M = 200;

export default function FlightScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width > height;
  const [shipName] = useState(() => loadSave()?.setup.shipName ?? "Lichtbote");
  const [session, setSession] = useState(() => new FlightSession());
  const [quality, setQuality] = useState<QualityKey>(
    () => loadSettings().graphics ?? bestQuality(typeof navigator !== "undefined" && "gpu" in navigator));
  const [light, setLight] = useState<LightKey>("day");
  const [camera, setCamera] = useState<CameraKey>("chase");
  const [read, setRead] = useState<FlightInstruments>(() => flightInstruments(session.state));
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<{ text: string; fatal: boolean }>();
  const [info, setInfo] = useState<StageInfo>();
  const [scope, setScope] = useState(() => loadSettings().scope ?? "small");
  const [looking, setLooking] = useState(false);
  const view = useRef<FlightRenderer>(undefined);
  const [, redraw] = useState(0);
  const touch = useRef<Input>(NO_INPUT);

  // Tabs stay mounted when left. Without the picture the flight stands still.
  const [visible, setVisible] = useState(true);
  useFocusEffect(useCallback(() => {
    setVisible(true);
    return () => {
      setVisible(false);
      setReady(false);
    };
  }, []));

  useEffect(() => {
    session.onChange = () => {
      // Back at a station or wrecked: look at the ship from outside again.
      if (session.state.status !== FlightStatus.Free) setCamera("chase");
      setRead(flightInstruments(session.state));
      redraw((n) => n + 1);
    };
    const timer = setInterval(() => setRead(flightInstruments(session.state)), 120);
    return () => clearInterval(timer);
  }, [session]);

  const point = (p: FlightPointing) => {
    session.setPointing(session.pointing === p ? FlightPointing.Free : p);
    setCamera(session.pointing === FlightPointing.Dock && flightInstruments(session.state).distanceM < NOSE_CAMERA_M
      ? "nose" : "chase");
  };
  const act = (a: Action) => {
    const free = session.state.status === FlightStatus.Free;
    if (a === "camera") setCamera((c) => (c === "nose" ? "chase" : "nose"));
    else if (a === "undock") session.undock();
    else if (a === "autopilot") session.setAutopilot(!session.autopilot);
    else if (a === "assist") session.setAssist(!session.assist);
    else if (free) point(POINTINGS.find(([, , key]) => key === a)![0]);
  };
  const acting = useRef(act);
  acting.current = act;

  useEffect(() => {
    if (!visible || typeof window === "undefined") return;
    const held = new Set<string>();
    const send = () => session.setInput("keys", keyInput(held));
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (isAxisKey(e.code)) {
        e.preventDefault();
        if (e.repeat) return;
        held.add(e.code);
        send();
        return;
      }
      const action = keyAction(e.code);
      // Enter on a focused button presses that button.
      if (!action || e.repeat || (e.code === "Enter" && e.target instanceof HTMLButtonElement)) return;
      acting.current(action);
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

  const padHeld = useRef<Set<number>>(new Set());
  const askGamepad = () => {
    const pad = navigator.getGamepads?.().find((p) => p?.mapping === "standard");
    if (!pad) return;
    session.setInput("gamepad", padInput(pad));
    const { actions, held } = padActions(pad, padHeld.current);
    padHeld.current = held;
    for (const a of actions) acting.current(a);
  };

  const thumbs = (part: Partial<Input>) => {
    touch.current = { ...touch.current, ...part };
    session.setInput("touch", touch.current);
  };
  const again = () => {
    touch.current = NO_INPUT;
    setCamera("chase");
    setReady(false);
    setSession(new FlightSession());
  };

  const { status, target } = session.state;
  const free = status === FlightStatus.Free;
  const tip = hint(read, session.pointing, session.assist, target);
  const docking = free && (read.advice === FlightAdvice.Dock || read.advice === FlightAdvice.SlowDown);
  const lit = session.autopilot ? undefined : tip.light;
  const pad = Math.round(Math.min(148, Math.max(112, Math.min(width, height) * 0.33)));
  const side = Math.round(Math.min(72, width - 2 * pad - 2 * space.m - 2 * space.s));

  const chooseScope = (s: typeof scope) => {
    setScope(s);
    storeSettings({ ...loadSettings(), scope: s });
  };
  // Upright above the right thumb, across under the buttons at the top right.
  const small = Math.min(172, Math.max(118, Math.min(width * 0.4, height * 0.31)));
  const scopeSize = scope === "large" ? Math.min(width * 0.76, height * 0.46, 420) : small;
  const spot = scope === "off" ? undefined : {
    size: scopeSize,
    x: wide ? width - insets.right - space.m - scopeSize / 2 : width - 10 - scopeSize / 2,
    y: wide ? insets.top + 54 + scopeSize / 2 : height - insets.bottom - pad - 110 - (width < 380 ? 50 : 0) - 3 * space.m - scopeSize / 2,
  };

  const pointings = (
    <View style={styles.wrap} pointerEvents="box-none">
      {POINTINGS.map(([p, name, key]) => (
        <TouchButton key={key} label={name} testID={`flight-${key}`} active={session.pointing === p && !session.autopilot}
          lit={lit === key} onTap={() => act(key)} />
      ))}
      <TouchButton label="Flughilfe" testID="flight-assist" active={session.assist} lit={lit === "assist"}
        onTap={() => act("assist")} />
    </View>
  );

  return (
    <View style={styles.root}>
      {visible && (
        <FlightView key={`${quality}-${sessionKey(session)}`} session={session} quality={quality} light={light} camera={camera} scope={spot}
          shipName={shipName} targetLabel={`${STATION_NAME[target]} ${metres(read.distanceM)}`}
          onFrame={askGamepad} onLook={setLooking}
          onReady={(r) => {
            view.current = r;
            setReady(true);
          }} onInfo={setInfo}
          onProblem={(text, fatal) => setProblem({ text, fatal })} />
      )}
      {!ready && !problem?.fatal && (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.small}>Schiff und Stationen werden gebaut …</Text>
        </View>
      )}

      <View style={[styles.top, { paddingTop: insets.top + space.s, paddingLeft: insets.left + space.m, paddingRight: insets.right + space.m }]}
        pointerEvents="box-none">
        <View style={styles.row} pointerEvents="box-none">
          <TouchButton label="‹" testID="flight-back" height={38} onTap={() => router.navigate("/schiff")} />
          <View style={styles.numbers} pointerEvents="none">
            {free && (
              <>
                <Number name="Abstand" value={metres(read.distanceM)} testID="flight-distance" />
                <Number name={read.closingMPerS >= 0 ? "nähert sich" : "entfernt sich"} testID="flight-closing"
                  value={pace(Math.abs(read.closingMPerS))} warn={read.advice === FlightAdvice.SlowDown} />
              </>
            )}
          </View>
          {ready && status !== FlightStatus.Wrecked && (
            <TouchButton label="Autopilot" testID="flight-autopilot" height={38} active={session.autopilot}
              onTap={() => act("autopilot")} />
          )}
          <TouchButton label={camera === "nose" ? "Außen" : "Bug"} testID="flight-camera" height={38} onTap={() => act("camera")} />
        </View>
        {looking && ready && (
          <View style={styles.recentre} pointerEvents="box-none">
            <TouchButton label="Blick zurücksetzen" testID="flight-look-reset" height={34} onTap={() => view.current?.resetLook()} />
          </View>
        )}
        {free && (
          <View style={styles.hint} pointerEvents="none">
            <Text style={styles.body} testID="flight-hint">
              {session.autopilot ? "Der Autopilot fliegt. Sobald du steuerst, übernimmst du." : tip.text}
            </Text>
          </View>
        )}
        {docking && !session.autopilot && <Gauge read={read} />}
        {problem && (
          <Text style={styles.problem} testID="flight-problem">
            {problem.text}{problem.fatal && " Wähle beim nächsten Versuch eine niedrigere Grafikstufe."}
          </Text>
        )}
        {problem?.fatal && (
          <TouchButton label="Mit niedriger Grafik neu starten" testID="flight-restart" onTap={() => {
            setProblem(undefined);
            setQuality("low");
            again();
          }} />
        )}
      </View>

      {free && ready && spot && (
        <Pressable testID="flight-scope" accessibilityRole="button" accessibilityLabel="Hologramm größer oder kleiner"
          onPress={() => chooseScope(scope === "large" ? "small" : "large")}
          style={{ position: "absolute", left: spot.x - spot.size / 2, top: spot.y - spot.size / 2, width: spot.size, height: spot.size }} />
      )}
      {free && ready && (
        <View style={[styles.controls, {
          paddingBottom: insets.bottom + space.m, paddingLeft: insets.left + space.m, paddingRight: insets.right + space.m,
        }]} pointerEvents="box-none">
          {!wide && pointings}
          <View style={styles.pads} pointerEvents="box-none">
            <View style={styles.cluster} pointerEvents="box-none">
              <ThumbPad size={pad} label="Schieben" testID="flight-slide" lit={lit === "slide"}
                onMove={(x, y) => thumbs({ right: x, up: y })} />
              <View style={styles.stack}>
                <TouchButton label="Vor" testID="flight-forward" width={side} height={54} lit={lit === "forward"}
                  onHold={(d) => thumbs({ forward: d ? 1 : 0 })} />
                <TouchButton label="Zurück" testID="flight-reverse" width={side} height={54} lit={lit === "back"}
                  onHold={(d) => thumbs({ forward: d ? -1 : 0 })} />
              </View>
            </View>
            {wide && <View style={styles.middle} pointerEvents="box-none">{pointings}</View>}
            <View style={styles.stack}>
              <TouchButton label={read.engineFree ? "Triebwerk" : "gesperrt"} testID="flight-engine" width={pad} height={50}
                disabled={!read.engineFree} lit={lit === "engine"} onHold={(d) => thumbs({ main: d })} />
              <ThumbPad size={pad} label="Drehen" testID="flight-turn" onMove={(x, y) => thumbs({ yaw: x, pitch: y })} />
            </View>
          </View>
        </View>
      )}

      {!free && ready && (
        <View style={[styles.cardBox, { paddingBottom: insets.bottom + space.l }]} pointerEvents="box-none">
          <View style={styles.card} testID="flight-card">
            {status === FlightStatus.Wrecked ? (
              <>
                <Text style={styles.title}>Aufprall</Text>
                <Text style={styles.body}>
                  Mit {pace(session.state.bumpMPerS)} gegen die Station: Das hält kein Schiff aus. Zum Glück nur ein
                  Übungsflug.
                </Text>
                <TouchButton label="Noch einmal" testID="flight-again" height={48} onTap={again} />
              </>
            ) : (
              <>
                <Text style={styles.title}>
                  {session.leg ? `Angedockt: ${STATION_NAME[dockedAt(target)]}` : "Übungsflug"}
                </Text>
                {session.leg ? (
                  <Text style={styles.body} testID="flight-result">
                    {session.leg.autopilot ? "Mit Autopilot" : "Von Hand"} in {duration(session.leg.seconds)}, aufgesetzt mit{" "}
                    {pace(session.leg.touch)}, Treibstoff für {Math.round(session.leg.spent)} m/s verbraucht.
                  </Text>
                ) : (
                  <Text style={styles.body}>
                    Ablegen, drei Kilometer zum Kontor fliegen und andocken. Hinweise führen dich durch den Flug, der
                    Autopilot zeigt es auch vor. Dein Spielstand bleibt unberührt.
                  </Text>
                )}
                <Choice title="Licht" options={LIGHTS} value={light} id="light" onChange={setLight} />
                <Choice title="Grafik" options={QUALITIES} value={quality} id="graphics" onChange={(q) => {
                  setReady(false);
                  setQuality(q);
                  storeSettings({ ...loadSettings(), graphics: q });
                }} />
                <Choice title="Holo" options={SCOPES} value={scope} id="scope" onChange={chooseScope} />
                <TouchButton label={session.leg ? `Weiter zu ${STATION_NAME[target]}` : "Ablegen"} testID="flight-undock"
                  height={48} active onTap={() => act("undock")} />
                {width > 900 && (
                  <Text style={styles.small}>
                    Tastatur: W/S vor und zurück, A/D/R/F schieben, Pfeile drehen, Q/E rollen, Umschalt Triebwerk, T Ziel,
                    B bremsen, G andocken, X Flughilfe, P Autopilot, C Kamera. Ein Gamepad geht auch.
                  </Text>
                )}
                {info?.stats && (
                  <Text style={styles.small} testID="flight-info">
                    {info.backend} · {info.width} × {info.height} · {Math.round(info.stats.fps)} Bilder/s
                  </Text>
                )}
              </>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

function dockedAt(target: FlightStation): FlightStation {
  return target === FlightStation.Depot ? FlightStation.Hochwacht : FlightStation.Depot;
}

/** A new session needs a new renderer; number them for React's key. */
const keys = new WeakMap<FlightSession, number>();
let nextKey = 0;
function sessionKey(s: FlightSession): number {
  if (!keys.has(s)) keys.set(s, nextKey++);
  return keys.get(s)!;
}

function Number({ name, value, warn = false, testID }: { name: string; value: string; warn?: boolean; testID: string }) {
  return (
    <View>
      <Text style={styles.small}>{name}</Text>
      <Text style={[styles.number, warn && styles.warn]} testID={testID}>{value}</Text>
    </View>
  );
}

const GAUGE = 96;

/** Docking gauge: the dot is the station's port as seen from the ship's; push towards it. */
function Gauge({ read }: { read: FlightInstruments }) {
  // Finer the closer we are.
  const full = Math.max(3, Math.abs(read.aheadM) * 0.2);
  const far = Math.hypot(read.rightM, read.upM);
  const k = (far > full ? full / far : 1) / full;
  const spot = (m: number) => m * k * (GAUGE / 2 - 8);
  const goal = Math.max(8, (0.6 / full) * (GAUGE - 16));
  const row = (name: string, value: string, ok: boolean) => (
    <Text style={styles.small}>{name} <Text style={ok ? styles.good : styles.warn}>{value}</Text></Text>
  );
  return (
    <View style={styles.gaugeRow} pointerEvents="none" testID="flight-gauge">
      <View style={styles.gauge}>
        <View style={[styles.line, { left: 0, right: 0, top: GAUGE / 2 - 1.5, height: 1 }]} />
        <View style={[styles.line, { top: 0, bottom: 0, left: GAUGE / 2 - 1.5, width: 1 }]} />
        <View style={[styles.goal, {
          width: goal, height: goal, borderRadius: goal, left: GAUGE / 2 - goal / 2 - 1, top: GAUGE / 2 - goal / 2 - 1,
        }]} />
        <View style={[styles.dot, read.offsetOk && styles.dotGood, {
          left: GAUGE / 2 - 6 + spot(read.rightM), top: GAUGE / 2 - 6 - spot(read.upM),
        }]} />
      </View>
      <View>
        {row("Versatz", metres(far), read.offsetOk)}
        {row("Winkel", `${Math.round((read.angleRad * 180) / Math.PI)}°`, read.angleOk)}
        {row("Tempo", pace(read.speedMPerS), read.speedOk)}
      </View>
    </View>
  );
}

function Choice<K extends string>({ title, options, value, id, onChange }: {
  title: string;
  options: [K, string][];
  value: K;
  id: string;
  onChange: (k: K) => void;
}) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{title}</Text>
      {options.map(([k, name]) => (
        <TouchButton key={k} label={name} active={k === value} testID={`${id}-${k}`} height={38} onTap={() => onChange(k)} />
      ))}
    </View>
  );
}

const shade = { textShadowColor: "#000", textShadowRadius: 6 };

const styles = StyleSheet.create({
  recentre: { alignSelf: "flex-start" },
  root: { flex: 1, backgroundColor: "#000", overflow: "hidden" },
  loading: { position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", gap: space.m },
  top: { position: "absolute", left: 0, right: 0, top: 0, gap: space.s },
  row: { flexDirection: "row", alignItems: "center", gap: space.s },
  numbers: { flex: 1, flexDirection: "row", gap: space.l, paddingLeft: space.xs },
  number: { color: colors.text, fontSize: 17, fontWeight: "700", fontVariant: ["tabular-nums"], ...shade },
  hint: {
    alignSelf: "center", maxWidth: 460, backgroundColor: "rgba(10, 16, 34, 0.66)", borderRadius: 12,
    paddingHorizontal: space.m, paddingVertical: space.s,
  },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  small: { color: colors.text, fontSize: 12, fontVariant: ["tabular-nums"], ...shade },
  good: { color: colors.good, fontWeight: "700" },
  warn: { color: colors.warn, fontWeight: "700" },
  problem: { color: colors.warn, backgroundColor: colors.warnBackground, padding: space.s, borderRadius: 8 },
  controls: { position: "absolute", left: 0, right: 0, bottom: 0, gap: space.m },
  wrap: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: space.s },
  pads: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end" },
  cluster: { flexDirection: "row", alignItems: "flex-end", gap: space.s },
  stack: { gap: space.s, justifyContent: "flex-end" },
  middle: { flex: 1, paddingHorizontal: space.m },
  cardBox: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center", paddingHorizontal: space.m },
  card: {
    width: "100%", maxWidth: 460, gap: space.m, padding: space.l, borderRadius: 16,
    backgroundColor: "rgba(12, 18, 38, 0.86)", borderWidth: 1, borderColor: colors.cardBorder,
  },
  title: { color: colors.text, fontSize: 19, fontWeight: "700" },
  label: { color: colors.text, fontSize: 14, width: 52 },
  gaugeRow: { flexDirection: "row", alignItems: "center", gap: space.m },
  gauge: {
    width: GAUGE, height: GAUGE, borderRadius: GAUGE, borderWidth: 1, borderColor: "rgba(200, 215, 255, 0.5)",
    backgroundColor: "rgba(10, 16, 34, 0.6)", overflow: "hidden",
  },
  line: { position: "absolute", backgroundColor: "rgba(200, 215, 255, 0.35)" },
  goal: { position: "absolute", borderWidth: 1.5, borderColor: colors.good },
  dot: { position: "absolute", width: 10, height: 10, borderRadius: 5, backgroundColor: colors.warn },
  dotGood: { backgroundColor: colors.good },
});
