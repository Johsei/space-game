// The rooms of a ship or station as the picture needs them (AP-41), worked out from the plan the core
// walks on (sim::inside): which walls have which openings, what one sees from where. Plain numbers, no
// three.js.
//
// Axes: those of the bridges, x to the right, y up, z aft, with the origin of the plan. So x is the
// plan's z and z its -x.
import { type FloorPlan, FurnitureKind, type PlanArea, RoomKind } from "@/core/sortie";

export type V3 = readonly [number, number, number];

/** From the plan's axes: of a ship those of its decks, up is where its nose is. */
export const toRoom = (p: { x: number; y: number; z: number }): V3 => [p.z, p.y, -p.x];

export interface Opening {
  portal: number;
  /** Start and end are where the middle line of the cell begins and ends. */
  wall: "start" | "end" | "left" | "right";
  /** Where on that wall: across the cell for start and end, along it for the sides. For a round room
   *  the direction, rad, as in the core's `spoke`. */
  at: number;
  half: number;
  high: number;
  /** Its sill above the floor of the cell. */
  sill: number;
}

/** Something that stands in a room: its size along x and z before it is turned with its way; round if `halfZ` is 0. */
export interface Thing {
  kind: FurnitureKind;
  at: V3;
  halfX: number;
  halfZ: number;
  angle: number;
}

/** A room: the floor between `a` and `b`, `half` to both sides; round if both are the same. */
export interface Cell {
  index: number;
  kind: RoomKind;
  a: V3;
  b: V3;
  long: number;
  half: number;
  high: number;
  /** From `a` to `b`, level. */
  way: readonly [number, number];
  openings: Opening[];
  things: Thing[];
  /** Of a station with several ways: which one, and by how much it is turned. */
  arm: number;
  angle: number;
  /** The same room as this one, only turned. */
  like: number;
  /** The lift goes through here: through the floor, through the ceiling. */
  lift?: { down: boolean; up: boolean };
}

/** A way from one room into another: `from` and `to` lie in the planes of their walls. */
export interface Portal {
  index: number;
  kind: "door" | "gap" | "port";
  from: V3;
  to: V3;
  half: number;
  high: number;
  /** Of a port only the first. */
  cells: [number, number | undefined];
  arm: number;
  /** A round hatch that lies flat over the shaft of a ship, `half` its radius. */
  flat?: boolean;
}

export interface Layout {
  cells: Cell[];
  portals: Portal[];
  lift?: { at: V3; radius: number; stops: number[]; end: number };
  /** Decks one above the other: a ship. */
  tower: boolean;
  /** The bridge has a picture of its own: this cell is only its place. */
  bridge?: number;
}

const { Door, Gap, Bridge, Lock } = RoomKind;
const dot2 = (a: readonly [number, number], b: readonly [number, number]) => a[0] * b[0] + a[1] * b[1];

/** Turned about the y axis as in the core (`turned`): in both sets of axes the same angle. */
export function turnedAbout(p: V3, angle: number): V3 {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return [p[0] * c + p[2] * s, p[1], p[2] * c - p[0] * s];
}

/** A place in a cell: across, height over the floor, along. */
export function local(c: Cell, p: V3): { s: number; h: number; t: number } {
  const d = [p[0] - c.a[0], p[2] - c.a[2]] as const;
  const t = dot2(d, c.way);
  const slope = c.long > 0 ? (c.b[1] - c.a[1]) / c.long : 0;
  return { s: d[0] * c.way[1] - d[1] * c.way[0], h: p[1] - c.a[1] - slope * Math.min(c.long, Math.max(0, t)), t };
}

/** Whether somebody at `p` is in this room; `slack` m past the walls still count. */
export function within(c: Cell, p: V3, slack = 0.05): boolean {
  const { s, h, t } = local(c, p);
  if (h < -0.6 || h > c.high) return false;
  if (c.long === 0) return Math.hypot(s, t) < c.half + slack;
  return Math.abs(s) < c.half + slack && t > -slack && t < c.long + slack;
}

