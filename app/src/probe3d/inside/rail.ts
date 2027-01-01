// The cabins in which one gets through the big stations (AP-64, AP-68): one walks into them at floor level, sits down, and
// they sink into their tunnel. Where they are, how they turn and when their doors open says the core (sim::rail).
import * as THREE from "three/webgpu";

import { Kit, type V3 } from "../kit";
import type { RoomMat } from "./furniture";

type Mats = Record<RoomMat, THREE.Material>;

/** Half its length and width, its height, and half the width of its doors, m; the first two as in the core (CABIN). */
const [LONG, WIDE, HIGH, DOOR] = [1.3, 0.85, 2.2, 0.56];
/** Its two seats stand so far from its middle, m: one ahead on the right, one behind on the left. So each can turn round
 *  past the other, and nobody has a back before their eyes. */
const SEAT_OFF = [0.34, 0.6] as const;
/** Eyes of somebody who sits there: over the floor, and before the middle of the seat, m. */
export const SEATED = { up: 1.27, ahead: 0.02 };
/** How deep the tunnel lies under a stop (sim::rail::DEEP), and how thick everything between it and the hall is, m. */
export const DEEP = 2.9;
const LID = 0.6;
/** Half of the hole in the floor over it, along the tunnel and across, m. */
export const PIT = [LONG + 0.05, WIDE + 0.09] as const;
/** What carries it reaches so far under its floor, m. */
const SKID = 0.3;

const soft = (x: number) => THREE.MathUtils.smootherstep(x, 0, 1);

/** Its outline between the doors around one end, `inset` m inside. */
function bow(inset: number, door = DOOR): THREE.Vector2[] {
  const [w, l, r] = [WIDE - inset, LONG - inset, 0.42 - inset];
  const round = (x: number, a: number) => Array.from({ length: 7 }, (_, i) => a + (i * Math.PI) / 12).map((t) => new THREE.Vector2(x + r * Math.cos(t), l - r + r * Math.sin(t)));
  return [new THREE.Vector2(w, door), ...round(w - r, 0), ...round(r - w, Math.PI / 2), new THREE.Vector2(-w, door)];
}

/** A wall around that end, from `low` to `high`. */
function wall(k: Kit<RoomMat>, mat: RoomMat, from: number, to: number, low: number, high: number): void {
  k.add(mat, standing(from, to, high - low), [0, high, 0], [Math.PI / 2, 0, 0]);
}

const standing = (from: number, to: number, depth: number) =>
  new THREE.ExtrudeGeometry(new THREE.Shape([...bow(from), ...bow(to).reverse()]), { depth, bevelEnabled: false });

/** The whole outline as a plate. */
const plate = (inset: number, depth: number, bevel = 0) => {
  const one = bow(inset, 0);
  const outline = new THREE.Shape([...one, ...one.slice(1, -1).map((p) => new THREE.Vector2(-p.x, -p.y))]);
  return new THREE.ExtrudeGeometry(outline, bevel ? { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 3 } : { depth, bevelEnabled: false });
};

