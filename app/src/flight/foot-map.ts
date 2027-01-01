// The little map for somebody on foot (AP-85): which floors of a plan belong on it, and how large. Only picks from the
// plans of the core (sim::inside); drawn in components/foot-map.web.tsx.
import { type FloorPlan, type FootView, type PlanArea, quarterPlan, railStops, RoomKind, shipPlan, SortiePhase, stationPlan } from "@/core/sortie";

import type { Flight } from "./flight";

/** Middle and half size of a stretch of plan, m. */
export interface Span {
  x: number;
  z: number;
  halfX: number;
  halfZ: number;
}

export interface Level {
  /** Height of the floor, m. */
  y: number;
  areas: PlanArea[];
  span: Span;
}

export interface FootMap {
  key: string;
  plan: FloorPlan;
  /** From the lowest up. */
  levels: Level[];
  /** Where capsules stop, in the axes of the plan. */
  stops: { stop: number; x: number; z: number }[];
}

const isDoor = ({ kind }: PlanArea) => kind === RoomKind.Door || kind === RoomKind.Gap || kind === RoomKind.Lock;
/** Ways and doors come first, so that rooms lie over their ends. */
const order = (a: PlanArea) => (isDoor(a) ? 0 : 1);

/** The corners of an area from above: half its length and width, and how it lies. */
export function shape(a: PlanArea): { x: number; z: number; half: number; long: number; angle: number; round: boolean } {
  const [dx, dz] = [a.end.x - a.start.x, a.end.z - a.start.z];
  const long = Math.hypot(dx, dz);
  return { x: (a.start.x + a.end.x) / 2, z: (a.start.z + a.end.z) / 2, half: a.halfM, long, angle: Math.atan2(dz, dx), round: long < 0.01 };
}

function spanOf(areas: readonly PlanArea[]): Span {
  const box = [Infinity, -Infinity, Infinity, -Infinity];
  for (const a of areas) {
    const s = shape(a);
    const [c, d] = [Math.abs(Math.cos(s.angle)), Math.abs(Math.sin(s.angle))];
    const [w, h] = s.round ? [s.half, s.half] : [(s.long / 2) * c + s.half * d, (s.long / 2) * d + s.half * c];
    [box[0], box[1], box[2], box[3]] = [Math.min(box[0], s.x - w), Math.max(box[1], s.x + w), Math.min(box[2], s.z - h), Math.max(box[3], s.z + h)];
  }
  return { x: (box[0] + box[1]) / 2, z: (box[2] + box[3]) / 2, halfX: (box[1] - box[0]) / 2, halfZ: (box[3] - box[2]) / 2 };
}

/** All floors of a plan. Stations show only the way around x: the others are the same, turned. */
export function levelsOf(plan: FloorPlan): Level[] {
  const levels: { y: number; areas: PlanArea[] }[] = [];
  for (const a of plan.areas) {
    const y = Math.min(a.start.y, a.end.y);
    const level = levels.find((l) => Math.abs(l.y - y) < 1.2);
    if (level) level.areas.push(a);
    else levels.push({ y, areas: [a] });
  }
  return levels.sort((a, b) => a.y - b.y).map((l) => ({ ...l, areas: l.areas.sort((a, b) => order(a) - order(b)), span: spanOf(l.areas) }));
}

/** The floor somebody is on whose feet are at `y`; on the way between two the nearer one. */
export const levelAt = (levels: readonly Level[], y: number): number =>
  levels.reduce((best, l, i) => (Math.abs(l.y - y) < Math.abs(levels[best].y - y) ? i : best), 0);

const known = new Map<string, FootMap>();

/** The map of where the player is; nothing between two ships. */
export function footMap(foot: FootView): FootMap | undefined {
  const here = foot.places[0];
  if (!here || (here.station === undefined && here.model === undefined)) return undefined;
  const key = here.station === undefined ? `ship-${here.model}` : here.quarter ? "quarter" : `station-${here.station}`;
  let map = known.get(key);
  if (!map) {
    const plan = here.station === undefined ? shipPlan(here.model!) : here.quarter ? quarterPlan() : stationPlan(here.station);
    const stops = here.station === undefined ? [] : railStops(here.station).flatMap((s, stop) => (s.quarter === here.quarter ? [{ stop, x: s.waits.x, z: s.waits.z }] : []));
    known.set(key, (map = { key, plan, levels: levelsOf(plan), stops }));
  }
  return map;
}

/** The way around the hub on which the own ship lies, in stations where all ways are alike; nothing elsewhere. */
export const ownWay = ({ now }: Pick<Flight, "now">, plan: FloorPlan): number | undefined =>
  plan.tower || now.phase !== SortiePhase.Docked || plan.portM === 0 || (plan.ways === 1 && now.berth > 0) ? undefined : (2 * Math.PI * now.berth) / plan.ways;
