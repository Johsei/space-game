// The cockpit's displays, drawn on canvases that the 3D scene shows as screens (AP-16). Every
// painter returns the areas that can be tapped, in shares of the display.
import { Reaction } from "@/core/game";

import type { CockpitData } from "./model";

export interface Zone {
  action: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

const FONT = "system-ui, -apple-system, 'Segoe UI', sans-serif";
const C = {
  back: "#03101a", line: "#1d5876", dim: "#6fa9c4", text: "#d8f3ff", accent: "#53c7ff", good: "#7dffb0", warn: "#ffb547", burn: "#ffa23e",
  red: "#ff6a4a",
};

export type G = CanvasRenderingContext2D;

export function write(g: G, s: string, x: number, y: number, size: number, color: string, weight = 500, align: CanvasTextAlign = "left", most?: number) {
  g.font = `${weight} ${size}px ${FONT}`;
  g.textAlign = align;
  g.textBaseline = "alphabetic";
  g.fillStyle = color;
  // Long names get smaller, not squeezed.
  if (most !== undefined) {
    const w = g.measureText(s).width;
    if (w > most) g.font = `${weight} ${Math.floor((size * most) / w)}px ${FONT}`;
  }
  g.fillText(s, x, y);
}

export function box(g: G, x: number, y: number, w: number, h: number, r: number, fill?: string, stroke?: string, line = 3) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
  if (fill) {
    g.fillStyle = fill;
    g.fill();
  }
  if (stroke) {
    g.strokeStyle = stroke;
    g.lineWidth = line;
    g.stroke();
  }
}

function clear(g: G, w: number, h: number) {
  const f = g.createLinearGradient(0, 0, 0, h);
  f.addColorStop(0, "#06202f");
  f.addColorStop(1, C.back);
  g.fillStyle = f;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = "rgba(83, 199, 255, 0.05)";
  g.lineWidth = 1;
  g.beginPath();
  for (let x = 0; x < w; x += 32) {
    g.moveTo(x, 0);
    g.lineTo(x, h);
  }
  for (let y = 0; y < h; y += 32) {
    g.moveTo(0, y);
    g.lineTo(w, y);
  }
  g.stroke();
}

/** Brackets in the corners: the frame of every display. */
function corners(g: G, w: number, h: number, color: string) {
  g.strokeStyle = color;
  g.lineWidth = 4;
  g.beginPath();
  for (const [x, y, sx, sy] of [[14, 14, 1, 1], [w - 14, 14, -1, 1], [14, h - 14, 1, -1], [w - 14, h - 14, -1, -1]]) {
    g.moveTo(x + 36 * sx, y);
    g.lineTo(x, y);
    g.lineTo(x, y + 36 * sy);
  }
  g.stroke();
}

export const MAIN = { w: 1080, h: 720 };
export const SIDE = { w: 880, h: 720 };
export const STRIP = { w: 1080, h: 72 };

