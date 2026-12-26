// The Earth on the map, as in flight (`probe3d/backdrop.ts`), but for the map's plain WebGL: ground and clouds of the whole
// globe lie in one square picture, as sharp in the middle of the view as the screen can show and coarser towards the far
// side. It is painted anew when the camera has moved on, from one picture of the globe and, close up, from tiles of 15
// degrees (tools/make_earth_region.py, make_earth_clouds.py), which are thrown away after that. So close-up and from afar
// it takes the same memory, about 100 MB, with `sparing` 60 MB, and there are no seams between tiles.
import * as THREE from "three";

import { AIR_FRAGMENT, EARTH_FRAGMENT, EARTH_VERTEX, FAR_FRAGMENT, FLAT_VERTEX, NEAR_FRAGMENT, NEAR_VERTEX, PACK_FRAGMENT } from "./earth-shaders";
import { gripFor, tilesFor } from "./earth-view";
import { COLS, RAD, ROWS, TILE } from "./tiles-below";

const EARTH_KM = 6371;
/** Side of the map, pixels. */
const SIZE = 2048;
/** So many tiles are fetched at the same time, and so long a map waits for the slowest, ms. */
const AT_ONCE = 4;
const PATIENCE_MS = 15_000;
/** Air is drawn up to this height, km. */
const AIR_KM = 130;

/** Where a map is centred, and how strongly it is drawn towards the middle. */
interface Frame { centre: THREE.Vector3; east: THREE.Vector3; north: THREE.Vector3; grip: number }

const frame = (): Frame => ({ centre: new THREE.Vector3(1, 0, 0), east: new THREE.Vector3(0, 0, -1), north: new THREE.Vector3(0, 1, 0), grip: 1 });
const uniformsOf = (f: Frame) => ({ uCentre: { value: f.centre }, uEast: { value: f.east }, uNorth: { value: f.north }, uGrip: { value: f.grip } });

interface Job {
  waiting: string[];
  loading: number;
  ready: { name: string; day: ImageBitmap; clouds: ImageBitmap }[];
  since: number;
}

export class Earth {
  /** Globe and air. */
  readonly group = new THREE.Group();
  private readonly globe: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly air: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Colour, and thickness of the clouds in alpha: the whole globe, the map in the picture and the one being painted. */
  private readonly base: THREE.WebGLRenderTarget;
  private maps: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private shown = frame();
  private next = frame();
  private readonly far: THREE.ShaderMaterial;
  private readonly near: THREE.ShaderMaterial;
  private readonly quad: THREE.Mesh;
  private readonly patch: THREE.Mesh;
  private readonly eye2d = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly back = new THREE.Matrix4();
  private readonly eye = new THREE.Vector3();
  private readonly sun = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly trash: { dispose(): void }[] = [];
  private state: "asleep" | "loading" | "there" = "asleep";
  private pack?: { day: THREE.Texture; clouds: THREE.Texture };
  private job?: Job;
  private seen = false;
  private gone = false;

