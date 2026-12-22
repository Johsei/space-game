// Fallback outside the browser: the graphics probe runs in the web version only (AP-11a).
import { StyleSheet, Text, View } from "react-native";

import type { ProbeInfo, ProbeRenderer } from "@/probe3d/renderer";
import type { QualityKey } from "@/probe3d/quality";
import { colors, space } from "@/theme";

export interface GraphicsProbeProps {
  quality: QualityKey;
  forceWebGL: boolean;
  shipName: string;
  onReady: (r: ProbeRenderer) => void;
  onInfo: (info: ProbeInfo) => void;
  onProblem: (text: string, fatal: boolean) => void;
}

export function GraphicsProbe(_props: GraphicsProbeProps) {
  return (
    <View style={styles.box}>
      <Text style={styles.text}>Die Grafikprobe gibt es nur im Browser.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl },
  text: { color: colors.muted, textAlign: "center" },
});
