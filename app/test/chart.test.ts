// The map over a flight (AP-37): measures, and whether everything on it lies where the core says.
import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { etToDate, initCore } from "../src/core";
import { Danger } from "../src/core/combat";
import { type NearSnapshot, sceneAt, type Vec } from "../src/core/scene";
import { SortieAttack, SortieStart, SortieStation } from "../src/core/sortie";
import { FlightChart, SUN_HEIGHT } from "../src/flight/chart";
import { contactOf, stationOf } from "../src/flight/contacts";
import { SortieSession } from "../src/flight/sortie";
import { bearing, mapLength } from "../src/flight/words";
import { arrowTime, ringsFor, round125 } from "../src/scene3d/scale";
import { CORE } from "./core-file";

before(() => initCore(CORE));

const DEG = 180 / Math.PI;
const NOON = Date.UTC(2026, 11, 24, 12) / 1000;
const dot = (a: Vec, b: Vec) => a.x * b.x + a.y * b.y + a.z * b.z;
const len = (a: Vec) => Math.sqrt(dot(a, a));
const minus = (a: Vec, b: Vec): Vec => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const cross = (a: Vec, b: Vec): Vec => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });
const angle = (a: Vec, b: Vec) => Math.acos(dot(a, b) / len(a) / len(b)) * DEG;
const close = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) < by, `${what}: ${a}, not ${b}`);
/** Lengths of everything from the own ship. */
const from = (n: NearSnapshot, at: Vec) => len(minus(at, n.own!.position));

describe("measures of the map", () => {
  it("rings stand at 1, 2 and 5, and one step fades into the next", () => {
    assert.deepEqual([0.3, 1, 1.99, 2, 4.9, 5, 9.9, 10, 7_300].map(round125).map((x) => Number(x.toPrecision(6))), [0.2, 1, 1, 2, 2, 5, 5, 10, 5_000]);
    // From a ship's hull out to Neptune
    for (let d = 50; d < 1e13; d *= 1.17) {
      const rings = ringsFor(d);
      assert.ok(rings.length > 0 && rings.length < 3);
      close(rings.reduce((s, r) => s + r.strength, 0), 1, 0.03, "together as strong as one");
      // Four rings of the stronger step: within the picture, and not all in its middle.
      const [main] = rings.sort((a, b) => b.strength - a.strength);
      assert.ok(4 * main.step > 0.15 * d && 4 * main.step < 0.8 * d, `${d}: ${main.step}`);
    }
  });

  it("arrows stand for seconds close by and never for more than five minutes", () => {
    assert.equal(arrowTime(1), 1);
    assert.equal(arrowTime(1_000), 20);
    assert.equal(arrowTime(1e6), 300);
  });

  it("says lengths as in the flight, and far out as between planets", () => {
    assert.equal(mapLength(500), "500 m");
    assert.match(mapLength(1.496e11), /^149,6\sMio\.\skm$/);
  });
});

