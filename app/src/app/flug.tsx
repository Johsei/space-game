// One flight near the Earth (AP-20, AP-21): leave the station, dock, fight, change the orbit.
// The core decides everything (sim::sortie); this screen shows gauges and passes on thumbs,
// keys and gamepad. Practice only: it has nothing to do with the game's save.
import { router, useFocusEffect } from "expo-router";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CombatSound } from "@/combat/sound";
import { headline } from "@/combat/words";
import { type Arc, FlightMenu, HudCorner, type MenuItem, StatusDial } from "@/components/flight-hud";
import { HelmControls } from "@/components/helm-controls";
import { HelmMenu } from "@/components/helm-menu";
import { SortieView } from "@/components/sortie-view";
import { ThrottleLever, TouchButton } from "@/components/touch-controls";
import type { CombatEvent } from "@/core/combat";
import { SortieAttack, type SortieOrbit, SortiePhase, SortiePointing, SortiePort, SortieReference, SortieStart } from "@/core/sortie";
import { SortieSession, WARPS } from "@/flight/sortie";
import { leverNote, scopeSpot, useHelm } from "@/flight/use-helm";
import { alarm, dockHint, duration, ENDS, metres, pace, POINTINGS, PORT_NAME } from "@/flight/words";
import { bestQuality, type QualityKey } from "@/probe3d/quality";
import type { CameraKey, SortieRenderer } from "@/probe3d/sortie";
import type { LightKey } from "@/probe3d/stage";
import { loadSave, loadSettings, storeSettings } from "@/save";
import { colors, space } from "@/theme";

const LIGHTS: [LightKey, string][] = [["day", "Tag"], ["dawn", "Morgen"], ["night", "Nacht"]];
const QUALITIES: [QualityKey, string][] = [["low", "Niedrig"], ["medium", "Mittel"], ["high", "Hoch"]];
const REFERENCE = { auto: SortieReference.Auto, orbit: SortieReference.Orbit, station: SortieReference.Station };

/** Any number will do as a seed; the core turns it into the course of the attacks. */
const newFlight = (start: SortieStart) => new SortieSession(Math.floor(Math.random() * 2 ** 31), start);

type Panel = "computer" | "enemies" | undefined;

