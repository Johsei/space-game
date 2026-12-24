// Chart of the Earth–Moon region. The core places every point (sim::chart): the Earth below,
// the Moon always on top, so a voyage to the Moon ends at the Moon. This file scales the
// chart to the screen and draws it. Labels have fixed seats, so they never cover each other.
import { StyleSheet, Text, View } from "react-native";
import { Circle, G, Line, Path, Svg, Text as SvgText } from "react-native-svg";

import { type ChartPoint, Phase, type PlaceKey, type RouteChartPoint } from "@/core/game";
import { colors, space } from "@/theme";

const PLACE_COLOR = "#9fb4e0";
const SHIP_COLOR = colors.good;
const BURN_COLOR = "#ffb35c";
const COAST_COLOR = "#6f9be8";
const CONTACT_COLOR = "#7d7466";

/** Height of the map per width. */
const ASPECT = 1.05;
/** Room around the drawing in px: above the Moon, below Moorings's ring with its label. */
const TOP = 40;
/** Distance of the Moon from the Earth in px per px of height, leaving room below. */
const MOON_SHARE = 0.7;
const EARTH_R = 11;
const MOON_R = 8;

interface Props {
  width: number;
  places: Record<PlaceKey, ChartPoint>;
  ship: ChartPoint;
  docked?: PlaceKey;
  destination?: PlaceKey;
  /** Second line of the destination's label, e.g. the time of arrival. */
  destinationNote?: string;
  route: RouteChartPoint[];
  nowEt: number;
  /** Other ships under way. */
  contacts: ChartPoint[];
}

type P = { x: number; y: number };

const line = (pts: P[]) => pts.map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join("");

const burning = (p: RouteChartPoint) => p.phase === Phase.Burn || p.phase === Phase.Braking;

/** Stretches of the route with the same look; neighbours share a point. */
function stretches(route: RouteChartPoint[], nowEt: number) {
  const out: { burn: boolean; past: boolean; pts: RouteChartPoint[] }[] = [];
  for (const p of route) {
    const last = out.at(-1);
    const burn = burning(p);
    const past = p.atEt < nowEt;
    if (last && last.burn === burn && last.past === past) last.pts.push(p);
    else {
      last?.pts.push(p);
      out.push({ burn, past, pts: [p] });
    }
  }
  return out;
}