describe("a flight on the map", () => {
  it("has the date at which the Sun shines as in the picture that was chosen", async () => {
    const { LIGHTS } = await import("../src/probe3d/stage");
    for (const light of ["day", "dawn", "night"] as const) {
      const { sun } = LIGHTS[light];
      close(SUN_HEIGHT[light], Math.asin(sun.y / sun.length()) * DEG, 0.1, light);
      const chart = new FlightChart(new SortieSession(1, SortieStart.Docked), light, NOON);
      const { et, near } = chart.now();
      const later = etToDate(et).getTime() / 1000 - NOON;
      assert.ok(later > -1 && later < 5_600, `within one turn: ${later} s`);
      // Where the Sun is says the scene, from the planets alone.
      const earth = sceneAt(et).bodies.find((b) => b.key === "earth")!.position;
      const toSun = { x: -earth.x, y: -earth.y, z: -earth.z };
      // On some days this orbit does not go as deep into the night as in the picture.
      const { position, velocity } = near.own!;
      const deepest = -90 + Math.abs(90 - angle(toSun, cross(position, velocity)));
      close(90 - angle(toSun, near.stations.highwatch!.position), Math.max(SUN_HEIGHT[light], deepest), 0.5, light);
    }
  });

  it("lies on the orbit of the stations, and nothing is moved but turned", () => {
    const s = new SortieSession(1, SortieStart.Docked);
    s.undock();
    for (let i = 0; i < 200; i++) s.advance(0.05);
    const { et, near } = new FlightChart(s, "day", NOON).now();
    const own = near.own!;
    close(len(own.position), s.place.earthRadiusM + s.now.heightM, 5, "from the centre of the Earth");
    // 400 km up everything takes 7.67 km/s, along the orbit.
    close(len(own.velocity), 7_670, 15, "speed");
    close(angle(own.position, own.velocity), 90, 0.2, "across");
    // The orbit is tilted against the equator like that of the ISS.
    const { pole } = sceneAt(et).bodies.find((b) => b.key === "earth")!;
    close(angle(cross(own.position, own.velocity), pole), 51.6, 0.5, "tilt");
    for (const [key, k] of [["carillon", SortieStation.Carillon], ["highwatch", SortieStation.Highwatch], ["longshore", SortieStation.Longshore]] as const) {
      close(from(near, near.stations[key]!.position), len(s.around.stations[k]), 0.01, key);
      assert.equal(stationOf(key), k);
    }
    assert.equal(near.blips.length, s.now.traffic.length);
    near.blips.forEach((b, i) => close(from(near, b.position), len(s.around.traffic[i]), 0.01, b.name));
    // Next to the station it hardly drifts, though it flies at eight kilometres a second.
    assert.ok(len(own.drift!) < 5);
  });

  it("the path goes through the ship", () => {
    const s = new SortieSession(1, SortieStart.Approach);
    const chart = new FlightChart(s, "day", NOON);
    const { own } = chart.now().near;
    const path = chart.orbit(64);
    assert.ok(len(minus(path.points[0], own!.position)) < 1);
    for (const p of path.points) close(dot(p, cross(own!.position, own!.velocity)) / len(p) / len(own!.position) / len(own!.velocity), 0, 1e-6, "in one plane");
  });

  it("shows who attacks, where to, and what the ship knows of them", () => {
    const s = new SortieSession(3, SortieStart.Raid);
    s.call(SortieAttack.Missiles);
    s.call(SortieAttack.Drones);
    for (let i = 0; i < 80; i++) s.advance(0.05);
    const chart = new FlightChart(s, "day", NOON);
    const { near } = chart.now();
    const foes = near.blips.filter((b) => b.foe);
    assert.equal(foes.length, s.view.missiles.length + s.view.drones.length);
    assert.ok(foes.length > 0);
    for (const b of foes) {
      const { passing } = contactOf(s, `craft:${b.id}`)!;
      close(passing.distanceM, from(near, b.position), 1, "distance");
      // The arrows tell the same story as the words.
      const line = minus(b.position, near.own!.position);
      const closing = -dot(minus(b.drift, near.own!.drift!), line) / len(line);
      close(passing.closingMPerS, closing, 0.5, "closing speed");
    }
    assert.equal(contactOf(s, "craft:drone-99999"), undefined, "gone");
    assert.ok(stationOf("carillon") !== undefined && stationOf("earth") === undefined);
    // Whoever attacks is in the picture.
    const far = Math.max(...foes.map((b) => from(near, b.position)));
    assert.ok(chart.reach >= Math.min(far, 20_000) * 2.9);
  });

  it("says in words how something moves", () => {
    const p = { distanceM: 900, closingMPerS: 12, nearestM: 140, timeS: 40, danger: Danger.Clear };
    assert.equal(bearing(p), "kommt näher mit 12,0 m/s, in 40 s auf 140 m");
    assert.equal(bearing({ ...p, closingMPerS: -3.4, timeS: undefined }), "entfernt sich mit 3,40 m/s");
    assert.equal(bearing({ ...p, closingMPerS: 0.01 }), "Abstand bleibt");
  });
});
