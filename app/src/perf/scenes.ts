// The scenes in which the speed of the pictures is measured, on phones (page "Messflug") and in the lab
// (`tools/dev/perf.mjs`): always the same places, so numbers can be compared (docs/LEISTUNG.md).
import { ShipModel, SortieAttack, SortieStart } from "@/core/sortie";
import { SortieSession } from "@/flight/sortie";
import type { CameraKey } from "@/probe3d/sortie";

export interface Scene {
  name: string;
  camera: CameraKey;
  /** Where the player looks on foot, rad in the axes of the station. */
  yaw?: number;
  /** Does not stay the same while one looks: every burst begins anew. */
  moving?: boolean;
  begin(): SortieSession;
}

const SEED = 7;

function pass(s: SortieSession, seconds: number): SortieSession {
  for (let i = 0; i < seconds * 20; i++) s.advance(0.05);
  return s;
}

/** On foot from place to place, x and z in the plan of the ship or station one is in; over a sill the next counts from there. */
export function stroll(s: SortieSession, way: readonly (readonly [number, number])[]): void {
  const home = () => JSON.stringify([s.now.foot.atHome, s.now.foot.places[0].station, s.now.foot.places[0].ship]);
  for (const [x, z] of way) {
    const from = home();
    for (let i = 0; i < 4000 && home() === from; i++) {
      const { at, turnedRad } = s.now.foot;
      const [dx, dz] = [x - at.x, z - at.z];
      const far = Math.hypot(dx, dz);
      if (far < 0.35) break;
      Object.assign(s.walk, { ahead: Math.min(1, far), aside: 0, facingRad: Math.atan2(-dz, dx) - turnedRad });
      s.advance(1 / 60);
    }
  }
  Object.assign(s.walk, { ahead: 0, aside: 0 });
}

/** Out of a docked ship, just out of the seat: across to the shaft, and up through the nose into the station. */
export function aboard(s: SortieSession): void {
  stroll(s, [[0, 0]]);
  for (let i = 0; i < 1200 && s.now.foot.atHome; i++) {
    if (!s.now.foot.riding) s.ride(true);
    s.advance(0.05);
  }
  pass(s, 1);
}

export const SCENES: Record<string, Scene> = {
  free: {
    name: "Freier Flug", camera: "chase",
    begin: () => {
      const s = new SortieSession(SEED, SortieStart.Docked);
      s.undock();
      return pass(s, 20);
    },
  },
  port: { name: "Vor der Station", camera: "chase", begin: () => pass(new SortieSession(SEED, SortieStart.Approach), 1) },
  fight: { name: "Gefecht", camera: "chase", moving: true, begin: () => {
    // Always the same: a few missiles on their way, no wave that depends on the rules.
    const s = new SortieSession(SEED, SortieStart.Raid);
    s.call(SortieAttack.Missiles);
    return pass(s, 3);
  } },
  bridge: {
    name: "Brücke", camera: "bridge",
    begin: () => {
      const s = new SortieSession(SEED, SortieStart.Docked, ShipModel.Heron);
      s.undock();
      return pass(s, 4);
    },
  },
  hall: {
    name: "Halle der Station", camera: "chase", yaw: 0,
    begin: () => {
      const s = new SortieSession(SEED, SortieStart.Docked);
      s.getUp();
      aboard(s);
      stroll(s, [[-160, 0], [-30, 0]]);
      return s;
    },
  },
};
