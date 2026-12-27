// Tidewater, the gateway at the Moon, 4.8 km long (AP-63), after the sketch by Jojo (27.12.2026): the yard, four rows of
// docks, the turning cylinder in which people live, and the fields for the Sun, all on one long axis (y). Everything
// that decides something, sizes and ports, comes from the core (sim::station); this is only what it looks like.
//
// The cylinder turns so that its outer skin has weight like on Earth. People live on five decks within the skin; above
// their roofs there are meadows, woods and houses around a hollow 740 m wide, lit by a tube in the axis. Both ends are of glass.
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import * as THREE from "three";

import type { YardChamber } from "@/core/sortie";

import { chunk, coarse, Kit, type V3 } from "./kit";
import { decal, FINE, type Mat, type Materials } from "./models";
import { lookOf } from "./ships";
import { random } from "./textures";

const FLAT: V3 = [Math.PI / 2, 0, 0];
const TAU = 2 * Math.PI;
/** The cylinder: from, to, its skin, the ground inside, m. What stands out of the skin ends at 400. */
const LIVING = { from: 550, to: 1550, skin: 391, ground: 372 } as const;
const TUBES = [150, -350, -850, -1350] as const;
const TUBE = { half: 336, r: 9 } as const;
const BERTHS = [75, -75, 190, -190, 305, -305] as const;
const PORT = 16;
const FIELD_ROWS = [1730, 2000, 2270] as const;
const FIELD = { from: 24, to: 570, half: 120 } as const;
const FOOT = -2420;

/** Along x instead of y. */
const LYING: V3 = [0, 0, -Math.PI / 2];

const around = (k: Kit<Mat>, n: number, build: (i: number) => void, start = 0) => {
  for (let i = 0; i < n; i++) k.within([0, 0, 0], [0, start + (i * TAU) / n, 0], () => build(i));
};

/** Turned inside out: for walls one sees from within. */
function within(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const index = g.index!;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i);
    index.setX(i, index.getX(i + 1));
    index.setX(i + 1, a);
  }
  const n = g.getAttribute("normal");
  for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
  return g;
}

/** Around the foot of the middle spoke on this side there is a park to walk in (rooms.ts): nothing of the country stands
 *  there. Half its size, m. */
const CLEARING = 58;

