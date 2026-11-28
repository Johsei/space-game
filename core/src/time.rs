//! Time scales.
//!
//! The core uses one internal time: [`Et`], seconds since J2000.0 in TDB (Barycentric
//! Dynamical Time), the time scale of the JPL ephemerides. UTC only appears at the edges
//! (UI, CLI, server clock).
//!
//! ```text
//! TT  = TAI + 32.184 s
//! TAI = UTC + (leap seconds)
//! TDB = TT + ~1.66 ms * sin(g)   (periodic, Fairhead/Bretagnon leading terms)
//! ```

use crate::constants;
use crate::units::{Et, Seconds, UnixTime};

/// Calendar date and time of day in UTC.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct UtcDateTime {
    /// Year (proleptic Gregorian).
    pub year: i32,
    /// Month, 1..=12.
    pub month: u32,
    /// Day of month, 1..=31.
    pub day: u32,
    /// Hour, 0..=23.
    pub hour: u32,
    /// Minute, 0..=59.
    pub minute: u32,
    /// Second including fraction, 0 <= second < 61 (60.x during a leap second).
    pub second: f64,
}

impl UtcDateTime {
    /// Constructor.
    #[must_use]
    pub const fn new(year: i32, month: u32, day: u32, hour: u32, minute: u32, second: f64) -> Self {
        Self {
            year,
            month,
            day,
            hour,
            minute,
            second,
        }
    }

    /// Midnight UTC of the given date.
    #[must_use]
    pub const fn date(year: i32, month: u32, day: u32) -> Self {
        Self::new(year, month, day, 0, 0, 0.0)
    }
}

impl Default for UtcDateTime {
    fn default() -> Self {
        Self::date(2000, 1, 1)
    }
}

/// Days since 1970-01-01 for a proleptic Gregorian date (Howard Hinnant's algorithm).
const fn days_from_civil(y: i64, m: u32, d: u32) -> i64 {
    let y = if m <= 2 { y - 1 } else { y };
    let era = (if y >= 0 { y } else { y - 399 }) / 400;
    let yoe = (y - era * 400) as u32;
    let mp = if m > 2 { m - 3 } else { m + 9 };
    let doy = (153 * mp + 2) / 5 + d - 1;
    let doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    era * 146_097 + doe as i64 - 719_468
}

/// Inverse of [`days_from_civil`]: (year, month, day).
const fn civil_from_days(z: i64) -> (i64, u32, u32) {
    let z = z + 719_468;
    let era = (if z >= 0 { z } else { z - 146_096 }) / 146_097;
    let doe = (z - era * 146_097) as u32;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe as i64 + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    (if m <= 2 { y + 1 } else { y }, m, d)
}

/// (year, month, TAI − UTC from the first of that month). IERS Bulletin C.
/// Append new entries here when announced.
const LEAP_TABLE: [(i64, u32, i32); 28] = [
    (1972, 1, 10),
    (1972, 7, 11),
    (1973, 1, 12),
    (1974, 1, 13),
    (1975, 1, 14),
    (1976, 1, 15),
    (1977, 1, 16),
    (1978, 1, 17),
    (1979, 1, 18),
    (1980, 1, 19),
    (1981, 7, 20),
    (1982, 7, 21),
    (1983, 7, 22),
    (1985, 7, 23),
    (1988, 1, 24),
    (1990, 1, 25),
    (1991, 1, 26),
    (1992, 7, 27),
    (1993, 7, 28),
    (1994, 7, 29),
    (1996, 1, 30),
    (1997, 7, 31),
    (1999, 1, 32),
    (2006, 1, 33),
    (2009, 1, 34),
    (2012, 7, 35),
    (2015, 7, 36),
    (2017, 1, 37),
];

/// TT − TAI in seconds (exact).
const TT_MINUS_TAI: f64 = 32.184;

/// Unix seconds of 2000-01-01T12:00:00 UTC.
const UNIX_AT_J2000_NOON: f64 = 946_728_000.0;

/// TAI − UTC in seconds for a UTC instant. Valid from 1972-01-01, before that 10 is returned.
#[must_use]
pub fn tai_minus_utc(t: UnixTime) -> i32 {
    let mut value = 10;
    for &(year, month, offset) in &LEAP_TABLE {
        let start = days_from_civil(year, month, 1) as f64 * constants::SECONDS_PER_DAY;
        if t.0 >= start {
            value = offset;
        } else {
            break;
        }
    }
    value
}

/// TDB − TT (periodic term, |value| < 1.7 ms). The argument may be TT or TDB, the
/// difference is far below the accuracy of the series.
#[must_use]
pub fn tdb_minus_tt(et: Et) -> Seconds {
    Seconds(tdb_minus_tt_raw(et.0))
}

fn tdb_minus_tt_raw(et: f64) -> f64 {
    // Leading terms of the Fairhead & Bretagnon series (accuracy ~ 10 microseconds).
    let days = et / constants::SECONDS_PER_DAY;
    let g = (357.53 + 0.985_600_28 * days) * constants::DEG_TO_RAD;
    0.001_657 * libm::sin(g) + 0.000_014 * libm::sin(2.0 * g)
}

