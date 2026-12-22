import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { AdaptiveScale, frameStats, QUALITY } from "../src/probe3d/quality";

/** Feeds about `seconds` of frames that take `ms` each. */
function play(a: AdaptiveScale, ms: number, seconds: number) {
  for (let t = 0; t < seconds * 1000; t += ms) a.frame(ms);
}

describe("graphics probe", () => {
  it("frame statistics: mean and slowest 1 %", () => {
    assert.equal(frameStats([]), undefined);
    // 99 frames of 10 ms and one of 110 ms: 100 frames in 1.1 s; the slowest alone is 9.09/s.
    const s = frameStats([...Array<number>(99).fill(10), 110])!;
    assert.ok(Math.abs(s.fps - 100 / 1.1) < 1e-9);
    assert.ok(Math.abs(s.low - 1000 / 110) < 1e-9);
    assert.equal(s.frames, 100);
  });

  it("the resolution stays at 60 frames per second, falls when slow, and has a floor", () => {
    const a = new AdaptiveScale();
    play(a, 16.7, 20);
    assert.equal(a.scale, 1);
    play(a, 40, 2.2);
    assert.ok(a.scale < 0.7 && a.scale > 0.5);
    play(a, 40, 30);
    assert.equal(a.scale, 0.5);
  });

  it("it recovers, and waits longer after each failed trial", () => {
    const a = new AdaptiveScale();
    play(a, 25, 1.1);
    const reduced = a.scale;
    assert.ok(reduced < 1);
    play(a, 16.7, 5);
    assert.ok(a.scale > reduced);
    play(a, 25, 1.1); // the trial fails
    const again = a.scale;
    play(a, 16.7, 5);
    assert.equal(a.scale, again);
    play(a, 16.7, 5);
    assert.ok(a.scale > again);
  });

  it("a pause in the background changes nothing", () => {
    const a = new AdaptiveScale();
    assert.equal(a.frame(60_000), false);
    assert.equal(a.scale, 1);
  });

  it("each level costs at least as much as the one below", () => {
    const { low, medium, high } = QUALITY;
    for (const key of ["maxPixelRatio", "shadowMap", "debris"] as const) {
      assert.ok(low[key] <= medium[key] && medium[key] <= high[key]);
    }
  });
});
