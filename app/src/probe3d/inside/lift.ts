// The lift of a ship (AP-67, AP-84): a cab with glass in its doors and its back, and the shaft one sees pass by through
// them. Where the cab is and how far its doors are closed says the core (sim::person).
import * as THREE from "three/webgpu";

import { Kit, type V3 } from "../kit";
import type { RoomMat } from "./furniture";

type Mats = Record<RoomMat, THREE.Material>;

/** So high is the door of a cab, m, and the cab itself inside. */
export const CAB = { door: 2.05, high: 2.2 };
/** So deep the shaft is behind the cab and before it, m: as thick as the walls around it in the core (CAB_WALL). */
export const SHAFT = 0.12;
/** The window in the back: from here to here over the floor, and so far from the corners, m. */
const [LOW, TOP, POST] = [1.04, 2.06, 0.13];
/** Beams in the shaft lie so far apart, lamps twice as far, m. */
const BEAM = 1.1;
/** The display of where the cab is: how high, and its middle over the floor, m. */
const DIAL = { high: 0.62, at: 1.42 };

/** Which bars of a digit are lit: top, upper left and right, middle, lower left and right, bottom. */
const DIGITS = ["1110111", "0010010", "1011101", "1011011", "0111010", "1101011", "1101111", "1010010", "1111111", "1111011"];

/** A digit as it is sprayed on a wall through a stencil, `h` m high, in the plane z = 0. */
function digit(k: Kit<RoomMat>, n: number, h: number, mat: RoomMat): void {
  const [w, t] = [h * 0.5, h * 0.14];
  const flat = (x: number, y: number) => k.box(mat, w - t * 1.25, t, 0.006, [x, y, 0], [0, 0, 0], 0);
  const up = (x: number, y: number) => k.box(mat, t, h / 2 - t * 0.7, 0.006, [x, y, 0], [0, 0, 0], 0);
  const x = (w - t) / 2;
  const at = [() => flat(0, h / 2 - t / 2), () => up(-x, h / 4), () => up(x, h / 4), () => flat(0, 0), () => up(-x, -h / 4), () => up(x, -h / 4), () => flat(0, t / 2 - h / 2)];
  [...DIGITS[n]].forEach((on, i) => on === "1" && at[i]());
}

/** Height on the display for somebody `y` m high between these stops. */
const dial = (stops: readonly number[], y: number) => DIAL.at + DIAL.high * ((y - stops[0]) / (stops.at(-1)! - stops[0]) - 0.5);

/** The display: a line with a dot for every deck. In the plane z = 0. */
function display(k: Kit<RoomMat>, stops: readonly number[], x: number, wide: number): void {
  k.box("black", wide, DIAL.high + 0.16, 0.014, [x, DIAL.at, 0], [0, 0, 0], 0.006);
  k.box("steel", 0.006, DIAL.high, 0.004, [x, DIAL.at, 0.009], [0, 0, 0], 0);
  for (const y of stops) k.box("strip", 0.03, 0.012, 0.006, [x, dial(stops, y), 0.01], [0, 0, 0], 0);
}

/** Half a door, its edge at x = 0: a frame around a tall pane. Alike from both sides, so the other half is it turned round. */
function leaf(k: Kit<RoomMat>, w: number): void {
  const h = CAB.door;
  k.box("panel", w, 0.5, 0.05, [w / 2, 0.25, 0], [0, 0, 0], 0.01);
  k.box("panel", w, 0.1, 0.05, [w / 2, h - 0.05, 0], [0, 0, 0], 0.01);
  for (const x of [0.02, w - 0.03]) k.box("panel", x < 0.03 ? 0.04 : 0.06, h - 0.6, 0.05, [x, 0.5 + (h - 0.6) / 2, 0], [0, 0, 0], 0.006);
  for (const s of [1, -1]) {
    k.box("orange", w - 0.06, 0.03, 0.006, [w / 2, 0.44, s * 0.026], [0, 0, 0], 0);
    k.rod("steel", [0.1, 0.9, s * 0.034], [0.1, 1.3, s * 0.034], 0.009, 8);
  }
}

export interface CabForm {
  cab: THREE.Group;
  /** Show where it is. */
  markers: THREE.Object3D[];
  leaves: [THREE.Object3D, THREE.Object3D];
  /** Seen only through its glass. Its origin lies on the floor y = 0 of the ship. */
  shaft: THREE.Object3D;
}

