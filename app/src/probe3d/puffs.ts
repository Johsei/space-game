// Which of the ship's side engines blow, seen from what the ship does.
import * as THREE from "three/webgpu";

import { shipNozzles } from "./models";
import { Plumes } from "./plumes";
import { MODEL_TURN } from "./stage";

export class Puffs {
  readonly plumes: Plumes;
  private readonly nozzles = shipNozzles();
  private lastRate = new THREE.Vector3();

  constructor() {
    this.plumes = new Plumes(this.nozzles, {
      length: 22, spread: 0.72, focus: 11, throat: 0.3, power: 3.4, speed: 75, glow: "#ffd9b0", glowPower: 1.2, glowReach: 0.7,
    });
  }

  /** Opens the nozzles that would give this push (body axes, about -1 to 1) and turning rate. */
  update(push: THREE.Vector3, rate: THREE.Vector3, on: boolean, dt: number): void {
    const toModel = MODEL_TURN.clone().invert();
    const want = push.clone().applyQuaternion(toModel);
    const twist = rate.clone().sub(this.lastRate).divideScalar(Math.max(dt, 1e-3)).multiplyScalar(2).applyQuaternion(toModel);
    this.lastRate = rate.clone();
    this.plumes.update((i) => {
      const { at, blow } = this.nozzles[i];
      const force = blow.clone().negate();
      const x = force.dot(want) + at.clone().cross(force).divideScalar(13).dot(twist);
      return on && x > 0.08 ? Math.min(1, 0.35 + 0.65 * x) : 0;
    }, dt);
  }
}
