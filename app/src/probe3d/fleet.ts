// The other ships in the picture (AP-27, AP-32): hull, flames, lamps. Where they are and what
// they do comes from the core; this only draws it. Every ship has a light that shows from afar,
// but only the nearest have real gas: it is costly, and beyond a kilometre nobody can tell.
import * as THREE from "three/webgpu";

import { type ParkedShip, type ShipModel, type SortieShip, SortiePhase } from "@/core/sortie";
import type { ScarView, WearView } from "@/core/combat";
import type { Quaternion, Vector } from "@/core/pilot";

import type { Glows } from "./effects";
import type { Afar } from "./far";
import { forget } from "./kit";
import { Plumes } from "./plumes";
import { Puffs } from "./puffs";
import type { Quality } from "./quality";
import { leakPlumes, NO_LEAKS, type ScarKit, Scars, shipOf } from "./scars";
import { FLAME, lookOf, MOST_ENGINES, type ShipLook, type Shipyard } from "./ships";
import { MODEL_TURN } from "./stage";

/** Ships with real gas at once, and how near they have to be, m. */
const WITH_GAS = 3;
const GAS_NEAR = 1400;
/** Beyond this, m, small parts of a hull are smaller than a pixel. */
const DETAIL_NEAR = 700;
export const FOE = new THREE.Color(1, 0.36, 0.22);
export const FRIEND = new THREE.Color(0.4, 1, 0.72);
const ENGINE = new THREE.Color(0.6, 0.78, 1);

const vec = (v: Vector) => new THREE.Vector3(v.x, v.y, v.z);
const turnOf = (a: Quaternion) => new THREE.Quaternion(a.x, a.y, a.z, a.w);

/** The flames of one ship. */
class Flames {
  readonly group = new THREE.Group();
  readonly main = new Plumes([], FLAME, MOST_ENGINES);
  readonly puffs: Puffs;
  readonly leaks: Plumes;
  /** Number of the ship that has them. */
  of?: number;

  constructor(private look: ShipLook) {
    this.puffs = new Puffs(look);
    this.leaks = leakPlumes(look);
    this.main.place(look.engines, look.flame);
    this.group.add(this.main.mesh, this.puffs.plumes.mesh, this.leaks.mesh);
  }

  give(id: number, look: ShipLook): void {
    this.of = id;
    if (look === this.look) return;
    this.look = look;
    this.main.place(look.engines, look.flame);
    this.puffs.dress(look);
    this.leaks.place(NO_LEAKS, look.hole);
  }
}

interface Hull {
  group: THREE.Group;
  look: ShipLook;
  scars: Scars;
}

export type Place = (g: THREE.Object3D, p: THREE.Vector3) => void;

export class Fleet {
  private readonly ships = new Map<number, Hull>();
  private readonly parked = new Map<ShipModel, THREE.Group>();
  private readonly flames: Flames[];
  /** One of each class that may come. Nobody sees them, but as long as they are there nothing has to be made for the next. */
  private readonly patterns = new Map<ShipModel, THREE.Group>();

  constructor(private readonly scene: THREE.Scene, private readonly yard: Shipyard, private readonly afar: Afar, private readonly scarring: ScarKit, look: ShipLook, private readonly quality: Quality) {
    this.flames = Array.from({ length: WITH_GAS }, () => new Flames(look));
    for (const f of this.flames) scene.add(f.group);
  }

  /** Gas that the Sun lights up. */
  get gases(): Plumes[] {
    return this.flames.flatMap((f) => [f.main, f.puffs.plumes, f.leaks]);
  }

  /** Flames and leaks for ships close by, unseen until then. */
  get gas(): THREE.Object3D[] {
    return this.flames.map((f) => f.group);
  }

  /** Builds a ship of this class, better before the first one comes. Answers what is new, to be drawn once. */
  prepare(look: ShipLook): THREE.Object3D[] {
    if (this.patterns.has(look.model)) return [];
    const g = this.yard.hull(look);
    this.afar.prepare(g);
    this.patterns.set(look.model, g);
    const all = [g, ...this.scarring.prepare(shipOf(look, g))];
    for (const o of all) o.visible = false;
    this.scene.add(...all);
    return all;
  }

  private hull(id: number, look: ShipLook): Hull {
    const group = this.patterns.get(look.model)?.clone() ?? this.yard.hull(look);
    group.visible = true;
    const h: Hull = { group, look, scars: new Scars(this.scarring, shipOf(look, group)) };
    h.group.add(h.scars.group);
    this.ships.set(id, h);
    this.scene.add(h.group);
    return h;
  }

  private drop(id: number): void {
    const h = this.ships.get(id);
    h?.scars.dispose();
    if (h) forget(h.group);
    this.ships.delete(id);
  }

