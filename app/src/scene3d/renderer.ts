// The 3D view of the solar system (AP-13), web only (WebGL in the browser, also iPhone Safari).
//
// What it does, and what it does not:
// * It draws what the core says (src/core/scene.ts): positions, orientations, radii, orbit
//   lines. It computes no positions. Between two core samples one second apart it
//   interpolates linearly for smooth motion (error below 1 m even for a station in low orbit).
// * Floating origin: everything is drawn relative to the focused object, in km. float32 on the
//   GPU stays precise near the camera, from a 60 m ship up to Neptune's orbit.
// * Labels are HTML on top of the canvas: crisp text, tappable to change the focus.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

import type { PlaceKey } from "@/core/game";
import {
  type Blip, type CraftSnapshot, type NearSnapshot, type OrbitLine, type OwnSnapshot, parentOf, type SceneKey, type SceneSnapshot, STATION_KEYS, type StationKey,
  type Vec,
} from "@/core/scene";
import type { ShipModel, SortieOrbit } from "@/core/sortie";
import { BOARDERS } from "@/flight/signs";

import { drawChart, type Path, type Sheet, type Sign } from "./chart-lines";
import { arrowTime, ringsFor } from "./scale";
import {
  GLOW_FRAGMENT,
  GLOW_VERTEX,
  PLANET_FRAGMENT,
  RING_FRAGMENT,
  RING_VERTEX,
  SPHERE_VERTEX,
  SUN_FRAGMENT,
  SURFACE,
} from "./shaders";
import type { Crafts } from "./crafts";
import { Earth } from "./earth";
import { type Journey, journey } from "./journey";
import { buildShip, buildStation } from "./models";
import { buildSky } from "./sky";

/** `ship` is the freighter on its voyage, `own` the player's ship in the universe. */
export type FixedKey = SceneKey | "ship" | "own" | PlaceKey | StationKey;
/** `craft:` and the id of anything else that flies. */
export type CraftKey = `craft:${string}`;
export type FocusKey = FixedKey | CraftKey;
export const isCraft = (key: string): key is CraftKey => key.startsWith("craft:");
/** What the map lies flat on: the plane of the planets, that of the own orbit, the own ship's deck. */
export type PlaneKey = "ecliptic" | "orbit" | "ship";
type LabelKey = FixedKey | `contact-${number}` | `other-${number}` | `blip-${number}`;
/** Labels kept for other ships: those of the voyage, those of other players, and for everything
 *  without a model. */
const CONTACTS = 9;
const OTHERS = 16;
const BLIPS = 20;

export interface RendererOptions {
  /** Nobody looks yet: it is only built, `prepare` and `setRunning` follow. */
  asleep?: boolean;
  /** Folder of the planet textures (public/textures). */
  textures: string;
  /** URL of the star catalogue (public/stars-8m.bin). */
  starsUrl: string;
  /** Current time as et. */
  now: () => number;
  /** Core snapshot at an et. */
  sample: (et: number) => SceneSnapshot;
  /** Orbit lines (core), refreshed rarely. */
  orbits: (et: number) => OrbitLine[];
  /** Saturn's ring radii in m. */
  rings: { innerM: number; outerM: number; cassiniInnerM: number; cassiniOuterM: number };
  names: Record<FixedKey, string>;
  colors: Record<SceneKey, string>;
  /** The own ship's orbit, from the centre of what it goes round. */
  ownOrbit?: (et: number) => SortieOrbit | undefined;
  /** The orbit through a place with a velocity, both from the centre of this body. */
  path?: (body: "earth" | "moon", position: Vec, velocity: Vec) => SortieOrbit;
  /** The orbit of a station, from the centre of what it goes round. */
  stationPath: (key: StationKey, et: number) => { body: "earth" | "moon"; path: SortieOrbit };
  /** Orbits that come lower than this end in the air, m. */
  burnHeightM?: number;
  /** A flight that is going on: asked for every picture, from the centre of the Earth. In place of
   *  what `sample` says about the universe. */
  live?: () => NearSnapshot;
  /** A length in words. */
  length?: (m: number) => string;
  /** A time in words. */
  time?: (s: number) => string;
  /** Another scale: metres between two rings, seconds an arrow stands for. Unset without a plane. */
  onScale?: (rings: number | undefined, arrows: number | undefined) => void;
  /** Something that flies was tapped, or nothing. Without this the map moves there. */
  onPick?: (key: FocusKey | undefined) => void;
  /** Half the resolution for the photos: something else needs memory, too. */
  sparing?: boolean;
  /** Nothing but a picture on a page: no fingers, it turns by itself, so many a second at most. */
  fps?: number;
  /** Called when the user taps a label. */
  onFocus?: (key: FocusKey) => void;
}

interface Look {
  kind: number;
  a: string;
  b: string;
  atmo?: string;
  atmoStrength?: number;
  bands?: number;
  /** Photo map in the textures folder; the colours above stand in until it is loaded. */
  map?: string;
}

const LOOKS: Record<Exclude<SceneKey, "sun" | "earth">, Look> = {
  mercury: { map: "mercury.jpg", kind: SURFACE.rock, a: "#6f6a66", b: "#a7a29c" },
  venus: { kind: SURFACE.venus, a: "#d9c08a", b: "#f2e3bd", atmo: "#f7e7b8", atmoStrength: 0.5 },
  moon: { map: "moon.jpg", kind: SURFACE.rock, a: "#5e5c59", b: "#a9a6a0" },
  mars: { map: "mars.jpg", kind: SURFACE.mars, a: "#a3482b", b: "#d58a5a", atmo: "#e8a27a", atmoStrength: 0.2 },
  jupiter: { map: "jupiter.jpg", kind: SURFACE.gas, a: "#a87d5a", b: "#f0e6d4", bands: 34, atmo: "#d8c6a8", atmoStrength: 0.15 },
  saturn: { map: "saturn.jpg", kind: SURFACE.gas, a: "#d6bb87", b: "#efe3c2", bands: 26, atmo: "#efe0b8", atmoStrength: 0.15 },
  uranus: { map: "uranus.jpg", kind: SURFACE.ice, a: "#8fd1dc", b: "#b9e6ec", bands: 8, atmo: "#bff0ff", atmoStrength: 0.35 },
  neptune: { map: "neptune.jpg", kind: SURFACE.ice, a: "#6ea6c4", b: "#8cc0d8", bands: 10, atmo: "#a8d4f0", atmoStrength: 0.35 },
  io: { map: "io.jpg", kind: SURFACE.rock, a: "#a89b52", b: "#e8dfa0" },
  europa: { kind: SURFACE.cracked, a: "#8a5f45", b: "#e4ddd0" },
  ganymede: { map: "ganymede.jpg", kind: SURFACE.rock, a: "#77706a", b: "#b9b3ab" },
  callisto: { kind: SURFACE.rock, a: "#453d36", b: "#8b8074" },
  titan: { kind: SURFACE.ice, a: "#b98a45", b: "#d3a55c", bands: 3, atmo: "#e8b46a", atmoStrength: 0.7 },
  titania: { kind: SURFACE.rock, a: "#7f7871", b: "#bdb6ae" },
  triton: { map: "triton.jpg", kind: SURFACE.rock, a: "#a39a93", b: "#dcd3cc" },
};

const SHIP_COLOR = "#7dffb0";
const PLACE_COLOR = "#9fb4e0";
/** The orbit of a chosen station. */
const CHOSEN_COLOR = "#8ad8ff";
const OTHER_COLOR = "#ffd27a";
const FOE_COLOR = "#ff6b5e";
const VESSEL_COLOR = "#b9c6d8";
const CONTACT_COLOR = "#b9a58c";
const BURNING_COLOR = "#ffb35c";
/** A docked ship is drawn 320 m beside the station's centre, not inside it (display only). */
function beside(p: Vec, dockedAt?: PlaceKey): Vec {
  return dockedAt ? { x: p.x + 320, y: p.y, z: p.z + 40 } : p;
}

/** Closer to the Moon than this the ship belongs to it (display only). */
const NEAR_MOON_M = 6.6e7;

/** Ships and stations are built once the camera is this close to one of them, km. */
const CRAFT_RANGE_KM = 4_000;
/** The size of the stations, for labels, km. */
const STATION_KM: Record<StationKey, number> = { carillon: 0.66, highwatch: 0.17, longshore: 0.05, tidewater: 2.45 };
/** The camera may come so close to the middle of a station, km. */
const STATION_NEAR_KM: Record<StationKey, number> = { carillon: 1.05, highwatch: 0.27, longshore: 0.08, tidewater: 0.9 };
/** Tidewater's cylinder along its own axis (y) with room to spare: from, to, how far from the axis, km. */
const CYLINDER = { from: 0.52, to: 1.58, radius: 0.44 } as const;
const isStation = (key: FocusKey | LabelKey): key is StationKey => (STATION_KEYS as readonly string[]).includes(key);
const UP = new THREE.Vector3(0, 0, 1);
const ORIGIN = new THREE.Vector3();
/** The camera never comes closer to the middle of the Earth, km. */
const GROUND_KM = 6440;
/** Drawn smaller than this a model gets a sign in its place, px. */
const SIGN_PX = 9;
/** Names of small things only when the camera is this close to them, km. */
const BLIP_NAMES_KM = 60;
/** Arrows only as far as they mean something: rings wider than this belong to orbits, km. */
const ARROWS_KM = 200;
/** What has its name in a small picture. */
const IN_PICTURE = /^(own|other-.*|carillon|highwatch|longshore|tidewater)$/;
/** Milliseconds between two looks at an orbit, from outside and under way. */
const ORBIT_AGAIN = { still: 15_000, live: 200 };
/** The same for what is chosen: from nearby an engine at work must not leave the line beside the ship. */
const CHOSEN_AGAIN = { near: 100, far: 2000 };
const NEARBY_KM = 2000;

/** Places and the ship's route are shown when the camera is this close to the Earth (km). */
const REGION_RANGE_KM = 3e6;
/** Dashes on the ship's own orbit; Highwatch covers one in about eight seconds. */
const OWN_DASH_KM = 60;
const MAX_DISTANCE_KM = 2.5e10;
const PLANETS: ReadonlySet<string> = new Set(["mercury", "venus", "earth", "mars", "jupiter", "saturn", "uranus", "neptune"]);

