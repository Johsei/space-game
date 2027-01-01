// The map over a running flight (AP-37): from the ship's hull out to the whole solar system, with
// everything the ship sees, where it is going and a plane to measure by. The flight goes on under it.
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { SCENE_NAMES } from "@/bodies";
import type { Passing } from "@/core/combat";
import { SortieClearance, SortiePointing, type SortieStation } from "@/core/sortie";
import { STATION_LABELS } from "@/core/scene";
import type { FlightChart } from "@/flight/chart";
import { type Entry, onFlight, withJobs } from "@/flight/directory";
import { contactOf, hailed, markOf, stationOf } from "@/flight/contacts";
import { toneOf } from "@/flight/signs";
import { bearing, FEAR, isStill, mapLength, metres, SHIP_NAME } from "@/flight/words";
import { PLACE_SHORT_BY_KEY } from "@/game-text";
import { usePageSize } from "@/page-size";
import type { FixedKey, FocusKey, PlaneKey, SolarRenderer } from "@/scene3d/renderer";
import { colors, space, typeface } from "@/theme";

import { Directory } from "./directory";
import { frame, LOOKS } from "./frame";
import type { IconName } from "./icon";
import { SolarSystem3D } from "./solar-system-3d";
import { TouchButton } from "./touch-controls";

export const PLANES: readonly { key: PlaneKey; icon: IconName; name: string }[] = [
  { key: "orbit", icon: "orbit", name: "Umlaufbahn" }, { key: "ecliptic", icon: "ecliptic", name: "Ekliptik" }, { key: "ship", icon: "deck", name: "Schiff" },
];
/** What rings and arrows stand for. */
export function scaleLine(plane: PlaneKey | undefined, rings: number | undefined, arrows: number | undefined): string {
  if (!plane || !rings) return "";
  const name = PLANES.find((p) => p.key === plane)!.name;
  return `Ebene: ${name} · Ringe alle ${mapLength(rings)}${arrows ? ` · Pfeile: Weg in ${arrows} s` : ""}`;
}

/** Whether the map knows an orbit of it: not of the Sun, nor of what it has only as a sign. */
export const orbits = (key: FocusKey): boolean => key !== "sun" && !/^craft:(vessel|drone|missile|decoy|pod)-/.test(key);

/** How much of the map the directory takes: a column beside it, or the lower part, px. */
export const directoryRoom = (width: number, height: number) => (width > height ? { wide: true, px: Math.min(350, Math.round(0.44 * width)) } : { wide: false, px: Math.round(0.47 * height) });

export interface FlightChartViewProps {
  chart: FlightChart;
  /** On the screen. Before, it is only made ready, in small pieces, and afterwards it stays for the next time. */
  open: boolean;
  /** Resolves when the flight has a moment for the next piece. */
  pause: () => Promise<unknown>;
  /** From the edges of the screen, px; the lower one is the top of the flight's own bar. */
  room: { top: number; right: number; bottom: number; left: number };
  /** Below the buttons for the plane. */
  side?: ReactNode;
  /** The directory has opened or closed. */
  onList?: (open: boolean) => void;
  /** Something else needs the room of the places at the bottom. */
  narrow?: boolean;
  /** Make this the station to dock at. */
  onGoal?: (key: FocusKey) => void;
  /** Ask this station for a port. */
  onAsk?: (key: FocusKey) => void;
  /** Puts the ship at a berth of this station at once; only where that is allowed for testing. */
  onTravel?: (station: SortieStation) => void;
  /** Turns the nose to what is picked, or lets it go again. */
  onAlign?: () => void;
  /** It has its picture. */
  onShown: () => void;
}

