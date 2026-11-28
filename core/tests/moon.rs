//! Moon (Meeus, Astronomical Algorithms, chapter 47).

mod common;

use common::assert_near;
use sim::constants::RAD_TO_DEG;
use sim::moon::{moon_of_date, moon_state};
use sim::time::jd_tdb_to_et;

#[test]
fn meeus_example_47a() {
    // Meeus, example 47.a: 1992 April 12, 0h TD (JDE 2448724.5).
    // λ = 133.162655°, β = -3.229126°, Δ = 368409.7 km (mean equinox of date, before
    // nutation).
    let m = moon_of_date(jd_tdb_to_et(2_448_724.5));
    assert_near(m.longitude.0 * RAD_TO_DEG, 133.162_655, 2e-6);
    assert_near(m.latitude.0 * RAD_TO_DEG, -3.229_126, 2e-6);
    assert_near(m.distance.0 / 1000.0, 368_409.7, 0.1);
}

#[test]
fn velocity_is_the_derivative_of_the_position() {
    // Mean orbital speed of the Moon around the Earth ~1.02 km/s (2π · 384 400 km /
    // 27.32 d); the speed varies between ~0.96 and ~1.08 km/s with the eccentricity 0.055.
    let et = jd_tdb_to_et(2_461_000.5);
    let s = moon_state(et);
    let speed = s.v.norm();
    assert!((960.0..1090.0).contains(&speed), "speed {speed}");
    // Over one second the position changes by v plus a/2 with the Earth's pull
    // a = GM_earth / r² (~2.7 mm/s²) towards the Earth. What remains (measured 0.19 mm)
    // comes from the Sun's tidal pull (~3e-5 m/s²) and the truncated series; 1 mm bounds it.
    let later = moon_state(sim::Et(et.0 + 1.0)).r;
    let r = s.r.norm();
    let accel = s.r * (-sim::constants::GM_EARTH / (r * r * r));
    let residual = (later - s.r - s.v - accel * 0.5).norm();
    assert!(residual < 1e-3, "residual {residual} m");
}
