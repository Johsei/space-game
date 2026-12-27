// `View` is what all node-material pictures share: renderer, effects, loop, frame statistics.
// `Stage` adds the ship with its flames above the Earth, for flight mode, fight and graphics
// probe; subclasses build their scene in `build` and move it in `frame`.
import {
  clamp, dot, exp, Fn, int, mix, normalize, pass, positionGeometry, positionWorld,
  renderOutput, screenUV, smoothstep, step, texture, textureSize, uniform, uv, vec2, vec3, vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";

import { ShipModel } from "@/core/sortie";

import { Backdrop, SUN_LIGHT } from "./backdrop";
import { BEHIND, chip, granted, inSight, isSafari, noteLoss, Queue } from "./chip";
import { contactOf } from "./contact";
import { gauge, type Gauge } from "./gauge";
import { cinema } from "./lens";
import { Afar, FULL, HULL, PLAIN } from "./far";
import { forget } from "./kit";
import { buildMaterials, buildShip, type Materials } from "./models";
import { Plumes } from "./plumes";
import type { Bench } from "@/perf/bench";
import { hitches, watchChip } from "./hitches";
import { type Profile, tryOut } from "./profile";
import { AdaptiveScale, type FrameStats, frameStats, longest, qualityOf, type QualityKey, type Wait } from "./quality";
import { FLAME, lookOf, MOST_ENGINES, type ShipLook, Shipyard } from "./ships";
import { sceneOutputs } from "./normals";
import { Ready } from "./ready";
import { Shade, SUN_M } from "./shade";
import { asOnScreen, enlarged, glow, normalsOf, smooth, thriftyShadow, Wide } from "./thrift";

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
  /** Time of the scripts for a picture, ms. */
  scripts: number;
}

export interface ViewOptions {
  quality: QualityKey;
  /** Every pixel of the screen is drawn, however long it takes. */
  full?: boolean;
  /** What a test of this device has found, see `tryOut`. */
  profile?: Pick<Profile, "scale" | "bare">;
  /** Draw with WebGL 2 even where WebGPU works, to compare. */
  forceWebGL: boolean;
  onInfo: (info: StageInfo) => void;
  /** Something went wrong; `fatal` when nothing is drawn any more. */
  onProblem: (text: string, fatal: boolean) => void;
  /** This level is too much for the device, even at a low resolution. `hopeless`: so much that nobody
   *  can fly. Each comes at most once. */
  onStrain?: (hopeless: boolean) => void;
  /** The graphics chip has dropped the picture. Answers whether a new one is on its way; if not, it
   *  is a problem like any other. */
  onLost?: () => boolean;
}

