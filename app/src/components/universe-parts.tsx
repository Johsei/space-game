// What the start page and the ship share about the universe: who belongs to it, how to get in,
// how to take the ship along.
import { useState } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";

import { Button } from "@/components/button";
import { Newcomer } from "@/components/home-parts";
import { Icon } from "@/components/icon";
import { Qr } from "@/components/room-parts";
import { lastShip } from "@/components/ship-picker";
import type { UniverseGlance } from "@/core/room";
import { SHIP_NAME, STATION_NAME } from "@/flight/words";
import { shortTime } from "@/format";
import { loadPlayer } from "@/online/link";
import { enterUniverse, readUniverse, shipLink, spoken, storeUniverse, type Universe, universeLink, universes } from "@/online/universe";
import type { Link } from "@/online/use-universe";
import { text } from "@/text-styles";
import { colors, space, typeface } from "@/theme";

export interface Person {
  name: string;
  own: boolean;
  /** On board right now. */
  there: boolean;
  note: string;
}

export function Crowd({ people }: { people: readonly Person[] }) {
  return (
    <View style={styles.crowd} testID="universe-crowd">
      {people.map((p, i) => (
        <View key={`${p.name} ${i}`} style={styles.line}>
          <View style={[styles.dot, p.there && styles.on]} />
          <Text style={[styles.name, p.own && styles.own]} numberOfLines={1}>{p.name || "Ohne Namen"}</Text>
          <Text style={styles.note} numberOfLines={1}>{p.note}</Text>
        </View>
      ))}
    </View>
  );
}

const origin = () => (typeof window === "undefined" ? "" : window.location.origin);

