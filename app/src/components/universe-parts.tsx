// What the start page and the ship share about the universe: who belongs to it, and how to get in.
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/button";
import { Qr } from "@/components/room-parts";
import { spoken, universeLink } from "@/online/universe";
import { colors, space } from "@/theme";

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

/** Copies or shares a link; answers the words for the button. */
export function useSharing(link: string, title: string, message: string): { label: string; copy: () => void; share?: () => void } {
  const [copied, setCopied] = useState(false);
  return {
    label: copied ? "Kopiert" : "Link kopieren",
    copy: () => {
      navigator.clipboard.writeText(link).then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }, () => {
        // Not allowed: the code is there to read.
      });
    },
    // Closing the share sheet is no error.
    share: typeof navigator !== "undefined" && "share" in navigator
      ? () => void navigator.share({ title, text: message, url: link }).catch(() => {}) : undefined,
  };
}

export function UniverseInvitation({ code }: { code: string }) {
  const link = universeLink(typeof window === "undefined" ? "" : window.location.origin, code);
  const { label, copy, share } = useSharing(link, "Lichtminuten", `Komm in mein Universum: ${spoken(code)}`);
  return (
    <View style={styles.invite}>
      <Qr text={link} size={96} />
      <View style={styles.grow}>
        <Text style={styles.note}>Einladungscode</Text>
        <Text style={styles.code} testID="universe-code" selectable>{spoken(code)}</Text>
        <View style={styles.buttons}>
          {share && <Button title="Einladen" testID="universe-share" onPress={share} />}
          <Button title={label} kind="secondary" testID="universe-copy" onPress={copy} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  crowd: { gap: 2 },
  line: { flexDirection: "row", alignItems: "center", gap: space.s, minHeight: 28 },
  dot: { width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: colors.muted },
  on: { backgroundColor: colors.good, borderColor: colors.good },
  name: { color: colors.text, fontSize: 15, fontWeight: "600", flexShrink: 0, maxWidth: "50%" },
  own: { color: colors.accent },
  note: { color: colors.muted, fontSize: 13, flex: 1 },
  invite: { flexDirection: "row", gap: space.m, alignItems: "center" },
  grow: { flex: 1 },
  code: { color: colors.text, fontSize: 22, fontWeight: "700", letterSpacing: 2, fontVariant: ["tabular-nums"] },
  buttons: { flexDirection: "row", flexWrap: "wrap", gap: space.s, marginTop: 6 },
});
