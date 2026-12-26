// The crew at its posts (AP-34): who sits where, and what they do from moment to moment. They work at
// their keys, read their displays, look around, think; in a fight they keep to their work. Only for
// the eye: nothing here changes the ship.
import * as THREE from "three/webgpu";

import type { V3 } from "../kit";
import { type Doing, type MoveKey, type People, type Person, type PersonKey } from "../people/person";
import { KEYS, LAP, UPRIGHT } from "../people/places";
import { held, type Vec } from "../people/rig";
import type { QualityKey } from "../quality";
import { random } from "../textures";

/** What somebody is there for; shows in the colour of the shoulders. */
export type Duty = "helm" | "sensors" | "weapons" | "systems" | "comms";
const MARK: Record<Duty, string> = { helm: "#b9741f", sensors: "#2f7f9e", weapons: "#8f2a25", systems: "#3b7d55", comms: "#7d8590" };

/** A place to work. `at` is on the floor under the seat, which looks along -z turned by `yaw`. */
export interface Post {
  person: PersonKey;
  duty: Duty;
  at: V3;
  yaw: number;
  /** The displays of the desk, in the axes of the room. */
  displays: V3[];
}

/** What goes on around them, in the axes of the room. */
export interface Scene {
  /** 0..1: somebody shoots at the ship. */
  alert: number;
  /** What pushes everybody into the seats, m/s². */
  push: THREE.Vector3;
  shake: number;
  camera: THREE.PerspectiveCamera;
  /** What the crew wears: 0 uniform, 1 suit on, 2 helmet closed; in between while they put it on. */
  dressed: number;
  /** Who is out, one bit a seat. */
  out: number;
  /** The device hardly keeps up: fewer poses do. */
  hurried: boolean;
}

/** Pictures of the crew per second, and how near somebody has to sit to be drawn finely, m. */
const RATE: Record<QualityKey, number> = { low: 20, medium: 30, high: 60, ultra: 60 };
const NEAR: Record<QualityKey, number> = { low: 0, medium: 0, high: 4.5, ultra: 9 };
/** How far the fingers bend, thumb first. */
const CURL = [0.1, 0.16, 0.14, 0.18, 0.24];
const LOOSE = [0.15, 0.3, 0.34, 0.38, 0.42];

type Act = "type" | "read" | "look" | "think";

class Member {
  private readonly rnd: () => number;
  private readonly sees: Vec[];
  private act: Act = "type";
  private until = 0;
  private time: number;
  private goal: Vec;
  private readonly head: THREE.Vector3;
  private gazeUntil = 0;
  private looking = 1;
  /** 0 on the keys, 1 in the lap. */
  private down = 0;
  private inLap = false;
  /** How far the right hand is led; while thinking it goes to the chin by itself. */
  private led = 1;
  private owed = 0;
  private holds?: readonly [Vec, Vec];
  /** 1 when they hang in their belts. */
  private limp = 0;
  /** Nobody is as quick as the next with the suit. */
  private readonly late: number;
  private readonly lean = new THREE.Vector2();
  private readonly hands = [1, -1].map(() => ({ at: new THREE.Vector2(), goal: new THREE.Vector2(), finger: 1, from: 0, next: 0 }));

  constructor(readonly person: Person, private readonly post: Post, sights: readonly THREE.Vector3[], private readonly index: number, rate: number) {
    this.rnd = random(977 * (index + 1));
    this.late = 0.12 * this.rnd();
    const { group } = person;
    group.position.set(...post.at);
    group.rotation.y = post.yaw + Math.PI;
    group.updateMatrixWorld();
    this.time = this.rnd() * 20;
    this.owed = index / 7 / rate;
    const own = (v: THREE.Vector3): Vec => group.worldToLocal(v.clone()).toArray();
    const ahead = (v: Vec) => Math.abs(Math.atan2(v[0], v[2])) < 1.35;
    const displays = post.displays.map((d) => own(new THREE.Vector3(...d)));
    // Their own displays most of the time
    this.sees = [...displays, ...displays, ...displays, ...sights.map(own).filter(ahead)];
    this.goal = this.sees[0];
    this.head = new THREE.Vector3(...this.goal);
    person.play("rest", this.time, 0);
    this.until = this.time + 2 + this.rnd() * 6;
  }

