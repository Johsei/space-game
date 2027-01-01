// Scars of everything that is no ship: stations, part by part as they turn, and civil vessels (E-078).
import type * as THREE from "three/webgpu";

import type { ScarView, WearView } from "@/core/combat";

import type { Glows } from "./effects";
import { type Plated, type ScarKit, Scars } from "./scars";

export class Worn {
  private readonly all = new Map<number, { scars: Scars; plated: Plated }>();

  constructor(private readonly kit: ScarKit) {}

  /** `find`: the model of something, as long as it is in the picture. */
  draw(worn: readonly WearView[], read: (id: number) => readonly ScarView[], find: (w: WearView) => Plated | undefined,
    glows: Glows, camera: THREE.Camera, time: number): void {
    for (const w of worn) {
      if (w.station === undefined && w.vessel === undefined) continue;
      let known = this.all.get(w.id);
      const plated = find(w);
      if (known && known.plated.body !== plated?.body) {
        this.drop(w.id);
        known = undefined;
      }
      if (!plated) continue;
      if (!known) {
        this.all.set(w.id, known = { plated, scars: new Scars(this.kit, plated) });
        plated.body.add(known.scars.group);
      }
      known.scars.fit(w.version, () => read(w.id));
      known.scars.glowOn(plated.body, glows, camera, time);
    }
    // A new flight: whoever had scars has none any more.
    for (const id of this.all.keys()) if (!worn.some((w) => w.id === id)) this.drop(id);
  }

  private drop(id: number): void {
    const { scars } = this.all.get(id)!;
    scars.dispose();
    scars.group.removeFromParent();
    this.all.delete(id);
  }
}
