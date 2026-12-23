// The hologram map of flight mode and fight: a small projection fixed to the screen, seen from
// behind and above the ship. The ship is in the middle, its nose points away from the viewer.
// Every thing stands on a stalk, so that height above or below the ship's own plane shows.
// Positions and the way ahead come from the core; this file only scales them. It is drawn on the
// canvas over the picture: sharp and bright even when the scene itself has to run at a lower
// resolution (E-038).
import * as THREE from "three/webgpu";

import { HOLO } from "./holo";

/** Where the map stands on the screen: centre and width in CSS pixels. */
export interface ScopeSpot {
  x: number;
  y: number;
  size: number;
  /** Counts up with every tap: the next step of the scale. */
  zoom?: number;
  /** What the map is aligned to; unset = the ship. */
  axes?: "ship" | "orbit" | "ecliptic";
}

/** Many small shapes of light of one kind. */
export class Shapes {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  private readonly m = new THREE.Matrix4();

  constructor(geometry: THREE.BufferGeometry, private readonly most: number) {
    const mat = new THREE.MeshBasicMaterial({
      transparent: true, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    });
    this.mesh = new THREE.InstancedMesh(geometry, mat, most);
    this.mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3);
    this.mesh.frustumCulled = false;
  }

  begin(): void {
    this.n = 0;
  }

  add(at: THREE.Vector3, q: THREE.Quaternion, scale: THREE.Vector3, color: THREE.Color, power: number): void {
    if (this.n >= this.most) return;
    this.mesh.setMatrixAt(this.n, this.m.compose(at, q, scale));
    this.mesh.setColorAt(this.n, new THREE.Color(color).multiplyScalar(power));
    this.n++;
  }

  end(): void {
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    this.mesh.instanceColor!.needsUpdate = true;
  }
}

/** How far the table leans towards the viewer. */
const LEAN = 0.88;
const TURN_S = 6;

/** The hologram map itself; whoever uses it fills it anew for every picture. */
export class Scope {
  private spot?: ScopeSpot;
  private grown = 0;
  private time = 0;
  private text = "";
  private parts: ((c: CanvasRenderingContext2D) => void)[] = [];
  private nose = new THREE.Vector3(0, 0, -1);
  private up = new THREE.Vector3(0, 1, 0);
  private cone?: { reach: number; angle: number; q: THREE.Quaternion };

  setSpot(spot: ScopeSpot | undefined): void {
    this.spot = spot;
  }

  /** Attitude of the ship on a map that does not turn with it; both in the map's frame. */
  setShip(nose: THREE.Vector3, up: THREE.Vector3): void {
    this.nose = nose;
    this.up = up;
  }

  /** Reach of the point defence and the cone behind the ship where it is blind. */
  setGuns(reach: number | undefined, angle: number, q: THREE.Quaternion): void {
    this.cone = reach === undefined ? undefined : { reach, angle, q };
  }

  /** Unfolds or folds up; answers whether there is anything to draw. */
  open(show: boolean, dt: number): boolean {
    this.time += dt;
    this.grown += ((show && this.spot ? 1 : 0) - this.grown) * (1 - Math.exp(-dt * 7));
    if (!Number.isFinite(this.grown)) this.grown = 0;
    return this.grown > 0.02 && this.spot !== undefined;
  }

  begin(text: string): void {
    this.text = text;
    this.parts = [];
  }

  /** Pixels from the middle of the map. */
  private at(p: THREE.Vector3): [number, number] {
    const y = p.y * Math.cos(LEAN) - p.z * Math.sin(LEAN);
    const z = p.y * Math.sin(LEAN) + p.z * Math.cos(LEAN);
    const k = (this.spot!.size / 2.16) / (1 - 0.13 * z);
    return [p.x * k, -y * k];
  }

  private get unit(): number {
    return this.spot!.size / 2.16;
  }

