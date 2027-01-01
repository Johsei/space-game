// How a hull is cut open (E-065), for everybody who looks at it, from outside, from the pod or from the room behind it:
// the cut that runs round and cools, sparks, smoke, and the real hole in the wall. When it is through comes from the core.
import { atan, cos, exp, Fn, float, fract, instanceColor, length, mix, mx_noise_float, positionLocal, sin, smoothstep, step, uniform, uv, vec2, vec3, vec4 } from "three/tsl";
import * as THREE from "three/webgpu";

import { Streaks } from "./effects";
import { KEEP_NORMALS } from "./normals";

/** What a cut shows: how far it has got (0..1, more than 1: open), whether the hull around it is to be seen, how cold it
 *  is again (0..1), and how far the plate glows as a whole. */
export type CutState = THREE.Vector4;

const stateOf = () => uniform(new THREE.Vector4(0, 0, 1, 0)).onObjectUpdate(({ object }) => (object?.userData.cut as CutState | undefined) ?? NONE);
const NONE = new THREE.Vector4(0, 0, 1, 0);

/** Glowing metal: black, dark red, orange, nearly white. */
const ember = Fn(([heat]: [THREE.Node<"float">]) => {
  const red = mix(vec3(0.02, 0.018, 0.017), vec3(0.62, 0.05, 0.012), smoothstep(0, 0.35, heat));
  const orange = mix(red, vec3(2.6, 0.62, 0.07), smoothstep(0.3, 0.7, heat));
  return mix(orange, vec3(7, 4.4, 2.2), smoothstep(0.7, 1, heat));
});

/** The way of the cutter as a disc in the plane z = 0, seen from z > 0, for a hole of radius 1. Laid over the wall it is
 *  see-through where nothing has happened. */
function cutMaterial(): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, mrtNode: KEEP_NORMALS });
  const look = Fn(() => {
    const now = stateOf();
    const p = positionLocal.xy;
    const r = length(p);
    const turn = fract(atan(p.x, p.y).div(2 * Math.PI).add(1));
    const rough = mx_noise_float(vec3(p.mul(9), 3));
    const behind = now.x.sub(turn);
    const cut = smoothstep(-0.002, 0.004, behind);
    // The metal the torch has left cools; shortly before it is through all of the seam glows again.
    const fresh = exp(behind.max(0).mul(-3.2)).mul(0.62).add(exp(behind.max(0).mul(-45)).mul(0.5));
    const heat = fresh.max(smoothstep(0.86, 1, now.x).mul(0.85)).mul(cut).mul(now.z.oneMinus());
    const off = r.sub(1).add(rough.mul(0.012)).abs();
    const groove = smoothstep(0.034, 0.018, off).mul(cut);
    const near = exp(off.mul(-26)).mul(heat).mul(smoothstep(0, 0.03, behind));
    // Where the torch is right now it lights up everything around it.
    const angle = now.x.mul(2 * Math.PI);
    const torch = exp(length(p.sub(vec2(sin(angle), cos(angle)))).mul(-3.2)).mul(step(0.001, now.x)).mul(smoothstep(1.02, 0.99, now.x));
    const scorch = exp(off.mul(off).mul(-55)).mul(smoothstep(0, 0.05, behind)).mul(rough.mul(0.5).add(0.75));
    // The plate itself bulges and glows from its rim at last.
    const plate = smoothstep(1, 0.55, r).oneMinus().mul(smoothstep(1, 0.98, r)).mul(now.w);
    const hot = near.mul(0.75).max(plate.mul(0.55)).max(groove.mul(heat));
    // The hull right before the pod, in the light of its lamps: seams, screws, dirt
    const seam = smoothstep(0.012, 0.004, p.x.sub(0.42).abs()).max(smoothstep(0.012, 0.004, p.y.add(0.36).abs())).max(smoothstep(0.012, 0.004, p.x.add(0.68).abs().max(p.y.add(0.36).negate().max(0).mul(9))));
    const grid = fract(vec2(p.x.sub(0.42).mul(7.5), p.y.add(0.36).mul(7.5))).sub(0.5);
    const row = smoothstep(0.1, 0.08, p.x.sub(0.5).abs()).max(smoothstep(0.1, 0.08, p.y.add(0.44).abs()));
    const screws = smoothstep(0.17, 0.12, length(grid)).mul(row);
    const dirt = mx_noise_float(vec3(p.mul(2.3), 7)).mul(0.35).add(mx_noise_float(vec3(p.x.mul(18), p.y.mul(2.2), 1)).mul(0.22)).add(1);
    const lamps = exp(length(p.sub(vec2(-0.5, 0.6))).mul(-1.5)).add(exp(length(p.sub(vec2(0.6, -0.5))).mul(-1.7)).mul(0.75));
    const steel = vec3(0.4, 0.43, 0.47).mul(dirt).mul(seam.mul(0.8).oneMinus()).mul(screws.mul(0.45).oneMinus()).mul(lamps.mul(0.9).add(0.05));
    const lit = steel.add(vec3(1.4, 0.36, 0.06).mul(exp(off.mul(-6)).mul(heat).mul(0.35))).add(steel.mul(vec3(9, 4.2, 1.5)).mul(torch));
    const skin = now.y.mul(smoothstep(1.5, 1.12, r));
    const burnt = mix(lit, vec3(0.012, 0.011, 0.012), scorch.mul(0.88).max(groove));
    const shown = skin.max(scorch.mul(0.8)).max(groove).max(near).max(plate.mul(0.9));
    // Where there is a hole now only its surroundings are left.
    const edge = smoothstep(1, 1.02, now.x).mul(smoothstep(1, 0.985, r)).oneMinus();
    return vec4(mix(burnt, ember(hot.clamp(0, 1)), smoothstep(0.05, 0.4, hot)), shown.clamp(0, 1).mul(edge));
  })();
  m.colorNode = look.xyz;
  m.opacityNode = look.w;
  return m;
}