function cellOf(area: PlanArea, arm: number, angle: number): Cell {
  const [a, b] = [area.start, area.end].map((p) => turnedAbout(toRoom(p), angle)) as [V3, V3];
  const long = Math.hypot(b[0] - a[0], b[2] - a[2]);
  return {
    index: 0, kind: area.kind, a, b, long, half: area.halfM, high: area.highM,
    // Something round has no direction; one that agrees with `spoke` is as good as any.
    way: long > 0 ? [(b[0] - a[0]) / long, (b[2] - a[2]) / long] : [0, -1], openings: [], things: [], arm, angle, like: 0,
  };
}

export function layout(plan: FloorPlan): Layout {
  const cells: Cell[] = [];
  const openings: { c: Cell; arm: number }[] = [];
  let bridge: number | undefined;
  for (let arm = 0; arm < plan.ways; arm++) {
    const angle = (2 * Math.PI * arm) / plan.ways;
    plan.areas.forEach((area) => {
      const c = cellOf(area, arm, angle);
      if (c.long === 0 && arm > 0) return;
      if (area.kind === Door || area.kind === Gap) {
        openings.push({ c, arm });
        return;
      }
      if (area.kind === Bridge && bridge !== undefined) return;
      c.index = cells.length;
      c.like = arm === 0 ? c.index : cells.findIndex((x) => x.arm === 0 && x.kind === c.kind && x.half === c.half && Math.hypot(...x.a) === Math.hypot(...cellOf(area, 0, 0).a));
      if (area.kind === Bridge) bridge = c.index;
      cells.push(c);
    });
  }
  const bridgeParts = plan.areas.filter((x) => x.kind === Bridge).map((x) => cellOf(x, 0, 0));
  const find = (p: V3) => cells.find((c) => c.kind !== Bridge && within(c, p, 0))
    ?? (bridgeParts.some((c) => within(c, p, 0)) ? cells[bridge!] : undefined);
  const portals: Portal[] = [];
  const connect = (kind: Portal["kind"], cell: Cell, other: Cell | undefined, at: V3, to: V3, half: number, high: number, arm: number) => {
    // Into the plane of each wall
    const onWall = (c: Cell, p: V3): V3 => {
      if (c.kind === Bridge) return p;
      const { s, t } = local(c, p);
      const dir: readonly [number, number] = [to[0] - at[0], to[2] - at[2]];
      if (c.long === 0) {
        const far = Math.hypot(p[0] - c.a[0], p[2] - c.a[2]);
        // The chord between the two sides of the opening
        const k = Math.sqrt(c.half ** 2 - half ** 2) / far;
        return [c.a[0] + (p[0] - c.a[0]) * k, p[1], c.a[2] + (p[2] - c.a[2]) * k];
      }
      const ahead = Math.abs(dot2(dir, c.way)) > 0.7 * Math.hypot(...dir);
      const [ss, tt] = ahead ? [s, t < c.long / 2 ? 0 : c.long] : [Math.sign(s) * c.half, t];
      return [c.a[0] + c.way[0] * tt + c.way[1] * ss, p[1], c.a[2] + c.way[1] * tt - c.way[0] * ss];
    };
    const portal: Portal = {
      index: portals.length, kind, from: onWall(cell, at), to: other ? onWall(other, to) : to, half, high, cells: [cell.index, other?.index], arm,
    };
    portals.push(portal);
    for (const [c, p] of [[cell, portal.from], [other, portal.to]] as const) {
      if (!c || c.kind === Bridge) continue;
      const { s, h, t } = local(c, p);
      const [wall, where]: [Opening["wall"], number] = c.long === 0 ? ["start", Math.atan2(-(p[2] - c.a[2]), p[0] - c.a[0])]
        : t < 0.05 ? ["start", s] : t > c.long - 0.05 ? ["end", s] : [s < 0 ? "left" : "right", t];
      c.openings.push({ portal: portal.index, wall, at: where, half, high, sill: h });
    }
  };
  for (const { c, arm } of openings) {
    const past = (from: V3, k: number): V3 => [from[0] + c.way[0] * k, from[1], from[2] + c.way[1] * k];
    const [one, two] = [find(past(c.a, -0.15)), find(past(c.b, 0.15))];
    // Steps between the parts of a bridge
    if (one === two || !one || !two) continue;
    connect(c.kind === Door ? "door" : "gap", one, two, c.a, c.b, c.half, c.high, arm);
  }
  for (const c of cells) if (c.kind === Lock) connect("port", c, undefined, c.b, c.b, c.half, c.high, c.arm);
  // Furniture (what is fixed belongs to the bridge's own picture) stands in the room it is in; in a station with several ways in each of them.
  for (let arm = 0; arm < plan.ways; arm++) {
    for (const t of plan.things.filter((x) => x.kind !== FurnitureKind.Fixed)) {
      const angle = (2 * Math.PI * arm) / plan.ways;
      const at = turnedAbout(toRoom(t.at), angle);
      const c = find([at[0], at[1] + 0.02, at[2]]);
      if (c && (arm === 0 || Math.hypot(at[0], at[2]) > 0.1)) c.things.push({ kind: t.kind, at, halfX: t.halfZM === 0 ? t.halfXM : t.halfZM, halfZ: t.halfZM === 0 ? 0 : t.halfXM, angle });
    }
  }
  let lift: Layout["lift"];
  if (plan.lift) {
    const at = toRoom(plan.lift.at);
    const stops = plan.lift.stopsM;
    lift = { at, radius: plan.lift.radiusM, stops, end: plan.lift.endM };
    stops.forEach((y, i) => {
      const c = find([at[0], y + 0.02, at[2]]);
      if (c) c.lift = { down: i > 0, up: plan.tower || i < stops.length - 1 };
    });
    // A ship has its port in the nose, where the shaft ends.
    const top = find([at[0], stops[stops.length - 1] + 0.02, at[2]]);
    if (plan.tower && top) {
      const from: V3 = [at[0], lift.end, at[2]];
      portals.push({ index: portals.length, kind: "port", from, to: from, half: lift.radius, high: 2 * lift.radius, cells: [top.index, undefined], arm: 0, flat: true });
    }
  }
  return { cells, portals, lift, tower: plan.tower, bridge };
}

