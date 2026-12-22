// AP-06a acceptance: the core as WASM in Node gives the same numbers as native.
//
// 1. Determinism: the fingerprint of sim::determinism::scenario computed in WASM equals the
//    reference of core/src/determinism.rs, which `cargo test` checks natively.
// 2. Concept examples (docs/KONZEPT.md 4.3 and 4.4, same cases as tools/compare_simplan.sh):
//    native simplan's stdout equals the same report rendered from planArrival, byte by byte.
// 3. The slim API: utcToEt, etToUtc, bodyState, errors as exceptions.
// 4. AP-12: the Earth–Moon region and the game (setup + commands -> state), errors as
//    exceptions with the index of the rejected entry.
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
  GameCommand,
  GameError,
  flyArrival,
  GameSession,
  InfeasibleKind,
  moonState,
  OfferKind,
  Phase,
  Place,
  placeState,
  planArrival,
  Reaction,
  referenceFingerprint,
  rulesVersion,
  saturnRings,
  SceneBody,
  sceneBodies,
  sceneFromRegion,
  sceneOrbit,
  Traffic,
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

describe("under gravity (AP-04)", () => {
  it("Earth -> Mars in 72 h at 1 g: about the delta-v of the straight-line plan", () => {
    const r = request(parseArgs(`${MARS_NEAR} --arrive-in-h 72 --max-g 1`.split(" ")));
    const flat = planArrival(r).recommended!;
    const f = flyArrival(r)!;
    assert.ok(Math.abs(f.deltaVMPerS / flat.deltaVMPerS - 1) < 0.1);
    const total = f.firstBurnS + f.coastS + f.brakingBurnS;
    assert.ok(Math.abs(total - 72 * 3600) < 1e-3);
    assert.equal(flyArrival({ ...r, arriveEt: r.departEt + 24 * 3600 }), undefined);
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

describe("game (AP-12)", () => {
  // Computed lazily: suite bodies run before the WASM module is initialised.
  let start = 0;
  let setup = { seed: 42, shipName: "Kestrel", startEt: 0, home: Place.Hochwacht, credits: undefined as number | undefined };
  before(() => {
    start = utcToEt("2027-02-19T19:30Z");
    setup = { ...setup, startEt: start };
  });

  it("places and the Moon are in the region frame", () => {
    const m = moonState(start);
    const r = Math.hypot(m.xM, m.yM, m.zM);
    assert.ok(r > 356e6 && r < 407e6, `Moon at ${r} m`);
    const h = placeState(Place.Hochwacht, start);
    assert.ok(Math.abs(Math.hypot(h.xM, h.yM, h.zM) - 6_778_137) < 1e-3);
  });

  it("starts with given credits, default orders and the reference rules", () => {
    const v = GameSession.open({ ...setup, credits: 1234 }, []).view(start);
    assert.equal(v.credits, 1234);
    assert.equal(v.orders.systems, Reaction.Ask);
    assert.equal(v.orders.reserveKg, 20_000);
    assert.equal(rulesVersion(), 3);
  });

  it("other ships are seen where they were one light time ago", () => {
    const t = Traffic.around(42, start);
    assert.ok(t.covers(start) && !t.covers(start + 86_400));
    const here = GameSession.open(setup, []).view(start).position;
    const seen = t.seenFrom({ xM: here.xM, yM: here.yM, zM: here.zM }, start);
    assert.ok(seen.length >= 8);
    for (const c of seen) assert.ok(Math.abs(c.distanceM / 299_792_458 - c.ageS) < 0.01);
  });

  it("a voyage runs without input and arrives", () => {
    const session = GameSession.open(setup, []);
    const docked = session.view(start);
    assert.equal(docked.dockedAt, Place.Hochwacht);
    assert.ok(docked.board.length >= 2 && docked.board.length <= 3);
    const job = docked.board[0];
    const at = start + 60;
    const accept = { atEt: at, command: new GameCommand.Accept({ contract: job.id }) };
    const accepted = session.withCommand(accept);
    const offers = accepted.offers(at, job.destination);
    assert.deepEqual(offers.map((o) => o.kind), [OfferKind.Fast, OfferKind.Economical, OfferKind.Gentle]);
    const gentle = offers[2];
    assert.equal(gentle.infeasible, undefined);
    assert.equal(gentle.meetsDeadline, true);
    const depart = {
      atEt: at,
      command: new GameCommand.Depart({ destination: job.destination, offer: OfferKind.Gentle }),
    };
    const flying = accepted.withCommand(depart);
    const underway = flying.view(at + 1);
    assert.equal(underway.phase, Phase.Holding);
    assert.equal(flying.view(underway.voyage!.ignitionEt + 60).phase, Phase.Burn);
    // The route starts at Hochwacht (6,778 km from the Earth's centre).
    const route = flying.route(50);
    assert.equal(route.length, 51);
    assert.ok(Math.abs(Math.hypot(route[0].xM, route[0].yM, route[0].zM) - 6_778_137) < 2);
    assert.equal(accepted.route(50).length, 0);
    const arrive = underway.voyage!.arriveEt;
    assert.equal(arrive, gentle.voyage!.arriveEt);
    const later = flying.view(arrive + 1);
    assert.equal(later.dockedAt, job.destination);
    assert.ok(later.history.some((h) => h.pay === job.pay));
    // Same log, same state.
    assert.deepEqual(GameSession.open(setup, [accept, depart]).view(arrive + 1), later);
  });

  it("a rejected entry throws with its index", () => {
    const bad = { atEt: start + 10, command: new GameCommand.Accept({ contract: 999 }) };
    assert.throws(
      () => GameSession.open(setup, [bad]),
      (e: unknown) => GameError.Rejected.instanceOf(e) && e.inner.index === 0,
    );
  });
});

describe("scene (AP-13)", () => {
  it("bodies: Earth about 1 AU from the Sun, Moon about 384,000 km from the Earth", () => {
    const et = utcToEt("2027-02-20T00:00:00Z");
    const bodies = sceneBodies(et);
    assert.equal(bodies.length, 17);
    const at = (b: SceneBody) => bodies.find((x) => x.body === b)!.position;
    const e = at(SceneBody.Earth);
    const m = at(SceneBody.Moon);
    const au = 149_597_870_700;
    assert.ok(Math.abs(Math.hypot(e.xM, e.yM, e.zM) / au - 0.989) < 0.01);
    const d = Math.hypot(m.xM - e.xM, m.yM - e.yM, m.zM - e.zM);
    assert.ok(d > 3.56e8 && d < 4.07e8);
    const sun = bodies.find((x) => x.body === SceneBody.Sun)!;
    assert.equal(sun.equatorialRadiusM, 695_700_000);
  });

  it("orbit lines are closed; places move into the scene", () => {
    const et = utcToEt("2027-02-20T00:00:00Z");
    const line = sceneOrbit(SceneBody.Mars, et, 180);
    assert.equal(line.length, 181);
    assert.deepEqual(line[0], line[180]);
    const local = placeState(Place.Hochwacht, et);
    const p = sceneFromRegion({ xM: local.xM, yM: local.yM, zM: local.zM }, et);
    const e = sceneBodies(et).find((x) => x.body === SceneBody.Earth)!.position;
    assert.ok(Math.abs(Math.hypot(p.xM - e.xM, p.yM - e.yM, p.zM - e.zM) - 6_778_137) < 1);
    assert.ok(saturnRings().outerM > saturnRings().innerM);
  });
});
