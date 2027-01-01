// A universe in the real runtime of Cloudflare, on this machine: what is left there is still there
// (AP-35).
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, afterEach, before, it } from "node:test";
import { unstable_startWorker } from "wrangler";
import { glance, Phone, RoomRefusal, ShipModel, STILL } from "../phone";

let worker: Awaited<ReturnType<typeof unstable_startWorker>>;
let url: URL;
let disk: string;
async function start(): Promise<void> {
  worker = await unstable_startWorker({
    config: new URL("../wrangler.jsonc", import.meta.url).pathname,
    dev: { server: { port: 0 }, inspector: false, logLevel: "error", persist: disk },
  });
  url = await worker.url;
}
before(async () => {
  disk = await mkdtemp(join(tmpdir(), "universe-"));
  await start();
});
after(async () => {
  await worker.dispose();
  await rm(disk, { recursive: true });
});

const phones: Phone[] = [];
afterEach(() => phones.splice(0).forEach((p) => p.leave()));
const phone = (name: string, code: string, found = false, ship = ShipModel.Kestrel) => {
  const p = Phone.universe(name, `the secret of ${name}`, ship, found);
  phones.push(p);
  return p.join(`ws://${url.host}/universe/${code}`);
};
/** The texts of the ships, as whoever has this key is told. */
const told = async (code: string, key?: string) => {
  const r = await fetch(new URL(`/universe/${code}`, url), key ? { headers: { Authorization: `Bearer ${key}` } } : {});
  return ((await r.json()) as { ships: string[] }).ships;
};
/** What the start page gets, without a connection. */
const look = async (code: string, name: string) => {
  const r = await fetch(new URL(`/universe/${code}`, url));
  assert.equal(r.headers.get("access-control-allow-origin"), "*");
  const { ships, there } = (await r.json()) as { ships: string[]; there: string[] };
  return glance(ships, there, `the secret of ${name}`, Date.now() / 1000, 16).ships;
};
const length = (v: { x: number; y: number; z: number }) => Math.hypot(v.x, v.y, v.z);

it("a universe has to be founded, and a mistyped code leaves nothing behind", async () => {
  const lost = await phone("Ada", "NEWWRLD2");
  await lost.until("refused", () => lost.client.room().refused === RoomRefusal.Unknown);
  assert.deepEqual(await look("NEWWRLD2", "Ada"), []);
  assert.equal((await fetch(new URL("/universe/SHQRT", url))).status, 404);
  assert.equal((await fetch(new URL("/universe/NEWWRLD2", url), { method: "POST" })).status, 405);
  const ada = await phone("Ada", "NEWWRLD2", true, ShipModel.Heron);
  await ada.until("in", () => ada.client.view());
  const ben = await phone("Ben", "NEWWRLD2");
  await ben.until("both there", () => ben.client.view()?.ships.length === 1);
  assert.equal(ben.client.view()!.ships[0].model, ShipModel.Heron);
  const seen = await look("NEWWRLD2", "Ben");
  assert.deepEqual(seen.map((s) => [s.name, s.own, s.there]), [["Ada", false, true], ["Ben", true, true]]);
});

it("whoever leaves finds the ship as it was, also after the server was started anew", async () => {
  const ada = await phone("Ada", "PERSEVER", true, ShipModel.Albatross);
  await ada.until("in", () => ada.client.view());
  const ben = await phone("Ben", "PERSEVER");
  await ben.until("both there", () => ben.client.view()?.ships.length === 1);
  // Backwards, away from the pier, and there it stays.
  const far = () => length(ada.client.view()!.carillon);
  const pier = far();
  ada.client.undock();
  ada.controls = { ...STILL, forward: -1 };
  await ada.until("away from the pier", () => far() > pier + 40, 20);
  ada.controls = { ...STILL, halt: true };
  await ada.until("at rest", () => ada.client.view()!.fight.speedMPerS < 0.2, 20);
  const left = ada.client.view()!;
  assert.ok(left.fight.fuel < 1);
  ada.leave();
  // Ben sees the ship go on without her; from outside it is hers, but she is not there.
  await ben.until("told", () => ben.client.room().entries.length === 1 || ben.client.room().entries.some((e) => e.pilot !== 0));
  const [glimpse] = (await look("PERSEVER", "Ada")).filter((s) => s.own);
  assert.deepEqual([glimpse.model, glimpse.there, glimpse.dockedAt], [ShipModel.Albatross, false, undefined]);
  assert.ok(Math.abs(glimpse.fuel - left.fight.fuel) < 1e-3, `${glimpse.fuel}, ${left.fight.fuel}`);
  ben.leave();
  await new Promise((r) => setTimeout(r, 300));

  await worker.dispose();
  await start();
  const [kept] = (await look("PERSEVER", "Ada")).filter((s) => s.own);
  assert.deepEqual([kept.model, kept.dockedAt], [ShipModel.Albatross, undefined]);
  const again = await phone("Ada", "PERSEVER");
  const now = await again.until("back", () => again.client.view());
  assert.equal(now.model, ShipModel.Albatross);
  assert.equal(now.dockedAt, undefined);
  assert.ok(Math.abs(now.fight.fuel - left.fight.fuel) < 1e-3, `${now.fight.fuel}, ${left.fight.fuel}`);
  const [before, after] = [left, now].map((v) => length(v.carillon));
  assert.ok(Math.abs(after - before) < 30, `${before} m, then ${after} m`);
  assert.equal((await look("PERSEVER", "Ben")).length, 2);
  assert.equal(now.goal, left.goal);
});

it("only the owner is told about money, also by a server that has just woken up", async () => {
  const pre = await fetch(new URL("/universe/RCHESKPF", url), { method: "OPTIONS", headers: { Origin: "https://x.test", "Access-Control-Request-Headers": "authorization" } });
  assert.deepEqual([pre.status, pre.headers.get("access-control-allow-headers")], [204, "Authorization"]);
  const ada = await phone("Ada", "RCHESKPF", true);
  await ada.until("in", () => ada.client.view());
  const ben = await phone("Ben", "RCHESKPF");
  await ben.until("in", () => ben.client.view());
  const check = async () => {
    const money = (texts: string[]) => texts.map((t) => [/^name (.*)$/m.exec(t)![1], /^balance 2000$/m.test(t)]).sort();
    assert.deepEqual(money(await told("RCHESKPF", "the secret of Ada")), [["Ada", true], ["Ben", false]]);
    assert.deepEqual(money(await told("RCHESKPF")), [["Ada", false], ["Ben", false]]);
  };
  await check();
  ada.leave();
  ben.leave();
  await check();
});