/** Where the markers of the displays are for a cab at height `y`. */
export function mark(markers: readonly THREE.Object3D[], stops: readonly number[], y: number): void {
  for (const m of markers) m.position.y = dial(stops, y);
}

/** Cab and shaft around x = z = 0, `r` m to each side, the doors `door` m to each side at +z. */
export function buildLift(mats: Mats, glass: THREE.Material, low: RoomMat, r: number, door: number, stops: readonly number[]): CabForm {
  const kit = new Kit<RoomMat>();
  const [H, w] = [CAB.high, 2 * r - 0.01];
  const pane = (at: V3, wide: number, high: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(wide, high), glass);
    m.position.set(...at);
    m.renderOrder = 6;
    return m;
  };
  kit.box("deck", w, 0.02, w, [0, 0.005, 0]);
  kit.box("black", w, 0.04, w, [0, H + 0.02, 0]);
  // Light from two bars in the ceiling
  kit.box("panel", w, 0.02, w, [0, H - 0.01, 0]);
  for (const s of [1, -1]) kit.box("white", 0.07, 0.012, w - 0.3, [s * 0.55 * r, H - 0.025, 0]);
  const wall = (x: number, z: number, a: number, more: () => void) => kit.within([x, 0, z], [0, a, 0], () => {
    kit.box(low, w, 0.98, 0.02, [0, 0.49, 0.012]);
    kit.box("orange", w, 0.012, 0.008, [0, 1.0, 0.022]);
    for (const s of [1, -1]) kit.rod("steel", [s * (r - 0.2), 0.94, 0.016], [s * (r - 0.2), 0.94, 0.07], 0.01, 8);
    kit.rod("steel", [0.1 - r, 0.94, 0.07], [r - 0.1, 0.94, 0.07], 0.016, 10);
    more();
  });
  const markers: THREE.Object3D[] = [];
  const marker = (x: number, z: number, a: number) => {
    const k = new Kit<RoomMat>();
    k.box("white", 0.05, 0.026, 0.012, [0, 0, 0.016], [0, 0, 0], 0.004);
    const g = k.build(mats, false);
    g.position.set(x, 0, z);
    g.rotation.y = a;
    markers.push(g);
  };
  wall(0, -r, 0, () => {
    // Around the window
    const inner = w - 2 * POST;
    kit.box("panel", w, H - TOP, 0.02, [0, (H + TOP) / 2, 0.012]);
    for (const s of [1, -1]) kit.box("panel", POST, TOP - 1.02, 0.02, [s * (w / 2 - POST / 2), (TOP + 1.02) / 2, 0.012]);
    for (const y of [LOW - 0.01, TOP]) kit.box("steel", inner + 0.02, 0.02, 0.03, [0, y, 0.012], [0, 0, 0], 0.004);
    for (const s of [1, -1]) kit.box("steel", 0.02, TOP - LOW, 0.03, [s * inner / 2, (TOP + LOW) / 2, 0.012], [0, 0, 0], 0.004);
  });
  for (const [x, a] of [[-r, Math.PI / 2], [r, -Math.PI / 2]] as const) wall(x, 0, a, () => {
    kit.box("panel", w, H - 1.02, 0.02, [0, (H + 1.02) / 2, 0.012]);
    kit.within([0, 0, 0.03], [0, 0, 0], () => display(kit, stops, 0, 0.13));
  });
  marker(-r + 0.03, 0, Math.PI / 2);
  marker(r - 0.03, 0, -Math.PI / 2);
  // Beside and over the doors
  const post = r - door;
  for (const s of [1, -1]) kit.box("panel", post, H, 0.02, [s * (door + post / 2), H / 2, r - 0.012]);
  kit.box("panel", 2 * door, H - CAB.door, 0.02, [0, (H + CAB.door) / 2, r - 0.012]);
  kit.within([0, 0, r - 0.028], [0, Math.PI, 0], () => display(kit, stops, -door - 0.09, 0.1));
  marker(door + 0.09, r - 0.028, Math.PI);
  const cab = kit.build(mats);
  cab.add(...markers, pane([0, (LOW + TOP) / 2, 0.008 - r], w - 2 * POST, TOP - LOW));

  const half = new Kit<RoomMat>();
  const wide = door + 0.01;
  leaf(half, wide);
  const one = half.build(mats);
  one.add(pane([wide / 2 - 0.01, 0.5 + (CAB.door - 0.6) / 2, 0], wide - 0.08, CAB.door - 0.58));
  const two = one.clone();
  two.rotation.y = Math.PI;
  for (const x of [one, two]) x.position.z = r + 0.03;
  cab.add(one, two);
  return { cab, markers, leaves: [one, two], shaft: shaft(mats, r, door, stops) };
}

