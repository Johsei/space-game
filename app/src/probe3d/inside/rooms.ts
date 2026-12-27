// The walls, floors and ceilings of ships and stations from inside (AP-41), built for the rooms of a
// plan (layout.ts) from a few kinds of bays. Real sizes in metres, axes as in `layout`.
import * as THREE from "three/webgpu";

import { FurnitureKind, quarterScene, RoomKind } from "@/core/sortie";

import { Kit, type V3 } from "../kit";
import { random } from "../textures";
import type { Board } from "./board";
import { FURNITURE, rail, type RoomKit, type RoomMat } from "./furniture";
import { type Cell, type Layout, local, type Opening, type Portal, rolled, turnedAbout } from "./layout";
import { PIT } from "./rail";

/** What the rooms of one ship or station have in common. */
export interface Taste {
  /** Upper part of the walls, lower part, floor. */
  wall: RoomMat;
  low: RoomMat;
  floor: RoomMat;
  /** Colours of the floor and of the lower walls. */
  deck: string;
  base: string;
  /** Colour of the lamps on ways and where people live. */
  cool: string;
  warm: string;
  /** The hull around the axis of a station: place along it and radius, m. Without one it is right behind the wall. */
  hull?: readonly (readonly [number, number])[] | ((p: THREE.Vector3) => boolean);
}

const { Lock, Corridor, Gallery, Airlock, Lobby, Mess, Quarters, Clinic, Hold, Hall, Office, Park, Garden } = RoomKind;

/** What stands over a door that leads there. */
export const ROOM_NAME: Partial<Record<RoomKind, string>> = {
  [Lock]: "Schleuse", [Airlock]: "Anzüge", [RoomKind.Bridge]: "Brücke", [Lobby]: "Aufzug", [Mess]: "Messe", [Quarters]: "Kabinen",
  [Clinic]: "Krankenstation", [Hold]: "Fracht", [Hall]: "Halle", [Office]: "Leitstand", [Corridor]: "Gang", [Gallery]: "Galerie", [Park]: "Park", [Garden]: "Gärten",
};

type Bay = "plain" | "window" | "locker" | "vent" | "screen" | "pipes" | "art";

/** What the walls of a kind of room are made of, by turns. */
const BAYS: Partial<Record<RoomKind, readonly Bay[]>> = {
  [Lock]: ["plain", "pipes"], [Corridor]: ["plain", "vent", "plain", "locker", "pipes"], [Gallery]: ["window", "window", "plain"],
  [Airlock]: ["locker", "plain", "vent", "screen"], [Lobby]: ["plain", "vent"], [Mess]: ["art", "plain", "locker", "window"], [Quarters]: ["locker", "plain", "art"],
  [Clinic]: ["locker", "screen", "plain"], [Hold]: ["pipes", "plain", "vent"], [Office]: ["window", "window", "screen"], [Hall]: ["plain"], [Garden]: ["pipes", "plain", "vent", "plain"],
};
/** Where people live the light is warm. */
const WARM: readonly RoomKind[] = [Mess, Quarters, Hall, Gallery];
/** Only where the hull outside is near and has windows, too: not in the small ships. */
export const hasWindows = (c: Cell) => !c.blind && (c.kind === Gallery || c.kind === Office || c.kind === Park || (c.kind === Mess && c.half > 4));
/** So long is a bay at most, m. */
const BAY = 2.4;

/** So far before the port ends a lock, m: there is room for its hatch. */
export const PORT_WALL = 0.12;

interface Walls {
  k: RoomKit;
  rnd: () => number;
  board: Board;
  taste: Taste;
  /** Panes of the windows. */
  panes: THREE.BufferGeometry[];
}

/** Farthest that the hull may be behind a window, m. */
const DEEP = 6.5;

/** How far it is from a window through the hull: nothing if too much of the station lies behind it. */
export function depthBehind(hull: Taste["hull"], at: THREE.Vector3, out: THREE.Vector3): number | undefined {
  if (!hull) return 0.3;
  for (let d = 0.3; d <= DEEP; d += 0.1) {
    const p = at.clone().addScaledVector(out, d);
    if (typeof hull === "function") {
      if (!hull(p)) return d;
      continue;
    }
    // The axis of the plan points to -z here.
    const x = -p.z;
    const i = hull.findIndex(([there]) => there >= x);
    if (i <= 0) return d;
    const [[x0, r0], [x1, r1]] = [hull[i - 1], hull[i]];
    if (Math.hypot(p.x, p.y) >= r0 + ((r1 - r0) * (x - x0)) / (x1 - x0)) return d;
  }
  return undefined;
}