  private choose(alert: number): void {
    const { person, rnd } = this;
    const x = rnd();
    this.act = alert > 0.5 ? (x < 0.85 ? "type" : "read") : x < 0.55 ? "type" : x < 0.8 ? "read" : x < 0.9 ? "look" : "think";
    if (this.act === "look" || this.act === "think") {
      person.play(this.act);
      this.until = this.time + person.length(this.act) - 0.8;
      return;
    }
    this.inLap = this.act === "read" && alert < 0.5 && rnd() < 0.4;
    const base: MoveKey = this.act === "read" ? "calm" : "rest";
    if (person.doing !== base) person.play(base, rnd() * 10, 0.8);
    this.until = this.time + 4 + rnd() * 9;
  }

  step(dt: number, scene: Scene, shown: boolean, rate: number): void {
    this.owed += dt;
    if (!shown || this.owed < 1 / rate) return;
    const d = Math.min(this.owed, 0.5);
    this.owed = 0;
    this.time += d;
    const { person, rnd, time: t } = this;
    if (t > this.until) this.choose(scene.alert);
    const ease = (from: number, to: number, speed: number) => from + (to - from) * (1 - Math.exp(-d * speed));
    const out = (scene.out >> (this.index + 1)) & 1;
    this.limp = ease(this.limp, out, 1.6);
    // The first a little later than the last bit of the way, and everybody is done when the ship says so.
    const on = (x: number) => THREE.MathUtils.clamp((x - this.late) / (1 - this.late), 0, 1);
    const dressed = scene.dressed > 1 ? 1 + on(scene.dressed - 1) : on(scene.dressed);
    const busy = dressed > 0 && dressed < 2 && dressed !== 1;
    this.down = ease(this.down, this.inLap || out || busy ? 1 : 0, 3.5);
    this.led = ease(this.led, this.act === "think" ? 0 : 1, 3);
    this.looking = ease(this.looking, this.act === "look" ? 0 : this.act === "think" ? 0.4 : 0.85 * (1 - out), 4);

    if (t > this.gazeUntil) {
      this.gazeUntil = t + 0.9 + rnd() * (scene.alert > 0.5 ? 1.2 : 3);
      this.goal = this.act === "type" && rnd() < 0.2 ? [(rnd() - 0.5) * 0.3, 0.74, 0.55] : this.sees[Math.floor(rnd() * this.sees.length)];
    }
    // The head follows the eyes; by direction, since things lie at very different distances.
    const eyes = person.rig.eyes();
    const way = new THREE.Vector3(...this.goal).sub(new THREE.Vector3(...eyes)).normalize();
    this.head.lerp(way, 1 - Math.exp(-d * 6)).normalize();

    const own = scene.push.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), -(this.post.yaw + Math.PI));
    const jerk = scene.shake * 0.12 * Math.sin(t * 23 + this.index);
    const far = (x: number) => THREE.MathUtils.clamp(x * 0.004, -0.09, 0.09);
    this.lean.lerp(new THREE.Vector2(far(own.z) + jerk, far(own.x) - jerk * 0.6), 1 - Math.exp(-d * 5));

    const { limp } = this;
    const doing: Doing = {
      look: limp > 0.02 ? { at: [eyes[0] + 0.05, eyes[1] - 1, eyes[2] + 0.55], share: limp }
        : { at: this.head.clone().add(new THREE.Vector3(...eyes)).toArray(), share: this.looking, eyes: this.goal },
      left: this.hand(0, d, scene.alert), right: this.hand(1, d, scene.alert),
      lean: [this.lean.x + UPRIGHT[person.sex] * (1 - this.down) + 0.3 * limp, this.lean.y + 0.12 * limp],
    };
    // Both hands lift the helmet over the head.
    if (this.holds) {
      const firm = THREE.MathUtils.smoothstep(dressed, 1, 1.15) * (1 - THREE.MathUtils.smoothstep(dressed, 1.9, 2));
      doing.left = { at: this.holds[0], share: firm, hold: held([0, 1, 0.1], [-1, 0, 0]), fingers: LOOSE };
      doing.right = { at: this.holds[1], share: firm, hold: held([0, 1, 0.1], [1, 0, 0]), fingers: LOOSE };
    }
    person.update(d, doing);
    this.holds = person.wear(dressed);
  }

  /** A hand on the keys taps with one finger after the other and moves on now and then; reading, it
   *  lies still or in the lap. */
  private hand(i: 0 | 1, d: number, alert: number) {
    const { rnd, time: t, down } = this;
    const h = this.hands[i];
    if (t > h.next && this.act === "type" && down < 0.05) {
      h.finger = 1 + Math.floor(rnd() * 4);
      h.from = t;
      h.next = t + 0.16 + rnd() * (rnd() < 0.15 ? 2.2 : 0.2) * (1 - 0.5 * alert);
      if (rnd() < 0.12) h.goal.set((rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.05);
    }
    h.at.lerp(h.goal, 1 - Math.exp(-d * 7));
    const tap = Math.max(0, 1 - Math.abs((t - h.from) / 0.07 - 1));
    const side = i === 0 ? 1 : -1;
    const [keys, lap] = [KEYS[this.person.sex], LAP[this.person.sex]];
    const mix = (a: number, b: number) => a + (b - a) * down;
    const at = [
      side * mix(keys[0], lap[0]) + h.at.x * (1 - down), mix(keys[1], lap[1]) - tap * 0.004 + 0.05 * Math.sin(Math.PI * down), mix(keys[2], lap[2]) + h.at.y * (1 - down),
    ] as const;
    return {
      at, share: i === 0 ? 1 : this.led, hold: held([side * mix(-0.14, -0.42), mix(-0.2, -0.3), mix(0.97, 0.85)], [side * mix(0, -0.15), -1, mix(-0.2, -0.3)]),
      fingers: CURL.map((c, k) => mix(c, LOOSE[k]) + (k === h.finger ? tap * 0.3 : 0)),
    };
  }
}

