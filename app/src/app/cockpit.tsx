// The cockpit (AP-16): the running game seen from the pilot's seat. The displays show the same
// state as the bridge, switches and lever give the same commands. Everything can be done on the
// bridge as well.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { cockpitData, defaultOffer, nextReaction } from "@/cockpit/model";
import { CabinSound } from "@/cockpit/sound";
import { BoardCard, DecisionCard, DepartCard, type Give, ReportCard } from "@/components/bridge-cards";
import { CockpitView } from "@/components/cockpit-view";
import { frame } from "@/components/frame";
import { Icon, type IconName } from "@/components/icon";
import { dateToEt, etToDate } from "@/core";
import { contactsOf, type OfferKey, offerKey, offersAt, placeKey, viewAtEt } from "@/core/game";
import { clock, shortTime } from "@/format";
import { CATEGORIES, eventOf, PLACE_NAMES, REACTION_TITLE, rejectionText } from "@/game-text";
import type { CockpitRenderer, LookKey } from "@/probe3d/cockpit";
import type { StageInfo } from "@/probe3d/stage";
import { text } from "@/text-styles";
import { colors, maxContentWidth, space } from "@/theme";
import { hasNews, useGame } from "@/use-game";
import { useNow } from "@/use-now";
import { useQuality } from "@/use-quality";

const VIEWS: [LookKey, string][] = [["out", "Blick"], ["console", "Konsole"], ["ship", "Schiff"], ["scope", "Radar"], ["holo", "Holo"]];
/** A preview of the whole voyage takes this long. */
const PREVIEW_S = 24;
type Panel = "decision" | "report" | "jobs" | "departure";

