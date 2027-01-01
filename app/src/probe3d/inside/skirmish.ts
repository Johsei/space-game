// Shots with handguns and holes in hulls as somebody on board sees them (E-064, E-065). Who hits what and when a hull is
// open comes from the core; here are light, sparks, and what lies behind the wall once it is open.
import * as THREE from "three/webgpu";

import type { GunShot } from "@/core/sortie";

import { buildCut, buildEdge, Smoke, Sparks } from "../breach";
import { Glows, Streaks } from "../effects";
import { Kit } from "../kit";
import type { RoomMat } from "./furniture";

const FLASH_S = 0.07;
const TRACE_S = 0.09;
/** A hit in the wall glows on so long, s, and the edge of a fresh hole. */
const EMBER_S = 1.6;
const COOL_S = 7;
/** Radius of the holes of a pod and of a suit, and the height of their middle over the floor, m. */
export const HOLE = { pod: 0.92, suit: 0.52 } as const;
export const MIDDLE = { pod: 1.04, suit: 1.0 } as const;
/** So far a pod pushes its collar into the room, m. */
const COLLAR = 0.3;
/** So many cuts are seen at once. */
const CUTS = 3;
/** Weight on board, m/s²: that of the engines, or there would be no walking. */
const WEIGHT = 6;

/** The flash when a plate gives way, s. */
const FLARE_S = 0.22;
const Z = new THREE.Vector3(0, 0, 1);

const HOT = new THREE.Color("#ffd9a0");
const WARM = new THREE.Color("#ff7a26");
const DULL = new THREE.Color("#c22a0c");
const BLUE = new THREE.Color("#a9d4ff");
const PALE = new THREE.Color("#c8d4e4");
const BLOOD = new THREE.Color("#ff5a4a");

interface Trace {
  from: THREE.Vector3;
  to: THREE.Vector3;
  age: number;
  foe: boolean;
}

interface Mote {
  at: THREE.Vector3;
  v: THREE.Vector3;
  age: number;
  life: number;
  size: number;
  color: THREE.Color;
  power: number;
}

/** A hole that is being made or is there, in the axes of the scene. */
export interface Wound {
  key: string;
  /** On the floor at the wall, and the way out through it. */
  at: THREE.Vector3;
  out: THREE.Vector3;
  pod: boolean;
  /** 0..1; 1: open. */
  burnt: number;
  /** Seconds since it is open. */
  open?: number;
}

export class Skirmish {
  readonly group = new THREE.Group();
  private readonly glows = new Glows(260);
  private readonly streaks = new Streaks(240);
  private readonly traces: Trace[] = [];
  private readonly motes: Mote[] = [];
  private readonly cuts = Array.from({ length: CUTS }, buildCut);
  private readonly sparks = new Sparks();
  private readonly smoke = new Smoke();
  private time = 0;

  constructor() {
    this.group.add(this.glows.mesh, this.streaks.mesh, this.sparks.mesh, this.smoke.mesh, ...this.cuts);
    // The edge of a hole comes with the hole. One is drawn once with the room, so that its shader is there by then.
    const edge = buildEdge(1);
    edge.onAfterRender = () => void (edge.visible = false);
    this.group.add(edge);
    for (const c of [...this.cuts, edge]) c.scale.setScalar(1e-5);
  }

  /** One shot: `from` is the muzzle, `to` where it ends, both in the axes of the scene. */
  shot(s: GunShot, from: THREE.Vector3, to: THREE.Vector3): void {
    this.traces.push({ from, to, age: 0, foe: !s.mine });
    const back = from.clone().sub(to).normalize();
    for (let i = 0; i < (s.hit ? 5 : 9); i++) {
      this.mote(to, back.clone().multiplyScalar(1.2 + 2.4 * Math.random()).add(scatter(1.6)), 0.12 + 0.28 * Math.random(), s.hit ? 0.045 : 0.022, s.hit ? BLOOD : HOT, s.hit ? 0.5 : 3);
    }
    if (!s.hit) this.mote(to.clone().addScaledVector(back, 0.01), new THREE.Vector3(), EMBER_S, 0.07, WARM, 2.2);
  }

  private mote(at: THREE.Vector3, v: THREE.Vector3, life: number, size: number, color: THREE.Color, power: number): void {
    if (this.motes.length > 200) this.motes.shift();
    this.motes.push({ at: at.clone(), v, age: 0, life, size, color, power });
  }

