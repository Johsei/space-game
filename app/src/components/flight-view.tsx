// Fallback outside the browser: the flight mode runs in the web version only (AP-11).
import { StyleSheet, Text, View } from "react-native";

import type { FlightSession } from "@/flight/session";
import type { CameraKey, FlightRenderer } from "@/probe3d/flight";
import type { QualityKey } from "@/probe3d/quality";
import type { ScopeSpot } from "@/probe3d/scope";
import type { LightKey, StageInfo } from "@/probe3d/stage";
import { colors, space } from "@/theme";

export interface FlightViewProps {
  session: FlightSession;
  quality: QualityKey;
  light: LightKey;
  camera: CameraKey;
  shipName: string;
  /** Where the hologram map stands; undefined = off. */
  scope: ScopeSpot | undefined;
  /** Text next to the mark on the target. */
  targetLabel: string;
  /** Before every picture, to ask the gamepad. */
  onFrame: () => void;
  /** Whether the player has moved the camera away from its usual place. */
  onLook: (moved: boolean) => void;
  onReady: (r: FlightRenderer) => void;
  onInfo: (info: StageInfo) => void;
  onProblem: (text: string, fatal: boolean) => void;
}

export function FlightView(_props: FlightViewProps) {
  return (
    <View style={styles.box}>
      <Text style={styles.text}>Den Flugmodus gibt es nur im Browser.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl },
  text: { color: colors.muted, textAlign: "center" },
});
