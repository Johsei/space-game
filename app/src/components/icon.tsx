// The app's own symbols: flat lines on a 24 grid, all of the same weight (rule in
// .claude/rules/app.md). No emoji and no system symbols anywhere, they look different on every device.
import type { ReactNode } from "react";
import { Circle, G, Path, Svg } from "react-native-svg";

/** Lines of every symbol; `o` are circles: x, y, radius, and whether filled. */
const SHAPES = {
  back: "M14.500 5 7.500 12l7 7",
  forth: "M9.500 5l7 7-7 7",
  close: "M6 6l12 12M18 6 6 18",
  menu: "M4 7h16M4 12h16M4 17h16",
  check: "M5 12.500l4.500 4.500L19 7.500",
  home: "M4 11.500 12 4.500l8 7M6.500 9.500V19.500h11V9.500M10 19.500v-5h4v5",
  // Sliders instead of a cog: what they do is what one sees.
  settings: { d: "M4 7h9M18.500 7H20M4 12h2.500M12 12h8M4 17h7M16.500 17H20", o: [[15.7, 7, 2.6], [9.2, 12, 2.6], [13.8, 17, 2.6]] },
  hull: "M12 3l7.500 2.700v5.800c0 4.600-3 7.900-7.500 9.500-4.500-1.600-7.500-4.900-7.500-9.500V5.700L12 3Z",
  tank: "M12 3.200c3.600 4.300 6 7.600 6 11a6 6 0 0 1-12 0c0-3.400 2.400-6.700 6-11ZM9.200 14.500a2.900 2.900 0 0 0 2.300 2.800",
  missile: "M20.500 3.500c-4.500.2-7.600 1.500-10 3.900L6.700 11.200l6.100 6.100 3.800-3.800c2.400-2.400 3.700-5.500 3.900-10ZM8.300 9.600 4.500 9.800 3.500 13l3.200-1.800M14.400 15.700l-.2 3.800-3.200 1 1.800-3.200M7 17l-3.500 3.500",
  decoy: { d: "M12 3v4M12 17v4M3 12h4M17 12h4M5.700 5.700l2.700 2.700M15.600 15.600l2.700 2.700M5.700 18.300l2.700-2.700M15.600 8.400l2.700-2.700", o: [[12, 12, 1.6, true]] },
  // Looking out over the console
  bridge: "M3 15.500 6 5.500h12l3 10M3 15.500h18v3.500H3v-3.500ZM12 5.500v10M8.500 9.500l-1.200 3M15.500 9.500l1.200 3",
  outside: { d: "M12 5.500l2.200 6.200v5.300H9.800v-5.300L12 5.500ZM9.800 13 7 15.500V18l2.800-1M14.200 13l2.800 2.500V18l-2.800-1M3 7.500V3.500h4M21 7.500V3.500h-4M3 16.500v4h4M21 16.500v4h-4", o: [] },
  ship: "M12 2.500c3 2.700 4 6 4 9.500v5H8v-5c0-3.500 1-6.800 4-9.500ZM8 12l-3.500 4v3.500L8 17M16 12l3.500 4v3.500L16 17M10.500 20.500h3",
  // A planet with its ring
  map: { d: "M6.500 13.800C3.700 16.300 2.200 18.500 2.900 19.400c1.200 1.500 6.300-1.300 11.200-5.300s7.900-8.200 6.900-9.600c-.7-.9-3-.2-5.800 1.500", o: [[11.8, 11.9, 5.300]] },
  orbit: { d: "M19.200 7.200a8.600 8.600 0 1 1-4-3.200", o: [[12, 12, 3.6], [17.6, 5.300, 1.5, true]] },
  // The plane of the planets, seen from the side
  ecliptic: { d: "M2.500 12c0-2.200 4.300-4 9.500-4s9.500 1.800 9.500 4-4.300 4-9.500 4-9.500-1.800-9.500-4Z", o: [[12, 12, 2.2], [19.200, 14.400, 1.3, true]] },
  // The ship on the plane it stands on
  deck: "M3 17.500 7 12.500M21 17.500l-4-5M3 17.500h18M12 4.500l3.200 9.500L12 12.700 8.800 14 12 4.500Z",
  centre: { d: "M12 2.500V7M12 17v4.500M2.500 12H7M17 12h4.500", o: [[12, 12, 2, true]] },
  // An engine that burns
  burn: "M9 3.500h6M10 3.500v3L7.500 11h9L14 6.500v-3M8.500 13.500c0 3 1.500 5 3.500 7 2-2 3.500-4 3.500-7M12 13.500v2.500",
  log: "M6 3.500h12v17H6zM9 8h6M9 12h6M9 16h3.500",
  freight: "M3.500 8.500 12 4.500l8.500 4v7.500L12 20l-8.500-4V8.500ZM3.500 8.500 12 12.300l8.500-3.800M12 12.300V20M7.700 6.500l8.500 3.900v3.800",
  person: { d: "M4.500 20c.6-4.300 3.500-6.500 7.500-6.500s6.900 2.200 7.500 6.500", o: [[12, 8, 4]] },
  people: { d: "M2.500 19.500c.5-3.800 2.900-5.800 6.500-5.800s6 2 6.500 5.800M16 5.300a3.300 3.300 0 0 1 0 6M18 14.200c2 .7 3.200 2.500 3.500 5.300", o: [[9, 8.500, 3.400]] },
  learn: "M2.500 9.500 12 5l9.500 4.500L12 14 2.500 9.500ZM6.500 11.600V16c1.500 1.500 3.300 2.200 5.500 2.200s4-.7 5.500-2.200v-4.400M21.500 9.500v5.500",
  free: "M3 17.500C6 9 12 5.500 20.500 5.500M20.500 5.500l-4.500-2M20.500 5.500l-3.500 3.500M3 20.500h6",
  dock: { d: "M12 3v4.500M12 16.500V21M3 12h4.500M16.500 12H21", o: [[12, 12, 4.5], [12, 12, 8.500], [12, 12, .9, true]] },
  fight: { d: "M12 2.500v5M12 16.500v5M2.500 12h5M16.500 12h5", o: [[12, 12, 7]] },
  trophy: "M7.500 4h9v5.500a4.500 4.500 0 0 1-9 0V4ZM7.500 5.500H4c0 3.500 1.200 5.200 3.800 5.700M16.500 5.500H20c0 3.500-1.200 5.200-3.800 5.700M12 14v3.500M8.500 20.500h7M10 17.500h4v3h-4z",
  radar: { d: "M12 12 18.200 5.800M12 3.500a8.500 8.500 0 1 0 8.500 8.500M12 7.500a4.500 4.500 0 1 0 4.500 4.500", o: [[12, 12, 1, true], [7.500, 8, .9, true]] },
  route: { d: "M7.200 17.600C11 15 6.500 10.500 11.500 9c2.300-.7 3.500-1 4.800-2.200", o: [[5, 19, 2.3], [18.500, 5.500, 2.3]] },
  duel: "M4 4l11.500 11.500M20 4 8.500 15.500M13 18l5-5M11 18l-5-5M16.800 16.800l3.200 3.200M7.200 16.800 4 20",
  waves: "M3 8c2.500-2.700 4.500-2.700 6 0s3.500 2.700 6 0 4.500-2.700 6 0M3 13.500c2.500-2.700 4.500-2.700 6 0s3.500 2.700 6 0 4.500-2.700 6 0M3 19c2.500-2.700 4.500-2.700 6 0s3.500 2.700 6 0 4.500-2.700 6 0",
  door: "M6 20.500V3.500h9v17M3.500 20.500h17M12 11.500v1.500M15 6h3v14.500",
  share: { d: "M8.300 10.800l7.300-4M8.300 13.200l7.300 4", o: [[6, 12, 2.6], [18, 5.500, 2.6], [18, 18.500, 2.6]] },
  phone: "M7 2.500h10v19H7zM11 18.500h2",
  screen: "M3 4.500h18v12H3zM9 20h6M12 16.500V20",
  bell: "M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 1.500h-15L6 16.500ZM10 20.500h4",
  disk: "M4 4h13l3 3v13H4V4ZM8 4v5h7V4M7.500 20v-7h9v7",
  info: { d: "M12 11v5.500M12 7.500v.1", o: [[12, 12, 9]] },
  alert: "M12 4 21 19.500H3L12 4ZM12 10v4.500M12 17v.1",
} as const satisfies Record<string, string | { d: string; o: readonly (readonly [number, number, number, boolean?])[] }>;

export type IconName = keyof typeof SHAPES;

export function Icon({ name, color, size = 24 }: { name: IconName; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Sign name={name} color={color} />
    </Svg>
  );
}

/** The symbol alone, to put into a drawing. */
export function Sign({ name, color, transform }: { name: IconName; color: string; transform?: string }): ReactNode {
  const shape: string | { d: string; o: readonly (readonly [number, number, number, boolean?])[] } = SHAPES[name];
  const { d, o } = typeof shape === "string" ? { d: shape, o: [] } : shape;
  return (
    <G transform={transform} stroke={color} strokeWidth={1.7} fill="none" strokeLinecap="round" strokeLinejoin="round">
      <Path d={d} />
      {o.map(([x, y, r, full]) => <Circle key={`${x} ${y} ${r}`} cx={x} cy={y} r={r} fill={full ? color : "none"} />)}
    </G>
  );
}
