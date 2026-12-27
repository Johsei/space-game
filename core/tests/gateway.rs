//! Tidewater from inside and the capsules on rails (AP-64).

use sim::arena::{Order, obey};
use sim::class::Class;
use sim::gateway::{QUARTER, daylight, quarter_axes, quarter_from_docks};
use sim::inside::{Kind, Leg, Plan, station};
use sim::person::{MIDDLE, Person, Place, Walk};
use sim::pilot::{Port, STEP, Station};
use sim::rail::{self, PARK, Trip, YARD};
use sim::sortie::{Input, Start, State};
use sim::station::{CYLINDER, CYLINDER_RATE};
use sim::units::{Et, Radians};
use sim::vec3::Vec3;

const DOCKS: Place = Place::Station(Station::Tidewater);

fn world(class: Class, berth: u8) -> State {
    let mut s = State::empty(11);
    s.universe = Some(Et(0.0));
    let port = Port {
        station: Station::Tidewater,
        berth,
    };
    s.enter(1, class, Start::Docked(port));
    s
}

fn step(s: &mut State, walk: Walk) -> Person {
    let input = Input {
        walk,
        ..Input::default()
    };
    s.step(&[input]);
    s.flights[0].person
}

/// Follows the way the plan shows, as somebody walks who does not see the walls; how far it was.
fn walk(plan: &Plan, from: Vec3, to: Vec3) -> f64 {
    let (mut at, mut far) = (from, 0.0);
    for _ in 0..400 {
        if (at - to).norm() < 0.3 {
            return far;
        }
        match plan.way(at, to) {
            Some(Leg::Walk(p)) => {
                for _ in 0..4_000 {
                    let d = Vec3::new(p.x - at.x, 0.0, p.z - at.z);
                    if d.norm() < 0.1 {
                        break;
                    }
                    at = plan.stand(at + d / d.norm() * 0.08, |_| false);
                    far += 0.08;
                }
            }
            Some(Leg::Ride(up)) => at.y = plan.stop(at, up).expect("a lift"),
            None => panic!("no way from {at:?} to {to:?}"),
        }
    }
    panic!("{from:?} to {to:?} hangs at {at:?}");
}

#[test]
fn every_berth_the_yard_and_the_ring_can_be_reached_from_one_another() {
    let docks = station(Station::Tidewater);
    let locks: Vec<_> = (docks.areas.iter())
        .filter(|a| a.kind == Kind::Lock)
        .collect();
    assert_eq!(locks.len(), 49);
    for (berth, port) in Station::Tidewater.ports().enumerate() {
        // The lock ends where the ship is, seen in the axes of the docks.
        let (o, turn) = Station::Tidewater.hall();
        let there = turn.inverse().apply(port.place() - o);
        let d = locks[berth].to - there;
        assert!(d.x.abs() < 1e-9 && d.z.abs() < 1e-9, "{berth}: {d:?}");
        // From the hall beside it one gets there.
        let (inside, _) = docks.entrance(u8::try_from(berth).unwrap());
        let hall = rail::stop(DOCKS, u8::try_from(berth / 12 * 6 + berth % 6).unwrap());
        let far = walk(docks, inside, hall.unwrap().foot);
        assert!((10.0..30.0).contains(&far), "{berth}: {far} m");
    }
    // From the last berth over the strut to the yard, and to the ring
    let from = docks.entrance(4).0;
    let yard = rail::stop(DOCKS, YARD).unwrap().foot;
    let far = walk(docks, from, yard + Vec3::new(2.0, 0.0, 0.0));
    // 305 m along the tube, 1,631 m along the strut, and the few metres around the corners
    assert!((1_930.0..1_960.0).contains(&far), "{far} m");
    walk(docks, from, docks.entrance(48).0);
    for s in docks.spots() {
        assert!(docks.free(s.at), "{s:?}");
    }
}

