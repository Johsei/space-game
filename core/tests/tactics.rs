//! The fight over long distances: sensors, orders, missiles, the ship's computer.

use sim::constants::PI;
use sim::tactics::{
    CRUISE, Contact, Course, DARK_RANGE, DECOYS, FULL, Happening, Kind, MISSILES, Orders, Outcome,
    Power, State, advise, time_to_cover,
};
use sim::{Radians, Vec3, combat};

/// Flies with the orders `how` gives until the end; answers the state and all that happened.
fn play(seed: u32, mut how: impl FnMut(&mut State)) -> (State, Vec<Happening>) {
    let mut s = State::new(seed);
    let mut all = Vec::new();
    for _ in 0..10_000 {
        if s.outcome != Outcome::Running {
            break;
        }
        how(&mut s);
        s.advance(5);
        all.extend(s.happenings.iter().map(|h| h.0));
        s.resolve_by_computer();
    }
    (s, all)
}

fn computer(s: &mut State) {
    let (orders, decoy, fire) = advise(s);
    s.orders = orders;
    if decoy {
        assert!(s.drop_decoy());
    }
    if let Some(id) = fire {
        s.fire(id);
    }
}

#[test]
fn covering_a_distance_takes_as_long_as_the_formula_says() {
    // 1 km/s, 100 m/s² for 200 s (20 km/s): 200 + 2000 = 2200 km while burning, 21 km/s after.
    let t = time_to_cover(4.3e6, 1_000.0, 20_000.0, 100.0).unwrap();
    assert!((t - 300.0).abs() < 1e-9, "{t}");
    // Within the burn: 1000 t + 50 t² = 150 km -> t = 45.678 s
    let t = time_to_cover(150_000.0, 1_000.0, 20_000.0, 100.0).unwrap();
    assert!((1_000.0 * t + 50.0 * t * t - 150_000.0).abs() < 1e-6);
    assert!((t - 45.678).abs() < 1e-3);
    // Moving away faster than the boost can make up for
    assert_eq!(time_to_cover(1.0e6, -5_000.0, 4_000.0, 100.0), None);
}

#[test]
fn engine_moves_the_ship_as_named() {
    let mut s = State::new(3);
    let (r, v) = (s.ship.r, s.ship.v);
    s.orders = Orders {
        course: Course::Heading(Radians(0.0)),
        power: Power::Full,
        ..Orders::default()
    };
    s.advance(600);
    let gained = s.ship.v - v;
    assert!((gained.x - FULL * 600.0).abs() < 1e-6 && gained.y.abs() < 1e-9);
    // x = v t + a t²/2; a step of a second is good to half a step's gain in speed.
    let way = s.ship.r - r - v * 600.0;
    assert!((way.x - 0.5 * FULL * 600.0 * 600.0).abs() < FULL * 600.0);
    // Ten of twenty minutes that the crew bears
    assert!((s.ship.strain - 0.5).abs() < 1e-6);
}

#[test]
fn full_thrust_ends_when_the_crew_is_worn_out() {
    let mut s = State::new(3);
    s.contacts.clear();
    s.orders = Orders {
        course: Course::Heading(Radians(PI)),
        power: Power::Full,
        ..Orders::default()
    };
    s.advance(1_199);
    assert!(!s.ship.exhausted);
    s.advance(3);
    assert!(s.ship.exhausted);
    assert!((s.ship.thrust.norm() - CRUISE).abs() < 1e-9);
}

#[test]
fn the_forecast_is_what_then_happens() {
    let mut s = State::new(11);
    s.contacts.clear();
    let orders = Orders {
        power: Power::Cruise,
        weave: true,
        ..Orders::default()
    };
    let path = s.forecast(&orders, 60, 20);
    s.orders = orders;
    for p in &path[1..] {
        s.advance(60);
        assert!((s.ship.r - *p).norm() < 1e-6);
    }
}

#[test]
fn a_dark_ship_is_not_seen_and_a_burning_one_is() {
    for seed in 0..20 {
        let mut s = State::new(seed);
        s.advance(300);
        let near = |c: &Contact| (c.r - s.ship.r).norm() < DARK_RANGE.0;
        if !s.contacts.iter().any(near) {
            assert!(s.plot.is_none(), "seed {seed}");
        }
        s.orders.power = Power::Cruise;
        s.advance(5);
        assert!(s.plot.is_some_and(|p| p.seen), "seed {seed}");
        // Dark again: the plot stays, moves on and gets worse.
        s.orders.power = Power::Off;
        s.advance(5);
        let before = s.plot.unwrap();
        s.advance(120);
        let after = s.plot.unwrap();
        if !after.seen {
            assert!(after.sigma > before.sigma);
        }
    }
}

