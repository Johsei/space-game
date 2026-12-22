//! Earth–Moon region (AP-12a): places and voyages. Expected values derived independently in
//! the comments (orbital mechanics by hand, the L1 force balance, the brachistochrone).

mod common;

use common::{assert_near, assert_rel, et_utc};
use sim::constants::{GM_EARTH, GM_MOON, OBLIQUITY_J2000, RAD_TO_DEG};
use sim::moon;
use sim::region::{
    FLIP_DURATION, Phase, Place, VoyageError, VoyageSpec, earth_rotation_angle, l1_gamma,
    plan_voyage,
};
use sim::{Et, MetersPerSecond, MetersPerSecondSquared, Seconds, Vec3};

fn depart() -> Et {
    et_utc(2027, 2, 19, 19, 30, 0.0)
}

/// Hochwacht: r = 6378.137 + 400 = 6778.137 km, v = sqrt(GM/r)
/// = sqrt(3.98600436e14 / 6.778137e6) = 7668.6 m/s, inclination 51.6°.
#[test]
fn hochwacht_is_a_circular_leo() {
    let s = Place::Hochwacht.state(depart());
    assert_near(s.r.norm(), 6_778_137.0, 1e-3);
    assert_near(s.v.norm(), 7_668.6, 0.1);
    assert_near(s.r.dot(s.v) / (s.r.norm() * s.v.norm()), 0.0, 1e-12);
    let h = s.r.cross(s.v);
    assert_near(libm::acos(h.z / h.norm()) * RAD_TO_DEG, 51.6, 1e-9);
    // Period 2π sqrt(r³/GM) = 5553.6 s: one period later the station is back.
    let period = 2.0
        * std::f64::consts::PI
        * (6_778_137.0_f64 * 6_778_137.0 * 6_778_137.0 / GM_EARTH).sqrt();
    assert_near(period, 5_553.6, 0.1);
    let later = Place::Hochwacht.state(depart() + Seconds(period));
    assert_near((later.r - s.r).norm(), 0.0, 1e-2);
}

/// Earth rotation angle at 2000-01-01 12:00 UT1 is 0.7790572732640 turns = 280.4606°
/// (IERS Conventions 2010, eq. 5.15). UTC 12:00 vs UT1 differs by 0.36 s here (0.0015°).
#[test]
fn earth_rotation_angle_at_j2000() {
    let era = earth_rotation_angle(et_utc(2000, 1, 1, 12, 0, 0.0));
    assert_near(era.0 * RAD_TO_DEG, 280.460_6, 0.002);
}

/// Ankerring: geostationary radius (GM/ω²)^(1/3) = 42,164.2 km in the equator plane, at
/// rotation angle + 10°.
#[test]
fn ankerring_is_geostationary_over_10_east() {
    let et = et_utc(2000, 1, 1, 12, 0, 0.0);
    let s = Place::Ankerring.state(et);
    assert_near(s.r.norm() / 1e3, 42_164.2, 0.1);
    assert_near(s.r.z, 0.0, 1e-6);
    assert_near(s.v.norm(), 3_074.7, 0.1); // ω r = 7.2921e-5 · 42,164.2 km
    let lon = libm::atan2(s.r.y, s.r.x) * RAD_TO_DEG;
    assert_near(libm::fmod(lon + 360.0, 360.0), 290.460_6, 0.002);
}

/// L1: in the co-rotating frame (unit distance and angular rate) gravity of Earth and Moon
/// and the centrifugal term cancel at distance 1 − γ from the Earth:
/// (1 − μ)/(1 − γ)² − μ/γ² = 1 − μ − γ. Known value γ ≈ 0.1509 (L1 ≈ 326,400 km from the
/// Earth at the mean distance 384,400 km).
#[test]
fn waage_sits_at_l1() {
    let mu = GM_MOON / (GM_EARTH + GM_MOON);
    let g = l1_gamma();
    assert_near(
        (1.0 - mu) / ((1.0 - g) * (1.0 - g)) - mu / (g * g),
        1.0 - mu - g,
        1e-12,
    );
    assert_near(g, 0.1509, 0.0005);
    let et = depart();
    let w = Place::Waage.state(et).r;
    let m = moon::geocentric_position(et);
    assert_near(w.norm() / m.norm(), 1.0 - g, 1e-12);
    assert_near(w.cross(m).norm() / (w.norm() * m.norm()), 0.0, 1e-12);
}

