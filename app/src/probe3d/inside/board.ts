// Signs over doors and pictures on screens that never change: all of a ship or station on one canvas,
// so that they cost one draw (AP-41).
import { texture, uv } from "three/tsl";
import * as THREE from "three/webgpu";

import { box, type G, write } from "@/cockpit/paint";

import type { Ink } from "../bridge/paint";

const SIDE = 1024;
const LINE = 64;
/** So many different signs find room. */
const ROWS = 9;
/** Pictures: three in a row below the signs. */
const PICTURE = { w: 340, h: 224 };
const TOP = SIDE - 2 * PICTURE.h;

type Paint = (g: G, c: Ink) => void;

const frameOf = (g: G, c: Ink, title: string) => {
  box(g, 0, 0, PICTURE.w, PICTURE.h, 0, c.back);
  write(g, title, 14, 26, 17, c.dim, 700);
  box(g, 14, 36, PICTURE.w - 28, 2, 0, c.line);
};

/** What is on the screens: air and power, the orbit, the traffic, a curve, a list, the deck. */
const PICTURES: Paint[] = [
  (g, c) => {
    frameOf(g, c, "LUFT UND STROM");
    [["O₂", 0.82], ["CO₂", 0.3], ["Druck", 0.94], ["Netz", 0.7], ["Wärme", 0.52]].forEach(([name, x], i) => {
      const y = 62 + i * 32;
      write(g, name as string, 14, y + 14, 16, c.text);
      box(g, 90, y, 230, 16, 5, "rgba(255,255,255,0.09)");
      box(g, 90, y, 230 * (x as number), 16, 5, i === 1 ? "#ffb547" : c.accent);
    });
  },
  (g, c) => {
    frameOf(g, c, "UMLAUFBAHN");
    g.strokeStyle = c.accent;
    g.fillStyle = "#2f6fa8";
    g.beginPath();
    g.arc(170, 130, 50, 0, 7);
    g.fill();
    for (const [r, t] of [[66, 0.5], [78, 0.18], [88, 0.18]]) {
      g.globalAlpha = t * 1.6;
      g.lineWidth = 3;
      g.beginPath();
      g.ellipse(170, 130, r * 1.5, r * 0.86, 0.3, 0, 7);
      g.stroke();
    }
    g.globalAlpha = 1;
    box(g, 262, 146, 10, 10, 5, c.text);
  },
  (g, c) => {
    frameOf(g, c, "VERKEHR");
    ["Long Mary", "Wren", "Pelican", "Dunlin", "Sandpiper"].forEach((n, i) => {
      write(g, n, 14, 66 + i * 32, 17, c.text, 600);
      write(g, ["8,4 km", "900 m", "21 km", "3,1 km", "angedockt"][i], 326, 66 + i * 32, 17, c.accent, 600, "right");
    });
  },
  (g, c) => {
    frameOf(g, c, "SPANNUNG");
    g.lineWidth = 3;
    for (const [n, color] of [[0, c.accent], [1, c.dim], [2, "#7dffb0"]] as const) {
      g.strokeStyle = color;
      g.beginPath();
      for (let x = 0; x <= 312; x += 4) g.lineTo(14 + x, 120 + n * 26 + 18 * Math.sin(x / (17 + 9 * n) + n) * Math.sin(x / 61 + n));
      g.stroke();
    }
  },
  (g, c) => {
    frameOf(g, c, "LIEGEPLÄTZE");
    for (let i = 0; i < 8; i++) {
      const [x, y] = [14 + (i % 4) * 80, 56 + Math.floor(i / 4) * 80];
      box(g, x, y, 70, 68, 8, i % 3 === 1 ? c.accent : "rgba(255,255,255,0.08)");
      write(g, String(i + 1), x + 35, y + 44, 28, i % 3 === 1 ? c.back : c.dim, 700, "center");
    }
  },
  (g, c) => {
    frameOf(g, c, "HEUTE");
    ["06:00  Wachwechsel", "09:30  Fracht an 4", "13:00  Kantine", "18:15  Filter Deck 2", "21:00  Ruhe"].forEach((t, i) => write(g, t, 14, 66 + i * 32, 17, i === 1 ? c.accent : c.text, 500));
  },
];

export class Board {
  readonly material = new THREE.MeshBasicNodeMaterial();
  private readonly map: THREE.CanvasTexture;
  private readonly g: G;
  private readonly known = new Map<string, number>();

  constructor(private readonly ink: Ink) {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = SIDE;
    this.g = canvas.getContext("2d")!;
    PICTURES.forEach((paint, i) => {
      this.g.save();
      this.g.translate((i % 3) * PICTURE.w, TOP + Math.floor(i / 3) * PICTURE.h);
      paint(this.g, ink);
      this.g.restore();
    });
    this.map = new THREE.CanvasTexture(canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 8;
    this.material.colorNode = texture(this.map, uv()).rgb.mul(1.5);
  }

  private part(x: number, y: number, w: number, h: number, wide: number, high: number): THREE.BufferGeometry {
    const flat = new THREE.PlaneGeometry(wide, high);
    const at = flat.getAttribute("uv");
    for (let i = 0; i < at.count; i++) at.setXY(i, (x + at.getX(i) * w) / SIDE, 1 - (y + (1 - at.getY(i)) * h) / SIDE);
    return flat;
  }

  /** A lit sign `wide` m across, an eighth as high. */
  sign(text: string, wide: number): THREE.BufferGeometry {
    let n = this.known.get(text);
    if (n === undefined) {
      n = this.known.size % (2 * ROWS);
      this.known.set(text, n);
      const [x, y] = [(n % 2) * (SIDE / 2), Math.floor(n / 2) * LINE];
      box(this.g, x, y, SIDE / 2, LINE, 0, this.ink.back);
      box(this.g, x, y + LINE - 5, SIDE / 2, 5, 0, this.ink.accent);
      write(this.g, text, x + SIDE / 4, y + 42, 34, this.ink.text, 700, "center", SIDE / 2 - 30);
      this.map.needsUpdate = true;
    }
    return this.part((n % 2) * (SIDE / 2), Math.floor(n / 2) * LINE, SIDE / 2, LINE, wide, wide / 8);
  }

  /** One of the pictures, `wide` m across. */
  picture(n: number, wide: number): THREE.BufferGeometry {
    const i = n % PICTURES.length;
    return this.part((i % 3) * PICTURE.w, TOP + Math.floor(i / 3) * PICTURE.h, PICTURE.w, PICTURE.h, wide, (wide * PICTURE.h) / PICTURE.w);
  }

  dispose(): void {
    this.map.dispose();
    this.material.dispose();
  }
}
