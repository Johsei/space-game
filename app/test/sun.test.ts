import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three/webgpu";

import { sunlightPast } from "../src/probe3d/sun";

const EARTH = { at: new THREE.Vector3(0, -6771, 0), radius: 6371, air: true };
/** The Sun so many degrees above the edge of the Earth, which is asin(6371 / 6771) = 70.21 degrees from straight down. */
const above = (deg: number) => {
  const off = ((70.21 + deg) * Math.PI) / 180;
  return new THREE.Vector3(Math.sin(off), -Math.cos(off), 0);
};

test("the Earth hides the Sun, and its air colours it red just before", () => {
  assert.equal(sunlightPast(above(-1), [EARTH]).share, 0);
  assert.ok(Math.abs(sunlightPast(above(0), [EARTH]).share - 0.5) < 0.02);
  const low = sunlightPast(above(0.4), [EARTH]);
  assert.equal(low.share, 1);
  assert.ok(low.tint[0] > 0.2 && low.tint[0] > 1.5 * low.tint[1] && low.tint[1] > 2 * low.tint[2], String(low.tint));
  const high = sunlightPast(above(20), [EARTH]);
  assert.ok(high.share === 1 && high.tint.every((x) => x > 0.999));
  assert.ok(sunlightPast(above(0.4), [{ ...EARTH, air: false }]).tint.every((x) => x === 1), "none at the Moon");
});
