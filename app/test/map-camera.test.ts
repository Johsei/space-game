import assert from "node:assert/strict";
import { test } from "node:test";

import * as THREE from "three";

import { bent, outside } from "../src/scene3d/chart-lines";
import { gripFor, tilesFor } from "../src/scene3d/earth-view";
import { journey } from "../src/scene3d/journey";

const near = (a: number, b: number, by: number) => assert.ok(Math.abs(a - b) <= by * Math.abs(b) + 1e-9, `${a} is not ${b}`);

test("the camera starts and ends where it should, both ways", () => {
  for (const [d0, d1, gap] of [[0.3, 23_000, 6_771], [23_000, 0.3, 6_771], [23_000, 12_000, 9e7], [5, 80, 0], [4, 4, 100]]) {
    const way = journey(d0, d1, gap);
    near(way.at(0).distance, d0, 1e-6);
    near(way.at(1).distance, d1, 1e-6);
    assert.ok(way.at(0).share < 1e-6 && way.at(1).share > 1 - 1e-6);
  }
});

test("on the way out the ship stays in the picture", () => {
  const way = journey(0.3, 23_000, 6_771);
  for (let s = 0; s <= 1; s += 0.01) {
    const { share, distance } = way.at(s);
    // The view is 50 degrees high: half of it is tan 25° = 0.47 of the distance.
    assert.ok((share * 6_771) / distance < 0.47, `lost at ${s}`);
  }
});

test("from planet to planet both are seen on the way", () => {
  const way = journey(23_000, 12_000, 9e7);
  assert.ok(way.at(0.5).distance > 0.4 * 9e7);
});

test("the map of the Earth is as sharp in the middle as the screen, up to what the tiles have", () => {
  // Pixels per radian in the middle: size · grip / 8.
  near((2048 * gripFor(1200, 2048)) / 8, 1200, 1e-9);
  // 960 pixels for 15 degrees are 3667 per radian.
  near((2048 * gripFor(20_000, 2048)) / 8, 3667, 1e-3);
});

test("tiles come only where the picture of the globe is too coarse", () => {
  // The whole Earth on a phone: 16,000 km away, 1800 pixels per radian of the view are 720 per radian of the ground,
  // and the picture has 652.
  assert.equal(tilesFor(48, 9, 2.6, 1800 / 2.6).length, 0);
  const low = tilesFor(48, 9, 400 / 6371, 1800 / (400 / 6371));
  // Row 2 reaches from 60 to 45 degrees north, column 12 from 0 to 15 degrees east.
  assert.deepEqual([low[0].row, low[0].col], [2, 12]);
  assert.ok(low.length > 4 && low.length <= 40);
});

test("an orbit is round up close, and stops at what flies on it", () => {
  const R = 6778;
  const circle = Array.from({ length: 161 }, (_, i) => new THREE.Vector3(R * Math.cos((i * Math.PI) / 80), R * Math.sin((i * Math.PI) / 80), 0));
  const eye = new THREE.Vector3(R + 0.5, 0.3, 0.2);
  for (const i of [1, 2, 160]) {
    // The straight piece is off by R·(1 − cos(π/160)) = 1.31 km in its middle.
    for (const p of bent(circle, i, eye)) assert.ok(Math.abs(p.length() - R) < 0.01, `${p.length() - R} km off`);
  }
  assert.equal(bent(circle, 80, eye).length, 2, "far away a straight piece will do");
  const [a, b] = [new THREE.Vector3(-4, 0, 0), new THREE.Vector3(4, 0, 0)];
  assert.deepEqual(outside(a, b, { at: new THREE.Vector3(), km: 1 }), [[0, 0.375], [0.625, 1]]);
  assert.deepEqual(outside(a, b, { at: new THREE.Vector3(0, 2, 0), km: 1 }), [[0, 1]]);
});
