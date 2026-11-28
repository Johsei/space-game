//! Plausibility tests for the analytic ephemeris against independently known facts (orbit
//! sizes, oppositions, Mars close approach). Precise comparison against JPL Horizons lives in
//! golden.rs.

mod common;

use common::{DAY, assert_near, assert_rel, et_of};
use sim::constants::{AU, C, RAD_TO_DEG};
use sim::ephemeris::{ecliptic_to_equatorial, equatorial_to_ecliptic, solve_kepler};
use sim::{AnalyticEphemeris, Body, Ephemeris, EphemerisError, Et, Radians, Seconds, Vec3};

const EPH: AnalyticEphemeris = AnalyticEphemeris;

fn ecliptic_longitude_deg(b: Body, et: Et) -> f64 {
    let s = EPH.state_ecliptic(b, et).expect("valid");
    libm::atan2(s.r.y, s.r.x) * RAD_TO_DEG
}

fn angle_diff_deg(a: f64, b: f64) -> f64 {
    (libm::fmod(a - b + 540.0, 360.0) - 180.0).abs()
}

fn pos(b: Body, et: Et) -> Vec3 {
    EPH.state(b, et).expect("valid").r
}

#[test]
fn kepler_solver_residual() {
    for e in [0.0, 0.0167, 0.2056, 0.6, 0.9, 0.99] {
        let mut m = -3.1;
        while m < 3.1 {
            let ea = solve_kepler(Radians(m), e).0;
            assert_near(ea - e * libm::sin(ea), m, 1e-12);
            m += 0.37;
        }
    }
}

#[test]
fn frame_rotation_round_trip_and_obliquity() {
    let v = Vec3::new(1.0, 2.0, 3.0);
    let back = equatorial_to_ecliptic(ecliptic_to_equatorial(v));
    assert_near(back.x, 1.0, 1e-15);
    assert_near(back.y, 2.0, 1e-15);
    assert_near(back.z, 3.0, 1e-15);
    // The ecliptic pole is tilted by 23.439 deg against the equatorial pole.
    let pole = ecliptic_to_equatorial(Vec3::new(0.0, 0.0, 1.0));
    assert_near(libm::acos(pole.z) * RAD_TO_DEG, 23.4393, 1e-4);
}

#[test]
fn orbit_radii_stay_within_perihelion_aphelion() {
    // q = a (1 - e), Q = a (1 + e) from the J2000 elements, plus a small margin (au).
    let ranges = [
        (Body::Mercury, 0.306, 0.468),
        (Body::Venus, 0.717, 0.729),
        (Body::EarthMoonBarycenter, 0.982, 1.018),
        (Body::Mars, 1.380, 1.667),
        (Body::Jupiter, 4.94, 5.46),
        (Body::Saturn, 9.00, 10.07),
        (Body::Uranus, 18.27, 20.11),
        (Body::Neptune, 29.80, 30.33),
    ];
    let mut et = et_of(2000, 1, 1);
    while et < et_of(2050, 1, 1) {
        for (b, q, big_q) in ranges {
            let dist = pos(b, et).norm() / AU;
            assert!(dist > q && dist < big_q, "{b:?} at {et:?}: {dist} au");
        }
        et = et + DAY * 37.0;
    }
}

#[test]
fn earth_perihelion_early_january_2026() {
    // Earth perihelion 2026-01-03 at 0.98330 au. The table models the Earth-Moon barycentre,
    // which differs from Earth by ~4700 km (3e-5 au).
    assert_near(
        pos(Body::EarthMoonBarycenter, et_of(2026, 1, 3)).norm() / AU,
        0.9833,
        0.0005,
    );
}

#[test]
fn oppositions_planet_and_earth_share_heliocentric_longitude() {
    let events = [
        (Body::Mars, 2025, 1, 16),    // Mars opposition 2025-01-16
        (Body::Jupiter, 2026, 1, 10), // Jupiter opposition 2026-01-10
        (Body::Saturn, 2025, 9, 21),  // Saturn opposition 2025-09-21
    ];
    for (b, y, m, d) in events {
        let et = et_of(y, m, d);
        let diff = angle_diff_deg(
            ecliptic_longitude_deg(b, et),
            ecliptic_longitude_deg(Body::EarthMoonBarycenter, et),
        );
        // Earth moves ~1 deg/day relative to the planet; date precision is +-1 day.
        assert!(diff < 1.5, "{b:?}: {diff} deg");
    }
}

#[test]
fn mars_close_approach_2025_01_12_at_about_0_642_au() {
    let et = et_of(2025, 1, 12);
    let d = pos(Body::Mars, et) - pos(Body::EarthMoonBarycenter, et);
    assert_near(d.norm() / AU, 0.642, 0.005);
}

#[test]
fn earth_mars_light_time_spans_3_to_22_minutes_concept_4_7() {
    let (mut min_lt, mut max_lt) = (f64::INFINITY, 0.0_f64);
    let mut et = et_of(2020, 1, 1);
    while et < et_of(2040, 1, 1) {
        let d = pos(Body::Mars, et) - pos(Body::EarthMoonBarycenter, et);
        let lt = d.norm() / C / 60.0;
        min_lt = min_lt.min(lt);
        max_lt = max_lt.max(lt);
        et = et + DAY;
    }
    assert!(min_lt > 2.9 && min_lt < 3.4, "{min_lt}");
    assert!(max_lt > 21.5 && max_lt < 22.5, "{max_lt}");
}