/** A piece of wall `w` × `h`: x along it, y up from the floor, z into the room. */
function bay(o: Walls, frame: THREE.Matrix4, kind: Bay, w: number, h: number, deep = 0.3, ends: readonly [boolean, boolean] = [true, true]): void {
  const { k, rnd, taste, board } = o;
  const low = 0.92;
  const top = h - 0.06;
  const n = Math.max(1, Math.round(w / 0.8));
  // Nothing shines through the joints
  if (kind !== "window") k.box("black", w, h, 0.02, [0, h / 2, -0.09]);
  // A recess for the feet with a line of light
  k.box("black", w, 0.12, 0.03, [0, 0.06, -0.05]);
  k.box("strip", w - 0.04, 0.012, 0.012, [0, 0.105, -0.03]);
  k.box(taste.low, w - 0.02, low - 0.14, 0.06, [0, 0.12 + (low - 0.14) / 2, -0.03]);
  for (let i = 1; i < n; i++) {
    const x = (i / n - 0.5) * w;
    k.line("groove", [[x, 0.14, 0.001], [x, low - 0.04, 0.001]], 0.012);
  }
  const band = (y0: number, y1: number, mat: RoomMat) => {
    const rows = Math.max(1, Math.round((y1 - y0) / 1.3));
    for (let j = 0; j < rows; j++) {
      const t = (y1 - y0) / rows;
      if (j > 0) k.line("groove", [[-w / 2, y0 + j * t, -0.009], [w / 2, y0 + j * t, -0.009]], 0.02);
      k.box(mat, w - 0.02, t, 0.05, [0, y0 + (j + 0.5) * t, -0.035], [0, 0, 0], w < 3 && h < 5 ? 0.014 : 0);
    }
  };
  k.box("black", w, 0.09, 0.05, [0, low + 0.05, -0.045]);
  if (w > 0.7 && kind !== "locker") k.within([0, 0, -0.02], [0, 0, 0], () => rail(k, w - 0.16, low + 0.05, 0));
  const from = low + 0.1;
  if (kind === "window" && w > 1.3) {
    const [y0, y1] = [1.12, Math.min(2.45, top - 0.24)];
    const ww = w - 0.44;
    band(y1 + 0.02, top, taste.wall);
    k.box("black", w, h - y1, 0.02, [0, (h + y1) / 2, -0.09]);
    k.box("black", w, y0, 0.02, [0, y0 / 2, -0.09]);
    k.box(taste.wall, w, y0 - from, 0.05, [0, (y0 + from) / 2, -0.035]);
    for (const s of [1, -1]) {
      k.box(taste.wall, (w - ww) / 2, y1 - y0 + 0.2, 0.05, [s * (w + ww) / 4, (y0 + y1) / 2 + 0.05, -0.035]);
      // A deep frame: the hull is thick
      k.box("black", 0.05, y1 - y0, 0.26, [s * ww / 2, (y0 + y1) / 2, -0.12]);
    }
    k.box("black", ww, 0.05, 0.26, [0, y1, -0.12]);
    k.box(taste.low, ww, 0.05, 0.3, [0, y0, -0.1]);
    k.box("strip", ww - 0.1, 0.008, 0.008, [0, y1 - 0.028, -0.01]);
    k.box("panel", 0.045, y1 - y0, 0.09, [0, (y0 + y1) / 2, -0.2]);
    // What lies between this wall and the hull is dark and closed, and one sees out only where the hull is.
    if (deep > 0.4) {
      const long = deep - 0.24;
      const wider = Math.min(0.9, long * 0.3);
      const slab = Math.hypot(long, wider);
      const lean = Math.atan2(wider, long);
      const z = -0.24 - long / 2;
      k.box("panel", w, 0.04, slab, [0, y1 + wider / 2 + 0.03, z], [lean, 0, 0]);
      k.box("panel", w, 0.04, slab, [0, y0 - wider / 2 - 0.03, z], [-lean, 0, 0]);
      for (const [i, s] of [-1, 1].entries()) {
        if (ends[i]) k.box("panel", 0.04, y1 - y0 + 2 * wider + 0.1, long, [s * w / 2, (y0 + y1) / 2, z]);
        k.box("steel", 0.09, y1 - y0 + 2 * wider, 0.12, [s * w / 2, (y0 + y1) / 2, -deep]);
      }
      for (const y of [y0 - wider, y1 + wider]) k.box("steel", w, 0.09, 0.12, [0, y, -deep]);
    }
    o.panes.push(new THREE.PlaneGeometry(ww, y1 - y0).applyMatrix4(new THREE.Matrix4().makeTranslation(0, (y0 + y1) / 2, -0.19)).applyMatrix4(frame));
    return;
  }
  if (kind === "locker" && w > 0.9) {
    const [y0, y1] = [0.2, Math.min(2.1, top - 0.1)];
    band(y1, top, taste.wall);
    k.box("black", w, y1 - from, 0.03, [0, (from + y1) / 2, -0.05]);
    for (let i = 0; i < n; i++) {
      const x = ((i + 0.5) / n - 0.5) * w;
      k.box(rnd() < 0.2 ? "orange" : taste.wall, w / n - 0.03, y1 - y0, 0.045, [x, (y0 + y1) / 2, 0.012], [0, 0, 0], 0.012);
      k.rod("steel", [x + w / n * 0.32, 1.06, 0.06], [x + w / n * 0.32, 1.32, 0.06], 0.009, 6);
      for (let v = 0; v < 4; v++) k.box("black", w / n * 0.5, 0.012, 0.006, [x, y1 - 0.16 - v * 0.04, 0.036]);
      if (rnd() < 0.4) k.box("green", 0.03, 0.008, 0.004, [x - w / n * 0.3, 1.3, 0.036]);
    }
    return;
  }
  band(from, top, taste.wall);
  if (w < 0.7) return;
  if (kind === "vent") {
    k.box("black", w * 0.7, 0.44, 0.012, [0, 1.62, -0.006]);
    for (let v = 0; v < 9; v++) k.box(taste.low, w * 0.68, 0.02, 0.03, [0, 1.44 + v * 0.045, 0.002], [0.6, 0, 0]);
    k.box("amber", 0.06, 0.012, 0.006, [w * 0.3, 1.93, -0.006]);
  } else if (kind === "screen") {
    const sw = Math.min(1, w * 0.62);
    k.within([-w * 0.08, 1.62, 0], [0, 0, 0], () => {
      k.box("black", sw + 0.08, sw * 0.66 + 0.08, 0.05, [0, 0, 0.0], [0, 0, 0], 0.012);
      k.add("screen", board.picture(Math.floor(rnd() * 6), sw), [0, 0, 0.027]);
    });
    for (let i = 0; i < 6; i++) k.box(i % 3 ? "black" : "cyan", 0.03, 0.03, 0.012, [w * 0.4, 1.4 + i * 0.07, -0.004]);
  } else if (kind === "pipes") {
    for (const [i, mat] of (["steel", "orange", "black", "steel"] as const).entries()) {
      k.rod(mat, [-w / 2, 1.3 + i * 0.13, 0.03], [w / 2, 1.3 + i * 0.13, 0.03], 0.028 - (i % 2) * 0.008, 8);
    }
    for (const s of [-0.3, 0.3]) k.box("black", 0.05, 0.56, 0.07, [s * w, 1.5, 0.015], [0, 0, 0], 0.012);
    k.torus("orange", 0.07, 0.012, [w * 0.12, 1.43, 0.1], [0, 0, 0], 8, 20);
  } else if (kind === "art") {
    // Cloth on the wall swallows the noise
    const m = Math.max(2, Math.round(w / 0.55));
    for (let i = 0; i < m; i++) k.box(i % 2 ? "leather" : taste.wall, w / m - 0.02, 0.86, 0.05, [((i + 0.5) / m - 0.5) * w, 1.62, 0.0], [0, 0, 0], 0.02);
  } else if (rnd() < 0.5) k.box("black", 0.16, 0.24, 0.02, [w * 0.24, 1.4, 0], [0, 0, 0], 0.01);
}