/** The room somebody is in; the nearest one if a door is between two. */
export function cellAt(l: Layout, p: V3): number | undefined {
  const in_ = l.cells.find((c) => within(c, p));
  if (in_) return in_.index;
  let best: { index: number; far: number } | undefined;
  for (const c of l.cells) {
    const { s, h, t } = local(c, p);
    if (h < -1.2 || h > c.high + 0.5) continue;
    const far = c.long === 0 ? Math.hypot(s, t) - c.half : Math.hypot(Math.max(0, Math.abs(s) - c.half), Math.max(0, -t, t - c.long));
    if (!best || far < best.far) best = { index: c.index, far };
  }
  return best && best.far < 6 ? best.index : undefined;
}

/** All rooms that can be seen from room `from` when these doors are open: on through every opening not
 *  farther away than `reach`. Generous: what is behind a corner may be among them. */
export function seen(l: Layout, from: readonly number[], eye: V3, open: (portal: Portal) => boolean, reach = 75): Set<number> {
  const all = new Set(from);
  const queue = [...from];
  while (queue.length > 0) {
    const c = queue.pop()!;
    for (const p of l.portals) {
      const [a, b] = p.cells;
      if (b === undefined || (a !== c && b !== c)) continue;
      const next = a === c ? b : a;
      if (all.has(next) || (p.kind === "door" && !open(p))) continue;
      if (Math.hypot(p.from[0] - eye[0], p.from[2] - eye[2]) > reach) continue;
      all.add(next);
      queue.push(next);
    }
  }
  return all;
}
