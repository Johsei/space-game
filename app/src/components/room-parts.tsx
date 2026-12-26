// Building blocks of the room page: rules to choose, the invitation, the table.
import { useMemo, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import Svg, { Path, Rect } from "react-native-svg";
import { encode } from "uqr";

import { Button } from "@/components/button";
import { Segmented } from "@/components/controls";
import { type RoomEntry, RoomMode, RoomPilot, roomScene, type RoomSetup, type RoomView } from "@/core/room";
import { MODES, SKILLS } from "@/online/words";
import { colors, space } from "@/theme";

export function SetupPicker({ setup, onChange }: { setup: RoomSetup; onChange: (s: RoomSetup) => void }) {
  const together = setup.mode === RoomMode.Together;
  const most = roomScene().mostBots;
  return (
    <View style={styles.list}>
      <Segmented label="Wer gegen wen" options={MODES} value={setup.mode} testID="room-mode" onChange={(mode) => onChange({ ...setup, mode })} />
      {!together && (
        <>
          <Text style={styles.label}>Computergegner</Text>
          <Segmented label="Computergegner" testID="room-bots" value={setup.bots} onChange={(bots) => onChange({ ...setup, bots })}
            options={Array.from({ length: most + 1 }, (_, value) => ({ value, label: value === 0 ? "keine" : String(value) }))} />
        </>
      )}
      {(together || setup.bots > 0) && (
        <>
          <Text style={styles.label}>Wie stark</Text>
          <Segmented label="Wie stark" options={SKILLS} value={setup.skill} testID="room-skill" onChange={(skill) => onChange({ ...setup, skill })} />
        </>
      )}
    </View>
  );
}

export function Qr({ text, size }: { text: string; size: number }) {
  const { path, side } = useMemo(() => {
    const { data, size: n } = encode(text, { border: 2 });
    return { side: n, path: data.flatMap((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : ""))).join("") };
  }, [text]);
  return (
    <Svg width={size} height={size} viewBox={`0 0 ${side} ${side}`} accessibilityLabel="QR-Code zum Beitreten">
      <Rect width={side} height={side} fill="#fff" />
      <Path d={path} fill="#000" />
    </Svg>
  );
}

/** Code, link and QR code; `small` leaves out the picture. */
export function Invitation({ code, link, small = false }: { code: string; link: string; small?: boolean }) {
  const [copied, setCopied] = useState(false);
  const share = typeof navigator !== "undefined" && "share" in navigator;
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Not allowed: the code is there to read.
    }
  };
  return (
    <View style={styles.invite}>
      {!small && <Qr text={link} size={104} />}
      <View style={styles.grow}>
        <Text style={styles.label}>Raum</Text>
        <Text style={styles.code} testID="room-code" selectable>{code}</Text>
        <View style={styles.buttons}>
          {share && <Button title="Einladen" testID="room-share" onPress={() => {
            // Closing the share sheet is no error.
            navigator.share({ title: "Lichtminuten", text: `Flieg mit mir. Raum ${code}`, url: link }).catch(() => {});
          }} />}
          <Button title={copied ? "Kopiert" : "Link kopieren"} kind="secondary" testID="room-copy" onPress={() => void copy()} />
        </View>
      </View>
    </View>
  );
}

const total = (e: RoomEntry, together: boolean) => e.ships * (together ? 3 : 1) + (together ? e.drones : 0);

/** How it stands: the best first. */
export function Table({ room, nameOf }: { room: RoomView; nameOf: (id: number) => string }) {
  const together = room.setup.mode === RoomMode.Together;
  const rows = room.entries.filter((e) => !together || e.pilot !== RoomPilot.Bot)
    .sort((a, b) => total(b, together) - total(a, together) || a.lost - b.lost || a.id - b.id);
  // A column more only once somebody has captured a ship: phones are narrow.
  const captured = rows.some((e) => e.taken > 0);
  const cells = (texts: string[], bright: boolean) => texts.map((t, i) => (
    <Text key={i} style={[styles.cell, bright && styles.bright]}>{t}</Text>
  ));
  return (
    <View testID="room-table">
      <View style={styles.line}>
        <Text style={[styles.small, styles.grow]}>{together ? `Beste Runde: ${room.best} ${room.best === 1 ? "Welle" : "Wellen"}` : ""}</Text>
        {cells(["Schiffe", ...(together ? ["Drohnen"] : []), ...(captured ? ["Gekapert"] : []), "Verluste"], false)}
      </View>
      {rows.map((e) => (
        <View key={e.id} style={styles.line}>
          <Text style={[styles.name, styles.grow, e.id === room.me && styles.me]} numberOfLines={1}>
            {nameOf(e.id)}
            <Text style={styles.small}>{e.pilot === RoomPilot.Bot ? "  Computer" : e.pilot === RoomPilot.Away ? "  Verbindung weg" : ""}</Text>
          </Text>
          {cells([e.ships, ...(together ? [e.drones] : []), ...(captured ? [e.taken] : []), e.lost].map(String), true)}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.s },
  label: { color: colors.muted, fontSize: 13, fontWeight: "600" },
  invite: { flexDirection: "row", gap: space.m, alignItems: "center" },
  code: { color: colors.text, fontSize: 26, fontWeight: "700", letterSpacing: 3, fontVariant: ["tabular-nums"] },
  grow: { flex: 1 },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.s, marginTop: 6 },
  line: { flexDirection: "row", alignItems: "center", minHeight: 24 },
  name: { color: colors.text, fontSize: 15, fontWeight: "600" },
  me: { color: colors.accent },
  small: { color: colors.muted, fontSize: 12, fontWeight: "400" },
  cell: { width: 58, textAlign: "right", color: colors.muted, fontSize: 12, fontVariant: ["tabular-nums"] },
  bright: { color: colors.text, fontSize: 15 },
});
