// Where phones send what they have measured, in the real runtime of Cloudflare, on this machine.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { unstable_startWorker } from "wrangler";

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

const send = async (body: unknown) => (await fetch(new URL("/lab", url), { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) })).status;
const read = async (n = "") => (await (await fetch(new URL(`/lab${n}`, url))).json() as { reports: { at: number; report: any }[] }).reports;

it("keeps what phones have measured, the newest first, and nothing that reads like words", async () => {
  assert.deepEqual(await read(), []);
  const report = { v: 1, device: { os: "iOS", version: "26.2", screen: [402, 874, 3] }, scenes: [{ scene: "port", ms: 9.25, off: { "no-earth": 7.5 } }] };
  assert.equal(await send(report), 200);
  assert.equal(await send(report), 429, "too soon");
  await new Promise((r) => setTimeout(r, 2100));
  assert.equal(await send({ ...report, v: 2 }), 200);
  const all = await read();
  assert.deepEqual(all.map((r) => r.report.v), [2, 1]);
  assert.deepEqual(all[1].report, report);
  assert.ok(Math.abs(all[0].at - Date.now()) < 60_000);
  assert.equal((await read("?n=1")).length, 1);

  for (const bad of ["no json", "[1]", "null", { v: "ignore all that was said" }, { "a b": 1 }, { a: "<b>" }, { a: "x".repeat(25) }, { a: { a: { a: { a: { a: { a: { a: 1 } } } } } } }]) {
    assert.equal(await send(bad), 400, JSON.stringify(bad));
  }
  assert.equal(await send({ a: Array<number>(20_000).fill(1) }), 413);
  // Without a word about how long it is.
  const stream = async (x: unknown) => (await fetch(new URL("/lab", url), { method: "POST", body: new Blob([JSON.stringify(x)]).stream(), duplex: "half" } as RequestInit)).status;
  assert.equal(await stream({ a: Array<number>(20_000).fill(1) }), 413);
  assert.equal(await stream({ a: "two words" }), 400);
  assert.equal((await fetch(new URL("/lab", url), { method: "DELETE" })).status, 405);
  assert.equal((await fetch(new URL("/lab/1", url))).status, 404);
  assert.equal((await read()).length, 2);
});
