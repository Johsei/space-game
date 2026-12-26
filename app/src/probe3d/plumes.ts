// Gas from nozzles in a vacuum (E-039, docs/GRAFIK-EFFEKTE.md). Without air around it the jet
// spreads from the nozzle like light from a lamp: density f(angle) / r². For that shape the gas
// along a line of sight has a closed form, so there is no marching through the volume: with D the
// distance of the line from the nozzle and M the cosine of the smallest angle to the axis,
//   ∫ cosᵏ(angle) / r² ds = Mᵏ √(2π/k) / D.
// Three samples around the densest direction add streaks and the ends of a puff. One draw call
// for all nozzles; nozzles at rest cost nothing.
import {
  atan, attribute, cameraPosition, cos, dot, exp, float, Fn, length, log, max, modelWorldMatrixInverse, normalize,
  positionGeometry, positionLocal, sin, smoothstep, sqrt, texture, uniform, varying, vec2, vec3, vec4,
} from "three/tsl";
import * as THREE from "three/webgpu";

import { random } from "./textures";
import { KEEP_NORMALS } from "./normals";

export interface Nozzle {
  at: THREE.Vector3;
  /** Direction of the gas, length 1. */
  blow: THREE.Vector3;
}

export interface PlumeLook {
  /** How far the gas is visible, m. */
  length: number;
  /** Half angle of the space it is drawn in, rad. */
  spread: number;
  /** k above: the higher, the narrower. */
  focus: number;
  /** Radius of the throat, m. */
  throat: number;
  /** How much gas. */
  power: number;
  /** Speed of what the eye can follow, m/s; real gas would be gone within one picture. */
  speed: number;
  /** Own light near the throat, and how far from the axis it reaches, m. */
  glow: THREE.ColorRepresentation;
  glowPower: number;
  glowReach: number;
}

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const SIDE = new THREE.Vector3();
const TURN = new THREE.Quaternion();

const NOISE = 128;
let shared: THREE.DataTexture | undefined;

