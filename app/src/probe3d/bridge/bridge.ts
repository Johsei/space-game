// The bridge in flight (AP-33): the room of the player's ship around the camera, laid over the
// true picture of what is outside. It has a scene of its own in the ship's axes, true to size, with
// its own light; Sun and Earth shine in from where they stand. The displays show the same state as
// the gauges on the screen (flight/bridge-data.ts).
import { positionWorld, smoothstep, uniform } from "three/tsl";
import * as THREE from "three/webgpu";

import { ShipModel } from "@/core/sortie";
import type { BridgeData } from "@/flight/bridge-data";

import { buildCabinMaterials, type CabinMat, cabinSurfaces } from "../cabin";
import { Display } from "../display";
import { holoCone } from "../holo";
import type { Board } from "../inside/board";
import { type Afoot, type BridgePlace, Interior, SIT_S } from "../inside/interior";
import { SEATED } from "../inside/rail";
import { LADDER } from "../inside/rooms";
import type { Weapon } from "../inside/walkers";
import { type Glow, Lit, RoomLight } from "../inside/light";
import { People } from "../people/person";
import { qualityOf, type QualityKey } from "../quality";
import type { ShipLook } from "../ships";
import type { Inner } from "../stage";
import { thriftyShadow } from "../thrift";
import { albatross } from "./albatross";
import { Crew } from "./crew";
import { heron } from "./heron";
import { kestrel } from "./kestrel";
import { H, type Ink, PAINT, SAYS, type ScreenKey, W } from "./paint";
import type { Mats, Room } from "./parts";

export interface Style {
  build: (m: Mats) => Room;
  tint: Partial<Record<CabinMat, string>>;
  ink: Ink;
  /** What the crew wears. */
  cloth: string;
}

/** Every class has colours of its own: paint, light strips, displays. */
export const STYLES: Record<ShipModel, Style> = {
  [ShipModel.Kestrel]: {
    build: kestrel, tint: {}, cloth: "#33455c",
    ink: { top: "#06202f", back: "#03101a", line: "#1d5876", dim: "#6fa9c4", text: "#d8f3ff", accent: "#53c7ff" },
  },
  [ShipModel.Heron]: {
    build: heron, tint: { panel: "#3a4148", pale: "#8d9094", strip: "#ff9a3c", cyan: "#ffb04a", leather: "#33363b" }, cloth: "#3c434b",
    ink: { top: "#231806", back: "#100a02", line: "#7a5420", dim: "#c49a5e", text: "#ffeccb", accent: "#ffb547" },
  },
  [ShipModel.Albatross]: {
    build: albatross, tint: { panel: "#59636f", pale: "#c9cdd1", strip: "#8fdcff", leather: "#6b4a32" }, cloth: "#34506e",
    ink: { top: "#0c2230", back: "#06121b", line: "#3c7f99", dim: "#93bccd", text: "#f0fbff", accent: "#8fe3ff" },
  },
};

/** How often a display is drawn anew, s. */
const EVERY: Record<ScreenKey, number> = { flight: 0.12, scope: 0.2, lamps: 0.2, ship: 0.4, near: 0.8, orbit: 1.5 };
const KEYS = Object.keys(EVERY) as ScreenKey[];
const SHARP: Record<QualityKey, number> = { low: 0.45, medium: 0.5, high: 0.6, ultra: 1 };
const DARK = new THREE.Color("#0a0c10");

/** From the room's axes (x starboard, y up, z aft) to the ship's (x nose, y up, z starboard). */
export const ROOM_TURN = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
  new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)));

/** And to those of the decks, where up is towards the nose: the bridge lies on its back there. */
const LAID = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);

/** What shines in from outside and shakes the room. Directions in the axes of the world. */
export interface Weather {
  attitude: THREE.Quaternion;
  sun: THREE.DirectionalLight;
  /** Towards the Sun and away from the Earth. */
  sunAt: THREE.Vector3;
  up: THREE.Vector3;
  earth: THREE.Color;
  earthPower: number;
  /** Thrust in the ship's axes, m/s². */
  thrust: THREE.Vector3;
  shake: number;
  /** The device hardly keeps up. */
  hurried: boolean;
}

