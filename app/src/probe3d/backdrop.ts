// The background of flight mode and graphics probe: Earth from 400 km, its air, the Sun and the stars, as
// node materials (TSL), which three.js translates for WebGPU and WebGL 2 alike.
//
// It is drawn at 1:1000 around the camera and before everything else, without depth: one unit
// is 1 km here and 1 m for ship and station. Nobody can get close enough to notice. In practice
// flights it is a stage set: place and lighting are chosen for the look, not taken from the core.
// In the universe Sun, stars and ground stand as they do at that moment (`Place.sky`).
import {
  cameraPosition, dFdx, dFdy, dot, exp, Fn, float, If,
  length, max, mix, normalize, positionGeometry, positionWorld, smoothstep, step, texture, uniform, uv, vec3,
  vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";

import { CLOUD_TOP, EarthMaps, triplanar } from "./earth-maps";
import { starsFor } from "./heavens";
import { FarEarth, MoonGlobe } from "./moon-globe";
import { KEEP_NORMALS } from "./normals";
import { AIR, AIR_H, ALONG, nightHaze, nightRim, VEIL } from "./night-air";
import type { Quality } from "./quality";
import { Stars } from "./stars";

/** Of the ball below, km. The Moon is drawn just as big from accordingly farther away: that looks the same. */
export const EARTH_R = 6371;
const ORBIT_R = EARTH_R + 400;
const MOON_R = 1737.4;
/** Radiance of the sunlit white surface; the scene's sunlight uses the same value. */
export const SUN_LIGHT = 5.5;
/** Stretches of a ray that grazes the air: km from its lowest point, share of the air it meets there, and the share
 *  between it and the eye. */
const WAY = [-1.75, -1.25, -0.75, -0.25, 0.25, 0.75, 1.25, 1.75].map((x, i, all) => {
  const dense = all.map((y) => Math.exp((-y * y) / 2));
  const sum = dense.reduce((a, b) => a + b);
  return { t: x * Math.sqrt(EARTH_R * AIR_H), share: dense[i] / sum, before: (dense.slice(0, i).reduce((a, b) => a + b, 0) + dense[i] / 2) / sum };
});
/** So much more light than after one scattering alone comes out of the air. */
const TWICE = [1.12, 1.22, 1.45] as const;
/** Turning rate of the Earth against the stars, rad/s. */
const EARTH_TURN = 7.292e-5;
/** Mean motion on a circular orbit at 400 km, rad/s (one turn in about 92.5 minutes). */
const TURN_RATE = 0.00113;

/** A place round the Earth or the Moon in axes that stay fixed against the stars. */
export interface Place {
  /** It is the Moon; then there is a `sky`. */
  moon: boolean;
  /** Away from the body's centre, length 1. */
  up: THREE.Vector3;
  /** Height above the ground, km, if the body were as big as the Earth. */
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
  /** The other one of Earth and Moon: where it stands from the middle of this one, km, and how it is turned. */
  other: THREE.Vector3;
  otherGround: THREE.Quaternion;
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
  /** Camera and Sun in the axes of the globe, camera in km. */
  private readonly eye = uniform(new THREE.Vector3(0, ORBIT_R, 0));
  private readonly globeSun = uniform(new THREE.Vector3(0, 1, 0));
  private readonly maps: EarthMaps;
  private readonly over = new THREE.Vector3();
  private readonly starLight = uniform(1);
  private readonly earth: THREE.Mesh;
  private readonly start = new THREE.Quaternion();
  private readonly turn = new THREE.Quaternion();
  private readonly disc: THREE.Mesh;
  private readonly rim: THREE.Mesh;
  private readonly moon: MoonGlobe;
  private readonly farEarth: FarEarth;
  private readonly sunAtStart = new THREE.Vector3(0, 1, 0);
  private readonly starsAtStart = new THREE.Quaternion();
  private readonly stars: Stars;
  private readonly trash: { dispose(): void }[] = [];

  /** The maps of the ground are there and as they should be. */
  get settled(): boolean {
    return this.maps.settled || this.place?.moon === true;
  }

  constructor(textures: string, q: Quality["earth"], onError: (what: string) => void) {
    const lights = new THREE.TextureLoader().load(`${textures}/earth-lights-4k.jpg`, undefined, undefined, () => onError("earth-lights-4k.jpg"));
    lights.format = THREE.RedFormat;
    lights.wrapS = THREE.RepeatWrapping;
    lights.anisotropy = 8;
    this.trash.push(lights);
    this.maps = new EarthMaps(textures, q, onError);
    this.trash.push(this.maps);
    const { maps } = this;
    const air = vec3(...AIR);
    /** Air in the way for a ray at this slope, 1 = straight up; about 38 along the ground. */
    const mass = (mu: THREE.Node<"float">) => mu.add(0.026).reciprocal();
    /** Molecules throw light mostly forward and back. */
    const molecules = (c: THREE.Node<"float">) => c.mul(c).add(1).mul(0.75);

    const ground = new THREE.MeshBasicNodeMaterial();
    ground.colorNode = Fn(() => {
      // All in the axes of the globe, kilometres.
      const P = normalize(positionGeometry).toVar();
      const V = normalize(this.eye.sub(P.mul(EARTH_R))).toVar();
      const L = this.globeSun;
      const ndl = dot(P, L).toVar();
      const mu = max(dot(P, V), 0.01).toVar();
      const at = maps.frame.at(P).toVar();
      const dx = dFdx(at).toVar();
      const dy = dFdy(at).toVar();
      const look = (p: THREE.Node<"vec2">) => maps.clouds.sample(p).grad(dx, dy);

      let hit: THREE.Node<"vec2"> = at;
      if (q.steps > 0) {
        // Follow the line of sight down through the clouds to the first top below it. The crossing
        // between two steps is interpolated, so no steps show.
        const lean = V.sub(P.mul(mu)).div(max(mu, 0.13)).mul(CLOUD_TOP / EARTH_R);
        const top = maps.frame.at(normalize(P.add(lean))).sub(at).toVar();
        const height = float(0).toVar();
        const found = float(0).toVar();
        const before = float(1).toVar();
        for (let i = 1; i <= q.steps; i++) {
          const h = 1 - i / q.steps;
          const gap = float(h).sub(look(at.add(top.mul(h))).a).toVar(); // negative: inside
          const first = step(gap, 0).mul(found.oneMinus()).toVar();
          const between = before.div(max(before.sub(gap), 1e-4));
          height.addAssign(first.mul(float(h + 1 / q.steps).sub(between.div(q.steps))));
          found.addAssign(first);
          before.assign(max(gap, 0));
        }
        hit = at.add(top.mul(height)).toVar();
      }
      const sky = look(hit).toVar();
      const below = q.steps > 0 ? look(at).b : sky.b;
      const soil = maps.ground.sample(at).grad(dx, dy).rgb.toVar();
      const bare = soil.mul(soil).toVar();
      const water = smoothstep(0.0, 0.06, soil.b.sub(soil.r)).toVar();
      // Wisps and heaps finer than the map, only where they are near enough to be seen.
      const fine = q.steps > 0 ? triplanar(maps.noise, P, 64).toVar() : vec4(0.5);
      const frayed = fine.y.sub(0.5).mul(0.7).add(fine.x.sub(0.5).mul(0.4)).toVar();
      const cover = sky.r.add(frayed.mul(sky.r.mul(sky.r.oneMinus())).mul(1.7)).clamp(0, 1).toVar();
      const bright = sky.g.add(frayed.mul(0.16).mul(sky.r));

      // Sunlight on its way down, a little of it bent around the edge of the day.
      const high = ndl.add(ndl.mul(ndl).add(0.0012).sqrt()).mul(0.5).toVar();
      const down = exp(air.mul(mass(high)).negate()).mul(smoothstep(-0.05, 0.02, ndl)).toVar();
      const light = down.mul(high).mul(SUN_LIGHT / Math.PI).toVar();
      // What the blue sky adds from all sides, also in the shadow of the clouds.
      const glow = vec3(0.045, 0.075, 0.14).mul(high.sqrt()).mul(smoothstep(-0.06, 0.1, ndl)).mul(SUN_LIGHT / Math.PI).toVar();

      const land = bare.mul(1.35).mul(mix(1, fine.z.sub(0.5).mul(0.25).add(1), water.oneMinus()));
      const sea = bare.mul(vec3(0.34, 0.5, 0.62)).add(vec3(0.001, 0.004, 0.009));
      // The Sun on the waves: a wide path of light that wind makes rougher or smoother.
      const half = normalize(L.add(V)).toVar();
      const ndh = max(dot(P, half), 0.05).toVar();
      const rough = mix(0.006, 0.034, triplanar(maps.noise, P, 900).x).toVar();
      const facing = max(dot(V, half), 0).oneMinus().pow(5).mul(0.98).add(0.02);
      const slopes = ndh.mul(ndh).oneMinus().div(ndh.mul(ndh));
      const glint = exp(slopes.div(rough).negate()).div(rough.mul(Math.PI)).mul(facing).div(max(mu, 0.12).mul(4).mul(ndh.pow(4)))
        .mul(SUN_LIGHT).mul(smoothstep(0, 0.05, ndl)).mul(water).mul(0.42).min(3.2);
      const face = mix(land, sea, water).mul(light.mul(below).add(glow)).add(down.mul(glint).mul(below));
      const cloud = vec3(1, 1, 1).mul(bright).mul(light).add(glow.mul(0.75));
      const lit = mix(face, cloud, cover);

      const night = smoothstep(0.04, -0.12, ndl);
      const city = texture(lights, uv()).r.pow(1.5).mul(night).mul(float(1).sub(cover.mul(0.85)));
      // Streets and districts below the resolution of the map.
      const sparkle = q.steps > 0 ? smoothstep(0.42, 1, triplanar(maps.noise, P, 110).z).mul(triplanar(maps.noise, P, 37).z).mul(9).add(0.12) : float(1);
      const moonlit = vec3(0.006, 0.009, 0.016).mul(cover.mul(1.6).add(0.4)).mul(night);

      // Air between ground and camera: it dims what is behind it, blue most, and glows itself (one
      // scattering in a flat layer, in closed form). Above high clouds there is less of it.
      const some = air.mul(cover.mul(sky.a).mul(0.55).oneMinus()).toVar();
      const out = mass(mu).toVar();
      const seen = exp(some.mul(out).negate());
      const toEye = dot(V, L).negate();
      const forward = toEye.max(0).pow(8).mul(0.5);
      const haze = some.mul(out.add(mass(high))).negate().exp().oneMinus().mul(high.div(high.add(mu)))
        .mul(molecules(toEye).add(forward)).mul(vec3(...TWICE)).mul(SUN_LIGHT / (4 * Math.PI)).mul(smoothstep(-0.12, 0.04, ndl));
      // Low light on the way out of the air is red.
      const dusk = mix(exp(some.mul(mass(high)).mul(0.35).negate()), vec3(1), smoothstep(0, 0.2, ndl));
      return lit.add(vec3(1, 0.68, 0.36).mul(city).mul(sparkle).mul(1.5)).add(moonlit).mul(seen).add(haze.mul(dusk))
        .add(nightHaze(seen.oneMinus(), mu, ndl));
    })();
    // From 100 km up the edge of these corners is off by less than half a pixel.
    this.earth = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R, 216, 108), ground);

    const airMat = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, mrtNode: KEEP_NORMALS, ...VEIL });
    airMat.outputNode = Fn(() => {
      const ray = normalize(positionWorld.sub(cameraPosition));
      const c = this.down;
      // Looking up from inside the air, its thickest part is where the eye is.
      const nearest = ray.mul(max(dot(c, ray), 0)).sub(c).toVar();
      const above = length(nearest).sub(EARTH_R).toVar();
      const h = max(above, 0).toVar();
      const shown = vec4(0).toVar();
      // The Earth covers the rest right after; its corners lie up to 700 m too low.
      If(above.greaterThan(-2), () => {
        const s = dot(normalize(nearest), this.sun).toVar();
        // The ray grazes the air: how much of it lies in the way falls off with height, blue last.
        const thin = exp(h.div(-AIR_H)).toVar();
        const c0 = dot(ray, this.sun).toVar();
        // What every stretch of the way adds. With the Sun behind the rim the far end still lies in its light, which came
        // through a lot of air itself and is red below and blue above: dusk.
        const lit = vec3(0).toVar();
        for (const { t, share, before } of WAY) {
          const up = s.add(c0.mul(t / EARTH_R)).toVar();
          const rise = float(1).div(up.abs().add(0.026)).toVar();
          // Below the horizontal sunlight first comes down through the air and then up again.
          const dip = exp(up.mul(up).mul(EARTH_R / (2 * AIR_H)).min(12)).mul(2 * 38.5).sub(rise);
          const there = Math.exp((t * t) / (-2 * EARTH_R * AIR_H));
          const sunny = air.mul(thin).mul(there).mul(mix(dip, rise, step(0, up))).negate().exp();
          lit.addAssign(air.mul(thin).mul(share * ALONG).mul(sunny).mul(air.mul(thin).mul(before * ALONG).negate().exp()));
        }
        // The Sun just behind the rim lights the dust right in front of it.
        const forward = max(c0, 0).pow(24).mul(2.5).add(max(c0, 0).pow(4).mul(0.5));
        const day = lit.mul(molecules(c0).add(forward)).mul(vec3(...TWICE)).mul(SUN_LIGHT / (4 * Math.PI));
        const night = nightRim(h, s).toVar();
        shown.assign(vec4(day.add(night.xyz), night.w));
      });
      return shown;
    })();
    const rim = this.rim = new THREE.Mesh(new THREE.SphereGeometry(EARTH_R + 130, 160, 80), airMat);
    this.moon = new MoonGlobe(textures, EARTH_R, SUN_LIGHT, onError);
    this.farEarth = new FarEarth(textures, EARTH_R, SUN_LIGHT, onError);
    this.trash.push(this.moon, this.farEarth);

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

    this.group.add(this.disc, rim, this.earth, this.farEarth.mesh, this.moon.mesh);
    // Behind everything near.
    this.farEarth.mesh.renderOrder = -36;
    this.moon.mesh.renderOrder = -35;
    rim.renderOrder = -30;
    // Mostly glare in the lens, which no air dims.
    this.disc.renderOrder = -20;
    this.earth.renderOrder = -10;
    for (const mesh of [this.disc, rim, this.earth]) {
      const mat = mesh.material as THREE.Material;
      mat.depthWrite = false;
      mesh.frustumCulled = false;
      this.trash.push(mesh.geometry, mat);
    }
    this.stars = new Stars(textures, 8000, this.starLight, onError);
    this.group.add(this.stars.group);
    this.trash.push(this.stars);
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
    this.starsAtStart.copy(starsFor(new THREE.Vector3(0, 1, 0).applyQuaternion(this.start), this.sunAtStart));
  }

  set starlight(x: number) {
    this.starLight.value = x;
  }

  update(gl: THREE.WebGPURenderer, t: number, camera: THREE.Camera, spare = true): void {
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
    this.stars.group.quaternion.copy(place?.sky?.stars ?? this.starsAtStart);
    if (!place) this.stars.group.quaternion.premultiply(this.turn);
    const back = this.turn.copy(this.earth.quaternion).invert();
    this.eye.value.copy(this.down.value).negate().applyQuaternion(back);
    this.globeSun.value.copy(this.sun.value).applyQuaternion(back);
    const far = this.eye.value.length();
    // Nobody sees the ground of the Earth from the Moon.
    if (!place?.moon) this.maps.update(gl, this.over.copy(this.eye.value).divideScalar(far), far - EARTH_R, this.globeSun.value, t, spare);
    this.group.position.copy(camera.position);
    this.earth.visible = this.rim.visible = !place?.moon;
    this.others(place);
    for (const ball of [this.earth, this.rim]) {
      ball.position.copy(this.down.value).multiplyScalar(this.scale);
      ball.scale.setScalar(this.scale);
    }
    this.disc.position.copy(this.sun.value).multiplyScalar(8000);
    this.disc.quaternion.copy(camera.quaternion);
  }

  /** The Moon, near or far, and the Earth when it is far. */
  private others(place: Place | undefined): void {
    const { moon, farEarth } = this;
    const sun = this.sun.value;
    const sky = place?.sky;
    if (!sky) {
      moon.away();
      farEarth.away();
      return;
    }
    const far = sky.other.length();
    /** Behind everything near, but before the stars. */
    const at = this.over.copy(sky.other).multiplyScalar(7000 / far);
    const turn = this.turn.copy(sky.otherGround).multiply(BALL);
    if (place.moon) farEarth.place(at, 7000 / far, turn, sun);
    else {
      farEarth.away();
      moon.place(at, (7000 / far) * (MOON_R / EARTH_R), turn, sun);
      return;
    }
    const down = this.over.copy(this.down.value).multiplyScalar(this.scale);
    moon.place(down, this.scale, this.turn.copy(sky.ground).multiply(BALL), sun);
  }

  dispose(): void {
    for (const t of this.trash) t.dispose();
  }
}
