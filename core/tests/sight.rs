//! How something in sight moves against the own ship. Expected values are worked out by hand or
//! by stepping through the time.

use sim::sight::{Danger, FORESIGHT, danger, passing};
use sim::{Meters, Seconds, Vec3};

fn near(a: f64, b: f64, by: f64) {
    assert!((a - b).abs() < by, "{a} is not {b}");
}

/// 3,000 m ahead and 400 m aside, coming at 60 m/s: past the ship after 50 s, 400 m away.
#[test]
fn it_passes_by() {
    let p = passing(Vec3::new(3_000.0, 400.0, 0.0), Vec3::new(-60.0, 0.0, 0.0));
    near(p.distance.0, 9_160_000.0_f64.sqrt(), 1e-9);
    near(p.closing.0, 60.0 * 3_000.0 / 9_160_000.0_f64.sqrt(), 1e-9);
    near(p.time.unwrap().0, 50.0, 1e-9);
    near(p.nearest.0, 400.0, 1e-9);
}

/// The same found by looking every hundredth of a second.
#[test]
fn it_is_nearest_when_nothing_is_nearer() {
    let (r, v) = (Vec3::new(-812.0, 95.0, 433.0), Vec3::new(21.0, -7.5, -3.0));
    let (mut best, mut at) = (f64::INFINITY, 0.0);
    for i in 0..6_000 {
        let t = f64::from(i) * 0.01;
        let d = (r + v * t).norm();
        if d < best {
            (best, at) = (d, t);
        }
    }
    let p = passing(r, v);
    near(p.nearest.0, best, 1e-3);
    near(p.time.unwrap().0, at, 0.011);
    // The closing speed is how the distance changes.
    let later = (r + v * 1e-3).norm();
    near(p.closing.0, (r.norm() - later) / 1e-3, 1e-3);
}

#[test]
fn what_goes_away_was_nearest_before() {
    let p = passing(Vec3::new(0.0, 0.0, 500.0), Vec3::new(3.0, 0.0, 4.0));
    near(p.closing.0, -4.0, 1e-12);
    near(p.nearest.0, 500.0, 1e-12);
    assert_eq!(p.time, None);
}

#[test]
fn far_ahead_or_at_rest_there_is_nothing_to_tell() {
    // 700 s until it is here
    let p = passing(Vec3::new(7_000.0, 0.0, 0.0), Vec3::new(-10.0, 0.0, 0.0));
    const { assert!(7_000.0 / 10.0 > FORESIGHT.0) };
    assert_eq!((p.time, p.nearest.0), (None, 7_000.0));
    let still = passing(Vec3::new(20.0, 0.0, 0.0), Vec3::ZERO);
    assert_eq!((still.time, still.closing.0), (None, 0.0));
    let here = passing(Vec3::ZERO, Vec3::new(0.0, 2.0, 0.0));
    near(here.closing.0, -2.0, 1e-12);
    assert_eq!(here.time, None::<Seconds>);
}

/// 60 m long both, coming straight on at 50 m/s with 300 m needed to stop: 60 m apart they touch.
#[test]
fn there_is_a_time_to_brake() {
    let fear = |distance: f64, aside: f64| {
        let p = passing(Vec3::new(distance, aside, 0.0), Vec3::new(-50.0, 0.0, 0.0));
        danger(&p, Meters(60.0), Meters(300.0))
    };
    // Two thirds of the way left are gone at 60 + 450 m, all of it at 60 + 300 m.
    assert_eq!(fear(515.0, 0.0), Danger::None);
    assert_eq!(fear(505.0, 0.0), Danger::Brake);
    assert_eq!(fear(365.0, 0.0), Danger::Brake);
    assert_eq!(fear(355.0, 0.0), Danger::Late);
    // It passes 61 m away.
    assert_eq!(fear(355.0, 61.0), Danger::None);
    assert_eq!(fear(355.0, 59.0), Danger::Late);
    // Behind, and so close that a ball says nothing any more.
    assert_eq!(fear(-355.0, 0.0), Danger::None);
    assert_eq!(fear(50.0, 0.0), Danger::None);
}
