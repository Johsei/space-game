// Everything on the screen while flying (AP-20, AP-21, AP-27): picture, gauges, controls, menus.
// The practice flight and the rooms share it; what differs comes in through the props. The core
// decides everything; this shows it and passes on thumbs, keys and gamepad.
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { alerts } from "@/combat/damage";
import { headline } from "@/combat/words";
import { BattlePanel } from "@/components/battle-panel";
import { FlightChartView } from "@/components/flight-chart";
import { type Arc, DialNotes, FlightMenu, HudCorner, type MenuItem, MissileRack, StatusDial } from "@/components/flight-hud";
import { BowCamera, DockGauge, flightStyles as styles, OrbitTable, Row } from "@/components/flight-parts";
import { FrameRate } from "@/components/frame-rate";
import { EngineLever, HelmControls, type LeverProps } from "@/components/helm-controls";
import { HelmMenu } from "@/components/helm-menu";
import { WalkControls } from "@/components/walk-controls";
import { SortieView } from "@/components/sortie-view";
import { Scroll } from "@/components/scroll";
import { StealthGauge } from "@/components/stealth-gauge";
import { TargetPanel } from "@/components/target-panel";
import { Named, PressArea, TouchButton } from "@/components/touch-controls";
import type { CombatEvent } from "@/core/combat";
import { factsOf, type SortieOrbit, SortiePhase, SortiePointing, SortieBody, SortieReference, type SortieStation, ShipWatch, standingLimitMPerS2 } from "@/core/sortie";
import { FlightChart } from "@/flight/chart";
import { contactOf, hailed, stationKey, stationOf, STATIONS_AT } from "@/flight/contacts";
import type { Flight } from "@/flight/flight";
import { coach, LESSONS } from "@/flight/lesson";
import { WARPS } from "@/flight/sortie";
import { advise, hunted } from "@/flight/stealth";
import { figureOf, type HelmSetup } from "@/flight/setup";
import { scopeSpot, useHelm } from "@/flight/use-helm";
import type { FlightSound } from "@/flight/use-sound";
import { inG } from "@/flight/walk";
import { alarm, clearance, dockHint, metres, pace, pointings, STATION_NAME } from "@/flight/words";
import { usePageSize } from "@/page-size";
import type { SortieRenderer } from "@/probe3d/sortie";
import type { LightKey } from "@/probe3d/stage";
import { colors, space } from "@/theme";
import type { Graphics } from "@/use-quality";

/** From this chance to hit on the guns are worth their heat: their button lights up. */
const WORTH_IT = 0.05;
const REFERENCE = { auto: SortieReference.Auto, orbit: SortieReference.Orbit, station: SortieReference.Station };

export interface Banner {
  text: string;
  bad: boolean;
}

