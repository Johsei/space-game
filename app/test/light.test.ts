// Light worked out beforehand (AP-51): it belongs to the rooms as they are built now.
import assert from "node:assert/strict";
import fs from "node:fs";
import { before, describe, it } from "node:test";

import * as THREE from "three/webgpu";

import { initCore } from "@/core";
import { FLOORS, spread } from "@/probe3d/inside/floors";
import { intoTexture, type Plan, spare, unpack } from "@/probe3d/inside/light";
import plan from "@/probe3d/inside/light.json";

import { sites } from "../scripts/light-rooms";
import { Triangles } from "../scripts/rays";
import { CORE } from "./core-file";

const PLAN = plan as unknown as Plan;

before(() => initCore(CORE));

describe("light of the rooms", () => {
  it("was traced for the rooms as they are", () => {
    const now = sites().map((s) => [s.key, s.of]);
    assert.deepEqual(PLAN.blocks.map((b) => [b.key, b.of]), now, "a room, its lamps or colours have changed: npm run light (in app/)");
  });

  it("fits its file, and no room is dark or glaring", () => {
    const { size: [W, H, D], blocks, file } = PLAN;
    const all = new Uint16Array(W * H * 2 * D * 4);
    const raw = fs.readFileSync(new URL(`../public${file}`, import.meta.url));
    unpack(new Uint16Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)), PLAN, all);
    const taken = new Set<number>();
    for (const { key, at, n } of blocks) {
      const green: number[] = [];
      for (let z = at[2]; z < at[2] + n[2]; z++) for (let y = at[1]; y < at[1] + n[1]; y++) for (let x = at[0]; x < at[0] + n[0]; x++) {
        const o = x + W * (y + H * z);
        assert.ok(!taken.has(o), `${key} overlaps another room`);
        taken.add(o);
        green.push(THREE.DataUtils.fromHalfFloat(all[4 * o + 1]));
        const way = [0, 1, 2].map((c) => THREE.DataUtils.fromHalfFloat(all[4 * (o + W * H * D) + c]));
        assert.ok(Math.hypot(...way) < 2.05, `${key}: light from more than one side at once`);
      }
      const middle = green.sort((a, b) => a - b)[green.length >> 1];
      if (!key.startsWith("bridge")) assert.ok(middle > 0.7 && middle < 4, `${key}: ${middle}`);
    }
    // What stands in no room takes its even light from a texel of nobody.
    const [x, y, z] = spare(PLAN);
    assert.ok(!taken.has(x + W * (y + H * z)));
  });

  it("has a map of every floor: dark along the walls, free in the middle", () => {
    const now = sites().filter((s) => s.corners.length > 0 && !s.key.startsWith("bridge")).map((s) => [s.key, s.of]);
    assert.deepEqual(FLOORS.blocks.map((b) => [b.key, b.of]), now, "a room has changed: npm run light (in app/)");
    const [W, D] = FLOORS.size;
    const all = new Uint8Array(W * D);
    spread(new Uint8Array(fs.readFileSync(new URL(`../public${FLOORS.file}`, import.meta.url))), FLOORS, all);
    for (const { key, at, n } of FLOORS.blocks) {
      const row = (z: number) => all.subarray(at[0] + W * (at[1] + z), at[0] + n[0] + W * (at[1] + z));
      const along = Array.from({ length: n[1] }, (_, z) => row(z));
      const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
      const [edge, whole] = [mean(along.map((r) => Math.min(r[0], r[1]))), mean(along.map((r) => mean([...r])))];
      assert.ok(whole > 170 && edge < whole, `${key}: ${edge} at the wall, ${whole} on the whole`);
    }
  });

  it("finds the place in the texture, also on a ramp and turned", () => {
    const b = { ...PLAN.blocks[0], at: [4, 2, 1], n: [4, 3, 10], a: [1, 2, 3], way: [0, -1], slope: 0.5, low: [-2, 0, 0], size: [4, 3, 20] } as const;
    const m = intoTexture(b, [64, 32, 40]);
    // 10 m along the way, half way across, 1.5 m over the floor, which has risen by 5 m
    const p = new THREE.Vector3(1, 2 + 5 + 1.5, 3 - 10).applyMatrix4(m);
    assert.ok(p.distanceTo(new THREE.Vector3((4 + 2) / 64, (2 + 1.5) / 32, (1 + 5) / 80)) < 1e-9, p.toArray().join());
  });
});

describe("rays", () => {
  it("hit the nearest of many triangles", () => {
    // Walls one behind the other at x = 1, 2, … 50
    const corners = Array.from({ length: 50 }, (_, i) => [50 - i, -1, -1, 50 - i, 3, -1, 50 - i, -1, 3]).flat();
    const t = new Triangles(corners, corners.slice(0, 50).map((_, i) => i));
    assert.ok(t.cast(0, 0, 0, 1, 0, 0, 100));
    assert.equal(t.t, 1);
    assert.equal(t.of[t.hit], 49);
    assert.ok(t.cast(10.5, 0, 0, 1, 0, 0, 100));
    assert.equal(t.t, 0.5);
    assert.ok(!t.cast(10.5, 0, 0, 1, 0, 0, 0.4, true));
    assert.ok(!t.cast(0, 5, 0, 1, 0, 0, 100));
  });
});
