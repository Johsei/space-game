// Everything on the ships that moves when they fight: the turrets of the point defence, which turn to
// what they fire at, their streams of tracers, and the lids of the missile tubes. Where a turret points
// and whether it fires comes from the core (sim::arsenal); a stream is thousands of rounds, so only one
// in some is drawn, with the spread the core gives them. One draw call for each material.
import * as THREE from "three/webgpu";

import type { GunView } from "@/core/combat";

import { GUN_HEIGHT, GUN_REACH, gunHead, HINGE, lid } from "./arms";
import type { Glows, Streaks } from "./effects";
import { Kit } from "./kit";
import type { Mat, Materials } from "./models";
import type { ShipLook } from "./ships";

/** Tracers per turret and second, and how long one is seen, s. */
const RATE = 28;
const LIFE = 1.5;
/** Turrets and lids of all ships near by. */
const GUNS = 72;
const LIDS = 54;
/** Beyond this, m, they are smaller than a pixel. */
const NEAR = 1500;
/** A lid opens within a moment, stays for the missile, and closes, s. */
const OPEN = 0.25;
const STAY = 2.4;
const CLOSE = 3.4;
const GOLD = new THREE.Color(1, 0.74, 0.34);
const RED = new THREE.Color(1, 0.4, 0.2);
const NOSE = new THREE.Vector3(1, 0, 0);

/** Many copies of a small model, placed anew for every picture. */
class Copies {
  readonly group = new THREE.Group();
  private readonly meshes: THREE.InstancedMesh[] = [];
  private n = 0;

  constructor(build: (k: Kit<Mat>) => void, m: Materials, private readonly room: number) {
    const k = new Kit<Mat>(true);
    build(k);
    for (const part of k.build(m).children as THREE.Mesh[]) {
      const mesh = new THREE.InstancedMesh(part.geometry, part.material, room);
      mesh.castShadow = part.castShadow;
      mesh.receiveShadow = part.receiveShadow;
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.meshes.push(mesh);
      this.group.add(mesh);
    }
  }

  begin(): void {
    this.n = 0;
  }

  put(m: THREE.Matrix4): void {
    if (this.n >= this.room) return;
    for (const mesh of this.meshes) mesh.setMatrixAt(this.n, m);
    this.n++;
  }

  end(): void {
    for (const mesh of this.meshes) {
      mesh.count = this.n;
      mesh.instanceMatrix.needsUpdate = true;
    }
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.dispose();
      mesh.geometry.dispose();
    }
  }
}

interface Tracer {
  at: THREE.Vector3;
  v: THREE.Vector3;
  age: number;
  own: boolean;
}

/** One ship as the batteries see it. */
export interface Gunner {
  id: number;
  look: ShipLook;
  /** From the player's ship, m. */
  at: THREE.Vector3;
  /** Its middle in the frame of the fight. */
  place: THREE.Vector3;
  velocity: THREE.Vector3;
  /** Its attitude, without the turn of the model. */
  q: THREE.Quaternion;
  guns: readonly GunView[];
  own: boolean;
}

export class Batteries {
  private readonly heads: Copies;
  private readonly lids: Copies;
  private readonly tracers: Tracer[] = [];
  /** Share of a tracer that is due, by ship and turret; and since when a lid is open, by ship and tube. */
  private readonly due = new Map<string, number>();
  private readonly open = new Map<string, number>();
  private readonly m = new THREE.Matrix4();
  private readonly size = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();

  constructor(m: Materials, private readonly rnd: () => number, private readonly speed: number, private readonly spread: number) {
    this.heads = new Copies((k) => gunHead(k), m, GUNS);
    this.lids = new Copies((k) => lid(k), m, LIDS);
  }

  get groups(): THREE.Object3D[] {
    return [this.heads.group, this.lids.group];
  }

  begin(): void {
    this.heads.begin();
    this.lids.begin();
  }

  /** The tube of this ship that is nearest to `p` (from its middle, body axes) opens; answers where and which way. */
  fire(g: Pick<Gunner, "id" | "look">, p: THREE.Vector3): { at: THREE.Vector3; out: THREE.Vector3 } | undefined {
    const { tubes } = g.look;
    let best = -1;
    let least = 14;
    tubes.forEach((t, i) => {
      const d = t.at.distanceTo(p) + (this.open.has(`${g.id}:${i}`) ? 6 : 0);
      if (d < least) [best, least] = [i, d];
    });
    if (best < 0) return undefined;
    this.open.set(`${g.id}:${best}`, 0);
    return tubes[best];
  }

