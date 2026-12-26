// The way of the camera from one thing to another on the map. Between a ship and the Earth lie five powers of ten: moving
// both the middle and the distance evenly led through the middle of the Earth (until 26.12.2026). Here the picture itself
// moves evenly: the camera draws back until both ends fit into the view, moves over, and closes in (van Wijk and Nuij,
// "Smooth and efficient zooming and panning", 2003). Plain arithmetic, no three.js.

/** How much zooming is as much as moving by one width of the view. */
const RHO = Math.SQRT2;

export interface Journey {
  /** How far it feels: 1 is about a zoom by a factor of 4. */
  length: number;
  /** `s` from 0 to 1: how much of the way between the two ends lies behind, and how far the camera is from the middle. */
  at(s: number): { share: number; distance: number };
}

/** From `d0` away from one thing to `d1` away from another; the two are `gap` apart. */
export function journey(d0: number, d1: number, gap: number): Journey {
  if (gap < 1e-6 * Math.min(d0, d1)) {
    const zoom = Math.log(d1 / d0);
    return { length: Math.abs(zoom) / RHO, at: (s) => ({ share: s, distance: d0 * Math.exp(zoom * s) }) };
  }
  const r = (d: number, sign: number) => -Math.asinh((d1 * d1 - d0 * d0 + sign * RHO ** 4 * gap * gap) / (2 * d * RHO ** 2 * gap));
  const [r0, r1] = [r(d0, 1), r(d1, -1)];
  const length = (r1 - r0) / RHO;
  return {
    length,
    at: (s) => {
      const x = r0 + RHO * s * length;
      // cosh(r0) · tanh(x) - sinh(r0), without taking two huge numbers from each other.
      const moved = Math.sinh(x - r0) / Math.cosh(x);
      return { share: Math.min(Math.max((d0 * moved) / (RHO ** 2 * gap), 0), 1), distance: (d0 * Math.cosh(r0)) / Math.cosh(x) };
    },
  };
}