/// Selene: r = 1737.4 + 100 = 1837.4 km around the Moon, v = sqrt(4.9028e12 / 1.8374e6)
/// = 1633.5 m/s, orbit plane contains the ecliptic pole (normal = J2000 x axis).
#[test]
fn selene_is_a_polar_low_lunar_orbit() {
    let et = depart();
    let s = Place::Selene.state(et);
    let m = moon::geocentric_state(et);
    let (r, v) = (s.r - m.r, s.v - m.v);
    assert_near(r.norm(), 1_837_400.0, 1e-3);
    assert_near(v.norm(), (GM_MOON / 1_837_400.0).sqrt(), 1e-6);
    assert_near(v.norm(), 1_633.5, 0.1);
    let normal = r.cross(v);
    assert_near(normal.y.abs() + normal.z.abs(), 0.0, 1e-3 * normal.norm());
    let pole = Vec3::new(0.0, -libm::sin(OBLIQUITY_J2000), libm::cos(OBLIQUITY_J2000));
    assert_near(normal.dot(pole), 0.0, 1e-6 * normal.norm());
}

/// Acceptance AP-12a: Hochwacht → Selene at 0.1 g. With the turnaround coast t_f = 600 s,
/// d = a·t_b·(t_b + t_f) and T = 2 t_b + t_f, so T = sqrt(t_f² + 4 d / a) (without t_f the
/// brachistochrone 2 sqrt(d/a)). Hand estimate: d lies between 356,400 − 6,800 − 1,800
/// ≈ 348,000 km (perigee, stations on the near sides) and 406,700 + 6,800 + 1,800 ≈ 415,000 km
/// (apogee, far sides), so T is between 10.47 h and 11.43 h.
#[test]
fn hochwacht_to_selene_at_0_1_g_matches_the_brachistochrone() {
    let a = MetersPerSecondSquared::from_g(0.1);
    let v = plan_voyage(
        Place::Hochwacht,
        Place::Selene,
        depart(),
        VoyageSpec::Fastest { acceleration: a },
        Some(MetersPerSecond::from_km_per_s(2_000.0)),
    )
    .expect("feasible");
    let t = v.profile.duration.0;
    // Independent: the distance between the places at departure and arrival.
    let start = Place::Hochwacht.state(depart()).r;
    let end = Place::Selene.state(v.arrive()).r;
    let d = (end - start).norm();
    let tf = FLIP_DURATION.0;
    assert_near(t, (tf * tf + 4.0 * d / a.0).sqrt(), 1e-3);
    assert!((10.4..11.5).contains(&(t / 3600.0)), "{} h", t / 3600.0);
    // The pure brachistochrone is shorter, by less than t_f.
    let brachistochrone = 2.0 * (d / a.0).sqrt();
    assert!(t > brachistochrone && t - brachistochrone < tf);
    assert_near(v.profile.coast_time.0, tf, 1e-6);
    assert_near(v.profile.acceleration.0, a.0, 1e-9 * a.0);
    // delta-v = a (T - t_f) ≈ 38.5 km/s, propellant ≈ 1.9 % at v_e = 2000 km/s.
    assert_rel(v.profile.delta_v.0, a.0 * (t - tf), 1e-9);
}

