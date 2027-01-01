import { usePathname } from "expo-router";
import { TabList, Tabs, TabSlot, TabTrigger, type TabTriggerSlotProps } from "expo-router/ui";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, type PressableProps, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

import { Icon, type IconName } from "@/components/icon";
import { initCore } from "@/core";
import { countVisit } from "@/test-stats";
import { colors, maxContentWidth, space, typeface } from "@/theme";
import { hasNews, useGame } from "@/use-game";
import { fillScreen } from "@/whole-screen";

type CoreState = "loading" | "ready" | { error: string };

export default function RootLayout() {
  const [core, setCore] = useState<CoreState>("loading");
  useEffect(() => {
    fillScreen();
    initCore().then(
      () => {
        countVisit(new Date());
        setCore("ready");
      },
      (e: unknown) => setCore({ error: String(e) }),
    );
    if (typeof document === "undefined") return;
    // Coming back to the open app is a visit, too (fun test, AP-10; counted on the device only).
    const onVisible = () => {
      if (document.visibilityState === "visible") countVisit(new Date());
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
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
  const { save, result } = useGame();
  // The bar belongs to the freight voyage. Everything else is reached from the start page.
  const voyage = ["/reise", "/logbuch", "/schiff"].includes(usePathname());
  const asks = result?.ok === true && (result.view.openEvent !== undefined || hasNews(save!, result.view));
  return (
    <Tabs style={styles.root}>
      <TabSlot style={styles.slot} />
      <TabList style={[styles.tabBar, !voyage && styles.hidden, { paddingBottom: Math.max(insets.bottom, space.s) }]}>
        <TabTrigger name="index" href="/" asChild>
          <TabButton icon="home">Start</TabButton>
        </TabTrigger>
        <TabTrigger name="reise" href="/reise" asChild>
          <TabButton icon="freight" alert={asks}>Reise</TabButton>
        </TabTrigger>
        <TabTrigger name="logbuch" href="/logbuch" asChild>
          <TabButton icon="log">Logbuch</TabButton>
        </TabTrigger>
        <TabTrigger name="schiff" href="/schiff" asChild>
          <TabButton icon="people">Schiff</TabButton>
        </TabTrigger>
        {/* The router wants a trigger for every route. */}
        <TabTrigger name="sonnensystem" href="/sonnensystem" style={styles.hidden} />
        <TabTrigger name="planer" href="/planer" style={styles.hidden} />
        <TabTrigger name="einstellungen" href="/einstellungen" style={styles.hidden} />
        <TabTrigger name="cockpit" href="/cockpit" style={styles.hidden} />
        <TabTrigger name="flug" href="/flug" style={styles.hidden} />
        <TabTrigger name="aufgabe" href="/aufgabe" style={styles.hidden} />
        <TabTrigger name="raum" href="/raum" style={styles.hidden} />
        <TabTrigger name="konto" href="/konto" style={styles.hidden} />
        <TabTrigger name="universum" href="/universum" style={styles.hidden} />
        <TabTrigger name="schleichfahrt" href="/schleichfahrt" style={styles.hidden} />
        <TabTrigger name="messen" href="/messen" style={styles.hidden} />
      </TabList>
    </Tabs>
  );
}

function TabButton({ children, isFocused, icon, alert, ...props }: TabTriggerSlotProps & {
  icon: IconName;
  /** Something waits there. */
  alert?: boolean;
}) {
  return (
    // TabTrigger hands over the press handlers; its ref type differs from Pressable's.
    <Pressable {...(props as PressableProps)} style={styles.tab} accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}>
      <Icon name={icon} color={isFocused ? colors.accent : colors.muted} />
      {alert && <View style={styles.badge} accessibilityLabel="Neues" />}
      <Text style={[styles.tabText, isFocused && styles.tabTextFocused]}>{children}</Text>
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
    maxWidth: maxContentWidth / 4,
    alignItems: "center",
    gap: 2,
    paddingVertical: space.xs,
    minHeight: 48,
  },
  tabText: { color: colors.muted, fontFamily: typeface, fontSize: 12 },
  tabTextFocused: { color: colors.text },
  hidden: { display: "none" },
  badge: {
    position: "absolute",
    top: 2,
    left: "50%",
    marginLeft: 9,
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: colors.warn,
  },
});
