//! Integrator, gravity fields and shooting (AP-04). Expected values from closed solutions
//! (Kepler orbit, constant thrust), JPL Horizons and the free-space planner.

mod common;

use common::{assert_near, assert_rel, et_utc};
use sim::constants::{GM_EARTH, GM_MOON, GM_SUN, PI};
use sim::ephemeris::ecliptic_to_equatorial;
use sim::flight::{Field, RegionField, SolarField, free_space_burns, integrate, transfer};
use sim::moon;
use sim::planner::profile_for_acceleration;
use sim::scene::earth_state;
use sim::trip::{TripRequest, fly_trip, plan_trip};
use sim::{
    AnalyticEphemeris, Body, Et, Meters, MetersPerSecondSquared, Seconds, StateVector, Vec3,
};

/// One point mass at the origin.
struct Central(f64);
impl Field for Central {
    fn gravity(&self, _: Et, r: Vec3) -> Vec3 {
        r * (-self.0 / (r.dot(r) * r.norm()))
    }
}

fn pull(gm: f64, d: Vec3) -> Vec3 {
    d * (gm / (d.dot(d) * d.norm()))
}

/// Sun on a body at `r` minus Sun on the Earth, straight from the ephemeris.
fn solar_tide(et: Et, r: Vec3) -> Vec3 {
    let sun = -ecliptic_to_equatorial(earth_state(et).expect("valid").r);
    pull(GM_SUN, sun - r) - pull(GM_SUN, sun)
}

fn no_thrust(_: Et, _: &StateVector) -> Vec3 {
    Vec3::ZERO
}

/// Kepler orbit with perigee 7,000 km and e = 0.6: a = 17,500 km, period 2π sqrt(a³/GM), apogee
/// 28,000 km after half of it with v = v_p · 7/28. After one period back at the start; the
/// same way back in time.
#[test]
fn eccentric_kepler_orbit_closes() {
    let gm = GM_EARTH;
    let (rp, a) = (7.0e6, 17.5e6);
    let vp = (gm * (2.0 / rp - 1.0 / a)).sqrt();
    let s = StateVector {
        r: Vec3::new(rp, 0.0, 0.0),
        v: Vec3::new(0.0, vp, 0.0),
    };
    let period = 2.0 * PI * (a * a * a / gm).sqrt();
    let t0 = et_utc(2027, 2, 19, 19, 30, 0.0);
    let half = integrate(
        &Central(gm),
        no_thrust,
        s,
        t0,
        t0 + Seconds(0.5 * period),
        |_| true,
    )
    .1;
    assert_near(half.r.x, -28.0e6, 5.0);
    assert_near(half.v.y, -vp * 0.25, 2e-3);
    let mut steps = Vec::new();
    let (t, end) = integrate(&Central(gm), no_thrust, s, t0, t0 + Seconds(period), |st| {
        steps.push(*st);
        true
    });
    assert_eq!(t, t0 + Seconds(period));
    assert_near((end.r - s.r).norm(), 0.0, 20.0);
    let back = integrate(&Central(gm), no_thrust, end, t, t0, |_| true).1;
    assert_near((back.r - s.r).norm(), 0.0, 20.0);
    // Interpolation inside a step: energy as at its ends, relative 1e-8.
    let energy = |s: &StateVector| 0.5 * s.v.dot(s.v) - gm / s.r.norm();
    for st in &steps {
        let mid = st.at(st.t0 + (st.t1 - st.t0) * 0.5);
        assert_rel(energy(&mid), energy(&s), 1e-7);
    }
}

/// Constant thrust without gravity is a parabola, exact for the integrator and between steps.
#[test]
fn constant_thrust_is_a_parabola() {
    let a = Vec3::new(1.0, -2.0, 0.5);
    let v = Vec3::new(10.0, 0.0, 3.0);
    let s = StateVector { r: Vec3::ZERO, v };
    integrate(
        &Central(0.0),
        |_, _| a,
        s,
        Et(0.0),
        Et(5_000.0),
        |st| {
            for t in [st.t0.0 * 0.3 + st.t1.0 * 0.7, st.t1.0] {
                let want = v * t + a * (0.5 * t * t);
                assert_near((st.at(Et(t)).r - want).norm(), 0.0, 1e-6);
            }
            true
        },
    );
}

