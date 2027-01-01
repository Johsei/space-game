//! Scars of hits (E-078): where they are, how they grow together and how repairs close them.

use sim::arsenal::{GUN_SPEED, Shot};
use sim::class::Class;
use sim::combat::{Controls, Round, State};
use sim::pilot::Attitude;
use sim::vec3::Vec3;
use sim::wear::{MOST, Mark, Scar, WIDEST, WORN, frames};

fn drift() -> Controls {
    Controls {
        drift: true,
        ..Controls::default()
    }
}

/// A ship at the origin with its nose along x, and `many` rounds on their way to it along z.
fn under_fire(seed: u32, shot: Shot, many: u32, grow: f64) -> State {
    let mut s = State::empty(seed);
    s.enter(1);
    s.crafts[0].ship.attitude = Attitude::facing(Vec3::new(1.0, 0.0, 0.0));
    s.crafts[0].defence = false;
    s.rounds.push(Round {
        by: 0,
        team: 2,
        shot,
        many,
        r: Vec3::new(0.0, 0.0, -300.0),
        v: Vec3::new(0.0, 0.0, GUN_SPEED),
        grow,
        age: 0.0,
        left: 5.0,
        clear: 0.0,
    });
    for _ in 0..60 {
        s.step(&[drift()]);
    }
    s
}

fn area(scars: &[Scar]) -> f64 {
    scars.iter().map(|s| s.size * s.size).sum()
}

#[test]
fn a_round_leaves_its_mark_where_it_came_from() {
    let s = under_fire(3, Shot::Shell, 1, 0.0);
    let scars = s.wear.of(1);
    let first = scars.first().expect("a mark");
    // It came from the left (z is right), and the ship lies in the middle of its way.
    assert!(first.at.z < -2.0, "{first:?}");
    assert!(first.at.x.abs() < 0.5 && first.at.y.abs() < 0.5);
    assert!((first.way.z - 1.0).abs() < 0.01, "{first:?}");
    assert!(first.since > 0.0);
}

#[test]
fn many_hits_grow_together_and_the_list_stays_short() {
    for seed in 0..5 {
        let s = under_fire(seed, Shot::Slug, 1500, 60.0);
        let scars = s.wear.of(1);
        assert!(!scars.is_empty() && scars.len() <= MOST, "{}", scars.len());
        assert!(scars.iter().all(|x| x.size <= WIDEST));
        // All of them at the same spot wear the plate through.
        let s = under_fire(seed, Shot::Slug, 60, 0.0);
        let most = s.wear.of(1).iter().max_by(|a, b| a.size.total_cmp(&b.size));
        let most = most.expect("a hole");
        assert!(most.mark.open() && most.size > WORN, "{most:?}");
    }
}

#[test]
fn repairs_close_as_much_as_the_hull_gets_back() {
    let mut s = under_fire(1, Shot::Shell, 12, 15.0);
    let before = area(s.wear.of(1));
    let hull = s.crafts[0].ship.hull;
    assert!(hull < 0.95 && before > 0.0);
    // Half of what is missing: half of everything torn.
    s.crafts[0].ship.hull = (1.0 + hull) / 2.0;
    s.step(&[drift()]);
    assert!((area(s.wear.of(1)) - before / 2.0).abs() < 1e-9);
    s.crafts[0].ship.hull = 1.0;
    s.step(&[drift()]);
    assert!(s.wear.of(1).is_empty());
}

#[test]
fn scars_go_with_their_ship() {
    let mut s = under_fire(2, Shot::Shell, 3, 0.0);
    s.enter(2);
    assert!(s.wear.of(2).is_empty());
    s.leave(1);
    s.step(&[drift()]);
    assert!(s.wear.of(1).is_empty() && s.wear.all.is_empty());
}

#[test]
fn a_warhead_tears_a_crater() {
    let mut s = State::empty(4);
    for (team, x) in [(1, 0.0), (2, 3000.0)] {
        s.enter(team);
        let c = s.crafts.last_mut().expect("just added");
        c.ship.r = Vec3::new(x, 0.0, 0.0);
        c.defence = false;
        c.ship.decoys = 0;
    }
    s.crafts[0].tubes = 1;
    s.crafts[1].ship.class = Class::Albatross;
    s.launch(0, 2);
    for _ in 0..60 * 40 {
        s.step(&[drift(), drift()]);
        if !s.wear.of(2).is_empty() {
            break;
        }
    }
    let scars = s.wear.of(2);
    assert!(scars.iter().any(|x| x.mark == Mark::Crater), "{scars:?}");
}

#[test]
fn a_battered_ship_bears_less_thrust() {
    assert_eq!((frames(1.0), frames(0.5)), (1.0, 1.0));
    assert!((frames(0.25) - 0.7).abs() < 1e-12);
    assert!((frames(0.0) - 0.4).abs() < 1e-12);
}
