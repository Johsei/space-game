//! Shots and what stands in their way: stations, civil vessels, friends (E-078).

use sim::arsenal::{GUN_SPEED, Shot};
use sim::body::{Body, Frame};
use sim::class::Class;
use sim::combat::{Controls, Happening, Round};
use sim::pilot::STEP;
use sim::scenery::{Scenery, Thing};
use sim::sortie::{Input, Start, State};
use sim::station::{RING_RATE, Station};
use sim::vec3::Vec3;
use sim::wear::{MENDED, Mark};
use sim::{Et, Seconds};

const NOON: Vec3 = Vec3::new(0.0, 0.0, 1.0);

fn frame() -> Frame {
    Frame::new(Body::Earth, Et(0.0), Seconds(0.0))
}

fn alone(station: Station, steps: u32) -> Scenery {
    let mut s = Scenery::default();
    s.station(station, frame(), frame(), steps, NOON);
    s
}

/// A shot between two places in the station frame.
fn shot(s: &Scenery, from: Vec3, to: Vec3) -> Result<sim::scenery::Stop, f64> {
    let put = |p: Vec3| frame().out(p, Vec3::ZERO).0;
    s.stop(put(from), put(to), 0.0)
}

#[test]
fn a_shot_ends_where_the_station_begins() {
    let s = alone(Station::Carillon, 0);
    let middle = Station::Carillon.centre();
    // The deck of its head: 502 to 547 m high, 78 m wide.
    let at = |x: f64, y: f64| middle + Vec3::new(x, y, 0.0);
    let stop = shot(&s, at(178.0, 520.0), at(-22.0, 520.0)).expect("a hit");
    assert_eq!(stop.thing, Some(Thing::Station(Station::Carillon, 0)));
    assert!((stop.at - Vec3::new(78.0, 520.0, 0.0)).norm() < 0.1);
    assert!((stop.share - 0.5).abs() < 1e-3);
    assert!((stop.way - Vec3::new(-1.0, 0.0, 0.0)).norm() < 1e-6);
    // Above its masts, 707 m, there is nothing; the room left is known.
    let room = shot(&s, at(178.0, 760.0), at(0.0, 760.0)).expect_err("nothing");
    assert!(room > 40.0 && room < 60.0, "{room}");
}

#[test]
fn a_scar_turns_with_its_part() {
    // Highwatch's ring: 170 m wide, 8 m thick, its axis along x of the station frame.
    let (from, to) = (Vec3::new(0.0, 0.0, 250.0), Vec3::new(0.0, 0.0, 150.0));
    let angle = |steps: u32| {
        let stop = shot(&alone(Station::Highwatch, steps), from, to).expect("a hit");
        assert_eq!(stop.thing, Some(Thing::Station(Station::Highwatch, 1)));
        let flat = libm::hypot(stop.at.x, stop.at.z);
        assert!((flat - 178.0).abs() < 0.2, "{flat}");
        libm::atan2(stop.at.x, stop.at.z)
    };
    // After five seconds the same way ends at another place of the ring.
    let steps = (5.0 / STEP.0).round() as u32;
    let moved = angle(0) - angle(steps);
    assert!((moved - 5.0 * RING_RATE).abs() < 1e-3, "{moved}");
}

#[test]
fn numbers_of_things_go_both_ways() {
    for s in Station::ALL {
        for part in 0..5 {
            let thing = Thing::Station(s, part);
            assert_eq!(Thing::of(thing.id()), Some(thing));
        }
    }
    assert_eq!(Thing::of(Thing::Vessel(7).id()), Some(Thing::Vessel(7)));
    assert_eq!(Thing::of(12), None);
}

/// Two ships on both sides of Carillon's head, and a burst from one to the other.
fn across(team: u32) -> State {
    let mut s = State::empty(4);
    s.enter(1, Class::Kestrel, Start::Harbour(0));
    s.enter(2, Class::Kestrel, Start::Harbour(1));
    for (i, x) in [(0, 200.0), (1, -200.0)] {
        let place = Station::Carillon.centre() + Vec3::new(x, 520.0, 0.0);
        let (r, v) = s.frame(Body::Earth).out(place, Vec3::ZERO);
        let c = &mut s.fight.crafts[i];
        (c.ship.r, c.ship.v, c.was, c.defence) = (r, v, (r, v), false);
    }
    let (a, b) = (s.fight.crafts[0].ship, s.fight.crafts[1].ship);
    let way = (b.r - a.r) / (b.r - a.r).norm();
    s.fight.rounds.push(Round {
        by: s.fight.crafts[0].id,
        team,
        shot: Shot::Slug,
        many: 20,
        r: a.r + way * 60.0,
        v: a.v + way * GUN_SPEED,
        grow: 0.0,
        age: 0.0,
        left: 3.0,
        clear: 0.0,
    });
    s
}

fn run(s: &mut State, seconds: f64) -> Vec<u32> {
    let still = Input {
        controls: Controls::default(),
        ..Input::default()
    };
    let mut hits = Vec::new();
    for _ in 0..(seconds / STEP.0) as u32 {
        s.step(&[still, still]);
        let all = s.fight.happenings.iter();
        hits.extend(all.filter(|e| e.what == Happening::RoundHit).map(|e| e.to));
    }
    hits
}

#[test]
fn a_station_is_cover_and_mends_itself() {
    let mut s = across(1);
    let head = Thing::Station(Station::Carillon, 0).id();
    assert_eq!(run(&mut s, 2.0), [head]);
    assert!((s.fight.crafts[1].ship.hull - 1.0).abs() < 1e-12);
    let scars = s.fight.wear.of(head).to_vec();
    assert_eq!(scars.len(), 1);
    assert!(matches!(scars[0].mark, Mark::Pock | Mark::Hole));
    assert!((scars[0].at - Vec3::new(78.0, 520.0, 0.0)).norm() < 1.0);
    // Its crew closes the scar after twenty minutes; the list itself says that it is empty.
    let version = s.fight.wear.version;
    s.fight.steps += (MENDED / STEP.0) as u32;
    run(&mut s, 0.1);
    assert!(s.fight.wear.of(head).is_empty() && s.fight.wear.version > version);
}

#[test]
fn rounds_do_not_ask_whose_side_somebody_is_on() {
    // Far from any station, where nobody has shelter; one 300 m ahead of the other.
    let mut s = State::empty(4);
    s.enter(1, Class::Kestrel, Start::Meeting(0));
    s.enter(1, Class::Kestrel, Start::Meeting(1));
    let (r, v) = (s.fight.crafts[0].ship.r, s.fight.crafts[0].ship.v);
    let way = Vec3::new(0.0, 0.0, 1.0);
    s.fight.rounds.push(Round {
        by: s.fight.crafts[0].id,
        team: 1,
        shot: Shot::Slug,
        many: 20,
        r,
        v: v + way * GUN_SPEED,
        grow: 0.0,
        age: 0.0,
        left: 3.0,
        clear: 0.0,
    });
    let c = &mut s.fight.crafts[1];
    c.ship.r = r + way * 300.0;
    (c.ship.v, c.was) = (v, (c.ship.r, v));
    let friend = c.id;
    assert!(run(&mut s, 0.5).contains(&friend));
    assert!(s.fight.crafts[0].ship.hull >= 1.0 && s.fight.crafts[1].ship.hull < 1.0);
}
