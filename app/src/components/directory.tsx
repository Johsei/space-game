// The map's directory (AP-87): what there is, on shelves that open and close. A tap on a line looks at it and unfolds what is
// known about it; what has something flying round it opens like a shelf.
import { memo, type ReactNode, useState } from "react";
import { Pressable, StyleSheet, Text, View, type ViewStyle } from "react-native";

import { type Entry, type Group, type Shelf } from "@/flight/directory";
import { type Mini, MINIS, SHEET } from "@/flight/minis";
import type { SortieStation } from "@/core/sortie";
import { toneOf } from "@/flight/signs";
import { bearing, FEAR, isStill } from "@/flight/words";
import type { FocusKey } from "@/scene3d/renderer";
import { colors, space, typeface } from "@/theme";

import { frame, LOOKS } from "./frame";
import { Icon, type IconName } from "./icon";
import { Scroll } from "./scroll";

const SHELF: Record<Shelf, IconName> = { foes: "fight", stations: "station", ships: "ship", bodies: "map" };

/** What is unfolded stays so until the app is closed. */
const unfolded = new Set<string>(["foes", "stations", "earth"]);

/** A small picture from the sheet. */
export const Picture = memo(function Picture({ of, size }: { of: Mini; size: number }) {
  const i = MINIS.indexOf(of);
  const [x, y] = [i % SHEET.across, Math.floor(i / SHEET.across)];
  return (
    <View style={{
      width: size, height: size, backgroundImage: `url(${SHEET.file})`, backgroundSize: `${SHEET.across * size}px ${SHEET.down * size}px`,
      backgroundPosition: `${-x * size}px ${-y * size}px`,
    } as ViewStyle} />
  );
});

export interface DirectoryProps {
  groups: readonly Group[];
  /** What the map looks at. */
  focus: FocusKey | "overview";
  onGo: (key: FocusKey | "overview") => void;
  /** The own ship, if there is one. */
  own?: { go: FocusKey; name: string };
  /** Brings the own ship to a berth of this station at once, for testing; unset where that is not allowed. */
  onTravel?: (station: SortieStation) => void;
  /** It is on its way to this one right now. */
  travelling?: SortieStation;
  /** Where the own ship lies already. */
  berth?: SortieStation;
  /** What can be done with this one. */
  actions?: (e: Entry) => ReactNode;
  /** Under everything. */
  more?: ReactNode;
  onClose: () => void;
  style?: ViewStyle;
}

export function Directory({ groups, focus, onGo, own, onTravel, travelling, berth, actions, more, onClose, style }: DirectoryProps) {
  const [, draw] = useState(0);
  const [chosen, setChosen] = useState<string>();
  const fold = (id: string) => {
    if (!unfolded.delete(id)) unfolded.add(id);
    draw((n) => n + 1);
  };
  const line = (e: Entry, deep = 0): ReactNode => {
    const on = chosen === e.id && focus === e.go;
    const open = unfolded.has(e.id);
    const { passing: p } = e;
    return (
      <View key={e.id}>
        <View ref={on ? into : undefined}>
          <View style={[styles.line, { paddingLeft: 6 + 22 * deep }, on && styles.on]}>
            <Pressable style={styles.look} testID={`focus-${e.id}`} accessibilityRole="button" accessibilityLabel={e.name} accessibilityState={{ selected: on }}
              onPress={() => {
                setChosen(on ? undefined : e.id);
                if (!on) onGo(e.go);
              }}>
              <Picture of={e.mini} size={deep ? 34 : 42} />
              <View style={styles.words}>
                <Text style={styles.name} numberOfLines={1}>{e.name}</Text>
                <Text style={styles.kind} numberOfLines={1}>{e.kind}</Text>
                {e.orbit !== undefined && <Text style={styles.orbit} numberOfLines={1} testID={`orbit-${e.id}`}>{e.orbit}</Text>}
                {e.goal !== undefined && <Text style={[styles.orbit, styles.goal]} numberOfLines={1} testID={`goal-${e.id}`}>{e.goal}</Text>}
              </View>
              <View style={styles.right}>
                {e.far !== undefined && <Text style={styles.far}>{e.far}</Text>}
                {p && !isStill(p) && <Text style={[styles.kind, { color: toneOf(p) }]}>{p.closingMPerS > 0 ? "kommt näher" : "entfernt sich"}</Text>}
              </View>
            </Pressable>
            {e.station !== undefined && deep === 0 && (e.station === berth ? <Text style={[styles.orbit, styles.berth]}>Du bist hier</Text> : onTravel && (
              <Pressable style={[styles.travel, travelling !== undefined && styles.waits]} testID={`travel-${e.id}`} accessibilityRole="button" accessibilityLabel={`Nach ${e.name} versetzen`}
                disabled={travelling !== undefined} onPress={() => onTravel(e.station!)}>
                <Text style={styles.travelText}>{travelling === e.station ? "Moment …" : "Versetzen"}</Text>
              </Pressable>
            ))}
            {!!e.inner?.length && (
              <Pressable style={styles.turn} testID={`unfold-${e.id}`} accessibilityRole="button" accessibilityLabel={`Was um ${e.name} kreist`} accessibilityState={{ expanded: open }} onPress={() => fold(e.id)}>
                <Turn open={open} />
              </Pressable>
            )}
          </View>
          {on && (
            <View style={[styles.about, { marginLeft: 12 + 22 * deep }]} testID={`about-${e.id}`}>
              {e.text !== undefined && <Text style={styles.text}>{e.text}</Text>}
              {p && <Text style={[styles.text, { color: isStill(p) ? colors.text : toneOf(p) }]}>{bearing(p)}{FEAR[p.danger] && ` · ${FEAR[p.danger]}`}</Text>}
              {e.facts.length > 0 && <View style={styles.facts}>
                {e.facts.map(([name, value]) => (
                  <View key={name} style={styles.fact}>
                    <Text style={styles.small}>{name}</Text>
                    <Text style={styles.value}>{value}</Text>
                  </View>
                ))}
              </View>}
              {actions?.(e)}
            </View>
          )}
        </View>
        {open && e.inner?.map((x) => line(x, deep + 1))}
      </View>
    );
  };
  const quick = (icon: IconName, label: string, key: FocusKey | "overview") => (
    <Pressable style={[styles.quick, focus === key && styles.quickOn]} testID={`focus-${key}`} accessibilityRole="button" onPress={() => {
      setChosen(undefined);
      onGo(key);
    }}>
      <Icon name={icon} size={18} color={colors.text} />
      <Text style={styles.quickText} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
  return (
    <View style={[styles.box, style]} testID="directory">
      <View style={styles.head}>
        {own && quick("ship", own.name, own.go)}
        {quick("orbit", "Alle Planeten", "overview")}
        <View style={styles.gap} />
        <Pressable style={styles.turn} testID="directory-close" accessibilityRole="button" accessibilityLabel="Verzeichnis schließen" onPress={onClose}><Icon name="close" size={20} color={colors.text} /></Pressable>
      </View>
      <Scroll contentContainerStyle={styles.list} style={styles.scroll}>
        {groups.map(({ id, title, entries }) => {
          const open = unfolded.has(id);
          return (
            <View key={id}>
              <Pressable style={styles.shelf} testID={`shelf-${id}`} accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => fold(id)}>
                <Icon name={SHELF[id]} size={20} color={id === "foes" ? "#ff8a7a" : colors.accent} />
                <Text style={[styles.title, id === "foes" && styles.foes]}>{title}</Text>
                <Text style={styles.count}>{count(entries, id === "stations")}</Text>
                <View style={styles.gap} />
                <Turn open={open} />
              </Pressable>
              {open && entries.map((e) => line(e))}
              {open && entries.length === 0 && <Text style={[styles.kind, styles.none]}>Gerade keine in der Nähe.</Text>}
            </View>
          );
        })}
        {more}
      </Scroll>
    </View>
  );
}

