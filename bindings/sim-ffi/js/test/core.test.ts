// AP-06a acceptance: the core as WASM in Node gives the same numbers as native.
//
// 1. Determinism: the fingerprint of sim::determinism::scenario computed in WASM equals the
//    reference of core/src/determinism.rs, which `cargo test` checks natively.
// 2. Concept examples (docs/KONZEPT.md 4.3 and 4.4, same cases as tools/compare_simplan.sh):
//    native simplan's stdout equals the same report rendered from planArrival, byte by byte.
// 3. The slim API: utcToEt, etToUtc, bodyState, errors as exceptions.
//
// Run: npm run build (WASM + bindings) and cargo build --release -p simplan, then npm test.
// SIMPLAN may point to another simplan binary.

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import {
  Body,
  bodyDistance,
  bodyState,
  bodyStateEcliptic,
  CoreError,
  determinismFingerprint,
  etToUtc,
  InfeasibleKind,
  moonState,
  Place,
  placeState,
  planVoyage,
  shipAt,
  VoyagePhase,
  type VoyageRequest,
  planArrival,
  referenceFingerprint,
  uniffiInitAsync,
  utcToEt,
} from "../generated/index";
import { report, request, parseArgs } from "./simplan-report";

const repo = (path: string) => fileURLToPath(new URL(`../../../../${path}`, import.meta.url));
const SIMPLAN = process.env.SIMPLAN ?? repo("target/release/simplan");

before(async () => {
  await uniffiInitAsync(new URL("../generated/sim_ffi.wasm", import.meta.url));
});

describe("determinism", () => {
  it("WASM computes the native reference fingerprint", () => {
    // The reference as written in the core's source, independent of the compiled module.
    const source = readFileSync(repo("core/src/determinism.rs"), "utf8");
    const literal = source.match(/REFERENCE_FINGERPRINT: u64 = ([0-9_]+);/)![1];
    const expected = literal.replaceAll("_", "");
    assert.equal(referenceFingerprint(), expected);
    assert.equal(determinismFingerprint(), expected);
  });
});

const MARS_NEAR = "--from earth --to mars --depart 2027-02-19T19:30Z"; // opposition 2027
const MARS_FAR = "--from earth --to mars --depart 2028-05-12T00:00Z";
const JUPITER = "--from earth --to jupiter --depart 2027-02-11T00:00Z";
const SATURN = "--from earth --to saturn --depart 2029-11-14T00:00Z";

const CASES = [
  // Concept 4.4: Earth -> Mars (near), arrival in 3 days, travel triangle
  `${MARS_NEAR} --arrive-in-h 72 --max-g 1`,
  `${MARS_NEAR} --arrive-in-h 72 --max-g 3`,
  `${MARS_NEAR} --arrive-in-h 72 --max-g 0.3`,
  `${MARS_NEAR} --arrive-in-h 72 --max-g 1 --ve 2500`,
  // Concept 4.3: Mars in 20 h needs about 6 g
  `${MARS_NEAR} --arrive-in-h 20 --max-g 3`,
  `${MARS_NEAR} --arrive-in-h 20 --max-g 7`,
  // Concept 4.3: Mars (far), Jupiter (near), Saturn (near) at 1 g and 3 g
  `${MARS_FAR} --arrive-in-h 110 --max-g 1`,
  `${MARS_FAR} --arrive-in-h 63 --max-g 3`,
  `${JUPITER} --arrive-in-h 142 --max-g 1`,
  `${JUPITER} --arrive-in-h 82 --max-g 3`,
  `${SATURN} --arrive-in-h 195 --max-g 1`,
  `${SATURN} --arrive 2029-11-18T22:00Z --max-g 3`,
  // README examples and other paths
  "--from earth --to venus --depart 2026-10-01T00:00Z --arrive 2026-10-20T19:30Z --max-g 2",
  "--from mars --to earth --depart 2029-03-30T00:00Z --arrive-in-h 60 --max-g 1",
  "--from Earth --to MARS --depart 2027-02-19T19:30:12.5Z --arrive-in-h 72",
  "--from earth --to venus --depart 2016-12-31T23:59:59Z --arrive-in-h 48 --max-g 2",
];