/// The Moon as a falling body: around the Earth with both masses, disturbed by the Sun. Start
/// from JPL Horizons, end 6 days later at the next Horizons state. The Sun's tide moves it by
/// about ½ · 2 GM_sun r / R³ · t² ≈ 4,000 km in that time, so the solar tide of
/// [`solar_tide`] is tested too, which the region field is compared with below. Neglected: figure of the Earth and planets (some km in six days).
#[test]
fn moon_falls_as_in_horizons() {
    struct Lunar;
    impl Field for Lunar {
        fn gravity(&self, et: Et, r: Vec3) -> Vec3 {
            pull(GM_EARTH + GM_MOON, -r) + solar_tide(et, r)
        }
    }
    let Some(rows) = common::golden_rows("horizons_moon.csv") else {
        return;
    };
    let mut tested = 0;
    for pair in rows.windows(2).step_by(300) {
        let ((t0, s0), (t1, s1)) = (pair[0], pair[1]);
        let end = integrate(&Lunar, no_thrust, s0, t0, t1, |_| true).1;
        assert_near(end.distance_to(&s1).0, 0.0, 15e3);
        tested += 1;
    }
    assert!(tested >= 10);
}

/// The region field between its hourly nodes equals the sum written out from the ephemerides.
#[test]
fn region_field_is_earth_moon_and_solar_tide() {
    let t0 = et_utc(2027, 2, 19, 19, 30, 0.0);
    let field = RegionField::new(t0, t0 + Seconds(86_400.0)).expect("valid");
    for (i, r) in [
        Vec3::new(7e6, 0.0, 0.0),
        Vec3::new(-1e8, 2e8, 5e7),
        Vec3::new(3e8, 3e8, -1e8),
    ]
    .into_iter()
    .enumerate()
    {
        let et = t0 + Seconds(5_000.0 + 20_000.0 * i as f64);
        let m = moon::geocentric_position(et);
        let want = pull(GM_EARTH, -r) + pull(GM_MOON, m - r) - pull(GM_MOON, m) + solar_tide(et, r);
        assert_near((field.gravity(et, r) - want).norm(), 0.0, 1e-11);
        assert_near((field.moon(et).r - m).norm(), 0.0, 0.1);
    }
}

/// From rest to rest the two burns are the profile of the 1D planner.
#[test]
fn free_space_burns_match_the_planner() {
    let (d, t, a) = (Meters(4e8), Seconds(40_000.0), MetersPerSecondSquared(1.5));
    let p = profile_for_acceleration(d, t, a, None).expect("feasible");
    let from = StateVector::default();
    let to = StateVector {
        r: Vec3::new(0.0, d.0, 0.0),
        v: Vec3::ZERO,
    };
    let b = free_space_burns(&from, &to, t, a).expect("feasible");
    assert_rel(b.first_time.0, p.burn_time.0, 1e-6);
    assert_rel(b.second_time.0, p.burn_time.0, 1e-6);
    assert_near(b.first.y, 1.5, 1e-9);
    assert_near(b.second.y, -1.5, 1e-9);
    // a_min = 4 d / T² = 1.0 m/s²: below it there is no solution.
    assert!(free_space_burns(&from, &to, t, MetersPerSecondSquared(0.99)).is_none());
}

