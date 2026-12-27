// What is chosen, in a few words beside the hologram, and under it the radio: everything one can say to it. So far that
// is the request for a port; more will come (E-071).
import { useEffect, useState } from "react";
import { StyleSheet, Text, View, type ViewStyle } from "react-native";

import { type Contact, passable } from "@/flight/contacts";
import type { Flight } from "@/flight/flight";
import { toneOf } from "@/flight/signs";
import { clearance, FEAR, isStill, metres, nearing, pace } from "@/flight/words";
import { colors, space, typeface } from "@/theme";

import { frame, LOOKS } from "./frame";
import { TouchButton } from "./touch-controls";

/** One thing to say over the radio. */
export interface Call {
  label: string;
  testID: string;
  /** Why it cannot be said now, or what has been answered. */
  note?: string;
  disabled?: boolean;
  onTap: () => void;
}

/** What can be said to what is chosen; nothing where nobody listens. */
export function callsOf(session: Flight): Call[] {
  const station = passable(session);
  if (station === undefined) return [];
  const answer = session.seeks ? clearance(session.now) : undefined;
  const far = !session.hears(station);
  return [{
    label: "Andocken anfragen", testID: "flight-ask", disabled: far || (answer !== undefined && answer.tone !== "bad"),
    note: answer?.brief ?? (far ? "Funk reicht 20 km" : undefined), onTap: () => session.ask(station),
  }];
}

const LAMP = { wait: colors.warn, good: colors.good, bad: "#ff7a6b" };

export function TargetPanel({ session, contact, right, width, lit, style, onHeight }: {
  session: Flight;
  contact: Contact;
  /** On which side of the screen it stands. */
  right: boolean;
  width: number;
  /** The lesson is about the radio. */
  lit: boolean;
  style: ViewStyle;
  onHeight: (px: number) => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [session, session.picked]);
  const { passing } = contact;
  const calls = callsOf(session);
  const answer = session.seeks ? clearance(session.now) : undefined;
  const fear = FEAR[passing.danger];
  const line = { textAlign: right ? "right" as const : "left" as const };
  const [name, kind] = contact.name.split(" · ");
  return (
    <View style={[styles.box, { width, alignItems: right ? "flex-end" : "flex-start" }, style]} pointerEvents="box-none">
      <View pointerEvents="none" testID="flight-target" style={{ width }} onLayout={(e) => onHeight(Math.round(e.nativeEvent.layout.height) + (calls.length ? 44 : 0))}>
        <Text style={[styles.name, line]} numberOfLines={1}>{name}</Text>
        <Text style={[styles.text, line]} numberOfLines={1}>{kind ? `${kind} · ` : ""}{metres(session.seeks ? session.now.approach.distanceM : passing.distanceM)}</Text>
        <Text style={[styles.text, line, { color: isStill(passing) ? colors.text : toneOf(passing) }]} numberOfLines={1}>
          {fear || (isStill(passing) ? "Abstand bleibt" : `${passing.closingMPerS < 0 ? "entfernt sich" : "nähert sich"} ${pace(Math.abs(passing.closingMPerS))}`)}
        </Text>
        {!fear && passing.timeS !== undefined && !isStill(passing) && <Text style={[styles.text, line]} numberOfLines={1}>{nearing(passing)}</Text>}
        {answer && <Text style={[styles.text, line, { color: LAMP[answer.tone], fontWeight: "700" }]} testID="flight-clearance">{answer.brief}</Text>}
      </View>
      {calls.length > 0 && (
        <TouchButton icon="hail" label="Funk" testID="flight-radio" height={38} width={44} active={open} lit={lit && !open} onTap={() => setOpen(!open)} />
      )}
      {open && calls.length > 0 && (
        <View style={styles.calls} testID="flight-calls">
          {calls.map((c) => (
            <View key={c.testID} style={{ gap: 2 }}>
              <TouchButton label={c.label} testID={c.testID} height={40} disabled={c.disabled} lit={lit} onTap={() => {
                c.onTap();
                setOpen(false);
              }} />
              {c.note && <Text style={[styles.text, { textAlign: "center" }]}>{c.note}</Text>}
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const shade = { textShadowColor: "#000", textShadowRadius: 6 };

const styles = StyleSheet.create({
  box: { position: "absolute", gap: 5 },
  name: { color: colors.sun, fontFamily: typeface, fontSize: 14, lineHeight: 17, fontWeight: "700", ...shade },
  text: { color: colors.text, fontFamily: typeface, fontSize: 11, lineHeight: 14.5, ...shade },
  calls: { padding: space.s, gap: 6, ...frame(LOOKS.plate) },
});