  constructor(private readonly folder: string, sparing: boolean) {
    const target = (w: number, h: number) => {
      const t = new THREE.WebGLRenderTarget(w, h, {
        depthBuffer: false, generateMipmaps: true, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter,
      });
      this.trash.push(t);
      return t;
    };
    const width = sparing ? 2048 : 4096;
    this.base = target(width, width / 2);
    this.base.texture.wrapS = THREE.RepeatWrapping;
    this.maps = [target(SIZE, SIZE), target(SIZE, SIZE)];
    for (const m of this.maps) m.texture.anisotropy = 8;

    const shared = {
      uEye: { value: this.eye }, uSun: { value: this.sun }, uMap: { value: null as THREE.Texture | null }, uSeen: { value: 0 },
      uLights: { value: null as THREE.Texture | null }, ...uniformsOf(this.shown),
    };
    const material = (m: THREE.ShaderMaterialParameters) => {
      const it = new THREE.ShaderMaterial(m);
      this.trash.push(it);
      return it;
    };
    this.globe = new THREE.Mesh(new THREE.SphereGeometry(1, 192, 96), material({ vertexShader: EARTH_VERTEX, fragmentShader: EARTH_FRAGMENT, uniforms: shared }));
    this.air = new THREE.Mesh(new THREE.SphereGeometry(1 + AIR_KM / EARTH_KM, 160, 80), material({
      vertexShader: EARTH_VERTEX, fragmentShader: AIR_FRAGMENT, uniforms: { uEye: shared.uEye, uSun: shared.uSun },
      side: THREE.BackSide, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }));
    for (const m of [this.globe, this.air]) {
      m.matrixAutoUpdate = false;
      m.frustumCulled = false;
      this.group.add(m);
      this.trash.push(m.geometry);
    }

    const flat = { depthTest: false, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NoBlending } as const;
    this.far = material({ ...flat, vertexShader: FLAT_VERTEX, fragmentShader: FAR_FRAGMENT, uniforms: {
      ...uniformsOf(this.next), uBase: { value: this.base.texture }, uBaseDense: { value: width / (2 * Math.PI) },
    } });
    this.near = material({ ...flat, vertexShader: NEAR_VERTEX, fragmentShader: NEAR_FRAGMENT, uniforms: {
      ...uniformsOf(this.next), uDay: { value: null }, uClouds: { value: null }, uCorner: { value: new THREE.Vector3(0, 0, TILE * RAD) },
    } });
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.far);
    // A tile is a piece of the globe that bends into the map with its corners.
    this.patch = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 24, 24), this.near);
    for (const m of [this.quad, this.patch]) {
      m.frustumCulled = false;
      this.trash.push(m.geometry);
    }
  }

  /** What it shows below the camera is painted. */
  get settled(): boolean {
    return this.seen && !this.job;
  }

  /** For every picture. `globe`: unit ball to scene, y to the North Pole, x to longitude 0; `density`: pixels per radian of the view. */
  update(gl: THREE.WebGLRenderer, globe: THREE.Matrix4, camera: THREE.Vector3, sun: THREE.Vector3, density: number): void {
    for (const m of [this.globe, this.air]) {
      m.matrix.copy(globe);
      m.matrixWorldNeedsUpdate = true;
    }
    this.back.copy(globe).invert();
    this.eye.copy(camera).applyMatrix4(this.back);
    this.sun.copy(sun).applyMatrix4(this.back).normalize();
    const far = this.eye.length();
    if (this.state === "asleep" && density / far > 3) this.fetch();
    if (this.state === "loading" && this.pack) this.packed(gl);
    if (this.state !== "there") return;
    const height = Math.max(far - 1, 1e-4);
    this.up.copy(this.eye).divideScalar(far);
    const grip = gripFor(density / height, SIZE);
    const { job } = this;
    const on = job ? this.next : this.shown;
    // How far the middle has moved, against what is seen there, and how much sharper or coarser it would have to be.
    const moved = on.centre.distanceTo(this.up) / Math.min(Math.max(height, 0.02), 1);
    const other = Math.abs(Math.log(grip / on.grip));
    if (!this.seen || (job ? moved > 1.5 || other > 1 : moved > 0.6 || other > 0.35)) this.begin(gl, grip, density / height, height);
    else if (job) this.go(gl, job);
  }

  private begin(gl: THREE.WebGLRenderer, grip: number, dense: number, height: number): void {
    this.drop();
    const { next, up } = this;
    next.centre.copy(up);
    next.east.crossVectors(Math.abs(up.y) < 0.99 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0), up).normalize();
    next.north.crossVectors(up, next.east);
    next.grip = grip;
    for (const m of [this.far, this.near]) m.uniforms.uGrip.value = grip;
    this.paint(gl, this.quad);
    const tiles = tilesFor(Math.asin(up.y) / RAD, Math.atan2(-up.z, up.x) / RAD, height, dense, this.base.width);
    this.job = { waiting: tiles.map((t) => `r${t.row}c${t.col}`), loading: 0, ready: [], since: performance.now() };
    // Something coarse now is better than nothing, or than the other side of the Earth.
    if (!this.seen || this.shown.centre.distanceTo(up) > Math.min(2 * height, 1) || Math.abs(Math.log(grip / this.shown.grip)) > 1) this.show(gl, true);
    if (tiles.length === 0) this.end(gl);
  }

  /** The next tile of the map being painted; the picture shows it when all are there. */
  private go(gl: THREE.WebGLRenderer, job: Job): void {
    while (job.loading + job.ready.length < AT_ONCE && job.waiting.length > 0) {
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
      const [row, col] = tile.name.slice(1).split("c").map(Number);
      this.near.uniforms.uCorner.value.set((col / COLS - 0.5) * 2 * Math.PI, (0.5 - row / ROWS) * Math.PI, TILE * RAD);
      const [day, clouds] = [picture(tile.day, true), picture(tile.clouds, false)];
      this.near.uniforms.uDay.value = day;
      this.near.uniforms.uClouds.value = clouds;
      this.paint(gl, this.patch);
      day.dispose();
      clouds.dispose();
      tile.day.close();
      tile.clouds.close();
    }
    if (job.ready.length === 0 && ((job.loading === 0 && job.waiting.length === 0) || performance.now() - job.since > PATIENCE_MS)) this.end(gl);
  }

  private end(gl: THREE.WebGLRenderer): void {
    this.show(gl, false);
    this.drop();
  }

  /** What was painted goes into the picture; `early`: more is to come, on a copy of it. */
  private show(gl: THREE.WebGLRenderer, early: boolean): void {
    const [, fresh] = this.maps;
    // Smaller copies for looking at it from the side: only now that it is complete.
    const before = gl.getRenderTarget();
    gl.initRenderTarget(fresh);
    fresh.texture.generateMipmaps = true;
    gl.setRenderTarget(fresh);
    gl.render(EMPTY, this.eye2d);
    gl.setRenderTarget(before);
    this.maps.reverse();
    const { shown, next } = this;
    for (const k of ["centre", "east", "north"] as const) shown[k].copy(next[k]);
    shown.grip = next.grip;
    const u = this.globe.material.uniforms;
    u.uGrip.value = next.grip;
    u.uMap.value = fresh.texture;
    u.uSeen.value = 1;
    this.seen = true;
    if (early) this.paint(gl, this.quad);
  }

  private paint(gl: THREE.WebGLRenderer, what: THREE.Mesh): void {
    this.paintTo(gl, this.maps[1], what);
  }

  private paintTo(gl: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, what: THREE.Mesh): void {
    const before = gl.getRenderTarget();
    gl.initRenderTarget(target);
    target.texture.generateMipmaps = target === this.base;
    gl.setRenderTarget(target);
    gl.render(what, this.eye2d);
    gl.setRenderTarget(before);
  }

  /** The pictures of the whole globe are fetched once it is more than a dot. */
  private fetch(): void {
    this.state = "loading";
    const width = this.base.width;
    void Promise.all([this.decode("earth-day-4k.jpg", width), this.decode("earth-clouds-4k.jpg", width), this.decode("earth-lights-4k.jpg", width)])
      .then(([day, clouds, lights]) => {
        const all = [picture(day, true), picture(clouds, false), picture(lights, false)];
        this.trash.push(...all);
        if (this.gone) {
          this.dispose();
          return;
        }
        const night = all[2];
        night.wrapS = THREE.RepeatWrapping;
        night.generateMipmaps = true;
        night.minFilter = THREE.LinearMipmapLinearFilter;
        night.anisotropy = 4;
        this.globe.material.uniforms.uLights.value = night;
        this.pack = { day: all[0], clouds: all[1] };
      })
      .catch((e) => console.warn("the Earth has no picture", e));
  }

  /** Colour and clouds go into one picture: less memory, and one look instead of two. */
  private packed(gl: THREE.WebGLRenderer): void {
    const { day, clouds } = this.pack!;
    this.pack = undefined;
    const m = new THREE.ShaderMaterial({
      vertexShader: FLAT_VERTEX, fragmentShader: PACK_FRAGMENT, uniforms: { uDay: { value: day }, uClouds: { value: clouds } },
      depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    });
    this.quad.material = m;
    this.paintTo(gl, this.base, this.quad);
    this.quad.material = this.far;
    for (const t of [m, day, clouds]) t.dispose();
    this.state = "there";
  }

  private drop(): void {
    for (const { day, clouds } of this.job?.ready ?? []) for (const b of [day, clouds]) b.close();
    this.job = undefined;
  }

  private async decode(file: string, width?: number): Promise<ImageBitmap> {
    const answer = await fetch(`${this.folder}/${file}`);
    if (!answer.ok) throw new Error(`${file}: ${answer.status}`);
    const how = { colorSpaceConversion: "none", premultiplyAlpha: "none", imageOrientation: "flipY" } as const;
    return createImageBitmap(await answer.blob(), width ? { ...how, resizeWidth: width, resizeHeight: width / 2 } : how);
  }

  dispose(): void {
    this.gone = true;
    this.drop();
    for (const t of this.trash) t.dispose();
  }
}

const EMPTY = new THREE.Scene();

/** Colours stay as they are in the file; what has one channel takes a quarter of the memory. */
function picture(image: ImageBitmap, colour: boolean): THREE.Texture {
  const t = new THREE.Texture(image);
  t.flipY = false;
  t.format = colour ? THREE.RGBAFormat : THREE.RedFormat;
  t.colorSpace = THREE.NoColorSpace;
  t.minFilter = THREE.LinearFilter;
  t.generateMipmaps = false;
  t.needsUpdate = true;
  return t;
}