/** What turns: skin, windows, the glass ends, and the country inside. */
function living(m: Materials): THREE.Group {
  const k = new Kit<Mat>(true);
  const rnd = random(1200);
  const { from, to, skin, ground } = LIVING;
  const third = (to - from) / 3;
  // Three parts with a strong ring at every seam
  for (let i = 0; i < 3; i++) {
    const [a, b] = [from + i * third + 7, from + (i + 1) * third - 7];
    k.lathe("shell", [[skin - 5, a], [skin, a + 5], [skin, b - 5], [skin - 5, b]], [0, 0, 0], [0, 0, 0], 96);
    for (const y of [a + 46, a + 92, (a + b) / 2, b - 92, b - 46]) k.torus("armor", skin, 2.4, [0, y, 0], FLAT, 3, 96);
    // Rows of windows in the floors: from in there one looks down at the stars
    for (let row = 0; row < 14; row++) {
      const y = a + 24 + (row * (b - a - 48)) / 13;
      const n = 120;
      for (let j = 0; j < n; j++) {
        if (Math.floor(j / 6 + row * 0.7) % 3 === 0 || rnd() < 0.3) continue;
        k.within([0, 0, 0], [0, (j * TAU) / n, 0], () => k.pane("window", 11, 3.4, [0, y, skin + 2]));
      }
    }
    // Houses that stand out of the skin, with gardens behind tall panes
    around(k, 6, (j) => {
      const y = (a + b) / 2 + (j % 2 ? 42 : -42);
      k.box("armor", 78, 128, 26, [0, y, skin - 6], [0, 0, 0], 5);
      k.box("hull", 66, 116, 14, [0, y, skin + 2], [0, 0, 0], 2);
      for (let u = 0; u < 5; u++) for (let v = 0; v < 9; v++) if (rnd() < 0.82) k.pane("window", 9.4, 8.2, [(u - 2) * 12.4, y + (v - 4) * 12.2, skin + 10.4]);
      for (const s of [-1, 1]) k.box("lamp", 2, 2, 1, [s * 36, y + 60, skin + 8.4]);
    }, i * 0.35);
    // Ducts, radiators flat on the skin
    around(k, 9, (j) => {
      k.rod("steel", [30, a + 8, skin + 1.4], [30, b - 8, skin + 1.4], 2.2, 6);
      if (j % 3 === 0) k.box("radiator", 34, b - a - 120, 1.6, [76, (a + b) / 2, skin - 0.5], [0, 0.19, 0]);
    }, 0.31);
  }
  for (let i = 0; i <= 3; i++) {
    const y = from + i * third;
    const end = i === 0 || i === 3;
    k.lathe("armor", [[skin - 12, y - 11], [398, y - 8], [400, y - 4], [400, y + 4], [398, y + 8], [skin - 12, y + 11]], [0, 0, 0], [0, 0, 0], 96);
    k.torus(end ? "orange" : "dark", 400, 1.4, [0, y, 0], FLAT, 5, 96);
    around(k, 24, (j) => k.box(end && j % 2 ? "red" : "lamp", 2.6, 2.6, 1.4, [0, y, 400.6]));
  }

  // The two ends: glass between spokes, a rim, and the hub that runs on bearings
  for (const [y, s] of [[from, -1], [to, 1]] as const) {
    around(k, 12, () => {
      k.box("armor", 5, 4.5, ground - 26, [0, y, (ground + 26) / 2]);
      k.rod("steel", [0, y + s * 16, 36], [0, y + s * 3, 220], 1.3, 6);
    });
    for (const r of [120, 210, 300]) k.torus("steel", r, 1.6, [0, y, 0], FLAT, 5, 72);
    k.lathe("armor", [[ground - 6, y - 5], [skin - 2, y - 5], [skin - 2, y + 5], [ground - 6, y + 5]], [0, 0, 0], [0, 0, 0], 96);
    k.lathe("hull", s > 0 ? [[40, y - 12], [40, y + 12], [30, y + 24], [15, y + 26]] : [[15, y - 26], [30, y - 24], [40, y - 12], [40, y + 12]], [0, 0, 0], [0, 0, 0], 40);
    k.torus("gold", 31, 2, [0, y + s * 24, 0], FLAT, 8, 40);
    around(k, 10, () => k.pane("window", 7, 3, [0, y + s * 5, 40.2]));
  }

  // The country inside: ground, woods, houses, and the terraces towards the glass
  const country = new THREE.CylinderGeometry(ground, ground, to - from - 10, 96, 1, true);
  const uv = country.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, uv.getY(i) * 3);
  const land = new Kit<Mat>(true);
  land.add("meadow", within(country), [0, (from + to) / 2, 0]);
  const clear = (angle: number, y: number) => {
    // Its spoke points along x.
    const off = Math.abs(((angle - TAU / 4 + 1.5 * TAU) % TAU) - TAU / 2) * ground;
    return Math.hypot(off, y - (from + to) / 2) < CLEARING;
  };
  for (let i = 0; i < 230; i++) {
    const y = from + 40 + rnd() * (to - from - 80);
    const row = Math.round(rnd() * 11) / 12;
    const angle = row * TAU + 0.05 + rnd() * 0.16;
    if (clear(angle, y)) continue;
    land.within([0, 0, 0], [0, angle, 0], () => {
      const h = 5 + 12 * rnd() * rnd();
      const [mat, w, l]: [Mat, number, number] = [rnd() < 0.7 ? "bay" : "sand", 9 + 12 * rnd(), 9 + 16 * rnd()];
      const turned: V3 = [0, 0, rnd() < 0.5 ? 0 : 0.5];
      land.box(mat, w, l, h, [0, y, ground - h / 2], turned);
      for (let z = 2.4; z < h - 1; z += 4) land.box("window", w + 0.3, l * 0.55, 1.1, [0, y, ground - z], turned);
    });
  }
  for (let i = 0; i < 520; i++) {
    const y = from + 25 + rnd() * (to - from - 50);
    const r = 3 + 4.5 * rnd();
    const angle = Math.round(rnd() * 17) / 18 * TAU + 0.13 * rnd();
    if (clear(angle, y)) continue;
    k.within([0, 0, 0], [0, angle, 0], () => land.add("garden", mergeVertices(new THREE.IcosahedronGeometry(r, 0)), [0, y, ground - r * 0.7]));
  }
  // Lifts from the weightless axis out to the ground, and the tube that makes day and night
  for (const y of [from + 170, (from + to) / 2, to - 170]) {
    around(k, 4, () => {
      k.rod("hull", [0, y, 12], [0, y, ground], 1.52, 12);
      // The capsules run down at the side.
      k.box("dark", 0.3, 0.16, ground - 12, [0, y + 1.58, (ground + 12) / 2]);
      for (let z = 40; z < ground - 41; z += 40) k.torus("steel", 1.6, 0.16, [0, y, z], [0, 0, 0], 4, 14);
    });
    k.torus("steel", 14, 3, [0, y, 0], FLAT, 6, 24);
  }
  const group = k.build(m, true, FINE.carillon);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, to - from - 60, 16, 1, true), m.lamp.clone());
  tube.position.y = (from + to) / 2;
  tube.name = "daylight";
  group.add(tube);

  const glass = new Kit<Mat>(true);
  for (const y of [from, to]) glass.lathe("pane", [[38, y - 0.6], [ground, y - 0.6], [ground, y + 0.6], [38, y + 0.6]], [0, 0, 0], [0, 0, 0], 72);
  const panes = glass.build(m, false);
  // One has to see through it from any distance.
  panes.userData.apart = true;
  const name = decal("TIDEWATER", "#232a33", skin + 1.2, 62);
  name.position.y = (from + to) / 2;
  name.rotation.y = 0.52;
  group.add(panes, name, countryside(land, m));
  return group;
}

