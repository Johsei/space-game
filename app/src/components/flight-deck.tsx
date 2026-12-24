// Everything on the screen while flying (AP-20, AP-21, AP-27): picture, gauges, controls, menus.
// The practice flight and the rooms share it; what differs comes in through the props. The core
// decides everything; this shows it and passes on thumbs, keys and gamepad.
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { headline } from "@/combat/words";
import { FlightChartView } from "@/components/flight-chart";
import { type Arc, FlightMenu, HudCorner, type MenuItem, StatusDial } from "@/components/flight-hud";
import { DockGauge, flightStyles as styles, OrbitTable, Row } from "@/components/flight-parts";
import { HelmControls } from "@/components/helm-controls";
import { HelmMenu } from "@/components/helm-menu";
import { SortieView } from "@/components/sortie-view";
import { PressArea, ThrottleLever, TouchButton } from "@/components/touch-controls";
import type { CombatEvent } from "@/core/combat";
import { type SortieOrbit, SortiePhase, SortiePointing, SortieReference, SortieStation } from "@/core/sortie";
import { FlightChart } from "@/flight/chart";
import { stationOf } from "@/flight/contacts";
import type { Flight } from "@/flight/flight";
import { coach, LESSONS } from "@/flight/lesson";
import { WARPS } from "@/flight/sortie";
import type { HelmSetup } from "@/flight/setup";
import { leverNote, scopeSpot, useHelm } from "@/flight/use-helm";
import type { FlightSound } from "@/flight/use-sound";
import { alarm, dockHint, metres, pace, POINTINGS, STATION_NAME } from "@/flight/words";
import type { SortieRenderer } from "@/probe3d/sortie";
import type { LightKey } from "@/probe3d/stage";
import { colors, space } from "@/theme";
import type { Graphics } from "@/use-quality";

const REFERENCE = { auto: SortieReference.Auto, orbit: SortieReference.Orbit, station: SortieReference.Station };

export interface Banner {
  text: string;
  bad: boolean;
}

/** A menu that opens over the picture. */
export interface Panel {
  title: string;
  body: (close: () => void) => ReactNode;
}

export interface FlightDeckProps {
  session: Flight;
  /** The player has the controls; before that only the card shows. */
  begun: boolean;
  /** The screen is in front. */
  visible: boolean;
  graphics: Graphics;
  light: LightKey;
  sound: FlightSound;
  /** At the bottom instead of the controls, while the ship does not fly. */
  card: ReactNode;
  /** What there is to do while the own ship lies docked: a bar below the picture. The player stays
   *  on board (`Flight.manned`), so gauges, hologram and menu stay, too. */
  berth?: (open: (panel: string) => void) => ReactNode;
  leave: { label: string; go: () => void };
  /** Further entries of the menu; `open` opens a panel. */
  items: (open: (panel: string | undefined) => void) => MenuItem[];
  panels: Record<string, Panel>;
  /** Further lines under the speed. */
  notes?: string[];
  /** Something is wrong or worth knowing for as long as it lasts. */
  status?: Banner;
  /** Words for what has happened, before the usual ones. */
  tell?: (events: readonly CombatEvent[]) => Banner | undefined;
  onFrame?: () => void;
  /** There is a picture. */
  onReady?: () => void;
}

/** Rather keys than thumbs. */
const keyboard = typeof matchMedia !== "undefined" && matchMedia("(pointer: fine)").matches;

