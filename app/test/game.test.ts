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
  RejectionKind,
  type SaveGame,
  viewAt,
} from "../src/core/game";
import { morningReport, PLACE_NAMES, rejectionText } from "../src/game-text";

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
  it("a new game is docked at Hochwacht with a board", () => {
    const save = newSave("Kestrel", 7, start);
    const r = viewAt(save, start);
    assert.ok(r.ok);
    assert.equal(r.view.ship.name, "Kestrel");
    assert.equal(placeKey(r.view.dockedAt!), "hochwacht");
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

    const report = morningReport(done.view, save.reportSeenEt, etToDate, morning);
    assert.match(report.position, new RegExp(`angedockt an ${PLACE_NAMES[job.destination]}`));
    assert.ok(report.happened.some((l) => l.includes("Abgelegt Richtung")));
    assert.ok(report.happened.some((l) => l.includes("Zündung")));
    assert.ok(report.happened.some((l) => l.includes("Wende")));
    assert.ok(report.happened.some((l) => l.includes(`Angedockt an ${PLACE_NAMES[job.destination]}`)));
    assert.ok(report.happened.some((l) => l.includes("Lohn")));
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

  it("a corrupted save is reported, not thrown", () => {
    const save: SaveGame = {
      ...newSave("Kestrel", 7, start),
      entries: [{ atEt: 0, command: { type: "accept", contract: 1 } }],
    };
    const r = viewAt(save, start);
    assert.equal(r.ok, false);
  });
});
