// Map of the Earth–Moon region seen from ecliptic north (AP-12c). Display only: every point
// sits in the direction the core gives, at sqrt-scaled distance from the Earth, so low orbits
// and the Moon fit on one screen (radius on screen ~ sqrt(distance)). Selene is drawn a few
// pixels off the Moon in its real direction, otherwise it would sit on top of it.
import { Circle, G, Line, Polyline, Svg, Text as SvgText } from "react-native-svg";

import type { PlaceKey, RegionPoint } from "@/core/game";
import { colors } from "@/theme";

/** Outer edge of the map: a little beyond the lunar apogee (406,700 km). */
const EDGE_M = 425e6;

const LABELS: Record<PlaceKey | "moon", string> = {
  hochwacht: "Hochwacht",
  ankerring: "Ankerring",
  waage: "Waage",
  selene: "Selene",
  moon: "Mond",
};

const PLACE_COLOR = "#9fb4e0";
const SHIP_COLOR = "#7dffb0";

interface Props {
  points: RegionPoint[];
  ship?: RegionPoint;
  /** Path of the voyage, if underway. */
  route?: { xM: number; yM: number }[];
  /** Place the ship is docked at. */
  docked?: PlaceKey;
  /** Other ships under way. */
  contacts?: { id: number; xM: number; yM: number; burning: boolean }[];
  size: number;
}

function scale(x: number, y: number, radius: number): { x: number; y: number } {
  const r = Math.hypot(x, y);
  if (r === 0) return { x: 0, y: 0 };
  const ring = radius * Math.sqrt(r / EDGE_M);
  return { x: (ring * x) / r, y: (-ring * y) / r }; // screen y points down
}

export function RegionMap({ points, ship, route, docked, contacts, size }: Props) {
  const c = size / 2;
  const radius = c - 16;
  const at = (p: RegionPoint) => scale(p.xM, p.yM, radius);
  const moon = points.find((p) => p.key === "moon")!;
  const m = at(moon);
  const screen = new Map(points.map((p) => [p.key, at(p)]));
  // Selene: a fixed 10 px from the Moon in the direction of its real offset.
  const selene = points.find((p) => p.key === "selene");
  if (selene) {
    const dx = selene.xM - moon.xM;
    const dy = selene.yM - moon.yM;
    const d = Math.hypot(dx, dy) || 1;
    screen.set("selene", { x: m.x + (10 * dx) / d, y: m.y - (10 * dy) / d });
  }
  const ring = (key: PlaceKey | "moon") => {
    const p = screen.get(key);
    return p ? Math.hypot(p.x, p.y) : 0;
  };
  const routePts = (route ?? []).map((p) => scale(p.xM, p.yM, radius));
  const shipPos = ship ? (docked ? screen.get(docked) : at(ship)) : undefined;

  return (
    <Svg width={size} height={size} viewBox={`${-c} ${-c} ${size} ${size}`} testID="region-map">
      {(["hochwacht", "ankerring", "moon"] as const).map((k) => (
        <Circle key={`ring-${k}`} r={ring(k)} stroke={colors.orbit} strokeWidth={1}
          strokeDasharray="3 5" fill="none" />
      ))}
      <Line x1={0} y1={0} x2={m.x} y2={m.y} stroke={colors.orbit} strokeWidth={1} />
      {routePts.length > 0 && (
        <Polyline points={routePts.map((p) => `${p.x},${p.y}`).join(" ")} stroke={SHIP_COLOR}
          strokeOpacity={0.5} strokeWidth={1.5} strokeDasharray="5 4" fill="none" />
      )}
      <Circle r={9} fill={colors.accent} />
      <SvgText fontFamily="system-ui, sans-serif" x={0} y={24} textAnchor="middle" fill={colors.muted} fontSize={11}>Erde</SvgText>
      <Circle cx={m.x} cy={m.y} r={6} fill="#c9c6bd" />
      {[...screen.entries()]
        .filter(([k]) => k !== "moon" && k !== "ship")
        .map(([k, p]) => (
          <G key={k}>
            <Circle cx={p.x} cy={p.y} r={3.5} fill={PLACE_COLOR} />
            <SvgText fontFamily="system-ui, sans-serif" x={p.x + (p.x >= 0 ? 7 : -7)} y={p.y - 6} textAnchor={p.x >= 0 ? "start" : "end"}
              fill={k === docked ? colors.text : colors.muted} fontSize={11}>
              {LABELS[k as PlaceKey]}
            </SvgText>
          </G>
        ))}
      <SvgText fontFamily="system-ui, sans-serif" x={m.x} y={m.y + 20} textAnchor="middle" fill={colors.muted} fontSize={11}>
        {LABELS.moon}
      </SvgText>
      {(contacts ?? []).map((k) => {
        const p = scale(k.xM, k.yM, radius);
        return <Circle key={`contact-${k.id}`} cx={p.x} cy={p.y} r={2.5} fill={k.burning ? "#ffb35c" : "#b9a58c"} />;
      })}
      {shipPos && (
        <G testID="ship-marker">
          <Circle cx={shipPos.x} cy={shipPos.y} r={9} stroke={SHIP_COLOR} strokeWidth={1.5} fill="none" />
          <Circle cx={shipPos.x} cy={shipPos.y} r={3} fill={SHIP_COLOR} />
        </G>
      )}
    </Svg>
  );
}