/** Everything but doors and seats. The floor is y = 0, its two ends lie along z. */
function hull(k: Kit<RoomMat>): void {
  const flat: V3 = [Math.PI / 2, 0, 0];
  k.add("deck", plate(0.02, 0.05), [0, 0, 0], flat);
  k.add("panel", plate(0.06, 0.02, 0.05), [0, -0.09, 0], flat);
  // Where one walks through from door to door
  k.box("black", 2 * WIDE - 0.02, 0.006, 0.9, [0, 0.002, 0], [0, 0, 0], 0);
  for (const s of [1, -1]) k.box("strip", 0.012, 0.012, 1.0, [s * (WIDE - 0.03), 0.004, 0]);
  // The roof
  k.add("pale", plate(0.06, 0.03, 0.05), [0, HIGH - 0.04, 0], flat);
  k.add("pale", plate(0.05, 0.03), [0, HIGH - 0.13, 0], flat);
  for (const s of [1, -1]) k.box("white", 0.1, 0.014, 1.9, [s * 0.42, HIGH - 0.166, 0]);
  k.box("black", 0.34, 0.03, 1.5, [0, HIGH - 0.17, 0], [0, 0, 0], 0.01);
  for (const s of [1, -1]) k.box("pale", 0.06, HIGH - 0.13 - 1.98, 2 * DOOR + 0.1, [s * (WIDE - 0.03), (HIGH - 0.13 + 1.98) / 2, 0]);
  for (const end of [0, Math.PI]) k.within([0, 0, 0], [0, end, 0], () => {
    // Under the windows and over them; inside another colour than outside
    wall(k, "pale", 0, 0.03, 0, 0.86);
    wall(k, "base", 0.03, 0.06, 0, 0.86);
    wall(k, "base", -0.012, 0.08, 0.86, 0.9);
    wall(k, "pale", 0, 0.06, 1.9, HIGH - 0.13);
    // Posts beside the doors and at the corners
    for (const s of [1, -1]) {
      k.box("pale", 0.07, HIGH - 0.13, 0.07, [s * (WIDE - 0.035), (HIGH - 0.13) / 2, DOOR + 0.035], [0, 0, 0], 0.012);
      k.rod("orange", [s * (WIDE - 0.11), 0.95, DOOR + 0.06], [s * (WIDE - 0.11), 1.75, DOOR + 0.06], 0.016, 8);
      k.rod("pale", [s * (WIDE - 0.13), 0.88, LONG - 0.13], [s * (WIDE - 0.13), 1.92, LONG - 0.13], 0.026, 8);
    }
    // A lamp outside at the end, and what holds it at the rail of the spoke
    k.box("white", 0.6, 0.03, 0.012, [0, 0.72, LONG + 0.006]);
    k.box("orange", 0.9, 0.05, 0.012, [0, 0.64, LONG + 0.006]);
    // Shoes that run on the masts at the stops and on the rail of the spoke, low and high
    for (const y of [0.3, 2.02]) {
      k.box("steel", 0.34, y < 1 ? 0.42 : 0.16, 0.1, [0, y, LONG + 0.05], [0, 0, 0], 0.03);
      for (const s of [1, -1]) k.box("black", 0.05, y < 1 ? 0.34 : 0.12, 0.09, [s * 0.11, y, LONG + 0.13], [0, 0, 0], 0.014);
    }
    // Lamps at the ends, and the mouth of the air
    for (const s of [1, -1]) {
      k.box("black", 0.24, 0.1, 0.02, [s * 0.36, 0.5, LONG + 0.004], [0, 0, 0], 0.006);
      k.box("white", 0.1, 0.05, 0.012, [s * 0.41, 0.5, LONG + 0.016], [0, 0, 0], 0.004);
      k.box("orange", 0.06, 0.05, 0.012, [s * 0.3, 0.5, LONG + 0.016], [0, 0, 0], 0.004);
    }
    for (let i = 0; i < 4; i++) k.box("black", 0.7, 0.016, 0.012, [0, 0.12 + i * 0.035, LONG + 0.003], [0, 0, 0], 0);
    // Inside under the window: where the line goes, and what one needs when something fails
    k.box("black", 0.5, 0.15, 0.02, [0.18, 0.72, LONG - 0.075], [0, 0, 0], 0.006);
    k.box("steel", 0.4, 0.006, 0.006, [0.18, 0.72, LONG - 0.088], [0, 0, 0], 0);
    for (let i = 0; i < 5; i++) k.box(i === 2 ? "orange" : "strip", 0.02, 0.02, 0.008, [0.02 + i * 0.08, 0.72, LONG - 0.09], [0, 0, 0], 0.003);
    k.tube("orange", 0.05, 0.05, 0.34, [-0.3, 0.3, LONG - 0.14], [0, 0, 0], 16);
    k.tube("black", 0.022, 0.03, 0.07, [-0.3, 0.5, LONG - 0.14], [0, 0, 0], 12);
    k.box("steel", 0.16, 0.02, 0.05, [-0.3, 0.36, LONG - 0.09], [0, 0, 0], 0);
  });
  // What carries it in the tunnel
  for (const s of [1, -1]) {
    k.box("steel", 0.1, 0.06, 2.3, [s * 0.5, -SKID + 0.15, 0], [0, 0, 0], 0.01);
    for (const z of [0.72, -0.72]) {
      // Magnets that hold it over the rail without touching it, sprung
      k.box("black", 0.2, 0.09, 0.62, [s * 0.5, -SKID + 0.06, z], [0, 0, 0], 0.02);
      for (let i = -2; i <= 2; i++) k.box("leather", 0.206, 0.05, 0.06, [s * 0.5, -SKID + 0.06, z + i * 0.115], [0, 0, 0], 0.01);
      for (const d of [0.2, -0.2]) k.rod("steel", [s * 0.5, -SKID + 0.1, z + d], [s * 0.5, -0.09, z + d], 0.03, 8);
    }
  }
  // Rails on which the doors run, over them and under them
  for (const s of [1, -1]) for (const y of [0.006, 2.03]) k.box("steel", 0.03, 0.02, 2 * LONG - 0.9, [s * (WIDE + 0.022), y, 0], [0, 0, 0], 0);
  // On the roof what it breathes and hears with
  k.box("panel", 0.7, 0.05, 1.1, [0, HIGH + 0.035, 0], [0, 0, 0], 0.02);
  for (let i = -3; i <= 3; i++) k.box("black", 0.5, 0.01, 0.05, [0, HIGH + 0.062, i * 0.12], [0, 0, 0], 0);
}

/** The windows, for the glass. */
const windows = () => [0, Math.PI].map((end) => standing(0.035, 0.045, 1.0).rotateX(Math.PI / 2).translate(0, 1.9, 0).rotateY(end));

