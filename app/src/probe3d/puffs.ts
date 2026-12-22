// Gas from the ship's side engines.
import { exp, Fn, uv, vec3 } from "three/tsl";
import * as THREE from "three/webgpu";

import { shipNozzles } from "./models";
import { MODEL_TURN } from "./stage";

const UP = new THREE.Vector3(0, 1, 0);

export class Puffs {
  readonly mesh: THREE.InstancedMesh;
  private readonly nozzles = shipNozzles();
  private readonly size = this.nozzles.map(() => 0);
  private lastRate = new THREE.Vector3();

  /** `power` makes them longer and brighter. */
  constructor(private readonly power = 1) {
    const mat = new THREE.MeshBasicNodeMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    });
    mat.colorNode = Fn(() => vec3(0.75, 0.87, 1).mul(exp(uv().y.oneMinus().mul(-3.2))).mul(0.55 * power))();
    // Tip at the nozzle, opening along +y
    const cone = new THREE.CylinderGeometry(0.85, 0.1, 4.6, 14, 1, true);
    cone.translate(0, 2.3, 0);
    // v = 1 at the wide end; turn it round so that the gas is bright at the nozzle.
    const t = cone.getAttribute("uv");
    for (let i = 0; i < t.count; i++) t.setY(i, 1 - t.getY(i));
    this.mesh = new THREE.InstancedMesh(cone, mat, this.nozzles.length);
    this.mesh.frustumCulled = false;
  }

  /** Lights the nozzles that would give this push (body axes, about -1 to 1) and turning rate. */
  update(push: THREE.Vector3, rate: THREE.Vector3, on: boolean, dt: number): void {
    const toModel = MODEL_TURN.clone().invert();
    const want = push.clone().applyQuaternion(toModel);
    const twist = rate.clone().sub(this.lastRate).divideScalar(Math.max(dt, 1e-3)).multiplyScalar(5 / this.power)
      .applyQuaternion(toModel);
    this.lastRate = rate.clone();
    const m = new THREE.Matrix4();
    this.nozzles.forEach(({ at, blow }, i) => {
      const force = blow.clone().negate();
      const arm = at.clone().cross(force).divideScalar(13);
      const x = force.dot(want) + arm.dot(twist);
      const goal = on && x > 0.12 ? Math.min(1, 0.45 + 0.55 * x) * this.power : 0;
      this.size[i] += (goal - this.size[i]) * Math.min(1, dt * 14);
      const s = this.size[i] < 0.02 ? 0 : this.size[i];
      this.mesh.setMatrixAt(i, m.compose(at, new THREE.Quaternion().setFromUnitVectors(UP, blow),
        new THREE.Vector3(Math.min(s, 1.4), s, Math.min(s, 1.4))));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.dispose();
  }
}
