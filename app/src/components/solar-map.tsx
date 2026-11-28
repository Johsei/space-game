// Map of the solar system seen from ecliptic north. Display only: each body sits in the
// direction the core gives, at sqrt-scaled distance so the inner planets stay visible
// (radius on screen ~ sqrt(distance to the Sun)). The rings are circles through the
// current positions, not orbits.
import { Circle, G, Svg, Text as SvgText } from "react-native-svg";

import { BODY_COLORS, BODY_NAMES } from "@/bodies";
import type { BodyKey, MapBody } from "@/core";
import { colors } from "@/theme";

const AU = 1.495978707e11;
/** Outer edge of the map: a little beyond Saturn's aphelion (10.1 au). */
const MAP_EDGE_AU = 10.5;

const DOT: Partial<Record<BodyKey, number>> = { sun: 9, jupiter: 7, saturn: 6.5 };

interface Props {
  bodies: MapBody[];
  size: number;
  selected?: BodyKey;
  onSelect: (b: BodyKey) => void;
}

/** Screen position: sqrt-scaled distance along the direction of the body. */
export function project(b: MapBody, radiusPx: number): { x: number; y: number; ring: number } {
  if (b.sunDistanceM === 0) return { x: 0, y: 0, ring: 0 };
  const ring = radiusPx * Math.sqrt(b.sunDistanceM / AU / MAP_EDGE_AU);
  const r = Math.hypot(b.xM, b.yM);
  return { x: (ring * b.xM) / r, y: (-ring * b.yM) / r, ring }; // screen y points down
}

interface Label { key: BodyKey; x: number; y: number; anchor: "start" | "end" }

/**
 * Labels sit radially outside the dot (away from the Sun). Labels of bodies that end up
 * close together are pushed apart vertically, so inner planets in conjunction stay readable.
 */
function placeLabels(
  points: { key: BodyKey; x: number; y: number; dot: number }[],
  radiusPx: number,
): Label[] {
  const labels = points
    .filter((p) => p.key !== "sun")
    .map((p) => {
      const r = Math.hypot(p.x, p.y) || 1;
      const out = p.dot + 6;
      // Near the left or right edge the label goes inwards, so it is never cut off.
      const outward = p.x >= 0;
      const right = Math.abs(p.x) > radiusPx * 0.6 ? !outward : outward;
      return {
        key: p.key,
        x: p.x + (right ? out : -out),
        y: p.y + (p.y / r) * 4 + 4,
        anchor: (right ? "start" : "end") as Label["anchor"],
      };
    })
    .sort((a, b) => a.y - b.y);
  const lineHeight = 14;
  for (let i = 1; i < labels.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = labels[j];
      const b = labels[i];
      const sameSide = a.anchor === b.anchor && Math.abs(a.x - b.x) < 70;
      if (sameSide && b.y - a.y < lineHeight) b.y = a.y + lineHeight;
    }
  }
  return labels;
}

export function SolarMap({ bodies, size, selected, onSelect }: Props) {
  const c = size / 2;
  const radius = c - 18;
  const points = bodies.map((b) => ({ key: b.key, dot: DOT[b.key] ?? 5, ...project(b, radius) }));
  const labels = placeLabels(points, radius);
  return (
    <Svg width={size} height={size} viewBox={`${-c} ${-c} ${size} ${size}`} testID="solar-map">
      {points.map((p) =>
        p.ring > 0 ? (
          <Circle key={`ring-${p.key}`} r={p.ring} stroke={colors.orbit} strokeWidth={1}
            strokeDasharray="3 5" fill="none" />
        ) : null,
      )}
      {labels.map((l) => (
        <SvgText key={`label-${l.key}`} x={l.x} y={l.y} textAnchor={l.anchor}
          fill={l.key === selected ? colors.text : colors.muted} fontSize={12}
          fontFamily="-apple-system, system-ui, sans-serif" fontWeight={l.key === selected ? "600" : "400"}>
          {BODY_NAMES[l.key]}
        </SvgText>
      ))}
      {points.map((p) => (
        <G key={p.key} onPress={() => onSelect(p.key)} accessibilityLabel={BODY_NAMES[p.key]}>
          {p.key === selected && (
            <Circle cx={p.x} cy={p.y} r={p.dot + 6} stroke={colors.text} strokeWidth={1.5} fill="none" />
          )}
          <Circle cx={p.x} cy={p.y} r={p.dot} fill={BODY_COLORS[p.key]} />
          {/* Larger invisible target for fingers (44 px). */}
          <Circle cx={p.x} cy={p.y} r={22} fill="#000" fillOpacity={0.001} />
        </G>
      ))}
    </Svg>
  );
}
