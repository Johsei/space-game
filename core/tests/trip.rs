//! Trip planning (`sim::trip`): composition of ephemeris and planner.
//!
//! A fixed test ephemeris keeps the expected values independent of the planet positions:
//! Earth rests at the Sun's centre with v = (0, 30 km/s, 0), Mars sits at x = 1e11 m with
//! v = (0, -10 km/s, 0), at every time. Expected values computed by hand (formulas below).

mod common;

use common::{HOUR, assert_near, assert_rel};
use sim::trip::{TripError, TripRequest, plan_trip};
use sim::{
    AnalyticEphemeris, Body, Ephemeris, EphemerisError, Et, MetersPerSecond,
    MetersPerSecondSquared, StateVector, Vec3,
};

struct FixedEphemeris;

impl Ephemeris for FixedEphemeris {
    fn state(&self, body: Body, et: Et) -> Result<StateVector, EphemerisError> {
        if et.0 > 1e9 {
            return Err(EphemerisError::AnalyticOutOfRange);
        }
        match body {
            Body::EarthMoonBarycenter => Ok(StateVector {
                r: Vec3::new(0.0, 0.0, 0.0),
                v: Vec3::new(0.0, 30e3, 0.0),
            }),
            Body::Mars => Ok(StateVector {
                r: Vec3::new(1e11, 0.0, 0.0),
                v: Vec3::new(0.0, -10e3, 0.0),
            }),
            _ => Err(EphemerisError::AnalyticUnsupportedBody),
        }
    }
    fn valid_from(&self) -> Et {
        Et(-1e9)
    }
    fn valid_until(&self) -> Et {
        Et(1e9)
    }
}

fn request(hours: f64, max_g: f64) -> TripRequest {
    TripRequest {
        origin: Body::EarthMoonBarycenter,
        target: Body::Mars,
        depart: Et(0.0),
        arrive: Et(0.0) + HOUR * hours,
        max_acceleration: MetersPerSecondSquared::from_g(max_g),
        exhaust_velocity: Some(MetersPerSecond::from_km_per_s(2000.0)),
    }
}

#[test]
fn geometry_and_light_time() {
    let plan = plan_trip(&FixedEphemeris, request(72.0, 1.0)).expect("plan");
    assert_eq!(plan.duration.0, 72.0 * 3600.0);
    assert_eq!(plan.distance.0, 1e11);
    assert_eq!(plan.distance_now.0, 1e11);
    // 1e11 m / 299 792 458 m/s = 333.564 095 198 s
    assert_near(plan.light_time_now.0, 333.564_095_198, 1e-9);
    // |(0, -10, 0) - (0, 30, 0)| km/s = 40 km/s
    assert_near(plan.orbital_speed_difference.0, 40e3, 1e-9);
}

#[test]
fn recommended_profile_burns_at_the_limit() {
    let plan = plan_trip(&FixedEphemeris, request(72.0, 1.0)).expect("plan");
    let p = plan.recommended.expect("feasible at 1 g");
    // t_b = (T - sqrt(T^2 - 4 d / a)) / 2 with T = 259 200 s, d = 1e11 m, a = 9.80665 m/s^2
    //     = 48 365.784 s; delta_v = 2 a t_b = 948.613 km/s; coast = T - 2 t_b = 162 468.432 s
    assert_rel(p.acceleration.0, 9.806_65, 1e-15);
    assert_rel(p.burn_time.0, 48_365.783_870, 1e-9);
    assert_rel(p.delta_v.0, 948_612.628_78, 1e-9);
    assert_rel(p.coast_time.0, 162_468.432_26, 1e-9);
    // Brachistochrone at 1 g: T = 2 sqrt(d / a) = 201 961.998 s
    assert_rel(plan.fastest_duration.0, 201_961.997_71, 1e-9);
}

#[test]
fn travel_triangle_lists_continuous_then_limits_above_minimum() {
    let plan = plan_trip(&FixedEphemeris, request(72.0, 1.0)).expect("plan");
    // a_min = 4 d / T^2 = 5.953 742 m/s^2 = 0.607 g, so 0.5 g is left out.
    let rows: Vec<f64> = plan
        .triangle
        .iter()
        .map(|r| r.acceleration.as_g())
        .collect();
    assert_eq!(rows.len(), 4);
    assert_rel(rows[0], 0.607_112_705, 1e-8);
    assert!(plan.triangle[0].continuous);
    assert_eq!(&rows[1..], &[1.0, 2.0, 3.0]);
    assert!(plan.triangle[1..].iter().all(|r| !r.continuous));
    // Continuous acceleration has no coast phase.
    let c = plan.triangle[0].profile.expect("feasible");
    assert!(c.coast_time.0.abs() < 1e-6);
    // The row at the limit is the recommended profile.
    assert_eq!(plan.triangle[1].profile, plan.recommended);
}

#[test]
fn arrival_too_early_is_a_plan_not_an_error() {
    // 20 h needs a_min = 4e11 / 72 000^2 = 77.16 m/s^2 = 7.87 g
    let plan = plan_trip(&FixedEphemeris, request(20.0, 3.0)).expect("plan");
    assert!(plan.recommended.is_err());
    assert_rel(plan.triangle[0].acceleration.0, 77.160_493_827, 1e-9);
    assert_eq!(plan.triangle.len(), 1);
}

#[test]
fn invalid_requests_are_errors() {
    let mut r = request(72.0, 1.0);
    r.target = Body::EarthMoonBarycenter;
    assert_eq!(plan_trip(&FixedEphemeris, r), Err(TripError::SameBody));

    let mut r = request(72.0, 1.0);
    r.arrive = r.depart;
    assert_eq!(
        plan_trip(&FixedEphemeris, r),
        Err(TripError::ArrivalNotAfterDeparture)
    );

    let mut r = request(72.0, 1.0);
    r.depart = Et(2e9);
    r.arrive = Et(2e9) + HOUR;
    assert_eq!(
        plan_trip(&FixedEphemeris, r),
        Err(TripError::Ephemeris(EphemerisError::AnalyticOutOfRange))
    );
}

#[test]
fn works_with_the_analytic_ephemeris() {
    // Same composition as by hand with the real ephemeris.
    let eph = AnalyticEphemeris;
    let mut r = request(72.0, 1.0);
    r.depart = Et(8.0e8);
    r.arrive = Et(8.0e8) + HOUR * 72.0;
    let plan = plan_trip(&eph, r).expect("plan");
    let o = eph.state(Body::EarthMoonBarycenter, r.depart).unwrap();
    let t = eph.state(Body::Mars, r.arrive).unwrap();
    assert_eq!(plan.distance, o.distance_to(&t));
}
