//! Voyages in the start region (AP-12a): durations, phases, positions, determinism.

mod common;

use common::{DAY, HOUR, assert_rel};
use sim::constants::G0;
use sim::places::{Place, place_state};
use sim::planner::Infeasible;
use sim::time::{UtcDateTime, utc_to_et};
use sim::voyage::{FLIP_DURATION, Phase, VoyageError, plan_fastest_voyage, plan_voyage};
use sim::{Et, MetersPerSecond, MetersPerSecondSquared, Seconds};

fn depart() -> Et {
    utc_to_et(&UtcDateTime::new(2026, 12, 1, 18, 0, 0.0))
}

const VE: Option<MetersPerSecond> = Some(MetersPerSecond(2_000e3));

fn g(x: f64) -> MetersPerSecondSquared {
    MetersPerSecondSquared::from_g(x)
}

#[test]
fn hochwacht_to_selene_at_a_tenth_g_is_the_brachistochrone() {
    let v = plan_fastest_voyage(Place::Hochwacht, Place::Selene, depart(), g(0.1), VE).unwrap();
    let t = v.duration().0;
    // Independent brachistochrone: T = 2 √(d / a) with d = |r_selene(arrival) − r_hochwacht
    // (departure)|, recomputed here from the place states. Tolerance 1e-11: the duration is
    // the difference of two et values near 8.5e8 s, which f64 resolves to ~1.2e-7 s (3e-12).
    let d = (place_state(Place::Selene, v.arrive).0.r
        - place_state(Place::Hochwacht, depart()).0.r)
        .norm();
    let a = 0.1 * G0;
    assert_rel(t, 2.0 * (d / a).sqrt(), 1e-11);
    // Burn half the time each way, no coast; Δv = a T, peak speed a T / 2.
    let p = v.profile;
    assert_rel(p.burn_time.0, t / 2.0, 1e-9);
    assert!(p.coast_time.0.abs() < 1e-6);
    assert_rel(p.delta_v.0, a * t, 1e-9);
    assert_rel(p.peak_speed.0, a * t / 2.0, 1e-9);
    // Plausible range: Moon 356 000–407 000 km from the Earth, ± the two orbit radii
    // (6 778 + 1 837 km): T between 2 √(347 385 km / a) = 10.46 h and
    // 2 √(415 615 km / a) = 11.44 h.
    assert!((10.46..11.44).contains(&(t / 3600.0)), "{} h", t / 3600.0);
}

#[test]
fn phases_follow_each_other_with_flip_before_braking() {
    // 30 h to Waage at 0.1 g: burn, long coast, flip, braking.
    let v = plan_voyage(
        Place::Hochwacht,
        Place::Waage,
        depart(),
        depart() + HOUR * 30.0,
        g(0.1),
        VE,
    )
    .unwrap();
    let [burn_end, flip_start, braking_start] = v.milestones();
    assert_rel((braking_start - flip_start).0, FLIP_DURATION.0, 1e-12);
    let phase = |et: Et| v.ship_at(et).phase;
    assert_eq!(phase(depart() - Seconds(1.0)), Phase::Docked);
    assert_eq!(phase(depart()), Phase::Accelerating);
    assert_eq!(phase(burn_end - Seconds(1.0)), Phase::Accelerating);
    assert_eq!(phase(burn_end), Phase::Coasting);
    assert_eq!(phase(flip_start - Seconds(1.0)), Phase::Coasting);
    assert_eq!(phase(flip_start), Phase::Flip);
    assert_eq!(phase(braking_start), Phase::Braking);
    assert_eq!(phase(v.arrive - Seconds(1.0)), Phase::Braking);
    assert_eq!(phase(v.arrive), Phase::Arrived);
    // Phase boundaries are reported.
    let s = v.ship_at(burn_end + Seconds(10.0));
    assert_eq!(
        (s.phase_start, s.phase_end),
        (Some(burn_end), Some(flip_start))
    );
    assert_eq!(v.ship_at(depart() - Seconds(1.0)).phase_end, Some(depart()));
    assert_eq!(v.ship_at(v.arrive).phase_end, None);
}

#[test]
fn positions_are_continuous_and_velocity_is_their_derivative() {
    let v = plan_voyage(
        Place::Ankerring,
        Place::Selene,
        depart(),
        depart() + DAY,
        g(0.2),
        VE,
    )
    .unwrap();
    // Departure at the origin, arrival at the target.
    assert_eq!(v.ship_at(depart()).state.0.r, v.start);
    let before = v.ship_at(v.arrive - Seconds(1e-3)).state.0.r;
    assert!((before - place_state(Place::Selene, v.arrive).0.r).norm() < 1.0);
    // Velocity: a central difference of the position (1 s) agrees within a·(1 s)²/… ≈ mm/s,
    // except across a phase boundary.
    let [burn_end, _, braking_start] = v.milestones();
    for frac in [0.01, 0.05, 0.3, 0.5, 0.8, 0.97, 0.995] {
        let et = depart() + v.duration() * frac;
        if (et - burn_end).0.abs() < 2.0 || (et - braking_start).0.abs() < 2.0 {
            continue;
        }
        let s = v.ship_at(et).state.0;
        let fd =
            (v.ship_at(et + Seconds(1.0)).state.0.r - v.ship_at(et - Seconds(1.0)).state.0.r) / 2.0;
        assert!((fd - s.v).norm() < 1e-3, "at {frac}: {:?} vs {:?}", fd, s.v);
    }
    // Speed at the end of the first burn is the peak speed.
    assert_rel(
        v.ship_at(burn_end).state.0.v.norm(),
        v.profile.peak_speed.0,
        1e-12,
    );
}

#[test]
fn rejected_voyages_say_why() {
    let d = depart();
    assert_eq!(
        plan_voyage(Place::Selene, Place::Selene, d, d + HOUR, g(1.0), VE),
        Err(VoyageError::SamePlace)
    );
    assert_eq!(
        plan_voyage(Place::Selene, Place::Waage, d, d, g(1.0), VE),
        Err(VoyageError::ArrivalNotAfterDeparture)
    );
    // Hochwacht → Selene in 2 h needs a_min = 4 d / T² ≈ 4 · 380 000 km / (7 200 s)² ≈ 3 g.
    match plan_voyage(
        Place::Hochwacht,
        Place::Selene,
        d,
        d + HOUR * 2.0,
        g(1.0),
        VE,
    ) {
        Err(VoyageError::Infeasible(Infeasible::ArrivalTooEarly { needed, limit })) => {
            assert!((2.5..3.5).contains(&needed.as_g()), "{}", needed.as_g());
            assert_eq!(limit, g(1.0));
        }
        other => panic!("{other:?}"),
    }
}

#[test]
fn ship_position_is_deterministic() {
    let v = plan_fastest_voyage(Place::Waage, Place::Hochwacht, depart(), g(0.3), VE).unwrap();
    let w = plan_fastest_voyage(Place::Waage, Place::Hochwacht, depart(), g(0.3), VE).unwrap();
    assert_eq!(v, w);
    for i in 0..100 {
        let et = depart() + Seconds(f64::from(i) * 613.0);
        assert_eq!(v.ship_at(et), w.ship_at(et));
    }
}
