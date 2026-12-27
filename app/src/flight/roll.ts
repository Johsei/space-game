// The country in Tidewater's cylinder goes once around the axis, but the core counts on an unrolled plan: z runs along the
// ground, the ground is y = 0 (sim::country). Here the picture is rolled up again (E-068): everything is put into the axes
// that touch the cylinder where the player is, with the ground there at y = 0 and up as they feel it. Far away the ground
// curves up as it does. Only for the eye, nothing here decides anything.
import type { Quaternion, Vector } from "@/core/pilot";
import { type FootView, type GunShot, quarterScene } from "@/core/sortie";

import type { Surroundings } from "./flight";

/** Above it one is in the hub or in the tunnel under it, below it under the ground, m: rooms there are small and flat. */
const [LOW, HIGH] = [-1, 367.7];

export interface Rolled {
  foot: FootView;
  feet: Surroundings["feet"];
  shots: readonly GunShot[];
}

const add = (a: Vector, b: Vector): Vector => ({ x: a.x + b.x, y: a.y + b.y, z: a.z + b.z });

/** `v` turned about x. */
function about(v: Vector, angle: number): Vector {
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return { x: v.x, y: v.y * c - v.z * s, z: v.y * s + v.z * c };
}

const lying = (angle: number): Quaternion => ({ x: Math.sin(angle / 2), y: 0, z: 0, w: Math.cos(angle / 2) });

const times = (a: Quaternion, b: Quaternion): Quaternion => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w, w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});

function turned(q: Quaternion, v: Vector): Vector {
  const u = times(times(q, { ...v, w: 0 }), { x: -q.x, y: -q.y, z: -q.z, w: q.w });
  return { x: u.x, y: u.y, z: u.z };
}

/** A place of the unrolled plan on the ground as it is, for whoever stands at `z0`: near them nearly the same numbers. */
export function bent(p: Vector, z0: number, radius: number): Vector {
  const angle = (p.z - z0) / radius;
  return { x: p.x, y: radius - (radius - p.y) * Math.cos(angle), z: z0 + (radius - p.y) * Math.sin(angle) };
}

/** Whether somebody at `p` in the cylinder is over its ground. */
export const outdoors = (p: Vector): boolean => p.y > LOW && p.y < HIGH;

export class Roll {
  /** Where the player was, counted on over several times around: so nothing jumps where z begins anew. */
  private z = 0;

  of(foot: FootView, feet: Surroundings["feet"], shots: readonly GunShot[] = []): Rolled {
    if (!foot.places[0]?.quarter || foot.seated || !outdoors(feet.at)) {
      this.z = 0;
      return { foot, feet, shots };
    }
    const g = quarterScene().groundM;
    const round = 2 * Math.PI * g;
    const z = (this.z = feet.at.z + round * Math.round((this.z - feet.at.z) / round));
    const angle = z / g;
    const axis = { x: 0, y: g, z: 0 };
    const here = { x: 0, y: -g, z: -z };
    // Of the place: turned about its axis until the ground under the player is below.
    const put = (p: Vector) => add(about(add(p, { x: 0, y: -g, z: 0 }), angle), { x: 0, y: g, z });
    const near = (p: Vector) => ({ ...p, z: z + p.z - feet.at.z - round * Math.round((p.z - feet.at.z) / round) });
    return {
      feet: { at: { ...feet.at, z }, attitude: times(feet.attitude, lying(-angle)), origin: add(feet.origin, turned(feet.attitude, add(axis, about(here, -angle)))) },
      foot: {
        ...foot, at: near(foot.at), places: foot.places.map((p) => ({ ...p, turn: times(lying(angle), p.turn), at: put(p.at) })),
        people: foot.people.map((x) => {
          if (!outdoors(x.at)) return { ...x, at: put(x.at), turn: times(lying(angle), x.turn) };
          const at = near(x.at);
          return { ...x, at: bent(at, z, g), turn: times(lying(-(at.z - z) / g), x.turn) };
        }),
      },
      shots: shots.map((s) => ({ ...s, start: bent(near(s.start), z, g), end: bent(near(s.end), z, g) })),
    };
  }
}
