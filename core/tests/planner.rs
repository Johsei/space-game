//! Planner tests. Expected values are derived by hand from the closed-form formulas in
//! docs/KONZEPT.md (sections 4.2-4.4); they reproduce the concept tables.

mod common;

use common::{DAY, HOUR, assert_near, assert_rel};
use sim::constants::G0;
use sim::planner::{self, Infeasible};
use sim::{Meters, MetersPerSecond, MetersPerSecondSquared, Seconds};

const KM: f64 = 1000.0;
const MARS_NEAR: Meters = Meters(78e9);
const VE: Option<MetersPerSecond> = Some(MetersPerSecond(2_000e3)); // starting value from the concept

fn g(x: f64) -> MetersPerSecondSquared {
    MetersPerSecondSquared::from_g(x)
}

/// Concept 4.3: t = 2 sqrt(d / a). Tolerance = rounding used in the concept table.
#[test]
fn brachistochrone_reproduces_concept_table_4_3() {
    // (distance m, g, expected, unit, tol)
    let rows: [(f64, f64, f64, Seconds, f64); 19] = [
        (384_000e3, 0.3, 6.4, HOUR, 0.06),
        (384_000e3, 1.0, 3.5, HOUR, 0.05),
        (384_000e3, 3.0, 2.0, HOUR, 0.05),
        (1.5e9, 0.3, 13.0, HOUR, 0.5),
        (1.5e9, 1.0, 7.0, HOUR, 0.2),
        (1.5e9, 3.0, 4.0, HOUR, 0.05),
        (78e9, 0.3, 3.8, DAY, 0.05),
        (78e9, 1.0, 2.1, DAY, 0.05),
        (78e9, 3.0, 1.2, DAY, 0.05),
        (380e9, 0.3, 8.3, DAY, 0.05),
        (380e9, 1.0, 4.6, DAY, 0.05),
        (380e9, 3.0, 2.6, DAY, 0.05),
        (250e9, 0.3, 6.7, DAY, 0.05),
        (250e9, 1.0, 3.7, DAY, 0.05),
        (250e9, 3.0, 2.1, DAY, 0.05),
        (630e9, 1.0, 5.9, DAY, 0.05),
        (630e9, 3.0, 3.4, DAY, 0.05),
        (1.2e12, 1.0, 8.1, DAY, 0.05),
        (1.2e12, 3.0, 4.7, DAY, 0.05),
    ];
    for (d, gs, expected, unit, tol) in rows {
        let p = planner::brachistochrone(Meters(d), g(gs), None);
        assert_near(p.duration / unit, expected, tol);
        assert_near(p.coast_time.0, 0.0, 0.0);
    }
}

#[test]
fn peak_speed_earth_mars_near_at_1g_is_about_875_kms() {
    // v = a * sqrt(d/a) = sqrt(a d) = sqrt(9.80665 * 78e9) = 874.6 km/s
    let p = planner::brachistochrone(MARS_NEAR, g(1.0), None);
    assert_near(p.peak_speed.0 / KM, 874.6, 0.5);
    assert_near(p.delta_v.0, 2.0 * p.peak_speed.0, 1e-6);
}

#[test]
fn mars_in_20_h_needs_about_6_g() {
    // a_min = 4 d / T^2 = 4 * 78e9 / 72000^2 = 60.19 m/s^2 = 6.14 g
    let r = planner::plan_fixed_arrival(MARS_NEAR, HOUR * 20.0, g(3.0), None);
    let Err(Infeasible::ArrivalTooEarly { needed, limit }) = r else {
        panic!("expected ArrivalTooEarly, got {r:?}");
    };
    assert_near(needed.as_g(), 6.14, 0.01);
    assert_near(limit.as_g(), 3.0, 1e-12);
    assert_near(
        planner::min_acceleration(MARS_NEAR, HOUR * 20.0).as_g(),
        6.14,
        0.01,
    );
    assert!(!r.unwrap_err().to_string().is_empty());
}

