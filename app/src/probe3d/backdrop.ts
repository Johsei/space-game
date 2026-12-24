// The background of flight mode and graphics probe: Earth from 400 km, its air, the Sun and the stars, as
// node materials (TSL), which three.js translates for WebGPU and WebGL 2 alike.
//
// It is drawn at 1:1000 around the camera and before everything else, without depth: one unit
// is 1 km here and 1 m for ship and station. Nobody can get close enough to notice. In practice
// flights it is a stage set: place and lighting are chosen for the look, not taken from the core.
// In the universe Sun, stars and ground stand as they do at that moment (`Place.sky`).
import {
  attribute, cameraPosition, cameraProjectionMatrix, color, cross, dFdx, dFdy, dot, exp, Fn, float,
  length, max, min, mix, modelViewMatrix, normalize, positionGeometry, positionWorld, smoothstep, step, texture, uniform, uv, vec2, vec3,
  vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";

import { noiseTexture } from "./textures";
import { KEEP_NORMALS } from "./normals";

const EARTH_R = 6371;
const ORBIT_R = EARTH_R + 400;
/** Radiance of the sunlit white surface; the scene's sunlight uses the same value. */
export const SUN_LIGHT = 5.5;
/** Sharp map of Europe and its clouds (tools/make_earth_region.py): west, south, east, north. */
const REGION = [-14, 24, 40, 57] as const;
/** Height of the tallest clouds in km. */
const CLOUD_TOP = 7;
const CLOUD_STEPS = 7;
/** Turning rate of the Earth against the stars, rad/s. */
const EARTH_TURN = 7.292e-5;
/** Mean motion on a circular orbit at 400 km, rad/s (one turn in about 92.5 minutes). */
const TURN_RATE = 0.00113;

/** A place round the Earth in axes that stay fixed against the stars. */
export interface Place {
  /** Away from the Earth's centre, length 1. */
  up: THREE.Vector3;
  /** Height above the ground, km. */
  height: number;
  /** Seconds since the start: the Earth turns below. */
  seconds: number;
  /** The sky of a real date. Without one Sun, stars and ground start as the light has them. */
  sky?: Sky;
}

/** Where everything stands at a date, in the axes of the flight. */
export interface Sky {
  /** Towards the Sun, length 1. */
  sun: THREE.Vector3;
  /** Turn from the catalogue of the stars (ecliptic, J2000). */
  stars: THREE.Quaternion;
  /** Turn from the ground: z to the North Pole, x to longitude 0 on the equator. */
  ground: THREE.Quaternion;
}

/** From the ball with the map on it (y to the North Pole, x to longitude 0) to the axes of the ground. */
const BALL = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI / 2);

export class Backdrop {
  /** Where the camera is. Unset: 400 km up, y away from the Earth, everything turns with the orbit. */
  place?: Place;
  /** Size of a kilometre in the picture; less than 1 far out, or the Earth would not fit. */
  scale = 1;
  /** Centre of the Earth from the camera, km. */
  private readonly down = uniform(new THREE.Vector3(0, -ORBIT_R, 0));
  private readonly size = uniform(1);
  readonly group = new THREE.Group();
  readonly sun = uniform(new THREE.Vector3(0, 1, 0));
  private readonly pole = uniform(new THREE.Vector3(0, 1, 0));
  private readonly starLight = uniform(1);
  private readonly earth: THREE.Mesh;
  private readonly start = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion();
  private readonly disc: THREE.Mesh;
  private readonly sunAtStart = new THREE.Vector3(0, 1, 0);
  private stars?: THREE.Mesh;
  private readonly trash: { dispose(): void }[] = [];

