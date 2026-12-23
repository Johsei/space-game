// The orbit as lines over the picture of the whole Earth (AP-20). The core gives the path and
// its lowest and highest point (sim::sortie::orbit); this file only draws them.
import * as THREE from "three/webgpu";

import type { SortieOrbit } from "@/core/sortie";
import type { Vector } from "@/core/pilot";
import { duration } from "@/flight/words";

const vec = (v: Vector) => new THREE.Vector3(v.x, v.y, v.z);
const PATH = "#8fe3ff";
const BURN = "#ff6a55";
const STATION = "#ffd76a";
const LOW = "#9db4ff";

export interface MapData {
  orbit: SortieOrbit;
  ship: Vector;
  /** Hochwacht from the Earth's centre. */
  station: THREE.Vector3;
  /** Nose of the ship, length 1. */
  nose: THREE.Vector3;
  /** Height in m where heat begins. */
  burnHeight: number;
}

export interface MapEye {
  camera: THREE.PerspectiveCamera;
  /** Camera from the Earth's centre, m. */
  at: THREE.Vector3;
  /** Camera units per metre. */
  scale: number;
  /** Radius of the Earth, m. */
  radius: number;
}

export function drawOrbit(c: CanvasRenderingContext2D, w: number, h: number, eye: MapEye, d: MapData): void {
  const { camera, at, scale, radius } = eye;
  c.clearRect(0, 0, w, h);
  c.lineCap = "round";
  c.textAlign = "center";
  c.font = "600 12px system-ui, -apple-system, sans-serif";

  /** Whether the Earth stands between the camera and this point. */
  const hidden = (p: THREE.Vector3) => {
    const way = p.clone().sub(at);
    const long = way.length();
    way.divideScalar(long);
    const along = -at.dot(way);
    return along > 0 && along < long && at.lengthSq() - along * along < radius * radius * 0.998;
  };
  const spot = (p: THREE.Vector3) => {
    const q = p.clone().sub(at).multiplyScalar(scale);
    const behind = q.clone().applyQuaternion(camera.quaternion.clone().invert()).z >= 0;
    q.project(camera);
    return behind ? undefined : { x: ((q.x + 1) * w) / 2, y: ((1 - q.y) * h) / 2 };
  };

  // The path, in pieces: dashed and faint behind the Earth, red where it dips into the air
  const pts = d.orbit.points.map(vec);
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [spot(pts[i - 1]), spot(pts[i])];
    if (!a || !b) continue;
    const away = hidden(pts[i]);
    const low = pts[i].length() - radius;
    if (low < 0) break;
    c.globalAlpha = away ? 0.28 : 0.95 - (0.45 * i) / pts.length;
    c.strokeStyle = low < d.burnHeight ? BURN : PATH;
    c.lineWidth = away ? 1.2 : 2.4;
    if (away && i % 2) continue;
    c.beginPath();
    c.moveTo(a.x, a.y);
    c.lineTo(b.x, b.y);
    c.stroke();
  }
  c.globalAlpha = 1;
  c.shadowColor = "#000";
  c.shadowBlur = 4;

  const ship = vec(d.ship);
  const placed: { x: number; y: number }[] = [];
  /** Words beside a point, away from the Earth's middle and from the words before. */
  const words = (p: { x: number; y: number }, lines: string[], color: string) => {
    const mid = spot(new THREE.Vector3()) ?? { x: w / 2, y: h / 2 };
    const long = Math.hypot(p.x - mid.x, p.y - mid.y) || 1;
    let x = p.x + ((p.x - mid.x) / long) * 34;
    let y = p.y + ((p.y - mid.y) / long) * 30;
    x = Math.min(w - 62, Math.max(62, x));
    y = Math.min(h - 40, Math.max(30, y));
    while (placed.some((o) => Math.abs(o.x - x) < 110 && Math.abs(o.y - y) < 32)) y += 34;
    placed.push({ x, y });
    const wide = Math.max(...lines.map((t) => c.measureText(t).width)) + 14;
    c.fillStyle = "rgba(6, 10, 24, 0.72)";
    c.beginPath();
    c.roundRect(x - wide / 2, y - lines.length * 7.5 - 3, wide, lines.length * 15 + 6, 7);
    c.fill();
    c.fillStyle = color;
    lines.forEach((t, i) => c.fillText(t, x, y + (i - (lines.length - 1) / 2) * 15 + 4));
  };
  const height = (m: number) => `${Math.round(m / 1000).toLocaleString("de-DE")} km`;
  const { lowM, highM } = d.orbit;
  // On a circle neither point means anything.
  const round = highM !== undefined && highM - lowM < 2000;
  const low = spot(vec(d.orbit.lowAt));
  if (low && lowM > 0 && !round) {
    ring(c, low.x, low.y, 5, lowM < d.burnHeight ? BURN : LOW);
    words(low, [`Tiefster ${height(lowM)}`, duration(d.orbit.toLowS)], lowM < d.burnHeight ? BURN : LOW);
  }
  const high = d.orbit.highAt && spot(vec(d.orbit.highAt));
  if (high && !round) {
    ring(c, high.x, high.y, 5, LOW);
    words(high, [`Höchster ${height(highM!)}`, duration(d.orbit.toHighS!)], LOW);
  }
  const station = spot(d.station);
  if (station) {
    c.globalAlpha = hidden(d.station) ? 0.4 : 1;
    c.fillStyle = STATION;
    c.save();
    c.translate(station.x, station.y);
    c.rotate(Math.PI / 4);
    c.fillRect(-4, -4, 8, 8);
    c.restore();
    if (d.station.distanceTo(ship) > 0.03 * radius) words(station, ["Hochwacht"], STATION);
    c.globalAlpha = 1;
  }
  const me = spot(ship);
  if (me) {
    // A triangle that points where the nose does, as seen from here
    const tip = spot(ship.clone().addScaledVector(d.nose, radius * 0.1));
    const angle = tip ? Math.atan2(tip.y - me.y, tip.x - me.x) : 0;
    c.save();
    c.translate(me.x, me.y);
    c.rotate(angle);
    c.fillStyle = "#fff";
    c.beginPath();
    c.moveTo(11, 0);
    c.lineTo(-6, 6.5);
    c.lineTo(-3, 0);
    c.lineTo(-6, -6.5);
    c.fill();
    c.restore();
  }
  c.shadowBlur = 0;
}

function ring(c: CanvasRenderingContext2D, x: number, y: number, r: number, color: string): void {
  c.strokeStyle = color;
  c.lineWidth = 2;
  c.beginPath();
  c.arc(x, y, r, 0, 2 * Math.PI);
  c.stroke();
}
