import assert from "node:assert/strict";
import { before, it } from "node:test";

import { initCore } from "@/core";
import { SortiePhase, SortieStation } from "@/core/sortie";
import { railGoals, tripWords } from "@/flight/walk";

import { CORE } from "./core-file";

before(() => initCore(CORE));

type Session = Parameters<typeof railGoals>[0];
const at = (station: SortieStation, stop: number | undefined, berth = 0, trip?: object) =>
  ({ now: { phase: SortiePhase.Docked, berth, foot: { stop, trip, places: [{ station }] } } }) as unknown as Session;

it("offers the ways one wants from every stop of Tidewater, the own ship first", () => {
  // Berth 20 (one from 1) lies in the second tube, on its other side.
  const goals = railGoals(at(SortieStation.Tidewater, 25, 19));
  assert.deepEqual([goals[0].stop, goals[0].own, goals[0].label], [7, true, "Mein Schiff, Platz 20"]);
  assert.ok(goals.every((g) => g.stop !== 25 && g.seconds > 5 && g.seconds < 80));
  assert.deepEqual(new Set(goals.map((g) => g.stop)).size, goals.length);
  // Beside the own ship nobody needs a capsule to it.
  assert.ok(railGoals(at(SortieStation.Tidewater, 7, 19)).every((g) => !g.own));
});

it("goes to the other end of an arm in Carillon, and nowhere without a capsule", () => {
  assert.deepEqual(railGoals(at(SortieStation.Carillon, 8)).map((g) => [g.stop, g.label]), [[9, "Kapsel zur Halle"]]);
  assert.deepEqual(railGoals(at(SortieStation.Carillon, undefined)), []);
  assert.equal(tripWords(at(SortieStation.Tidewater, undefined, 0, { to: 13, leftS: 3.2, lastsS: 32 }))?.text, "Zu Dock 3, Plätze 26 und 32 · noch 4 s");
});