  update(dt: number, camera: THREE.Camera, wounds: readonly Wound[]): void {
    this.time += dt;
    this.glows.begin();
    this.streaks.begin();
    for (const t of this.traces) {
      const way = t.to.clone().sub(t.from);
      if (t.age < FLASH_S) this.glows.dot(t.from, 0.24, HOT, 5 * (1 - t.age / FLASH_S), camera);
      // A streak that runs along the way: the eye catches where it came from.
      const head = Math.min(1, (t.age + 0.03) / TRACE_S);
      const tail = Math.max(0, t.age / TRACE_S - 0.25);
      if (head > tail) this.streaks.line(t.from.clone().addScaledVector(way, tail), way.clone().multiplyScalar(head - tail), 0.014, t.foe ? WARM : BLUE, 2.6 * (1 - t.age / TRACE_S));
      t.age += dt;
    }
    drop(this.traces, (t) => t.age > TRACE_S);
    const near = wounds.filter((w) => (w.open ?? 0) < COOL_S).sort((a, b) => a.at.distanceTo(camera.position) - b.at.distanceTo(camera.position));
    this.cuts.forEach((c, i) => {
      if (near[i]) this.burn(near[i], c, dt, camera);
      else c.scale.setScalar(1e-5);
    });
    this.sparks.update(dt, { y: near[0]?.at.y ?? 0, g: WEIGHT });
    this.smoke.update(dt, camera);
    for (const m of this.motes) {
      const left = 1 - m.age / m.life;
      this.glows.dot(m.at, m.size * (0.5 + 0.5 * left), m.color, m.power * left * left, camera);
      m.at.addScaledVector(m.v, dt);
      m.v.multiplyScalar(Math.exp(-dt * 2.5));
      m.age += dt;
    }
    drop(this.motes, (m) => m.age > m.life);
    this.glows.end();
    this.streaks.end();
  }

  /** The cut runs around the wall, white where it is now, dark where it was; then the plate is pushed in. */
  private burn(w: Wound, cut: THREE.Mesh, dt: number, camera: THREE.Camera): void {
    const kind = w.pod ? "pod" : "suit";
    const r = HOLE[kind];
    const into = w.out.clone().negate();
    const middle = w.at.clone().addScaledVector(into, 0.012);
    middle.y += MIDDLE[kind];
    const along = new THREE.Vector3(into.z, 0, -into.x);
    const on = (a: number, far: number = r) => middle.clone().addScaledVector(along, far * Math.sin(a)).add(new THREE.Vector3(0, far * Math.cos(a), 0));
    cut.position.copy(middle);
    cut.quaternion.setFromUnitVectors(Z, into);
    cut.scale.setScalar(r);
    const { open } = w;
    (cut.userData.cut as THREE.Vector4).set(open === undefined ? w.burnt : 1.1, 0, open === undefined ? 0 : Math.min(1, open / COOL_S), open === undefined ? THREE.MathUtils.smoothstep(w.burnt, 0.72, 1) : 0);
    if (open !== undefined) {
      if (open <= dt * 1.5) this.breakIn(middle, into, on, r);
      if (open < FLARE_S) this.glows.dot(middle.clone().addScaledVector(into, 0.25), 4.2 * r, HOT, 7 * (1 - open / FLARE_S), camera);
      // For a while drops fall from the upper edge.
      if (open < 3 && Math.random() < dt * 14 * (1 - open / 3)) this.sparks.throw(on(1.6 * (Math.random() - 0.5)), into.clone().multiplyScalar(0.3), 0.4, 0.9);
      return;
    }
    if (w.burnt <= 0) return;
    const angle = 2 * Math.PI * w.burnt;
    const head = on(angle);
    const beat = 0.8 + 0.2 * Math.sin(this.time * 63) * Math.sin(this.time * 41);
    this.glows.dot(head.clone().addScaledVector(into, 0.03), 0.2 * beat, HOT, 7, camera);
    this.glows.dot(head.clone().addScaledVector(into, 0.05), 0.75 * beat, WARM, 1.1, camera);
    // The torch blows the metal through the wall, along its way and into the room.
    const way = on(angle + 0.05).sub(head).normalize();
    for (let n = dt * 150 + Math.random(); n >= 1; n--) this.sparks.throw(head, into.clone().multiplyScalar(1.4 + 2.6 * Math.random()).addScaledVector(way, -1.6 * Math.random()), 1.3, 0.75);
    if (Math.random() < dt * 5) this.smoke.puff(head.clone().addScaledVector(into, 0.08), into.clone().multiplyScalar(0.35).add(new THREE.Vector3(0, 0.35, 0)), 0.35, 1.6);
  }

