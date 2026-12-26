// Which of the ship's side engines blow, seen from what the ship does.
import * as THREE from "three/webgpu";

import { Plumes } from "./plumes";
import type { ShipLook } from "./ships";
import { MODEL_TURN } from "./stage";

export class Puffs {
  readonly plumes: Plumes;
  private lastRate = new THREE.Vector3();

  constructor(private look: ShipLook) {
    this.plumes = new Plumes(look.jets, {
      length: 22, spread: 0.72, focus: 11, throat: 0.3, power: 3.4, speed: 75, glow: "#ffd9b0", glowPower: 1.2, glowReach: 0.7,
    });
    this.dress(look);
  }

  dress(look: ShipLook): void {
    this.look = look;
    this.plumes.place(look.jets, look.jet);
  }

  /** Opens the nozzles that would give this push (body axes, m/s²) and turning rate. `broken`: blocks that are out, by bits. */
  update(push: THREE.Vector3, rate: THREE.Vector3, on: boolean, dt: number, broken = 0): void {
    const toModel = MODEL_TURN.clone().invert();
    const want = push.clone().divideScalar(this.look.sidePush).applyQuaternion(toModel);
    const twist = rate.clone().sub(this.lastRate).divideScalar(Math.max(dt, 1e-3)).multiplyScalar(2).applyQuaternion(toModel);
    this.lastRate = rate.clone();
    this.plumes.update((i) => {
      const { at, blow } = this.look.jets[i];
      const force = blow.clone().negate();
      const x = force.dot(want) + at.clone().cross(force).divideScalar(this.look.arm).dot(twist);
      return on && x > 0.08 && !((broken >> this.look.blocks[i]) & 1) ? Math.min(1, 0.35 + 0.65 * x) : 0;
    }, dt);
  }
}
