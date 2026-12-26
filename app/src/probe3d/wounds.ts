// The hits a ship has taken, as holes with bent edges that glow and leak.
import * as THREE from "three/webgpu";

import type { DamageView } from "@/core/combat";

import { leak, nextWound, woundCount } from "./damage";
import type { Glows } from "./effects";
import { forget } from "./kit";
import { Plumes } from "./plumes";
import type { ShipLook } from "./ships";
import { MODEL_TURN } from "./stage";

const EMBER = new THREE.Color(1, 0.36, 0.1);
/** Wounds that were there before anybody looked have long cooled down. */
const OLD = 60;

/** Gas from holes that no missile has torn: air from the cabin, fuel from a tank. */
export function lossAt(i: number, d: DamageView): number {
  if (i === 5) return d.breached ? 0.75 * d.air : 0;
  return i === 0 && d.leaking ? 0.5 : 0;
}

export class Wounds {
  /** Belongs into the ship's model. */
  group = new THREE.Group();
  look!: ShipLook;
  private readonly open = new Map<number, number>();
  private hint?: [number, number, number];

  constructor(look: ShipLook, holes: THREE.Group) {
    this.dress(look, holes);
  }

  /** Another ship. `holes`: one hole for every place, to copy. */
  dress(look: ShipLook, holes: THREE.Group): void {
    this.look = look;
    this.open.clear();
    forget(this.group);
    this.group = holes.clone();
    for (const g of this.group.children) g.visible = false;
  }

  /** Something hit the ship here, relative to its middle, while it lay like `q`. */
  hit(at: THREE.Vector3, q: THREE.Quaternion): void {
    this.hint = at.clone().applyQuaternion(q.clone().multiply(MODEL_TURN).invert()).toArray();
  }

  /** Opens and closes wounds until they fit the hull. `fresh`: it has just happened. */
  fit(hull: number, dt: number, fresh: boolean): void {
    for (const [i, age] of this.open) this.open.set(i, age + dt);
    const n = woundCount(hull);
    if (n < this.open.size) this.open.clear();
    while (this.open.size < n) {
      this.open.set(nextWound([...this.open.keys()], this.hint, this.look.wounds)!, fresh ? 0 : OLD);
    }
    this.hint = undefined;
    this.group.children.forEach((g, i) => {
      g.visible = this.open.has(i);
    });
  }

  /** How hard gas blows out of place `i`. */
  leak(i: number): number {
    const age = this.open.get(i);
    return age === undefined ? 0 : leak(age);
  }

  /** Embers in the holes. `p`, `q`: where the ship is, with the model's turn in `q`. */
  glow(p: THREE.Vector3, q: THREE.Quaternion, glows: Glows, camera: THREE.Camera, time: number): void {
    for (const [i, age] of this.open) {
      const { at, out } = this.look.wounds[i];
      const spot = new THREE.Vector3(...at).addScaledVector(new THREE.Vector3(...out), 0.6 * this.look.hole).applyQuaternion(q).add(p);
      const beat = 0.75 + 0.25 * Math.sin(time * 9 + i * 2.1) * Math.sin(time * 23 + i);
      const heat = 0.16 + 1.5 * Math.exp(-age / 5);
      glows.dot(spot, 4.6 * this.look.hole, EMBER, 1.5 * heat * beat, camera);
    }
  }
}

/** The gas out of all places of one ship; in the model's frame. */
export function leakPlumes(look: ShipLook): Plumes {
  const p = new Plumes(look.leaks, {
    length: 38, spread: 0.55, focus: 15, throat: 0.5, power: 3, speed: 60, glow: "#ff8a4a", glowPower: 1.6, glowReach: 1.4,
  });
  p.place(look.leaks, look.hole);
  return p;
}