  /** Air that goes out through a hole, and takes along what is light: `into` leads into the room. */
  draw(at: THREE.Vector3, into: THREE.Vector3, r: number, dt: number): void {
    for (let n = dt * (20 + 50 * r) + Math.random(); n >= 1; n--) {
      const from = at.clone().addScaledVector(into, 0.5 + 1.4 * Math.random()).add(scatter(0.5 + r));
      const life = 0.25 + 0.2 * Math.random();
      this.mote(from, at.clone().sub(from).multiplyScalar(1.35 / life), life, 0.016, PALE, 0.7);
    }
    if (Math.random() < dt * 9) this.smoke.puff(at.clone().addScaledVector(into, 0.9), into.clone().multiplyScalar(-3.2).add(scatter(0.2)), 0.25 + 0.5 * r, 0.6);
  }

  private breakIn(middle: THREE.Vector3, into: THREE.Vector3, on: (a: number, far?: number) => THREE.Vector3, r: number): void {
    for (let i = 0; i < 120; i++) {
      const at = on(2 * Math.PI * Math.random(), r * (0.94 + 0.06 * Math.random()));
      this.sparks.throw(at, into.clone().multiplyScalar(1.5 + 5 * Math.random()).addScaledVector(at.clone().sub(middle), 1.8), 2.2, 1.1, 0.009);
    }
    for (let i = 0; i < 14; i++) {
      const at = on(2 * Math.PI * Math.random(), r * 0.9 * Math.random());
      this.smoke.puff(at, into.clone().multiplyScalar(0.8 + 2.6 * Math.random()).addScaledVector(at.clone().sub(middle), 1.4), 0.9 * r + 0.4 * Math.random(), 1.5 + 1.3 * Math.random());
    }
  }

  dispose(): void {
    this.glows.dispose();
    this.streaks.dispose();
    this.sparks.dispose();
    this.smoke.dispose();
  }
}

function scatter(v: number): THREE.Vector3 {
  return new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(2 * v);
}

function drop<T>(list: T[], out: (x: T) => boolean): void {
  let n = 0;
  for (const x of list) if (!out(x)) list[n++] = x;
  list.length = n;
}

/** Further out than this nobody looks into a hull, however thick it is, m. */
export const DEEPEST = 3;

/** The torn wall and the layers of the hull around a hole of radius `r` that goes `deep` through it, its middle at height `y`;
 *  the wall is the plane z = 0, the room at z > 0. */
function layers(k: Kit<RoomMat>, r: number, y: number, deep: number): (mat: RoomMat, line: readonly (readonly [number, number])[]) => void {
  // Outlines from the room outwards: their faces look at the axis.
  const layer = (mat: RoomMat, line: readonly (readonly [number, number])[]) => k.lathe(mat, line.map(([far, z]) => [far, z] as [number, number]), [0, y, 0], [Math.PI / 2, 0, 0], 56);
  layer("panel", [[r, 0.004], [r, -0.05]]);
  layer("black", [[r, -0.05], [r + 0.1, -0.06], [r + 0.1, -0.16], [r + 0.01, -0.17]]);
  layer("pale", [[r + 0.01, -0.17], [r + 0.03, -0.24], [r + 0.005, -0.31], [r + 0.02, -0.36]]);
  const n = Math.max(1, Math.round((deep - 0.6) / 0.62));
  const long = (deep - 0.6) / n;
  for (let i = 0; i < n; i++) {
    const z = -0.36 - i * long;
    layer("steel", [[r + 0.02, z], [r, z - 0.01], [r, z - 0.07], [r + 0.02, z - 0.08]]);
    layer("black", [[r + 0.02, z - 0.08], [r + 0.16, z - 0.1], [r + 0.16, z - long + 0.02], [r + 0.02, z - long]]);
    // Pipes and cables the cut has gone through
    for (let j = 0; j < 7; j++) {
      const a = 2.4 * j + 1.7 * i + 0.4;
      const [c, d] = [Math.sin(a), Math.cos(a)];
      const w = 0.012 + 0.011 * ((j * 5 + i) % 3);
      k.rod(j % 3 === 0 ? "orange" : "steel", [(r + 0.15) * c, y + (r + 0.15) * d, z - long * 0.35 - 0.05 * (j % 3)], [(r - 0.035) * c, y + (r - 0.035) * d, z - long * 0.4 - 0.05 * (j % 3)], w, 8);
    }
  }
  return layer;
}

/** What there is in and behind a hole `deep` through a hull, for a room of these materials: the torn wall, the layers of
 *  the hull, and at the end the pod with its lights, or the foam with which somebody in a suit has closed the hole behind
 *  them. The wall is the plane z = 0, the room at z > 0, y = 0 the floor. The parts called "edge" glow, "plate" is what
 *  has been cut out. */