  constructor(textures: string, starsUrl: string, detail: boolean, onError: (what: string) => void) {
    const loader = new THREE.TextureLoader();
    const load = (file: string, srgb: boolean) => {
      const t = loader.load(`${textures}/${file}`, undefined, undefined, () => onError(file));
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.anisotropy = 8;
      this.trash.push(t);
      return t;
    };
    const day = load("earth-day-4k.jpg", true);
    const lights = load("earth-lights-4k.jpg", false);
    const surface = load("earth-surface-4k.jpg", false);
    // Only one channel: a quarter of the memory.
    const region = detail ? { day: load("earth-europe.jpg", true), clouds: load("earth-europe-clouds.jpg", false) } : undefined;
    if (region) {
      region.clouds.format = THREE.RedFormat;
      for (const t of Object.values(region)) t.wrapS = THREE.ClampToEdgeWrapping;
    }
    /** Place in the region's map, 0..1 inside. */
    const inRegion = (at: THREE.Node<"vec2">) => {
      const [w, s, e, n] = REGION;
      return at.mul(vec2(360, 180)).sub(vec2(180 + w, 90 + s)).div(vec2(e - w, n - s));
    };
    /** 1 inside the region, fading out towards its edge. */
    const within = Fn(([q]: [THREE.Node<"vec2">]) => {
      const edge = min(min(q.x, q.x.oneMinus()), min(q.y, q.y.oneMinus()));
      return smoothstep(0, 0.09, edge);
    });
    const grain = noiseTexture(512);
    this.trash.push(grain);

    const sun = this.sun;
    const centre = this.down.mul(this.size).add(cameraPosition);

    /** Cloud cover 0..1; the map gives the weather, noise the structure below 10 km. */
    const clouds = Fn(([at]: [THREE.Node<"vec2">]) => {
      const base = texture(surface, at).b;
      if (!detail) return smoothstep(0.12, 0.9, base);
      const a = texture(grain, at.mul(vec2(60, 30))).r;
      const b = texture(grain, at.mul(vec2(233, 117))).g;
      // Towards the poles the map is stretched and the grain would become rays.
      const pole = smoothstep(0.1, 0.55, at.y.sub(0.5).mul(Math.PI).cos());
      const ragged = a.sub(0.5).mul(0.75).add(b.sub(0.5).mul(0.5)).mul(pole);
      const coarse = smoothstep(0.16, 0.85, base.add(ragged.mul(smoothstep(0.03, 0.3, base))));
      const q = inRegion(at);
      const real = texture(region!.clouds, q).r;
      // Below the resolution of the satellite: fray the edges a little.
      const frayed = real.add(b.sub(0.5).mul(0.22).mul(smoothstep(0.02, 0.2, real)).mul(smoothstep(1, 0.6, real)));
      return mix(coarse, smoothstep(0.04, 1, frayed), within(q));
    });

    /** Brightness of the clouds in the satellite's picture. The slopes are given, because the
     *  places looked up jump from pixel to pixel. */
    const cloudPicture = (p: THREE.Node<"vec2">, dx: THREE.Node<"vec2">, dy: THREE.Node<"vec2">) => {
      const scale = vec2(360 / (REGION[2] - REGION[0]), 180 / (REGION[3] - REGION[1]));
      return texture(region!.clouds, inRegion(p)).grad(dx.mul(scale), dy.mul(scale)).r;
    };
    /** Bright clouds are thick and reach high: 0..1 of CLOUD_TOP. */
    const cloudTop = (p: THREE.Node<"vec2">, dx: THREE.Node<"vec2">, dy: THREE.Node<"vec2">) =>
      cloudPicture(p, dx, dy).pow(1.4).mul(0.98);

    const ground = new THREE.MeshBasicNodeMaterial();
    ground.colorNode = Fn(() => {
      const at = uv();
      const N = normalize(positionWorld.sub(centre)).toVar();
      const V = normalize(cameraPosition.sub(positionWorld)).toVar();
      const ndl = dot(N, sun).toVar();
      const mu = max(dot(N, V), 0.02);
      const data = texture(surface, at);
      // Along the ground, per km towards east and north
      const east = normalize(cross(this.pole, N)).toVar();
      const north = cross(N, east).toVar();
      const cosLat = max(length(cross(this.pole, N)), 0.1);
      const perKm = vec2(float(1).div(cosLat).div(2 * Math.PI * EARTH_R), 1 / (Math.PI * EARTH_R)).toVar();
      const along = (d: THREE.Node<"vec3">) => vec2(dot(d, east), dot(d, north)).mul(perKm);

      let cloud: THREE.Node<"float"> = clouds(at).toVar();
      let bright: THREE.Node<"float"> = mix(0.42, 0.86, cloud.pow(1.3));
      // Shadow of the clouds: look up the cover a little towards the Sun.
      let shade: THREE.Node<"float"> = float(1);
      if (region) {
        const toSun = along(sun).div(max(ndl, 0.2)).toVar();
        const toEye = along(V).div(max(mu, 0.16)).mul(CLOUD_TOP).toVar();
        const dx = dFdx(at).toVar();
        const dy = dFdy(at).toVar();
        // Follow the line of sight down through the layer to the first cloud top below it. The
        // crossing between two steps is interpolated, so no steps show.
        const height = float(0).toVar();
        const found = float(0).toVar();
        const before = float(1).toVar();
        for (let i = 1; i <= CLOUD_STEPS; i++) {
          const h = 1 - i / CLOUD_STEPS;
          const gap = float(h).sub(cloudTop(at.add(toEye.mul(h)), dx, dy)).toVar(); // negative: inside
          const first = step(gap, 0).mul(found.oneMinus()).toVar();
          const between = before.div(max(before.sub(gap), 1e-4));
          height.addAssign(first.mul(float(h + 1 / CLOUD_STEPS).sub(between.div(CLOUD_STEPS))));
          found.addAssign(first);
          before.assign(max(gap, 0));
        }
        const p = at.add(toEye.mul(height)).toVar();
        const real = cloudPicture(p, dx, dy).toVar();
        // Billows and wisps below the picture's resolution, strongest on the edges.
        const a = vec2(560, 280);
        const b = vec2(2300, 1150);
        const billow = texture(grain, p.mul(a)).grad(dx.mul(a), dy.mul(a)).r.sub(0.5)
          .add(texture(grain, p.mul(b)).grad(dx.mul(b), dy.mul(b)).g.sub(0.5).mul(0.7)).toVar();
        const edge = real.mul(real.oneMinus()).mul(4);
        const full = real.add(billow.mul(edge).mul(0.4)).toVar();
        const cover = smoothstep(0.05, 0.62, full);
        // What stands between here and the Sun, near and further off, and which way it slopes.
        const near = cloudPicture(p.add(toSun.mul(1.3)), dx, dy).sub(real);
        const far = cloudPicture(p.add(toSun.mul(4)), dx, dy).sub(real);
        const slope = near.mul(0.75).add(far.mul(0.5)).clamp(-0.35, 0.5);
        const lit = mix(0.5, 0.93, smoothstep(0.1, 0.95, full)).sub(slope.mul(0.75)).add(billow.mul(0.16));

        const inside = within(inRegion(at)).toVar();
        cloud = mix(cloud, cover, inside).toVar();
        bright = mix(bright, lit.clamp(0.2, 1), inside);
        shade = float(1).sub(mix(clouds(at.add(toSun.mul(5))),
          smoothstep(0.1, 0.8, cloudPicture(at.add(toSun.mul(CLOUD_TOP * 0.5)), dx, dy)), inside).mul(0.6));
      }
      const fine = detail ? texture(grain, at.mul(vec2(120, 60))).b.mul(0.5).add(0.75) : float(1);
      const water = smoothstep(0.5, 0.1, data.g);
      let land: THREE.Node<"vec3"> = texture(day, at).rgb.mul(mix(fine, 1, water)).mul(1.25);
      if (region) {
        const q = inRegion(at);
        const speck = texture(grain, at.mul(vec2(900, 450))).b.mul(0.16).add(0.92);
        land = mix(land, texture(region.day, q).rgb.mul(mix(speck, 1, water)).mul(1.15), within(q));
      }
      // Low light is reddened by the long way through the air.
      const light = mix(vec3(1, 0.42, 0.16), vec3(1, 0.97, 0.93), smoothstep(0.0, 0.3, ndl))
        .mul(smoothstep(-0.03, 0.12, ndl)).mul(max(ndl, 0.05)).mul(SUN_LIGHT / Math.PI).toVar();
      const half = normalize(sun.add(V));
      const ndh = max(dot(N, half), 0);
      const glint = ndh.pow(90).mul(0.5).add(ndh.pow(700).mul(2.2)).mul(water).mul(shade);
      const lit = mix(land.mul(shade).add(glint), vec3(bright), smoothstep(0, 0.75, cloud).mul(0.97)).mul(light);
      const night = smoothstep(0.04, -0.12, ndl);
      const city = texture(lights, at).r.pow(1.4).mul(night).mul(float(1).sub(cloud.mul(0.85)));
      // Streets and districts below the resolution of the map.
      const sparkle = detail ? texture(grain, at.mul(vec2(420, 210))).a.pow(3).mul(4.5).add(0.25) : float(1);
      const moonlit = vec3(0.006, 0.009, 0.016).mul(cloud.mul(1.6).add(0.4)).mul(night);
      // Air between ground and camera, thick towards the horizon.
      const air = float(1).sub(exp(float(-0.085).div(mu))).toVar();
      const sky = mix(vec3(0.9, 0.4, 0.2), vec3(0.24, 0.47, 0.95), smoothstep(-0.02, 0.22, ndl))
        .mul(smoothstep(-0.14, 0.25, ndl)).mul(1.05);
      return mix(lit.add(vec3(1, 0.68, 0.36).mul(city).mul(sparkle).mul(1.5)).add(moonlit), sky, air);
    })();
    // From 100 km up the edge of these corners is off by less than half a pixel.
    this.earth = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, 216, 108), ground);

    const airMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, blending: THREE.AdditiveBlending, mrtNode: KEEP_NORMALS });
    airMat.colorNode = Fn(() => {
      const ray = normalize(positionWorld.sub(cameraPosition));
      const c = this.down;
      // Looking up from inside the air, its thickest part is where the eye is.
      const nearest = ray.mul(max(dot(c, ray), 0)).sub(c).toVar();
      const h = max(length(nearest).sub(EARTH_R), 0).toVar();
      const s = dot(normalize(nearest), sun).toVar();
      const lit = smoothstep(-0.2, 0.18, s);
      const low = mix(vec3(1, 0.36, 0.1), vec3(0.62, 0.8, 1), smoothstep(-0.08, 0.2, s));
      const high = mix(vec3(0.16, 0.24, 0.7), vec3(0.12, 0.34, 1), smoothstep(-0.1, 0.2, s));
      // The Sun just behind the rim lights the air right in front of it.
      const forward = max(dot(ray, sun), 0).pow(24).mul(3).add(1);
      const day = low.mul(exp(h.div(-7))).mul(0.95).add(high.mul(exp(h.div(-20))).mul(0.6)).mul(lit).mul(forward);
      // Thin green line of airglow at night.
      const glow = vec3(0.05, 0.1, 0.05).mul(exp(h.sub(90).div(7).pow(2).negate())).mul(0.35).mul(smoothstep(0, -0.2, s));
      return day.add(glow);
    })();
    const air = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R + 130, 160, 80), airMat);

    const discMat = new THREE.MeshBasicNodeMaterial({ blending: THREE.AdditiveBlending, mrtNode: KEEP_NORMALS });
    discMat.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2);
      const core = smoothstep(0.047, 0.04, d).mul(60);
      const halo = exp(d.mul(-22)).mul(2.2).add(exp(d.mul(-6)).mul(0.16)).mul(smoothstep(1, 0.6, d));
      return vec3(1, 0.95, 0.88).mul(core.add(halo));
    })();
    // The disc is 0.53 degrees wide as from the Earth, the quad carries the glare around it.
    this.disc = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), discMat);
    this.disc.scale.setScalar(2 * 8000 * Math.tan((0.265 * Math.PI) / 180) / 0.044);

    this.group.add(this.disc, air, this.earth);
    this.disc.renderOrder = -30;
    air.renderOrder = -20;
    this.earth.renderOrder = -10;
    for (const mesh of [this.disc, air, this.earth]) {
      const mat = mesh.material as THREE.Material;
      mat.depthTest = mat.depthWrite = false;
      mesh.frustumCulled = false;
      this.trash.push(mesh.geometry, mat);
    }
    fetch(starsUrl)
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status)))))
      .then((b) => this.addStars(new DataView(b)))
      .catch(() => onError("stars.bin"));
  }

  /** Which place is below, which way the flight goes, where the Sun stands. */
  aim(lat: number, lon: number, heading: number, sun: THREE.Vector3, stars: number): void {
    const p = (lat * Math.PI) / 180;
    const l = (lon * Math.PI) / 180;
    const below = new THREE.Vector3(Math.cos(p) * Math.cos(l), Math.sin(p), -Math.cos(p) * Math.sin(l));
    this.start.setFromUnitVectors(below, new THREE.Vector3(0, 1, 0));
    this.start.premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), (heading * Math.PI) / 180));
    this.sunAtStart.copy(sun).normalize();
    this.sun.value.copy(this.sunAtStart);
    this.starLight.value = stars;
  }

  set starlight(x: number) {
    this.starLight.value = x;
  }

  update(t: number, camera: THREE.Camera): void {
    const { place } = this;
    if (place) {
      this.turn.identity();
      if (place.sky) this.earth.quaternion.copy(place.sky.ground).multiply(BALL);
      else this.earth.quaternion.setFromAxisAngle(new THREE.Vector3(0, 1, 0), EARTH_TURN * place.seconds).premultiply(this.start);
      const far = EARTH_R + place.height;
      this.down.value.copy(place.up).multiplyScalar(-far);
      this.scale = Math.min(1, 13_000 / (far + EARTH_R + 130));
    } else {
      this.turn.setFromAxisAngle(new THREE.Vector3(0, 0, 1), TURN_RATE * t);
      this.earth.quaternion.copy(this.start).premultiply(this.turn);
    }
    this.size.value = this.scale;
    if (place?.sky) this.sun.value.copy(place.sky.sun);
    else this.sun.value.copy(this.sunAtStart).applyQuaternion(this.turn);
    this.stars?.quaternion.copy(place?.sky?.stars ?? this.turn);
    this.pole.value.set(0, 1, 0).applyQuaternion(this.earth.quaternion);
    this.group.position.copy(camera.position);
    for (const ball of [this.earth, this.group.children[1]]) {
      ball.position.copy(this.down.value).multiplyScalar(this.scale);
      ball.scale.setScalar(this.scale);
    }
    this.disc.position.copy(this.sun.value).multiplyScalar(8000);
    this.disc.quaternion.copy(camera.quaternion);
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
      const b = 0.25 + 1.1 * Math.pow(flux, 0.55);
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
      const view = modelViewMatrix.mul(vec4(starDir, 0)).xyz.mul(8000);
      return cameraProjectionMatrix.mul(vec4(view.add(vec3(positionGeometry.xy.mul(starLook.w).mul(17), 0)), 1));
    })();
    mat.colorNode = Fn(() => {
      const d = length(uv().sub(0.5)).mul(2);
      return color(starLook.xyz).mul(exp(d.mul(d).mul(-4))).mul(smoothstep(1, 0.8, d)).mul(this.starLight);
    })();
    const stars = new THREE.Mesh(g, mat);
    stars.frustumCulled = false;
    stars.renderOrder = -40;
    this.stars = stars;
    this.group.add(stars);
    this.trash.push(g, mat);
  }

  dispose(): void {
    for (const t of this.trash) t.dispose();
  }
}