describe("same numbers as simplan", () => {
  for (const args of CASES) {
    it(`simplan ${args}`, () => {
      const argv = args.split(" ");
      const native = execFileSync(SIMPLAN, argv, { encoding: "utf8" });
      assert.equal(report(argv), native);
    });
  }

  it("concept 4.4: Earth -> Mars in 72 h at 1 g", () => {
    // Plain numbers for a reader: about 101 Mio. km, 1 g burns, the rest coasting.
    const plan = planArrival(request(parseArgs(`${MARS_NEAR} --arrive-in-h 72 --max-g 1`.split(" "))));
    assert.ok(plan.distanceM > 100e9 && plan.distanceM < 103e9);
    assert.equal(plan.infeasible, undefined);
    assert.equal(plan.recommended!.accelerationMPerS2, 9.80665);
    assert.ok(plan.recommended!.coastTimeS > 0);
  });
});

describe("slim API", () => {
  it("utcToEt and etToUtc", () => {
    // J2000.0 = 2000-01-01T12:00:00 TT = 11:58:55.816 UTC; TDB-TT is below 2 ms.
    assert.ok(Math.abs(utcToEt("2000-01-01T11:58:55.816Z")) < 2e-3);
    assert.equal(etToUtc(utcToEt("2027-02-19T19:30:00Z")), "2027-02-19T19:30:00Z");
    assert.throws(() => utcToEt("gestern"), (e) => CoreError.InvalidTime.instanceOf(e));
  });

  it("bodyState: Earth about 1 au from the Sun at about 30 km/s", () => {
    const s = bodyState(Body.Earth, utcToEt("2027-02-19T19:30Z"));
    const r = Math.hypot(s.xM, s.yM, s.zM);
    const v = Math.hypot(s.vxMPerS, s.vyMPerS, s.vzMPerS);
    assert.ok(r > 0.98 * 1.495978707e11 && r < 1.02 * 1.495978707e11);
    assert.ok(v > 29e3 && v < 31e3);
  });

  it("bodyDistance and bodyStateEcliptic", () => {
    // Mars close approach of 2027: 2027-02-20, about 101.4 million km.
    const et = utcToEt("2027-02-20T00:00Z");
    const d = bodyDistance(Body.Earth, Body.Mars, et);
    assert.ok(Math.abs(d / 1e9 - 101.4) < 1.5);
    assert.equal(bodyDistance(Body.Mars, Body.Earth, et), d);
    // Same distance from the Sun in both frames; the Earth stays in the ecliptic plane.
    const eq = bodyState(Body.Earth, et);
    const ecl = bodyStateEcliptic(Body.Earth, et);
    assert.ok(Math.abs(Math.hypot(eq.xM, eq.yM, eq.zM) - Math.hypot(ecl.xM, ecl.yM, ecl.zM)) < 1e-3);
    assert.ok(Math.abs(ecl.zM) < 1e-4 * 1.495978707e11);
    assert.throws(() => bodyDistance(Body.Earth, Body.Mars, utcToEt("2051-06-01T00:00Z")),
      (e) => CoreError.Ephemeris.instanceOf(e));
  });

  it("errors are exceptions, an early arrival is not", () => {
    const et = utcToEt("2027-02-19T19:30Z");
    assert.throws(() => bodyState(Body.Mars, utcToEt("2051-06-01T00:00Z")),
      (e) => CoreError.Ephemeris.instanceOf(e));
    const base = {
      origin: Body.Earth, target: Body.Mars, departEt: et, arriveEt: et + 72 * 3600,
      maxAccelerationMPerS2: 9.80665, exhaustVelocityMPerS: undefined,
    };
    assert.throws(() => planArrival({ ...base, target: Body.Earth }),
      (e) => CoreError.SameBody.instanceOf(e));
    assert.throws(() => planArrival({ ...base, arriveEt: et }),
      (e) => CoreError.ArrivalNotAfterDeparture.instanceOf(e));
    const early = planArrival({ ...base, arriveEt: et + 3600 });
    assert.equal(early.recommended, undefined);
    assert.equal(early.infeasible!.kind, InfeasibleKind.ArrivalTooEarly);
    assert.equal(early.infeasible!.limitMPerS2, 9.80665);
    // a_min = 4 d / T^2 with T = 3600 s, d = plan distance
    const needed = (4 * early.distanceM) / (3600 * 3600);
    assert.ok(Math.abs(early.infeasible!.neededMPerS2! / needed - 1) < 1e-12);
    assert.match(early.infeasible!.message, /^arrival too early/);
  });
});