export function buildHole(pod: boolean, deep: number, mats: Record<RoomMat, THREE.Material>): THREE.Group {
  const k = new Kit<RoomMat>();
  const r = pod ? HOLE.pod : HOLE.suit;
  const y = pod ? MIDDLE.pod : MIDDLE.suit;
  const lie = Math.PI / 2;
  const layer = layers(k, r, y, deep);
  const skin = -deep;
  layer("steel", [[r + 0.02, skin + 0.24], [r, skin + 0.23], [r, skin]]);
  if (pod) {
    // Its collar, pushed in as far as the wall, holds the edges back; behind it the cabin
    layer("steel", [[r - 0.005, skin + 0.12], [r - 0.03, skin + 0.1], [r - 0.03, skin - 0.42], [r + 0.02, skin - 0.45]]);
    layer("orange", [[r - 0.034, skin + 0.02], [r - 0.034, skin - 0.03]]);
    layer("panel", [[r + 0.02, skin - 0.45], [r + 0.14, skin - 0.6], [r + 0.14, skin - 2.5], [0.5, skin - 2.75], [0, skin - 2.78]]);
    for (const z of [-0.9, -1.5, -2.1]) layer("strip", [[r + 0.13, skin + z], [r + 0.13, skin + z - 0.045]]);
    k.torus("steel", r + 0.08, 0.03, [0, y, skin - 1.2], [0, 0, 0], 8, 48);
    for (const s of [1, -1]) {
      for (const z of [-1.0, -1.75]) {
        k.box("black", 0.16, 0.5, 0.42, [s * (r - 0.02), y - 0.02, skin + z], [0, 0, 0], 0.03);
        k.box("orange", 0.03, 0.44, 0.05, [s * (r - 0.115), y, skin + z + 0.1]);
        k.box("orange", 0.03, 0.44, 0.05, [s * (r - 0.115), y, skin + z - 0.1]);
      }
      k.rod("steel", [s * 0.4, y + r - 0.02, skin - 0.7], [s * 0.4, y + r - 0.02, skin - 2.2], 0.018, 8);
    }
  } else layer("pale", [[r, skin + 0.18], [r * 0.8, skin + 0.06], [r * 0.45, skin + 0.12], [r * 0.2, skin + 0.04], [0, skin + 0.08]]);
  // Tongues of the wall, bent into the room
  const tongues = pod ? 30 : 20;
  for (let i = 0; i < tongues; i++) {
    const a = (2 * Math.PI * (i + 0.35 * Math.sin(7 * i))) / tongues;
    const reach = (0.045 + 0.035 * Math.sin(5 * i + 1)) * (pod ? 1 : 0.8);
    const lean = 0.35 + 0.35 * Math.sin(4 * i);
    const far = r + 0.008 + reach * 0.5 * Math.sin(lean);
    k.box(i % 4 ? "panel" : "steel", 0.1 + 0.05 * Math.sin(3 * i), 0.008, reach, [far * Math.sin(a), y + far * Math.cos(a), reach * 0.5 * Math.cos(lean)], [-lean * Math.cos(a), lean * Math.sin(a), -a]);
  }
  const all = k.build(mats, false);
  const edge = buildEdge(r + 0.004, 0.014);
  edge.position.set(0, y, 0.004);
  edge.name = "edge";
  const p = new Kit<RoomMat>();
  p.tube("panel", r - 0.03, r - 0.03, 0.035, [0, 0, 0], [lie, 0, 0], 40);
  p.tube("steel", r - 0.05, r - 0.05, 0.04, [0, 0, -0.006], [lie, 0, 0], 40);
  const plate = p.build(mats);
  const rim = buildEdge(r - 0.03, 0.02);
  rim.name = "edge";
  plate.add(rim);
  plate.name = "plate";
  all.add(edge, plate);
  return all;
}

/** Radius of the holes that one still sees, and of those that leave something of a wall, m. */
export const GASH = { least: 0.06, most: 0.95 };

/** A tongue of sheet metal at the edge of a hole of radius `r` at the angle `a`, `half` of it wide to both sides: `reach`
 *  long, curling outwards by `curl`, its tip off to one side. Both faces, as the materials show only one. */
