// The app's only gateway to the simulation core (WASM package from bindings/sim-ffi).
//
// Architecture rule 1: nothing here computes physics. These functions translate the app's
// types (Date, body keys) to the core's interface and back, nothing else.

import { CORE_FILE } from "./generated/file";
import {
  type ArrivalPlan,
  Body,
  bodyDistance,
  bodyStateEcliptic,
  CoreError,
  etToUtc,
  type FlownArrival,
  flyArrival,
  planArrival,
  uniffiInitAsync,
  utcToEt,
} from "./generated/index";

export { type ArrivalPlan, type Infeasibility, type Profile, InfeasibleKind } from "./generated/index";

/** Standard gravity in m/s² (sim::constants::G0), only to convert the g slider at the edge. */
export const G0 = 9.80665;

export type BodyKey =
  | "sun" | "mercury" | "venus" | "earth" | "mars" | "jupiter" | "saturn" | "uranus" | "neptune";

const BODIES: Record<BodyKey, Body> = {
  sun: Body.Sun,
  mercury: Body.Mercury,
  venus: Body.Venus,
  earth: Body.Earth,
  mars: Body.Mars,
  jupiter: Body.Jupiter,
  saturn: Body.Saturn,
  uranus: Body.Uranus,
  neptune: Body.Neptune,
};

/**
 * Open the WASM module once. `source` is where the module lives: in the app the URL of
 * public/sim_ffi.<hash>.wasm, in Node tests a file URL.
 */
export function initCore(source: string | URL = CORE_FILE): Promise<void> {
  return uniffiInitAsync(source);
}

/** UTC instant to et (TDB seconds since J2000), via the core's time scales. */
export function dateToEt(date: Date): number {
  return utcToEt(date.toISOString());
}

/** et to a UTC instant, via the core's time scales. */
export function etToDate(et: number): Date {
  return new Date(etToUtc(et));
}

export interface MapBody {
  key: BodyKey;
  /** Heliocentric position in the ecliptic of J2000, in m. */
  xM: number;
  yM: number;
  /** Distance to the Sun in m. */
  sunDistanceM: number;
  /** Distance to the Earth (Earth-Moon barycentre) in m. */
  earthDistanceM: number;
}

/** Positions for the map at one instant. */
export function mapBodies(keys: readonly BodyKey[], et: number): MapBody[] {
  return keys.map((key) => {
    const b = BODIES[key];
    const s = bodyStateEcliptic(b, et);
    return {
      key,
      xM: s.xM,
      yM: s.yM,
      sunDistanceM: bodyDistance(Body.Sun, b, et),
      earthDistanceM: bodyDistance(Body.Earth, b, et),
    };
  });
}

export interface PlanInput {
  origin: BodyKey;
  target: BodyKey;
  depart: Date;
  arrive: Date;
  maxG: number;
  /** Exhaust velocity in m/s. */
  exhaustVelocityMPerS: number;
}

export type PlanResult =
  | { ok: true; plan: ArrivalPlan; /** The same trip under gravity, if possible. */ flown?: FlownArrival }
  | { ok: false; error: "same-body" | "arrival-not-after-departure" | "out-of-range" };

/** Plan a trip. Requests the core rejects come back as an error kind, never as an exception. */
export function plan(input: PlanInput): PlanResult {
  try {
    const request = {
      origin: BODIES[input.origin],
      target: BODIES[input.target],
      departEt: dateToEt(input.depart),
      arriveEt: dateToEt(input.arrive),
      maxAccelerationMPerS2: input.maxG * G0,
      exhaustVelocityMPerS: input.exhaustVelocityMPerS,
    };
    return { ok: true, plan: planArrival(request), flown: flyArrival(request) };
  } catch (e) {
    if (CoreError.SameBody.instanceOf(e)) return { ok: false, error: "same-body" };
    if (CoreError.ArrivalNotAfterDeparture.instanceOf(e)) {
      return { ok: false, error: "arrival-not-after-departure" };
    }
    if (CoreError.Ephemeris.instanceOf(e)) return { ok: false, error: "out-of-range" };
    throw e;
  }
}