type Item = {
  key: LabelKey;
  el: HTMLDivElement;
  dot: HTMLDivElement;
  text: HTMLSpanElement;
  /** How far away it is. */
  far: HTMLSpanElement;
  /** Its words stand on the left, because there was no room on the right. */
  left?: boolean;
  /** Higher first when labels collide. */
  priority: number;
};

const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const lerpVec = (a: Vec, b: Vec, t: number): Vec => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});
const kmBetween = (a: Vec, b: Vec) => new THREE.Vector3((b.x - a.x) / 1000, (b.y - a.y) / 1000, (b.z - a.z) / 1000);
const len = (v: Vec) => Math.hypot(v.x, v.y, v.z);

/** The middle of the view: a thing, or a place between two. */
type Anchor = FocusKey | { from: Anchor; to: FocusKey; share: number };

/** Interpolated state between the two snapshots around the current moment. */
interface Frame {
  bodies: Map<SceneKey, { position: Vec; pole: Vec; prime: Vec; eqR: number; polR: number }>;
  places: Map<PlaceKey, Vec>;
  ship?: { position: Vec; nose: Vec; thrust: boolean; route?: Vec[]; dockedAt?: PlaceKey; orbitOf?: PlaceKey };
  contacts: Map<string, { position: Vec; name?: string; burning: boolean }>;
  near?: NearSnapshot;
}

const lerpCraft = <T extends CraftSnapshot>(a: T, b: T, t: number): T => {
  const q = new THREE.Quaternion(a.attitude.x, a.attitude.y, a.attitude.z, a.attitude.w)
    .slerp(new THREE.Quaternion(b.attitude.x, b.attitude.y, b.attitude.z, b.attitude.w), t);
  return { ...b, position: lerpVec(a.position, b.position, t), attitude: { x: q.x, y: q.y, z: q.z, w: q.w } };
};
const lerpAngle = (a: number, b: number, t: number) => a + (THREE.MathUtils.euclideanModulo(b - a + Math.PI, 2 * Math.PI) - Math.PI) * t;

function lerpNear(a: NearSnapshot, b: NearSnapshot, t: number): NearSnapshot {
  return {
    body: b.body,
    // Between two looks a ship can cast off, but its place does not jump.
    own: a.own && b.own ? lerpCraft(a.own, b.own, t) : b.own,
    others: b.others.map((s, i) => (a.others[i]?.name === s.name ? lerpCraft(a.others[i], s, t) : s)),
    stations: Object.fromEntries(STATION_KEYS.flatMap((k) => {
      const [from, to] = [a.stations[k], b.stations[k]];
      return to ? [[k, from ? lerpCraft(from, to, t) : to]] : [];
    })),
    blips: b.blips,
    ringRad: lerpAngle(a.ringRad, b.ringRad, t),
    levelsRad: b.levelsRad.map((x, i) => lerpAngle(a.levelsRad[i], x, t)),
    cylinderRad: lerpAngle(a.cylinderRad, b.cylinderRad, t),
    fieldsRad: lerpAngle(a.fieldsRad, b.fieldsRad, t),
  };
}

