//! Ships and stations from inside (E-055): nobody gets lost, stuck or through a wall.

use sim::arena::{Order, obey};
use sim::class::Class;
use sim::inside::{Joint, Kind, LOCK_FLOOR, Plan, locals, ship, station, turned};
use sim::person::{Place, RUN, Walk};
use sim::pilot::{Port, Station};
use sim::sortie::{Input, Phase, Start, State};
use sim::{Et, Vec3};

fn plans() -> Vec<(String, &'static Plan)> {
    let ships = Class::ALL.map(|c| (format!("{c:?}"), ship(c)));
    let stations = Station::ALL.map(|s| (format!("{s:?}"), station(s)));
    ships.into_iter().chain(stations).collect()
}

fn near(a: Vec3, b: Vec3, off: f64) -> bool {
    (a - b).norm() < off
}

/// Every place that can be reached on foot and by lift from `start`, on a grid of 20 cm.
fn reached(plan: &Plan, start: Vec3) -> Vec<Vec3> {
    const GRID: f64 = 0.2;
    let key = |p: Vec3| {
        #[allow(clippy::cast_possible_truncation)]
        let k = |x: f64| (x / GRID).round() as i64;
        (k(p.x), k(p.y), k(p.z))
    };
    let mut seen = std::collections::BTreeSet::new();
    let mut all = vec![start];
    seen.insert(key(start));
    let mut next = 0;
    while next < all.len() {
        let p = all[next];
        next += 1;
        let steps = [(GRID, 0.0), (-GRID, 0.0), (0.0, GRID), (0.0, -GRID)];
        let walked = steps.map(|(x, z)| plan.stand(p + Vec3::new(x, 0.0, z), |_| true));
        let lifted = [true, false].map(|up| plan.stop(p, up).map(|y| Vec3::new(p.x, y, p.z)));
        for q in walked.into_iter().chain(lifted.into_iter().flatten()) {
            if seen.insert(key(q)) {
                all.push(q);
            }
        }
    }
    all
}

#[test]
fn every_room_can_be_reached_from_the_port() {
    for (name, plan) in plans() {
        let start = plan.stand(Vec3::new(plan.port - 1.5, LOCK_FLOOR, 0.0), |_| true);
        let all = reached(plan, start);
        for a in plan.areas {
            // Somewhere along the middle line or beside what stands there.
            let there = (0..=20).any(|n| {
                let p = a.from + (a.to - a.from) * (f64::from(n) / 20.0);
                // In the middle of a hall stands something big.
                let off = if a.from == a.to { a.half / 2.0 } else { 1.3 };
                all.iter().any(|q| near(*q, p, off))
            });
            assert!(there, "{name}: nobody gets to {a:?}");
        }
        if let Some(h) = plan.helm {
            assert!(
                all.iter().any(|q| near(*q, h.beside, 0.3)),
                "{name}: the helm"
            );
        }
        for (up, way) in [(true, "up"), (false, "down")] {
            assert!(
                plan.lift.is_none() || all.iter().any(|q| plan.stop(*q, up).is_some()),
                "{name}: no lift {way}"
            );
        }
    }
}

#[test]
fn rooms_of_a_ship_lie_inside_its_hull() {
    // The spheres the hull touches things with are a little smaller than the model in some places,
    // the tunnel to the port, the domes over the bridges and the tower stand out of them.
    for class in Class::ALL {
        for a in ship(class).areas {
            let tower = class == Class::Albatross && a.from.y > 20.0;
            if tower
                || matches!(
                    a.kind,
                    Kind::Bridge | Kind::Lock | Kind::Corridor | Kind::Door | Kind::Gap
                )
            {
                continue;
            }
            for end in [a.from, a.to] {
                let middle = end + Vec3::new(0.0, a.high / 2.0, 0.0);
                let inside = class
                    .hull()
                    .iter()
                    .any(|b| (middle - b.0).norm() < b.1 + 0.5);
                assert!(inside, "{class:?}: {a:?}");
            }
        }
    }
}

#[test]
fn a_docked_ship_fits_the_hall_as_it_does_the_station() {
    // The turn between ship and hall has to agree with where docking puts the ship.
    for port in Port::all() {
        for class in Class::ALL {
            let mut s = State::empty(1);
            let id = s.enter(1, class, Start::Docked(port));
            let joint = Joint::new(class, port.station, port.berth);
            let (r, turn) = s.axes_of(Place::Ship(id)).unwrap();
            let (o, way) = s.axes_of(Place::Station(port.station)).unwrap();
            for p in [Vec3::new(3.0, 1.0, -2.0), Vec3::new(class.port(), 0.0, 0.0)] {
                let (a, b) = (r + turn.apply(p), o + way.apply(joint.out(p)));
                assert!(near(a, b, 1e-6), "{port:?} {class:?}: {a:?} {b:?}");
                assert!(near(joint.back(joint.out(p)), p, 1e-9));
            }
        }
    }
}

