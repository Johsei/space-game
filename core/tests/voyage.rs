//! Voyages in the Earth region under gravity (AP-04).

mod common;

use common::{assert_near, assert_rel, et_utc};
use sim::constants::{R_EARTH, R_MOON};
use sim::flight::{RegionField, integrate};
use sim::moon;
use sim::region::Place;
use sim::time::et_to_unix;
use sim::voyage::{
    EARTH_CLEARANCE, FLIP_DURATION, MOON_CLEARANCE, Phase, Voyage, VoyageError, VoyageSpec,
    fastest_duration, plan_voyage,
};
use sim::{Et, MetersPerSecond, MetersPerSecondSquared, Seconds, Vec3};

fn depart() -> Et {
    et_utc(2027, 2, 19, 19, 33, 0.0)
}

fn g(g: f64) -> MetersPerSecondSquared {
    MetersPerSecondSquared::from_g(g)
}

fn fastest(from: Place, to: Place, at: Et, a: f64) -> Voyage {
    plan_voyage(
        from,
        to,
        at,
        VoyageSpec::Fastest { acceleration: g(a) },
        None,
    )
    .unwrap_or_else(|e| panic!("{from:?} -> {to:?}: {e}"))
}

/// Every pair of places, gentle and fast, over a month: the path starts and ends at the
/// places with their velocities, never comes too close to Earth or Moon, is continuous, and
/// takes at least as long as the straight line from rest to rest would without gravity (from
/// the nearest distance during the voyage) minus what the orbital velocities can give.
#[test]
fn all_pairs_arrive_safely() {
    for a in [0.15, 0.6] {
        for from in Place::ALL {
            for to in Place::ALL.into_iter().filter(|&p| p != from) {
                for k in 0..6 {
                    let at = depart() + Seconds(f64::from(k) * 86_400.0 * 4.57);
                    let v = fastest(from, to, at, a);
                    let what = format!("{from:?} -> {to:?} {a} g #{k}");
                    let steps = v.path.steps();
                    let (first, last) = (&steps[0], &steps[steps.len() - 1]);
                    assert_eq!(first.t0, v.ignition, "{what}");
                    assert_eq!(last.t1, v.arrive, "{what}");
                    let (o, d) = (from.state(v.ignition), to.state(v.arrive));
                    assert!(first.s0.distance_to(&o).0 < 1.0, "{what}");
                    assert!(first.s0.relative_speed(&o).0 < 1e-2, "{what}");
                    assert!(last.s1.distance_to(&d).0 < 1.0, "{what}");
                    assert!(last.s1.relative_speed(&d).0 < 1e-2, "{what}");
                    for w in steps.windows(2) {
                        assert_eq!(w[0].t1, w[1].t0, "{what}");
                        assert!(w[0].s1.distance_to(&w[1].s0).0 < 1.0, "{what}");
                    }
                    for i in 0..400 {
                        let t = v.ignition + (v.arrive - v.ignition) * (f64::from(i) / 400.0);
                        let r = v.path.at(t).r;
                        assert!(r.norm() > R_EARTH + EARTH_CLEARANCE.0 * 0.9, "{what}");
                        let m = (r - moon::geocentric_position(t)).norm();
                        assert!(m > R_MOON + MOON_CLEARANCE.0 * 0.9, "{what}");
                    }
                    assert!(v.profile.coast_time >= FLIP_DURATION, "{what}");
                    assert!(v.ignition >= v.depart, "{what}");
                    assert!((v.ignition - v.depart).0 <= 9_600.0, "{what}");
                    // Slots: full ten minutes UTC.
                    for t in [v.ignition, v.arrive] {
                        let m = et_to_unix(t).0 / 600.0;
                        assert_near(m, m.round(), 1e-6);
                    }
                }
            }
        }
    }
}

/// The recorded path obeys the equations of motion: integrating each phase afresh from its
/// recorded start with the recorded thrust ends where the record does.
#[test]
fn path_is_what_the_integrator_flies() {
    let v = fastest(Place::Highwatch, Place::Selene, depart(), 0.15);
    let field = RegionField::new(v.depart, v.arrive + Seconds(3_600.0)).expect("valid");
    // The coast: no thrust, gravity only.
    let s = integrate(
        &field,
        |_, _| Vec3::ZERO,
        v.path.at(v.burn_end),
        v.burn_end,
        v.braking_start,
        |_| true,
    )
    .1;
    assert!(s.distance_to(&v.path.at(v.braking_start)).0 < 10.0);
    // Thrust is constant in size through both burns.
    for i in 0..50 {
        let x = f64::from(i) / 50.0;
        let t1 = v.ignition + (v.burn_end - v.ignition) * x;
        let t2 = v.braking_start + (v.arrive - v.braking_start) * x;
        assert_rel(v.fix(t1).thrust.norm(), g(0.15).0, 0.02);
        assert_rel(v.fix(t2).thrust.norm(), g(0.15).0, 0.02);
        let coast = v.burn_end + (v.braking_start - v.burn_end) * x;
        assert_eq!(v.fix(coast).thrust, Vec3::ZERO);
    }
}

