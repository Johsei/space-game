// Which pieces of the Earth's sharp map the 3D view loads.
import assert from "node:assert/strict";
import { test } from "node:test";

import { tilesBelow } from "../src/scene3d/tiles-below";

const names = (lat: number, lon: number, h: number) => tilesBelow(lat, lon, h).map((t) => `r${t.row}c${t.col}`);

test("the tile below the camera comes first", () => {
  // 48 N 11 E: 42 degrees from the pole is row 2, 191 degrees from 180 W is column 12.
  assert.equal(names(48, 11, 0.06)[0], "r2c12");
  // 33 S 71 W: 123 / 15 = row 8, 109 / 15 = column 7.
  assert.equal(names(-33, -71, 0.06)[0], "r8c7");
});

test("neighbours across the date line belong together", () => {
  const n = names(0.1, 179.9, 0.06);
  assert.ok(n.includes("r5c23") && n.includes("r5c0"), n.join());
});

test("nothing from far away, never too many", () => {
  assert.deepEqual(names(0, 0, 3), []);
  for (const lat of [-90, -80, 0, 51, 89]) {
    const n = names(lat, 20, 0.5);
    assert.ok(n.length > 3 && n.length <= 16, `${lat}: ${n.length}`);
    assert.equal(new Set(n).size, n.length);
  }
});
