// The stars, the Sun and the turning Earth stand to each other as on that day. Everything expected here
// comes from almanac formulas (Astronomical Almanac, low precision) and catalogue places, not from the core.
import assert from "node:assert/strict";
import fs from "node:fs";
import { before, test } from "node:test";

import * as THREE from "three";

import { initCore } from "../src/core";
import { skyForLight } from "../src/core/room";
import { starsFor } from "../src/probe3d/heavens";
import { CORE } from "./core-file";

before(async () => {
  await initCore(CORE);
});

const RAD = Math.PI / 180;
const TILT = 23.4393 * RAD;
const wrap = (deg: number) => ((deg % 360) + 540) % 360 - 180;

/** Direction in ecliptic axes of J2000 from right ascension and declination, degrees. */
const star = (ra: number, dec: number) => {
  const [x, y, z] = [Math.cos(dec * RAD) * Math.cos(ra * RAD), Math.cos(dec * RAD) * Math.sin(ra * RAD), Math.sin(dec * RAD)];
  return new THREE.Vector3(x, Math.cos(TILT) * y + Math.sin(TILT) * z, -Math.sin(TILT) * y + Math.cos(TILT) * z);
};
const degrees = (v: THREE.Vector3, w: THREE.Vector3) => v.angleTo(w) / RAD;

/** The catalogue of the picture: direction and magnitude. */
function catalogue() {
  const b = fs.readFileSync("public/stars-8m.bin");
  return Array.from({ length: b.length / 8 }, (_, i) => ({
    at: new THREE.Vector3(b.readInt16LE(8 * i), b.readInt16LE(8 * i + 2), b.readInt16LE(8 * i + 4)).normalize(),
    mag: b[8 * i + 6] / 25 - 2,
  }));
}

test("bright stars stand where every star map has them", () => {
  const all = catalogue();
  for (const [name, ra, dec, mag] of [
    ["Sirius", 101.287, -16.716, -1.46], ["Vega", 279.235, 38.784, 0.03], ["Betelgeuse", 88.793, 7.407, 0.5],
    ["Polaris", 37.95, 89.264, 1.98], ["Acrux", 186.65, -63.099, 0.8],
  ] as const) {
    const near = all.filter((s) => degrees(s.at, star(ra, dec)) < 0.03).sort((a, b) => a.mag - b.mag)[0];
    assert.ok(near && Math.abs(near.mag - mag) < 0.6, `${name}: ${near?.mag}`);
  }
});

test("Sun, stars and ground fit together on any day", () => {
  for (const day of ["2026-03-20T14:00:00Z", "2026-06-21T03:00:00Z", "2026-12-25T10:00:00Z"]) {
    const sky = skyForLight(Date.parse(day) / 1000, 30 * RAD)!;
    const turn = (q: { x: number; y: number; z: number; w: number }) => new THREE.Quaternion(q.x, q.y, q.z, q.w);
    const back = turn(sky.stars).invert();
    const d = (sky.unixS / 86400 + 2440587.5) - 2451545;
    // The Earth's axis points at Polaris, and longitude 0 at the sidereal time of Greenwich.
    const pole = new THREE.Vector3(0, 0, 1).applyQuaternion(turn(sky.ground)).applyQuaternion(back);
    assert.ok(degrees(pole, star(37.95, 89.264)) < 1, `${day}: pole`);
    const zero = new THREE.Vector3(1, 0, 0).applyQuaternion(turn(sky.ground)).applyQuaternion(back);
    const equator = new THREE.Vector3(zero.x, Math.cos(TILT) * zero.y - Math.sin(TILT) * zero.z, Math.sin(TILT) * zero.y + Math.cos(TILT) * zero.z);
    const gmst = 280.46062 + 360.98564737 * d;
    // The equinox has moved on by 0.34 degrees since 2000, and the map keeps the one of that year.
    assert.ok(Math.abs(wrap(Math.atan2(equator.y, equator.x) / RAD - gmst + 0.34)) < 0.1, `${day}: longitude 0`);
    const g = (357.528 + 0.9856003 * d) * RAD;
    const lon = 280.46 + 0.9856474 * d + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g) - (1.397 * d) / 36525;
    const sun = new THREE.Vector3(sky.sun.x, sky.sun.y, sky.sun.z).applyQuaternion(back);
    assert.ok(degrees(sun, new THREE.Vector3(Math.cos(lon * RAD), Math.sin(lon * RAD), 0)) < 0.05, `${day}: Sun`);
  }
});

test("a flight without a date has a sky that fits its light", () => {
  const pole = new THREE.Vector3(0.3, 0.8, -0.5).normalize();
  const sun = new THREE.Vector3(1, 0.1, 0.4).normalize();
  const q = starsFor(pole, sun);
  assert.ok(degrees(star(0, 90).applyQuaternion(q), pole) < 0.01);
  // The Sun of that light stands on the ecliptic, among the stars it can stand among.
  assert.ok(Math.abs(sun.clone().applyQuaternion(q.clone().invert()).z) < 0.02);
});
