import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { Hitches } from "../src/probe3d/hitches";
import { tryOut } from "../src/probe3d/profile";
import { AdaptiveScale, afterCrash, below, bestQuality, frameStats, levelFor, LEVELS, Losses, QUALITY, qualityOf, stillHeld } from "../src/probe3d/quality";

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
    play(a, 40, 3.2); // the contact shadows go first
    assert.ok(a.scale < 0.7 && a.scale > 0.5);
    play(a, 40, 30);
    assert.equal(a.scale, 0.5);
  });

  it("it recovers, and waits longer after each failed trial", () => {
    const a = new AdaptiveScale();
    play(a, 25, 1.1);
    assert.ok(a.plain && a.scale === 1);
    play(a, 25, 1.1);
    const reduced = a.scale;
    assert.ok(reduced < 1);
    play(a, 16.7, 40);
    assert.equal(a.scale, reduced, "not while one looks at it");
    assert.ok(a.cut() && a.scale === 1, "but when the view changes");
    play(a, 25, 1.1); // the trial fails
    const again = a.scale;
    assert.ok(again < 1);
    play(a, 16.7, 5);
    assert.ok(!a.cut() && a.scale === again);
    play(a, 16.7, 5);
    assert.ok(a.cut());
    const long = new AdaptiveScale();
    play(long, 25, 2.2);
    const low = long.scale;
    play(long, 16.7, 70);
    assert.ok(long.scale > low, "after a long time all the same");
  });

  it("never draws finer than the test of the device has found right", () => {
    const a = new AdaptiveScale(undefined, 0.8);
    play(a, 16.7, 300);
    a.cut();
    assert.equal(a.scale, 0.8);
    a.whole();
    assert.equal(a.scale, 1, "but measuring measures all of it");
    a.back();
    assert.equal(a.scale, 0.8);
  });

  it("an iPhone 14 on the bridge gets by without contact shadows and with few pixels less", () => {
    const a = new AdaptiveScale();
    let [low, back] = [1, 0];
    for (let t = 0; t < 300_000;) {
      // Its test flight of 26.12.2026: 17.25 ms, of it 2 for contact shadows and 10.5 for pixels; a picture that comes
      // too late for the screen has to wait for the next one, now and then.
      const cost = 17.25 - (a.plain ? 2 : 0) - 10.5 * (1 - a.scale ** 2);
      const ms = 16.7 + Math.max(0, cost - 15) * 3.2;
      const was = a.plain;
      a.frame(ms);
      if (was && !a.plain) back++;
      low = Math.min(low, a.scale);
      t += ms;
    }
    assert.ok(a.plain && low >= 0.9, `${low}`);
    assert.ok(back >= 1 && back <= 2, "seldom tries them again");
  });

  it("the test of a device finds what fits, for phones that were measured", async () => {
    // Bridge at "high": all of it, for contact shadows, for all pixels (docs/LEISTUNG.md, 24. to 26.12.2026).
    const phone = (all: number, contact: number, pixels: number) => {
      let tries = 0;
      return { time: async (scale: number, bare: boolean) => {
        tries++;
        return all - (bare ? contact : 0) - (pixels - (bare ? contact : 0)) * (1 - scale ** 2);
      }, get tries() { return tries; } };
    };
    for (const [name, all, contact, pixels] of [["iPhone 14", 17.2, 2, 10.4], ["iPhone 15 Pro", 14.7, 1.5, 8.4], ["saves power", 29.4, 3.1, 28]] as const) {
      const p = phone(all, contact, pixels);
      const { profile, fits } = await tryOut(p, "high");
      if (name === "saves power") {
        assert.ok(!fits, name);
        continue;
      }
      assert.ok(fits && profile.scale >= 0.72, `${name}: ${profile.scale}`);
      assert.ok(await p.time(profile.scale, profile.bare) <= 12.3, name);
      assert.ok(p.tries <= 4);
    }
    const quick = await tryOut(phone(8, 1, 4), "high");
    assert.deepEqual([quick.profile.scale, quick.profile.bare, quick.fits], [1, false, true]);
    const none = phone(1500, 100, 900);
    assert.ok(!(await tryOut(none, "high")).fits && none.tries === 1, "does not try for long what is far off");
  });

  it("remembers what was going on when a picture came late", () => {
    const h = new Hitches();
    let now = 0;
    const next = (ms: number) => h.frame(ms, 5, now += ms);
    for (let i = 0; i < 100; i++) next(16.7);
    h.note("shader", 2);
    h.add("texture", 67e6);
    h.add("upload", 20_000);
    next(180);
    next(16.7);
    // A phone that always takes this long does not stutter, it is slow; and an hour in the background is no picture at all.
    const slow = new Hitches();
    for (let i = 0; i < 100; i++) slow.frame(45, 40, i);
    slow.frame(3_600_000, 1, 0);
    assert.ok(slow.list.length <= 6, `${slow.list.length}`);
    assert.equal(h.list.length, 1);
    assert.deepEqual([h.list[0].why, Math.round(h.list[0].ms)], [["shader-2", "texture-67MB"], 180]);
  });

  it("a pause in the background changes nothing", () => {
    const a = new AdaptiveScale();
    assert.equal(a.frame(60_000), false);
    assert.equal(a.scale, 1);
  });

  it("tells when a level is too much, not when a flight only stutters once", () => {
    const slow = new AdaptiveScale();
    play(slow, 40, 10);
    assert.ok(!slow.strained, "ten seconds are too few to know");
    play(slow, 40, 14);
    assert.ok(slow.strained);
    const quick = new AdaptiveScale();
    play(quick, 16.7, 60);
    assert.ok(!quick.strained);
    // An explosion next to the ship: slow for a moment, then fine again.
    const busy = new AdaptiveScale();
    for (let i = 0; i < 5; i++) {
      play(busy, 35, 5);
      play(busy, 16.7, 40);
      assert.ok(!busy.strained, `after ${i + 1} times`);
    }
  });

  it("a screen that only shows 30 pictures a second is no slow device", () => {
    const saving = new AdaptiveScale();
    play(saving, 33.3, 120);
    assert.ok(!saving.strained);
    assert.equal(saving.scale, 1, "and gets all its pixels back");
    // Too much for the chip: a quarter of the pixels takes a third of the time.
    const weak = new AdaptiveScale();
    for (let t = 0; t < 120_000;) {
      const ms = 6 + 40 * weak.scale ** 2;
      weak.frame(ms);
      t += ms;
    }
    assert.ok(!weak.strained && weak.scale > 0.5 && weak.scale < 0.75, `${weak.scale}`);
    // The chip has too much to do whatever the size of the picture.
    const crowded = new AdaptiveScale();
    play(crowded, 45, 40);
    assert.ok(crowded.strained);
  });

  it("building something new now and then is no slowness either", () => {
    const a = new AdaptiveScale();
    for (let i = 0; i < 20; i++) {
      a.frame(240);
      play(a, 16.7, 0.7);
    }
    assert.equal(a.scale, 1);
  });

  it("asks a device again after some days", () => {
    const held = { level: "low", at: 1_000 } as const;
    assert.equal(stillHeld(held, 86_400_000), "low");
    assert.equal(stillHeld(held, 4 * 86_400_000), undefined);
    assert.equal(stillHeld(undefined, 5), undefined);
  });

  it("draws at what the player chose, else at the best the device has not failed at", () => {
    assert.equal(levelFor("low", undefined, "high"), "low");
    assert.equal(levelFor("high", "low", "medium"), "high");
    assert.equal(levelFor(undefined, undefined, "high"), "high");
    assert.equal(levelFor(undefined, "medium", "high"), "medium");
    assert.equal(levelFor(undefined, "medium", "low"), "low");
    assert.deepEqual((["high", "medium", "low"] as const).map(below), ["medium", "low", "low"]);
    assert.deepEqual([[true, false], [false, false], [true, true], [false, true]].map(([gpu, android]) => bestQuality(gpu, android)), ["high", "medium", "medium", "low"]);
  });

  it("a device that crawls is not taken for one that pauses", () => {
    for (const ms of [400, 1500]) {
      const a = new AdaptiveScale();
      play(a, ms, 12);
      assert.equal(a.scale, 0.5, `${ms} ms`);
      assert.ok(a.hopeless && a.strained, `${ms} ms`);
    }
    // Coarse, but it can be flown.
    const slow = new AdaptiveScale();
    play(slow, 50, 60);
    assert.ok(slow.strained && !slow.hopeless);
    // New things to draw: some long pictures in a row, then all is well.
    const start = new AdaptiveScale();
    play(start, 600, 3);
    assert.ok(!start.strained);
    play(start, 16.7, 130);
    assert.ok(!start.strained);
    assert.equal(start.scale, 1);
  });

  it("builds a lost picture again, then a plainer one, and does not try forever", () => {
    const l = new Losses();
    assert.equal(l.add(1_000), "again");
    // Hours later: the phone had no memory left for a moment.
    assert.equal(l.add(9_000_000), "again");
    const after = [5, 10, 15, 20, 25].map((s) => l.add(9_000_000 + s * 1000));
    assert.deepEqual(after, ["plainer", "plainer", "plainer", "plainer", "enough"]);
    assert.equal(l.add(20_000_000), "again");
  });

  it("comes back one level lower after the browser has closed the page", () => {
    const after = afterCrash({ graphics: "ultra" }, { level: "ultra", at: 5 }, 1000);
    assert.equal(levelFor(after.graphics, stillHeld(after.graphicsLimit, 2000), "high"), "high");
    assert.equal(after.graphicsFell, "ultra");
    const again = afterCrash(after, { level: "high", at: 6 }, 3000);
    assert.equal(levelFor(again.graphics, stillHeld(again.graphicsLimit, 4000), "high"), "medium");
  });

  it("with all pixels it is the level that gives way, and after a crash the pixels go first", () => {
    const a = new AdaptiveScale(1);
    play(a, 60, 20);
    assert.equal(a.scale, 1);
    assert.ok(a.strained && !a.hopeless);
    const steady = new AdaptiveScale(1);
    play(steady, 33, 60);
    assert.ok(!steady.strained, "30 pictures a second are what was asked for");
    const after = afterCrash({ graphics: "ultra", fullResolution: true }, { level: "ultra", at: 5 }, 1000);
    assert.deepEqual(after, { graphics: "ultra", fullResolution: undefined, fullFell: true });
    assert.equal(afterCrash(after, { level: "ultra", at: 6 }, 3000).graphicsFell, "ultra");
  });

  it("the highest level fits into the memory of a phone", () => {
    const mb = (phone: boolean) => {
      const q = qualityOf("ultra", phone);
      // Three painted hulls and two rooms with three pictures each, shadows, both maps of the Earth, and
      // about 70 bytes for every pixel of an iPhone's screen (874 x 402 points).
      return (5 * 3 * q.texels ** 2 * 4 * 1.33 + q.shadowMap ** 2 * 4 + 2 * q.earth.size ** 2 * 4 * 1.33 + 874 * 402 * Math.min(3, q.maxPixelRatio) ** 2 * 70) / 1e6;
    };
    assert.ok(mb(true) < 400, `${mb(true)} MB`);
    assert.ok(mb(false) > 600);
  });

  it("each level costs at least as much as the one below", () => {
    for (const key of ["maxPixelRatio", "shadowMap", "detail", "texels"] as const) {
      LEVELS.slice(1).forEach((q, i) => assert.ok(QUALITY[LEVELS[i]][key] <= QUALITY[q][key], `${key} of ${q}`));
    }
  });
});