  /** The player's other ships in their berths. */
  berths(all: readonly ParkedShip[], place: Place): void {
    for (const [model, g] of this.parked) g.visible = all.some((s) => s.model === model);
    for (const s of all) {
      let g = this.parked.get(s.model);
      if (!g) {
        this.parked.set(s.model, g = this.yard.hull(lookOf(s.model)));
        this.scene.add(g);
        if (!this.quality.parkedShadows) g.traverse((x) => (x.castShadow = false));
      }
      const p = vec(s.position);
      place(g, p);
      g.quaternion.copy(turnOf(s.attitude)).multiply(MODEL_TURN);
      this.afar.show(g, DETAIL_NEAR * this.quality.detail);
    }
  }

  /** `worn`: whose scars have changed, and `read` tells them. `rel`: where something is from the own ship. `place` puts a thing there, however far. */
  draw(all: readonly SortieShip[], { worn, read }: { worn: readonly WearView[]; read: (id: number) => readonly ScarView[] }, rel: (p: Vector) => THREE.Vector3, place: Place,
    glows: Glows, camera: THREE.Camera, time: number, dt: number): void {
    const alive = all.filter((s) => s.phase === SortiePhase.Free || s.phase === SortiePhase.Docked);
    const near = alive.map((s) => ({ s, p: rel(s.position) })).sort((a, b) => a.p.length() - b.p.length());
    const gone = new Set(this.ships.keys());
    for (const { s, p } of near) {
      gone.delete(s.id);
      const look = lookOf(s.model);
      if (this.ships.get(s.id)?.look !== look) this.drop(s.id);
      const h = this.ships.get(s.id) ?? this.hull(s.id, look);
      const g = h.group;
      const d = p.length();
      place(g, p);
      this.afar.show(g, DETAIL_NEAR * this.quality.detail);
      const q = turnOf(s.attitude);
      g.quaternion.copy(q).multiply(MODEL_TURN);
      h.scars.fit(worn.find((w) => w.id === s.id)?.version ?? 0, () => read(s.id));
      if (d < GAS_NEAR) h.scars.glow(p, g.quaternion, glows, camera, time);
      const color = s.friend ? FRIEND : FOE;
      const up = new THREE.Vector3(0, 7 * look.blast, 0).applyQuaternion(q);
      // Lamps above and below in the colour of its side, flashing by turns.
      const flash = (time * 1.1 + s.id * 0.37) % 1;
      for (const [side, on] of [[1, flash < 0.12], [-1, flash > 0.5 && flash < 0.62]] as const) {
        if (on) glows.lamp(p.clone().addScaledVector(up, side), Math.max(4, d * 0.007), color, 7, camera);
      }
      const push = s.engineMPerS2 / look.enginePush;
      if (push > 0.02) {
        for (const e of look.engines.filter((_, i) => !((s.damage.engines >> i) & 1))) {
          const tail = p.clone().add(e.at.clone().setY(e.at.y - 3).applyQuaternion(g.quaternion));
          glows.dot(tail, Math.max(16 * look.flame, d * 0.013) * (0.6 + 0.6 * push), ENGINE, 6 / look.engines.length ** 0.5, camera);
          glows.dot(tail, Math.max(6 * look.flame, d * 0.005), ENGINE, 14 / look.engines.length ** 0.5, camera);
        }
      } else if (d > 900) glows.dot(p, d * 0.0035, color, 2.5, camera);
    }
    for (const id of gone) this.drop(id);
    this.blow(near.filter((x) => x.p.length() < GAS_NEAR).slice(0, WITH_GAS).map((x) => x.s), dt);
  }

  private blow(ships: readonly SortieShip[], dt: number): void {
    for (const f of this.flames) if (!ships.some((s) => s.id === f.of)) f.of = undefined;
    for (const s of ships) {
      if (this.flames.some((f) => f.of === s.id)) continue;
      this.flames.find((f) => f.of === undefined)?.give(s.id, lookOf(s.model));
    }
    for (const f of this.flames) {
      const s = ships.find((x) => x.id === f.of);
      f.group.visible = s !== undefined;
      if (!s) continue;
      const look = lookOf(s.model);
      f.give(s.id, look);
      const { group: g, scars } = this.ships.get(s.id)!;
      f.group.position.copy(g.position);
      f.group.quaternion.copy(g.quaternion);
      scars.blow(f.leaks, look, s.damage, false, dt);
      const push = s.engineMPerS2 / look.enginePush;
      f.main.update((i) => (push > 0.01 && !((s.damage.engines >> i) & 1) ? push : 0), dt);
      const side = vec(s.thrust);
      f.puffs.update(new THREE.Vector3(side.x - s.engineMPerS2, side.y, side.z), vec(s.rate), true, dt, s.damage.jets);
    }
  }
}
