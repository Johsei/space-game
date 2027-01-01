//! Ships and stations from inside (E-055): nobody gets lost, stuck or through a wall.

use sim::arena::{Order, obey};
use sim::class::Class;
use sim::inside::{DECKS, Joint, Kind, LOCK_FLOOR, Leg, Plan, ship, station, turned};
use sim::person::{Place, RUN, Walk};
use sim::pilot::{Port, Station};
use sim::sortie::{Input, Phase, Start, State};
use sim::wear::{Mark, Scar};
use sim::{Et, Vec3};

fn plans() -> Vec<(String, &'static Plan)> {
    let ships = Class::ALL.map(|c| (format!("{c:?}"), ship(c)));
    // Tidewater is too long for a walk through every corner, see tests/gateway.rs.
    let stations = [Station::Carillon, Station::Highwatch, Station::Longshore];
    let stations = stations.map(|s| (format!("{s:?}"), station(s)));
    ships.into_iter().chain(stations).collect()
}

fn near(a: Vec3, b: Vec3, off: f64) -> bool {
    (a - b).norm() < off
}

/// Every place that can be reached on foot, by ladder and by lift from `start`, on a grid of 20 cm.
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
        let start = if plan.tower {
            // Where the ladder from the port ends.
            Vec3::new(0.0, *plan.ladder.unwrap().stops.last().unwrap(), 0.0)
        } else {
            plan.stand(Vec3::new(plan.port - 1.5, LOCK_FLOOR, 0.0), |_| true)
        };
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
                plan.lift.or(plan.ladder).is_none()
                    || all.iter().any(|q| plan.stop(*q, up).is_some()),
                "{name}: no way {way}"
            );
        }
        // Into the cab on every deck, and not through its walls
        for (l, y) in plan
            .lift
            .filter(|_| plan.tower)
            .iter()
            .flat_map(|l| l.stops.iter().map(move |y| (l, *y)))
        {
            let at = Vec3::new(l.at.x, y, l.at.z);
            assert!(
                all.iter().any(|q| near(*q, at, 0.2)),
                "{name}: the lift at {y}"
            );
            assert!(
                plan.stop(at, y < l.stops[1]).is_some(),
                "{name}: the lift at {y}"
            );
            for (x, z) in [(1.0, 0.0), (0.0, 1.0), (0.0, -1.0)] {
                let through = at + Vec3::new(x, 0.0, z) * (l.radius + 0.06);
                assert!(!plan.free(through), "{name}: the wall at {y}");
            }
        }
    }
}