/** The country in the light of the tube alone, which is no lamp of the scene: the Sun does not get through the skin.
 *  What looks towards the axis is bright. The map has its own surfaces, for them nothing changes. */
function countryside(land: Kit<Mat>, m: Materials): THREE.Group {
  if (!(m.meadow instanceof THREE.MeshStandardMaterial)) return land.build(m, false);
  const lit = (map: THREE.Texture | null, color: string) => new THREE.MeshBasicMaterial({ map, color, vertexColors: true });
  const lights = { meadow: lit(m.meadow.map, "#c6c0b2"), garden: lit(null, "#35502a"), bay: lit(m.bay.map, "#c9c4b8"), sand: lit(m.sand.map, "#a58f6c") };
  const group = land.build({ ...m, ...lights }, false);
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshBasicMaterial)) return;
    const [at, n] = [o.geometry.getAttribute("position"), o.geometry.getAttribute("normal")];
    const shade = new Float32Array(3 * at.count);
    for (let i = 0; i < at.count; i++) {
      const facing = -(at.getX(i) * n.getX(i) + at.getZ(i) * n.getZ(i)) / Math.hypot(at.getX(i), at.getZ(i));
      shade.fill(0.34 + 0.66 * Math.max(0, facing), 3 * i, 3 * i + 3);
    }
    o.geometry.setAttribute("color", new THREE.BufferAttribute(shade, 3));
  });
  group.userData.lights = Object.values(lights);
  group.name = "country";
  return group;
}

/** How bright the country is by night, of its light by day: enough to find one's way. */
export const MOONLIT = 0.12;

