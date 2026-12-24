// Graphics probe (AP-11a): how good can the flight mode look on this device, and how fast is
// it? Choose quality, light and view, or let it measure all three levels.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { GraphicsProbe } from "@/components/graphics-probe";
import { type FrameStats, type QualityKey } from "@/probe3d/quality";
import type { LightKey, ProbeInfo, ProbeRenderer, ViewKey } from "@/probe3d/renderer";
import { loadSave } from "@/save";
import { colors, space } from "@/theme";

const QUALITIES: [QualityKey, string][] = [["low", "Niedrig"], ["medium", "Mittel"], ["high", "Hoch"], ["ultra", "Ultra"]];
const LIGHTS: [LightKey, string][] = [["day", "Tag"], ["dawn", "Morgen"], ["night", "Nacht"]];
const VIEWS: [ViewKey, string][] = [["ship", "Schiff"], ["close", "Nah"], ["station", "Station"]];
const MEASURE_S = 12;

interface Result { quality: string; stats: FrameStats; info: ProbeInfo }

export default function GraphicsProbeScreen() {
  const insets = useSafeAreaInsets();
  const [shipName] = useState(() => loadSave()?.setup.shipName ?? "Lichtbote");
  const [quality, setQuality] = useState<QualityKey>("high");
  const [webgl, setWebgl] = useState(false);
  const [run, setRun] = useState(0);
  const [light, setLight] = useState<LightKey>("day");
  const [view, setView] = useState<ViewKey>("ship");
  const [thrust, setThrust] = useState(false);
  const [info, setInfo] = useState<ProbeInfo>();
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<{ text: string; fatal: boolean }>();
  const [panel, setPanel] = useState(true);
  const [measuring, setMeasuring] = useState<string>();
  const [results, setResults] = useState<Result[]>();
  const [copied, setCopied] = useState<string>();

  const renderer = useRef<ProbeRenderer>(null);
  const latest = useRef<ProbeInfo>(undefined);
  /** Who waits for the next renderer; `undefined` tells them that none will come. */
  const waiting = useRef<(r: ProbeRenderer | undefined) => void>(undefined);
  useEffect(() => () => waiting.current?.(undefined), []);

  // Tabs stay mounted when left; the renderer must not go on heating the phone unseen.
  const [visible, setVisible] = useState(true);
  useFocusEffect(useCallback(() => {
    setVisible(true);
    return () => {
      setVisible(false);
      setReady(false);
      setInfo(undefined);
      renderer.current = null;
      waiting.current?.(undefined);
      waiting.current = undefined;
    };
  }, []));

  const restart = (q: QualityKey, gl: boolean) => {
    renderer.current = null;
    latest.current = undefined;
    setInfo(undefined);
    setReady(false);
    setProblem(undefined);
    setQuality(q);
    setWebgl(gl);
    setRun((n) => n + 1);
  };

  const measure = async () => {
    const before = quality;
    const found: Result[] = [];
    setResults(undefined);
    setCopied(undefined);
    setLight("day");
    setView("ship");
    setThrust(true);
    for (const [q, name] of QUALITIES) {
      setMeasuring(name);
      const next = new Promise<ProbeRenderer | undefined>((resolve) => {
        waiting.current = resolve;
      });
      restart(q, webgl);
      const r = await next;
      const stats = await r?.measure(MEASURE_S);
      // Left the screen, or the graphics gave up at this level: keep what there is.
      if (!stats || !latest.current) break;
      found.push({ quality: name, stats, info: latest.current });
    }
    setMeasuring(undefined);
    setThrust(false);
    setResults(found);
    if (renderer.current) restart(before, webgl);
  };

  const report = results && [
    "Grafikprobe",
    ...results.map((r) => `${r.quality}: ${summary(r)}`),
    navigator.userAgent,
  ].join("\n");

  return (
    <View style={styles.root}>
      {visible && <GraphicsProbe key={run} quality={quality} forceWebGL={webgl} shipName={shipName}
        onReady={(r) => {
          renderer.current = r;
          r.setLight(light);
          r.setView(view);
          r.setThrust(thrust);
          setReady(true);
          waiting.current?.(r);
          waiting.current = undefined;
        }}
        onInfo={(i) => {
          latest.current = i;
          setInfo(i);
        }}
        onProblem={(text, fatal) => {
          setProblem({ text, fatal });
          if (!fatal) return;
          renderer.current = null;
          waiting.current?.(undefined);
          waiting.current = undefined;
        }} />}
      {!ready && !problem?.fatal && (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.muted}>Schiff und Station werden gebaut …</Text>
        </View>
      )}

      <View style={[styles.top, { paddingTop: insets.top + space.s }]} pointerEvents="box-none">
        <View style={styles.row} pointerEvents="box-none">
          <Chip label="Zurück" testID="probe-back" onPress={() => router.navigate("/einstellungen")} />
          <View style={styles.grow} pointerEvents="none" />
          <Chip label={panel ? "Nur Bild" : "Bedienung"} testID="probe-panel" onPress={() => setPanel(!panel)} />
        </View>
        {panel && info?.stats && (
          <View style={styles.stats} pointerEvents="none">
            <Text style={styles.fps} testID="probe-fps">{Math.round(info.stats.fps)} Bilder/s</Text>
            <Text style={styles.muted} testID="probe-info">
              {info.backend} · {info.width} × {info.height}
              {info.scale < 0.995 && ` (auf ${Math.round(info.scale * 100)} % gesenkt)`}
            </Text>
            <Text style={styles.muted}>
              {(info.triangles / 1e6).toLocaleString("de-DE", { maximumFractionDigits: 1 })} Mio. Dreiecke
            </Text>
          </View>
        )}
        {problem && (
          <Text style={styles.problem} testID="probe-problem">
            {problem.text}{problem.fatal && " Wähle eine andere Stufe oder WebGL."}
          </Text>
        )}
      </View>

      {measuring !== undefined ? (
        <View style={[styles.bottom, { paddingBottom: insets.bottom + space.l }]}>
          <Text style={styles.body} testID="probe-measuring">
            Messung läuft: Stufe {measuring}. Das dauert zusammen knapp eine Minute.
          </Text>
        </View>
      ) : panel && (
        <View style={[styles.bottom, { paddingBottom: insets.bottom + space.m }]}>
          {results && (
            <View style={styles.results} testID="probe-results">
              {results.length < QUALITIES.length && (
                <Text style={styles.body}>Die Messung wurde nicht fertig.</Text>
              )}
              {results.map((r) => (
                <Text key={r.quality} style={styles.body}>
                  <Text style={styles.strong}>{r.quality}: </Text>{summary(r)}
                </Text>
              ))}
              <View style={styles.row}>
                <Chip label={copied ?? "Kopieren"} testID="probe-copy"
                  onPress={() => navigator.clipboard.writeText(report!).then(
                    () => setCopied("Kopiert"),
                    () => setCopied("Kopieren nicht erlaubt"),
                  )} />
                <Chip label="Schließen" onPress={() => setResults(undefined)} />
              </View>
            </View>
          )}
          <Choice title="Qualität" options={QUALITIES} value={quality} id="quality"
            onChange={(q) => restart(q, webgl)} />
          <Choice title="Licht" options={LIGHTS} value={light} id="light" onChange={(l) => {
            setLight(l);
            renderer.current?.setLight(l);
          }} />
          <Choice title="Blick" options={VIEWS} value={view} id="view" onChange={(v) => {
            setView(v);
            renderer.current?.setView(v);
          }} />
          <View style={styles.row}>
            <Chip label="Triebwerk" active={thrust} testID="probe-thrust" onPress={() => {
              setThrust(!thrust);
              renderer.current?.setThrust(!thrust);
            }} />
            <Chip label="WebGL" active={webgl} testID="probe-webgl" onPress={() => restart(quality, !webgl)} />
            <View style={styles.grow} />
            <Chip label="©" hint="Bildnachweis" testID="probe-credits"
              onPress={() => void Linking.openURL("/textures/CREDITS.md")} />
            <Chip label="Messen" testID="probe-measure" onPress={() => void measure()} />
          </View>
        </View>
      )}
    </View>
  );
}