#[test]
fn rooms_of_a_ship_lie_inside_its_hull() {
    // The spheres the hull touches things with are a little smaller than the model in some places;
    // the domes over the bridges and the tower stand out of them.
    for class in Class::ALL {
        for a in ship(class).areas {
            if matches!(
                a.kind,
                Kind::Bridge | Kind::Corridor | Kind::Door | Kind::Gap
            ) {
                continue;
            }
            for end in [a.from, a.to] {
                let middle = DECKS.apply(end + Vec3::new(0.0, a.high / 2.0, 0.0));
                let near = |b: &(Vec3, f64)| (middle - b.0).norm() < b.1 + 1.5;
                assert!(class.hull().iter().any(near), "{class:?}: {a:?}");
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
            for p in [Vec3::new(3.0, 1.0, -2.0), Vec3::new(0.0, class.port(), 0.0)] {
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
            ..Walk::default()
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

/// From the helm of the Kestrel into the hall: to the shaft, and with its lift out through the port.
fn go_ashore(s: &mut State) {
    obey(s, 0, Order::GetUp);
    run_to(s, 0, Vec3::new(0.0, 22.9, 0.0), 600);
    obey(s, 0, Order::Ride(true));
    wait(s, 300);
    let me = s.flights[0].person;
    assert_eq!(me.place, Place::Station(Station::Carillon));
    assert!(near(me.r, Vec3::new(171.0, -1.0, 0.0), 0.3), "{me:?}");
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
    // Along the ladder to the highest deck, and with the lift down to the one of the bridge.
    wait(&mut s, 600);
    let lift = ship(Class::Heron).lift.unwrap();
    run_to(&mut s, 0, Vec3::new(0.4, 60.4, lift.at.z), 600);
    run_to(&mut s, 0, lift.at + Vec3::new(0.0, 60.4, 0.0), 600);
    // Asked again on the way it goes on to the stop after that, or turns back.
    for up in [false, false, false, false, true] {
        obey(&mut s, 0, Order::Ride(up));
        wait(&mut s, 5);
    }
    assert_eq!(s.flights[0].person.lift, Some(60.4));
    wait(&mut s, 120);
    for _ in 0..3 {
        obey(&mut s, 0, Order::Ride(false));
        wait(&mut s, 5);
    }
    wait(&mut s, 1_500);
    let me = s.flights[0].person.r;
    run_to(&mut s, 0, Vec3::new(0.4, me.y, me.z), 600);
    run_to(&mut s, 0, Vec3::new(-0.8, me.y, 0.0), 600);
    let helm = ship(Class::Heron).helm.unwrap();
    run_to(&mut s, 0, helm.beside, 2_000);
    // The seat there belongs to somebody else.
    obey(&mut s, 0, Order::SitDown);
    assert!(!s.flights[0].person.seated);

    // The Heron leaves with its guest, whom its boots hold where they stood.
    wait(&mut s, 120);
    let before = s.flights[0].person.r;
    obey(&mut s, 1, Order::Undock);
    wait(&mut s, 600);
    assert_eq!(s.flights[1].phase, Phase::Free);
    assert!(near(s.flights[0].person.r, before, 0.3));
    assert_eq!(s.flights[0].phase, Phase::Docked(Port::carillon(0)));
    // It leaves the world: nobody is lost with it.
    s.leave(other);
    wait(&mut s, 1);
    assert!(s.flights[0].person.seated);
    assert_eq!(s.flights[0].person.place, Place::Ship(s.fight.crafts[0].id));
}

#[test]
fn a_port_without_a_station_stays_shut() {
    let mut s = harbour();
    obey(&mut s, 0, Order::GetUp);
    run_to(&mut s, 0, Vec3::new(0.0, 22.9, 0.0), 600);
    s.flights[0].phase = Phase::Free;
    obey(&mut s, 0, Order::Ride(true));
    assert_eq!(s.flights[0].person.lift, None);
    for _ in 0..900 {
        // Boots off, and up the shaft as fast as they can
        let up = Input {
            walk: Walk {
                ahead: 1.0,
                pitch: 1.5,
                sprint: true,
                loose: true,
                ..Walk::default()
            },
            ..Input::default()
        };
        s.step(&[up]);
        let me = s.flights[0].person;
        assert!(me.r.y + 1.0 < Class::Kestrel.port());
        assert_eq!(me.place, Place::Ship(s.own.max(1)));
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

/// How far somebody stands from where the floor would have them, m.
fn off_the_floor(s: &State, place: Place, r: Vec3) -> f64 {
    s.plan(place)
        .map_or(0.0, |p| (p.stand(r, |_| true) - r).norm())
}

#[test]
fn from_every_thing_to_every_other_there_is_a_way() {
    for (name, plan) in plans() {
        let spots = plan.spots();
        assert!(spots.len() > 3, "{name}: {}", spots.len());
        for (k, s) in spots.iter().enumerate() {
            assert!(plan.free(s.at), "{name}: {s:?} is not free");
            let to = spots[(k * 7 + 3) % spots.len()].at;
            let mut at = s.at;
            for n in 0.. {
                assert!(n < 80, "{name}: {:?} to {to:?} hangs at {at:?}", s.at);
                if (at - to).norm() < 0.3 {
                    break;
                }
                match plan.way(at, to) {
                    Some(Leg::Walk(p)) => {
                        // In steps, as somebody walks who does not see the walls.
                        for _ in 0..2_000 {
                            let d = Vec3::new(p.x - at.x, 0.0, p.z - at.z);
                            if d.norm() < 0.1 {
                                break;
                            }
                            at = plan.stand(at + d / d.norm() * 0.08, |_| false);
                        }
                    }
                    Some(Leg::Ride(up)) => at.y = plan.stop(at, up).expect("a lift"),
                    None => panic!("{name}: no way from {at:?} to {to:?}"),
                }
            }
        }
    }
}

#[test]
fn the_people_of_a_station_do_things_and_walk_through_nobody() {
    let mut s = harbour();
    go_ashore(&mut s);
    // In the middle of the way
    run_to(&mut s, 0, Vec3::new(27.0, -1.0, 0.0), 9_000);
    wait(&mut s, 60);
    assert!(s.folk.len() >= 10, "{} people", s.folk.len());
    let start: Vec<Vec3> = s.folk.iter().map(|f| f.me.r).collect();
    let mut seen = std::collections::BTreeSet::new();
    let mut moved = vec![0.0_f64; s.folk.len()];
    for n in 0..60 * 180 {
        wait(&mut s, 1);
        let me = s.flights[0].person;
        for (k, f) in s.folk.iter().enumerate() {
            seen.insert(format!("{:?}", f.doing));
            moved[k] = moved[k].max((f.me.r - start[k]).norm());
            if f.me.lift.is_none() {
                assert!(off_the_floor(&s, f.me.place, f.me.r) < 0.05, "{n}: {f:?}");
            }
            let most = if f.me.lift.is_some() { 5.1 } else { 2.6 };
            assert!(f.me.v.norm() < most, "{f:?}");
            let gap = (f.me.r - me.r).norm();
            assert!(gap > 0.4, "{n}: {gap} m from {f:?}");
        }
    }
    let walked = moved.iter().filter(|m| **m > 5.0).count();
    assert!(walked * 3 > moved.len() * 2, "{moved:?}");
    assert!(seen.len() >= 5, "{seen:?}");
}

#[test]
fn one_jumps_ducks_and_runs() {
    let mut s = harbour();
    go_ashore(&mut s);
    run_to(&mut s, 0, Vec3::new(27.0, -1.0, 0.0), 9_000);
    let with = |walk: Walk| Input {
        walk,
        ..Input::default()
    };
    let facing = s.flights[0].person.heading - s.flights[0].person.turned;
    let floor = s.flights[0].person.r.y;
    // Nothing weighs anything here: whoever jumps flies off with 1.8 m/s, …
    s.step(&[with(Walk {
        jump: true,
        facing,
        ..Walk::default()
    })]);
    let rest = Walk {
        facing,
        ..Walk::default()
    };
    for _ in 0..30 {
        s.step(&[with(rest)]);
    }
    let me = s.flights[0].person;
    assert!(me.adrift && (me.r.y - floor - 0.9).abs() < 0.1, "{me:?}");
    // … and their boots get them back when they want nothing else.
    for _ in 0..480 {
        s.step(&[with(rest)]);
    }
    let me = s.flights[0].person;
    assert!(!me.adrift && (me.r.y - floor).abs() < 1e-9, "{me:?}");
    let speed = |s: &mut State, walk: Walk| {
        for _ in 0..60 {
            s.step(&[with(Walk {
                ahead: 1.0,
                facing,
                ..walk
            })]);
        }
        s.flights[0].person
    };
    let fast = speed(
        &mut s,
        Walk {
            sprint: true,
            ..Walk::default()
        },
    );
    assert!((fast.v.norm() - 3.4).abs() < 0.1, "{} m/s", fast.v.norm());
    let low = speed(
        &mut s,
        Walk {
            duck: true,
            sprint: true,
            ..Walk::default()
        },
    );
    assert!(low.v.norm() < 2.0 && low.tall() < 1.2, "{low:?}");
}

#[test]
fn a_shot_ends_at_walls_and_closed_doors() {
    // The bridge of the Kestrel: a cockpit with the lift behind.
    let plan = ship(Class::Kestrel);
    let from = plan.helm.unwrap().beside + Vec3::new(0.0, 1.6, 0.0);
    for n in 0..64 {
        let a = f64::from(n) * 0.1;
        let dir = Vec3::new(libm::cos(a), 0.0, libm::sin(a));
        let open = plan.reach(from, dir, 60.0, |_| false);
        let shut = plan.reach(from, dir, 60.0, |_| true);
        assert!(shut <= open + 1e-9 && open < 40.0, "{n}: {shut} {open}");
        // Just before the end it is still inside.
        let at = from + dir * (shut - 0.4).max(0.0);
        assert!(plan.ceiling(at).is_finite());
    }
}

#[test]
fn a_shot_comes_into_the_room_behind_the_hull() {
    // The hold of the Kestrel: floor at 15.1, 2.6 m from its middle to the wall at +z, 2.35 m high;
    // the hull is 4.15 m out.
    let hit = |at: Vec3, way: Vec3, mark: Mark| {
        let scar = Scar {
            mark,
            at,
            way,
            size: 0.3,
            since: 0.0,
        };
        scar.gash(ship(Class::Kestrel))
    };
    let (out, side) = (Vec3::new(0.0, 0.0, 1.0), Vec3::new(16.1, 0.0, 4.15));
    for way in [out * -1.0, out] {
        // The same hole, whichever way it was shot.
        let g = hit(side, way, Mark::Hole).unwrap();
        assert!(near(g.at, Vec3::new(0.0, 16.1, 2.6), 1e-9), "{g:?}");
        assert!(near(g.out, out, 1e-9) && (g.deep - 1.55).abs() < 0.06);
    }
    // At a slant it comes in further aft, still through the same wall.
    let slant = Vec3::new(-0.3, 0.0, -1.0) / 1.09_f64.sqrt();
    let g = hit(side, slant, Mark::Hole).unwrap();
    assert!(near(g.at, Vec3::new(0.0, 16.1 - 0.3 * 1.55, 2.6), 1e-9));
    // Dents are not open, and behind the engine there are no rooms.
    assert_eq!(hit(side, out, Mark::Dent), None);
    assert_eq!(
        hit(Vec3::new(-15.0, 0.0, 4.0), out * -1.0, Mark::Hole),
        None
    );
}
