import { Pressable, StyleSheet, Text, View } from "react-native";

import { BODY_COLORS, BODY_NAMES } from "@/bodies";
import type { BodyKey } from "@/core";
import { colors, space } from "@/theme";

interface Props {
  label: string;
  bodies: readonly BodyKey[];
  value: BodyKey;
  disabled?: BodyKey;
  onChange: (b: BodyKey) => void;
}

export function BodyPicker({ label, bodies, value, disabled, onChange }: Props) {
  return (
    <View style={styles.wrap}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.chips} accessibilityRole="radiogroup">
        {bodies.map((b) => {
          const selected = b === value;
          const off = b === disabled;
          return (
            <Pressable
              key={b}
              disabled={off}
              onPress={() => onChange(b)}
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled: off }}
              style={[styles.chip, selected && styles.chipSelected, off && styles.chipOff]}>
              <View style={[styles.dot, { backgroundColor: BODY_COLORS[b] }]} />
              <Text style={[styles.chipText, selected && styles.chipTextSelected]}>
                {BODY_NAMES[b]}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s },
  label: { color: colors.muted, fontSize: 13 },
  chips: { flexDirection: "row", flexWrap: "wrap", gap: space.s },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.cardBorder,
    minHeight: 36,
  },
  chipSelected: { borderColor: colors.accent, backgroundColor: "#16264a" },
  chipOff: { opacity: 0.3 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  chipText: { color: colors.muted, fontSize: 14 },
  chipTextSelected: { color: colors.text, fontWeight: "600" },
});
