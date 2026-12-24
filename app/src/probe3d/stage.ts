// `View` is what all node-material pictures share: renderer, effects, loop, frame statistics.
// `Stage` adds the ship with its flames above the Earth, for flight mode, fight and graphics
// probe; subclasses build their scene in `build` and move it in `frame`.
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { smaa } from "three/addons/tsl/display/SMAANode.js";
import {
  dot, exp, Fn, mix, normalize, normalView, pass, positionViewDirection, positionWorld,
  renderOutput, smoothstep, uniform, uv, vec3, vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";

import { ShipModel } from "@/core/sortie";

import { Backdrop, SUN_LIGHT } from "./backdrop";
import { buildMaterials, buildShip, type Materials } from "./models";
import { Plumes } from "./plumes";
import { AdaptiveScale, type FrameStats, frameStats, QUALITY, type QualityKey } from "./quality";
import { FLAME, lookOf, MOST_ENGINES, type ShipLook, Shipyard } from "./ships";
import { sceneOutputs } from "./normals";

/** The model has its nose along y, the core along x. */
export const MODEL_TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -Math.PI / 2);

export type LightKey = "day" | "dawn" | "night";

export interface StageInfo {
  /** What really draws: three.js falls back to WebGL 2 by itself. */
  backend: "WebGPU" | "WebGL 2";
  stats?: FrameStats;
  width: number;
  height: number;
  /** Share of the full resolution, 1 = all of it. */
  scale: number;
  drawCalls: number;
  triangles: number;
}

export interface ViewOptions {
  quality: QualityKey;
  /** Draw with WebGL 2 even where WebGPU works, to compare. */
  forceWebGL: boolean;
  onInfo: (info: StageInfo) => void;
  /** Something went wrong; `fatal` when nothing is drawn any more. */
  onProblem: (text: string, fatal: boolean) => void;
}

export interface StageOptions extends ViewOptions {
  textures: string;
  starsUrl: string;
  /** The name on a Kestrel; without one its class. */
  shipName?: string;
}

/** Light and place at the start; Sun and ground move on from there with the orbit. */
export interface Light {
  sun: THREE.Vector3;
  below: readonly [lat: number, lon: number, heading: number];
  stars: number;
  exposure: number;
  /** Light from the Earth below. */
  earth: string;
  earthPower: number;
  /** Lit windows; in daylight they hardly show. */
  windows: number;
  lamps: number;
}

export const LIGHTS: Record<LightKey, Light> = {
  day: {
    sun: new THREE.Vector3(0.62, 0.5, 0.4), earth: "#86a8dc", earthPower: 0.8,
    below: [43, 3, 266], stars: 0.12, exposure: 0.8, windows: 0.22, lamps: 0,
  },
  dawn: {
    sun: new THREE.Vector3(0.92, -0.32, -0.27), earth: "#4a5c94", earthPower: 0.75,
    below: [43, 3, 266], stars: 0.45, exposure: 1.2, windows: 2.2, lamps: 420,
  },
  night: {
    sun: new THREE.Vector3(-0.3, -0.9, 0.3), earth: "#2a3654", earthPower: 0.28,
    below: [47, 3, 270], stars: 1, exposure: 1.35, windows: 3, lamps: 550,
  },
};

/** How far the Earth's rim lies below the horizontal, degrees; 20 at 400 km. */
export const rimBelow = (heightKm: number): number => (Math.acos(6371 / (6371 + Math.max(0, heightKm))) * 180) / Math.PI;

/** Height of the Sun above the Earth's rim in degrees. */
export function sunHeight(sun: THREE.Vector3, up = UP, heightKm = 400): number {
  return (Math.asin(THREE.MathUtils.clamp(sun.dot(up), -1, 1)) * 180) / Math.PI + rimBelow(heightKm);
}

const UP = new THREE.Vector3(0, 1, 0);

/** Renderer, effects, the loop and frame statistics, without a scene of its own. */
export abstract class View {
  protected readonly gl: THREE.WebGPURenderer;
  protected readonly scene = new THREE.Scene();
  protected readonly camera = new THREE.PerspectiveCamera(45, 1, 0.4, 14_000);
  /** How far soft contact shadows reach, in m. */
  protected readonly contactRadius: number = 1.6;
  /** Whether there are surfaces for contact shadows at all; pictures of pure light have none. */
  protected readonly surfaces: boolean = true;
  private pipeline?: THREE.RenderPipeline;
  private readonly passes: { dispose(): void }[] = [];
  private readonly adaptive = new AdaptiveScale();
  private measuring?: { times: number[]; from: number; until: number; done: (s: FrameStats | undefined) => void };
  private readonly recent: number[] = [];
  private raf = 0;
  private last = 0;
  /** Seconds since the start, without pauses. */
  protected time = 0;
  private infoAt = 0;
  protected started = false;
  protected disposed = false;
  private readonly resize: ResizeObserver;

