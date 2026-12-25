// What is left of a lost ship: its parts drift apart, tumbling and burning out, with splinters
// between them. Only for the eye: the core knows no wrecks, nobody can run into them. In the frame
// of the fight, which falls around the Earth with the ships, they fly straight on; the tides are
// left out.
import * as THREE from "three/webgpu";

import type { ShipModel } from "@/core/sortie";

import type { Glows } from "./effects";
import type { Materials } from "./models";
import type { ShipLook, Shipyard } from "./ships";
import { MODEL_TURN } from "./stage";
import { random } from "./textures";

const EMBER = new THREE.Color(1, 0.4, 0.13);
/** How long the parts stay, s, and how far away they are left behind, m. */
const STAY = 90;
const LEFT = 6000;
const X = new THREE.Vector3(1, 0, 0);

interface Part {
  mesh: THREE.Object3D;
  /** Middle of the part in the model, m. */
  middle: THREE.Vector3;
  at: THREE.Vector3;
  v: THREE.Vector3;
  turn: THREE.Quaternion;
  axis: THREE.Vector3;
  spin: number;
}

interface Wreck {
  look: ShipLook;
  parts: Part[];
  age: number;
  /** When and at which part something else blows up. */
  pops: { at: number; part: number }[];
}

interface Chip {
  at: THREE.Vector3;
  v: THREE.Vector3;
  turn: THREE.Quaternion;
  axis: THREE.Vector3;
  spin: number;
  size: THREE.Vector3;
  left: number;
}

const CHIPS = 220;

export class Wrecks {
  readonly group = new THREE.Group();
  private readonly free = new Map<ShipModel, Wreck[]>();
  private readonly busy: Wreck[] = [];
  private readonly rnd = random(90210);
  private readonly chips: Chip[] = [];
  /** Splinters. */
  readonly metal: THREE.InstancedMesh;
  private shown = 0;

  /** `count`: how many ships of a class can lie in pieces at once. */
  constructor(materials: Materials, private readonly yard: Shipyard, private readonly count: number) {
    // A torn plate
    const plate = new THREE.TetrahedronGeometry(1).scale(1, 0.25, 0.7);
    this.metal = new THREE.InstancedMesh(plate, materials.steel, CHIPS);
    this.metal.frustumCulled = false;
    this.metal.count = 0;
    this.group.add(this.metal);
  }

  /** Builds the pieces of this class, better before the first one is lost. Answers those that are new. */
  prepare(look: ShipLook): THREE.Object3D[] {
    if (this.free.has(look.model)) return [];
    const model = this.yard.wreck(look);
    const all = Array.from({ length: this.count }, () => ({
      look, age: 0, pops: [],
      parts: model.map(({ group, middle }) => {
        const mesh = group.clone();
        mesh.visible = false;
        this.group.add(mesh);
        return {
          mesh, middle, at: new THREE.Vector3(), v: new THREE.Vector3(), turn: new THREE.Quaternion(), axis: new THREE.Vector3(), spin: 0,
        };
      }),
    }));
    this.free.set(look.model, all);
    return all.flatMap((w) => w.parts.map((p) => p.mesh));
  }

  private any(): THREE.Vector3 {
    return new THREE.Vector3(this.rnd() - 0.5, this.rnd() - 0.5, this.rnd() - 0.5).normalize();
  }

  /** Splinters that fly off at `at`. */
  shed(at: THREE.Vector3, v: THREE.Vector3, count: number, speed: number, size: number): void {
    for (let i = 0; i < count; i++) {
      if (this.chips.length >= CHIPS) this.chips.shift();
      const s = size * (0.3 + 0.9 * this.rnd() ** 2);
      this.chips.push({
        at: at.clone().addScaledVector(this.any(), 2 * size), v: this.any().multiplyScalar(speed * (0.15 + 0.85 * this.rnd())).add(v),
        turn: new THREE.Quaternion().setFromAxisAngle(this.any(), this.rnd() * 6), axis: this.any(), spin: 1 + 7 * this.rnd(),
        size: new THREE.Vector3(s, s * (0.4 + this.rnd()), s), left: 8 + 14 * this.rnd(),
      });
    }
  }

