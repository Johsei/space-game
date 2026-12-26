// The stealth practice (AP-50, E-061): unseen past hunters into the harbour of Carillon, with the
// same ship, picture and controls as every other flight. Practice only.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { Text, View } from "react-native";

import { FlightDeck } from "@/components/flight-deck";
import { flightStyles as styles, Row } from "@/components/flight-parts";
import { lastShip, ShipPicker } from "@/components/ship-picker";
import { TouchButton } from "@/components/touch-controls";
import { HuntLevel, ShipModel, SortiePhase } from "@/core/sortie";
import { loadSetup } from "@/flight/setup";
import { SortieSession } from "@/flight/sortie";
import { LEVEL_HINT, LEVELS, report } from "@/flight/stealth";
import { useFlightSound } from "@/flight/use-sound";
import { ENDS, SHIP_NAME } from "@/flight/words";
import { usePageSize } from "@/page-size";
import { useQuality } from "@/use-quality";

/** A practice that waits for its start; any number will do as a seed. */
function prepare(model: ShipModel, level: HuntLevel): SortieSession {
  const s = SortieSession.sneak(Math.floor(Math.random() * 2 ** 31), model, level);
  s.waiting = true;
  return s;
}

type Stage = "ready" | "flying" | "safe";

export default function StealthScreen() {
  const { width } = usePageSize();
  const [model, setModel] = useState(lastShip);
  const [level, setLevel] = useState(HuntLevel.Calm);
  const [session, setSession] = useState(() => prepare(model, level));
  const [stage, setStage] = useState<Stage>("ready");
  /** The card shows ships and hunters instead of what this is about. */
  const [choosing, setChoosing] = useState(false);
  const graphics = useQuality(stage === "flying" && session.running);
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

  const reset = (m = model, l = level) => {
    setModel(m);
    setLevel(l);
    setSession(prepare(m, l));
    setStage("ready");
  };
  const go = (s: SortieSession) => {
    sound.wake();
    s.waiting = false;
    setStage("flying");
  };
  const again = () => {
    const s = prepare(model, level);
    setSession(s);
    go(s);
  };
  /** The harbour stops the clock once; whoever flies on is among friends. */
  const [told, setTold] = useState<SortieSession>();
  const onFrame = () => {
    if (session.hunt?.doneS === undefined || told === session) return;
    setTold(session);
    session.waiting = true;
    setStage("safe");
  };

  const { hunt, now } = session;
  const lost = now.phase !== SortiePhase.Free && !session.docked;
  const end = lost ? ENDS[now.phase] : undefined;
  const result = stage === "safe" && hunt ? report(hunt) : undefined;
  const control = loadSetup().control;

  const card = end || result || session.docked ? (
    <>
      <Text style={styles.title} testID="stealth-result">{end ? end[0] : result?.title ?? "Angedockt"}</Text>
      <Text style={styles.body}>{end
        ? `${end[1]} ${hunt?.found ? "Unentdeckt schießt niemand: Je dunkler du bist, desto näher kommst du." : ""}`
        : result ? `${result.text} Du kannst weiterfliegen und andocken.` : "Die Klammern halten das Schiff."}</Text>
      <View style={[styles.row, { flexWrap: "wrap" }]}>
        <TouchButton label="Noch einmal" testID="stealth-again" height={48} main onTap={again} />
        <TouchButton label="Schiff und Gegner" testID="stealth-other" height={48} onTap={() => {
          setChoosing(true);
          reset();
        }} />
        {result && <TouchButton label="Weiterfliegen" testID="stealth-on" height={48} onTap={() => go(session)} />}
      </View>
    </>
  ) : (
    <>
      <Text style={styles.title}>Schleichfahrt</Text>
      {choosing ? (
        <>
          <Row title="Gegner">
            {LEVELS.map(([l, name]) => (
              <TouchButton key={l} label={name} testID={`stealth-${HuntLevel[l]}`} height={42} active={level === l} onTap={() => reset(model, l)} />
            ))}
          </Row>
          <Text style={styles.small}>{LEVEL_HINT[level]}</Text>
          <ShipPicker model={model} onPick={(m) => reset(m)} />
          {model !== ShipModel.Kestrel && <Text style={styles.small}>Größere Schiffe sieht man von weiter weg.</Text>}
        </>
      ) : (
        <>
          <Text style={styles.body} testID="stealth-intro">
            Bring dein Schiff ungesehen in den Hafen von Carillon, 24 Kilometer voraus. Dazwischen fliegen Jäger ihre Runden.
          </Text>
          <Text style={styles.body}>
            Dein Licht verrät dich: Vollschub sieht man 20 Kilometer weit, ein treibendes Schiff erst aus 2,5. Also kurz anschieben,
            treiben lassen, sanft ausweichen und am Ende unter 100 m/s bremsen.
          </Text>
        </>
      )}
      {(control === "assist" || control === "cruise") && (
        <Text style={styles.small}>Bei dir gibt der Computer Gas. Zum Schleichen passt „Gas geben: Frei“ in den Einstellungen besser.</Text>
      )}
      <View style={[styles.row, { flexWrap: "wrap" }]}>
        <TouchButton label="Los" testID="stealth-start" height={48} main onTap={() => go(session)} />
        <TouchButton label={choosing ? "Worum geht es?" : `${LEVELS[level][1]}, ${SHIP_NAME[model]}: ändern`} testID="stealth-choose" height={48}
          onTap={() => setChoosing(!choosing)} />
      </View>
    </>
  );

  return (
    <FlightDeck session={session} begun={stage === "flying"} visible={visible} graphics={graphics} light="day" sound={sound} card={card}
      panels={{}} items={() => [{ icon: "again", label: "Neu beginnen", testID: "stealth-restart", onTap: () => reset() }]}
      leave={{ label: "Schleichfahrt verlassen", go: () => router.navigate("/") }} onFrame={onFrame} />
  );
}
