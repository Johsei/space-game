// The graphics probe (AP-11a): the ship in front of Hochwacht, 400 km above the Earth, to look
// at from all sides. It answers what WebGPU in a phone's browser can show and how fast. A stage
// set without physics or rules; the flight mode will take its positions from the core.
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { ao } from "three/addons/tsl/display/GTAONode.js";
import { smaa } from "three/addons/tsl/display/SMAANode.js";
import {
  dot, exp, Fn, mix, mrt, normalize, normalView, output, pass, positionViewDirection, positionWorld,
  renderOutput, smoothstep, uniform, uv, vec3, vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";

import { Backdrop, SUN_LIGHT } from "./backdrop";
import { buildMaterials, buildShip, buildStation, Debris, type Materials, SHIP_NOZZLE_Y, type Station } from "./models";
import { AdaptiveScale, type FrameStats, frameStats, QUALITY, type QualityKey } from "./quality";

export type LightKey = "day" | "dawn" | "night";
export type ViewKey = "ship" | "close" | "station";

export interface ProbeInfo {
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

export interface ProbeOptions {
  textures: string;
  starsUrl: string;
  shipName: string;
  quality: QualityKey;
  /** Draw with WebGL 2 even where WebGPU works, to compare. */
  forceWebGL: boolean;
  onInfo: (info: ProbeInfo) => void;
  /** Something went wrong; `fatal` when nothing is drawn any more. */
  onProblem: (text: string, fatal: boolean) => void;
}

interface Light {
  sun: THREE.Vector3;
  color: string;
  power: number;
  /** Light from the Earth below. */
  earth: string;
  earthPower: number;
  below: readonly [lat: number, lon: number, heading: number];
  stars: number;
  exposure: number;
  /** Lit windows; in daylight they hardly show. */
  windows: number;
  lamps: number;
}

// The Earth's rim is 20 degrees below the horizontal at 400 km.
const LIGHTS: Record<LightKey, Light> = {
  day: {
    sun: new THREE.Vector3(-0.55, 0.6, 0.22), color: "#fff6ea", power: SUN_LIGHT, earth: "#86a8dc", earthPower: 0.8,
    below: [23.5, -77, 20], stars: 0.12, exposure: 0.8, windows: 0.22, lamps: 0,
  },
  dawn: {
    sun: new THREE.Vector3(0.92, -0.322, -0.27), color: "#ffc184", power: 4.6, earth: "#4a5c94", earthPower: 0.75,
    below: [38, 4, 60], stars: 0.45, exposure: 1.3, windows: 2.2, lamps: 420,
  },
  night: {
    sun: new THREE.Vector3(-0.3, -0.9, 0.3), color: "#000000", power: 0, earth: "#2a3654", earthPower: 0.28,
    below: [45, 9, 40], stars: 1, exposure: 1.35, windows: 3, lamps: 550,
  },
};

const SHIP_AT = new THREE.Vector3(0, 0, 0);
const STATION_AT = new THREE.Vector3(122, 0, 0);

const VIEWS: Record<ViewKey, { target: THREE.Vector3; from: THREE.Vector3 }> = {
  ship: { target: new THREE.Vector3(-1, 0, 0), from: new THREE.Vector3(-88, 26, 50) },
  close: { target: new THREE.Vector3(17, 0, 0), from: new THREE.Vector3(10, 5.5, 17) },
  station: { target: new THREE.Vector3(112, 0, 0), from: new THREE.Vector3(-90, 66, 176) },
};

export class ProbeRenderer {
  private readonly gl: THREE.WebGPURenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(45, 1, 0.5, 14_000);
  private controls?: OrbitControls;
  private pipeline?: THREE.RenderPipeline;
  private readonly passes: { dispose(): void }[] = [];
  private backdrop?: Backdrop;
  private materials?: Materials;
  private freeMaterials?: () => void;
  private station?: Station;
  private debris?: Debris;
  private readonly ship = new THREE.Group();
  private readonly plume = new THREE.Group();
  private readonly thrust = uniform(0);
  private thrustGoal = 0;
  private readonly engineLight = new THREE.PointLight("#9cc4ff", 0, 70, 1.6);
  private readonly sun = new THREE.DirectionalLight("#fff", 1);
  private readonly earthshine = new THREE.HemisphereLight("#05070c", "#86a8dc", 1);
  private readonly lamps: THREE.SpotLight[] = [];
  private environment?: THREE.RenderTarget;
  private light: LightKey = "day";
  private readonly adaptive = new AdaptiveScale();
  private measuring?: { times: number[]; from: number; until: number; done: (s: FrameStats | undefined) => void };
  private readonly recent: number[] = [];
  private raf = 0;
  private last = 0;
  private time = 0;
  private infoAt = 0;
  private shadowHalf = 0;
  private started = false;
  private disposed = false;
  private readonly resize: ResizeObserver;

  constructor(private readonly host: HTMLElement, private readonly opt: ProbeOptions) {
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
    this.init().catch((e: unknown) => {
      if (!this.disposed) this.opt.onProblem(`Die Grafik startet nicht: ${String(e)}`, true);
    });
  }

  private async init(): Promise<void> {
    await this.gl.init();
    if (this.disposed) {
      this.gl.dispose();
      return;
    }
    const q = QUALITY[this.opt.quality];
    this.backdrop = new Backdrop(this.opt.textures, this.opt.starsUrl, q.cloudDetail, (file) =>
      this.opt.onProblem(`Bild fehlt: ${file}`, false));
    this.scene.add(this.backdrop.group);
    const { materials, dispose } = buildMaterials(this.opt.quality === "low" ? 512 : 1024);
    this.materials = materials;
    this.freeMaterials = dispose;

    this.ship.add(buildShip(materials, this.opt.shipName), this.plume, this.engineLight);
    this.buildPlume();
    this.engineLight.position.y = SHIP_NOZZLE_Y - 3;
    this.ship.position.copy(SHIP_AT);
    this.ship.rotation.set(0.5, 0, -Math.PI / 2, "ZXY"); // nose along +x, towards the station
    this.station = buildStation(materials);
    this.station.group.position.copy(STATION_AT);
    this.station.group.rotation.set(0, 0, Math.PI / 2); // docking port along -x, towards the ship
    this.debris = new Debris(materials, q.debris);
    this.scene.add(this.ship, this.station.group, this.debris.group);

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.setScalar(q.shadowMap);
    this.scene.add(this.sun, this.sun.target, this.earthshine);
    // Floodlights: one beside the docking port, one on a boom behind the ship.
    for (const at of [[STATION_AT.x - 40, 5, -9], [-70, 55, 75]] as const) {
      const lamp = new THREE.SpotLight("#dbe8ff", 0, 180, 0.42, 0.6, 1.1);
      lamp.position.set(at[0], at[1], at[2]);
      lamp.target.position.set(8, 0, 0);
      this.lamps.push(lamp);
      this.scene.add(lamp, lamp.target);
    }

    this.controls = new OrbitControls(this.camera, this.gl.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.07;
    this.controls.enablePan = false;
    this.controls.minDistance = 9;
    this.controls.maxDistance = 330;
    this.controls.rotateSpeed = 0.6;
    this.controls.autoRotateSpeed = 0.35;
    this.controls.autoRotate = true;
    this.controls.addEventListener("start", () => {
      this.controls!.autoRotate = false;
    });
    this.setView("ship");
    this.setLight(this.light);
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
    const scenePass = pass(this.scene, this.camera, { samples: q.ambientOcclusion ? 0 : 4 });
    this.passes.push(scenePass);
    let image = scenePass.getTextureNode("output");
    let picture: THREE.Node<"vec4"> = image;
    if (q.ambientOcclusion) {
      scenePass.setMRT(mrt({ output, normal: normalView }));
      image = scenePass.getTextureNode("output");
      const contact = ao(scenePass.getTextureNode("depth"), scenePass.getTextureNode("normal"), this.camera);
      contact.resolutionScale = 0.5;
      contact.radius.value = 1.6;
      this.passes.push(contact);
      picture = vec4(image.rgb.mul(mix(0.25, 1, contact.getTextureNode().r)), 1);
    }
    const glow = bloom(image, 0.32, 0.55, 1.6);
    this.passes.push(glow);
    const sum = vec4(picture.rgb.add(glow.rgb), 1);
    this.pipeline = new THREE.RenderPipeline(this.gl);
    if (q.ambientOcclusion) {
      // Edges are smoothed on the finished picture, as it reaches the screen.
      this.pipeline.outputColorTransform = false;
      const smooth = smaa(renderOutput(sum));
      this.passes.push(smooth);
      this.pipeline.outputNode = smooth;
    } else this.pipeline.outputNode = sum;
  }

  /** Exhaust in a vacuum: bright at the throat, spreading and fading fast. */
  private buildPlume(): void {
    const layer = (length: number, width: number, color: THREE.ColorRepresentation, power: number) => {
      const pts = Array.from({ length: 24 }, (_, i) => {
        const t = i / 23;
        return new THREE.Vector2(1.1 + width * Math.pow(t, 0.75), -length * t);
      });
      const mat = new THREE.MeshBasicNodeMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
      });
      const tint = new THREE.Color(color);
      mat.colorNode = Fn(() => {
        const t = uv().y; // 0 at the throat
        // Seen edge-on the shell looks thin at its rim: fade there for a soft outline.
        const facing = dot(normalize(normalView), positionViewDirection).abs();
        const flicker = positionWorld.x.mul(0.9).add(positionWorld.y).sin().mul(0.05).add(0.95);
        return vec3(tint.r, tint.g, tint.b).mul(exp(t.mul(-5.5))).mul(smoothstep(0, 1, facing).pow(1.6))
          .mul(smoothstep(1, 0.7, t)).mul(power).mul(this.thrust).mul(flicker);
      })();
      const mesh = new THREE.Mesh(new THREE.LatheGeometry(pts, 40), mat);
      mesh.position.y = SHIP_NOZZLE_Y + 4.6;
      this.plume.add(mesh);
    };
    layer(60, 16, "#5a86ff", 1.6);
    layer(34, 5, "#a9c8ff", 5);
    layer(14, 1.4, "#ffffff", 16);
    this.plume.visible = false;
  }

  setLight(key: LightKey): void {
    this.light = key;
    if (!this.backdrop) return;
    const l = LIGHTS[key];
    const dir = l.sun.clone().normalize();
    this.sun.color.set(l.color);
    this.sun.intensity = l.power;
    this.sun.visible = l.power > 0;
    this.earthshine.groundColor.set(l.earth);
    this.earthshine.intensity = l.earthPower;
    for (const lamp of this.lamps) lamp.intensity = l.lamps;
    this.materials!.window.emissiveIntensity = l.windows;
    this.gl.toneMappingExposure = l.exposure;
    this.backdrop.aim(...l.below, dir, l.stars);
    this.buildEnvironment(l, dir);
  }

  /** What metal reflects: dark space, the lit Earth below, the glare of the Sun. */
  private buildEnvironment(l: Light, dir: THREE.Vector3): void {
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
    const c = new THREE.Color(l.earth);
    mat.colorNode = Fn(() => {
      const d = normalize(positionWorld);
      const down = smoothstep(-0.28, -0.42, d.y);
      const rim = smoothstep(-0.44, -0.35, d.y).mul(down);
      const sunny = exp(dot(d, vec3(dir.x, dir.y, dir.z)).sub(1).mul(260)).mul(l.power * 3);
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

  setView(key: ViewKey): void {
    if (!this.controls) return;
    const v = VIEWS[key];
    // A narrow screen needs more distance to show the same width.
    const wide = Math.min(1, this.host.clientWidth / Math.max(1, this.host.clientHeight));
    const back = 1 + (key === "close" ? 0.9 : 1.25) * (1 - wide);
    this.controls.target.copy(v.target);
    this.camera.position.copy(v.target).addScaledVector(v.from, back);
    this.controls.autoRotate = true;
    this.controls.update();
  }

  setThrust(on: boolean): void {
    this.thrustGoal = on ? 1 : 0;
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

  private fit(): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w === 0 || h === 0 || this.disposed) return;
    const ratio = Math.min(window.devicePixelRatio || 1, QUALITY[this.opt.quality].maxPixelRatio);
    this.gl.setPixelRatio(ratio * this.adaptive.scale);
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** The shadow map covers what is in view, in steps so that it does not shimmer. */
  private aimSun(): void {
    const target = this.controls!.target;
    const distance = this.camera.position.distanceTo(target);
    const half = distance < 45 ? 26 : distance < 130 ? 60 : 165;
    const dir = this.backdrop!.sun.value;
    this.sun.target.position.copy(target);
    this.sun.position.copy(target).addScaledVector(dir, 300);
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

  private readonly loop = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.loop);
    const ms = now - this.last;
    this.last = now;
    const dt = Math.min(ms / 1000, 0.1);
    this.time += dt;
    this.count(ms, now);

    this.controls!.update(dt);
    this.thrust.value += (this.thrustGoal - this.thrust.value) * Math.min(1, dt * 3);
    this.plume.visible = this.thrust.value > 0.01;
    this.engineLight.intensity = 900 * this.thrust.value;
    const blink = this.time % 1.4 < 0.12 ? 1 : 0.06;
    this.materials!.red.emissiveIntensity = 26 * blink;
    this.station!.spin.rotation.y = this.time * 0.12;
    this.debris!.update(this.time);
    this.backdrop!.update(this.time, this.camera);
    this.aimSun();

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
    this.controls?.dispose();
    this.backdrop?.dispose();
    this.debris?.dispose();
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.freeMaterials?.();
    this.environment?.dispose();
    for (const p of this.passes) p.dispose();
    this.pipeline?.dispose();
    // Before init() has finished it cleans up itself.
    if (this.started) this.gl.dispose();
    this.gl.domElement.remove();
  }
}