export function FlightDeck({
  session, begun, visible, graphics, light, sound, card, berth, leave, items: more, panels, notes, status, tell, onFrame, onReady,
}: FlightDeckProps) {
  const { quality, picture } = graphics;
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width > height;
  const [ready, setReady] = useState(false);
  const [, redraw] = useState(0);
  const [zoom, setZoom] = useState(0);
  const [map, setMap] = useState(false);
  /** The map has its picture: that of the flight can rest. */
  const [covered, setCovered] = useState(false);
  /** Lever, nose and time over the map. */
  const [helmOnMap, setHelmOnMap] = useState(false);
  const [mapBar, setMapBar] = useState(0);
  const [looked, setLooked] = useState(false);
  const [ended, setEnded] = useState(false);
  const [panel, setPanel] = useState<string>();
  const [fold, setFold] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [bar, setBar] = useState(0);
  const [orbit, setOrbit] = useState<SortieOrbit>();
  const [banner, setBanner] = useState<Banner>();
  const [problem, setProblem] = useState<{ text: string; fatal: boolean }>();
  const renderer = useRef<SortieRenderer>(undefined);
  const clock = useRef({ shown: 0, banner: 0, orbit: 0 });

  // A new picture has to be built after hiding the screen, changing the quality or losing the old one.
  useEffect(() => () => {
    setReady(false);
    renderer.current = undefined;
  }, [visible, picture]);

  useEffect(() => {
    setBanner(undefined);
    setOrbit(undefined);
  }, [session]);
  const chart = useMemo(() => new FlightChart(session, light), [session, light]);

  const helm = useHelm(session, visible, (code) => {
    if (code === "KeyM") toggleMap();
    else if (code === "KeyC") toggleBridge();
    else if (code === "KeyB") session.order({ berth: !session.orders.berth });
    else if (code === "KeyP") session.order({ autopilot: !session.orders.autopilot });
    else return false;
    return true;
  });
  const { setup, menu, lever, throttle, setLever, thumbs } = helm;
  session.orders.reference = REFERENCE[setup.reference];
  const camera = setup.view;
  const setCamera = (view: HelmSetup["view"]) => helm.look(view);
  const toggleBridge = () => setCamera(camera === "bridge" ? "chase" : "bridge");

  const now = session.now;
  const { fight, phase } = now;
  const free = phase === SortiePhase.Free;
  const berthed = phase === SortiePhase.Docked && session.manned;

  // Docked or lost: nothing keeps burning, and the ship is what there is to see.
  useEffect(() => {
    if (free) return;
    setLever(0);
    closeMap();
    setFold(false);
    setPanel(undefined);
  }, [free]);

  // The end first belongs to the picture.
  const lost = !free && phase !== SortiePhase.Docked;
  useEffect(() => {
    if (!lost) return;
    const t = setTimeout(() => setEnded(true), 2600);
    return () => {
      clearTimeout(t);
      setEnded(false);
    };
  }, [lost]);

  function closeMap() {
    session.setWarp(1);
    setMap(false);
    setCovered(false);
  }
  const toggleMap = () => {
    setPanel(undefined);
    setFold(false);
    if (map) closeMap();
    else if (begun && (free || berthed)) setMap(true);
  };

  const frame = (events: readonly CombatEvent[]) => {
    const t = performance.now();
    helm.poll(t);
    sound.update(session, events);
    const text = tell?.(events) ?? headline(events, session.view.id);
    if (text) {
      setBanner(text);
      clock.current.banner = t + 1800;
    } else if (clock.current.banner && t > clock.current.banner) {
      setBanner(undefined);
      clock.current.banner = 0;
    }
    onFrame?.();
    if (!session.manned) return;
    if (t - clock.current.orbit > (map ? 150 : 500)) {
      clock.current.orbit = t;
      setOrbit(session.orbit(1));
    }
    if (t - clock.current.shown > 90) {
      clock.current.shown = t;
      redraw((n) => n + 1);
    }
  };

  const spot = map ? undefined : scopeSpot(setup, width, height, insets, zoom);
  // On the bridge the hologram stands in the room, not in a corner of the screen.
  const corner = camera === "bridge" ? undefined : spot;
  const station = session.orders.reference === SortieReference.Station
    || (session.orders.reference === SortieReference.Auto && now.nearStation);
  /** Somebody is at work, and nothing covers the screen. */
  const manned = ready && begun && (free || berthed) && !menu;
  const flying = manned && free;
  const warning = !begun ? undefined : free ? status ?? alarm(now, orbit) : berthed ? status : undefined;
  const guide = flying && !map && session.lesson ? coach(session, session.lesson, setup, keyboard) : undefined;
  const { approach } = now;
  const docking = flying && !map && !now.threatened && now.canBerth && approach.distanceM < 900;
  const mirrored = setup.holo !== "off" && setup.holoPlace === "left";
  const alarmTop = map ? insets.top + (wide ? 12 : 210)
    : insets.top + (wide ? 12 : Math.max(150, corner && setup.holoPlace !== "bottom" ? 16 + corner.size : 0));
  const arcs: Arc[] = [
    { key: "hull", name: "Hülle", value: fight.hull, alert: fight.hull < 0.35 ? `Hülle ${Math.round(fight.hull * 100)} %` : undefined },
    { key: "tank", name: "Tank", value: fight.fuel, alert: fight.fuel <= 0 ? "Tank leer" : fight.fuel < 0.2 ? `Tank ${Math.round(fight.fuel * 100)} %` : undefined },
    { key: "crew", name: "Crew", value: 1 - fight.strain, alert: fight.exhausted ? "Crew: Pause" : undefined },
    ...(session.armed ? [{
      key: "guns" as const, name: session.guns ? "PDC" : "PDC aus", value: session.guns ? 1 - fight.heat : 0, alert: fight.overheated ? "PDC heiß" : undefined,
    }] : []),
  ];
  const openPanel = (p: string | undefined) => {
    setFold(false);
    setPanel(p);
  };
  const toggleFold = () => {
    setPanel(undefined);
    setFold(!fold);
  };
  const items: MenuItem[] = [
    { label: map ? "Zum Schiff" : "Karte", testID: "flight-map", active: map, onTap: toggleMap },
    ...(map ? [] : [{
      label: berthed ? "Ziel und Blick" : session.orders.autopilot ? "Autopilot an" : "Computer", testID: "flight-computer",
      active: session.orders.autopilot || session.orders.pointing !== SortiePointing.Free, onTap: () => openPanel("computer"),
    }, ...more(openPanel)]),
    ...(session.armed ? [{
      label: session.guns ? "PDC aktiv" : "PDC aus", testID: "flight-pdc", active: session.guns, stay: true, onTap: () => {
        session.guns = !session.guns;
        redraw((n) => n + 1);
      },
    }] : []),
    { label: "Einstellungen", testID: "helm-menu-open", onTap: () => helm.setMenu(true) },
    { label: sound.on ? "Ton an" : "Ton aus", testID: "flight-sound", active: sound.on, stay: true, onTap: sound.toggle },
    { label: leave.label, testID: "flight-back", onTap: leave.go },
  ];
  /** Menus stand below dial and hologram, or beside the dial. */
  const besideTop = wide ? insets.top + 8 : insets.top + Math.max(150, corner && setup.holoPlace !== "bottom" ? 14 + corner.size : 0);
  const beside = wide ? { top: besideTop, width: 330, [mirrored ? "right" : "left"]: 180 + (mirrored ? insets.right : insets.left) }
    : { top: besideTop, left: 12, right: 12 };
  const row = insets.bottom + (wide ? 78 : 250);

  const noWarp = now.canWarp ? undefined : now.threatened ? "Kein Zeitraffer, solange Gegner da sind."
    : now.heightM < session.place.warpFloorM ? "Kein Zeitraffer in der Atmosphäre." : "Zeitraffer ab drei Kilometern Abstand zu den Stationen.";
  const chartRoom = {
    top: insets.top + space.s, right: insets.right + 10, left: insets.left + 10,
    bottom: (flying && helmOnMap ? mapBar : insets.bottom + 10),
  };
  const mapHint = setup.control === "free" ? "Voraus schieben hebt die andere Seite der Bahn, Zurück senkt sie."
    : "Bahnen ändern geht mit „Gas geben: Frei“ (☰). Sonst lenkt der Computer dagegen.";

  const computer: Panel = {
    title: berthed ? "Ziel und Blick" : "Bordcomputer",
    body: (close) => (
      <>
        {session.pilot && <Row title="Ziel">
          {[SortieStation.Carillon, SortieStation.Highwatch, SortieStation.Longshore].map((p) => (
            <TouchButton key={p} label={STATION_NAME[p]} testID={`goal-${p}`} height={40} active={now.goal === p} onTap={() => session.aimFor(p)} />
          ))}
        </Row>}
        {free && <Row title="Nase">
          {POINTINGS.map(([p, name]) => (
            <TouchButton key={name} label={name} testID={`point-${p}`} height={40} active={session.orders.pointing === p}
              onTap={() => session.order({ pointing: p })} />
          ))}
        </Row>}
        <Row title="Blick">
          {([["chase", "Von außen"], ["bridge", "Brücke"], ["nose", "Am Bug"]] as const).map(([k, name]) => (
            <TouchButton key={k} label={name} testID={`camera-${k}`} height={40} active={camera === k} onTap={() => setCamera(k)} />
          ))}
        </Row>
        {session.pilot && free && <>
          <TouchButton label={session.orders.autopilot ? "Autopilot aus" : "Autopilot"} testID="flight-autopilot" height={44}
            active={session.orders.autopilot} disabled={!now.canAutopilot && !session.orders.autopilot}
            onTap={() => {
              setLever(0);
              session.order({ autopilot: !session.orders.autopilot });
              close();
            }} />
          <Text style={styles.small}>
            {now.canAutopilot ? "Er fliegt das Gefecht oder dockt am Ziel an. Ein Finger auf die Steuerung übernimmt."
              : "Der Autopilot kann kämpfen und aus zwölf Kilometern andocken, unter 80 m/s. Hier hat er nichts zu tun."}
          </Text>
        </>}
      </>
    ),
  };
  const carded = ready && !menu && (!begun || (lost ? ended : !free && !berthed));
  // From outside the docked ship stands above the bar; from the bridge nothing gives way to it.
  const barred = manned && berthed && camera !== "bridge";
  const cover = barred ? { right: 0, bottom: bar + insets.bottom + 2 * space.s } : !carded || size.height === 0 ? undefined
    : wide ? { right: size.width + insets.right + 2 * space.m, bottom: 0 } : { right: 0, bottom: size.height + insets.bottom + space.l };
  const shown = panel === "computer" ? computer : panel === undefined ? undefined : panels[panel];

  return (
    <View style={styles.root}>
      {visible && (
        <SortieView key={picture} session={session} quality={quality} light={light} camera={camera} map={covered}
          scope={spot} cover={cover} onLook={setLooked} onScope={(long) => (long ? toggleMap() : setZoom((z) => z + 1))} onFrame={frame}
          onProblem={(text, fatal) => setProblem({ text, fatal })} onStrain={graphics.strained} onLost={graphics.lost}
          onReady={(r) => {
            renderer.current = r;
            setReady(true);
            onReady?.();
          }} />
      )}
      {visible && ready && map && (
        <FlightChartView chart={chart} room={chartRoom} narrow={flying && helmOnMap} onReady={() => setCovered(true)}
          onGoal={session.pilot ? (key) => session.aimFor(stationOf(key)!) : undefined}
          side={flying && <TouchButton icon="burn" label="Bahn ändern" testID="map-helm" width={44} height={44} active={helmOnMap} onTap={() => setHelmOnMap(!helmOnMap)} />} />
      )}
      {!ready && !problem?.fatal && (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.body}>Baut die Szene …</Text>
        </View>
      )}

      {flying && !map && (
        <HelmControls setup={setup} wide={wide} width={width} bottom={insets.bottom} throttle={throttle} onThrottle={setLever}
          note={leverNote(setup, throttle, fight.engineMPerS2)} fine={now.fine} show={guide?.show} stopping={session.stopping} onInput={thumbs} />
      )}

      <View style={[styles.top, { paddingTop: insets.top + space.s, paddingLeft: insets.left + 10, paddingRight: insets.right + 10 }]} pointerEvents="box-none">
        {manned ? (
          <HudCorner mirrored={mirrored}>
            <StatusDial speed={pace(fight.speedMPerS)} arcs={arcs} onTap={toggleFold}
              notes={map ? [] : [
                ...(notes ?? []), `Höhe ${metres(now.heightM)}`,
                berthed ? `an ${STATION_NAME[now.dockedAt!]}` : now.leaving ? "legt ab …" : now.fine ? "Feinsteuerung" : `gegen ${station ? "Station" : "Umlaufbahn"}`,
              ]} />
            <View style={[styles.beside, map && { flexDirection: "row" }]} pointerEvents="box-none">
              <TouchButton label="☰" testID="flight-menu" width={42} height={40} active={fold} onTap={toggleFold} />
              {!map && <TouchButton label={camera === "bridge" ? "Außen" : "Brücke"} testID="flight-bridge" height={40} active={camera === "bridge"} onTap={toggleBridge} />}
              {map && <TouchButton label="Karte schließen" icon="close" testID="flight-map-close" width={42} height={40} active onTap={toggleMap} />}
              {looked && !map && <TouchButton label="⟲" testID="flight-look" width={42} height={40} onTap={() => renderer.current?.resetLook()} />}
            </View>
          </HudCorner>
        ) : !menu && <TouchButton label="‹" testID="flight-back" width={42} onTap={leave.go} />}
        {manned && map && orbit && <OrbitTable orbit={orbit} />}
        {problem && <Text style={styles.problem}>{problem.text}</Text>}
      </View>

      {begun && !menu && (free || banner || warning) && (
        <View style={[styles.alarm, { top: alarmTop }]} pointerEvents="box-none">
          {guide && (
            <View style={styles.coach} testID="coach">
              <View style={styles.between}>
                <Text style={styles.coachTitle}>{guide.title}</Text>
                <Text style={styles.small}>{guide.n} von {LESSONS}</Text>
              </View>
              <Text style={styles.coachText} testID={`coach-${guide.n}`}>{guide.text}</Text>
              {guide.autopilot && (
                <TouchButton label="Autopilot" testID="coach-autopilot" height={40} disabled={!now.canAutopilot} onTap={() => {
                  setLever(0);
                  session.order({ berth: false, autopilot: true });
                }} />
              )}
            </View>
          )}
          {warning && <Text style={[styles.banner, warning.bad ? styles.bad : styles.warn]} testID="flight-alarm">{warning.text}</Text>}
          {banner && <Text style={[styles.banner, banner.bad && styles.bad]} testID="combat-banner">{banner.text}</Text>}
        </View>
      )}

      {corner && manned && (
        <View style={{ position: "absolute", left: corner.x - corner.size / 2, top: corner.y - corner.size / 2 }}>
          <PressArea size={corner.size} testID="scope-zoom" label="Hologramm: tippen ändert den Maßstab, halten öffnet die Karte"
            onTap={() => setZoom((z) => z + 1)} onLong={toggleMap} />
        </View>
      )}

      {flying && !map && (
        <View style={[styles.actions, { bottom: row }, wide && styles.middle]} pointerEvents="box-none">
          {docking && (!guide || now.berthing) && <Text style={styles.hint}>{dockHint(now)}</Text>}
          <View style={[styles.between, { alignItems: "flex-end" }]} pointerEvents="box-none">
            {docking ? <DockGauge session={session} /> : <View />}
            <View style={[styles.row, { flexWrap: "wrap", justifyContent: "flex-end" }]} pointerEvents="box-none">
              {now.canBerth && !now.threatened && (
                <TouchButton label="Andockhilfe" testID="flight-berth" height={46} active={session.orders.berth} lit={guide?.show === "berth"}
                  onTap={() => {
                    setLever(0);
                    session.order({ berth: !session.orders.berth });
                  }} />
              )}
              {session.armed && (
                <>
                  <TouchButton label={`Köder ${fight.decoysLeft}`} testID="combat-decoy" height={46} disabled={fight.decoysLeft === 0}
                    onHold={(d) => thumbs({ decoy: d })} />
                  <TouchButton label={`Rakete ${fight.tubesLeft}`} testID="flight-fire" height={46} lit={session.marked.size > 0 || guide?.show === "fire"}
                    disabled={now.targets.length === 0 || fight.tubesLeft === 0} onTap={() => session.fire()} />
                </>
              )}
            </View>
          </View>
        </View>
      )}

      {flying && map && helmOnMap && (
        <View style={[styles.mapBar, { paddingBottom: insets.bottom + 10 }]} pointerEvents="box-none"
          onLayout={(e) => setMapBar(Math.round(e.nativeEvent.layout.height) + 8)}>
          {lever ? (
            <ThrottleLever height={wide ? 150 : 200} value={throttle} note={leverNote(setup, throttle, fight.engineMPerS2)}
              testID="helm-throttle" onChange={setLever} />
          ) : <TouchButton label="Schub" testID="map-boost" height={64} onHold={(d) => thumbs({ boost: d })} />}
          <View style={styles.mapSide} pointerEvents="box-none">
            <Row title="Nase">
              {POINTINGS.slice(0, 5).map(([p, name]) => (
                <TouchButton key={name} label={name} testID={`point-${p}`} height={40} active={session.orders.pointing === p}
                  onTap={() => session.order({ pointing: p })} />
              ))}
            </Row>
            {session.alone && (
              <Row title="Zeit">
                {WARPS.map((x) => (
                  <TouchButton key={x} label={`× ${x.toLocaleString("de-DE")}`} testID={`warp-${x}`} height={40} active={session.warp === x}
                    disabled={x > 1 && !now.canWarp} onTap={() => {
                      if (x > 1) setLever(0);
                      session.setWarp(x);
                    }} />
                ))}
              </Row>
            )}
            <Text style={styles.small}>{(session.alone ? noWarp : undefined) ?? mapHint}</Text>
          </View>
        </View>
      )}

      {manned && shown && !map && (
        <View style={[styles.panel, beside]} testID={`panel-${panel}`}>
          <View style={styles.between}>
            <Text style={styles.title}>{shown.title}</Text>
            <TouchButton label="✕" testID="panel-close" width={42} height={36} onTap={() => setPanel(undefined)} />
          </View>
          {shown.body(() => setPanel(undefined))}
        </View>
      )}

      {manned && fold && (
        <FlightMenu arcs={arcs} items={items} setup={setup} onSetup={helm.change} onClose={() => setFold(false)} style={beside}
          maxHeight={height - besideTop - insets.bottom - 12} />
      )}

      {manned && berthed && !map && (
        <View style={[styles.cardBox, { paddingBottom: insets.bottom + space.s }]} pointerEvents="box-none">
          <View style={styles.berth} testID="flight-berth-bar" onLayout={(e) => setBar(Math.round(e.nativeEvent.layout.height))}>
            {berth?.(openPanel)}
          </View>
        </View>
      )}

      {carded && (
        <View style={[styles.cardBox, { paddingBottom: insets.bottom + space.l }, wide && [styles.cardAside, { paddingRight: insets.right + space.m }]]}
          pointerEvents="box-none">
          <View style={styles.card} testID="flight-card" onLayout={(e) => {
            const l = e.nativeEvent.layout;
            setSize({ width: Math.round(l.width), height: Math.round(l.height) });
          }}>{card}</View>
        </View>
      )}
      {menu && <HelmMenu setup={setup} graphics={graphics} onChange={helm.change} onClose={() => helm.setMenu(false)} bottom={insets.bottom} />}
    </View>
  );
}
