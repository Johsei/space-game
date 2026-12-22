import { TabList, Tabs, TabSlot, TabTrigger, type TabTriggerSlotProps } from "expo-router/ui";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, type PressableProps, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

import { initCore } from "@/core";
import { colors, maxContentWidth, space } from "@/theme";

type CoreState = "loading" | "ready" | { error: string };

export default function RootLayout() {
  const [core, setCore] = useState<CoreState>("loading");
  useEffect(() => {
    initCore().then(
      () => setCore("ready"),
      (e: unknown) => setCore({ error: String(e) }),
    );
  }, []);

  return (
    <SafeAreaProvider style={{ backgroundColor: colors.background }}>
      <StatusBar style="light" />
      {core === "ready" ? (
        <AppTabs />
      ) : (
        <View style={styles.center}>
          {core === "loading" ? (
            <ActivityIndicator color={colors.accent} />
          ) : (
            <Text style={styles.error}>Bordcomputer nicht erreichbar: {core.error}</Text>
          )}
        </View>
      )}
    </SafeAreaProvider>
  );
}

function AppTabs() {
  const insets = useSafeAreaInsets();
  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.slot} />
      <TabList style={[styles.tabBar, { paddingBottom: Math.max(insets.bottom, space.s) }]}>
        <TabTrigger name="index" href="/" asChild>
          <TabButton>Brücke</TabButton>
        </TabTrigger>
        <TabTrigger name="sonnensystem" href="/sonnensystem" asChild>
          <TabButton>Sonnensystem</TabButton>
        </TabTrigger>
        <TabTrigger name="planer" href="/planer" asChild>
          <TabButton>Planer</TabButton>
        </TabTrigger>
      </TabList>
    </Tabs>
  );
}

function TabButton({ children, isFocused, ...props }: TabTriggerSlotProps) {
  return (
    // TabTrigger hands over the press handlers; its ref type differs from Pressable's.
    <Pressable {...(props as PressableProps)} style={styles.tab} accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}>
      <Text style={[styles.tabText, isFocused && styles.tabTextFocused]}>{children}</Text>
      <View style={[styles.tabMark, isFocused && styles.tabMarkFocused]} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  slot: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl },
  error: { color: colors.warn, textAlign: "center" },
  tabBar: {
    flexDirection: "row",
    alignSelf: "stretch",
    justifyContent: "center",
    borderTopWidth: 1,
    borderTopColor: colors.cardBorder,
    backgroundColor: colors.background,
    paddingTop: space.s,
  },
  tab: {
    flex: 1,
    maxWidth: maxContentWidth / 3,
    alignItems: "center",
    gap: 6,
    paddingVertical: space.xs,
    minHeight: 44,
  },
  tabText: { color: colors.muted, fontSize: 15, fontWeight: "600" },
  tabTextFocused: { color: colors.text },
  tabMark: { width: 24, height: 3, borderRadius: 2, backgroundColor: "transparent" },
  tabMarkFocused: { backgroundColor: colors.accent },
});
