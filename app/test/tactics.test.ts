// The session of the fight over long distances. The rules are tested in the core.
import { equal, ok } from "node:assert/strict";
import { before, test } from "node:test";

import { CombatSession } from "../src/combat/session";
import { initCore } from "../src/core";
import { CombatOutcome } from "../src/core/combat";
import { TacticsHappening, TacticsOutcome, TacticsPower } from "../src/core/tactics";
import { TacticsSession } from "../src/tactics/session";
import { clock, LINES, secrecy } from "../src/tactics/words";

before(() => initCore(new URL("../public/sim_ffi.wasm", import.meta.url)));

function until(s: TacticsSession, done: () => boolean): void {
  for (let i = 0; i < 20_000 && !done() && s.running; i++) {
    if (s.pace === 0) s.setPace(180);
    s.advance(1 / 30);
  }
}

test("time stands still until it is told to run, and runs as fast as told", () => {
  const s = new TacticsSession(3);
  s.advance(1);
  equal(s.view.timeS, 0);
  s.setPace(60);
  for (let i = 0; i < 30; i++) s.advance(1 / 30);
  ok(Math.abs(s.view.timeS - 60) <= 1, `${s.view.timeS}`);
});

test("the clock stops when a decision is due", () => {
  const s = new TacticsSession(3);
  s.order({ power: TacticsPower.Cruise });
  s.setPace(180);
  for (let i = 0; i < 20_000 && s.pace > 0; i++) s.advance(1 / 30);
  equal(s.pace, 0);
  ok(s.stopped === TacticsHappening.Launch || s.stopped === TacticsHappening.Pinged || s.stopped === TacticsHappening.Raider);
  equal(secrecy(s.view).tone, "bad");
});

test("orders by hand take over from the computer; the computer brings the ship home", () => {
  const s = new TacticsSession(5);
  s.setComputer(true);
  s.setPace(180);
  s.order({ weave: true });
  equal(s.computer, false);
  ok(s.view.orders.weave);
  s.setComputer(true);
  while (s.view.outcome === TacticsOutcome.Running || s.view.outcome === TacticsOutcome.Close) {
    if (s.view.outcome === TacticsOutcome.Close) s.resolveByComputer();
    until(s, () => false);
  }
  equal(s.view.outcome, TacticsOutcome.Reached);
});

test("the fight close by takes the hull along and brings it back", () => {
  let s: TacticsSession | undefined;
  for (let seed = 0; seed < 20 && s?.view.outcome !== TacticsOutcome.Close; seed++) {
    s = new TacticsSession(seed);
    s.order({ power: TacticsPower.Cruise });
    until(s, () => false);
  }
  ok(s && s.view.outcome === TacticsOutcome.Close && s.view.close > 0);
  const fight = new CombatSession(s.closeFight()!);
  equal(fight.view.hull, s.view.hull);
  fight.start(true);
  while (fight.running) fight.advance(1 / 20);
  ok(fight.view.outcome !== CombatOutcome.Fighting);
  s.resolve(0.5);
  equal(s.view.outcome, TacticsOutcome.Running);
  equal(s.view.hull, 0.5);
});

test("words for everything that can happen", () => {
  const all = Object.values(TacticsHappening).filter((v) => typeof v === "number") as TacticsHappening[];
  ok(all.length >= 15);
  for (const h of all) ok(LINES[h]?.[0]);
  equal(clock(3_725), "1:02");
});