/** Four tubes across the axis, six ports on either side of each. */
function docks(k: Kit<Mat>, tube: number): void {
  const rnd = random(77 + tube);
  const y0 = TUBES[tube];
  const { half, r } = TUBE;
  const paint: Mat[] = ["orange", "sand", "blue", "hull", "foil", "dark"];
  k.within([0, y0, 0], [0, 0, 0], () => {
    k.tube("hull", r - 0.6, r - 0.6, 2 * half, [0, 0, 0], LYING, 24);
    for (const s of [1, -1]) k.lathe("armor", [[r - 1, 0], [r, 2], [r, 14], [r - 3, 17], [0, 17]], [s * (half - 8), 0, 0], [0, 0, (-s * Math.PI) / 2], 24);
    for (let x = -half + 16; x < half; x += 23) k.torus("dark", r - 0.3, 0.8, [x, 0, 0], [0, Math.PI / 2, 0], 4, 24);
    for (const s of [1, -1]) for (let x = -half + 24; x < half; x += 7.7) if (Math.abs(x) > 22 && rnd() < 0.8) k.pane("window", 4.6, 1.5, [x, 1.4, s * (r - 0.4)], [0, s > 0 ? 0 : Math.PI, 0]);
    // The knot at the strut
    k.box("armor", 40, 34, 34, [0, 0, 0], [0, 0, 0], 4);
    k.box("orange", 40.6, 3, 34.6, [0, 12, 0]);
    for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      k.rod("steel", [sx * 14, 90, sz * 9], [sx * 120, 4, sz * 6], 1.1, 6);
      k.rod("steel", [sx * 14, -90, sz * 9], [sx * 120, -4, sz * 6], 1.1, 6);
    }
    for (const x of BERTHS) for (const s of [1, -1]) {
      k.within([x, 0, 0], [s > 0 ? 0 : Math.PI, 0, 0], () => {
        k.box("armor", 15, 8, 15, [0, 8.6, 0], [0, 0, 0], 1.4);
        k.lathe("steel", [[4.6, 11], [4.4, 12.6], [3.2, PORT - 2.2], [3.2, PORT - 0.2], [2.7, PORT], [2.2, PORT], [1.6, PORT - 0.8], [0, PORT - 0.8]], [0, 0, 0], [0, 0, 0], 20);
        k.torus("orange", 5, 0.45, [0, 12.4, 0], FLAT, 4, 24);
        k.torus("dark", 3.2, 0.24, [0, PORT - 0.3, 0], FLAT, 4, 24);
        for (let i = 0; i < 8; i++) {
          const a = (i * TAU) / 8;
          k.box(i % 2 ? "lamp" : "green", 0.45, 0.3, 0.45, [4.1 * Math.cos(a), 13.2, 4.1 * Math.sin(a)]);
        }
        // Arms with floodlights, tanks and goods beside the port
        for (const e of [1, -1]) {
          k.rod("steel", [e * 7, 10, 6], [e * 13, 21, 8], 0.35, 6);
          k.box("lamp", 2.4, 1, 1, [e * 13, 21.2, 7.6]);
          k.lathe(e > 0 ? "foil" : "hull", [[0, -9], [2.6, -8.2], [3.6, -5.6], [3.6, 5.6], [2.6, 8.2], [0, 9]], [e * 15, 7, -6], LYING, 12);
        }
      });
    }
    // Goods stacked in frames between the ports
    for (const x of [-250, -132, 132, 250]) for (const s of [1, -1]) {
      k.box("gun", 58, 1, 14, [x, s * 9.4, 0]);
      for (let i = 0; i < 6; i++) for (const z of [-3.6, 3.6]) {
        const high = 1 + Math.floor(2.4 * rnd());
        for (let j = 0; j < high; j++) k.box(paint[Math.floor(rnd() * paint.length)], 8.4, 3.6, 6.2, [x + (i - 2.5) * 9.4, s * (11.9 + 3.8 * j), z]);
      }
    }
  });
}

