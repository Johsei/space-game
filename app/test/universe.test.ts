/// <reference types="node" />
// The universe as this device keeps it (src/online/universe.ts), and the own ship in a world of the
// core in the same process. What the world does is tested in net/tests; here: what the app makes of it.
import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";

import { IDLE } from "../src/combat/session";
import { dateToEt, initCore } from "../src/core";
import { RoomHost } from "../src/core/generated/index";
import { PassageHindrance, PassageLeg, PassagePace, ShipModel, SortieBody, SortieStation } from "../src/core/sortie";
import { business, JobHindrance, PaidFor_Tags, TradeWare } from "../src/core/trade";
import { atHome, withJobs } from "../src/flight/directory";
import { businessNews, entryWords, goalWords, jobTitle, signed } from "../src/flight/trade";
import { loadPlayer, storePlayer } from "../src/online/link";
import { UniverseSession } from "../src/online/session";
import {
  type Answer, around, at, enterUniverse, forgetUniverses, readShipKey, readUniverse, shipLink, spoken, storeUniverse, universe, universeLink,
  universes, unknownThere, withAnswer,
} from "../src/online/universe";
import { moveShip } from "../src/online/use-universe";
import { CORE } from "./core-file";
import { Server } from "./server";

const ADA = { key: "00112233445566778899aabbccddeeff", name: "Ada" };
const BEN = { key: "ffeeddccbbaa99887766554433221100", name: "Ben" };

before(() => initCore(CORE));

const shelf = new Map<string, string>();
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => shelf.get(k) ?? null, setItem: (k: string, v: string) => void shelf.set(k, v), removeItem: (k: string) => void shelf.delete(k),
};
beforeEach(() => {
  shelf.clear();
  forgetUniverses();
});

const sessions: UniverseSession[] = [];
after(() => sessions.forEach((s) => s.leave()));
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now() / 1000;
const newWorld = (kept: string[] = []) => new Server(RoomHost.universe(7, now(), kept) as RoomHost);
const answer = (s: Server): Answer => ({ ships: s.host.members(), there: s.host.present() });

async function board(server: Server, player: typeof ADA, model = ShipModel.Kestrel): Promise<UniverseSession> {
  const s = new UniverseSession("ABCDEFGH", "ws://test", { ...player, model }, true, server.open);
  sessions.push(s);
  await pause(5);
  server.tick();
  s.waiting = false;
  return s;
}

function pass(server: Server, all: UniverseSession[], seconds: number): void {
  for (let i = 0; i < seconds * 20; i++) {
    for (const s of all) for (let k = 0; k < 3; k++) s.advance(1 / 60);
    server.tick();
  }
}

describe("codes and links", () => {
  it("a code can be typed, read out or pasted as a link", () => {
    for (const t of ["ABCD-EFGH", "abcdefgh", " abcd efgh ", universeLink("https://x.test", "ABCDEFGH")]) assert.equal(readUniverse(t), "ABCDEFGH", t);
    for (const t of ["", "ABCDEFG", "ABCDEFGHJ", "ABCDEFG0", "https://x.test/"]) assert.equal(readUniverse(t), undefined, t);
    assert.equal(spoken("ABCDEFGH"), "ABCD-EFGH");
  });

  it("the link for another device carries the key where no server sees it", () => {
    const link = shipLink("https://x.test", "ABCDEFGH", ADA.key);
    assert.equal(readUniverse(link), "ABCDEFGH");
    assert.equal(readShipKey(link), ADA.key);
    assert.ok(!new URL(link).search.includes(ADA.key) && !new URL(link).pathname.includes(ADA.key));
    assert.equal(readShipKey(universeLink("https://x.test", "ABCDEFGH")), undefined);
    assert.equal(readShipKey("#schiff=nonsense"), undefined);
  });
});