/** One leaf of a door, around its own middle; alike from both sides. */
function leaf(k: Kit<RoomMat>): void {
  const w = DOOR + 0.02;
  k.box("pale", 0.034, 0.9, w, [0, 0.46, 0], [0, 0, 0], 0.008);
  k.box("orange", 0.038, 0.05, w - 0.04, [0, 0.8, 0]);
  k.box("pale", 0.034, 0.07, w, [0, 1.985, 0], [0, 0, 0], 0.008);
  for (const s of [1, -1]) {
    k.box("pale", 0.034, 1.1, 0.045, [0, 1.42, s * (w / 2 - 0.0225)]);
    for (const x of [1, -1]) k.rod("steel", [x * 0.034, 0.98, s * (w / 2 - 0.09)], [x * 0.034, 1.3, s * (w / 2 - 0.09)], 0.009, 6);
  }
}

/** An armchair with a high back that looks along -z. */
function seat(k: Kit<RoomMat>): void {
  k.tube("steel", 0.22, 0.2, 0.03, [0, 0.015, 0], [0, 0, 0], 28);
  k.tube("panel", 0.08, 0.1, 0.32, [0, 0.18, 0], [0, 0, 0], 20);
  k.box("panel", 0.54, 0.09, 0.5, [0, 0.36, 0.01], [0, 0, 0], 0.03);
  k.box("leather", 0.5, 0.11, 0.5, [0, 0.43, -0.01], [0.05, 0, 0], 0.045);
  k.box("panel", 0.54, 0.8, 0.07, [0, 0.8, 0.31], [0.13, 0, 0], 0.03);
  k.box("leather", 0.48, 0.66, 0.1, [0, 0.8, 0.255], [0.13, 0, 0], 0.04);
  for (const s of [1, -1]) {
    // Holds the shoulders, and the head
    k.box("leather", 0.09, 0.5, 0.13, [s * 0.24, 0.84, 0.21], [0.13, s * -0.35, 0], 0.035);
    k.box("leather", 0.07, 0.17, 0.12, [s * 0.14, 1.27, 0.27], [0.13, s * -0.3, 0], 0.03);
    k.box("panel", 0.075, 0.05, 0.52, [s * 0.3, 0.645, -0.07], [0, 0, 0], 0.02);
    k.box("panel", 0.05, 0.26, 0.09, [s * 0.3, 0.51, 0.08], [0, 0, 0], 0.015);
    k.box("orange", 0.045, 0.52, 0.012, [s * 0.11, 0.8, 0.2], [0.13, 0, s * 0.06]);
  }
  k.box("leather", 0.26, 0.2, 0.1, [0, 1.27, 0.32], [0.13, 0, 0], 0.04);
}

/** Where the seat at this end (its z) of a cabin at `at` stands that lies at `angle`. */
export function seatOf(at: V3, angle: number, end: number): V3 {
  const [x, z, c, s] = [-end * SEAT_OFF[0], end * SEAT_OFF[1], Math.cos(angle), Math.sin(angle)];
  return [at[0] + x * c + z * s, at[1], at[2] - x * s + z * c];
}

/** One cabin. */
export class Cabin {
  readonly group = new THREE.Group();
  private readonly leaves: THREE.Object3D[] = [];
  private readonly seats: THREE.Object3D[] = [];

  constructor(form: CabinForm) {
    this.group.add(form.hull.clone());
    for (const x of [1, -1]) for (const z of [1, -1]) {
      const o = form.leaf.clone();
      o.position.set(x * (WIDE + 0.022), 0, z * (DOOR / 2 + 0.005));
      o.userData.side = z;
      this.leaves.push(o);
    }
    for (const end of [1, -1]) {
      const o = form.seat.clone();
      o.position.fromArray(seatOf([0, 0, 0], 0, end));
      this.seats.push(o);
    }
    this.group.add(...this.leaves, ...this.seats);
  }

  /** `angle` is how it lies, `looks` where its seats look, both about y from -z; `doors` those at its +x and -x side, 0..1. */
  put(at: V3, angle: number, looks: number, doors: readonly [number, number]): void {
    this.group.position.set(...at);
    this.group.rotation.y = angle;
    this.leaves.forEach((o, i) => (o.position.z = o.userData.side * (DOOR / 2 + 0.005 + soft(doors[i < 2 ? 0 : 1]) * (DOOR - 0.02))));
    for (const o of this.seats) o.rotation.y = looks - angle;
  }
}

/** Its parts, built once for the colours of a station. */
export class CabinForm {
  readonly hull: THREE.Group;
  readonly leaf: THREE.Group;
  readonly seat: THREE.Group;

  constructor(mats: Mats, glass: THREE.Material) {
    const make = (build: (k: Kit<RoomMat>) => void, panes: THREE.BufferGeometry[]) => {
      const k = new Kit<RoomMat>();
      build(k);
      const g = k.build(mats, true, 0.1);
      for (const p of panes) {
        const pane = new THREE.Mesh(p, glass);
        pane.renderOrder = 6;
        g.add(pane);
      }
      return g;
    };
    this.hull = make(hull, windows());
    this.leaf = make(leaf, [new THREE.PlaneGeometry(DOOR - 0.06, 1.04).rotateY(Math.PI / 2).translate(0, 1.43, 0)]);
    this.seat = make(seat, []);
  }