/// Runs towards `to` until there, in the axes of whatever place one is in.
fn run_to(s: &mut State, i: usize, to: Vec3, most: u32) {
    let place = s.flights[i].person.place;
    for _ in 0..most {
        let me = s.flights[i].person;
        let d = to - me.r;
        let far = (d.x * d.x + d.z * d.z).sqrt();
        if me.place != place || far < 0.1 {
            return;
        }
        let mut inputs = vec![Input::default(); s.flights.len()];
        inputs[i].walk = Walk {
            ahead: (far / 0.5).min(1.0),
            aside: 0.0,
            facing: libm::atan2(-d.z, d.x) - me.turned,
        };
        s.step(&inputs);
        let v = s.flights[i].person.v.norm();
        assert!(v <= RUN + 1e-9, "{v} m/s");
    }
    panic!("not at {to:?} but at {:?}", s.flights[i].person);
}

/// Two ships at neighbouring arms of Carillon.
fn harbour() -> State {
    let mut s = State::empty(7);
    s.universe = Some(Et(0.0));
    s.enter(1, Class::Kestrel, Start::Docked(Port::carillon(0)));
    s.enter(1, Class::Heron, Start::Docked(Port::carillon(1)));
    s
}

fn wait(s: &mut State, steps: u32) {
    for _ in 0..steps {
        s.step(&[]);
    }
}

/// From the helm of the Kestrel into the hall.
fn go_ashore(s: &mut State) {
    obey(s, 0, Order::GetUp);
    obey(s, 0, Order::Ride(false));
    wait(s, 120);
    assert!(near(
        s.flights[0].person.r,
        Vec3::new(23.5, -1.0, 0.0),
        0.01
    ));
    run_to(s, 0, Vec3::new(40.0, -1.0, 0.0), 600);
    assert_eq!(s.flights[0].person.place, Place::Station(Station::Carillon));
}

#[test]
fn from_the_own_helm_to_the_bridge_of_another_ship() {
    let mut s = harbour();
    let other = s.fight.crafts[1].id;
    go_ashore(&mut s);
    // Through the hall, round the plants in the middle of the way, and out on the next arm
    let arm = |x: f64| turned(Vec3::new(x, -1.0, 0.0), sim::constants::PI / 4.0);
    run_to(&mut s, 0, Vec3::new(27.0, -1.0, 0.0), 9_000);
    run_to(&mut s, 0, arm(27.0), 3_000);
    run_to(&mut s, 0, arm(180.0), 9_000);
    assert_eq!(s.flights[0].person.place, Place::Ship(other));
    for to in [(56.0, 0.0), (43.0, 0.0), (32.0, 0.0), (19.0, 0.0)] {
        run_to(&mut s, 0, Vec3::new(to.0, 0.0, to.1), 3_000);
    }
    obey(&mut s, 0, Order::Ride(true));
    wait(&mut s, 200);
    run_to(&mut s, 0, Vec3::new(22.4, 9.0, 0.0), 600);
    // The seat there belongs to somebody else.
    obey(&mut s, 0, Order::SitDown);
    assert!(!s.flights[0].person.seated);

    // The Heron leaves with its guest, who stands where they stood.
    wait(&mut s, 120);
    let before = s.flights[0].person.r;
    obey(&mut s, 1, Order::Undock);
    wait(&mut s, 600);
    assert_eq!(s.flights[1].phase, Phase::Free);
    assert!(near(s.flights[0].person.r, before, 1e-3));
    assert_eq!(s.flights[0].phase, Phase::Docked(Port::carillon(0)));
    // It leaves the world: nobody is lost with it.
    s.leave(other);
    wait(&mut s, 1);
    assert!(s.flights[0].person.seated);
    assert_eq!(s.flights[0].person.place, Place::Ship(s.fight.crafts[0].id));
}

#[test]
fn a_port_without_a_ship_stays_shut() {
    let mut s = harbour();
    obey(&mut s, 0, Order::GetUp);
    obey(&mut s, 0, Order::Ride(false));
    wait(&mut s, 120);
    s.flights[0].phase = Phase::Free;
    for _ in 0..600 {
        let ahead = Input {
            walk: Walk {
                ahead: 1.0,
                ..Walk::default()
            },
            ..Input::default()
        };
        s.step(&[ahead]);
        // Not even while the ship's computer flies.
        let me = s.flights[0].person;
        assert!(me.r.x < Class::Kestrel.port() - 0.5 && me.place == Place::Ship(s.own.max(1)));
    }
}

#[test]
fn whoever_is_on_foot_does_not_steer() {
    let mut s = State::new(3, Start::Docked(Port::HIGHWATCH));
    obey(&mut s, 0, Order::GetUp);
    obey(&mut s, 0, Order::Undock);
    assert!(
        matches!(s.flights[0].phase, Phase::Docked(_)),
        "the latches open from the helm only"
    );
    obey(&mut s, 0, Order::SitDown);
    assert!(s.flights[0].person.seated);
    obey(&mut s, 0, Order::Undock);
    assert_eq!(s.flights[0].phase, Phase::Free);
}

#[test]
fn the_people_of_a_station_keep_to_its_floor() {
    for place in Station::ALL {
        let plan = station(place);
        for n in 0..4_000 {
            for who in locals(place, f64::from(n) * 0.5) {
                let stands = plan.stand(who.r, |_| false);
                assert!(
                    near(stands, who.r, 0.02),
                    "{place:?} {who:?} would stand at {stands:?}"
                );
            }
        }
        // They move no faster than they walk.
        for (a, b) in locals(place, 100.0).iter().zip(locals(place, 100.1)) {
            assert!((a.r - b.r).norm() < 0.12);
        }
    }
}
