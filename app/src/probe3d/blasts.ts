// Explosions in a vacuum (E-039, docs/GRAFIK-EFFEKTE.md): no fireball and no smoke, but a shell
// of gas that flies straight on and thins out with the square of its radius. The gas along a line
// of sight through a shell has a closed form, so every shell is a single flat picture facing the
// camera: with b the distance of the line from the middle, it is √(1−b²) − √(i²−b²), i being the
// inner radius. That is why the rim is brighter. One draw call for all of them.
import { attribute, exp, float, Fn, length, max, positionGeometry, smoothstep, sqrt, texture, uniform, varying, vec2, vec3, vec4 } from "three/tsl";
import * as THREE from "three/webgpu";

import { noise } from "./plumes";
import { KEEP_NORMALS } from "./normals";

const ROOM = 14;
/** Inner radius of the shell. */
const INNER = 0.74;

interface Shell {
  /** In the fight's frame, m and m/s. */
  at: THREE.Vector3;
  v: THREE.Vector3;
  speed: number;
  age: number;
  life: number;
  seed: number;
  power: number;
}

export class Blasts {
  readonly mesh: THREE.Mesh;
  /** Sunlight on the gas, linear; the stage sets it. */
  readonly light = uniform(new THREE.Color(1, 1, 1));
  private readonly right = uniform(new THREE.Vector3(1, 0, 0));
  private readonly up = uniform(new THREE.Vector3(0, 1, 0));
  /** Middle and radius. */
  private readonly place = new THREE.InstancedBufferAttribute(new Float32Array(4 * ROOM), 4);
  /** How much gas, how hot, seed. */
  private readonly state = new THREE.InstancedBufferAttribute(new Float32Array(3 * ROOM), 3);
  private readonly shells: Shell[] = [];
  private count = 0;

  constructor() {
    const plane = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = plane.index;
    g.setAttribute("position", plane.getAttribute("position"));
    g.instanceCount = ROOM;
    for (const a of [this.place, this.state]) a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute("shellPlace", this.place);
    g.setAttribute("shellState", this.state);
    this.mesh = new THREE.Mesh(g, this.material());
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 6;
  }

  private material(): THREE.Material {
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide });
    // As in plumes.ts: colour already multiplied with the coverage.
    mat.blending = THREE.CustomBlending;
    mat.blendSrc = THREE.OneFactor;
    mat.blendDst = THREE.OneMinusSrcAlphaFactor;
    mat.mrtNode = KEEP_NORMALS;
    const place = attribute<"vec4">("shellPlace", "vec4");
    const state = attribute<"vec3">("shellState", "vec3");
    mat.positionNode = Fn(() => place.xyz.add(this.right.mul(positionGeometry.x.mul(place.w))).add(this.up.mul(positionGeometry.y.mul(place.w))))();
    const p = varying(positionGeometry.xy);
    const s = varying(state);
    const map = noise();
    mat.colorNode = Fn(() => {
      const b = length(p).toVar();
      const h = sqrt(max(float(1).sub(b.mul(b)), 0)).toVar();
      const column = h.sub(sqrt(max(float(INNER * INNER).sub(b.mul(b)), 0))).toVar();
      // The near side of the shell, laid flat; the far side shows through turned around.
      const flat = p.div(h.add(1)).toVar();
      const turn = vec2(s.z, s.z.mul(1.7)).toVar();
      const front = texture(map, flat.mul(0.9).add(turn)).r;
      const back = texture(map, flat.yx.mul(0.7).add(turn.yx).add(0.37)).r;
      const fine = texture(map, flat.mul(3.1).sub(turn)).r;
      const threads = smoothstep(0.32, 0.95, front.mul(0.55).add(back.mul(0.35)).add(fine.mul(0.3))).mul(1.6).add(0.12);
      const gas = column.mul(threads).mul(smoothstep(1, 0.93, b)).mul(s.x).toVar();
      const cover = exp(gas.negate()).oneMinus().toVar();
      // At first it glows by itself, from the middle outwards.
      const core = exp(b.mul(b).mul(-5)).mul(s.y);
      const hot = vec3(1, 0.5, 0.2).mul(cover.mul(s.y).mul(3)).add(vec3(1, 0.72, 0.42).mul(core).mul(1.4).mul(smoothstep(1, 0.6, b)));
      return vec4(vec3(0.9, 0.94, 1).mul(this.light).mul(cover).add(hot), cover.mul(0.6));
    })();
    return mat;
  }

  /** A shell from `at` that grows by `speed` m/s for `life` seconds. */
  add(at: THREE.Vector3, v: THREE.Vector3, speed: number, life: number, power: number, seed: number): void {
    if (this.shells.length >= ROOM) this.shells.shift();
    this.shells.push({ at: at.clone(), v: v.clone(), speed, life, power, seed, age: 0 });
  }

  update(here: THREE.Vector3, camera: THREE.Camera, dt: number): void {
    const e = camera.matrixWorld.elements;
    this.right.value.set(e[0], e[1], e[2]);
    this.up.value.set(e[4], e[5], e[6]);
    let n = 0;
    for (const s of this.shells) {
      s.age += dt;
      if (s.age >= s.life) continue;
      s.at.addScaledVector(s.v, dt);
      const t = s.age / s.life;
      const r = s.speed * (0.04 + s.age);
      const [x, y, z] = s.at.clone().sub(here).toArray();
      this.place.setXYZW(n, x, y, z, r);
      // Thinner with the square of the radius, but slower than in truth, or nobody would see it.
      this.state.setXYZ(n, s.power * (0.25 + 1.6 / (1 + 14 * t)) * (1 - t) ** 1.3, Math.exp(-s.age * 5.5) * 2.2, s.seed);
      this.shells[n++] = s;
    }
    this.shells.length = n;
    for (let i = n; i < this.count; i++) this.place.setXYZW(i, 0, 0, 0, 0);
    this.count = n;
    this.mesh.visible = n > 0;
    this.place.needsUpdate = this.state.needsUpdate = true;
  }

  clear(): void {
    this.shells.length = 0;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}