#[test]
fn a_dark_ship_leaves_its_guess_behind_by_turning() {
    let mut s = State::new(5);
    s.orders.power = Power::Cruise;
    s.advance(400);
    let off = |s: &State| (s.plot.unwrap().r - s.ship.r).norm();
    let known = off(&s);
    s.drop_decoy();
    s.orders.power = Power::Off;
    s.advance(500);
    assert!(s.missiles.is_empty() || s.plot.is_some());
    // The decoy burnt on for 500 s: 0.5 * 2.94 * 500² = 368 km ahead of the ship.
    assert!(off(&s) > 300_000.0, "{} before {known}", off(&s));
}

#[test]
fn nobody_fires_at_ships_that_are_not_known_to_be_hostile() {
    let mut s = State::new(1);
    s.orders.power = Power::Cruise;
    s.advance(60);
    for id in 0..6 {
        let hostile = s
            .contacts
            .iter()
            .any(|c| c.id == id && c.kind == Kind::Hostile);
        assert_eq!(s.fire(id), hostile);
    }
}

#[test]
fn stores_run_out() {
    let mut s = State::new(1);
    for _ in 0..DECOYS {
        assert!(s.drop_decoy());
    }
    assert!(!s.drop_decoy());
    s.contacts[0].kind = Kind::Hostile;
    let id = s.contacts[0].id;
    s.orders.power = Power::Cruise;
    s.orders.radar = true;
    for _ in 0..4_000 {
        if s.contacts[0].known.is_some() || s.outcome != Outcome::Running {
            break;
        }
        s.advance(1);
    }
    for _ in 0..MISSILES {
        assert!(s.fire(id));
    }
    assert!(!s.fire(id));
}

#[test]
fn same_seed_same_fight() {
    let (a, ha) = play(42, computer);
    let (b, hb) = play(42, computer);
    assert_eq!(a, b);
    assert_eq!(ha, hb);
}

/// What the whole thing is about: hiding beats running in a straight line, and the computer
/// always brings the ship home (rule 5).
#[test]
fn hiding_pays_and_the_computer_gets_through() {
    let runs = 40;
    let (mut computer_hull, mut straight_hull, mut hits, mut fired) = (0.0, 0.0, 0, 0);
    for seed in 0..runs {
        let (s, all) = play(seed, computer);
        assert_eq!(s.outcome, Outcome::Reached, "seed {seed}");
        computer_hull += s.ship.hull;
        fired += MISSILES - s.ship.missiles;
        hits += all.iter().filter(|h| **h == Happening::Hit).count();
        let (s, all) = play(seed, |s| s.orders.power = Power::Cruise);
        straight_hull += s.ship.hull;
        assert!(all.contains(&Happening::Launch), "seed {seed}");
    }
    let n = f64::from(runs);
    println!(
        "hull: computer {}, straight {}; {hits} hits with {fired}",
        computer_hull / n,
        straight_hull / n
    );
    assert!(computer_hull / n > 0.9);
    assert!(straight_hull / n < computer_hull / n - 0.1);
    assert!(hits > 0);
}

#[test]
fn what_comes_through_is_fought_out_close_by() {
    let (mut found, mut s) = (false, State::new(0));
    for seed in 0..20 {
        s = State::new(seed);
        s.orders.power = Power::Cruise;
        while s.outcome == Outcome::Running {
            s.advance(10);
        }
        if let Outcome::Close(n) = s.outcome {
            found = n > 0;
            break;
        }
    }
    assert!(found);
    let fight = s.close_fight().unwrap();
    assert_eq!(fight.crafts[0].outcome, combat::Outcome::Fighting);
    // Time stands still until it is settled.
    let t = s.time;
    s.advance(50);
    assert_eq!(s.time, t);
    s.resolve(0.6);
    assert_eq!((s.outcome, s.ship.hull), (Outcome::Running, 0.6));
    assert!(s.close_fight().is_none());
    // The hull does not mend.
    s.outcome = Outcome::Close(1);
    s.resolve(1.0);
    assert!((s.ship.hull - 0.6).abs() < 1e-12);
    s.outcome = Outcome::Close(1);
    s.resolve(0.0);
    assert_eq!(s.outcome, Outcome::Lost);
}

#[test]
fn everything_stays_in_the_plane() {
    let (s, _) = play(9, computer);
    let flat = |v: Vec3| v.z == 0.0;
    assert!(flat(s.ship.r) && s.contacts.iter().all(|c| flat(c.r) && flat(c.v)));
}
