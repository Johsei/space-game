// The cockpit during a voyage (AP-16): cabin, displays, the hologram of the region and the real
// sky outside. Nothing here decides anything: positions come from the core through `sample` and
// `chart`, what the displays say from `setData`; taps are passed on through `onAct`.
import { float, Fn, fract, smoothstep, texture, uniform, uv, vec3 } from "three/tsl";
import * as THREE from "three/webgpu";

import type { CockpitData } from "@/cockpit/model";
import { type Blip, MAIN, ORDER_COLOR, paintLamps, paintMain, paintOrders, paintScope, paintShip, SIDE, STRIP, type Zone } from "@/cockpit/paint";
import type { ChartPoint, PlaceKey, RouteChartPoint } from "@/core/game";
import type { SceneSnapshot, Vec } from "@/core/scene";

import { SUN_LIGHT } from "./backdrop";
import { around, buildCabin, buildCabinMaterials, buildMascot, type Cabin, type CabinMat, DISPLAY, EYE, HOLO_AT, placeOnSlope, SWITCH_ANGLES } from "./cabin";
import { HOLO, holoCone, holoFloor, holoGlobe, HoloLabel, holoLine, holoMaterial, holoRing, holoShip } from "./holo";
import { Sky } from "./sky";
import { View, type ViewOptions } from "./stage";

export type LookKey = "out" | "console" | "ship" | "scope" | "holo";

export interface ChartData {
  places: Record<PlaceKey, ChartPoint>;
  ship: ChartPoint;
  route: RouteChartPoint[];
  contacts: ChartPoint[];
  destination?: PlaceKey;
  docked?: PlaceKey;
}

export interface CockpitOptions extends ViewOptions {
  textures: string;
  starsUrl: string;
  /** Moment to show, TDB seconds since J2000. */
  et: () => number;
  sample: (et: number) => SceneSnapshot;
  chart: (et: number) => ChartData | undefined;
  burning: (p: RouteChartPoint) => boolean;
  placeNames: Record<PlaceKey, string>;
  /** Distance in words, for the marks on the glass. */
  words: (m: number) => string;
  onAct: (action: string) => void;
  /** The player went to another view, or looks around freely. */
  onLook: (key: LookKey | undefined) => void;
}

const RAD = Math.PI / 180;
/** Metres per chart unit: Earth to Moon in the hologram. */
const HOLO_SCALE = 0.62;

/** A screen in the cabin with a canvas on it. */
class Display {
  readonly mesh: THREE.Mesh;
  readonly g: CanvasRenderingContext2D;
  zones: Zone[] = [];
  private readonly map: THREE.CanvasTexture;
  readonly bright = uniform(1);

