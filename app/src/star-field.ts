// What flight and map share of the starry sky besides the files (AP-42, AP-71): the colours of the
// Milky Way as numbers and the grain of countless faint stars that no catalogue file could hold.

/** How the count of stars becomes light. The map holds its logarithm over a range of 1000; eyes and cameras squeeze that,
 *  and the thin haze far from the band is left out: that is what makes the band narrow. */
export const BAND = {
  steep: 4.7, floor: 0.03, power: 0.34,
  /** Colour where few stars are and where many are: blue-grey, and a little mauve towards the centre. */
  thin: [0.36, 0.58, 1], dense: [0.86, 0.8, 1], from: 0.5, to: 0.95,
  /** The sky between the stars is not quite black in pictures that show the Milky Way. */
  dark: [0.008, 0.0125, 0.024],
} as const;

/** Edge of the grain in pixels, tiles along the edge of a cube around the camera (18 degrees each), and its light: where
 *  few and where many stars are. */
export const GRAIN = { size: 512, tiles: 5, few: 0.16, many: 1.7, steep: 2.4 } as const;

/** Stars too faint for the catalogue, scattered over a tile that fits to itself on all sides; grey, one byte each. */
export function grain(): Uint8Array {
  const n = GRAIN.size;
  const light = new Float32Array(n * n);
  let seed = 5;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 2 ** 32;
  };
  for (let k = 0; k < 2400; k++) {
    const [x, y] = [random() * n, random() * n];
    // Three times as faint, five times as many
    const power = Math.min(1, 0.11 * Math.pow(1 - random(), -0.75));
    for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) {
      const [px, py] = [Math.floor(x) + i, Math.floor(y) + j];
      light[((py + n) % n) * n + ((px + n) % n)] += power * Math.exp(-((px - x) ** 2 + (py - y) ** 2) / 1.1);
    }
  }
  return Uint8Array.from(light, (l) => Math.min(255, 255 * l));
}