#[test]
fn velocity_matches_finite_difference_of_position() {
    let et = et_of(2026, 10, 13);
    let h = Seconds(60.0);
    for b in [
        Body::Mercury,
        Body::EarthMoonBarycenter,
        Body::Mars,
        Body::Jupiter,
    ] {
        let fd = (pos(b, et + h) - pos(b, et - h)) / (2.0 * h.0);
        let v = EPH.state(b, et).expect("valid").v;
        // Element rates (precession) are ignored in the analytic velocity: < 0.01 % error.
        assert!((v - fd).norm() / fd.norm() < 1e-4);
    }
    // Earth's mean orbital speed is 29.78 km/s.
    let v_earth = EPH.state(Body::EarthMoonBarycenter, et).expect("valid").v;
    assert_near(v_earth.norm() / 1000.0, 29.78, 0.6);
}

#[test]
fn time_resolution_sub_millisecond_steps_move_the_planet_smoothly() {
    // Regression: computing centuries via the Julian date quantised time to ~50 us.
    let et = et_of(2026, 10, 13);
    let dt = Seconds(1e-4);
    let s = EPH.state(Body::Mars, et).expect("valid");
    let moved = (pos(Body::Mars, et + dt) - s.r).norm();
    assert_rel(moved, s.v.norm() * dt.0, 0.02);
}

#[test]
fn sun_is_the_origin_and_validity_span_is_enforced() {
    let s = EPH.state(Body::Sun, Et(0.0)).expect("valid");
    assert_eq!(s.r, Vec3::ZERO);
    assert_eq!(
        EPH.state(Body::Mars, et_of(2100, 1, 1)),
        Err(EphemerisError::AnalyticOutOfRange)
    );
    assert!(EPH.valid_from() < et_of(1800, 1, 2) && EPH.valid_until() > et_of(2050, 12, 30));
}

#[test]
fn body_names() {
    assert_eq!(Body::from_name("Mars"), Some(Body::Mars));
    assert_eq!(Body::from_name("EARTH"), Some(Body::EarthMoonBarycenter));
    assert_eq!(Body::from_name("pluto"), None);
    assert_eq!(Body::Jupiter.name(), "jupiter");
    assert_eq!(Body::from_naif_id(4), Some(Body::Mars));
    assert_eq!(Body::Sun.naif_id(), 10);
}

#[test]
fn distance_between_bodies() {
    // Earth (Earth-Moon barycentre) to Sun: perihelion early January (~0.9833 au),
    // aphelion early July (~1.0167 au), from the eccentricity 0.0167 of the orbit.
    let peri = sim::distance_between(
        &EPH,
        Body::Sun,
        Body::EarthMoonBarycenter,
        et_of(2027, 1, 3),
    );
    let aph = sim::distance_between(
        &EPH,
        Body::Sun,
        Body::EarthMoonBarycenter,
        et_of(2027, 7, 5),
    );
    assert_near(peri.expect("valid").0 / AU, 0.9833, 0.0005);
    assert_near(aph.expect("valid").0 / AU, 1.0167, 0.0005);
    // Mars close approach of 2027: 2027-02-20, about 101.4 million km (published by NASA/ESA).
    let d = sim::distance_between(
        &EPH,
        Body::EarthMoonBarycenter,
        Body::Mars,
        et_of(2027, 2, 20),
    )
    .expect("valid");
    assert_near(d.0 / 1e9, 101.4, 1.5);
    // Symmetric, and the error of the ephemeris is passed through.
    let et = et_of(2027, 2, 20);
    assert_eq!(
        sim::distance_between(&EPH, Body::Mars, Body::EarthMoonBarycenter, et),
        Ok(d)
    );
    assert_eq!(
        sim::distance_between(&EPH, Body::Mars, Body::Venus, et_of(2051, 1, 1)),
        Err(EphemerisError::AnalyticOutOfRange)
    );
}

#[test]
fn ecliptic_state_from_any_ephemeris() {
    // Rotating the equatorial state back gives the ephemeris' native ecliptic state
    // (two rotations by the obliquity: round-off only).
    let et = et_of(2027, 2, 20);
    for b in Body::PLANETS {
        let native = EPH.state_ecliptic(b, et).expect("valid");
        let rotated = sim::state_ecliptic(&EPH, b, et).expect("valid");
        assert!((rotated.r - native.r).norm() < 1e-3, "{b:?}");
        assert!((rotated.v - native.v).norm() < 1e-9, "{b:?}");
    }
    // The Earth-Moon barycentre stays in the ecliptic (|z| below 1e-4 au).
    let earth = sim::state_ecliptic(&EPH, Body::EarthMoonBarycenter, et).expect("valid");
    assert!(earth.r.z.abs() < 1e-4 * AU);
}