  constructor(w: number, h: number, pw: number, ph: number, private readonly paint: (d: Display) => Zone[] | void) {
    const canvas = document.createElement("canvas");
    canvas.width = pw;
    canvas.height = ph;
    this.g = canvas.getContext("2d")!;
    this.map = new THREE.CanvasTexture(canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 8;
    const mat = new THREE.MeshBasicNodeMaterial();
    mat.colorNode = Fn(() => {
      const at = uv();
      const lines = fract(at.y.mul(ph / 6)).sub(0.5).abs().mul(0.12).add(0.94);
      // Thumb prints and a soft edge: it is a pane, not a sticker.
      const edge = smoothstep(0, 0.012, at.x).mul(smoothstep(1, 0.988, at.x)).mul(smoothstep(0, 0.018, at.y)).mul(smoothstep(1, 0.982, at.y));
      return texture(this.map, at).rgb.mul(lines).mul(edge).mul(1.45).mul(this.bright).add(vec3(0.002, 0.006, 0.009));
    })();
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  }

  draw(): void {
    this.zones = this.paint(this) ?? [];
    this.map.needsUpdate = true;
  }

  dispose(): void {
    this.map.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

const v3 = (v: Vec) => new THREE.Vector3(v.x, v.y, v.z);
const mixVec = (a: Vec, b: Vec, t: number): Vec => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t });

export class CockpitRenderer extends View {
  protected override readonly contactRadius = 0.12;
  private materials!: Record<CabinMat, THREE.MeshStandardMaterial>;
  private freeMaterials?: () => void;
  private cabin!: Cabin;
  private sky!: Sky;
  private readonly sun = new THREE.DirectionalLight("#fff", 0);
  private readonly fill = new THREE.HemisphereLight("#8fb4ff", "#0a0c10", 0.2);
  private readonly glows: Record<"main" | "side1" | "side2" | "holo" | "roof", THREE.PointLight> = {
    main: new THREE.PointLight("#54c4ff", 0.5, 2.2, 1.8),
    side1: new THREE.PointLight("#54c4ff", 0.3, 1.8, 1.8),
    side2: new THREE.PointLight("#54c4ff", 0.3, 1.8, 1.8),
    holo: new THREE.PointLight("#3aa8ff", 0.8, 2.6, 1.8),
    roof: new THREE.PointLight("#ffe2bd", 1, 4, 1.7),
  };
  private dimmed = false;
  private displays!: Record<"main" | "ship" | "scope" | "lamps" | "orders", Display>;
  private data?: CockpitData;
  private painted = "";
  private blips: Blip[] = [];
  private readonly rings: THREE.Mesh[] = [];
  private mascot!: THREE.Group;
  private readonly hang = new THREE.Vector3(0.1, -1, 0);
  private readonly hangSpeed = new THREE.Vector3();
  private cord!: THREE.Mesh;
  private readonly motes = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.0011), new THREE.MeshStandardMaterial({ color: "#fff", roughness: 1 }), 90);
  private readonly holo = new THREE.Group();
  private readonly holoTable = new THREE.Group();
  private holoSpin = 0;
  private holoShipMark!: THREE.Mesh;
  private holoPulse!: THREE.Mesh;
  private readonly holoPlaces = new Map<PlaceKey, { dot: THREE.Mesh; label: HoloLabel }>();
  private readonly holoEarth = new HoloLabel(0.036);
  private readonly holoMoon = new HoloLabel(0.036);
  private holoGoal!: THREE.Mesh;
  private holoRoute: THREE.Mesh[] = [];
  private routeKey = "";
  private readonly holoContacts: THREE.Mesh[] = [];
  private readonly orbitRings = new Map<PlaceKey, THREE.Mesh>();
  private readonly lines = {
    ahead: holoMaterial("#7cc4ff", 1.3), burn: holoMaterial(HOLO.burn, 1.7), past: holoMaterial("#2f6f9c", 0.6), dim: holoMaterial(HOLO.dim, 0.55),
    mark: holoMaterial("#bfe6ff", 1.4), ship: holoMaterial(HOLO.ship, 1.8), goal: holoMaterial("#ffffff", 1.5), other: holoMaterial("#c9a56a", 0.9),
  };
  private readonly glassMarks = new Map<string, { label: HoloLabel; ring: THREE.Mesh }>();
  private a?: SceneSnapshot;
  private b?: SceneSnapshot;
  private readonly attitude = new THREE.Quaternion();
  private attitudeSet = false;
  private chartAt = 0;
  private look: LookKey | undefined = "out";
  /** Free look on top of the chosen view. */
  private readonly turn = { yaw: 0, pitch: 0 };
  private readonly eye = { at: EYE.clone(), yaw: 0, pitch: 0, fov: 78 };
  private eyeSet = false;
  private pulling?: number;
  private pull = 0;
  private lastEt = 0;
  private thrust = 0;
  private environment?: THREE.RenderTarget;

  constructor(host: HTMLElement, protected override readonly opt: CockpitOptions) {
    super(host, opt);
    this.camera.near = 0.04;
    this.camera.far = 9_000;
    this.listen();
  }

  protected setUp(): void {
    this.gl.toneMappingExposure = 0.95;
    const { materials, dispose } = buildCabinMaterials(this.opt.quality === "low" ? 512 : 1024);
    this.materials = materials;
    this.freeMaterials = dispose;
    this.cabin = buildCabin(materials);
    this.sky = new Sky(this.opt.textures, this.opt.starsUrl, (file) => this.opt.onProblem(`Bild fehlt: ${file}`, false));
    this.scene.add(this.sky.group, this.cabin.group, this.cabin.glass);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(this.opt.quality === "low" ? 1024 : 2048);
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -2.4;
    cam.right = cam.top = 2.4;
    cam.near = 1;
    cam.far = 12;
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.006;
    this.sun.shadow.radius = 2;
    this.scene.add(this.sun, this.sun.target, this.fill);
    this.glows.main.position.set(0, 0.98, -0.72);
    this.glows.side1.position.copy(around(41, 0.72, 0.98));
    this.glows.side2.position.copy(around(-41, 0.72, 0.98));
    this.glows.holo.position.copy(HOLO_AT).add(new THREE.Vector3(0, 0.2, 0));
    this.glows.roof.position.set(0, 2.15, -0.25);
    this.scene.add(...Object.values(this.glows));

    this.buildDisplays();
    this.buildHolo();
    this.buildMotion();
    this.surround();
  }

  private buildDisplays(): void {
    const d = () => this.data!;
    const blink = () => this.time % 1 < 0.55;
    this.displays = {
      main: new Display(DISPLAY.main.w, DISPLAY.main.h, MAIN.w, MAIN.h, (x) => paintMain(x.g, d(), blink())),
      ship: new Display(DISPLAY.ship.w, DISPLAY.ship.h, SIDE.w, SIDE.h, (x) => paintShip(x.g, d())),
      scope: new Display(DISPLAY.scope.w, DISPLAY.scope.h, SIDE.w, SIDE.h, (x) => paintScope(x.g, d(), this.blips, (this.time / 5) % 1)),
      lamps: new Display(0.5, 0.0333, STRIP.w, STRIP.h, (x) => paintLamps(x.g, d(), blink())),
      orders: new Display(0.325, 0.036, 1000, 110, (x) => paintOrders(x.g, 1000, 110, d().orders)),
    };
    for (const key of ["main", "ship", "scope"] as const) placeOnSlope(this.displays[key].mesh, DISPLAY[key].angle, DISPLAY[key].out);
    const lamps = this.displays.lamps.mesh;
    lamps.position.copy(around(0, 0.996, 0.945));
    lamps.lookAt(EYE);
    const orders = this.displays.orders.mesh;
    const middle = (SWITCH_ANGLES[0] + SWITCH_ANGLES[4]) / 2;
    orders.position.copy(around(middle, 0.768, 0.5815));
    orders.rotation.set(-1.0, middle * RAD, 0, "YXZ");
    for (const x of Object.values(this.displays)) this.scene.add(x.mesh);
    for (const a of SWITCH_ANGLES) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.0235, 0.0022, 8, 32), new THREE.MeshBasicMaterial({ color: "#fff" }));
      ring.position.copy(around(a, 0.695, 0.5605));
      ring.rotation.set(0.2 - Math.PI / 2, a * RAD, 0, "YXZ");
      this.rings.push(ring);
      this.scene.add(ring);
    }
  }

  private buildHolo(): void {
    const s = HOLO_SCALE;
    this.holo.position.copy(HOLO_AT);
    const loader = new THREE.TextureLoader();
    const land = loader.load(`${this.opt.textures}/earth-land.png`);
    const moonMap = loader.load(`${this.opt.textures}/moon.jpg`);
    this.maps.push(land, moonMap);
    const floor = holoFloor(0.34);
    floor.position.y = 0.034;
    const cone = holoCone(0.19, 0.4, 0.26);
    cone.position.y = 0.03;
    this.holo.add(floor, cone, this.holoTable);
    this.holoTable.position.y = 0.3;
    const earth = holoGlobe(0.06 * s, land, HOLO.land);
    earth.name = "earth";
    const moon = holoGlobe(0.034 * s, moonMap, HOLO.moon);
    moon.name = "moon";
    this.holoTable.add(earth, moon);
    this.holoShipMark = holoShip(0.027);
    this.holoPulse = holoRing(1, 0.05, this.lines.ship.mat);
    this.holoGoal = holoRing(0.0125, 0.0011, this.lines.goal.mat);
    this.holoTable.add(this.holoShipMark, this.holoPulse, this.holoGoal, this.holoEarth.sprite, this.holoMoon.sprite);
    this.holoEarth.set("Erde");
    this.holoMoon.set("Mond");
    for (const key of ["highwatch", "moorings", "fulcrum", "selene"] as const) {
      const dotMesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.0048), this.lines.mark.mat);
      const label = new HoloLabel(0.036);
      label.set(this.opt.placeNames[key]);
      this.holoPlaces.set(key, { dot: dotMesh, label });
      this.holoTable.add(dotMesh, label.sprite);
    }
    for (let i = 0; i < 14; i++) {
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.0026), this.lines.other.mat);
      c.visible = false;
      this.holoContacts.push(c);
      this.holoTable.add(c);
    }
    this.holo.traverse((o) => {
      if (o instanceof THREE.Mesh) o.renderOrder = 10;
    });
    this.scene.add(this.holo);
  }
  private readonly maps: THREE.Texture[] = [];

  private buildMotion(): void {
    this.mascot = buildMascot(this.materials);
    this.cord = new THREE.Mesh(new THREE.CylinderGeometry(0.0011, 0.0011, 1, 5), this.materials.orange);
    this.scene.add(this.mascot, this.cord);
    this.motes.frustumCulled = false;
    this.scene.add(this.motes);
  }

  /** What polished parts reflect: the dim cabin with its light strips. */
  private surround(): void {
    const room = new THREE.Scene();
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
    mat.colorNode = Fn(() => {
      const at = uv();
      const strip = smoothstep(0.03, 0.0, at.y.sub(0.86).abs()).mul(1.6);
      const console = smoothstep(0.06, 0.0, at.y.sub(0.34).abs()).mul(0.5);
      return vec3(1, 0.93, 0.82).mul(strip).add(vec3(0.2, 0.6, 1).mul(console)).add(float(0.035));
    })();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(5, 32, 24), mat);
    room.add(ball);
    const generator = new THREE.PMREMGenerator(this.gl);
    this.environment = generator.fromScene(room, 0.02);
    this.scene.environment = this.environment.texture;
    this.scene.environmentIntensity = 0.7;
    generator.dispose();
    ball.geometry.dispose();
    mat.dispose();
  }

  // --- what the screen tells the cockpit ----------------------------------------------------

  setData(d: CockpitData): void {
    this.data = d;
    this.painted = "";
  }

  /** Bright cabin or red night light. */
  setDimmed(on: boolean): void {
    this.dimmed = on;
  }

  goTo(key: LookKey): void {
    this.look = key;
    this.turn.yaw = this.turn.pitch = 0;
    this.opt.onLook(key);
  }

  // --- fingers ------------------------------------------------------------------------------

  private pick(x: number, y: number): THREE.Raycaster {
    const r = this.gl.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2), this.camera);
    return ray;
  }

  private near(ray: THREE.Raycaster, at: THREE.Vector3, reach: number): boolean {
    return ray.ray.distanceToPoint(at) < reach;
  }

  private leverAt(): THREE.Vector3 {
    return this.cabin.lever.grip.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.07, 0));
  }

  private listen(): void {
    const canvas = this.gl.domElement;
    let down: { id: number; x: number; y: number; sx: number; sy: number; moved: boolean; on: "look" | "holo" | "lever" } | undefined;
    canvas.addEventListener("pointerdown", (e) => {
      if (down || !this.started || !this.data) return;
      canvas.setPointerCapture(e.pointerId);
      const ray = this.pick(e.clientX, e.clientY);
      const on = this.data.leverReady && this.near(ray, this.leverAt(), 0.055) ? "lever"
        : this.look === "holo" ? "holo" : "look";
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, on };
      if (on === "lever") this.pulling = this.pull;
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!down || e.pointerId !== down.id) return;
      const dx = e.clientX - down.x;
      const dy = e.clientY - down.y;
      down.x = e.clientX;
      down.y = e.clientY;
      if (Math.hypot(e.clientX - down.sx, e.clientY - down.sy) > 8) down.moved = true;
      if (down.on === "lever") this.pulling = THREE.MathUtils.clamp((down.sy - e.clientY) / 90, 0, 1);
      else if (down.moved && down.on === "holo") this.holoSpin += dx * 0.009;
      else if (down.moved) {
        const k = (this.camera.fov * RAD) / canvas.clientHeight;
        this.turn.yaw += dx * k * 1.15;
        this.turn.pitch += dy * k * 1.15;
        this.opt.onLook(undefined);
      }
    });
    const up = (e: PointerEvent) => {
      if (!down || e.pointerId !== down.id) return;
      const d = down;
      down = undefined;
      if (d.on === "lever") {
        if (this.pulling! > 0.9) this.opt.onAct("depart");
        this.pulling = undefined;
        return;
      }
      if (!d.moved && e.type === "pointerup") this.tap(e.clientX, e.clientY);
    };
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
  }

  private tap(x: number, y: number): void {
    const ray = this.pick(x, y);
    const zone = (d: Display) => {
      const hit = ray.intersectObject(d.mesh)[0];
      if (!hit?.uv) return undefined;
      const { x: u, y: v } = hit.uv;
      return { zone: d.zones.find((z) => u >= z.x && u <= z.x + z.w && 1 - v >= z.y && 1 - v <= z.y + z.h) };
    };
    // Switches first: they are small and stand in front of the displays.
    for (const [i, ring] of this.rings.entries()) {
      if (this.near(ray, ring.position, 0.032)) return this.opt.onAct(`order:${i}`);
    }
    if (this.near(ray, this.leverAt(), 0.05)) return this.opt.onAct("lever");
    const main = zone(this.displays.main);
    if (main) {
      if (main.zone) this.opt.onAct(main.zone.action);
      else if (this.look !== "console") this.goTo("console");
      return;
    }
    for (const key of ["ship", "scope"] as const) {
      if (zone(this.displays[key])) return this.goTo(this.look === key ? "out" : key);
    }
    const centre = HOLO_AT.clone().add(new THREE.Vector3(0, 0.28, 0));
    if (this.near(ray, centre, 0.23)) return this.goTo(this.look === "holo" ? "out" : "holo");
    if (this.near(ray, this.mascot.position, 0.07)) {
      this.hangSpeed.add(new THREE.Vector3(Math.random() - 0.5, 0.2, -0.8).multiplyScalar(3));
      return this.opt.onAct("mascot");
    }
    if (this.look !== "out") this.goTo("out");
  }

  // --- every picture ------------------------------------------------------------------------

  protected step(dt: number): void {
    const et = this.opt.et();
    const jump = Math.abs(et - this.lastEt) > 2;
    this.lastEt = et;
    const s = this.between(et, jump);
    if (s.ship) this.outside(s, dt);
    this.moveCamera(dt);
    this.paintDisplays();
    if (performance.now() - this.chartAt > (jump ? 40 : 400)) {
      this.chartAt = performance.now();
      this.placeHolo(et);
    }
    this.moveHolo(dt);
    this.moveParts(dt);
  }

  /** The state at `et`: between two samples a second apart, or a sample of its own while the
   *  player scrolls through time. */
  private between(et: number, jump: boolean): SceneSnapshot {
    if (jump) {
      this.a = this.b = undefined;
      return this.opt.sample(et);
    }
    if (!this.a || !this.b || et > this.b.et || et < this.a.et) {
      this.a = this.b && et >= this.b.et && et < this.b.et + 1 ? this.b : this.opt.sample(et);
      this.b = this.opt.sample(this.a.et + 1);
    }
    const { a, b } = this;
    const t = THREE.MathUtils.clamp((et - a.et) / (b.et - a.et), 0, 1);
    return {
      ...a, et,
      bodies: a.bodies.map((x, i) => ({
        ...x, position: mixVec(x.position, b.bodies[i].position, t), primeMeridian: mixVec(x.primeMeridian, b.bodies[i].primeMeridian, t),
      })),
      places: a.places.map((x, i) => ({ ...x, position: mixVec(x.position, b.places[i].position, t) })),
      ship: a.ship && b.ship && { ...a.ship, position: mixVec(a.ship.position, b.ship.position, t), nose: mixVec(a.ship.nose, b.ship.nose, t) },
    };
  }

  private outside(s: SceneSnapshot, dt: number): void {
    const ship = s.ship!;
    const from = ship.position;
    const rel = (p: Vec) => new THREE.Vector3(p.x - from.x, p.y - from.y, p.z - from.z);
    // The core gives the nose; how the ship is rolled around it is free. Near a planet it flies
    // with the planet overhead, like the Shuttle did: that is where the windows are.
    const nose = v3(ship.nose).normalize();
    const bodies = s.bodies.filter((b) => b.key === "earth" || b.key === "moon").map((b) => ({ at: rel(b.position), r: b.equatorialRadiusM }));
    bodies.sort((p, q) => p.at.length() / p.r - q.at.length() / q.r);
    const near = bodies[0].at.clone().normalize();
    const close = THREE.MathUtils.smoothstep(bodies[0].r / bodies[0].at.length(), 0.03, 0.3);
    const side = new THREE.Vector3().crossVectors(nose, near).normalize();
    const north = new THREE.Vector3(0, 0, 1);
    const up = north.multiplyScalar(1 - close).addScaledVector(near, 0.55 * close).addScaledVector(side, 0.8 * close);
    if (ship.dockedAt) {
      // Docked, the core knows no attitude: turn towards the planet for the view.
      nose.applyAxisAngle(side, 24 * RAD * close);
    }
    const right = new THREE.Vector3().crossVectors(nose, up);
    if (right.lengthSq() < 1e-6) right.set(1, 0, 0);
    right.normalize();
    up.crossVectors(right, nose);
    const goal = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, nose.clone().negate())).invert();
    if (!this.attitudeSet) this.attitude.copy(goal);
    else this.attitude.slerp(goal, 1 - Math.exp(-dt * 2.5));
    this.attitudeSet = true;

    const sky = this.sky.update(s, from, this.attitude, this.camera, dt);
    const sunDir = sky.sun.clone().applyQuaternion(this.attitude);
    this.sun.position.copy(sunDir).multiplyScalar(6).add(EYE);
    this.sun.target.position.copy(EYE);
    this.sun.visible = sky.sunlight > 0.01;
    this.sun.intensity = SUN_LIGHT * 1.15 * sky.sunlight;
    this.sun.color.set("#ff9a5c").lerp(new THREE.Color("#fff4e6"), sky.sunlight);
    // Light from the planet comes from where it stands.
    const shine = sky.near.fill * sky.near.lit;
    this.fill.position.copy(sky.near.dir).applyQuaternion(this.attitude);
    this.fill.color.set(sky.near.key === "earth" ? "#9cc0ff" : "#d8d4cc");
    this.fill.intensity = 0.14 + 1.1 * shine;
    this.thrust = ship.accelerationMPerS2;

    // Marks on the glass: where things are, and how far.
    const seen = new Set<string>();
    const mark = (key: string, name: string, at: THREE.Vector3, far?: number, ring = false) => {
      seen.add(key);
      let m = this.glassMarks.get(key);
      if (!m) {
        m = { label: new HoloLabel(0.095, ring ? "#7dffb0" : "#a9d8ef"), ring: new THREE.Mesh(new THREE.RingGeometry(0.058, 0.064, 32), holoMaterial("#7dffb0", 1).mat) };
        m.label.sprite.material.depthTest = true;
        m.label.sprite.renderOrder = 4;
        m.ring.renderOrder = 4;
        this.glassMarks.set(key, m);
        this.scene.add(m.label.sprite, m.ring);
      }
      const dir = at.clone().normalize().applyQuaternion(this.attitude);
      m.ring.visible = ring;
      m.ring.position.copy(this.camera.position).addScaledVector(dir, 5);
      m.ring.quaternion.copy(this.camera.quaternion);
      m.label.set(far === undefined ? name : `${name} ${this.opt.words(far)}`);
      m.label.sprite.position.copy(m.ring.position).add(new THREE.Vector3(0, ring ? 0.13 : -0.14, 0).applyQuaternion(this.camera.quaternion));
      m.label.sprite.visible = m.ring.position.y > 0.4;
    };
    const names: [string, string][] = [["moon", "Mond"], ["earth", "Erde"], ["venus", "Venus"], ["mars", "Mars"], ["jupiter", "Jupiter"], ["saturn", "Saturn"]];
    for (const [key, name] of names) {
      const b = s.bodies.find((x) => x.key === key)!;
      const at = rel(b.position);
      const moonOrEarth = key === "moon" || key === "earth";
      const d = at.length();
      // Too big for a label at its middle, or hidden behind the near body
      const behind = bodies.some((x) => x.at.length() < d * 0.99 && x.at.angleTo(at) < Math.asin(Math.min(1, x.r / x.at.length())));
      if (behind || b.equatorialRadiusM / d > 0.12) continue;
      mark(key, name, at, moonOrEarth ? d - b.equatorialRadiusM : undefined);
    }
    if (this.goal) {
      const p = s.places.find((x) => x.key === this.goal)!;
      const at = rel(p.position);
      if (at.length() > 5_000) mark("goal", this.opt.placeNames[this.goal], at, at.length(), true);
    }
    for (const [key, m] of this.glassMarks) if (!seen.has(key)) m.label.sprite.visible = m.ring.visible = false;

    this.blips = s.contacts.map((c) => {
      const at = rel(c.position);
      const d = at.length();
      const local = at.applyQuaternion(this.attitude);
      const flat = Math.hypot(local.x, local.z) || 1;
      const r = THREE.MathUtils.clamp(Math.log10(Math.max(d, 1e4) / 1e4) / 4.6, 0.06, 0.97);
      return { id: c.id, x: (local.x / flat) * r, y: (-local.z / flat) * r };
    });
  }
  private goal?: PlaceKey;

  /** The view that fills the picture with something `w` wide, `h` high at `at`, facing `out`. */
  private facing(at: THREE.Vector3, out: THREE.Vector3, w: number, h: number, fov: number) {
    const v = Math.tan((fov * RAD) / 2);
    const dist = Math.max(h / 2 / v, w / 2 / (v * this.camera.aspect));
    const from = at.clone().addScaledVector(out, dist);
    const d = at.clone().sub(from);
    return { at: from, yaw: Math.atan2(-d.x, -d.z), pitch: Math.asin(d.y / d.length()), fov };
  }

  private seat(): { at: THREE.Vector3; yaw: number; pitch: number; fov: number } {
    const tall = this.camera.aspect < 1;
    if (this.look === "console") {
      const at = around(0, 0.83, 0.66);
      return this.facing(at, new THREE.Vector3(0, 0.62, 0.72).normalize(), 0.52, 0.47, 50);
    }
    if (this.look === "ship" || this.look === "scope") {
      const m = this.displays[this.look].mesh;
      const out = new THREE.Vector3(0, 0, 1).applyQuaternion(m.quaternion);
      return this.facing(m.position, out, 0.43, 0.4, 50);
    }
    if (this.look === "holo") {
      return this.facing(HOLO_AT.clone().add(new THREE.Vector3(0, 0.26, 0)), new THREE.Vector3(0, 0.62, 0.8).normalize(), 0.66, 0.92, 50);
    }
    return { at: EYE, yaw: 0, pitch: (tall ? -1.5 : -10) * RAD, fov: tall ? 76 : 64 };
  }

  private moveCamera(dt: number): void {
    const want = this.seat();
    const k = this.eyeSet ? 1 - Math.exp(-dt * 5) : 1;
    this.eyeSet = true;
    const e = this.eye;
    e.at.lerp(want.at, k);
    e.yaw += (want.yaw - e.yaw) * k;
    e.pitch += (want.pitch - e.pitch) * k;
    e.fov += (want.fov - e.fov) * k;
    this.turn.yaw = THREE.MathUtils.clamp(e.yaw + this.turn.yaw, -2.4, 2.4) - e.yaw;
    this.turn.pitch = THREE.MathUtils.clamp(e.pitch + this.turn.pitch, -1.15, 1.2) - e.pitch;
    // The engine shakes the seat a little.
    const g = Math.min(1, Math.abs(this.thrust) / 9.8);
    const shake = g > 0 ? 0.0009 * (0.4 + g) : 0;
    const t = this.time;
    this.camera.position.copy(e.at).add(new THREE.Vector3(Math.sin(t * 71) * shake, Math.sin(t * 83 + 1) * shake, 0));
    this.camera.rotation.set(e.pitch + this.turn.pitch, e.yaw + this.turn.yaw, 0, "YXZ");
    if (Math.abs(this.camera.fov - e.fov) > 0.01) {
      this.camera.fov = e.fov;
      this.camera.updateProjectionMatrix();
    }
    this.camera.updateMatrixWorld();
  }

  private paintDisplays(): void {
    if (!this.data) return;
    const half = Math.floor(this.time * 2);
    const key = `${half}`;
    // The scope turns and moves; the rest is drawn when something changed.
    const tick = Math.floor(this.time * 10);
    if (tick !== this.scopeAt && this.inView(this.displays.scope.mesh)) {
      this.scopeAt = tick;
      this.displays.scope.draw();
    }
    if (this.painted === "") {
      for (const d of Object.values(this.displays)) d.draw();
    } else if (this.painted !== key && this.data.alarm) {
      this.displays.main.draw();
      this.displays.lamps.draw();
    }
    this.painted = key;
    this.data.orders.forEach((r, i) => {
      (this.rings[i].material as THREE.MeshBasicMaterial).color.set(ORDER_COLOR[r]).multiplyScalar(1.3);
      const goal = [40, 0, -40][r] * RAD;
      const knob = this.cabin.knobs[i];
      knob.rotation.y += (goal - knob.rotation.y) * 0.25;
    });
  }
  private scopeAt = -1;

  private inView(o: THREE.Object3D): boolean {
    this.frustum.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(this.camera.projectionMatrix, this.camera.matrixWorldInverse));
    return this.frustum.intersectsObject(o);
  }
  private readonly frustum = new THREE.Frustum();

  private placeHolo(et: number): void {
    const c = this.opt.chart(et);
    this.holo.visible = c !== undefined;
    if (!c) return;
    const at = (p: ChartPoint, y = 0) => new THREE.Vector3(p.x * HOLO_SCALE, y, (0.46 - p.y) * HOLO_SCALE);
    this.goal = c.destination;
    this.holoTable.getObjectByName("earth")!.position.copy(at({ x: 0, y: 0 }));
    this.holoTable.getObjectByName("moon")!.position.copy(at({ x: 0, y: 1 }));
    this.holoEarth.sprite.position.copy(at({ x: 0, y: -0.125 }));
    this.holoMoon.sprite.position.copy(at({ x: -0.15, y: 1 }));
    const earthAt = at({ x: 0, y: 0 });
    for (const [key, p] of this.holoPlaces) {
      const pos = at(c.places[key]);
      p.dot.position.copy(pos);
      p.label.sprite.position.copy(pos).add(key === "selene" ? new THREE.Vector3(0.1, 0, 0) : key === "fulcrum" ? new THREE.Vector3(0.09, 0, 0) : new THREE.Vector3(0, 0, -0.035));
      // In orbit around the Earth the names would lie on each other: only where it matters.
      p.label.sprite.visible = key !== "highwatch" || c.destination === key || c.docked === key;
      const centre = key === "selene" ? at({ x: 0, y: 1 }) : key === "fulcrum" ? undefined : earthAt;
      if (!centre || this.orbitRings.has(key)) continue;
      const ring = holoRing(pos.distanceTo(centre), 0.0007, this.lines.dim.mat);
      ring.renderOrder = 10;
      this.orbitRings.set(key, ring);
      ring.position.copy(centre);
      this.holoTable.add(ring);
    }
    const ship = at(c.ship);
    this.holoShipMark.position.copy(ship);
    this.holoPulse.position.copy(ship);
    this.holoGoal.visible = c.destination !== undefined;
    if (c.destination) this.holoGoal.position.copy(at(c.places[c.destination]));
    this.holoContacts.forEach((m, i) => {
      const p = c.contacts[i];
      m.visible = p !== undefined && Math.hypot(p.x - c.ship.x, p.y - c.ship.y) > 0.03;
      if (p) m.position.copy(at(p));
    });

    // The route: what lies behind, burning, coasting. Drawn anew when a point has been passed.
    const first = c.route[0];
    const done = c.route.findIndex((p) => p.atEt >= et);
    const key = first ? `${first.atEt} ${done}` : "";
    if (c.route.length > 1) {
      const next = c.route[Math.max(done, 1)] ?? c.route.at(-1)!;
      const heading = at(next).sub(ship);
      if (heading.lengthSq() > 1e-8) this.holoShipMark.lookAt(this.holoShipMark.getWorldPosition(new THREE.Vector3()).sub(heading.applyQuaternion(this.holoTable.getWorldQuaternion(new THREE.Quaternion()))));
    }
    if (key === this.routeKey) return;
    this.routeKey = key;
    for (const m of this.holoRoute) {
      this.holoTable.remove(m);
      m.geometry.dispose();
    }
    this.holoRoute = [];
    let run: THREE.Vector3[] = [];
    let kind = "";
    const flush = () => {
      const m = holoLine(run, kind === "past" ? 0.0009 : 0.0014, this.lines[kind as "past" | "burn" | "ahead"]?.mat);
      if (!m) return;
      m.renderOrder = 10;
      this.holoRoute.push(m);
      this.holoTable.add(m);
    };
    for (const p of c.route) {
      const now = p.atEt < et ? "past" : this.opt.burning(p) ? "burn" : "ahead";
      const here = at(p);
      if (now !== kind) {
        if (kind) {
          run.push(here);
          flush();
        }
        run = [];
        kind = now;
      }
      run.push(here);
    }
    flush();
  }

  private moveHolo(dt: number): void {
    const swing = this.look === "holo" ? 0 : Math.sin(this.time * 0.13) * 0.22;
    if (this.look !== "holo") this.holoSpin += (0 - this.holoSpin) * (1 - Math.exp(-dt * 1.5));
    this.holoTable.rotation.y = this.holoSpin + swing;
    this.holoTable.rotation.x = 0.85;
    this.holoTable.getObjectByName("earth")!.rotation.y = this.time * 0.12;
    const beat = (this.time * 0.8) % 1;
    this.holoPulse.scale.setScalar(0.006 + 0.022 * beat);
    this.lines.ship.strength.value = 2.2 * (1 - beat);
  }

  private moveParts(dt: number): void {
    const { lever } = this.cabin;
    const ready = this.data?.leverReady === true;
    this.pull += ((this.pulling ?? 0) - this.pull) * (1 - Math.exp(-dt * (this.pulling === undefined ? 7 : 25)));
    lever.pull(this.pull);
    lever.lamp.emissive.set(ready ? "#5dff9d" : "#ff3a26");
    lever.lamp.emissiveIntensity = ready ? 2 + 2 * Math.sin(this.time * 4) : 0.5;

    // Cabin light: warm and dim, red at night, amber pulse while a question waits.
    const alarm = this.data?.alarm !== undefined;
    const beat = 0.5 + 0.5 * Math.sin(this.time * 3);
    const roof = this.glows.roof;
    roof.color.set(this.dimmed ? "#ff3b22" : "#ffe2bd");
    roof.intensity = this.dimmed ? 0.3 : 2.6;
    this.materials.strip.emissive.set(alarm ? "#ffae4a" : this.dimmed ? "#ff4a30" : "#3fb6ff");
    this.materials.strip.emissiveIntensity = (this.dimmed ? 0.5 : 1.5) * (alarm ? 0.4 + beat : 1);
    this.materials.white.emissiveIntensity = this.dimmed ? 0.25 : 3.2;
    this.materials.white.emissive.set(this.dimmed ? "#ff5a3a" : "#fff1da");
    this.glows.main.color.set(alarm ? "#ffae4a" : "#54c4ff");
    this.glows.main.intensity = (this.dimmed ? 0.26 : 0.6) * (alarm ? 0.7 + beat : 1);
    this.glows.side1.intensity = this.glows.side2.intensity = this.dimmed ? 0.14 : 0.26;
    this.glows.holo.intensity = this.dimmed ? 0.5 : 1.1;
    for (const d of Object.values(this.displays)) d.bright.value = this.dimmed ? 0.62 : 1;

    // The little figure: a weight on a string. Thrust pulls it aft, without thrust it drifts.
    const hook = around(-15.8, 1.63, 1.93);
    const g = Math.abs(this.thrust) / 9.8;
    const t = this.time;
    const drift = new THREE.Vector3(Math.sin(t * 0.21) * 0.5, -0.75 + 0.3 * Math.sin(t * 0.17), Math.cos(t * 0.13) * 0.4);
    const target = g > 0.005 ? new THREE.Vector3(0.03 * Math.sin(t * 5), -0.05, 1) : drift.normalize();
    const stiff = g > 0.005 ? 3 + 18 * Math.min(1, g) : 0.5;
    this.hangSpeed.addScaledVector(target.sub(this.hang), stiff * dt).multiplyScalar(Math.exp(-dt * (g > 0.005 ? 1.2 : 0.7)));
    this.hang.addScaledVector(this.hangSpeed, dt).normalize();
    this.mascot.position.copy(hook).addScaledVector(this.hang, 0.27);
    this.mascot.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), this.hang)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.6 * Math.sin(t * 0.3)));
    this.cord.position.copy(hook).addScaledVector(this.hang, 0.13);
    this.cord.scale.y = 0.27;
    this.cord.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), this.hang);

    const m = new THREE.Matrix4();
    for (let i = 0; i < this.motes.count; i++) {
      const f = (k: number, s: number) => ((((i * k + t * s) % 1) + 1) % 1) - 0.5;
      this.motes.setMatrixAt(i, m.makeTranslation(
        f(0.7549, 0.0013) * 2.4 + 0.05 * Math.sin(t * 0.3 + i), 1.35 + f(0.5698, 0.0017) * 1.7, -0.7 + f(0.3820, g > 0.005 ? 0.02 + 0.05 * g : 0.0011) * 2));
    }
    this.motes.instanceMatrix.needsUpdate = true;
  }

  protected tearDown(): void {
    this.sky?.dispose();
    this.freeMaterials?.();
    this.environment?.dispose();
    for (const d of Object.values(this.displays ?? {})) d.dispose();
    for (const t of this.maps) t.dispose();
    for (const { label } of [...this.holoPlaces.values(), ...this.glassMarks.values()]) label.dispose();
    this.holoEarth.dispose();
    this.holoMoon.dispose();
    this.motes.dispose();
  }
}
