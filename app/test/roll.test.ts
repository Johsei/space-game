// The country in Tidewater's cylinder is flat for the core and round for the eye (E-068).
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { initCore } from "@/core";
import type { Vector } from "@/core/pilot";
import { CountryGround, countryOffWayM, countryScene, type FootView, quarterScene } from "@/core/sortie";
import type { Surroundings } from "@/flight/flight";
import { bent, Roll } from "@/flight/roll";
import { countryPicture, plotAt } from "@/probe3d/countryside";

import { CORE } from "./core-file";

before(() => initCore(CORE));

const IDLE = { x: 0, y: 0, z: 0, w: 1 };
const close = (a: Vector, b: Vector, by = 1e-6) => assert.ok(Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) < by, JSON.stringify([a, b]));

/** The rolled picture of a player at `at`, with somebody at `other`. */
function look(roll: Roll, at: Vector, other: Vector) {
  const foot = { seated: false, at, places: [{ quarter: true, at: { x: 0, y: 0, z: 0 }, turn: IDLE }], people: [{ at: other, turn: IDLE }] } as unknown as FootView;
  return roll.of(foot, { at, attitude: IDLE, origin: { x: 0, y: 0, z: 0 } } as unknown as Surroundings["feet"]);
}

/** `p` of the place after it was put somewhere. */
function placed({ at, turn: q }: { at: Vector; turn: typeof IDLE }, p: Vector): Vector {
  const angle = 2 * Math.atan2(q.x, q.w);
  const [c, s] = [Math.cos(angle), Math.sin(angle)];
  return { x: at.x + p.x, y: at.y + p.y * c - p.z * s, z: at.z + p.y * s + p.z * c };
}

describe("the country rolled up", () => {
  it("has people stand on the round ground, wherever the player is", () => {
    const g = quarterScene().groundM;
    for (const z of [0, 40, 900, -1100]) {
      const other = { x: 5, y: 0, z: z + 30 };
      const { foot, feet } = look(new Roll(), { x: 3, y: 0, z }, other);
      // The foot of the player on the ground of the place, and the other one on it as well
      close(placed(foot.places[0], { x: 3, y: g - g * Math.cos(z / g), z: g * Math.sin(z / g) }), feet.at);
      close(placed(foot.places[0], { x: 5, y: g - g * Math.cos(other.z / g), z: g * Math.sin(other.z / g) }), foot.people[0].at);
      // 30 m on the ground rises by 1.21 m: 372 (1 - cos(30 / 372))
      assert.ok(Math.abs(foot.people[0].at.y - 1.209) < 0.01);
    }
  });

  it("goes on without a jump after once around", () => {
    const round = countryScene().roundM;
    const roll = new Roll();
    let last: number | undefined;
    for (let way = 0; way < 1.2 * round; way += 20) {
      const z = way - round * Math.round(way / round);
      const { feet, foot } = look(roll, { x: 0, y: 0, z }, { x: 0, y: 0, z });
      if (last !== undefined) assert.ok(Math.abs(feet.at.z - last - 20) < 1e-6);
      close(foot.people[0].at, feet.at);
      last = feet.at.z;
    }
  });

  it("bends a point overhead for half of the way around", () => {
    const g = quarterScene().groundM;
    close(bent({ x: 1, y: 0, z: Math.PI * g }, 0, g), { x: 1, y: 2 * g, z: 0 });
  });
});

describe("the picture of the country", () => {
  it("has water where nobody can walk, and ways where one can", () => {
    const s = countryScene();
    const { data, width, height } = countryPicture().image as { data: Uint8Array; width: number; height: number };
    const alpha = (x: number, z: number) => data[4 * (Math.min(height - 1, Math.floor(((x + 500) / 1000) * height)) * width + (Math.floor((z / s.roundM + 1) * width) % width)) + 3];
    const lakes = s.plots.flatMap((p, i) => (p === CountryGround.Lake ? [i] : []));
    assert.ok(lakes.length > 3);
    for (const i of lakes) {
      const [x, z] = [((i % 6) - 2.5) * s.plotXM, (Math.floor(i / 6) + 0.5) * s.plotZM];
      assert.ok(alpha(x, z) < 128, `lake ${i}`);
      assert.equal(plotAt(s, x, z).ground, CountryGround.Lake);
    }
    for (const w of s.ways) {
      const at: [number, number] = w.around ? [w.atM, 0] : [0, w.atM];
      assert.ok(countryOffWayM(...at) <= 0.01 && alpha(...at) > 128, JSON.stringify(w));
    }
  });
});