#[test]
fn ship_position_along_the_voyage() {
    let a = MetersPerSecondSquared::from_g(0.3);
    let v = plan_voyage(
        Place::Ankerring,
        Place::Waage,
        depart(),
        VoyageSpec::Fastest { acceleration: a },
        None,
    )
    .expect("feasible");
    let d = v.profile.distance.0;

    let before = v.fix(depart() - Seconds(60.0));
    assert_eq!(before.phase, Phase::Docked);
    assert_eq!(
        before.state,
        Place::Ankerring.state(depart() - Seconds(60.0))
    );

    let at_start = v.fix(depart());
    assert_eq!(at_start.phase, Phase::Burn);
    assert_near((at_start.state.r - v.start).norm(), 0.0, 1e-6);

    // Half an hour in: s = a t² / 2.
    let fix = v.fix(depart() + Seconds(1800.0));
    assert_eq!(fix.phase, Phase::Burn);
    // The acceleration of a fastest voyage equals the requested one to ~1e-11 (search).
    assert_rel(fix.flown.0, 0.5 * a.0 * 1800.0 * 1800.0, 1e-9);
    assert_rel(fix.state.v.norm(), a.0 * 1800.0, 1e-9);

    // The coast is exactly the turnaround.
    assert_eq!(v.fix(v.burn_end() + Seconds(1.0)).phase, Phase::Flip);
    // Midpoint of the voyage lies in the turnaround, half the distance flown.
    let mid = v.depart + v.profile.duration * 0.5;
    assert_near(v.fix(mid).flown.0, 0.5 * d, 1e-6 * d);

    let braking = v.fix(v.arrive() - Seconds(600.0));
    assert_eq!(braking.phase, Phase::Braking);
    assert_near(braking.flown.0, d - 0.5 * a.0 * 600.0 * 600.0, 1e-6 * d);
    assert!(braking.acceleration.0 < 0.0);

    let after = v.fix(v.arrive());
    assert_eq!(after.phase, Phase::Arrived);
    assert_eq!(after.state, Place::Waage.state(v.arrive()));
    assert_near(
        (v.fix(v.arrive() - Seconds(1e-3)).state.r - v.end).norm(),
        0.0,
        1.0,
    );
}

#[test]
fn arrive_at_burns_and_coasts() {
    let a = MetersPerSecondSquared::from_g(0.2);
    let arrive = depart() + Seconds::from_hours(20.0);
    let v = plan_voyage(
        Place::Selene,
        Place::Hochwacht,
        depart(),
        VoyageSpec::ArriveAt {
            arrive,
            acceleration: a,
        },
        None,
    )
    .expect("feasible");
    assert_eq!(v.arrive(), arrive);
    assert!(v.profile.coast_time.0 > 3600.0);
    assert_near(
        v.fix(v.depart + Seconds::from_hours(10.0)).acceleration.0,
        0.0,
        0.0,
    );

    let early = plan_voyage(
        Place::Selene,
        Place::Hochwacht,
        depart(),
        VoyageSpec::ArriveAt {
            arrive: depart() + Seconds::from_hours(2.0),
            acceleration: a,
        },
        None,
    );
    let Err(VoyageError::ArrivalTooEarly { needed, limit }) = early else {
        panic!("expected ArrivalTooEarly, got {early:?}");
    };
    assert!(needed.0 > limit.0);
}

#[test]
fn invalid_voyages() {
    let spec = VoyageSpec::Fastest {
        acceleration: MetersPerSecondSquared::from_g(1.0),
    };
    assert_eq!(
        plan_voyage(Place::Waage, Place::Waage, depart(), spec, None),
        Err(VoyageError::SamePlace)
    );
    let zero = VoyageSpec::Fastest {
        acceleration: MetersPerSecondSquared::ZERO,
    };
    assert_eq!(
        plan_voyage(Place::Waage, Place::Selene, depart(), zero, None),
        Err(VoyageError::InvalidAcceleration)
    );
}

/// Fastest voyages between every pair: the arrival is consistent with the moving target, and
/// the same input gives the same bits.
#[test]
fn all_pairs_are_consistent_and_deterministic() {
    let a = MetersPerSecondSquared::from_g(0.15);
    for from in Place::ALL {
        for to in Place::ALL.into_iter().filter(|&p| p != from) {
            let plan = || {
                plan_voyage(
                    from,
                    to,
                    depart(),
                    VoyageSpec::Fastest { acceleration: a },
                    None,
                )
                .expect("feasible")
            };
            let v = plan();
            assert_eq!(v, plan());
            let d = (to.state(v.arrive()).r - from.state(depart()).r).norm();
            let tf = FLIP_DURATION.0;
            assert_near(v.profile.duration.0, (tf * tf + 4.0 * d / a.0).sqrt(), 1e-3);
            for k in 0..=20 {
                let et = depart() + v.profile.duration * (f64::from(k) / 20.0);
                assert_eq!(v.fix(et), v.fix(et));
            }
        }
    }
}
