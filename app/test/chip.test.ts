import assert from "node:assert/strict";
import { it } from "node:test";

import { chip, granted, isSafari, Queue } from "../src/probe3d/chip";

/** Says no `times` times. */
const shy = (times: number) => ({ asked: 0, requestAdapter() {
  return Promise.resolve(this.asked++ < times ? null : {});
} });
const now = () => Promise.resolve();

it("asks again where a no may be only for now", async () => {
  assert.equal(await granted(undefined, true, now), false);
  assert.equal(await granted(shy(3), true, now), true);
  // Many phones know WebGPU and have no chip for it: nobody waits there.
  const never = shy(99);
  assert.equal(await granted(never, false, now), false);
  assert.equal(never.asked, 1);
  chip.had = true;
  assert.equal(await granted(shy(2), false, now), true);
});

it("knows Safari", () => {
  assert.ok(isSafari("Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.0 Mobile/15E148 Safari/604.1"));
  assert.ok(!isSafari("Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36"));
});

it("never gets far ahead of the chip", async () => {
  const q = new Queue();
  let done = () => {};
  q.add(new Promise<void>((r) => (done = r)));
  q.add(Promise.reject(new Error("lost")));
  q.add(new Promise(() => {}));
  assert.ok(q.full);
  await now();
  assert.ok(!q.full);
  done();
});