describe("what this device remembers", () => {
  it("a new ship waits at Carillon and is still there after a restart", () => {
    const u = enterUniverse(ADA, ShipModel.Heron);
    assert.ok(u.found);
    assert.equal(readUniverse(u.code), u.code);
    forgetUniverses();
    const own = around(ADA.key, now()).ships[0];
    assert.equal(universe()?.code, u.code);
    assert.deepEqual([own.name, own.own, own.model, own.dockedAt], ["Ada", true, ShipModel.Heron, SortieStation.Carillon]);
  });

  it("several universes: going back finds the old ship", () => {
    const first = enterUniverse(ADA, ShipModel.Heron);
    const second = enterUniverse(ADA, ShipModel.Albatross, "ABCDEFGH");
    assert.deepEqual([second.found, universes().length, universe()?.code], [false, 2, "ABCDEFGH"]);
    enterUniverse(ADA, ShipModel.Kestrel, first.code);
    assert.equal(around(ADA.key, now()).ships[0].model, ShipModel.Heron);
  });

  it("with another key it is another ship", () => {
    const { code } = enterUniverse(ADA, ShipModel.Heron);
    enterUniverse(BEN, ShipModel.Albatross, code);
    const own = around(BEN.key, now()).ships.find((s) => s.own);
    assert.deepEqual([own?.name, own?.model], ["Ben", ShipModel.Albatross]);
  });

  it("unreadable storage is no crash", () => {
    for (const bad of ["{", "null", "[]", '{"active":"ABCDEFGH","all":[{"code":"ABCDEFGH"}]}', '{"all":7}']) {
      shelf.set("spacegame.universe.v1", bad);
      forgetUniverses();
      assert.equal(universe(), undefined, bad);
      assert.equal(around(ADA.key, now()).ships.length, 0);
    }
  });
});

describe("the own ship in the world", () => {
  it("tank, class and place are the same on board, on the start page and after coming back", async () => {
    const server = newWorld();
    const u = enterUniverse(ADA, ShipModel.Heron);
    const a = await board(server, ADA, ShipModel.Heron);
    pass(server, [a], 1);
    assert.ok(a.docked && a.manned);
    a.undock();
    pass(server, [a], 4);
    a.setInput("test", { ...IDLE, forward: -1 });
    pass(server, [a], 40);
    a.setInput("test", IDLE);
    pass(server, [a], 1);
    const fuel = a.view.fuel;
    assert.ok(fuel < 0.9999 && fuel > 0.5, `burnt something: ${fuel}`);
    const kept = a.kept;
    assert.ok(kept);
    a.leave();
    // The start page, from what the ship left behind and from the server.
    for (const own of [kept, withAnswer(u, answer(server), ADA.key, Date.now()).own]) {
      const g = at({ ...u, own }, ADA.key, now()).ships[0];
      assert.ok(Math.abs(g.fuel - fuel) < 1e-3, `${g.fuel} is ${fuel}`);
      assert.deepEqual([g.model, g.dockedAt], [ShipModel.Heron, undefined]);
      assert.ok(Math.abs(g.heightM - 400e3) < 20e3, `${g.heightM} m high`);
    }
    // Back within two minutes, and in a server that has started anew.
    pass(server, [], 5);
    const again = await board(server, ADA);
    pass(server, [again], 1);
    assert.equal(again.now.model, ShipModel.Heron);
    // With nobody on board the ship's computer has braked, and that takes a little.
    assert.ok(!again.docked && again.view.fuel <= fuel && again.view.fuel > fuel - 0.03, `${again.view.fuel} of ${fuel}`);
    const later = newWorld(server.host.members());
    const third = await board(later, ADA);
    pass(later, [third], 1);
    assert.equal(third.now.model, ShipModel.Heron);
    assert.ok(third.view.fuel <= again.view.fuel && third.view.fuel > fuel - 0.03);
  });

  it("leaves for the Moon with one tap, is under way on the start page, and there hours later", async () => {
    const server = newWorld();
    const a = await board(server, ADA);
    pass(server, [a], 1);
    const offers = a.offers(SortieStation.Tidewater);
    assert.deepEqual(offers.map((o) => o.hindrance), [undefined, undefined, undefined]);
    assert.deepEqual(a.offers(SortieStation.Carillon).map((o) => o.hindrance), Array(3).fill(PassageHindrance.Here));
    const [fast, gentle, coasting] = offers;
    assert.ok(fast.longS < gentle.longS && gentle.longS < coasting.longS && coasting.longS < 12 * 3600);
    assert.ok(coasting.fuelLeft > gentle.fuelLeft && gentle.fuelLeft > fast.fuelLeft && coasting.weightlessS > 3600);
    assert.ok(a.depart(SortieStation.Tidewater, PassagePace.Fast));
    pass(server, [a], 30);
    const { passage } = a.now;
    assert.ok(passage && !a.docked && a.carried && a.jumps === 0);
    assert.deepEqual([passage.goal, passage.leg, passage.canCallOff], [SortieStation.Tidewater, PassageLeg.Leaving, true]);
    assert.ok(Math.abs(passage.arriveS - fast.longS + 30) < 2);
    const u = enterUniverse(ADA, ShipModel.Kestrel, "ABCDEFGH");
    const own = a.kept!;
    a.leave();
    const on = (s: number) => at({ ...u, own }, ADA.key, now() + s, 60).ships[0];
    const half = on(fast.longS / 2);
    assert.deepEqual([half.dockedAt, half.passage?.goal, half.place.body], [undefined, SortieStation.Tidewater, SortieBody.Earth]);
    // About half way: the Moon is 356,000 to 407,000 km away, and the engine may wait an hour for its moment.
    assert.ok(half.passage!.leftM > 150e6 && half.passage!.leftM < 300e6, `${half.passage!.leftM}`);
    assert.equal(half.orbit.points.length, 61);
    assert.deepEqual([on(fast.longS + 600).dockedAt, on(fast.longS + 600).passage], [SortieStation.Tidewater, undefined]);
  });

  it("the server's answer: others come in, the own ship stays the newer one", async () => {
    const server = newWorld();
    const [a, b] = [await board(server, ADA), await board(server, BEN, ShipModel.Albatross)];
    pass(server, [a, b], 1);
    const u = enterUniverse(ADA, ShipModel.Heron, "ABCDEFGH");
    // Nothing heard yet: the ship the server knows counts, not the guess made here.
    const first = withAnswer(u, answer(server), ADA.key, Date.now());
    storeUniverse(first);
    const seen = around(ADA.key, now()).ships;
    assert.deepEqual(seen.map((s) => [s.name, s.own, s.model, s.there]), [["Ada", true, ShipModel.Kestrel, true], ["Ben", false, ShipModel.Albatross, true]]);
    assert.equal(unknownThere(answer(server), ADA.key), false);
    assert.equal(unknownThere(answer(server), "12".repeat(16)), true);
    b.leave();
    server.tick();
    const then = withAnswer(first, answer(server), ADA.key, Date.now());
    assert.equal(at(then, ADA.key, now()).ships[1].there, false);
    // An answer from before the last flight does not take it back.
    const old = withAnswer({ ...then, own: first.own }, { ships: [], there: [] }, ADA.key, Date.now());
    assert.equal(old.own, first.own);
  });
});