function tongue(r: number, a: number, half: number, reach: number, curl: number, off: number): THREE.BufferGeometry {
  const STEPS = 4;
  const at: number[] = [];
  let [far, z] = [r, -0.01];
  for (let i = 0; i <= STEPS; i++) {
    const t = i / STEPS;
    const bend = curl * (0.3 + t);
    if (i) [far, z] = [far + (reach / STEPS) * Math.sin(bend), z + (reach / STEPS) * Math.cos(bend)];
    const wide = half * (1 - t) ** 0.8;
    for (const side of [-1, 1]) {
      const b = a + side * wide + off * half * t;
      // Torn, not cut
      const tear = 0.1 * reach * Math.sin(41 * b + 9 * i);
      at.push((far + tear) * Math.sin(b), (far + tear) * Math.cos(b), z);
    }
  }
  const index: number[] = [];
  for (let i = 0; i < STEPS; i++) index.push(2 * i, 2 * i + 1, 2 * i + 2, 2 * i + 1, 2 * i + 3, 2 * i + 2);
  const count = at.length / 3;
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([...at, ...at], 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute([...at, ...at].filter((_, i) => i % 3 < 2).map((x) => 0.15 * x), 2));
  g.setIndex([...index, ...index.map((_, i) => index[i - (i % 3) + [0, 2, 1][i % 3]] + count)]);
  g.computeVertexNormals();
  return g;
}

/** Where a shot has come in (AP-91): the same layers, but torn. The wall is the plane z = 0 and the
 *  hole is around z; `seed` makes each another one. Without `sky` there is no way out behind it, only the dark between the decks. */
export function buildGash(r: number, deep: number, sky: boolean, seed: number, mats: Record<RoomMat, THREE.Material>): THREE.Group {
  const k = new Kit<RoomMat>();
  const some = (n: number) => Math.abs(Math.sin(n * 12.9898 + seed * 78.233) * 43758.5453) % 1;
  const layer = layers(k, r, 0, deep);
  layer("black", [[r + 0.02, 0.24 - deep], [r, 0.2 - deep], [r, -deep], ...(sky ? [] : [[0.001, -deep] as const])]);
  // The wall is torn into tongues, pushed into the room and curled back: long and short ones in two rows
  const n = Math.max(9, Math.round(21 * r));
  for (let i = 0; i < 2 * n; i++) {
    // Most are stumps, a few are long.
    const long = some(i) ** 2.2;
    const reach = Math.min(0.42, r * (i % 2 ? 0.14 + 0.5 * long : 0.18 + 0.85 * long));
    k.add(i % 4 ? "panel" : "steel", tongue(r - (i % 2 ? 0.02 : 0), (Math.PI * (i + 1.3 * some(i + 40))) / n, (Math.PI / n) * (0.5 + 1.1 * some(i + 120)), reach, 0.1 + 1.5 * some(i + 80), 1.8 * (some(i + 160) - 0.5)));
  }
  // What hung behind the wall: cables torn off
  for (let i = 0; i < Math.round(6 * r); i++) {
    const a = 2 * Math.PI * some(i + 200);
    const [c, d] = [Math.sin(a), Math.cos(a)];
    const hang = r * (0.25 + 0.5 * some(i + 220));
    k.pipe(i % 2 ? "orange" : "black", [[(r + 0.1) * c, (r + 0.1) * d, -0.12], [(r - 0.3 * hang) * c, (r - 0.3 * hang) * d, -0.06], [(r - hang) * c + 0.05 * some(i), (r - hang) * d - 0.4 * hang, 0.05 + 0.2 * some(i + 240)]], 0.011, 8);
  }
  const all = k.build(mats, false);
  const edge = buildEdge(r + 0.004, 0.011);
  edge.position.z = 0.004;
  edge.name = "edge";
  const soot = buildCut();
  soot.position.z = 0.012;
  soot.scale.setScalar(r);
  soot.name = "soot";
  all.add(edge, soot);
  return all;
}

/** Where the plate is `t` seconds after it was pushed in, falling as far as the floor and staying there. */
export function layPlate(plate: THREE.Object3D, pod: boolean, t: number): void {
  const y = pod ? MIDDLE.pod : MIDDLE.suit;
  const falls = Math.sqrt((2 * (y - 0.05)) / WEIGHT);
  const k = Math.min(1, t / falls);
  const after = Math.max(0, t - falls);
  // Its lower edge hits the floor first and it tips over; one small jump, then it lies.
  const hop = after < 0.3 ? 0.05 * Math.sin((Math.PI * after) / 0.3) : 0;
  plate.position.set(0.12 * k, y - (y - 0.03) * k * k + hop, 0.03 + (pod ? 1.75 : 1.35) * (1 - (1 - k) ** 1.6) + 0.1 * Math.min(1, after / 0.4));
  plate.rotation.set((Math.PI / 2) * k ** 1.5 + (after < 0.3 ? 0.06 * Math.sin((Math.PI * after) / 0.3) : 0), 0, 0.5 * k);
}