export default function FlightScreen() {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const wide = width > height;
  const [shipName] = useState(() => loadSave()?.setup.shipName ?? "Lichtbote");
  const [session, setSession] = useState(() => newFlight(SortieStart.Docked));
  const [quality, setQuality] = useState<QualityKey>(
    () => loadSettings().graphics ?? bestQuality(typeof navigator !== "undefined" && "gpu" in navigator));
  const [light, setLight] = useState<LightKey>("day");
  const [ready, setReady] = useState(false);
  const [begun, setBegun] = useState(false);
  const [, redraw] = useState(0);
  const [zoom, setZoom] = useState(0);
  const [map, setMap] = useState(false);
  const [camera, setCamera] = useState<CameraKey>("chase");
  const [looked, setLooked] = useState(false);
  const [panel, setPanel] = useState<Panel>();
  const [fold, setFold] = useState(false);
  const [orbit, setOrbit] = useState<SortieOrbit>();
  const [banner, setBanner] = useState<{ text: string; bad: boolean }>();
  const [problem, setProblem] = useState<{ text: string; fatal: boolean }>();
  const [sound, setSound] = useState(true);
  const audio = useRef<CombatSound>(undefined);
  const renderer = useRef<SortieRenderer>(undefined);
  const clock = useRef({ shown: 0, banner: 0, orbit: 0 });

  // Tabs stay mounted when left. Without the picture the flight stands still.
  const [visible, setVisible] = useState(true);
  useFocusEffect(useCallback(() => {
    setVisible(true);
    return () => {
      setVisible(false);
      setReady(false);
      renderer.current = undefined;
      audio.current?.dispose();
      audio.current = undefined;
    };
  }, []));

  useEffect(() => {
    session.onChange = () => redraw((n) => n + 1);
  }, [session]);

  const helm = useHelm(session, visible, (code) => {
    if (code === "KeyM") toggleMap();
    else if (code === "KeyC") setCamera(camera === "chase" ? "nose" : "chase");
    else if (code === "KeyB") session.order({ berth: !session.orders.berth });
    else if (code === "KeyP") session.order({ autopilot: !session.orders.autopilot });
    else return false;
    return true;
  });
  const { setup, menu, lever, throttle, setLever, thumbs } = helm;
  session.orders.reference = REFERENCE[setup.reference];

  const now = session.now;
  const { fight, phase } = now;
  const free = phase === SortiePhase.Free;
  const docked = phase === SortiePhase.Docked;

  // Docked or lost: nothing keeps burning, and the ship is what there is to see.
  useEffect(() => {
    if (free) return;
    setLever(0);
    setMap(false);
    setFold(false);
    setPanel(undefined);
  }, [free]);

  const toggleMap = () => {
    setPanel(undefined);
    if (map) session.setWarp(1);
    setMap(!map);
  };

  /** Sound may only start from a tap. */
  const wake = () => {
    try {
      audio.current ??= new CombatSound();
    } catch {
      // No sound here; the flight works without.
    }
  };

  const begin = (start: SortieStart) => {
    wake();
    setBegun(true);
    setBanner(undefined);
    setOrbit(undefined);
    // Where the ship lies docked anyway, the flight goes on.
    if (start === SortieStart.Docked && docked) return session.undock();
    const s = newFlight(start);
    if (start === SortieStart.Docked) s.undock();
    setSession(s);
  };

  const onFrame = (events: readonly CombatEvent[]) => {
    const t = performance.now();
    helm.poll(t);
    audio.current?.update(session.view, events, session.running && session.warp === 1);
    const text = headline(events);
    if (text) {
      setBanner(text);
      clock.current.banner = t + 1500;
    } else if (clock.current.banner && t > clock.current.banner) {
      setBanner(undefined);
      clock.current.banner = 0;
    }
    if (!session.running) return;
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
  const station = session.orders.reference === SortieReference.Station
    || (session.orders.reference === SortieReference.Auto && now.nearStation);
  const flying = ready && begun && free && !menu;
  const warning = begun && free ? alarm(now, orbit) : undefined;
  const { approach } = now;
  const docking = flying && !map && !now.threatened && now.canBerth && approach.distanceM < 900;
  const mirrored = setup.holo !== "off" && setup.holoPlace === "left";
  const alarmTop = map ? (wide ? insets.top + 12 : height * 0.61)
    : insets.top + (wide ? 12 : Math.max(150, spot && setup.holoPlace !== "bottom" ? 16 + spot.size : 0));
  const arcs: Arc[] = [
    { key: "hull", name: "Hülle", value: fight.hull, alert: fight.hull < 0.35 ? `Hülle ${Math.round(fight.hull * 100)} %` : undefined },
    { key: "tank", name: "Tank", value: fight.fuel, alert: fight.fuel <= 0 ? "Tank leer" : fight.fuel < 0.2 ? `Tank ${Math.round(fight.fuel * 100)} %` : undefined },
    { key: "crew", name: "Crew", value: 1 - fight.strain, alert: fight.exhausted ? "Crew: Pause" : undefined },
    ...(session.armed ? [{
      key: "guns" as const, name: session.guns ? "PDC" : "PDC aus", value: session.guns ? 1 - fight.heat : 0, alert: fight.overheated ? "PDC heiß" : undefined,
    }] : []),
  ];
  const openPanel = (p: Panel) => {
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
      label: session.orders.autopilot ? "Autopilot an" : "Computer", testID: "flight-computer",
      active: session.orders.autopilot || session.orders.pointing !== SortiePointing.Free, onTap: () => openPanel("computer"),
    }, {
      label: session.armed ? "Gefecht an" : "Gefecht", testID: "flight-armed", active: session.armed, onTap: () => {
        session.armed = !session.armed;
        openPanel(session.armed ? "enemies" : undefined);
        redraw((n) => n + 1);
      },
    }]),
    ...(session.armed ? [{
      label: session.guns ? "PDC aktiv" : "PDC aus", testID: "flight-pdc", active: session.guns, stay: true, onTap: () => {
        session.guns = !session.guns;
        redraw((n) => n + 1);
      },
    }] : []),
    ...(session.armed && !map ? [{ label: "Gegner rufen", testID: "flight-enemies", onTap: () => openPanel("enemies") }] : []),
    { label: "Einstellungen", testID: "helm-menu-open", onTap: () => helm.setMenu(true) },
    {
      label: sound ? "Ton an" : "Ton aus", testID: "flight-sound", active: sound, stay: true, onTap: () => {
        setSound(!sound);
        audio.current?.setOn(!sound);
      },
    },
    { label: "Flug verlassen", testID: "flight-back", onTap: () => router.navigate("/schiff") },
  ];
  /** Menus stand below dial and hologram, or beside the dial. */
  const besideTop = wide ? insets.top + 8 : insets.top + Math.max(150, spot && setup.holoPlace !== "bottom" ? 14 + spot.size : 0);
  const beside = wide ? { top: besideTop, width: 330, [mirrored ? "right" : "left"]: 180 + (mirrored ? insets.right : insets.left) }
    : { top: besideTop, left: 12, right: 12 };
  const row = insets.bottom + (wide ? 78 : 250);

  const noWarp = now.canWarp ? undefined : now.threatened ? "Kein Zeitraffer, solange Gegner da sind."
    : now.heightM < session.place.warpFloorM ? "Kein Zeitraffer in der Atmosphäre." : "Zeitraffer ab drei Kilometern Abstand zu den Stationen.";

  return (
    <View style={styles.root}>
      {visible && (
        <SortieView key={quality} session={session} quality={quality} light={light} shipName={shipName} camera={camera} map={map}
          scope={spot} onLook={setLooked} onFrame={onFrame} onProblem={(text, fatal) => setProblem({ text, fatal })}
          onReady={(r) => {
            renderer.current = r;
            setReady(true);
          }} />
      )}
      {!ready && !problem?.fatal && (
        <View style={styles.loading} pointerEvents="none">
          <ActivityIndicator color={colors.accent} />
          <Text style={styles.body}>Baut die Szene …</Text>
        </View>
      )}

      {flying && !map && (
        <HelmControls setup={setup} wide={wide} width={width} bottom={insets.bottom} throttle={throttle} onThrottle={setLever}
          note={leverNote(setup, throttle, fight.engineMPerS2)} fine={now.fine} onInput={thumbs} />
      )}

      <View style={[styles.top, { paddingTop: insets.top + space.s, paddingLeft: insets.left + 10, paddingRight: insets.right + 10 }]} pointerEvents="box-none">
        {flying ? (
          <HudCorner mirrored={mirrored}>
            <StatusDial speed={pace(fight.speedMPerS)} arcs={arcs} onTap={toggleFold}
              notes={map ? [] : [`Höhe ${metres(now.heightM)}`, now.leaving ? "legt ab …" : now.fine ? "Feinsteuerung" : `gegen ${station ? "Station" : "Umlaufbahn"}`]} />
            <View style={[styles.beside, map && { flexDirection: "row" }]} pointerEvents="box-none">
              <TouchButton label="☰" testID="flight-menu" width={42} height={40} active={fold} onTap={toggleFold} />
              {map && <TouchButton label="✕ Karte" testID="flight-map-close" height={40} active onTap={toggleMap} />}
              {looked && <TouchButton label="⟲" testID="flight-look" width={42} height={40} onTap={() => renderer.current?.resetLook()} />}
            </View>
          </HudCorner>
        ) : !menu && <TouchButton label="‹" testID="flight-back" width={42} onTap={() => router.navigate("/schiff")} />}
        {flying && map && orbit && <OrbitTable orbit={orbit} />}
        {problem && <Text style={styles.problem}>{problem.text}</Text>}
      </View>

      {flying && map && (
        <View style={[styles.zoom, { top: insets.top + space.s, right: insets.right + 10 }]}>
          <TouchButton label="+" testID="map-nearer" width={46} height={46} onTap={() => renderer.current?.zoomMap(0.62)} />
          <TouchButton label="−" testID="map-farther" width={46} height={46} onTap={() => renderer.current?.zoomMap(1.6)} />
        </View>
      )}

      {begun && free && !menu && (
        <View style={[styles.alarm, { top: alarmTop }]} pointerEvents="none">
          {warning && <Text style={[styles.banner, warning.bad ? styles.bad : styles.warn]} testID="flight-alarm">{warning.text}</Text>}
          {banner && <Text style={[styles.banner, banner.bad && styles.bad]} testID="combat-banner">{banner.text}</Text>}
        </View>
      )}

      {spot && flying && (
        <View style={{ position: "absolute", left: spot.x - spot.size / 2, top: spot.y - spot.size / 2, width: spot.size, height: spot.size }}
          testID="scope-zoom" accessibilityRole="button" accessibilityLabel="Maßstab des Hologramms ändern"
          onPointerDown={() => setZoom(zoom + 1)} />
      )}

      {flying && !map && (
        <View style={[styles.actions, { bottom: row }, wide && styles.middle]} pointerEvents="box-none">
          {docking && <Text style={styles.hint}>{dockHint(now)}</Text>}
          <View style={[styles.between, { alignItems: "flex-end" }]} pointerEvents="box-none">
            {docking ? <DockGauge session={session} /> : <View />}
            <View style={[styles.row, { flexWrap: "wrap", justifyContent: "flex-end" }]} pointerEvents="box-none">
              {now.canBerth && !now.threatened && (
                <TouchButton label="Andockhilfe" testID="flight-berth" height={46} active={session.orders.berth}
                  onTap={() => {
                    setLever(0);
                    session.order({ berth: !session.orders.berth });
                  }} />
              )}
              {session.armed && (
                <>
                  <TouchButton label={`Köder ${fight.decoysLeft}`} testID="combat-decoy" height={46} disabled={fight.decoysLeft === 0}
                    onHold={(d) => thumbs({ decoy: d })} />
                  <TouchButton label={`Rakete ${fight.tubesLeft}`} testID="flight-fire" height={46} lit={session.marked.size > 0}
                    disabled={now.targets.length === 0 || fight.tubesLeft === 0} onTap={() => session.fire()} />
                </>
              )}
            </View>
          </View>
        </View>
      )}

      {flying && map && (
        <View style={[styles.mapBar, { paddingBottom: insets.bottom + 10 }]} pointerEvents="box-none">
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
            <Row title="Zeit">
              {WARPS.map((x) => (
                <TouchButton key={x} label={`× ${x.toLocaleString("de-DE")}`} testID={`warp-${x}`} height={40} active={session.warp === x}
                  disabled={x > 1 && !now.canWarp} onTap={() => {
                    if (x > 1) setLever(0);
                    session.setWarp(x);
                  }} />
              ))}
            </Row>
            <Text style={styles.small}>{noWarp ?? (setup.control === "free" ? "Voraus schieben hebt die andere Seite der Bahn, Zurück senkt sie."
              : "Bahnen ändern geht mit „Gas geben: Frei“ (☰). Sonst lenkt der Computer dagegen.")}</Text>
          </View>
        </View>
      )}

      {flying && panel && !map && (
        <View style={[styles.panel, beside]} testID={`panel-${panel}`}>
          <View style={styles.between}>
            <Text style={styles.title}>{panel === "computer" ? "Bordcomputer" : "Gegner rufen"}</Text>
            <TouchButton label="✕" testID="panel-close" width={42} height={36} onTap={() => setPanel(undefined)} />
          </View>
          {panel === "computer" ? (
            <>
              <Row title="Ziel">
                {[SortiePort.Hochwacht, SortiePort.Depot].map((p) => (
                  <TouchButton key={p} label={PORT_NAME[p]} testID={`goal-${p}`} height={40} active={now.goal === p} onTap={() => session.aimFor(p)} />
                ))}
              </Row>
              <Row title="Nase">
                {POINTINGS.map(([p, name]) => (
                  <TouchButton key={name} label={name} testID={`point-${p}`} height={40} active={session.orders.pointing === p}
                    onTap={() => session.order({ pointing: p })} />
                ))}
              </Row>
              <Row title="Blick">
                {([["chase", "Von außen"], ["nose", "Am Bug"]] as const).map(([k, name]) => (
                  <TouchButton key={k} label={name} testID={`camera-${k}`} height={40} active={camera === k} onTap={() => setCamera(k)} />
                ))}
              </Row>
              <TouchButton label={session.orders.autopilot ? "Autopilot aus" : "Autopilot"} testID="flight-autopilot" height={44}
                active={session.orders.autopilot} disabled={!now.canAutopilot}
                onTap={() => {
                  setLever(0);
                  session.order({ autopilot: !session.orders.autopilot });
                  setPanel(undefined);
                }} />
              <Text style={styles.small}>
                {now.canAutopilot ? "Er fliegt das Gefecht oder dockt am Ziel an. Ein Finger auf die Steuerung übernimmt."
                  : "Der Autopilot kann kämpfen und aus acht Kilometern andocken. Hier hat er nichts zu tun."}
              </Text>
            </>
          ) : (
            <>
              <View style={styles.row}>
                {([[SortieAttack.Missiles, "3 Lenkwaffen"], [SortieAttack.Drones, "2 Drohnen"], [SortieAttack.Raid, "Angriff"]] as const)
                  .map(([a, name]) => (
                    <TouchButton key={name} label={name} testID={`call-${a}`} height={44} onTap={() => {
                      session.call(a);
                      setPanel(undefined);
                    }} />
                  ))}
              </View>
              <Text style={styles.small}>
                Die PDCs schießen von selbst auf Lenkwaffen. Drohnen: antippen und „Rakete“ drücken. Der Angriff kommt in Wellen.
              </Text>
            </>
          )}
        </View>
      )}

      {flying && fold && (
        <FlightMenu arcs={arcs} items={items} setup={setup} onSetup={helm.change} onClose={() => setFold(false)} style={beside}
          maxHeight={height - besideTop - insets.bottom - 12} />
      )}

      {ready && !menu && (!begun || !free) && (
        <View style={[styles.cardBox, { paddingBottom: insets.bottom + space.l }]} pointerEvents="box-none">
          <View style={styles.card} testID="flight-card">
            {!begun ? (
              <>
                <Text style={styles.title}>Flug um die Erde</Text>
                <Text style={styles.body}>
                  Du liegst an Hochwacht, 400 Kilometer über der Erde. Flieg zum Kontor, ruf dir Gegner oder ändere die
                  Umlaufbahn. Unter 100 Kilometern verglüht das Schiff.
                </Text>
                <Row title="Licht">
                  {LIGHTS.map(([k, name]) => (
                    <TouchButton key={k} label={name} testID={`light-${k}`} height={38} active={light === k} onTap={() => setLight(k)} />
                  ))}
                </Row>
                <Row title="Grafik">
                  {QUALITIES.map(([k, name]) => (
                    <TouchButton key={k} label={name} testID={`graphics-${k}`} height={38} active={quality === k} onTap={() => {
                      if (k === quality) return;
                      setReady(false);
                      setQuality(k);
                      storeSettings({ ...loadSettings(), graphics: k });
                    }} />
                  ))}
                </Row>
              </>
            ) : docked ? (
              <>
                <Text style={styles.title}>Angedockt</Text>
                <Text style={styles.body} testID="flight-docked">
                  Eingerastet mit {pace(now.bumpMPerS)}. Tank, Hülle und Munition sind wieder voll. Nächstes Ziel: {PORT_NAME[now.goal]}.
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.title}>{ENDS[phase]?.[0]}</Text>
                <Text style={styles.body} testID="flight-end">{ENDS[phase]?.[1]}</Text>
              </>
            )}
            <View style={[styles.row, { flexWrap: "wrap" }]}>
              <TouchButton label={docked ? "Ablegen" : "Neu ab Hochwacht"} testID="flight-start" height={48} active
                onTap={() => begin(SortieStart.Docked)} />
              <TouchButton label="Andocken" testID="flight-start-dock" height={48} onTap={() => begin(SortieStart.Approach)} />
              <TouchButton label="Gefecht" testID="flight-start-fight" height={48} onTap={() => begin(SortieStart.Raid)} />
            </View>
            {width > 900 && (
              <Text style={styles.small}>
                Tastatur: Pfeile lenken, W/S Schubhebel, Umschalt Vollschub, A/D/R/F/T/G Düsen, Q/E rollen, X Halt, B Andockhilfe,
                P Autopilot, M Karte, C Blick, Leertaste Köder, V Rakete. Ein Gamepad geht auch.
              </Text>
            )}
          </View>
        </View>
      )}
      {menu && <HelmMenu setup={setup} onChange={helm.change} onClose={() => helm.setMenu(false)} bottom={insets.bottom} />}
    </View>
  );
}

