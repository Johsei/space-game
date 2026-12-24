// The real sky as seen from the ship: Earth and Moon at their true size and place, Sun, planets
// and stars, from the core's positions (sim::scene). Node materials (TSL) for the cockpit.
//
// Everything is drawn around the camera at 1 unit = 100 km, before the cabin and without depth,
// furthest first. The group's own axes are those of the scene: ecliptic of J2000.
import {
  attribute, cameraPosition, cameraProjectionMatrix, cross, dot, exp, float, Fn, length, max, mix, modelViewMatrix, normalize,
  positionGeometry, positionLocal, positionWorld, smoothstep, texture, uniform, uv, vec2, vec3, vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";

import type { SceneKey, SceneSnapshot, Vec } from "@/core/scene";
import { COLS, FADE_S, RAD, ROWS, TILE, tilesBelow } from "@/scene3d/tiles-below";

import { SUN_LIGHT } from "./backdrop";
import { noiseTexture } from "./textures";
import { KEEP_NORMALS } from "./normals";

const UNIT = 100_000; // m
const FAR = 9_000;
/** Bodies further away than this many units are drawn nearer and smaller: it looks the same. */
const CLIP = 8_000;
const PLANETS: Partial<Record<SceneKey, [color: string, size: number]>> = {
  venus: ["#fff6dc", 60], jupiter: ["#ffe9cc", 48], mars: ["#ffb184", 34], saturn: ["#ffe6b0", 30], mercury: ["#e8ddd0", 26],
};

export interface SkyState {
  /** Direction to the Sun, unit vector in the scene's axes. */
  sun: THREE.Vector3;
  /** 0 behind the Earth or the Moon .. 1 in full view; low values are red from the air. */
  sunlight: number;
  /** Direction to the nearest large body, how much of the sky it fills and how much of what we
   *  see of it is lit, both 0..1. */
  near: { key: "earth" | "moon"; dir: THREE.Vector3; fill: number; lit: number };
}

type Patch = { mesh: THREE.Mesh; map: THREE.Texture; fade: { value: number }; ready: boolean };

export class Sky {
  readonly group = new THREE.Group();
  private readonly sun = uniform(new THREE.Vector3(1, 0, 0));
  private readonly earthAt = uniform(new THREE.Vector3());
  private readonly pole = uniform(new THREE.Vector3(0, 0, 1));
  private readonly starLight = uniform(1);
  private readonly earth = new THREE.Group();
  private readonly moon: THREE.Mesh;
  private readonly air: THREE.Mesh;
  private readonly disc: THREE.Mesh;
  private readonly dots = new Map<SceneKey, THREE.Mesh>();
  private readonly patches = new Map<string, Patch>();
  private readonly loader = new THREE.TextureLoader();
  private readonly trash: { dispose(): void }[] = [];
  private readonly ground: (tile?: { map: THREE.Texture; row: number; col: number; fade: THREE.UniformNode<"float", number> }) => THREE.MeshBasicNodeMaterial;

  constructor(private readonly textures: string, starsUrl: string, private readonly onError: (what: string) => void) {
    const load = (file: string, srgb: boolean) => {
      const t = this.loader.load(`${textures}/${file}`, undefined, undefined, () => onError(file));
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.anisotropy = 8;
      this.trash.push(t);
      return t;
    };
    const day = load("earth-day-4k.jpg", true);
    const lights = load("earth-lights-4k.jpg", false);
    const surface = load("earth-surface-4k.jpg", false); // g land, b clouds
    const grain = noiseTexture(512);
    this.trash.push(grain);
    // Everything is computed in the camera's world, so directions turn with the ship.
    const sun = this.sun;

    this.ground = (tile) => {
      const mat = new THREE.MeshBasicNodeMaterial();
      mat.colorNode = Fn(() => {
        const at = tile
          ? vec2(uv().x.add(tile.col).div(COLS), uv().y.add(ROWS - 1 - tile.row).div(ROWS)).toVar() : uv().toVar();
        const N = normalize(positionWorld.sub(this.earthAt)).toVar();
        const V = normalize(cameraPosition.sub(positionWorld)).toVar();
        const ndl = dot(N, sun).toVar();
        const mu = max(dot(N, V), 0.02).toVar();
        const east = normalize(cross(this.pole, N)).toVar();
        const north = cross(N, east);
        const cosLat = max(length(cross(this.pole, N)), 0.1);
        // Towards the Sun on the map, per km along the ground
        const toSun = vec2(dot(sun, east).div(cosLat).div(40_075), dot(sun, north).div(20_037)).div(max(ndl, 0.22)).toVar();
        const data = texture(surface, at).toVar();
        const water = smoothstep(0.5, 0.1, data.g);
        const picture = texture(day, at).rgb;
        const land = (tile ? mix(picture, texture(tile.map, uv()).rgb, tile.fade) : picture).mul(1.2);
        const real = data.b.toVar();
        // Billows below the picture's resolution, strongest at the edges of the clouds.
        const billow = texture(grain, at.mul(vec2(96, 48))).r.sub(0.5).mul(0.8)
          .add(texture(grain, at.mul(vec2(410, 205))).g.sub(0.5).mul(0.7))
          .add(texture(grain, at.mul(vec2(1700, 850))).b.sub(0.5).mul(0.4)).toVar();
        const edge = real.mul(real.oneMinus()).mul(4).clamp(0, 1).toVar();
        const full = real.add(billow.mul(edge).mul(0.62)).toVar();
        const cloud = smoothstep(0.1, 0.7, full).toVar();
        const slope = texture(surface, at.add(toSun.mul(9))).b.sub(real);
        const shade = float(1).sub(smoothstep(0.15, 0.9, texture(surface, at.add(toSun.mul(5))).b).mul(0.5));
        const bright = mix(0.5, 0.93, smoothstep(0.1, 0.95, full)).sub(slope.clamp(-0.3, 0.4).mul(0.6)).add(billow.mul(0.18));
        // Low light is reddened by the long way through the air.
        const light = mix(vec3(1, 0.42, 0.16), vec3(1, 0.97, 0.93), smoothstep(0.0, 0.3, ndl))
          .mul(smoothstep(-0.03, 0.12, ndl)).mul(max(ndl, 0.05)).mul(SUN_LIGHT / Math.PI);
        const ndh = max(dot(N, normalize(sun.add(V))), 0);
        const glint = ndh.pow(90).mul(0.5).add(ndh.pow(700).mul(2.2)).mul(water).mul(shade);
        const lit = mix(land.mul(shade).add(glint), vec3(bright), cloud.mul(0.96)).mul(light);
        const night = smoothstep(0.04, -0.12, ndl);
        const sparkle = texture(grain, at.mul(vec2(420, 210))).a.pow(3).mul(4.5).add(0.25);
        const city = texture(lights, at).r.pow(1.4).mul(night).mul(float(1).sub(cloud.mul(0.85))).mul(sparkle);
        const moonlit = vec3(0.006, 0.009, 0.016).mul(cloud.mul(1.6).add(0.4)).mul(night);
        const air = float(1).sub(exp(float(-0.085).div(mu)));
        const haze = mix(vec3(0.9, 0.4, 0.2), vec3(0.24, 0.47, 0.95), smoothstep(-0.02, 0.22, ndl))
          .mul(smoothstep(-0.14, 0.25, ndl)).mul(1.05);
        return mix(lit.add(vec3(1, 0.68, 0.36).mul(city).mul(1.5)).add(moonlit), haze, air);
      })();
      mat.depthTest = mat.depthWrite = false;
      return mat;
    };
    const globe = new THREE.Mesh(new THREE.SphereGeometry(1, 256, 128), this.ground());
    globe.renderOrder = -12;
    globe.frustumCulled = false;
    this.earth.add(globe);

    const airMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, blending: THREE.AdditiveBlending, mrtNode: KEEP_NORMALS, depthTest: false, depthWrite: false });
    airMat.colorNode = Fn(() => {
      const ray = normalize(positionWorld.sub(cameraPosition)).toVar();
      const c = this.earthAt.sub(cameraPosition).toVar();
      const nearest = ray.mul(dot(c, ray)).sub(c).toVar();
      const h = max(length(nearest).sub(63.71), 0).mul(100).toVar(); // km
      const s = dot(normalize(nearest), sun).toVar();
      const lit = smoothstep(-0.2, 0.18, s);
      const low = mix(vec3(1, 0.36, 0.1), vec3(0.62, 0.8, 1), smoothstep(-0.08, 0.2, s));
      const high = mix(vec3(0.16, 0.24, 0.7), vec3(0.12, 0.34, 1), smoothstep(-0.1, 0.2, s));
      const forward = max(dot(ray, sun), 0).pow(24).mul(3).add(1);
      const day2 = low.mul(exp(h.div(-7))).mul(0.95).add(high.mul(exp(h.div(-20))).mul(0.6)).mul(lit).mul(forward);
      const glow = vec3(0.05, 0.1, 0.05).mul(exp(h.sub(90).div(7).pow(2).negate())).mul(0.35).mul(smoothstep(0, -0.2, s));
      return day2.add(glow);
    })();
    this.air = new THREE.Mesh(new THREE.SphereGeometry(65.01, 192, 96), airMat);
    this.air.renderOrder = -13;

    const moonMap = load("moon.jpg", true);
    const moonMat = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false });
    moonMat.colorNode = Fn(() => {
      const N = normalize(positionWorld.sub(this.moonAt)).toVar();
      const at = uv();
      const fine = texture(grain, at.mul(vec2(40, 20))).r.sub(0.5).mul(0.22).add(texture(grain, at.mul(vec2(170, 85))).g.sub(0.5).mul(0.2)).add(1);
      // The lunar surface looks flat: no darkening towards the rim.
      const ndl = dot(N, sun);
      const lit = smoothstep(-0.01, 0.16, ndl).mul(mix(0.55, 1, ndl.clamp(0, 1)));
      return texture(moonMap, at).rgb.mul(fine).mul(lit.mul((SUN_LIGHT / Math.PI) * 0.62).add(0.006));
    })();
    this.moon = new THREE.Mesh(new THREE.SphereGeometry(1, 160, 80), moonMat);

    const discMat = new THREE.MeshBasicNodeMaterial({ blending: THREE.AdditiveBlending, mrtNode: KEEP_NORMALS, depthTest: false, depthWrite: false });
    discMat.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2);
      const core = smoothstep(0.047, 0.04, d).mul(60);
      const halo = exp(d.mul(-22)).mul(2.2).add(exp(d.mul(-6)).mul(0.16)).mul(smoothstep(1, 0.6, d));
      return vec3(1, 0.95, 0.88).mul(core.add(halo));
    })();
    this.disc = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), discMat);
    this.disc.renderOrder = -30;
    for (const m of [this.air, this.moon, this.disc]) m.frustumCulled = false;
    this.group.add(this.disc, this.moon, this.air, this.earth);

    for (const [key, [color, size]] of Object.entries(PLANETS)) {
      const c = new THREE.Color(color);
      const mat = new THREE.MeshBasicNodeMaterial({ blending: THREE.AdditiveBlending, mrtNode: KEEP_NORMALS, depthTest: false, depthWrite: false });
      mat.colorNode = Fn(() => {
        const d = length(uv().sub(0.5)).mul(2);
        return vec3(c.r, c.g, c.b).mul(exp(d.mul(d).mul(-9)).mul(1.5)).mul(smoothstep(1, 0.7, d));
      })();
      const dot2 = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat);
      dot2.scale.setScalar(size);
      dot2.renderOrder = -35;
      dot2.frustumCulled = false;
      this.dots.set(key as SceneKey, dot2);
      this.group.add(dot2);
    }
    this.addBand(grain);
    fetch(starsUrl)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => this.addStars(new DataView(b)))
      .catch(() => onError("stars.bin"));
  }
  /** A hint of the Milky Way along the real galactic plane, as on the map (scene3d/sky.ts). */
  private addBand(grain: THREE.Texture): void {
    const mat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, blending: THREE.AdditiveBlending, mrtNode: KEEP_NORMALS, depthTest: false, depthWrite: false });
    mat.colorNode = Fn(() => {
      const d = normalize(positionLocal).toVar();
      const pole = vec3(-0.86767, -0.0003, 0.49714);
      const centre = vec3(-0.05487, -0.99383, -0.09654);
      const b = dot(d, pole).toVar();
      const l = dot(d, centre).toVar();
      const along = dot(d, cross(pole, centre)).atan(l).div(2 * Math.PI).toVar();
      const p = vec2(along.mul(6), b.mul(1.1));
      const n = texture(grain, p).r.mul(0.6).add(texture(grain, p.mul(3.7)).g.mul(0.4)).toVar();
      const wide = l.mul(0.5).add(0.5).pow(2).mul(0.12).add(0.1);
      const glow = exp(b.div(wide).pow(2).negate()).mul(l.mul(0.35).add(0.65));
      const dust = smoothstep(0.35, 0.75, n).mul(exp(b.add(n.sub(0.5).mul(0.12)).div(0.045).pow(2).negate()));
      return mix(vec3(0.62, 0.7, 1), vec3(1, 0.84, 0.66), l.mul(0.5).add(0.5)).mul(glow).mul(n.mul(1.1).add(0.25))
        .mul(dust.mul(-0.75).add(1)).mul(0.11).mul(this.starLight);
    })();
    const band = new THREE.Mesh(new THREE.SphereGeometry(CLIP, 48, 32), mat);
    band.frustumCulled = false;
    band.renderOrder = -45;
    this.group.add(band);
  }
  private readonly moonAt = uniform(new THREE.Vector3());

  /** Places everything as seen from `from` (m, scene axes); `turn` takes the scene's axes to the
   *  camera's world, `eye` is the camera there. */
  update(s: SceneSnapshot, from: Vec, turn: THREE.Quaternion, eye: THREE.Camera, dt: number): SkyState {
    this.group.position.copy(eye.position);
    this.group.quaternion.copy(turn);
    this.group.updateMatrixWorld();
    const rel = (p: Vec) => new THREE.Vector3((p.x - from.x) / UNIT, (p.y - from.y) / UNIT, (p.z - from.z) / UNIT);
    const body = (k: SceneKey) => s.bodies.find((b) => b.key === k)!;
    const face = new THREE.Quaternion().copy(turn).invert().multiply(eye.quaternion);

    const sunRel = rel(body("sun").position);
    const sun = sunRel.clone().normalize();
    this.disc.position.copy(sun).multiplyScalar(CLIP);
    this.disc.quaternion.copy(face);
    this.disc.scale.setScalar((2 * CLIP * (body("sun").equatorialRadiusM / UNIT / sunRel.length())) / 0.044);
    for (const [key, mesh] of this.dots) {
      mesh.position.copy(rel(body(key).position).normalize().multiplyScalar(CLIP));
      mesh.quaternion.copy(face);
    }

    const seen = (["earth", "moon"] as const).map((key) => {
      const b = body(key);
      const at = rel(b.position);
      const d = at.length();
      // Never beyond the far plane
      const k = Math.min(1, CLIP / d);
      const x = new THREE.Vector3(b.primeMeridian.x, b.primeMeridian.y, b.primeMeridian.z).normalize();
      const y = new THREE.Vector3(b.pole.x, b.pole.y, b.pole.z).normalize();
      const q = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
      const r = b.equatorialRadiusM / UNIT;
      const target = key === "earth" ? this.earth : this.moon;
      target.position.copy(at).multiplyScalar(k);
      target.quaternion.copy(q);
      target.scale.set(r * k, (b.polarRadiusM / UNIT) * k, r * k);
      const dir = at.clone().normalize();
      const rim = Math.asin(Math.min(1, r / d));
      // Angle of the Sun above the rim, degrees
      const above = (Math.acos(THREE.MathUtils.clamp(dir.dot(sun), -1, 1)) - rim) / RAD;
      return { key, dir, d, rim, above, pole: y, at: target.position, lit: (1 - dir.dot(sun)) / 2 };
    });
    const [e, m] = seen;
    // The nearer one is drawn last.
    this.moon.renderOrder = m.d > e.d ? -15 : -8;
    this.air.position.copy(e.at);
    this.air.scale.setScalar(Math.min(1, CLIP / e.d));
    const world = (v: THREE.Vector3) => v.clone().applyQuaternion(turn);
    this.sun.value.copy(world(sun));
    this.pole.value.copy(world(e.pole));
    this.earthAt.value.copy(world(e.at)).add(eye.position);
    this.moonAt.value.copy(world(m.at)).add(eye.position);
    this.sharpen(from, body("earth"), dt);

    const near = m.rim > e.rim ? m : e;
    // Eyes adapt: a bright body in the sky drowns the stars.
    const glare = Math.min(1, (near.rim / (Math.PI / 2)) * near.lit * 2.2);
    this.starLight.value = 1 - 0.85 * glare;
    const sunlight = Math.min(...seen.map((b) => THREE.MathUtils.smoothstep(b.above, -0.3, b.key === "earth" ? 1.2 : 0.3)));
    return { sun, sunlight, near: { key: near.key, dir: near.dir, fill: (1 - Math.cos(near.rim)), lit: near.lit } };
  }

  /** Loads the sharp tiles below the ship when it is low above the Earth. */
  private sharpen(from: Vec, b: { position: Vec; pole: Vec; primeMeridian: Vec; equatorialRadiusM: number }, dt: number): void {
    const p = new THREE.Vector3(from.x - b.position.x, from.y - b.position.y, from.z - b.position.z).divideScalar(b.equatorialRadiusM);
    const along = (v: Vec) => p.x * v.x + p.y * v.y + p.z * v.z;
    const x = along(b.primeMeridian);
    const y = along(b.pole);
    const east = new THREE.Vector3(b.pole.x, b.pole.y, b.pole.z)
      .cross(new THREE.Vector3(b.primeMeridian.x, b.primeMeridian.y, b.primeMeridian.z));
    const r = p.length();
    const want = tilesBelow(Math.asin(y / r) / RAD, Math.atan2(p.dot(east), x) / RAD, r - 1);
    const names = new Set(want.map((t) => `r${t.row}c${t.col}`));
    for (const [name, t] of this.patches) {
      if (!names.has(name)) this.drop(name, t);
      else if (t.ready) t.fade.value = Math.min(1, t.fade.value + dt / FADE_S);
    }
    for (const t of want) if (!this.patches.has(`r${t.row}c${t.col}`)) this.addPatch(t.row, t.col);
  }

  private addPatch(row: number, col: number): void {
    const name = `r${row}c${col}`;
    const fade = uniform(0);
    const map = this.loader.load(`${this.textures}/earth/${name}.jpg`, () => {
      patch.ready = mesh.visible = true;
    }, undefined, () => this.onError(`earth/${name}.jpg`));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const step = TILE * RAD;
    const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 24, col * step, step, row * step, step),
      this.ground({ map, row, col, fade }));
    mesh.renderOrder = -11;
    mesh.frustumCulled = false;
    mesh.visible = false;
    const patch: Patch = { mesh, map, fade, ready: false };
    this.patches.set(name, patch);
    this.earth.add(mesh);
  }

  private drop(name: string, t: Patch): void {
    this.patches.delete(name);
    this.earth.remove(t.mesh);
    t.map.dispose();
    t.mesh.geometry.dispose();
    (t.mesh.material as THREE.Material).dispose();
  }

  /** The catalogue of the map (tools/make_sky_assets.py), one small quad per star. */
  private addStars(data: DataView): void {
    const n = Math.floor(data.byteLength / 8);
    const dir = new Float32Array(n * 3);
    const look = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) dir[3 * i + k] = data.getInt16(8 * i + 2 * k, true) / 32767;
      const mag = data.getUint8(8 * i + 6) / 25 - 2;
      const warm = Math.min(Math.max((data.getUint8(8 * i + 7) * 100 - 3000) / 9000, 0), 1);
      const flux = Math.pow(2.512, 2 - mag);
      const b = 0.4 + 1.7 * Math.pow(flux, 0.55);
      look.set([b * (1.1 - 0.35 * warm), b * (0.78 + 0.12 * warm), b * (0.6 + 0.5 * warm), 1 + 0.6 * Math.pow(flux, 0.25)], 4 * i);
    }
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    g.setIndex(quad.index);
    g.setAttribute("position", quad.getAttribute("position"));
    g.setAttribute("uv", quad.getAttribute("uv"));
    g.setAttribute("starDir", new THREE.InstancedBufferAttribute(dir, 3));
    g.setAttribute("starLook", new THREE.InstancedBufferAttribute(look, 4));
    g.instanceCount = n;
    const mat = new THREE.MeshBasicNodeMaterial({ blending: THREE.AdditiveBlending, mrtNode: KEEP_NORMALS, depthTest: false, depthWrite: false });
    const starDir = attribute<"vec3">("starDir", "vec3");
    const starLook = attribute<"vec4">("starLook", "vec4");
    mat.vertexNode = Fn(() => {
      const view = modelViewMatrix.mul(vec4(starDir, 0)).xyz.mul(CLIP);
      return cameraProjectionMatrix.mul(vec4(view.add(vec3(positionGeometry.xy.mul(starLook.w).mul(23), 0)), 1));
    })();
    mat.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2);
      return starLook.xyz.mul(exp(d.mul(d).mul(-4))).mul(smoothstep(1, 0.8, d)).mul(this.starLight);
    })();
    const stars = new THREE.Mesh(g, mat);
    stars.frustumCulled = false;
    stars.renderOrder = -40;
    this.group.add(stars);
  }

  dispose(): void {
    for (const [name, t] of this.patches) this.drop(name, t);
    for (const t of this.trash) t.dispose();
  }
}

export const SKY_FAR = FAR;