  dispose(): void {
    for (const g of [this.hull, this.leaf, this.seat]) g.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
  }
}

/** Half the width of the tunnel: a cabin can turn in it. From its floor to its ceiling, seen from the floor of a cabin, m. */
const TUBE = 1.68;
const [BED, TOP] = [-0.42, DEEP - LID];
/** Its corners are cut off by this, m. */
const CUT = 0.55;
/** Rings and ribs repeat after this, m; so far it is drawn. */
export const EVERY = 20;
const SIGHT = 190;

/** Its outline. */
const OUTLINE = ([[1, 0, 1], [1, 1, 1], [0, 1, 1], [0, 1, -1], [1, 1, -1], [1, 0, -1], [0, 0, -1], [0, 0, 1]] as const).map(([cut, up, side], i): readonly [number, number] => {
  const x = side * (TUBE - (i === 2 || i === 3 || i === 6 || i === 7 ? CUT : 0));
  const y = up ? TOP - (cut ? CUT : 0) : BED + (cut ? CUT * 0.5 : 0);
  return [x, y];
});

/** Something along every side of that outline, `deep` m thick to the inside. */
function around(k: Kit<RoomMat>, mat: RoomMat, z0: number, z1: number, deep: number): void {
  OUTLINE.forEach(([x, y], i) => {
    const [u, v] = OUTLINE[(i + 1) % OUTLINE.length];
    const [w, a] = [Math.hypot(u - x, v - y), Math.atan2(v - y, u - x)];
    // The outline runs around against the clock: inside is to its left.
    k.within([(x + u) / 2, (y + v) / 2, (z0 + z1) / 2], [0, 0, a], () => k.box(mat, w + 0.02, 0.06 + deep, z1 - z0, [0, (deep - 0.06) / 2, 0]));
  });
}

/** A piece of it without ribs: what carries the cabins, and two lines of light. */
function bore(k: Kit<RoomMat>, z0: number, z1: number): void {
  const [mid, long] = [(z0 + z1) / 2, z1 - z0];
  around(k, "base", z0, z1, 0);
  for (const s of [1, -1]) {
    k.box("steel", 0.1, 0.1, long, [s * 0.5, BED + 0.05, mid]);
    k.box("white", 0.09, 0.02, long, [s * (TUBE - CUT / 2 - 0.03), TOP - CUT / 2 - 0.03, mid], [0, 0, s * -Math.PI / 4]);
    k.rod("black", [s * (TUBE - 0.05), 0.35, z0], [s * (TUBE - 0.05), 0.35, z1], 0.035, 6);
    k.rod("black", [s * (TUBE - 0.05), 0.24, z0], [s * (TUBE - 0.05), 0.24, z1], 0.025, 6);
    // The bands of the drive beside the rails
    k.box("leather", 0.14, 0.05, long, [s * 0.28, BED + 0.025, mid], [0, 0, 0], 0);
  }
  // On one side a tray with the cables of the station, on the other a ledge to walk out on, with a rail
  k.box("steel", 0.2, 0.02, long, [TUBE - 0.13, 0.62, mid], [0, 0, 0], 0);
  k.box("steel", 0.012, 0.06, long, [TUBE - 0.23, 0.65, mid], [0, 0, 0], 0);
  for (const [x, r, mat] of [[0.07, 0.03, "black"], [0.13, 0.022, "orange"], [0.18, 0.022, "black"]] as const) k.rod(mat, [TUBE - x, 0.66, z0], [TUBE - x, 0.66, z1], r, 6);
  k.box("panel", 0.46, 0.06, long, [-TUBE + 0.23, BED + 0.32, mid], [0, 0, 0], 0);
  k.box("orange", 0.04, 0.008, long, [-TUBE + 0.44, BED + 0.354, mid], [0, 0, 0], 0);
  k.rod("steel", [-TUBE + 0.1, 0.95, z0], [-TUBE + 0.1, 0.95, z1], 0.02, 6);
}

/** What comes back every few metres there: coils between the rails, what holds tray and hand rail, lamps. Too small to be seen
 *  at speed, and there it would flicker. */
function fittings(k: Kit<RoomMat>, z0: number, z1: number, step: number): void {
  for (let z = z0 + step / 2, i = 0; z < z1; z += step, i++) {
    k.box("steel", 0.34, 0.06, step * 0.34, [0, BED + 0.03, z], [0, 0, 0], 0);
    k.box("black", 0.2, 0.014, step * 0.2, [0, BED + 0.066, z], [0, 0, 0], 0);
    if (i % 2) continue;
    k.box("steel", 0.26, 0.05, 0.03, [TUBE - 0.13, 0.59, z], [0, 0, 0], 0);
    k.box("steel", 0.12, 0.03, 0.03, [-TUBE + 0.06, 0.93, z], [0, 0, 0], 0);
    k.box("black", 0.04, 0.32, 0.03, [-TUBE + 0.03, BED + 0.16, z], [0, 0, 0], 0);
    if (i % 4 === 0) k.box("strip", 0.02, 0.03, 0.22, [-TUBE + 0.04, BED + 0.46, z], [0, 0, 0], 0);
  }
}

