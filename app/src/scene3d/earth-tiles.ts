// Sharp pieces of the Earth's map for the 3D view: tiles of 15 degrees, loaded where the camera
// is low, laid over the globe as patches of the same sphere (tools/make_earth_region.py world).
import * as THREE from "three";

const TILE = 15; // degrees
const COLS = 360 / TILE;
const ROWS = 180 / TILE;
/** Above this height (Earth radii) the global map is as fine as the screen. */
const NEEDED_BELOW = 1.6;
/** How many tiles are kept; on a phone each takes about 5 MB of graphics memory. */
const KEEP = 16;
/** Tiles further than this from the point below the camera are seen too flat to matter. */
const REACH = 27;
const FADE_S = 0.6;

const RAD = Math.PI / 180;

export type TileId = { row: number; col: number; away: number };

/** The tiles worth having for a camera above `lat`, `lon` (degrees) at `height` (Earth radii
 *  above the ground), nearest first. */
export function tilesBelow(lat: number, lon: number, height: number): TileId[] {
  if (height > NEEDED_BELOW) return [];
  const reach = Math.min(REACH, Math.acos(1 / (1 + Math.max(height, 0))) / RAD + 4);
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
  return out.sort((a, b) => a.away - b.away).slice(0, KEEP);
}

type Tile = { mesh: THREE.Mesh; texture: THREE.Texture; ready: boolean; age: number };

export class EarthTiles {
  readonly group = new THREE.Group();
  private readonly tiles = new Map<string, Tile>();
  private readonly loader = new THREE.TextureLoader();
  private readonly back = new THREE.Matrix4();
  private readonly eye = new THREE.Vector3();

  constructor(private readonly globe: THREE.ShaderMaterial, private readonly url: string) {
    this.group.matrixAutoUpdate = false;
  }

  /** `earth` is the globe's matrix (unit sphere to scene). */
  update(earth: THREE.Matrix4, camera: THREE.Vector3, dt: number): void {
    this.group.matrix.copy(earth);
    this.group.matrixWorldNeedsUpdate = true;
    // In the globe's own axes: y = north pole, x = longitude 0, z = 90 degrees west.
    const p = this.eye.copy(camera).applyMatrix4(this.back.copy(earth).invert());
    const r = p.length();
    const want = tilesBelow(Math.asin(p.y / r) / RAD, Math.atan2(-p.z, p.x) / RAD, r - 1);
    const names = new Set(want.map((t) => `r${t.row}c${t.col}`));
    for (const [name, t] of this.tiles) {
      if (!names.has(name)) this.drop(name, t);
      else if (t.ready && t.age < FADE_S) {
        t.age += dt;
        (t.mesh.material as THREE.ShaderMaterial).uniforms.uTileFade.value = Math.min(t.age / FADE_S, 1);
      }
    }
    for (const t of want) if (!this.tiles.has(`r${t.row}c${t.col}`)) this.add(t.row, t.col);
  }

  private add(row: number, col: number): void {
    const name = `r${row}c${col}`;
    const texture = this.loader.load(`${this.url}/${name}.jpg`, () => {
      tile.ready = true;
      tile.mesh.visible = true;
    });
    texture.colorSpace = THREE.NoColorSpace;
    texture.anisotropy = 8;
    const step = TILE * RAD;
    const shape = new THREE.SphereGeometry(1, 16, 16, col * step, step, row * step, step);
    const material = this.globe.clone();
    // Everything but the tile itself is shared with the globe.
    material.uniforms = {
      ...this.globe.uniforms,
      uTile: { value: texture },
      uTileFade: { value: 0 },
      uTileRect: { value: new THREE.Vector4(col / COLS, 1 - (row + 1) / ROWS, 1 / COLS, 1 / ROWS) },
    };
    const mesh = new THREE.Mesh(shape, material);
    mesh.matrixAutoUpdate = false;
    mesh.visible = false;
    mesh.frustumCulled = false;
    const tile: Tile = { mesh, texture, ready: false, age: 0 };
    this.tiles.set(name, tile);
    this.group.add(mesh);
  }

  private drop(name: string, t: Tile): void {
    this.tiles.delete(name);
    this.group.remove(t.mesh);
    t.texture.dispose();
    t.mesh.geometry.dispose();
    (t.mesh.material as THREE.Material).dispose();
  }

  dispose(): void {
    for (const [name, t] of this.tiles) this.drop(name, t);
  }
}
