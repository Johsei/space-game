// Shots with handguns and holes in hulls as somebody on board sees them (E-064). Who hits what and when a hull is open
// comes from the core; here are only light, sparks and the collar that stays in the wall.
import * as THREE from "three/webgpu";

import type { GunShot } from "@/core/sortie";

import { Glows, Streaks } from "../effects";
import { Kit } from "../kit";
import type { RoomMat } from "./furniture";

const FLASH_S = 0.07;
const TRACE_S = 0.09;
/** A hit in the wall glows on so long, s, and the edge of a fresh hole. */
const EMBER_S = 1.6;
const COOL_S = 9;
/** Radius of the holes of a pod and of a suit, and the height of their middle over the floor, m. */
export const HOLE = { pod: 0.92, suit: 0.52 } as const;
const MIDDLE = { pod: 1.04, suit: 1.0 } as const;
/** So far a pod pushes its collar into the room, m. */
const COLLAR = 0.3;
const SEGMENTS = 56;

const HOT = new THREE.Color("#ffd9a0");
const WARM = new THREE.Color("#ff7a26");
const DULL = new THREE.Color("#c22a0c");
const BLUE = new THREE.Color("#a9d4ff");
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
}

export class Skirmish {
  readonly group = new THREE.Group();
  private readonly glows = new Glows(260);
  private readonly streaks = new Streaks(240);
  private readonly traces: Trace[] = [];
  private readonly motes: Mote[] = [];
  /** When a hole was finished, s of the own clock. */
  private readonly opened = new Map<string, number>();
  private time = 0;

  constructor() {
    this.group.add(this.glows.mesh, this.streaks.mesh);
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
    for (const w of wounds) this.burn(w, dt, camera);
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

  /** The cut runs around the wall, white where it is now, red where it was. */
  private burn(w: Wound, dt: number, camera: THREE.Camera): void {
    const kind = w.pod ? "pod" : "suit";
    const r = HOLE[kind] + 0.02;
    const middle = w.at.clone().addScaledVector(w.out, -0.03);
    middle.y += MIDDLE[kind];
    const along = new THREE.Vector3(-w.out.z, 0, w.out.x);
    const on = (a: number) => middle.clone().addScaledVector(along, r * Math.sin(a)).add(new THREE.Vector3(0, r * Math.cos(a), 0));
    const open = w.burnt >= 1;
    if (open && !this.opened.has(w.key)) {
      // Somebody who comes later finds it cold.
      this.opened.set(w.key, this.opened.size > 40 ? -COOL_S : this.time);
      for (let i = 0; i < 46; i++) this.mote(on(2 * Math.PI * Math.random()), w.out.clone().multiplyScalar(-1 - 4 * Math.random()).add(scatter(2.4)), 0.3 + 0.8 * Math.random(), 0.05, WARM, 3);
    }
    const cooled = open ? Math.min(1, (this.time - this.opened.get(w.key)!) / COOL_S) : 0;
    if (cooled >= 1) return;
    const upTo = w.burnt * SEGMENTS;
    const c = new THREE.Color();
    for (let i = 0; i < Math.min(SEGMENTS, upTo); i++) {
      const a = (2 * Math.PI * i) / SEGMENTS;
      const old = open ? 0.35 + cooled : Math.min(1, (upTo - i) / 22);
      c.copy(HOT).lerp(old < 0.4 ? WARM : DULL, Math.min(1, old * 1.4));
      const from = on(a);
      this.streaks.line(from, on(a + (2 * Math.PI) / SEGMENTS).sub(from), 0.05 - 0.025 * old, c, (open ? 1.6 : 3.6 - 2.4 * old) * (1 - cooled));
    }
    if (open) return;
    const head = on(2 * Math.PI * w.burnt);
    this.glows.dot(head, 0.55 + 0.1 * Math.sin(this.time * 60), HOT, 4.5, camera);
    if (Math.random() < dt * 70) this.mote(head, w.out.clone().multiplyScalar(-1.5 - 2.5 * Math.random()).add(scatter(1.8)), 0.25 + 0.5 * Math.random(), 0.035, HOT, 4);
  }

  dispose(): void {
    this.glows.dispose();
    this.streaks.dispose();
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

/** What stays in the wall, for a room of these materials: the collar of a pod with its way out, or the edge of a hole
 *  that whoever came through has closed behind them with foam. The wall is the plane z = 0, the room at z > 0, y = 0 the floor. */
export function buildHole(pod: boolean, mats: Record<RoomMat, THREE.Material>): THREE.Group {
  const k = new Kit<RoomMat>();
  const r = pod ? HOLE.pod : HOLE.suit;
  const y = pod ? MIDDLE.pod : MIDDLE.suit;
  if (pod) {
    const lie = Math.PI / 2;
    k.lathe("steel", [[r + 0.02, 0], [r + 0.02, COLLAR - 0.03], [r - 0.01, COLLAR], [r - 0.06, COLLAR], [r - 0.08, COLLAR - 0.02], [r - 0.08, 0.01]], [0, y, 0], [lie, 0, 0], 48);
    k.torus("orange", r + 0.025, 0.014, [0, y, COLLAR * 0.55], [0, 0, 0], 8, 48);
    // Its hatch, open the other way, and the light behind it
    k.tube("black", r - 0.08, r - 0.08, 0.012, [0, y, 0.012], [lie, 0, 0], 48);
    k.torus("strip", r - 0.14, 0.012, [0, y, 0.03], [0, 0, 0], 6, 48);
    k.torus("panel", r - 0.36, 0.03, [0, y, 0.03], [0, 0, 0], 8, 40);
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      k.rod("steel", [(r - 0.36) * Math.sin(a), y + (r - 0.36) * Math.cos(a), 0.03], [(r - 0.1) * Math.sin(a), y + (r - 0.1) * Math.cos(a), 0.03], 0.018, 8);
      k.box("steel", 0.09, 0.05, COLLAR * 0.7, [(r + 0.05) * Math.sin(a + 0.5), y + (r + 0.05) * Math.cos(a + 0.5), COLLAR * 0.35], [0, 0, -a - 0.5]);
    }
  } else {
    k.lathe("pale", [[r, 0], [r * 0.94, 0.05], [r * 0.7, 0.09], [r * 0.35, 0.075], [0, 0.1]], [0, y, 0], [Math.PI / 2, 0, 0], 32);
  }
  // Torn sheet metal around it
  const n = pod ? 26 : 20;
  for (let i = 0; i < n; i++) {
    const a = (2 * Math.PI * (i + 0.4 * Math.sin(7 * i))) / n;
    const long = 0.07 + 0.05 * Math.sin(5 * i + 1);
    k.box(i % 3 ? "black" : "panel", 0.13, long, 0.012, [(r + 0.02) * Math.sin(a), y + (r + 0.02) * Math.cos(a), 0.03 + 0.02 * Math.sin(3 * i)], [0.5 + 0.3 * Math.sin(4 * i), 0, -a]);
  }
  return k.build(mats);
}
