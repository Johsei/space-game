import assert from "node:assert/strict";
import { test } from "node:test";

import { layer } from "../src/probe3d/night-air";

test("the light of the airglow follows the length of the ray in its layer", () => {
  const added = (x: number) => {
    let sum = 0;
    for (let u = -6; u <= 6; u += 0.002) sum += Math.exp(-((u * u - x) ** 2)) * 0.002;
    return sum;
  };
  for (let x = -3; x <= 13; x += 0.25) assert.ok(Math.abs(layer(x) - added(x)) < 0.05, `${x}: ${layer(x)} ${added(x)}`);
});