/** The strut on which everything but the cylinder hangs, and the mast of the solar fields. */
function spine(k: Kit<Mat>): void {
  k.tube("hull", 6.4, 6.4, 520 - FOOT, [0, (520 + FOOT) / 2, 0], [0, 0, 0], 20);
  k.truss("steel", FOOT, 520, 9.2, 0.55);
  k.lathe("armor", [[9, 505], [22, 508], [27, 514], [27, 522], [18, 526]], [0, 0, 0], [0, 0, 0], 40);
  k.torus("gold", 24, 1.8, [0, 523, 0], FLAT, 8, 40);
  for (let y = FOOT + 30; y < 500; y += 31) around(k, 2, () => k.pane("window", 1.4, 5, [0, y, 6.5]), y);
  // Workshops, stores and tanks where docks and yard meet, below the last row
  for (const [y, h, r] of [[-1480, 60, 13.6], [-1560, 44, 13.6], [-2170, 24, 13.6]] as const) {
    k.lathe("shell", [[8, y - h / 2], [r, y - h / 2 + 5], [r, y + h / 2 - 5], [8, y + h / 2]], [0, 0, 0], [0, 0, 0], 32);
    around(k, 14, (i) => {
      for (let d = -h / 2 + 10; d < h / 2 - 6; d += 7) if ((i * 5 + d) % 3) k.pane("window", 3, 1.6, [0, y + d, r + 0.1]);
    });
  }
  // The mast above the cylinder
  k.tube("hull", 4, 4, 860, [0, 1990, 0], [0, 0, 0], 16);
  k.truss("steel", 1580, 2415, 5.6, 0.45);
  k.lathe("armor", [[14, 1574], [26, 1578], [26, 1592], [9, 1600]], [0, 0, 0], [0, 0, 0], 40);
  k.lathe("dark", [[9, 2408], [9, 2416], [3, 2424], [0, 2470]], [0, 0, 0], [0, 0, 0], 16);
  k.box("red", 3, 3, 3, [0, 2424, 0]);
  k.box("red", 3, 3, 3, [0, FOOT - 3, 0]);
}

/** Three rows of cells that turn about the axis towards the Sun; they look along z. */
function fields(m: Materials): THREE.Group {
  const k = new Kit<Mat>(true);
  const { from, to, half } = FIELD;
  for (const y of FIELD_ROWS) {
    k.lathe("armor", [[6, y - 14], [10, y - 9], [10, y + 9], [6, y + 14]], [0, 0, 0], [0, 0, 0], 24);
    for (const s of [1, -1]) {
      k.within([0, y, 0], [0, 0, 0], () => {
        k.rod("steel", [s * 8, 0, -4], [s * to, 0, -4], 2.2, 8);
        for (const e of [1, -1]) {
          k.rod("steel", [s * 8, e * 8, -6], [s * to, e * 60, -3], 0.9, 6);
          k.rod("steel", [s * from, e * half, -1.6], [s * to, e * half, -1.6], 0.9, 6);
        }
        const [nx, ny] = [7, 4];
        const [w, h] = [(to - from) / nx, (2 * half) / ny];
        for (let i = 0; i < nx; i++) {
          const x = from + (i + 0.5) * w;
          k.rod("steel", [s * (x + w / 2), -half, -1.6], [s * (x + w / 2), half, -1.6], 0.9, 6);
          for (let j = 0; j < ny; j++) {
            const [cx, cy] = [s * x, (j - (ny - 1) / 2) * h];
            // Only its back: from afar the chip could not tell which of two close walls is in front.
            k.pane("gun", w - 3, h - 3, [cx, cy, -0.8], [0, Math.PI, 0]);
            k.pane("solar", w - 3.6, h - 3.6, [cx, cy, 0]);
          }
        }
        k.box("red", 2.4, 2.4, 2.4, [s * (to + 1), 0, -2]);
      });
    }
  }
  return k.build(m, true, FINE.carillon);
}

