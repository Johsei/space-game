// Fallback outside the browser: the 3D view needs WebGL in a browser (AP-13). The native app
// (AP-07b) gets its own canvas (expo-gl) later.
import { StyleSheet, Text, View } from "react-native";

import type { FocusKey, SolarRenderer } from "@/scene3d/renderer";
import { colors, space } from "@/theme";

export interface SolarSystem3DProps {
  initialFocus: FocusKey;
  names: Record<FocusKey, string>;
  onReady?: (r: SolarRenderer) => void;
  onFocus?: (key: FocusKey) => void;
}

export function SolarSystem3D(_props: SolarSystem3DProps) {
  return (
    <View style={styles.box}>
      <Text style={styles.text}>Die 3D-Ansicht gibt es vorerst nur im Browser.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl },
  text: { color: colors.muted, textAlign: "center" },
});