/// Concept 4.4: Earth -> Mars (near), arrival in exactly 3 days, v_e = 2000 km/s.
#[test]
fn travel_triangle_reproduces_concept_table_4_4() {
    let t = DAY * 3.0;
    // Brachistochrone limit: a_min = 4 * 78e9 / 259200^2 = 4.644 m/s^2 = 0.4735 g,
    // delta_v = a_min * T = 1203.7 km/s, mass ratio exp(1.2037/2) = 1.824.
    let a_min = MetersPerSecondSquared(4.0 * MARS_NEAR.0 / (t.0 * t.0));
    let brach = planner::profile_for_acceleration(MARS_NEAR, t, a_min, VE).expect("feasible");
    assert_near(brach.acceleration.as_g(), 0.47, 0.005);
    assert_near(brach.burn_time.as_hours(), 36.0, 0.01);
    assert_near(brach.delta_v.0 / KM, 1203.7, 0.5);
    assert_near(brach.mass_ratio, 1.82, 0.01);
    assert_near(brach.coast_time.0, 0.0, 1.0);

    // 1 g: t_b = (T - sqrt(T^2 - 4d/a)) / 2 = 35567 s = 9.88 h, delta_v = 697.6 km/s, MR 1.417
    let one_g = planner::plan_fixed_arrival(MARS_NEAR, t, g(1.0), VE).expect("feasible");
    assert_near(one_g.burn_time.as_hours(), 9.9, 0.05);
    assert_near(one_g.delta_v.0 / KM, 697.6, 0.5);
    assert_near(one_g.mass_ratio, 1.42, 0.005);
    assert_near(one_g.coast_time.0, t.0 - 2.0 * one_g.burn_time.0, 1e-6);

    // 3 g: t_b = 10667 s = 2.96 h, delta_v = 627.6 km/s, MR 1.369
    let three_g = planner::plan_fixed_arrival(MARS_NEAR, t, g(3.0), VE).expect("feasible");
    assert_near(three_g.burn_time.as_hours(), 3.0, 0.05);
    assert_near(three_g.delta_v.0 / KM, 627.6, 0.5);
    assert_near(three_g.mass_ratio, 1.37, 0.005);

    // Ordering of the triangle: harder burns save propellant, cost g-hours per g.
    assert!(three_g.delta_v < one_g.delta_v);
    assert!(one_g.delta_v < brach.delta_v);
}

#[test]
fn profile_covers_the_requested_distance() {
    // Integrate the piecewise-constant profile analytically:
    // d = 2 * (a t_b^2 / 2) + a t_b * t_coast
    for gs in [0.5, 1.0, 2.0, 5.0] {
        let p = planner::plan_fixed_arrival(MARS_NEAR, DAY * 3.0, g(gs), None).expect("feasible");
        let d = p.acceleration.0 * p.burn_time.0 * p.burn_time.0 + p.peak_speed.0 * p.coast_time.0;
        assert_rel(d, MARS_NEAR.0, 1e-9);
    }
}

#[test]
fn delta_v_decreases_monotonically_with_acceleration() {
    let mut previous = f64::INFINITY;
    let mut gs = 0.48;
    while gs < 10.0 {
        let p = planner::plan_fixed_arrival(MARS_NEAR, DAY * 3.0, g(gs), None).expect("feasible");
        assert!(p.delta_v.0 < previous);
        previous = p.delta_v.0;
        gs += 0.1;
    }
}

#[test]
fn rocket_equation_round_trip_and_drive_power_from_concept_4_2() {
    let ve = VE.expect("set");
    let dv = MetersPerSecond(700e3);
    assert_near(
        planner::delta_v_from_mass_ratio(planner::mass_ratio(dv, ve), ve).0,
        700e3,
        1e-6,
    );
    assert_near(planner::mass_ratio(MetersPerSecond::ZERO, ve), 1.0, 0.0);
    // Jet power P = F v_e / 2 for 100 t at 1 g with v_e = 2500 km/s: 1.226e12 W
    let power = 100e3 * G0 * 2_500e3 / 2.0;
    assert_near(power / 1e12, 1.2, 0.05);
}

#[test]
fn reachable_distance_is_the_inverse_of_the_fixed_arrival_planner() {
    let t = DAY * 3.0;
    let p = planner::plan_fixed_arrival(MARS_NEAR, t, g(1.0), VE).expect("feasible");
    assert_rel(
        planner::reachable_distance(t, g(1.0), p.delta_v).0,
        MARS_NEAR.0,
        1e-9,
    );
    // Unlimited budget -> brachistochrone distance a T^2 / 4.
    assert_rel(
        planner::reachable_distance(t, g(1.0), MetersPerSecond(1e12)).0,
        G0 * t.0 * t.0 / 4.0,
        1e-12,
    );
    assert_near(
        planner::reachable_distance(t, g(1.0), MetersPerSecond::ZERO).0,
        0.0,
        0.0,
    );
}

#[test]
fn invalid_input_is_rejected_with_a_reason() {
    let r = planner::plan_fixed_arrival(Meters(-1.0), DAY, g(1.0), None);
    assert_eq!(r, Err(Infeasible::InvalidInput));
    assert!(!r.unwrap_err().to_string().is_empty());
}

#[test]
fn compare_accelerations_returns_one_result_per_acceleration() {
    // Additional to the C++ suite: the table helper keeps order and reports infeasible rows.
    let rows = planner::compare_accelerations(MARS_NEAR, DAY * 3.0, &[g(0.3), g(1.0)], VE);
    assert_eq!(rows.len(), 2);
    assert!(rows[0].is_err()); // 0.3 g < a_min = 0.47 g
    assert_near(
        rows[1].as_ref().expect("feasible").delta_v.0 / KM,
        697.6,
        0.5,
    );
}
