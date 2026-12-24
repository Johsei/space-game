// The board of the docking task in the real runtime of Cloudflare, on this machine.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { unstable_startWorker } from "wrangler";
import { flyTrial, roomScene } from "../phone";

let worker: Awaited<ReturnType<typeof unstable_startWorker>>;
let url: URL;
before(async () => {
  worker = await unstable_startWorker({
    config: new URL("../wrangler.jsonc", import.meta.url).pathname,
    dev: { server: { port: 0 }, inspector: false, logLevel: "error", persist: false },
  });
  url = await worker.url;
});
after(() => worker.dispose());

const day = Math.floor(Date.now() / 86_400_000);
const { version } = roomScene();
const post = async (body: object | string, at = day): Promise<[number, any]> => {
  const r = await fetch(new URL(`/trial/${at}`, url), { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) });
  return [r.status, await r.json()];
};
const board = async () => (await fetch(new URL(`/trial/${day}`, url))).json() as Promise<any>;

it("flies every tape again and keeps the best time of each player", async () => {
  assert.deepEqual(await board(), { count: 0, entries: [] });
  const [quick, slow] = [flyTrial(day), flyTrial(day, 0.6)];
  assert.ok(quick.steps < slow.steps && slow.steps < 300 * 60, `${quick.steps}, ${slow.steps}`);
  const ada = { key: "secret of Ada", name: "Ada", version };
  const [status, first] = await post({ ...ada, tape: slow.tape });
  assert.equal(status, 200);
  assert.deepEqual(first, { count: 1, entries: [{ name: "Ada", steps: slow.steps, me: true }], own: { steps: slow.steps, place: 1 }, flown: slow.steps });
  const [, ben] = await post({ key: "secret of Ben", name: " Ben\u0007 with a very long name", version, tape: quick.tape });
  assert.deepEqual(ben.entries.map((e: any) => [e.name, e.me]), [["Ben with a very", true], ["Ada", false]]);
  // Too soon after the last one, then better, then worse again.
  assert.equal((await post({ ...ada, tape: quick.tape }))[0], 429);
  await new Promise((r) => setTimeout(r, 2100));
  const [, better] = await post({ ...ada, name: "Ada L.", tape: quick.tape });
  assert.deepEqual(better.own, { steps: quick.steps, place: 2 }, "whoever was there first stays ahead");
  assert.equal(better.count, 2);
  await new Promise((r) => setTimeout(r, 2100));
  const [, worse] = await post({ ...ada, tape: slow.tape });
  assert.deepEqual([worse.own.steps, worse.flown], [quick.steps, slow.steps]);
  // Looking without flying, with and without saying who.
  assert.deepEqual((await post({ ...ada, tape: "" }))[1].own, { steps: quick.steps, place: 2 });
  const seen = await board();
  assert.equal(seen.own, undefined);
  assert.ok(!JSON.stringify(seen).includes("secret"));
});

it("does not take what was not flown", async () => {
  const { tape } = flyTrial(day);
  const cem = { key: "secret of Cem", name: "Cem", version };
  assert.deepEqual(await post({ ...cem, tape, version: version + 1 }), [409, { error: "version" }]);
  const cut = Buffer.from(tape, "base64").subarray(0, -9).toString("base64");
  assert.deepEqual(await post({ ...cem, tape: cut }), [422, { error: "wrong" }]);
  assert.equal((await post({ ...cem, key: "secret of Dan", tape: "%%%" }))[0], 422);
  assert.equal((await post({ ...cem, tape: 5 }))[0], 400);
  assert.equal((await post({ ...cem, key: "short", tape }))[0], 400);
  assert.equal((await post("no json"))[0], 400);
  assert.equal((await post("x".repeat(500_000)))[0], 413);
  assert.equal((await post({ ...cem, tape }, day - 2))[0], 404);
  assert.equal((await post({ ...cem, tape }, day + 1))[0], 404);
  assert.equal((await fetch(new URL(`/trial/${day}`, url), { method: "DELETE" })).status, 405);
  assert.equal((await fetch(new URL("/trial/today", url))).status, 404);
  assert.equal((await board()).entries.some((e: any) => e.name === "Cem"), false);
});