function summary({ stats, info }: Result): string {
  return `${Math.round(stats.fps)} Bilder/s, in den langsamsten Momenten ${Math.round(stats.low)} `
    + `(${info.backend}, ${info.width} × ${info.height})`;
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
        <Chip key={k} label={name} active={k === value} testID={`${id}-${k}`} onPress={() => onChange(k)} grow />
      ))}
    </View>
  );
}

function Chip({ label, hint, active = false, grow = false, testID, onPress }: {
  label: string;
  /** For screen readers, where the label is only a sign. */
  hint?: string;
  active?: boolean;
  grow?: boolean;
  testID?: string;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} testID={testID} accessibilityRole="button" accessibilityLabel={hint}
      accessibilityState={{ selected: active }}
      style={[styles.chip, grow && styles.grow, active && styles.chipActive]}>
      <Text style={[styles.chipText, active && styles.chipTextActive]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000", overflow: "hidden" },
  loading: { position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", gap: space.m },
  top: { position: "absolute", left: 0, right: 0, top: 0, paddingHorizontal: space.m, gap: space.s },
  stats: { alignSelf: "flex-start" },
  fps: { color: colors.text, fontSize: 20, fontWeight: "700", fontVariant: ["tabular-nums"] },
  bottom: {
    position: "absolute", bottom: 0, alignSelf: "center", width: "100%", maxWidth: 560,
    paddingHorizontal: space.m, gap: space.s,
  },
  results: {
    backgroundColor: "rgba(16, 22, 42, 0.92)", borderRadius: 12, padding: space.m, gap: space.s,
    borderWidth: 1, borderColor: colors.cardBorder,
  },
  row: { flexDirection: "row", alignItems: "center", gap: space.s },
  grow: { flex: 1 },
  // A dark rim, because the bright Earth lies behind the text.
  label: { color: colors.text, fontSize: 13, width: 58, textShadowColor: "#000", textShadowRadius: 6 },
  muted: { color: colors.text, fontSize: 12, fontVariant: ["tabular-nums"], textShadowColor: "#000", textShadowRadius: 6 },
  body: { color: colors.text, fontSize: 14, textShadowColor: "#000", textShadowRadius: 6 },
  strong: { fontWeight: "700" },
  problem: { color: colors.warn, backgroundColor: colors.warnBackground, padding: space.s, borderRadius: 8 },
  chip: {
    minHeight: 40, paddingHorizontal: space.m, borderRadius: 20, alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(16, 22, 42, 0.8)", borderWidth: 1, borderColor: colors.cardBorder,
  },
  chipActive: { backgroundColor: colors.accent, borderColor: colors.accent },
  chipText: { color: colors.text, fontSize: 14, fontWeight: "600" },
  chipTextActive: { color: "#06101f" },
});
