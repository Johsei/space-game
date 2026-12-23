// One flight near the Earth, alone (AP-20, AP-21): leave the station, dock, fight, change the
// orbit. Practice only: it has nothing to do with the game's save.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Text, useWindowDimensions, View } from "react-native";

import { FlightDeck, type Panel } from "@/components/flight-deck";
import { flightStyles as styles, Row } from "@/components/flight-parts";
import { TouchButton } from "@/components/touch-controls";
import { SortieAttack, SortiePhase, SortieStart } from "@/core/sortie";
import { SortieSession } from "@/flight/sortie";
import { useFlightSound } from "@/flight/use-sound";
import { ENDS, pace, PORT_NAME } from "@/flight/words";
import { bestQuality, type QualityKey } from "@/probe3d/quality";
import type { LightKey } from "@/probe3d/stage";
import { loadSave, loadSettings, storeSettings } from "@/save";

const LIGHTS: [LightKey, string][] = [["day", "Tag"], ["dawn", "Morgen"], ["night", "Nacht"]];
const QUALITIES: [QualityKey, string][] = [["low", "Niedrig"], ["medium", "Mittel"], ["high", "Hoch"]];
const ATTACKS: [SortieAttack, string][] = [
  [SortieAttack.Missiles, "3 Lenkwaffen"], [SortieAttack.Drones, "2 Drohnen"], [SortieAttack.Raid, "Angriff"],
];

/** Any number will do as a seed; the core turns it into the course of the attacks. */
const newFlight = (start: SortieStart) => new SortieSession(Math.floor(Math.random() * 2 ** 31), start);

export default function FlightScreen() {
  const { width } = useWindowDimensions();
  const [shipName] = useState(() => loadSave()?.setup.shipName ?? "Lichtbote");
  const [session, setSession] = useState(() => newFlight(SortieStart.Docked));
  const [quality, setQuality] = useState<QualityKey>(
    () => loadSettings().graphics ?? bestQuality(typeof navigator !== "undefined" && "gpu" in navigator));
  const [light, setLight] = useState<LightKey>("day");
  const [begun, setBegun] = useState(false);
  const [, redraw] = useState(0);

  // Tabs stay mounted when left. Without the picture the flight stands still.
  const [visible, setVisible] = useState(true);
  useFocusEffect(useCallback(() => {
    setVisible(true);
    return () => setVisible(false);
  }, []));
  const sound = useFlightSound(visible);

  useEffect(() => {
    session.onChange = () => redraw((n) => n + 1);
  }, [session]);

  const { now, docked } = session;
  const begin = (start: SortieStart) => {
    sound.wake();
    setBegun(true);
    // Where the ship lies docked anyway, the flight goes on.
    if (start === SortieStart.Docked && docked) return session.undock();
    const s = newFlight(start);
    if (start === SortieStart.Docked) s.undock();
    setSession(s);
  };

  const enemies: Panel = {
    title: "Gegner rufen",
    body: (close) => (
      <>
        <View style={styles.row}>
          {ATTACKS.map(([a, name]) => (
            <TouchButton key={name} label={name} testID={`call-${a}`} height={44} onTap={() => {
              session.call(a);
              close();
            }} />
          ))}
        </View>
        <Text style={styles.small}>
          Die PDCs schießen von selbst auf Lenkwaffen. Drohnen: antippen und „Rakete“ drücken. Der Angriff kommt in Wellen.
        </Text>
      </>
    ),
  };

  const card = (
    <>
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
          <Text style={styles.title}>{ENDS[now.phase]?.[0]}</Text>
          <Text style={styles.body} testID="flight-end">{ENDS[now.phase]?.[1]}</Text>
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
    </>
  );

  return (
    <FlightDeck session={session} begun={begun} visible={visible} quality={quality} light={light} shipName={shipName} sound={sound}
      card={card} panels={{ enemies }} leave={{ label: "Flug verlassen", go: () => router.navigate("/schiff") }}
      items={(open) => [{
        label: session.armed ? "Gefecht an" : "Gefecht", testID: "flight-armed", active: session.armed, onTap: () => {
          session.armed = !session.armed;
          open(session.armed ? "enemies" : undefined);
          redraw((n) => n + 1);
        },
      }, ...(session.armed ? [{ label: "Gegner rufen", testID: "flight-enemies", onTap: () => open("enemies") }] : [])]} />
  );
}
