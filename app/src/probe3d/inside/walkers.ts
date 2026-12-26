// People who stand and walk about (AP-41): everybody one meets on board, and the player's own body as they see
// it when they look down. Where somebody is comes from the core; this only moves their limbs.
import * as THREE from "three/webgpu";

import { PersonDoing } from "@/core/sortie";

import { type Doing, type HandAt, type People, type Person, type PersonKey } from "../people/person";
import { held, type Vec } from "../people/rig";
import { MUZZLE, Things } from "../people/things";
import type { QualityKey } from "../quality";
import type { Lit } from "./light";
import { grip, type Stance, stance } from "./poses";

/** Somebody as the picture needs them: all in the axes of the scene. */
export interface Someone {
  key: string;
  figure: PersonKey;
  cloth: string;
  mark: string;
  suitCloth?: string;
  at: THREE.Vector3;
  /** Turn about y: 0 looks along -z, positive to the left. */
  yaw: number;
  /** m/s over the floor. */
  speed: number;
  seat?: Seat;
  doing: PersonDoing;
  /** Where they look, up, rad. */
  pitch: number;
  /** m above the floor, and how far they have ducked, 0..1. */
  up: number;
  low: number;
  loading: boolean;
  /** They wear a suit. */
  suit: boolean;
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

/** Moves limbs as fits the pace and what they do. */
function animate(person: Person, dt: number, who: { speed: number; seat?: Seat; sits?: boolean }, act: Doing = {}): void {
  const { speed, seat } = who;
  const goal = (seat && !seat.stands) || who.sits ? "rest" : speed > RUN ? "run" : speed > WALK ? "walk" : "stand";
  if (person.doing !== goal) person.play(goal, goal === "stand" ? 3 * Math.random() : 0, 0.3);
  const pace = person.pace(goal);
  person.update(dt * (pace ? THREE.MathUtils.clamp(speed / pace, 0.5, 2.2) : 1),
    seat ? { ...act, left: hand(seat, true), right: hand(seat, false), lean: [seat.lean, 0] } : act);
}

/** Seconds to go over from doing one thing to another, and to fall. */
const CHANGE_S = 0.28;
const FALL_S = 0.7;

interface Shown {
  person?: Person;
  at: THREE.Vector3;
  yaw: number;
  speed: number;
  pitch: number;
  low: number;
  time: number;
  doing: PersonDoing;
  /** What they did before, and for how long they have done something else, s. */
  before: PersonDoing;
  since: number;
  /** How far they lie, 0..1. */
  lying: number;
  gun?: THREE.Object3D;
  cup?: THREE.Object3D;
  suited: boolean;
  /** Not seen for so long, s. */
  away: number;
}

/** Somebody not seen for so long is forgotten, s. */
const AWAY_S = 60;

/** Everybody else. */
export class Walkers {
  readonly group = new THREE.Group();
  private readonly all = new Map<string, Shown>();
  private gone = false;

  constructor(private readonly people: People, private readonly quality: QualityKey, private readonly things: Things) {}

  private get finish(): { fine: boolean; texels: number } {
    return { fine: this.quality === "ultra", texels: this.quality === "low" ? 256 : 512 };
  }

  private model?: Person;

  /** Somebody in a suit with all that people can have, only to be made ready before anybody is met. */
  async sample(): Promise<THREE.Object3D> {
    const person = this.model = await this.people.person("f1", { cloth: "#4a2024", mark: "#d0342c" }, this.finish);
    await this.people.equip(person, false);
    if (this.gone) person.dispose();
    return person.group;
  }

  /** The muzzle of somebody's gun in the axes of the scene, if they are drawn with one. */
  muzzle(key: string): THREE.Vector3 | undefined {
    const s = this.all.get(key);
    return s?.gun?.parent && s.person?.group.visible ? s.gun.localToWorld(new THREE.Vector3(...MUZZLE)) : undefined;
  }

