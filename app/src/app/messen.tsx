// Test flight (AP-44): flies through the same scenes on every device and measures how long a picture really takes and
// what it takes that long for. The screen's 60 pictures a second hide both. What is found stays here unless one sends it.
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { type ReactNode, useCallback, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Button } from "@/components/button";
import { cutOff, frame, LOOKS } from "@/components/frame";
import { GraphicsChoice } from "@/components/graphics-choice";
import { Screen } from "@/components/screen";
import { SortieView } from "@/components/sortie-view";
import type { SortieSession } from "@/flight/sortie";
import { num } from "@/format";
import { type Bench, costs, saving, screenRate } from "@/perf/bench";
import { device, type Measured, partName, type Report, rounded, send, type Stutter } from "@/perf/report";
import { SCENES } from "@/perf/scenes";
import { chip } from "@/probe3d/chip";
import { hitches } from "@/probe3d/hitches";
import type { SortieRenderer } from "@/probe3d/sortie";
import { text } from "@/text-styles";
import { colors, maxContentWidth, space } from "@/theme";
import { useQuality } from "@/use-quality";

/** Pictures in real life are watched for so long, s. */
const PACE_S = 4;
/** The long test: so long in all, and so often a look at how it goes, s. */
const [LONG_S, LOOK_S] = [300, 15];
/** So long at most a scene may take to get everything ready, and so long it has to stay ready, ms. */
const [PREPARE_MS, CALM_MS] = [20_000, 700];
/** A screen shows no more than this; what a picture takes less is to spare. */
const FRAME_MS = 1000 / 60;

