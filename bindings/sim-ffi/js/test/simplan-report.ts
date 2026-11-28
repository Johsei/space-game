// Renders a planArrival result as text, line for line like apps/simplan/src/main.rs.
// Test helper only: it formats numbers, it computes nothing (architecture rule 1). The edge
// conversions (km, h, d, g) are the same single operations as in sim::units.

import {
  type ArrivalPlan,
  type ArrivalRequest,
  Body,
  etToUtc,
  planArrival,
  type Profile,
  utcToEt,
} from "../generated/index";

const G0 = 9.80665; // sim::constants::G0
const SECONDS_PER_DAY = 86_400.0;

/**
 * Rust `{:.N}` for finite numbers: rounds the exact binary value half to even and keeps the
 * sign of -0. `toFixed` rounds an exact tie up instead (2.625 -> "2.63", Rust "2.62").
 * `toFixed(100)` gives the exact decimal expansion of the double (all of its digits for the
 * magnitudes printed here), which is then rounded by hand.
 */
function fixed(x: number, digits: number): string {
  const negative = x < 0 || Object.is(x, -0);
  const exact = Math.abs(x).toFixed(100);
  const point = exact.indexOf(".");
  const kept = exact.slice(0, point) + exact.slice(point + 1, point + 1 + digits);
  const rest = exact.slice(point + 1 + digits);
  const half = "5".padEnd(rest.length, "0");
  const lastDigitOdd = Number(kept[kept.length - 1]) % 2 === 1;
  const up = rest > half || (rest === half && lastDigitOdd);
  const n = BigInt(kept) + (up ? 1n : 0n);
  let s = n.toString().padStart(digits + 1, "0");
  if (digits > 0) s = `${s.slice(0, -digits)}.${s.slice(-digits)}`;
  return negative ? `-${s}` : s;
}

const right = (s: string, width: number) => s.padStart(width);
const left = (s: string, width: number) => s.padEnd(width);

function fmtDuration(s: number): string {
  return s >= SECONDS_PER_DAY
    ? `${fixed(s / SECONDS_PER_DAY, 2)} d`
    : `${fixed(s / 3600.0, 2)} h`;
}

function profileRow(label: string, p: Profile | undefined): string {
  if (p === undefined) {
    return `  ${left(label, 22)} nicht erreichbar`;
  }
  return (
    `  ${left(label, 22)} ${right(fixed(p.accelerationMPerS2 / G0, 2), 6)} g` +
    `  Brennen 2x ${left(fmtDuration(p.burnTimeS), 9)}` +
    ` Gleiten ${left(fmtDuration(p.coastTimeS), 9)}` +
    ` dv ${right(fixed(p.deltaVMPerS / 1000.0, 0), 7)} km/s` +
    `  MR ${fixed(p.massRatio, 2)}` +
    `  RM ${right(fixed(100.0 * p.propellantFraction, 1), 4)} %`
  );
}

const BODIES: Record<string, Body> = {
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

/** The simplan options this helper understands (only valid requests). */
export interface SimplanArgs {
  from: string;
  to: string;
  depart: string;
  arrive?: string;
  arriveInH?: number;
  maxG: number;
  veKms: number;
}

export function parseArgs(argv: string[]): SimplanArgs {
  const a: SimplanArgs = { from: "earth", to: "mars", depart: "", maxG: 1.0, veKms: 2000.0 };
  for (let i = 0; i < argv.length; i += 2) {
    const [key, value] = [argv[i], argv[i + 1]];
    switch (key) {
      case "--from": a.from = value; break;
      case "--to": a.to = value; break;
      case "--depart": a.depart = value; break;
      case "--arrive": a.arrive = value; break;
      case "--arrive-in-h": a.arriveInH = Number(value); break;
      case "--max-g": a.maxG = Number(value); break;
      case "--ve": a.veKms = Number(value); break;
      default: throw new Error(`unsupported option ${key}`);
    }
  }
  return a;
}

export function request(a: SimplanArgs): ArrivalRequest {
  const body = (name: string) => {
    const b = BODIES[name.toLowerCase()];
    if (b === undefined) throw new Error(`unknown body ${name}`);
    return b;
  };
  const departEt = utcToEt(a.depart);
  const arriveEt =
    a.arrive !== undefined ? utcToEt(a.arrive) : departEt + a.arriveInH! * 3600.0;
  return {
    origin: body(a.from),
    target: body(a.to),
    departEt,
    arriveEt,
    maxAccelerationMPerS2: a.maxG * G0,
    exhaustVelocityMPerS: a.veKms * 1000.0,
  };
}

/** simplan's stdout for these arguments, computed through the WASM core. */
export function report(argv: string[]): string {
  const a = parseArgs(argv);
  const r = request(a);
  const plan: ArrivalPlan = planArrival(r);
  const name = (b: Body) => Object.keys(BODIES).find((k) => BODIES[k] === b)!;
  const out: string[] = [];
  out.push(`Reise ${name(r.origin)} -> ${name(r.target)}`);
  out.push(`  Abflug   ${etToUtc(r.departEt)}`);
  out.push(`  Ankunft  ${etToUtc(r.arriveEt)}  (Dauer ${fmtDuration(plan.durationS)})`);
  out.push(
    `  Strecke zum zukünftigen Zielort: ${fixed(plan.distanceM / 1e9, 1)} Mio. km` +
      ` (heute ${fixed(plan.distanceNowM / 1e9, 1)} Mio. km)`,
  );
  out.push(`  Lichtlaufzeit heute: ${fixed(plan.lightTimeNowS / 60.0, 1)} min`);
  out.push(
    `  Bahngeschwindigkeits-Differenz (noch nicht im Profil): ` +
      `${fixed(plan.orbitalSpeedDifferenceMPerS / 1000.0, 1)} km/s`,
  );
  out.push("");

  const best = plan.recommended;
  if (best === undefined) {
    out.push(`Nicht machbar: ${plan.infeasible!.message}`);
    out.push(`Schnellste Ankunft bei ${fixed(a.maxG, 2)} g: ${fmtDuration(plan.fastestDurationS)}`);
    return out.join("\n") + "\n";
  }
  out.push(`Treibstoffärmstes Profil bis ${fixed(a.maxG, 2)} g (v_e = ${fixed(a.veKms, 0)} km/s):`);
  out.push(profileRow("empfohlen", best));
  out.push(
    `  Spitzengeschwindigkeit ${fixed(best.peakSpeedMPerS / 1000.0, 0)} km/s,` +
      ` g-Stunden ${fixed(best.gHours, 1)}`,
  );
  out.push("");
  out.push("Reisedreieck (gleiche Ankunft, andere Beschleunigung):");
  for (const row of plan.triangle) {
    const label = row.continuous
      ? "Dauerbeschleunigung"
      : `Brennen/Gleiten ${fixed(row.accelerationMPerS2 / G0, 1)} g`;
    out.push(profileRow(label, row.profile));
  }
  return out.join("\n") + "\n";
}