/** Everybody on one bridge. They come in when their files have arrived. */
export class Crew {
  readonly group = new THREE.Group();
  private readonly members: Member[] = [];
  private readonly view = new THREE.Frustum();
  private readonly ball = new THREE.Sphere(new THREE.Vector3(), 1);
  private gone = false;

  /** `ready` is called whenever somebody has taken a seat. */
  constructor(people: People, posts: readonly Post[], cloth: string, eye: V3, sights: readonly THREE.Vector3[], private readonly quality: QualityKey, ready: () => void, suits = false) {
    posts.forEach((post, i) => {
      const far = new THREE.Vector3(...post.at).distanceTo(new THREE.Vector3(...eye));
      const detail = { fine: far < NEAR[quality], texels: quality === "low" ? 256 : far < 3 ? 1024 : 512 };
      people.person(post.person, { cloth, mark: MARK[post.duty] }, detail).then((person) => {
        if (this.gone) return;
        this.members.push(new Member(person, post, sights, i, RATE[quality]));
        this.group.add(person.group);
        ready();
        if (suits) return people.equip(person, detail.fine);
      }).catch((e: unknown) => console.warn("crew:", e));
    });
  }

  update(dt: number, scene: Scene): void {
    const { camera } = scene;
    this.view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
    const rate = RATE[this.quality] / (scene.hurried ? 2 : 1);
    for (const m of this.members) {
      this.ball.center.copy(m.person.group.position).applyMatrix4(this.group.matrixWorld).y += 0.75;
      m.step(dt, scene, this.view.intersectsSphere(this.ball), rate);
    }
  }

  dispose(): void {
    this.gone = true;
    for (const m of this.members) m.person.dispose();
  }
}