  /** Turrets, lids and new tracers of one ship. */
  draw(g: Gunner, dt: number, glows: Glows, camera: THREE.Camera): void {
    const near = g.at.length() < NEAR;
    g.guns.forEach((gun, i) => {
      const mount = g.look.guns[i];
      if (!mount || (!near && !gun.firing)) return;
      const f = g.look.gun;
      const way = new THREE.Vector3(gun.way.x, gun.way.y, gun.way.z).normalize();
      // The hull stays behind the turret; straight up it keeps to the nose.
      const back = mount.out.clone().addScaledVector(way, -mount.out.dot(way));
      if (back.lengthSq() < 1e-4) back.copy(NOSE).addScaledVector(way, -way.x);
      back.normalize();
      const basis = new THREE.Matrix4().makeBasis(way, new THREE.Vector3().crossVectors(back, way), back);
      const from = mount.at.clone().addScaledVector(mount.out, GUN_HEIGHT * f).applyQuaternion(g.q);
      if (near) this.heads.put(this.m.compose(from.clone().add(g.at), this.turn.setFromRotationMatrix(basis).premultiply(g.q), this.size.setScalar(f)));
      if (!gun.firing) return;
      way.applyQuaternion(g.q);
      const muzzle = from.addScaledVector(way, GUN_REACH * f);
      if (g.at.length() < 4000) glows.dot(muzzle.clone().add(g.at).addScaledVector(way, 0.5), (1.6 + 1.8 * this.rnd()) * f, GOLD, 9, camera);
      if (dt <= 0) return;
      const key = `${g.id}:${i}`;
      let due = (this.due.get(key) ?? this.rnd()) + RATE * dt;
      for (; due >= 1; due--) {
        const off = this.spread * this.speed;
        const v = way.clone().multiplyScalar(this.speed)
          .add(new THREE.Vector3(this.gauss() * off, this.gauss() * off, this.gauss() * off)).add(g.velocity);
        const age = (due - 1) / RATE;
        this.tracers.push({ at: muzzle.clone().add(g.place).addScaledVector(v, age), v, age, own: g.own });
      }
      this.due.set(key, due);
    });
    if (near) this.drawLids(g, dt);
  }

  private gauss(): number {
    return Math.sqrt(-2 * Math.log(1 - this.rnd())) * Math.cos(2 * Math.PI * this.rnd());
  }

  private drawLids(g: Gunner, dt: number): void {
    const f = g.look.tube;
    g.look.tubes.forEach(({ at, out }, i) => {
      const key = `${g.id}:${i}`;
      const age = this.open.get(key);
      if (age !== undefined) {
        if (age > CLOSE) this.open.delete(key);
        else this.open.set(key, age + dt);
      }
      const up = age === undefined ? 0 : THREE.MathUtils.smoothstep(age, -0.05, OPEN) * (1 - THREE.MathUtils.smoothstep(age, STAY, CLOSE));
      // The hinge runs along the nose, beside the tube.
      const side = out.clone().cross(NOSE);
      const hinge = at.clone().addScaledVector(side, HINGE[0] * f).addScaledVector(out, HINGE[1] * f);
      const lie = new THREE.Matrix4().makeBasis(NOSE, side, out);
      this.turn.setFromRotationMatrix(lie).premultiply(new THREE.Quaternion().setFromAxisAngle(NOSE, -1.95 * up)).premultiply(g.q);
      this.lids.put(this.m.compose(hinge.applyQuaternion(g.q).add(g.at), this.turn, this.size.setScalar(f)));
    });
  }

  /** Draws the tracers and lets them fly on. `here`, `v`: the player's ship. */
  end(here: THREE.Vector3, v: THREE.Vector3, dt: number, streaks: Streaks, camera: THREE.Camera): void {
    this.heads.end();
    this.lids.end();
    let keep = 0;
    const p = new THREE.Vector3();
    const way = new THREE.Vector3();
    for (const t of this.tracers) {
      t.age += dt;
      if (t.age > LIFE) continue;
      t.at.addScaledVector(t.v, dt);
      p.copy(t.at).sub(here);
      way.copy(t.v).sub(v).multiplyScalar(0.016);
      const fade = 1 - (t.age / LIFE) ** 3;
      streaks.line(p, way, 0.08 + p.distanceTo(camera.position) * 0.0021, t.own ? GOLD : RED, 9 * fade);
      this.tracers[keep++] = t;
    }
    this.tracers.length = keep;
  }

  clear(): void {
    this.tracers.length = 0;
    this.open.clear();
  }

  dispose(): void {
    this.heads.dispose();
    this.lids.dispose();
  }
}
