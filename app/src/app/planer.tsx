import Slider from "@react-native-community/slider";
import { router } from "expo-router";
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { BODY_NAMES, PLANNER_BODIES } from "@/bodies";
import { BodyPicker } from "@/components/body-picker";
import { Card, Row } from "@/components/card";
import { DateTimeField } from "@/components/date-time-field";
import { Screen } from "@/components/screen";
import { type BodyKey, plan } from "@/core";
import { dateTime, distance, duration, gForce, num, percent, ratio, speed } from "@/format";
import { infeasibleText, planErrorText } from "@/infeasible-text";
import { tomorrowAt } from "@/local-time";
import { colors, space } from "@/theme";
import { useNow } from "@/use-now";

/** Exhaust velocity of the drive (simplan's default), until ships have their own drives. */
const EXHAUST_VELOCITY = 2_000e3;

export default function PlannerScreen() {
  const now = useNow(30_000);
  const [origin, setOrigin] = useState<BodyKey>("earth");
  const [target, setTarget] = useState<BodyKey>("mars");
  const [arrive, setArrive] = useState(() => tomorrowAt(new Date(), 19, 30));
  const [maxG, setMaxG] = useState(1);

  const result = useMemo(
    () => plan({ origin, target, depart: now, arrive, maxG, exhaustVelocityMPerS: EXHAUST_VELOCITY }),
    [origin, target, now, arrive, maxG],
  );

  const pickOrigin = (b: BodyKey) => {
    if (b === target) setTarget(origin);
    setOrigin(b);
  };

  return (
    <Screen title="Reiseplaner" onBack={() => router.navigate("/schiff")} subtitle={`Abflug jetzt: ${dateTime(now)}`}>
      <Card title="Route">
        <BodyPicker label="Start" bodies={PLANNER_BODIES} value={origin} onChange={pickOrigin} />
        <BodyPicker label="Ziel" bodies={PLANNER_BODIES} value={target} disabled={origin}
          onChange={setTarget} />
      </Card>

      <Card title="Ankunft und Belastung">
        <DateTimeField value={arrive} onChange={setArrive} testID="arrival" />
        <View style={styles.sliderHead}>
          <Text style={styles.label}>g-Limit der Crew</Text>
          <Text style={styles.gValue} testID="g-limit">{num(maxG, 1)} g</Text>
        </View>
        <Slider
          testID="g-slider"
          minimumValue={0.1}
          maximumValue={6}
          step={0.1}
          value={maxG}
          onValueChange={(v) => setMaxG(Math.round(v * 10) / 10)}
          minimumTrackTintColor={colors.accent}
          maximumTrackTintColor={colors.cardBorder}
          thumbTintColor={colors.text}
        />
      </Card>

      {result.ok ? <PlanView result={result} maxG={maxG} target={target} /> : (
        <Warning text={planErrorText(result.error)} />
      )}

      <Text style={styles.note}>
        Die Tabellen rechnen mit der geraden Strecke vom Start zum Ziel am Ankunftsort. „Unter
        Schwerkraft“ ist dieselbe Reise bis zu einem Haltepunkt am Ziel nachgeflogen, mit der
        Anziehung von Sonne und Planeten und den Bahngeschwindigkeiten.
        Abgasgeschwindigkeit {speed(EXHAUST_VELOCITY)}.
      </Text>
    </Screen>
  );
}

function PlanView({ result, maxG, target }: {
  result: Extract<ReturnType<typeof plan>, { ok: true }>;
  maxG: number;
  target: BodyKey;
}) {
  const p = result.plan;
  const best = p.recommended;
  return (
    <>
      <Card title="Strecke">
        <Row label="Reisedauer" value={duration(p.durationS)} />
        <Row label={`Bis zum Ankunftsort ${BODY_NAMES[target]}`} value={distance(p.distanceM)}
          testID="distance" />
        <Row label="Lichtlaufzeit heute" value={duration(p.lightTimeNowS)} />
      </Card>
      {best === undefined ? (
        <>
          <Warning text={infeasibleText(p.infeasible!)} testID="infeasible" />
          <Card title="Schnellste Möglichkeit">
            <Row label={`Ankunft frühestens nach (bei ${num(maxG, 1)} g)`}
              value={duration(p.fastestDurationS)} />
          </Card>
        </>
      ) : (
        <Card title={`Treibstoffärmstes Profil bis ${num(maxG, 1)} g`}>
          <Row label="Δv gesamt" value={speed(best.deltaVMPerS)} testID="delta-v" />
          {result.flown !== undefined && (
            <Row label="Δv unter Schwerkraft" value={speed(result.flown.deltaVMPerS)}
              testID="delta-v-flown" />
          )}
          <Row label="Brennen je Phase" value={`2 × ${duration(best.burnTimeS)}`} testID="burn" />
          <Row label="Gleitphase" value={duration(best.coastTimeS)} testID="coast" />
          <Row label="Beschleunigung" value={gForce(best.accelerationMPerS2)} />
          <Row label="Spitzengeschwindigkeit" value={speed(best.peakSpeedMPerS)} testID="peak" />
          <Row label="Massenverhältnis" value={ratio(best.massRatio)} testID="mass-ratio" />
          <Row label="Reaktionsmasse" value={percent(best.propellantFraction)} />
        </Card>
      )}
      {best !== undefined && p.triangle.length > 1 && (
        <Card title="Reisedreieck: gleiche Ankunft, Δv und Reaktionsmasse">
          {p.triangle.map((row) => (
            <Row key={row.accelerationMPerS2}
              label={row.continuous ? `${gForce(row.accelerationMPerS2)} durchgehend`
                : `${gForce(row.accelerationMPerS2)} mit Gleiten`}
              value={row.profile === undefined ? "–"
                : `${speed(row.profile.deltaVMPerS)} · ${percent(row.profile.propellantFraction)}`} />
          ))}
        </Card>
      )}
    </>
  );
}

function Warning({ text, testID }: { text: string; testID?: string }) {
  return (
    <View style={styles.warning}>
      <Text style={styles.warningText} testID={testID}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  sliderHead: { flexDirection: "row", justifyContent: "space-between", marginTop: space.s },
  label: { color: colors.muted, fontSize: 15 },
  gValue: { color: colors.text, fontSize: 15, fontWeight: "700" },
  note: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  warning: {
    backgroundColor: colors.warnBackground,
    borderColor: colors.warn,
    borderWidth: 1,
    borderRadius: 14,
    padding: space.l,
  },
  warningText: { color: colors.warn, fontSize: 15, lineHeight: 21 },
});
