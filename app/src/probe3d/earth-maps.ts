// The Earth as the ship sees it from where it is: ground and clouds of the whole globe in two square pictures, as
// sharp below the ship as on the screen and coarser towards the far side. They are painted anew every few hundred
// kilometres of flight, from the tiles of the ground and the clouds (tools/make_earth_region.py, make_earth_clouds.py).
//
// Everything that is costly but hardly changes is worked out there, once per place instead of in every picture: how
// high the clouds are, the light on their flanks, the shadows they throw. What is left for every picture are a few
// looks into these maps, on a phone as on a computer.
//
// Axes: those of the globe, y to the North Pole, x to longitude 0, z to 90 degrees west. The map is a stereographic
// one, squeezed towards its rim the way the ground is by looking at it from above: middle = below the ship, rim =
// other side of the Earth.
import {
  abs, dot, float, Fn, max, mix, mrt, normalize, positionGeometry, smoothstep, sqrt, texture, uniform, uv, vec2, vec3, vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";

import { COLS, RAD, ROWS, TILE, tilesInView } from "@/scene3d/tiles-below";

import { cloudNoise } from "./textures";

const EARTH_R = 6371;
/** Height of the tallest clouds in km. */
export const CLOUD_TOP = 9;
/** Painted anew after flying this share of the height. */
const DRIFT = 0.8;
/** Side of a tile, as tools/make_earth_region.py paints them. */
const TILE_PX = 960;
/** So many tiles are fetched at the same time, and so long the map waits for the slowest, s. */
const AT_ONCE = 6;
const PATIENCE_S = 20;

type V3 = THREE.Node<"vec3">;
type V2 = THREE.Node<"vec2">;
type F = THREE.Node<"float">;

const ZERO = float(0);

/** Where a map is centred, and how strongly it is drawn towards the middle. */
class Frame {
  readonly centre = uniform(new THREE.Vector3(1, 0, 0));
  readonly east = uniform(new THREE.Vector3(0, 0, -1));
  readonly north = uniform(new THREE.Vector3(0, 1, 0));
  readonly grip = uniform(30);

  set(centre: THREE.Vector3, height: number): void {
    this.centre.value.copy(centre);
    const pole = Math.abs(centre.y) < 0.99 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    this.east.value.crossVectors(pole, centre).normalize();
    this.north.value.crossVectors(centre, this.east.value);
    this.grip.value = (2 * EARTH_R) / height;
  }

  copy(o: Frame): void {
    for (const k of ["centre", "east", "north"] as const) this[k].value.copy(o[k].value);
    this.grip.value = o.grip.value;
  }

  /** Place on the map, -1..1, of a place on the globe (length 1). */
  readonly flat = (p: V3): V2 => {
    const u = vec2(dot(p, this.east), dot(p, this.north)).div(max(dot(p, this.centre).add(1), 1e-3)).mul(this.grip);
    return u.div(sqrt(dot(u, u).add(1)).add(1));
  };

  /** The same as 0..1, for looking it up. */
  readonly at = (p: V3): V2 => this.flat(p).mul(0.5).add(0.5);

  /** The way back; what lies outside the disc counts as its rim. */
  readonly place = (m: V2): V3 => {
    const r = max(dot(m, m), 1e-9);
    const q = m.mul(max(1, sqrt(r).div(0.995)).reciprocal()).toVar();
    const s = q.mul(2).div(max(dot(q, q).oneMinus(), 1e-3)).div(this.grip).toVar();
    const k = dot(s, s).add(1).toVar();
    return this.centre.mul(float(2).sub(k)).add(this.east.mul(s.x).add(this.north.mul(s.y)).mul(2)).div(k);
  };
}

/** Longitude and latitude as 0..1. */
const degrees = (p: V3): V2 => vec2(
  p.z.negate().atan(p.x).div(2 * Math.PI).add(0.5), p.y.clamp(-1, 1).asin().div(Math.PI).add(0.5));

export interface EarthQuality {
  /** Side of the maps in texels. */
  size: number;
  /** Looks towards the Sun for the shadows of the clouds. */
  shadows: number;
}

export class EarthMaps {
  /** Colour of the ground as its square root, and how open it is to the sky (alpha). */
  readonly ground: THREE.TextureNode;
  /** r: how much of the ground the clouds hide, g: how bright they are lit, b: what of the sunlight gets
   *  through to the ground, a: how high they reach. */
  readonly clouds: THREE.TextureNode;
  readonly frame = new Frame();
  readonly noise: THREE.DataTexture;
  private readonly next = new Frame();
  private readonly sun = uniform(new THREE.Vector3(1, 0, 0));
  /** Colour and thickness of the clouds as they come from the tiles. */
  private readonly raw: THREE.RenderTarget;
  private readonly done: THREE.RenderTarget;
  private readonly far: { quad: THREE.QuadMesh; day: THREE.TextureNode; clouds: THREE.TextureNode };
  private readonly near: { mesh: THREE.Mesh; day: THREE.TextureNode; clouds: THREE.TextureNode; west: { value: number }; top: { value: number } };
  private readonly light: THREE.QuadMesh;
  private readonly outputs;
  private readonly eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly trash: { dispose(): void }[] = [];
  private globe?: { day: THREE.Texture; clouds: THREE.Texture };
  private job?: { waiting: string[]; loading: number; ready: { name: string; day: ImageBitmap; clouds: ImageBitmap }[]; since: number };
  private seen = false;
  private gone = false;
  private readonly was = new THREE.Vector3();
  private readonly way = new THREE.Vector3();
  /** Where each tile goes on its way into the map, the same two all the time. A new texture per tile, filled by the
   *  browser straight from the picture, left about 12 MB behind each time: 4 GB after five minutes (Chromium, 25.12.2026). */
  private readonly tile = { day: pixels(true), clouds: pixels(false) };
  private readonly paintedAt = { up: new THREE.Vector3(), height: 0, sun: new THREE.Vector3() };

  constructor(private readonly folder: string, q: EarthQuality, onError: (what: string) => void) {
    const target = (count: number, mips: boolean) => {
      const t = new THREE.RenderTarget(q.size, q.size, {
        count, depthBuffer: false, generateMipmaps: mips, magFilter: THREE.LinearFilter,
        minFilter: mips ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter, anisotropy: mips ? 8 : 1,
      });
      this.trash.push(t);
      return t;
    };
    this.raw = target(1, false);
    this.done = target(2, true);
    this.done.textures[0].name = "ground";
    this.done.textures[1].name = "clouds";
    this.ground = texture(this.done.textures[0]);
    this.clouds = texture(this.done.textures[1]);
    this.noise = cloudNoise(512);
    this.trash.push(this.noise);
    const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
    blank.needsUpdate = true;
    this.trash.push(blank);

    const flat = () => {
      const m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NoBlending });
      this.trash.push(m);
      return m;
    };
    const root = (c: V3) => c.max(0).sqrt();

    const far = { day: texture(blank), clouds: texture(blank) };
    const farMat = flat();
    farMat.fragmentNode = Fn(() => {
      const at = degrees(this.next.place(positionGeometry.xy)).toVar();
      return vec4(root(far.day.sample(at).level(ZERO).rgb), far.clouds.sample(at).level(ZERO).r);
    })();
    this.far = { ...far, quad: new THREE.QuadMesh(farMat) };

    // A tile is a piece of the globe that bends into the map with its corners.
    const near = { day: texture(this.tile.day), clouds: texture(this.tile.clouds), west: uniform(0), top: uniform(0) };
    const nearMat = flat();
    nearMat.vertexNode = Fn(() => {
      const lon = near.west.add(uv().x.mul(TILE * RAD));
      const lat = near.top.sub(uv().y.oneMinus().mul(TILE * RAD));
      return vec4(this.next.flat(vec3(lat.cos().mul(lon.cos()), lat.sin(), lat.cos().mul(lon.sin()).negate())), 0, 1);
    })();
    nearMat.fragmentNode = Fn(() => vec4(root(near.day.sample(uv()).rgb), near.clouds.sample(uv()).r))();
    const patch = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 24, 24), nearMat);
    patch.frustumCulled = false;
    this.trash.push(patch.geometry, this.tile.day, this.tile.clouds);
    this.near = { ...near, mesh: patch };

    const raw = texture(this.raw.texture);
    /** Noise on the globe that nobody can see a direction in: `km` is the size of its largest pattern. */
    const billow = (p: V3, km: number) => triplanar(this.noise, p, km);
    /** Thickness of the clouds with what the satellite was too coarse for. */
    const thick = Fn(([p]: [V3]) => {
      const c = raw.sample(this.next.at(p)).level(ZERO).a.toVar();
      const n = billow(p, 420).x.mul(0.4).add(billow(p, 130).y.mul(0.32)).add(billow(p, 41).y.mul(0.28)).sub(0.5);
      const loose = c.mul(c.oneMinus()).mul(4).clamp(0, 1).mul(0.85).add(0.06);
      return c.add(n.mul(loose).mul(smoothstep(0.015, 0.12, c)).mul(0.8)).clamp(0, 1);
    });
    const tall = (d: F) => d.pow(0.8);
    const lightMat = flat();
    const ground = Fn(() => {
      const p = normalize(this.next.place(positionGeometry.xy)).toVar();
      const c = raw.sample(this.next.at(p)).level(ZERO).rgb;
      const n = billow(p, 160).toVar();
      // Fields, forests, rock: what the picture of the ground is too coarse for.
      const land = smoothstep(-0.06, 0.02, c.r.sub(c.b)).toVar();
      return vec4(c.mul(mix(1, n.x.sub(0.5).mul(0.3).add(n.y.sub(0.5).mul(0.24)).add(1), land)), 1);
    })();
    const clouds = Fn(() => {
      const p = normalize(this.next.place(positionGeometry.xy)).toVar();
      const up = dot(p, this.sun).toVar();
      const toSun = this.sun.sub(p.mul(up)).toVar();
      const flatness = max(toSun.length(), 1e-3);
      const ahead = toSun.div(flatness).toVar();
      // How far a ray of light goes along the ground for each km it climbs; low down it stops at what this map shows.
      const run = flatness.div(max(up, 0.09)).toVar();
      const d = thick(p).toVar();
      const h = tall(d).mul(CLOUD_TOP).toVar();
      const shut = float(0).toVar();
      const dark = float(0).toVar();
      for (let i = 1; i <= q.shadows; i++) {
        // Closer together near by, where the shadows of small clouds are.
        const climb = CLOUD_TOP * (i / q.shadows) ** 1.7;
        const there = normalize(p.add(ahead.mul(run.mul(climb).div(EARTH_R))));
        const other = tall(raw.sample(this.next.at(there)).level(ZERO).a).mul(CLOUD_TOP).toVar();
        const w = 1.6 / q.shadows;
        shut.addAssign(smoothstep(0, 2.2, other.sub(h.add(climb))).mul(w));
        dark.addAssign(smoothstep(0, 2.5, other.sub(climb)).mul(w * 1.5));
      }
      // Which way the top slopes, over the distance of a heap of cloud.
      const slope = thick(normalize(p.add(ahead.mul(3.5 / EARTH_R)))).sub(d);
      const side = float(0.5).sub(slope.mul(2.3)).clamp(0, 1);
      const bright = mix(0.46, 0.7, smoothstep(0.05, 0.9, d)).add(side.sub(0.5).mul(0.6)).mul(shut.clamp(0, 1).mul(0.62).oneMinus());
      const cover = float(1).sub(d.oneMinus().pow(3.4)).mul(smoothstep(0.005, 0.05, d));
      return vec4(cover, bright.clamp(0.05, 1), dark.clamp(0, 1).mul(0.78).oneMinus(), tall(d));
    })();
    this.outputs = mrt({ ground, clouds });
    lightMat.colorNode = vec4(1);
    this.light = new THREE.QuadMesh(lightMat);

    void Promise.all([this.load("earth-day-4k.jpg", true, q.size < 1500 ? 2048 : 4096), this.load("earth-clouds-4k.jpg", false, q.size < 1500 ? 2048 : 4096)])
      .then(([day, cover]) => {
        for (const t of [day, cover]) {
          t.wrapS = THREE.RepeatWrapping;
          this.trash.push(t);
        }
        if (this.gone) this.dispose();
        else this.globe = { day, clouds: cover };
      })
      .catch(() => onError("earth-day-4k.jpg"));
  }

  /** Everything there is for this place is in the picture. */
  get settled(): boolean {
    return this.seen && !this.job;
  }

  /** Keeps the maps up to date for a ship above `up` (length 1, axes of the globe) at `height` km. */
  update(gl: THREE.WebGPURenderer, up: THREE.Vector3, height: number, sun: THREE.Vector3, time: number): void {
    if (!this.globe) return;
    const { paintedAt: old } = this;
    const step = this.way.subVectors(up, this.was).lengthSq();
    if (step > 0) this.heading.subVectors(up, this.was).normalize();
    this.was.copy(up);
    if (!this.seen) {
      this.begin(gl, up, height, sun, time, false);
      this.finish(gl);
      this.begin(gl, up, height, sun, time, true);
      return;
    }
    if (this.job) {
      this.go(gl, time);
      return;
    }
    const far = old.up.distanceTo(up) * EARTH_R > DRIFT * height;
    if (far || Math.abs(Math.log(height / old.height)) > 0.25 || old.sun.distanceTo(sun) > 0.04) this.begin(gl, up, height, sun, time, true);
  }

  private readonly heading = new THREE.Vector3();

  private begin(gl: THREE.WebGPURenderer, up: THREE.Vector3, height: number, sun: THREE.Vector3, time: number, sharp: boolean): void {
    const { paintedAt: old } = this;
    old.up.copy(up);
    old.height = height;
    old.sun.copy(sun);
    // A little ahead: there the ship will be until the next time.
    const middle = up.clone().addScaledVector(this.heading, (0.5 * DRIFT * height) / EARTH_R).normalize();
    this.next.set(middle, Math.max(height, 60));
    this.sun.value.copy(sun);
    const { day, clouds } = this.globe!;
    this.far.day.value = day;
    this.far.clouds.value = clouds;
    this.paint(gl, this.raw, () => this.far.quad.render(gl));
    const lat = Math.asin(up.y) / RAD;
    const lon = Math.atan2(-up.z, up.x) / RAD;
    this.job = { waiting: sharp ? tilesInView(lat, lon, height / EARTH_R).map((t) => `r${t.row}c${t.col}`) : [], loading: 0, ready: [], since: time };
  }

  /** The next pieces of the map being painted; in use it comes when all are there. */
  private go(gl: THREE.WebGPURenderer, time: number): void {
    const job = this.job!;
    while (job.loading < AT_ONCE && job.waiting.length > 0) {
      const name = job.waiting.shift()!;
      job.loading++;
      Promise.all([this.decode(`earth/${name}.jpg`), this.decode(`clouds/${name}.webp`)])
        .then(([day, clouds]) => {
          if (this.gone || this.job !== job) for (const b of [day, clouds]) b.close();
          else job.ready.push({ name, day, clouds });
        })
        .catch(() => {})
        .finally(() => job.loading--);
    }
    const tile = job.ready.shift();
    if (tile) {
      const { near } = this;
      const [row, col] = tile.name.slice(1).split("c").map(Number);
      near.west.value = (col / COLS - 0.5) * 2 * Math.PI;
      near.top.value = (0.5 - row / ROWS) * Math.PI;
      fill(this.tile.day, tile.day);
      fill(this.tile.clouds, tile.clouds);
      const { autoClear } = gl;
      gl.autoClear = false;
      this.paint(gl, this.raw, () => gl.render(near.mesh, this.eye));
      gl.autoClear = autoClear;
      return;
    }
    if ((job.loading === 0 && job.waiting.length === 0) || time - job.since > PATIENCE_S) this.finish(gl);
  }

  private finish(gl: THREE.WebGPURenderer): void {
    this.job = undefined;
    this.seen = true;
    const before = gl.getMRT();
    gl.setMRT(this.outputs);
    this.paint(gl, this.done, () => this.light.render(gl));
    gl.setMRT(before);
    this.frame.copy(this.next);
  }

  private paint(gl: THREE.WebGPURenderer, target: THREE.RenderTarget, draw: () => void): void {
    const before = gl.getRenderTarget();
    gl.setRenderTarget(target);
    draw();
    gl.setRenderTarget(before);
  }

  private async decode(file: string, width?: number): Promise<ImageBitmap> {
    const answer = await fetch(`${this.folder}/${file}`);
    if (!answer.ok) throw new Error(String(answer.status));
    const how = { colorSpaceConversion: "none", premultiplyAlpha: "none", imageOrientation: "flipY" } as const;
    return createImageBitmap(await answer.blob(), width ? { ...how, resizeWidth: width, resizeHeight: width / 2 } : how);
  }

  private async load(file: string, colour: boolean, width: number): Promise<THREE.Texture> {
    const image = await this.decode(file, width);
    const t = new THREE.Texture(image);
    t.flipY = false;
    // Clouds have one channel only: a quarter of the memory.
    t.format = colour ? THREE.RGBAFormat : THREE.RedFormat;
    t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.minFilter = THREE.LinearFilter;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    t.addEventListener("dispose", () => image.close());
    return t;
  }

  dispose(): void {
    this.gone = true;
    for (const t of this.trash) t.dispose();
  }
}

