// The little map for somebody on foot (AP-85), in the style of the ship's hologram: aboard a cut through all decks with the
// deck one is on beside it, in a station the floor around. A glowing point with a cone says where one is and looks.
import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { type PlanArea, RoomKind } from "@/core/sortie";
import type { Flight } from "@/flight/flight";
import { type FootMap, footMap, type Level, levelAt, ownWay, shape, type Span } from "@/flight/foot-map";
import { ROOM_NAME } from "@/flight/words";
import { colors, typeface } from "@/theme";

import type { FootMapProps } from "./foot-map";
import { cutOff, frame, LOOKS } from "./frame";
import { PressArea } from "./touch-controls";

type G = CanvasRenderingContext2D;

/** So often it is drawn, ms: fast enough for somebody who runs. */
const EVERY = 66;
const INK = { wall: "#6fb4ff", floor: "#12305c", here: "#1d4f8f", dim: "rgba(111, 180, 255, 0.5)", me: "#ffd27a", stop: "#7dffe0", home: "#7dffb0" };
/** Rooms one looks for stand out a little. */
const TINT: Partial<Record<RoomKind, string>> = {
  [RoomKind.Bridge]: "#1f5f9a", [RoomKind.Office]: "#1f5f9a", [RoomKind.Mess]: "#5a4a2a", [RoomKind.Quarters]: "#4a3a5e", [RoomKind.Clinic]: "#2a5f58", [RoomKind.Hold]: "#3b4257",
  [RoomKind.Park]: "#1f4a33", [RoomKind.Garden]: "#1f5a35", [RoomKind.Hall]: "#24406e",
};
const DOORS: readonly RoomKind[] = [RoomKind.Door, RoomKind.Gap, RoomKind.Lock];

/** Draws rooms from above: outlines first, then all floors over them, so that ways run into one another. */
function floor(g: G, areas: readonly PlanArea[], line: number, near: (x: number, z: number, r: number) => boolean): void {
  const path = (a: PlanArea) => {
    const s = shape(a);
    if (!near(s.x, s.z, s.half + s.long / 2)) return false;
    g.beginPath();
    if (s.round) g.arc(s.x, s.z, s.half, 0, 7);
    else {
      const [c, d] = [Math.cos(s.angle), Math.sin(s.angle)];
      for (const [u, v] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) g.lineTo(s.x + (u * s.long * c) / 2 - v * s.half * d, s.z + (u * s.long * d) / 2 + v * s.half * c);
      g.closePath();
    }
    return true;
  };
  g.lineWidth = line;
  g.strokeStyle = INK.wall;
  for (const a of areas) if (path(a)) g.stroke();
  for (const a of areas) if (path(a)) {
    g.fillStyle = DOORS.includes(a.kind) ? INK.wall : TINT[a.kind] ?? INK.floor;
    g.globalAlpha = DOORS.includes(a.kind) ? 0.55 : 1;
    g.fill();
    g.globalAlpha = 1;
  }
}

/** The point, and where one looks; `heading` as in the core: 0 along x, growing to the left. */
function me(g: G, x: number, y: number, t: number, heading?: number): void {
  if (heading !== undefined) {
    const cone = g.createRadialGradient(x, y, 2, x, y, 20);
    cone.addColorStop(0, "rgba(255, 226, 160, 0.75)");
    cone.addColorStop(1, "rgba(255, 210, 122, 0)");
    g.fillStyle = cone;
    g.beginPath();
    g.moveTo(x, y);
    g.arc(x, y, 20, -heading - 0.5, -heading + 0.5);
    g.fill();
  }
  const r = 7.5 + 2 * Math.sin(t * 4);
  const glow = g.createRadialGradient(x, y, 0, x, y, r);
  glow.addColorStop(0, "rgba(255, 210, 122, 0.95)");
  glow.addColorStop(0.35, "rgba(255, 190, 90, 0.45)");
  glow.addColorStop(1, "rgba(255, 190, 90, 0)");
  g.fillStyle = glow;
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
  g.fillStyle = "#fff6e0";
  g.beginPath();
  g.arc(x, y, 2.6, 0, 7);
  g.fill();
}

interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** From metres to this spot of the plate. */
function fit({ x, z, halfX, halfZ }: Span, to: Spot, most: number): { k: number; x: number; y: number } {
  const k = Math.min(most, (to.w - 12) / (2 * halfX), (to.h - 12) / (2 * halfZ));
  return { k, x: to.x + to.w / 2 - k * x, y: to.y + to.h / 2 - k * z };
}

function label(g: G, text: string, x: number, y: number, size = 9, color: string = colors.text, align: CanvasTextAlign = "center"): void {
  g.font = `700 ${size}px ${typeface}`;
  g.textAlign = align;
  g.lineWidth = 3;
  g.strokeStyle = "rgba(6, 10, 22, 0.85)";
  g.strokeText(text, x, y);
  g.fillStyle = color;
  g.fillText(text, x, y);
}

/** The ship cut open along its length, its nose up. */
function decks(g: G, { plan, levels }: FootMap, on: number, at: { x: number; y: number }, spot: Spot, big: boolean, t: number): void {
  const spans = levels.map((l) => l.span);
  const [low, high] = [Math.min(...spans.map((s) => s.x - s.halfX)), Math.max(...spans.map((s) => s.x + s.halfX))];
  const top = plan.portM;
  const bottom = Math.min(levels[0].y - 5, 0);
  const k = Math.min((spot.w - 10) / (high - low + 3), (spot.h - 12) / (top - bottom));
  const X = (x: number) => spot.x + spot.w / 2 + k * (x - (low + high) / 2);
  const Y = (y: number) => spot.y + spot.h / 2 - k * (y - (top + bottom) / 2);
  // The hull around the decks, with the engine below
  const hull = levels.flatMap(({ y, areas, span }) => [[y - 0.6, span], [y + Math.max(...areas.map((a) => a.highM)) + 0.6, span]] as const);
  const side = (s: 1 | -1) => hull.map(([y, span]) => [X(span.x + s * (span.halfX + 1.2)), Y(y)] as const);
  const body = [...side(1), [X(1.6), Y(top)], [X(-1.6), Y(top)], ...side(-1).reverse(), [X(-2.2), Y(bottom + 1)], [X(-3.4), Y(bottom)], [X(3.4), Y(bottom)], [X(2.2), Y(bottom + 1)]] as const;
  g.beginPath();
  for (const [x, y] of body) g.lineTo(x, y);
  g.closePath();
  g.fillStyle = "rgba(60, 110, 190, 0.16)";
  g.fill();
  g.strokeStyle = INK.dim;
  g.lineWidth = 1;
  g.stroke();
  const shaft = (x: number, from: number, to: number, color: string, wide: number) => {
    g.strokeStyle = color;
    g.lineWidth = wide;
    g.beginPath();
    g.moveTo(X(x), Y(from));
    g.lineTo(X(x), Y(to));
    g.stroke();
  };
  shaft(0, levels[0].y, top, "rgba(111, 180, 255, 0.45)", 1.5);
  if (plan.lift) shaft(plan.lift.at.x, plan.lift.stopsM[0], plan.lift.stopsM.at(-1)! + 2.2, "rgba(125, 255, 224, 0.5)", Math.max(2, 1.4 * k));
  levels.forEach(({ areas }, i) => {
    for (const a of areas) {
      const s = shape(a);
      const wide = s.round ? s.half : s.long / 2;
      const [x, y, w, h] = [X(s.x - wide), Y(a.start.y + a.highM), 2 * wide * k, Math.max(3, a.highM * k)];
      g.fillStyle = i === on ? "#3f8fe8" : TINT[a.kind] ?? INK.here;
      g.globalAlpha = i === on ? 0.95 : 0.85;
      g.fillRect(x, y, w, h);
      g.globalAlpha = 1;
      g.strokeStyle = INK.dim;
      g.lineWidth = 0.6;
      g.strokeRect(x, y, w, h);
    }
  });
  if (big) levels.forEach(({ y }, i) => label(g, String(levels.length - i), spot.x + 7, Y(y) + 1, 9, i === on ? INK.me : colors.muted));
  me(g, X(at.x), Y(at.y + 1), t);
}