describe("start region Earth–Moon (AP-12a)", () => {
  // Filled in `before`: the module is opened by the top-level `before` hook first.
  let depart = 0;
  const a = 0.1 * 9.80665;
  let request: VoyageRequest;
  before(() => {
    depart = utcToEt("2026-12-01T18:00Z");
    request = {
      from: Place.Hochwacht, to: Place.Selene, departEt: depart, arriveEt: undefined,
      accelerationMPerS2: a, exhaustVelocityMPerS: 2_000e3,
    };
  });
  const norm = (x: number, y: number, z: number) => Math.hypot(x, y, z);

  it("Moon and places in the frame Revier Erde", () => {
    const m = moonState(depart);
    const r = norm(m.xM, m.yM, m.zM);
    assert.ok(r > 356e6 && r < 407e6);
    // Hochwacht 400 km above the equatorial radius 6378.137 km.
    const h = placeState(Place.Hochwacht, depart);
    assert.ok(Math.abs(norm(h.xM, h.yM, h.zM) - 6_778_137) < 1e-6);
    // Ankerring geostationary: 42 164.17 km, in the equatorial plane.
    const g = placeState(Place.Ankerring, depart);
    assert.ok(Math.abs(norm(g.xM, g.yM, g.zM) / 1e3 - 42_164.17) < 0.01);
    assert.equal(g.zM, 0);
  });

  it("Hochwacht -> Selene at 0.1 g: duration is the brachistochrone", () => {
    const out = planVoyage(request);
    const plan = out.plan!;
    assert.equal(out.infeasible, undefined);
    // T = 2 sqrt(d / a), d from the place states at departure and arrival.
    const s = placeState(Place.Hochwacht, depart);
    const e = placeState(Place.Selene, plan.arriveEt);
    const d = norm(e.xM - s.xM, e.yM - s.yM, e.zM - s.zM);
    const T = plan.arriveEt - plan.departEt;
    assert.ok(Math.abs(T / (2 * Math.sqrt(d / a)) - 1) < 1e-11);
    assert.ok(T / 3600 > 10.46 && T / 3600 < 11.44);
  });

  it("ship phases over the voyage", () => {
    const plan = planVoyage({ ...request, to: Place.Waage, arriveEt: depart + 30 * 3600 }).plan!;
    const r = { ...request, to: Place.Waage, arriveEt: depart + 30 * 3600 };
    assert.equal(shipAt(r, depart - 1).phase, VoyagePhase.Docked);
    assert.equal(shipAt(r, depart + 60).phase, VoyagePhase.Accelerating);
    assert.equal(shipAt(r, plan.burnEndEt + 60).phase, VoyagePhase.Coasting);
    assert.equal(shipAt(r, plan.flipStartEt + 60).phase, VoyagePhase.Flip);
    assert.equal(shipAt(r, plan.brakingStartEt + 60).phase, VoyagePhase.Braking);
    const end = shipAt(r, plan.arriveEt);
    assert.equal(end.phase, VoyagePhase.Arrived);
    assert.equal(end.phaseEndEt, undefined);
    // Too early: the reason as numbers, ship_at refuses.
    const early = planVoyage({ ...request, arriveEt: depart + 3600 });
    assert.equal(early.plan, undefined);
    assert.equal(early.infeasible!.kind, InfeasibleKind.ArrivalTooEarly);
    assert.throws(() => shipAt({ ...request, arriveEt: depart + 3600 }, depart),
      (e) => CoreError.VoyageInfeasible.instanceOf(e));
    assert.throws(() => planVoyage({ ...request, to: Place.Hochwacht }),
      (e) => CoreError.SamePlace.instanceOf(e));
  });
});
