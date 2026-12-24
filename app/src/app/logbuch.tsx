// The log book: everything that happened, newest first, grouped by day.
import { StyleSheet, Text, View } from "react-native";

import { Card } from "@/components/card";
import { Screen } from "@/components/screen";
import { etToDate } from "@/core";
import { clock, dayName } from "@/format";
import { historyLine } from "@/game-text";
import { text } from "@/text-styles";
import { colors, space } from "@/theme";
import { useGame } from "@/use-game";

const MAX_LINES = 200;

export default function LogScreen() {
  const { result } = useGame();
  if (!result?.ok) {
    return (
      <Screen title="Logbuch">
        <Text style={text.body}>Noch leer. Übernimm unter „Reise“ einen Frachter.</Text>
      </Screen>
    );
  }
  const view = result.view;
  const days: { day: string; lines: { time: string; text: string }[] }[] = [];
  for (const h of view.history.slice(-MAX_LINES).reverse()) {
    const at = etToDate(h.atEt);
    const day = dayName(at);
    if (days.at(-1)?.day !== day) days.push({ day, lines: [] });
    days.at(-1)!.lines.push({ time: clock(at), text: historyLine(h, view) });
  }
  return (
    <Screen title="Logbuch" subtitle={view.ship.name}>
      {days.map((d) => (
        <Card key={d.day} title={d.day}>
          {d.lines.map((l, i) => (
            <View key={i} style={styles.line}>
              <Text style={styles.time}>{l.time}</Text>
              <Text style={[text.body, styles.grow]}>{l.text}</Text>
            </View>
          ))}
        </Card>
      ))}
    </Screen>
  );
}

const styles = StyleSheet.create({
  line: { flexDirection: "row", gap: space.m },
  grow: { flex: 1 },
  time: { color: colors.muted, fontSize: 13, lineHeight: 21, width: 44, fontVariant: ["tabular-nums"] },
});
