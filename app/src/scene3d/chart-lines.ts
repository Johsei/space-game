// What the map draws over its picture (AP-37): the reference plane with its rings, orbits, signs for
// everything that flies, plumb lines down to the plane and arrows for where it is going. On a flat
// canvas, because the graphics chip draws lines one pixel thin.
import * as THREE from "three";

import { drawSign, type SignShape } from "@/flight/signs";
import { typeface } from "@/theme";

const PLANE = "#7f9fe6";
const BURN = "#ff6a55";
const LOW = "#9db4ff";

/** Something that flies. Places are in km from the middle of the map. */
export interface Sign {
  at: THREE.Vector3;
  shape: SignShape;
  color: string;
  /** Its way in the time of the arrows. */
  way?: THREE.Vector3;
  /** Where its nose points, length 1. */
  nose?: THREE.Vector3;
  /** The picture itself shows it already. */
  drawn: boolean;
  picked: boolean;
  /** Nobody is on board, or it lies docked. */
  quiet: boolean;
}

export interface Path {
  points: THREE.Vector3[];
  color: string;
  strength: number;
  /** Red from here on down to the next point: for points in air that burns. */
  burns?: (i: number) => boolean;
  /** What flies on it: the line stops at it instead of running through its picture. */
  round?: { at: THREE.Vector3; km: number };
}

/** A piece of a line this close to the eye, in lengths of itself, is bent like the curve it stands for. */
const CLOSE = 3;
const BENDS = 24;

/** The piece between two points of a curve in smaller ones if the eye is so close to it that it would show its corners
 *  (Catmull and Rom). On a circle of 160 points it is off by a few metres for a low orbit, instead of kilometres. */
export function bent(points: readonly THREE.Vector3[], i: number, eye: THREE.Vector3): THREE.Vector3[] {
  const [a, b] = [points[i - 1], points[i]];
  const long = a.distanceTo(b);
  const nearest = new THREE.Line3(a, b).closestPointToPoint(eye, true, new THREE.Vector3());
  if (nearest.distanceTo(eye) > CLOSE * long) return [a, b];
  const n = points.length;
  const closed = points[0].distanceTo(points[n - 1]) < 1e-3 * long;
  // Past the end of an open one it goes on straight.
  const before = points[i - 2] ?? (closed ? points[n - 2] : a.clone().multiplyScalar(2).sub(b));
  const after = points[i + 1] ?? (closed ? points[1] : b.clone().multiplyScalar(2).sub(a));
  const curve = new THREE.CatmullRomCurve3([before, a, b, after], false, "catmullrom", 0.5);
  // Closer together where the eye is.
  const t = THREE.MathUtils.clamp(nearest.clone().sub(a).dot(b.clone().sub(a)) / (long * long), 0, 1);
  const ease = (x: number) => x * x * x;
  const shares = [...new Set([
    ...Array.from({ length: BENDS }, (_, k) => t * (1 - ease(1 - k / BENDS))),
    ...Array.from({ length: BENDS + 1 }, (_, k) => t + (1 - t) * ease(k / BENDS)),
  ])].sort((x, y) => x - y);
  return shares.map((x) => curve.getPoint((1 + x) / 3));
}

/** The parts of a piece outside of a ball, as shares from and to. */
export function outside(a: THREE.Vector3, b: THREE.Vector3, ball?: { at: THREE.Vector3; km: number }): [number, number][] {
  if (!ball) return [[0, 1]];
  const way = b.clone().sub(a);
  const from = a.clone().sub(ball.at);
  const [p, q] = [from.dot(way) / way.lengthSq(), (from.lengthSq() - ball.km * ball.km) / way.lengthSq()];
  const root = p * p - q;
  if (!(root > 0)) return [[0, 1]];
  const [t0, t1] = [-p - Math.sqrt(root), -p + Math.sqrt(root)];
  if (t1 <= 0 || t0 >= 1) return [[0, 1]];
  return ([[0, t0], [t1, 1]] as [number, number][]).filter(([x, y]) => y > x);
}