it("the map brings the ship to another station without anybody on board, and the server knows", async () => {
  storePlayer(ADA);
  const u = enterUniverse(loadPlayer(), ShipModel.Heron);
  const server = newWorld();
  const clock = setInterval(() => server.tick(), 50);
  const moved = await moveShip(u, SortieStation.Tidewater, server.open);
  clearInterval(clock);
  assert.ok(moved);
  const own = around(ADA.key, now()).ships.find((s) => s.own)!;
  assert.deepEqual([own.dockedAt, own.model], [SortieStation.Tidewater, ShipModel.Heron]);
  assert.match(server.host.members()[0], /docked Tidewater/);
});

it("a job is taken at the board, shown on the map and paid where it ends", async () => {
  const server = newWorld();
  const s = await board(server, ADA);
  pass(server, [s], 0.2);
  const before = s.business!;
  assert.deepEqual([before.balance, before.tasks.length, entryWords(before.entries[0])], [2000, 0, ["Startguthaben"]]);
  assert.ok(s.jobs(SortieStation.Longshore).every((o) => o.hindrance === JobHindrance.Elsewhere));
  const offers = s.jobs(SortieStation.Carillon);
  const { job } = offers.find((o) => o.hindrance === undefined)!;
  s.takeJob(job.id);
  pass(server, [s], 0.2);
  await pause(510);
  const mine = s.business!;
  assert.deepEqual([mine.tasks[0].job, mine.tasks[0].next], [job, job.to]);
  assert.equal(s.jobs(SortieStation.Carillon).find((o) => o.job.id === job.id)!.hindrance, JobHindrance.Taken);
  assert.ok(goalWords(mine.tasks, job.to)!.startsWith("Ziel"));
  const shelf = withJobs(atHome(dateToEt(new Date()), { x: 0, y: 0, z: 0 }, []), s.kept, now())[0].entries;
  assert.deepEqual(shelf.filter((e) => e.goal).map((e) => e.station), [job.to]);
  assert.ok(jobTitle(job).includes(" nach "));

  s.travel(job.to);
  pass(server, [s], 0.3);
  await pause(510);
  const paid = s.business!;
  assert.deepEqual([paid.balance, paid.tasks.length, paid.entries[0].reason.tag], [2000 + job.pay, 0, PaidFor_Tags.Job]);
  assert.equal(businessNews(mine, paid), `Auftrag erledigt: ${signed(job.pay)}`);
  assert.equal(businessNews(paid, paid), undefined);
  // Full already: nothing to buy, nothing to pay.
  assert.ok(s.supplies().every((o) => o.price === 0 && o.level === 1));
  s.buy(TradeWare.Fuel);
  pass(server, [s], 0.2);
  assert.equal(business(s.kept!, now())!.balance, paid.balance);
});
