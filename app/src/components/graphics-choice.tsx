// Buttons for the graphics level; the same everywhere it can be chosen.
import { StyleSheet, Text, View } from "react-native";

import { TouchButton } from "@/components/touch-controls";
import { LEVELS, type QualityKey } from "@/probe3d/quality";
import { colors, space } from "@/theme";
import type { Graphics } from "@/use-quality";

const NAME: Record<QualityKey, string> = { low: "Niedrig", medium: "Mittel", high: "Hoch", ultra: "Ultra" };

export function GraphicsChoice({ graphics }: { graphics: Graphics }) {
  const { chosen, choose, quality, fell, refused, full, fullFell, setFull, profile } = graphics;
  return (
    <View style={styles.box}>
      <View style={styles.row}>
        {[undefined, ...LEVELS].map((q) => (
          <TouchButton key={q ?? "auto"} label={q ? NAME[q] : "Automatisch"} testID={`graphics-${q ?? "auto"}`} height={40} active={chosen === q} onTap={() => choose(q)} />
        ))}
      </View>
      <Text style={styles.hint}>
        {fell ? `Mit „${NAME[fell]}“ hat der Browser das Spiel geschlossen, wahrscheinlich fehlte Speicher. Deshalb jetzt „${NAME[quality]}“.`
          : chosen === "ultra" ? "Für Computer mit guter Grafikkarte und die neuesten Handys. Braucht viel Strom." : chosen ? "Fest eingestellt."
          : profile ? `Auf dein Gerät zugeschnitten: „${NAME[quality]}“${profile.scale < 1 ? ` mit ${Math.round(100 * profile.scale)} % Auflösung` : ""}${profile.bare ? ", Räume ohne Kontaktschatten" : ""}. Das bleibt so, mitten im Flug ändert sich die Stufe nicht.`
          : "Vor dem nächsten Flug probiert das Spiel ein paar Sekunden lang aus, was dein Gerät flüssig schafft, und bleibt dann dabei."}
      </Text>
      {profile && <View style={styles.row}>
        <TouchButton label="Neu ausprobieren" testID="graphics-again" height={40} onTap={() => choose(undefined)} />
      </View>}
      <View style={styles.row}>
        <TouchButton label="Volle Auflösung" testID="graphics-full" height={40} active={full} onTap={() => setFull(!full)} />
      </View>
      <Text style={styles.hint}>
        {fullFell ? "Mit voller Auflösung hat der Browser das Spiel geschlossen, wahrscheinlich fehlte Speicher. Deshalb ist sie wieder aus."
          : full ? "Jeder Bildpunkt deines Displays wird gezeichnet. Kostet viel Strom. Wird es zu langsam, sinkt bei „Automatisch“ die Stufe statt der Auflösung."
          : "Aus: Das Bild wird etwas gröber gezeichnet und an den Kanten entlang scharf hochgerechnet. Wird es zu langsam, sinkt die Auflösung."}
      </Text>
      {refused && <Text style={[styles.hint, { color: colors.warn }]} testID="graphics-refused">
        Dein Browser gibt den Grafikchip gerade nur eingeschränkt frei (WebGL statt WebGPU), das Bild ist dadurch langsamer. Lade die Seite neu. Hilft das nicht, schließe den Browser ganz.
      </Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 6, flexShrink: 1 },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.s },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 16 },
});