  private line(c: CanvasRenderingContext2D, pts: readonly THREE.Vector3[], px: number, color: string, alpha: number): void {
    c.strokeStyle = color;
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(...this.at(p)) : c.moveTo(...this.at(p))));
    // A soft edge around a bright line
    c.globalAlpha = alpha * 0.25;
    c.lineWidth = px + 2.5;
    c.stroke();
    c.globalAlpha = alpha;
    c.lineWidth = px;
    c.stroke();
  }

  private area(c: CanvasRenderingContext2D, pts: readonly THREE.Vector3[], color: string, alpha: number): void {
    c.fillStyle = color;
    c.globalAlpha = alpha;
    c.beginPath();
    pts.forEach((p, i) => (i ? c.lineTo(...this.at(p)) : c.moveTo(...this.at(p))));
    c.closePath();
    c.fill();
  }

  dot(at: THREE.Vector3, size: number, color: THREE.Color, power = 1): void {
    const css = color.getStyle();
    this.parts.push((c) => {
      const [x, y] = this.at(at);
      const r = Math.max(1.6, size * this.unit);
      c.fillStyle = css;
      for (const [k, a] of [[2.1, 0.22], [1, Math.min(1, power)]] as const) {
        c.globalAlpha = a;
        c.beginPath();
        c.arc(x, y, r * k, 0, 2 * Math.PI);
        c.fill();
      }
    });
  }

  /** An arrowhead with its tip along `course` (map's frame). */
  arrow(at: THREE.Vector3, course: THREE.Vector3, size: number, color: THREE.Color, power = 1): void {
    const css = color.getStyle();
    const ahead = course.clone().normalize();
    const side = ahead.clone().cross(Math.abs(ahead.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)).normalize();
    const over = side.clone().cross(ahead);
    const corner = (a: number, b: number, d: number) => at.clone().addScaledVector(ahead, a * size).addScaledVector(side, b * size)
      .addScaledVector(over, d * size);
    const [tip, l, r, t] = [corner(0.95, 0, 0), corner(-0.6, 0.55, 0), corner(-0.6, -0.55, 0), corner(-0.6, 0, 0.5)];
    this.parts.push((c) => {
      const a = Math.min(1, 0.35 + 0.4 * power);
      this.area(c, [tip, l, r], css, a);
      this.area(c, [tip, l, t], css, a * 0.8);
      this.area(c, [tip, r, t], css, a * 0.6);
    });
  }

  rod(a: THREE.Vector3, b: THREE.Vector3, width: number, color: THREE.Color, power = 1): void {
    const css = color.getStyle();
    const pts = [a.clone(), b.clone()];
    this.parts.push((c) => this.line(c, pts, Math.max(1, width * 1.6 * this.unit), css, Math.min(1, 0.2 + 0.5 * power)));
  }

  /** The stalk from the ship's plane up or down to a thing, with a ring at its foot. */
  stalk(at: THREE.Vector3, color: THREE.Color): void {
    const foot = new THREE.Vector3(at.x, 0, at.z);
    this.rod(foot, at, 0.008, color, 0.8);
    const css = color.getStyle();
    this.parts.push((c) => this.line(c, circle(0.05, foot, 14), 1, css, 0.7));
  }

  private ground(c: CanvasRenderingContext2D): void {
    const r = this.unit;
    // Light alone would vanish before a bright Earth: a dark glass behind it.
    const glass = c.createRadialGradient(0, 0, r * 0.55, 0, 0, r * 1.06);
    glass.addColorStop(0, "rgba(3, 9, 24, 0.74)");
    glass.addColorStop(0.85, "rgba(3, 9, 24, 0.5)");
    glass.addColorStop(1, "rgba(3, 9, 24, 0)");
    c.globalAlpha = 1;
    c.fillStyle = glass;
    c.beginPath();
    c.arc(0, 0, r * 1.06, 0, 2 * Math.PI);
    c.fill();
    // The beam goes round and leaves a trail.
    const turn = (this.time / TURN_S) * 2 * Math.PI;
    for (let i = 0; i < 12; i++) {
      const a = turn - i * 0.075;
      this.area(c, [new THREE.Vector3(), spoke(a, 1), spoke(a - 0.078, 1)], HOLO.line, 0.17 * (1 - i / 12) ** 1.5);
    }
    for (let i = 0; i < 12; i++) this.line(c, [spoke((i * Math.PI) / 6, 0.2), spoke((i * Math.PI) / 6, 1)], 0.6, HOLO.line, 0.2);
    for (const k of [0.25, 0.5, 0.75]) this.line(c, circle(k), 0.7, HOLO.line, 0.34);
    this.line(c, circle(1), 1.5, HOLO.text, 0.85);
    if (this.cone) {
      const { reach, angle, q } = this.cone;
      const place = (v: THREE.Vector3) => v.applyQuaternion(q);
      this.line(c, circle(reach).map(place), 1, HOLO.line, 0.7);
      const wide = reach * Math.tan(angle);
      const base = circle(wide, undefined, 18).map((p) => place(new THREE.Vector3(p.x, p.z, reach)));
      for (let i = 1; i < base.length; i++) this.area(c, [new THREE.Vector3(), base[i - 1], base[i]], HOLO.warn, 0.075);
      this.line(c, base, 0.8, HOLO.warn, 0.35);
    }
  }

  private ship(c: CanvasRenderingContext2D): void {
    const right = this.nose.clone().cross(this.up).normalize();
    const p = (a: number, r: number, u: number) => new THREE.Vector3().addScaledVector(this.nose, a).addScaledVector(right, r).addScaledVector(this.up, u);
    const [tip, l, r, back, fin] = [p(0.17, 0, 0), p(-0.11, -0.085, 0), p(-0.11, 0.085, 0), p(-0.06, 0, 0), p(-0.11, 0, 0.075)];
    this.area(c, [tip, l, back], HOLO.ship, 0.95);
    this.area(c, [tip, r, back], HOLO.ship, 0.7);
    this.area(c, [tip, fin, back], "#eafff2", 0.9);
  }

  /** Draws everything, over what is on the canvas already. */
  end(c: CanvasRenderingContext2D): void {
    if (!this.spot) return;
    c.save();
    c.translate(this.spot.x, this.spot.y);
    // Unfolds like a projector being switched on.
    c.scale(Math.min(1, this.grown * 1.4), this.grown);
    c.lineJoin = c.lineCap = "round";
    c.shadowBlur = 0;
    this.ground(c);
    for (const part of this.parts) part(c);
    this.ship(c);
    c.globalAlpha = 0.9;
    c.fillStyle = HOLO.text;
    c.textAlign = "left";
    c.font = "600 10px system-ui, -apple-system, sans-serif";
    c.fillText(this.text, -this.unit, this.unit * 0.94);
    c.restore();
  }
}

const spoke = (angle: number, r: number) => new THREE.Vector3(Math.sin(angle) * r, 0, -Math.cos(angle) * r);

function circle(r: number, at = new THREE.Vector3(), n = 48): THREE.Vector3[] {
  return Array.from({ length: n + 1 }, (_, i) => spoke((i / n) * 2 * Math.PI, r).add(at));
}