/** The walls behind the cab and before it, from the lowest deck to the highest. */
function shaft(mats: Mats, r: number, door: number, stops: readonly number[]): THREE.Object3D {
  const k = new Kit<RoomMat>();
  const w = 2 * r + 0.2;
  const [from, to] = [stops[0] - 0.4, stops.at(-1)! + CAB.high + 0.4];
  const [mid, long] = [(from + to) / 2, to - from];
  /** Heights between the decks' doors, where there is a wall before the cab. */
  const shut = (y: number) => stops.every((s) => y < s - 0.22 || y > s + CAB.door + 0.1);
  for (const back of [true, false]) k.within([0, 0, back ? -r - SHAFT + 0.03 : r + SHAFT - 0.035], [0, back ? 0 : Math.PI, 0], () => {
    // Plates, with the guides of the cab and the cables before them
    const plate = (low: number, high: number) => high > low && k.box("panel", w, high - low, 0.02, [0, (low + high) / 2, 0], [0, 0, 0], 0);
    if (back) plate(from, to);
    else [...stops, to].forEach((s, i) => plate(i ? stops[i - 1] + CAB.door : from, i < stops.length ? s : to));
    if (back) {
      for (const s of [1, -1]) {
        k.box("steel", 0.05, long, 0.03, [s * (r - 0.24), mid, 0.026], [0, 0, 0], 0);
        k.box("black", 0.014, long, 0.016, [s * (r - 0.24), mid, 0.048], [0, 0, 0], 0);
      }
      k.box("black", 0.1, long, 0.03, [-0.16, mid, 0.024], [0, 0, 0], 0);
      for (const [x, mat] of [[-0.19, "orange"], [-0.16, "steel"], [-0.13, "steel"]] as const) k.box(mat, 0.014, long, 0.012, [x, mid, 0.044], [0, 0, 0], 0);
    }
    for (let i = 0, y = from + 0.3; y < to; i++, y += BEAM) {
      if (!back && !shut(y)) continue;
      k.box("steel", w, 0.11, 0.034, [0, y, 0.022], [0, 0, 0], 0.006);
      k.box("black", w, 0.012, 0.006, [0, y + BEAM / 2, 0.011], [0, 0, 0], 0);
      for (const x of [-0.42, -0.3, 0.3, 0.42]) k.box("black", 0.024, 0.024, 0.008, [x * r / 0.75, y, 0.042], [0, 0, 0], 0);
      if (i % 2 || !back) k.box("white", back ? 0.34 : 0.9, 0.03, 0.016, [back ? 0.16 : 0, y + 0.1, 0.03], [0, 0, 0], 0.004);
    }
    stops.forEach((y, i) => {
      // The edge of the deck, hatched, and its number
      if (back) {
        k.box("black", w, 0.2, 0.03, [0, y - 0.1, 0.03], [0, 0, 0], 0);
        for (let x = -w / 2 + 0.08; x < w / 2; x += 0.16) k.box("orange", 0.05, 0.2, 0.004, [x, y - 0.1, 0.047], [0, 0, -0.5], 0);
      }
      const at = back ? y + 1.55 : y - 0.55;
      if (!back && i === 0) return;
      k.within([back ? 0.17 : 0, at, 0.016], [0, 0, 0], () => digit(k, stops.length - i, back ? 0.42 : 0.5, "orange"));
    });
    // Frames of the doors
    if (!back) for (const y of stops) for (const s of [1, -1]) k.box("steel", 0.03, CAB.door, 0.03, [s * (door + 0.03), y + CAB.door / 2, 0], [0, 0, 0], 0);
  });
  return k.build(mats, false);
}
