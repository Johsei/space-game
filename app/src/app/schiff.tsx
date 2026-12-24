// The ship: crew, tanks, the standing orders, and the way to planner and settings.
import Slider from "@react-native-community/slider";
import { router } from "expo-router";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Card, Row } from "@/components/card";
import { LinkRow, Segmented } from "@/components/controls";
import { Screen } from "@/components/screen";
import { type GameView, type Orders, Reaction, StrainLevel } from "@/core/game";
import { credits, gForce, mass, speed } from "@/format";
import { CATEGORIES, crewText, REACTION_TITLE, ROLE_TEXT, STRAIN_TEXT } from "@/game-text";
import { text } from "@/text-styles";
import { colors, space } from "@/theme";
import { useGame } from "@/use-game";

export default function ShipScreen() {
  const { result, command } = useGame();
  const view = result?.ok ? result.view : undefined;
  return (
    <Screen title="Schiff" subtitle={view?.ship.name}>
      {view === undefined
        ? <Text style={text.body}>Übernimm zuerst auf der Brücke ein Schiff.</Text>
        : (
          <>
            <CrewCard view={view} />
            <TankCard view={view} />
            <OrdersCard orders={view.orders} capacityKg={view.ship.reactionMassCapacityKg}
              onChange={(orders) => command({ type: "orders", orders })} />
          </>
        )}
      <LinkRow title="Von Hand fliegen" hint="In 3D um die Erde: ablegen, andocken, kämpfen, die Umlaufbahn ändern" testID="open-flight"
        onPress={() => router.navigate("/flug")} />
      <LinkRow title="Zusammen fliegen" hint="Mit Freunden im selben Raum: gegeneinander oder gemeinsam gegen Wellen" testID="open-room"
        onPress={() => router.navigate("/raum")} />
      <LinkRow title="Aufgabe des Tages" hint="Andocken auf Zeit: jeden Tag eine neue Aufgabe für alle, mit Bestenliste" testID="open-trial"
        onPress={() => router.navigate("/aufgabe")} />
      <LinkRow title="Lagebild" hint="Ein Gefecht über 50.000 km: verstecken, täuschen, durchkommen" testID="open-tactics"
        onPress={() => router.navigate("/lagebild")} />
      <LinkRow title="Reiseplaner" hint="Reisen zwischen den Planeten durchrechnen" testID="open-planner"
        onPress={() => router.navigate("/planer")} />
      <LinkRow title="Einstellungen" hint="Ruhezeiten, Sicherung, Testbericht" testID="open-settings"
        onPress={() => router.navigate("/einstellungen")} />
    </Screen>
  );
}

function CrewCard({ view }: { view: GameView }) {
  return (
    <Card title="Crew">
      {view.crew.map((c) => (
        <View key={c.name} style={styles.person}>
          <View style={styles.grow}>
            <Text style={styles.name}>{c.name}</Text>
            <Text style={text.note}>{ROLE_TEXT[c.role]} · angenehm bis {gForce(c.comfortMPerS2)}</Text>
          </View>
          <Text style={[styles.name, c.level === StrainLevel.Fine ? styles.good : styles.warn]}>
            {STRAIN_TEXT[c.level]}
          </Text>
        </View>
      ))}
      <Text style={text.note}>{crewText(view)}</Text>
    </Card>
  );
}

function TankCard({ view }: { view: GameView }) {
  const s = view.ship;
  return (
    <Card title="Tanks und Ladung">
      <View style={styles.bar}>
        <View style={[styles.fill, { width: `${(100 * s.reactionMassKg) / s.reactionMassCapacityKg}%` }]} />
      </View>
      <Row label="Reaktionsmasse" value={`${mass(s.reactionMassKg)} von ${mass(s.reactionMassCapacityKg)}`} />
      <Row label="Fracht" value={s.cargoKg === 0 ? "leer" : mass(s.cargoKg)} />
      <Row label="Trockenmasse" value={mass(s.dryMassKg)} />
      <Row label="Ausströmgeschwindigkeit" value={speed(s.exhaustVelocityMPerS)} />
    </Card>
  );
}

const REACTIONS = [Reaction.Ask, Reaction.Safe, Reaction.Bold].map((value) => ({
  value,
  label: REACTION_TITLE[value],
}));

function OrdersCard({ orders, capacityKg, onChange }: {
  orders: Orders;
  capacityKg: number;
  onChange: (o: Orders) => void;
}) {
  // While a slider moves only its number changes; the order is given when it is let go.
  const [reserve, setReserve] = useState<number>();
  const [budget, setBudget] = useState<number>();
  const bold = CATEGORIES.some((c) => orders[c.key] === Reaction.Bold);
  return (
    <Card title="Dauerbefehle">
      <Text style={text.note}>
        Was der Bordcomputer tut, wenn unterwegs etwas passiert. „Sicher“ nimmt sofort die vorsichtige
        Lösung, „Zugreifen“ die mutige, solange sie in deinen Grenzen bleibt.
      </Text>
      {CATEGORIES.map((c) => (
        <View key={c.key} style={styles.order}>
          <Text style={styles.name}>{c.title}</Text>
          <Text style={text.note}>{c.hint}</Text>
          <Segmented label={c.title} options={REACTIONS} value={orders[c.key]} testID={`order-${c.key}`}
            onChange={(r) => onChange({ ...orders, [c.key]: r })} />
        </View>
      ))}
      {bold && (
        <View style={styles.order}>
          <Row label="Höchstens ausgeben" value={credits(budget ?? orders.budget)} />
          <Slider minimumValue={0} maximumValue={5_000} step={250} value={orders.budget}
            accessibilityLabel="Höchstens ausgeben"
            onValueChange={setBudget} onSlidingComplete={(v) => onChange({ ...orders, budget: v })}
            minimumTrackTintColor={colors.accent} maximumTrackTintColor={colors.cardBorder}
            thumbTintColor={colors.text} />
          <Row label="Reaktionsmasse zurückhalten" value={mass(reserve ?? orders.reserveKg)} />
          <Slider minimumValue={0} maximumValue={capacityKg} step={5_000} value={orders.reserveKg}
            accessibilityLabel="Reaktionsmasse zurückhalten"
            onValueChange={setReserve} onSlidingComplete={(v) => onChange({ ...orders, reserveKg: v })}
            minimumTrackTintColor={colors.accent} maximumTrackTintColor={colors.cardBorder}
            thumbTintColor={colors.text} />
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1 },
  person: { flexDirection: "row", alignItems: "center", gap: space.m },
  name: { color: colors.text, fontSize: 15, fontWeight: "600" },
  good: { color: colors.good },
  warn: { color: colors.warn },
  bar: { height: 8, borderRadius: 4, backgroundColor: colors.cardBorder, overflow: "hidden" },
  fill: { height: 8, backgroundColor: colors.accent },
  order: { gap: space.xs, paddingTop: space.s },
});
