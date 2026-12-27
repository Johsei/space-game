// Ships and stations from inside (AP-41): the picture has the rooms on which the core lets people walk.
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { type FloorPlan, FurnitureKind, quarterPlan, RoomKind, ShipModel, shipPlan, SortieStation, stationPlan } from "@/core/sortie";
import { cellAt, layout, type Layout, PARK, seen, stationLayout, toRoom, turnedAbout, type V3, within } from "@/probe3d/inside/layout";

import { climb } from "@/probe3d/inside/poses";

import { initCore } from "@/core";

import { CORE } from "./core-file";

before(() => initCore(CORE));

const TIDE = SortieStation.Tidewater;
const PLANS: (readonly [string, () => FloorPlan, () => Layout])[] = [
  ...[ShipModel.Kestrel, ShipModel.Heron, ShipModel.Albatross].map((m) => [ShipModel[m], () => shipPlan(m), () => layout(shipPlan(m))] as const),
  ...[SortieStation.Carillon, SortieStation.Highwatch, SortieStation.Longshore].map((s) => [SortieStation[s], () => stationPlan(s), () => stationLayout(s)] as const),
  ["Tidewater", () => stationPlan(TIDE), () => stationLayout(TIDE)], ["its cylinder", quarterPlan, () => stationLayout(TIDE, true)],
];

describe("rooms of a plan", () => {
  for (const [name, make, rooms] of PLANS) {
    it(name, () => {
      const plan = make();
      const l = rooms();
      // Every way leads from one room into another, only the ports lead outside.
      const ports = l.portals.filter((p) => p.kind === "port");
      assert.equal(ports.length, plan.tower ? 1 : plan.areas.filter((a) => a.kind === RoomKind.Lock).length * plan.ways);
      // Out of a station one goes to the side, out of a ship through the nose, which is up on board.
      if (plan.areas.filter((a) => a.kind === RoomKind.Lock).length < 2 && name !== "its cylinder") for (const p of ports) assert.ok(Math.abs((plan.tower ? p.from[1] : Math.hypot(p.from[0], p.from[2])) - plan.portM) < 1e-6);
      const ways = plan.areas.filter((a) => a.kind === RoomKind.Door).length * plan.ways;
      assert.equal(l.portals.filter((p) => p.kind === "door").length, ways);
      l.reach = 1e9;
      // With all doors open one sees or rides everywhere.
      const all = seen(l, [0, ...l.cells.filter((c) => c.lift).map((c) => c.index)], l.cells[0].a, () => true);
      assert.equal(all.size, l.cells.length);
      // With all doors closed there is an end at each of them.
      assert.ok(seen(l, [0], l.cells[0].a, () => false).size < l.cells.length);
      // All furniture has a room, and every room of an arm is the turned one of the first.
      // The country in the cylinder draws its own (country.ts).
      const far = (t: { at: { x: number; y: number; z: number } }) => name === "its cylinder" && Math.abs(t.at.y) < 0.5 && Math.hypot(t.at.x, t.at.z) > PARK;
      const loose = plan.things.filter((t) => t.kind !== FurnitureKind.Fixed && !far(t));
      const middle = loose.filter((t) => Math.hypot(t.at.x, t.at.z) < 0.1).length;
      const things = (loose.length - middle) * plan.ways + middle;
      assert.equal(l.cells.reduce((n, c) => n + c.things.length, 0), things);
      for (const c of l.cells) {
        const first = l.cells[c.like];
        const back = turnedAbout(first.a, c.angle);
        assert.ok(Math.hypot(...back.map((x, i) => x + c.shift[i] - c.a[i])) < 1e-6, `${name} ${c.index}`);
        assert.ok(Math.hypot(...turnedAbout(first.b, c.angle).map((x, i) => x + c.shift[i] - c.b[i])) < 1e-6, `${name} ${c.index}`);
      }
    });
  }

  it("builds the long ways of Tidewater from few rooms", () => {
    for (const quarter of [false, true]) {
      const l = stationLayout(TIDE, quarter);
      const own = l.cells.filter((c) => c.like === c.index);
      assert.ok(own.length <= (quarter ? 22 : 16), `${own.length} of ${l.cells.length}`);
    }
  });

  it("finds the room somebody is in", () => {
    const l = layout(shipPlan(ShipModel.Heron));
    const at = (x: number, y: number, z: number): V3 => toRoom({ x, y, z });
    const kind = (p: V3) => l.cells[cellAt(l, p)!].kind;
    assert.equal(kind(at(-1, 60.45, 0)), RoomKind.Airlock);
    assert.equal(kind(at(3, 33.05, 1)), RoomKind.Mess);
    assert.equal(kind(at(1.5, 21.15, 0)), RoomKind.Lobby);
    assert.equal(kind(at(-10, 21.15, 0)), RoomKind.Bridge);
    const way = cellAt(l, at(-6, 21.15, 0.4))!;
    assert.ok(within(l.cells[way], at(-6, 21.15, 0.4)));
    // In the door to the bridge, and in the shaft on the way out
    assert.notEqual(cellAt(l, at(-8.74, 21.15, 0)), undefined);
    assert.ok(l.cells[0].lift?.up);
  });
});

describe("somebody on a ladder", () => {
  it("holds on to rungs that stay where they are, and never lets go with both hands", () => {
    const rung = 0.3;
    // Heights of both hands on board while the body goes up by 1.2 m
    const steps = Array.from({ length: 241 }, (_, i) => i * 0.005).map((y) => {
      const { left, right } = climb(y, rung, 0.33, 1);
      return [left!, right!].map((h) => y + h.at[1] + 0.05);
    });
    for (const [i, now] of steps.slice(1).entries()) {
      const holds = now.filter((h, k) => Math.abs(h - steps[i][k]) < 1e-9 && Math.abs(h / rung - Math.round(h / rung)) < 1e-6);
      assert.ok(holds.length >= 1, `${i}: ${now}`);
    }
    // Each hand has gone up as far as the body has.
    for (const k of [0, 1]) assert.ok(Math.abs(steps[240][k] - steps[0][k] - 1.2) < 1e-6);
  });

  it("has a lift of its own beside the ladder in the bigger ships", () => {
    for (const m of [ShipModel.Kestrel, ShipModel.Heron, ShipModel.Albatross]) {
      const l = layout(shipPlan(m));
      assert.equal(l.cab === undefined, m === ShipModel.Kestrel);
      if (!l.cab) continue;
      assert.ok(Math.hypot(l.cab.at[0] - l.lift!.at[0], l.cab.at[2] - l.lift!.at[2]) > l.lift!.radius + l.cab.radius);
      assert.equal(l.cells.filter((c) => c.cab?.length === 5).length, l.cab.stops.length);
    }
  });
});
