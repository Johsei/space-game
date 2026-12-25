// The gear menu over a flight: every choice as a row of buttons, stored at once.
import { StyleSheet, Text, View } from "react-native";

import { GraphicsChoice } from "@/components/graphics-choice";
import { frame, LOOKS } from "@/components/frame";
import { Scroll } from "@/components/scroll";
import { TouchButton } from "@/components/touch-controls";
import { type HelmSetup, MENU } from "@/flight/setup";
import { colors, space, typeface } from "@/theme";
import type { Graphics } from "@/use-quality";

export function HelmMenu({ setup, graphics, onChange, onClose, bottom }: {
  setup: HelmSetup;
  graphics: Graphics;
  onChange: (s: HelmSetup) => void;
  onClose: () => void;
  bottom: number;
}) {
  return (
    <View style={[styles.box, { paddingBottom: bottom + space.m }]} pointerEvents="box-none">
      <View style={styles.card} testID="helm-menu">
        <View style={styles.head}>
          <Text style={styles.title}>Einstellungen</Text>
          <TouchButton icon="close" label="Schließen" testID="helm-menu-close" height={40} onTap={onClose} />
        </View>
        <Scroll contentContainerStyle={styles.list}>
          <HelmChoices setup={setup} onChange={onChange} />
          <View style={styles.part}>
            <Text style={styles.heading}>Grafik</Text>
            <GraphicsChoice graphics={graphics} />
          </View>
        </Scroll>
      </View>
    </View>
  );
}

/** Every choice about flying, also for the settings page. */
export function HelmChoices({ setup, onChange }: { setup: HelmSetup; onChange: (s: HelmSetup) => void }) {
  return MENU.map((part) => (
    <View key={part.title} style={styles.part}>
      <Text style={styles.heading}>{part.title}</Text>
      {part.choices.map((c) => (
        <View key={c.key} style={styles.choice}>
          <Text style={styles.name}>{c.name}</Text>
          <View style={styles.row}>
            {c.options.map(([value, name]) => (
              <TouchButton key={name} label={name} testID={`helm-${c.key}-${value}`} height={40} active={setup[c.key] === value}
                onTap={() => onChange({ ...setup, [c.key]: value })} />
            ))}
          </View>
          {c.hint && <Text style={styles.hint}>{typeof c.hint === "function" ? c.hint(setup) : c.hint}</Text>}
        </View>
      ))}
    </View>
  ));
}

const styles = StyleSheet.create({
  box: { position: "absolute", left: 0, right: 0, bottom: 0, top: 0, justifyContent: "flex-end", alignItems: "center", paddingHorizontal: space.m },
  card: {
    width: "100%", maxWidth: 520, maxHeight: "82%", ...frame(LOOKS.plate),
  },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: space.m },
  title: { color: colors.text, fontFamily: typeface, fontSize: 18, fontWeight: "700" },
  list: { gap: space.l, paddingHorizontal: space.m, paddingBottom: space.l },
  part: { gap: space.m },
  heading: { color: colors.accent, fontFamily: typeface, fontSize: 15, fontWeight: "700" },
  choice: { gap: 6 },
  name: { color: colors.text, fontSize: 14, fontWeight: "600" },
  row: { flexDirection: "row", flexWrap: "wrap", gap: space.s },
  hint: { color: colors.muted, fontSize: 12, lineHeight: 16 },
});
