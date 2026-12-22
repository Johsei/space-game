import { Pressable, StyleSheet, Text } from "react-native";

import { colors, space } from "@/theme";

export function Button({ title, onPress, kind = "primary", disabled, testID }: {
  title: string;
  onPress: () => void;
  kind?: "primary" | "secondary";
  disabled?: boolean;
  testID?: string;
}) {
  return (
    <Pressable onPress={onPress} disabled={disabled} testID={testID} accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        kind === "secondary" && styles.secondary,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}>
      <Text style={[styles.text, kind === "secondary" && styles.secondaryText]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 44,
    borderRadius: 10,
    paddingHorizontal: space.l,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.accent,
  },
  secondary: { backgroundColor: "transparent", borderWidth: 1, borderColor: colors.cardBorder },
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.75 },
  text: { color: "#06101f", fontSize: 16, fontWeight: "700" },
  secondaryText: { color: colors.text, fontWeight: "600" },
});