/** The display in the middle: where the voyage stands and what is to be done. */
export function paintMain(g: G, d: CockpitData, blink: boolean): Zone[] {
  const { w, h } = MAIN;
  const zones: Zone[] = [];
  clear(g, w, h);
  const tone = d.alarm ? C.warn : d.preview ? C.good : C.line;
  corners(g, w, h, tone);
  write(g, d.ship.toUpperCase(), 48, 72, 38, C.dim, 700, "left", 560);
  write(g, d.preview ? `VORSCHAU · ${d.clock}` : d.clock, w - 48, 72, 38, d.preview ? C.good : C.dim, 600, "right", 470);
  g.fillStyle = tone;
  g.fillRect(48, 92, w - 96, 3);

  write(g, d.headline.label, 48, 152, 42, C.dim);
  if (d.state) write(g, d.state, w - 48, 152, 42, d.lamps.thrust ? C.burn : C.accent, 600, "right", 460);
  write(g, d.headline.value, 44, 268, 122, C.text, 700, "left", w - 96);
  write(g, d.headline.note, 48, 326, 42, C.text, 500, "left", w - 96);

  const button = (text: string, y: number, color: string, action: string, high = 104, full = false) => {
    box(g, 48, y, w - 96, high, 18, full ? color : "rgba(83, 199, 255, 0.1)", color, 4);
    write(g, text, w / 2, y + high / 2 + 17, 48, full ? "#1c1000" : color, 700, "center", w - 160);
    zones.push({ action, x: 48 / w, y: y / h, w: (w - 96) / w, h: high / h });
  };

  if (d.bar) {
    const y = 362;
    const gap = 6;
    let x = 48;
    for (const p of d.bar.parts) {
      const wide = p.share * (w - 96);
      if (wide > 1) box(g, x, y, Math.max(2, wide - gap), 22, 8, p.burn ? C.burn : "#2b6d92");
      x += wide;
    }
    const at = 48 + d.bar.done * (w - 96);
    g.fillStyle = "rgba(3, 16, 26, 0.62)";
    g.fillRect(48, y - 2, at - 48, 26);
    g.fillStyle = C.good;
    g.beginPath();
    g.moveTo(at, y - 10);
    g.lineTo(at + 17, y + 11);
    g.lineTo(at, y + 32);
    g.lineTo(at - 17, y + 11);
    g.fill();
  }
  const facts = (y: number) => d.facts.forEach(([name, value], i) => {
    const x = 48 + i * ((w - 96) / 3);
    write(g, name, x, y, 34, C.dim);
    write(g, value, x, y + 56, 52, C.text, 650, "left", (w - 96) / 3 - 24);
  });
  if (d.offers.length > 0) {
    const wide = (w - 96 - 40) / 3;
    d.offers.forEach((o, i) => {
      const x = 48 + i * (wide + 20);
      box(g, x, 366, wide, 186, 16, o.selected ? "rgba(83, 199, 255, 0.24)" : "rgba(83, 199, 255, 0.06)", o.selected ? C.accent : C.line, o.selected ? 6 : 3);
      write(g, o.title, x + 24, 422, 42, o.possible ? C.text : C.dim, 700, "left", wide - 48);
      write(g, o.time, x + 24, 480, 42, o.possible ? C.accent : C.warn, 600, "left", wide - 48);
      write(g, o.cost, x + 24, 530, 36, C.dim, 500, "left", wide - 48);
      if (o.possible) zones.push({ action: `offer:${o.key}`, x: x / w, y: 366 / h, w: wide / w, h: 186 / h });
    });
    write(g, d.leverReady ? "Zum Ablegen Hebel nach vorn ziehen" : "Wähle ein Angebot", w / 2, 616, 42, C.good, 600, "center", w - 96);
    write(g, "Einzelheiten", w / 2, 676, 36, C.dim, 600, "center");
    zones.push({ action: "open:departure", x: 0.2, y: 630 / h, w: 0.6, h: 80 / h });
  } else if (d.alarm) {
    box(g, 48, 414, w - 96, 256, 20, blink ? "rgba(255, 181, 71, 0.2)" : "rgba(255, 181, 71, 0.07)", C.warn, 5);
    write(g, `Noch ${d.alarm.left}`, 84, 474, 40, C.warn, 700);
    write(g, d.alarm.title, 84, 540, 56, C.text, 700, "left", w - 168);
    write(g, "Antippen und entscheiden", 84, 618, 44, C.warn, 700);
    zones.push({ action: "open:decision", x: 48 / w, y: 414 / h, w: (w - 96) / w, h: 256 / h });
  } else if (d.bar) {
    facts(450);
    if (d.opens) button(d.opens.text, 564, C.accent, `open:${d.opens.action}`);
    else if (d.next) {
      write(g, "Als Nächstes", 48, 602, 34, C.dim);
      write(g, d.next, 48, 662, 52, C.accent, 650, "left", w - 96);
    }
  } else {
    facts(410);
    if (d.opens) button(d.opens.text, 544, d.news ? C.good : C.accent, `open:${d.opens.action}`, 120);
  }
  return zones;
}

/** Ship and crew, left. */
export function paintShip(g: G, d: CockpitData): Zone[] {
  const { w, h } = SIDE;
  clear(g, w, h);
  corners(g, w, h, C.line);
  write(g, "SCHIFF UND CREW", 48, 76, 38, C.dim, 700);
  // The tank as a ring
  const cx = 210;
  const cy = 262;
  g.lineWidth = 34;
  g.strokeStyle = "#0d3448";
  g.beginPath();
  g.arc(cx, cy, 124, 0.75 * Math.PI, 2.25 * Math.PI);
  g.stroke();
  g.strokeStyle = d.tank.share < 0.2 ? C.warn : C.accent;
  g.beginPath();
  g.arc(cx, cy, 124, 0.75 * Math.PI, (0.75 + 1.5 * Math.min(1, Math.max(0.001, d.tank.share))) * Math.PI);
  g.stroke();
  write(g, `${Math.round(d.tank.share * 100)} %`, cx, cy + 20, 68, C.text, 700, "center");
  write(g, "Tank", cx, cy + 118, 34, C.dim, 500, "center");
  write(g, "Reaktionsmasse", 400, 160, 34, C.dim);
  write(g, `${d.tank.text} von ${d.tank.of}`, 400, 212, 44, C.text, 650, "left", w - 448);
  d.hold.forEach(([name, value], i) => {
    write(g, name, 400, 278 + i * 92, 34, C.dim);
    write(g, value, 400, 326 + i * 92, 44, C.text, 650, "left", w - 448);
  });
  d.crew.forEach((c, i) => {
    const y = 496 + i * 72;
    write(g, c.name, 48, y, 44, C.text, 650, "left", 240);
    box(g, 310, y - 28, 250, 22, 8, "#0d3448");
    box(g, 310, y - 28, 250 * c.share, 22, 8, c.tone === "good" ? C.good : C.warn);
    write(g, c.state, w - 48, y, 38, c.tone === "good" ? C.good : C.warn, 600, "right", 240);
  });
  return [];
}