function Row({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={styles.choice}>
      <Text style={styles.label}>{title}</Text>
      <View style={styles.wrap}>{children}</View>
    </View>
  );
}

function OrbitTable({ orbit }: { orbit: SortieOrbit }) {
  const lines: [string, string][] = [
    ["Höchster Punkt", orbit.highM === undefined ? "keiner: verlässt die Erde" : metres(orbit.highM)],
    ["Tiefster Punkt", orbit.lowM < 0 ? "in der Erde" : metres(orbit.lowM)],
    ...(orbit.periodS === undefined ? [] : [["Ein Umlauf", duration(orbit.periodS).replace("in ", "")] as [string, string]]),
  ];
  return (
    <View style={styles.table} testID="orbit-table" pointerEvents="none">
      {lines.map(([name, value]) => <Text key={name} style={styles.small}>{name} <Text style={styles.strong}>{value}</Text></Text>)}
    </View>
  );
}

const GAUGE = 88;

/** Docking gauge: the dot is the station's port as seen from the ship's; push towards it. */
function DockGauge({ session }: { session: SortieSession }) {
  const { approach: a } = session.now;
  // Finer the closer we are.
  const full = Math.max(3, a.distanceM * 0.2);
  const far = Math.hypot(a.rightM, a.upM);
  const k = (far > full ? full / far : 1) / full;
  const spot = (m: number) => m * k * (GAUGE / 2 - 8);
  const goal = Math.max(8, (session.place.offsetLimitM / full) * (GAUGE - 16));
  const row = (name: string, value: string, ok: boolean) => (
    <Text style={styles.small}>{name} <Text style={ok ? styles.good : styles.warn}>{value}</Text></Text>
  );
  return (
    <View style={styles.dock} pointerEvents="none" testID="flight-gauge">
      <View style={styles.row}>
        <View style={styles.gauge}>
          <View style={[styles.line, { left: 0, right: 0, top: GAUGE / 2 - 1.5, height: 1 }]} />
          <View style={[styles.line, { top: 0, bottom: 0, left: GAUGE / 2 - 1.5, width: 1 }]} />
          <View style={[styles.goal, {
            width: goal, height: goal, borderRadius: goal, left: GAUGE / 2 - goal / 2 - 1, top: GAUGE / 2 - goal / 2 - 1,
          }]} />
          <View style={[styles.dot, a.offsetOk && styles.dotGood, {
            left: GAUGE / 2 - 6 + spot(a.rightM), top: GAUGE / 2 - 6 - spot(a.upM),
          }]} />
        </View>
        <View>
          {row("Dock", metres(a.distanceM), true)}
          {row("Tempo", pace(a.closingMPerS), a.speedOk)}
          {row("Versatz", metres(far), a.offsetOk)}
          {row("Winkel", `${Math.round((a.angleRad * 180) / Math.PI)}°`, a.angleOk)}
        </View>
      </View>
    </View>
  );
}