export interface StageOptions extends ViewOptions {
  textures: string;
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
    below: [43, 3, 266], stars: 0.4, exposure: 0.8, windows: 0.22, lamps: 0,
  },
  dawn: {
    sun: new THREE.Vector3(0.92, -0.32, -0.27), earth: "#4a5c94", earthPower: 0.75,
    below: [43, 3, 266], stars: 0.75, exposure: 1.2, windows: 2.2, lamps: 420,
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

/** A room around the camera with a light of its own. Its camera looks the same way as the one outside. */
export interface Inner {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  /** How bright it is drawn, whatever the light outside asks for. */
  readonly exposure: number;
  readonly contactRadius: number;
  /** Its soft shadows were worked out beforehand (inside/floors.ts); `soften` says how much it should show of them: all where
   *  the picture has none of its own. */
  readonly softened: boolean;
  soften(share: number): void;
}

/** Where a small second picture lies over the first, CSS pixels. */
export interface Inset {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Nothing in the picture counts as brighter: white is 1, the Sun itself far above. */
const BRIGHTEST = 60;

/** So long a new picture waits for the memory of the one before it, ms. */
const FREEING_MS = 500;

/** So long the pictures of a room stay after it was left, s: whoever goes back and forth does not wait for new ones. */
const KEPT_S = 30;
/** Right after the start much is still being made ready: that says nothing about the pace, s. */
const SETTLES_S = 3;
/** Contact shadows come and go in this time, s. */
const FADE_S = 0.8;
/** A room takes so many times as long as the view from outside, on phones that were measured. */
const ROOM = 1.6;
/** The test of the device draws for so long at a time, ms. */
const TRY_MS = 110;

/** Parts of a room that are prepared in one picture. */
const PARTS_AT_ONCE = 3;

/** Only the smoothed picture is kept, not the four samples it was made of. */
const FORGETFUL = { storeMultisampledColorBuffer: false, storeMultisampledDepthBuffer: false };

/** A step between the scene and the screen; three.js lets it draw when a picture needs it. */
type Drawer = { dispose(): void; updateBefore: (...a: never[]) => unknown };

/** What three.js keeps of the graphics chip, one of the two. */
interface Chip {
  backend: { device?: GPUDevice; gl?: WebGL2RenderingContext };
}

/** Renderer, effects, the loop and frame statistics, without a scene of its own. */
export abstract class View implements Bench {
  protected readonly gl: THREE.WebGPURenderer;
  protected readonly scene = new THREE.Scene();
  protected readonly camera = new THREE.PerspectiveCamera(45, 1, 0.4, 14_000);
  /** How far soft contact shadows reach, in m. */
  protected readonly contactRadius: number = 1.6;
  /** Whether there are surfaces for contact shadows at all; pictures of pure light have none. */
  protected readonly surfaces: boolean = true;
  private pipeline?: THREE.RenderPipeline;
  private scenePass?: ReturnType<typeof pass>;
  /** The room the camera sits in, and the picture with it. */
  private inner?: Inner;
  private room?: { of: Inner; pass: ReturnType<typeof pass> };
  private walls?: THREE.Mesh;
  private readonly innerPower = uniform(1);
  /** 1 while the camera is in the room. */
  private readonly within = uniform(0);
  /** The scene is hidden, and its picture is already empty. */
  private empty = false;
  /** A camera of its own for a small picture of the same scene over the first one; whoever shows it points it. */
  protected readonly second = new THREE.PerspectiveCamera(58, 1.4, 0.1, 14_000);
  private readonly inset = {
    target: new THREE.RenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, ...FORGETFUL }), place: uniform(new THREE.Vector4(0, 0, 1, 1)), on: uniform(0),
    turn: 0, at: undefined as Inset | undefined,
  };
  private rehearsal?: { inner: Inner; known: WeakSet<THREE.Object3D>; at: number; now: boolean; done: boolean };
  /** What comes after the scenes; made anew when a room is added. */
  private finishing: { dispose(): void }[] = [];
  /** Those of them that can be left out, see `parts`. */
  private readonly steps = new Map<string, Drawer[]>();
  /** Only `burst` draws. */
  private halted = false;
  private scripts = 0;
  /** The same for the last picture. */
  private took = 0;
  private readonly adaptive: AdaptiveScale;
  /** The scene is drawn in this share of the pixels of the screen, along each side. */
  private share = 1;
  /** Off only to measure what it costs. */
  private readonly sharp = uniform(true, "bool");
  /** 0 while the contact shadows are left out to keep up. */
  private readonly contactShare = uniform(1);
  /** When the room was left, s of `time`. */
  private leftAt?: number;
  /** Of the picture before it is enlarged. */
  private readonly drawnSize = new THREE.Vector2();
  private told = 0;
  private measuring?: { times: number[]; waits: Wait[]; from: number; until: number; done: (s: FrameStats | undefined) => void };
  private readonly recent: number[] = [];
  private raf = 0;
  private last = 0;
  private pictures = 0;
  /** Seconds since the start, without pauses. */
  protected time = 0;
  private infoAt = 0;
  protected started = false;
  protected disposed = false;
  /** The graphics chip has given up. */
  private gone = false;
  private readonly queue = new Queue();
  private skippedAt = 0;
  private readonly resize: ResizeObserver;

  constructor(protected readonly host: HTMLElement, protected readonly opt: ViewOptions) {
    this.camera.layers.enable(FULL);
    this.adaptive = new AdaptiveScale(opt.full ? 1 : undefined, opt.full ? 1 : opt.profile?.scale);
    this.gl = new THREE.WebGPURenderer({
      // The scene is drawn into a texture that has its own anti-aliasing.
      antialias: false,
      forceWebGL: opt.forceWebGL,
      powerPreference: "high-performance",
      alpha: false,
      // Only finished pictures reach the screen.
      depth: false,
    });
    this.gl.toneMapping = THREE.ACESFilmicToneMapping;
    this.gl.shadowMap.enabled = true;
    this.gl.shadowMap.type = THREE.PCFShadowMap;
    this.gl.info.autoReset = false;
    this.gl.onDeviceLost = (info) => this.lose(info.message);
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
  /** Something else covers the picture: nothing is drawn, and nothing of it counts as slow. */
  protected get resting(): boolean {
    return false;
  }
  protected rest(_dt: number): void {}

  /** When the last picture was put away, ms. A phone frees its memory a moment later. */
  private static freedAt = -1e9;

  private async init(): Promise<void> {
    await new Promise((r) => setTimeout(r, Math.max(0, View.freedAt + FREEING_MS - performance.now())));
    if (!this.opt.forceWebGL) await granted((navigator as { gpu?: Parameters<typeof granted>[0] }).gpu, isSafari(navigator.userAgent));
    if (this.disposed) return;
    await this.gl.init();
    if (this.disposed) {
      this.gl.dispose();
      return;
    }
    // three.js keeps quiet when the reason is "destroyed", but that is also what Chromium says when
    // its graphics process has gone: the picture stood still, and nobody noticed.
    const { device } = this.gl.backend as { device?: { lost: Promise<{ message: string }> } };
    void device?.lost.then((info) => this.lose(info.message));
    chip.backend = this.backend;
    if (device) {
      chip.had = true;
      watchChip(device as unknown as GPUDevice);
    }
    this.setUp();
    this.compose();
    this.resize.observe(this.host);
    this.fit();
    this.started = true;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  /** Nothing is drawn any more, for whatever reason. */
  private lose(message: string): void {
    if (this.disposed || this.gone) return;
    this.gone = true;
    noteLoss(message, this.halted);
    cancelAnimationFrame(this.raf);
    if (!this.opt.onLost?.()) this.opt.onProblem(`Der Grafikchip gibt immer wieder auf: ${message || "Grund unbekannt"}. Lade die Seite neu.`, true);
  }

  private own<T extends { dispose(): void }>(name: string, step: T): T {
    this.finishing.push(step);
    const all = this.steps.get(name);
    if (all) all.push(step as unknown as Drawer);
    else this.steps.set(name, [step as unknown as Drawer]);
    return step;
  }

  private get shadowed(): boolean {
    return qualityOf(this.opt.quality).ambientOcclusion && this.surfaces;
  }

  /** The picture of a scene, drawn while `needed` says so. */
  private passOf(scene: THREE.Scene, camera: THREE.PerspectiveCamera, needed: (frame: THREE.NodeFrame) => boolean): ReturnType<typeof pass> {
    const made = pass(scene, camera, this.shadowed ? { samples: 0 } : { samples: 4, ...FORGETFUL });
    if (this.shadowed) made.setMRT(sceneOutputs());
    const draw = made.updateBefore.bind(made);
    made.updateBefore = (frame) => (needed(frame) ? draw(frame) : undefined);
    return made;
  }

  /** Soft shadows where surfaces meet: how much light is left. */
  private contact(of: ReturnType<typeof pass>, camera: THREE.PerspectiveCamera, radius: number, needed: () => boolean) {
    const { cinema: fine } = qualityOf(this.opt.quality);
    const contact = contactOf(of, normalsOf(of), camera, fine ? 6 : undefined);
    contact.resolutionScale = fine ? 1 : 0.5;
    contact.radius.value = radius;
    const draw = contact.updateBefore.bind(contact);
    // In a room whose view stands still every second picture is enough: only people move there, and slowly.
    const seen = { at: new THREE.Matrix4(), lens: new THREE.Matrix4(), skipped: true };
    contact.updateBefore = (frame) => {
      if (!needed() || this.contactShare.value <= 0) return undefined;
      const still = camera !== this.camera && near(seen.at, camera.matrixWorld) && near(seen.lens, camera.projectionMatrix);
      seen.skipped = still && !seen.skipped;
      if (seen.skipped) return undefined;
      seen.at.copy(camera.matrixWorld);
      seen.lens.copy(camera.projectionMatrix);
      return draw(frame);
    };
    this.own("contact", contact);
    return mix(1, mix(0.25, 1, contact.getTextureNode().r), this.contactShare);
  }

  /** Whether something stands so near before the camera of the small picture that one sees how well it is made. */
  protected set closeUp(on: boolean) {
    this.second.layers.set(0);
    this.second.layers.enable(on ? FULL : PLAIN);
    this.second.layers.enable(HULL);
  }

  /** Shows the small picture there, or puts it away. */
  protected setInset(at: Inset | undefined): void {
    const { inset, host } = this;
    inset.at = at;
    inset.on.value = 0;
    const [w, h] = [host.clientWidth, host.clientHeight];
    if (!at || w === 0 || h === 0) return;
    inset.place.value.set(at.x / w, at.y / h, at.width / w, at.height / h);
    const ratio = Math.min(2, this.gl.getPixelRatio() * this.share);
    inset.target.setSize(Math.round(at.width * ratio), Math.round(at.height * ratio));
    this.second.aspect = at.width / at.height;
    this.second.updateProjectionMatrix();
    inset.turn = 0;
  }

  /** Every second time is enough for it, and the shadows are those of the big picture. */
  private drawInset(): void {
    const { inset, gl } = this;
    if (!inset.at || inset.turn++ % 2) return;
    const [target, shown] = [gl.getRenderTarget(), this.scene.visible];
    this.scene.visible = true;
    gl.setRenderTarget(inset.target);
    gl.render(this.scene, this.second);
    gl.setRenderTarget(target);
    this.scene.visible = shown;
    inset.on.value = 1;
  }

  /** The picture with the small one over it. `ready`: its colours are already those of the screen. */
  private withInset(picture: THREE.Node<"vec4">, ready: boolean): THREE.Node<"vec4"> {
    const { place, on, target } = this.inset;
    const at = uv().sub(place.xy).div(place.zw);
    const inside = step(0, at.x).mul(step(at.x, 1)).mul(step(0, at.y)).mul(step(at.y, 1)).mul(on);
    const seen = vec4(clamp(texture(target.texture, at).rgb, 0, BRIGHTEST), 1);
    return mix(picture, ready ? renderOutput(seen) : seen, inside);
  }

  /** From the scenes to the screen: contact shadows, glow, smooth edges. One way for outside and for the room, so there
   *  is only one set of pictures in between. */
  private compose(): void {
    const old = [...this.finishing, ...(this.pipeline ? [this.pipeline] : [])];
    this.finishing = [];
    this.steps.clear();
    const { room, within, shadowed } = this;
    const { bloom, cinema: fine } = qualityOf(this.opt.quality);
    this.scenePass ??= this.passOf(this.scene, this.camera, (frame) => {
      if (this.inner) this.room!.pass.updateBefore(frame);
      if (this.walls) this.walls.visible = this.drawsRoom;
      // Behind closed walls once is enough: nothing.
      const again = this.scene.visible || !this.empty;
      this.empty = !this.scene.visible;
      return again;
    });
    this.steps.set("scene", [this.scenePass as unknown as Drawer]);
    // The Sun on polished metal can exceed what the picture is able to hold. One such pixel is infinitely bright, and the
    // glow spreads it over a third of the screen.
    const held = (x: THREE.Node<"vec4">) => vec4(clamp(x.rgb, 0, BRIGHTEST), x.a);
    // Always by way of a texture: drawn straight to the screen every surface would be compiled anew on the way to the bridge.
    const outside = held(this.scenePass.getTextureNode("output"));
    const moved = (of: THREE.TextureNode, x: number, y: number) => held(of.sample(uv().add(vec2(x, y).div(vec2(textureSize(of, int(0)))))) as unknown as THREE.Node<"vec4">);
    let bright = (x: number, y: number) => moved(this.scenePass!.getTextureNode("output"), x, y);
    let picture = outside;
    if (shadowed) picture = vec4(outside.rgb.mul(mix(this.contact(this.scenePass, this.camera, this.contactRadius, () => !this.inner), 1, within)), 1);
    if (room) {
      this.steps.set("room", [room.pass as unknown as Drawer]);
      const inside = held(room.pass.getTextureNode("output"));
      const walls = inside.a.mul(within);
      const own = inside.rgb.mul(this.innerPower).mul(within);
      const behind = bright;
      const lit = shadowed ? own.mul(mix(1, this.contact(room.pass, room.of.camera, room.of.contactRadius, () => this.drawsRoom), inside.a)) : own;
      picture = vec4(lit.add(picture.rgb.mul(walls.oneMinus())), 1);
      bright = (x, y) => {
        const here = moved(room.pass.getTextureNode("output"), x, y).toVar();
        return vec4(here.rgb.mul(this.innerPower).mul(within).add(behind(x, y).rgb.mul(here.a.mul(within).oneMinus())), 1);
      };
    }
    const pipeline = new THREE.RenderPipeline(this.gl);
    let sum: THREE.Node<"vec4"> = picture;
    if (bloom) {
      const shine = this.own("glow", glow(bright, this.gl, 0.32, 1.6));
      sum = vec4(picture.rgb.add(shine.rgb), 1);
      if (fine) sum = cinema(sum, shine, this.finishing);
    }
    if (shadowed) {
      // Edges are smoothed on the finished picture, as it reaches the screen.
      pipeline.outputColorTransform = false;
      const ready = asOnScreen(renderOutput(sum));
      this.finishing.push(ready.renderTarget!);
      const smoothed = this.own("edges", smooth(ready)) as unknown as THREE.Node<"vec4">;
      pipeline.outputNode = this.withInset(this.enlarges ? this.toScreen(smoothed) : smoothed, true);
    } else if (this.enlarges) {
      pipeline.outputColorTransform = false;
      pipeline.outputNode = this.withInset(this.toScreen(renderOutput(sum)), true);
    } else pipeline.outputNode = this.withInset(sum, false);
    this.pipeline = pipeline;
    for (const o of old) o.dispose();
  }

  private get enlarges(): boolean {
    return !this.opt.full && qualityOf(this.opt.quality).enlarge;
  }

  /** The finished picture in all pixels of the screen. Everything before this has only as many as are drawn. */
  private toScreen(finished: THREE.Node<"vec4">): THREE.Node<"vec4"> {
    const small = asOnScreen(finished);
    this.finishing.push(small.renderTarget!);
    const draw = small.updateBefore.bind(small);
    const { gl } = this;
    small.updateBefore = (frame) => {
      const all = gl.getDrawingBufferSize;
      gl.getDrawingBufferSize = (to) => to.copy(this.drawnSize);
      try {
        return draw(frame);
      } finally {
        gl.getDrawingBufferSize = all;
      }
    };
    return enlarged(small, this.sharp as unknown as THREE.Node<"bool">);
  }

  /** Puts a room around the camera; what is outside shows where the room has no walls. */
  protected setInner(inner: Inner | undefined): void {
    if (inner) this.furnish(inner);
    // Its pictures take 40 MB on a phone.
    else if (this.inner) this.leftAt = this.time;
    if (inner) this.leftAt = undefined;
    this.inner = inner;
    this.within.value = inner ? 1 : 0;
    this.contactShare.value = this.contactGoal;
    this.turnTo(inner ? "inside" : "outside");
    this.empty = false;
  }

  private get contactGoal(): number {
    if (this.inner?.softened && !qualityOf(this.opt.quality).cinema) return 0;
    return this.adaptive.plain || (this.inner !== undefined && this.opt.profile?.bare === true && !this.halted) ? 0 : 1;
  }

  /** The picture is another one from now on. */
  protected turnTo(what: string): void {
    hitches.note(what);
    if (this.adaptive.cut()) this.fit();
  }

  /** Compiles what a room needs while nobody waits for it: a few of its parts at a time are drawn, very small and unseen.
   *  Also what comes later, like the crew, until somebody goes in. */
  protected rehearse(inner: Inner): void {
    this.furnish(inner);
    this.rehearsal = { inner, known: new WeakSet(), at: 0, now: false, done: false };
  }

  /** Prepares some of the room with the next picture; answers how to tidy up after it. */
  private rehearseSome(): (() => void) | undefined {
    const r = this.rehearsal;
    if (!r || this.inner || this.time < r.at) return undefined;
    const parts: THREE.Mesh[] = [];
    r.inner.scene.traverseVisible((o) => o instanceof THREE.Mesh && parts.push(o));
    const next = parts.filter((o) => !r.known.has(o)).slice(0, PARTS_AT_ONCE);
    r.done = next.length === 0;
    if (r.done) {
      r.at = this.time + 0.5;
      return undefined;
    }
    const culled = next.map((o) => o.frustumCulled);
    for (const o of parts) o.visible = next.includes(o);
    for (const o of next) {
      r.known.add(o);
      o.frustumCulled = false;
    }
    r.now = true;
    return () => {
      r.now = false;
      for (const o of parts) o.visible = true;
      next.forEach((o, i) => (o.frustumCulled = culled[i]));
      // The next parts have to come into the shadows as well, and whoever goes in wants to see those of all.
      r.inner.scene.traverse((o) => {
        if (o instanceof THREE.DirectionalLight && o.shadow) o.shadow.needsUpdate = true;
      });
    };
  }

  protected get indoors(): boolean {
    return this.inner !== undefined;
  }

  private get drawsRoom(): boolean {
    return this.inner !== undefined || this.rehearsal?.now === true;
  }

  /** Covers the scene outside where the room has walls, so that nothing is worked out there: they are most of the picture. */
  private wallsOf(room: ReturnType<typeof pass>): THREE.Mesh {
    const nearest = this.gl.coordinateSystem === THREE.WebGPUCoordinateSystem ? 0 : -1;
    const m = new THREE.MeshBasicNodeMaterial({ colorWrite: false, depthFunc: THREE.AlwaysDepth });
    m.vertexNode = vec4(positionGeometry.xy, nearest, 1);
    m.maskNode = room.getTextureNode("output").sample(screenUV).a.greaterThan(0.999).and(this.within.greaterThan(0)) as never;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
    mesh.frustumCulled = false;
    mesh.renderOrder = -100;
    mesh.visible = false;
    return mesh;
  }

  /** Adds this room to the picture. */
  private furnish(inner: Inner): void {
    if (this.room?.of === inner) return;
    this.room?.pass.dispose();
    const room = this.passOf(inner.scene, inner.camera, () => this.drawsRoom);
    // Where the room has nothing its picture has to be empty. It is drawn when the first effect asks
    // for it, and each of them leaves an opaque colour of its own to clear with.
    const draw = room.updateBefore.bind(room);
    const was = new THREE.Color();
    let drawn = -1;
    room.updateBefore = (frame) => {
      const { gl } = this;
      // The scene outside asks for it first, then the effects.
      if (drawn === this.pictures) return undefined;
      drawn = this.pictures;
      room.setResolutionScale(this.inner || this.leftAt !== undefined ? 1 : 0.02);
      const alpha = gl.getClearAlpha();
      gl.getClearColor(was);
      gl.setClearColor(0x000000, 0);
      const done = draw(frame);
      gl.setClearColor(was, alpha);
      return done;
    };
    this.room = { of: inner, pass: room };
    if (this.walls) forget(this.walls);
    this.scene.add(this.walls = this.wallsOf(room));
    this.compose();
  }

  /** Measures at full resolution for `seconds`; undefined when interrupted. */
  measure(seconds: number): Promise<FrameStats | undefined> {
    return new Promise((done) => {
      this.measuring?.done(undefined);
      this.adaptive.whole();
      this.fit();
      // The first second is left out: new pipelines are compiled there.
      const from = performance.now() + 1000;
      this.measuring = { times: [], waits: [], from, until: from + 1000 * seconds, done };
    });
  }

  /** Of the picture, in real pixels. */
  get size(): { width: number; height: number } {
    const { x, y } = this.drawnSize;
    return { width: x, height: y };
  }

  /** What went into the last picture. */
  get drawn(): { draws: number; corners: number } {
    const { drawCalls, triangles } = this.gl.info.render;
    return { draws: drawCalls, corners: 3 * triangles };
  }

  /** The last pictures came in time: there is some left for what can wait. */
  protected get leisure(): boolean {
    const [a = 0, b = 0] = this.recent.slice(-2);
    return this.halted || Math.max(a, b) < 1.4 * hitches.usual;
  }

  /** Resolves with the first picture on the screen. */
  async ready(): Promise<void> {
    while (!this.disposed && this.recent.length < 3) await new Promise((r) => setTimeout(r, 50));
  }

  /** The picture is drawn coarser to keep up: whatever only decorates should do less, too. */
  protected get hurried(): boolean {
    return this.adaptive.scale < 0.8;
  }

  protected fit(): void {
    if (this.started) hitches.note("resize");
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w === 0 || h === 0 || this.disposed) return;
    const all = window.devicePixelRatio || 1;
    const ratio = this.opt.full ? all : Math.min(all, qualityOf(this.opt.quality).maxPixelRatio);
    this.share = this.enlarges ? (ratio * this.adaptive.scale) / all : 1;
    this.gl.setPixelRatio((ratio * this.adaptive.scale) / this.share);
    this.gl.setSize(w, h, false);
    this.gl.getDrawingBufferSize(this.drawnSize).multiplyScalar(this.share).floor();
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    if (this.inset.at) this.setInset(this.inset.at);
  }

  // --- measuring (docs/LEISTUNG.md) -------------------------------------------------------

  /** Stops the pictures; from now on only `burst` draws. */
  halt(on: boolean): void {
    if (this.disposed || this.halted === on) return;
    this.halted = on;
    cancelAnimationFrame(this.raf);
    if (on) this.adaptive.whole();
    else this.adaptive.back();
    this.fit();
    if (on) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.loop);
  }

  /** Pictures left out so far because the graphics chip was behind. */
  get skipped(): number {
    return this.queue.skipped;
  }

  /** Nothing is being prepared for later. */
  get settled(): boolean {
    return this.inner !== undefined || !this.rehearsal || this.rehearsal.done;
  }

  get backend(): StageInfo["backend"] {
    return (this.gl.backend as { isWebGPUBackend?: boolean }).isWebGPUBackend ? "WebGPU" : "WebGL 2";
  }

  async burst(n: number): Promise<{ all: number; scripts: number }> {
    if (this.disposed || this.gone || !this.started) throw new Error("no picture");
    const { backend } = this.gl as unknown as Chip;
    await inSight();
    const from = performance.now();
    let scripts = 0;
    const done: Promise<unknown>[] = [];
    for (let i = 0; i < n; i++) {
      if (i >= BEHIND) await done[i - BEHIND];
      if (this.disposed || this.gone) throw new Error("no picture");
      const start = performance.now();
      this.picture(1 / 60);
      scripts += performance.now() - start;
      if (backend.device) done.push(backend.device.queue.onSubmittedWorkDone());
    }
    await this.through();
    return { all: performance.now() - from, scripts };
  }

  /** Finds out how this device can draw this level, in a second or two. Shows it, so something should cover the picture. */
  async tryOut(): Promise<{ profile: Profile; fits: boolean }> {
    this.halt(true);
    const { adaptive } = this;
    // What is only made once is made here, and the chip wakes up.
    let ms = 0;
    for (let i = 0; i < 4 && ms < 100; i++) ms = (await this.burst(2)).all / 2;
    try {
      return await tryOut({
        time: async (scale, bare) => {
          adaptive.scale = scale;
          adaptive.plain = bare;
          this.fit();
          await this.burst(2);
          const n = Math.max(1, Math.min(24, Math.round(TRY_MS / Math.max(ms, 1))));
          // To begin with and to end takes a moment, whatever is in between: twice as many pictures show how long.
          const [few, many] = [(await this.burst(n)).all, (await this.burst(2 * n)).all];
          return Math.max((many - few) / n, many / (3 * n)) * (this.inner ? 1 : ROOM);
        },
      }, this.opt.quality);
    } finally {
      this.halt(false);
    }
  }

  /** Draws like this from now on. */
  adopt(profile: ViewOptions["profile"]): void {
    if (this.opt.full) return;
    this.opt.profile = profile;
    this.adaptive.most = profile?.scale ?? 1;
    if (this.halted) return;
    this.adaptive.back();
    this.fit();
  }

  /** How fast the device itself is right now. */
  async gauge(): Promise<Gauge> {
    if (this.disposed || this.gone || !this.started) throw new Error("no picture");
    await inSight();
    return gauge(this.gl, () => this.through());
  }

  /** Waits until the graphics chip has done everything it was given. */
  private async through(): Promise<void> {
    const { backend } = this.gl as unknown as Chip;
    if (backend.device) await backend.device.queue.onSubmittedWorkDone();
    // Reading a pixel waits for everything before it.
    else backend.gl?.readPixels(0, 0, 1, 1, backend.gl.RGBA, backend.gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  parts(): Record<string, () => () => void> {
    const all: Record<string, () => () => void> = {
      // Half of the pixels: what remains of the time hangs on things, not on pixels.
      pixels: () => {
        this.adaptive.scale = Math.SQRT1_2;
        this.fit();
        return () => {
          this.adaptive.scale = 1;
          this.fit();
        };
      },
    };
    if (this.enlarges) all.enlarge = () => {
      this.sharp.value = false;
      return () => void (this.sharp.value = true);
    };
    for (const [name, steps] of this.steps) {
      // Whoever smooths the edges also asks for everything before it: without it nothing would be drawn at all.
      if (name === "edges" || (name === "room" && !this.inner)) continue;
      // Their last picture stays, so nothing else changes.
      all[name] = () => {
        const drawn = steps.map((s) => s.updateBefore);
        for (const s of steps) s.updateBefore = () => {};
        return () => steps.forEach((s, i) => (s.updateBefore = drawn[i]));
      };
    }
    return all;
  }

  /** Takes these out of the scene; answers how to put them back. */
  protected static without(things: readonly THREE.Object3D[]): () => void {
    const homes = things.map((x) => x.parent);
    for (const x of things) x.removeFromParent();
    return () => things.forEach((x, i) => homes[i]?.add(x));
  }

  private readonly loop = (now: number): void => {
    if (this.disposed || this.gone) return;
    this.raf = requestAnimationFrame(this.loop);
    if (this.queue.full && !this.resting) {
      this.queue.skipped++;
      return;
    }
    const ms = now - this.last;
    this.last = now;
    if (this.queue.skipped > this.skippedAt) hitches.note("chip", this.queue.skipped - this.skippedAt);
    this.skippedAt = this.queue.skipped;
    hitches.frame(ms, this.took, now);
    // Five pictures a second still keep pace with a room, which waits for nobody.
    const dt = Math.min(ms / 1000, 0.2);
    if (this.resting) {
      this.rest(dt);
      return;
    }
    this.count(ms, now);
    const from = performance.now();
    this.picture(dt);
    const { device } = this.gl.backend as { device?: GPUDevice };
    if (device) this.queue.add(device.queue.onSubmittedWorkDone());
    // The mean over about a second
    this.took = performance.now() - from;
    this.scripts += (this.took - this.scripts) / 60;
  };

  /** Draws one picture, `dt` seconds after the last one. */
  private picture(dt: number): void {
    // Between scene and screen three.js draws once in each of its own turns; several pictures can fall into one.
    if (this.halted) (this.gl as unknown as { _nodes: { nodeFrame: { update(dt: number): void } } })._nodes.nodeFrame.update(dt);
    this.time += dt;
    this.pictures++;
    const { contactShare, contactGoal } = this;
    contactShare.value += THREE.MathUtils.clamp(contactGoal - contactShare.value, -dt / FADE_S, dt / FADE_S);
    if (this.halted) contactShare.value = contactGoal;
    this.inner?.soften(this.shadowed ? 1 - contactShare.value : 1);
    if (this.leftAt !== undefined && this.time - this.leftAt > KEPT_S) {
      this.leftAt = undefined;
      this.room!.pass.setSize(8, 8);
    }
    this.step(dt);
    this.gl.info.reset();
    if (this.inner) this.innerPower.value = this.inner.exposure / this.gl.toneMappingExposure;
    const tidy = this.rehearseSome();
    this.drawInset();
    this.pipeline!.render();
    if (this.walls) this.walls.visible = false;
    tidy?.();
  }

  private count(ms: number, now: number): void {
    if (ms > 0) this.recent.push(ms);
    if (this.recent.length > 120) this.recent.shift();
    const m = this.measuring;
    if (m) {
      if (now > m.until) {
        this.measuring = undefined;
        const stats = frameStats(m.times.filter((t) => t < 1000));
        m.done(stats && { ...stats, worst: longest(m.waits) });
      } else if (now > m.from) {
        m.times.push(ms);
        m.waits.push({ s: (now - m.from) / 1000, ms, scripts: this.took });
      }
    } else if (this.time > SETTLES_S && this.adaptive.frame(ms)) this.fit();
    const strain = this.adaptive.hopeless ? 2 : this.adaptive.strained ? 1 : 0;
    if (strain > this.told) {
      this.told = strain;
      this.opt.onStrain?.(strain === 2);
    }
    if (now - this.infoAt < 500) return;
    this.infoAt = now;
    const { width, height } = this.size;
    this.opt.onInfo({
      backend: this.backend,
      stats: frameStats(this.recent),
      width,
      height,
      scale: this.adaptive.scale,
      drawCalls: this.gl.info.render.drawCalls,
      triangles: this.gl.info.render.triangles,
      scripts: this.scripts,
    });
  }

  dispose(): void {
    View.freedAt = performance.now();
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resize.disconnect();
    this.measuring?.done(undefined);
    this.scene.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.tearDown();
    for (const p of this.finishing) p.dispose();
    this.scenePass?.dispose();
    this.room?.pass.dispose();
    this.inset.target.dispose();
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
  /** Ships and stations too far away to be told apart. */
  protected afar!: Afar;
  protected readonly ship = new THREE.Group();
  /** The main engine: hot gas, much narrower than that of the thrusters. */
  private readonly plume = new Plumes([], FLAME, MOST_ENGINES);
  protected yard!: Shipyard;
  /** What the ship is. */
  protected look!: ShipLook;
  protected body?: THREE.Group;
  /** The Kestrel with its own name on it. */
  private named?: THREE.Group;
  /** All gas that the Sun lights up. */
  protected readonly gases: Gas[] = [this.plume];
  private thrust = 0;
  /** 0..1, where the flame of the main engine is going. */
  protected thrustGoal = 0;
  /** Main engines that are out, by bits. */
  protected dead = 0;
  /** In the scene and not in the ship: whenever the number of lights changes, three.js compiles every shader anew, and the
   *  picture stands still. So lights never come, go or hide, they only get dark. */
  private readonly engineLight = new THREE.PointLight("#9cc4ff", 0, 70, 1.6);
  private readonly engineAt = new THREE.Vector3();
  protected readonly sun = new THREE.DirectionalLight("#fff", 1);
  protected readonly earthshine = new THREE.HemisphereLight("#05070c", "#86a8dc", 1);
  protected readonly lamps: THREE.SpotLight[] = [];
  private mirror?: Mirror;
  private readonly shadeClose = new ShadowMap(this.sun);
  private readonly wide = new Wide(this.sun);
  private readonly shadeWide = new ShadowMap(this.wide);
  /** What shows up suddenly, see there. */
  protected readonly soon = new Ready();
  /** Shadows stay as they are. */
  private dimmed = false;
  private readonly haze = new THREE.Color();
  /** Away from the Earth and height in km, for all light. At the Moon there is no air, and the height is that over an
   *  Earth which looks as big. */
  protected readonly sky = { up: new THREE.Vector3(0, 1, 0), height: 400, air: true };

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
    if (this.body) forget(this.body);
    const { shipName } = this.opt;
    this.body = shipName !== undefined && look.model === ShipModel.Kestrel ? (this.named ??= buildShip(this.materials, shipName)) : this.yard.hull(look);
    this.ship.add(this.body);
    this.shadeClose.forget();
    this.shadeWide.forget();
    this.plume.place(look.engines, look.flame);
    this.engineAt.y = Math.min(...look.engines.map((e) => e.at.y)) - 4 * look.flame;
    this.engineLight.distance = 70 * look.flame;
  }

  /** Adds everything but ship, background, Sun and earthshine, and sets the first light. */
  protected abstract build(): void;
  /** Moves the scene and the camera by `dt` seconds. */
  protected abstract frame(dt: number): void;
  /** Point the shadow map is centred on and half its width in m. */
  protected abstract shadowArea(): { at: THREE.Vector3; half: number };

  protected setUp(): void {
    const q = qualityOf(this.opt.quality);
    this.backdrop = new Backdrop(this.opt.textures, q.earth, (file) =>
      this.opt.onProblem(`Bild fehlt: ${file}`, false));
    this.scene.add(this.backdrop.group);
    const { materials, dispose } = buildMaterials(q.texels);
    this.materials = materials;
    this.freeMaterials = dispose;
    this.afar = new Afar(materials);
    this.yard = new Shipyard(materials);
    this.ship.add(this.plume.mesh);
    this.dress(this.firstLook());
    this.sun.castShadow = true;
    this.sun.shadow.autoUpdate = false;
    thriftyShadow(this.sun, this.wide);
    this.scene.add(this.ship, this.engineLight, this.sun, this.sun.target, this.wide, this.wide.target, this.earthshine);
    this.build();
  }

  protected step(dt: number): void {
    this.soon.end();
    this.afar.begin(this.camera);
    this.frame(dt);
    this.thrust += (this.thrustGoal - this.thrust) * Math.min(1, dt * 6);
    const burning = this.look.engines.length / Math.max(1, this.look.engines.filter((_, i) => !((this.dead >> i) & 1)).length);
    this.plume.update((i) => (this.thrustGoal > 0.01 && !((this.dead >> i) & 1) ? Math.min(1.2, this.thrustGoal * burning) : 0), dt);
    this.engineLight.intensity = this.ship.visible ? 900 * this.look.flame ** 2 * this.thrust : 0;
    this.engineLight.position.copy(this.engineAt).applyQuaternion(this.ship.quaternion).add(this.ship.position);
    this.materials.red.emissiveIntensity = 26 * (this.time % 1.4 < 0.12 ? 1 : 0.06);
    this.backdrop.update(this.gl, this.time, this.camera, this.leisure);
    this.shine();
    this.aimSun();
    this.soon.begin(this.scene);
  }

  protected tearDown(): void {
    for (const g of this.gases) g.dispose();
    this.backdrop?.dispose();
    this.afar?.dispose();
    this.freeMaterials?.();
    this.mirror?.dispose();
  }

  override get settled(): boolean {
    return super.settled && this.soon.done && this.backdrop.settled;
  }

  override parts(): Record<string, () => () => void> {
    return {
      ...super.parts(),
      shadows: () => {
        this.dimmed = true;
        return () => (this.dimmed = false);
      },
      earth: () => View.without([this.backdrop.group]),
    };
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
    const { air } = this.sky;
    const up = air ? THREE.MathUtils.smoothstep(height, -0.4, 0.8) : THREE.MathUtils.smoothstep(height, -0.27, 0.27);
    this.sun.intensity = SUN_LIGHT * up;
    this.sun.color.set("#ffb070").lerp(WHITE_SUN, air ? THREE.MathUtils.smoothstep(height, 0, 9) : 1);
    // Gas scatters a small part of the light evenly.
    this.haze.copy(this.sun.color).multiplyScalar(0.2 * this.sun.intensity).addScalar(0.05);
    for (const g of this.gases) g.light.value.copy(this.haze);
  }

  /** What metal reflects: dark space, the lit Earth below, the glare of the Sun. */
  protected buildEnvironment(l: Light, dir: THREE.Vector3): void {
    const { up, height } = this.sky;
    this.mirror ??= new Mirror(this.gl);
    const { mirror } = this;
    this.scene.environment = qualityOf(this.opt.quality).cinema ? this.backdrop.bare(() => mirror.sky(this.backdrop.group)) : mirror.plain(l, up, height, dir);
  }

  /** Whether one is somewhere without a view of what lies in the Sun, or a far one at most. */
  protected get sunless(): boolean {
    return false;
  }

  private aimSun(): void {
    const { level, dark } = { level: qualityOf(this.opt.quality), dark: this.dimmed || this.sun.intensity === 0 };
    const sun = this.backdrop.sun.value;
    // Through a window nobody sees the edge of a shadow as sharply; from where the Sun does not get in, hardly a shadow.
    this.shadeClose.rest = this.sunless ? 40 : this.indoors ? 2 : 0;
    this.shadeClose.aim(this.scene, sun, this.shadowArea(), level.shadowMap, dark, this.indoors ? 2 : 1);
    this.shadeWide.rest = this.sunless ? 40 : this.indoors ? 7 : 1;
    this.shadeWide.aim(this.scene, sun, this.wideArea(), level.wideShadow, dark);
  }

  /** Where there are shadows beyond those around the ship. */
  protected wideArea(): { at: THREE.Vector3; half: number } {
    return { at: this.ship.position, half: 250 };
  }
}

/** Whether two views show the same to a fraction of a pixel. */
const near = (a: THREE.Matrix4, b: THREE.Matrix4) => a.elements.every((x, i) => Math.abs(x - b.elements[i]) < 2e-4);

/** The map of the shadows in a square, drawn anew only when it has to be. */
class ShadowMap {
  private half = 0;
  private readonly shade = new Shade();
  /** Where the square was when the map was drawn, and the way from the world into it. */
  private readonly at = new THREE.Vector3();
  private readonly into = new THREE.Matrix4();
  private readonly still = new THREE.Matrix4();
  private fresh = false;
  private age = 0;

  /** At least so many pictures lie between two maps. */
  rest = 0;

  constructor(private readonly light: THREE.DirectionalLight | Wide) {}

  forget(): void {
    this.shade.forget();
  }

  aim(scene: THREE.Scene, sun: THREE.Vector3, { at, half }: { at: THREE.Vector3; half: number }, texels: number, dark: boolean, coarse = 1): void {
    const { shadow, target, position } = this.light;
    // Drawn with the last picture
    if (this.fresh) this.into.copy(shadow.matrix);
    this.fresh = false;
    if (shadow.mapSize.x !== texels) {
      shadow.mapSize.setScalar(texels);
      this.forget();
      this.half = 0;
    }
    target.position.copy(at);
    position.copy(at).addScaledVector(sun, SUN_M);
    this.age++;
    if (!dark && (this.age > this.rest || half !== this.half) && this.shade.stale(scene, sun, at, half, texels / coarse)) {
      shadow.needsUpdate = this.fresh = true;
      this.age = 0;
      this.at.copy(at);
    } else {
      // The ship is where the world begins: what the map shows has moved on with it.
      shadow.matrix.copy(this.into).multiply(this.still.makeTranslation(this.at.x - at.x, this.at.y - at.y, this.at.z - at.z));
    }
    if (half === this.half) return;
    this.half = half;
    const cam = shadow.camera;
    cam.left = cam.bottom = -half;
    cam.right = cam.top = half;
    cam.near = 10;
    cam.far = 2 * SUN_M - 10;
    cam.updateProjectionMatrix();
    // Offsets against self-shadowing in proportion to the size of a texel.
    shadow.normalBias = (3 * half) / texels;
    shadow.bias = -0.18 / (cam.far - cam.near);
  }
}

const WHITE_SUN = new THREE.Color("#fff6ea");

/** Makes what metal reflects, again and again with the same tools: new ones every time meant new shaders, and the
 *  picture stood still for up to a second in the middle of a fight (25.12.2026). */
class Mirror {
  private readonly earth = uniform(new THREE.Color());
  private readonly up = uniform(new THREE.Vector3());
  private readonly sun = uniform(new THREE.Vector3());
  private readonly sunPower = uniform(0);
  private readonly edge = uniform(0);
  private readonly room = new THREE.Scene();
  private readonly open = new THREE.Scene();
  private readonly ball: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicNodeMaterial>;
  private readonly generator: THREE.PMREMGenerator;
  private made?: THREE.CubeRenderTarget;

  constructor(gl: THREE.WebGPURenderer) {
    this.generator = new THREE.PMREMGenerator(gl);
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide });
    mat.colorNode = Fn(() => {
      const d = normalize(positionWorld);
      const y = dot(d, this.up);
      const down = smoothstep(this.edge.add(0.06), this.edge.sub(0.08), y);
      const rim = smoothstep(this.edge.sub(0.1), this.edge.sub(0.01), y).mul(down);
      const sunny = exp(dot(d, this.sun).sub(1).mul(260)).mul(this.sunPower);
      const mottle = d.x.mul(17).sin().mul(d.z.mul(13).add(d.x.mul(5)).sin()).mul(0.35).add(0.9);
      return this.earth.mul(down.mul(mottle).add(rim)).add(vec3(1, 0.95, 0.88).mul(sunny)).add(0.004);
    })();
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), mat);
    this.room.add(this.ball);
  }

  /** A simple Earth in this light. */
  plain(l: Light, up: THREE.Vector3, height: number, dir: THREE.Vector3): THREE.Texture {
    this.earth.value.set(l.earth).multiplyScalar(l.earthPower);
    this.up.value.copy(up);
    this.sun.value.copy(dir);
    this.sunPower.value = sunHeight(dir, up, height) > 0 ? SUN_LIGHT * 3 : 0;
    // The rim of the Earth in the sphere of all directions
    this.edge.value = -Math.sin(THREE.MathUtils.degToRad(rimBelow(height)));
    this.made = this.generator.fromScene(this.room, 0.01, 0.1, 100, { renderTarget: this.made ?? null }) as THREE.CubeRenderTarget;
    return this.made.texture;
  }

  /** The true sky with land and clouds, for a moment in a scene of its own. */
  sky(group: THREE.Object3D): THREE.Texture {
    const home = group.parent;
    this.open.add(group);
    this.made = this.generator.fromScene(this.open, 0, 0.4, 14_000, { renderTarget: this.made ?? null }) as THREE.CubeRenderTarget;
    home?.add(group);
    return this.made.texture;
  }

  dispose(): void {
    this.made?.dispose();
    this.generator.dispose();
    this.ball.geometry.dispose();
    this.ball.material.dispose();
  }
}
