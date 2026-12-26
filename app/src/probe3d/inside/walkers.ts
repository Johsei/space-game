// People who stand and walk about (AP-41): everybody one meets on board, and the player's own body as they see
// it when they look down. Where somebody is comes from the core; this only moves their limbs.
import * as THREE from "three/webgpu";

import { type HandAt, type People, type Person, type PersonKey } from "../people/person";
import { held, type Vec } from "../people/rig";
import type { QualityKey } from "../quality";
import type { Lit } from "./light";

/** Somebody as the picture needs them: all in the axes of the scene. */
export interface Someone {
  key: string;
  figure: PersonKey;
  cloth: string;
  mark: string;
  at: THREE.Vector3;
  /** Turn about y: 0 looks along -z, positive to the left. */
  yaw: number;
  /** m/s over the floor. */
  speed: number;
  seat?: Seat;
  /** Of the room they are in. */
  lit: Lit;
}

/** The player's place on a bridge, in its room: floor under the seat, wrists of a woman and of a man. */
export interface Seat {
  at: Vec;
  /** They stand there. */
  stands?: boolean;
  /** Left hand; the right one mirrors it. From the feet: aside, up, ahead. */
  hand: Vec;
  /** Way of the fingers and of the palm of the left hand. */
  fingers: Vec;
  palm: Vec;
  grip: number;
  lean: number;
  /** Moves the body so that its eyes are where the player's are: up, back. */
  up: number;
  back: number;
}

/** From this pace on somebody walks, and runs, m/s. */
const WALK = 0.25;
const RUN = 2.7;

/** How many people are drawn at most, and how near one has to be to look fine, m. */
export const CROWD: Record<QualityKey, number> = { low: 5, medium: 8, high: 12, ultra: 16 };

function hand(s: Seat, left: boolean): HandAt {
  const m = (v: Vec): Vec => (left ? v : [-v[0], v[1], v[2]]);
  return { at: m(s.hand), share: 1, hold: held(m(s.fingers), m(s.palm)), fingers: [0.5 * s.grip, s.grip, s.grip, s.grip, s.grip] };
}

/** Moves limbs as fits the pace. */
function animate(person: Person, dt: number, who: Pick<Someone, "speed" | "seat">, look?: { at: Vec; share: number }): void {
  const { speed, seat } = who;
  const goal = seat && !seat.stands ? "rest" : speed > RUN ? "run" : speed > WALK ? "walk" : "stand";
  if (person.doing !== goal) person.play(goal, goal === "stand" ? 3 * Math.random() : 0, 0.3);
  const pace = person.pace(goal);
  person.update(dt * (pace ? THREE.MathUtils.clamp(speed / pace, 0.5, 2.2) : 1),
    seat ? { left: hand(seat, true), right: hand(seat, false), lean: [seat.lean, 0], look } : { look });
}

interface Shown {
  person?: Person;
  at: THREE.Vector3;
  yaw: number;
  speed: number;
}

/** Everybody else. */
export class Walkers {
  readonly group = new THREE.Group();
  private readonly all = new Map<string, Shown>();
  private gone = false;

  constructor(private readonly people: People, private readonly quality: QualityKey) {}

  /** Those to be seen now, nearest first; `eye` is where the player looks from. */
  update(dt: number, list: readonly Someone[], eye: THREE.Vector3, view: THREE.Frustum): void {
    const near = list.slice(0, CROWD[this.quality]);
    const keys = new Set(near.map((p) => p.key));
    for (const [key, s] of this.all) if (!keys.has(key) && s.person) s.person.group.visible = false;
    const ball = new THREE.Sphere(new THREE.Vector3(), 1.1);
    for (const p of near) {
      let s = this.all.get(p.key);
      if (!s) {
        const made: Shown = { at: p.at.clone(), yaw: p.yaw, speed: p.speed };
        s = made;
        this.all.set(p.key, made);
        this.people.person(p.figure, { cloth: p.cloth, mark: p.mark }, { fine: this.quality === "ultra", texels: this.quality === "low" ? 256 : 512 }).then((person) => {
          if (this.gone) return;
          made.person = person;
          person.play("stand", 0, 0);
          this.group.add(person.group);
        }, (e: unknown) => console.warn("people:", e));
      }
      // Softly to where they are; at once when they come out of a door far away.
      if (s.at.distanceTo(p.at) > 2) s.at.copy(p.at);
      else s.at.lerp(p.at, 1 - Math.exp(-dt * 14));
      const turn = Math.atan2(Math.sin(p.yaw - s.yaw), Math.cos(p.yaw - s.yaw));
      s.yaw += turn * (1 - Math.exp(-dt * 9));
      s.speed += (p.speed - s.speed) * (1 - Math.exp(-dt * 8));
      const { person } = s;
      if (!person) continue;
      const { group } = person;
      group.visible = true;
      group.userData.lit = p.lit;
      group.position.copy(s.at);
      if (p.seat) group.position.y += p.seat.up;
      group.rotation.y = s.yaw + Math.PI;
      group.updateMatrixWorld();
      ball.center.copy(s.at).y += 0.9;
      if (!view.intersectsSphere(ball)) continue;
      // Whoever stands close to them is looked at.
      const way = group.worldToLocal(eye.clone());
      const seen = s.speed < WALK && way.length() < 3.5 && way.z > 0.4;
      animate(person, dt, { speed: s.speed, seat: p.seat }, seen ? { at: way.toArray(), share: 0.8 } : undefined);
    }
  }

