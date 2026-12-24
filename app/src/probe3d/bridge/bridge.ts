// The bridge in flight (AP-33): the room of the player's ship around the camera, laid over the
// true picture of what is outside. It has a scene of its own in the ship's axes, true to size, with
// its own light; Sun and Earth shine in from where they stand. The displays show the same state as
// the gauges on the screen (flight/bridge-data.ts).
import * as THREE from "three/webgpu";

import { ShipModel } from "@/core/sortie";
import type { BridgeData } from "@/flight/bridge-data";

import { buildCabinMaterials, type CabinMat, cabinReflections } from "../cabin";
import { Display } from "../display";
import { holoCone } from "../holo";
import { People } from "../people/person";
import { QUALITY, type QualityKey } from "../quality";
import type { ShipLook } from "../ships";
import type { Inner } from "../stage";
import { albatross } from "./albatross";
import { Crew } from "./crew";
import { heron } from "./heron";
import { kestrel } from "./kestrel";
import { H, type Ink, PAINT, type ScreenKey, W } from "./paint";
import type { Mats, Room } from "./parts";

interface Style {
  build: (m: Mats) => Room;
  tint: Partial<Record<CabinMat, string>>;
  ink: Ink;
  /** What the crew wears. */
  cloth: string;
}

/** Every class has colours of its own: paint, light strips, displays. */
const STYLES: Record<ShipModel, Style> = {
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
const SHARP: Record<QualityKey, number> = { low: 0.45, medium: 0.6, high: 0.75, ultra: 1 };
const RED_ALERT = new THREE.Color("#ff3a22");

/** From the room's axes (x starboard, y up, z aft) to the ship's (x nose, y up, z starboard). */
export const ROOM_TURN = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
  new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0)));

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
  private readonly lamps: THREE.PointLight[] = [];
  private readonly reflections: THREE.RenderTarget;
  private readonly people: People;
  private readonly rooms = new Map<ShipModel, Aboard>();
  private now?: Aboard & { model: ShipModel };
  private data?: BridgeData;
  private readonly drawn = new Map<ScreenKey, number>();
  private readonly sunWas = new THREE.Vector3();
  private readonly pushed = new THREE.Vector3();
  private time = 0;
  private alert = 0;

  constructor(gl: THREE.WebGPURenderer, private readonly quality: QualityKey) {
    this.reflections = cabinReflections(gl);
    this.people = new People(QUALITY[quality].texels);
    this.scene.environment = this.reflections.texture;
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(quality === "low" ? 1024 : 2048);
    this.sun.shadow.autoUpdate = false;
    this.scene.add(this.sun, this.sun.target, this.fill);
    // Always the same number, or every material would be compiled anew for another ship.
    for (let i = 0; i < 5; i++) {
      const lamp = new THREE.PointLight("#fff", 0, 4, 1.8);
      this.lamps.push(lamp);
      this.scene.add(lamp);
    }
  }

  get room(): Room {
    return this.now!.room;
  }

  /** Goes aboard a ship of this class. */
  board(look: ShipLook): void {
    if (this.now?.model === look.model) return;
    const { model } = look;
    let own = this.rooms.get(model);
    if (!own) {
      const { build, tint, ink, cloth } = STYLES[model];
      const { materials, dispose } = buildCabinMaterials(QUALITY[this.quality].texels, tint);
      const room = build(materials);
      const k = SHARP[this.quality];
      const displays = new Map<ScreenKey, Display>();
      const group = new THREE.Group();
      group.add(room.group, room.glass);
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
      const crew = new Crew(this.people, room.crew, cloth, room.tall.eye, room.sights, this.quality, () => (this.sun.shadow.needsUpdate = true));
      group.add(crew.group);
      own = { room, group, free: dispose, displays, crew };
      this.rooms.set(model, own);
      this.scene.add(group);
    }
    for (const [key, r] of this.rooms) r.group.visible = key === model;
    this.now = { ...own, model };
    const { ambient, half, lamps } = own.room;
    this.scene.environmentIntensity = ambient;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -half;
    cam.right = cam.top = half;
    cam.near = half * 0.2;
    cam.far = half * 5;
    cam.updateProjectionMatrix();
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = (3 * half) / this.sun.shadow.mapSize.x;
    this.lamps.forEach((lamp, i) => {
      const l = lamps[i];
      if (!l) return;
      lamp.position.set(...l.at);
      lamp.distance = l.reach;
    });
    this.sunWas.set(0, 0, 0);
    this.drawn.clear();
  }

  setData(d: BridgeData): void {
    this.data = d;
  }

  /** `yaw` and `pitch` as the player looks around; the camera outside takes over the result. */
  update(dt: number, w: Weather, yaw: number, pitch: number, zoom: number, aspect: number): void {
    const { room, displays, crew } = this.now!;
    this.time += dt;
    const back = w.attitude.clone().multiply(ROOM_TURN).invert();

    // The view from the seat: pressed back by the engine, shaken by hits
    const view = aspect < 1 ? room.tall : room.wide;
    const goal = new THREE.Vector3(w.thrust.z, w.thrust.y, -w.thrust.x).multiplyScalar(-0.0016).clampLength(0, 0.07);
    this.pushed.lerp(goal, 1 - Math.exp(-dt * 5));
    const rough = 0.00035 * w.thrust.length() / 10 + 0.02 * w.shake * w.shake;
    const t = this.time;
    const eye = new THREE.Vector3(...view.eye);
    this.camera.position.copy(eye).add(this.pushed)
      .add(new THREE.Vector3(Math.sin(t * 71) * Math.sin(t * 43), Math.sin(t * 83 + 1) * Math.sin(t * 39), 0).multiplyScalar(rough));
    this.camera.rotation.set(THREE.MathUtils.clamp(THREE.MathUtils.degToRad(view.pitch) + pitch, -1.35, 1.35), yaw, 0, "YXZ");
    this.camera.fov = THREE.MathUtils.clamp(view.fov * zoom, 22, 96);
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();

    // Light from outside
    const sun = w.sunAt.clone().normalize().applyQuaternion(back);
    this.sun.target.position.copy(eye);
    this.sun.position.copy(eye).addScaledVector(sun, room.half * 2.5);
    this.sun.color.copy(w.sun.color);
    this.sun.visible = w.sun.visible;
    this.sun.intensity = w.sun.intensity;
    if (sun.angleTo(this.sunWas) > 0.003) {
      this.sunWas.copy(sun);
      this.sun.shadow.needsUpdate = true;
    }
    this.fill.position.copy(w.up).negate().applyQuaternion(back);
    this.fill.color.copy(w.earth);
    this.fill.intensity = 0.16 + 0.5 * w.earthPower;

    // Red when somebody shoots; hits make the light flicker
    this.alert += ((this.data?.threatened ? 1 : 0) - this.alert) * (1 - Math.exp(-dt * 3));
    const beat = 0.75 + 0.25 * Math.sin(t * 3.2);
    const flicker = w.shake > 0.35 && Math.random() < w.shake * 0.5 ? 0.35 : 1;
    this.lamps.forEach((lamp, i) => {
      const l = room.lamps[i];
      if (!l) {
        lamp.intensity = 0;
        return;
      }
      // Lamps at the displays keep their colour.
      const share = l.reach > 3 || room.half < 3 ? this.alert * 0.85 : 0;
      lamp.color.set(l.color).lerp(RED_ALERT, share);
      lamp.intensity = l.power * flicker * (1 - share + share * beat);
    });
    for (const [key, d] of displays) d.bright.value = flicker === 1 || key === "lamps" ? 1 : 0.4;

    crew.update(dt, { alert: this.alert, push: new THREE.Vector3(-w.thrust.z, -w.thrust.y, w.thrust.x), shake: w.shake, camera: this.camera, hurried: w.hurried });
    if (this.data) room.lever?.(this.data.engine);
    this.paint(displays);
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
    displays.get(next.key)!.draw();
    this.drawn.set(next.key, this.time);
  }

  /** Whether a window is open to this direction (axes of the world), or a wall is in the way. */
  open(way: THREE.Vector3, attitude: THREE.Quaternion): boolean {
    const dir = way.clone().normalize().applyQuaternion(attitude.clone().multiply(ROOM_TURN).invert());
    return new THREE.Raycaster(this.camera.position, dir).intersectObject(this.now!.room.glass).length > 0;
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
    this.people.dispose();
    for (const { free, displays, crew } of this.rooms.values()) {
      crew.dispose();
      free();
      for (const d of displays.values()) d.dispose();
    }
    this.reflections.dispose();
    this.sun.dispose();
  }
}
