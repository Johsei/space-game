// Account and jobs of the player in the universe, seen without going on board (AP-90): how they are right now, also if the
// ship has arrived somewhere on its own meanwhile.
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Text } from "react-native";

import { Card } from "@/components/card";
import { Section } from "@/components/home-parts";
import { Screen } from "@/components/screen";
import { AccountView, JobBoard, Tasks } from "@/components/trade-parts";
import { business, jobBoard } from "@/core/trade";
import { useUniverse } from "@/online/use-universe";
import { text } from "@/text-styles";

export default function AccountScreen() {
  const [active, setActive] = useState(true);
  useFocusEffect(useCallback(() => {
    setActive(true);
    return () => setActive(false);
  }, []));
  const { universe, now } = useUniverse(active);
  const t = Date.now() / 1000;
  const mine = universe && business(universe.own, t);
  const docked = now?.ships.find((s) => s.own)?.dockedAt;
  return (
    <Screen title="Konto und Aufträge" onBack={() => router.navigate("/")}>
      {mine ? (
        <>
          <Card><AccountView business={mine} /></Card>
          <Section title="Deine Aufträge"><Tasks business={mine} /></Section>
          {docked !== undefined && (
            <>
              <JobBoard station={docked} offers={jobBoard(universe.own, docked, t)} />
              <Text style={text.note}>Annehmen kannst du sie an Bord, unter „Aufträge“.</Text>
            </>
          )}
        </>
      ) : <Text style={text.body}>Ein Konto bekommst du mit deinem Schiff.</Text>}
    </Screen>
  );
}