/** The player as a person: at the helm or walking about (AP-41). */
export interface Walk extends Omit<Afoot, "weapon" | "floats" | "climbs" | "slips"> {
  /** Where they look on foot, rad, in the axes of the place. */
  yaw: number;
}

/** Shadows of people follow them in so many pictures. */
const STIR_EVERY = 3;
/** Half the width of what the Sun throws shadows in for somebody on foot, m. Farther away it does not shine at all:
 *  without shadows it would come through the walls. */
const SUN_REACH = 16;
/** Eyes over the floor when standing, m, and how they rise and fall while walking. */
const EYES = { f: 1.6, m: 1.72 };
const BOB = 0.018;
/** To lose the floor and to stand on it again, s; and to get used to a new up: out of the seat, through a port. */
const FLOAT_S = 0.6;
const SLIP_S = 0.8;
/** Farther than this nobody slips, m: they are somewhere else. */
const SLIP_MOST = 4;
/** How far the eyes sink when ducking, m; as in the core. */
const SINK = 0.64;
/** View on foot, degrees: tall and wide, and with the gun before the eye. */
const SIGHT = { tall: [80, 52], wide: [62, 40] } as const;

interface Aboard {
  room: Room;
  group: THREE.Group;
  free: () => void;
  displays: Map<ScreenKey, Display>;
  crew: Crew;
}

export class Bridge implements Inner {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(70, 1, 0.05, 40);
  readonly exposure = 0.95;
  readonly contactRadius = 0.3;
  /** Of the light the class of the ship asks for. */
  private readonly sun = new THREE.DirectionalLight("#fff", 0);
  private readonly fill = new THREE.HemisphereLight("#9cc0ff", "#0a0c10", 0.2);
  /** All lamps of all rooms, worked out beforehand. */
  private readonly lamps = new RoomLight();
  private readonly glow: Glow = { power: 1, red: 0 };
  private readonly people: People;
  private readonly surfaces: ReturnType<typeof cabinSurfaces>;
  private readonly interior: Interior;
  /** Rooms of a class as others have them: with pictures on the screens that do not change. */
  private readonly others: (() => void)[] = [];
  private readonly theirCrews: { crew: Crew; group: THREE.Group }[] = [];
  private stride = 0;
  /** Height of the own hips on average, m. */
  private level = 0.9;
  /** How firmly the player holds a ladder, 0..1. */
  private climbs = 0;
  private standing = 0;
  /** How much of the player floats, 0..1. */
  private floats = 0;
  /** The last view, and what is still left of it since up is somewhere else, 1..0. */
  private last?: { place: string; seated: boolean; rides: boolean; back: THREE.Matrix4; at: THREE.Vector3; turn: THREE.Quaternion };
  private readonly slip = { left: 0, at: new THREE.Vector3(), turn: new THREE.Quaternion() };
  /** On the way into the seat of a cabin or out of it: from where, through which door, and how much of it is done, 0..1. */
  private boards?: { from: THREE.Vector3; done: number };
  private seatIn?: THREE.Vector3;
  private readonly door = new THREE.Vector3();
  /** Their eyes when they stood last. */
  private readonly stood = new THREE.Vector3();
  /** The player lies on the floor, 0..1. */
  private fallen = 0;
  private readonly weapon: Weapon = { pitch: 0, aimed: 0, lowered: 0, kick: 0, stride: 0 };
  private readonly sunlight = { color: uniform(new THREE.Color(0, 0, 0)), around: uniform(new THREE.Vector3()), reach: uniform(1e3) };
  private readonly rooms = new Map<ShipModel, Aboard>();
  private now?: Aboard & { model: ShipModel };
  private data?: BridgeData;
  private readonly drawn = new Map<ScreenKey, number>();
  private readonly said = new Map<ScreenKey, string>();
  private readonly sunWas = new THREE.Vector3();
  private readonly shadowAt = new THREE.Vector3();
  private half = 1;
  private readonly pushed = new THREE.Vector3();
  private time = 0;
  private alert = 0;