function paint(g: G, session: Flight, map: FootMap, size: { w: number; h: number }, big: boolean, t: number): void {
  const { foot } = session.now;
  const { plan, levels, stops } = map;
  const { at } = foot;
  const on = levelAt(levels, at.y);
  const level: Level = levels[on];
  const heading = session.walk.facingRad + foot.turnedRad;
  g.clearRect(0, 0, size.w, size.h);
  const left = plan.tower ? Math.round(size.w * (big ? 0.34 : 0.4)) : 0;
  const spot: Spot = { x: left, y: 0, w: size.w - left, h: size.h };
  let view: { k: number; x: number; y: number };
  if (plan.tower) {
    decks(g, map, on, at, { x: 0, y: 0, w: left, h: size.h }, big, t);
    view = fit(level.span, spot, 9);
  } else {
    // Around the player, and after a tap as much as is useful of the whole station
    const all = plan.ways > 1 ? plan.portM + 6 : Math.min(150, 12 + Math.max(level.span.halfX, level.span.halfZ));
    const half = Math.min(big ? all : 17, all);
    const middle = plan.ways > 1 && big ? { x: 0, z: 0 } : at;
    view = fit({ x: middle.x, z: middle.z, halfX: half, halfZ: half }, spot, 9);
  }
  const [X, Y] = [(x: number) => view.x + view.k * x, (z: number) => view.y + view.k * z];
  g.save();
  g.beginPath();
  g.rect(spot.x, spot.y, spot.w, spot.h);
  g.clip();
  g.save();
  g.translate(view.x, view.y);
  g.scale(view.k, view.k);
  for (let n = 0; n < plan.ways; n++) {
    const angle = (2 * Math.PI * n) / plan.ways;
    g.save();
    // The plan turns to the left as the core does, and on the plate z points down.
    g.rotate(-angle);
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const reach = Math.hypot(spot.w, spot.h) / view.k;
    floor(g, level.areas, 1.8 / view.k, (x, z, r) => Math.hypot(x * c + z * s - (spot.x + spot.w / 2 - view.x) / view.k, z * c - x * s - (spot.y + spot.h / 2 - view.y) / view.k) < r + reach);
    g.restore();
  }
  g.restore();
  const inside = (x: number, y: number) => x > spot.x - 8 && x < spot.x + spot.w + 8 && y > -8 && y < spot.h + 8;
  if (plan.tower) {
    const mark = (x: number, z: number, color: string, square: boolean) => {
      g.fillStyle = color;
      g.beginPath();
      if (square) g.rect(X(x) - 3, Y(z) - 3, 6, 6);
      else g.arc(X(x), Y(z), 2.6, 0, 7);
      g.fill();
    };
    mark(0, 0, INK.wall, false);
    if (plan.lift?.stopsM.some((y) => Math.abs(y - level.y) < 1)) mark(plan.lift.at.x, plan.lift.at.z, INK.stop, true);
  }
  for (const { x, z } of Math.abs(at.y - level.y) < 6 ? stops : []) {
    if (!inside(X(x), Y(z))) continue;
    g.fillStyle = INK.stop;
    const r = Math.max(2, Math.min(4, 1.2 * view.k));
    g.fillRect(X(x) - r, Y(z) - r, 2 * r, 2 * r);
  }
  const way = ownWay(session, plan);
  if (way !== undefined) {
    // At the edge of the plate if it is farther away
    const [x, y] = [X(Math.cos(way) * plan.portM), Y(-Math.sin(way) * plan.portM)];
    const [mx, my, rx, ry] = [spot.x + spot.w / 2, spot.h / 2, spot.w / 2 - 9, spot.h / 2 - 9];
    const far = Math.max(1, Math.abs(x - mx) / rx, Math.abs(y - my) / ry);
    g.fillStyle = INK.home;
    g.save();
    g.translate(mx + (x - mx) / far, my + (y - my) / far);
    g.rotate(-way);
    g.beginPath();
    for (const [u, v] of [[6, 0], [-4, 4], [-2, 0], [-4, -4]]) g.lineTo(u, v);
    g.fill();
    g.restore();
  }
  // Who else is on this floor; who is an enemy one has to find out.
  g.fillStyle = "rgba(190, 215, 255, 0.85)";
  for (const p of foot.people) {
    const [x, y] = [X(p.at.x), Y(p.at.z)];
    if (p.foe || Math.abs(p.at.y - at.y) > 1.5 || !inside(x, y)) continue;
    g.beginPath();
    g.arc(x, y, 1.7, 0, 7);
    g.fill();
  }
  if (big) for (const a of level.areas) {
    const s = shape(a);
    if (DOORS.includes(a.kind) || a.kind === RoomKind.Park || a.kind === RoomKind.Corridor || s.half * 2 * view.k < 13) continue;
    if (inside(X(s.x), Y(s.z))) label(g, ROOM_NAME[a.kind] ?? "", X(s.x), Y(s.z) + 3, 9, "#cfe2ff");
  }
  me(g, X(at.x), Y(at.z), t, heading);
  g.restore();
}

