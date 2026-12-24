/// <reference types="node" />
// The game gateway (src/core/game.ts) and the German wording of the morning report
// (src/game-text.ts), against the real WASM core in Node. Numbers come from the core; these
// tests check the translation and that the report says what happened.

import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { etToDate, initCore } from "../src/core";
import {
  giveCommand,
  HappeningKind,
  newSave,
  offerKey,
  offersAt,
  Phase,
  placeKey,
  Reaction,
  RejectionKind,
  repairSave,
  reportAt,
  callsOf,
  contactsOf,
  chartPlaces,
  chartRouteOf,
  chartShip,
  heightOfShip,
  orbitOfShip,
  type SaveGame,
  viewAt,
} from "../src/core/game";
import { arrivalReminder, calendarFile, callReminder } from "../src/calendar";
import { parseSave } from "../src/save";
import { testReport } from "../src/test-stats";
import { historyLine, morningReport, PLACE_NAMES, rejectionText } from "../src/game-text";

before(async () => {
  await initCore(new URL("../public/sim_ffi.wasm", import.meta.url));
});

const start = new Date("2027-02-19T19:30:00Z");
const later = (d: Date, hours: number) => new Date(d.getTime() + hours * 3_600_000);

function ok(save: SaveGame, r: ReturnType<typeof giveCommand>): SaveGame {
  if (!r.ok) assert.fail(`rejected: ${RejectionKind[r.kind]}`);
  return r.save;
}

