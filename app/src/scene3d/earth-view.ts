// How sharp the Earth on the map has to be, and which tiles that takes. Plain arithmetic, no three.js.
import { RAD, type TileId, tilesInView } from "./tiles-below";

/** Pixels per radian of the tiles: 960 for 15 degrees. */
const TILE_PX = 960 / (15 * RAD);
/** Tiles are worth it once the screen shows this much more than the picture of the globe has. */
const WORTH = 1.4;
/** At most so many: together about 6 MB to fetch. */
const MOST = 40;

/** How strongly a map `size` pixels wide is drawn towards its middle, so that it has there what the screen shows:
 *  `dense` pixels per radian of the ground. A place at angle a from the middle lies at u / (sqrt(u² + 1) + 1) with
 *  u = grip · tan(a / 2), -1 to 1; in the middle that is grip / 4 per radian, or size · grip / 8 pixels. */
export const gripFor = (dense: number, size: number): number => Math.min(Math.max((8 * Math.min(dense, TILE_PX)) / size, 1), 32);

/** The tiles for a camera above `lat`, `lon` (degrees) at `height` (Earth radii), where the screen shows `dense` pixels per
 *  radian of the ground right below and the picture of the whole globe is `wide` pixels wide; nearest first. */
export function tilesFor(lat: number, lon: number, height: number, dense: number, wide = 4096): TileId[] {
  const gain = (2 * Math.PI * dense) / (wide * WORTH);
  if (gain < 1) return [];
  // Towards the side the ground is further away: there the picture of the globe is enough again.
  const away = (a: number) => Math.sqrt((1 + height) ** 2 + 1 - 2 * (1 + height) * Math.cos(a * RAD)) / height;
  return tilesInView(lat, lon, height, Infinity).filter((t) => away(t.away) < gain).slice(0, MOST);
}