/** A menu that opens over the picture. */
export interface Panel {
  /** Takes more room beside the dial on a phone held sideways. */
  broad?: boolean;
  title: string;
  /** `open` goes on to another one. */
  body: (close: () => void, open: (panel: string) => void) => ReactNode;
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
  /** The same place while the ship is on a passage. */
  voyage?: ReactNode;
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

/** So long after the first picture the map is made ready, and so long are the pauses between its pieces, ms. */
const [MAP_AHEAD_MS, PAUSE_MS] = [2500, 120];

export function FlightDeck({
  session, begun, visible, graphics, light, sound, card, berth, voyage, leave, items: more, panels, notes, status, tell, onFrame, onReady,
}: FlightDeckProps) {
  const { quality, picture } = graphics;
  const insets = useSafeAreaInsets();
  const { width, height } = usePageSize();
  const wide = width > height;
  const [ready, setReady] = useState(false);
  /** The test of the device runs, and nobody needs to see it. */
  const [trying, setTrying] = useState(false);
  const [, redraw] = useState(0);
  /** Hunters are farther away than what one fights. */
  const [zoom, setZoom] = useState(session.hunt ? 1 : 0);
  const [map, setMap] = useState(false);
  /** The map has its picture: that of the flight can rest. */
  const [covered, setCovered] = useState(false);
  /** The map is built before anybody asks for it. */
  const [ahead, setAhead] = useState(false);
  /** Lever, nose and time over the map. */
  const [helmOnMap, setHelmOnMap] = useState(false);
  const [listed, setListed] = useState(false);
  const [mapBar, setMapBar] = useState(0);
  const [looked, setLooked] = useState(false);
  const [ended, setEnded] = useState(false);
  const [panel, setPanel] = useState<string>();
  const [fold, setFold] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [bar, setBar] = useState(0);
  const [targetHeight, setTargetHeight] = useState(0);
  const [orbit, setOrbit] = useState<SortieOrbit>();
  const [banner, setBanner] = useState<Banner>();
  const [problem, setProblem] = useState<{ text: string; fatal: boolean }>();
  const renderer = useRef<SortieRenderer>(undefined);
  const clock = useRef({ shown: 0, banner: 0, orbit: 0 });

  // A new picture has to be built after hiding the screen, changing the quality or losing the old one.
  useEffect(() => () => {
    setReady(false);
    setTrying(false);
    renderer.current = undefined;
  }, [visible, picture]);

  useEffect(() => {
    setBanner(undefined);
    setOrbit(undefined);
  }, [session]);
  // The flight has the first word: once it runs calmly the map is made ready, piece by piece (AP-58).
  useEffect(() => {
    if (!ready || !visible) return;
    const t = setTimeout(() => setAhead(quality !== "low"), MAP_AHEAD_MS);
    return () => {
      clearTimeout(t);
      setAhead(false);
    };
  }, [ready, visible, quality]);
  const threat = useRef(false);
  threat.current = session.now.threatened;
  const moment = async () => {
    do await new Promise((r) => setTimeout(r, PAUSE_MS));
    while (threat.current);
  };
  const chart = useMemo(() => new FlightChart(session, light), [session, light]);

  const helm = useHelm(session, visible && !session.onFoot, (code) => {
    if (code === "KeyM") toggleMap();
    else if (code === "KeyC") toggleBridge();
    else if (code === "KeyB") session.order({ berth: !session.orders.berth });
    else if (code === "KeyN") session.align();
    else if (code === "KeyH") hail();
    else if (code === "KeyP") session.order({ autopilot: !session.orders.autopilot });
    else return false;
    return true;
  });
  const { setup, menu, lever, throttle, setLever, thumbs } = helm;
  const named = setup.names || session.lesson !== undefined;
  session.orders.reference = REFERENCE[setup.reference];
  if (session.alone) session.figure = figureOf(setup.figure, "");
  const camera = setup.view;
  const setCamera = (view: HelmSetup["view"]) => helm.look({ view });
  const toggleBridge = () => setCamera(camera === "bridge" ? "chase" : "bridge");

  const now = session.now;
  const hail = () => {
    const station = session.pilot ? hailed(session) : undefined;
    if (station !== undefined) session.ask(station);
  };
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

  // On a passage nothing is held: else it would push on at the end. There the station is to hand.
  const bound = useRef<SortieStation>(undefined);
  const goal = now.passage?.goal;
  useEffect(() => {
    if (goal !== undefined) {
      setLever(0);
      setPanel(undefined);
      session.pick(undefined);
      session.order({ autopilot: false, berth: false, pointing: SortiePointing.Free });
      bound.current = goal;
    } else if (bound.current !== undefined) {
      if (session.now.nearStation && STATIONS_AT[session.now.body].includes(bound.current)) {
        session.aimFor(bound.current);
        setBanner({ text: `${STATION_NAME[bound.current]} liegt vor dir`, bad: false });
        clock.current.banner = performance.now() + 4000;
      }
      bound.current = undefined;
    }
  }, [goal, session]);

  // Back at the helm the lever is where the engine is.
  const left = useRef<ShipWatch>(undefined);
  if (session.onFoot) left.current = now.foot.watch;
  useEffect(() => {
    if (session.onFoot || left.current === undefined) return;
    if (left.current === ShipWatch.Alone || left.current === ShipWatch.Stop) setLever(0);
    left.current = undefined;
  }, [session.onFoot]);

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
    if (!session.onFoot) helm.poll(t);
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

  const docking = begun && free && !session.onFoot && !menu && !map && !now.threatened && now.guided;
  // Right before the port the camera at the bow takes the place of the hologram.
  const place = scopeSpot({ ...setup, holo: "small", holoPlace: setup.holoPlace === "left" ? "left" : "right" }, width, height, insets, 0)!;
  const bowSize = { width: Math.round(place.size * 1.16), height: Math.round(place.size * 0.8) };
  const bow = docking && setup.bowCamera ? {
    ...bowSize, x: Math.round(setup.holoPlace === "left" ? insets.left + 8 : width - insets.right - 8 - bowSize.width), y: insets.top + 8,
  } : undefined;
  const spot = map || !begun || (bow && camera !== "bridge") ? undefined : scopeSpot(setup, width, height, insets, zoom);
  // On the bridge the hologram stands in the room, not in a corner of the screen.
  const corner = camera === "bridge" || session.onFoot ? undefined : spot;
  const station = session.orders.reference === SortieReference.Station
    || (session.orders.reference === SortieReference.Auto && now.nearStation);
  /** Somebody is at work, and nothing covers the screen. */
  const manned = ready && begun && (free || berthed) && !menu;
  /** Out of the seat: nothing that steers the ship is within reach. */
  const onFoot = session.onFoot;
  const weighs = ({ x, y, z }: typeof now.foot.weight) => Math.hypot(x, y, z);
  const heavy = weighs(now.foot.weight);
  const getUp = () => {
    // As it is by now, not as it was when this was drawn
    const { canStand, weight } = session.now.foot;
    if (!canStand) {
      setBanner({ text: `Bei ${inG(weighs(weight))} steht niemand auf – höchstens ${inG(standingLimitMPerS2())}`, bad: true });
      clock.current.banner = performance.now() + 2600;
      return;
    }
    // The lever stays where it is: the ship goes on as it was left.
    setPanel(undefined);
    setFold(false);
    session.getUp();
  };
  /** The computer flies all the way: there is nothing to steer. */
  const carried = free && session.carried;
  const flying = manned && free && !onFoot && !carried;
  /** Until the ship is safe. */
  const hunt = flying && session.hunt?.doneS === undefined ? session.hunt : undefined;
  const advice = hunt && advise(session, hunt, setup);
  /** Whoever shoots now gives the ship away. */
  const unseen = hunt !== undefined && !hunted(hunt);
  // The way through the hunters takes minutes: where it would lead in an hour does not matter.
  const warning = !begun ? undefined : free ? status ?? alarm(now, hunt ? undefined : orbit) : berthed ? status : undefined;
  const guide = flying && !map && session.lesson ? coach(session, session.lesson, setup, keyboard) : undefined;
  const hint = docking && (!guide || now.berthing) ? dockHint(now, bow !== undefined) : undefined;
  const contact = flying && !map && !hunt && session.picked !== undefined && (!guide || guide.show === "ask" || session.seeks) ? contactOf(session, session.picked) : undefined;
  // What is chosen says so itself.
  const heard = flying && !map && !docking && !now.threatened && !(contact && session.seeks) ? clearance(now) : undefined;
  const heading = flying ? session.heading : undefined;
  const mirrored = setup.holo !== "off" && setup.holoPlace === "left";
  /** What stands in the corner with the hologram, and beside it (below it on a narrow phone) what is chosen. */
  const box = bow ? { width: bow.width, height: bow.height + 38 } : corner && setup.holoPlace !== "bottom" ? { width: corner.size, height: corner.size } : { width: 0, height: 10 };
  const edge = mirrored ? insets.left : insets.right;
  const rig = (flying || (manned && carried && !onFoot)) && !map && camera === "chase";
  const targetAt = wide ? { top: insets.top + 8 + (box.width ? 0 : 10), side: edge + (box.width ? box.width + 18 : rig ? 60 : 12), width: 158 }
    : { top: insets.top + 14 + box.height, side: edge + (rig ? 58 : 12), width: 150 };
  const targetEnd = contact ? targetAt.top + targetHeight + 6 : 0;
  // On a narrow phone it stands below the buttons beside the dial: four of them once one can get up.
  const alarmTop = Math.max(targetEnd, onFoot && !map ? insets.top + 100 : map ? insets.top + (wide ? 12 : 210)
    : insets.top + (wide ? 12 : Math.max(session.armed && session.mayWalk && (camera === "bridge" || now.intruders) ? 210 : 150, corner && setup.holoPlace !== "bottom" ? 16 + corner.size : 0)));
  /** Beside the buttons at the dial, before the hologram. */
  const canStand = (camera === "bridge" || berthed || now.intruders) && !onFoot && session.mayWalk;
  const taken = 132 + 52 * [true, canStand, true, session.armed && flying, looked || (rig && setup.cameraFree)].filter(Boolean).length;
  const between = mirrored ? { left: insets.left + 190, right: insets.right + taken } : { left: insets.left + taken, right: insets.right + 190 };
  const need = alerts(fight);
  const arcs: Arc[] = [
    { key: "hull", name: "Hülle", value: fight.hull, alert: need.hull ?? (fight.hull < 0.35 ? `Hülle ${Math.round(fight.hull * 100)} %` : undefined) },
    { key: "tank", name: "Tank", value: fight.fuel, alert: fight.fuel <= 0 ? "Tank leer" : fight.fuel < 0.2 ? `Tank ${Math.round(fight.fuel * 100)} %` : need.tank },
    { key: "crew", name: "Crew", value: 1 - fight.strain, alert: need.crew ?? (fight.exhausted ? "Crew: Pause" : undefined) },
    ...(session.armed ? [{
      key: "guns" as const, name: session.guns ? "PDC" : "PDC aus", value: session.guns ? 1 - fight.heat : 0, alert: fight.overheated ? "PDC heiß" : undefined,
    }] : []),
  ];
  const rack = session.armed ? <MissileRack tubes={factsOf(now.model).tubes.length} loaded={fight.tubesLeft} loading={fight.tubeLoading} stock={fight.stock} /> : undefined;
  const openPanel = (p: string | undefined) => {
    setFold(false);
    setPanel(p);
  };
  const toggleFold = () => {
    setPanel(undefined);
    setFold(!fold);
  };
  const items: MenuItem[] = [
    { icon: map ? "ship" : "map", label: map ? "Zum Schiff" : "Karte", testID: "flight-map", active: map, onTap: toggleMap },
    ...(map ? [] : [{
      icon: "computer" as const, label: berthed ? "Ziel und Blick" : session.orders.autopilot ? "Autopilot an" : "Computer", testID: "flight-computer",
      active: session.orders.autopilot || session.orders.pointing !== SortiePointing.Free, onTap: () => openPanel("computer"),
    }, ...more(openPanel)]),
    ...(session.armed ? [{
      icon: "helmet" as const, label: "Crew und Schäden", testID: "flight-battle", active: panel === "battle", onTap: () => openPanel("battle"),
    }, {
      icon: "gun" as const, label: session.guns ? "PDC aktiv" : "PDC aus", testID: "flight-pdc", active: session.guns, stay: true, onTap: () => {
        session.guns = !session.guns;
        redraw((n) => n + 1);
      },
    }] : []),
    { icon: "settings", label: "Einstellungen", testID: "helm-menu-open", onTap: () => helm.setMenu(true) },
    { icon: sound.on ? "sound" : "mute", label: sound.on ? "Ton an" : "Ton aus", testID: "flight-sound", active: sound.on, stay: true, onTap: sound.toggle },
    { icon: "door", label: leave.label, testID: "flight-back", onTap: leave.go },
  ];
  /** Menus stand below dial and hologram, or beside the dial. */
  const besideTop = wide ? insets.top + 8 : insets.top + Math.max(150, corner && setup.holoPlace !== "bottom" ? 14 + corner.size : 0);
  const beside = wide ? { top: besideTop, width: 330, [mirrored ? "right" : "left"]: 180 + (mirrored ? insets.right : insets.left) }
    : { top: besideTop, left: 12, right: 12 };
  /** Room for them down to the edge; what is longer scrolls. */
  const below = height - besideTop - insets.bottom - 12 - (berthed && !onFoot && !map ? bar + space.s : 0);
  /** Above the row of symbols between the sticks. */
  const row = insets.bottom + (heading !== undefined ? 52 : 0) + (wide ? 78 : setup.roll ? 274 : 250);
  const engine: LeverProps = {
    setup, view: fight, throttle, onThrottle: helm.grab, onStop: helm.stop, stopping: session.stopping,
    auto: session.orders.autopilot || session.orders.berth, show: guide?.show ?? advice?.show,
  };
  /** Where the computer holds the nose, if it does. */
  const held = session.orders.pointing === SortiePointing.Free ? undefined
    : pointings(now.body).find(([p]) => p === session.orders.pointing)?.[1] ?? "auf Ziel";
  const dialNotes = map ? [] : [
    ...(notes ?? []), `Höhe ${metres(now.heightM)}`,
    berthed ? `an ${STATION_NAME[now.dockedAt!]}` : carried ? `gegen ${now.body === SortieBody.Moon ? "den Mond" : "die Erde"}` : now.leaving ? "legt ab …" : now.fine ? "Feinsteuerung" : `gegen ${station ? "Station" : "Umlaufbahn"}`,
    ...(held && free ? [`Nase: ${held}`] : []),
  ];

  const noWarp = now.canWarp ? undefined : now.threatened ? "Kein Zeitraffer, solange Gegner da sind."
    : now.body === SortieBody.Earth && now.heightM < session.place.warpFloorM ? "Kein Zeitraffer in der Atmosphäre."
      : now.body === SortieBody.Moon && now.heightM < session.place.moonWarpFloorM ? "Kein Zeitraffer so dicht über dem Mond." : "Zeitraffer ab drei Kilometern Abstand zu den Stationen.";
  // Across the screen the directory of the map needs the corner of the dial.
  const reading = wide && map && listed;
  const chartRoom = {
    top: insets.top + space.s, right: insets.right + 10, left: insets.left + 10,
    bottom: (flying && helmOnMap ? mapBar : insets.bottom + 10),
  };
  const mapHint = setup.control === "free" ? "Voraus schieben hebt die andere Seite der Bahn, Zurück senkt sie."
    : "Bahnen ändern geht mit „Gas geben: Frei“ (im Menü). Sonst lenkt der Computer dagegen.";

  const computer: Panel = {
    title: berthed ? "Ziel und Blick" : "Bordcomputer",
    body: (close) => (
      <>
        {session.pilot && <Row title="Ziel">
          {STATIONS_AT[now.body].map((p) => (
            <TouchButton key={p} label={STATION_NAME[p]} testID={`goal-${p}`} height={40} active={session.picked === stationKey(p)}
              onTap={() => (session.picked === stationKey(p) ? session.pick(undefined) : session.aimFor(p))} />
          ))}
        </Row>}
        {free && <Row title="Nase">
          {pointings(now.body).map(([p, name]) => (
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
  const barred = manned && (berthed || carried) && !onFoot && camera !== "bridge";
  const cover = barred ? { right: 0, bottom: bar + insets.bottom + 2 * space.s } : !carded || size.height === 0 ? undefined
    : wide ? { right: size.width + insets.right + 2 * space.m, bottom: 0 } : { right: 0, bottom: size.height + insets.bottom + space.l };
  const battle: Panel = { title: "Gefechtsstand", body: () => <BattlePanel session={session} doses={!session.lasting} /> };
  const shown = panel === "computer" ? computer : panel === "battle" ? battle : panel === undefined ? undefined : panels[panel];

  return (
    <Named value={named}>
    <View style={styles.root}>
      {visible && (
        <SortieView key={picture} session={session} quality={quality} full={graphics.full} profile={graphics.profile} light={light} camera={camera} free={setup.cameraFree} map={covered}
          scope={spot} bow={bow} cover={cover} onLook={setLooked} onScope={(long) => (long ? toggleMap() : setZoom((z) => z + 1))} onFrame={frame}
          onProblem={(text, fatal) => setProblem({ text, fatal })} onStrain={graphics.strained} onLost={graphics.lost}
          onReady={(r) => {
            renderer.current = r;
            const go = () => {
              setReady(true);
              onReady?.();
            };
            if (!graphics.untested) go();
            else {
              setTrying(true);
              void r.tryOnBridge(camera).catch(() => undefined).then((found) => {
                // Gone meanwhile, or a plainer picture is being built and will be tested in turn.
                if (renderer.current !== r) return;
                setTrying(false);
                if (found) graphics.tested(found);
                if (found?.fits !== false) go();
              });
            }
          }} />
      )}
      {visible && ready && (map || ahead) && (
        <FlightChartView chart={chart} open={map} pause={moment} room={chartRoom} onList={setListed} narrow={flying && helmOnMap} onShown={() => setCovered(true)}
          onGoal={session.pilot ? (key) => session.aimFor(stationOf(key)!) : undefined}
          onAlign={flying ? () => session.align() : undefined}
          onAsk={session.pilot && flying ? (key) => session.ask(stationOf(key)!) : undefined}
          onTravel={session.travels ? (s) => {
            closeMap();
            session.travel(s);
          } : undefined}
          side={flying && <TouchButton icon="burn" label="Bahn ändern" testID="map-helm" width={44} height={44} active={helmOnMap} onTap={() => setHelmOnMap(!helmOnMap)} />} />
      )}
      {!ready && !problem?.fatal && (
        <View style={[styles.loading, trying && { backgroundColor: colors.background }]} pointerEvents="none">
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.body} testID={trying ? "graphics-trying" : undefined}>{trying ? "Probiert einmal aus, was dein Gerät schafft …" : "Baut die Szene …"}</Text>
        </View>
      )}

      {flying && !map && (
        <HelmControls {...engine} wide={wide} width={width} height={height} bottom={insets.bottom} fine={now.fine} onInput={thumbs} marked={<>
          {docking && !setup.bowCamera && (
            <TouchButton icon="camera" label="Bugkamera" testID="bow-open" height={46} onTap={() => helm.change({ ...setup, bowCamera: true })} />
          )}
          {!hunt && session.mayWalk && session.prey !== undefined && ([["pod", "Enterkapsel", true], ["suit", "Enteranzug", false]] as const).map(([icon, name, pod]) => (
            <TouchButton key={icon} icon={icon} label={name} testID={`board-${icon}`} height={46} fight disabled={now.readyS > 0}
              count={now.readyS > 0 ? Math.ceil(now.readyS) : undefined} onTap={() => {
                setLever(0);
                setPanel(undefined);
                session.goOver(session.prey!, pod);
              }} />
          ))}
          {heading !== undefined && (
            <TouchButton icon="align" label="Ausrichten" testID="flight-align" height={46} active={session.orders.pointing === SortiePointing.Mark} onTap={() => session.align()} />
          )}
        </>}>
          {now.canBerth && !now.threatened && (
            <TouchButton icon="dock" label="Andockhilfe" testID="flight-berth" height={46} active={session.orders.berth} lit={guide?.show === "berth"}
              onTap={() => {
                setLever(0);
                session.order({ berth: !session.orders.berth });
              }} />
          )}
          {session.armed && (
            <>
              <TouchButton icon="decoy" label="Köder" count={fight.decoysLeft} testID="combat-decoy" height={46} fight disabled={fight.decoysLeft === 0}
                onHold={(d) => thumbs({ decoy: d })} />
              <TouchButton icon="gun" label="PDC feuern" testID="flight-guns" height={46} fight lit={fight.aim?.ready && fight.aim.chance > WORTH_IT && !unseen} disabled={fight.overheated}
                onHold={(d) => thumbs({ fire: d })} />
              {!hunt && <TouchButton icon="missile" label="Rakete" count={fight.tubesLeft} testID="flight-fire" height={46} fight
                lit={session.marked.size > 0 || guide?.show === "fire"}
                disabled={fight.tubesLeft === 0 || (session.lesson !== undefined && now.targets.length === 0)} onTap={() => session.fire()} />}
            </>
          )}
        </HelmControls>
      )}

      <View style={[styles.top, { paddingTop: insets.top + space.s, paddingLeft: insets.left + 10, paddingRight: insets.right + 10 }]} pointerEvents="box-none">
        {manned ? (
          <HudCorner mirrored={mirrored}>
            {(!onFoot || map) && !reading && <StatusDial speed={pace(fight.speedMPerS)} arcs={arcs} onTap={toggleFold} rack={rack} notes={wide ? undefined : dialNotes} />}
            <View style={{ gap: 6 }} pointerEvents="box-none">
              <View style={[styles.beside, (map || wide) && { flexDirection: "row" }]} pointerEvents="box-none">
                <TouchButton icon="menu" label="Menü" testID="flight-menu" active={fold} onTap={toggleFold} />
                {!map && canStand && <TouchButton icon="stand" label="Aufstehen" testID="walk-stand" lit={now.intruders} barred={now.foot.canStand ? undefined : inG(heavy)} onTap={getUp} />}
                {!map && !onFoot && <TouchButton icon={camera === "bridge" ? "outside" : "bridge"} label={camera === "bridge" ? "Außen" : "Brücke"} testID="flight-bridge" onTap={toggleBridge} />}
                {map && <TouchButton icon="close" label="Karte schließen" testID="flight-map-close" active onTap={toggleMap} />}
                {session.armed && flying && !map && (
                  <TouchButton icon="helmet" label="Gefechtsstand" testID="flight-battle-open" active={panel === "battle"}
                    onTap={() => openPanel(panel === "battle" ? undefined : "battle")} />
                )}
                {(looked || (rig && setup.cameraFree)) && !map && !onFoot && <TouchButton icon="centre" label="Geradeaus" testID="flight-look" onTap={() => renderer.current?.resetLook()} />}
              </View>
              {wide && !reading && (!onFoot || map) && <DialNotes notes={dialNotes} arcs={arcs} />}
              {wide && map && orbit && !reading && !hunt && !carried && <OrbitTable orbit={orbit} body={now.body} />}
            </View>
          </HudCorner>
        ) : !menu && <TouchButton icon="back" label="Zurück" testID="flight-back" onTap={leave.go} />}
        {manned && map && orbit && !wide && !hunt && !carried && <OrbitTable orbit={orbit} body={now.body} />}
        {problem && <Text style={styles.problem}>{problem.text}</Text>}
      </View>

      {begun && !menu && (free || banner || warning) && (
        <View style={[styles.alarm, { top: alarmTop }, wide && !map && !onFoot && !guide && between, !wide && rig && !guide && { [mirrored ? "left" : "right"]: 46 }]} pointerEvents="box-none">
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
          {hunt && <StealthGauge hunt={hunt} advice={advice!} brief={map} />}
          {warning && <Text style={[styles.banner, warning.bad ? styles.bad : "calm" in warning && warning.calm ? styles.calm : styles.warn]} testID="flight-alarm">{warning.text}</Text>}
          {heard && (
            <View style={styles.clearance} testID="flight-clearance" pointerEvents="none">
              <View style={[styles.lampOf, { backgroundColor: { wait: colors.warn, good: colors.good, bad: "#ff7a6b" }[heard.tone] }]} />
              <Text style={styles.value}>{heard.text}</Text>
            </View>
          )}
          {banner && <Text style={[styles.banner, banner.bad && styles.bad]} testID="combat-banner">{banner.text}</Text>}
        </View>
      )}

      {manned && onFoot && !map && (
        <WalkControls session={session} where={renderer.current?.whereabouts ?? ""} top={insets.top} bottom={insets.bottom} right={insets.right} wide={wide}
          onTurn={(dx, dy) => renderer.current?.turnHead(dx, dy)} />
      )}

      {bow && manned && (
        <View style={{ position: "absolute", left: bow.x, top: bow.y }} pointerEvents="box-none">
          <BowCamera session={session} width={bow.width} height={bow.height} onClose={() => helm.change({ ...setup, bowCamera: false })} />
        </View>
      )}

      {contact && (
        <TargetPanel session={session} contact={contact} right={!mirrored} width={targetAt.width} lit={guide?.show === "ask"} onHeight={setTargetHeight}
          style={{ top: targetAt.top, [mirrored ? "left" : "right"]: targetAt.side }} />
      )}
      {rig && (
        <View style={{ position: "absolute", top: insets.top + 14 + box.height, [mirrored ? "left" : "right"]: edge + 10 }}>
          <TouchButton icon={setup.cameraFree ? "cameraFree" : "cameraShip"} label={setup.cameraFree ? "Kamera frei" : "Kamera am Schiff"} testID="flight-rig" width={40} height={38}
            active={setup.cameraFree} onTap={() => {
              helm.look({ cameraFree: !setup.cameraFree });
              setBanner({ text: setup.cameraFree ? "Kamera folgt dem Schiff" : "Kamera frei: Das Schiff dreht sich unter ihr", bad: false });
              clock.current.banner = performance.now() + 1800;
            }} />
        </View>
      )}

      {corner && manned && (
        <View style={{ position: "absolute", left: corner.x - corner.size / 2, top: corner.y - corner.size / 2 }}>
          <PressArea size={corner.size} testID="scope-zoom" label="Hologramm: tippen ändert den Maßstab, halten öffnet die Karte"
            onTap={() => setZoom((z) => z + 1)} onLong={toggleMap} />
        </View>
      )}

      {docking && (
        wide ? <>
          {/* Beside the station, not in front of it */}
          {!bow && <View style={[styles.actions, { top: insets.top + 90 }]} pointerEvents="none"><DockGauge session={session} /></View>}
          {hint && <View style={[styles.actions, styles.middle, { bottom: row }]} pointerEvents="none"><Text style={styles.hint}>{hint}</Text></View>}
        </> : <View style={[styles.actions, { bottom: row }]} pointerEvents="none">{bow ? hint && <Text style={styles.hint}>{hint}</Text> : <DockGauge session={session} hint={hint} />}</View>
      )}

      {flying && map && helmOnMap && (
        <View style={[styles.mapBar, { paddingBottom: insets.bottom + 10 }]} pointerEvents="box-none"
          onLayout={(e) => setMapBar(Math.round(e.nativeEvent.layout.height) + 8)}>
          <View style={{ gap: 6 }} pointerEvents="box-none">
            {!lever && <TouchButton icon="burn" label="Vollschub" testID="map-boost" width={56} height={64} onHold={(d) => thumbs({ boost: d })} />}
            <EngineLever {...engine} height={wide ? 180 : 230} />
          </View>
          <View style={styles.mapSide} pointerEvents="box-none">
            <Row title="Nase">
              {pointings(now.body).slice(0, 5).map(([p, name]) => (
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
        <View style={[styles.panel, beside, shown.broad && wide && { width: Math.min(560, width - 192 - insets.left - insets.right), maxWidth: 560 }, { maxHeight: below }]} testID={`panel-${panel}`}>
          <View style={styles.between}>
            <Text style={styles.title}>{shown.title}</Text>
            <TouchButton icon="close" label="Schließen" testID="panel-close" height={40} onTap={() => setPanel(undefined)} />
          </View>
          <Scroll contentContainerStyle={{ gap: space.m }}>{shown.body(() => setPanel(undefined), setPanel)}</Scroll>
        </View>
      )}

      {manned && fold && (
        <FlightMenu arcs={arcs} items={items} setup={setup} onSetup={helm.change} onClose={() => setFold(false)} style={beside}
          maxHeight={below} />
      )}

      {manned && (berthed || carried) && !onFoot && !map && (
        <View style={[styles.cardBox, { paddingBottom: insets.bottom + space.s }]} pointerEvents="box-none">
          <View style={styles.berth} testID="flight-berth-bar" onLayout={(e) => setBar(Math.round(e.nativeEvent.layout.height))}>
            {carried ? voyage : berth?.(openPanel)}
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
      {visible && ready && setup.frameRate && <FrameRate top={insets.top + 2} right={insets.right + 6} />}
      {menu && <HelmMenu setup={setup} graphics={graphics} onChange={helm.change} onClose={() => helm.setMenu(false)} bottom={insets.bottom} />}
    </View>
    </Named>
  );
}
