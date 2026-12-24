// Angular hulls from cross-sections, for the ships and the station after the sketches by CHS
// (docs/bilder/skizzen). Ships are built in the sketches' own axes: y ahead, x up, z to port.
import type { Kit, V3 } from "./kit";
import type { Mat } from "./models";

/** A cross-section at `y`: from `lo` to `hi`, half as wide as `wl` below and `wh` above, with
 *  corners cut off by `cut`. */
export type Section = readonly [y: number, lo: number, hi: number, wl: number, wh: number, cut?: number];

const corner = (lo: number, hi: number, wl: number, wh: number, cut = 0.8) => Math.min(cut, (hi - lo) * 0.4, wl * 0.8, wh * 0.8);

export function outline([y, lo, hi, wl, wh, cut = 0.8]: Section): V3[] {
  const c = corner(lo, hi, wl, wh, cut);
  return [
    [lo, y, -wl + c], [lo, y, wl - c], [lo + c, y, wl], [hi - c, y, wh], [hi, y, wh - c], [hi, y, -wh + c], [hi - c, y, -wh], [lo + c, y, -wl],
  ];
}

/** Where the port side of a hull is at `y` and height `x`, and which way it looks. */
export function side(hull: readonly Section[], y: number, x: number): { z: number; out: V3 } {
  const sorted = [...hull].sort((a, b) => a[0] - b[0]);
  const next = sorted.findIndex((s) => s[0] >= y);
  const i = next < 0 ? sorted.length - 1 : Math.max(1, next);
  const [a, b] = [sorted[i - 1], sorted[i]];
  const at = (yy: number, xx: number) => {
    const t = (yy - a[0]) / (b[0] - a[0]);
    // The straight part of the wall runs from corner to corner.
    const wall = ([, lo, hi, wl, wh, cut]: Section) => {
      const c = corner(lo, hi, wl, wh, cut);
      return [lo + c, hi - c, wl, wh];
    };
    const [lo, hi, wl, wh] = wall(a).map((v, n) => v + (wall(b)[n] - v) * t);
    return wl + (wh - wl) * ((xx - lo) / (hi - lo));
  };
  const z = at(y, x);
  const d = 0.05;
  return { z, out: [-(at(y, x + d) - z) / d, -(at(y + d, x) - z) / d, 1] };
}

/** Upper edge of a hull at `y`. */
export function top(hull: readonly Section[], y: number): number {
  const sorted = [...hull].sort((a, b) => a[0] - b[0]);
  const next = sorted.findIndex((s) => s[0] >= y);
  const [a, b] = next < 1 ? [sorted[next < 0 ? sorted.length - 1 : 0], sorted[next < 0 ? sorted.length - 1 : 0]] : [sorted[next - 1], sorted[next]];
  return a[2] + (b[2] - a[2]) * (a === b ? 0 : (y - a[0]) / (b[0] - a[0]));
}

/** `n` flat parts at height `x` from `y0` to `y1`, each lying on the hull; `s` is the side, `up`
 *  how far they stand out. */
export function onHull(k: Kit<Mat>, m: Mat, hull: readonly Section[], s: 1 | -1, x: number, y0: number, y1: number, n: number,
  w: number, h: number, up = 0, deep = 0.14): void {
  for (let i = 0; i < n; i++) {
    const y = y0 + ((y1 - y0) * (n > 1 ? i : 0.5)) / Math.max(1, n - 1);
    // Where the hull is lower than that there is nothing to lie on.
    if (x + 0.6 > top(hull, y)) continue;
    const { z, out } = side(hull, y, x);
    k.frame([x, y, s * (z + up)], [0, 1, 0], [out[0], out[1], s], () => {
      if (m === "window") k.pane(m, w, h, [0, 0, deep / 2]);
      else k.box(m, w, h, deep);
    });
  }
}

/** Calls `build` for the port side and mirrored for the other. */
export const both = (build: (s: 1 | -1) => void) => ([1, -1] as const).forEach(build);

/** Armour: thick plates with gaps between them along a hull, each a little longer than the one
 *  below stands out. */
export function armour(k: Kit<Mat>, hull: readonly Section[], s: 1 | -1, x: number, y0: number, y1: number, n: number, h: number, m: Mat = "armor", thick = 0.5): void {
  const w = Math.abs(y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const y = y0 + ((y1 - y0) * (i + 0.5)) / n;
    onHull(k, m, hull, s, x, y, y, 1, w - 0.35, h, thick * 0.2, thick * (i % 3 === 1 ? 1.5 : 1));
  }
}