export interface Sheet {
  camera: THREE.PerspectiveCamera;
  width: number;
  height: number;
  /** Bodies that hide what is behind them. */
  bodies: { c: THREE.Vector3; r: number }[];
  plane?: {
    /** Its axes: x and y in it, z upright. */
    x: THREE.Vector3;
    y: THREE.Vector3;
    z: THREE.Vector3;
    rings: { km: number; strength: number }[];
    /** Directions with a name. */
    compass: { to: THREE.Vector3; text: string }[];
    text: (km: number) => string;
  };
  paths: Path[];
  /** Spheres, as the circles they look like. */
  reaches: { at: THREE.Vector3; km: number; color: string; vague?: boolean; text?: string }[];
  signs: Sign[];
  /** Points on an orbit with words beside them. */
  notes: { at: THREE.Vector3; lines: string[]; burns: boolean }[];
}

const RINGS = 4;
const CORNERS = 96;

export function drawChart(canvas: HTMLCanvasElement, s: Sheet): void {
  const { width: w, height: h, camera } = s;
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  const c = canvas.getContext("2d")!;
  c.setTransform(ratio, 0, 0, ratio, 0, 0);
  c.clearRect(0, 0, w, h);
  c.lineCap = "round";
  c.lineJoin = "round";

  const m = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).elements;
  const eye = camera.position;
  /** Place on the screen; nothing for what is behind the camera. */
  const spot = (p: THREE.Vector3): { x: number; y: number } | undefined => {
    const deep = m[3] * p.x + m[7] * p.y + m[11] * p.z + m[15];
    if (deep <= 1e-9) return undefined;
    return {
      x: ((m[0] * p.x + m[4] * p.y + m[8] * p.z + m[12]) / deep + 1) * 0.5 * w,
      y: (1 - (m[1] * p.x + m[5] * p.y + m[9] * p.z + m[13]) / deep) * 0.5 * h,
    };
  };
  /** Both ends on the screen, of that part of a piece that lies before the camera. */
  const ahead = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 2).negate();
  const before = (a: THREE.Vector3, b: THREE.Vector3) => {
    const least = camera.near;
    const [da, db] = [a, b].map((p) => ahead.dot(p) - ahead.dot(eye));
    if (da < least && db < least) return undefined;
    const cut = (from: THREE.Vector3, to: THREE.Vector3, x: number, y: number) => (x < least ? from.clone().lerp(to, (least - x) / (y - x) + 1e-9) : from);
    const [p, q] = [spot(cut(a, b, da, db)), spot(cut(b, a, db, da))];
    return p && q && ([p, q] as const);
  };
  const way = new THREE.Vector3();
  const hidden = (p: THREE.Vector3): boolean => {
    way.copy(p).sub(eye);
    const long = way.length();
    return s.bodies.some(({ c: mid, r }) => {
      const along = ((mid.x - eye.x) * way.x + (mid.y - eye.y) * way.y + (mid.z - eye.z) * way.z) / long;
      if (along <= 0) return false;
      const off = mid.distanceToSquared(eye) - along * along;
      return off < r * r * 0.998 && long > along - Math.sqrt(r * r - off);
    });
  };
  /** A line through these points, as far as they can be seen. */
  const line = (points: THREE.Vector3[]) => {
    let open = false;
    c.beginPath();
    for (const p of points) {
      const at = hidden(p) ? undefined : spot(p);
      if (at && open) c.lineTo(at.x, at.y);
      else if (at) c.moveTo(at.x, at.y);
      open = at !== undefined;
    }
    c.stroke();
  };
  const words = (text: string, x: number, y: number, color: string) => {
    c.textAlign = "center";
    c.shadowColor = "#000";
    c.shadowBlur = 4;
    c.fillStyle = color;
    c.fillText(text, x, y);
    c.shadowBlur = 0;
  };

  c.font = `600 10.5px ${typeface}`;
  if (s.plane) {
    // Behind lines and words the ground of the Earth gives way a little.
    c.fillStyle = "rgba(3, 7, 20, 0.3)";
    c.fillRect(0, 0, w, h);
    const { x, y, rings, compass, text } = s.plane;
    const out = (a: number, r: number) => x.clone().multiplyScalar(Math.cos(a) * r).addScaledVector(y, Math.sin(a) * r);
    c.strokeStyle = PLANE;
    for (const { km, strength } of rings) {
      for (let i = 1; i <= RINGS; i++) {
        c.globalAlpha = strength * (i === RINGS ? 0.5 : 0.3);
        c.lineWidth = i === RINGS ? 1.4 : 1;
        line(Array.from({ length: CORNERS + 1 }, (_, k) => out((k / CORNERS) * 2 * Math.PI, km * i)));
      }
      c.lineWidth = 1;
      c.globalAlpha = strength * 0.16;
      for (let k = 0; k < 12; k++) line([1, 2, 3, 4].map((i) => out((k / 12) * 2 * Math.PI, km * i)));
    }
    c.globalAlpha = 0.85;
    const [main] = [...rings].sort((a, b) => b.strength - a.strength);
    // On the side towards the camera, where rings lie farthest apart.
    const near = new THREE.Vector2(eye.dot(x), eye.dot(y));
    const angle = Math.atan2(near.y, near.x) + 0.5;
    for (const i of [2, RINGS]) {
      const p = out(angle, main.km * i);
      const at = hidden(p) ? undefined : spot(p);
      if (at) words(text(main.km * i), at.x, at.y - 3, "#a9bff2");
    }
    for (const { to, text: name } of compass) {
      const p = to.clone().multiplyScalar(main.km * (RINGS + 0.45));
      const at = hidden(p) ? undefined : spot(p);
      if (!at) continue;
      const half = c.measureText(name).width / 2 + 4;
      // Whole at the edge of the picture, as long as the place itself is in it.
      const inside = at.x > 0 && at.x < w ? Math.min(Math.max(at.x, half), w - half) : at.x;
      words(name, inside, at.y + 4, "#c9d8ff");
    }
    c.globalAlpha = 1;
  }

  for (const p of s.paths) {
    // In pieces: faint and thin behind the Earth, red where it dips into the air
    for (let i = 1; i < p.points.length; i++) {
      const piece = bent(p.points, i, eye);
      for (let k = 1; k < piece.length; k++) {
        const away = hidden(piece[k]);
        if (away && i % 2) continue;
        c.globalAlpha = p.strength * (away ? 0.28 : 0.95 - (0.45 * i) / p.points.length);
        c.strokeStyle = p.burns?.(i) ? BURN : p.color;
        c.lineWidth = away ? 1.2 : 2.2;
        for (const [from, to] of outside(piece[k - 1], piece[k], p.round)) {
          const ends = before(piece[k - 1].clone().lerp(piece[k], from), piece[k - 1].clone().lerp(piece[k], to));
          if (!ends) continue;
          c.beginPath();
          c.moveTo(ends[0].x, ends[0].y);
          c.lineTo(ends[1].x, ends[1].y);
          c.stroke();
        }
      }
    }
  }
  c.globalAlpha = 1;

  const side = new THREE.Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
  for (const { at: mid, km, color, vague, text } of s.reaches) {
    const at = spot(mid);
    const rim = spot(mid.clone().addScaledVector(side, km));
    if (!at || !rim || eye.distanceTo(mid) < km) continue;
    const r = Math.hypot(rim.x - at.x, rim.y - at.y);
    c.strokeStyle = c.fillStyle = color;
    c.lineWidth = 1.6;
    c.beginPath();
    c.arc(at.x, at.y, r, 0, 2 * Math.PI);
    if (vague) c.setLineDash([4, 4]);
    // So large that the map would only change its colour: the line says enough.
    else if (r < 0.3 * Math.min(w, h)) {
      c.globalAlpha = 0.1;
      c.fill();
    }
    c.globalAlpha = 0.85;
    c.stroke();
    c.setLineDash([]);
    if (text) words(text, at.x, at.y + r + 12, color);
  }
  c.globalAlpha = 1;

  const reach = s.plane ? Math.max(...s.plane.rings.map((r) => r.km)) * RINGS * 1.6 : 0;
  // The picked one last, over the others
  for (const sign of [...s.signs].sort((a, b) => Number(a.picked) - Number(b.picked))) {
    const at = hidden(sign.at) ? undefined : spot(sign.at);
    if (!at) continue;
    const strong = sign.quiet ? 0.65 : 1;
    if (s.plane && sign.at.length() < reach) {
      const up = sign.at.dot(s.plane.z);
      const foot = spot(sign.at.clone().addScaledVector(s.plane.z, -up));
      if (foot && Math.hypot(foot.x - at.x, foot.y - at.y) > 7) {
        c.globalAlpha = 0.5 * strong;
        c.strokeStyle = sign.color;
        c.lineWidth = 1;
        c.beginPath();
        c.moveTo(at.x, at.y);
        c.lineTo(foot.x, foot.y);
        c.stroke();
        c.beginPath();
        c.ellipse(foot.x, foot.y, 4, 2, 0, 0, 2 * Math.PI);
        c.stroke();
      }
    }
    c.globalAlpha = strong;
    if (sign.way) arrow(c, at, spot(sign.at.clone().add(sign.way)), sign.color, 0.4 * Math.min(w, h));
    if (!sign.drawn) {
      const ahead = sign.nose && spot(sign.at.clone().addScaledVector(sign.nose, eye.distanceTo(sign.at) * 0.02));
      drawSign(c, sign.shape, at.x, at.y, sign.color, ahead ? Math.atan2(ahead.y - at.y, ahead.x - at.x) : undefined);
    }
    if (sign.picked && !sign.drawn) {
      c.strokeStyle = "#fff";
      c.lineWidth = 1.6;
      c.beginPath();
      c.arc(at.x, at.y, 14, 0, 2 * Math.PI);
      c.stroke();
    }
  }
  c.globalAlpha = 1;

  const placed: { x: number; y: number }[] = [];
  const mid = s.bodies[0] && spot(s.bodies[0].c);
  for (const { at: p, lines, burns } of s.notes) {
    const at = spot(p);
    if (!at) continue;
    const color = burns ? BURN : LOW;
    c.globalAlpha = hidden(p) ? 0.45 : 1;
    c.strokeStyle = color;
    c.lineWidth = 2;
    c.beginPath();
    c.arc(at.x, at.y, 5, 0, 2 * Math.PI);
    c.stroke();
    // Beside the point, away from the Earth's middle and from the words before
    const from = mid ?? { x: w / 2, y: h / 2 };
    const long = Math.hypot(at.x - from.x, at.y - from.y) || 1;
    const x = Math.min(w - 62, Math.max(62, at.x + ((at.x - from.x) / long) * 38));
    let y = Math.min(h - 40, Math.max(30, at.y + ((at.y - from.y) / long) * 30));
    while (placed.some((o) => Math.abs(o.x - x) < 110 && Math.abs(o.y - y) < 32)) y += 34;
    placed.push({ x, y });
    lines.forEach((t, i) => words(t, x, y + (i - (lines.length - 1) / 2) * 14 + 4, color));
  }
  c.globalAlpha = 1;
}

/** From a point to where it will be; cut off with an open end when that is far away. */
function arrow(c: CanvasRenderingContext2D, from: { x: number; y: number }, to: { x: number; y: number } | undefined, color: string, most: number): void {
  if (!to) return;
  let [dx, dy] = [to.x - from.x, to.y - from.y];
  const long = Math.hypot(dx, dy);
  if (long < 9) return;
  const cut = long > most;
  if (cut) [dx, dy] = [(dx * most) / long, (dy * most) / long];
  const [x, y, a] = [from.x + dx, from.y + dy, Math.atan2(dy, dx)];
  c.strokeStyle = color;
  c.lineWidth = 1.8;
  c.setLineDash(cut ? [5, 4] : []);
  c.beginPath();
  c.moveTo(from.x, from.y);
  c.lineTo(x, y);
  c.stroke();
  c.setLineDash([]);
  c.beginPath();
  c.moveTo(x - 7 * Math.cos(a - 0.5), y - 7 * Math.sin(a - 0.5));
  c.lineTo(x, y);
  c.lineTo(x - 7 * Math.cos(a + 0.5), y - 7 * Math.sin(a + 0.5));
  c.stroke();
}