const shade = { textShadowColor: "#000", textShadowRadius: 6 };

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#000", overflow: "hidden" },
  loading: { position: "absolute", inset: 0, alignItems: "center", justifyContent: "center", gap: space.m },
  top: { position: "absolute", left: 0, right: 0, top: 0, gap: space.s, alignItems: "stretch" },
  row: { flexDirection: "row", alignItems: "center", gap: space.s },
  between: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  beside: { alignItems: "flex-start", gap: 6, paddingTop: 2 },
  zoom: { position: "absolute", gap: 6 },
  table: { paddingTop: 4, gap: 1 },
  strong: { fontWeight: "700", fontSize: 13 },
  alarm: { position: "absolute", left: 0, right: 0, alignItems: "center", gap: 4, paddingHorizontal: space.m },
  banner: { color: colors.text, fontSize: 17, fontWeight: "700", textAlign: "center", ...shade },
  bad: { color: "#ff7a6b" },
  small: { color: colors.text, fontSize: 12, lineHeight: 16, fontVariant: ["tabular-nums"], ...shade },
  hint: { color: colors.text, fontSize: 13, lineHeight: 17, ...shade },
  good: { color: colors.good, fontWeight: "700" },
  warn: { color: colors.warn, fontWeight: "700" },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  problem: { color: colors.warn, backgroundColor: colors.warnBackground, padding: space.s, borderRadius: 8 },
  actions: {
    position: "absolute", left: 0, right: 0, gap: 6, paddingLeft: 64, paddingRight: space.s,
  },
  middle: { left: 180, right: 200 },
  mapBar: { position: "absolute", left: 0, right: 0, bottom: 0, flexDirection: "row", alignItems: "flex-end", gap: space.m, paddingHorizontal: 10 },
  mapSide: { flex: 1, gap: space.s, maxWidth: 460 },
  choice: { gap: 4 },
  label: { color: colors.text, fontSize: 12, fontWeight: "600", ...shade },
  wrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  panel: {
    position: "absolute", maxWidth: 420, gap: space.m, padding: space.m, borderRadius: 16,
    backgroundColor: "rgba(12, 18, 38, 0.93)", borderWidth: 1, borderColor: colors.cardBorder,
  },
  cardBox: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center", paddingHorizontal: space.m },
  card: {
    width: "100%", maxWidth: 460, gap: space.m, padding: space.l, borderRadius: 16,
    backgroundColor: "rgba(12, 18, 38, 0.86)", borderWidth: 1, borderColor: colors.cardBorder,
  },
  title: { color: colors.text, fontSize: 19, fontWeight: "700" },
  dock: { padding: 8, paddingRight: 12, borderRadius: 14, backgroundColor: "rgba(10, 16, 34, 0.5)" },
  gauge: {
    width: GAUGE, height: GAUGE, borderRadius: GAUGE, borderWidth: 1, borderColor: "rgba(200, 215, 255, 0.5)",
    backgroundColor: "rgba(10, 16, 34, 0.6)", overflow: "hidden",
  },
  line: { position: "absolute", backgroundColor: "rgba(200, 215, 255, 0.35)" },
  goal: { position: "absolute", borderWidth: 1.5, borderColor: colors.good },
  dot: { position: "absolute", width: 10, height: 10, borderRadius: 5, backgroundColor: colors.warn },
  dotGood: { backgroundColor: colors.good },
});
