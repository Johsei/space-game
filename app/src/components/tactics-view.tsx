// Fallback outside the browser: the fight over long distances runs in the web version only (AP-18).
import { StyleSheet, Text, View } from "react-native";

import type { QualityKey } from "@/probe3d/quality";
import type { Margins, TacticsRenderer } from "@/probe3d/tactics";
import type { TacticsSession } from "@/tactics/session";
import { colors, space } from "@/theme";

export interface TacticsViewProps {
  session: TacticsSession;
  quality: QualityKey;
  /** Every pixel of the screen is drawn. */
  full?: boolean;
  margins: Margins;
  onFrame: () => void;
  onTap: (at: { contact?: number; x: number; y: number }) => void;
  onMoved: (moved: boolean) => void;
  onReady: (r: TacticsRenderer) => void;
  onProblem: (text: string, fatal: boolean) => void;
  /** The graphics chip has dropped the picture; answers whether a new one is on its way. */
  onLost: () => boolean;
}

export function TacticsMap(_props: TacticsViewProps) {
  return (
    <View style={styles.box}>
      <Text style={styles.text}>Das Lagebild gibt es nur im Browser.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flex: 1, alignItems: "center", justifyContent: "center", padding: space.xl },
  text: { color: colors.muted, textAlign: "center" },
});