/** Pieces of a wall from 0 to `long` that its openings leave. */
function pieces(long: number, openings: readonly Opening[]): [number, number][] {
  const cuts = [...openings].sort((a, b) => a.at - b.at);
  const all: [number, number][] = [];
  let from = 0;
  for (const o of cuts) {
    if (o.at - o.half > from + 0.01) all.push([from, o.at - o.half]);
    from = Math.max(from, o.at + o.half);
  }
  if (long > from + 0.01) all.push([from, long]);
  return all;
}

/** A wall `long` m from the middle of the present frame to both sides. */
function wall(o: Walls, frame: THREE.Matrix4, kinds: readonly Bay[], long: number, h: number, openings: readonly Opening[]): void {
  const { k, taste } = o;
  let i = Math.floor(o.rnd() * kinds.length);
  const cuts = openings.map((x) => ({ ...x, at: x.at + long / 2 }));
  for (const [a, b] of pieces(long, cuts)) {
    const n = Math.max(1, Math.round((b - a) / BAY));
    const w = (b - a) / n;
    const row = Array.from({ length: n }, (_, j) => {
      const at: V3 = [a + (j + 0.5) * w - long / 2, 0, 0];
      const there = frame.clone().multiply(new THREE.Matrix4().makeTranslation(...at));
      const kind = kinds[i++ % kinds.length];
      const deep = kind === "window" ? depthBehind(taste.hull, new THREE.Vector3(0, 1.8, 0).applyMatrix4(there), new THREE.Vector3(0, 0, -1).transformDirection(there)) : undefined;
      return { at, there, deep, kind: kind === "window" && deep === undefined ? "screen" as const : kind };
    });
    row.forEach(({ at, there, deep, kind }, j) =>
      k.within(at, [0, 0, 0], () => bay(o, there, kind, w, h, deep, [row[j - 1]?.kind !== "window", row[j + 1]?.kind !== "window"])));
  }
  for (const c of openings) {
    // Lintel, and a frame around the opening
    const top = c.sill + c.high;
    if (h - top > 0.05) k.box(taste.wall, 2 * c.half + 0.02, h - top, 0.05, [c.at, (h + top) / 2, -0.035]);
    if (c.sill > 0.03) k.box("panel", 2 * c.half, c.sill, 0.05, [c.at, c.sill / 2, -0.035]);
    for (const s of [1, -1]) {
      k.box("steel", 0.1, c.high + 0.08, 0.1, [c.at + s * (c.half + 0.05), c.sill + c.high / 2, 0], [0, 0, 0], 0.02);
      k.box("strip", 0.012, c.high - 0.06, 0.01, [c.at + s * (c.half + 0.012), c.sill + c.high / 2, 0.052]);
    }
    k.box("steel", 2 * c.half + 0.2, 0.1, 0.1, [c.at, top + 0.05, 0], [0, 0, 0], 0.02);
    // A grip on both sides, to swing through
    for (const s of [1, -1]) {
      const x = c.at + s * (c.half + 0.17);
      k.pipe("orange", [[x, c.sill + 0.95, 0], [x, c.sill + 0.97, 0.07], [x, c.sill + 1.43, 0.07], [x, c.sill + 1.45, 0]], 0.016, 8);
    }
  }
}

/** Over an opening: where it leads. */
function sign(o: Walls, c: Opening, h: number, text: string): void {
  const y = c.sill + c.high + 0.24;
  if (y + 0.1 > h) return;
  const wide = Math.min(1.5, 2 * c.half + 0.3);
  o.k.box("black", wide + 0.06, wide / 8 + 0.05, 0.05, [c.at, y, 0.02], [0, 0, 0], 0.012);
  o.k.add("screen", o.board.sign(text, wide), [c.at, y, 0.047]);
}

