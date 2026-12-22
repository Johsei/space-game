// The hologram map: directions and distances on it.
import { deepEqual, equal, ok } from "node:assert/strict";
import { test } from "node:test";

import { Vector3 } from "three";

import { rangeFor, rangeText, squeeze, toMap } from "../src/probe3d/scope-scale";

test("ahead is away from the viewer, right is right, up is up", () => {
  deepEqual(toMap(new Vector3(1, 0, 0)).toArray().map((v) => v + 0), [0, 0, -1]);
  deepEqual(toMap(new Vector3(0, 1, 0)).toArray().map((v) => v + 0), [0, 1, 0]);
  deepEqual(toMap(new Vector3(0, 0, 1)).toArray().map((v) => v + 0), [1, 0, 0]);
});

test("the range is the next larger step", () => {
  equal(rangeFor(3_100), 3_500);
  equal(rangeFor(300), 300);
  equal(rangeFor(1e6), 10_000);
  equal(rangeText(500), "500 m");
  equal(rangeText(3_500), "3,5 km");
});

test("squeezed distances keep their order and end at the rim", () => {
  equal(squeeze(0, 5_000), 0);
  equal(squeeze(5_000, 5_000), 1);
  equal(squeeze(90_000, 5_000), 1);
  ok(squeeze(500, 5_000) < squeeze(1_000, 5_000));
  // The nearest tenth gets far more than a tenth of the room.
  ok(squeeze(500, 5_000) > 0.3);
});