/** Solid metal that glows and cools: the edge of a hole and of the plate out of it. */
function emberMaterial(): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide, mrtNode: KEEP_NORMALS });
  m.colorNode = Fn(() => {
    const now = stateOf();
    const rough = mx_noise_float(positionLocal.mul(13)).mul(0.25);
    return ember(now.z.oneMinus().mul(rough.add(0.95)).clamp(0, 1));
  })();
  return m;
}

/** One each for all there is, so that nothing has to be made ready twice. */
let shared: { disc: THREE.CircleGeometry; cut: THREE.Material; ember: THREE.Material } | undefined;
const parts = () => (shared ??= { disc: new THREE.CircleGeometry(1.5, 72), cut: cutMaterial(), ember: emberMaterial() });

/** The cut of a hole of radius `r`, m; its state is `userData.cut`. */
export function buildCut(): THREE.Mesh {
  const mesh = new THREE.Mesh(parts().disc, parts().cut);
  mesh.renderOrder = 4;
  mesh.userData.cut = new THREE.Vector4(0, 0, 1, 0);
  return mesh;
}

/** The glowing edge; state as above. */
export function buildEdge(r: number, thick = 0.022): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.TorusGeometry(r, thick, 8, 64), parts().ember);
  mesh.userData.cut = new THREE.Vector4(1, 0, 1, 0);
  return mesh;
}

interface Spark {
  at: THREE.Vector3;
  v: THREE.Vector3;
  age: number;
  life: number;
  wide: number;
}

const [WHITE, YELLOW, RED] = ["#fff0cf", "#ffb04a", "#ff4a12"].map((c) => new THREE.Color(c));
const MOST_SPARKS = 420;

/** Drops of molten metal: they fly, fall where there is weight, jump off the floor, and go out. */
export class Sparks {
  private readonly lines = new Streaks(MOST_SPARKS);
  readonly mesh = this.lines.mesh;
  private readonly all: Spark[] = [];
  private readonly c = new THREE.Color();
  private readonly way = new THREE.Vector3();

  /** `spread` around `v`, m/s. */
  throw(at: THREE.Vector3, v: THREE.Vector3, spread: number, life: number, wide = 0.007): void {
    if (this.all.length >= MOST_SPARKS) return;
    const s = new THREE.Vector3().randomDirection().multiplyScalar(spread * Math.random()).add(v);
    this.all.push({ at: at.clone(), v: s, age: 0, life: life * (0.4 + 0.9 * Math.random()), wide: wide * (0.6 + 0.8 * Math.random()) });
  }