export function FlightChartView({ chart, open, pause, room, side, narrow = false, onGoal, onList, onAsk, onTravel, onAlign, onShown }: FlightChartViewProps) {
  const renderer = useRef<SolarRenderer>(undefined);
  const [plane, setPlane] = useState<PlaneKey | undefined>("orbit");
  // What was picked in the flight's picture is so here, and the other way round.
  const [picked, setPicked] = useState(chart.session.picked as FocusKey | undefined);
  const [focus, setFocus] = useState<FocusKey | "overview">("own");
  const [scale, setScale] = useState<{ rings?: number; arrows?: number }>({});
  const { session } = chart;
  const [listed, setListed] = useState(false);
  const size = usePageSize();
  const list = directoryRoom(size.width, size.height);
  const listing = open && listed && !narrow;
  useEffect(() => onList?.(listing), [listing]);
  useEffect(() => renderer.current?.setCovered(listing && list.wide ? room.left + list.px : 0, listing && !list.wide ? room.bottom + list.px : 0), [listing, list.wide, list.px, room.left, room.bottom]);
  // Distances twice a second are enough to read.
  const beat = listing ? Math.floor(2 * session.now.timeS) : -1;
  const groups = useMemo(() => (listing ? withJobs(onFlight(chart), session.kept, Date.now() / 1000) : []), [chart, beat, listing]);
  const ship = SHIP_NAME[session.now.model];
  const names = useMemo((): Record<FixedKey, string> => ({
    ...SCENE_NAMES, ...PLACE_SHORT_BY_KEY, ship: "", own: ship, ...STATION_LABELS,
  }), [ship]);

  const contact = picked && contactOf(session, picked);
  useEffect(() => {
    if (open && session.picked !== picked) session.pick(picked);
  }, [session, picked, open]);
  // Every time it opens on the own ship, as before the fingers have moved it.
  useEffect(() => {
    const r = renderer.current;
    if (!open || !r) return;
    setPicked(session.picked as FocusKey | undefined);
    setFocus("own");
    setPlane("orbit");
    r.setPlane("orbit");
    r.reset(chart.reach / 1000);
    let gone = false;
    // The second picture is the first that has surely been seen.
    requestAnimationFrame(() => requestAnimationFrame(() => !gone && onShown()));
    return () => void (gone = true);
  }, [open]);
  // Whoever is gone is not looked at any more.
  useEffect(() => {
    if (picked && !contact) setPicked(undefined);
  }, [picked, contact === undefined]);
  // Without a contact the orbit of whatever the camera looks at.
  useEffect(() => renderer.current?.setPicked(contact && picked), [picked, contact === undefined]);
  const whole = (key: FocusKey) => {
    renderer.current?.showOrbit(key);
    setFocus(key);
  };

  const go = (key: FocusKey | "overview") => {
    setFocus(key);
    if (key === "overview") renderer.current?.overview();
    else renderer.current?.setFocus(key);
    // The own ship with everything around it, not its hull alone.
    if (key === "own") renderer.current?.setDistance(chart.reach / 1000);
  };
  /** What can be done with something in sight, as buttons. */
  const deeds = (key: FocusKey) => <>
    {onAlign && markOf(session, key) && (
      <TouchButton icon="align" label="Ausrichten" testID="chart-align" width={42} height={40}
        active={session.orders.pointing === SortiePointing.Mark} onTap={onAlign} />
    )}
    {onGoal && stationOf(key) !== undefined && (
      <TouchButton icon="dock" label="Als Ziel" testID="chart-goal" width={42} height={40} active={chart.isGoal(key)} onTap={() => onGoal(key)} />
    )}
    {onAsk && hailed(session) !== undefined && hailed(session) === stationOf(key) && (
      <TouchButton icon="hail" label="Andocken anfragen" testID="chart-ask" width={42} height={40}
        active={chart.isGoal(key) && session.now.clearance !== SortieClearance.None} onTap={() => onAsk(key)} />
    )}
  </>;
  const entryDeeds = (e: Entry) => <View style={styles.deeds}>
    {orbits(e.go) && <TouchButton icon="orbit" label="Ganze Bahn" testID="chart-orbit" height={40} both onTap={() => whole(e.go)} />}
    {picked === e.go && contact && deeds(e.go)}
  </View>;

  return (
    <View style={[StyleSheet.absoluteFill, !open && styles.hidden]} pointerEvents={open ? "auto" : "none"} testID={open ? "flight-chart" : "flight-chart-ahead"}>
      <SolarSystem3D initialFocus="own" asleep={!open} names={names} flight={chart} onFocus={setFocus} onPick={setPicked}
        onScale={(rings, arrows) => setScale({ rings, arrows })}
        onReady={(r) => {
          renderer.current = r;
          r.setPlane("orbit");
          r.setDistance(chart.reach / 1000);
          if (!open) void r.prepare(pause);
        }} />
      {open && <View style={[styles.side, { top: room.top, right: room.right }]} pointerEvents="box-none">
        {PLANES.map((p) => (
          <TouchButton key={p.key} icon={p.icon} label={`Ebene: ${p.name}`} testID={`plane-${p.key}`} width={44} height={44} active={plane === p.key}
            onTap={() => {
              const next = plane === p.key ? undefined : p.key;
              setPlane(next);
              renderer.current?.setPlane(next);
            }} />
        ))}
        {side}
      </View>}
      {open && !listing && <View style={[styles.low, { bottom: room.bottom, paddingLeft: room.left, paddingRight: room.right }]} pointerEvents="box-none">
        {contact && picked && (
          <View style={styles.card} testID="chart-contact">
            <View style={styles.words}>
              <Text style={styles.name} numberOfLines={1}>{contact.name}</Text>
              <Text style={styles.text}>{metres(contact.passing.distanceM)} · <Text style={{ color: tone(contact.passing) }}>{bearing(contact.passing)}{FEAR[contact.passing.danger] && ` · ${FEAR[contact.passing.danger]}`}</Text></Text>
            </View>
            <TouchButton icon="centre" label="In die Mitte" testID="chart-centre" width={42} height={40} active={focus === picked} onTap={() => go(picked)} />
            {deeds(picked)}
            <TouchButton icon="close" label="Schließen" testID="chart-drop" width={42} height={40} onTap={() => setPicked(undefined)} />
          </View>
        )}
        <View style={styles.foot} pointerEvents="box-none">
          {!narrow && <TouchButton both icon="list" label="Verzeichnis" testID="chart-list" height={42} onTap={() => setListed(true)} />}
          {!narrow && <TouchButton icon="ship" label={`Zurück zu ${ship}`} testID="focus-own" width={46} height={42} onTap={() => go("own")} />}
          <Text style={[styles.scale, styles.fill]} testID="chart-scale">{scaleLine(plane, scale.rings, scale.arrows)}</Text>
        </View>
      </View>}
      {listing && <Directory groups={groups} focus={focus} own={{ go: "own", name: ship }} actions={entryDeeds} onClose={() => setListed(false)}
        style={list.wide ? { left: room.left, top: room.top + 50, bottom: room.bottom, width: list.px } : { left: room.left, right: room.right, bottom: room.bottom, height: list.px }}
        onGo={(key) => {
          // What is in sight is also chosen, as if it had been tapped on the map.
          if (key !== "overview" && contactOf(session, key)) setPicked(key);
          go(key);
        }}
        onTravel={onTravel} berth={session.now.dockedAt} />}
    </View>
  );
}

const tone = (p: Passing) => (isStill(p) ? colors.text : toneOf(p));

const styles = StyleSheet.create({
  hidden: { opacity: 0 },
  side: { position: "absolute", gap: 6 },
  low: { position: "absolute", left: 0, right: 0, gap: 6 },
  foot: { flexDirection: "row", alignItems: "center", gap: 8 },
  fill: { flex: 1 },
  deeds: { flexDirection: "row", gap: 6 },
  scale: { color: colors.text, fontFamily: typeface, fontSize: 11, textShadowColor: "#000", textShadowRadius: 5 },
  card: {
    flexDirection: "row", alignItems: "center", gap: 6, padding: space.s, paddingLeft: space.m, maxWidth: 420, ...frame(LOOKS.plate),
  },
  words: { flex: 1, gap: 2 },
  name: { color: colors.text, fontFamily: typeface, fontSize: 14, fontWeight: "700" },
  text: { color: colors.text, fontSize: 13 },
});
