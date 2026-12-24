// How the map's rings and arrows are measured (AP-37). Plain arithmetic, no three.js.

/** The largest of 1, 2, 5, 10, 20 … that is not above x. */
export function round125(x: number): number {
  const ten = 10 ** Math.floor(Math.log10(x) + 1e-9);
  const lead = x / ten + 1e-9;
  return (lead >= 5 ? 5 : lead >= 2 ? 2 : 1) * ten;
}

export interface Rings {
  /** Metres between two rings. */
  step: number;
  /** 0 to 1. */
  strength: number;
}

/** Rings for a camera this far from the middle, m. Between two steps one fades into the next. */
export function ringsFor(distance: number): Rings[] {
  const wish = distance * 0.12;
  const step = round125(wish);
  const next = round125(step * 2.6);
  const way = Math.log(wish / step) / Math.log(next / step);
  const t = Math.min(Math.max((way - 0.7) / 0.3, 0), 1);
  return [{ step, strength: 1 - t }, { step: next, strength: t }].filter((r) => r.strength > 0.02);
}

/** What an arrow stands for: the way in this many seconds. Thirty metres a second then reach about
 *  from one ring to the next. Longer than a few minutes nothing flies straight on. */
export function arrowTime(step: number): number {
  return Math.min(Math.max(round125(step / 30), 1), 300);
}
