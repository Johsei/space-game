//! The trial fight (AP-15). Expected values come from kinematics and geometry; the balance is
//! checked with pilots of different skill.

use sim::Vec3;
use sim::bots::instinct;
use sim::combat::{
    BOOST, CRUISE, Controls, DECOYS, DURATION, Happening, Lock, Outcome, SPRINT, State, lead,
    level, time_to_go,
};
use sim::pilot::{Attitude, STEP};

fn run(s: &mut State, c: &Controls, seconds: f64) {
    for _ in 0..(seconds / STEP.0).round() as u32 {
        s.step(&[*c]);
    }
}

fn fight(seed: u32, pilot: impl Fn(&State) -> Controls) -> State {
    let mut s = State::new(seed);
    while s.crafts[0].outcome == Outcome::Fighting {
        let c = pilot(&s);
        s.step(&[c]);
    }
    s
}

fn pilot(s: &State) -> Controls {
    instinct(s, 0)
}

#[test]
fn full_thrust_accelerates_as_named() {
    let mut s = State::new(1);
    let c = Controls {
        boost: true,
        ..Controls::default()
    };
    run(&mut s, &c, 2.0);
    // v = v0 + a t, x = v0 t + a t²/2 (plus half a step of the scheme used)
    assert!((s.crafts[0].ship.v.x - (CRUISE + 2.0 * BOOST)).abs() < 1e-6);
    let x = CRUISE * 2.0 + BOOST * 2.0;
    assert!(
        (s.crafts[0].ship.r.x - x).abs() < BOOST * 2.0 * STEP.0,
        "{}",
        s.crafts[0].ship.r.x
    );
    assert!((s.crafts[0].ship.spent.0 - 2.0 * BOOST).abs() < 1e-6);
}

#[test]
fn the_ship_ends_up_moving_where_the_nose_points() {
    let mut s = State::new(1);
    let turn = Controls {
        yaw: 1.0,
        ..Controls::default()
    };
    run(&mut s, &turn, 1.2);
    run(&mut s, &Controls::default(), 1.5);
    let nose = s.crafts[0].ship.attitude.nose();
    // Turned right, that is towards +z, by a good part of a right angle, and still level.
    assert!(nose.z > 0.5 && nose.y.abs() < 0.02, "{nose:?}");
    run(&mut s, &Controls::default(), 0.2);
    assert!(s.crafts[0].ship.v.dot(nose) / s.crafts[0].ship.v.norm() > 0.8);
}

#[test]
fn drifting_keeps_the_course() {
    let mut s = State::new(1);
    let c = Controls {
        yaw: 1.0,
        drift: true,
        ..Controls::default()
    };
    run(&mut s, &c, 2.0);
    assert!(s.crafts[0].ship.attitude.nose().x < 0.3);
    assert_eq!(s.crafts[0].ship.v, Vec3::new(CRUISE, 0.0, 0.0));
}

#[test]
fn a_loop_goes_over_the_top() {
    let mut s = State::new(1);
    let c = Controls {
        pitch: 1.0,
        ..Controls::default()
    };
    let (mut top, mut back) = (false, false);
    for _ in 0..(7.0 / STEP.0) as u32 {
        s.step(&[c]);
        let nose = s.crafts[0].ship.attitude.nose();
        assert!(
            nose.z.abs() < 0.05,
            "leaves the plane of the loop: {nose:?}"
        );
        top |= nose.y > 0.99;
        back |= top && nose.x < -0.99;
    }
    assert!(back);
}

#[test]
fn level_axes_are_at_right_angles() {
    for (nose, roll) in [
        (Vec3::new(1.0, 0.0, 0.0), 0.4),
        (Vec3::new(0.6, 0.8, 0.0), 1.0),
        (Vec3::new(0.0, 1.0, 0.0), 2.0),
        (Vec3::new(0.0, -0.28, 0.96), 3.0),
    ] {
        let a = Attitude::facing(nose).times(Attitude::about(Vec3::new(1.0, 0.0, 0.0), roll));
        let (up, right) = level(a, Vec3::new(0.0, 1.0, 0.0));
        assert!((up.norm() - 1.0).abs() < 1e-9 && (right.norm() - 1.0).abs() < 1e-9);
        assert!(up.dot(nose).abs() < 1e-9 && (nose.cross(up) - right).norm() < 1e-9);
    }
}

#[test]
fn aiming_ahead_meets_the_target() {
    let (r, v) = (
        Vec3::new(1_000.0, 200.0, -300.0),
        Vec3::new(-50.0, 120.0, 30.0),
    );
    let (p, t) = lead(r, v, 900.0).expect("in reach");
    assert!((p - (r + v * t)).norm() < 1e-9);
    assert!((p.norm() - 900.0 * t).abs() < 1e-6);
    // Something faster than the round, flying away, is never met.
    assert!(
        lead(
            Vec3::new(1_000.0, 0.0, 0.0),
            Vec3::new(1_000.0, 0.0, 0.0),
            900.0
        )
        .is_none()
    );
    // 600 m away, closing at 300 m/s: two seconds.
    let t = time_to_go(Vec3::new(600.0, 0.0, 0.0), Vec3::new(-300.0, 0.0, 0.0));
    assert!((t.expect("comes closer") - 2.0).abs() < 1e-12);
}