/** The stop of a cabin in the floor of a hall: a hole as large as the cabin, a platform that lifts and lowers it, a mast at
 *  each end that guides it, and a lid of two halves under the floor that closes the hole while the platform is down. So at no
 *  moment does a cabin hang over nothing. The floor is y = 0. */
export class Pit {
  readonly group = new THREE.Group();
  private readonly halves: THREE.Object3D[];
  private readonly platform: THREE.Object3D;
  private readonly rams: THREE.Object3D;

  constructor(form: TunnelForm) {
    this.halves = [1, -1].map((s) => {
      const o = form.lid.clone();
      o.rotation.y = s > 0 ? 0 : Math.PI;
      return o;
    });
    [this.platform, this.rams] = [form.platform.clone(), form.rams.clone()];
    this.rams.position.y = BED - DEEP;
    this.group.add(form.pit.clone(), this.platform, this.rams, ...this.halves);
  }

  /** `share`: how far the lid is open; `down`: how far the platform is below the floor, m. */
  put(share: number, down: number): void {
    // The halves lie a little under the floor and slide aside there.
    this.halves.forEach((o, i) => {
      o.position.x = (i ? -1 : 1) * soft(share) * (PIT[1] - 0.01);
      o.visible = share < 1;
    });
    this.platform.position.y = -down;
    this.rams.scale.y = Math.max(0.01, DEEP - down);
    this.rams.visible = down < DEEP - 0.01;
  }
}

/** The masts stand so far from the middle of a stop, and what joins them over the cabin lies so high, m. */
const [MAST, HEAD] = [LONG + 0.27, HIGH + 0.36];
/** The lower edge of the floor. */
const LID_LOW = -LID + 0.03;

/** One of them, at the end +z: an upright beam with a track on which the shoes of the cabin run. */
function mast(k: Kit<RoomMat>): void {
  const [low, high] = [-LID, HEAD + 0.06];
  const [mid, long] = [(low + high) / 2, high - low];
  k.box("panel", 0.3, long, 0.07, [0, mid, MAST + 0.035], [0, 0, 0], 0.012);
  for (const s of [1, -1]) k.box("steel", 0.03, long, 0.12, [s * 0.165, mid, MAST + 0.01], [0, 0, 0], 0.006);
  k.box("steel", 0.06, long, 0.05, [0, mid, MAST - 0.02], [0, 0, 0], 0);
  // Teeth between the two halves of its track: nothing lets go without power.
  for (let y = low + 0.05; y < high - 0.1; y += 0.1) k.box("black", 0.05, 0.05, 0.02, [0, y, MAST - 0.052], [0, 0, 0], 0);
  for (const s of [1, -1]) k.box("strip", 0.01, HEAD - 0.4, 0.01, [s * 0.13, HEAD / 2, MAST - 0.004], [0, 0, 0], 0);
  k.box("panel", 0.44, 0.05, 0.24, [0, 0.025, MAST + 0.02], [0, 0, 0], 0.01);
  for (const s of [1, -1]) k.rod("steel", [s * 0.19, 0.04, MAST + 0.08], [s * 0.19, 0.07, MAST + 0.08], 0.016, 6);
}

/** The place under a stop: two walls with what moves the platform, and a ceiling with the hole for it. Where the tunnel goes
 *  on it has its own outline. */
