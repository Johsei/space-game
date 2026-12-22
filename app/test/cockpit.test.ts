// What the cockpit's displays say. The numbers themselves are tested in the core.
import { equal, ok } from "node:assert/strict";
import { before, test } from "node:test";

import { cockpitData, defaultOffer, type Extras, nextReaction } from "../src/cockpit/model";
import { initCore } from "../src/core";
import { giveCommand, newSave, offerKey, offersAt, placeKey, Reaction, type SaveGame, viewAt } from "../src/core/game";

before(() => initCore(new URL("../public/sim_ffi.wasm", import.meta.url)));

const START = new Date("2026-12-22T12:00:00Z");
const later = (h: number) => new Date(START.getTime() + h * 3_600_000);
const extras: Extras = { clock: "12:00", when: () => "bald", preview: false, news: false, contacts: [], offers: [] };

function seen(save: SaveGame, now: Date) {
  const r = viewAt(save, now);
  ok(r.ok);
  return r.view;
}

function accepted(): SaveGame {
  const save = newSave("Test", 7, START);
  const r = giveCommand(save, { type: "accept", contract: seen(save, START).board[0].id }, START);
  ok(r.ok);
  return r.save;
}

test("docked: the display leads to the board, the lever is locked", () => {
  const d = cockpitData(seen(newSave("Test", 7, START), START), extras);
  equal(d.opens?.action, "jobs");
  equal(d.leverReady, false);
  ok(d.lamps.docked && d.lamps.weightless && !d.lamps.thrust);
  equal(d.tank.share, 1);
});

test("with a job the lever is free as soon as a possible offer is set", () => {
  const save = accepted();
  const view = seen(save, START);
  const offers = offersAt(save, START, view.accepted!.destination);
  const picked = defaultOffer(offers);
  ok(picked);
  const d = cockpitData(view, { ...extras, offers, picked });
  ok(d.leverReady);
  equal(d.offers.filter((o) => o.selected).length, 1);
  equal(cockpitData(view, { ...extras, offers }).leverReady, false, "nothing set");
  equal(cockpitData(view, { ...extras, offers, picked, preview: true }).leverReady, false, "a preview operates nothing");
});

test("under way: parts of the bar fill it, the marker moves from 0 to 1", () => {
  const save = accepted();
  const goal = seen(save, START).accepted!.destination;
  const offer = offersAt(save, START, goal).find((o) => o.voyage)!;
  const r = giveCommand(save, { type: "depart", destination: placeKey(goal), offer: offerKey(offer.kind) }, START);
  ok(r.ok);
  const hours = (offer.voyage!.arriveEt - offer.voyage!.departEt) / 3600;
  const at = (share: number) => cockpitData(seen(r.save, later(hours * share)), extras);
  const half = at(0.5);
  // The turn between burning and braking lies within the coast.
  ok(Math.abs(half.bar!.parts.reduce((s, p) => s + p.share, 0) - 1) < 1e-6);
  ok(Math.abs(half.bar!.done - 0.5) < 1e-3);
  ok(at(0.2).lamps.thrust !== at(0.2).lamps.weightless);
  equal(half.leverReady, false);
  equal(half.offers.length, 0);
});

test("a switch goes round through its three positions", () => {
  let r: Reaction = Reaction.Ask;
  const way: Reaction[] = [r];
  for (let i = 0; i < 3; i++) way.push((r = nextReaction(r)));
  equal(new Set(way).size, 3);
  equal(way[3], way[0]);
});