describe("game gateway", () => {
  it("a new game is docked at Highwatch with a board", () => {
    const save = newSave("Kestrel", 7, start);
    const r = viewAt(save, start);
    assert.ok(r.ok);
    assert.equal(r.view.ship.name, "Kestrel");
    assert.equal(placeKey(r.view.dockedAt!), "highwatch");
    assert.ok(r.view.board.length >= 2);
    assert.equal(r.view.credits, 5_000);
  });

  it("accept, depart, arrive without input; the report tells the night", () => {
    let save = newSave("Kestrel", 7, start);
    const first = viewAt(save, start);
    assert.ok(first.ok);
    const job = first.view.board[0];
    const t1 = later(start, 0.1);
    save = ok(save, giveCommand(save, { type: "accept", contract: job.id }, t1));
    const offers = offersAt(save, t1, job.destination);
    assert.deepEqual(offers.map((o) => offerKey(o.kind)), ["fast", "economical", "gentle"]);
    const gentle = offers[2];
    assert.ok(gentle.voyage);
    save = ok(save, giveCommand(save, {
      type: "depart",
      destination: placeKey(job.destination),
      offer: "gentle",
    }, t1));
    const underway = viewAt(save, later(t1, 0.01));
    assert.ok(underway.ok);
    assert.equal(underway.view.phase, Phase.Holding);

    // The app stays closed until long after the arrival.
    const arrive = etToDate(gentle.voyage.arriveEt);
    const morning = later(arrive, 2);
    const done = viewAt(save, morning);
    assert.ok(done.ok);
    assert.equal(done.view.dockedAt, job.destination);
    const arrived = done.view.history.find((h) => h.kind === HappeningKind.Arrived);
    assert.equal(arrived?.pay, job.pay);

    const report = morningReport(done.view, reportAt(save, morning), save.reportSeenEt, etToDate, morning);
    assert.match(report.position, new RegExp(`angedockt an ${PLACE_NAMES[job.destination]}`));
    assert.ok(report.happened.some((l) => l.text.includes("Abgelegt Richtung")));
    // The arrival overtakes the milestones; they stay in the log book.
    assert.ok(!report.happened.some((l) => l.text.includes("Zündung")));
    assert.ok(done.view.history.some((h) => historyLine(h, done.view).includes("Zündung")));
    assert.ok(report.happened.some((l) => l.text.includes(`Angedockt an ${PLACE_NAMES[job.destination]}`)));
    assert.ok(report.happened.some((l) => l.text.includes("Lohn")));
    assert.match(report.crew, /Crew ist wohlauf|angestrengt|erschöpft/);
    assert.match(report.open, /Nichts offen/);
  });

  it("the core rejects impossible commands and the app words why", () => {
    const save = newSave("Kestrel", 7, start);
    const r = giveCommand(save, { type: "accept", contract: 999 }, start);
    assert.equal(r.ok, false);
    if (!r.ok) {
      assert.equal(r.kind, RejectionKind.UnknownContract);
      assert.equal(rejectionText(r.kind), "Dieser Auftrag ist nicht mehr auf dem Brett.");
    }
  });

  /** A game on its way, some seeds until a question comes up. */
  function withQuestion() {
    for (let seed = 1; seed < 40; seed++) {
      let save = newSave("Kestrel", seed, start);
      const first = viewAt(save, start);
      assert.ok(first.ok);
      const job = first.view.board[0];
      save = ok(save, giveCommand(save, { type: "accept", contract: job.id }, start));
      const r = giveCommand(save, { type: "depart", destination: placeKey(job.destination), offer: "gentle" }, start);
      if (!r.ok) continue;
      const call = callsOf(r.save, start)[0];
      if (call) return { save: r.save, at: new Date(etToDate(call.atEt).getTime() + 1000), call };
    }
    return assert.fail("no question in 40 games");
  }

  it("a question comes up when the calendar says, and can be answered", () => {
    const { save, at } = withQuestion();
    const before = viewAt(save, new Date(at.getTime() - 2000));
    assert.ok(before.ok && before.view.openEvent === undefined);
    const asked = viewAt(save, at);
    assert.ok(asked.ok);
    const e = asked.view.events.find((x) => x.id === asked.view.openEvent)!;
    assert.ok(e.title.length > 0 && e.options.length >= 2);
    assert.ok(e.options[e.defaultOption].possible);
    const r = giveCommand(save, { type: "decide", event: e.id, option: e.defaultOption }, at);
    assert.ok(r.ok);
    assert.equal(r.view.openEvent, undefined);
    assert.equal(r.view.events.find((x) => x.id === e.id)?.resolution?.option, e.defaultOption);
    assert.match(testReport(r.view, { visits: { "2027-02-19": 2 }, reportsRead: 0 }), /selbst 1/);
  });

  it("standing orders answer without the player", () => {
    const { save, at } = withQuestion();
    const { orders } = (viewAt(save, start) as { ok: true; view: { orders: import("../src/core/game").Orders } }).view;
    const safe = { ...orders, systems: Reaction.Safe, find: Reaction.Safe, radio: Reaction.Safe,
      people: Reaction.Safe, contact: Reaction.Safe };
    const r = giveCommand(save, { type: "orders", orders: safe }, later(start, 0.01));
    assert.ok(r.ok);
    assert.equal(callsOf(r.save, start).length, 0);
    const then = viewAt(r.save, at);
    assert.ok(then.ok && then.view.openEvent === undefined);
    // Stored as JSON the orders survive.
    assert.deepEqual(parseSave(JSON.stringify(r.save)), r.save);
  });

  it("a save of older rules keeps its voyage and loses its decisions", () => {
    const { save, at } = withQuestion();
    const { port: _, rules: __, ...rest } = save;
    const v2 = {
      ...rest,
      version: 2,
      entries: [...save.entries, { atEt: save.entries.at(-1)!.atEt + 60, command: { type: "decide", event: 99, option: 0 } }],
    };
    const old = parseSave(JSON.stringify(v2))!;
    assert.equal(old.rules, 2);
    assert.equal(viewAt(old, at).ok, false);
    const fixed = repairSave(old, at);
    assert.equal(fixed.change, "decisions");
    const r = viewAt(fixed.save, at);
    assert.ok(r.ok && r.view.voyage !== undefined);
    assert.equal(repairSave(fixed.save, at).change, "none");
  });

  it("a log that no longer fits goes on from the last port", () => {
    const { save, at } = withQuestion();
    const broken: SaveGame = { ...save, rules: 2, port: { place: "selene", credits: 7_321 },
      entries: [{ atEt: save.setup.startEt, command: { type: "accept", contract: 999 } }] };
    const fixed = repairSave(broken, at);
    assert.equal(fixed.change, "port");
    const r = viewAt(fixed.save, at);
    assert.ok(r.ok);
    assert.equal(placeKey(r.view.dockedAt!), "selene");
    assert.equal(r.view.credits, 7_321);
    assert.equal(r.view.ship.name, "Kestrel");
  });

  it("the chart: the ship starts on its ring, the route ends at the destination", () => {
    const { save } = withQuestion();
    const r = viewAt(save, start);
    assert.ok(r.ok && r.view.voyage);
    assert.equal(orbitOfShip(r.view), "highwatch");
    const h = heightOfShip(r.view);
    assert.equal(h.overMoon, false);
    assert.ok(Math.abs(h.heightM - 400e3) < 1);
    const ship = chartShip(r.view);
    const from = chartPlaces(r.view.nowEt).highwatch;
    assert.ok(Math.hypot(ship.x - from.x, ship.y - from.y) < 1e-6);
    const route = chartRouteOf(save, 200);
    const end = route.at(-1)!;
    assert.equal(end.phase, Phase.Braking);
    assert.equal(end.atEt, r.view.voyage.arriveEt);
    const goal = chartPlaces(end.atEt)[placeKey(r.view.voyage.destination)];
    assert.ok(Math.hypot(end.x - goal.x, end.y - goal.y) < 0.01);
  });

  it("other ships are around", () => {
    const save = newSave("Kestrel", 7, start);
    const r = viewAt(save, start);
    assert.ok(r.ok);
    const all = contactsOf(save, r.view);
    assert.ok(all.length >= 8);
    // Light needs a second for 299,792 km.
    for (const c of all) assert.ok(Math.abs(c.distanceM / 299_792_458 - c.ageS) < 0.01);
  });

  it("places in older logs get their English names", () => {
    const save = { version: 3, rules: 3, setup: { seed: 1, shipName: "Hochwacht 2", startEt: 0 }, reportSeenEt: 0,
      entries: ["ankerring", "waage", "hochwacht", "selene"].map((to) => ({ to })) };
    const s = parseSave(JSON.stringify(save))!;
    assert.deepEqual(s.entries, ["moorings", "fulcrum", "highwatch", "selene"].map((to) => ({ to })));
    assert.equal(s.setup.shipName, "Hochwacht 2", "the ship keeps the name it was given");
  });

  it("junk is no save game", () => {
    for (const t of ["", "{}", "null", "[1]", '{"version":3}']) assert.equal(parseSave(t), undefined);
  });

  it("reminders keep the quiet hours", () => {
    const q = { quietFrom: 22, quietTo: 7 };
    const at = (d: number, h: number) => new Date(2027, 1, d, h);
    assert.deepEqual(callReminder(at(19, 15), at(19, 20), "Kestrel", q)?.start, at(19, 15));
    assert.deepEqual(callReminder(at(19, 23), at(20, 9), "Kestrel", q)?.start, at(20, 7));
    assert.deepEqual(callReminder(at(20, 2), at(20, 9), "Kestrel", q)?.start, at(20, 7));
    assert.equal(callReminder(at(20, 1), at(20, 6), "Kestrel", q), undefined);
    assert.equal(arrivalReminder(at(20, 3), "Kestrel", "Werft", q).alarm, false);
    const ics = calendarFile([arrivalReminder(at(20, 12), "Schöne, lange; Fahrt", "Werft Moorings über alles hinaus und noch viel weiter", q)], at(19, 12));
    assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
    assert.match(ics, /SUMMARY:Schöne\\, lange\\; Fahrt/);
    assert.match(ics, /BEGIN:VALARM/);
    for (const l of ics.split("\r\n")) assert.ok(new TextEncoder().encode(l).length <= 75, l);
  });

  it("a corrupted save is reported, not thrown", () => {
    const save: SaveGame = {
      ...newSave("Kestrel", 7, start),
      entries: [{ atEt: 0, command: { type: "accept", contract: 1 } }],
    };
    const r = viewAt(save, start);
    assert.equal(r.ok, false);
  });
});
