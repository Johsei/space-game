// Settings by what they are about: flying, picture, player, the freight voyage, the app. Only the
// name goes to others, with the ship.
import { router } from "expo-router";
import { useState } from "react";
import { Linking, StyleSheet, Text, TextInput, View } from "react-native";

import { handOver } from "@/calendar";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Foldable, LinkRow } from "@/components/controls";
import { frame, LOOKS } from "@/components/frame";
import { GraphicsChoice } from "@/components/graphics-choice";
import { HelmChoices } from "@/components/helm-menu";
import { NameField } from "@/components/home-parts";
import { Screen } from "@/components/screen";
import { ShipMove } from "@/components/universe-parts";
import { loadSetup, storeSetup } from "@/flight/setup";
import { loadPlayer, storePlayer } from "@/online/link";
import { useStoredUniverse } from "@/online/use-universe";
import { type Settings, importSave, loadSettings, storeSettings } from "@/save";
import { loadStats, testReport } from "@/test-stats";
import { text } from "@/text-styles";
import { colors, space, typeface } from "@/theme";
import { useGame } from "@/use-game";
import { useQuality } from "@/use-quality";

export default function SettingsScreen() {
  const { save, setSave, result } = useGame();
  const graphics = useQuality(false);
  const [setup, setSetup] = useState(loadSetup);
  return (
    <Screen title="Einstellungen" onBack={() => router.navigate("/")}>
      <Foldable title="Steuerung" summary="Gas geben, Sticks, Hologramm, Blick" testID="settings-helm">
        <HelmChoices setup={setup} onChange={(s) => {
          storeSetup(s);
          setSetup(s);
        }} />
      </Foldable>
      <Card title="Grafik">
        <GraphicsChoice graphics={graphics} />
        <Button title="Messflug" kind="secondary" testID="open-bench" onPress={() => router.navigate("/messen")} />
        <Text style={text.note}>Misst in gut zwei Minuten, wie viel Luft dein Gerät hat und welcher Effekt wie viel kostet.</Text>
      </Card>
      <PlayerCard />
      <Text style={styles.heading} accessibilityRole="header">Frachtfahrt</Text>
      <QuietCard />
      <BackupCard text={save ? JSON.stringify(save) : undefined} />
      {result?.ok && <ReportCard text={testReport(result.view, loadStats())} />}
      {save !== undefined && <NewGameCard onReset={() => {
        setSave(undefined);
        router.navigate("/reise");
      }} />}
      <Text style={styles.heading} accessibilityRole="header">App</Text>
      <Card title="Auf den Home-Bildschirm">
        <Text style={text.body}>
          In Safari auf „Teilen“ und dann „Zum Home-Bildschirm“. Das Spiel startet dann wie eine App im
          Vollbild. Es hat dort seinen eigenen Spielstand: Nimm deinen mit der Sicherung unten mit.
        </Text>
        <Text style={text.note}>
          Safari löscht Daten von Webseiten, die man eine Woche lang nicht besucht. Vom
          Home-Bildschirm aus passiert das nicht.
        </Text>
      </Card>
      <LinkRow title="Bildnachweis" hint="Woher Karten, Menschen und Schrift kommen" testID="open-credits"
        onPress={() => void Linking.openURL("/textures/CREDITS.md")} />
    </Screen>
  );
}

function PlayerCard() {
  const [name, setName] = useState(() => loadPlayer().name);
  const u = useStoredUniverse();
  return (
    <Card title="Spieler">
      <NameField value={name} onChange={(n) => {
        setName(n);
        storePlayer({ ...loadPlayer(), name: n.trim() });
      }} />
      <Text style={text.note}>So sehen dich die anderen. Ein neuer Name gilt, sobald du wieder an Bord gehst.</Text>
      {u && <ShipMove code={u.code} />}
    </Card>
  );
}

function Hour({ label, value, onChange }: { label: string; value: number; onChange: (h: number) => void }) {
  const step = (d: number) => onChange((value + d + 24) % 24);
  return (
    <View style={styles.hour}>
      <Text style={[text.body, styles.grow]}>{label}</Text>
      <Button title="−" kind="secondary" onPress={() => step(-1)} />
      <Text style={styles.time}>{value} Uhr</Text>
      <Button title="+" kind="secondary" onPress={() => step(1)} />
    </View>
  );
}

