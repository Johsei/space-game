// Soft shadows where walls and furniture meet the floor, worked out beforehand (scripts/bake-floors.ts, AP-65): one byte for
// every 8 cm of the floor of every room, how much light is left there. Working that out for every pixel of every picture
// (contact.ts) took a phone two to three thousandths of a second on board.
import * as THREE from "three/webgpu";

import plan from "./floors.json";

export interface Floor {
  key: string;
  /** First texel and number of texels: across, along. */
  at: readonly [number, number];
  n: readonly [number, number];
  /** Fingerprint of the room it was worked out for. */
  of: string;
}

export interface Floors {
  size: readonly [number, number];
  file: string;
  blocks: Floor[];
}

export const FLOORS = plan as unknown as Floors;
export const FLOOR_OF = new Map(FLOORS.blocks.map((b) => [b.key, b]));

/** Every floor of the file into the texture. */
export function spread(file: Uint8Array, { size: [W], blocks }: Floors, into: Uint8Array): void {
  let i = 0;
  for (const { at, n } of blocks) {
    let run = 0;
    for (let z = 0; z < n[1]; z++) for (let x = 0; x < n[0]; x++) {
      const value = run > 0 ? 255 : file[i++];
      if (run > 0) run--;
      else if (value === 255) {
        run = file[i] + 256 * file[i + 1] - 1;
        i += 2;
      }
      into[at[0] + x + W * (at[1] + z)] = value;
    }
  }
  if (i !== file.length) throw new Error("floors: file and plan do not belong together");
}

/** All floors in one texture; without the file nothing is dark. */
export function floorMap(): THREE.DataTexture {
  const [W, D] = FLOORS.size;
  const map = new THREE.DataTexture(new Uint8Array(W * D).fill(255), W, D, THREE.RedFormat);
  map.minFilter = map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}
