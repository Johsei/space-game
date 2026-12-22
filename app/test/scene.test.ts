/// <reference types="node" />
// Gateway of the 3D view (src/core/scene.ts) against the real WASM core in Node. The numbers
// themselves are tested in the core (core/tests/scene.rs); here: keys, frames, the ship.

import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { dateToEt, initCore } from "../src/core";
import { giveCommand, newSave, placeKey, type SaveGame, viewAt } from "../src/core/game";
import { orbitLines, ringRadii, SCENE_KEYS, sceneAt } from "../src/core/scene";

before(async () => {
  await initCore(new URL("../public/sim_ffi.wasm", import.meta.url));
});

const start = new Date("2027-02-19T19:30:00Z");
const dist = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) =>
  Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe("scene gateway", () => {
  it("all bodies with radii and orientation; no ship without a game", () => {
    const s = sceneAt(dateToEt(start));
    assert.deepEqual(s.bodies.map((b) => b.key), SCENE_KEYS);
    const earth = s.bodies.find((b) => b.key === "earth")!;
    assert.equal(earth.equatorialRadiusM, 6_378_136.6);
    assert.ok(Math.abs(Math.hypot(earth.pole.x, earth.pole.y, earth.pole.z) - 1) < 1e-12);
    assert.equal(s.ship, undefined);
    assert.equal(s.places.length, 4);
  });

  it("the docked ship sits at Hochwacht, 6,778 km from the Earth's centre", () => {
    const save = newSave("Kestrel", 7, start);
    const s = sceneAt(dateToEt(start), save);
    const earth = s.bodies.find((b) => b.key === "earth")!.position;
    assert.equal(s.ship?.name, "Kestrel");
    assert.equal(s.ship?.dockedAt, "hochwacht");
    assert.ok(Math.abs(dist(s.ship!.position, earth) - 6_778_137) < 1);
    assert.equal(s.ship?.route, undefined);
  });

  it("underway: the ship is on its way and the route runs from origin to destination", () => {
    let save: SaveGame = newSave("Kestrel", 7, start);
    const v = viewAt(save, start);
    assert.ok(v.ok);
    const job = v.view.board[0];
    for (const c of [
      { type: "accept", contract: job.id },
      { type: "depart", destination: placeKey(job.destination), offer: "fast" },
    ] as const) {
      const r = giveCommand(save, c, start);
      assert.ok(r.ok);
      save = r.save;
    }
    const flying = viewAt(save, start);
    assert.ok(flying.ok && flying.view.voyage);
    const s = sceneAt(flying.view.voyage.ignitionEt + 3600, save);
    assert.ok(s.ship?.route);
    // The ship is on the drawn path (400 samples: within some hundred km), nose along the thrust.
    const earth = s.bodies.find((b) => b.key === "earth")!.position;
    const p = s.ship!.position;
    const local = { x: p.x - earth.x, y: p.y - earth.y, z: p.z - earth.z };
    assert.ok(Math.min(...s.ship!.route!.map((q) => dist(q, local))) < 1.5e6);
    assert.ok(Math.abs(Math.hypot(s.ship!.nose.x, s.ship!.nose.y, s.ship!.nose.z) - 1) < 1e-9);
    assert.ok(s.ship!.accelerationMPerS2 > 0);
    assert.equal(s.ship!.dockedAt, undefined);
    const hochwacht = s.places.find((p) => p.key === "hochwacht")!.position;
    assert.ok(dist(s.ship!.position, hochwacht) > 1e6);
  });

  it("orbit lines for all bodies but the Sun and for the stations", () => {
    const lines = orbitLines(dateToEt(start), 64);
    // 16 bodies, and the three places that circle something.
    assert.equal(lines.length, 19);
    assert.equal(lines.find((l) => l.key === "hochwacht")!.around, "earth");
    assert.equal(lines.find((l) => l.key === "selene")!.around, "moon");
    assert.equal(lines.find((l) => l.key === "io")!.around, "jupiter");
    const moon = lines.find((l) => l.key === "moon")!;
    assert.equal(moon.around, "earth");
    assert.equal(moon.points.length, 65 * 3);
    assert.ok(ringRadii().outerM > ringRadii().cassiniOuterM);
  });
});
