//! Determinism scenario: ephemeris states, planner results and a Chebyshev fit.
//! Shared by the determinism test and the cross-platform check (wasm32, see
//! docs/STUFE-1.md AP-00b). Same scenario as the former C++ test_determinism.cpp.

use sim::chebyshev::fit_segment;
use sim::planner::plan_fixed_arrival;
use sim::time::{UtcDateTime, utc_to_et};
use sim::{AnalyticEphemeris, Body, Ephemeris, MetersPerSecond, MetersPerSecondSquared, Seconds};

/// All outputs of the scenario as one vector of numbers.
#[must_use]
pub fn scenario() -> Vec<f64> {
    let mut out = Vec::new();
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
        let a = MetersPerSecondSquared(sim::constants::G0 * (1.0 + f64::from(i % 3)));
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