  constructor(protected readonly host: HTMLElement, protected readonly opt: ViewOptions) {
    const q = QUALITY[opt.quality];
    this.gl = new THREE.WebGPURenderer({
      // With effects the scene is drawn into a texture that has its own anti-aliasing.
      antialias: !q.bloom,
      forceWebGL: opt.forceWebGL,
      powerPreference: "high-performance",
      alpha: false,
    });
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.info.autoReset = false;
    this.gl.onDeviceLost = (info) => {
      cancelAnimationFrame(this.raf);
      if (!this.disposed) this.opt.onProblem(`Der Grafikchip hat aufgegeben: ${info.message || "Grund unbekannt"}`, true);
    };
    const canvas = this.gl.domElement;
    Object.assign(canvas.style, { display: "block", width: "100%", height: "100%", touchAction: "none" });
    host.appendChild(canvas);
    this.resize = new ResizeObserver(() => this.fit());
    // After the constructors of the subclass
    queueMicrotask(() => this.init().catch((e: unknown) => {
      if (!this.disposed) this.opt.onProblem(`Die Grafik startet nicht: ${String(e)}`, true);
    }));
  }

  /** Builds the scene, once the renderer runs. */
  protected abstract setUp(): void;
  /** Everything that moves, `dt` seconds later. */
  protected abstract step(dt: number): void;
  protected abstract tearDown(): void;

  private async init(): Promise<void> {
    await this.gl.init();
    if (this.disposed) {
      this.gl.dispose();
      return;
    }
    this.setUp();
    this.buildPipeline();
    this.resize.observe(this.host);
    this.fit();
    this.started = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  private buildPipeline(): void {
    const q = QUALITY[this.opt.quality];
    if (!q.bloom) return; // drawn straight to the screen
    const shadows = q.ambientOcclusion && this.surfaces;
    const scenePass = pass(this.scene, this.camera, { samples: shadows ? 0 : 4 });
    this.passes.push(scenePass);
    let image = scenePass.getTextureNode("output");
    let picture: THREE.Node<"vec4"> = image;
    if (shadows) {
      scenePass.setMRT(sceneOutputs());
      image = scenePass.getTextureNode("output");
      const contact = ao(scenePass.getTextureNode("depth"), scenePass.getTextureNode("normal"), this.camera);
      contact.resolutionScale = 0.5;
      contact.radius.value = this.contactRadius;
      this.passes.push(contact);
      picture = vec4(image.rgb.mul(mix(0.25, 1, contact.getTextureNode().r)), 1);
    }
    const glow = bloom(image, 0.32, 0.55, 1.6);
    this.passes.push(glow);
    const sum = vec4(picture.rgb.add(glow.rgb), 1);
    this.pipeline = new THREE.RenderPipeline(this.gl);
    if (shadows) {
      // Edges are smoothed on the finished picture, as it reaches the screen.
      this.pipeline.outputColorTransform = false;
      const smooth = smaa(renderOutput(sum));
      this.passes.push(smooth);
      this.pipeline.outputNode = smooth;
    } else this.pipeline.outputNode = sum;
  }

  /** Measures at full resolution for `seconds`; undefined when interrupted. */
  measure(seconds: number): Promise<FrameStats | undefined> {
    return new Promise((done) => {
      this.measuring?.done(undefined);
      this.adaptive.scale = 1;
      this.fit();
      // The first second is left out: new pipelines are compiled there.
      const from = performance.now() + 1000;
      this.measuring = { times: [], from, until: from + 1000 * seconds, done };
    });
  }

  /** Resolves with the first picture on the screen. */
  async ready(): Promise<void> {
    while (!this.disposed && this.recent.length < 3) await new Promise((r) => setTimeout(r, 50));
  }

  protected fit(): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w === 0 || h === 0 || this.disposed) return;
    const ratio = Math.min(window.devicePixelRatio || 1, QUALITY[this.opt.quality].maxPixelRatio);
    this.gl.setPixelRatio(ratio * this.adaptive.scale);
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private readonly loop = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const ms = now - this.last;
    this.last = now;
    const dt = Math.min(ms / 1000, 0.1);
    this.time += dt;
    this.count(ms, now);
    this.step(dt);
    this.gl.info.reset();
    if (this.pipeline) this.pipeline.render();
    else this.gl.render(this.scene, this.camera);
  };

  private count(ms: number, now: number): void {
    if (ms > 0) this.recent.push(ms);
    if (this.recent.length > 120) this.recent.shift();
    const m = this.measuring;
    if (m) {
      if (now > m.until) {
        this.measuring = undefined;
        m.done(frameStats(m.times.filter((t) => t < 1000)));
      } else if (now > m.from) m.times.push(ms);
    } else if (this.adaptive.frame(ms)) this.fit();
    if (now - this.infoAt < 500) return;
    this.infoAt = now;
    const size = this.gl.getDrawingBufferSize(new THREE.Vector2());
    this.opt.onInfo({
      backend: (this.gl.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "WebGPU" : "WebGL 2",
      stats: frameStats(this.recent),
      width: size.x,
      height: size.y,
      scale: this.adaptive.scale,
      drawCalls: this.gl.info.render.drawCalls,
      triangles: this.gl.info.render.triangles,
    });
  }

  dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resize.disconnect();
    this.measuring?.done(undefined);
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.tearDown();
    for (const p of this.passes) p.dispose();
    this.pipeline?.dispose();
    // Before init() has finished it cleans up itself.
    if (this.started) this.gl.dispose();
    this.gl.domElement.remove();
  }
}

