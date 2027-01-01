// The directory of the map (AP-87): what is there stands on its shelf once, and a tap leads somewhere.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { before, it } from "node:test";

import { initCore } from "../src/core";
import { SortieBody, SortieStart, SortieStation } from "../src/core/sortie";
import { FlightChart } from "../src/flight/chart";
import { contactOf } from "../src/flight/contacts";
import { atHome, type Entry, type Group, onFlight } from "../src/flight/directory";
import { MINIS, SHEET } from "../src/flight/minis";
import { SortieSession } from "../src/flight/sortie";
import { CORE } from "./core-file";

before(() => initCore(CORE));

const all = (groups: readonly Group[]): Entry[] => {
  const deep = (e: Entry): Entry[] => [e, ...(e.inner ?? []).flatMap(deep)];
  return groups.flatMap((g) => g.entries.flatMap(deep));
};
const shelf = (groups: readonly Group[], id: string) => groups.find((g) => g.id === id)!.entries;
const chartOf = (s: SortieSession) => {
  s.advance(1 / 60);
  return new FlightChart(s, "day");
};

it("in flight: stations, traffic by distance, bodies with their moons", () => {
  const s = new SortieSession(1, SortieStart.Docked);
  const groups = onFlight(chartOf(s));
  assert.deepEqual(groups.map((g) => g.id), ["stations", "ships", "bodies"], "no shelf for foes while there are none");
  const list = all(groups);
  assert.equal(new Set(list.map((e) => e.id)).size, list.length, "each once");
  for (const e of list) assert.ok(MINIS.includes(e.mini) && e.far && e.name && e.kind, e.id);
  const ships = shelf(groups, "ships");
  assert.equal(ships.length, s.now.traffic.length);
  ships.forEach((e, i) => assert.ok(contactOf(s, e.go) && (i === 0 || e.passing!.distanceM >= ships[i - 1].passing!.distanceM), e.name));
  const jupiter = shelf(groups, "bodies").find((e) => e.id === "jupiter")!;
  assert.deepEqual(jupiter.inner!.map((e) => e.name), ["Io", "Europa", "Ganymed", "Kallisto"]);
  // 142,984 km at the equator, NASA fact sheet; the core uses the mean of 139,822 km.
  assert.match(jupiter.facts.find(([n]) => n === "Durchmesser")![1], /^1(39|42)\.\d{3}\skm$/);
});

it("what flies round the other body leads there", () => {
  const list = all(onFlight(chartOf(new SortieSession(1, SortieStart.Docked))));
  assert.equal(list.find((e) => e.id === "tidewater")!.go, "moon");
  const s = new SortieSession(1, SortieStart.Docked);
  s.travel(SortieStation.Tidewater);
  s.advance(1 / 60);
  assert.equal(s.now.body, SortieBody.Moon);
  const there = shelf(onFlight(chartOf(s)), "stations");
  assert.deepEqual(there.map((e) => e.go), ["tidewater", "earth", "earth", "earth"]);
});

it("at home the ship of somebody else is there too, and the sheet of pictures", () => {
  const model = new SortieSession(1, SortieStart.Docked).now.model;
  const groups = atHome(0, { x: 7e6, y: 0, z: 0 }, [{ go: "craft:Finch", name: "Finch", model, kind: "allein unterwegs", body: SortieBody.Earth }]);
  assert.equal(shelf(groups, "ships")[0].go, "craft:Finch");
  const stations = shelf(groups, "stations");
  assert.deepEqual(stations.map((e) => e.orbit), ["Orbit: Erde", "Orbit: Erde", "Orbit: Erde", "Orbit: Mond der Erde"]);
  // A circle 400 km up: 2π·√(6778.137³/398600.44) = 5554 s; 3000 km above the Moon: 2π·√(4737.4³/4902.8) = 29,260 s.
  assert.match(stations[0].facts.find(([n]) => n === "Umlauf")![1], /1\sh\s33\smin/);
  assert.match(stations[3].facts.find(([n]) => n === "Umlauf")![1], /8\sh\s8\smin/);
  assert.ok(existsSync(new URL(`../public${SHEET.file}`, import.meta.url)));
  assert.ok(MINIS.length <= SHEET.across * SHEET.down);
});