/** The inside of a way through a wall, `long` m, in the frame of its middle on the floor, along z. */
function sleeve(k: RoomKit, long: number, half: number, high: number, floor: RoomMat): void {
  k.box("panel", 2 * half, 0.05, long + 0.1, [0, -0.028, 0]);
  k.box(floor, 2 * half - 0.14, 0.012, long, [0, 0.002, 0]);
  k.box("black", 2 * half + 0.1, 0.05, long, [0, high + 0.025, 0]);
  // A little behind the frames, or both would lie in one plane.
  for (const s of [1, -1]) k.box("panel", 0.05, high, long, [s * (half + 0.032), high / 2, 0]);
  if (long > 1) for (const s of [1, -1]) k.box("white", 0.03, 0.02, long * 0.8, [s * half * 0.6, high - 0.01, 0]);
}

/** Colour of the lamps in a room. How much light they give follows from their size (scripts/bake-light.ts). */
export const lampColor = (c: Cell, taste: Taste) => (WARM.includes(c.kind) ? taste.warm : taste.cool);

/** Around the lift that comes up through the ground of the park. The ground itself belongs to the country (country.ts). */
function park(o: Walls, lift: Hole): void {
  const { k } = o;
  k.add("panel", new THREE.RingGeometry(lift.r + 0.05, lift.r + 1.3, 48), [lift.x, 0.016, lift.z], [-Math.PI / 2, 0, 0]);
  k.torus("orange", lift.r + 0.12, 0.03, [lift.x, 0.02, lift.z], [Math.PI / 2, 0, 0], 6, 48);
  k.torus("pale", lift.r + 1.3, 0.03, [lift.x, 0.012, lift.z], [Math.PI / 2, 0, 0], 6, 48);
}

/** A round hall with a dome. Around it, between the ways in, stands a wall with a bench of plants. */
function round(o: Walls, c: Cell, names: readonly string[]): void {
  const { k, rnd, taste } = o;
  const [R, H] = [c.half, c.high];
  // Floor in rings
  k.add("black", new THREE.CircleGeometry(R + 0.4, 96), [0, -0.012, 0], [-Math.PI / 2, 0, 0]);
  const rings = [5.7, 8.4, 11.4, 14.6, 17.0, 21.2, 24.4, 27.4, R + 0.1];
  for (let i = 0; i + 1 < rings.length; i++) {
    const n = 8 * (i < 2 ? 2 : i < 5 ? 3 : 4);
    for (let j = 0; j < n; j++) {
      const gap = 0.03 / rings[i];
      const g = new THREE.RingGeometry(rings[i] + 0.03, rings[i + 1] - 0.03, 6, 1, (j * 2 * Math.PI) / n + gap, (2 * Math.PI) / n - 2 * gap);
      const at = g.getAttribute("uv");
      const p = g.getAttribute("position");
      for (let q = 0; q < at.count; q++) at.setXY(q, p.getX(q) / 8, p.getY(q) / 8);
      k.add(i === 4 ? "leather" : i % 2 ? "base" : "deck", g, [0, 0, 0], [-Math.PI / 2, 0, 0]);
    }
  }
  for (const r of [rings[4] - 0.02, rings[5] + 0.02]) k.torus("strip", r, 0.012, [0, 0.004, 0], [Math.PI / 2, 0, 0], 6, 128);
  // Wall: flat pieces between the openings
  const low = 4.2;
  const ways = [...c.openings].sort((a, b) => a.at - b.at);
  ways.forEach((w, i) => {
    const wide = Math.asin(w.half / R);
    const next = ways[(i + 1) % ways.length];
    const end = next.at + (i + 1 === ways.length ? 2 * Math.PI : 0) - Math.asin(next.half / R);
    const n = Math.round(((end - w.at - wide) * R) / 3.2);
    const part = (from: number, to: number, build: (long: number, frame: THREE.Matrix4) => void) => {
      const long = 2 * R * Math.sin((to - from) / 2);
      const a = (from + to) / 2;
      const r = R * Math.cos((to - from) / 2);
      const [at, x, z]: [V3, V3, V3] = [[r * Math.cos(a), 0, -r * Math.sin(a)], [Math.sin(a), 0, Math.cos(a)], [-Math.cos(a), 0, Math.sin(a)]];
      const m = new THREE.Matrix4().makeBasis(new THREE.Vector3(...x), new THREE.Vector3(0, 1, 0), new THREE.Vector3(...z)).setPosition(...at);
      k.frame(at, x, z, () => build(long, m));
    };
    const upper = (long: number) => {
      // A ledge with plants, panels above it up to the dome
      k.box("pale", long + 0.12, 0.3, 0.9, [0, low + 0.05, 0.3], [0, 0, 0], 0.04);
      k.box("strip", long, 0.02, 0.02, [0, low - 0.09, 0.74]);
      for (let j = 0; j < 2; j++) k.box(j ? taste.wall : taste.low, long - 0.04, 2.3, 0.06, [0, low + 1.5 + j * 2.36, 0]);
      k.box("steel", 0.16, H - low - 3.4, 0.2, [-long / 2, low + 2.6, 0.05], [0, 0, 0], 0.03);
    };
    for (let j = 0; j < n; j++) {
      const at = (q: number) => w.at + wide + ((end - w.at - wide) * q) / n;
      part(at(j), at(j + 1), (long, m) => {
        bay(o, m, (["art", "screen", "plain", "locker"] as const)[(j + i) % 4], long, low);
        upper(long);
      });
    }
    part(w.at - wide, w.at + wide, (long) => {
      wall({ ...o }, new THREE.Matrix4(), ["plain"], long, low, [{ ...w, at: 0, half: long / 2 - 0.02 }]);
      sign(o, { ...w, at: 0 }, low + 1, names[i]);
      upper(long);
    });
  });
  // The dome with ribs that run together over the globe
  k.lathe("panel", [[R + 0.3, 8.9], [R - 2.4, 11.2], [R - 9, 12.7], [8, H + 0.35], [0, H + 0.4]], [0, 0, 0], [0, 0, 0], 64);
  k.lathe("black", [[7.6, H + 0.3], [7.9, H - 0.1], [6.6, H - 0.35], [6.2, H + 0.3]], [0, 0, 0], [0, 0, 0], 64);
  k.torus("white", 7.0, 0.07, [0, H - 0.33, 0], [Math.PI / 2, 0, 0], 8, 96);
  k.torus("strip", R - 0.7, 0.03, [0, 9.0, 0], [Math.PI / 2, 0, 0], 6, 128);
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 12 + 0.13;
    const on = (r: number, y: number): V3 => [r * Math.sin(a), y, r * Math.cos(a)];
    const line = [on(R - 0.1, 8.6), on(R - 2.4, 11.0), on(R - 9, 12.45), on(7.8, H + 0.05)];
    for (let j = 0; j < 3; j++) {
      k.rod("pale", line[j], line[j + 1], 0.13, 8);
      if (i % 2 === 0) k.rod("white", on(Math.hypot(line[j][0], line[j][2]) - 0.6, line[j][1] - 0.02), on(Math.hypot(line[j + 1][0], line[j + 1][2]) + 0.4, line[j + 1][1] - 0.16), 0.022, 6);
    }
  }
}