/** Gas in sunlight. */
export interface Gas {
  readonly light: { value: THREE.Color };
  dispose(): void;
}

export abstract class Stage extends View {
  protected backdrop!: Backdrop;
  protected materials!: Materials;
  private freeMaterials?: () => void;
  protected readonly ship = new THREE.Group();
  /** The main engine: hot gas, much narrower than that of the thrusters. */
  private readonly plume = new Plumes([], FLAME, MOST_ENGINES);
  protected yard!: Shipyard;
  /** What the ship is. */
  protected look!: ShipLook;
  private body?: THREE.Group;
  /** All gas that the Sun lights up. */
  protected readonly gases: Gas[] = [this.plume];
  private thrust = 0;
  /** 0..1, where the flame of the main engine is going. */
  protected thrustGoal = 0;
  private readonly engineLight = new THREE.PointLight("#9cc4ff", 0, 70, 1.6);
  private readonly sun = new THREE.DirectionalLight("#fff", 1);
  private readonly earthshine = new THREE.HemisphereLight("#05070c", "#86a8dc", 1);
  protected readonly lamps: THREE.SpotLight[] = [];
  private environment?: THREE.RenderTarget;
  private shadowHalf = 0;
  private readonly haze = new THREE.Color();
  /** Away from the Earth and height in km, for all light. */
  protected readonly sky = { up: new THREE.Vector3(0, 1, 0), height: 400 };

  constructor(host: HTMLElement, protected override readonly opt: StageOptions) {
    super(host, opt);
  }

  /** Which class the ship is when the picture starts. */
  protected firstLook(): ShipLook {
    return lookOf(ShipModel.Kestrel);
  }

  /** Makes the ship one of this class. */
  protected dress(look: ShipLook): void {
    this.look = look;
    this.body?.removeFromParent();
    const { shipName } = this.opt;
    this.body = shipName !== undefined && look.model === ShipModel.Kestrel ? buildShip(this.materials, shipName) : this.yard.hull(look);
    this.ship.add(this.body);
    this.plume.place(look.engines, look.flame);
    this.engineLight.position.y = Math.min(...look.engines.map((e) => e.at.y)) - 4 * look.flame;
    this.engineLight.distance = 70 * look.flame;
  }

  /** Adds everything but ship, background, Sun and earthshine, and sets the first light. */
  protected abstract build(): void;
  /** Moves the scene and the camera by `dt` seconds. */
  protected abstract frame(dt: number): void;
  /** Point the shadow map is centred on and half its width in m. */
  protected abstract shadowArea(): { at: THREE.Vector3; half: number };

  protected setUp(): void {
    const q = QUALITY[this.opt.quality];
    this.backdrop = new Backdrop(this.opt.textures, this.opt.starsUrl, q.cloudDetail, (file) =>
      this.opt.onProblem(`Bild fehlt: ${file}`, false));
    this.scene.add(this.backdrop.group);
    const { materials, dispose } = buildMaterials(this.opt.quality === "low" ? 512 : 1024);
    this.materials = materials;
    this.freeMaterials = dispose;
    this.yard = new Shipyard(materials);
    this.ship.add(this.plume.mesh, this.engineLight);
    this.dress(this.firstLook());
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(q.shadowMap);
    this.scene.add(this.ship, this.sun, this.sun.target, this.earthshine);
    this.build();
  }