function Sharing({ link, title, message, button, testID }: { link: string; title: string; message: string; button: string; testID: string }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(link).then(() => {
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, () => {
    // Not allowed: the code is there to read.
  });
  const share = typeof navigator !== "undefined" && "share" in navigator;
  return (
    <View style={styles.buttons}>
      {share && <Button title={button} testID={`${testID}-share`} onPress={() => {
        // Closing the share sheet is no error.
        navigator.share({ title, text: message, url: link }).catch(() => {});
      }} />}
      <Button title={copied ? "Kopiert" : "Link kopieren"} kind="secondary" testID={`${testID}-copy`} onPress={() => void copy()} />
    </View>
  );
}

export function UniverseInvitation({ code }: { code: string }) {
  const link = universeLink(origin(), code);
  return (
    <View style={styles.invite}>
      <Qr text={link} size={96} />
      <View style={styles.grow}>
        <Text style={styles.note}>Einladungscode</Text>
        <Text style={styles.code} testID="universe-code" selectable>{spoken(code)}</Text>
        <Sharing link={link} title="Lichtminuten" message={`Komm in mein Universum: ${spoken(code)}`} button="Einladen" testID="universe" />
      </View>
    </View>
  );
}

/** Takes the ship to another device: whoever has the link flies it. */
export function ShipMove({ code }: { code: string }) {
  const [open, setOpen] = useState(false);
  if (!open) return <Button title="Auf ein anderes Gerät mitnehmen" kind="secondary" testID="ship-move" onPress={() => setOpen(true)} />;
  const link = shipLink(origin(), code, loadPlayer().key);
  return (
    <View style={styles.invite} testID="ship-move-open">
      <Qr text={link} size={112} />
      <View style={styles.grow}>
        <Text style={text.note}>
          Öffne den Link auf dem anderen Gerät. Wer ihn hat, fliegt dein Schiff: Gib ihn niemandem.
        </Text>
        <Sharing link={link} title="Mein Schiff" message="Mein Schiff in Lichtminuten" button="An mich senden" testID="ship-move" />
      </View>
    </View>
  );
}

/** The link of a ship, on a device that has one already. */
export function ShipArrives({ take, stay }: { take: () => void; stay: () => void }) {
  return (
    <View style={styles.card} testID="ship-arrives">
      <Text style={styles.title}>Anderes Schiff auf dieses Gerät holen?</Text>
      <Text style={text.body}>
        Der Link gehört zu einem anderen Schiff. Dein jetziges fliegt weiter, aber von diesem Gerät kommst du nicht mehr hinein.
        Soll es bleiben, nimm es vorher auf ein anderes Gerät mit.
      </Text>
      <Button title="Schiff wechseln" testID="ship-take" onPress={take} />
      <Button title="Meins behalten" kind="secondary" testID="ship-stay" onPress={stay} />
    </View>
  );
}

/** Goes into the universe behind a code. Without one the player types it. */
export function Joining({ code, here, onDone }: { code?: string; here?: string; onDone?: () => void }) {
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  if (code) {
    const known = universes().some((u) => u.code === code);
    const go = () => onDone?.();
    if (known || here) {
      return (
        <View style={styles.card} testID="universe-invited">
          <Text style={styles.title}>{known ? "Zurück in das andere Universum?" : "Einladung in ein anderes Universum"}</Text>
          <Text style={text.body}>
            {known ? "Dein Schiff dort wartet, wo du es gelassen hast." : `Unter ${spoken(code)} bekommst du ein neues Schiff an Carillon.`}
            {here && " Dein jetziges bleibt, wo es ist, du kannst jederzeit zurück."}
          </Text>
          <Button title="Hinübergehen" testID="universe-enter" onPress={() => {
            enterUniverse(loadPlayer(), lastShip(), code);
            go();
          }} />
          <Button title="Hierbleiben" kind="secondary" testID="universe-stay" onPress={go} />
        </View>
      );
    }
    return (
      <Newcomer title="Du bist eingeladen" button="Übernehmen"
        words="An der Station Carillon, 400 Kilometer über der Erde, wartet ein Schiff auf dich. Es gehört dir und bleibt, wo du es lässt. Ein Konto brauchst du nicht."
        onGo={(model) => {
          enterUniverse(loadPlayer(), model, code);
          go();
        }}>
        <Text style={text.note}>Universum {spoken(code)}</Text>
      </Newcomer>
    );
  }
  if (!open) return <Button title="Ich habe einen Einladungscode" kind="secondary" testID="universe-have-code" onPress={() => setOpen(true)} />;
  const read = readUniverse(typed);
  return (
    <View style={styles.typing}>
      <TextInput value={typed} onChangeText={setTyped} placeholder="Code oder Link" placeholderTextColor={colors.muted} style={styles.input}
        autoCapitalize="characters" autoCorrect={false} testID="universe-typed" accessibilityLabel="Einladungscode oder Link" />
      <Button title="Weiter" disabled={!read} testID="universe-join" onPress={() => {
        const url = new URL(window.location.href);
        url.search = `?universum=${read}`;
        // The key of a ship may be in there, too.
        url.hash = /#.*$/.exec(typed.trim())?.[0] ?? "";
        window.location.assign(url.href);
      }} />
    </View>
  );
}

/** Who belongs to it, inviting, moving, changing over. */
export function UniverseCard({ universe, now, link, onChange }: { universe: Universe; now: UniverseGlance; link: Link; onChange: () => void }) {
  const [more, setMore] = useState(false);
  const date = new Date();
  const people = now.ships.map((s): Person => ({
    name: s.name, own: s.own, there: s.there && !s.own,
    note: `${SHIP_NAME[s.model]}, ${s.own ? "dein Schiff" : s.there ? "fliegt gerade"
      : `${s.dockedAt === undefined ? "auf einer Umlaufbahn" : `an ${STATION_NAME[s.dockedAt]}`}, zuletzt da ${shortTime(new Date(s.seenUnixS * 1000), date)}`}`,
  }));
  const others = universes().filter((u) => u.code !== universe.code);
  return (
    <View style={styles.card}>
      {link === "off" && (
        <Text style={text.note} testID="universe-off">
          Der Server ist gerade nicht erreichbar. Du siehst den letzten bekannten Stand, der Simulator geht trotzdem.
        </Text>
      )}
      <Crowd people={people} />
      <UniverseInvitation code={universe.code} />
      {more ? (
        <>
          <ShipMove code={universe.code} />
          {others.map((u) => (
            <Button key={u.code} title={`Hinüber in ${spoken(u.code)}`} kind="secondary" testID={`universe-other-${u.code}`} onPress={() => {
              storeUniverse(u, true);
              onChange();
            }} />
          ))}
          <Joining />
        </>
      ) : (
        <Button title="Anderes Gerät, anderes Universum" kind="secondary" testID="universe-more" onPress={() => setMore(true)} />
      )}
      <View style={styles.hint}>
        <Icon name="info" color={colors.muted} size={16} />
        <Text style={[text.note, styles.grow]}>Hier schießt niemand auf Mitspieler. Für Gefechte gibt es den Simulator.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: space.m, borderRadius: 16, borderWidth: 1, borderColor: colors.cardBorder, backgroundColor: colors.card, padding: space.l },
  title: { color: colors.text, fontFamily: typeface, fontSize: 18, fontWeight: "700" },
  crowd: { gap: 2 },
  line: { flexDirection: "row", alignItems: "center", gap: space.s, minHeight: 28 },
  dot: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: colors.muted },
  on: { backgroundColor: colors.good, borderColor: colors.good },
  name: { color: colors.text, fontSize: 15, fontWeight: "600", flexShrink: 0, maxWidth: "45%" },
  own: { color: colors.accent },
  note: { color: colors.muted, fontSize: 13, flex: 1 },
  invite: { flexDirection: "row", gap: space.m, alignItems: "center" },
  grow: { flex: 1 },
  code: { color: colors.text, fontFamily: typeface, fontSize: 20, fontWeight: "700", letterSpacing: 1.5 },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.s, marginTop: 6 },
  typing: { gap: space.s },
  input: { minHeight: 48, borderRadius: 10, borderWidth: 1, borderColor: colors.cardBorder, color: colors.text, paddingHorizontal: space.m, fontSize: 16 },
  hint: { flexDirection: "row", gap: space.s, alignItems: "flex-start" },
});
