//! Tidewater from inside and the cabins in their tunnels (AP-64, AP-68).

use sim::arena::{Order, obey};
use sim::class::Class;
use sim::country::{COUNTRY, END, ROUND, off_way};
use sim::gateway::{QUARTER, daylight, quarter_axes};
use sim::inside::{Kind, Leg, Plan, What, station};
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
fn the_country_goes_once_around_and_nothing_stands_in_its_ways() {
    let all: Vec<_> = COUNTRY.all().collect();
    assert!((2_000..3_600).contains(&all.len()), "{}", all.len());
    for (k, t) in all.iter().enumerate() {
        let wide = t.half.0.max(t.half.1);
        assert!(off_way(t.at.x, t.at.z) > wide, "in the way: {t:?}");
        assert!(t.at.x.abs() < END - 10.0 && t.at.z.abs() <= ROUND / 2.0);
        // Every thing is found from where one would run into it, also across the line where z begins anew.
        for side in [-1.0, 1.0] {
            let p = t.at + Vec3::new(0.0, 0.0, side * (wide + 0.2));
            let near = |x: &sim::inside::Thing| {
                (x.at.x - t.at.x).abs() < 1e-9 && (x.at.z - t.at.z).abs() < ROUND / 2.0
            };
            let mut around = COUNTRY.near((p.x - 1.0, p.z - 1.0), (p.x + 1.0, p.z + 1.0));
            let small = wide < 1.0;
            assert!(!small || around.any(|x| near(&x)), "{k}: {t:?}");
        }
    }
    // Lakes and villages are not all in one place.
    for what in [What::Water, What::House, What::Bench, What::Table] {
        let mut quarter = [0; 4];
        for t in all.iter().filter(|t| t.what == what) {
            #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)] // 0..4
            let q = ((t.at.z / ROUND + 0.5) * 3.999) as usize;
            quarter[q] += 1;
        }
        assert!(quarter.iter().all(|&n| n > 1), "{what:?} {quarter:?}");
    }
}

#[test]
fn whoever_walks_on_around_the_country_comes_back_from_the_other_side() {
    let mut s = world(Class::Kestrel, 0);
    obey(&mut s, 0, Order::GetUp);
    // Beside the way through the park, which goes straight around
    let from = Vec3::new(9.0, 0.0, 30.0);
    s.flights[0].person = Person::standing(Place::Quarter, from, 0.0);
    let (mut far, mut n, mut away) = (0.0, 0, 0.0_f64);
    let mut last = s.flights[0].person.r;
    while far < ROUND {
        // On beside the middle way: on it stand the spokes and a cabin
        let me = s.flights[0].person;
        let left = QUARTER.gap(me.r, Vec3::new(9.0, 0.0, me.r.z + 6.0));
        let facing = libm::atan2(-left.z, left.x);
        step(
            &mut s,
            Walk {
                ahead: 1.0,
                sprint: true,
                facing,
                ..Walk::default()
            },
        );
        let me = s.flights[0].person;
        assert_eq!(me.place, Place::Quarter);
        assert!(me.r.z.abs() <= ROUND / 2.0 + 1e-6 && !me.adrift, "{me:?}");
        let gone = QUARTER.gap(last, me.r);
        assert!(gone.norm() < 0.2, "{gone:?}");
        far += gone.z;
        away = away.max(QUARTER.gap(from, me.r).norm());
        last = me.r;
        n += 1;
        assert!(n < 80 * 60 * 10, "stuck at {:?}", me.r);
        if n % 4_000 == 0 {
            // Wherever one goes there is somebody about.
            let near = s.folk.iter().filter(|f| {
                f.me.place == Place::Quarter && QUARTER.gap(f.me.r, me.r).norm() < 130.0
            });
            assert!(near.count() >= 12, "alone at {:?}", me.r);
        }
    }
    assert!(QUARTER.gap(from, last).z.abs() < 1.0 && away > ROUND / 2.0 - 5.0);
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
    let near = |p: Vec3| p.x.abs() < 60.0 && p.z.abs() < 60.0;
    let mut spots = QUARTER.spots();
    // The spokes far away are all alike.
    spots.retain(|s| near(s.at));
    assert!(spots.len() > 60, "{}", spots.len());
    for (k, s) in spots.iter().enumerate().filter(|(_, s)| s.at.y < 100.0) {
        assert!(QUARTER.free(s.at), "{s:?}");
        let to = spots[(k * 7 + 3) % spots.len()].at;
        if to.y < 100.0 {
            walk(&QUARTER, s.at, to);
        }
    }
    // In the country, too, one gets from bench to bench, around houses and lakes.
    let far = QUARTER.spots_around(Vec3::new(-250.0, 0.0, 290.0), 90.0);
    assert!(far.len() > 40, "{}", far.len());
    for (k, s) in far.iter().enumerate().step_by(5) {
        assert!(QUARTER.free(s.at), "{s:?}");
        let to = far[(k * 7 + 3) % far.len()].at;
        if (to - s.at).norm() < 60.0 {
            walk(&QUARTER, s.at, to);
        }
    }
}

