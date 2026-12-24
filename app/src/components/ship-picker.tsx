// Which ship to fly (AP-32): one button a class, and what the chosen one can do.
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { flightStyles } from "@/components/flight-parts";
import { TouchButton } from "@/components/touch-controls";
import { shipFacts, ShipModel } from "@/core/sortie";
import { SHIP_KIND, SHIP_NAME, shipFactsLine } from "@/flight/words";
import { loadSettings, storeSettings } from "@/save";

const MODELS = [ShipModel.Kestrel, ShipModel.Heron, ShipModel.Albatross] as const;

/** The class flown last on this device. */
export function lastShip(): ShipModel {
  const { ship } = loadSettings();
  return ship !== undefined && MODELS.includes(ship) ? ship : ShipModel.Kestrel;
}

export function ShipPicker({ model, onPick }: { model: ShipModel; onPick: (m: ShipModel) => void }) {
  const facts = useMemo(() => shipFacts(), []);
  const chosen = facts.find((f) => f.model === model)!;
  return (
    <View style={styles.box}>
      <View style={styles.row}>
        {MODELS.map((m) => (
          <View key={m} style={styles.grow}>
            <TouchButton label={SHIP_NAME[m]} testID={`ship-${ShipModel[m]}`} height={44} active={m === model} onTap={() => {
              storeSettings({ ...loadSettings(), ship: m });
              onPick(m);
            }} />
          </View>
        ))}
      </View>
      <Text style={flightStyles.small} testID="ship-facts">{SHIP_KIND[model]}: {shipFactsLine(chosen)}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 6 },
  row: { flexDirection: "row", gap: 6 },
  grow: { flexGrow: 1 },
});