  /** To find out what they cost: left out for now. */
  without: { people?: boolean; displays?: boolean } = {};

  /** Everybody in here. */
  get persons(): THREE.Object3D[] {
    return [...this.interior.persons, ...[...this.rooms.values(), ...this.theirCrews].map((r) => r.crew.group)];
  }

  /** Somebody in the room has moved. Its shadow follows some pictures later: one who only breathes had all shadows of a hall
   *  drawn again with every picture. */
  private stirs = false;
  private readonly stir = () => void (this.stirs = true);
  private shadowAge = 0;

  constructor(private readonly quality: QualityKey) {
    this.people = new People(qualityOf(quality).texels);
    this.surfaces = cabinSurfaces(qualityOf(quality).texels);
    this.interior = new Interior(this.people, quality, this.surfaces, STYLES, (m) => this.placeOf(m), (m, board) => this.other(m, board),
      this.stir, this.glow, this.lamps.feet as unknown as THREE.Node);
    this.scene.add(this.interior.group);
    this.sun.castShadow = true;
    const { color, around, reach } = this.sunlight;
    (this.sun as { colorNode?: THREE.Node }).colorNode = color.mul(smoothstep(reach.mul(0.7), reach.mul(0.95), positionWorld.distance(around)).oneMinus());
    this.sun.shadow.mapSize.setScalar(quality === "low" ? 1024 : 2048);
    this.sun.shadow.autoUpdate = false;
    thriftyShadow(this.sun);
    // Low sun draws out every texel of its map into a saw-tooth: soften it over some of them.
    this.sun.shadow.radius = 2.5;
    this.scene.add(this.sun, this.sun.target, this.fill, this.lamps);
    this.lamps.load().catch((e: unknown) => console.warn("light:", e));
  }

  get room(): Room {
    return this.now!.room;
  }

  /** Whether anything but walls is to be seen, and whether the player sees their own bridge. */
  get windows(): boolean {
    return this.interior.windows;
  }

  /** Whether the Sun gets in where the player is. */
  get sunny(): boolean {
    return this.interior.sunny;
  }

  /** They are over the ground in Tidewater's cylinder. */
  get outside(): boolean {
    return this.interior.open;
  }

  get atBridge(): boolean {
    return this.interior.bridge;
  }

  /** The player's eyes in the axes of the rooms of the place where they are. */
  get eyeInPlace(): THREE.Vector3 {
    return this.camera.position.clone().applyMatrix4(this.interior.back);
  }

  get whereabouts(): string {
    return this.interior.whereabouts;
  }

  private placeOf(m: ShipModel): BridgePlace {
    const { origin, seat } = this.aboard(m).room;
    return { at: [0, origin.x, origin.y], turn: LAID, seat };
  }

  /** See `Interior.expect`. */
  expect(...to: Parameters<Interior["expect"]>): void {
    this.interior.expect(...to);
  }

  /** The bridge of somebody else's ship. */
  private other(m: ShipModel, board: Board): THREE.Object3D {
    const { build, tint, cloth } = STYLES[m];
    const { materials, dispose } = buildCabinMaterials(qualityOf(this.quality).texels, tint, this.surfaces);
    const room = build(materials);
    const group = new THREE.Group();
    group.add(room.group, room.glass);
    room.screens.forEach(({ w, h, at, to, clear, shows }, i) => {
      if (clear || shows === "lamps") return;
      const mesh = new THREE.Mesh(board.picture(i, w).scale(1, h / ((w * 224) / 340), 1), board.material);
      mesh.position.set(...at);
      mesh.lookAt(...to);
      group.add(mesh);
    });
    const crew = new Crew(this.people, room.crew, cloth, room.tall.eye, room.sights, this.quality, () => {});
    crew.group.name = "crew";
    group.add(crew.group);
    this.theirCrews.push({ crew, group });
    this.others.push(dispose);
    return group;
  }