export interface Built {
  group: THREE.Group;
  panes?: THREE.BufferGeometry;
  /** Holograms of the Earth: middle and radius. */
  globes: { at: V3; r: number }[];
  windows: boolean;
}

/** One room with everything in it, in the axes of the plan. */
export function buildRoom(l: Layout, c: Cell, taste: Taste, board: Board, mats: Record<RoomMat, THREE.Material>, name: (p: Portal, from: Cell) => string): Built {
  const k: RoomKit = new Kit<RoomMat>();
  const rnd = random(811 + 37 * c.index);
  const o: Walls = { k, rnd, board, taste, panes: [] };
  const globes: Built["globes"] = [];
  const kinds = (BAYS[c.kind] ?? ["plain"]).map((x) => (x === "window" && !hasWindows(c) ? "art" : x));
  const [W, H, L] = [c.half, c.high, c.long];
  const titles = (list: readonly Opening[]) => list.map((x) => name(l.portals[x.portal], c));
  const named = (x: Opening) => l.portals[x.portal].kind !== "port" && ![Corridor, Gallery].includes(c.kind) || l.portals[x.portal].kind === "door";
  if (c.kind === Park) park(o, { x: l.lift!.at[0], z: l.lift!.at[2], r: l.lift!.radius });
  else if (L === 0) {
    k.within(c.a, [0, 0, 0], () => round(o, c, titles([...c.openings].sort((a, b) => a.at - b.at))));
  } else {
    const slope = Math.atan2(c.b[1] - c.a[1], L);
    const far = Math.hypot(L, c.b[1] - c.a[1]);
    const z = new THREE.Vector3(c.way[0] * Math.cos(slope), Math.sin(slope), c.way[1] * Math.cos(slope));
    const x = new THREE.Vector3(c.way[1], 0, -c.way[0]);
    const turn = new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z).setPosition(...c.a);
    k.frame(c.a, [x.x, x.y, x.z], [z.x, z.y, z.z], () => {
      const on = (which: Opening["wall"]) => c.openings.filter((q) => q.wall === which);
      const place = (at: V3, rot: number, build: (frame: THREE.Matrix4) => void) =>
        k.within(at, [0, rot, 0], () => build(turn.clone().multiply(new THREE.Matrix4().makeRotationY(rot).setPosition(...at))));
      // The side walls; the frame of the right one runs along the room, that of the left one back
      for (const s of [1, -1] as const) {
        const cuts = on(s > 0 ? "right" : "left").map((q) => ({ ...q, at: s > 0 ? q.at - L / 2 : L / 2 - q.at }));
        place([s * W, 0, far / 2], -s * Math.PI / 2, (m) => {
          wall(o, m, kinds, far, H, cuts);
          cuts.forEach((q, i) => sign(o, q, H, titles(on(s > 0 ? "right" : "left"))[i]));
        });
      }
      for (const [which, at, rot] of [["start", 0, 0], ["end", c.kind === Lock ? far - PORT_WALL : far, Math.PI]] as const) {
        const list = on(which);
        const cuts = list.map((q) => ({ ...q, at: rot ? -q.at : q.at }));
        place([0, 0, at], rot, (m) => {
          wall(o, m, c.kind === Office ? ["window", "plain"] : ["plain", "vent"], 2 * W, H, cuts);
          list.forEach((q, i) => named(q) && sign(o, cuts[i], H, titles(list)[i]));
        });
      }
      const hole = liftHole(l, c);
      deck(o, c, far, hole, pits(c));
      if (hole) shaft(k, c, hole, l.tower);
    });
  }
  if (c.cab) housing(o, c, l.cab!);
  for (const t of c.things) {
    const { at, halfX, halfZ, angle } = t;
    const round = halfZ === 0;
    // It turns its good side to the middle of the room.
    const middle = turnedAbout(L === 0 ? c.a : [(c.a[0] + c.b[0]) / 2, 0, (c.a[2] + c.b[2]) / 2], -angle);
    const own = turnedAbout(at, -angle);
    const to: V3 = halfX > halfZ && !round ? [0, 0, Math.sign(middle[2] - own[2]) || 1] : [Math.sign(middle[0] - own[0]) || 1, 0, 0];
    // In the park the ground is round.
    const lean = c.kind === Park ? at[0] / quarterScene().groundM : 0;
    const tilt = ([x, y, z]: V3): V3 => [x * Math.cos(lean) - y * Math.sin(lean), x * Math.sin(lean) + y * Math.cos(lean), z];
    k.frame(lean ? rolled(at) : at, tilt(turnedAbout([to[2], 0, -to[0]], angle)), tilt(turnedAbout(to, angle)),
      () => FURNITURE[t.kind]?.(k, 2 * Math.max(halfX, halfZ), round ? 0 : 2 * Math.min(halfX, halfZ), rnd, board));
    if (t.kind === FurnitureKind.Globe) globes.push({ at: [at[0], at[1] + 1.1 + 0.82 * halfX, at[2]], r: 0.72 * halfX });
  }
  // From this room through its half of every opening
  for (const q of c.openings) {
    const p = l.portals[q.portal];
    if (p.kind === "port") {
      const [x, z] = c.way;
      k.frame([p.from[0] - (x * PORT_WALL) / 2, p.from[1], p.from[2] - (z * PORT_WALL) / 2], [z, 0, -x], [x, 0, z], () => sleeve(k, PORT_WALL, p.half, p.high, taste.floor));
      continue;
    }
    if (p.cells[0] !== c.index && l.cells[p.cells[0]].kind !== RoomKind.Bridge) continue;
    const d = [p.to[0] - p.from[0], p.to[2] - p.from[2]];
    const long = Math.hypot(d[0], d[1]);
    // Level floor and ramp meet without a wall between them.
    if (long < 0.01) continue;
    const mid: V3 = [(p.from[0] + p.to[0]) / 2, Math.max(p.from[1], p.to[1]), (p.from[2] + p.to[2]) / 2];
    k.frame(mid, [d[1] / long, 0, -d[0] / long], [d[0] / long, 0, d[1] / long], () => sleeve(k, long, p.half, p.high, taste.floor));
  }
  const group = k.build(mats, true, 0.24);
  let panes: THREE.BufferGeometry | undefined;
  if (o.panes.length > 0) panes = merged(o.panes);
  return { group, panes, globes, windows: o.panes.length > 0 };
}

