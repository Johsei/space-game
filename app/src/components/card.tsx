import type { ReactNode } from "react";
import { StyleSheet, Text, View } from "react-native";

import { colors, space, typeface } from "@/theme";

import { frame, LOOKS } from "./frame";

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <View style={styles.card}>
      {title !== undefined && <Text style={styles.title}>{title}</Text>}
      {children}
    </View>
  );
}

export function Row({ label, value, testID }: { label: string; value: string; testID?: string }) {
  return (
    <View style={styles.row}>
      <Text style={styles.label}>{label}</Text>
      <Text style={styles.value} testID={testID}>
        {value}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: space.l, gap: space.s, ...frame(LOOKS.card),
  },
  title: { color: colors.muted, fontFamily: typeface, fontSize: 13, fontWeight: "700" },
  row: { flexDirection: "row", justifyContent: "space-between", gap: space.m },
  label: { color: colors.muted, fontSize: 15 },
  value: { color: colors.text, fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] },
});
