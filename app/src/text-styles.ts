import { StyleSheet } from "react-native";

import { colors } from "@/theme";

export const text = StyleSheet.create({
  body: { color: colors.text, fontSize: 15, lineHeight: 21 },
  lead: { color: colors.text, fontSize: 17, lineHeight: 23, fontWeight: "600" },
  note: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  warn: { color: colors.warn, fontSize: 14, lineHeight: 19 },
});