/** Floor and ceiling of a straight room, in its frame. */
function deck(o: Walls, c: Cell, L: number, hole: Hole | undefined, wells: readonly Rect[]): void {
  const { k, taste } = o;
  const [W, H] = [c.half, c.high];
  const n = Math.max(1, Math.round(L / BAY));
  const step = L / n;
  const across = Math.max(1, Math.round((2 * W) / 1.25));
  const free = (x: number, z: number, w: number, d: number) => !hole || Math.abs(x - hole.x) > hole.r + w / 2 || Math.abs(z - hole.z) > hole.r + d / 2;
  const narrow = W < 1.7;
  // The floor
  const plate = (mat: RoomMat, x: number, z: number, w: number, d: number, y: number) => {
    if (c.lift?.down && !free(x, z, w, d)) return;
    lay(mat, x, y - 0.015, z, w, 0.03, d);
  };
  /** A slab with holes where a cabin comes up. */
  const lay = (mat: RoomMat, x: number, y: number, z: number, w: number, h: number, d: number) => {
    for (const r of left({ x: [x - w / 2, x + w / 2], z: [z - d / 2, z + d / 2] }, wells)) k.box(mat, r.x[1] - r.x[0], h, r.z[1] - r.z[0], [(r.x[0] + r.x[1]) / 2, y, (r.z[0] + r.z[1]) / 2]);
  };
  if (!c.lift?.down) lay("black", 0, -0.05, L / 2, 2 * W + 0.1, 0.05, L + 0.1);
  for (let i = 0; i < n; i++) {
    const z = (i + 0.5) * step;
    if (narrow) {
      plate(taste.floor, 0, z, 0.9, step, 0);
      for (const s of [1, -1]) plate("deck", s * (W + 0.45) / 2, z, W - 0.45, step, 0);
    } else for (let j = 0; j < across; j++) {
      const w = (2 * W) / across;
      plate(c.kind !== Hold && j > 0 && j < across - 1 ? "deck" : taste.floor, (j + 0.5) * w - W, z, w, step, 0);
    }
  }
  // Joints between the plates
  if (!c.lift?.down) {
    const rows = narrow ? [-0.45, 0.45] : Array.from({ length: across - 1 }, (_, j) => ((j + 1) * 2 * W) / across - W);
    for (const x of rows) for (const r of left({ x: [x, x], z: [0, L] }, wells)) k.line("seam", [[x, 0.001, r.z[0]], [x, 0.001, r.z[1]]], 0.024);
    for (let i = 0; i <= n; i++) for (const r of left({ x: [-W, W], z: [i * step, i * step] }, wells)) k.line("seam", [[r.x[0], 0.001, i * step], [r.x[1], 0.001, i * step]], 0.024);
  }
  // The ceiling: dark, ribs, pipes, and light
  if (!c.lift?.up) k.box("black", 2 * W + 0.1, 0.05, L + 0.1, [0, H + 0.03, L / 2]);
  else ring(k, "black", W, L, H + 0.03, hole!);
  const cf = Math.min(0.3, 0.3 * W);
  for (const s of [1, -1]) {
    if (c.kind === Hall) break;
    // The corner under the ceiling, with a lamp along it
    k.within([s * (W - cf / 2 + 0.01), H - cf / 2 + 0.01, L / 2], [0, 0, s * Math.PI / 4], () => {
      k.box(taste.low, 0.04, cf * 1.42, L, [0, 0, 0]);
      for (let i = 0; i < n; i++) k.box("white", 0.01, 0.05, step * 0.72, [s * -0.025, 0, (i + 0.5) * step - L / 2]);
    });
  }
  for (let i = 0; i <= n; i++) {
    const z = Math.min(L - 0.05, Math.max(0.05, i * step));
    if (free(0, z, 0.2, 0.14) || !hole) k.box(taste.low, 2 * W - cf, 0.1, 0.12, [0, H - 0.05, z], [0, 0, 0], 0.02);
    // No post stands in a way through
    const shut = (s: number) => !c.openings.some((q) => q.wall === (s > 0 ? "right" : "left") && Math.abs(q.at - z) < q.half + 0.16);
    for (const s of [1, -1]) if (shut(s)) k.box(taste.low, 0.09, H - cf, 0.1, [s * (W - 0.03), (H - cf) / 2, z], [0, 0, 0], 0.02);
  }
  for (const [x, r, mat] of [[-0.3, 0.045, "steel"], [-0.17, 0.028, "orange"], [0.26, 0.038, "black"], [0.36, 0.026, "steel"]] as const) {
    if (hole && Math.abs(x) * W < hole.r + 0.1) continue;
    k.rod(mat, [x * W, H - 0.07, 0], [x * W, H - 0.07, L], r, 8);
  }
  // Bars to pull oneself along where nothing weighs anything
  for (const s of [1, -1]) {
    const x = s * (narrow ? W - cf - 0.06 : 0.62 * W);
    if (hole && Math.abs(x - hole.x) < hole.r + 0.12) continue;
    k.rod("orange", [x, H - 0.2, 0.12], [x, H - 0.2, L - 0.12], 0.017, 8);
    const m = Math.max(1, Math.round(L / 1.5));
    for (let i = 0; i <= m; i++) k.rod("steel", [x, H - 0.2, 0.16 + (i * (L - 0.32)) / m], [x, H - 0.02, 0.16 + (i * (L - 0.32)) / m], 0.011, 6);
  }
  if (W > 1.7) {
    // Big flat lamps
    const rows = Math.max(1, Math.round(W / 2.2));
    for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) {
      const x = rows === 1 ? 0 : ((j + 0.5) / rows - 0.5) * 2 * W * 0.8;
      const z = (i + 0.5) * step;
      if (!free(x, z, 0.5, step * 0.6)) continue;
      k.box("pale", 0.46, 0.06, step * 0.62, [x, H - 0.1, z], [0, 0, 0], 0.02);
      k.box("white", 0.3, 0.012, step * 0.54, [x, H - 0.134, z]);
    }
  }
}