  /** The room of a class, built when it is first needed. */
  private aboard(model: ShipModel): Aboard {
    let own = this.rooms.get(model);
    if (!own) {
      const { build, tint, ink, cloth } = STYLES[model];
      const { materials, dispose } = buildCabinMaterials(qualityOf(this.quality).texels, tint, this.surfaces);
      const room = build(materials);
      const k = SHARP[this.quality];
      const displays = new Map<ScreenKey, Display>();
      const group = new THREE.Group();
      group.add(room.group, room.glass, room.belts);
      for (const { shows, w, h, at, to, clear } of room.screens) {
        let d = displays.get(shows);
        if (!d) {
          const high = shows === "lamps" ? 72 : H;
          d = new Display(1, 1, Math.round(W * k), Math.round(high * k), ({ g }) => {
            if (!this.data) return;
            g.setTransform(k, 0, 0, k, 0, 0);
            PAINT[shows](g, this.data, ink, this.time);
          });
          displays.set(shows, d);
        }
        const mesh = d.copy(w, h, clear);
        mesh.position.set(...at);
        mesh.lookAt(...to);
        group.add(mesh);
      }
      const { at, size, foot } = room.holo;
      const cone = holoCone(size * 0.2, size * 0.42, at.y - size * 0.3 - foot);
      cone.position.copy(at).y = foot;
      group.add(cone);
      const crew = new Crew(this.people, room.crew, cloth, room.tall.eye, room.sights, this.quality, this.stir, true);
      group.add(crew.group);
      group.userData.lit = new Lit(`bridge-${model}`, group, this.glow);
      own = { room, group, free: dispose, displays, crew };
      this.rooms.set(model, own);
      group.visible = false;
      this.scene.add(group);
    }
    return own;
  }

  /** Goes aboard a ship of this class. */
  board(look: ShipLook): void {
    if (this.now?.model === look.model) return;
    const { model } = look;
    const own = this.aboard(model);
    for (const [key, r] of this.rooms) r.group.visible = key === model;
    this.now = { ...own, model };
    const { half } = own.room;
    this.shadowBox(half);
    this.sunWas.set(0, 0, 0);
    this.drawn.clear();
    this.said.clear();
  }

  /** Half the width of what the Sun throws shadows in, m. */
  private shadowBox(half: number): void {
    this.half = half;
    this.sunWas.set(0, 0, 0);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -half;
    cam.right = cam.top = half;
    cam.near = half * 0.2;
    cam.far = half * 5;
    cam.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = (3 * half) / this.sun.shadow.mapSize.x;
  }

  setData(d: BridgeData): void {
    this.data = d;
  }