/** The frame of a chamber, its lamps, and the covered way that leads there from the strut. */
function chamber(k: Kit<Mat>, { at, half, model }: YardChamber): void {
  const { x: hx, y: hy, z: hz } = half;
  const s = Math.sign(at.x);
  k.within([at.x, at.y, at.z], [0, 0, 0], () => {
    const thick = 0.028 * Math.min(hx, hy, hz) + 0.7;
    const edge = (a: V3, b: V3) => {
      // Two chords with a zigzag between: a girder one can see through
      const [p, q] = [new THREE.Vector3(...a), new THREE.Vector3(...b)];
      const inward = p.clone().add(q).multiplyScalar(-0.5).normalize().multiplyScalar(4.4 * thick);
      const [p2, q2] = [p.clone().add(inward), q.clone().add(inward)];
      k.rod("orange", a, b, thick, 6);
      k.rod("steel", p2.toArray(), q2.toArray(), 0.6 * thick, 6);
      const n = Math.max(2, Math.round(p.distanceTo(q) / (6 * thick)));
      for (let i = 0; i < n; i++) k.rod("steel", (i % 2 ? p : p2).clone().lerp(i % 2 ? q : q2, i / n).toArray(), (i % 2 ? p2 : p).clone().lerp(i % 2 ? q2 : q, (i + 1) / n).toArray(), 0.36 * thick, 5);
    };
    const bays = Math.max(2, Math.round(hx / 34));
    for (const [e, f] of [[1, 1], [1, -1], [-1, -1], [-1, 1]]) edge([-hx, e * hy, f * hz], [hx, e * hy, f * hz]);
    for (let i = 0; i <= bays; i++) {
      const x = -hx + (2 * hx * i) / bays;
      const plain = i > 0 && i < bays;
      const c: V3[] = [[x, hy, hz], [x, hy, -hz], [x, -hy, -hz], [x, -hy, hz]];
      c.forEach((p, j) => (plain ? k.rod("orange", p, c[(j + 1) % 4], 0.6 * thick, 6) : edge(p, c[(j + 1) % 4])));
    }
    // Stays across the far sides
    for (let i = 0; i < bays; i++) {
      const [a, b] = [-hx + (2 * hx * i) / bays, -hx + (2 * hx * (i + 1)) / bays];
      for (const f of [1, -1]) k.rod("steel", [a, -hy, f * hz], [b, hy, f * hz], 0.3 * thick, 5);
      k.rod("steel", [a, hy, -hz], [b, hy, hz], 0.3 * thick, 5);
      k.rod("steel", [a, -hy, hz], [b, -hy, -hz], 0.3 * thick, 5);
    }
    for (const x of [-0.94, 0, 0.94]) for (const [e, f] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.box("lamp", 3.2, 1.6, 1.6, [x * hx, e * (hy - 5), f * (hz - 5)]);
    // Gallery with workshops along the back, two cranes on rails
    k.box("hull", 1.7 * hx, 8, 9, [0, hy - 8, -hz + 8], [0, 0, 0], 1);
    for (let x = -0.8 * hx; x < 0.8 * hx; x += 6.4) k.pane("window", 4.4, 2, [x, hy - 7.4, -hz + 12.6]);
    for (const x of model === undefined ? [0.6] : [-0.55, 0.38]) {
      k.box("orange", 5, 5, 2 * hz - 4, [x * hx, -hy + 5, 0], [0, 0, 0], 0.6);
      k.rod("steel", [x * hx, -hy + 6, 0.35 * hz], [x * hx + 5, -0.62 * hy, 0.45 * hz], 1, 8);
      k.rod("steel", [x * hx + 5, -0.62 * hy, 0.45 * hz], [x * hx - 4, -0.4 * hy, 0.3 * hz], 0.7, 8);
      k.box("lamp", 1.4, 1.4, 1.4, [x * hx - 4, -0.4 * hy, 0.3 * hz]);
    }
    // Plates and frames that wait to be built in
    for (let i = 0; i < 5; i++) k.box(i % 2 ? "armor" : "sand", 7, 0.5, 9, [(-0.8 + 0.14 * i) * hx, -hy + 4 + 0.7 * i, -0.72 * hz], [0, 0.2 * i, 0]);
  });
  const reach = Math.abs(at.x) - hx;
  const y = at.y + hy - 8;
  k.rod("hull", [s * 6, y, 0], [s * (reach + 6), y, 0], 3.2, 12);
  k.rod("hull", [s * (reach + 6), y, 2], [s * (reach + 6), y, -hz + 8], 3, 12);
  for (const f of [1, -1]) k.rod("steel", [s * 9, at.y - hy, f * 9], [s * reach, at.y - hy, f * hz], 0.9, 6);
}

/** Whether every corner belongs to something large enough to be seen in a yard this wide. */
function large(g: THREE.BufferGeometry, least: number): boolean[] {
  const index = g.index!;
  const p = g.getAttribute("position");
  const root = Array.from({ length: p.count }, (_, i) => i);
  const find = (i: number): number => {
    while (root[i] !== i) i = root[i] = root[root[i]];
    return i;
  };
  for (let i = 0; i < index.count; i += 3) for (const j of [1, 2]) root[find(index.getX(i + j))] = find(index.getX(i));
  const boxes = new Map<number, THREE.Box3>();
  const at = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const r = find(i);
    if (!boxes.has(r)) boxes.set(r, new THREE.Box3());
    boxes.get(r)!.expandByPoint(at.fromBufferAttribute(p, i));
  }
  return root.map((_, i) => boxes.get(find(i))!.getSize(at).length() > least);
}