/** From … to, across a room and along it. */
interface Rect {
  x: readonly [number, number];
  z: readonly [number, number];
}

/** Where cabins come up through the floor of a room, in its frame. */
function pits(c: Cell): Rect[] {
  return c.things.filter((t) => t.kind === FurnitureKind.Capsule).map((t) => {
    const { s, t: z } = local(c, t.at);
    const [dx, , dz] = turnedAbout(t.halfZ > t.halfX ? [0, 0, 1] : [1, 0, 0], t.angle);
    const along = Math.abs(dx * c.way[0] + dz * c.way[1]) > 0.7;
    const [a, b] = along ? [PIT[1], PIT[0]] : PIT;
    return { x: [s - a, s + a], z: [z - b, z + b] };
  });
}

/** What is left of a rectangle without those of `wells`. */
function left(r: Rect, wells: readonly Rect[]): Rect[] {
  let all = [r];
  for (const w of wells) all = all.flatMap((q): Rect[] => {
    if (q.x[1] <= w.x[0] || q.x[0] >= w.x[1] || q.z[1] <= w.z[0] || q.z[0] >= w.z[1]) return [q];
    const across: Rect["z"] = [Math.max(q.z[0], w.z[0]), Math.min(q.z[1], w.z[1])];
    const parts: Rect[] = [{ x: q.x, z: [q.z[0], w.z[0]] }, { x: q.x, z: [w.z[1], q.z[1]] }, { x: [q.x[0], w.x[0]], z: across }, { x: [w.x[1], q.x[1]], z: across }];
    return parts.filter((p) => p.x[1] - p.x[0] >= 0 && p.z[1] - p.z[0] >= 0 && (p.x[1] - p.x[0] > 0.01 || p.z[1] - p.z[0] > 0.01));
  });
  return all;
}

interface Hole {
  x: number;
  z: number;
  r: number;
}

/** Where the lift goes through this room, in its frame. */
function liftHole(l: Layout, c: Cell): Hole | undefined {
  if (!l.lift || !c.lift) return undefined;
  const { s, t } = local(c, l.lift.at);
  return { x: s, z: t, r: l.lift.radius };
}

