// The displays of the bridges in flight, drawn on canvases that the 3D scene shows as screens
// (AP-33). Sizes are for a canvas of 1080 × 720; the caller scales.
import { box, type G, write } from "@/cockpit/paint";
import type { BlipKind, BridgeData } from "@/flight/bridge-data";

/** Colours of a ship's displays: every class has its own hand. */
export interface Ink {
  back: string;
  top: string;
  line: string;
  dim: string;
  text: string;
  accent: string;
}

export const GOOD = "#7dffb0";
export const WARN = "#ffb547";
export const RED = "#ff6a4a";

export type ScreenKey = "flight" | "ship" | "scope" | "orbit" | "near" | "lamps";
export const W = 1080;
export const H = 720;

type Painter = (g: G, d: BridgeData, c: Ink, time: number) => void;

function ground(g: G, c: Ink, title: string, note = "", tone = c.line): void {
  const f = g.createLinearGradient(0, 0, 0, H);
  f.addColorStop(0, c.top);
  f.addColorStop(1, c.back);
  g.fillStyle = f;
  g.fillRect(0, 0, W, H);
  g.strokeStyle = tone;
  g.lineWidth = 5;
  g.beginPath();
  for (const [x, y, sx, sy] of [[16, 16, 1, 1], [W - 16, 16, -1, 1], [16, H - 16, 1, -1], [W - 16, H - 16, -1, -1]]) {
    g.moveTo(x + 40 * sx, y);
    g.lineTo(x, y);
    g.lineTo(x, y + 40 * sy);
  }
  g.stroke();
  write(g, title, 52, 80, 42, c.dim, 700, "left", 560);
  if (note) write(g, note, W - 52, 80, 42, tone === c.line ? c.dim : tone, 700, "right", 440);
  g.fillStyle = tone;
  g.fillRect(52, 102, W - 104, 3);
}

const arc = (g: G, x: number, y: number, r: number, a = 0, b = 2 * Math.PI) => {
  g.beginPath();
  g.arc(x, y, r, a, b);
};

const flight: Painter = (g, d, c, time) => {
  const blink = time % 1 < 0.55;
  const tone = d.threat ? RED : d.alarm ? (d.alarm.bad ? RED : WARN) : c.line;
  ground(g, c, d.ship.toUpperCase(), d.docked ? `An ${d.docked}` : d.state, tone);
  const [speed, unit] = d.speed.split(" ");
  write(g, speed, 52, 262, 150, c.text, 700, "left", 430);
  write(g, unit, 56, 318, 46, c.accent, 700);
  write(g, d.against, 170, 318, 38, c.dim, 500, "left", 320);
  if (d.dock) dockGauge(g, d, d.dock, c);
  else {
    write(g, "Ziel", 560, 168, 38, c.dim);
    write(g, d.goal, 560, 232, 62, c.text, 700, "left", W - 612);
    write(g, d.distance, 560, 318, 74, c.accent, 700, "left", W - 612);
    if (d.closing) write(g, `Annäherung ${d.closing}`, 560, 376, 38, c.dim, 500, "left", W - 612);
  }
  write(g, "Höhe", 52, 400, 38, c.dim);
  write(g, d.height, 52, 462, 60, c.text, 650, "left", 440);
  // The main engine: how hard it pushes
  write(g, "Schub", 52, 540, 38, c.dim);
  write(g, `${d.push.toFixed(1).replace(".", ",")} g`, 480, 540, 44, d.push > 0.05 ? "#ffa23e" : c.dim, 700, "right");
  box(g, 52, 560, 430, 26, 9, "rgba(255,255,255,0.08)");
  if (d.engine > 0.01) box(g, 52, 560, Math.max(18, 430 * Math.min(1, d.engine)), 26, 9, "#ffa23e");
  const text = d.threat ? `${d.threat.count} Lenkwaffe${d.threat.count > 1 ? "n" : ""}${d.threat.inS === undefined ? "" : ` · ${Math.max(0, d.threat.inS).toFixed(0)} s`}`
    : d.alarm?.text;
  if (text) {
    box(g, 40, 616, W - 80, 76, 14, blink ? tone : "rgba(0,0,0,0.4)", tone, 4);
    write(g, text, W / 2, 668, 44, blink ? "#160500" : tone, 750, "center", W - 130);
  } else write(g, d.threatened ? "Gefechtsbereit" : "Alle Systeme klar", W / 2, 668, 44, d.threatened ? WARN : GOOD, 650, "center");
};