/** Soft noise that repeats without a seam. */
export function noise(): THREE.DataTexture {
  if (shared) return shared;
  const rnd = random(77);
  const sum = new Float32Array(NOISE * NOISE);
  for (const [cells, weight] of [[8, 0.5], [16, 0.3], [32, 0.2]]) {
    const grid = Array.from({ length: cells * cells }, rnd);
    const at = (x: number, y: number) => grid[(y % cells) * cells + (x % cells)];
    for (let y = 0; y < NOISE; y++) {
      for (let x = 0; x < NOISE; x++) {
        const [u, v] = [(x * cells) / NOISE, (y * cells) / NOISE];
        const [i, j] = [Math.floor(u), Math.floor(v)];
        const [s, t] = [u - i, v - j].map((a) => a * a * (3 - 2 * a));
        sum[y * NOISE + x] += weight * ((at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t);
      }
    }
  }
  const data = new Uint8Array(NOISE * NOISE * 4);
  sum.forEach((v, i) => data.fill(Math.round(255 * Math.min(1, Math.max(0, (v - 0.2) / 0.6))), 4 * i, 4 * i + 4));
  shared = new THREE.DataTexture(data, NOISE, NOISE);
  shared.wrapS = shared.wrapT = THREE.RepeatWrapping;
  shared.minFilter = THREE.LinearMipmapLinearFilter;
  shared.magFilter = THREE.LinearFilter;
  shared.generateMipmaps = true;
  shared.needsUpdate = true;
  return shared;
}

export class Plumes {
  readonly mesh: THREE.Mesh;
  /** Sunlight on the gas, linear; the stage sets it. */
  readonly light = uniform(new THREE.Color(1, 1, 1));
  /** Share of the gas that shows: whoever sits in the middle of it would see nothing else. */
  readonly veil = uniform(1);
  private readonly time = uniform(0);
  /** Per nozzle: strength, where the gas ends, where it begins (m), seed. */
  private readonly state: THREE.InstancedBufferAttribute;

  /** `most`: how many nozzles [`place`] may bring later. */
  constructor(private nozzles: readonly Nozzle[], private readonly look: PlumeLook, most = nozzles.length) {
    const n = most;
    // The space a jet is drawn in, tip at the nozzle.
    const cone = new THREE.ConeGeometry(Math.tan(look.spread), 1, 12, 1).rotateX(Math.PI).translate(0, 0.5, 0);
    const g = new THREE.InstancedBufferGeometry();
    g.index = cone.index;
    g.setAttribute("position", cone.getAttribute("position"));
    g.instanceCount = n;
    for (const name of ["nozzleAt", "nozzleWay", "nozzleSide"]) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(3 * n), 3));
    this.state = new THREE.InstancedBufferAttribute(new Float32Array(4 * n), 4);
    for (let i = 0; i < n; i++) this.state.setW(i, (i * 0.618) % 1);
    this.state.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("nozzleState", this.state);
    this.mesh = new THREE.Mesh(g, this.material());
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 5;
    this.place(nozzles);
  }

  /** Other nozzles, for another ship: at rest, and everything `size` times as big. */
  place(nozzles: readonly Nozzle[], size = 1): void {
    this.nozzles = nozzles;
    const g = this.mesh.geometry;
    const [at, way, side] = ["nozzleAt", "nozzleWay", "nozzleSide"].map((name) => g.getAttribute(name));
    const up = new THREE.Vector3(0, 1, 0);
    nozzles.forEach((z, i) => {
      at.setXYZ(i, z.at.x / size, z.at.y / size, z.at.z / size);
      way.setXYZ(i, z.blow.x, z.blow.y, z.blow.z);
      const s = new THREE.Vector3(1, 0, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, z.blow));
      side.setXYZ(i, s.x, s.y, s.z);
    });
    for (const a of [at, way, side]) a.needsUpdate = true;
    for (let i = 0; i < this.state.count; i++) this.state.setXYZ(i, 0, 0, 0);
    this.state.needsUpdate = true;
    this.mesh.scale.setScalar(size);
    this.mesh.visible = false;
  }

  /** Nozzle `i` is somewhere else now; what it does goes on. For things that fly about on their own. */
  move(i: number, at: THREE.Vector3, blow: THREE.Vector3): void {
    const g = this.mesh.geometry;
    const [a, way, side] = ["nozzleAt", "nozzleWay", "nozzleSide"].map((name) => g.getAttribute(name));
    a.setXYZ(i, at.x, at.y, at.z);
    way.setXYZ(i, blow.x, blow.y, blow.z);
    const s = SIDE.copy(X).applyQuaternion(TURN.setFromUnitVectors(Y, blow));
    side.setXYZ(i, s.x, s.y, s.z);
    a.needsUpdate = way.needsUpdate = side.needsUpdate = true;
  }

  /** Nothing comes out of nozzle `i`, nor is anything left of it. */
  shut(i: number): void {
    this.state.setXYZ(i, 0, 0, 0);
  }

  private material(): THREE.Material {
    const { look } = this;
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    // Colour is already multiplied with the coverage: gas both lights up dark space and veils
    // what is bright behind it. (`premultipliedAlpha` would multiply a second time.)
    mat.blending = THREE.CustomBlending;
    mat.blendSrc = THREE.OneFactor;
    mat.blendDst = THREE.OneMinusSrcAlphaFactor;
    // Leaves the normals behind it to the contact shadows.
    mat.mrtNode = KEEP_NORMALS;

    const at = attribute<"vec3">("nozzleAt", "vec3");
    const way = attribute<"vec3">("nozzleWay", "vec3");
    const side = attribute<"vec3">("nozzleSide", "vec3");
    const state = attribute<"vec4">("nozzleState", "vec4");
    mat.positionNode = Fn(() => {
      // Nothing to draw: all corners in one point.
      const size = state.x.greaterThan(0.002).select(float(look.length), 0);
      const p = positionGeometry.mul(size);
      return at.add(way.mul(p.y)).add(side.mul(p.x)).add(way.cross(side).mul(p.z));
    })();

    const [vAt, vWay, vSide, vState] = [varying(at), varying(way), varying(side), varying(state)];
    const eye = varying(modelWorldMatrixInverse.mul(vec4(cameraPosition, 1)).xyz);
    const map = noise();
    mat.colorNode = Fn(() => {
      const ray = normalize(positionLocal.sub(eye)).toVar();
      const from = eye.sub(vAt).toVar();
      // The point of the line nearest to the nozzle
      const foot = from.sub(ray.mul(dot(from, ray))).toVar();
      const far = max(length(foot), 1e-3).toVar();
      const e = foot.div(far).toVar();
      // The direction from the nozzle turns from −ray over e to +ray along the line; `best` is
      // where it is closest to the axis.
      const x = dot(e, vWay).toVar();
      const y = dot(ray, vWay).toVar();
      const best = atan(y, x).toVar();
      const least = sqrt(x.mul(x).add(y.mul(y))).min(1).toVar();
      const other = vWay.cross(vSide).toVar();
      const width = 1 / Math.sqrt(look.focus);
      const edge = Math.cos(look.spread * 0.92) ** look.focus;
      const gas = float(0).toVar();
      for (const [step, weight] of [[-1.05, 0.29], [0, 0.42], [1.05, 0.29]]) {
        const a = best.add(step * width).toVar();
        const c = cos(a).toVar();
        const r = far.div(max(c, 0.02)).toVar();
        const n = e.mul(c).add(ray.mul(sin(a))).toVar();
        const q = vec2(dot(n, vSide), dot(n, other)).toVar();
        // Streaks run along the jet; clots fly out with the gas.
        const streak = texture(map, q.mul(1.1).add(vState.w)).r;
        const clot = texture(map, vec2(q.x.add(q.y).mul(0.7).add(vState.w), log(r.add(1)).mul(0.55)
          .sub(this.time.mul(look.speed / look.length * 0.9)))).r;
        const soft = float(look.length * 0.09);
        const pulse = smoothstep(vState.z.sub(soft), vState.z.add(soft), r.add(0.01))
          .mul(smoothstep(vState.y, vState.y.mul(0.55), r));
        const thin = exp(r.div(look.length).pow(2).mul(-4.5));
        gas.addAssign(streak.mul(1.5).add(0.15).mul(clot.mul(1.3).add(0.3)).mul(pulse).mul(thin).mul(smoothstep(0, 0.12, c)).mul(weight));
      }
      const beam = max(least.pow(look.focus).sub(edge), 0);
      const column = gas.mul(beam).mul(look.power * Math.sqrt((2 * Math.PI) / look.focus)).div(far.add(look.throat)).mul(vState.x).mul(this.veil).toVar();
      const cover = exp(column.negate()).oneMinus().toVar();
      const g = new THREE.Color(look.glow);
      const hot = exp(far.div(-look.glowReach)).mul(column).mul(look.glowPower);
      return vec4(vec3(0.86, 0.93, 1).mul(this.light).mul(cover).add(vec3(g.r, g.g, g.b).mul(hot)), cover.mul(0.75));
    })();
    return mat;
  }

  /** `goal` answers how hard nozzle `i` blows, 0 to about 1. */
  update(goal: (i: number) => number, dt: number): void {
    this.time.value = (this.time.value + dt) % 1000;
    const { length: reach, speed } = this.look;
    const s = this.state;
    let any = false;
    for (let i = 0; i < this.nozzles.length; i++) {
      const want = goal(i);
      let [power, front, back] = [s.getX(i), s.getY(i), s.getZ(i)];
      if (want > 0) {
        if (power < 0.002 || back > 0.4 * reach) front = 0;
        back = -reach;
        power += (want - power) * Math.min(1, dt * 18);
        front = Math.min(front + speed * dt, 3 * reach);
      } else if (power > 0) {
        // The nozzle has closed: what is out flies on.
        back = Math.max(back, 0) + speed * dt;
        front = Math.min(front + speed * dt, 3 * reach);
        if (back > reach) power = 0;
      }
      any ||= power > 0.002;
      s.setXYZ(i, power, front, back);
    }
    this.mesh.visible = any;
    s.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