/** An empty texture for `fill`; clouds have one channel only: a quarter of the memory. */
function pixels(colour: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(new Uint8Array(TILE_PX * TILE_PX * (colour ? 4 : 1)), TILE_PX, TILE_PX, colour ? THREE.RGBAFormat : THREE.RedFormat);
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

let desk: CanvasRenderingContext2D | undefined;

/** Puts a tile into its texture, and lets go of the picture. */
function fill(t: THREE.DataTexture, picture: ImageBitmap): void {
  if (!desk) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = TILE_PX;
    desk = canvas.getContext("2d", { willReadFrequently: true })!;
  }
  desk.drawImage(picture, 0, 0, TILE_PX, TILE_PX);
  picture.close();
  const { data } = desk.getImageData(0, 0, TILE_PX, TILE_PX);
  const to = t.image.data as Uint8Array;
  if (t.format === THREE.RGBAFormat) to.set(data);
  else for (let i = 0; i < to.length; i++) to[i] = data[4 * i];
  t.needsUpdate = true;
}

/** A picture laid on the globe from three sides, `km` wide. No poles, no seams, no stretching. */
export const triplanar = (map: THREE.Texture, p: V3, km: number): THREE.Node<"vec4"> => {
  const w = abs(p).pow(4).toVar();
  const q = p.mul(EARTH_R / km).toVar();
  const side = (at: V2, share: F) => texture(map, at).mul(share);
  return side(q.yz, w.x).add(side(q.zx.add(0.37), w.y)).add(side(q.xy.add(0.71), w.z)).div(w.x.add(w.y).add(w.z)) as THREE.Node<"vec4">;
};
