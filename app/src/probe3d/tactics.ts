// The fight over long distances as a hologram (AP-18): a table of light seen from an angle, with
// ships, guesses and missiles on it. One unit is 1000 km; the core's x is to the right and y
// away from the viewer. Everything shown comes from the core.
import { Fn, float, fract, max, positionWorld, smoothstep, uniform, vec3 } from "three/tsl";
import * as THREE from "three/webgpu";

import type { Vector } from "@/core/pilot";
import { TacticsFollows, TacticsKind, TacticsOutcome, TacticsPower, type TacticsTrack, type TacticsView } from "@/core/tactics";
import type { TacticsSession } from "@/tactics/session";
import { KIND } from "@/tactics/words";

import { HOLO, holoCone, holoMaterial } from "./holo";
import { Shapes } from "./scope";
import { View, type ViewOptions } from "./stage";
import { KEEP_NORMALS } from "./normals";

const UNIT = 1e6;

export interface TacticsRendererOptions extends ViewOptions {
  session: TacticsSession;
  /** Canvas over the picture for the words. */
  overlay: HTMLCanvasElement;
  onFrame: () => void;
  /** A tap on a contact or on a free place, in m. */
  onTap: (at: { contact?: number; x: number; y: number }) => void;
  /** Whether the player has moved the map. */
  onMoved: (moved: boolean) => void;
}

/** Room at the edges taken by controls, in CSS pixels. */
export interface Margins {
  top: number;
  bottom: number;
  right: number;
}

const color = (c: string) => new THREE.Color(c);
const GREEN = color(HOLO.ship);
const RED = color("#ff5a3c");
const AMBER = color("#ffb13d");
const BLUE = color("#58b4ff");
const GREY = color("#8fb0c8");
const WHITE = color("#dff1ff");
const DECOY = color("#ffd27a");
const KIND_COLOR: Record<TacticsKind, THREE.Color> = {
  [TacticsKind.Unknown]: WHITE, [TacticsKind.Harmless]: GREY, [TacticsKind.Hostile]: RED, [TacticsKind.Beaten]: color("#6b7f8c"),
};
const LEVEL = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const AHEAD = new THREE.Vector3(0, 0, -1);

interface Word {
  at: THREE.Vector3;
  text: string;
  small?: string;
  color: string;
  below?: boolean;
}

export class TacticsRenderer extends View {
  protected override readonly surfaces = false;
  private readonly rods = new Shapes(new THREE.CylinderGeometry(1, 1, 1, 5), 2600);
  private readonly heads = new Shapes(new THREE.ConeGeometry(0.42, 1.5, 4).rotateX(-Math.PI / 2), 60);
  private readonly balls = new Shapes(new THREE.OctahedronGeometry(1, 1), 260);
  private readonly discs = new Shapes(new THREE.CircleGeometry(1, 48).rotateX(-Math.PI / 2), 20);
  private readonly ink: CanvasRenderingContext2D;
  private readonly middle = uniform(new THREE.Vector3());
  private centre = new THREE.Vector3(0, 0, -25);
  private reach = 60;
  private moved = false;
  private margins: Margins = { top: 0, bottom: 0, right: 0 };
  private readonly words: Word[] = [];
  private contactsAt: { id: number; at: THREE.Vector3 }[] = [];
  private readonly trails = new Map<number, THREE.Vector3[]>();
  private trailAt = -1;

  constructor(host: HTMLElement, protected override readonly opt: TacticsRendererOptions) {
    super(host, opt);
    this.ink = opt.overlay.getContext("2d")!;
    this.listen();
  }

  setMargins(m: Margins): void {
    this.margins = m;
  }

  /** Shows everything again. */
  fitAll(): void {
    this.moved = false;
    this.opt.onMoved(false);
  }