  /** `floor`: height at which they jump, and weight in m/s²; without one they fly straight on. */
  update(dt: number, floor?: { y: number; g: number }): void {
    this.lines.begin();
    let n = 0;
    for (const s of this.all) {
      s.age += dt;
      if (s.age > s.life) continue;
      this.all[n++] = s;
      if (floor) {
        s.v.y -= floor.g * dt;
        if (s.at.y < floor.y + 0.01 && s.v.y < 0) {
          s.v.y *= -0.32;
          s.v.x *= 0.6;
          s.v.z *= 0.6;
        }
        s.v.multiplyScalar(Math.exp(-0.7 * dt));
      }
      s.at.addScaledVector(s.v, dt);
      const old = s.age / s.life;
      this.c.copy(WHITE).lerp(YELLOW, Math.min(1, old * 3)).lerp(RED, Math.max(0, old * 1.6 - 0.6));
      // As long as what the eye sees in 1/45 s, never a dot
      this.way.copy(s.v).multiplyScalar(-1 / 45);
      if (this.way.lengthSq() < 4e-4) this.way.set(0, 0.02, 0);
      this.lines.line(s.at, this.way, s.wide, this.c, 5.5 * (1 - old * old));
    }
    this.all.length = n;
    this.lines.end();
  }

  dispose(): void {
    this.lines.dispose();
  }
}

const MOST_PUFFS = 26;

/** Smoke that comes with it: soft grey discs that grow and thin out. */
export class Smoke {
  readonly mesh: THREE.InstancedMesh;
  private readonly all: { at: THREE.Vector3; v: THREE.Vector3; age: number; life: number; size: number }[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly s = new THREE.Vector3();
  private readonly c = new THREE.Color();

  constructor() {
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, mrtNode: KEEP_NORMALS });
    // The colour of each also says how thick it is.
    mat.colorNode = vec3(1);
    mat.opacityNode = Fn(() => {
      const p = uv().sub(0.5).mul(2);
      const r = length(p);
      const curl = mx_noise_float(vec3(p.mul(1.7), instanceColor.r.mul(9))).mul(0.5).add(0.75);
      return smoothstep(1, 0.1, r).mul(curl).mul(instanceColor.r.sub(0.22).mul(2.6).clamp(0, 1)).mul(float(0.42));
    })();
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, MOST_PUFFS);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    for (let i = 0; i < MOST_PUFFS; i++) {
      this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
      this.mesh.setColorAt(i, this.c.setScalar(0.22));
    }
  }

  puff(at: THREE.Vector3, v: THREE.Vector3, size: number, life: number): void {
    if (this.all.length >= MOST_PUFFS) this.all.shift();
    this.all.push({ at: at.clone(), v, age: 0, life, size });
  }

  update(dt: number, camera: THREE.Camera): void {
    let n = 0;
    for (const p of this.all) {
      p.age += dt;
      if (p.age > p.life) continue;
      this.all[n++] = p;
      p.v.multiplyScalar(Math.exp(-2.2 * dt));
      p.at.addScaledVector(p.v, dt);
    }
    this.all.length = n;
    for (let i = 0; i < MOST_PUFFS; i++) {
      const p = this.all[i];
      if (!p) {
        this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
        continue;
      }
      const old = p.age / p.life;
      this.mesh.setMatrixAt(i, this.m.compose(p.at, camera.quaternion, this.s.setScalar(p.size * (0.5 + 1.6 * Math.sqrt(old)))));
      // Right before the eyes it would be a white wall.
      const near = THREE.MathUtils.smoothstep(p.at.distanceTo(camera.position), 0.3, 1.8);
      const thick = Math.min(1, old * 12) * (1 - old) ** 1.6 * near;
      this.mesh.setColorAt(i, this.c.setScalar(0.22 + 0.4 * thick));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.mesh.dispose();
  }
}

/** Corners of the hole that is punched. */
const CORNERS = 28;

/** A copy of `g` with a round hole of radius `r` through everything between `low` and `high` along z, in the axes that
 *  `into` leads to; nothing if there is nothing in the way. */