export default function CockpitScreen() {
  const insets = useSafeAreaInsets();
  const { save, setSave, command } = useGame();
  const [visible, setVisible] = useState(true);
  const [ready, setReady] = useState(false);
  const [problem, setProblem] = useState<{ text: string; fatal: boolean }>();
  const [info, setInfo] = useState<StageInfo>();
  const [look, setLook] = useState<LookKey | undefined>("out");
  const [panel, setPanel] = useState<Panel>();
  const [dimmed, setDimmed] = useState(false);
  const [picked, setPicked] = useState<OfferKey>();
  const [toast, setToast] = useState<string>();
  const [sound, setSound] = useState<CabinSound>();
  const graphics = useQuality(true);
  const renderer = useRef<CockpitRenderer>(undefined);

  useFocusEffect(useCallback(() => {
    setVisible(true);
    return () => {
      setVisible(false);
      setReady(false);
      setPanel(undefined);
      setPreview(undefined);
      setSound((s) => {
        s?.dispose();
        return undefined;
      });
    };
  }, []));

  useEffect(() => () => setReady(false), [graphics.picture]);

  // The preview runs from now to the arrival; its position is a share of that time.
  const [preview, setPreview] = useState<{ share: number; playing: boolean }>();
  const time = useRef({ share: undefined as number | undefined, playing: false, last: 0, from: 0, until: 0 });
  const now = useNow(1_000);
  const live = useMemo(() => (save && visible ? viewAtEt(save, dateToEt(now)) : undefined), [save, now, visible]);
  const voyage = live?.ok ? live.view.voyage : undefined;
  time.current.until = voyage?.arriveEt ?? 0;
  /** Asked by every picture. */
  const et = useCallback(() => {
    const t = time.current;
    if (t.share === undefined) return dateToEt(new Date());
    if (t.playing) {
      const ms = performance.now();
      t.share = Math.min(0.9995, t.share + Math.min(ms - t.last, 100) / 1000 / PREVIEW_S);
      t.last = ms;
    }
    return t.from + t.share * (t.until - t.from);
  }, []);
  const scrub = useCallback((share: number | undefined, playing: boolean) => {
    const t = time.current;
    if (share !== undefined && t.share === undefined) t.from = dateToEt(new Date());
    t.share = share;
    t.playing = playing;
    t.last = performance.now();
    setPreview(share === undefined ? undefined : { share, playing });
  }, []);
  const previewing = preview !== undefined;
  useEffect(() => {
    if (!previewing) return;
    const timer = setInterval(() => {
      const t = time.current;
      if (t.share === undefined) return;
      const playing = t.playing && t.share < 0.999;
      t.playing = playing;
      setPreview({ share: t.share, playing });
    }, 150);
    return () => clearInterval(timer);
  }, [previewing]);
  useEffect(() => {
    if (!voyage && previewing) scrub(undefined, false);
  }, [voyage, previewing, scrub]);

  useEffect(() => {
    if (toast === undefined) return;
    const timer = setTimeout(() => setToast(undefined), 5_000);
    return () => clearTimeout(timer);
  }, [toast]);

  const minute = Math.floor(now.getTime() / 60_000);
  const goal = live?.ok ? live.view.accepted?.destination : undefined;
  const atSea = voyage !== undefined;
  const offers = useMemo(
    () => (save && goal !== undefined && !atSea ? offersAt(save, new Date(minute * 60_000), goal) : []), [save, minute, goal, atSea]);
  const offer = picked && offers.some((o) => o.voyage && offerKey(o.kind) === picked) ? picked : defaultOffer(offers);

  const shown = preview && save ? viewAtEt(save, time.current.from + preview.share * (time.current.until - time.current.from)) : live;
  const data = useMemo(() => {
    if (!save || !shown?.ok) return undefined;
    const at = etToDate(shown.view.nowEt);
    return cockpitData(shown.view, {
      clock: preview ? shortTime(at, now) : clock(at), when: (x) => shortTime(etToDate(x), now), preview: preview !== undefined,
      news: hasNews(save, shown.view), contacts: contactsOf(save, shown.view), offers, picked: offer,
    });
  }, [save, shown, preview, now, offers, offer]);
  useEffect(() => sound?.update(data?.g ?? 0), [sound, data?.g]);

  if (save === undefined || !live?.ok || data === undefined) {
    return (
      <View style={[styles.root, styles.centre]}>
        <Text style={text.body}>Übernimm zuerst auf der Brücke ein Schiff.</Text>
        <Chip label="Zur Reise" onPress={() => router.navigate("/reise")} />
      </View>
    );
  }
  const view = live.view;
  const give: Give = (c) => {
    const r = command(c);
    if (!r.ok) setToast(rejectionText(r.kind));
    else if (c.type === "decide") {
      setToast(eventOf(r.view, c.event)?.resolution?.outcome ?? "Entschieden. Was daraus wird, meldet der Bordcomputer.");
      setPanel(undefined);
    } else if (c.type === "depart") {
      setToast(`Kurs auf ${PLACE_NAMES[r.view.voyage!.destination]}. Der Bordcomputer übernimmt.`);
      setPanel(undefined);
      renderer.current?.goTo("out");
    } else if (c.type === "accept") {
      setPanel(undefined);
      renderer.current?.goTo("console");
    }
  };
  const act = (a: string) => {
    if (preview) {
      setToast("Das ist nur die Vorschau. Tippe auf „Jetzt“, um zu bedienen.");
      return;
    }
    const [what, which] = a.split(":");
    sound?.click(what === "order" ? 900 : 1300);
    if (what === "open") setPanel(which as Panel);
    else if (what === "offer") setPicked(which as OfferKey);
    else if (what === "order") {
      const c = CATEGORIES[Number(which)];
      const next = nextReaction(view.orders[c.key]);
      give({ type: "orders", orders: { ...view.orders, [c.key]: next } });
      setToast(`Dauerbefehl ${c.title}: ${REACTION_TITLE[next]}`);
    } else if (what === "depart" && offer && view.accepted) {
      sound?.click(180, 0.6);
      give({ type: "depart", destination: placeKey(view.accepted.destination), offer });
    } else if (what === "lever") {
      setToast(data.leverReady ? "Hebel festhalten und nach vorn ziehen, dann legt das Schiff ab."
        : view.voyage ? "Der Hebel ist unterwegs gesperrt." : "Nimm zuerst einen Auftrag an.");
    } else if (what === "mascot") setToast("Schwebt, solange das Triebwerk aus ist.");
  };
  const open = panel === "decision" && view.openEvent === undefined ? undefined
    : panel === "report" && !hasNews(save, view) ? undefined
    : panel === "jobs" && (view.accepted || view.voyage) ? undefined
    : panel === "departure" && !view.accepted ? undefined : panel;

  return (
    <View style={styles.root}>
      {visible && (
        <CockpitView key={graphics.picture} save={save} data={data} dimmed={dimmed} quality={graphics.quality} full={graphics.full} et={et} onAct={act} onLook={setLook}
          onReady={(r) => {
            renderer.current = r;
            setReady(true);
          }} onInfo={setInfo} onProblem={(t, fatal) => setProblem({ text: t, fatal })} onStrain={graphics.strained} onLost={graphics.lost} />
      )}
      {!ready && !problem?.fatal && (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.small}>Du setzt dich ins Cockpit …</Text>
        </View>
      )}

      <View style={[styles.top, { paddingTop: insets.top + space.s }]} pointerEvents="box-none">
        <Chip icon="back" label="Zurück" testID="cockpit-back" onPress={() => router.navigate("/reise")} />
        <View style={styles.grow} pointerEvents="none" />
        <Chip icon="lamp" label="Kabinenlicht" testID="cockpit-light" active={dimmed} onPress={() => setDimmed(!dimmed)} />
        <Chip icon={sound !== undefined ? "sound" : "mute"} label="Ton" testID="cockpit-sound" active={sound !== undefined} onPress={() => {
          if (sound) {
            sound.dispose();
            setSound(undefined);
          } else setSound(new CabinSound());
        }} />
      </View>
      {toast !== undefined && (
        <View style={[styles.toastPlace, { top: insets.top + 60 }]} pointerEvents="none">
          <Text style={styles.toast} testID="cockpit-toast">{toast}</Text>
        </View>
      )}
      {problem !== undefined && <Text style={[styles.toast, styles.problem]}>{problem.text}</Text>}

      <View style={[styles.bottom, { paddingBottom: insets.bottom + space.s }]} pointerEvents="box-none">
        {look === "holo" && voyage && (
          <Timeline preview={preview} onChange={scrub} label={preview ? data.clock : "Jetzt"} />
        )}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.bar} contentContainerStyle={styles.chips}>
          {VIEWS.map(([key, label]) => (
            <Chip key={key} label={label} testID={`look-${key}`} active={look === key} onPress={() => renderer.current?.goTo(key)} />
          ))}
        </ScrollView>
        {info?.stats && graphics.chosen !== undefined && (
          <Text style={styles.small}>{info.backend} · {Math.round(info.stats.fps)} Bilder/s</Text>
        )}
      </View>

      {open !== undefined && (
        <View style={styles.cover}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setPanel(undefined)} accessibilityLabel="Schließen" />
          <ScrollView style={styles.sheet} contentContainerStyle={{ paddingBottom: insets.bottom + space.l, gap: space.m }}>
            <View style={styles.sheetHead}>
              <View style={styles.handle} />
              <Chip icon="close" label="Schließen" testID="panel-close" onPress={() => setPanel(undefined)} />
            </View>
            {open === "decision" && <DecisionCard key={view.openEvent} view={view} now={now} give={give} />}
            {open === "report" && <ReportCard view={view} save={save} setSave={setSave} now={now} />}
            {open === "jobs" && <BoardCard view={view} now={now} give={give} />}
            {open === "departure" && (
              <DepartCard view={view} save={save} now={now} give={give} picked={offer} onPick={setPicked} />
            )}
          </ScrollView>
        </View>
      )}
    </View>
  );
}