  protected setUp(): void {
    this.scene.background = color("#01040b");
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, mrtNode: KEEP_NORMALS });
    mat.colorNode = Fn(() => {
      const p = positionWorld.xz;
      const line = (every: number, wide: number) => {
        const f = fract(p.div(every).add(0.5)).sub(0.5).abs().mul(every);
        return max(smoothstep(wide, 0, f.x), smoothstep(wide, 0, f.y));
      };
      const far = p.sub(this.middle.xz).length();
      return vec3(0.02, 0.1, 0.2).mul(line(10, 0.12).mul(0.5).add(line(2, 0.05).mul(0.1)).add(0.02))
        .mul(float(1).sub(smoothstep(18, 75, far)));
    })();
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), mat);
    floor.position.set(0, -0.05, -25);
    floor.renderOrder = -1;
    this.scene.add(floor, this.rods.mesh, this.heads.mesh, this.balls.mesh, this.discs.mesh);
    const { goal } = this.opt.session.view;
    const cover = this.opt.session.scene.coverM / UNIT;
    const beacon = holoCone(cover, cover * 1.15, 5);
    beacon.material = holoMaterial(HOLO.ship, 0.03).mat;
    beacon.position.copy(this.spot(goal));
    this.scene.add(beacon);
  }

  protected tearDown(): void {
    for (const s of [this.rods, this.heads, this.balls, this.discs]) s.mesh.dispose();
  }

  private spot(p: Vector): THREE.Vector3 {
    return new THREE.Vector3(p.x / UNIT, p.z / UNIT, -p.y / UNIT);
  }

  // --- fingers ---------------------------------------------------------------------------

  private onFloor(x: number, y: number): THREE.Vector3 | undefined {
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / this.host.clientWidth) * 2 - 1, 1 - (y / this.host.clientHeight) * 2), this.camera);
    return ray.ray.intersectPlane(new THREE.Plane(UP, 0), new THREE.Vector3()) ?? undefined;
  }

  /** A tap chooses, one finger moves the map, two fingers or the wheel zoom. */
  private listen(): void {
    const canvas = this.gl.domElement;
    const at = new Map<number, { x: number; y: number }>();
    let far = 0;
    const local = (e: PointerEvent | WheelEvent) => {
      const box = canvas.getBoundingClientRect();
      return { x: e.clientX - box.left, y: e.clientY - box.top };
    };
    const spread = () => {
      const [a, b] = [...at.values()];
      return Math.max(20, Math.hypot(a.x - b.x, a.y - b.y));
    };
    const zoom = (k: number) => {
      this.reach = THREE.MathUtils.clamp(this.reach * k, 6, 140);
      this.move();
    };
    canvas.addEventListener("pointerdown", (e) => {
      if (at.size === 2) return;
      if (at.size === 0) far = 0;
      at.set(e.pointerId, local(e));
      canvas.setPointerCapture(e.pointerId);
    });
    canvas.addEventListener("pointermove", (e) => {
      const p = at.get(e.pointerId);
      if (!p) return;
      const now = local(e);
      far += Math.hypot(now.x - p.x, now.y - p.y);
      const before = at.size === 2 ? spread() : 0;
      const a = this.onFloor(p.x, p.y);
      const b = this.onFloor(now.x, now.y);
      at.set(e.pointerId, now);
      if (far < 8) return;
      if (before) zoom(before / spread());
      else if (a && b) {
        this.centre.add(a.sub(b));
        this.move();
      }
    });
    canvas.addEventListener("pointerup", (e) => {
      const p = at.get(e.pointerId);
      at.delete(e.pointerId);
      if (p && at.size === 0 && far < 8) this.tap(p.x, p.y);
    });
    canvas.addEventListener("pointercancel", (e) => {
      far = 99;
      at.delete(e.pointerId);
    });
    canvas.addEventListener("wheel", (e) => {
      e.preventDefault();
      zoom(Math.exp(THREE.MathUtils.clamp(e.deltaY, -100, 100) * 0.002));
    }, { passive: false });
  }

  private move(): void {
    if (!this.moved) this.opt.onMoved(true);
    this.moved = true;
  }

  private tap(x: number, y: number): void {
    const near = this.contactsAt
      .map((c) => ({ id: c.id, far: this.pixels(c.at).distanceTo(new THREE.Vector2(x, y)) }))
      .sort((a, b) => a.far - b.far)[0];
    const p = this.onFloor(x, y);
    if (!p) return;
    this.opt.onTap({ contact: near && near.far < 30 ? near.id : undefined, x: p.x * UNIT, y: -p.z * UNIT });
  }

  private pixels(p: THREE.Vector3): THREE.Vector2 {
    const s = p.clone().project(this.camera);
    return new THREE.Vector2(((s.x + 1) * this.host.clientWidth) / 2, ((1 - s.y) * this.host.clientHeight) / 2);
  }

  // --- picture ---------------------------------------------------------------------------

  protected step(dt: number): void {
    const ahead = this.opt.session.advance(dt);
    const v = this.opt.session.view;
    this.aim(v, dt);
    for (const s of [this.rods, this.heads, this.balls, this.discs]) s.begin();
    this.words.length = 0;
    this.draw(v, ahead);
    for (const s of [this.rods, this.heads, this.balls, this.discs]) s.end();
    this.write();
    this.opt.onFrame();
  }

  private aim(v: TacticsView, dt: number): void {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const { top, bottom, right } = this.margins;
    const wide = Math.max(80, w - right);
    const high = Math.max(80, h - top - bottom);
    const k = 1 - Math.exp(-dt * 3);
    if (!this.moved) {
      const ship = this.spot(v.position);
      const goal = this.spot(v.goal);
      // The way that is left, with room for what comes from the sides
      const span = Math.max(14, ship.distanceTo(goal) * 1.18);
      const middle = ship.clone().lerp(goal, 0.48);
      this.centre.lerp(middle, k);
      this.reach += (Math.max(span * 0.86, (26 * high) / wide) - this.reach) * k;
    }
    this.middle.value.copy(this.centre);
    const tilt = 0.98; // rad above the table
    this.camera.fov = 38;
    this.camera.near = 1;
    this.camera.far = 900;
    // `reach` units of the table fill the free height
    const dist = (this.reach * Math.sin(tilt) * (h / high)) / (2 * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)));
    this.camera.up.set(0, 1, 0);
    this.camera.position.set(this.centre.x, dist * Math.sin(tilt), this.centre.z + dist * Math.cos(tilt));
    this.camera.lookAt(this.centre);
    this.camera.setViewOffset(w, h, right / 2, (bottom - top) / 2, w, h);
    this.camera.updateMatrixWorld();
  }

  /** Size of `n` CSS pixels at `p`. */
  private px(p: THREE.Vector3, n: number): number {
    return (n * 2 * p.distanceTo(this.camera.position) * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2))) / this.host.clientHeight;
  }

  /** Strong light turns white on the screen: keep the colours. */
  private rod(a: THREE.Vector3, b: THREE.Vector3, pixels: number, c: THREE.Color, power: number): void {
    const way = b.clone().sub(a);
    const long = way.length();
    if (long < 1e-5) return;
    const w = this.px(a, pixels / 2);
    this.rods.add(a.clone().addScaledVector(way, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, way.divideScalar(long)),
      new THREE.Vector3(w, long, w), c, 0.6 * power);
  }

  private ring(at: THREE.Vector3, radius: number, pixels: number, c: THREE.Color, power: number, dashed = false): void {
    const n = 56;
    const p = (i: number) => new THREE.Vector3(at.x + radius * Math.cos((i / n) * 2 * Math.PI), at.y, at.z + radius * Math.sin((i / n) * 2 * Math.PI));
    for (let i = 0; i < n; i += dashed ? 2 : 1) this.rod(p(i), p(i + 1), pixels, c, 0.6 * power);
  }

  private disc(at: THREE.Vector3, radius: number, c: THREE.Color, power: number): void {
    this.discs.add(at, LEVEL, new THREE.Vector3(radius, 1, radius), c, power);
  }

  private dot(at: THREE.Vector3, pixels: number, c: THREE.Color, power: number): void {
    this.balls.add(at, LEVEL, new THREE.Vector3().setScalar(this.px(at, pixels)), c, 0.6 * power);
  }

  private head(at: THREE.Vector3, course: THREE.Vector3, pixels: number, c: THREE.Color, power: number): void {
    const dir = course.lengthSq() > 1e-12 ? course.clone().normalize() : AHEAD;
    this.heads.add(at, new THREE.Quaternion().setFromUnitVectors(AHEAD, dir), new THREE.Vector3().setScalar(this.px(at, pixels)), c, 0.6 * power);
  }

  /** Radar waves running outwards. */
  private waves(at: THREE.Vector3, reach: number, c: THREE.Color): void {
    for (let i = 0; i < 3; i++) {
      const t = (this.time * 0.35 + i / 3) % 1;
      this.ring(at, reach * t, 1.6, c, 0.8 * (1 - t));
    }
  }

  private track(t: TacticsTrack, ahead: number): THREE.Vector3 {
    return this.spot(t.position).addScaledVector(this.spot(t.velocity), ahead);
  }

  private draw(v: TacticsView, ahead: number): void {
    const { scene, ahead: way } = this.opt.session;
    const beat = 0.5 + 0.5 * Math.sin(this.time * 5);
    const goal = this.spot(v.goal);
    this.ring(goal, scene.coverM / UNIT, 2, GREEN, 1.1);
    this.dot(goal, 5, GREEN, 1.6);
    this.words.push({ at: goal, text: "Wachschiff", small: "Schutz ab hier", color: HOLO.ship });

    // The ship and its way ahead: a point every two minutes, a bigger one every ten
    const ship = this.spot(v.position).addScaledVector(this.spot(v.velocity), ahead);
    const burning = v.thrust.x !== 0 || v.thrust.y !== 0;
    way.forEach((p, i) => {
      if (i === 0) return;
      const at = this.spot(p);
      if (at.distanceTo(ship) < this.px(ship, 14)) return;
      this.dot(at, i % 5 === 0 ? 3.2 : 1.7, GREEN, 1.2 * (1 - i / 48));
    });
    const course = burning ? this.spot(v.thrust) : this.spot(v.velocity);
    if (burning) {
      const back = course.clone().normalize().multiplyScalar(-this.px(ship, v.orders.power === TacticsPower.Full ? 34 : 20));
      this.rod(ship, ship.clone().add(back), 5, AMBER, 1.2 + 0.4 * beat);
      this.rod(ship, ship.clone().addScaledVector(back, 0.6), 9, WHITE, 0.8);
    } else if (v.outcome === TacticsOutcome.Running) {
      // So close they see the ship even when it is dark
      this.ring(ship, scene.darkM / UNIT, 1, GREEN, 0.35, true);
    }
    this.head(ship, course, 15, GREEN, burning ? 2 : 1.1);
    if (v.orders.radar) this.waves(ship, scene.radarM / UNIT, BLUE);

    // What the raiders believe
    if (v.plot) {
      const at = this.track(v.plot, ahead);
      const r = v.plot.sigmaM / UNIT;
      this.ring(at, Math.max(r, this.px(at, 13)), 1.6, AMBER, v.plot.seen ? 1.5 : 1, !v.plot.seen);
      if (r > this.px(at, 13)) this.disc(at, r, AMBER, 0.05);
      if (at.distanceTo(ship) > this.px(ship, 34)) {
        this.words.push({ at, text: "Hier vermuten sie dich", color: "#ffc169", below: true });
      }
    }
    for (const d of v.decoys) {
      const at = this.spot(d.position);
      this.dot(at, 5 + 2 * Math.sin(this.time * 31 + d.id), DECOY, 2);
      this.words.push({ at, text: "Köder", color: "#ffd27a", below: true });
    }

    this.contactsAt = [];
    for (const c of v.contacts) {
      const at = this.track(c.track, ahead);
      const paint = KIND_COLOR[c.kind];
      const r = c.track.sigmaM / UNIT;
      this.contactsAt.push({ id: c.id, at });
      if (r > this.px(at, 12)) {
        this.ring(at, r, 1.2, paint, c.track.seen ? 0.7 : 0.4, !c.track.seen);
        this.disc(at, r, paint, 0.035);
      }
      this.head(at, this.spot(c.track.velocity), 13, paint, c.track.seen ? 1.7 : 0.7);
      if (c.burning) {
        const back = this.spot(c.track.velocity).normalize().multiplyScalar(-this.px(at, 13));
        this.rod(at, at.clone().add(back), 3, AMBER, 1);
      }
      if (c.kind === TacticsKind.Hostile) this.ring(at, this.px(at, 15 + 3 * beat), 1.8, RED, 1.2);
      if (c.radar) this.waves(at, scene.radarM / UNIT, RED);
      this.words.push({
        at, text: c.kind === TacticsKind.Unknown ? `Kontakt ${c.id}` : `${KIND[c.kind]} ${c.id}`,
        small: c.track.seen ? undefined : "nicht mehr zu sehen", color: `#${paint.getHexString()}`,
      });
    }
    this.drawMissiles(v, ahead, beat);
  }

  private drawMissiles(v: TacticsView, ahead: number, beat: number): void {
    const mark = v.timeS - this.trailAt >= 6;
    if (mark) this.trailAt = v.timeS;
    const groups: { at: THREE.Vector3; n: number; time: number }[] = [];
    for (const m of v.missiles) {
      const at = this.spot(m.position).addScaledVector(this.spot(m.velocity), ahead);
      const paint = m.own ? BLUE : RED;
      let trail = this.trails.get(m.id);
      if (!trail) this.trails.set(m.id, trail = []);
      if (mark) trail.push(at.clone());
      if (trail.length > 30) trail.shift();
      trail.forEach((p, i) => i > 0 && this.rod(trail[i - 1], p, 1.4, paint, (0.8 * i) / trail.length));
      this.head(at, this.spot(m.velocity), 9, paint, 1.8);
      if (m.burning) this.dot(at, 5, m.own ? BLUE : AMBER, 1.8);
      const meets = this.spot(m.meets);
      const found = m.follows === TacticsFollows.Ship && !m.own;
      this.rod(at, meets, found ? 1.6 : 0.8, paint, found ? 0.6 + beat : 0.3);
      if (!m.own) this.dot(meets, 3, RED, 0.5 + 0.7 * beat);
      const near = groups.find((g) => g.at.distanceTo(at) < this.px(at, 26) && !m.own);
      if (near) near.n++;
      else if (!m.own) groups.push({ at, n: 1, time: m.timeToGoS });
    }
    for (const id of this.trails.keys()) if (!v.missiles.some((m) => m.id === id)) this.trails.delete(id);
    for (const g of groups) {
      const min = Math.max(0, g.time / 60);
      this.words.push({
        at: g.at, text: `${g.n} × ${min >= 1 ? `${Math.round(min)} min` : `${Math.round(g.time)} s`}`, color: "#ff8a70", below: true,
      });
    }
  }

  // --- words -----------------------------------------------------------------------------

  private write(): void {
    const { overlay } = this.opt;
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    const ratio = Math.min(3, window.devicePixelRatio || 1);
    if (overlay.width !== Math.round(w * ratio) || overlay.height !== Math.round(h * ratio)) {
      overlay.width = Math.round(w * ratio);
      overlay.height = Math.round(h * ratio);
    }
    const g = this.ink;
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    g.clearRect(0, 0, w, h);
    g.textAlign = "center";
    g.shadowColor = "#000";
    g.shadowBlur = 5;
    const taken: [number, number, number, number][] = [];
    for (const word of this.words) {
      const p = this.pixels(word.at);
      if (p.x < -40 || p.x > w + 40 || p.y < 0 || p.y > h) continue;
      g.font = "600 13px system-ui, -apple-system, sans-serif";
      const wide = Math.max(g.measureText(word.text).width, word.small ? word.small.length * 5.8 : 0) / 2 + 4;
      const x = THREE.MathUtils.clamp(p.x, wide + 4, w - this.margins.right - wide - 4);
      const high = word.small ? 28 : 15;
      // First choice, then the other side, then further away
      const places = word.below ? [30, -18 - high + 12, 46] : [-18 - high + 12, 30, -34 - high + 12];
      const y = places.map((d) => p.y + d).find((top) =>
        !taken.some(([l, t, r, b]) => x - wide < r && x + wide > l && top - 12 < b && top - 12 + high > t)) ?? p.y + places[0];
      taken.push([x - wide, y - 12, x + wide, y - 12 + high]);
      g.fillStyle = word.color;
      g.fillText(word.text, x, y);
      if (!word.small) continue;
      g.globalAlpha = 0.75;
      g.font = "500 11px system-ui, -apple-system, sans-serif";
      g.fillText(word.small, x, y + 13);
      g.globalAlpha = 1;
    }
  }
}