  dispose(): void {
    this.gone = true;
    for (const s of this.all.values()) s.person?.dispose();
  }
}

/** How wide around the neck, and how far below it, the own body is left out, m. */
const COLLAR = [0.15, 0.02] as const;

/** The body without its collar, which would stand right before the eyes; `more` for a suit with its ring, m. */
function open(person: Person, body: THREE.BufferGeometry, more = 0): THREE.BufferGeometry {
  person.rig.solve();
  const [x, y, z] = person.rig.joint("Neck");
  const at = body.getAttribute("position");
  const out = (v: number) => Math.hypot(at.getX(v) - x, at.getZ(v) - z) < COLLAR[0] + more && at.getY(v) > y - COLLAR[1] - more;
  const all = body.index!.array;
  const kept: number[] = [];
  for (let i = 0; i < all.length; i += 3) if (![0, 1, 2].some((k) => out(all[i + k]))) kept.push(all[i], all[i + 1], all[i + 2]);
  const g = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(body.attributes)) g.setAttribute(name, a);
  g.setIndex(kept);
  g.boundingSphere = body.boundingSphere;
  return g;
}

/** The player's own body: all of it but the head, which would be in the way of the eyes. */
export class OwnBody {
  readonly group = new THREE.Group();
  private person?: Person;
  private wears = "";
  private cut?: THREE.BufferGeometry;
  private cutSuit?: THREE.BufferGeometry;
  /** What one sees of the shirt under the open collar. */
  private readonly shirt = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 8), new THREE.MeshStandardMaterial({ color: "#14181f", roughness: 1 }));
  private gone = false;
  private speed = 0;

  constructor(private readonly people: People, private readonly quality: QualityKey, private readonly ready: () => void) {}

  dress(figure: PersonKey, cloth: string, mark: string): void {
    const key = `${figure} ${cloth}`;
    if (key === this.wears) return;
    this.wears = key;
    this.people.person(figure, { cloth, mark }, { fine: this.quality !== "low", texels: 256 }).then((person) => {
      if (this.gone || this.wears !== key) return;
      this.person?.dispose();
      this.person = person;
      const skin = person.group.children[0] as THREE.SkinnedMesh;
      this.cut?.dispose();
      this.cut = skin.geometry = open(person, skin.geometry);
      this.shirt.scale.set(0.1, 0.02, 0.07);
      person.group.add(this.shirt);
      person.play("stand", 0, 0);
      person.group.children.forEach((o, i) => (o.visible = i === 0 || o === this.shirt));
      // Always right before the eyes: no need to ask whether it is in the picture.
      person.group.children[0].frustumCulled = false;
      this.group.add(person.group);
      this.ready();
      return this.people.equip(person, this.quality !== "low").then(() => {
        if (this.gone || this.person !== person) return;
        const suit = person.group.children.find((o) => o instanceof THREE.SkinnedMesh && o.geometry.hasAttribute("make")) as THREE.SkinnedMesh | undefined;
        if (!suit) return;
        this.cutSuit?.dispose();
        this.cutSuit = suit.geometry = open(person, suit.geometry, 0.05);
        suit.frustumCulled = false;
      });
    }).catch((e: unknown) => console.warn("own body:", e));
  }

  /** `at`: the feet, in the axes of the scene. */
  update(dt: number, at: THREE.Vector3, yaw: number, speed: number, seat?: Seat, looks = 0, dressed = 0): void {
    const { person } = this;
    if (!person) return;
    // Whoever looks over their shoulder would look into their own collar.
    person.group.visible = Math.abs(Math.atan2(Math.sin(looks), Math.cos(looks))) < 1.5;
    this.speed += (speed - this.speed) * (1 - Math.exp(-dt * 10));
    const back = seat ? seat.back : 0.19;
    person.group.position.set(at.x + back * Math.sin(yaw), at.y + (seat?.up ?? 0), at.z + back * Math.cos(yaw));
    person.group.rotation.y = yaw + Math.PI;
    animate(person, dt, { speed: this.speed, seat });
    // The helmet would only be a rim around the picture.
    person.wear(Math.min(1, dressed));
    const [x, y, z] = person.rig.joint("Neck");
    this.shirt.position.set(x, y - 0.13, z);
  }

  dispose(): void {
    this.gone = true;
    this.person?.dispose();
    this.cut?.dispose();
    this.cutSuit?.dispose();
    this.shirt.geometry.dispose();
    this.shirt.material.dispose();
  }
}
