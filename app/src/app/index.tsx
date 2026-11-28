import { useMemo, useState } from "react";
import { StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { BODY_NAMES, MAP_BODIES } from "@/bodies";
import { Card, Row } from "@/components/card";
import { Screen } from "@/components/screen";
import { SolarMap } from "@/components/solar-map";
import { type BodyKey, dateToEt, mapBodies } from "@/core";
import { dateTime, distance } from "@/format";
import { colors, maxContentWidth, space } from "@/theme";
import { useNow } from "@/use-now";

export default function MapScreen() {
  const now = useNow(10_000);
  const { width } = useWindowDimensions();
  const size = Math.min(width, maxContentWidth) - 2 * space.l;
  const bodies = useMemo(() => mapBodies(MAP_BODIES, dateToEt(now)), [now]);
  const [selected, setSelected] = useState<BodyKey>("mars");
  const sel = bodies.find((b) => b.key === selected)!;

  return (
    <Screen title="Sonnensystem" subtitle={`Jetzt: ${dateTime(now)}`}>
      <View style={styles.map}>
        <SolarMap bodies={bodies} size={size} selected={selected} onSelect={setSelected} />
      </View>
      <Card title={BODY_NAMES[sel.key]}>
        {sel.key === "earth" ? (
          <Text style={styles.note}>Hier startet die Crew.</Text>
        ) : (
          <Row label="Entfernung zur Erde" value={distance(sel.earthDistanceM)}
            testID="earth-distance" />
        )}
        {sel.key !== "sun" && (
          <Row label="Entfernung zur Sonne" value={distance(sel.sunDistanceM)} />
        )}
      </Card>
      <Text style={styles.note}>
        Blick von Norden auf die Ekliptik. Abstände zur Sonne wurzelskaliert, damit die inneren
        Planeten sichtbar bleiben. Planet antippen für Details.
      </Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  map: { alignItems: "center" },
  note: { color: colors.muted, fontSize: 13, lineHeight: 18 },
});