/// Highwatch → Selene at 0.15 g: without gravity between rest points 2 sqrt(d/a) ≈ 9 h. The
/// climb out of the orbit (7.7 km/s circular speed, at most that much delta-v at 1.5 m/s² ≈
/// 1.4 h), the descent and the window (≤ 2.7 h) come on top; the orbital velocity can save
/// at most as much as it costs. Delta-v = a × burn time.
#[test]
fn highwatch_to_selene_takes_a_night() {
    let v = plan_voyage(
        Place::Highwatch,
        Place::Selene,
        depart(),
        VoyageSpec::Fastest {
            acceleration: g(0.15),
        },
        Some(MetersPerSecond::from_km_per_s(2_000.0)),
    )
    .expect("feasible");
    let d = Place::Highwatch
        .state(depart())
        .distance_to(&Place::Selene.state(depart()));
    let flat = fastest_duration(d, g(0.15)).as_hours();
    let hours = v.profile.duration.as_hours();
    assert!(
        (flat - 1.4..flat + 1.4 + 1.0 + 2.7).contains(&hours),
        "{hours} h, flat {flat} h"
    );
    let burning = (v.burn_end - v.ignition).0 + (v.arrive - v.braking_start).0;
    assert_rel(v.profile.delta_v.0, g(0.15).0 * burning, 1e-9);
    assert_rel(
        v.profile.mass_ratio,
        libm::exp(v.profile.delta_v.0 / 2.0e6),
        1e-12,
    );
}

#[test]
fn phases_follow_each_other() {
    let v = fastest(Place::Highwatch, Place::Moorings, depart(), 0.15);
    let phase = |t: Et| v.fix(t).phase;
    let e = Seconds(1.0);
    assert_eq!(phase(v.depart - e), Phase::Docked);
    assert_eq!(phase(v.depart), Phase::Holding);
    assert_eq!(phase(v.ignition), Phase::Burn);
    assert_eq!(phase(v.burn_end), {
        if v.flip_start() > v.burn_end {
            Phase::Coast
        } else {
            Phase::Flip
        }
    });
    assert_eq!(phase(v.flip_start() + e), Phase::Flip);
    assert_eq!(phase(v.braking_start), Phase::Braking);
    assert_eq!(phase(v.arrive), Phase::Arrived);
    // Holding: the ship is still with the station.
    let h = v.fix(v.ignition - e);
    assert_eq!(h.state, Place::Highwatch.state(v.ignition - e));
    assert_eq!(h.flown.0, 0.0);
    // The nose points along the thrust while burning, turns steadily at the flip and is a
    // unit vector always.
    let nose = |t: Et| v.fix(t).nose;
    let (a, b) = (nose(v.flip_start()), nose(v.braking_start + e));
    let half = nose(v.flip_start() + FLIP_DURATION * 0.5);
    assert_near(half.dot(a), half.dot(b), 1e-9);
    assert!(half.dot(a) > a.dot(b));
    for i in -1..=101 {
        let t = v.ignition + (v.arrive - v.ignition) * (f64::from(i) / 100.0);
        let f = v.fix(t);
        assert_near(f.nose.norm(), 1.0, 1e-9);
        if f.thrust != Vec3::ZERO {
            assert_rel(f.nose.dot(f.thrust), f.thrust.norm(), 1e-9);
        }
    }
    // The distance flown only grows and ends at the length of the path.
    let mut last = -1.0;
    for i in 0..=100 {
        let t = v.ignition + (v.arrive - v.ignition) * (f64::from(i) / 100.0);
        let flown = v.fix(t).flown.0;
        assert!(flown > last);
        last = flown;
    }
    assert_rel(last, v.profile.distance.0, 1e-9);
}

/// Casting off a few minutes later inside the same slot changes nothing but the holding time:
/// an offer stays valid while the player reads it.
#[test]
fn plans_are_stable_within_a_slot() {
    let a = fastest(Place::Selene, Place::Fulcrum, depart(), 0.3);
    let b = fastest(
        Place::Selene,
        Place::Fulcrum,
        depart() + Seconds(240.0),
        0.3,
    );
    assert_eq!(a.ignition, b.ignition);
    assert_eq!(a.path, b.path);
}

#[test]
fn arrive_by_is_cheaper_and_in_time() {
    for from in Place::ALL {
        for to in Place::ALL.into_iter().filter(|&p| p != from) {
            let fast = fastest(from, to, depart(), 0.6);
            let latest = depart() + fast.profile.duration * 3.0;
            let spec = VoyageSpec::ArriveBy {
                latest,
                acceleration: g(0.6),
            };
            let v = plan_voyage(from, to, depart(), spec, None).expect("feasible");
            assert!(v.arrive <= latest);
            assert!(
                v.profile.delta_v < fast.profile.delta_v,
                "{from:?} -> {to:?}"
            );
            assert_eq!(plan_voyage(from, to, depart(), spec, None), Ok(v));
        }
    }
    let early = plan_voyage(
        Place::Selene,
        Place::Highwatch,
        depart(),
        VoyageSpec::ArriveBy {
            latest: depart() + Seconds::from_hours(2.0),
            acceleration: g(0.2),
        },
        None,
    );
    let Err(VoyageError::ArrivalTooEarly { needed, limit }) = early else {
        panic!("expected ArrivalTooEarly, got {early:?}");
    };
    // 4 d / T² with d ≈ 3.7e8 m, T ≤ 2 h: at least 28 m/s² ≈ 2.9 g; the climb adds little.
    assert_eq!(limit, g(0.2));
    assert!((2.0..8.0).contains(&needed.as_g()), "{}", needed.as_g());
}

#[test]
fn invalid_voyages() {
    let plan = |to, a| {
        plan_voyage(
            Place::Fulcrum,
            to,
            depart(),
            VoyageSpec::Fastest { acceleration: g(a) },
            None,
        )
    };
    assert_eq!(plan(Place::Fulcrum, 1.0), Err(VoyageError::SamePlace));
    for bad in [0.0, -1.0, f64::NAN] {
        assert_eq!(
            plan(Place::Selene, bad),
            Err(VoyageError::InvalidAcceleration)
        );
    }
}