export class SolarRenderer {
  private readonly gl: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly starScene = new THREE.Scene();
  private readonly camera: THREE.PerspectiveCamera;
  private readonly starCamera: THREE.PerspectiveCamera;
  private readonly controls: OrbitControls;
  /** What the controls move, in axes that turn with the ship's orbit (`turn`); the camera
   *  itself is this, turned into the scene. */
  private readonly eye: THREE.PerspectiveCamera;
  private readonly turn = new THREE.Quaternion();
  private readonly earth: Earth;
  /** From the unit ball to a body in the scene. */
  private readonly ball = new THREE.Matrix4();
  private lastFrame = performance.now();
  private readonly labels: HTMLDivElement;
  private readonly items: Item[] = [];
  /** Screen positions of the labels drawn in the last frame, for taps. */
  private shown: { key: FocusKey; x: number; y: number }[] = [];
  private down?: { x: number; y: number; t: number };
  private readonly meshes = new Map<SceneKey, THREE.Mesh>();
  private readonly materials: THREE.ShaderMaterial[] = [];
  private readonly textures: THREE.Texture[] = [];
  private readonly stations = new Map<PlaceKey, THREE.Group>();
  private readonly orbitObjects = new Map<SceneKey | PlaceKey, { line: THREE.Line; radiusKm: number; around: SceneKey }>();
  private readonly ring: THREE.Mesh;
  private readonly ringMaterial: THREE.ShaderMaterial;
  private readonly glow: THREE.Mesh;
  private readonly glowMaterial: THREE.ShaderMaterial;
  private readonly ship: THREE.Group;
  private readonly plume: THREE.Mesh;
  private readonly route: THREE.Line;
  /** Lines and signs over the picture. */
  private readonly lines: HTMLCanvasElement;
  /** Way of the own ship around the Earth, and of the one that was picked. */
  private tide?: THREE.Group;
  private own?: { at: number; path?: SortieOrbit };
  /** That of whatever is chosen, and how often it was asked for. */
  private chosen?: { at: number; key: FocusKey; way: ReturnType<SolarRenderer["wayOf"]> };
  private plane?: PlaneKey;
  private picked?: FocusKey;
  private told = "";
  private crafts?: Crafts;
  private craftsAsked = false;
  private readonly hulls = new Map<string, { model: ShipModel; group: THREE.Group }>();
  /** Photo maps that are fetched once their body is more than a dot. */
  private readonly wanted = new Map<SceneKey, () => void>();
  private running = true;
  private drawnAt = 0;
  /** How far the picture has turned by itself, rad. */
  /** How much of its distance the camera has, see `freeShare`. */
  private pulled = 1;
  private swayed = 0;
  /** The path whose points are in the route's geometry. */
  private routePoints?: Vec[];
  private a: SceneSnapshot;
  private b: SceneSnapshot;
  private orbitsAt = -Infinity;
  private focus: FocusKey;
  private covered: [left: number, bottom: number] = [0, 0];
  private shifted: [left: number, bottom: number] = [0, 0];
  /** The camera on its way to `focus`. */
  private flight?: {
    from: Anchor;
    start: number;
    seconds: number;
    way: Journey;
    /** How far of it lies behind, 0 to 1, and where the middle of the view is between both ends. */
    share: number;
    /** How the camera looked at the start, in the scene; which way it looks from at the end, in the axes of the view there. */
    look: THREE.Quaternion;
    toDir: THREE.Vector3;
    to: number;
  };
  /** What is left of how the camera was tilted when fingers have ended its flight. */
  private readonly tilt = new THREE.Quaternion();
  private raf = 0;
  private readonly resize: ResizeObserver;
  private disposed = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly opt: RendererOptions,
    initialFocus: FocusKey,
  ) {
    this.gl = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
    // The small picture on a page has few pixels anyway: there it may be as sharp as the screen.
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, opt.fps ? 3 : 2));
    // Asking whether a shader is fine means waiting for it.
    this.gl.debug.checkShaderErrors = opt.live === undefined;
    this.gl.autoClear = false;
    this.gl.setClearColor(0x000000, 1);
    const canvas = this.gl.domElement;
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.touchAction = opt.fps ? "auto" : "none";
    host.appendChild(canvas);

    this.lines = document.createElement("canvas");
    Object.assign(this.lines.style, { position: "absolute", inset: "0", width: "100%", height: "100%", pointerEvents: "none" });
    host.appendChild(this.lines);

    this.labels = document.createElement("div");
    Object.assign(this.labels.style, {
      position: "absolute",
      inset: "0",
      pointerEvents: "none",
      overflow: "hidden",
      fontFamily: "-apple-system, system-ui, sans-serif",
    });
    host.appendChild(this.labels);

    this.camera = new THREE.PerspectiveCamera(50, 1, 1e-4, 1e11);
    this.eye = this.camera.clone();
    this.eye.up.set(0, 0, 1);
    this.starCamera = new THREE.PerspectiveCamera(50, 1, 0.1, 10);
    this.controls = new OrbitControls(this.eye, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.enablePan = false;
    this.controls.zoomSpeed = 1.6;
    this.controls.rotateSpeed = 0.6;
    this.controls.maxDistance = MAX_DISTANCE_KM;
    this.controls.enabled = opt.fps === undefined;
    this.controls.addEventListener("start", () => {
      this.flight = undefined;
    });

    // Labels never take pointer events, so a drag or pinch that starts on a name still
    // turns and zooms. A short tap near a name focuses that object.
    canvas.addEventListener("pointerdown", (e) => {
      this.down = { x: e.clientX, y: e.clientY, t: performance.now() };
    });
    canvas.addEventListener("pointerup", (e) => {
      if (opt.fps) return;
      const d = this.down;
      this.down = undefined;
      if (!d || performance.now() - d.t > 400 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8) return;
      const box = canvas.getBoundingClientRect();
      const x = e.clientX - box.left;
      const y = e.clientY - box.top;
      let best: { key: FocusKey; d: number } | undefined;
      for (const l of this.shown) {
        const dist = Math.hypot(l.x - x, l.y - y);
        if (dist < 28 && (!best || dist < best.d)) best = { key: l.key, d: dist };
      }
      const flies = best && (best.key === "own" || isCraft(best.key) || (STATION_KEYS as readonly string[]).includes(best.key));
      if (opt.onPick && (!best || flies)) opt.onPick(best?.key);
      else if (best && best.key !== this.focus) {
        this.setFocus(best.key);
        this.opt.onFocus?.(best.key);
      }
    });

    // Colours are used as they are (the shaders write display values), so no conversion.
    const loader = new THREE.TextureLoader();
    const load = (file: string, done?: () => void) => {
      const t = loader.load(`${opt.textures}/${file}`, (loaded) => {
        if (opt.sparing) halve(loaded);
        done?.();
      });
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = 4;
      this.textures.push(t);
      return t;
    };
    this.starScene.add(buildSky(opt.starsUrl, load("milky-way-4k.webp")));
    const sphere = new THREE.SphereGeometry(1, 96, 64);
    // Sun
    const sunMat = new THREE.ShaderMaterial({
      vertexShader: SPHERE_VERTEX,
      fragmentShader: SUN_FRAGMENT,
      uniforms: { uTime: { value: 0 } },
    });
    this.materials.push(sunMat);
    this.meshes.set("sun", new THREE.Mesh(sphere, sunMat));
    this.glowMaterial = new THREE.ShaderMaterial({
      vertexShader: GLOW_VERTEX,
      fragmentShader: GLOW_FRAGMENT,
      uniforms: { uColor: { value: new THREE.Color("#ffd9a0") }, uCore: { value: 0.1 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.glow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), this.glowMaterial);
    this.glow.renderOrder = 10;
    this.scene.add(this.glow);
    // Planets and Moon
    for (const [key, look] of Object.entries(LOOKS) as [Exclude<SceneKey, "sun" | "earth">, Look][]) {
      const mat = new THREE.ShaderMaterial({
        vertexShader: SPHERE_VERTEX,
        fragmentShader: PLANET_FRAGMENT,
        uniforms: {
          uSunPos: { value: new THREE.Vector3() },
          uKind: { value: look.kind },
          uColorA: { value: new THREE.Color(look.a) },
          uColorB: { value: new THREE.Color(look.b) },
          uAtmo: { value: new THREE.Color(look.atmo ?? "#000000") },
          uAtmoStrength: { value: look.atmoStrength ?? 0 },
          uBands: { value: look.bands ?? 0 },
          uTime: { value: 0 },
          uMap: { value: null as THREE.Texture | null },
          uHasMap: { value: 0 },
          uRingN: { value: new THREE.Vector3() },
          uCenter: { value: new THREE.Vector3() },
        },
      });
      const file = look.map;
      if (file) {
        this.wanted.set(key, () => {
          mat.uniforms.uMap.value = load(file, () => {
            mat.uniforms.uHasMap.value = 1;
          });
        });
      }
      this.materials.push(mat);
      this.meshes.set(key, new THREE.Mesh(sphere, mat));
    }
    for (const m of this.meshes.values()) {
      m.matrixAutoUpdate = false;
      this.scene.add(m);
    }
    this.earth = new Earth(opt.textures, opt.sparing === true);
    this.scene.add(this.earth.group);
    // Saturn's rings, geometry in km in the ring plane (local x-y)
    const r = opt.rings;
    this.ringMaterial = new THREE.ShaderMaterial({
      vertexShader: RING_VERTEX,
      fragmentShader: RING_FRAGMENT,
      uniforms: {
        uSunPos: { value: new THREE.Vector3() },
        uCenter: { value: new THREE.Vector3() },
        uPlanetR: { value: 60_268 },
        uNormal: { value: new THREE.Vector3(0, 0, 1) },
        uInner: { value: r.innerM / 1000 },
        uOuter: { value: r.outerM / 1000 },
        uCassIn: { value: r.cassiniInnerM / 1000 },
        uCassOut: { value: r.cassiniOuterM / 1000 },
      },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(r.innerM / 1000, r.outerM / 1000, 256, 1),
      this.ringMaterial,
    );
    this.ring.matrixAutoUpdate = false;
    this.scene.add(this.ring);

    // The ship (about 60 m long) and the stations, drawn to scale (km).
    this.ship = buildShip(this.materials);
    for (const key of ["highwatch", "moorings", "fulcrum", "selene"] as const) {
      const group = buildStation(key, this.materials);
      this.stations.set(key, group);
      this.scene.add(group);
    }
    this.plume = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.ShaderMaterial({
        vertexShader: GLOW_VERTEX,
        fragmentShader: GLOW_FRAGMENT,
        uniforms: { uColor: { value: new THREE.Color("#9fd0ff") }, uCore: { value: 0.15 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    this.plume.scale.setScalar(0.05);
    this.scene.add(this.ship, this.plume);

    this.route = new THREE.Line(
      new THREE.BufferGeometry(),
      new THREE.LineDashedMaterial({
        color: SHIP_COLOR,
        dashSize: 1,
        gapSize: 1,
        transparent: true,
        opacity: 0.7,
      }),
    );
    this.route.frustumCulled = false;
    this.scene.add(this.route);

    this.buildLabels();
    const et = opt.now();
    this.a = opt.sample(Math.floor(et));
    this.b = opt.sample(Math.floor(et) + 1);
    this.refreshOrbits(et);
    this.focus = initialFocus;
    this.placeCamera(initialFocus, this.frame(et));

    this.resize = new ResizeObserver(() => this.onResize());
    this.resize.observe(host);
    this.running = !opt.asleep;
    this.onResize();
    if (this.running) this.raf = requestAnimationFrame(this.loop);
  }

  /** Move the camera's focus to another object, with a flight one can follow. */
  setFocus(key: FocusKey) {
    if (key === this.focus && !this.flight) {
      this.placeCamera(key, this.frame(this.opt.now()));
      return;
    }
    this.fly(key);
  }

  /** Where the camera is from what it looks at, km. */
  setDistance(km: number) {
    if (this.flight) this.fly(this.focus, km);
    else this.eye.position.setLength(km);
  }

  /** Lays the map flat on this plane and looks down on it from the side. */
  setPlane(plane: PlaneKey | undefined) {
    if (plane === this.plane) return;
    this.plane = plane;
    this.fly(this.focus, this.flight?.to ?? this.eye.position.length());
  }

  /** From where the camera is now, also in the middle of another flight. */
  private fly(key: FocusKey, km?: number, direction?: THREE.Vector3) {
    const f = this.frame(this.opt.now());
    const old = this.flight;
    const from: Anchor = old ? { from: old.from, to: this.focus, share: old.share } : this.focus;
    this.focus = key;
    const gap = len(sub(this.positionOf(key, f), this.anchor(from, f))) / 1000;
    const to = km ?? this.defaultDistance(key, f);
    const way = journey(this.eye.position.length(), to, gap);
    const look = this.camera.quaternion.clone();
    const toDir = direction ?? this.viewDirection(key, f);
    const turned = new THREE.Vector3(0, 0, 1).applyQuaternion(look).angleTo(toDir);
    this.flight = {
      from, start: performance.now(), seconds: Math.min(Math.max(1.2, 0.6 * way.length, turned), 5.5), way, share: 0, look, to,
      toDir: toDir.applyQuaternion(this.axes(key, f).invert()),
    };
  }

  /** The middle of the view at the start of a flight. */
  private anchor(a: Anchor, f: Frame): Vec {
    return typeof a === "object" ? lerpVec(this.anchor(a.from, f), this.positionOf(a.to, f), a.share) : this.positionOf(a, f);
  }

  /** So much of the picture something lies over at the left and below, px: its middle is the middle of the rest. */
  setCovered(left: number, bottom: number) {
    this.covered = [left, bottom];
  }

  /** Something is suddenly elsewhere: nothing looked up before counts any more. */
  lookAgain() {
    const et = Math.floor(this.opt.now());
    this.a = this.opt.sample(et);
    this.b = this.opt.sample(et + 1);
    this.own = this.chosen = undefined;
  }

  /** Draws a ring around this one, and its orbit. */
  setPicked(key: FocusKey | undefined) {
    this.picked = key;
  }

  /** All of the orbit this one is on, with what it goes round in the middle. */
  showOrbit(key: FocusKey) {
    const f = this.frame(this.opt.now());
    const way = this.wayOf(key, f, this.opt.now());
    if (!way) return;
    const reach = Math.max(...way.points.map((p) => p.length()));
    // Looked at from above, and from the side of the Sun. On a screen held upright there is less room to the sides.
    const [a, b] = [way.points[0], way.points[Math.floor(way.points.length / 4)]];
    const up = a.clone().cross(b).normalize();
    const middle = this.positionOf(way.around, f);
    const toSun = new THREE.Vector3(-middle.x, -middle.y, -middle.z);
    if (toSun.lengthSq() === 0) toSun.copy(a);
    if (up.dot(toSun) < 0 && way.around !== "sun") up.negate();
    else if (way.around === "sun" && up.z < 0) up.negate();
    toSun.addScaledVector(up, -up.dot(toSun)).normalize();
    this.picked = key;
    this.fly(way.around, 2.9 * reach * Math.max(1, Math.min(1 / this.camera.aspect, 2)) ** 0.8, up.multiplyScalar(1.1).add(toSun).normalize());
  }

  /** The way this one goes round something else, km from the middle of that. */
  private wayOf(key: FocusKey, f: Frame, et: number): { around: SceneKey; points: THREE.Vector3[]; burnt?: SortieOrbit } | undefined {
    const flat = (path: SortieOrbit, around: SceneKey) => ({ around, points: path.points.map((p) => new THREE.Vector3(p.x / 1000, p.y / 1000, p.z / 1000)), burnt: path });
    if (key === "own") {
      const path = this.opt.ownOrbit?.(et);
      return path && flat(path, f.near?.body ?? "earth");
    }
    if (isCraft(key)) {
      const c = this.craft(key, f);
      if (!c || !("velocity" in c) || !this.opt.path) return undefined;
      const body = bodyOf(c.position, f);
      return flat(this.opt.path(body, sub(c.position, f.bodies.get(body)!.position), c.velocity), body);
    }
    if (isStation(key)) {
      const s = this.opt.stationPath(key, et);
      return flat(s.path, s.body);
    }
    const line = this.orbitObjects.get(key as SceneKey);
    if (!line) return undefined;
    const at = line.line.geometry.getAttribute("position");
    return { around: line.around, points: Array.from({ length: at.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(at, i)) };
  }

  /** Overview of the planets: focus on the Sun, from far out. */
  overview() {
    this.fly("sun", 1.2e9);
  }

  /** Stands still while nobody can see it. */
  setRunning(on: boolean) {
    if (on === this.running) return;
    this.running = on;
    cancelAnimationFrame(this.raf);
    if (on) {
      this.onResize();
      this.lastFrame = performance.now();
      this.raf = requestAnimationFrame(this.loop);
    } else if (this.drawnAt) this.park();
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resize.disconnect();
    this.controls.dispose();
    this.earth.dispose();
    for (const t of this.textures) t.dispose();
    this.crafts?.dispose();
    this.gl.dispose();
    // Browsers keep only a few of them, and the flight wants the memory at once.
    this.gl.forceContextLoss();
    for (const el of [this.gl.domElement, this.lines, this.labels]) this.host.removeChild(el);
  }

  // --- time and data -------------------------------------------------------------------

  /** Interpolated state at et, sampling the core every second. */
  private frame(et: number): Frame {
    if (et > this.b.et || et < this.a.et - 1) {
      if (et > this.b.et + 1 || et < this.a.et - 1) {
        this.a = this.opt.sample(Math.floor(et));
      } else {
        this.a = this.b;
      }
      this.b = this.opt.sample(Math.floor(et) + 1);
    }
    const t = Math.min(Math.max((et - this.a.et) / (this.b.et - this.a.et), 0), 1);
    const bodies: Frame["bodies"] = new Map();
    this.a.bodies.forEach((ba, i) => {
      const bb = this.b.bodies[i];
      bodies.set(ba.key, {
        position: lerpVec(ba.position, bb.position, t),
        pole: ba.pole,
        prime: lerpVec(ba.primeMeridian, bb.primeMeridian, t),
        eqR: ba.equatorialRadiusM,
        polR: ba.polarRadiusM,
      });
    });
    const places: Frame["places"] = new Map();
    this.a.places.forEach((pa, i) => places.set(pa.key, lerpVec(pa.position, this.b.places[i].position, t)));
    let ship: Frame["ship"];
    const sa = this.a.ship;
    const sb = this.b.ship;
    if (sa && sb) {
      ship = {
        position: beside(lerpVec(sa.position, sb.position, t), sb.dockedAt),
        nose: lerpVec(sa.nose, sb.nose, t),
        thrust: sa.accelerationMPerS2 !== 0,
        route: sa.route,
        dockedAt: sa.dockedAt,
        orbitOf: sa.orbitOf,
      };
    }
    const contacts: Frame["contacts"] = new Map();
    for (const ca of this.a.contacts) {
      const cb = this.b.contacts.find((c) => c.id === ca.id);
      if (cb) {
        contacts.set(`contact-${ca.id}`, {
          position: lerpVec(ca.position, cb.position, t),
          name: ca.name,
          burning: ca.burning,
        });
      }
    }
    const live = this.opt.live?.();
    const near = live ? around(live, bodies.get("earth")!.position) : this.a.near && this.b.near && lerpNear(this.a.near, this.b.near, t);
    return { bodies, places, ship, contacts, near };
  }

  private refreshOrbits(et: number) {
    this.orbitsAt = performance.now();
    for (const o of this.opt.orbits(et)) {
      const pts = new Float32Array(o.points.length);
      let radius = 0;
      for (let i = 0; i < o.points.length; i += 3) {
        pts[i] = o.points[i] / 1000;
        pts[i + 1] = o.points[i + 1] / 1000;
        pts[i + 2] = o.points[i + 2] / 1000;
        radius = Math.max(radius, Math.hypot(pts[i], pts[i + 1], pts[i + 2]));
      }
      let obj = this.orbitObjects.get(o.key);
      if (!obj) {
        const line = new THREE.Line(
          new THREE.BufferGeometry(),
          new THREE.LineDashedMaterial({
            color: this.opt.colors[o.key as SceneKey] ?? PLACE_COLOR, transparent: true, opacity: 0.5,
            dashSize: 1, gapSize: 0,
          }),
        );
        line.frustumCulled = false;
        this.scene.add(line);
        obj = { line, radiusKm: radius, around: o.around };
        this.orbitObjects.set(o.key, obj);
      }
      obj.line.geometry.setAttribute("position", new THREE.BufferAttribute(pts, 3));
      obj.line.computeLineDistances();
      obj.radiusKm = radius;
    }
  }

  private positionOf(key: FocusKey, f: Frame): Vec {
    if (key === "ship") return f.ship?.position ?? f.bodies.get("earth")!.position;
    if (key === "own") return f.near?.own?.position ?? f.bodies.get("earth")!.position;
    // Whoever is gone leaves the middle to the own ship.
    if (isCraft(key)) return this.craft(key, f)?.position ?? this.positionOf("own", f);
    if (isStation(key) && (key !== "highwatch" || f.near?.stations.highwatch)) return (f.near?.stations[key] ?? f.bodies.get("earth")!).position;
    const body = f.bodies.get(key as SceneKey);
    if (body) return body.position;
    return f.places.get(key as PlaceKey)!;
  }

  private craft(key: CraftKey, { near }: Frame): OwnSnapshot | Blip | undefined {
    const id = key.slice(6);
    return near?.others.find((s) => s.id === id) ?? near?.blips.find((b) => b.id === id);
  }

  /** A good camera distance for an object, km. */
  private defaultDistance(key: FocusKey, f: Frame): number {
    if (key === "ship") {
      const earth = f.bodies.get("earth")!.position;
      const fromEarth = f.ship ? len(sub(f.ship.position, earth)) / 1000 : 7000;
      return Math.min(Math.max(3.2 * fromEarth, 25_000), 2e6);
    }
    // On a screen held upright there is less room to the sides.
    const wide = Math.max(1, Math.min(1 / this.camera.aspect, 2)) ** 0.7;
    const own = f.near?.own;
    // Tidewater is too big to show all of it with the ship; Carillon is not.
    if (key === "own" && own) return ((own.docked && f.near!.body !== "moon" ? 4.6 : 3) * own.lengthM * wide) / 1000;
    if (isCraft(key)) {
      const c = this.craft(key, f);
      return ((c && "lengthM" in c ? c.lengthM : 60) / 1000) * 4 * wide;
    }
    if (isStation(key) && (key !== "highwatch" || f.near)) return STATION_KM[key] * (key === "tidewater" ? 2.2 : 3.4) * wide;
    if (key === "sun") return 4.5e6;
    const body = f.bodies.get(key as SceneKey);
    if (body) return (body.eqR / 1000) * (key === "earth" ? 3.6 : key === "saturn" ? 7 : 4.5);
    return 1.1;
  }

  /** Put the camera at a good distance and angle: towards the Sun, so the lit side shows. */
  private placeCamera(key: FocusKey, f: Frame) {
    this.turn.copy(this.axes(key, f));
    this.eye.position.copy(this.viewDirection(key, f).applyQuaternion(this.turn.clone().invert())
      .multiplyScalar(this.defaultDistance(key, f)));
    this.controls.target.set(0, 0, 0);
    this.controls.update();
  }

  /** Axes the view hangs on. Beside the ship z points away from the body it circles, so that
   *  body stays below and its ground passes underneath. Elsewhere the ecliptic. */
  private axes(key: FocusKey, f: Frame): THREE.Quaternion {
    if (this.plane) return this.planeAxes(f);
    const hangs = key === "ship" ? f.ship : key === "own" ? f.near?.own : isStation(key) ? f.near?.stations[key] : undefined;
    if (!hangs) return new THREE.Quaternion();
    const p = hangs.position;
    const away = sub(p, f.bodies.get(bodyOf(p, f))!.position);
    const z = new THREE.Vector3(away.x, away.y, away.z).normalize();
    // Any fixed direction will do for the rest; the orbit's plane never contains this one long.
    const x = new THREE.Vector3(0, 0, 1).cross(z);
    if (x.lengthSq() < 1e-4) x.set(1, 0, 0);
    x.normalize();
    return new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z));
  }

  /** Axes of the chosen plane, z upright on it: x to the vernal equinox, along the line where the
   *  orbit crosses the ecliptic, or along the nose. */
  private planeAxes(f: Frame): THREE.Quaternion {
    const own = f.near?.own;
    if (this.plane === "ship" && own) {
      const { x, y, z, w } = own.attitude;
      // The body has its nose along x and up along y.
      return new THREE.Quaternion(x, y, z, w).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2));
    }
    const rider = own ?? f.near?.stations.carillon ?? f.near?.stations.tidewater;
    if (this.plane === "ecliptic" || !rider) return new THREE.Quaternion();
    const z = away(rider.position, f).cross(new THREE.Vector3(rider.velocity.x, rider.velocity.y, rider.velocity.z)).normalize();
    if (z.lengthSq() < 0.5) return new THREE.Quaternion();
    const x = new THREE.Vector3(0, 0, 1).cross(z);
    if (x.lengthSq() < 1e-6) x.set(1, 0, 0);
    x.normalize();
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z));
  }

  /** Direction from the object to the camera for a good first look. */
  private viewDirection(key: FocusKey, f: Frame): THREE.Vector3 {
    const p = this.positionOf(key, f);
    const toSun = new THREE.Vector3(-p.x, -p.y, -p.z).normalize();
    const dir = new THREE.Vector3();
    if (this.plane) {
      const q = this.planeAxes(f);
      const up = UP.clone().applyQuaternion(q);
      // Ship: over its stern, like the hologram. Near the Earth: from outside with the ground behind,
      // and from astern, so that what lies ahead on the same orbit is up in the picture.
      if (this.plane === "ship") return dir.set(-1, 0, 0).applyQuaternion(q).addScaledVector(up, 0.7).normalize();
      const body = key === "earth" || key === "moon";
      const out = body && f.near?.own && f.near.body === key ? away(f.near.own.position, f) : body || key === "sun" ? toSun : away(p, f);
      out.addScaledVector(up, -out.dot(up));
      if (out.lengthSq() < 1e-6) out.set(1, 0, 0).applyQuaternion(q);
      if (this.plane === "orbit" && !body && key !== "sun") {
        out.normalize();
        out.addScaledVector(up.clone().cross(out), -1.3);
      }
      return dir.copy(out.normalize()).addScaledVector(up, body ? 1.6 : 0.85).normalize();
    }
    const { own, stations } = f.near ?? {};
    const port = own?.docked && key === "own" && (f.near!.body === "moon" ? stations!.tidewater : stations!.carillon);
    if (port && f.near!.body === "moon") {
      // Across the tubes of the docks and a little from their end, so that the cylinder stands behind, not before the ship.
      // They are open to both sides: from that of the Sun.
      const q = new THREE.Quaternion(port.attitude.x, port.attitude.y, port.attitude.z, port.attitude.w);
      const back = q.clone().invert();
      const at = kmBetween(port.position, p).applyQuaternion(back);
      return dir.set(at.x < 0 ? -0.6 : 0.6, -0.25, toSun.clone().applyQuaternion(back).z < 0 ? -1 : 1).applyQuaternion(q).normalize();
    }
    if ((key === "own" && own) || (isStation(key) && key !== "highwatch")) {
      const middle = f.bodies.get(bodyOf(p, f))!.position;
      const away = new THREE.Vector3(p.x - middle.x, p.y - middle.y, p.z - middle.z).normalize();
      // Docked: from outside, with the station behind the ship. Else towards the lit side.
      const out = port
        ? new THREE.Vector3(p.x - port.position.x, p.y - port.position.y, p.z - port.position.z).normalize()
          .addScaledVector(toSun, 0.35)
        : toSun.clone().applyAxisAngle(away, 0.9);
      out.addScaledVector(away, -out.dot(away));
      if (out.lengthSq() < 1e-4) out.set(-away.y, away.x, 0);
      dir.copy(out.normalize()).addScaledVector(away, 0.26);
    } else if ((key === "earth" || key === "moon") && own && f.near!.body === key) {
      // So that the ship is on the near side, and some of the day to be seen.
      dir.copy(away(own.position, f));
      // From above or below its orbit, or that would be nothing but a line.
      const normal = dir.clone().cross(new THREE.Vector3(own.velocity.x, own.velocity.y, own.velocity.z)).normalize();
      dir.addScaledVector(normal, normal.dot(toSun) < 0 ? -0.7 : 0.7).addScaledVector(toSun, 0.45);
    } else if (key === "ship" && f.ship) {
      const earth = f.bodies.get("earth")!.position;
      const away = new THREE.Vector3(p.x - earth.x, p.y - earth.y, p.z - earth.z).normalize();
      // From the side, so the gap between ship and ground shows, and towards the lit half.
      const side = toSun.clone().addScaledVector(away, -toSun.dot(away)).add(new THREE.Vector3(0, 0, 0.3));
      side.addScaledVector(away, -side.dot(away)).normalize();
      dir.copy(away).multiplyScalar(0.55).add(side);
    } else if (key === "sun") {
      dir.set(0.3, -1, 0.45);
    } else {
      dir.copy(toSun).applyAxisAngle(new THREE.Vector3(0, 0, 1), 0.6).add(new THREE.Vector3(0, 0, 0.3));
    }
    return dir.normalize();
  }

  // --- drawing ---------------------------------------------------------------------------

  private loop = () => {
    if (this.disposed || !this.running) return;
    this.raf = requestAnimationFrame(this.loop);
    const { fps } = this.opt;
    if (fps && performance.now() - this.drawnAt < 1000 / fps - 5) return;
    this.draw();
  };

  private draw() {
    const { fps } = this.opt;
    this.makeRoom();
    this.drawnAt = performance.now();
    const et = this.opt.now();
    // Planets take their time, also in the time-lapse of a flight.
    if (performance.now() - this.orbitsAt > 60_000) this.refreshOrbits(et);
    const f = this.frame(et);

    // Focus, with the flight between two objects.
    let focus = this.positionOf(this.focus, f);
    const clock = performance.now();
    const dt = Math.min((clock - this.lastFrame) / 1000, 0.1);
    this.lastFrame = clock;
    const axes = this.axes(this.focus, f);
    const { flight } = this;
    let look: THREE.Quaternion | undefined;
    if (flight) {
      const k = Math.min((clock - flight.start) / (flight.seconds * 1000), 1);
      const { share, distance } = flight.way.at(smoothstep(0, 1, k));
      flight.share = share;
      focus = lerpVec(this.anchor(flight.from, f), focus, share);
      // One single turn from the first look to the last, upright at both ends.
      const last = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(flight.toDir, ORIGIN, UP)).premultiply(axes);
      look = flight.look.clone().slerp(last, smoothstep(0, 1, k));
      this.turn.copy(axes);
      this.eye.position.set(0, 0, distance).applyQuaternion(look);
      // Never through the ground.
      const low = this.eye.position.clone().add(kmBetween(f.bodies.get("earth")!.position, focus));
      if (low.length() < GROUND_KM) this.eye.position.addScaledVector(low.clone().normalize(), GROUND_KM - low.length());
      this.eye.position.applyQuaternion(this.turn.clone().invert());
      if (k >= 1) this.flight = undefined;
    }
    if (fps && !flight) {
      const t = this.drawnAt / 1000;
      const sway = 0.45 * Math.sin(t * 0.11);
      this.eye.position.applyAxisAngle(UP, Math.abs(sway - this.swayed) < 0.2 ? sway - this.swayed : 0);
      this.swayed = sway;
    }
    this.controls.minDistance = flight ? 0 : this.minDistance(this.focus, f);
    this.controls.update();
    this.turn.slerp(axes, 1 - Math.exp(-dt * 5));
    this.camera.position.copy(this.eye.position).applyQuaternion(this.turn);
    const free = flight ? 1 : this.freeShare(focus, f);
    // In at once, or it would be inside for a moment; out again without a jump.
    this.pulled = free < this.pulled ? free : this.pulled + (free - this.pulled) * (1 - Math.exp(-dt * 4));
    this.camera.position.multiplyScalar(this.pulled);
    const upright = this.turn.clone().multiply(this.eye.quaternion);
    if (look) this.tilt.copy(upright).invert().multiply(look);
    else this.tilt.slerp(new THREE.Quaternion(), 1 - Math.exp(-dt * 5));
    this.camera.quaternion.copy(upright).multiply(this.tilt);
    this.camera.updateMatrixWorld();

    const rel = (v: Vec) => new THREE.Vector3((v.x - focus.x) / 1000, (v.y - focus.y) / 1000, (v.z - focus.z) / 1000);
    const pxPerRad = this.gl.domElement.clientHeight / 2 / Math.tan((this.camera.fov * Math.PI) / 360);
    const sunRel = rel({ x: 0, y: 0, z: 0 });
    const time = performance.now() / 1000;
    for (const m of this.materials) {
      if (m.uniforms.uSunPos) m.uniforms.uSunPos.value.copy(sunRel);
      if (m.uniforms.uTime) m.uniforms.uTime.value = time;
    }

    // Bodies: oriented ellipsoids. Sphere geometry: local y = pole, local x = longitude 0,
    // local z = longitude 90° west.
    for (const [key, b] of f.bodies) {
      const pos = rel(b.position);
      const pole = new THREE.Vector3(b.pole.x, b.pole.y, b.pole.z);
      const prime = new THREE.Vector3(b.prime.x, b.prime.y, b.prime.z).normalize();
      const west = new THREE.Vector3().crossVectors(prime, pole);
      const eq = b.eqR / 1000;
      const pol = b.polR / 1000;
      if (this.wanted.has(key) && (eq / pos.distanceTo(this.camera.position)) * pxPerRad > 3) {
        this.wanted.get(key)!();
        this.wanted.delete(key);
      }
      this.ball.set(
        prime.x * eq, pole.x * pol, west.x * eq, pos.x,
        prime.y * eq, pole.y * pol, west.y * eq, pos.y,
        prime.z * eq, pole.z * pol, west.z * eq, pos.z,
        0, 0, 0, 1,
      );
      if (key === "earth") {
        this.earth.update(this.gl, this.ball, this.camera.position, sunRel, pxPerRad * this.gl.getPixelRatio());
        continue;
      }
      const mesh = this.meshes.get(key)!;
      mesh.matrix.copy(this.ball);
      mesh.matrixWorldNeedsUpdate = true;
      if (key === "saturn") {
        const ringX = prime;
        const ringY = new THREE.Vector3().crossVectors(pole, prime);
        this.ring.matrix.set(
          ringX.x, ringY.x, pole.x, pos.x,
          ringX.y, ringY.y, pole.y, pos.y,
          ringX.z, ringY.z, pole.z, pos.z,
          0, 0, 0, 1,
        );
        this.ring.matrixWorldNeedsUpdate = true;
        this.ringMaterial.uniforms.uSunPos.value.copy(sunRel);
        this.ringMaterial.uniforms.uCenter.value.copy(pos);
        this.ringMaterial.uniforms.uPlanetR.value = eq;
        this.ringMaterial.uniforms.uNormal.value.copy(pole);
        const own = (mesh.material as THREE.ShaderMaterial).uniforms;
        own.uRingN.value.copy(pole);
        own.uCenter.value.copy(pos);
      }
    }

    const camDist = this.camera.position.length();

    // Sun glow: at least 70 px wide, at most 12 solar radii.
    const sunR = f.bodies.get("sun")!.eqR / 1000;
    const sunDist = sunRel.distanceTo(this.camera.position);
    const minWorld = (70 / pxPerRad) * sunDist;
    const glowSize = Math.max(minWorld, sunR * 12);
    this.glow.position.copy(sunRel);
    this.glow.quaternion.copy(this.camera.quaternion);
    this.glow.scale.setScalar(glowSize);
    this.glowMaterial.uniforms.uCore.value = Math.max((2 * sunR) / glowSize, 0.05);

    // Orbit lines fade out when the camera is close compared to the orbit (the line would
    // then be visibly off the planet: it is an ellipse, the planet's position is exact).
    const earthRel = rel(f.bodies.get("earth")!.position);
    for (const [key, o] of this.orbitObjects) {
      const centre = o.around === "sun" ? sunRel : rel(f.bodies.get(o.around)!.position);
      o.line.position.copy(centre);
      const ratio = camDist / o.radiusKm;
      const mat = o.line.material as THREE.LineDashedMaterial;
      mat.opacity = 0.55 * smoothstep(0.0015, 0.015, ratio);
      // Lines of moons only near their planet.
      const near = o.around === "sun" || centre.distanceTo(this.camera.position) < 130 * o.radiusKm;
      o.line.visible = mat.opacity > 0.01 && near;
      if (this.stations.has(key as PlaceKey)) {
        // The orbit the ship is on stands out; the others only hint at where the stations are.
        const own = f.ship?.orbitOf === key;
        mat.color.set(own ? SHIP_COLOR : PLACE_COLOR);
        mat.opacity *= own ? 1.6 : 0.5;
        // Dashes that stand still in space: up close the ship is seen running along them.
        mat.dashSize = own ? OWN_DASH_KM : 1;
        mat.gapSize = own ? OWN_DASH_KM * 0.7 : 0;
        // The own ship's line is there already.
        if (key === "highwatch" && f.near?.own?.docked) o.line.visible = false;
      }
    }

    // Ship and route
    const nearEarth = earthRel.distanceTo(this.camera.position) < REGION_RANGE_KM;
    if (f.ship) {
      const sp = rel(f.ship.position);
      this.ship.visible = true;
      this.ship.position.copy(sp);
      const dir = new THREE.Vector3(f.ship.nose.x, f.ship.nose.y, f.ship.nose.z);
      if (dir.lengthSq() > 0) this.ship.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
      this.plume.visible = f.ship.thrust;
      if (f.ship.thrust) {
        this.plume.position.copy(sp).addScaledVector(dir, -0.046);
        this.plume.quaternion.copy(this.camera.quaternion);
      }
      const route = f.ship.route;
      this.route.visible = !!route && nearEarth;
      if (route) {
        // Points relative to the Earth, in km; the line moves with the Earth.
        if (route !== this.routePoints) {
          this.routePoints = route;
          this.route.geometry.dispose();
          this.route.geometry = new THREE.BufferGeometry().setFromPoints(
            route.map((p) => new THREE.Vector3(p.x / 1000, p.y / 1000, p.z / 1000)),
          );
          this.route.computeLineDistances();
        }
        this.route.position.copy(earthRel);
        const mat = this.route.material as THREE.LineDashedMaterial;
        mat.dashSize = camDist * 0.02;
        mat.gapSize = camDist * 0.015;
        // Up close the line would be visibly off the ship (it joins samples of the path).
        mat.opacity = 0.7 * smoothstep(50, 1500, sp.distanceTo(this.camera.position));
      }
    } else {
      this.ship.visible = false;
      this.plume.visible = false;
      this.route.visible = false;
    }

    this.drawCrafts(f, rel, sunRel, earthRel);
    // Stations: to scale, only worth drawing close up.
    for (const [key, group] of this.stations) {
      const pos = rel(f.places.get(key)!);
      if (key === "highwatch" && this.crafts && f.near) {
        group.visible = false;
        continue;
      }
      group.visible = pos.distanceTo(this.camera.position) < 2_000;
      group.position.copy(pos);
      group.rotation.set(0.35, 0, time * 0.05);
    }

    // Stars: same orientation as the camera, at infinity.
    this.starCamera.quaternion.copy(this.camera.quaternion);
    this.gl.clear();
    this.gl.render(this.starScene, this.starCamera);
    this.gl.clearDepth();
    this.gl.render(this.scene, this.camera);

    this.drawLines(f, et, rel, earthRel, pxPerRad);
    this.updateLabels(f, rel, pxPerRad, nearEarth);
  }

  /** Plane, orbits, signs and arrows. */
  private drawLines(f: Frame, et: number, rel: (v: Vec) => THREE.Vector3, earthRel: THREE.Vector3, pxPerRad: number) {
    const { near } = f;
    const { live, fps, length = String, burnHeightM = 0 } = this.opt;
    const own = near?.own;
    const camDist = this.camera.position.length();
    const clock = performance.now();
    const again = live ? ORBIT_AGAIN.live : ORBIT_AGAIN.still;
    if (!this.own || clock - this.own.at > again) this.own = { at: clock, path: this.opt.ownOrbit?.(et) };
    // What is picked, else what the camera looks at, shows its orbit from any distance.
    const key = fps ? undefined : this.picked ?? this.focus;
    const gone = key === undefined || (isCraft(key) && !this.craft(key, f));
    const at = gone ? undefined : rel(this.positionOf(key, f));
    if (gone || !at) this.chosen = undefined;
    else if (this.chosen?.key !== key || clock - this.chosen.at > (at.distanceTo(this.camera.position) < NEARBY_KM ? CHOSEN_AGAIN.near : CHOSEN_AGAIN.far)) {
      this.chosen = { at: clock, key, way: this.wayOf(key, f, et) };
    }

    /** What the own ship flies round. */
    const home = near?.body ?? "earth";
    const homeRel = rel(f.bodies.get(home)!.position);
    const homeR = f.bodies.get(home)!.eqR / 1000;
    const about = (p: Vec) => new THREE.Vector3(p.x / 1000, p.y / 1000, p.z / 1000).add(homeRel);
    const paths: Path[] = [];
    const add = (path: SortieOrbit | undefined, at: Vec | undefined, color: string) => {
      // Close by the line would be visibly off the ship: it is as old as the last look.
      const strength = at && path ? smoothstep(150, 2000, rel(at).distanceTo(this.camera.position)) : 0;
      if (strength < 0.02 || !path) return;
      const low = path.points.map((p) => len(p) - homeR * 1000);
      const ground = low.findIndex((x) => x < 0);
      paths.push({ points: path.points.slice(0, ground < 0 ? undefined : ground).map(about), color, strength, burns: (i) => home === "earth" && low[i] < burnHeightM });
    };
    if (key !== "own") add(this.own.path, own?.position, SHIP_COLOR);
    // Last, over the others
    const way = this.chosen?.way;
    if (way && key && at) {
      const middle = rel(f.bodies.get(way.around)!.position);
      const low = way.burnt && way.points.map((p) => p.length() - f.bodies.get(way.around)!.eqR / 1000);
      const ground = low?.findIndex((x) => x < 0) ?? -1;
      const craft = isCraft(key) ? this.craft(key, f) : undefined;
      const body = f.bodies.get(key as SceneKey);
      paths.push({
        points: way.points.slice(0, ground < 0 ? undefined : ground).map((p) => p.clone().add(middle)), strength: 1,
        color: key === "own" ? SHIP_COLOR : isStation(key) ? CHOSEN_COLOR : body ? this.opt.colors[key as SceneKey] ?? PLACE_COLOR : craft && "foe" in craft && craft.foe ? FOE_COLOR : OTHER_COLOR,
        burns: way.around === "earth" && low ? (i) => low[i] < burnHeightM / 1000 : undefined,
        round: { at, km: isStation(key) ? 1.25 * STATION_KM[key] : body ? 1.03 * body.eqR / 1000 : 0.75 * ((craft ?? own) as OwnSnapshot).lengthM / 1000 },
      });
    }

    const notes: Sheet["notes"] = [];
    const o = this.own.path;
    // On a circle neither point means anything; from nearby they are out of the picture.
    if (o && !fps && paths.length > 0 && camDist > 2_000 && camDist < 400_000 && (o.highM === undefined || o.highM - o.lowM > 10_000)) {
      const when = (s: number | undefined) => (s === undefined || s < 0 || !this.opt.time ? [] : [this.opt.time(s)]);
      if (o.lowM > 0) notes.push({ at: about(o.lowAt), lines: [`Tiefster ${length(o.lowM)}`, ...when(o.toLowS)], burns: home === "earth" && o.lowM < burnHeightM });
      if (o.highAt) notes.push({ at: about(o.highAt), lines: [`Höchster ${length(o.highM!)}`, ...when(o.toHighS)], burns: false });
    }

    let plane: Sheet["plane"];
    let arrows: number | undefined;
    if (this.plane) {
      const q = this.turn;
      const [x, y, z] = [new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), UP.clone()].map((v) => v.applyQuaternion(q));
      const rings = ringsFor(camDist * 1000);
      const [main] = [...rings].sort((a, b) => b.strength - a.strength);
      arrows = live && main.step <= ARROWS_KM * 1000 ? arrowTime(main.step) : undefined;
      const compass: { to: THREE.Vector3; text: string }[] = [];
      if (this.plane === "ship") compass.push({ to: x, text: "Bug" });
      else if (this.plane === "orbit" && homeRel.length() > homeR && homeRel.length() < 1e6) {
        const down = homeRel.clone().normalize();
        compass.push({ to: down, text: this.opt.names[home] }, { to: down.clone().cross(z), text: "Flugrichtung" });
      }
      plane = { x, y, z, rings: rings.map((r) => ({ km: r.step / 1000, strength: r.strength })), compass, text: (km) => length(km * 1000) };
      this.tell(main.step, arrows);
    } else this.tell(undefined, undefined);

    const signs: Sign[] = [];
    if (near && !fps && earthRel.distanceTo(this.camera.position) < REGION_RANGE_KM) {
      const sign = (key: FocusKey, shape: Sign["shape"], c: { position: Vec; drift?: Vec }, color: string, sizeKm: number, rest: Partial<Sign>): Sign => {
        const at = rel(c.position);
        const way = arrows && c.drift ? new THREE.Vector3(c.drift.x, c.drift.y, c.drift.z).multiplyScalar(arrows / 1000) : undefined;
        return {
          at, shape, color, way, picked: key === this.picked, quiet: false,
          drawn: (sizeKm / at.distanceTo(this.camera.position)) * pxPerRad > SIGN_PX, ...rest,
        };
      };
      const nose = ({ attitude: a }: CraftSnapshot) => new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion(a.x, a.y, a.z, a.w));
      for (const b of near.blips) {
        const color = b.kind === "vessel" ? VESSEL_COLOR : b.kind === "pod" && b.foe ? BOARDERS : b.foe ? FOE_COLOR : SHIP_COLOR;
        signs.push(sign(`craft:${b.id}`, b.kind, b, color, 0, {}));
      }
      for (const k of STATION_KEYS) {
        const s = near.stations[k];
        if (s) signs.push(sign(k, "station", s, PLACE_COLOR, STATION_KM[k], {}));
      }
      for (const s of near.others) {
        signs.push(sign(`craft:${s.id}`, "ship", s, s.color ?? (s.foe ? FOE_COLOR : OTHER_COLOR), s.lengthM / 1000, { nose: nose(s), quiet: s.docked || !s.there }));
      }
      if (own) signs.push(sign("own", "ship", own, SHIP_COLOR, own.lengthM / 1000, { nose: nose(own) }));
    }

    const around = way?.around;
    const bodies = (["earth", "moon", ...(around && around !== "earth" && around !== "moon" ? [around] : [])] as const).map((k) => ({ c: rel(f.bodies.get(k)!.position), r: f.bodies.get(k)!.eqR / 1000 }));
    drawChart(this.lines, {
      camera: this.camera, width: this.host.clientWidth, height: this.host.clientHeight, bodies, plane, paths, signs, notes,
      reaches: fps ? [] : (near?.reaches ?? []).map(({ position, radiusM, ...r }) => ({ ...r, at: rel(position), km: radiusM / 1000 })),
    });
  }

  private tell(rings: number | undefined, arrows: number | undefined) {
    const told = `${rings} ${arrows}`;
    if (told === this.told) return;
    this.told = told;
    this.opt.onScale?.(rings, arrows);
  }

  /** The ships of the universe and its stations. */
  private drawCrafts(f: Frame, rel: (v: Vec) => THREE.Vector3, sunRel: THREE.Vector3, earthRel: THREE.Vector3) {
    const { near } = f;
    if (!near) return;
    const { own } = near;
    const reach = Math.min(...[...Object.values(near.stations), ...(own ? [own] : [])].map((c) => rel(c.position).distanceTo(this.camera.position)));
    if (reach < CRAFT_RANGE_KM && !this.craftsAsked) {
      void this.buildCrafts(() => Promise.resolve());
    }
    if (!this.crafts) return;
    // Whose shadow and shine falls on them: that of the body beside which the camera is.
    const moon = f.bodies.get("moon")!;
    const atMoon = rel(moon.position).distanceTo(this.camera.position) * 1000 < NEAR_MOON_M;
    this.crafts.light(sunRel, atMoon ? rel(moon.position) : earthRel, (atMoon ? moon : f.bodies.get("earth")!).eqR / 1000);
    const place = (group: THREE.Group, c: CraftSnapshot, km: number) => {
      group.position.copy(rel(c.position));
      group.quaternion.set(c.attitude.x, c.attitude.y, c.attitude.z, c.attitude.w);
      // Smaller than a pixel nobody misses it.
      group.visible = group.position.distanceTo(this.camera.position) < km * 2500;
    };
    for (const key of ["carillon", "highwatch", "longshore"] as const) {
      const s = near.stations[key];
      if (s) place(this.crafts[key].group, s, STATION_KM[key]);
      else this.crafts[key].group.visible = false;
    }
    const tide = near.stations.tidewater;
    if (this.tide || (tide && rel(tide.position).distanceTo(this.camera.position) < CRAFT_RANGE_KM)) {
      const { group, living, fields } = this.crafts.tidewater();
      if (!this.tide) this.scene.add(this.tide = group);
      if (tide) place(group, tide, STATION_KM.tidewater);
      else group.visible = false;
      living.rotation.y = near.cylinderRad;
      fields.rotation.y = near.fieldsRad;
    }
    this.crafts.highwatch.spin.rotation.y = near.ringRad;
    this.crafts.carillon.levels.forEach((g, i) => {
      g.rotation.y = near.levelsRad[i];
    });
    const all = new Map<string, OwnSnapshot>(near.others.slice(0, OTHERS).map((s, i) => [`other-${i}`, s]));
    if (own) all.set("own", own);
    for (const [key, s] of all) {
      let hull = this.hulls.get(key);
      if (hull?.model !== s.model) {
        hull?.group.removeFromParent();
        this.hulls.set(key, hull = { model: s.model, group: this.crafts.ship(s.model) });
        this.scene.add(hull.group);
      }
      place(hull.group, s, s.lengthM / 1000);
    }
    for (const [key, hull] of this.hulls) if (!all.has(key)) hull.group.visible = false;
  }

  private async buildCrafts(pause: () => Promise<unknown>): Promise<void> {
    if (this.craftsAsked) return;
    this.craftsAsked = true;
    const { buildCrafts } = await import("./crafts");
    await pause();
    const crafts = await buildCrafts(pause);
    if (this.disposed) {
      crafts.dispose();
      return;
    }
    this.crafts = crafts;
    this.scene.add(...(["carillon", "highwatch", "longshore"] as const).map((k) => crafts[k].group));
  }

  /** Makes everything ready that the first picture needs, in small pieces, while something else is being looked at: without
   *  this the first look at the map stood still for a second or two (AP-58). `pause` waits for a good moment. */
  async prepare(pause: () => Promise<unknown>): Promise<void> {
    this.setRunning(false);
    const there = () => !this.disposed;
    await this.buildCrafts(pause);
    if (!there()) return;
    for (const [scene, camera] of [[this.starScene, this.starCamera], [this.scene, this.camera]] as const) {
      await pause();
      if (!there()) return;
      // Compiled beside the page where the browser can do that.
      await this.gl.compileAsync(scene, camera);
    }
    for (const t of this.textures) {
      for (let i = 0; i < 100 && there() && !t.image; i++) await pause();
      if (!there()) return;
      if (t.image) this.gl.initTexture(t);
      await pause();
    }
    // The first pictures fetch and paint what the Earth shows below the ship, a piece at a time; the size does not matter for it.
    this.park();
    for (let i = 0; i < 150 && there() && !this.running && !(i > 2 && this.earth.settled); i++) {
      this.draw();
      await pause();
    }
  }

  /** Keeps what took long to make and gives back the memory of the picture. */
  private park() {
    // Somebody may have opened the map while it was still being made ready: then it keeps its size.
    if (!this.opt.live || this.running) return;
    this.gl.setSize(2, 2, false);
    this.lines.width = this.lines.height = 1;
  }

  /** Looks at the own ship from this far, as when the map was opened for the first time. */
  reset(km: number) {
    this.flight = undefined;
    this.focus = "own";
    this.tilt.identity();
    this.placeCamera("own", this.frame(this.opt.now()));
    this.eye.position.setLength(km);
  }

  /** What things are called may change with the ship. */
  setNames(names: Record<FixedKey, string>) {
    for (const i of this.items) {
      const name = names[i.key as FixedKey];
      if (name !== undefined) i.text.textContent = name;
    }
  }

  /** How much of the way from the middle of the view to the camera is before the wall of Tidewater's cylinder, if
   *  the camera would be inside or behind it: 0 to 1. From far out one may look at all of the station. */
  private freeShare(focus: Vec, f: Frame): number {
    const tide = f.near?.stations.tidewater;
    if (!tide || this.camera.position.length() > 3) return 1;
    const back = new THREE.Quaternion(tide.attitude.x, tide.attitude.y, tide.attitude.z, tide.attitude.w).invert();
    const from = kmBetween(tide.position, focus).applyQuaternion(back);
    const way = this.camera.position.clone().applyQuaternion(back);
    // Between the planes at both ends, and within the round wall.
    const ends = [(CYLINDER.from - from.y) / way.y, (CYLINDER.to - from.y) / way.y].sort((a, b) => a - b);
    const a = way.x ** 2 + way.z ** 2;
    const b = from.x * way.x + from.z * way.z;
    const d = b * b - a * (from.x ** 2 + from.z ** 2 - CYLINDER.radius ** 2);
    if (d <= 0) return 1;
    const enters = Math.max(ends[0], (-b - Math.sqrt(d)) / a);
    const leaves = Math.min(ends[1], (-b + Math.sqrt(d)) / a);
    return enters > 0 && enters < 1 && leaves > enters ? enters : 1;
  }

  private minDistance(key: FocusKey, f: Frame): number {
    if (key === "own" && f.near?.own) return (1.1 * f.near.own.lengthM) / 1000;
    if (isCraft(key)) {
      const c = this.craft(key, f);
      return (1.1 * (c && "lengthM" in c ? c.lengthM : 60)) / 1000;
    }
    if (isStation(key) && (key !== "highwatch" || f.near)) return STATION_NEAR_KM[key];
    if (key === "ship") return 0.07;
    const body = f.bodies.get(key as SceneKey);
    if (body) return (body.eqR / 1000) * (key === "sun" ? 1.6 : 1.12);
    return 0.3;
  }

  /** Moves the middle of the picture there, softly. */
  private makeRoom() {
    const [x, y] = this.covered;
    const [u, v] = this.shifted;
    if (x === u && y === v) return;
    const near = Math.abs(x - u) + Math.abs(y - v) < 1;
    this.shifted = near ? [x, y] : [u + (x - u) * 0.22, v + (y - v) * 0.22];
    this.offset();
  }

  private offset() {
    const [w, h] = [this.host.clientWidth, this.host.clientHeight];
    const [x, y] = this.shifted;
    for (const c of [this.camera, this.starCamera]) {
      if (x || y) c.setViewOffset(w, h, -x / 2, y / 2, w, h);
      else c.clearViewOffset();
    }
  }

  private onResize() {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w === 0 || h === 0 || (this.opt.live && !this.running)) return;
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.starCamera.aspect = w / h;
    this.starCamera.updateProjectionMatrix();
    this.offset();
  }

  // --- labels ----------------------------------------------------------------------------

  private buildLabels() {
    const add = (key: LabelKey, color: string, priority: number) => {
      const el = document.createElement("div");
      Object.assign(el.style, {
        position: "absolute",
        left: "0",
        top: "0",
        display: "flex",
        alignItems: "center",
        gap: "6px",
        pointerEvents: "none",
        whiteSpace: "nowrap",
        color,
        fontSize: "12px",
        textShadow: "0 0 4px #000, 0 0 2px #000",
        willChange: "transform",
        userSelect: "none",
        padding: "6px",
        margin: "-6px",
      });
      const dot = document.createElement("div");
      Object.assign(dot.style, {
        width: "7px",
        height: "7px",
        borderRadius: "50%",
        background: color,
        boxShadow: `0 0 6px ${color}`,
        flex: "0 0 auto",
      });
      const text = document.createElement("span");
      text.textContent = this.opt.names[key as FixedKey] ?? "";
      const far = document.createElement("span");
      Object.assign(far.style, { opacity: "0.75", fontSize: "11px" });
      el.append(dot, text, far);
      this.labels.appendChild(el);
      this.items.push({ key, el, dot, text, far, priority });
    };
    // In flight one knows where one is: the name of somebody beside one matters more.
    add("own", SHIP_COLOR, this.opt.live ? 65 : 110);
    add("ship", SHIP_COLOR, 100);
    for (let i = 0; i < OTHERS; i++) add(`other-${i}`, OTHER_COLOR, 70);
    add("carillon", PLACE_COLOR, 45);
    add("tidewater", PLACE_COLOR, 44);
    add("longshore", PLACE_COLOR, 15);
    // Among the planets everybody looks for home first.
    add("earth", this.opt.colors.earth, 90);
    add("sun", this.opt.colors.sun, 80);
    add("moon", this.opt.colors.moon, 60);
    for (const k of ["jupiter", "saturn", "mars", "venus", "mercury", "uranus", "neptune"] as const) {
      add(k, this.opt.colors[k], 50);
    }
    for (const k of ["titan", "ganymede", "callisto", "io", "europa", "triton", "titania"] as const) {
      add(k, this.opt.colors[k], 30);
    }
    for (const k of ["highwatch", "moorings", "fulcrum", "selene"] as const) add(k, PLACE_COLOR, 20);
    for (let i = 0; i < CONTACTS; i++) add(`contact-${i}`, CONTACT_COLOR, 10);
    for (let i = 0; i < BLIPS; i++) add(`blip-${i}`, VESSEL_COLOR, 8);
    this.items.sort((a, b) => b.priority - a.priority);
  }

  private updateLabels(
    f: Frame,
    rel: (v: Vec) => THREE.Vector3,
    pxPerRad: number,
    nearEarth: boolean,
  ) {
    const w = this.gl.domElement.clientWidth;
    const h = this.gl.domElement.clientHeight;
    const camPos = this.camera.position;
    const forward = new THREE.Vector3();
    this.camera.getWorldDirection(forward);
    const occluders = [...f.bodies.entries()].map(([k, b]) => ({ key: k, c: rel(b.position), r: b.eqR / 1000 }));
    const placed: { x: number; y: number; wide: number }[] = [];
    const sun = f.bodies.has("sun") ? rel(f.bodies.get("sun")!.position).project(this.camera) : undefined;
    /** From far away all planets are close to the Sun: their words point away from it. */
    const beforeSun = (ndcX: number) => sun !== undefined && sun.z < 1 && Math.abs(sun.x) < 1 && ndcX < sun.x;
    this.shown = [];
    const ownAt = this.opt.live && f.near?.own?.position;
    // Those with a name, the nearest first
    const blips = !ownAt ? [] : f.near!.blips.filter((b) => b.name !== "" && b.kind !== "missile")
      .map((b) => ({ b, d: len(sub(b.position, ownAt)) })).sort((x, y) => x.d - y.d).slice(0, BLIPS);
    // What is picked is named before all others.
    const { picked } = this;
    const other = picked && isCraft(picked) ? (f.near?.others ?? []).findIndex((s) => `craft:${s.id}` === picked) : -1;
    const named = this.items.find((i) => i.key === (other < 0 ? picked : `other-${other}`));
    for (const item of named ? [named, ...this.items.filter((i) => i !== named)] : this.items) {
      let world: THREE.Vector3 | undefined;
      let radius = 0;
      let key = item.key as FocusKey;
      /** It flies: the lines have a sign for it, and it matters how far it is. */
      let craft: { position: Vec } | undefined;
      if (this.opt.fps && !IN_PICTURE.test(item.key)) {
        item.el.style.display = "none";
        continue;
      }
      if (item.key === "ship") {
        if (f.ship) world = rel(f.ship.position);
        radius = 0.03;
      } else if (item.key === "own") {
        // From far away the name of the Earth says more.
        if (nearEarth) craft = f.near?.own;
        radius = (f.near?.own?.lengthM ?? 0) / 2000;
      } else if (isStation(item.key) && (item.key !== "highwatch" || f.near)) {
        if (nearEarth) craft = f.near?.stations[item.key];
        radius = STATION_KM[item.key];
      } else if (item.key.startsWith("other-")) {
        const s = nearEarth ? f.near?.others[Number(item.key.slice(6))] : undefined;
        if (s) {
          craft = s;
          key = `craft:${s.id}`;
          say(item.text, s.name);
          item.el.style.opacity = s.there ? "1" : "0.65";
          item.el.style.color = s.color ?? (s.foe ? FOE_COLOR : OTHER_COLOR);
        }
      } else if (item.key.startsWith("blip-")) {
        const b = blips[Number(item.key.slice(5))]?.b;
        if (b && rel(b.position).distanceTo(camPos) < BLIP_NAMES_KM) {
          craft = b;
          key = `craft:${b.id}`;
          say(item.text, b.name);
          item.el.style.color = b.kind === "pod" && b.foe ? BOARDERS : b.foe ? FOE_COLOR : VESSEL_COLOR;
          item.el.style.opacity = "0.85";
        }
      } else if (f.bodies.has(item.key as SceneKey)) {
        const b = f.bodies.get(item.key as SceneKey)!;
        const at = rel(b.position);
        const orbit = this.orbitObjects.get(item.key as SceneKey);
        const parent = parentOf(item.key);
        // Moons of the giants only near their planet (seen from afar they would hide it).
        const far = parent !== undefined && item.key !== "moon" && orbit !== undefined &&
          at.distanceTo(camPos) > 130 * orbit.radiusKm;
        if (!far) world = at;
        radius = b.eqR / 1000;
      } else if (item.key.startsWith("contact-")) {
        const c = nearEarth ? f.contacts.get(item.key) : undefined;
        if (c) {
          world = rel(c.position);
          say(item.text, c.name ?? "Kontakt ohne Transponder");
          const color = c.burning ? BURNING_COLOR : CONTACT_COLOR;
          item.dot.style.background = color;
          item.dot.style.boxShadow = c.burning ? `0 0 9px 2px ${color}` : "none";
          item.el.style.opacity = "0.8";
        }
        radius = 0.03;
      } else if (nearEarth) {
        // Places are hidden when the ship is docked there: the ship's label stands for it.
        if (f.ship?.dockedAt !== item.key) world = rel(f.places.get(item.key as PlaceKey)!);
        radius = 0.05;
      }
      if (craft) {
        world = rel(craft.position);
        const d = ownAt && item.key !== "own" ? len(sub(craft.position, ownAt)) : 0;
        say(item.far, d > 0 ? this.opt.length!(d) : "");
      }
      const toObj = world ? world.clone().sub(camPos) : undefined;
      const dist = toObj?.length() ?? 0;
      let visible = !!world && toObj!.dot(forward) > 0;
      if (visible && world) {
        // Hidden behind a body?
        const dirN = toObj!.clone().normalize();
        for (const o of occluders) {
          if (o.key === item.key) continue;
          const oc = o.c.clone().sub(camPos);
          const along = oc.dot(dirN);
          if (along <= 0 || along >= dist) continue;
          const perp2 = oc.lengthSq() - along * along;
          if (perp2 < o.r * o.r) {
            visible = false;
            break;
          }
        }
      }
      if (!visible || !world) {
        item.el.style.display = "none";
        continue;
      }
      const ndc = world.clone().project(this.camera);
      const x = (ndc.x * 0.5 + 0.5) * w;
      const y = (-ndc.y * 0.5 + 0.5) * h;
      if (x < -40 || x > w + 40 || y < -20 || y > h + 20) {
        item.el.style.display = "none";
        continue;
      }
      const apparentPx = (radius / dist) * pxPerRad;
      const signed = craft !== undefined && !this.opt.fps;
      // Also without a name there is a sign to tap.
      if (signed) this.shown.push({ key, x, y });
      // A body that fills a good part of the screen needs no label (the chip names it).
      if (apparentPx > 30 && item.key !== "ship" && !(signed && this.opt.live)) {
        item.el.style.display = "none";
        continue;
      }
      // About as wide as the words are; where the right is taken they go to the left.
      const wide = 14 + 6.6 * (item.text.textContent!.length + item.far.textContent!.length);
      const start = (left: boolean) => (left ? x + 7 - wide : x);
      const free = (left: boolean) => !placed.some((p) => start(left) < p.x + p.wide && p.x < start(left) + wide && Math.abs(p.y - y) < 16);
      const first = PLANETS.has(item.key) ? beforeSun(ndc.x) : item.left === true;
      const side = [first, !first].find(free);
      if (side === undefined && item.key !== "ship") {
        item.el.style.display = "none";
        continue;
      }
      item.left = side ?? false;
      placed.push({ x: start(item.left), y, wide });
      if (!signed && !item.key.startsWith("contact-")) this.shown.push({ key, x, y });
      item.el.style.display = "flex";
      item.dot.style.visibility = apparentPx > 3.5 || signed ? "hidden" : "visible";
      // Label beside the disc once the body is drawn larger than a dot, and beside its sign.
      const offset = Math.max(apparentPx > 3.5 ? Math.min(apparentPx, signed ? 34 : Infinity) + 2 : 0, signed ? 6 : 0);
      item.el.style.flexDirection = item.left ? "row-reverse" : "row";
      // The page puts the left edge of the words there, or their right one: its padding reaches 6 px further.
      const at = Math.round(item.left ? x + 3.5 - offset + 12 : x - 3.5 + offset);
      item.el.style.transform = `translate(${item.left ? `calc(${at}px - 100%)` : `${at}px`}, ${Math.round(y - 3.5)}px)`;
    }
  }
}