function halt(k: Kit<RoomMat>): void {
  const [l, w] = PIT;
  const H = TOP - BED;
  const ceiling = new THREE.Shape([[-TUBE, -TUBE], [TUBE, -TUBE], [TUBE, TUBE], [-TUBE, TUBE]].map(([x, y]) => new THREE.Vector2(x, y)));
  ceiling.holes.push(new THREE.Path([[-w, -l], [-w, l], [w, l], [w, -l]].map(([x, y]) => new THREE.Vector2(x, y))));
  k.add("panel", new THREE.ExtrudeGeometry(ceiling, { depth: 0.04, bevelEnabled: false }), [0, TOP + 0.04, 0], [Math.PI / 2, 0, 0]);
  k.box("base", 2 * TUBE, 0.04, 2 * TUBE, [0, BED - 0.05, 0]);
  for (const s of [1, -1]) k.within([s * TUBE, BED, 0], [0, s * -Math.PI / 2, 0], () => {
    // From here on x runs along the wall, z into the room.
    k.box("panel", 2 * TUBE, H, 0.04, [0, H / 2, -0.01], [0, 0, 0], 0);
    for (const x of [-1.5, -0.5, 0.5, 1.5]) k.box("steel", 0.1, H, 0.09, [x, H / 2, 0.045], [0, 0, 0], 0.012);
    for (const y of [0.72, 1.95]) k.box("steel", 2 * TUBE, 0.08, 0.06, [0, y, 0.03], [0, 0, 0], 0.01);
    k.box("orange", 2 * TUBE, 0.1, 0.012, [0, 0.64, 0.034], [0, 0, 0], 0);
    for (const x of [-1, 0, 1]) k.box("white", 0.62, 0.05, 0.03, [x, 2.2, 0.05], [0, 0, 0], 0.008);
    if (s > 0) {
      // Pumps and pressure tanks of the platform
      for (const x of [-1.1, -0.86]) k.tube("orange", 0.09, 0.09, 0.9, [x, 1.3, 0.12], [0, 0, 0], 20);
      k.box("black", 0.5, 0.7, 0.14, [0.02, 1.35, 0.08], [0, 0, 0], 0.02);
      for (let i = 0; i < 6; i++) k.box(i % 3 ? "strip" : "orange", 0.05, 0.018, 0.01, [-0.12 + (i % 3) * 0.1, 1.52 - Math.floor(i / 3) * 0.07, 0.155], [0, 0, 0], 0);
      for (let i = 0; i < 5; i++) k.box("steel", 0.34, 0.014, 0.01, [0.02, 1.12 + i * 0.045, 0.152], [0, 0, 0], 0);
      for (const y of [0.9, 1.0, 1.7]) k.rod(y > 1.5 ? "orange" : "steel", [-1.1, y, 0.16], [1.6, y, 0.16], 0.022, 8);
    } else {
      // A door for those who look after it, and a ladder up to it
      k.box("base", 0.78, 1.86, 0.05, [0, 1.02, 0.05], [0, 0, 0], 0.02);
      k.box("steel", 0.06, 0.2, 0.05, [0.28, 1.05, 0.1], [0, 0, 0], 0.01);
      k.box("orange", 0.5, 0.05, 0.012, [0, 1.55, 0.08], [0, 0, 0], 0);
      for (const x of [-1.15, -0.85]) k.rod("steel", [x, 0.1, 0.13], [x, 2.1, 0.13], 0.018, 8);
      for (let y = 0.3; y < 2.1; y += 0.3) k.rod("steel", [-1.15, y, 0.13], [-0.85, y, 0.13], 0.012, 6);
      k.box("black", 0.34, 0.46, 0.05, [1.02, 1.4, 0.05], [0, 0, 0], 0.01);
      for (const y of [1.28, 1.4, 1.52]) k.box("strip", 0.22, 0.02, 0.01, [1.02, y, 0.08], [0, 0, 0], 0);
    }
  });
  // Where the tunnel begins
  const end = new THREE.Shape([[-TUBE, BED], [TUBE, BED], [TUBE, TOP], [-TUBE, TOP]].map(([x, y]) => new THREE.Vector2(x, y)));
  end.holes.push(new THREE.Path(OUTLINE.map(([x, y]) => new THREE.Vector2(x, y))));
  for (const s of [1, -1]) {
    k.add("panel", new THREE.ExtrudeGeometry(end, { depth: 0.08, bevelEnabled: false }), [0, 0, s * TUBE - 0.04]);
    k.box("white", 1.5, 0.04, 0.03, [0, TOP - 0.05, s * (TUBE - 0.06)], [0, 0, 0], 0);
    for (const x of [1, -1]) {
      k.box("orange", 0.06, 1.3, 0.02, [x * (TUBE - 0.06), 0.9, s * (TUBE - 0.06)], [0, 0, 0], 0);
      // The rails up to the platform
      k.box("steel", 0.1, 0.1, TUBE - l, [x * 0.5, BED + 0.05, s * (TUBE + l) / 2], [0, 0, 0], 0);
    }
  }
}

/** The parts of the tunnel, built once for the colours of a station. */
export class TunnelForm {
  readonly arm: THREE.Group;
  readonly ribs: THREE.Group;
  readonly middle: THREE.Group;
  readonly knot: THREE.Group;
  readonly bed: THREE.Group;
  readonly top: THREE.Group;
  /** Under a stop, in place of a knot: the place where the platform lies. */
  readonly halt: THREE.Group;
  readonly pit: THREE.Group;
  readonly lid: THREE.Group;
  readonly platform: THREE.Group;
  readonly rams: THREE.Group;

