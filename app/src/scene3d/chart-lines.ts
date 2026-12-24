// What the map draws over its picture (AP-37): the reference plane with its rings, orbits, signs for
// everything that flies, plumb lines down to the plane and arrows for where it is going. On a flat
// canvas, because the graphics chip draws lines one pixel thin.
import * as THREE from "three";

import { typeface } from "@/theme";

const PLANE = "#7f9fe6";
const BURN = "#ff6a55";
const LOW = "#9db4ff";

/** Something that flies. Places are in km from the middle of the map. */
export interface Sign {
  at: THREE.Vector3;
  shape: "ship" | "station" | "vessel" | "drone" | "missile" | "decoy";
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
    const at = p.points.map(spot);
    const away = p.points.map(hidden);
    for (let i = 1; i < at.length; i++) {
      const [a, b] = [at[i - 1], at[i]];
      if (!a || !b || (away[i] && i % 2)) continue;
      c.globalAlpha = p.strength * (away[i] ? 0.28 : 0.95 - (0.45 * i) / at.length);
      c.strokeStyle = p.burns?.(i) ? BURN : p.color;
      c.lineWidth = away[i] ? 1.2 : 2.2;
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
    }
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
      shape(c, sign.shape, at.x, at.y, sign.color, ahead ? Math.atan2(ahead.y - at.y, ahead.x - at.x) : undefined);
    }
    if (sign.picked) {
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

/** One flat shape for every kind, so that they can be told apart without colours. */
function shape(c: CanvasRenderingContext2D, kind: Sign["shape"], x: number, y: number, color: string, angle = -Math.PI / 2): void {
  c.save();
  c.translate(x, y);
  c.fillStyle = color;
  c.strokeStyle = color;
  c.lineWidth = 1.6;
  c.shadowColor = "#000";
  c.shadowBlur = 3;
  c.beginPath();
  if (kind === "ship") {
    c.rotate(angle);
    c.moveTo(10, 0);
    c.lineTo(-6, 6);
    c.lineTo(-3, 0);
    c.lineTo(-6, -6);
    c.closePath();
    c.fill();
  } else if (kind === "station") {
    c.rotate(Math.PI / 4);
    c.rect(-5, -5, 10, 10);
    c.stroke();
    c.fillRect(-2, -2, 4, 4);
  } else if (kind === "vessel") c.fillRect(-2.5, -2.5, 5, 5);
  else if (kind === "drone") {
    c.moveTo(0, -5.5);
    c.lineTo(5.5, 0);
    c.lineTo(0, 5.5);
    c.lineTo(-5.5, 0);
    c.closePath();
    c.fill();
  } else if (kind === "missile") {
    c.arc(0, 0, 2.6, 0, 2 * Math.PI);
    c.fill();
  } else {
    c.moveTo(-3, -3);
    c.lineTo(3, 3);
    c.moveTo(3, -3);
    c.lineTo(-3, 3);
    c.stroke();
  }
  c.restore();
}
