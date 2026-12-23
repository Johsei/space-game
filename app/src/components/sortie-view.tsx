// Fallback outside the browser: the flight runs in the web version only.
import { StyleSheet, Text, View } from "react-native";

import type { CombatEvent } from "@/core/combat";
import type { SortieSession } from "@/flight/sortie";
import type { QualityKey } from "@/probe3d/quality";
import type { ScopeSpot } from "@/probe3d/scope";
import type { CameraKey, SortieRenderer } from "@/probe3d/sortie";
import type { LightKey } from "@/probe3d/stage";
import { colors, space } from "@/theme";

export interface SortieViewProps {
  session: SortieSession;
  quality: QualityKey;
  light: LightKey;
  shipName: string;
  camera: CameraKey;
  /** The orbit map instead of the ship. */
  map: boolean;
  /** Where the hologram map stands; undefined = off. */
  scope: ScopeSpot | undefined;
  onLook: (moved: boolean) => void;
  onFrame: (events: readonly CombatEvent[]) => void;
  onReady: (renderer: SortieRenderer) => void;
  onProblem: (text: string, fatal: boolean) => void;
}

export function SortieView(_props: SortieViewProps) {
  return (
    <View style={styles.box}>
      <Text style={styles.text}>Den Flug gibt es nur im Browser.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl },
  text: { color: colors.muted, textAlign: "center" },
});