export function FootMapView({ session, wide }: FootMapProps) {
  const [big, setBig] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const map = footMap(session.now.foot);
  const tower = map?.plan.tower === true;
  const [w, h] = big ? (wide ? [250, 210] : [230, 230]) : tower ? [132, 124] : [116, 116];
  const latest = useRef({ map, big });
  latest.current = { map, big };
  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g) return;
    const k = Math.min(3, window.devicePixelRatio || 1);
    [el.width, el.height] = [w * k, h * k];
    let [frame, last] = [0, 0];
    const draw = (now: number) => {
      frame = requestAnimationFrame(draw);
      if (now - last < EVERY || !latest.current.map) return;
      last = now;
      g.setTransform(k, 0, 0, k, 0, 0);
      paint(g, session, latest.current.map, { w, h }, latest.current.big, now / 1000);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [session, w, h, map === undefined]);
  if (!map) return null;
  const level = levelAt(map.levels, session.now.foot.at.y);
  return (
    <View style={{ width: w, height: h }} testID="foot-map">
      <View style={[StyleSheet.absoluteFill, frame({ ...LOOKS.glass, fill: "rgba(6, 12, 28, 0.62)", cut: 12 })]} pointerEvents="none" />
      <canvas ref={canvas} style={{ position: "absolute", inset: 0, width: w, height: h, pointerEvents: "none", ...(cutOff(12) as object) }} />
      {tower && <Text style={styles.deck}>Deck {map.levels.length - level}</Text>}
      <View style={styles.touch}><PressArea size={Math.min(w, h)} testID="foot-map-zoom" label="Karte: tippen macht sie größer oder kleiner" onTap={() => setBig(!big)} onLong={() => setBig(!big)} /></View>
    </View>
  );
}

const styles = StyleSheet.create({
  deck: { position: "absolute", right: 8, top: 5, color: "#ffd27a", fontFamily: typeface, fontSize: 10, fontWeight: "700", pointerEvents: "none" },
  touch: { position: "absolute", top: 0, bottom: 0, left: 0, right: 0, alignItems: "center", justifyContent: "center", opacity: 0.001 },
});
