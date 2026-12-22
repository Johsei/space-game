//! Shared test helpers (counterpart of the former `tests/check.hpp`).
#![allow(dead_code)] // not every test file uses every helper

use sim::time::{UtcDateTime, jd_tdb_to_et, utc_to_et};
use sim::{Et, Seconds, StateVector, Vec3};

/// |actual − expected| <= tol. NaN fails.
#[track_caller]
pub fn assert_near(actual: f64, expected: f64, tol: f64) {
    assert!(
        (actual - expected).abs() <= tol,
        "{actual:.12e} != {expected:.12e} (tol {tol:.3e})"
    );
}

/// Relative tolerance: |actual − expected| <= |expected| * rel_tol.
#[track_caller]
pub fn assert_rel(actual: f64, expected: f64, rel_tol: f64) {
    assert_near(actual, expected, expected.abs() * rel_tol);
}

/// Midnight UTC of a date as et.
pub fn et_of(y: i32, m: u32, d: u32) -> Et {
    utc_to_et(&UtcDateTime::date(y, m, d))
}

/// One hour.
pub const HOUR: Seconds = Seconds(3600.0);
/// One day.
pub const DAY: Seconds = Seconds(86_400.0);

/// et of a UTC date and time.
pub fn et_utc(y: i32, mo: u32, d: u32, h: u32, mi: u32, s: f64) -> Et {
    utc_to_et(&UtcDateTime::new(y, mo, d, h, mi, s))
}

/// Times and states of a golden file with one body, see [`golden_rows_by_id`].
pub fn golden_rows(name: &str) -> Option<Vec<(Et, StateVector)>> {
    golden_rows_by_id(name).map(|v| v.into_iter().map(|(_, et, s)| (et, s)).collect())
}

/// NAIF ids, times and states of a golden file (docs/FORMATE.md, km and km/s converted),
/// `None` if it is missing and not required.
pub fn golden_rows_by_id(name: &str) -> Option<Vec<(i32, Et, StateVector)>> {
    let path = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../tests/golden")
        .join(name);
    let Ok(text) = std::fs::read_to_string(&path) else {
        assert!(
            std::env::var_os("SIM_REQUIRE_GOLDEN").is_none(),
            "{} is missing",
            path.display()
        );
        println!("[SKIP] {} is missing", path.display());
        return None;
    };
    let rows = text
        .lines()
        .filter_map(|line| {
            let f: Vec<f64> = line
                .split(',')
                .map_while(|x| x.trim().parse().ok())
                .collect();
            (f.len() == 8).then(|| {
                (
                    f[0] as i32,
                    jd_tdb_to_et(f[1]),
                    StateVector {
                        r: Vec3::new(f[2], f[3], f[4]) * 1e3,
                        v: Vec3::new(f[5], f[6], f[7]) * 1e3,
                    },
                )
            })
        })
        .collect();
    Some(rows)
}