/** What the yard has done of a ship: plates from the stern up to `done`, a ragged seam, then bare frames. */
function halfBuilt(m: Materials, ship: THREE.Group, done: number, seed: number): THREE.Group {
  ship.updateMatrixWorld(true);
  const all: { g: THREE.BufferGeometry; material: THREE.Material }[] = [];
  const box = new THREE.Box3();
  ship.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || o.userData.fine || !Object.values(m).includes(o.material as THREE.MeshStandardMaterial)) return;
    const g = coarse(o.geometry as THREE.BufferGeometry).clone().applyMatrix4(o.matrixWorld);
    g.computeBoundingBox();
    box.union(g.boundingBox!);
    all.push({ g, material: o.material as THREE.Material });
  });
  const [y0, y1] = [box.min.y, box.max.y];
  const seam = y0 + (y1 - y0) * done;
  /** Plates are put on one by one. */
  const ragged = (x: number, y: number, z: number) => {
    const [i, j] = [Math.floor(y / 3.1), Math.floor((Math.atan2(z, x) / TAU) * 14)];
    const r = Math.abs(Math.sin(i * 127.1 + j * 311.7 + seed * 74.7) * 43758.5453) % 1;
    return y < seam - 9 + 18 * r;
  };
  const group = new THREE.Group();
  const lights = new Set<THREE.Material>([m.window, m.lamp, m.red, m.green, m.panel, m.ember]);
  const [n, slice] = [16, 4.2];
  const slices = Math.ceil((y1 - y0) / slice);
  const support = Array.from({ length: slices + 1 }, () => new Float32Array(n));
  for (const { g, material } of all) {
    const p = g.getAttribute("position");
    const index = g.index!;
    const solid = [m.hull, m.armor, m.shell, m.dark].includes(material as THREE.MeshStandardMaterial);
    const kept: number[] = [];
    const seen = large(g, solid && material !== m.dark ? 5 : 11);
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      const mean = (f: (j: number) => number) => (f(a) + f(b) + f(c)) / 3;
      if (seen[a] && ragged(mean((j) => p.getX(j)), mean((j) => p.getY(j)), mean((j) => p.getZ(j)))) kept.push(a, b, c);
      if (!solid) continue;
      // Long plates count for every slice they run through.
      const [lo, hi] = [Math.min(p.getY(a), p.getY(b), p.getY(c)), Math.max(p.getY(a), p.getY(b), p.getY(c))];
      for (let s = Math.max(0, Math.ceil((lo - y0) / slice)); s <= (hi - y0) / slice; s++) {
        const y = y0 + s * slice;
        for (const [u, v] of [[a, b], [b, c], [c, a]]) {
          const [yu, yv] = [p.getY(u), p.getY(v)];
          if ((yu - y) * (yv - y) > 0 || yu === yv) continue;
          const t = (y - yu) / (yv - yu);
          const [x, z] = [p.getX(u) + t * (p.getX(v) - p.getX(u)), p.getZ(u) + t * (p.getZ(v) - p.getZ(u))];
          for (let d = 0; d < n; d++) support[s][d] = Math.max(support[s][d], x * Math.cos((d * TAU) / n) + z * Math.sin((d * TAU) / n));
        }
      }
    }
    if (kept.length > 0) {
      g.setIndex(kept);
      const mesh = new THREE.Mesh(mergeVertices(g), lights.has(material) ? m.gun : material);
      mesh.castShadow = mesh.receiveShadow = true;
      group.add(mesh);
    }
    g.dispose();
  }
  const k = new Kit<Mat>(true);
  const rib = (s: number): V3[] => support[s].reduce<V3[]>((list, h, d) => {
    const next = support[s][(d + 1) % n];
    const [a, step] = [(d * TAU) / n, TAU / n];
    const along = (next - h * Math.cos(step)) / Math.sin(step);
    list.push([h * Math.cos(a) - along * Math.sin(a), y0 + s * slice, h * Math.sin(a) + along * Math.cos(a)]);
    return list;
  }, []);
  let before: V3[] | undefined;
  for (let s = Math.max(1, Math.floor((seam - 14 - y0) / slice)); s < slices; s++) {
    if (Math.max(...support[s]) < 1) continue;
    const now = rib(s).map(([x, y, z]): V3 => [0.965 * x, y, 0.965 * z]);
    now.forEach((p, i) => {
      k.rod("sand", p, now[(i + 1) % n], 0.24, 4);
      if (before && i % 2 === 0) k.rod("steel", before[i], p, 0.16, 4);
    });
    before = now;
  }
  k.rod("steel", [0, seam - 12, 0], [0, y1 - 0.1 * (y1 - y0), 0], 0.8, 8);
  if (before) group.add(k.build(m, true));
  return group;
}

