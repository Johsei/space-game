// German number formatting for the app (E-017): the core delivers numbers in SI units, the
// app picks a sensible unit and formats with a decimal comma. Unit conversions happen only
// here, at the edge (km, Mio. km, h, d, km/s, g).

const NBSP = " "; // between number and unit, so they never wrap apart

const formatters = new Map<string, Intl.NumberFormat>();

/** Number with a decimal comma and dots as thousands separators, `digits` decimals. */
export function num(x: number, digits = 0): string {
  const key = String(digits);
  let f = formatters.get(key);
  if (f === undefined) {
    f = new Intl.NumberFormat("de-DE", {
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    });
    formatters.set(key, f);
  }
  return f.format(x);
}

/** Distance in m: km below 1 Mio. km, then Mio. km (one decimal), from 1 Mrd. km Mrd. km. */
export function distance(m: number): string {
  const km = m / 1000;
  const abs = Math.abs(km);
  if (abs < 1e6) return `${num(km, abs < 10 ? 1 : 0)}${NBSP}km`;
  if (abs < 1e9) return `${num(km / 1e6, 1)}${NBSP}Mio.${NBSP}km`;
  return `${num(km / 1e9, 2)}${NBSP}Mrd.${NBSP}km`;
}

/** Duration in s: seconds, minutes, "h min" or "d h", rounded to the shown unit. */
export function duration(s: number): string {
  if (s < 59.5) return `${num(Math.round(s))}${NBSP}s`;
  const minutes = Math.round(s / 60);
  if (minutes < 60) return `${minutes}${NBSP}min`;
  if (minutes < 24 * 60) {
    const h = Math.floor(minutes / 60);
    const min = minutes % 60;
    return min === 0 ? `${h}${NBSP}h` : `${h}${NBSP}h ${min}${NBSP}min`;
  }
  const hours = Math.round(s / 3600);
  const d = Math.floor(hours / 24);
  const h = hours % 24;
  return h === 0 ? `${d}${NBSP}d` : `${d}${NBSP}d ${h}${NBSP}h`;
}

/** Speed or delta-v in m/s: m/s below 1 km/s, then km/s. */
export function speed(mPerS: number): string {
  const abs = Math.abs(mPerS);
  if (abs < 1000) return `${num(mPerS)}${NBSP}m/s`;
  const kms = mPerS / 1000;
  return `${num(kms, Math.abs(kms) < 100 ? 1 : 0)}${NBSP}km/s`;
}

/** Acceleration in m/s² as multiples of standard gravity (G0 = 9.80665 m/s²). */
export function gForce(mPerS2: number): string {
  const g = mPerS2 / 9.80665;
  // Below 1 g a second decimal where it matters (crew limits such as 0,15 g), never a
  // trailing zero: 0,5 g, 0,15 g, 0,05 g.
  if (Math.abs(g) < 1) {
    const two = num(g, 2);
    return `${two.endsWith("0") ? num(g, 1) : two}${NBSP}g`;
  }
  return `${num(g, 1)}${NBSP}g`;
}

/** Dimensionless ratio such as the mass ratio, two decimals. */
export function ratio(x: number): string {
  return num(x, 2);
}

/** Fraction 0..1 as percent with one decimal. */
export function percent(fraction: number): string {
  return `${num(fraction * 100, 1)}${NBSP}%`;
}

/** Date and time in the device's time zone, e.g. "Sa., 29.11.2026, 19:30". */
export function dateTime(d: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("de-DE", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(d);
}

/** Day for headings, e.g. "Montag, 21. Dezember". */
export function dayName(d: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("de-DE", { weekday: "long", day: "numeric", month: "long", timeZone })
    .format(d);
}

/** Time of day, e.g. "19:30". */
export function clock(d: Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone }).format(d);
}

/** Credits, whole numbers with thousands separators, e.g. "6.250 Cr". */
export function credits(x: number): string {
  return `${num(Math.round(x))}${NBSP}Cr`;
}

/** Mass in kg as tonnes: one decimal below 100 t, e.g. "3,2 t". */
export function mass(kg: number): string {
  const t = kg / 1000;
  return `${num(t, Math.abs(t) < 100 ? 1 : 0)}${NBSP}t`;
}

/** Short time for reports and countdowns: "19:30" today, else weekday and time ("Fr, 19:30"). */
export function shortTime(d: Date, now: Date, timeZone?: string): string {
  const day = (x: Date) =>
    new Intl.DateTimeFormat("de-DE", { year: "numeric", month: "2-digit", day: "2-digit", timeZone })
      .format(x);
  const time = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone })
    .format(d);
  if (day(d) === day(now)) return time;
  const weekday = new Intl.DateTimeFormat("de-DE", { weekday: "short", timeZone }).format(d);
  return `${weekday}, ${time}`;
}