  constructor(mats: Mats) {
    const make = (build: (k: Kit<RoomMat>) => void) => {
      const k = new Kit<RoomMat>();
      build(k);
      return k.build(mats, false);
    };
    this.arm = make((k) => {
      bore(k, -SIGHT, -TUBE);
      for (let z = EVERY / 2; z < SIGHT; z += EVERY) {
        around(k, "panel", -z - 0.3, -z + 0.3, 0.07);
        around(k, "orange", -z - 0.05, -z + 0.05, 0.075);
      }
      k.box("black", 2 * TUBE, TOP - BED, 0.02, [0, (TOP + BED) / 2, -SIGHT]);
    });
    this.ribs = make((k) => {
      for (let z = EVERY / 8; z < SIGHT; z += EVERY / 4) around(k, "panel", -z - 0.07, -z + 0.07, 0.05);
      // Farther on they are smaller than a dot.
      fittings(k, -5 * EVERY / 2 - TUBE, -TUBE, EVERY / 16);
    });
    this.middle = make((k) => bore(k, -TUBE, TUBE));
    this.knot = make((k) => {
      const wall = new THREE.Shape([[-TUBE, BED], [TUBE, BED], [TUBE, TOP], [-TUBE, TOP]].map(([x, y]) => new THREE.Vector2(x, y)));
      wall.holes.push(new THREE.Path(OUTLINE.map(([x, y]) => new THREE.Vector2(x, y))));
      for (let i = 0; i < 4; i++) k.within([0, 0, 0], [0, (i * Math.PI) / 2, 0], () => {
        k.add("panel", new THREE.ExtrudeGeometry(wall, { depth: 0.05, bevelEnabled: false }), [0, 0, -TUBE]);
        k.box("orange", 0.05, 1.5, 0.02, [TUBE - 0.03, 0.9, -TUBE + 0.06]);
      });
    });
    this.bed = make((k) => {
      k.box("base", 2 * TUBE, 0.04, 2 * TUBE, [0, BED - 0.02, 0]);
      k.torus("steel", 1.5, 0.03, [0, BED, 0], [Math.PI / 2, 0, 0], 6, 48);
      for (const s of [1, -1]) k.box("steel", 0.1, 0.1, 2.7, [s * 0.5, BED + 0.05, 0]);
    });
    this.top = make((k) => k.box("base", 2 * TUBE, 0.04, 2 * TUBE, [0, TOP + 0.02, 0]));
    const [l, w] = PIT;
    this.halt = make((k) => halt(k));
    this.pit = make((k) => {
      for (const s of [1, -1]) {
        // The floor cut through: plates, beams and pipes between hall and tunnel
        k.box("black", 0.03, LID, 2 * l + 0.06, [s * (w + 0.035), -LID / 2 - 0.004, 0]);
        k.box("black", 2 * w + 0.1, LID, 0.03, [0, -LID / 2 - 0.004, s * (l + 0.035)]);
        for (const [y, h, mat] of [[-0.035, 0.06, "steel"], [-0.19, 0.03, "panel"], [-0.42, 0.05, "steel"], [LID_LOW, 0.05, "steel"]] as const) {
          k.box(mat, 0.03, h, 2 * l + 0.06, [s * (w + 0.015), y, 0], [0, 0, 0], 0);
          k.box(mat, 2 * w, h, 0.03, [0, y, s * (l + 0.015)], [0, 0, 0], 0);
        }
        k.rod("orange", [s * (w + 0.012), -0.3, -l], [s * (w + 0.012), -0.3, l], 0.012, 6);
        k.box("white", 0.012, 0.02, 2 * l - 0.3, [s * (w + 0.002), -0.5, 0], [0, 0, 0], 0);
        // Its edge in the floor of the hall
        k.box("steel", 0.09, 0.012, 2 * l + 0.18, [s * (w + 0.045), 0.004, 0], [0, 0, 0], 0);
        k.box("steel", 2 * w, 0.012, 0.09, [0, 0.004, s * (l + 0.045)], [0, 0, 0], 0);
        for (let z = -l; z < l; z += 0.24) k.box("orange", 0.05, 0.004, 0.1, [s * (w + 0.045), 0.012, z + 0.06], [0, 0.5, 0], 0);
        k.box("strip", 0.014, 0.014, 2 * l, [s * (w + 0.004), -0.012, 0]);
      }
      for (const end of [0, Math.PI]) k.within([0, 0, 0], [0, end, 0], () => mast(k));
      // What joins the masts over the cabin, with its lamps
      k.box("panel", 0.3, 0.12, 2 * MAST + 0.16, [0, HEAD, 0], [0, 0, 0], 0.02);
      for (const s of [1, -1]) k.box("strip", 0.012, 0.03, 2 * MAST, [s * 0.154, HEAD, 0], [0, 0, 0], 0);
      for (const z of [-0.8, 0, 0.8]) k.box("white", 0.16, 0.012, 0.4, [0, HEAD - 0.064, z], [0, 0, 0], 0);
    });
    this.platform = make((k) => {
      k.box("panel", 2 * w - 0.03, 0.05, 2 * l - 0.03, [0, BED - 0.02, 0], [0, 0, 0], 0.01);
      for (const s of [1, -1]) {
        k.box("steel", 0.1, 0.1, 2 * l - 0.03, [s * 0.5, BED + 0.055, 0], [0, 0, 0], 0);
        k.box("orange", 0.05, 0.008, 2 * l - 0.04, [s * (w - 0.05), BED + 0.008, 0], [0, 0, 0], 0);
        k.box("steel", 0.12, 0.12, 2 * l - 0.2, [s * 0.62, BED - 0.1, 0], [0, 0, 0], 0);
      }
    });
    // One metre high: they are drawn out as far as the platform has been lifted.
    this.rams = make((k) => {
      for (const x of [0.55, -0.55]) for (const z of [0.95, -0.95]) {
        k.tube("steel", 0.045, 0.045, 1, [x, 0.5, z], [0, 0, 0], 14);
        k.tube("black", 0.075, 0.075, 0.5, [x, 0.25, z], [0, 0, 0], 14);
      }
    });
    this.lid = make((k) => {
      k.box("panel", w - 0.004, 0.05, 2 * l - 0.01, [w / 2, -0.11, 0]);
      for (const z of [-0.9, -0.3, 0.3, 0.9]) k.box("deck", w - 0.12, 0.012, 0.44, [w / 2, -0.082, z]);
      k.box("orange", 0.05, 0.012, 2 * l - 0.06, [0.04, -0.08, 0]);
    });
  }