/** Where somebody is at work: sparks are thrown there. */
export interface Work {
  at: THREE.Vector3;
  /** Half as wide as the ship and the seam. */
  reach: number;
}

export interface Tidewater {
  group: THREE.Group;
  /** The cylinder; it turns about y. */
  living: THREE.Group;
  /** The solar fields; they turn about y, too, and look along z. */
  fields: THREE.Group;
  works: Work[];
  /** How bright the day in the cylinder is, 0 to 1. */
  daylight: (much: number) => void;
}

export function buildTidewater(m: Materials, yard: readonly YardChamber[]): Tidewater {
  const group = new THREE.Group();
  const part = (build: (k: Kit<Mat>) => void) => {
    const k = new Kit<Mat>(true);
    build(k);
    group.add(chunk(k.build(m, true, FINE.carillon)));
  };
  part(spine);
  TUBES.forEach((_, i) => part((k) => docks(k, i)));
  // They hang on the strut in pairs.
  for (let i = 0; i < yard.length; i += 2) part((k) => yard.slice(i, i + 2).forEach((c) => chamber(k, c)));
  const works: Work[] = [];
  yard.forEach(({ at, model, done }, i) => {
    if (model === undefined) return;
    const look = lookOf(model);
    const ship = chunk(halfBuilt(m, look.build(m), done, i));
    // Its bow points away from the axis.
    ship.position.set(at.x, at.y, at.z);
    ship.rotation.z = at.x > 0 ? -Math.PI / 2 : Math.PI / 2;
    group.add(ship);
    const box = new THREE.Box3().setFromObject(ship);
    const s = Math.sign(at.x);
    const [stern, bow] = s > 0 ? [box.min.x, box.max.x] : [box.max.x, box.min.x];
    works.push({ at: new THREE.Vector3(stern + (bow - stern) * done, at.y, at.z), reach: 0.3 * (box.max.y - box.min.y) });
  });
  const turning = living(m);
  const cells = fields(m);
  turning.userData.turns = cells.userData.turns = true;
  group.add(turning, cells);
  const tube = turning.getObjectByName("daylight") as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  const lights = (turning.getObjectByName("country")?.userData.lights ?? []) as THREE.MeshBasicMaterial[];
  const usual = lights.map((x) => ({ x, color: x.color.clone() }));
  const { emissiveIntensity: power } = tube.material;
  const daylight = (much: number) => {
    for (const { x, color } of usual) x.color.copy(color).multiplyScalar(MOONLIT + (1 - MOONLIT) * much);
    tube.material.emissiveIntensity = power * (0.03 + 0.97 * much);
  };
  return { group, living: turning, fields: cells, works, daylight };
}