function QuietCard() {
  const [s, setS] = useState(loadSettings);
  const change = (next: Settings) => {
    setS(next);
    storeSettings(next);
  };
  return (
    <Card title="Ruhezeit">
      <Text style={text.note}>
        In dieser Zeit klingelt keine Erinnerung. Fragen warten bis zum Morgen, wenn sie dann noch offen
        sind.
      </Text>
      <Hour label="Von" value={s.quietFrom} onChange={(quietFrom) => change({ ...s, quietFrom })} />
      <Hour label="Bis" value={s.quietTo} onChange={(quietTo) => change({ ...s, quietTo })} />
    </Card>
  );
}

function BackupCard({ text: backup }: { text?: string }) {
  const [input, setInput] = useState("");
  const [message, setMessage] = useState<string>();
  const [sure, setSure] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(backup!);
      setMessage("Kopiert.");
    } catch {
      setMessage("Kopieren nicht erlaubt. Nimm „Als Datei“.");
    }
  };
  const restore = () => {
    if (backup !== undefined && !sure) {
      setSure(true);
      setMessage("Das ersetzt deinen jetzigen Spielstand. Noch einmal tippen zum Übernehmen.");
      return;
    }
    setSure(false);
    const ok = importSave(input);
    if (ok) setInput("");
    setMessage(ok ? "Spielstand übernommen." : "Das ist keine Sicherung aus diesem Spiel.");
  };
  return (
    <Card title="Sicherung">
      <Text style={text.note}>
        Dein Spielstand liegt nur in diesem Browser. Mit einer Sicherung nimmst du ihn auf ein anderes
        Gerät mit.
      </Text>
      {backup !== undefined && (
        <View style={styles.pair}>
          <View style={styles.grow}>
            <Button title="Kopieren" kind="secondary" testID="backup-copy" onPress={() => void copy()} />
          </View>
          <View style={styles.grow}>
            <Button title="Als Datei" kind="secondary"
              onPress={() => void handOver("spielstand.json", "application/json", backup)} />
          </View>
        </View>
      )}
      <TextInput value={input} placeholder="Sicherung hier einfügen" placeholderTextColor={colors.muted}
        onChangeText={(t) => {
          setInput(t);
          setSure(false);
        }}
        style={styles.input} multiline testID="backup-input" accessibilityLabel="Sicherung einfügen" />
      <Button title="Übernehmen" kind="secondary" disabled={input.trim() === ""} testID="backup-restore"
        onPress={restore} />
      {message !== undefined && <Text style={text.body} testID="backup-message">{message}</Text>}
    </Card>
  );
}

function ReportCard({ text: report }: { text: string }) {
  const [message, setMessage] = useState<string>();
  return (
    <Card title="Testbericht">
      <Text style={text.note}>
        Zählt auf diesem Gerät mit, wie oft du vorbeischaust und wie du entscheidest. Nichts davon wird
        verschickt. Kopier es, wenn du es teilen magst.
      </Text>
      <Text style={styles.report} selectable testID="test-report">{report}</Text>
      <Button title="Kopieren" kind="secondary"
        onPress={() => navigator.clipboard.writeText(report).then(
          () => setMessage("Kopiert."),
          () => setMessage("Kopieren nicht erlaubt. Markiere den Text."),
        )} />
      {message !== undefined && <Text style={text.body}>{message}</Text>}
    </Card>
  );
}

function NewGameCard({ onReset }: { onReset: () => void }) {
  const [sure, setSure] = useState(false);
  return (
    <Card title="Neues Spiel">
      {!sure ? (
        <Button title="Neu beginnen" kind="secondary" testID="reset" onPress={() => setSure(true)} />
      ) : (
        <>
          <Text style={text.warn}>Schiff, Guthaben und Logbuch gehen verloren.</Text>
          <View style={styles.pair}>
            <View style={styles.grow}><Button title="Behalten" onPress={() => setSure(false)} /></View>
            <View style={styles.grow}>
              <Button title="Löschen" kind="secondary" testID="reset-confirm" onPress={onReset} />
            </View>
          </View>
        </>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  heading: { color: colors.text, fontFamily: typeface, fontSize: 17, fontWeight: "700", marginTop: space.s },
  grow: { flex: 1 },
  hour: { flexDirection: "row", alignItems: "center", gap: space.s },
  time: { color: colors.text, fontSize: 16, fontWeight: "600", width: 64, textAlign: "center" },
  pair: { flexDirection: "row", gap: space.s },
  input: {
    minHeight: 64,
    maxHeight: 120,
    ...frame(LOOKS.field),
    color: colors.text,
    padding: space.m,
    fontSize: 16,
  },
  report: { color: colors.text, fontSize: 13, lineHeight: 19 },
});
