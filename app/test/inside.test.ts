// Ships and stations from inside (AP-41): the picture has the rooms on which the core lets people walk.
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { FurnitureKind, RoomKind, ShipModel, shipPlan, SortieStation, stationPlan } from "@/core/sortie";
import { cellAt, layout, seen, toRoom, turnedAbout, type V3, within } from "@/probe3d/inside/layout";

import { initCore } from "@/core";

import { CORE } from "./core-file";

before(() => initCore(CORE));

const PLANS = [
  ...[ShipModel.Kestrel, ShipModel.Heron, ShipModel.Albatross].map((m) => [ShipModel[m], () => shipPlan(m)] as const),
  ...[SortieStation.Carillon, SortieStation.Highwatch, SortieStation.Longshore].map((s) => [SortieStation[s], () => stationPlan(s)] as const),
];

describe("rooms of a plan", () => {
  for (const [name, make] of PLANS) {
    it(name, () => {
      const plan = make();
      const l = layout(plan);
      // Every way leads from one room into another, only the ports lead outside.
      const ports = l.portals.filter((p) => p.kind === "port");
      assert.equal(ports.length, plan.ways);
      for (const p of ports) assert.ok(Math.abs(Math.hypot(p.from[0], p.from[2]) - plan.portM) < 1e-6);
      const ways = plan.areas.filter((a) => a.kind === RoomKind.Door).length * plan.ways;
      assert.equal(l.portals.filter((p) => p.kind === "door").length, ways);
      // With all doors open one sees or rides everywhere.
      const all = seen(l, [0, ...l.cells.filter((c) => c.lift).map((c) => c.index)], l.cells[0].a, () => true, 1e9);
      assert.equal(all.size, l.cells.length);
      // With all doors closed there is an end at each of them.
      assert.ok(seen(l, [0], l.cells[0].a, () => false).size < l.cells.length);
      // All furniture has a room, and every room of an arm is the turned one of the first.
      const loose = plan.things.filter((t) => t.kind !== FurnitureKind.Fixed);
      const middle = loose.filter((t) => Math.hypot(t.at.x, t.at.z) < 0.1).length;
      const things = (loose.length - middle) * plan.ways + middle;
      assert.equal(l.cells.reduce((n, c) => n + c.things.length, 0), things);
      for (const c of l.cells) {
        const first = l.cells[c.like];
        const back = turnedAbout(first.a, c.angle);
        assert.ok(Math.hypot(back[0] - c.a[0], back[1] - c.a[1], back[2] - c.a[2]) < 1e-6, `${name} ${c.index}`);
      }
    });
  }

  it("finds the room somebody is in", () => {
    const l = layout(shipPlan(ShipModel.Heron));
    const at = (x: number, y: number, z: number): V3 => toRoom({ x, y, z });
    const kind = (p: V3) => l.cells[cellAt(l, p)!].kind;
    assert.equal(kind(at(68, -1, 0)), RoomKind.Lock);
    assert.equal(kind(at(27, 2.9, 0)), RoomKind.Mess);
    assert.equal(kind(at(19, 8.88, 0)), RoomKind.Lobby);
    // On the ramp, half way up
    const ramp = cellAt(l, at(36.7, 0.95, 0))!;
    assert.ok(within(l.cells[ramp], at(36.7, 0.95, 0)));
    // In a door
    assert.notEqual(cellAt(l, at(31.3, 2.9, 0)), undefined);
  });
});
