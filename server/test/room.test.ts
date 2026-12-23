// The shell in the real runtime of Cloudflare (workerd), on this machine and without an account.
import assert from "node:assert/strict";
import { after, before, it } from "node:test";
import { unstable_startWorker } from "wrangler";

let worker: Awaited<ReturnType<typeof unstable_startWorker>>;
let url: URL;
before(async () => {
  worker = await unstable_startWorker({
    config: new URL("../wrangler.jsonc", import.meta.url).pathname,
    dev: { server: { port: 0 }, inspector: false, logLevel: "error" },
  });
  url = await worker.url;
});
after(() => worker.dispose());

const join = (code: string) => new Promise<WebSocket | null>((done) => {
  const s = new WebSocket(`ws://${url.host}/room/${code}`);
  s.binaryType = "arraybuffer";
  s.onopen = () => done(s);
  s.onerror = () => done(null);
});

it("answers, and turns away what it does not know", async () => {
  assert.deepEqual(await (await fetch(new URL("/health", url))).json(), { ok: true });
  assert.equal((await fetch(new URL("/", url))).status, 404);
  assert.equal((await fetch(new URL("/room/ABCD", url))).status, 426);
  assert.equal((await fetch(new URL("/room/ab", url))).status, 404);
});

it("everybody in a room gets the same ticks, other rooms have their own", async () => {
  const [a, b, c] = await Promise.all([join("SAME"), join("SAME"), join("ELSE")]);
  const seen = await Promise.all([a, b, c].map((s) => new Promise<number[]>((done) => {
    const ticks: number[] = [];
    s!.onmessage = ({ data }) => {
      ticks.push(new DataView(data as ArrayBuffer).getUint32(0));
      if (ticks.length === 10) done(ticks);
    };
  })));
  for (const ticks of seen) ticks.slice(1).forEach((t, i) => assert.equal(t, ticks[i] + 1));
  assert.ok(seen[0].some((t) => seen[1].includes(t)));
  [a, b, c].forEach((s) => s!.close());
});

it("a room has eight seats", async () => {
  const all = await Promise.all(Array.from({ length: 9 }, () => join("FULL")));
  assert.equal(all.filter(Boolean).length, 8);
  all.forEach((s) => s?.close());
});

it("ends a connection that sends too much at once", async () => {
  const s = (await join("HEAVY"))!;
  const code = new Promise<number>((done) => (s.onclose = (e) => done(e.code)));
  s.send("x".repeat(2000));
  assert.equal(await code, 1009);
});
