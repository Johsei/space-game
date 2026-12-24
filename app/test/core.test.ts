/// <reference types="node" />
// The app's gateway to the core (src/core), run against the real WASM module in Node.
// Compares numbers, not text (E-017). Expected values from independent formulas or published
// facts; run `npm run sync-core` first.

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { before, describe, it } from "node:test";

import {
  type ArrivalPlan,
  dateToEt,
  etToDate,
  G0,
  initCore,
  InfeasibleKind,
  mapBodies,
  plan,
  type PlanInput,
} from "../src/core";
import { CORE } from "./core-file";

function planOk(input: PlanInput): ArrivalPlan {
  const r = plan(input);
  if (!r.ok) assert.fail(`plan rejected: ${r.error}`);
  return r.plan;
}

const AU = 1.495978707e11;

before(async () => {
  await initCore(CORE);
});

it("the core has a new name whenever it changes", () => {
  // Browsers keep it: under one name for all versions a new app would meet an old core.
  const hash = createHash("sha256").update(readFileSync(CORE)).digest("hex");
  assert.ok(CORE.pathname.endsWith(`/sim_ffi.${hash.slice(0, 16)}.wasm`), CORE.pathname);
});

describe("time", () => {
  it("UTC instants to et and back", () => {
    // J2000.0 = 2000-01-01T11:58:55.816 UTC; TDB-TT is below 2 ms.
    assert.ok(Math.abs(dateToEt(new Date("2000-01-01T11:58:55.816Z"))) < 2e-3);
    const d = new Date("2026-11-29T18:30:00Z");
    assert.equal(etToDate(dateToEt(d)).getTime(), d.getTime());
    // 2027-02-20 minus 2027-02-19 is one day of 86 400 s (no leap second in between). TDB-TT
    // (amplitude 1.66 ms per year) changes by at most 2 pi * 1.66 ms / 365.25 = 29 us a day.
    const day = dateToEt(new Date("2027-02-20T00:00Z")) - dateToEt(new Date("2027-02-19T00:00Z"));
    assert.ok(Math.abs(day - 86_400) < 3e-5);
  });
});

describe("map", () => {
  it("positions and distances at the Mars close approach of 2027", () => {
    // 2027-02-20: Mars about 101.4 million km from Earth (published), Earth ~0.989 au from
    // the Sun (between perihelion 0.983 au in January and 1 au in April).
    const et = dateToEt(new Date("2027-02-20T00:00Z"));
    const bodies = mapBodies(["sun", "earth", "mars", "saturn"], et);
    const [sun, earth, mars, saturn] = bodies;
    assert.equal(sun.sunDistanceM, 0);
    assert.equal(earth.earthDistanceM, 0);
    assert.ok(Math.abs(mars.earthDistanceM / 1e9 - 101.4) < 1.5);
    assert.ok(Math.abs(earth.sunDistanceM / AU - 0.989) < 0.003);
    // Saturn between perihelion 9.0 au and aphelion 10.1 au.
    assert.ok(saturn.sunDistanceM / AU > 9.0 && saturn.sunDistanceM / AU < 10.1);
    // Map coordinates lie in the ecliptic: their length is (nearly) the distance to the Sun.
    for (const b of bodies) {
      assert.ok(Math.abs(Math.hypot(b.xM, b.yM) - b.sunDistanceM) <= 0.03 * b.sunDistanceM + 1);
    }
  });
});

describe("planner", () => {
  const depart = new Date("2027-02-19T19:30:00Z");
  const hours = (h: number) => new Date(depart.getTime() + h * 3600e3);
  const base = { origin: "earth", target: "mars", depart, exhaustVelocityMPerS: 2_000e3 } as const;

  it("Earth -> Mars in 72 h at 1 g burns at the limit and coasts", () => {
    const p = planOk({ ...base, arrive: hours(72), maxG: 1 });
    const best = p.recommended!;
    // t_b = (T - sqrt(T^2 - 4 d / a)) / 2, delta_v = 2 a t_b, coast = T - 2 t_b,
    // mass ratio = exp(delta_v / v_e)
    const T = p.durationS; // TDB, within a millisecond of 72 h
    assert.ok(Math.abs(T - 72 * 3600) < 1e-3);
    const a = G0;
    const tb = (T - Math.sqrt(T * T - (4 * p.distanceM) / a)) / 2;
    assert.ok(p.distanceM > 100e9 && p.distanceM < 103e9);
    assert.equal(best.accelerationMPerS2, a);
    assert.ok(Math.abs(best.burnTimeS / tb - 1) < 1e-9);
    assert.ok(Math.abs(best.deltaVMPerS / (2 * a * tb) - 1) < 1e-9);
    assert.ok(Math.abs(best.coastTimeS / (T - 2 * tb) - 1) < 1e-9);
    assert.ok(Math.abs(best.peakSpeedMPerS / (a * tb) - 1) < 1e-9);
    assert.ok(Math.abs(best.massRatio / Math.exp((2 * a * tb) / 2_000e3) - 1) < 1e-9);
    assert.equal(p.infeasible, undefined);
  });

  it("too early: the reason comes as numbers", () => {
    const p = planOk({ ...base, arrive: hours(20), maxG: 3 });
    assert.equal(p.recommended, undefined);
    assert.equal(p.infeasible!.kind, InfeasibleKind.ArrivalTooEarly);
    // a_min = 4 d / T^2. Concept 4.3: ~6 g for the 78 Mio. km of the table; in February 2027
    // Mars is ~101 Mio. km away, so 4 * 101e9 / 72 000^2 / G0 = 7.9 g.
    // T is the duration in TDB, a few microseconds off 20 h of UTC.
    const T = p.durationS;
    assert.ok(Math.abs(T - 20 * 3600) < 1e-3);
    const needed = (4 * p.distanceM) / (T * T);
    assert.ok(Math.abs(p.infeasible!.neededMPerS2! / needed - 1) < 1e-12, "needed");
    const neededG = needed / G0;
    assert.ok(neededG > 7.7 && neededG < 8.2, `needed ${neededG} g`);
    assert.equal(p.infeasible!.limitMPerS2, 3 * G0);
    // Fastest arrival at 3 g: T = 2 sqrt(d / a)
    const fastest = 2 * Math.sqrt(p.distanceM / (3 * G0));
    assert.ok(Math.abs(p.fastestDurationS / fastest - 1) < 1e-9, `fastest ${p.fastestDurationS}`);
  });

  it("rejected requests are error kinds", () => {
    assert.deepEqual(plan({ ...base, target: "earth", arrive: hours(72), maxG: 1 }), {
      ok: false,
      error: "same-body",
    });
    assert.deepEqual(plan({ ...base, arrive: depart, maxG: 1 }), {
      ok: false,
      error: "arrival-not-after-departure",
    });
    const late = new Date("2051-01-01T00:00Z");
    assert.deepEqual(
      plan({ ...base, depart: late, arrive: new Date(late.getTime() + 3600e3), maxG: 1 }),
      { ok: false, error: "out-of-range" },
    );
  });
});
