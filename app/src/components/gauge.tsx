// A small round gauge with its own sign, for the state of a ship at a glance.
import { StyleSheet, Text, View } from "react-native";
import { Circle, Svg } from "react-native-svg";

import { colors, typeface } from "@/theme";

import { type IconName, Sign } from "./icon";

const SIZE = 64;
const R = 27;
const ROUND = 2 * Math.PI * R;
/** Open at the bottom, so that one sees where it begins. */
const OPEN = 0.2;

export function Gauge({ icon, label, value, share, color, testID }: {
  icon: IconName;
  label: string;
  value: string;
  /** 0 to 1. */
  share: number;
  color: string;
  testID?: string;
}) {
  const part = Math.max(0, Math.min(1, share));
  const arc = (x: number) => `${ROUND * (1 - OPEN) * x} ${ROUND}`;
  // Little left is worth a look.
  const tone = part < 0.25 ? colors.warn : color;
  return (
    <View style={styles.gauge} accessible accessibilityLabel={`${label} ${value}`}>
      <Svg width={SIZE} height={SIZE} viewBox="0 0 64 64">
        {[1, part].map((x, i) => (
          <Circle key={i} cx={32} cy={32} r={R} fill="none" stroke={i ? tone : colors.cardBorder} strokeWidth={i ? 4 : 3}
            strokeDasharray={arc(x)} strokeLinecap={x > 0.01 ? "round" : "butt"} transform={`rotate(${90 + 180 * OPEN} 32 32)`} />
        ))}
        <Sign name={icon} color={tone} transform="translate(20.500 19.500) scale(0.96)" />
      </Svg>
      <Text style={styles.value} testID={testID}>{value}</Text>
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  gauge: { alignItems: "center", flex: 1, gap: 1 },
  value: { color: colors.text, fontFamily: typeface, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"], marginTop: -6 },
  label: { color: colors.muted, fontSize: 12 },
});