  /** Those to be seen now, nearest first; `eye` is where the player looks from. */
  update(dt: number, list: readonly Someone[], eye: THREE.Vector3, view: THREE.Frustum): void {
    const near = list.slice(0, CROWD[this.quality]);
    const keys = new Set(near.map((p) => p.key));
    for (const [key, s] of this.all) {
      if (keys.has(key) || !s.person) continue;
      s.person.group.visible = false;
      s.away += dt;
      // The crews of all the ships one has been on would come together.
      if (s.away < AWAY_S) continue;
      s.person.dispose();
      this.all.delete(key);
    }
    const ball = new THREE.Sphere(new THREE.Vector3(), 1.1);
    for (const p of near) {
      let s = this.all.get(p.key);
      if (!s) {
        const made: Shown = {
          at: p.at.clone(), yaw: p.yaw, speed: p.speed, pitch: p.pitch, low: p.low, time: 40 * Math.random(), doing: p.doing, before: p.doing, since: 9,
          lying: p.doing === PersonDoing.Down ? 1 : 0, suited: false, away: 0,
        };
        s = made;
        this.all.set(p.key, made);
        this.people.person(p.figure, { cloth: p.cloth, mark: p.mark, suit: p.suitCloth }, this.finish).then((person) => {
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
      s.pitch += (p.pitch - s.pitch) * (1 - Math.exp(-dt * 12));
      s.low += (p.low - s.low) * (1 - Math.exp(-dt * 14));
      s.time += dt;
      s.since += dt;
      if (p.doing !== s.doing) [s.before, s.doing, s.since] = [s.doing, p.doing, 0];
      const down = s.doing === PersonDoing.Down;
      s.lying = THREE.MathUtils.clamp(s.lying + (down ? dt : -dt) / FALL_S, 0, 1);
      s.away = 0;
      const { person } = s;
      if (!person) continue;
      if (p.suit && !s.suited) {
        s.suited = true;
        this.people.equip(person, false).catch((e: unknown) => console.warn("suit:", e));
      }
      const { group } = person;
      group.visible = true;
      group.userData.lit = p.lit;
      group.position.copy(s.at);
      group.position.y += p.up + (p.seat?.up ?? 0);
      // They fall on their back, the feet where they stood.
      const fall = s.lying * s.lying * (3 - 2 * s.lying);
      group.rotation.set(-0.5 * Math.PI * fall, s.yaw + Math.PI, 0, "YXZ");
      group.position.y += 0.13 * fall;
      group.updateMatrixWorld();
      ball.center.copy(s.at).y += 0.9;
      if (!view.intersectsSphere(ball)) continue;
      // Whoever stands close to them is looked at.
      const way = group.worldToLocal(eye.clone());
      const busy = [PersonDoing.Down, PersonDoing.Aim, PersonDoing.Guard, PersonDoing.Yield, PersonDoing.Work].includes(s.doing);
      const seen = !busy && s.speed < WALK && way.length() < 3.5 && way.z > 0.4;
      const act = this.act(s, person, p);
      animate(person, dt, { speed: s.speed, seat: p.seat, sits: s.doing === PersonDoing.Sit && s.speed < WALK }, seen ? { ...act, look: { at: way.toArray(), share: 0.8 } } : act);
      if (s.suited) person.wear(p.suit ? 1 : 0);
    }
  }

  /** What the limbs of somebody do now; from one thing to the next they go over softly. */
  private act(s: Shown, person: Person, p: Someone): Doing {
    // Whoever walks has let go of the desk and the cup has a lid.
    const moving = s.speed > WALK;
    const of = (doing: PersonDoing): Stance => ({
      doing: moving && [PersonDoing.Work, PersonDoing.Talk, PersonDoing.Sit, PersonDoing.Look].includes(doing) ? PersonDoing.Stand : doing,
      sex: person.sex, pitch: s.pitch, low: s.low, loading: p.loading, speed: s.speed, time: s.time,
    });
    const now = stance(of(s.doing));
    const t = Math.min(1, s.since / CHANGE_S);
    const { holds, ...act } = t < 1 && !now.right && !now.left ? stance(of(s.before)) : now;
    const share = t >= 1 ? 1 : now.right || now.left ? t : 1 - t;
    if (holds === "gun") person.take((s.gun ??= this.things.make("gun")));
    else person.take(holds === "cup" ? (s.cup ??= this.things.make("cup")) : undefined);
    const soft = (h?: HandAt) => h && { ...h, share: h.share * share };
    return { ...act, left: soft(act.left), right: soft(act.right) };
  }

  dispose(): void {
    this.gone = true;
    for (const s of this.all.values()) s.person?.dispose();
    this.model?.dispose();
  }
}

/** The handgun of the player, as far as the picture needs to know. */
export interface Weapon {
  /** Where they look, up, rad. */
  pitch: number;
  /** Before the eye, 0..1, and lowered while running, 0..1. */
  aimed: number;
  lowered: number;
  /** How far a new magazine is in, 0..1. */
  loading?: number;
  /** The kick of the last shot, 1..0. */
  kick: number;
  /** Steps of the feet, rad. */
  stride: number;
}

/** From the eyes to the right wrist, m: along the view, up, to the left; with the gun ready and before the eye. The
 *  sights stand 8 cm over the wrist and 3.4 cm beside it. */
const READY: Vec = [0.35, -0.2, -0.11];
const SIGHT: Vec = [0.42, -0.083, -0.034];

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
  private readonly gun: THREE.Object3D;
  private drawn = 0;

  constructor(private readonly people: People, private readonly quality: QualityKey, private readonly ready: () => void, things: Things) {
    this.gun = things.make("gun");
    this.gun.frustumCulled = false;
  }

  /** The muzzle of the own gun in the axes of the scene, while it is in the hand. */
  get muzzle(): THREE.Vector3 | undefined {
    return this.gun.parent ? this.gun.localToWorld(new THREE.Vector3(...MUZZLE)) : undefined;
  }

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

  /** `at`: the feet, `eye`: the eyes, in the axes of the scene. `low`: how far they have ducked, 0..1. */
  update(dt: number, at: THREE.Vector3, yaw: number, speed: number, eye: THREE.Vector3, low: number, seat?: Seat, looks = 0, dressed = 0, weapon?: Weapon): void {
    const { person } = this;
    if (!person) return;
    // Whoever looks over their shoulder would look into their own collar.
    person.group.visible = Math.abs(Math.atan2(Math.sin(looks), Math.cos(looks))) < 1.5;
    this.speed += (speed - this.speed) * (1 - Math.exp(-dt * 10));
    this.drawn = THREE.MathUtils.clamp(this.drawn + (weapon ? dt : -dt) / 0.3, 0, 1);
    // The arms reach further forward when the body comes along.
    const back = seat ? seat.back : 0.19 - 0.13 * this.drawn - 0.07 * (weapon?.aimed ?? 0);
    person.group.position.set(at.x + back * Math.sin(yaw), at.y + (seat?.up ?? 0), at.z + back * Math.cos(yaw));
    person.group.rotation.y = yaw + Math.PI;
    const act: Doing = { low: 0.6 * low };
    if (weapon && !seat) {
      person.take(this.gun);
      Object.assign(act, this.hands(weapon, new THREE.Vector3(0, eye.y - at.y, back)));
    } else person.take(undefined);
    animate(person, dt, { speed: this.speed, seat }, act);
    // The helmet would only be a rim around the picture.
    person.wear(Math.min(1, dressed));
    const [x, y, z] = person.rig.joint("Neck");
    this.shirt.position.set(x, y - 0.13, z);
  }

  /** Both hands at the gun; `eye` in the person's axes. */
  private hands(w: Weapon, eye: THREE.Vector3): Pick<Doing, "left" | "right"> {
    const { smoothstep, lerp } = THREE.MathUtils;
    const load = w.loading === undefined ? 0 : smoothstep(w.loading, 0, 0.18) * (1 - smoothstep(w.loading, 0.82, 1));
    const aimed = smoothstep(w.aimed, 0, 1) * (1 - load);
    const sway = Math.min(1, this.speed / 4) * (1 - 0.75 * aimed);
    // Up from the holster, down again while running and while a new magazine goes in.
    const rise = smoothstep(this.drawn, 0, 1);
    const tilt = w.pitch + 0.13 * w.kick * (1 - 0.5 * aimed) + 0.35 * load - 0.9 * (1 - rise) - 0.6 * w.lowered;
    const turn = 0.5 * w.lowered + 0.25 * load;
    const view = [new THREE.Vector3(0, Math.sin(w.pitch), Math.cos(w.pitch)), new THREE.Vector3(0, Math.cos(w.pitch), -Math.sin(w.pitch)), new THREE.Vector3(1, 0, 0)] as const;
    const [f, u, l] = [0, 1, 2].map((i) => lerp(READY[i], SIGHT[i], aimed)) as unknown as Vec;
    const wrist = eye.clone()
      .addScaledVector(view[0], f - 0.05 * w.kick - 0.06 * w.lowered)
      .addScaledVector(view[1], u + 0.012 * sway * Math.sin(2 * w.stride) - 0.3 * (1 - rise) - 0.1 * w.lowered - 0.03 * load)
      .addScaledVector(view[2], l + 0.014 * sway * Math.sin(w.stride) + 0.05 * w.lowered);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(-tilt, turn, 0, "YXZ"));
    const [way, up, side] = [new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0)].map((v) => v.applyQuaternion(q).toArray() as Vec);
    const { left, right } = grip(wrist.toArray(), way, up, side);
    if (load > 0) {
      // The left hand goes down to the belt and comes back with a magazine.
      const [x, y, z] = left.at;
      const away = load * (0.5 - 0.5 * Math.cos(2 * Math.PI * (w.loading ?? 0)));
      return { right, left: { ...left, at: [x + 0.1 * away, y - 0.34 * away, z - 0.16 * away] } };
    }
    return { left, right };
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