/** Text of a label; the page is only touched when it changes. */
function say(el: HTMLElement, text: string) {
  if (el.textContent !== text) el.textContent = text;
}

/** What a place belongs to. */
const bodyOf = (p: Vec, f: Frame): "earth" | "moon" => (len(sub(p, f.bodies.get("moon")!.position)) < NEAR_MOON_M ? "moon" : "earth");

/** Away from the body a place belongs to; of length 1. */
function away(p: Vec, f: Frame): THREE.Vector3 {
  const d = sub(p, f.bodies.get(bodyOf(p, f))!.position);
  const v = new THREE.Vector3(d.x, d.y, d.z);
  return v.lengthSq() > 0 ? v.normalize() : v.set(1, 0, 0);
}

/** What is told from the centre of the Earth, from the Sun. */
function around(n: NearSnapshot, earth: Vec): NearSnapshot {
  const at = <T extends { position: Vec }>(c: T): T => ({ ...c, position: { x: earth.x + c.position.x, y: earth.y + c.position.y, z: earth.z + c.position.z } });
  return {
    ...n, own: n.own && at(n.own), others: n.others.map(at), blips: n.blips.map(at), reaches: n.reaches?.map(at),
    stations: Object.fromEntries(Object.entries(n.stations).map(([k, s]) => [k, at(s)])),
  };
}

/** Half as wide and high, before it goes to the graphics chip. */
function halve(t: THREE.Texture) {
  const image = t.image as HTMLImageElement;
  const small = document.createElement("canvas");
  small.width = Math.ceil(image.width / 2);
  small.height = Math.ceil(image.height / 2);
  small.getContext("2d")!.drawImage(image, 0, 0, small.width, small.height);
  t.image = small;
}

function smoothstep(e0: number, e1: number, x: number) {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
}