export function punch(g: THREE.BufferGeometry, into: THREE.Matrix4, r: number, low: number, high: number): THREE.BufferGeometry | undefined {
  const names = Object.keys(g.attributes);
  const { index } = g;
  if (!index || names.some((n) => !["position", "normal", "uv"].includes(n))) return undefined;
  const attributes = names.map((n) => g.getAttribute(n) as THREE.BufferAttribute);
  const position = g.getAttribute("position");
  const flat = new Float32Array(position.count * 3);
  const p = new THREE.Vector3();
  // On which sides of the hole a corner lies: a triangle with all three on one side is clear of it.
  const sides = new Uint8Array(position.count);
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i).applyMatrix4(into).toArray(flat, 3 * i);
    sides[i] = (p.x < -r ? 1 : 0) | (p.x > r ? 2 : 0) | (p.y < -r ? 4 : 0) | (p.y > r ? 8 : 0) | (p.z < low ? 16 : 0) | (p.z > high ? 32 : 0);
  }
  const ids = index.array;
  const clear = (t: number) => (sides[ids[t]] & sides[ids[t + 1]] & sides[ids[t + 2]]) !== 0;
  let first = 0;
  while (first < ids.length && clear(first)) first += 3;
  if (first >= ids.length) return undefined;

  /** A corner: its place in the axes of the hole, and all its attributes one after the other. */
  interface Corner { x: number; y: number; data: number[]; old?: number }
  const corner = (i: number): Corner => ({
    x: flat[3 * i], y: flat[3 * i + 1], old: i,
    data: attributes.flatMap((a) => Array.from({ length: a.itemSize }, (_, k) => a.getComponent(i, k))),
  });
  const between = (a: Corner, b: Corner, t: number): Corner => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, data: a.data.map((v, k) => v + (b.data[k] - v) * t) });
  const kept: number[] = [];
  const more: number[][] = [];
  const add = (poly: Corner[]) => {
    const at = poly.map((c) => c.old ?? (c.old = position.count + more.push(c.data) - 1));
    for (let i = 2; i < at.length; i++) kept.push(at[0], at[i - 1], at[i]);
  };
  let hit = false;
  for (let t = 0; t < ids.length; t += 3) {
    const a = ids[t], b = ids[t + 1], c = ids[t + 2];
    if (t < first || clear(t)) {
      kept.push(a, b, c);
      continue;
    }
    // What lies beyond one side of the hole stays; the rest goes on to the next side.
    let rest = [corner(a), corner(b), corner(c)];
    const stay: Corner[][] = [];
    for (let k = 0; k < CORNERS && rest.length > 2; k++) {
      const angle = (2 * Math.PI * k) / CORNERS;
      const far = (q: Corner) => q.x * Math.cos(angle) + q.y * Math.sin(angle) - r;
      const [out, within]: Corner[][] = [[], []];
      rest.forEach((q, i) => {
        const next = rest[(i + 1) % rest.length];
        const [d, e] = [far(q), far(next)];
        (d > 0 ? out : within).push(q);
        if (d > 0 !== e > 0) {
          const m = between(q, next, d / (d - e));
          out.push(m);
          within.push(m);
        }
      });
      if (out.length > 2) stay.push(out);
      rest = within;
    }
    if (rest.length > 2) {
      hit = true;
      stay.forEach(add);
    } else kept.push(a, b, c);
  }
  if (!hit) return undefined;
  const cut = new THREE.BufferGeometry();
  let at = 0;
  names.forEach((n, i) => {
    const a = attributes[i];
    const all = new Float32Array((position.count + more.length) * a.itemSize);
    if (a instanceof THREE.InterleavedBufferAttribute || a.normalized) for (let j = 0; j < position.count; j++) for (let k = 0; k < a.itemSize; k++) all[j * a.itemSize + k] = a.getComponent(j, k);
    else all.set(a.array);
    more.forEach((data, j) => all.set(data.slice(at, at + a.itemSize), (position.count + j) * a.itemSize));
    cut.setAttribute(n, new THREE.BufferAttribute(all, a.itemSize));
    at += a.itemSize;
  });
  cut.setIndex(kept);
  return cut;
}