  /** `yaw` and `pitch` as the player looks around; the camera outside takes over the result. */
  update(dt: number, w: Weather, yaw: number, pitch: number, zoom: number, aspect: number, walk?: Walk): void {
    const { room, displays, crew } = this.now!;
    this.interior.still = this.without.people === true;
    this.interior.dressed = this.data?.dressed ?? 0;
    const onFoot = walk !== undefined && !walk.foot.seated;
    this.time += dt;
    const back = w.attitude.clone().multiply(ROOM_TURN).invert();

    // The view from the seat: pressed back by the engine, shaken by hits
    const view = aspect < 1 ? room.tall : room.wide;
    const goal = new THREE.Vector3(w.thrust.z, w.thrust.y, -w.thrust.x).multiplyScalar(onFoot ? 0 : -0.0016).clampLength(0, 0.07);
    this.pushed.lerp(goal, 1 - Math.exp(-dt * 5));
    const rough = 0.00035 * w.thrust.length() / 10 + 0.02 * w.shake * w.shake;
    const t = this.time;
    const eye = new THREE.Vector3(...view.eye);
    if (walk) this.interior.settle(walk);
    if (onFoot) eye.copy(this.through(walk, this.eyes(walk, dt).applyMatrix4(this.interior.frame)));
    else this.standing = this.floats = 0;
    if (walk) this.handle(walk, dt);
    const { aimed, kick } = this.weapon;
    const fell = THREE.MathUtils.smoothstep(this.fallen, 0, 1);
    const sway = 0.012 * this.floats;
    const turn = new THREE.Quaternion().setFromEuler(onFoot
      ? new THREE.Euler(walk.pitch * (1 - fell) + 0.012 * kick + 0.5 * fell + sway * Math.sin(0.9 * t), walk.yaw, 0.9 * fell + 1.4 * sway * Math.sin(0.61 * t), "YXZ")
      : new THREE.Euler(THREE.MathUtils.clamp(THREE.MathUtils.degToRad(view.pitch) + pitch, -0.85, 1.35), yaw, 0, "YXZ"));
    if (onFoot) turn.premultiply(new THREE.Quaternion().setFromRotationMatrix(this.interior.frame));
    this.settle(dt, eye, turn, walk);
    this.camera.quaternion.copy(turn);
    this.camera.position.copy(eye).add(this.pushed)
      .add(new THREE.Vector3(Math.sin(t * 71) * Math.sin(t * 43), Math.sin(t * 83 + 1) * Math.sin(t * 39), 0).multiplyScalar(rough));
    const [far, near] = SIGHT[aspect < 1 ? "tall" : "wide"];
    this.camera.fov = THREE.MathUtils.clamp(onFoot ? THREE.MathUtils.lerp(far, near, THREE.MathUtils.smoothstep(aimed, 0, 1)) : view.fov * zoom, 22, 96);
    this.camera.far = !onFoot ? 40 : this.interior.open ? 1300 : 220;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();

    if (walk) this.around(walk, dt, eye, yaw);

    // Light from outside
    const afoot = onFoot && !this.atBridge;
    const half = afoot ? SUN_REACH : room.half;
    if (this.half !== half) this.shadowBox(half);
    const sun = w.sunAt.clone().normalize().applyQuaternion(back);
    this.sun.target.position.copy(eye);
    this.sun.position.copy(eye).addScaledVector(sun, this.half * 2.5);
    this.sun.visible = w.sun.visible;
    this.sunlight.color.value.copy(w.sun.color).multiplyScalar(this.interior.sunny ? w.sun.intensity : 0);
    this.sunlight.around.value.copy(eye);
    this.sunlight.reach.value = afoot ? SUN_REACH : 1e3;
    this.shadowAge++;
    const shines = this.interior.sunny && w.sun.visible && w.sun.intensity > 0;
    if (shines && (sun.angleTo(this.sunWas) > 0.003 || (onFoot && eye.distanceTo(this.shadowAt) > 0.4) || (this.stirs && this.shadowAge >= STIR_EVERY))) {
      this.stirs = false;
      this.shadowAge = 0;
      this.sunWas.copy(sun);
      this.shadowAt.copy(eye);
      this.sun.shadow.needsUpdate = true;
    }
    // The Earth shines onto the bridge
    this.fill.position.copy(w.up).negate().applyQuaternion(back);
    this.fill.color.copy(w.earth);
    this.fill.groundColor.copy(DARK);
    this.fill.intensity = onFoot && !this.atBridge ? 0 : 0.16 + 0.5 * w.earthPower;

    // Red when somebody shoots; hits make the light flicker
    this.alert += ((this.data?.threatened ? 1 : 0) - this.alert) * (1 - Math.exp(-dt * 3));
    const beat = 0.75 + 0.25 * Math.sin(t * 3.2);
    const flicker = w.shake > 0.35 && Math.random() < w.shake * 0.5 ? 0.35 : 1;
    this.glow.red = this.alert * 0.85 * beat;
    this.glow.power = flicker * (1 - this.alert * 0.85 * (1 - beat));
    for (const [key, d] of displays) d.bright.value = flicker === 1 || key === "lamps" ? 1 : 0.4;

    const scene = { alert: this.alert, push: new THREE.Vector3(-w.thrust.z, -w.thrust.y, w.thrust.x), shake: w.shake, camera: this.camera, hurried: w.hurried, dressed: this.data?.dressed ?? 0, out: this.data?.out ?? 0 };
    if (this.atBridge && !this.without.people) crew.update(dt, scene);
    for (const { crew: c, group } of this.theirCrews) if (!this.without.people && c.group.visible && group.visible && group.parent?.visible) c.update(dt, { ...scene, alert: 0, dressed: 0, out: 0, push: new THREE.Vector3() });
    if (!this.atBridge) return;
    if (this.data) room.lever?.(this.data.engine);
    if (!this.without.displays) this.paint(displays);
  }

