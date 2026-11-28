//! Reference scenario for the cross-platform determinism check.
//!
//! Ephemeris states, planner results and a Chebyshev fit over fixed inputs. Its fingerprint
//! must be the same on every platform the core runs on: native (`core/tests/determinism.rs`
//! on Linux, macOS, Windows), wasm32 in Node (`bindings/sim-ffi`, AP-06a) and later iOS
//! (AP-06b). This is not a physics reference: it only detects that a platform computes
//! different bits. Same scenario as the former C++ `test_determinism.cpp`.

use crate::chebyshev::fit_segment;
use crate::ephemeris::{AnalyticEphemeris, Body, Ephemeris};
use crate::planner::plan_fixed_arrival;
use crate::time::{UtcDateTime, utc_to_et};
use crate::units::{MetersPerSecond, MetersPerSecondSquared, Seconds};

/// Fingerprint of [`scenario`] on the reference platform (x86_64 Linux, AP-00b).
///
/// Must be updated deliberately whenever the scenario, the algorithms or the `libm` version
/// change.
pub const REFERENCE_FINGERPRINT: u64 = 16_745_672_089_484_082_538;

/// Number of values [`scenario`] returns.
pub const SCENARIO_LEN: usize = 200 * (3 * 6 + 3) + 13;

/// All outputs of the scenario as one vector of numbers.
///
/// # Panics
/// Never: all times lie inside the validity span of the analytic ephemeris (2026-2027).
#[must_use]
pub fn scenario() -> Vec<f64> {
    let mut out = Vec::with_capacity(SCENARIO_LEN);
    let eph = AnalyticEphemeris;
    let start = utc_to_et(&UtcDateTime::new(2026, 10, 13, 19, 30, 0.0));
    for i in 0..200 {
        let et = start + Seconds(f64::from(i) * 3_600.0 * 7.3);
        for b in [Body::EarthMoonBarycenter, Body::Mars, Body::Jupiter] {
            let s = eph.state(b, et).expect("inside 1800-2050");
            out.extend([s.r.x, s.r.y, s.r.z, s.v.x, s.v.y, s.v.z]);
        }
        let mars = eph
            .state(Body::Mars, et + Seconds(3.0 * 86_400.0))
            .expect("valid");
        let earth = eph.state(Body::EarthMoonBarycenter, et).expect("valid");
        let d = earth.distance_to(&mars);
        let a = MetersPerSecondSquared(crate::constants::G0 * (1.0 + f64::from(i % 3)));
        // Infeasible plans contribute the default profile (zeros, mass ratio 1), as in C++.
        let p = plan_fixed_arrival(
            d,
            Seconds(3.0 * 86_400.0),
            a,
            Some(MetersPerSecond(2_000e3)),
        )
        .unwrap_or_default();
        out.extend([p.delta_v.0, p.burn_time.0, p.mass_ratio]);
    }
    let seg = fit_segment(
        |t| eph.state(Body::Mars, t).expect("valid").r,
        start,
        start + Seconds(32.0 * 86_400.0),
        12,
    );
    out.extend(&seg.cx);
    out
}

/// FNV-1a 64 over the bit patterns of all numbers: one value that changes if any bit does.
#[must_use]
pub fn fingerprint(values: &[f64]) -> u64 {
    values
        .iter()
        .flat_map(|v| v.to_bits().to_le_bytes())
        .fold(0xcbf2_9ce4_8422_2325_u64, |h, byte| {
            (h ^ u64::from(byte)).wrapping_mul(0x0000_0100_0000_01b3)
        })
}

/// Fingerprint of [`scenario`] on this platform. Compare with [`REFERENCE_FINGERPRINT`].
#[must_use]
pub fn scenario_fingerprint() -> u64 {
    fingerprint(&scenario())
}
