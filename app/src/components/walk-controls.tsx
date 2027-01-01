// What is on the screen while the player walks about (AP-41) and fights on foot (E-064): a stick for the feet, buttons
// for the gun and for running, jumping, ducking, and what they can do where they stand. The head turns with a finger on
// the picture; one that holds the trigger turns it, too.
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { FootMapView } from "@/components/foot-map";
import { Scroll } from "@/components/scroll";
import { ThumbStick, TouchButton } from "@/components/touch-controls";
import type { Flight, Grip } from "@/flight/flight";
import { SortiePhase } from "@/core/sortie";
import { boardingNews, cabWords, deckGoals, GRIPS, railGoals, STRIDES, tripWords, weightWords } from "@/flight/walk";
import { colors, typeface } from "@/theme";

export interface WalkControlsProps {
  session: Flight;
  /** Ship or station and the room. */
  where: string;
  top: number;
  bottom: number;
  right: number;
  wide: boolean;
  /** The finger on the trigger has moved, px. */
  onTurn: (dx: number, dy: number) => void;
}

/** A share as a bar under a line of text. */
function Progress({ share, color }: { share: number; color: string }) {
  return (
    <View style={styles.track}><View style={[styles.fill, { width: `${Math.round(100 * Math.min(1, Math.max(0, share)))}%`, backgroundColor: color }]} /></View>
  );
}