  /** Where up changes, the view turns over into the new one instead of jumping. */
  private settle(dt: number, at: THREE.Vector3, turn: THREE.Quaternion, walk?: Walk): void {
    const { slip, last, interior } = this;
    if (!walk || walk.foot.ride) {
      this.last = undefined;
      slip.left = 0;
      return;
    }
    const now = { place: interior.place, seated: walk.foot.seated, rides: walk.foot.trip !== undefined };
    if (last && now.rides && !last.rides) {
      // They sit down looking where the seat does; the way there is that of the eyes.
      slip.left = 1;
      slip.at.setScalar(0);
      slip.turn.copy(last.turn).multiply(turn.clone().invert());
    } else if (last && !now.rides && (last.place !== now.place || last.seated !== now.seated)) {
      const there = interior.placed(last.place);
      if (there) {
        // The old eyes, in the axes that the scene has now
        const m = interior.frame.clone().multiply(there).multiply(last.back);
        const was = last.at.clone().applyMatrix4(m);
        slip.left = was.distanceTo(at) < SLIP_MOST ? 1 : 0;
        slip.at.copy(was).sub(at);
        slip.turn.setFromRotationMatrix(m).multiply(last.turn).multiply(turn.clone().invert());
      }
    }
    slip.left = Math.max(0, slip.left - dt / SLIP_S);
    const share = THREE.MathUtils.smootherstep(slip.left, 0, 1);
    at.addScaledVector(slip.at, share);
    turn.premultiply(new THREE.Quaternion().slerp(slip.turn, share));
    this.last = { ...now, back: interior.back.clone(), at: at.clone(), turn: turn.clone() };
  }