  /** The ship at `at` (fight's frame) falls apart. */
  begin(look: ShipLook, at: THREE.Vector3, v: THREE.Vector3, q: THREE.Quaternion, rate: THREE.Vector3): void {
    this.prepare(look);
    const free = this.free.get(look.model)!;
    if (free.length === 0) this.put(this.busy.find((b) => b.look === look)!);
    const w = free.pop()!;
    this.busy.push(w);
    w.age = 0;
    const turn = q.clone().multiply(MODEL_TURN);
    const swing = rate.clone().applyQuaternion(q);
    for (const p of w.parts) {
      const arm = p.middle.clone().applyQuaternion(turn);
      p.at.copy(at).add(arm);
      p.turn.copy(turn);
      p.v.copy(v).add(swing.clone().cross(arm)).addScaledVector(arm, 0.22 + 0.2 * this.rnd()).addScaledVector(this.any(), 3 + 5 * this.rnd());
      p.axis.copy(this.any());
      p.spin = 0.15 + 0.75 * this.rnd();
      p.mesh.visible = true;
    }
    w.pops = [0.35, 0.8, 1.5].map((t) => ({ at: t + 0.25 * this.rnd(), part: Math.floor(this.rnd() * w.parts.length) }));
    this.shed(at, v, 70, 42 * Math.sqrt(look.blast), 1.5 * look.hole);
  }

  /** `pop`: something blows up there. `place` puts a thing into the picture, however far. */
  update(here: THREE.Vector3, dt: number, time: number, glows: Glows, camera: THREE.Camera,
    place: (g: THREE.Object3D, p: THREE.Vector3) => void, pop: (at: THREE.Vector3, v: THREE.Vector3) => void): void {
    for (const w of [...this.busy]) {
      w.age += dt;
      const lead = w.parts[0];
      if (w.age > STAY || lead.at.distanceTo(here) > LEFT) {
        this.put(w);
        continue;
      }
      while (w.pops.length > 0 && w.age >= w.pops[0].at) {
        const p = w.parts[w.pops.shift()!.part];
        pop(p.at, p.v);
        this.shed(p.at, p.v, 12, 30, 1.1);
        p.spin += 0.5;
      }
      const heat = Math.exp(-w.age / 9);
      w.parts.forEach((p, i) => {
        p.at.addScaledVector(p.v, dt);
        p.turn.premultiply(new THREE.Quaternion().setFromAxisAngle(p.axis, p.spin * dt));
        const at = p.at.clone().sub(here);
        place(p.mesh, at);
        p.mesh.quaternion.copy(p.turn);
        if (heat < 0.03) return;
        const beat = 0.8 + 0.2 * Math.sin(time * 11 + i * 1.7) * Math.sin(time * 27 + i);
        const torn = X.clone().applyQuaternion(p.turn).multiplyScalar(1.6);
        glows.dot(at.clone().add(torn), 6 * w.look.hole, EMBER, 2.2 * heat * beat, camera);
        glows.dot(at.sub(torn), 3.5 * w.look.hole, EMBER, 3 * heat * beat, camera);
      });
    }
    this.drawChips(here, dt);
  }

  private drawChips(here: THREE.Vector3, dt: number): void {
    const m = new THREE.Matrix4();
    let n = 0;
    for (const c of this.chips) {
      c.left -= dt;
      if (c.left <= 0) continue;
      c.at.addScaledVector(c.v, dt);
      c.turn.premultiply(new THREE.Quaternion().setFromAxisAngle(c.axis, c.spin * dt));
      this.metal.setMatrixAt(n, m.compose(c.at.clone().sub(here), c.turn, c.size.clone().multiplyScalar(Math.min(1, c.left / 2))));
      this.chips[n++] = c;
    }
    this.chips.length = n;
    this.metal.count = n;
    if (n > 0 || this.shown > 0) this.metal.instanceMatrix.needsUpdate = true;
    this.shown = n;
  }

  private put(w: Wreck): void {
    for (const p of w.parts) p.mesh.visible = false;
    this.busy.splice(this.busy.indexOf(w), 1);
    this.free.get(w.look.model)!.push(w);
  }

  clear(): void {
    for (const w of [...this.busy]) this.put(w);
    this.chips.length = 0;
  }

  dispose(): void {
    this.metal.dispose();
    this.metal.geometry.dispose();
  }
}
