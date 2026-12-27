// The one shape of everything one presses, and of the plates words stand on: two opposite corners
// cut off, a thin line around, brighter at the cuts (docs/GESTALTUNG.md). Round is only what steers
// or measures.
import { Platform, type ViewStyle } from "react-native";

import { colors } from "@/theme";

export interface FrameLook {
  line: string;
  fill: string;
  /** The cut corners; as the line when left out. */
  edge?: string;
  /** How much is cut off, px. */
  cut?: number;
  /** Width of the line, px. */
  width?: number;
}

const made = new Map<string, string>();

/** The drawing the browser stretches around a box: its corners stay as they are. */
function drawing({ line, fill, edge = line, cut = 10, width = 1.25 }: FrameLook): string {
  const key = [line, fill, edge, cut, width].join();
  let url = made.get(key);
  if (!url) {
    const size = 3 * (cut + 2);
    const [a, b] = [width / 2, size - width / 2];
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">`
      + `<path d="M${cut} ${a}H${b}V${size - cut}L${size - cut} ${b}H${a}V${cut}Z" fill="${fill}" stroke="${line}" stroke-width="${width}"/>`
      + `<path d="M${a} ${cut}L${cut} ${a}M${size - cut} ${b}L${b} ${size - cut}" fill="none" stroke="${edge}" stroke-width="${width + 1}" stroke-linecap="butt"/></svg>`;
    url = `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    made.set(key, url);
  }
  return url;
}

/** Style of a box with that shape. The line takes no room of its own. */
export function frame(look: FrameLook): ViewStyle {
  if (Platform.OS !== "web") return { backgroundColor: look.fill, borderColor: look.line, borderWidth: look.width ?? 1.25, borderRadius: 6 };
  const slice = (look.cut ?? 10) + 2;
  return {
    borderWidth: 1, borderStyle: "solid", borderColor: "transparent", borderRadius: 0, backgroundColor: "transparent",
    borderImageSource: drawing(look), borderImageSlice: `${slice} fill`, borderImageWidth: `${slice}px`, borderImageRepeat: "stretch",
  } as ViewStyle;
}

/** Cuts the same corners off a picture, px. */
export const cutOff = (cut: number): ViewStyle =>
  ({ clipPath: `polygon(${cut}px 0, 100% 0, 100% calc(100% - ${cut}px), calc(100% - ${cut}px) 100%, 0 100%, 0 ${cut}px)` }) as ViewStyle;

/** Plates and buttons, over a picture and on a page. */
export const LOOKS = {
  /** On the picture: dark enough for words in front of clouds. */
  glass: { line: "rgba(158, 184, 238, 0.42)", edge: "rgba(186, 208, 255, 0.85)", fill: "rgba(9, 14, 30, 0.7)" },
  plate: { line: "rgba(120, 146, 206, 0.5)", edge: colors.accent, fill: "rgba(9, 14, 30, 0.93)", cut: 14 },
  /** Chosen or switched on. */
  on: { line: "#7db4ff", edge: "#cfe2ff", fill: "rgba(31, 79, 158, 0.94)" },
  /** Under the finger, and the one thing to do next. */
  main: { line: "#9cc6ff", edge: "#e2eeff", fill: colors.accent },
  /** A hint is about it. */
  lit: { line: colors.sun, edge: "#ffe3a8", fill: "rgba(44, 34, 10, 0.86)", width: 2 },
  /** Not now, and pressing it says why. */
  barred: { line: "#ff7a6b", edge: "#ffb1a6", fill: "rgba(74, 14, 12, 0.86)", width: 2 },
  /** Weapons that are ready. */
  fight: { line: "rgba(255, 150, 96, 0.8)", edge: "#ffb890", fill: "rgba(38, 16, 10, 0.78)" },
  /** Where one writes. */
  field: { line: "rgba(120, 146, 206, 0.45)", fill: "rgba(4, 7, 16, 0.7)" },
  card: { line: colors.cardBorder, edge: "#3c5188", fill: colors.card, cut: 14 },
  cardBright: { line: "#6b5523", edge: colors.sun, fill: "#15150f", cut: 14 },
} as const satisfies Record<string, FrameLook>;

/** Orange for a little thrust, red for all of it. */
export function heat(share: number): string {
  const x = Math.max(0, Math.min(1, share));
  const mix = (a: number, b: number) => Math.round(a + (b - a) * x);
  return `rgb(255, ${mix(178, 62)}, ${mix(84, 44)})`;
}