  dispose(): void {
    for (const g of [this.arm, this.ribs, this.middle, this.knot, this.bed, this.top, this.halt, this.pit, this.lid, this.platform, this.rams]) g.traverse((o) => o instanceof THREE.Mesh && o.geometry.dispose());
  }
}

/** Where the cabin of the player is in its tunnel. */
export interface Below {
  /** Its floor, and the height of that on its way through the tunnel. */
  at: V3;
  level: number;
  /** Which way it goes, about y from -z. */
  angle: number;
  /** From the last meeting of tunnels, and to the next one, m; nothing on the way up or down. */
  behind?: number;
  ahead?: number;
  speed: number;
  /** Under it there is nothing but the country. */
  free: boolean;
  /** Where the tunnel begins anew nearest to it there is a stop above, not a knot of tunnels. */
  stop: boolean;
}

/** The tunnel around the player: from where they are to where nobody sees anything any more. All that moves is where its rings are. */
export class Tunnel {
  readonly group = new THREE.Group();
  private readonly arms: THREE.Object3D[];
  private readonly ribs: THREE.Object3D[] = [];
  private readonly middle: THREE.Object3D;
  private readonly knot: THREE.Object3D;
  private readonly bed: THREE.Object3D;
  private readonly top: THREE.Object3D;
  private readonly halt: THREE.Object3D;

  constructor(form: TunnelForm) {
    this.arms = [0, 1, 2, 3].map((i) => {
      const o = form.arm.clone();
      const ribs = form.ribs.clone();
      this.ribs.push(ribs);
      o.add(ribs);
      o.rotation.y = (i * Math.PI) / 2;
      return o;
    });
    [this.middle, this.knot, this.bed, this.top, this.halt] = [form.middle.clone(), form.knot.clone(), form.bed.clone(), form.top.clone(), form.halt.clone()];
    this.group.add(...this.arms, this.middle, this.knot, this.bed, this.top, this.halt);
  }

  put({ at, level, angle, behind, ahead, speed, free, stop }: Below): void {
    const { group } = this;
    const deep = at[1] - level;
    const off = place(behind, ahead);
    const meets = off.meets;
    group.position.set(at[0] - Math.sin(angle) * off.at, level, at[2] - Math.cos(angle) * off.at);
    group.rotation.y = angle;
    // Only one who has gone down sees it, and over the country only until they are out of it.
    group.visible = deep < DEEP - 0.02 && deep > -2.7;
    const halts = stop && !free;
    this.arms.forEach((o, i) => (o.visible = (meets && !halts) || i % 2 === 0));
    this.middle.visible = !meets;
    this.halt.visible = meets && halts;
    this.knot.visible = meets && !halts;
    this.bed.visible = meets && !halts && !free;
    this.top.visible = meets && !halts && deep < 0.05;
    // Ribs so close to one another would only flicker when they fly past: they sink into the wall.
    this.arms.forEach((o, i) => {
      const [a, s] = [(i * Math.PI) / 2, i % 2 ? 1 : off.stretch];
      o.scale.z = s;
      o.position.set(-Math.sin(a) * TUBE * (1 - s), 0, -Math.cos(a) * TUBE * (1 - s));
    });
    const sunk = THREE.MathUtils.smoothstep(speed, 25, 60);
    for (const o of this.ribs) {
      o.visible = sunk < 1;
      o.scale.set(1 + 0.05 * sunk, 1 + 0.05 * sunk, 1);
    }
  }
}

/** Where the next ring of the pattern begins, seen from the cabin along its way, m, and whether tunnels meet there. At both ends
 *  of a stretch the pattern begins anew; on the way from one to the other it is stretched a little. */
export function place(behind?: number, ahead?: number): { at: number; meets: boolean; stretch: number } {
  if (behind === undefined || ahead === undefined) return { at: 0, meets: true, stretch: 1 };
  const all = behind + ahead;
  const n = Math.max(1, Math.round(all / EVERY));
  const u = (behind / all) * n;
  const nearest = Math.round(u);
  const at = ((nearest - u) * all) / n;
  return { at, meets: nearest === 0 || nearest === n, stretch: all / n / EVERY };
}

/** The one of two directions of something whose ends are alike that is closer to `was`. */
export function alike(angle: number, was?: number): number {
  if (was === undefined) return angle;
  const off = angle - was;
  return was + off - Math.PI * Math.round(off / Math.PI);
}
