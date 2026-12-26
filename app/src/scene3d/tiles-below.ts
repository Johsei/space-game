// Which sharp pieces of the Earth's map are worth loading (tools/make_earth_region.py).
// Plain arithmetic for the picture, shared by the map and the cockpit.

export const TILE = 15; // degrees
export const COLS = 360 / TILE;
export const ROWS = 180 / TILE;
/** Above this height (Earth radii) the global map is as fine as the screen. */
const NEEDED_BELOW = 1.6;
/** How many tiles are kept; on a phone each takes about 5 MB of graphics memory. */
const KEEP = 16;
/** Tiles further than this from the point below the camera are seen too flat to matter. */
const REACH = 27;
export const FADE_S = 0.6;

export const RAD = Math.PI / 180;

export type TileId = { row: number; col: number; away: number };

/** The tiles worth having for a camera above `lat`, `lon` (degrees) at `height` (Earth radii
 *  above the ground), nearest first. */
export function tilesBelow(lat: number, lon: number, height: number): TileId[] {
  if (height > NEEDED_BELOW) return [];
  return within(lat, lon, Math.min(REACH, horizon(height) + 4)).slice(0, KEEP);
}

/** All tiles up to the horizon, for a picture that is painted once and then kept; none from so far
 *  away that the global map is as fine. */
export function tilesInView(lat: number, lon: number, height: number, highest = 0.7): TileId[] {
  return height > highest ? [] : within(lat, lon, horizon(height) + 4);
}

const horizon = (height: number) => Math.acos(1 / (1 + Math.max(height, 0))) / RAD;

function within(lat: number, lon: number, reach: number): TileId[] {
  const out: TileId[] = [];
  for (let row = 0; row < ROWS; row++) {
    const north = 90 - row * TILE;
    for (let col = 0; col < COLS; col++) {
      const west = -180 + col * TILE;
      // Nearest point of the tile, near enough: clamp in latitude and longitude.
      const dLon = ((west + TILE / 2 - lon + 540) % 360) - 180;
      const rest = Math.max(Math.abs(dLon) - TILE / 2, 0) * RAD;
      const at = Math.min(Math.max(lat, north - TILE), north) * RAD;
      const c = Math.sin(lat * RAD) * Math.sin(at) + Math.cos(lat * RAD) * Math.cos(at) * Math.cos(rest);
      const away = Math.acos(Math.min(1, c)) / RAD;
      if (away < reach) out.push({ row, col, away });
    }
  }
  return out.sort((a, b) => a.away - b.away);
}
