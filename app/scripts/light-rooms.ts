// Every room of the ships and stations as the tracer of light needs it (bake-light.ts): its triangles with their colours,
// its lamps and the box its light is worked out in. Also used by the test that notices when a room has changed since.
import * as THREE from "three/webgpu";

import { RoomKind, ShipModel, shipPlan, SortieStation } from "@/core/sortie";
import { STYLES } from "@/probe3d/bridge/bridge";
import { buildCabinMaterials, type cabinSurfaces } from "@/probe3d/cabin";
import type { Board } from "@/probe3d/inside/board";
import { QUARTER, STATIONS, TASTES } from "@/probe3d/inside/interior";
import { type Cell, layout, type Layout, stationLayout } from "@/probe3d/inside/layout";
import type { Room } from "@/probe3d/bridge/parts";
import type { Block } from "@/probe3d/inside/light";
import { buildRoom, lampColor } from "@/probe3d/inside/rooms";

export interface Site extends Pick<Block, "key" | "a" | "way" | "slope" | "low" | "size" | "of"> {
  corners: number[];
  /** Colour of every triangle, by number. */
  made: number[];
  colors: THREE.Color[];
  /** Number of the colour that shines, and the colour of its light: all lamps one sees in the rooms. */
  shines?: { made: number; light: string };
  /** Points of light, as somebody set them for a bridge or a dome. */
  lamps: Room["lamps"];
  /** Light that is everywhere, with bridges: displays, lines of light, buttons. */
  plain: number;
  /** Of a round hall: from this height on, m over the floor, there is only its dome, a shell that looks outwards. */
  dome?: number;
  /** Open ground under a wide lamp far above: no need to trace anything. Its light, and how much of it comes from there. */
  open?: { light: string; power: number; from: number };
}

/** Pictures and signs give no light here, only their plates count. */
const PLATES = { sign: (_: string, w: number) => new THREE.PlaneGeometry(w, w / 8), picture: (_: number, w: number) => new THREE.PlaneGeometry(w, w * 0.66) } as unknown as Board;
/** Lines have no surface; a corner of them carries something else than its place. */
const LINES = ["strip", "seam", "groove"];
const NONE = { map: null, normalMap: null, orm: null } as unknown as ReturnType<typeof cabinSurfaces>["plates"];
const BARE = { plates: NONE, smooth: NONE, hide: NONE } as ReturnType<typeof cabinSurfaces>;
/** Dirt, joints and grain take away some of what the paint would throw back. */
const WORN = 0.85;

type Shape = Pick<Site, "corners" | "made" | "colors" | "shines">;

function shape(group: THREE.Object3D, lines: ReadonlySet<THREE.Material>, lamps?: { mat: THREE.Material; light: string }): Shape {
  const s: Shape = { corners: [], made: [], colors: [] };
  const known = new Map<THREE.Material, number>();
  const p = new THREE.Vector3();
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const mat = o.material as THREE.MeshStandardMaterial;
    if (lines.has(mat)) return;
    if (!known.has(mat)) {
      known.set(mat, s.colors.length);
      if (mat === lamps?.mat) s.shines = { made: s.colors.length, light: lamps.light };
      s.colors.push((mat.color ?? new THREE.Color("#101418")).clone().multiplyScalar(WORN));
    }
    const at = (o.geometry as THREE.BufferGeometry).getAttribute("position");
    const index = (o.geometry as THREE.BufferGeometry).index;
    const n = index?.count ?? at.count;
    for (let i = 0; i < n; i++) {
      p.fromBufferAttribute(at, index ? index.getX(i) : i).applyMatrix4(o.matrixWorld);
      s.corners.push(p.x, p.y, p.z);
      if (i % 3 === 0) s.made.push(known.get(mat)!);
    }
  });
  return s;
}

/** Doors shut, and where rooms join without one a wall as pale as theirs: light goes both ways there. */
function shut(l: Layout, c: Cell, s: Shape): void {
  const color = s.colors.push(new THREE.Color(0.4, 0.4, 0.4)) - 1;
  for (const { portal } of c.openings) {
    const { from, to, half, high, kind, flat } = l.portals[portal];
    if (flat) continue;
    const across = Math.hypot(to[0] - from[0], to[2] - from[2]);
    const d = kind === "port" || across < 0.01 ? c.way : [(to[0] - from[0]) / across, (to[2] - from[2]) / across];
    const at = [(from[0] + to[0]) / 2, Math.min(from[1], to[1]), (from[2] + to[2]) / 2];
    const p = (x: number, y: number) => [at[0] + d[1] * x, at[1] + y, at[2] - d[0] * x];
    const [a, b, e, f] = [p(-half, 0), p(half, 0), p(half, high), p(-half, high)];
    s.corners.push(...a, ...b, ...e, ...a, ...e, ...f);
    s.made.push(color, color);
  }
}