export function RegionMap(props: Props) {
  const { width, places, ship, docked, destination, destinationNote, route, nowEt, contacts } = props;
  const height = Math.round(width * ASPECT);
  const unit = height * MOON_SHARE;
  const cx = width / 2;
  const cy = TOP + unit;
  const at = (p: ChartPoint): P => ({ x: cx + p.x * unit, y: cy - p.y * unit });
  const ring = (k: PlaceKey) => Math.hypot(places[k].x, places[k].y) * unit;
  const moon = at({ x: 0, y: 1 });
  const moonRing = 0.065 * unit;
  const shipAt = at(ship);
  const flip = route.find((p) => p.phase === Phase.Flip);

  // Label seats: orbits at the bottom of their ring, the Moon's surroundings beside it.
  const seats: Record<PlaceKey, P & { anchor: "start" | "middle" | "end" }> = {
    highwatch: { x: cx, y: cy + ring("highwatch") + 14, anchor: "middle" },
    moorings: { x: cx, y: cy + ring("moorings") + 15, anchor: "middle" },
    fulcrum: { x: cx + 12, y: at(places.fulcrum).y + 4, anchor: "start" },
    selene: { x: moon.x + moonRing + 10, y: moon.y + 4, anchor: "start" },
  };
  const names: Record<PlaceKey, string> = {
    highwatch: "Highwatch", moorings: "Moorings", fulcrum: "Fulcrum", selene: "Selene",
  };
  // Other ships right at a station or at the own ship would only smudge it.
  const marks = [moon, shipAt, ...Object.values(places).map(at)];
  const free = contacts.map(at).filter((c) =>
    c.x > 6 && c.x < width - 6 && c.y > 6 && c.y < height - 6 &&
    marks.every((m) => Math.hypot(m.x - c.x, m.y - c.y) > 16));

  return (
    <View style={styles.wrap}>
      <Svg width={width} height={height} testID="region-map">
        {(["highwatch", "moorings"] as const).map((k) => (
          <Circle key={k} cx={cx} cy={cy} r={ring(k)} fill="none"
            stroke={k === docked ? SHIP_COLOR : colors.orbit} strokeWidth={1.2} />
        ))}
        <Circle cx={cx} cy={cy} r={unit} fill="none" stroke={colors.orbit} strokeWidth={1}
          strokeDasharray="2 6" />
        <Circle cx={moon.x} cy={moon.y} r={moonRing} fill="none"
          stroke={docked === "selene" ? SHIP_COLOR : colors.orbit} strokeWidth={1.2} />
        <Line x1={cx} y1={cy - ring("moorings") - 6} x2={cx} y2={moon.y + moonRing + 4}
          stroke={colors.orbit} strokeWidth={1} strokeDasharray="2 6" />

        {free.map((c, i) => <Circle key={i} cx={c.x} cy={c.y} r={2} fill={CONTACT_COLOR} />)}

        {stretches(route, nowEt).map((s, i) => (
          <Path key={i} d={line(s.pts.map(at))} fill="none" strokeLinecap="round" strokeLinejoin="round"
            stroke={s.burn ? BURN_COLOR : COAST_COLOR} strokeWidth={s.past ? 2 : 3}
            opacity={s.past ? 0.35 : 1} />
        ))}
        {flip && <Mark at={at(flip)} text="Wende" />}

        <Circle cx={cx} cy={cy} r={EARTH_R} fill={colors.accent} />
        <Circle cx={moon.x} cy={moon.y} r={MOON_R} fill="#c9c6bd" />
        <Label x={moon.x - moonRing - 10} y={moon.y + 4} anchor="end" text="Mond" />
        <Label x={cx - ring("moorings") - 8} y={cy + 4} anchor="end" text="Erde" />

        {(Object.keys(places) as PlaceKey[]).map((k) => {
          const p = at(places[k]);
          const goal = k === destination;
          const seat = seats[k];
          return (
            <G key={k}>
              {goal && <Circle cx={p.x} cy={p.y} r={8} fill="none" stroke={colors.text} strokeWidth={1.5} />}
              <Circle cx={p.x} cy={p.y} r={goal ? 4 : 3.5} fill={goal ? colors.text : PLACE_COLOR} />
              <Label {...seat} text={names[k]} strong={goal || k === docked} />
              {goal && destinationNote !== undefined && (
                <Label {...seat} y={seat.y + 14} text={destinationNote} />
              )}
            </G>
          );
        })}
        <G testID="ship-marker">
          <Circle cx={shipAt.x} cy={shipAt.y} r={9} fill={colors.background} fillOpacity={0.6}
            stroke={SHIP_COLOR} strokeWidth={1.8} />
          <Circle cx={shipAt.x} cy={shipAt.y} r={3.5} fill={SHIP_COLOR} />
        </G>
      </Svg>
      <View style={styles.legend}>
        <Key color={SHIP_COLOR} text="Dein Schiff" round />
        {route.length > 0 && <Key color={BURN_COLOR} text="Triebwerk" />}
        {route.length > 0 && <Key color={COAST_COLOR} text="Gleiten" />}
        {free.length > 0 && <Key color={CONTACT_COLOR} text="andere Schiffe" round />}
      </View>
    </View>
  );
}

function Label({ x, y, text, anchor, strong = false }: P & {
  text: string;
  anchor: "start" | "middle" | "end";
  strong?: boolean;
}) {
  const common = {
    x, y, textAnchor: anchor, fontSize: 12, fontFamily: "system-ui, sans-serif",
    fontWeight: strong ? "700" : "400",
  } as const;
  return (
    <>
      {/* A dark rim keeps the text readable where a line passes behind it. */}
      <SvgText {...common} stroke={colors.background} strokeWidth={4} strokeLinejoin="round"
        fill={colors.background}>{text}</SvgText>
      <SvgText {...common} fill={strong ? colors.text : colors.muted}>{text}</SvgText>
    </>
  );
}

function Mark({ at, text }: { at: P; text: string }) {
  return (
    <>
      <Circle cx={at.x} cy={at.y} r={4} fill={colors.background} stroke={COAST_COLOR} strokeWidth={2} />
      <Label x={at.x - 10} y={at.y + 4} anchor="end" text={text} />
    </>
  );
}

function Key({ color, text, round = false }: { color: string; text: string; round?: boolean }) {
  return (
    <View style={styles.key}>
      <View style={[round ? styles.dot : styles.dash, { backgroundColor: color }]} />
      <Text style={styles.keyText}>{text}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: "center", gap: space.s },
  legend: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", columnGap: space.l, rowGap: space.xs },
  key: { flexDirection: "row", alignItems: "center", gap: 6 },
  keyText: { color: colors.muted, fontSize: 12 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  dash: { width: 14, height: 3, borderRadius: 2 },
});