#[test]
fn a_cabin_runs_smoothly_from_every_stop_to_every_other_in_little_more_than_a_minute() {
    let mut longest = 0.0_f64;
    for place in [Place::Station(Station::Carillon), DOCKS, Place::Quarter] {
        for from in 0..rail::stops(place) {
            for to in (0..rail::stops(place)).filter(|&to| rail::leads(place, from, to)) {
                let (a, b) = (
                    rail::stop(place, from).unwrap(),
                    rail::stop(place, to).unwrap(),
                );
                let mut last = rail::seat(
                    a.place,
                    &Trip {
                        from,
                        to,
                        gone: 0.0,
                    },
                )
                .unwrap();
                assert!((last.at - a.waits).norm() < 1e-9 && last.open == 1.0);
                let mut trip = Trip {
                    from,
                    to,
                    gone: 0.0,
                };
                let what = format!("{from} to {to}");
                loop {
                    trip.gone += STEP.0;
                    let Some(seat) = rail::seat(last.place, &trip) else {
                        break;
                    };
                    let moved = seat.at - last.at;
                    if seat.place == last.place {
                        // Between the speeds at the two ends of the step
                        let (v, w) = (seat.v.norm(), last.v.norm());
                        assert!(moved.norm() / STEP.0 < v.max(w) + 0.1, "{what}");
                        assert!((v - w).abs() < 9.82 * STEP.0 + 1e-6, "{what}: {v} m/s");
                        // Never from the side, and always into the back of the seat
                        let push = (seat.v - last.v) / STEP.0;
                        let level = Vec3::new(push.x, 0.0, push.z);
                        let ahead = Vec3::new(libm::cos(seat.course), 0.0, -libm::sin(seat.course));
                        let turns = libm::sin(seat.course - seat.cabin).abs() > 0.02;
                        if level.norm() > 1.6 && !turns {
                            assert!(level.dot(ahead) > 0.99 * level.norm(), "{what}: {seat:?}");
                        }
                        // Down the spoke one looks over the country.
                        if seat.v.y.abs() > 3.0 {
                            assert!(seat.course.abs() < 1e-6, "{what}: {seat:?}");
                        }
                        if let (Some(a), Some(b)) = (last.along, seat.along)
                            && b.0 > a.0
                        {
                            assert!((a.0 + a.1 - b.0 - b.1).abs() < 1e-6, "{what}");
                        }
                        // It stands with open doors, and turns only where it stands.
                        assert!(seat.open == 0.0 || v.min(w) == 0.0, "{what}");
                        let round = libm::sin(seat.cabin - last.cabin).abs();
                        assert!(round < 1e-9 || v.min(w) == 0.0, "{what}: {seat:?}");
                    }
                    last = seat;
                }
                assert_eq!(last.place, b.place);
                assert!((last.at - b.waits).norm() < 0.01, "{what}: {:?}", last.at);
                assert!(last.open > 0.98, "{what}");
                longest = longest.max(trip.gone);
            }
        }
    }
    assert!((65.0..80.0).contains(&longest), "{longest} s");
}

#[test]
fn one_gets_in_beside_a_cabin_and_out_there() {
    for place in [Place::Station(Station::Carillon), DOCKS, Place::Quarter] {
        for n in 0..rail::stops(place) {
            let s = rail::stop(place, n).unwrap();
            let plan = match s.place {
                Place::Station(which) => station(which),
                _ => &QUARTER,
            };
            let floor = s.waits - Vec3::new(0.0, rail::MIDDLE, 0.0);
            let across = floor - (s.foot - floor);
            // In the arms of Carillon the other side is at the wall.
            let both = s.place != Place::Station(Station::Carillon);
            for side in [s.foot, across].into_iter().take(if both { 2 } else { 1 }) {
                assert!(plan.free(side), "{n}: {side:?}");
                assert_eq!(rail::stop_at(s.place, side), Some(n));
            }
            assert!(!plan.free(floor), "{n}: one walks through the cabin");
        }
    }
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
        let on_foot = |f: &&sim::folk::Folk| f.me.place == Place::Quarter && f.me.lift.is_none();
        for f in s.folk.iter().filter(on_foot) {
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
fn in_carillon_a_cabin_takes_a_few_seconds_along_an_arm() {
    let place = Place::Station(Station::Carillon);
    // Doors 2.2 s; 2.9 m down with 0.8 m/s² to 1.1 m/s: 2.9/1.1 + 1.1/0.8 = 4.011 s; 113 m at up to
    // 25 m/s with 9.81 m/s²: 113/25 + 25/9.81 = 7.068 s; up again; doors 1.2 s: 18.491 s.
    assert!((rail::lasts(place, 4, 5) - 18.491).abs() < 0.01);
    assert!(!rail::leads(place, 4, 7));
}
