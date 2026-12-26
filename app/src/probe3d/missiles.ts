// Guided missiles (sim::combat): cold gas throws them out of their tube, they turn, and then their
// engine lights. Where they are, where they point and how hard they burn comes from the core; made up
// here are the flame, the gas of the launch and the trail of it that hangs behind.
import * as THREE from "three/webgpu";

import type { CombatBody } from "@/core/combat";

import type { Glows, Streaks } from "./effects";
import { MISSILE_TAIL } from "./models";
import { Plumes } from "./plumes";

/** Missiles with a real flame at once: the nearest ones. */
const FLAMES = 12;
const FLAME_NEAR = 1600;
const TRAIL = 40;
const HOT = new THREE.Color(1, 0.9, 0.74);
const FIRE = new THREE.Color(1, 0.66, 0.36);
const SEEK = new THREE.Color(1, 0.25, 0.12);

export interface Flying {
  body: CombatBody;
  /** From the player's ship, m. */
  at: THREE.Vector3;
  nose: THREE.Vector3;
}

export class MissileLight {
  readonly plumes = new Plumes(Array.from({ length: FLAMES }, () => ({ at: new THREE.Vector3(), blow: new THREE.Vector3(1, 0, 0) })), {
    length: 26, spread: 0.6, focus: 13, throat: 0.16, power: 2.6, speed: 170, glow: "#ffb46a", glowPower: 9, glowReach: 1.5,
  });
  /** Pods and suits come with smaller flames, from nearer behind their middle. */
  private size({ id, pod, suit }: CombatBody): [tail: number, flame: number, way: 1 | -1] {
    if (!pod && !suit) return [MISSILE_TAIL, 1, 1];
    const way = this.pace.get(id)?.brakes ? -1 : 1;
    return pod ? [1.9 * way, 0.6, way] : [0.4 * way, 0.2, way];
  }

  private feel(all: readonly Flying[]): void {
    for (const { body: { id, pod, suit, velocity: v }, nose } of all) {
      if (!pod && !suit) continue;
      const speed = v.x * nose.x + v.y * nose.y + v.z * nose.z;
      const was = this.pace.get(id);
      // Between two pictures of the fight nothing changes.
      if (!was || speed !== was.speed) this.pace.set(id, { speed, brakes: was !== undefined && speed < was.speed });
    }
  }

  private readonly slots: (number | undefined)[] = Array.from({ length: FLAMES });
  private readonly trails = new Map<number, THREE.Vector3[]>();
  /** Speed along the nose of pods and suits, and whether they brake: then the jets at their bow burn. */
  private readonly pace = new Map<number, { speed: number; brakes: boolean }>();
  private clock = 0;

  /** `here`: the player's ship in the frame of the fight. `dt` is 0 while nothing moves. */
  draw(all: readonly Flying[], here: THREE.Vector3, dt: number, glows: Glows, streaks: Streaks, camera: THREE.Camera): void {
    this.clock += dt;
    this.feel(all);
    const mark = this.clock > 0.05;
    if (mark) this.clock %= 0.05;
    const near = all.filter((m) => m.at.length() < FLAME_NEAR).sort((a, b) => a.at.lengthSq() - b.at.lengthSq()).slice(0, FLAMES);
    this.slots.forEach((id, i) => {
      if (id !== undefined && !near.some((m) => m.body.id === id)) this.slots[i] = undefined;
    });
    const push = new Array<number>(FLAMES).fill(0);
    for (const m of near) {
      let slot = this.slots.indexOf(m.body.id);
      if (slot < 0) {
        slot = this.slots.indexOf(undefined);
        this.slots[slot] = m.body.id;
        this.plumes.shut(slot);
      }
      const [back, big, way] = this.size(m.body);
      this.plumes.move(slot, m.at.clone().addScaledVector(m.nose, -back), m.nose.clone().multiplyScalar(-way));
      push[slot] = m.body.push * big;
    }
    this.plumes.update((i) => (push[i] > 0.02 ? 0.35 + 0.65 * push[i] : 0), dt);

    for (const { body, at, nose } of all) {
      const d = at.length();
      const [back, big, way] = this.size(body);
      const tail = at.clone().addScaledVector(nose, -back - 0.6 * big * way);
      if (body.push > 0.02) {
        // The throat; from afar never smaller than a bright star.
        glows.dot(tail, Math.max(3.2 * big, d * 0.0075) * (0.7 + 0.3 * body.push), HOT, 13, camera);
        glows.dot(tail, Math.max(9 * big, d * 0.017) * (0.6 + 0.4 * body.push), FIRE, 2.6, camera);
      } else if (body.flag) glows.dot(at, Math.max(1.6, d * 0.005), SEEK, 3, camera);
      let trail = this.trails.get(body.id);
      if (!trail) this.trails.set(body.id, trail = []);
      if (!mark) continue;
      if (body.push > 0.02) {
        trail.push(tail.clone().add(here));
        if (trail.length > TRAIL) trail.shift();
      } else trail.shift();
    }
    const alive = new Set(all.map((m) => m.body.id));
    for (const id of this.pace.keys()) if (!alive.has(id)) this.pace.delete(id);
    for (const [id, trail] of this.trails) {
      if (!alive.has(id) && mark) trail.splice(0, 2);
      if (!alive.has(id) && trail.length === 0) this.trails.delete(id);
      for (let i = 1; i < trail.length; i++) {
        const a = trail[i - 1].clone().sub(here);
        const age = i / TRAIL;
        streaks.line(a, trail[i].clone().sub(here).sub(a), 0.35 + 2.2 * (1 - age) + a.length() * 0.001, FIRE, 0.5 * age * age);
      }
    }
  }

  clear(): void {
    this.trails.clear();
    this.pace.clear();
  }
}