#[test]
fn the_crew_cannot_bear_full_thrust_forever() {
    let mut s = State::new(1);
    let c = Controls {
        boost: true,
        drift: true, // without a top speed to stop at
        ..Controls::default()
    };
    let mut lasted = 0.0;
    while !s.crafts[0].ship.exhausted {
        s.step(&[c]);
        lasted += STEP.0;
        assert!(lasted < 15.0);
    }
    // (5.10 - 3) g * 0.055 per second: full after 8.7 s.
    assert!((lasted - 8.7).abs() < 0.1, "{lasted}");
    s.step(&[c]);
    assert!(s.crafts[0].ship.thrust.norm() < BOOST);
    run(&mut s, &Controls::default(), 7.0);
    assert!(!s.crafts[0].ship.exhausted);
}

#[test]
fn a_decoy_counts_once_per_press() {
    let mut s = State::new(3);
    let c = Controls {
        decoy: true,
        ..Controls::default()
    };
    run(&mut s, &c, 1.0);
    assert_eq!(s.crafts[0].ship.decoys, DECOYS - 1);
    assert_eq!(s.decoys.len(), 1);
}

#[test]
fn decoys_lead_missiles_astray() {
    let mut astray = 0;
    let mut all = 0;
    for seed in 0..60 {
        let mut s = State::new(seed);
        while s
            .missiles
            .first()
            .is_none_or(|m| (m.r - s.crafts[0].ship.r).norm() > 2_500.0)
        {
            s.step(&[Controls::default()]);
        }
        all += s.missiles.len();
        s.step(&[Controls {
            decoy: true,
            ..Controls::default()
        }]);
        astray += s
            .missiles
            .iter()
            .filter(|m| matches!(m.lock, Lock::Decoy(_)))
            .count();
    }
    // 65 in 100, give or take three standard deviations of 120 draws (13).
    let share = astray as f64 / all as f64;
    assert!((share - 0.65).abs() < 0.14, "{share}");
}

#[test]
fn doing_nothing_loses_and_flying_well_wins() {
    let (mut idle, mut good, mut drones) = (0, 0, 0);
    for seed in 0..40 {
        let s = fight(seed, |_| Controls::default());
        idle += u32::from(s.crafts[0].outcome == Outcome::Survived);
        assert!(s.crafts[0].tally.missiles_hit > 0 || s.crafts[0].ship.hull < 1.0);
        let s = fight(seed, pilot);
        good += u32::from(s.crafts[0].outcome == Outcome::Survived);
        drones += s.crafts[0].tally.drones_down;
        assert!(s.time().0 <= DURATION.0 + STEP.0);
    }
    assert_eq!(idle, 0);
    assert!(good >= 36, "{good} of 40");
    assert!(drones > 100, "{drones}");
}

#[test]
fn the_same_seed_gives_the_same_fight() {
    let (a, b) = (fight(7, pilot), fight(7, pilot));
    assert_eq!(a, b);
    assert_ne!(a, fight(8, pilot));
}

#[test]
fn attacks_are_announced() {
    let mut s = State::new(1);
    let mut seen = Vec::new();
    for _ in 0..(20.0 / STEP.0) as u32 {
        {
            let c = instinct(&s, 0);
            s.step(&[c]);
        };
        seen.extend(s.happenings.iter().map(|h| h.what));
    }
    assert!(seen.contains(&Happening::MissilesLaunched) && seen.contains(&Happening::DronesComing));
    // Nothing flies apart: speeds stay in the range of the engines.
    assert!(
        s.crafts[0].ship.v.norm() < SPRINT * 1.5
            && s.crafts[0].ship.attitude.nose().norm() - 1.0 < 1e-9
    );
}

/// After a fight over long distances: only missiles, one after the other, and the hull as it was.
#[test]
fn intercept_brings_the_missiles_named() {
    let mut s = State::intercept(4, 3, 0.7);
    assert!((s.crafts[0].ship.hull - 0.7).abs() < 1e-12);
    let mut launched = 0;
    while s.crafts[0].outcome == Outcome::Fighting {
        let c = instinct(&s, 0);
        s.step(&[c]);
        launched += s
            .happenings
            .iter()
            .filter(|h| h.what == Happening::MissilesLaunched)
            .count();
        assert!(s.drones.is_empty());
    }
    assert_eq!(launched, 3);
    assert!(s.time().0 <= s.duration.0 + STEP.0);
}