#[test]
fn from_the_park_one_gets_into_every_room_of_the_quarter() {
    let park = rail::stop(Place::Quarter, PARK).unwrap().foot;
    let hub = rail::stop(Place::Quarter, 24).unwrap().foot;
    for a in QUARTER.areas {
        let k = 0.3;
        let to = QUARTER.stand(a.from + (a.to - a.from) * k, |_| true);
        walk(&QUARTER, if a.from.y > 100.0 { hub } else { park }, to);
    }
    let spots = QUARTER.spots();
    assert!(spots.len() > 60, "{}", spots.len());
    for (k, s) in spots.iter().enumerate().filter(|(_, s)| s.at.y < 100.0) {
        assert!(QUARTER.free(s.at), "{s:?}");
        let to = spots[(k * 7 + 3) % spots.len()].at;
        if to.y < 100.0 {
            walk(&QUARTER, s.at, to);
        }
    }
}

/// Where a place in the docks or the quarter is in the axes of the docks, the cylinder standing still.
fn seen(place: Place, p: Vec3) -> Vec3 {
    let (at, turn) = quarter_from_docks(Radians(0.4));
    if place == Place::Quarter {
        turn.apply(p) + at
    } else {
        p
    }
}

#[test]
fn a_capsule_runs_smoothly_from_every_stop_to_every_other_in_about_a_minute() {
    let mut longest = 0.0_f64;
    for place in [Place::Station(Station::Carillon), DOCKS, Place::Quarter] {
        for from in 0..rail::stops(place) {
            for to in (0..rail::stops(place)).filter(|&to| rail::leads(place, from, to)) {
                let (a, b) = (
                    rail::stop(place, from).unwrap(),
                    rail::stop(place, to).unwrap(),
                );
                let mut last = (seen(a.place, a.hangs), 0.0);
                let mut trip = Trip {
                    from,
                    to,
                    gone: 0.0,
                };
                let mut now = a.place;
                loop {
                    trip.gone += STEP.0;
                    let Some(seat) = rail::seat(now, &trip) else {
                        break;
                    };
                    now = seat.place;
                    let at = seen(now, seat.at);
                    let v = seat.v.norm();
                    let moved = (at - last.0).norm() / STEP.0;
                    // Between the speeds at the two ends of the step; the rail bends a little at the ring.
                    assert!(
                        moved < v.max(last.1) * 1.03 + 0.2,
                        "{from} to {to}: {moved} {v}"
                    );
                    assert!(
                        (v - last.1).abs() < 8.01 * STEP.0 + 1e-6,
                        "{from} to {to}: {v} m/s"
                    );
                    last = (at, v);
                }
                assert_eq!(now, b.place);
                let end = seen(b.place, b.hangs);
                assert!((last.0 - end).norm() < 0.05, "{from} to {to}: {:?}", last.0);
                longest = longest.max(trip.gone);
            }
        }
    }
    assert!((60.0..70.0).contains(&longest), "{longest} s");
}

#[test]
fn from_the_ship_to_the_park_and_back() {
    for (class, berth) in [
        (Class::Kestrel, 0),
        (Class::Albatross, 19),
        (Class::Heron, 47),
    ] {
        let mut s = world(class, berth);
        obey(&mut s, 0, Order::GetUp);
        // Out through the lock as the test of the locks does it: here it is enough to be there.
        let docks = station(Station::Tidewater);
        let hall = rail::stop(DOCKS, berth / 12 * 6 + berth % 6).unwrap();
        s.flights[0].person = Person::standing(DOCKS, docks.entrance(berth).0, 0.0);
        let far = walk(docks, docks.entrance(berth).0, hall.foot);
        assert!(far < 30.0);
        s.flights[0].person.r = hall.foot;
        obey(&mut s, 0, Order::GetIn(PARK));
        assert!(s.flights[0].person.trip.is_some());
        let mut n = 0;
        while s.flights[0].person.trip.is_some() {
            step(&mut s, Walk::default());
            n += 1;
            assert!(n < 80 * 60);
        }
        let me = s.flights[0].person;
        assert_eq!(me.place, Place::Quarter);
        // ω²·372 m: 9.12 m/s², a little less at the height of the middle of the body
        let weight = s.felt_by(0);
        assert!((weight.y + CYLINDER_RATE * CYLINDER_RATE * 371.0).abs() < 1e-9);
        assert!((weight.y + 9.1).abs() < 0.03, "{weight:?}");
        // One runs and stands there like at home.
        for _ in 0..120 {
            step(
                &mut s,
                Walk {
                    ahead: 1.0,
                    ..Walk::default()
                },
            );
        }
        let now = s.flights[0].person;
        assert!(!now.adrift && (now.r - me.r).norm() > 5.0, "{now:?}");
        // The people of the quarter are there, and stay on the floor.
        for f in s.folk.iter().filter(|f| f.me.place == Place::Quarter) {
            let off = (QUARTER.stand(f.me.r, |_| true) - f.me.r).norm();
            assert!(off < 0.05, "{f:?}");
        }
        s.flights[0].person.r = rail::stop(Place::Quarter, PARK).unwrap().foot;
        obey(&mut s, 0, Order::GetIn(berth / 12 * 6 + berth % 6));
        while s.flights[0].person.trip.is_some() {
            step(&mut s, Walk::default());
        }
        let back = s.flights[0].person;
        assert!(
            back.place == DOCKS && (back.r - hall.foot).norm() < 0.5,
            "{back:?}"
        );
        // Around whoever gets out somebody is about.
        let near = s
            .folk
            .iter()
            .filter(|f| f.me.place == DOCKS && (f.me.r - back.r).norm() < 105.0);
        assert!(near.count() >= 5);
    }
}

