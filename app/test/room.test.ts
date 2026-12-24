// Flying with others: the session of the app against a room of the core, in one process.
import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { IDLE } from "../src/combat/session";
import { initCore } from "../src/core";
import { type CombatEvent, CombatHappening, HelmMode } from "../src/core/combat";
import { RoomHost } from "../src/core/generated/index";
import { type RoomEntry, RoomMode, RoomPilot, RoomRefusal, roomScene, type RoomSetup, RoomSkill } from "../src/core/room";
import { ShipModel, SortiePhase, SortieStation } from "../src/core/sortie";
import { inviteLink, newCode, readCode } from "../src/online/link";
import { RoomSession } from "../src/online/session";
import { botName, changes, setupText, shotDown, standing } from "../src/online/words";

before(() => initCore(new URL("../public/sim_ffi.wasm", import.meta.url)));

const DUEL: RoomSetup = { mode: RoomMode.Everyone, bots: 0, skill: RoomSkill.Easy };

/** A server without a network. */
class Server {
  readonly host = RoomHost.open(5);
  up = true;
  private readonly lines = new Map<number, Line>();
  private count = 0;

  open = (): WebSocket => {
    const line = new Line(this, ++this.count);
    this.lines.set(line.id, line);
    return line as unknown as WebSocket;
  };

  tick(): void {
    this.host.tick();
    this.post();
  }

  post(): void {
    for (const l of this.host.letters()) {
      const line = this.lines.get(l.line);
      line?.onmessage?.({ data: l.bytes });
      if (l.last) line?.close();
    }
  }

  drop(id: number): void {
    if (this.lines.delete(id)) this.host.hangUp(id);
  }

  cut(): void {
    this.up = false;
    for (const l of [...this.lines.values()]) l.close();
  }
}

class Line {
  readyState = 0;
  onopen?: () => void;
  onmessage?: (m: { data: ArrayBuffer }) => void;
  onclose?: () => void;

  constructor(private readonly server: Server, readonly id: number) {
    setTimeout(() => {
      if (!server.up) return this.close();
      this.readyState = 1;
      this.onopen?.();
      server.post();
    });
  }

  send(bytes: ArrayBuffer): void {
    assert.ok(this.server.host.receive(this.id, bytes));
  }

  close(): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.server.drop(this.id);
    this.onclose?.();
  }
}

const sessions: RoomSession[] = [];
after(() => sessions.forEach((s) => s.leave()));

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function join(server: Server, name: string, setup = DUEL, key = `secret of ${name}`, model = ShipModel.Kestrel): Promise<RoomSession> {
  const s = new RoomSession("TEST", "ws://test", { key, name, model }, setup, server.open);
  sessions.push(s);
  await pause(5);
  server.tick();
  return s;
}

/** Time passes for everybody without waiting for it. */
function pass(server: Server, all: RoomSession[], seconds: number): CombatEvent[] {
  const events: CombatEvent[] = [];
  for (let i = 0; i < seconds * 20; i++) {
    for (const s of all) for (let k = 0; k < 3; k++) events.push(...s.advance(1 / 60).events);
    server.tick();
  }
  return events;
}

const gap = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

