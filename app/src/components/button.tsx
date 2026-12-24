import { Pressable, StyleSheet, Text } from "react-native";

import { colors, space, typeface } from "@/theme";

import { frame, LOOKS } from "./frame";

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
        styles.button, kind === "secondary" && styles.secondary, disabled && styles.disabled,
        pressed && styles.pressed,
      ]}>
      <Text style={[styles.text, kind === "secondary" && styles.secondaryText]}>{title}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 46, paddingHorizontal: space.l, alignItems: "center", justifyContent: "center", ...frame(LOOKS.main),
  },
  secondary: frame(LOOKS.glass),
  disabled: { opacity: 0.4 },
  pressed: { opacity: 0.75 },
  text: { color: "#06101f", fontFamily: typeface, fontSize: 15, fontWeight: "700" },
  secondaryText: { color: colors.text },
});