/** Runs the voyage ahead: drag the bar or let it play. */
function Timeline({ preview, onChange, label }: {
  preview?: { share: number; playing: boolean };
  onChange: (share: number | undefined, playing: boolean) => void;
  label: string;
}) {
  const width = useRef(1);
  const share = preview?.share ?? 0;
  const to = (x: number) => onChange(Math.min(0.9995, Math.max(0, x / width.current)), false);
  return (
    <View style={styles.timeline}>
      <Chip icon={preview?.playing ? "pause" : "play"} label="Reise vorspielen" testID="preview-play"
        onPress={() => onChange(share > 0.998 ? 0 : share, !preview?.playing)} />
      <View style={styles.track} testID="preview-track" onLayout={(e) => (width.current = e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => true} onMoveShouldSetResponder={() => true}
        onResponderGrant={(e) => to(e.nativeEvent.locationX)} onResponderMove={(e) => to(e.nativeEvent.locationX)}>
        <View style={styles.rail} pointerEvents="none"><View style={[styles.fill, { width: `${share * 100}%` }]} /></View>
        <Text style={styles.trackText} pointerEvents="none">{preview ? label : "Reise vorspielen"}</Text>
      </View>
      {preview && <Chip label="Jetzt" testID="preview-now" active onPress={() => onChange(undefined, false)} />}
    </View>
  );
}

function Chip({ label, icon, onPress, active = false, testID }: {
  label: string;
  /** In place of the label. */
  icon?: IconName;
  onPress: () => void;
  active?: boolean;
  testID?: string;
}) {
  return (
    <Pressable onPress={onPress} testID={testID} accessibilityRole="button" accessibilityLabel={label}
      accessibilityState={{ selected: active }} style={[styles.chip, active && styles.chipActive]}>
      {icon ? <Icon name={icon} size={22} color={active ? "#04121c" : "#d8f3ff"} /> : <Text style={[styles.chipText, active && styles.chipTextActive]}>{label}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000", overflow: "hidden" },
  centre: { alignItems: "center", justifyContent: "center", gap: space.l, padding: space.xl },
  grow: { flex: 1 },
  loading: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", gap: space.m, backgroundColor: "#05070c" },
  small: { color: colors.muted, fontSize: 12, textAlign: "center" },
  top: { position: "absolute", left: 0, right: 0, top: 0, flexDirection: "row", gap: space.s, paddingHorizontal: space.m },
  toastPlace: { position: "absolute", left: space.l, right: space.l, alignItems: "center" },
  toast: {
    color: colors.text, fontSize: 14, lineHeight: 20, textAlign: "center", backgroundColor: "rgba(4, 22, 34, 0.88)", borderColor: "#2b7ca3",
    borderWidth: 1, borderRadius: 12, paddingHorizontal: space.l, paddingVertical: space.s, maxWidth: 460, overflow: "hidden",
  },
  problem: { position: "absolute", left: space.l, right: space.l, bottom: 120, color: colors.warn },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, gap: space.s, alignItems: "center" },
  bar: { maxWidth: "100%", flexGrow: 0 },
  chips: { gap: 6, paddingHorizontal: space.m },
  chip: {
    minHeight: 40, minWidth: 44, paddingHorizontal: 11, alignItems: "center", justifyContent: "center",
    ...frame({ line: "#1d5876", edge: "#53c7ff", fill: "rgba(4, 22, 34, 0.78)" }),
  },
  chipActive: frame({ line: "#53c7ff", edge: "#c9efff", fill: "#53c7ff" }),
  chipText: { color: "#d8f3ff", fontSize: 14, fontWeight: "600" },
  chipTextActive: { color: "#04121c" },
  timeline: { flexDirection: "row", gap: space.s, alignSelf: "stretch", paddingHorizontal: space.m, alignItems: "center" },
  track: {
    flex: 1, height: 44, borderRadius: 10, backgroundColor: "rgba(4, 22, 34, 0.78)", borderWidth: 1, borderColor: "#1d5876", justifyContent: "center",
    overflow: "hidden", cursor: "pointer",
  },
  rail: { ...StyleSheet.absoluteFill },
  fill: { height: "100%", backgroundColor: "rgba(125, 255, 176, 0.28)", borderRightWidth: 3, borderRightColor: "#7dffb0" },
  trackText: { color: "#d8f3ff", fontSize: 14, fontWeight: "600", textAlign: "center" },
  cover: { ...StyleSheet.absoluteFill, justifyContent: "flex-end", alignItems: "center" },
  sheet: {
    flexGrow: 0, maxHeight: "78%", width: "100%", maxWidth: maxContentWidth, paddingHorizontal: space.m, paddingTop: space.s,
    backgroundColor: "rgba(4, 14, 22, 0.93)", borderTopLeftRadius: 20, borderTopRightRadius: 20, borderWidth: 1, borderColor: "#2b7ca3",
  },
  sheetHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  handle: { width: 44, height: 4, borderRadius: 2, backgroundColor: "#2b7ca3" },
});