export function WalkControls({ session, where, top, bottom, right, wide, onTurn }: WalkControlsProps) {
  const { foot } = session.now;
  const { magazine } = session.body;
  const [sprint, setSprint] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const act = useRef(() => {});
  act.current = () => {
    if (foot.canSit) session.sitDown();
    else if (foot.canRideUp || foot.canRideDown) session.ride(foot.canRideUp);
  };
  const latest = useRef(foot);
  latest.current = foot;
  /** What a finger has switched on, not what is held. */
  const run = (on: boolean) => {
    setSprint(on);
    session.grip("sprint", on);
  };

  const boots = () => {
    session.walk.loose = !session.walk.loose;
    session.onChange();
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const held = new Set<string>();
    const press = (code: string, on: boolean) => {
      const grip = GRIPS[code];
      if (grip) session.grip(grip, on);
    };
    const go = () => {
      const [ahead, aside] = STRIDES.reduce(([a, b], [codes, x, y]) => (codes.some((c) => held.has(c)) ? [a + x, b + y] : [a, b]), [0, 0]);
      // With the gun in the hand one is in a hurry; else one walks, and runs with the shift key.
      const pace = (held.has("ShiftLeft") || held.has("ShiftRight") || latest.current.armed ? 1 : 0.45) / Math.max(1, Math.hypot(ahead, aside));
      Object.assign(session.walk, { ahead: ahead * pace, aside: aside * pace });
    };
    const down = (e: KeyboardEvent) => {
      if (e.metaKey || e.altKey || e.repeat) return;
      if (e.code === "KeyE") act.current();
      if (e.code === "KeyQ" && latest.current.mayShoot) session.draw(!session.gunOut);
      if (e.code === "KeyB") boots();
      if (e.code === "Space") e.preventDefault();
      press(e.code, true);
      held.add(e.code);
      go();
    };
    const up = (e: KeyboardEvent) => {
      if (held.has(e.code)) press(e.code, false);
      held.delete(e.code);
      go();
    };
    const clear = () => {
      for (const code of held) press(code, false);
      held.clear();
      go();
    };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", clear);
    return () => {
      clear();
      for (const g of ["sprint", "aim", "fire", "duck"] as const) session.grip(g, false);
      if (document.pointerLockElement) document.exitPointerLock();
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", clear);
    };
  }, [session]);

  // Whoever takes the thumb off the stick has stopped running.
  const move = (x: number, y: number) => {
    Object.assign(session.walk, { ahead: y, aside: x });
    if (sprint && y < 0.5) run(false);
  };
  const hold = (g: Grip) => (d: boolean) => session.grip(g, d);
  const toggle = (g: "aim" | "duck") => () => session.grip(g, !session.walk[g]);

  const news = boardingNews(session);
  const { ride } = foot;
  const free = ride === undefined && foot.outS <= 0 && foot.trip === undefined;
  const goals = free ? railGoals(session) : [];
  const leave = (stop: number) => {
    setChoosing(false);
    session.getIn(stop);
  };
  // Whoever has walked away from the capsule does not want one any more.
  const decks = free ? deckGoals(foot) : [];
  if (choosing && goals.length === 0 && decks.length === 0) setChoosing(false);
  const many = goals.length > 1 || decks.length > 0;
  const floor = cabWords(foot);
  const rideTo = (n: number) => {
    setChoosing(false);
    session.rideTo(n);
  };
  const trip = tripWords(session);
  const armed = free && foot.armed;
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none" testID="walk-controls">
      <View style={[styles.where, { top: top + 16 }]} pointerEvents="none">
        <Text style={styles.place} testID="walk-where">{ride ? "" : foot.riding ? where.replace(/ · .*/, foot.climbsUp === undefined ? " · Aufzug" : " · Leiter") : where}</Text>
        <Text style={styles.weight} testID="walk-weight">{weightWords(foot, session.walk.loose, session.now.phase === SortiePhase.Free)}</Text>
        {(foot.health < 0.995 || armed) && ride === undefined && <View style={styles.health} testID="walk-health"><Progress share={foot.health} color={foot.health < 0.4 ? "#ff5a4d" : foot.health < 0.75 ? colors.warn : colors.good} /></View>}
        {news && (
          <View style={[styles.news, !wide && styles.aside]} testID="walk-news">
            <Text style={[styles.line, news.bad && styles.bad]}>{news.text}</Text>
            {news.share !== undefined && <Progress share={news.share} color={news.bad ? "#ff7a6b" : colors.accent} />}
          </View>
        )}
      </View>
      {ride === undefined && foot.outS <= 0 && (
        // On a narrow phone below the name of the room
        <View style={[styles.map, { top: top + (wide ? 16 : 62), right: right + 10 }]} pointerEvents="box-none"><FootMapView session={session} wide={wide} /></View>
      )}
      {free && <>
        {/* In a cab on its way there is nowhere to go. */}
        {!floor && <View style={[styles.stick, { left: wide ? 40 : 24, bottom: bottom + 34 }]} pointerEvents="box-none">
          <ThumbStick label={foot.adrift ? "Ziehen" : "Gehen"} icon={foot.adrift ? "hold" : "walk"} testID="walk-stick" words={{ up: "vor", down: "zurück" }} onMove={move} />
        </View>}
        {!floor && <View style={[styles.beside, { left: wide ? 178 : 24, bottom: bottom + (wide ? 34 : 172) }]} pointerEvents="box-none">
          {foot.adrift ? <>
            <TouchButton icon="hold" label="Festhalten" testID="walk-hold" height={46} active={session.walk.duck} disabled={!foot.inReach && !session.walk.duck} onTap={toggle("duck")} />
            <TouchButton icon="push" label="Abstoßen" testID="walk-jump" height={46} disabled={!foot.inReach} onHold={hold("jump")} />
          </> : <>
            <TouchButton icon="run" label="Rennen" testID="walk-sprint" height={46} active={sprint} onTap={() => run(!sprint)} />
            <TouchButton icon="duck" label="Ducken" testID="walk-duck" height={46} active={session.walk.duck} onTap={toggle("duck")} />
            <TouchButton icon="jump" label={foot.booted ? "Abstoßen" : "Springen"} testID="walk-jump" height={46} onHold={hold("jump")} />
          </>}
          {(foot.adrift || foot.booted || session.walk.loose) &&
            <TouchButton icon="boots" label="Magnetschuhe" testID="walk-boots" height={46} active={!session.walk.loose} onTap={boots} />}
        </View>}
        {!(choosing && many) && <View style={[styles.acts, { bottom: bottom + 34 }]} pointerEvents="box-none">
          {goals.length === 1 && <TouchButton both main icon="capsule" label={goals[0].label} testID="walk-capsule" height={50} onTap={() => leave(goals[0].stop)} />}
          {goals.length > 1 && <TouchButton both main icon="capsule" label="Kapsel" testID="walk-capsule" height={50} onTap={() => setChoosing(true)} />}
          {decks.length > 0 && <TouchButton both main icon="rise" label={floor ? "Anderes Deck" : "Aufzug"} testID="walk-cab" height={50} onTap={() => setChoosing(true)} />}
          {foot.canRideUp && decks.length === 0 && <TouchButton both main icon={foot.atLadder ? "climb" : "rise"} label={foot.atLadder ? "Leiter hoch" : "Aufzug hoch"} testID="walk-up" height={50} onTap={() => session.ride(true)} />}
          {foot.canRideDown && decks.length === 0 && <TouchButton both main icon={foot.atLadder ? "descend" : "sink"} label={foot.atLadder ? "Leiter runter" : "Aufzug runter"} testID="walk-down" height={50} onTap={() => session.ride(false)} />}
          {foot.canSit ? <TouchButton both main icon="sit" label={foot.atHome ? "Hinsetzen" : "Schiff übernehmen"} testID="walk-sit" height={50} onTap={() => session.sitDown()} />
            : (!armed || !foot.onFoe) && <TouchButton both icon="steer" label="Zurück ans Steuer" testID="walk-helm" height={44} onTap={() => session.toHelm()} />}
          {foot.mayShoot && (
            <View style={styles.gun} pointerEvents="box-none">
              <View style={styles.column} pointerEvents="box-none">
                <TouchButton icon="pistol" label="Waffe" testID="walk-gun" height={46} active={armed} onTap={() => session.draw(!session.gunOut)} />
                {armed && <TouchButton icon="again" label="Nachladen" testID="walk-load" height={46} lit={foot.rounds === 0} disabled={foot.rounds === magazine || foot.loading !== undefined} onHold={hold("load")} />}
              </View>
              {armed && (
                <View style={styles.column} pointerEvents="box-none">
                  <TouchButton icon="fight" label="Zielen" testID="walk-aim" width={84} height={46} active={session.walk.aim} onTap={toggle("aim")} />
                  <TouchButton icon="shoot" label="Schießen" testID="walk-fire" width={84} height={84} fight count={foot.rounds} disabled={foot.loading !== undefined}
                    onHold={hold("fire")} onDrag={onTurn} />
                </View>
              )}
            </View>
          )}
        </View>}
        {choosing && many && (
          <View style={[styles.goals, { bottom: bottom + 34, maxHeight: wide ? 250 : 360 }]} testID="walk-goals">
            <View style={styles.head}>
              <Text style={styles.ask}>{decks.length > 0 ? "Zu welchem Deck?" : "Wohin mit der Kapsel?"}</Text>
              <TouchButton icon="close" label="Schließen" testID="walk-goals-close" height={34} width={38} onTap={() => setChoosing(false)} />
            </View>
            <Scroll contentContainerStyle={styles.list}>
              {decks.map(({ n, name, rooms, here }) => (
                <TouchButton key={`deck-${n}`} both icon="rise" label={rooms ? `${name} · ${rooms}` : name} testID={`walk-deck-${n}`} height={42} disabled={here} active={n === foot.cab?.goal} onTap={() => rideTo(n)} />
              ))}
              {goals.map(({ stop, label, seconds, own }) => (
                <TouchButton key={stop} both icon={own ? "ship" : "capsule"} label={`${label} · ${Math.round(seconds)} s`} testID={`walk-to-${stop}`} height={42} onTap={() => leave(stop)} />
              ))}
            </Scroll>
          </View>
        )}
      </>}
      {floor && <View style={[styles.trip, { bottom: bottom + 16 }]} pointerEvents="none"><Text style={styles.line} testID="walk-deck">{floor}</Text></View>}
      {trip && (
        <View style={[styles.trip, { bottom: bottom + 40 }]} pointerEvents="none" testID="walk-trip">
          <Text style={styles.line}>{trip.text}</Text>
          <Progress share={trip.share} color={colors.accent} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  where: { position: "absolute", left: 70, right: 70, alignItems: "center", gap: 6 },
  place: { color: colors.text, fontSize: 15, fontWeight: "700", textShadowColor: "#000", textShadowRadius: 6 },
  weight: { color: colors.muted, fontSize: 12, fontWeight: "600", marginTop: -4, textShadowColor: "#000", textShadowRadius: 5 },
  health: { width: 120 },
  track: { height: 5, borderRadius: 3, overflow: "hidden", backgroundColor: "rgba(9, 14, 30, 0.6)", alignSelf: "stretch" },
  fill: { height: 5, borderRadius: 3 },
  news: { marginTop: 4, minWidth: 180, gap: 5, alignItems: "center" },
  aside: { maxWidth: 210, marginRight: 90 },
  map: { position: "absolute" },
  line: { color: colors.text, fontFamily: typeface, fontSize: 14, fontWeight: "700", textAlign: "center", textShadowColor: "#000", textShadowRadius: 6 },
  bad: { color: "#ff9d90" },
  stick: { position: "absolute" },
  beside: { position: "absolute", flexDirection: "row", gap: 8 },
  acts: { position: "absolute", right: 16, alignItems: "flex-end", gap: 10 },
  goals: { position: "absolute", right: 16, padding: 10, gap: 8, borderRadius: 14, backgroundColor: "rgba(9, 14, 30, 0.82)" },
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 14 },
  ask: { color: colors.muted, fontSize: 13, fontWeight: "700", paddingLeft: 2 },
  list: { gap: 7, alignItems: "flex-start" },
  trip: { position: "absolute", alignSelf: "center", width: 230, gap: 6, alignItems: "center" },
  gun: { flexDirection: "row", alignItems: "flex-end", gap: 8 },
  column: { gap: 8, alignItems: "flex-end" },
});