/// Unix seconds (UTC) to et.
#[must_use]
pub fn unix_to_et(t: UnixTime) -> Et {
    let tt = t.0 - UNIX_AT_J2000_NOON + f64::from(tai_minus_utc(t)) + TT_MINUS_TAI;
    Et(tt + tdb_minus_tt_raw(tt))
}

/// et to Unix seconds (UTC).
#[must_use]
pub fn et_to_unix(et: Et) -> UnixTime {
    // Invert TDB->TT (tdb_minus_tt varies slowly, two fixed iterations suffice).
    let mut tt = et.0;
    for _ in 0..2 {
        tt = et.0 - tdb_minus_tt_raw(tt);
    }
    // Invert TT->UTC. The leap-second offset is looked up from an estimate and refined once.
    let mut unix = tt + UNIX_AT_J2000_NOON - TT_MINUS_TAI - 37.0;
    for _ in 0..2 {
        unix = tt + UNIX_AT_J2000_NOON - TT_MINUS_TAI - f64::from(tai_minus_utc(UnixTime(unix)));
    }
    UnixTime(unix)
}

/// UTC calendar time to et.
#[must_use]
pub fn utc_to_et(utc: &UtcDateTime) -> Et {
    let days = days_from_civil(i64::from(utc.year), utc.month, utc.day) as f64;
    let unix = days * constants::SECONDS_PER_DAY
        + f64::from(utc.hour) * 3600.0
        + f64::from(utc.minute) * 60.0
        + utc.second;
    unix_to_et(UnixTime(unix))
}

/// et to UTC calendar time. A leap second (23:59:60) is shown as 00:00:00 of the next day.
#[must_use]
pub fn et_to_utc(et: Et) -> UtcDateTime {
    let unix = et_to_unix(et).0;
    let day_floor = (unix / constants::SECONDS_PER_DAY).floor();
    let mut sod = unix - day_floor * constants::SECONDS_PER_DAY;
    let (y, m, d) = civil_from_days(day_floor as i64);
    let hour = (sod / 3600.0) as u32;
    sod -= f64::from(hour) * 3600.0;
    let minute = (sod / 60.0) as u32;
    let second = sod - f64::from(minute) * 60.0;
    UtcDateTime::new(y as i32, m, d, hour, minute, second)
}

/// Julian date in TDB for a given et.
#[must_use]
pub const fn et_to_jd_tdb(et: Et) -> f64 {
    constants::JD_J2000 + et.0 / constants::SECONDS_PER_DAY
}

/// et for a Julian date in TDB.
#[must_use]
pub const fn jd_tdb_to_et(jd: f64) -> Et {
    Et((jd - constants::JD_J2000) * constants::SECONDS_PER_DAY)
}

/// Parse ISO 8601 UTC: `YYYY-MM-DD`, `YYYY-MM-DDTHH:MM`, `YYYY-MM-DDTHH:MM:SS(.fff)`,
/// optionally followed by `Z`. A space instead of `T` is accepted. Fields consist of
/// ASCII digits only (no sign, no exponent).
#[must_use]
pub fn parse_iso8601_utc(text: &str) -> Option<UtcDateTime> {
    let text = text
        .strip_suffix('Z')
        .or_else(|| text.strip_suffix('z'))
        .unwrap_or(text);
    let b = text.as_bytes();
    let int = |pos: usize, len: usize| -> Option<u32> {
        let field = b.get(pos..pos + len)?;
        if !field.iter().all(u8::is_ascii_digit) {
            return None;
        }
        field.iter().try_fold(0u32, |acc, &c| {
            acc.checked_mul(10)?.checked_add(u32::from(c - b'0'))
        })
    };

    if b.len() < 10 || b[4] != b'-' || b[7] != b'-' {
        return None;
    }
    let mut u = UtcDateTime::date(i32::try_from(int(0, 4)?).ok()?, int(5, 2)?, int(8, 2)?);
    if b.len() > 10 {
        if (b[10] != b'T' && b[10] != b' ') || b.len() < 16 || b[13] != b':' {
            return None;
        }
        u.hour = int(11, 2)?;
        u.minute = int(14, 2)?;
        if b.len() > 16 {
            if b[16] != b':' {
                return None;
            }
            let sec = &text[17..];
            let digits_and_dot = sec.bytes().all(|c| c.is_ascii_digit() || c == b'.');
            if !digits_and_dot || !sec.bytes().any(|c| c.is_ascii_digit()) {
                return None;
            }
            u.second = sec.parse().ok()?;
        }
    }
    let valid = (1..=12).contains(&u.month)
        && (1..=31).contains(&u.day)
        && u.hour <= 23
        && u.minute <= 59
        && (0.0..61.0).contains(&u.second);
    valid.then_some(u)
}

/// Format as `YYYY-MM-DDTHH:MM:SSZ`, rounded to the nearest second (with carry).
#[must_use]
pub fn format_iso8601_utc(u: &UtcDateTime) -> String {
    let mut total = days_from_civil(i64::from(u.year), u.month, u.day) * 86_400
        + i64::from(u.hour) * 3600
        + i64::from(u.minute) * 60
        + (u.second + 0.5).floor() as i64;
    let days = total.div_euclid(86_400);
    total -= days * 86_400;
    let (y, m, d) = civil_from_days(days);
    format!(
        "{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z",
        total / 3600,
        total / 60 % 60,
        total % 60
    )
}
