// Small controls shared by the game screens: segmented choice, chips, foldable card, link row.
import { type ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { colors, space, typeface } from "@/theme";

import { frame, LOOKS } from "./frame";
import { Icon } from "./icon";

export function Segmented<T extends string | number>({ options, value, onChange, testID, label }: {
  options: { value: T; label: string }[];
  value: T;
  onChange: (v: T) => void;
  testID?: string;
  label: string;
}) {
  return (
    <View style={styles.segments} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="radio"
            accessibilityState={{ selected, checked: selected }} testID={testID && `${testID}-${o.value}`}
            style={[styles.segment, selected && styles.segmentSelected]}>
            <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function Tag({ text, tone = "plain" }: { text: string; tone?: "plain" | "good" | "warn" }) {
  return (
    <View style={styles.tag}>
      <Text style={[styles.tagText, tone === "good" && styles.good, tone === "warn" && styles.warn]}>
        {text}
      </Text>
    </View>
  );
}

/** A card that shows one line until it is opened. */
export function Foldable({ title, summary, children, testID }: {
  title: string;
  summary?: string;
  children: ReactNode;
  testID?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.card}>
      <Pressable onPress={() => setOpen(!open)} style={styles.head} accessibilityRole="button"
        accessibilityState={{ expanded: open }} testID={testID}>
        <View style={styles.headText}>
          <Text style={styles.title}>{title}</Text>
          {summary !== undefined && !open && <Text style={styles.summary}>{summary}</Text>}
        </View>
        <View style={open ? styles.up : styles.down}><Icon name="forth" color={colors.muted} size={20} /></View>
      </Pressable>
      {open && <View style={styles.body}>{children}</View>}
    </View>
  );
}

export function LinkRow({ title, hint, onPress, testID }: {
  title: string;
  hint: string;
  onPress: () => void;
  testID?: string;
}) {
  return (
    <Pressable onPress={onPress} style={[styles.card, styles.head, styles.link]} accessibilityRole="link" testID={testID}>
      <View style={styles.headText}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.summary}>{hint}</Text>
      </View>
      <Icon name="forth" color={colors.muted} size={20} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  segments: { flexDirection: "row", ...frame({ ...LOOKS.card, cut: 10 }) },
  segment: { flex: 1, minHeight: 44, margin: -1, alignItems: "center", justifyContent: "center", paddingHorizontal: space.xs, borderWidth: 1, borderColor: "transparent" },
  segmentSelected: frame(LOOKS.on),
  segmentText: { color: colors.muted, fontFamily: typeface, fontSize: 13, fontWeight: "700", textAlign: "center" },
  segmentTextSelected: { color: "#ffffff" },
  tag: { borderRadius: 6, backgroundColor: "#1a2340", paddingHorizontal: 8, paddingVertical: 3 },
  tagText: { color: colors.text, fontSize: 13, fontVariant: ["tabular-nums"] },
  good: { color: colors.good },
  warn: { color: colors.warn },
  card: frame(LOOKS.card),
  head: { flexDirection: "row", alignItems: "center", gap: space.m, minHeight: 56, paddingHorizontal: space.l, paddingVertical: space.m },
  link: { minHeight: 64 },
  headText: { flex: 1, gap: 2 },
  title: { color: colors.text, fontFamily: typeface, fontSize: 15, fontWeight: "700" },
  summary: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  down: { transform: [{ rotate: "90deg" }] },
  up: { transform: [{ rotate: "-90deg" }] },
  body: { paddingHorizontal: space.l, paddingBottom: space.l, gap: space.s },
});