export default function BenchScreen() {
  const insets = useSafeAreaInsets();
  /** For tests: only these scenes, measured once. */
  const { szenen } = useLocalSearchParams<{ szenen?: string }>();
  const [session, setSession] = useState<SortieSession>();
  const [scene, setScene] = useState("port");
  const [doing, setDoing] = useState("");
  const [report, setReport] = useState<Report>();
  const [problem, setProblem] = useState<string>();
  const [slowed, setSlowed] = useState(false);
  /** From the tap on, long before there is a picture. */
  const [running, setRunning] = useState(false);
  const [sent, setSent] = useState<string>();
  const graphics = useQuality(running);
  const ready = useRef<(r: SortieRenderer) => void>(undefined);
  /** Every run has its own; one that is no longer the last stops. */
  const run = useRef(0);
  /** Known at once, not only with the next picture: a second tap must not start a second run. */
  const busy = useRef(false);

  const stop = useCallback((why?: string) => {
    run.current++;
    busy.current = false;
    setRunning(false);
    hitches.paused = false;
    setSession(undefined);
    setProblem(why);
  }, []);
  useFocusEffect(useCallback(() => {
    // Coming back from the settings of the phone is a moment to look again.
    const look = () => void (document.visibilityState === "visible" && screenRate().then((hz) => setSlowed(saving(hz))));
    look();
    document.addEventListener("visibilitychange", look);
    return () => {
      document.removeEventListener("visibilitychange", look);
      stop();
    };
  }, [stop]));

  const measure = async (long: boolean) => {
    if (busy.current) return;
    busy.current = true;
    const me = ++run.current;
    const here = () => {
      if (run.current !== me) throw new Error("left");
    };
    const names = long ? ["port"] : szenen?.split(",").filter((n) => SCENES[n]) ?? Object.keys(SCENES);
    setProblem(undefined);
    setReport(undefined);
    setDoing("Schiff und Station werden gebaut …");
    setRunning(true);
    hitches.paused = true;
    const lamp = await navigator.wakeLock?.request("screen").catch(() => undefined);
    try {
      // Building takes seconds in which nothing else happens: the words have to be on the screen before.
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
      here();
      const built = new Promise<SortieRenderer>((done) => (ready.current = done));
      setScene(names[0]);
      setSession(SCENES[names[0]].begin());
      const r = await built;
      here();
      const found: Report = {
        v: 1, build: (process.env.EXPO_PUBLIC_BUILD ?? "local").slice(0, 8), device: await device(r.backend), level: graphics.quality, width: 0, height: 0, scenes: [], profile: graphics.profile,
        stutter: stutter(),
      };
      const rate = async () => {
        r.halt(true);
        found.hz = Math.min(found.hz ?? Infinity, await screenRate());
        r.halt(false);
        here();
      };
      /** What is only made once must not count as what a picture costs. */
      const prepared = async () => {
        let since = performance.now();
        for (const end = since + PREPARE_MS; performance.now() < end && performance.now() - since < CALM_MS;) {
          await new Promise(requestAnimationFrame);
          here();
          if (!r.settled) since = performance.now();
        }
      };
      await rate();
      if (long) {
        const [from, heat] = [performance.now(), [] as NonNullable<Report["heat"]>];
        for (let s = 0; s < LONG_S; s = (performance.now() - from) / 1000) {
          setDoing(`Dauertest: noch ${Math.ceil((LONG_S - s) / 60)} min`);
          const pace = await r.measure(LOOK_S);
          here();
          r.halt(true);
          Object.assign(found, r.size);
          const few = (await r.burst(4)).all / 4;
          // Never much more than a second at once: Safari takes the chip away from whoever keeps it busy.
          const n = Math.round(Math.min(30, Math.max(4, 1000 / few)));
          const ms = (await r.burst(n)).all / n;
          r.halt(false);
          heat.push({ s: (performance.now() - from) / 1000, ms, fps: pace?.fps ?? 0 });
        }
        setReport({ ...found, heat });
        stop();
        return;
      }
      for (const [i, key] of names.entries()) {
        const { name, camera, yaw, moving, begin } = SCENES[key];
        const tell = (x: number) => setDoing(`${i + 1} von ${names.length}: ${name}, ${Math.round(100 * x)} %`);
        tell(0);
        setScene(key);
        r.setCamera(camera);
        const enter = async () => {
          r.setSession(begin(), "day");
          await r.burst(2);
          if (yaw !== undefined) r.face(yaw);
        };
        r.halt(true);
        await enter();
        Object.assign(found, r.size);
        r.halt(false);
        await prepared();
        if (moving) await enter();
        const before = r.skipped;
        const pace = await r.measure(szenen ? 1 : PACE_S);
        const skipped = r.skipped - before;
        here();
        r.halt(true);
        const bench: Bench = {
          parts: () => r.parts(),
          burst: async (n) => {
            here();
            if (moving && n > 1) await enter();
            return r.burst(n);
          },
        };
        if (!moving) await enter();
        const c = await costs(bench, tell, szenen ? 1 : undefined);
        const gauge = await r.gauge();
        here();
        found.scenes.push({ scene: key, ...c, gauge, pace: pace && { fps: pace.fps, low: pace.low }, worst: pace?.worst, skipped, ...r.drawn });
      }
      await rate();
      setReport(found);
      stop();
    } catch (e) {
      if (run.current === me) stop(`Die Messung wurde nicht fertig: ${String(e)}`);
    } finally {
      void lamp?.release();
    }
  };

  const sendStutter = async () => {
    setSent("Wird geschickt …");
    try {
      await send({
        v: 1, build: (process.env.EXPO_PUBLIC_BUILD ?? "local").slice(0, 8), device: await device(chip.backend ?? "none"), level: graphics.quality, width: 0, height: 0, scenes: [],
        profile: graphics.profile, stutter: stutter(),
      });
      hitches.forget();
      setSent("Angekommen, danke.");
    } catch (e) {
      setSent(String(e instanceof Error ? e.message : e));
    }
  };

  if (running) return (
    <View style={styles.root}>
      {session && <SortieView key={graphics.picture} session={session} quality={graphics.quality} full={graphics.full} light="day" camera={SCENES[scene].camera} free={false} map={false} scope={undefined}
        cover={undefined} onLook={() => {}} onScope={() => {}} onFrame={() => {}} onReady={(r) => ready.current?.(r)}
        onProblem={(t, fatal) => fatal && stop(t)} onStrain={() => {}} onLost={() => {
          stop("Der Grafikchip hat das Bild fallen gelassen. Versuch es mit einer niedrigeren Stufe.");
          return false;
        }} />}
      <View style={[styles.bar, { bottom: insets.bottom + space.l }]}>
        <Text style={text.body} testID="bench-doing">{doing}</Text>
        <Text style={text.note}>
          Bitte nicht berühren. Es gehört dazu, dass das Bild stillsteht, eine Szene neu anfängt und einzelne Effekte kurz ausgehen.
        </Text>
        <Button title="Abbrechen" kind="secondary" onPress={() => stop()} />
      </View>
    </View>
  );
  return (
    <Screen title="Messflug" onBack={() => router.navigate("/einstellungen")} backTo="Einstellungen">
      {problem !== undefined && <Text style={styles.problem} testID="bench-problem">{problem}</Text>}
      {report ? <Found report={report} /> : (
        <Text style={text.body}>
          Der Bildschirm zeigt höchstens 60 Bilder pro Sekunde. Wie viel Luft dein Gerät darüber hinaus hat, sieht man ihm nicht an. Der
          Messflug zeichnet deshalb fünf feste Szenen so schnell es geht und lässt dabei reihum einzelne Effekte weg.
        </Text>
      )}
      <GraphicsChoice graphics={graphics} />
      {slowed && <Text style={[text.body, { color: colors.warn }]} testID="bench-slowed">
        Dein Browser zeigt gerade nur halb so viele Bilder wie möglich. Meistens ist der Stromsparmodus an. Schalte ihn für die Messung aus, sonst
        ist auch der Grafikchip langsamer.
      </Text>}
      <Button title={report ? "Noch einmal messen" : "Messen (gut zwei Minuten)"} testID="bench-start" kind={report ? "secondary" : "primary"} onPress={() => void measure(false)} />
      <Button title="Dauertest (fünf Minuten)" kind="secondary" testID="bench-long" onPress={() => void measure(true)} />
      {(hitches.list.length > 0 || sent !== undefined) && <>
        <Text style={text.body} testID="bench-stutter">
          {sent ?? `Ruckler: Seit du das Spiel geöffnet hast, kam in ${num(hitches.seconds / 60, 1)} Minuten Flug ${hitches.list.length}-mal ein Bild viel zu spät. Das Spiel hat sich gemerkt, was gerade los war.`}
        </Text>
        {hitches.list.length > 0 && <Button title="Ruckler abschicken" kind="secondary" testID="bench-stutter-send" onPress={() => void sendStutter()} />}
      </>}
      <Text style={text.note}>
        Der Dauertest zeigt, ob das Gerät warm und dadurch langsamer wird. Am besten ohne Ladekabel und ohne Stromsparmodus.
      </Text>
    </Screen>
  );
}