/** The line of light around the dome of a round hall lights the dome and the wall below it. */
const cove = (c: Cell): Site["lamps"] => Array.from({ length: 48 }, (_, i) => {
  const a = (i * Math.PI) / 24;
  const r = c.half - 1.6;
  return { at: [c.a[0] + r * Math.sin(a), c.a[1] + 8.9, c.a[2] + r * Math.cos(a)], color: "#dcebff", power: 0.45, reach: 16 };
});

/** Changes with everything the light hangs on, but not with the last digits of a sine. */
function fingerprint(s: Shape, lamps: Site["lamps"], box: unknown): string {
  let sum = 0;
  for (let i = 0; i < s.corners.length; i++) sum += s.corners[i] * (1 + (i % 7));
  const colors = s.colors.map((c) => c.getHexString()).join();
  const text = JSON.stringify([s.made.length, Math.round(sum * 10), colors, s.shines, lamps, box], (_, v: unknown) => (typeof v === "number" ? Math.round(v * 1000) / 1000 : v));
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16);
}

export function sites(): Site[] {
  const all: Site[] = [];
  const add = (key: string, s: Shape, lamps: Site["lamps"], plain: number, dome: number | undefined, box: Pick<Site, "a" | "way" | "slope" | "low" | "size">) => all.push({ key, ...s, lamps, plain, dome, ...box, of: fingerprint(s, lamps, [plain, box]) });
  const ships = [ShipModel.Kestrel, ShipModel.Heron, ShipModel.Albatross].map((m) => ({ key: `ship-${m}`, rooms: layout(shipPlan(m)), taste: { ...TASTES[m], ...STYLES[m] } }));
  const stations = [SortieStation.Carillon, SortieStation.Highwatch, SortieStation.Longshore, SortieStation.Tidewater].map((s) => ({ key: `station-${s}`, rooms: stationLayout(s), taste: STATIONS[s] }));
  stations.push({ key: `station-${SortieStation.Tidewater}-quarter`, rooms: stationLayout(SortieStation.Tidewater, true), taste: QUARTER });
  for (const { key, rooms: l, taste } of [...ships, ...stations]) {
    const { materials } = buildCabinMaterials(1, taste.tint, BARE);
    const plain = (color: string) => new THREE.MeshStandardMaterial({ color });
    const mats = { ...materials, leaf: plain("#4a8238"), grass: plain("#5d7a35"), bark: plain("#6a5238"), deck: plain(taste.deck), base: plain(taste.base), screen: plain("#101418"), seam: plain("#000"), groove: plain("#000") };
    const lines = new Set(LINES.map((n) => mats[n as keyof typeof mats] as THREE.Material));
    for (const c of l.cells) {
      if (c.like !== c.index || c.kind === RoomKind.Bridge) continue;
      if (c.kind === RoomKind.Park) {
        const box = { a: c.a, way: c.way, slope: 0, low: [-c.half, 0, -c.half], size: [2 * c.half, c.high, 2 * c.half] } as const;
        const open = { light: "#fff4e2", power: 2.15, from: 0.62 };
        all.push({ key: `${key}/${c.index}`, corners: [], made: [], colors: [], lamps: [], plain: 0, ...box, open, of: `open-${open.light.slice(1)}-${open.power}-${open.from}` });
        continue;
      }
      const s = shape(buildRoom(l, c, taste, PLATES, mats, () => "").group, lines, { mat: mats.white, light: lampColor(c, taste) });
      shut(l, c, s);
      const R = c.half;
      add(`${key}/${c.index}`, s, c.long === 0 ? cove(c) : [], 0, c.long === 0 ? 8.8 : undefined, c.long === 0 ? { a: c.a, way: c.way, slope: 0, low: [-R, 0, -R], size: [2 * R, c.high, 2 * R] }
        : { a: c.a, way: c.way, slope: (c.b[1] - c.a[1]) / c.long, low: [-R, 0, 0], size: [2 * R, c.high, c.long] });
    }
  }
  for (const m of [ShipModel.Kestrel, ShipModel.Heron, ShipModel.Albatross]) {
    const { materials } = buildCabinMaterials(1, STYLES[m].tint, BARE);
    const room = STYLES[m].build(materials);
    const s = shape(room.group, new Set([materials.strip]));
    const box = new THREE.Box3().setFromArray(s.corners);
    // Along the ship's nose, which is the room's -z
    const [w, h, d] = box.getSize(new THREE.Vector3()).toArray();
    add(`bridge-${m}`, s, room.lamps, room.ambient, undefined, { a: [(box.min.x + box.max.x) / 2, box.min.y, box.max.z], way: [0, -1], slope: 0, low: [-w / 2, 0, 0], size: [w, h, d] });
  }
  return all;
}