function dockGauge(g: G, d: BridgeData, p: NonNullable<BridgeData["dock"]>, c: Ink): void {
  const [x, y, r] = [800, 356, 206];
  g.lineWidth = 3;
  g.strokeStyle = c.line;
  for (const k of [1, 0.5]) {
    arc(g, x, y, r * k);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(x - r, y);
  g.lineTo(x + r, y);
  g.moveTo(x, y - r);
  g.lineTo(x, y + r);
  g.stroke();
  g.lineWidth = 6;
  g.strokeStyle = GOOD;
  arc(g, x, y, Math.max(16, Math.min(r, p.ring * r)));
  g.stroke();
  g.fillStyle = p.offsetOk ? GOOD : WARN;
  arc(g, x + p.x * (r - 14), y - p.y * (r - 14), 17);
  g.fill();
  write(g, d.distance, x - r + 6, 158, 46, c.text, 700, "left", 200);
  write(g, d.closing, x + r - 6, 158, 40, p.speedOk ? GOOD : WARN, 650, "right", 200);
  write(g, `Winkel ${Math.round((p.angle * 180) / Math.PI)}°`, x, y + r + 44, 38, p.angleOk ? GOOD : WARN, 600, "center");
}

const ship: Painter = (g, d, c) => {
  ground(g, c, "SCHIFF", d.hull < 0.35 ? "Schwer beschädigt" : d.hull < 0.98 ? "Beschädigt" : "Unbeschädigt", d.hull < 0.35 ? RED : c.line);
  silhouette(g, d, 330, 170);
  const bar = (name: string, x: number, y: number, v: number, low: boolean, text = `${Math.round(v * 100)} %`) => {
    write(g, name, x, y, 38, c.dim);
    write(g, text, x + 450, y, 44, low ? WARN : c.text, 700, "right");
    box(g, x, y + 18, 450, 24, 8, "rgba(255,255,255,0.08)");
    if (v > 0.01) box(g, x, y + 18, Math.max(16, 450 * Math.min(1, v)), 24, 8, low ? WARN : c.accent);
  };
  bar("Hülle", 52, 430, d.hull, d.hull < 0.35);
  bar("Tank", 52, 530, d.tank, d.tank < 0.2);
  bar("Crew", 52, 630, d.crew, d.crew < 0.4);
  if (d.guns) bar("Nahabwehr heiß", 578, 430, d.guns.heat, d.guns.heat > 0.7, d.guns.on ? undefined : "aus");
  else {
    write(g, "Waffen", 578, 430, 38, c.dim);
    write(g, "gesichert", 1028, 430, 44, GOOD, 700, "right");
  }
  const count = (name: string, y: number, n: number, most: number, color: string, part = 0, more = "") => {
    write(g, name, 578, y, 38, c.dim);
    for (let i = 0; i < most; i++) box(g, 578 + i * (450 / most), y + 18, 450 / most - 8, 24, 6, i < n ? color : "rgba(255,255,255,0.08)");
    // The one that is being loaded
    if (part > 0.05 && n < most) box(g, 578 + n * (450 / most), y + 18, Math.max(6, (450 / most - 8) * part), 24, 6, c.dim);
    write(g, `${n}${more}`, 1028, y, 44, n > 0 ? c.text : WARN, 700, "right");
  };
  count("Lenkwaffen", 530, d.tubes, d.most.tubes, c.accent, d.loading, ` + ${d.stock}`);
  count("Köder", 630, d.decoys, d.most.decoys, "#ffa23e");
};

/** The ship from the side, nose to the right, 420 wide; what is hit glows. */
const OUTLINE: Record<number, [number, number][][]> = {
  // Kestrel
  0: [
    [[210, 0], [196, -12], [176, -22], [120, -26], [112, -16], [112, 16], [120, 26], [176, 22], [196, 12]],
    [[104, -44], [20, -44], [20, -8], [104, -8]], [[104, 8], [20, 8], [20, 44], [104, 44]],
    [[14, -6], [-150, -6], [-150, 6], [14, 6]], [[4, -30], [-80, -30], [-80, -10], [4, -10]], [[4, 10], [-80, 10], [-80, 30], [4, 30]],
    [[-150, -20], [-176, -20], [-210, -34], [-210, 34], [-176, 20], [-150, 20]],
  ],
  // Heron
  1: [
    [[210, -3], [172, -8], [168, 6], [110, 9], [0, 11], [-150, 11], [-150, -8], [100, -8], [172, -5]],
    [[112, -13], [36, -54], [-56, -56], [-66, -30], [-140, -24], [-140, -10], [112, -10]],
    [[66, 12], [4, 38], [-54, 38], [-104, 14], [-104, 12]], [[-152, -22], [-176, -26], [-210, -20], [-210, 20], [-176, 26], [-152, 22]],
  ],
  // Albatross
  2: [
    [[210, -10], [176, -24], [96, -28], [-120, -30], [-120, -20], [0, -16], [96, -14], [180, -8]],
    [[128, -30], [98, -60], [38, -62], [4, -31]], [[-14, -31], [-22, -52], [-94, -50], [-100, -31]], [[-108, -31], [-118, -47], [-170, -47], [-206, -29]],
    [[160, -8], [52, -10], [40, 2], [52, 8], [152, 6]], [[120, 58], [56, 48], [20, 20], [-48, 20], [-62, 56], [-60, 70], [120, 70]],
    [[-122, -16], [-180, -12], [-210, -22], [-210, 20], [-180, 10], [-122, 14]],
  ],
};

function silhouette(g: G, d: BridgeData, x: number, y: number): void {
  const color = d.hull < 0.35 ? RED : d.hull < 0.7 ? WARN : GOOD;
  g.save();
  g.translate(x + 210, y + 80);
  g.scale(1.5, 1.35);
  g.lineWidth = 2.4;
  g.strokeStyle = color;
  g.fillStyle = color;
  for (const part of OUTLINE[d.model] ?? OUTLINE[0]) {
    g.beginPath();
    part.forEach(([a, b], i) => (i ? g.lineTo(a, b) : g.moveTo(a, b)));
    g.closePath();
    g.globalAlpha = 0.16;
    g.fill();
    g.globalAlpha = 1;
    g.stroke();
  }
  g.restore();
}

const BLIP: Record<BlipKind, [string, number]> = {
  station: ["#7fc8ff", 13], goal: ["#ffd76a", 16], vessel: ["#b9c6d8", 8], friend: [GOOD, 13], foe: [RED, 14], missile: [RED, 9], drone: [WARN, 11], pod: ["#ff7ad9", 13],
};

const scope: Painter = (g, d, c, time) => {
  ground(g, c, "UMGEBUNG", d.range, d.threatened ? RED : c.line);
  const [x, y, r] = [W / 2, 410, 282];
  g.lineWidth = 2.5;
  g.strokeStyle = c.line;
  for (const k of [0.33, 0.67, 1]) {
    arc(g, x, y, r * k);
    g.stroke();
  }
  g.beginPath();
  for (let i = 0; i < 12; i++) {
    const a = (i * Math.PI) / 6;
    g.moveTo(x + Math.sin(a) * r * 0.33, y - Math.cos(a) * r * 0.33);
    g.lineTo(x + Math.sin(a) * r, y - Math.cos(a) * r);
  }
  g.globalAlpha = 0.45;
  g.stroke();
  g.globalAlpha = 1;
  const f = g.createConicGradient((time / 5) * 2 * Math.PI, x, y);
  f.addColorStop(0, "rgba(125,255,176,0)");
  f.addColorStop(0.8, "rgba(125,255,176,0)");
  f.addColorStop(1, "rgba(125,255,176,0.3)");
  g.fillStyle = f;
  arc(g, x, y, r);
  g.fill();
  g.fillStyle = c.text;
  g.beginPath();
  g.moveTo(x, y - 22);
  g.lineTo(x + 15, y + 17);
  g.lineTo(x - 15, y + 17);
  g.fill();
  for (const b of d.blips) {
    const [color, s] = BLIP[b.kind];
    const [px, py] = [x + b.x * r, y - b.y * r];
    g.fillStyle = g.strokeStyle = color;
    if (b.kind === "station" || b.kind === "goal") {
      g.lineWidth = 5;
      g.strokeRect(px - s, py - s, 2 * s, 2 * s);
      continue;
    }
    // Pointing up or down: above or below the ship
    g.beginPath();
    g.moveTo(px, py + (b.above ? -s : s) * 1.3);
    g.lineTo(px + s, py + (b.above ? s : -s) * 0.7);
    g.lineTo(px - s, py + (b.above ? s : -s) * 0.7);
    g.fill();
  }
  write(g, "Bug oben", 52, H - 44, 34, c.dim);
  write(g, `${d.near.length ? d.near.length : "keine"} in der Nähe`, W - 52, H - 44, 34, c.dim, 500, "right");
};

const orbit: Painter = (g, d, c) => {
  const o = d.orbit;
  ground(g, c, "UMLAUFBAHN", o?.burns ? "Trifft die Luft" : "", o?.burns ? WARN : c.line);
  if (!o) return;
  const most = Math.min(6, Math.max(1.15, ...o.path.map(([a, b]) => Math.hypot(a, b))));
  const [x, y, r] = [370, 410, 268 / most];
  const f = g.createRadialGradient(x - r * 0.4, y - r * 0.4, r * 0.1, x, y, r);
  f.addColorStop(0, "#2f6fa8");
  f.addColorStop(0.8, "#143a60");
  f.addColorStop(1, "#0a2038");
  g.fillStyle = f;
  arc(g, x, y, r);
  g.fill();
  g.strokeStyle = c.dim;
  g.lineWidth = 2;
  g.stroke();
  g.strokeStyle = o.burns ? WARN : c.accent;
  g.lineWidth = 6;
  g.beginPath();
  o.path.forEach(([a, b], i) => (i ? g.lineTo(x + a * r, y - b * r) : g.moveTo(x + a * r, y - b * r)));
  g.stroke();
  g.fillStyle = GOOD;
  arc(g, x + o.ship[0] * r, y - o.ship[1] * r, 15);
  g.fill();
  [["Höchster Punkt", o.high], ["Tiefster Punkt", o.low], ["Ein Umlauf", o.period], ["Höhe jetzt", d.height]].forEach(([name, value], i) => {
    write(g, name, 706, 180 + i * 130, 36, c.dim);
    write(g, value, 706, 238 + i * 130, 54, i === 1 && o.burns ? WARN : c.text, 700, "left", W - 750);
  });
};

const near: Painter = (g, d, c) => {
  ground(g, c, "VERKEHR", d.near.length ? "" : "Niemand da");
  d.near.forEach((n, i) => {
    const y = 172 + i * 78;
    const [color] = BLIP[n.kind];
    if (i % 2 === 0) box(g, 40, y - 48, W - 80, 70, 10, "rgba(255,255,255,0.035)");
    box(g, 60, y - 28, 14, 32, 4, color);
    write(g, n.name, 96, y, 46, n.kind === "foe" ? RED : c.text, 650, "left", 470);
    write(g, n.note, W - 62, y, 38, c.dim, 500, "right", 430);
  });
};

/** Lamps: what they say, whether they are lit, and their colour. */
const lit = (d: BridgeData, time: number): [string, boolean, string][] => {
  const blink = time % 0.7 < 0.4;
  return [
    ["SCHUB", d.push > 0.05, "#ffa23e"], ["AUTO", d.state === "Autopilot" || d.state === "Andockhilfe", "#53c7ff"], ["DOCK", d.docked !== undefined, GOOD],
    ["WAFFEN", d.guns !== undefined, WARN], ["RAKETE", d.threat !== undefined && blink, RED], ["HÜLLE", d.hull < 0.5 && blink, RED],
  ];
};
/** The row of lamps under the window; the canvas is 1080 × 72. */
const lamps: Painter = (g, d, _c, time) => {
  g.fillStyle = "#04070a";
  g.fillRect(0, 0, W, 72);
  const list = lit(d, time);
  const wide = W / list.length;
  list.forEach(([text, on, color], i) => {
    box(g, i * wide + 7, 9, wide - 14, 54, 8, on ? color : "#10181f");
    write(g, text, (i + 0.5) * wide, 46, 28, on ? "#0b0700" : "#46606e", 800, "center", wide - 26);
  });
};

/** What a display would say, for those that say the same for long: painted and handed over only when that changes. */
export const SAYS: Partial<Record<ScreenKey, (d: BridgeData, time: number) => string>> = {
  lamps: (d, time) => lit(d, time).map(([, on]) => Number(on)).join(""),
  ship: (d) => [
    d.model, ...[d.hull, d.tank, d.crew, d.guns?.heat ?? -1].map((v) => Math.round(v * 200)), d.guns?.on, d.tubes, d.stock, Math.round(10 * (d.loading ?? 0)), d.decoys, d.most.tubes, d.most.decoys,
  ].join(),
  near: (d) => d.near.map((n) => `${n.name} ${n.note} ${n.kind}`).join(),
};

export const PAINT: Record<ScreenKey, Painter> = { flight, ship, scope, orbit, near, lamps };