describe("a room", () => {
  it("two players see each other move", async () => {
    const server = new Server();
    const [a, b] = [await join(server, "Ada"), await join(server, "Ben")];
    assert.ok(a.ready && b.ready && a.line === "on");
    // Whatever the player has set: the ship waits for the start.
    a.rules = { ...a.rules, mode: HelmMode.Assist, fine: false };
    pass(server, [a, b], 3);
    assert.ok(a.view.speedMPerS < 0.5, `${a.view.speedMPerS} m/s`);
    assert.ok(a.docked && b.docked && a.now.dockedAt === SortieStation.Carillon);
    a.waiting = b.waiting = false;
    for (const s of [a, b]) s.undock();
    pass(server, [a, b], 1);
    assert.ok(a.running && b.running);
    const ada = b.now.ships[0];
    assert.equal(b.nameOf(ada.id), "Ada");
    const before = gap(ada.position, b.view.position);
    // Backwards, away from the pier
    a.rules = { ...a.rules, mode: HelmMode.Direct };
    a.setInput("keys", { ...IDLE, forward: -1 });
    pass(server, [a, b], 5);
    const far = gap(b.now.ships[0].position, b.view.position);
    assert.ok(Math.abs(far - before) > 100, `${before} m, then ${far} m`);
    assert.ok(Math.abs(far - gap(a.now.ships[0].position, a.view.position)) < 3, "both see the same distance");
    assert.equal(a.room.setup.mode, RoomMode.Everyone);
    assert.ok(a.room.captain && !b.room.captain);
  });

  it("everybody flies what they have chosen, and the others see it, with the same traffic around", async () => {
    const server = new Server();
    const a = await join(server, "Ada", DUEL, undefined, ShipModel.Albatross);
    const b = await join(server, "Ben");
    pass(server, [a, b], 1);
    assert.equal(a.now.model, ShipModel.Albatross);
    assert.equal(b.now.ships[0].model, ShipModel.Albatross);
    assert.notEqual(a.now.berth, undefined);
    assert.ok(gap(a.view.position, a.now.ships[0].position) > 60, "each in a berth of their own");
    b.board(ShipModel.Heron);
    pass(server, [a, b], 1);
    assert.deepEqual([b.now.model, a.now.ships[0].model], [ShipModel.Heron, ShipModel.Heron]);
    a.undock();
    pass(server, [a, b], 2);
    a.board(ShipModel.Kestrel);
    pass(server, [a, b], 1);
    assert.equal(b.now.ships[0].model, ShipModel.Albatross, "nobody changes ships in flight");
    assert.ok(a.now.traffic.length >= 10);
    // Both clocks are within a few steps of each other, and vessels are slow.
    const near = (s: RoomSession) => s.now.traffic.map((v) => gap(v.position, s.now.carillon));
    const [mine, theirs] = [near(a), near(b)];
    mine.forEach((d, i) => assert.ok(Math.abs(d - theirs[i]) < 20, `${a.now.traffic[i].name}: ${d} m and ${theirs[i]} m from Carillon`));
  });

  it("comes back to the same ship after a broken connection", async () => {
    const server = new Server();
    const [a, b] = [await join(server, "Ada"), await join(server, "Ben")];
    pass(server, [a, b], 1);
    const me = a.room.me;
    let told = 0;
    a.onChange = () => told++;
    server.cut();
    assert.equal(a.line, "lost");
    assert.ok(told > 0);
    // The picture goes on without the server.
    a.advance(1 / 60);
    server.up = true;
    const line = () => a.line;
    for (let i = 0; i < 60 && line() !== "on"; i++) {
      await pause(25);
      server.tick();
    }
    assert.equal(line(), "on");
    assert.equal(a.room.me, me);
  });

  it("the ninth player and the same player twice are told why", async () => {
    const server = new Server();
    const all = [];
    for (let i = 0; i < roomScene().seats; i++) all.push(await join(server, `P${i}`));
    const ninth = await join(server, "P9");
    assert.equal(ninth.line, "refused");
    assert.equal(ninth.room.refused, RoomRefusal.Full);
    await join(server, "P0");
    assert.equal(all[0].room.refused, RoomRefusal.Elsewhere);
  });

  it("nobody can be marked and hit in the shelter, and orders arrive", async () => {
    const server = new Server();
    const [a, b] = [await join(server, "Ada"), await join(server, "Ben")];
    pass(server, [a, b], 1);
    assert.ok(a.now.sheltered);
    assert.deepEqual(a.now.targets, []);
    a.fire();
    pass(server, [a, b], 1);
    assert.equal(a.view.own.length, 0);
    a.restart({ mode: RoomMode.Together, bots: 0, skill: RoomSkill.Hard });
    pass(server, [a, b], 0.5);
    assert.equal(b.room.setup.mode, RoomMode.Together);
    assert.equal(b.now.ships[0].friend, true);
  });

  it("one shoots down the other, who learns by whom and gets a new ship", async () => {
    const server = new Server();
    const both = [await join(server, "Ada"), await join(server, "Ben")];
    const [a, b] = both;
    for (const s of both) {
      s.rules = { ...s.rules, mode: HelmMode.Direct, fine: false };
      s.waiting = false;
      s.undock();
    }
    b.guns = false;
    // Backwards, away from the piers
    b.setInput("keys", { ...IDLE, forward: -1 });
    a.setInput("keys", { ...IDLE, forward: -1 });
    pass(server, both, 16);
    a.setInput("keys", { ...IDLE, halt: true });
    pass(server, both, 3);
    b.setInput("keys", { ...IDLE, halt: true });
    pass(server, both, 20);
    assert.ok(!a.now.sheltered && !b.now.sheltered);
    // She turns until he is before her bow.
    for (let i = 0; i < 100 && a.now.targets.length === 0; i++) {
      const [p, q, t] = [a.view.position, a.view.attitude, a.now.ships[0].position];
      const d = [t.x - p.x, t.y - p.y, t.z - p.z];
      // The ship's right in the world: the third column of its turn
      const right = [2 * (q.x * q.z + q.w * q.y), 2 * (q.y * q.z - q.w * q.x), 1 - 2 * (q.x * q.x + q.y * q.y)];
      const side = right[0] * d[0] + right[1] * d[1] + right[2] * d[2];
      a.setInput("keys", { ...IDLE, halt: true, yaw: Math.sign(side) * 0.5 });
      pass(server, both, 0.25);
    }
    assert.deepEqual(a.now.targets, [b.room.me]);
    const events: CombatEvent[] = [];
    // One after the other, as somebody would who taps the button.
    for (let i = 0; i < 5; i++) {
      a.mark(b.room.me!);
      a.fire();
      events.push(...pass(server, both, 1));
    }
    let hull = 1;
    for (let i = 0; i < 60 && b.running; i++) {
      events.push(...pass(server, both, 0.5));
      if (b.running) hull = b.view.hull;
    }
    assert.ok(hull < 1, "the hull suffers before it goes");
    assert.equal(b.now.phase, SortiePhase.Shot);
    assert.equal(b.fate?.what, CombatHappening.MissileHit);
    assert.equal(b.nameOf(b.fate!.by), "Ada");
    assert.ok(b.fate!.distanceM! > 200, `${b.fate!.distanceM} m`);
    assert.equal(a.fate, undefined);
    assert.ok(events.some((e) => e.what === CombatHappening.ShipDown && e.to === b.view.id && e.by === a.view.id));
    pass(server, both, 11);
    assert.ok(b.running && b.view.hull === 1 && b.now.sheltered);
    assert.equal(b.fate, undefined);
    assert.equal(a.own!.ships, 1);
    assert.equal(b.own!.lost, 1);
  });
});

