// The room in the real runtime of Cloudflare (workerd), on this machine and without an account.
// The players are the client of the app.
import assert from "node:assert/strict";
import { after, afterEach, before, it } from "node:test";
import { unstable_startWorker } from "wrangler";
import { DUEL, Phone, RoomMode, RoomPilot, RoomRefusal, RoomSkill, roomScene, ShipModel, STILL } from "../phone";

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

const phones: Phone[] = [];
afterEach(() => phones.splice(0).forEach((p) => p.leave()));
const phone = (name: string, code: string, setup = DUEL, key?: string, ship?: ShipModel) => {
  const p = new Phone(name, setup, key, ship);
  phones.push(p);
  return p.join(`ws://${url.host}/room/${code}`);
};
const names = (p: Phone) => p.client.room().entries.map((e) => e.name).sort().join();

it("answers with its version, and turns away what it does not know", async () => {
  assert.deepEqual(await (await fetch(new URL("/health", url))).json(), { ok: true, version: roomScene().version });
  assert.equal((await fetch(new URL("/", url))).status, 404);
  assert.equal((await fetch(new URL("/room/ABCD", url))).status, 426);
  assert.equal((await fetch(new URL("/room/ab", url))).status, 404);
});

it("two players see each other fly, another room is another world", async () => {
  const [a, b, c] = await Promise.all([phone("Ada", "SAME", DUEL, undefined, ShipModel.Albatross), phone("Ben", "SAME"), phone("Cem", "ELSE")]);
  for (const p of [a, b]) await p.until("both there", () => names(p) === "Ada,Ben");
  await c.until("alone", () => names(c) === "Cem");
  const other = () => b.client.view()?.ships[0];
  const start = await b.until("seen", other);
  assert.equal(start.friend, false);
  assert.equal(start.model, ShipModel.Albatross);
  // Backwards: everybody starts docked, with the station right ahead.
  a.client.undock();
  a.controls = { ...STILL, forward: -1 };
  await b.until("Ada is flying", () => {
    const now = other();
    return now && Math.hypot(now.velocity.x, now.velocity.y, now.velocity.z) > 5;
  });
  a.controls = { ...STILL, halt: true };
  await b.until("Ada has stopped", () => {
    const now = other();
    return now && Math.hypot(now.velocity.x, now.velocity.y, now.velocity.z) < 0.5;
  }, 15);
  // Both now see the same distance.
  const gap = (p: Phone) => {
    const v = p.client.view()!;
    const [r, s] = [v.fight.position, v.ships[0].position];
    return Math.hypot(r.x - s.x, r.y - s.y, r.z - s.z);
  };
  await a.until("agreed", () => Math.abs(gap(a) - gap(b)) < 0.5);
  assert.ok(a.client.room().aheadS < 0.4, `delay ${a.client.room().aheadS} s`);
});

it("the ship waits for a player whose connection broke", async () => {
  const a = await phone("Ada", "BACK", DUEL, "the secret of Ada");
  const b = await phone("Ben", "BACK");
  await b.until("both there", () => names(b) === "Ada,Ben");
  const id = a.client.room().me;
  a.drop();
  const pilot = () => b.client.room().entries.find((e) => e.name === "Ada")?.pilot;
  await b.until("told", () => pilot() === RoomPilot.Away);
  await a.join(`ws://${url.host}/room/BACK`);
  await b.until("told again", () => pilot() === RoomPilot.Player);
  await a.until("back", () => a.client.view());
  assert.equal(a.client.room().me, id);
});

it("a room has eight seats, and the same player only one", async () => {
  const all = await Promise.all(Array.from({ length: 8 }, (_, i) => phone(`P${i}`, "FULL", DUEL, `secret number ${i}`)));
  await all[0].until("all there", () => all[0].client.room().entries.length === 8);
  const ninth = await phone("P9", "FULL");
  await ninth.until("refused", () => ninth.client.room().refused === RoomRefusal.Full);
  const twin = await phone("P3", "FULL", DUEL, "secret number 3");
  await all[3].until("told", () => all[3].client.room().refused === RoomRefusal.Elsewhere);
  await twin.until("in", () => twin.client.view());
  assert.equal(twin.client.room().entries.length, 8);
});

it("the first player chooses, computer opponents fly along", async () => {
  const a = await phone("Ada", "BATS", { mode: RoomMode.Everyone, bots: 3, skill: RoomSkill.Hard });
  const b = await phone("Ben", "BATS", { mode: RoomMode.Together, bots: 0, skill: RoomSkill.Easy });
  await b.until("told", () => b.client.room().entries.length === 5);
  assert.equal(b.client.room().setup.mode, RoomMode.Everyone);
  assert.ok(a.client.room().captain && !b.client.room().captain);
  a.client.restart({ mode: RoomMode.Together, bots: 0, skill: RoomSkill.Easy });
  await b.until("changed", () => b.client.room().setup.mode === RoomMode.Together && names(b) === "Ada,Ben");
});

it("ends a connection that talks nonsense or too much", async () => {
  const talk = (what: string | Uint8Array<ArrayBuffer>) => new Promise<number>((done) => {
    const s = new WebSocket(`ws://${url.host}/room/HEAVY`);
    s.onopen = () => s.send(what);
    s.onclose = (e) => done(e.code);
  });
  assert.deepEqual(await Promise.all([talk("hello"), talk(new Uint8Array(5000)), talk(new Uint8Array([7, 7, 7]))]), [1003, 1009, 1008]);
});

it("a full room with computer opponents leaves enough time", async () => {
  const setup = { mode: RoomMode.Everyone, bots: 5, skill: RoomSkill.Hard };
  const all = await Promise.all(Array.from({ length: 8 }, (_, i) => phone(`P${i}`, "BUSY", setup)));
  await all[0].until("all there", () => all[0].client.room().entries.length === 13);
  all.forEach((p) => p.client.undock());
  all.forEach((p) => (p.controls = { ...STILL, throttle: 1, boost: true }));
  all[0].gaps.length = 0;
  await new Promise((r) => setTimeout(r, 4000));
  // Twenty packets a second. This machine calculates the eight players as well.
  assert.ok(all[0].gaps.length > 60, `${all[0].gaps.length} packets in four seconds`);
});
