//! Shared test helpers (counterpart of the former `tests/check.hpp`).
#![allow(dead_code)] // not every test file uses every helper

pub mod scenario;

use sim::time::{UtcDateTime, utc_to_et};
use sim::{Et, Seconds};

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
