import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Scroll } from "@/components/scroll";
import { colors, maxContentWidth, space, typeface } from "@/theme";

import { Icon } from "./icon";

export function Screen({ title, subtitle, aside, onBack, backTo = "Start", children }: {
  title: string;
  /** Short value beside the title, e.g. the credits. */
  aside?: string;
  onBack?: () => void;
  backTo?: string;
  subtitle?: string;
  children: ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    <Scroll style={styles.scroll}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + space.l }]}>
      <View style={styles.inner}>
        {onBack !== undefined && (
          <Pressable onPress={onBack} accessibilityRole="link" style={styles.back} testID="back">
            <Icon name="back" color={colors.accent} size={20} />
            <Text style={styles.backText}>{backTo}</Text>
          </Pressable>
        )}
        <View style={styles.head}>
          <Text style={[styles.title, styles.grow]} accessibilityRole="header">{title}</Text>
          {aside !== undefined && <Text style={styles.aside} testID="credits">{aside}</Text>}
        </View>
        {subtitle !== undefined && <Text style={styles.subtitle}>{subtitle}</Text>}
        {children}
      </View>
    </Scroll>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: space.l, paddingBottom: space.xl, alignItems: "center" },
  inner: { width: "100%", maxWidth: maxContentWidth, gap: space.l },
  title: { color: colors.text, fontFamily: typeface, fontSize: 26, fontWeight: "700" },
  grow: { flex: 1 },
  head: { flexDirection: "row", alignItems: "baseline", gap: space.m },
  aside: { color: colors.good, fontSize: 17, fontWeight: "700", fontVariant: ["tabular-nums"] },
  back: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 2, marginLeft: -4, marginBottom: -space.m },
  backText: { color: colors.accent, fontSize: 16 },
  subtitle: { color: colors.muted, fontSize: 14, marginTop: -space.s },
});