/** A contact on the scope: across and along the nose, both -1..1. */
export interface Blip {
  id: number;
  x: number;
  y: number;
}

/** Other ships around the own one, right. */
export function paintScope(g: G, d: CockpitData, blips: readonly Blip[], sweep: number): Zone[] {
  const { w, h } = SIDE;
  clear(g, w, h);
  corners(g, w, h, C.line);
  write(g, "UMGEBUNG", 48, 76, 38, C.dim, 700);
  write(g, `${d.underWay} Schiffe unterwegs`, w - 48, 76, 36, C.dim, 500, "right", 460);
  const cx = 250;
  const cy = 330;
  const r = 196;
  g.lineWidth = 2;
  g.strokeStyle = C.line;
  for (const k of [1 / 3, 2 / 3, 1]) {
    g.beginPath();
    g.arc(cx, cy, r * k, 0, 2 * Math.PI);
    g.stroke();
  }
  g.beginPath();
  g.moveTo(cx - r, cy);
  g.lineTo(cx + r, cy);
  g.moveTo(cx, cy - r);
  g.lineTo(cx, cy + r);
  g.stroke();
  const a = sweep * 2 * Math.PI;
  const f = g.createConicGradient(a, cx, cy);
  f.addColorStop(0, "rgba(125, 255, 176, 0)");
  f.addColorStop(0.82, "rgba(125, 255, 176, 0)");
  f.addColorStop(1, "rgba(125, 255, 176, 0.32)");
  g.fillStyle = f;
  g.beginPath();
  g.arc(cx, cy, r, 0, 2 * Math.PI);
  g.fill();
  g.fillStyle = C.good;
  g.beginPath();
  g.moveTo(cx, cy - 18);
  g.lineTo(cx + 12, cy + 14);
  g.lineTo(cx - 12, cy + 14);
  g.fill();
  const names = new Map(d.contacts.map((c, i) => [c.id, i + 1]));
  for (const b of blips) {
    const x = cx + b.x * r;
    const y = cy - b.y * r;
    const n = names.get(b.id);
    g.fillStyle = n ? C.warn : C.dim;
    g.beginPath();
    g.arc(x, y, n ? 9 : 5, 0, 2 * Math.PI);
    g.fill();
    if (n) write(g, String(n), x + 14, y + 12, 32, C.warn, 700);
  }
  write(g, "Voraus oben, Abstand gestaucht", cx, 584, 28, C.dim, 500, "center", 440);
  d.contacts.forEach((c, i) => {
    const y = 168 + i * 112;
    write(g, `${i + 1}  ${c.name}`, 490, y, 40, C.text, 650, "left", w - 538);
    write(g, c.note, 530, y + 46, 36, C.dim, 500, "left", w - 578);
  });
  if (d.contacts.length === 0) write(g, "Niemand in Reichweite", 490, 330, 36, C.dim, 500, "left", w - 538);
  return [];
}

/** The row of lamps under the window. */
export function paintLamps(g: G, d: CockpitData, blink: boolean): void {
  const { w, h } = STRIP;
  g.fillStyle = "#04090d";
  g.fillRect(0, 0, w, h);
  const l = d.lamps;
  const list: [string, boolean, string][] = [
    ["SCHUB", l.thrust, C.burn], ["SCHWERELOS", l.weightless, C.accent], ["WENDE", l.turning, C.burn],
    ["DOCK", l.docked, C.good], ["BERICHT", l.news, C.good], ["FRAGE", l.asks && blink, C.warn],
  ];
  const wide = w / list.length;
  list.forEach(([text, on, color], i) => {
    box(g, i * wide + 7, 9, wide - 14, h - 18, 8, on ? color : "#0a1a24");
    write(g, text, (i + 0.5) * wide, h / 2 + 10, 26, on ? "#0b0700" : "#2f5a70", 800, "center", wide - 24);
  });
}

export const ORDER_NAMES = ["Technik", "Funde", "Funk", "Leute", "Fremde"];
export const ORDER_COLOR: Record<Reaction, string> = {
  [Reaction.Ask]: C.accent, [Reaction.Safe]: C.good, [Reaction.Bold]: C.warn,
};
const ORDER_SHORT: Record<Reaction, string> = {
  [Reaction.Ask]: "fragen", [Reaction.Safe]: "sicher", [Reaction.Bold]: "zugreifen",
};

/** The plate above the switches of the standing orders. */
export function paintOrders(g: G, w: number, h: number, orders: readonly Reaction[]): void {
  g.fillStyle = "#04090d";
  g.fillRect(0, 0, w, h);
  const wide = w / orders.length;
  orders.forEach((r, i) => {
    write(g, ORDER_NAMES[i], (i + 0.5) * wide, 46, 40, C.text, 700, "center", wide - 12);
    write(g, ORDER_SHORT[r], (i + 0.5) * wide, 92, 36, ORDER_COLOR[r], 700, "center", wide - 12);
  });
}
