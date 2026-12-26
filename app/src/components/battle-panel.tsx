// The battle station: what the crew wears, what it has taken, and what is broken (E-060). It opens over
// the picture while the weapons are unlocked. The core decides what is possible.
import { StyleSheet, Text, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";

import { GEARS, gearLine, losses, sketch, stimLine } from "@/combat/damage";
import { Row } from "@/components/flight-parts";
import { TouchButton } from "@/components/touch-controls";
import { shipFacts } from "@/core/sortie";
import type { Flight } from "@/flight/flight";
import { colors, space, typeface } from "@/theme";

const SIZE = 150;
const TONE = { gun: colors.sun, tube: "#ff9a5c", jet: "#8fc4ff", engine: colors.good } as const;
const NAMES = [["gun", "PDC"], ["tube", "Rohr"], ["jet", "Düsen"], ["engine", "Antrieb"]] as const;

/** `doses`: whether the crew may take something here. */
export function BattlePanel({ session, doses }: { session: Flight; doses: boolean }) {
  const { fight, model } = session.now;
  const { crew, damage } = fight;
  const facts = shipFacts().find((f) => f.model === model)!;
  const { hull, spots } = sketch(facts, damage);
  const lines = losses(damage, crew);
  const px = (v: number) => (v * SIZE).toFixed(1);
  return (
    <View style={styles.box}>
      <Row title="Crew">
        {GEARS.map(([gear, name], i) => (
          <TouchButton key={name} label={name} testID={`gear-${i}`} height={42} active={crew.told === gear} onTap={() => session.dressCrew(gear)} />
        ))}
      </Row>
      <View style={styles.track}><View style={[styles.done, { width: `${50 * crew.dressed}%` }]} /></View>
      <Text style={styles.text} testID="gear-line">{gearLine(fight, session.scene)}</Text>
      {doses && (
        <>
          <Row title="Stim-Cocktail">
            <TouchButton icon="stim" both label={crew.stimS > 0 ? "Wirkt" : "Geben"} count={crew.doses} testID="stim" height={42} active={crew.stimS > 0}
              disabled={!crew.canDose} onTap={() => session.dose()} />
          </Row>
          <Text style={styles.text} testID="stim-line">{stimLine(fight, session.scene)}</Text>
        </>
      )}
      <Text style={styles.label}>Schäden</Text>
      <View style={styles.damage}>
        <Svg width={SIZE} height={SIZE} testID="damage-sketch">
          <Path d={`M${hull.map(([x, y]) => `${px(x)} ${px(y)}`).join(" L")} Z`} fill="rgba(120, 150, 215, 0.14)" stroke="rgba(170, 195, 245, 0.55)" strokeWidth={1.2}
            strokeLinejoin="round" />
          {spots.map((s) => (s.out
            ? <Path key={s.key} d={`M${+px(s.x) - 4} ${+px(s.y) - 4} l8 8 M${+px(s.x) + 4} ${+px(s.y) - 4} l-8 8`} stroke="#ff5a4d" strokeWidth={2.4} strokeLinecap="round" />
            : <Circle key={s.key} cx={px(s.x)} cy={px(s.y)} r={s.what === "engine" ? 4.2 : 2.9} fill={TONE[s.what]} />))}
        </Svg>
        <View style={styles.list}>
          {lines.length === 0 ? <Text style={styles.text}>Alles heil.</Text> : lines.map((l) => <Text key={l} style={styles.bad}>{l}</Text>)}
          <View style={styles.legend}>
            {NAMES.map(([what, name]) => (
              <View key={what} style={styles.key}>
                <View style={[styles.dot, { backgroundColor: TONE[what] }]} />
                <Text style={styles.small}>{name}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8 },
  track: { height: 3, borderRadius: 2, backgroundColor: "rgba(150, 170, 220, 0.24)", overflow: "hidden" },
  done: { height: 3, backgroundColor: colors.good },
  text: { color: colors.text, fontFamily: typeface, fontSize: 13, lineHeight: 18 },
  small: { color: colors.muted, fontFamily: typeface, fontSize: 11, lineHeight: 14 },
  bad: { color: "#ff9a8f", fontFamily: typeface, fontSize: 13, lineHeight: 18, fontWeight: "600" },
  label: { color: colors.muted, fontFamily: typeface, fontSize: 12, fontWeight: "700" },
  damage: { flexDirection: "row", gap: space.m },
  list: { flex: 1, gap: 4, justifyContent: "space-between" },
  legend: { flexDirection: "row", flexWrap: "wrap", columnGap: 10 },
  key: { flexDirection: "row", alignItems: "center", gap: 4 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