  /** Eyes of somebody on foot, in the axes of the place. They stand up within a moment. */
  private eyes(w: Walk, dt: number): THREE.Vector3 {
    const { foot, at } = w;
    const { ride } = this.interior;
    if (ride) {
      const goal = new THREE.Vector3(ride.seat[0], ride.seat[1] + SEATED.up, ride.seat[2]).addScaledVector(new THREE.Vector3(-Math.sin(ride.looks), 0, -Math.cos(ride.looks)), SEATED.ahead);
      if (!this.seatIn) this.boards = { from: this.stood.clone(), done: 0 };
      this.seatIn = goal;
      this.door.set(ride.door[0], ride.door[1] + 1.6, ride.door[2]);
      this.standing = 1;
      return this.step(goal, dt);
    }
    if (this.seatIn) {
      this.boards = { from: this.seatIn, done: 0 };
      this.seatIn = undefined;
    }
    const speed = foot.adrift ? 0 : Math.hypot(foot.velocity.x, foot.velocity.z);
    this.stride += dt * (speed > 0.25 ? 5.2 + 1.5 * speed : 0);
    this.standing = Math.min(1, this.standing + dt / 0.7);
    const high = w.figure < 4 ? EYES.f : EYES.m;
    const rise = 1.2 + (high - 1.2) * THREE.MathUtils.smoothstep(this.standing, 0, 1);
    this.fallen = THREE.MathUtils.clamp(this.fallen + (foot.outS > 0 ? dt : -dt) / 0.6, 0, 1);
    const height = THREE.MathUtils.lerp(rise - SINK * foot.low, 0.3, THREE.MathUtils.smoothstep(this.fallen, 0, 1));
    this.floats = THREE.MathUtils.clamp(this.floats + (foot.adrift ? dt : -dt) / FLOAT_S, 0, 1);
    const stands = new THREE.Vector3(at.z, at.y + foot.upM + height + this.bob(w, speed, dt), -at.x);
    // On a ladder the weight goes from one side to the other, once for two rungs.
    this.climbs = THREE.MathUtils.clamp(this.climbs + (foot.climbsUp !== undefined ? dt : -dt) / 0.3, 0, 1);
    const swing = Math.sin((Math.PI * at.y) / LADDER.rung) * this.climbs;
    stands.z += 0.025 * swing;
    stands.y -= 0.07 * this.climbs + 0.012 * Math.abs(swing);
    // Afloat the head is right above the middle of the body, a little towards where it looks: so the core has it, too.
    const { yaw, pitch } = w;
    const sight = new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
    const afloat = new THREE.Vector3(at.z, at.y + 1, -at.x).addScaledVector(sight, 0.2);
    return this.stood.copy(this.step(stands.lerp(afloat, THREE.MathUtils.smoothstep(this.floats, 0, 1)), dt));
  }

  /** The head goes up and down with the hips (AP-88), only less: a neck makes up for some of it, and stomachs are thankful. */
  private bob({ bodies, ship, foot }: Walk, speed: number, dt: number): number {
    const own = foot.adrift || foot.climbsUp !== undefined ? undefined : bodies?.of(true, ship);
    if (!own || own.limp) return BOB * Math.min(1, speed / 1.5) * Math.sin(this.stride);
    const high = own.joints[1] - foot.upM;
    this.level += (high - this.level) * (1 - Math.exp(-3 * dt));
    return THREE.MathUtils.clamp(0.55 * (high - this.level), -0.04, 0.04);
  }

  /** On the way into a cabin or out of it: through its door, not through its wall. */
  private step(goal: THREE.Vector3, dt: number): THREE.Vector3 {
    const { boards } = this;
    if (!boards) return goal;
    boards.done += dt / SIT_S;
    if (boards.done >= 1) this.boards = undefined;
    const t = THREE.MathUtils.smootherstep(boards.done, 0, 1);
    return boards.from.clone().lerp(this.door, t).lerp(this.door.clone().lerp(goal, t), t);
  }

  /** Whoever has just burnt their way in comes along the hole to where they stand. */
  private through({ enters }: Walk, eye: THREE.Vector3): THREE.Vector3 {
    const way = enters && this.interior.way(enters.ship, enters.boat);
    if (!way) return eye;
    const t = THREE.MathUtils.smootherstep(enters.t, 0, 1);
    const bend = way.through.clone().addScaledVector(way.through.clone().sub(way.from).normalize(), 0.3);
    return way.from.clone().lerp(bend, t).lerp(bend.lerp(eye, t), t);
  }

  /** The gun in the player's hand: comes up, kicks and sinks. */
  private handle(w: Walk, dt: number): void {
    const g = this.weapon;
    const { foot } = w;
    const to = (from: number, goal: number, s: number) => THREE.MathUtils.clamp(goal, from - dt / s, from + dt / s);
    const pace = Math.hypot(foot.velocity.x, foot.velocity.z);
    g.pitch = w.pitch;
    g.stride = this.stride;
    g.aimed = to(g.aimed, foot.armed && foot.aimed && foot.loading === undefined ? 1 : 0, 0.16);
    g.lowered = to(g.lowered, pace > 4.9 ? 1 : 0, 0.22);
    g.kick = w.shots.some((s) => s.mine) ? 1 : g.kick * Math.exp(-dt * 13);
    g.loading = foot.loading;
  }