/** A flat ceiling with a round hole. */
function ring(k: RoomKit, mat: RoomMat, W: number, L: number, y: number, hole: Hole): void {
  const s = new THREE.Shape([[-W, 0], [W, 0], [W, L], [-W, L]].map(([x, z]) => new THREE.Vector2(x, z)));
  s.holes.push(new THREE.Path().absarc(hole.x, hole.z, hole.r, 0, 2 * Math.PI, true));
  // The shape lies in x and y; turned it lies in x and z.
  k.add(mat, new THREE.ShapeGeometry(s, 24), [0, y, 0], [Math.PI / 2, 0, 0]);
}

/** So far the ladder stands from the edge of the shaft, m, and between its rungs. */
export const LADDER = { off: 0.07, rung: 0.3 };
/** The hatches leave it so much room, m: along x from the edge of the shaft, and to both sides. */
export const NOTCH = [0.17, 0.27] as const;
/** So high is the door of a cab, m, and the cab itself inside. */
export const CAB = { door: 2.05, high: 2.2 };

/** The walls around the cab of a lift, with the frame of its door and a sign over it. */
function housing(o: Walls, c: Cell, cab: NonNullable<Layout["cab"]>): void {
  const { k, taste } = o;
  const [y, high] = [c.a[1], c.high];
  for (const { at: [x, , z], halfX, halfZ } of c.cab!) {
    k.box(taste.wall, 2 * halfX, high, 2 * halfZ, [x, y + high / 2, z]);
    k.box("black", 2 * halfX + 0.02, 0.12, 2 * halfZ + 0.02, [x, y + 0.06, z]);
  }
  const front = Math.max(...c.cab!.map((w) => w.at[2] + w.halfZ));
  const wall = front - cab.at[2] - cab.radius;
  const x = cab.at[0];
  k.box(taste.wall, 2 * cab.door, high - CAB.door, wall, [x, y + (high + CAB.door) / 2, front - wall / 2]);
  for (const s of [1, -1]) k.box("steel", 0.05, CAB.door, wall + 0.03, [x + s * (cab.door + 0.02), y + CAB.door / 2, front - wall / 2], [0, 0, 0], 0.008);
  k.box("steel", 2 * cab.door + 0.09, 0.05, wall + 0.03, [x, y + CAB.door + 0.02, front - wall / 2], [0, 0, 0], 0.008);
  k.box("strip", 2 * cab.door - 0.1, 0.012, 0.012, [x, y + CAB.door + 0.052, front + 0.012]);
  // Where one calls it
  k.box("black", 0.09, 0.2, 0.02, [x + cab.door + 0.1, y + 1.15, front + 0.008], [0, 0, 0], 0.006);
  k.box("orange", 0.045, 0.045, 0.012, [x + cab.door + 0.1, y + 1.19, front + 0.02], [0, 0, 0], 0.004);
  k.box("strip", 0.045, 0.012, 0.012, [x + cab.door + 0.1, y + 1.1, front + 0.02]);
  if (high > CAB.door + 0.26) {
    k.box("black", 0.76, 0.14, 0.03, [x, y + CAB.door + 0.15, front + 0.012], [0, 0, 0], 0.008);
    k.add("screen", o.board.sign("Aufzug", 0.7), [x, y + CAB.door + 0.15, front + 0.03]);
  }
}

/** A ladder from `y0` to `y1`, its middle at `at`, climbed from the side of `to` (level, length 1). Its rungs lie at the
 *  same steps through all decks, or nobody's hands would find them; `floor`: how high y = 0 is on board. */
export function ladder(k: RoomKit, at: readonly [number, number], to: readonly [number, number], y0: number, y1: number, floor = 0): void {
  const [ax, az] = [to[1] * 0.2, -to[0] * 0.2];
  for (const s of [1, -1]) k.rod("steel", [at[0] + s * ax, y0, at[1] + s * az], [at[0] + s * ax, y1, at[1] + s * az], 0.02, 8);
  for (let i = Math.ceil((y0 + floor + 0.02) / LADDER.rung); i * LADDER.rung - floor < y1 - 0.02; i++) {
    const y = i * LADDER.rung - floor;
    k.rod("orange", [at[0] - ax, y, at[1] - az], [at[0] + ax, y, at[1] + az], 0.014, 6);
  }
}

/** The shaft in a room: rings in floor and ceiling, and in a ship the ladder through all decks. */
function shaft(k: RoomKit, c: Cell, hole: Hole, climbs: boolean): void {
  const { x, z, r } = hole;
  if (c.lift!.down) ring(k, "panel", c.half, c.long, -0.03, hole);
  for (const y of [0.004, c.high - 0.02]) k.torus("strip", r + 0.03, 0.014, [x, y, z], [Math.PI / 2, 0, 0], 8, 48);
  k.torus("steel", r + 0.09, 0.03, [x, c.high - 0.03, z], [Math.PI / 2, 0, 0], 8, 48);
  // On the starboard side of every deck, however its room runs
  if (climbs) ladder(k, [x + c.way[1] * (r - LADDER.off), z], [-c.way[1], 0], 0, c.high, c.a[1]);
}

function merged(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const kit = new Kit<"pane">();
  for (const g of list) kit.add("pane", g);
  const group = kit.build({ pane: new THREE.MeshBasicMaterial() }, false);
  return (group.children[0] as THREE.Mesh).geometry;
}