describe("words and links", () => {
  it("codes", () => {
    for (let i = 0; i < 50; i++) assert.equal(readCode(newCode())?.length, 6);
    assert.equal(readCode(inviteLink("https://x.app", "ABCD23")), "ABCD23");
    assert.equal(readCode(" ab cd-23 "), "ABCD23");
    for (const bad of ["", "AB", "ABCDO1", "ABCDEFGHJ", "https://x.app/raum"]) assert.equal(readCode(bad), undefined);
  });

  const entry = (id: number, name: string, pilot = RoomPilot.Player): RoomEntry => ({ id, name, pilot, ships: 0, drones: 0, lost: 0 });

  it("who comes and goes", () => {
    const [ada, ben] = [entry(1, "Ada"), entry(2, "Ben")];
    assert.equal(changes([ada], [ada, ben], 1), "Ben ist da");
    assert.equal(changes([ada, ben], [ada], 1), "Ben ist gegangen");
    assert.equal(changes([ada, ben], [ada, { ...ben, pilot: RoomPilot.Away }], 1), "Ben: Verbindung weg");
    assert.equal(changes([ada, { ...ben, pilot: RoomPilot.Away }], [ada, ben], 1), "Ben ist zurück");
    assert.equal(changes([ada], [ada, entry(3, "", RoomPilot.Bot)], 1), undefined);
    assert.equal(changes([], [ada], 1), undefined);
  });

  it("who shot down whom", () => {
    const names = (id: number) => ["", "Ada", "Ben", "Cem"][id];
    const down = (to: number, by: number): CombatEvent => ({ what: CombatHappening.ShipDown, at: { x: 0, y: 0, z: 0 }, to, by });
    assert.deepEqual(shotDown([down(2, 1)], 1, names), { text: "Ben abgeschossen!", bad: false });
    assert.deepEqual(shotDown([down(2, 3), down(1, 2)], 1, names), { text: "Ben hat dich abgeschossen", bad: true });
    assert.deepEqual(shotDown([down(2, 3)], 1, names), { text: "Cem hat Ben abgeschossen", bad: false });
    assert.equal(shotDown([down(1, 0)], 1, names)?.text, "Schiff verloren");
    assert.equal(shotDown([], 1, names), undefined);
  });

  it("how it stands", async () => {
    assert.equal(setupText(DUEL), "Jeder gegen jeden");
    assert.equal(setupText({ ...DUEL, bots: 2 }), "Jeder gegen jeden, dazu 2 Computergegner, leicht");
    const s = await join(new Server(), "Ada");
    assert.equal(standing(s.room), "0 : 0");
    assert.equal(standing({ ...s.room, setup: { ...DUEL, mode: RoomMode.Together }, wave: 3, pauseS: 0 }), "Welle 3");
    assert.equal(standing({ ...s.room, setup: { ...DUEL, mode: RoomMode.Together }, wave: 3, pauseS: 5 }), "Welle 3 geschafft");
    assert.equal(standing({ ...s.room, setup: { ...DUEL, mode: RoomMode.Together }, wave: 3, pauseS: 1 / 60 }), "Welle 4 wartet vor der Schutzzone");
    // Neighbours never share a name.
    assert.equal(new Set(Array.from({ length: 13 }, (_, i) => botName(i))).size, 13);
  });
});