  /** Rooms, doors, people and lamps around the player. */
  private around(w: Walk, dt: number, eye: THREE.Vector3, looks: number): void {
    const { group, room } = this.now!;
    const floats = THREE.MathUtils.smoothstep(this.floats, 0, 1);
    this.interior.update(dt, { ...w, weapon: w.foot.armed ? this.weapon : undefined, floats, climbs: THREE.MathUtils.smoothstep(this.climbs, 0, 1), slips: this.slip.left > 0.3 || (this.boards !== undefined && this.boards.done < 0.85) }, w.foot.seated ? looks : w.yaw, eye, this.camera);
    this.lamps.stand(this.interior.persons.flatMap((g) => g.children.filter((p) => p.visible).map((p) => p.getWorldPosition(new THREE.Vector3()))));
    group.visible = this.interior.bridge;
    room.belts.visible = w.foot.seated;
    group.position.setFromMatrixPosition(this.interior.home);
    group.quaternion.setFromRotationMatrix(this.interior.home);
    group.updateMatrixWorld();
    const { seated } = w.foot;
    const half = seated || this.interior.bridge ? room.half : 20;
    if (half !== this.half) this.shadowBox(half);
  }

  /** One display in a picture, the one that has waited longest. */
  private paint(displays: Map<ScreenKey, Display>): void {
    if (!this.data) return;
    let next: { key: ScreenKey; late: number } | undefined;
    for (const key of KEYS) {
      if (!displays.has(key)) continue;
      const at = this.drawn.get(key);
      if (at === undefined) {
        displays.get(key)!.draw();
        this.drawn.set(key, this.time);
        continue;
      }
      const late = (this.time - at) / EVERY[key];
      if (late >= 1 && (!next || late > next.late)) next = { key, late };
    }
    if (!next) return;
    this.drawn.set(next.key, this.time);
    const says = SAYS[next.key]?.(this.data, this.time);
    if (says !== undefined && says === this.said.get(next.key)) return;
    if (says !== undefined) this.said.set(next.key, says);
    displays.get(next.key)!.draw();
  }

  /** Whether a window is open to this direction (axes of the world), or a wall is in the way. */
  open(way: THREE.Vector3, attitude: THREE.Quaternion): boolean {
    const dir = way.clone().normalize().applyQuaternion(attitude.clone().multiply(ROOM_TURN).invert());
    return new THREE.Raycaster(this.camera.position, dir).intersectObject(this.now!.room.glass).length > 0;
  }

  /** A bridge has too many nooks at the height of the eyes for a map of its floor. */
  get softened(): boolean {
    return !this.atBridge;
  }

  soften(share: number): void {
    this.lamps.soft.value = share;
  }

  /** Where the hologram stands in the picture: middle and width as shares of its height; undefined
   *  when the player looks elsewhere. */
  hologram(): { x: number; y: number; size: number } | undefined {
    const { at, size } = this.now!.room.holo;
    const seen = at.clone().applyMatrix4(this.camera.matrixWorldInverse);
    if (seen.z > -0.1) return undefined;
    const p = at.clone().project(this.camera);
    if (Math.abs(p.x) > 1.6 || Math.abs(p.y) > 1.6) return undefined;
    return { x: (p.x + 1) / 2, y: (1 - p.y) / 2, size: size / -seen.z / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) };
  }

  dispose(): void {
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.interior.dispose();
    this.theirCrews.forEach(({ crew }) => crew.dispose());
    this.others.forEach((free) => free());
    this.people.dispose();
    this.surfaces.dispose();
    for (const { free, displays, crew } of this.rooms.values()) {
      crew.dispose();
      free();
      for (const d of displays.values()) d.dispose();
    }
    this.lamps.dispose();
    this.sun.dispose();
  }
}