/** How many there are; stations count on their own shelf only. */
const count = (entries: readonly Entry[], stations: boolean): number =>
  entries.reduce((n, e) => n + (stations || e.station === undefined ? 1 : 0) + count(e.inner ?? [], stations), 0);

/** What has just unfolded is scrolled into sight. */
const into = (v: unknown) => {
  (v as HTMLElement | null)?.scrollIntoView?.({ block: "nearest" });
};

const Turn = ({ open }: { open: boolean }) => <View style={{ transform: [{ rotate: open ? "90deg" : "0deg" }] }}><Icon name="forth" size={18} color={colors.muted} /></View>;

const styles = StyleSheet.create({
  box: { position: "absolute", ...frame(LOOKS.plate), paddingVertical: 4 },
  head: { flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: 12, paddingRight: 4, paddingVertical: 2 },
  quick: { flexDirection: "row", alignItems: "center", gap: 6, height: 36, paddingHorizontal: 10, ...frame({ ...LOOKS.glass, cut: 8 }) },
  quickOn: frame({ ...LOOKS.on, cut: 8 }),
  quickText: { color: colors.text, fontFamily: typeface, fontSize: 12, fontWeight: "700" },
  gap: { flex: 1 },
  scroll: { flex: 1 },
  list: { paddingHorizontal: 6, paddingBottom: space.m },
  shelf: { flexDirection: "row", alignItems: "center", gap: 10, height: 42, paddingHorizontal: 8, borderTopWidth: 1, borderTopColor: "rgba(120, 146, 206, 0.22)" },
  title: { color: colors.text, fontFamily: typeface, fontSize: 14, fontWeight: "700" },
  foes: { color: "#ffb1a6" },
  count: { color: colors.muted, fontFamily: typeface, fontSize: 12 },
  none: { paddingLeft: 38, paddingBottom: 10 },
  line: { flexDirection: "row", alignItems: "center", borderRadius: 6 },
  on: { backgroundColor: "rgba(31, 79, 158, 0.42)" },
  look: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 48, paddingVertical: 2, paddingRight: 6, minWidth: 0 },
  words: { flex: 1, minWidth: 0 },
  name: { color: colors.text, fontFamily: typeface, fontSize: 13, fontWeight: "700" },
  kind: { color: colors.muted, fontSize: 12 },
  orbit: { color: "#8fb4e8", fontSize: 11 },
  goal: { color: colors.sun },
  berth: { paddingHorizontal: 8 },
  travel: { height: 34, paddingHorizontal: 9, marginRight: 4, justifyContent: "center", ...frame({ ...LOOKS.glass, cut: 8 }) },
  travelText: { color: colors.text, fontFamily: typeface, fontSize: 11, fontWeight: "700" },
  waits: { opacity: 0.55 },
  right: { alignItems: "flex-end" },
  far: { color: colors.text, fontFamily: typeface, fontSize: 12 },
  turn: { width: 40, height: 40, alignItems: "center", justifyContent: "center" },
  about: { paddingVertical: 8, paddingRight: 8, gap: 8 },
  text: { color: colors.text, fontSize: 13, lineHeight: 18 },
  facts: { flexDirection: "row", flexWrap: "wrap", columnGap: 18, rowGap: 6 },
  fact: { gap: 1 },
  small: { color: colors.muted, fontSize: 11 },
  value: { color: colors.text, fontFamily: typeface, fontSize: 12 },
});
