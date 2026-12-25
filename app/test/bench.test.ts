// The test flight's arithmetic (AP-44), on a device that is made up: what it costs is known.
import assert from "node:assert/strict";
import { test } from "node:test";

import { type Bench, costs, median, saving, screenRate } from "../src/perf/bench";
import { longest } from "../src/probe3d/quality";

/** Pictures of 3 ms and what is in them. Every burst takes `wait` ms more, and the device gets slower as it gets warm. */
function device(inside: Record<string, number>, { wait = 6, heat = 0, scripts = 2 } = {}): Bench & { drawn: number } {
  const left = new Set<string>();
  return {
    drawn: 0,
    async burst(n) {
      const slow = 1 + heat * this.drawn;
      this.drawn += n;
      const one = 3 + Object.entries(inside).reduce((sum, [name, ms]) => sum + (left.has(name) ? 0 : ms), 0);
      return { all: n * one * slow + wait, scripts: n * scripts };
    },
    parts: () => Object.fromEntries(Object.keys(inside).map((name) => [name, () => {
      left.add(name);
      return () => void left.delete(name);
    }])),
  };
}

test("finds what a picture costs and what is in it", async () => {
  const told: number[] = [];
  const c = await costs(device({ earth: 2.5, glow: 1, nothing: 0 }), (x) => told.push(x));
  assert.ok(Math.abs(c.ms - 6.5) < 1e-9, `${c.ms}`);
  assert.equal(c.scripts, 2);
  for (const [name, ms] of [["earth", 2.5], ["glow", 1], ["nothing", 0]] as const) assert.ok(Math.abs(c.parts[name] - ms) < 1e-9, `${name} ${c.parts[name]}`);
  assert.deepEqual(c.work, { earth: 0, glow: 0, nothing: 0 });
  assert.deepEqual(told, [...told].sort((a, b) => a - b));
  assert.equal(told.at(-1), 1);
});

test("a device that gets slower while it is measured does not blame it on the parts", async () => {
  // A third slower at the end than at the beginning
  const d = device({ earth: 2, glow: 1, edges: 0.5, nothing: 0 }, { heat: 0.33 / 800 });
  const c = await costs(d);
  assert.ok(d.drawn > 700, `${d.drawn}`);
  assert.ok(Math.abs(c.parts.nothing) < 0.05, `${c.parts.nothing}`);
  assert.ok(c.parts.earth > 2 && c.parts.earth < 2.8 && c.parts.glow > 1 && c.parts.glow < 1.4, JSON.stringify(c.parts));
});

test("very slow and very fast devices are measured, too", async () => {
  const slow = await costs(device({ earth: 900 }));
  assert.ok(Math.abs(slow.parts.earth - 900) < 1e-6);
  const fast = await costs(device({ earth: 0.1 }, { wait: 0 }));
  assert.ok(Math.abs(fast.ms - 3.1) < 1e-9);
  assert.equal(median([3, 1, 2]), 2);
  assert.equal(median([4, 1, 2, 3]), 2.5);
});

test("tells a phone that saves power from one that is slow", async () => {
  const at = (hz: number) => {
    let now = 0;
    globalThis.requestAnimationFrame = (f) => (queueMicrotask(() => f(now += 1000 / hz)), 0);
    return screenRate();
  };
  assert.ok(saving(await at(30)));
  assert.ok(!saving(await at(60)) && !saving(await at(120)));
});

test("the longest waits come first", () => {
  const waits = [16, 300, 17, 90, 40].map((ms, s) => ({ s, ms, scripts: 5 }));
  assert.deepEqual(longest(waits).map((w) => [w.s, w.ms]), [[1, 300], [3, 90], [4, 40]]);
});