/** The worst thirty, that is enough to see what is behind them. */
const stutter = (): Stutter | undefined => (hitches.list.length === 0 ? undefined : {
  minutes: hitches.seconds / 60, pictures: hitches.pictures, list: [...hitches.list].sort((a, b) => b.ms - a.ms).slice(0, 30),
});

const ms = (x: number) => `${num(x, 1)} ms`;

function Found({ report }: { report: Report }) {
  const [sent, setSent] = useState<string>();
  const { device: d, width, height, scenes, heat, hz } = report;
  return (
    <Panel>
      <Text style={text.note} testID="bench-found">{d.os} {d.version} · {d.browser} · {d.gpu}, {d.backend} · {width} × {height}</Text>
      {scenes.map((s) => <SceneRows key={s.scene} s={s} />)}
      {heat?.map((h) => <Row key={h.s} name={`nach ${num(h.s / 60, 1)} min`} value={`${ms(h.ms)} · ${Math.round(h.fps)} FPS`} share={h.ms / FRAME_MS} />)}
      {hz !== undefined && saving(hz) && <Text style={[text.note, { color: colors.warn }]}>
        Gemessen, während das Handy nur {Math.round(hz)} Bilder pro Sekunde erlaubte (Stromsparmodus?). Ohne diese Bremse ist es schneller.
      </Text>}
      <Text style={text.note}>
        {scenes.length > 0 ? "Ein Bild darf höchstens 16,7 ms dauern, damit es flüssig ist. Darunter steht, was davon wofür draufgeht. " : ""}
        Zum Helfen kannst du die Zahlen senden: nur Messwerte, Art des Geräts und des Browsers, kein Name.
      </Text>
      <Button title={sent ?? "An die Entwicklung senden"} testID="bench-send" disabled={sent === "Gesendet, danke!"} onPress={() =>
        void send(report).then(() => setSent("Gesendet, danke!"), (e: Error) => setSent(e.message))} />
      <Button title="Kopieren" kind="secondary" onPress={() => void navigator.clipboard.writeText(JSON.stringify(rounded(report))).catch(() => {})} />
    </Panel>
  );
}

const Panel = ({ children }: { children: ReactNode }) => <View style={styles.panel}>{children}</View>;

function SceneRows({ s }: { s: Measured }) {
  return (
    <View style={styles.scene} testID={`bench-${s.scene}`}>
      <Row strong name={SCENES[s.scene].name} value={ms(s.ms)} share={s.ms / FRAME_MS} />
      <Text style={text.note}>
        {s.pace ? `Wirklich ${Math.round(s.pace.fps)} FPS, im Stocken ${Math.round(s.pace.low)}. ` : ""}Rechnen {ms(s.scripts)}.
      </Text>
      {Object.entries(s.parts).filter(([, x]) => x > 0.05 * s.ms).sort((a, b) => b[1] - a[1])
        .map(([key, x]) => <Row key={key} name={partName(key)} value={ms(x)} share={x / FRAME_MS} />)}
    </View>
  );
}

function Row({ name, value, share, strong }: { name: string; value: string; share: number; strong?: boolean }) {
  const color = !strong ? colors.accent : share <= 0.75 ? colors.good : share <= 1 ? colors.warn : "#ff7a6b";
  return (
    <View style={styles.row}>
      <Text style={[text.body, styles.name, strong && styles.strong]}>{name}</Text>
      <View style={styles.track}><View style={[styles.fill, { width: `${Math.min(100, 100 * share)}%`, backgroundColor: color }]} /></View>
      <Text style={[text.body, styles.value, strong && styles.strong]}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000" },
  bar: {
    position: "absolute", left: space.l, right: space.l, maxWidth: maxContentWidth, alignSelf: "center", padding: space.l, gap: space.s, ...frame(LOOKS.plate),
  },
  panel: { padding: space.l, gap: space.m, ...frame(LOOKS.card) },
  scene: { gap: space.xs },
  row: { flexDirection: "row", alignItems: "center", gap: space.s },
  name: { flex: 1 },
  strong: { fontWeight: "700" },
  value: { minWidth: 72, textAlign: "right", fontVariant: ["tabular-nums"] },
  track: { width: 84, height: 8, backgroundColor: "rgba(120, 146, 206, 0.18)", ...cutOff(2) },
  fill: { height: 8 },
  problem: { color: colors.warn },
});