  protected step(dt: number): void {
    this.frame(dt);
    this.thrust += (this.thrustGoal - this.thrust) * Math.min(1, dt * 6);
    this.plume.update(() => (this.thrustGoal > 0.01 ? this.thrustGoal : 0), dt);
    this.engineLight.intensity = 900 * this.look.flame ** 2 * this.thrust;
    this.materials.red.emissiveIntensity = 26 * (this.time % 1.4 < 0.12 ? 1 : 0.06);
    this.backdrop.update(this.time, this.camera);
    this.shine();
    this.aimSun();
  }

  protected tearDown(): void {
    for (const g of this.gases) g.dispose();
    this.backdrop?.dispose();
    this.freeMaterials?.();
    this.environment?.dispose();
  }

  protected addLamp(at: THREE.Vector3, target: THREE.Vector3): void {
    const lamp = new THREE.SpotLight("#dbe8ff", 0, 180, 0.42, 0.6, 1.1);
    lamp.position.copy(at);
    lamp.target.position.copy(target);
    this.lamps.push(lamp);
    this.scene.add(lamp, lamp.target);
  }

  protected light(l: Light): void {
    this.backdrop.aim(...l.below, l.sun, l.stars);
    this.shades(l);
    this.buildEnvironment(l, l.sun.clone().normalize());
  }

  /** Everything about a light that costs nothing to change. */
  protected shades(l: Light): void {
    this.earthshine.position.copy(this.sky.up);
    this.backdrop.starlight = l.stars;
    this.earthshine.groundColor.set(l.earth);
    this.earthshine.intensity = l.earthPower;
    for (const lamp of this.lamps) lamp.intensity = l.lamps;
    this.materials.window.emissiveIntensity = l.windows;
    this.gl.toneMappingExposure = l.exposure;
  }

  /** Sunlight as it comes through or past the air at the rim: gone below it, red just above. */
  private shine(): void {
    const height = sunHeight(this.backdrop.sun.value, this.sky.up, this.sky.height);
    const up = THREE.MathUtils.smoothstep(height, -0.4, 0.8);
    this.sun.visible = up > 0;
    this.sun.intensity = SUN_LIGHT * up;
    this.sun.color.set("#ffb070").lerp(WHITE_SUN, THREE.MathUtils.smoothstep(height, 0, 9));
    // Gas scatters a small part of the light evenly.
    this.haze.copy(this.sun.color).multiplyScalar(0.2 * this.sun.intensity).addScalar(0.05);
    for (const g of this.gases) g.light.value.copy(this.haze);
  }

  /** What metal reflects: dark space, the lit Earth below, the glare of the Sun. */
  protected buildEnvironment(l: Light, dir: THREE.Vector3): void {
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
    const c = new THREE.Color(l.earth);
    const { up, height } = this.sky;
    // The rim of the Earth in the sphere of all directions
    const edge = -Math.sin(THREE.MathUtils.degToRad(rimBelow(height)));
    mat.colorNode = Fn(() => {
      const d = normalize(positionWorld);
      const y = dot(d, vec3(up.x, up.y, up.z));
      const down = smoothstep(edge + 0.06, edge - 0.08, y);
      const rim = smoothstep(edge - 0.1, edge - 0.01, y).mul(down);
      const sunny = exp(dot(d, vec3(dir.x, dir.y, dir.z)).sub(1).mul(260)).mul(sunHeight(dir, up, height) > 0 ? SUN_LIGHT * 3 : 0);
      const mottle = d.x.mul(17).sin().mul(d.z.mul(13).add(d.x.mul(5)).sin()).mul(0.35).add(0.9);
      return vec3(c.r, c.g, c.b).mul(l.earthPower).mul(down.mul(mottle).add(rim)).add(vec3(1, 0.95, 0.88).mul(sunny)).add(0.004);
    })();
    const room = new THREE.Scene();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), mat);
    room.add(ball);
    const generator = new THREE.PMREMGenerator(this.gl);
    const next = generator.fromScene(room, 0.01);
    this.environment?.dispose();
    this.environment = next;
    this.scene.environment = next.texture;
    generator.dispose();
    ball.geometry.dispose();
    mat.dispose();
  }

  private aimSun(): void {
    const { at, half } = this.shadowArea();
    this.sun.target.position.copy(at);
    this.sun.position.copy(at).addScaledVector(this.backdrop.sun.value, 300);
    if (half === this.shadowHalf) return;
    this.shadowHalf = half;
    const cam = this.sun.shadow.camera;
    cam.left = cam.bottom = -half;
    cam.right = cam.top = half;
    cam.near = 10;
    cam.far = 600;
    cam.updateProjectionMatrix();
    // Offsets against self-shadowing in proportion to the size of a texel.
    this.sun.shadow.normalBias = (3 * half) / this.sun.shadow.mapSize.x;
    this.sun.shadow.bias = -0.0003;
  }
}

const WHITE_SUN = new THREE.Color("#fff6ea");
