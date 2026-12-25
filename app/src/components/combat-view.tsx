// Fallback outside the browser: the fight runs in the web version only (AP-15).
import { StyleSheet, Text, View } from "react-native";

import type { CombatSession } from "@/combat/session";
import type { CombatEvent, CombatView as Fight } from "@/core/combat";
import type { QualityKey } from "@/probe3d/quality";
import type { ScopeSpot } from "@/probe3d/scope";
import type { LightKey } from "@/probe3d/stage";
import { colors, space } from "@/theme";

export interface CombatViewProps {
  session: CombatSession;
  quality: QualityKey;
  /** Every pixel of the screen is drawn. */
  full?: boolean;
  light: LightKey;
  shipName: string;
  /** Where the hologram map stands; undefined = off. */
  scope: ScopeSpot | undefined;
  onFrame: (view: Fight, events: readonly CombatEvent[]) => void;
  onReady: () => void;
  onProblem: (text: string, fatal: boolean) => void;
  /** The graphics chip has dropped the picture; answers whether a new one is on its way. */
  onLost: () => boolean;
}

export function CombatView(_props: CombatViewProps) {
  return (
    <View style={styles.box}>
      <Text style={styles.text}>Das Gefecht gibt es nur im Browser.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl },
  text: { color: colors.muted, textAlign: "center" },
});