#[test]
fn whoever_floats_through_the_ring_does_not_jump() {
    let mut s = world(Class::Kestrel, 0);
    s.flights[0].person = Person {
        adrift: true,
        ..Person::standing(
            DOCKS,
            Vec3::new(0.3, -0.9, -527.0),
            sim::constants::PI / 2.0,
        )
    };
    let mut last = None;
    let mut sight = s.flights[0].person.sight();
    for _ in 0..400 {
        let me = step(
            &mut s,
            Walk {
                ahead: 1.0,
                facing: sim::constants::PI / 2.0,
                ..Walk::default()
            },
        );
        let (o, turn) = s.axes_of(me.place).unwrap();
        // The station flies on, so everything counts from its axes.
        let (zero, way) = s.axes_of(DOCKS).unwrap();
        let at = way.inverse().apply(o + turn.apply(me.r + MIDDLE) - zero);
        let looks = way.inverse().apply(turn.apply(me.sight()));
        if let Some(l) = last {
            let gone: Vec3 = at - l;
            assert!(gone.norm() < 0.12, "{gone:?}");
            assert!((looks - sight).norm() < 0.05, "{looks:?}");
        }
        (last, sight) = (Some(at), looks);
        if me.place == Place::Quarter && me.r.x > -510.0 {
            return;
        }
    }
    panic!("{:?}", s.flights[0].person);
}

#[test]
fn the_quarter_turns_with_the_cylinder_and_keeps_the_hours_of_the_earth() {
    // Its ground is 372 m from the axis in the middle of the cylinder, wherever it has turned to.
    for angle in [0.0, 1.0, 4.0] {
        let (at, turn) = quarter_axes(Radians(angle));
        assert!((at.y - (CYLINDER.0 + CYLINDER.1) / 2.0).abs() < 1e-9);
        assert!(((at.x * at.x + at.z * at.z).sqrt() - 372.0).abs() < 1e-9);
        let axis = at + turn.apply(Vec3::new(0.0, 372.0, 0.0));
        assert!((axis - Vec3::new(0.0, at.y, 0.0)).norm() < 1e-9);
    }
    // J2000 is noon.
    assert!((daylight(Et(0.0)) - 1.0).abs() < 1e-12);
    assert!(daylight(Et(12.0 * 3_600.0)).abs() < 1e-12);
    assert!((daylight(Et(-5.5 * 3_600.0)) - 0.5).abs() < 1e-9);
}

#[test]
fn in_carillon_a_capsule_takes_a_few_seconds_along_an_arm() {
    let place = Place::Station(Station::Carillon);
    // 113 m at up to 15 m/s with 8 m/s²: 113/15 + 15/8 = 9.41 s.
    assert!((rail::lasts(place, 4, 5) - 9.41).abs() < 0.01);
    assert!(!rail::leads(place, 4, 7));
}
