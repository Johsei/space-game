// Buttons for the graphics level; the same everywhere it can be chosen.
import { StyleSheet, Text, View } from "react-native";

import { TouchButton } from "@/components/touch-controls";
import type { QualityKey } from "@/probe3d/quality";
import { colors, space } from "@/theme";
import type { Graphics } from "@/use-quality";

const NAME: Record<QualityKey, string> = { low: "Niedrig", medium: "Mittel", high: "Hoch" };
const LEVELS: (QualityKey | undefined)[] = [undefined, "low", "medium", "high"];

export function GraphicsChoice({ graphics }: { graphics: Graphics }) {
  const { chosen, choose, quality } = graphics;
  return (
    <View style={styles.box}>
      <View style={styles.row}>
        {LEVELS.map((q) => (
          <TouchButton key={q ?? "auto"} label={q ? NAME[q] : "Automatisch"} testID={`graphics-${q ?? "auto"}`} height={40} active={chosen === q} onTap={() => choose(q)} />
        ))}
      </View>
      <Text style={styles.hint}>
        {chosen ? "Fest eingestellt. Wird es zu langsam, sinkt nur die Auflösung."
          : `Gerade „${NAME[quality]}“. Schafft dein Gerät das nicht flüssig, geht es von selbst eine Stufe tiefer.`}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 6, flexShrink: 1 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.s },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 16 },
});
