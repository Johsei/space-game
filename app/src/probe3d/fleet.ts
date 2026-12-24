// The other ships in the picture (AP-27): hull, flames, lamps. Where they are and what they do
// comes from the core; this only draws it. Every ship has a light that shows from afar, but only
// the nearest have real gas: it is costly, and beyond a kilometre nobody can tell.
import * as THREE from "three/webgpu";

import { type SortieShip, SortiePhase } from "@/core/sortie";
import type { Vector } from "@/core/pilot";

import type { Glows } from "./effects";
import { buildShip, type Materials, SHIP_NOZZLE_Y } from "./models";
import { Plumes } from "./plumes";
import { Puffs } from "./puffs";
import { MODEL_TURN } from "./stage";
import { leakPlumes, Wounds } from "./wounds";

/** Ships with real gas at once, and how near they have to be, m. */
const WITH_GAS = 3;
const GAS_NEAR = 1400;
export const FOE = new THREE.Color(1, 0.36, 0.22);
export const FRIEND = new THREE.Color(0.4, 1, 0.72);
const ENGINE = new THREE.Color(0.6, 0.78, 1);

const vec = (v: Vector) => new THREE.Vector3(v.x, v.y, v.z);

/** The flames of one ship. */
class Flames {
  readonly group = new THREE.Group();
  readonly main = new Plumes([{ at: new THREE.Vector3(0, SHIP_NOZZLE_Y + 1, 0), blow: new THREE.Vector3(0, -1, 0) }], {
    length: 90, spread: 0.42, focus: 34, throat: 1.2, power: 11, speed: 260, glow: "#6f9cff", glowPower: 7, glowReach: 5,
  });
  readonly puffs = new Puffs();
  readonly leaks = leakPlumes();
  /** Number of the ship that has them. */
  of?: number;

  constructor() {
    this.group.add(this.main.mesh, this.puffs.plumes.mesh, this.leaks.mesh);
  }
}

interface Hull {
  group: THREE.Group;
  wounds: Wounds;
  turn: THREE.Quaternion;
}

export class Fleet {
  private readonly hull: THREE.Group;
  private readonly ships = new Map<number, Hull>();
  private readonly flames = Array.from({ length: WITH_GAS }, () => new Flames());

  constructor(private readonly scene: THREE.Scene, materials: Materials, private readonly holes: THREE.Group) {
    this.hull = buildShip(materials, "");
    for (const f of this.flames) scene.add(f.group);
  }

  /** Gas that the Sun lights up. */
  get gases(): Plumes[] {
    return this.flames.flatMap((f) => [f.main, f.puffs.plumes, f.leaks]);
  }

  /** Something hit ship `id` at this place, seen from its middle. */
  hit(id: number, at: THREE.Vector3): void {
    const h = this.ships.get(id);
    h?.wounds.hit(at, h.turn);
  }

  /** `rel`: where something is from the own ship. `place` puts a thing there, however far. */
  draw(all: readonly SortieShip[], rel: (p: Vector) => THREE.Vector3, place: (g: THREE.Object3D, p: THREE.Vector3) => void,
    glows: Glows, camera: THREE.Camera, time: number, dt: number): void {
    const alive = all.filter((s) => s.phase === SortiePhase.Free || s.phase === SortiePhase.Docked);
    const near = alive.map((s) => ({ s, p: rel(s.position) })).sort((a, b) => a.p.length() - b.p.length());
    const gone = new Set(this.ships.keys());
    for (const { s, p } of near) {
      gone.delete(s.id);
      let h = this.ships.get(s.id);
      const fresh = h !== undefined;
      if (!h) {
        h = { group: this.hull.clone(), wounds: new Wounds(this.holes), turn: new THREE.Quaternion() };
        h.group.add(h.wounds.group);
        this.ships.set(s.id, h);
        this.scene.add(h.group);
      }
      const g = h.group;
      place(g, p);
      const q = new THREE.Quaternion(s.attitude.x, s.attitude.y, s.attitude.z, s.attitude.w);
      g.quaternion.copy(q).multiply(MODEL_TURN);
      h.turn.copy(q);
      h.wounds.fit(s.hull, dt, fresh);
      if (p.length() < GAS_NEAR) h.wounds.glow(p, g.quaternion, glows, camera, time);
      const d = p.length();
      const color = s.friend ? FRIEND : FOE;
      const up = new THREE.Vector3(0, 7, 0).applyQuaternion(q);
      // Lamps above and below in the colour of its side, flashing by turns.
      const flash = (time * 1.1 + s.id * 0.37) % 1;
      for (const [side, on] of [[1, flash < 0.12], [-1, flash > 0.5 && flash < 0.62]] as const) {
        if (on) glows.dot(p.clone().addScaledVector(up, side), Math.max(4, d * 0.007), color, 7, camera);
      }
      const push = s.engineMPerS2 / 50;
      const tail = p.clone().add(new THREE.Vector3(SHIP_NOZZLE_Y - 2, 0, 0).applyQuaternion(q));
      if (push > 0.02) {
        glows.dot(tail, Math.max(16, d * 0.013) * (0.6 + 0.6 * push), ENGINE, 6, camera);
        glows.dot(tail, Math.max(6, d * 0.005), ENGINE, 14, camera);
      } else if (d > 900) glows.dot(p, d * 0.0035, color, 2.5, camera);
    }
    for (const id of gone) {
      this.scene.remove(this.ships.get(id)!.group);
      this.ships.delete(id);
    }
    this.blow(near.filter((x) => x.p.length() < GAS_NEAR).slice(0, WITH_GAS).map((x) => x.s), dt);
  }

  private blow(ships: readonly SortieShip[], dt: number): void {
    for (const f of this.flames) if (!ships.some((s) => s.id === f.of)) f.of = undefined;
    for (const s of ships) {
      if (this.flames.some((f) => f.of === s.id)) continue;
      const free = this.flames.find((f) => f.of === undefined);
      if (free) free.of = s.id;
    }
    for (const f of this.flames) {
      const s = ships.find((x) => x.id === f.of);
      f.group.visible = s !== undefined;
      if (!s) continue;
      const { group: g, wounds } = this.ships.get(s.id)!;
      f.group.position.copy(g.position);
      f.group.quaternion.copy(g.quaternion);
      f.leaks.update((i) => wounds.leak(i), dt);
      const push = s.engineMPerS2 / 50;
      f.main.update(() => (push > 0.01 ? push : 0), dt);
      const side = vec(s.thrust);
      f.puffs.update(new THREE.Vector3(side.x - s.engineMPerS2, side.y, side.z).divideScalar(25), vec(s.rate), true, dt);
    }
  }
}
