// Trial fight (AP-15): hold out for two minutes against missiles and drones. The core decides
// everything (sim::combat), this screen shows gauges and passes on thumbs, keys and gamepad.
// Practice only: it has nothing to do with the game's save.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CombatSession } from "@/combat/session";
import { CombatSound } from "@/combat/sound";
import { verdict } from "@/combat/words";
import { Fight } from "@/components/fight";
import { TouchButton } from "@/components/touch-controls";
import { CombatOutcome } from "@/core/combat";
import { loadSetup } from "@/flight/setup";
import { bestQuality, type QualityKey } from "@/probe3d/quality";
import type { LightKey } from "@/probe3d/stage";
import { loadSave, loadSettings } from "@/save";
import { colors, space } from "@/theme";

const LIGHTS: [LightKey, string][] = [["day", "Tag"], ["dawn", "Morgen"], ["night", "Nacht"]];


/** Any number will do as a seed; the core turns it into the course of the attack. */
const newSeed = () => Math.floor(Math.random() * 2 ** 31);

/** With the lever the flight starts at rest, with the assistant at its cruising speed. */
const newFight = () => new CombatSession(newSeed(), loadSetup().control === "assist");

export default function CombatScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [shipName] = useState(() => loadSave()?.setup.shipName ?? "Lichtbote");
  const [session, setSession] = useState(() => newFight());
  const [quality] = useState<QualityKey>(
    () => loadSettings().graphics ?? bestQuality(typeof navigator !== "undefined" && "gpu" in navigator));
  const [light, setLight] = useState<LightKey>("day");
  const [ready, setReady] = useState(false);
  const [round, setRound] = useState(0);
  const [, redraw] = useState(0);
  const audio = useRef<CombatSound>(undefined);

  // Tabs stay mounted when left. Without the picture the fight stands still.
  const [visible, setVisible] = useState(true);
  useFocusEffect(useCallback(() => {
    setVisible(true);
    return () => {
      setVisible(false);
      setReady(false);
      audio.current?.dispose();
      audio.current = undefined;
    };
  }, []));

  useEffect(() => {
    session.onChange = () => {
      redraw((n) => n + 1);
    };
  }, [session]);

  const begin = (autopilot: boolean) => {
    let s = session;
    // Also anew when the controls were changed in between: the start depends on them.
    if (s.view.timeS > 0 || (s.view.speedMPerS > 0) !== (loadSetup().control === "assist")) {
      s = newFight();
      s.onChange = () => redraw((n) => n + 1);
      setSession(s);
      setReady(false);
      setRound((n) => n + 1);
    }
    // Sound may only start from a tap.
    try {
      audio.current ??= new CombatSound();
    } catch {
      // No sound here; the fight works without.
    }
    s.start(autopilot);
  };

  const { view } = session;
  const over = view.outcome !== CombatOutcome.Fighting && !session.running;

  return (
    <Fight key={round} session={session} quality={quality} light={light} shipName={shipName} visible={visible}
      ready={ready} onReady={() => setReady(true)} onBack={() => router.navigate("/schiff")} audio={audio}>
      {ready && !session.running && (
        <View style={[styles.cardBox, { paddingBottom: insets.bottom + space.l }]} pointerEvents="box-none">
          <View style={styles.card} testID="combat-card">
            {over ? (
              <>
                <Text style={styles.title}>{view.outcome === CombatOutcome.Survived ? "Durchgehalten" : "Schiff verloren"}</Text>
                <Text style={styles.body} testID="combat-result">{verdict(view)}</Text>
              </>
            ) : (
              <>
                <Text style={styles.title}>Gefechtsprobe</Text>
                <Text style={styles.body}>
                  Zwei Minuten durchhalten. Links der Schubhebel und die kleinen Düsen, rechts lenken. Das Schiff behält sein
                  Tempo, bis du gegensteuerst; „Halt“ bremst es ab. Mit ⚙ änderst du Steuerung, Verbrauch und Hologramm.
                </Text>
                <Text style={styles.body}>
                  Lenkwaffen kommen quer kaum hinterher: Flieg im letzten Moment quer zu ihnen, mit Vollschub. Die Abwehrkanone
                  schießt von selbst, nur nicht nach hinten. Das Buggeschütz feuert, sobald der Kreis auf dem Ziel liegt.
                </Text>
                <View style={styles.row}>
                  {LIGHTS.map(([k, name]) => (
                    <TouchButton key={k} label={name} testID={`light-${k}`} height={38} active={light === k} onTap={() => setLight(k)} />
                  ))}
                </View>
              </>
            )}
            <View style={styles.row}>
              <TouchButton label={over ? "Noch einmal" : "Los"} testID="combat-start" height={48} active onTap={() => begin(false)} />
              <TouchButton label="Vorführen" testID="combat-demo" height={48} onTap={() => begin(true)} />
            </View>
            {width > 900 && (
              <Text style={styles.small}>
                Tastatur: Pfeile lenken, W/S Schubhebel, Umschalt Vollschub, A/D/R/F/T/G Düsen, Q/E rollen, X Halt, Leertaste
                Köder. Ein Gamepad geht auch.
              </Text>
            )}
          </View>
        </View>
      )}
    </Fight>
  );
}

const shade = { textShadowColor: "#000", textShadowRadius: 6 };

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: space.s },
  small: { color: colors.text, fontSize: 11, ...shade },
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  cardBox: { position: "absolute", left: 0, right: 0, bottom: 0, alignItems: "center", paddingHorizontal: space.m },
  card: {
    width: "100%", maxWidth: 460, gap: space.m, padding: space.l, borderRadius: 16,
    backgroundColor: "rgba(12, 18, 38, 0.86)", borderWidth: 1, borderColor: colors.cardBorder,
  },
  title: { color: colors.text, fontSize: 19, fontWeight: "700" },
});