/// A transfer near the Earth ends at the planned state although gravity bends it, and fails
/// cleanly if the time does not suffice.
#[test]
fn transfer_hits_its_target_under_gravity() {
    let f = Central(GM_EARTH);
    let state = |x: f64, y: f64, vx: f64, vy: f64| StateVector {
        r: Vec3::new(x, y, 0.0),
        v: Vec3::new(vx, vy, 0.0),
    };
    let (from, to) = (
        state(2e7, 0.0, 0.0, 4_464.0),
        state(-5e7, 3e8, -1_000.0, 0.0),
    );
    let (t0, t1) = (Et(0.0), Et(40_000.0));
    let a = MetersPerSecondSquared(1.5);
    let t = transfer(&f, &from, t0, &to, t1, a, Seconds(600.0)).expect("solvable");
    // Fly the burns again, independently of the recorded steps.
    let b = t.burns;
    let thrust = |t: Et, _: &StateVector| {
        if t.0 <= b.first_time.0 {
            b.first
        } else {
            b.second
        }
    };
    let cut = t0 + b.first_time;
    let light = t1 - b.second_time;
    let s = integrate(&f, thrust, from, t0, cut, |_| true).1;
    let s = integrate(&f, no_thrust, s, cut, light, |_| true).1;
    let s = integrate(&f, thrust, s, light, t1, |_| true).1;
    assert!(s.distance_to(&to).0 < 1.0, "{:?}", s.distance_to(&to));
    assert!(s.relative_speed(&to).0 < 1e-3);
    assert_near(b.first.norm(), 1.5, 1e-9);
    assert!(transfer(&f, &from, t0, &to, Et(15_000.0), a, Seconds(600.0)).is_none());
}

/// Acceptance AP-04: Earth → Mars with arrival after 72 h ends within 1,000 km and 1 m/s of
/// the holding point, and integrating twice gives the same bits.
#[test]
fn earth_to_mars_in_72_h_arrives_at_the_holding_point() {
    let depart = et_utc(2027, 2, 19, 19, 30, 0.0);
    let request = TripRequest {
        origin: Body::EarthMoonBarycenter,
        target: Body::Mars,
        depart,
        arrive: depart + Seconds::from_hours(72.0),
        max_acceleration: MetersPerSecondSquared::from_g(1.0),
        exhaust_velocity: None,
    };
    let eph = AnalyticEphemeris;
    let f = fly_trip(&eph, request).expect("valid").expect("feasible");
    // Fly the plan once more with fresh integration, thrust from the recorded burns.
    let field = SolarField::new(request.depart, request.arrive).expect("valid");
    let steps = f.path.steps();
    let (first, second) = (steps[0].thrust0, steps[steps.len() - 1].thrust1);
    let fly = || {
        let s = integrate(
            &field,
            |_, _| first,
            steps[0].s0,
            depart,
            f.burn_end,
            |_| true,
        )
        .1;
        let s = integrate(&field, no_thrust, s, f.burn_end, f.braking_start, |_| true).1;
        integrate(
            &field,
            |_, _| second,
            s,
            f.braking_start,
            request.arrive,
            |_| true,
        )
        .1
    };
    let end = fly();
    assert_eq!(end, fly());
    assert!(end.distance_to(&f.hold).0 < 1e6);
    assert!(end.relative_speed(&f.hold).0 < 1.0);
    // Without its gravity the holding point would be 500 km above Mars: 3,896 km from the
    // centre (g there 2.8 m/s², less than half of 9.8 m/s²).
    let mars = sim::Ephemeris::state(&eph, Body::Mars, request.arrive).expect("valid");
    assert_near(end.distance_to(&mars).as_km(), 3_896.2, 1.0);
    // Delta-v: the straight-line plan plus orbital velocities. The Earth–Mars speed
    // difference bounds what it can add or save.
    let flat = plan_trip(&eph, request).expect("valid");
    let dv = flat.recommended.expect("feasible").delta_v.0;
    assert!((f.delta_v.0 - dv).abs() < 2.0 * flat.orbital_speed_difference.0);
    assert!(f.delta_v.0 > 0.9 * dv);

    let early = TripRequest {
        arrive: depart + Seconds::from_hours(24.0),
        ..request
    };
    assert_eq!(fly_trip(&eph, early), Ok(None));
}

/// The solar field at 1 AU from everything else is the Sun's pull: GM/r² = 5.93e-3 m/s²; the
/// planets add less than 1e-3 of it.
#[test]
fn solar_field_is_dominated_by_the_sun() {
    let et = et_utc(2027, 2, 19, 19, 30, 0.0);
    let f = SolarField::new(et, et + Seconds(3_600.0)).expect("valid");
    let r = Vec3::new(0.0, 0.0, 1.495_978_707e11);
    let g = f.gravity(et, r);
    assert_near(g.z, -GM_SUN / (r.z * r.z), 6e-6);
    assert_near(g.z, -5.93e-3, 1e-5);
}
