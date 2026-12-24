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
  type CraftSnapshot, type NearSnapshot, type OrbitLine, type OwnSnapshot, parentOf, type SceneKey, type SceneSnapshot, STATION_KEYS, type StationKey,
  type Vec,
} from "@/core/scene";
import type { ShipModel } from "@/core/sortie";

import {
  AIR_FRAGMENT,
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
import { EarthTiles } from "./earth-tiles";
import { buildShip, buildStation } from "./models";
import { buildSky } from "./sky";

/** `ship` is the freighter on its voyage, `own` the player's ship in the universe. */
export type FocusKey = SceneKey | "ship" | "own" | PlaceKey | StationKey;
type LabelKey = FocusKey | `contact-${number}` | `other-${number}`;
/** Labels kept for other ships: those of the voyage, those of other players. */
const CONTACTS = 9;
const OTHERS = 16;

export interface RendererOptions {
  /** Folder of the planet textures (public/textures). */
  textures: string;
  /** URL of the star catalogue (public/stars.bin). */
  starsUrl: string;
  /** Current time as et. */
  now: () => number;
  /** Core snapshot at an et. */
  sample: (et: number) => SceneSnapshot;
  /** Orbit lines (core), refreshed rarely. */
  orbits: (et: number) => OrbitLine[];
  /** Saturn's ring radii in m. */
  rings: { innerM: number; outerM: number; cassiniInnerM: number; cassiniOuterM: number };
  names: Record<FocusKey, string>;
  colors: Record<SceneKey, string>;
  /** Points of the own ship's orbit around the Earth, m. */
  ownOrbit?: (et: number) => Vec[] | undefined;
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

const LOOKS: Record<Exclude<SceneKey, "sun">, Look> = {
  mercury: { map: "mercury.jpg", kind: SURFACE.rock, a: "#6f6a66", b: "#a7a29c" },
  venus: { kind: SURFACE.venus, a: "#d9c08a", b: "#f2e3bd", atmo: "#f7e7b8", atmoStrength: 0.5 },
  earth: { kind: SURFACE.earth, a: "#000000", b: "#000000", atmo: "#5d9bff", atmoStrength: 0.9 },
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
const OTHER_COLOR = "#ffd27a";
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
const STATION_KM: Record<StationKey, number> = { carillon: 0.66, highwatch: 0.17, longshore: 0.05 };
const UP = new THREE.Vector3(0, 0, 1);
/** What has its name in a small picture. */
const IN_PICTURE = /^(own|other-.*|carillon|highwatch|longshore)$/;
/** Seconds between two looks at the own ship's orbit. */
const ORBIT_AGAIN = 15;

/** Places and the ship's route are shown when the camera is this close to the Earth (km). */
const REGION_RANGE_KM = 3e6;
/** Dashes on the ship's own orbit; Highwatch covers one in about eight seconds. */
const OWN_DASH_KM = 60;
const MAX_DISTANCE_KM = 2.5e10;
const FOCUS_SECONDS = 1.4;

type Item = {
  key: LabelKey;
  el: HTMLDivElement;
  dot: HTMLDivElement;
  /** Higher first when labels collide. */
  priority: number;
};

const sub = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const lerpVec = (a: Vec, b: Vec, t: number): Vec => ({
  x: a.x + (b.x - a.x) * t,
  y: a.y + (b.y - a.y) * t,
  z: a.z + (b.z - a.z) * t,
});
const len = (v: Vec) => Math.hypot(v.x, v.y, v.z);
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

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
  const { carillon, highwatch, longshore } = b.stations;
  return {
    // Between two looks a ship can cast off, but its place does not jump.
    own: a.own && b.own ? lerpCraft(a.own, b.own, t) : b.own,
    others: b.others.map((s, i) => (a.others[i]?.name === s.name ? lerpCraft(a.others[i], s, t) : s)),
    stations: {
      carillon: lerpCraft(a.stations.carillon, carillon, t),
      highwatch: lerpCraft(a.stations.highwatch, highwatch, t),
      longshore: lerpCraft(a.stations.longshore, longshore, t),
    },
    ringRad: lerpAngle(a.ringRad, b.ringRad, t),
    levelsRad: b.levelsRad.map((x, i) => lerpAngle(a.levelsRad[i], x, t)),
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
  private readonly tiles: EarthTiles;
  private readonly air: THREE.Mesh;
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
  /** Way of the own ship around the Earth. */
  private readonly ownLine: THREE.Line;
  private ownLineEt = -Infinity;
  private crafts?: Crafts;
  private craftsAsked = false;
  private readonly hulls = new Map<string, { model: ShipModel; group: THREE.Group }>();
  /** Photo maps that are fetched once their body is more than a dot. */
  private readonly wanted = new Map<SceneKey, () => void>();
  private running = true;
  private drawnAt = 0;
  /** How far the picture has turned by itself, rad. */
  private swayed = 0;
  /** The path whose points are in the route's geometry. */
  private routePoints?: Vec[];
  private a: SceneSnapshot;
  private b: SceneSnapshot;
  private orbitsEt = -Infinity;
  private focus: FocusKey;
  private focusAnim?: {
    from: FocusKey;
    start: number;
    fromLog: number;
    toLog: number;
    fromDir: THREE.Vector3;
    toDir: THREE.Vector3;
  };
  private raf = 0;
  private readonly resize: ResizeObserver;
  private disposed = false;

  constructor(
    private readonly host: HTMLElement,
    private readonly opt: RendererOptions,
    initialFocus: FocusKey,
  ) {
    this.gl = new THREE.WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true });
    this.gl.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.gl.autoClear = false;
    this.gl.setClearColor(0x000000, 1);
    const canvas = this.gl.domElement;
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
    canvas.style.touchAction = opt.fps ? "auto" : "none";
    host.appendChild(canvas);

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
      this.focusAnim = undefined;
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
      if (best && best.key !== this.focus) {
        this.setFocus(best.key);
        this.opt.onFocus?.(best.key);
      }
    });

    this.starScene.add(buildSky(opt.starsUrl));
    // Colours are used as they are (the shaders write display values), so no conversion.
    const loader = new THREE.TextureLoader();
    const load = (file: string, done?: () => void) => {
      const t = loader.load(`${opt.textures}/${file}`, done);
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = 4;
      this.textures.push(t);
      return t;
    };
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
    for (const [key, look] of Object.entries(LOOKS) as [Exclude<SceneKey, "sun">, Look][]) {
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
          uLand: { value: null as THREE.Texture | null },
          uNight: { value: null as THREE.Texture | null },
          uMap: { value: null as THREE.Texture | null },
          uHasMap: { value: 0 },
          uClouds: { value: null as THREE.Texture | null },
          uHasClouds: { value: 0 },
          uTile: { value: null as THREE.Texture | null },
          uTileFade: { value: 0 },
          uTileRect: { value: new THREE.Vector4() },
          uAxisX: { value: new THREE.Vector3(1, 0, 0) },
          uAxisY: { value: new THREE.Vector3(0, 1, 0) },
          uAxisZ: { value: new THREE.Vector3(0, 0, 1) },
          uRingN: { value: new THREE.Vector3() },
          uCenter: { value: new THREE.Vector3() },
        },
      });
      const file = key === "earth" ? "earth-day-4k.jpg" : look.map;
      if (file) {
        this.wanted.set(key, () => {
          mat.uniforms.uMap.value = load(file, () => {
            mat.uniforms.uHasMap.value = 1;
          });
          if (key !== "earth") return;
          mat.uniforms.uLand.value = load("earth-land.png");
          mat.uniforms.uNight.value = load("earth-lights-4k.jpg");
          const clouds = load("earth-surface-4k.jpg", () => {
            mat.uniforms.uHasClouds.value = 1;
          });
          clouds.wrapS = THREE.RepeatWrapping;
          mat.uniforms.uClouds.value = clouds;
        });
      }
      this.materials.push(mat);
      this.meshes.set(key, new THREE.Mesh(sphere, mat));
    }
    for (const m of this.meshes.values()) {
      m.matrixAutoUpdate = false;
      this.scene.add(m);
    }
    this.tiles = new EarthTiles(this.meshes.get("earth")!.material as THREE.ShaderMaterial, `${opt.textures}/earth`);
    this.air = new THREE.Mesh(
      new THREE.SphereGeometry(1, 128, 96),
      new THREE.ShaderMaterial({
        vertexShader: SPHERE_VERTEX,
        fragmentShader: AIR_FRAGMENT,
        uniforms: {
          uSunPos: { value: new THREE.Vector3() }, uCenter: { value: new THREE.Vector3() }, uRadius: { value: 1 },
        },
        side: THREE.BackSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      }),
    );
    this.scene.add(this.tiles.group, this.air);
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
    this.ownLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: SHIP_COLOR, transparent: true }));
    this.ownLine.frustumCulled = false;
    this.scene.add(this.route, this.ownLine);

    this.buildLabels();
    const et = opt.now();
    this.a = opt.sample(Math.floor(et));
    this.b = opt.sample(Math.floor(et) + 1);
    this.refreshOrbits(et);
    this.focus = initialFocus;
    this.placeCamera(initialFocus, this.frame(et));

    this.resize = new ResizeObserver(() => this.onResize());
    this.resize.observe(host);
    this.onResize();
    this.raf = requestAnimationFrame(this.loop);
  }

  /** Move the camera's focus to another object, with a short flight. */
  setFocus(key: FocusKey) {
    if (key === this.focus) {
      this.placeCamera(key, this.frame(this.opt.now()));
      return;
    }
    const from = this.focus;
    this.focus = key;
    const f = this.frame(this.opt.now());
    const d = this.eye.position.length();
    this.focusAnim = {
      from,
      start: performance.now(),
      fromLog: Math.log(d),
      toLog: Math.log(this.defaultDistance(key, f)),
      fromDir: this.eye.position.clone().normalize(),
      toDir: this.viewDirection(key, f).applyQuaternion(this.axes(key, f).invert()),
    };
  }

  /** Overview of the planets: focus on the Sun, from far out. */
  overview() {
    if (this.focus === "sun") this.focus = "earth";
    this.setFocus("sun");
    if (this.focusAnim) this.focusAnim.toLog = Math.log(1.2e9);
  }

  /** Stands still while nobody can see it. */
  setRunning(on: boolean) {
    if (on === this.running) return;
    this.running = on;
    cancelAnimationFrame(this.raf);
    if (on) this.raf = requestAnimationFrame(this.loop);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.resize.disconnect();
    this.controls.dispose();
    this.tiles.dispose();
    for (const t of this.textures) t.dispose();
    this.crafts?.dispose();
    this.gl.dispose();
    // Browsers keep only a few of them, and the flight wants the memory at once.
    this.gl.forceContextLoss();
    this.host.removeChild(this.gl.domElement);
    this.host.removeChild(this.labels);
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
    const near = this.a.near && this.b.near && lerpNear(this.a.near, this.b.near, t);
    return { bodies, places, ship, contacts, near };
  }

  private refreshOrbits(et: number) {
    this.orbitsEt = et;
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
    if (key === "carillon" || key === "longshore") return (f.near?.stations[key] ?? f.bodies.get("earth")!).position;
    const body = f.bodies.get(key as SceneKey);
    if (body) return body.position;
    return f.places.get(key as PlaceKey)!;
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
    if (key === "own" && own) return ((own.docked ? 4.6 : 3.4) * own.lengthM * wide) / 1000;
    if (key === "carillon" || key === "longshore") return STATION_KM[key] * 3.4 * wide;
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
    const hangs = key === "ship" ? f.ship : key === "own" ? f.near?.own : key === "carillon" || key === "longshore" ? f.near?.stations[key] : undefined;
    if (!hangs) return new THREE.Quaternion();
    const p = hangs.position;
    const fromMoon = sub(p, f.bodies.get("moon")!.position);
    const away = len(fromMoon) < NEAR_MOON_M ? fromMoon : sub(p, f.bodies.get("earth")!.position);
    const z = new THREE.Vector3(away.x, away.y, away.z).normalize();
    // Any fixed direction will do for the rest; the orbit's plane never contains this one long.
    const x = new THREE.Vector3(0, 0, 1).cross(z);
    if (x.lengthSq() < 1e-4) x.set(1, 0, 0);
    x.normalize();
    return new THREE.Quaternion().setFromRotationMatrix(
      new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(z, x), z));
  }

  /** Direction from the object to the camera for a good first look. */
  private viewDirection(key: FocusKey, f: Frame): THREE.Vector3 {
    const p = this.positionOf(key, f);
    const toSun = new THREE.Vector3(-p.x, -p.y, -p.z).normalize();
    const dir = new THREE.Vector3();
    const { own, stations } = f.near ?? {};
    if ((key === "own" && own) || key === "carillon" || key === "longshore") {
      const earth = f.bodies.get("earth")!.position;
      const away = new THREE.Vector3(p.x - earth.x, p.y - earth.y, p.z - earth.z).normalize();
      // Docked: from outside, with the station behind the ship. Else towards the lit side.
      const out = own?.docked && key === "own"
        ? new THREE.Vector3(p.x - stations!.carillon.position.x, p.y - stations!.carillon.position.y, p.z - stations!.carillon.position.z).normalize()
          .addScaledVector(toSun, 0.35)
        : toSun.clone().applyAxisAngle(away, 0.9);
      out.addScaledVector(away, -out.dot(away));
      if (out.lengthSq() < 1e-4) out.set(-away.y, away.x, 0);
      dir.copy(out.normalize()).addScaledVector(away, 0.26);
    } else if (key === "earth" && own) {
      // So that the ship is on the near side, and some of the day to be seen.
      const earth = f.bodies.get("earth")!.position;
      dir.set(own.position.x - earth.x, own.position.y - earth.y, own.position.z - earth.z).normalize();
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
    this.drawnAt = performance.now();
    const et = this.opt.now();
    if (Math.abs(et - this.orbitsEt) > 600) this.refreshOrbits(et);
    const f = this.frame(et);

    // Focus, with the flight between two objects.
    let focus = this.positionOf(this.focus, f);
    if (this.focusAnim) {
      const k = Math.min((performance.now() - this.focusAnim.start) / (FOCUS_SECONDS * 1000), 1);
      const e = ease(k);
      focus = lerpVec(this.positionOf(this.focusAnim.from, f), focus, e);
      const d = Math.exp(this.focusAnim.fromLog + (this.focusAnim.toLog - this.focusAnim.fromLog) * e);
      const dir = this.focusAnim.fromDir.clone().lerp(this.focusAnim.toDir, e);
      if (dir.lengthSq() < 1e-6) dir.copy(this.focusAnim.toDir);
      this.eye.position.copy(dir.normalize().multiplyScalar(d));
      if (k >= 1) this.focusAnim = undefined;
    }
    if (fps && !this.focusAnim) {
      const t = this.drawnAt / 1000;
      const sway = 0.45 * Math.sin(t * 0.11);
      this.eye.position.applyAxisAngle(UP, Math.abs(sway - this.swayed) < 0.2 ? sway - this.swayed : 0);
      this.swayed = sway;
    }
    this.controls.minDistance = this.focusAnim ? 0 : this.minDistance(this.focus, f);
    this.controls.update();
    const clock = performance.now();
    const dt = Math.min((clock - this.lastFrame) / 1000, 0.1);
    this.lastFrame = clock;
    this.turn.slerp(this.axes(this.focus, f), 1 - Math.exp(-dt * 5));
    this.camera.position.copy(this.eye.position).applyQuaternion(this.turn);
    this.camera.quaternion.copy(this.turn).multiply(this.eye.quaternion);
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
    for (const [key, mesh] of this.meshes) {
      const b = f.bodies.get(key)!;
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
      mesh.matrix.set(
        prime.x * eq, pole.x * pol, west.x * eq, pos.x,
        prime.y * eq, pole.y * pol, west.y * eq, pos.y,
        prime.z * eq, pole.z * pol, west.z * eq, pos.z,
        0, 0, 0, 1,
      );
      mesh.matrixWorldNeedsUpdate = true;
      if (key === "earth") {
        const own = (mesh.material as THREE.ShaderMaterial).uniforms;
        own.uAxisX.value.copy(prime);
        own.uAxisY.value.copy(pole);
        own.uAxisZ.value.copy(west);
        this.tiles.update(mesh.matrix, this.camera.position, dt);
        const air = (this.air.material as THREE.ShaderMaterial).uniforms;
        air.uSunPos.value.copy(sunRel);
        air.uCenter.value.copy(pos);
        air.uRadius.value = (eq + pol) / 2;
        this.air.position.copy(pos);
        this.air.scale.setScalar(eq + 110);
      }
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

    this.drawCrafts(f, et, rel, sunRel, earthRel);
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

    this.updateLabels(f, rel, pxPerRad, nearEarth);
  };

  /** The ships of the universe and its stations. */
  private drawCrafts(f: Frame, et: number, rel: (v: Vec) => THREE.Vector3, sunRel: THREE.Vector3, earthRel: THREE.Vector3) {
    const { near } = f;
    const { own } = near ?? {};
    if (Math.abs(et - this.ownLineEt) > ORBIT_AGAIN) {
      this.ownLineEt = et;
      const points = this.opt.ownOrbit?.(et);
      this.ownLine.geometry.dispose();
      this.ownLine.geometry = new THREE.BufferGeometry().setFromPoints((points ?? []).map((p) => new THREE.Vector3(p.x / 1000, p.y / 1000, p.z / 1000)));
    }
    this.ownLine.position.copy(earthRel);
    const line = this.ownLine.material as THREE.LineBasicMaterial;
    line.opacity = own ? 0.85 * smoothstep(100, 2000, rel(own.position).distanceTo(this.camera.position)) : 0;
    this.ownLine.visible = line.opacity > 0.01;
    if (!near) return;
    const reach = Math.min(...[...Object.values(near.stations), ...(own ? [own] : [])].map((c) => rel(c.position).distanceTo(this.camera.position)));
    if (reach < CRAFT_RANGE_KM && !this.craftsAsked) {
      this.craftsAsked = true;
      void import("./crafts").then((m) => {
        if (this.disposed) return;
        this.crafts = m.buildCrafts();
        this.scene.add(...STATION_KEYS.map((k) => this.crafts![k].group));
      });
    }
    if (!this.crafts) return;
    this.crafts.light(sunRel, earthRel, f.bodies.get("earth")!.eqR / 1000);
    const place = (group: THREE.Group, c: CraftSnapshot, km: number) => {
      group.position.copy(rel(c.position));
      group.quaternion.set(c.attitude.x, c.attitude.y, c.attitude.z, c.attitude.w);
      // Smaller than a pixel nobody misses it.
      group.visible = group.position.distanceTo(this.camera.position) < km * 2500;
    };
    for (const key of STATION_KEYS) place(this.crafts[key].group, near.stations[key], STATION_KM[key]);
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

  private minDistance(key: FocusKey, f: Frame): number {
    if (key === "own" && f.near?.own) return (1.1 * f.near.own.lengthM) / 1000;
    if (key === "carillon" || key === "longshore") return STATION_KM[key] * 1.6;
    if (key === "ship") return 0.07;
    const body = f.bodies.get(key as SceneKey);
    if (body) return (body.eqR / 1000) * (key === "sun" ? 1.6 : 1.12);
    return 0.3;
  }

  private onResize() {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w === 0 || h === 0) return;
    this.gl.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.starCamera.aspect = w / h;
    this.starCamera.updateProjectionMatrix();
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
      text.textContent = this.opt.names[key as FocusKey] ?? "";
      el.append(dot, text);
      this.labels.appendChild(el);
      this.items.push({ key, el, dot, priority });
    };
    add("own", SHIP_COLOR, 110);
    add("ship", SHIP_COLOR, 100);
    for (let i = 0; i < OTHERS; i++) add(`other-${i}`, OTHER_COLOR, 70);
    add("carillon", PLACE_COLOR, 45);
    add("longshore", PLACE_COLOR, 15);
    add("sun", this.opt.colors.sun, 90);
    add("earth", this.opt.colors.earth, 80);
    add("moon", this.opt.colors.moon, 60);
    for (const k of ["jupiter", "saturn", "mars", "venus", "mercury", "uranus", "neptune"] as const) {
      add(k, this.opt.colors[k], 50);
    }
    for (const k of ["titan", "ganymede", "callisto", "io", "europa", "triton", "titania"] as const) {
      add(k, this.opt.colors[k], 30);
    }
    for (const k of ["highwatch", "moorings", "fulcrum", "selene"] as const) add(k, PLACE_COLOR, 20);
    for (let i = 0; i < CONTACTS; i++) add(`contact-${i}`, CONTACT_COLOR, 10);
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
    const placed: { x: number; y: number }[] = [];
    this.shown = [];
    for (const item of this.items) {
      let world: THREE.Vector3 | undefined;
      let radius = 0;
      if (this.opt.fps && !IN_PICTURE.test(item.key)) {
        item.el.style.display = "none";
        continue;
      }
      if (item.key === "ship") {
        if (f.ship) world = rel(f.ship.position);
        radius = 0.03;
      } else if (item.key === "own") {
        if (f.near?.own) {
          world = rel(f.near.own.position);
          radius = f.near.own.lengthM / 2000;
        }
      } else if (item.key === "carillon" || item.key === "longshore") {
        if (nearEarth && f.near) world = rel(f.near.stations[item.key].position);
        radius = STATION_KM[item.key];
      } else if (item.key.startsWith("other-")) {
        const s = nearEarth ? f.near?.others[Number(item.key.slice(6))] : undefined;
        if (s) {
          world = rel(s.position);
          item.el.lastElementChild!.textContent = s.name;
          item.el.style.opacity = s.there ? "1" : "0.65";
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
          item.el.lastElementChild!.textContent = c.name ?? "Kontakt ohne Transponder";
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
      // A body that fills a good part of the screen needs no label (the chip names it).
      if (apparentPx > 30 && item.key !== "ship") {
        item.el.style.display = "none";
        continue;
      }
      const clash = placed.some((p) => Math.abs(p.x - x) < 60 && Math.abs(p.y - y) < 16);
      if (clash && item.key !== "ship") {
        item.el.style.display = "none";
        continue;
      }
      placed.push({ x, y });
      if (!/^(contact|other)-/.test(item.key)) this.shown.push({ key: item.key as FocusKey, x, y });
      item.el.style.display = "flex";
      item.dot.style.visibility = apparentPx > 3.5 ? "hidden" : "visible";
      // Label beside the disc once the body is drawn larger than a dot.
      const offset = apparentPx > 3.5 ? apparentPx + 2 : 0;
      item.el.style.transform = `translate(${Math.round(x - 3.5 + offset)}px, ${Math.round(y - 3.5)}px)`;
    }
  }
}

function smoothstep(e0: number, e1: number, x: number) {
  const t = Math.min(Math.max((x - e0) / (e1 - e0), 0), 1);
  return t * t * (3 - 2 * t);
}
