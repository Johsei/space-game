/// <reference types="node" />
// Formatting (E-017): German decimal comma, sensible units. Expected texts derived by hand.

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { dateTime, distance, duration, gForce, num, percent, ratio, speed } from "../src/format";

const sp = (s: string) => s.replaceAll(" ", " ");

describe("format", () => {
  it("numbers: comma and thousands dots", () => {
    assert.equal(num(1234567.891, 2), "1.234.567,89");
    assert.equal(num(0.5, 1), "0,5");
    assert.equal(num(-3.25, 1), "-3,3"); // Intl rounds half away from zero
  });

  it("distances pick km, Mio. km, Mrd. km", () => {
    assert.equal(sp(distance(384_400e3)), "384.400 km"); // Earth-Moon
    assert.equal(sp(distance(5_500)), "5,5 km");
    assert.equal(sp(distance(101.4e9)), "101,4 Mio. km"); // Mars 2027
    assert.equal(sp(distance(361e9)), "361,0 Mio. km");
    assert.equal(sp(distance(1.22e12)), "1,22 Mrd. km"); // Saturn
  });

  it("durations round to the shown unit", () => {
    assert.equal(sp(duration(45)), "45 s");
    assert.equal(sp(duration(59.6)), "1 min");
    assert.equal(sp(duration(20.1 * 60)), "20 min");
    assert.equal(sp(duration(3600)), "1 h");
    assert.equal(sp(duration(5 * 3600 + 12 * 60 + 10)), "5 h 12 min");
    assert.equal(sp(duration(2.625 * 86400)), "2 d 15 h"); // 63 h
    assert.equal(sp(duration(3 * 86400)), "3 d");
  });

  it("speeds, accelerations, ratios, percent", () => {
    assert.equal(sp(speed(850)), "850 m/s");
    assert.equal(sp(speed(54_100)), "54,1 km/s");
    assert.equal(sp(speed(1_896_000)), "1.896 km/s");
    assert.equal(sp(gForce(9.80665)), "1,0 g");
    assert.equal(sp(gForce(0.5 * 9.80665)), "0,5 g");
    assert.equal(sp(gForce(0.05 * 9.80665)), "0,05 g");
    assert.equal(ratio(1.6062), "1,61");
    assert.equal(sp(percent(0.3774)), "37,7 %");
  });

  it("date and time in German", () => {
    const d = new Date("2026-11-29T18:30:00Z"); // 19:30 in Berlin (CET)
    assert.equal(dateTime(d, "Europe/Berlin"), "So., 29.11.2026, 19:30");
  });
});
