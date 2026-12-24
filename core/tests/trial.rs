//! The docking task of the day.

use sim::pilot::approach;
use sim::sortie::{Input, Phase};
use sim::trial::{LIMIT, allow, par, solved, task};

/// 24 December 2026: 56 years of 365 days, 14 leap days (1972 to 2024), 357 days into the year.
const TODAY: u32 = 56 * 365 + 14 + 357;

#[test]
fn the_days_of_a_year_can_be_solved_and_differ() {
    let mut times = Vec::new();
    for day in (TODAY..TODAY + 366).step_by(3) {
        let world = task(day);
        let s = world.local(0);
        let a = approach(&s, world.flights[0].goal);
        assert_eq!(world.flights[0].phase, Phase::Free);
        assert!(
            (300.0..850.0).contains(&a.distance.0),
            "{day}: {}",
            a.distance.0
        );
        assert!((0.9..6.1).contains(&s.v.norm()), "{day}: {}", s.v.norm());
        assert!(world.can_berth(0), "{day}: the docking computer can help");
        let t = par(day).unwrap_or_else(|| panic!("day {day} cannot be solved"));
        times.push(t.0);
    }
    let (min, max) = times
        .iter()
        .fold((f64::MAX, 0.0_f64), |(a, b), &t| (a.min(t), b.max(t)));
    println!("{min:.0} to {max:.0} s");
    assert!(
        min > 40.0 && max < 0.8 * LIMIT.0,
        "{min} to {max}: neither a gift nor a chore"
    );
    times.sort_by(f64::total_cmp);
    times.dedup();
    assert!(times.len() > 100, "{} different times", times.len());
}

#[test]
fn the_same_day_is_the_same_task() {
    assert_eq!(task(TODAY), task(TODAY));
    assert_ne!(task(TODAY), task(TODAY + 1));
}

/// Found by a test pilot who crashed: with both sticks at full the ship became too fast for the
/// docking computer, and letting go did not stop it any more.
#[test]
fn letting_go_always_stops_the_ship() {
    let day = (TODAY..)
        .find(|&d| {
            let w = task(d);
            approach(&w.local(0), w.flights[0].goal).distance.0 > 650.0
        })
        .expect("some day is far away");
    let mut world = task(day);
    let mut x = Input::default();
    x.orders.berth = true;
    (x.controls.forward, x.controls.up, x.controls.right) = (1.0, 1.0, 1.0);
    for _ in 0..25 * 60 {
        world.step(&[x]);
    }
    let fast = world.local(0).v.norm();
    assert!(fast > 10.0 && fast < 18.0, "{fast}");
    (x.controls.forward, x.controls.up, x.controls.right) = (0.0, 0.0, 0.0);
    for _ in 0..30 * 60 {
        world.step(&[x]);
    }
    let v = world.local(0).v.norm();
    assert!(v < 0.1, "{v}");
    assert_eq!(world.flights[0].phase, Phase::Free);
}

#[test]
fn only_the_player_flies() {
    let mut x = Input::default();
    x.orders.autopilot = true;
    x.orders.defence = true;
    x.controls.fire = true;
    x.controls.decoy = true;
    x.controls.yaw = 0.5;
    let y = allow(x);
    assert!(!y.orders.autopilot && !y.orders.defence && !y.controls.fire && !y.controls.decoy);
    assert!((y.controls.yaw - 0.5).abs() < 1e-12);
    let mut world = task(TODAY);
    for _ in 0..600 {
        world.step(&[y]);
    }
    assert!(!solved(TODAY, &world));
}
