//! The three classes of ships (E-048): what they can do follows from their numbers, and none of
//! them is the right answer to everything.

use sim::bots::{Skill, duel};
use sim::class::Class;
use sim::combat::{BOOST, Controls, SIDE};
use sim::condition::Crew;
use sim::helm::{Rules, Steering};
use sim::person::Walk;
use sim::pilot::{STEP, Station};
use sim::sortie::{Input, Orders, Phase, Start, State};
use sim::{Seconds, Vec3};

fn far_out(class: Class) -> State {
    let mut s = State::empty(1);
    s.enter(1, class, Start::Meeting(0));
    s.fight.crafts[0].ship.v = s.station(Station::Highwatch).1;
    s
}

fn run(s: &mut State, c: &Controls, orders: Orders, seconds: f64) {
    let rules = Rules {
        steering: Steering::Direct,
        ..Rules::default()
    };
    for _ in 0..(seconds / STEP.0).round() as u32 {
        s.step(&[Input {
            controls: *c,
            rules,
            orders,
            walk: Walk::default(),
        }]);
    }
}

#[test]
fn engines_and_turning_are_as_named() {
    for class in Class::ALL {
        let mut s = far_out(class);
        let v = s.fight.crafts[0].ship.v;
        let nose = s.fight.crafts[0].ship.attitude.nose();
        let c = Controls {
            boost: true,
            ..Controls::default()
        };
        run(&mut s, &c, Orders::default(), 2.0);
        // Free fall changes the speed as well, by 8.7 m/s² times two seconds; along the nose,
        // which lies across the pull, nothing of it is seen.
        let gain = (s.fight.crafts[0].ship.v - v).dot(nose);
        let want = 2.0 * BOOST * class.thrust().0;
        assert!((gain / want - 1.0).abs() < 0.03, "{class:?}: {gain} {want}");

        let mut s = far_out(class);
        let c = Controls {
            yaw: 1.0,
            ..Controls::default()
        };
        run(&mut s, &c, Orders::default(), 4.0);
        let rate = s.fight.crafts[0].ship.rate.norm();
        let want = sim::helm::turning(class, &Rules::default()).1;
        assert!((rate / want - 1.0).abs() < 0.02, "{class:?}: {rate} {want}");
    }
    assert!(
        SIDE * Class::Albatross.thrust().1 > 5.0,
        "still more than a tug"
    );
}

/// Hulls for contact and targets for shots cover the same ship, and nothing reaches beyond the
/// docking port.
#[test]
fn hulls_fit_the_length() {
    for class in Class::ALL {
        for balls in [class.hull(), class.target()] {
            let nose = balls.iter().map(|b| b.0.x + b.1).fold(f64::MIN, f64::max);
            let tail = balls.iter().map(|b| b.0.x - b.1).fold(f64::MAX, f64::min);
            assert!(nose <= class.port() + 1.0, "{class:?} {nose}");
            let long = nose - tail;
            assert!(long > 0.85 * class.length(), "{class:?} {long}");
            assert!(long < 1.05 * class.length(), "{class:?} {long}");
        }
    }
}

/// Medium pilots of two classes against each other; answers how often each of them won.
fn contest(a: Class, b: Class, games: u32) -> (u32, u32) {
    let mut won = (0, 0);
    for seed in 0..games {
        let mut s = State::empty(seed);
        s.harbours = true;
        s.fight.reload = Seconds(12.0);
        // Each side in turn, so that neither order nor place helps.
        let swap = seed % 2 == 1;
        let (x, y) = if swap { (b, a) } else { (a, b) };
        s.enter(1, x, Start::Meeting(seed));
        s.enter(2, y, Start::Meeting(seed + 1 + seed % 3));
        for c in &mut s.fight.crafts {
            c.ship.crew = Crew::ready(Skill::Medium.gear());
        }
        for _ in 0..4 * 3600 {
            let moves = [duel(&s, 0, Skill::Medium), duel(&s, 1, Skill::Medium)];
            for (i, m) in moves.iter().enumerate() {
                if let Some(target) = m.1 {
                    s.launch(i, target);
                }
            }
            s.step(&moves.map(|m| m.0));
            if s.fight.crafts.iter().any(|c| !c.alive()) {
                break;
            }
        }
        let alive = [s.fight.crafts[0].alive(), s.fight.crafts[1].alive()];
        if alive[0] != alive[1] {
            if alive[usize::from(swap)] {
                won.0 += 1;
            } else {
                won.1 += 1;
            }
        }
    }
    won
}

#[test]
fn no_class_is_better_than_the_others_at_everything() {
    let pairs = [
        (Class::Kestrel, Class::Heron),
        (Class::Heron, Class::Albatross),
        (Class::Albatross, Class::Kestrel),
    ];
    let results: Vec<_> = std::thread::scope(|t| {
        let all: Vec<_> = pairs
            .map(|(a, b)| t.spawn(move || (a, b, contest(a, b, 120))))
            .into_iter()
            .collect();
        all.into_iter().map(|h| h.join().expect("runs")).collect()
    });
    for (a, b, (x, y)) in &results {
        println!("{a:?} {x} : {y} {b:?}");
    }
    for (a, b, (x, y)) in &results {
        let share = f64::from(*x) / f64::from(x + y);
        assert!((0.33..0.67).contains(&share), "{a:?} {x} : {y} {b:?}");
    }
}

fn berth() -> Orders {
    Orders {
        berth: true,
        autopilot: true,
        ..Orders::default()
    }
}

/// The whole way of a player alone, with the traffic running: from Carillon to the next
/// station and the one after it and home again, for every ship.
#[test]
fn every_ship_finds_its_way_through_the_traffic() {
    let worst: Vec<f64> = std::thread::scope(|t| {
        let all: Vec<_> = Class::ALL
            .iter()
            .flat_map(|&class| (0..4).map(move |k| (class, k)))
            .map(|(class, k)| {
                t.spawn(move || {
                    let mut s = State::alone(k * 1_013 + class.length() as u32, class, None);
                    let mut slowest: f64 = 0.0;
                    for station in [Station::Highwatch, Station::Longshore, Station::Carillon] {
                        s.aim_for(0, station);
                        s.undock(0);
                        let t0 = s.time.0;
                        while !matches!(s.flights[0].phase, Phase::Docked(_)) {
                            run(&mut s, &Controls::default(), berth(), 1.0);
                            assert!(
                                s.time.0 - t0 < 900.0,
                                "{class:?} {k} to {station:?}: {:?}",
                                s.local(0)
                            );
                        }
                        assert!(
                            matches!(s.flights[0].phase, Phase::Docked(p) if p.station == station)
                        );
                        assert_eq!(s.flights[0].bump.0, 0.0, "{class:?} {k} to {station:?}");
                        assert_eq!(s.fight.crafts[0].ship.hull, 1.0);
                        slowest = slowest.max(s.time.0 - t0);
                    }
                    slowest
                })
            })
            .collect();
        all.into_iter().map(|h| h.join().expect("runs")).collect()
    });
    println!("{worst:?}");
}

#[test]
fn alone_the_other_two_ships_lie_beside_and_can_be_changed_to() {
    for class in Class::ALL {
        let mut s = State::alone(3, class, None);
        assert_eq!(s.flights.len(), 1);
        assert_eq!(s.parked.len(), 2);
        assert_eq!(s.fight.crafts[0].ship.class, class);
        let Phase::Docked(home) = s.flights[0].phase else {
            panic!("docked");
        };
        assert_eq!(s.flights[0].goal.station, Station::Highwatch);
        let (other, berth) = (s.parked[0].class, s.parked[0].port);
        s.fight.crafts[0].ship.hull = 0.4;
        s.board(0, other);
        assert_eq!(s.fight.crafts[0].ship.class, other);
        assert_eq!(s.fight.crafts[0].ship.hull, 1.0);
        assert_eq!(s.flights[0].phase, Phase::Docked(berth));
        assert_eq!((s.parked[0].class, s.parked[0].port), (class, home));
        // All three ports are taken, whoever sits where.
        for port in [home, berth, s.parked[1].port] {
            assert!(s.occupied(usize::MAX, port));
        }
        // Not in flight, and not at another station.
        s.undock(0);
        let before = s.clone();
        s.board(0, class);
        assert_eq!(s, before);
    }
}

#[test]
fn a_taken_berth_is_changed_for_a_free_one() {
    let mut s = State::empty(1);
    s.enter(1, Class::Kestrel, Start::Approach);
    s.aim_for(0, Station::Carillon);
    let first = s.flights[0].goal;
    s.enter(2, Class::Heron, Start::Docked(first));
    s.step(&[Input::default(), Input::default()]);
    let second = s.flights[0].goal;
    assert!(second != first && second.station == Station::Carillon);
    // Somebody new gets one of the remaining seven.
    assert!(s.guest_berth() != first);
}

/// A flight beside the first ferry while that lies at Highwatch, `from` its middle, m, with a
/// speed towards it.
fn beside_the_ferry(from: Vec3, speed: f64) -> State {
    let mut s = State::alone(0, Class::Kestrel, Some(Start::Approach));
    while !s.vessels[0].docked || s.vessels[0].r.x > 1_000.0 {
        run(&mut s, &Controls::default(), Orders::default(), 1.0);
    }
    let boat = s.vessels[0].r;
    let (o, v) = s.station(Station::Highwatch);
    let q = s.station_attitude(sim::body::Body::Earth);
    s.fight.crafts[0].ship.r = o + q.apply(boat + from);
    s.fight.crafts[0].ship.v = v + q.apply(from * (-speed / from.norm()));
    s
}

#[test]
fn running_into_the_traffic_harms_only_the_fast() {
    // Slow, the ship keeps clear by itself.
    let mut s = beside_the_ferry(Vec3::new(-60.0, 0.0, 0.0), 4.0);
    run(&mut s, &Controls::default(), Orders::default(), 15.0);
    assert_eq!(s.flights[0].bump.0, 0.0);
    // Fast, nothing helps.
    let mut s = beside_the_ferry(Vec3::new(-100.0, 0.0, 0.0), 40.0);
    let hull = s.fight.crafts[0].ship.hull;
    run(&mut s, &Controls::default(), Orders::default(), 4.0);
    let bump = s.flights[0].bump.0;
    assert!(bump > 8.0, "{bump}");
    assert!(s.fight.crafts[0].ship.hull < hull - 0.05);
}

#[test]
fn whoever_drifts_in_the_way_is_shoved_aside_unharmed() {
    // Before the ferry's stern when it backs out.
    let mut s = beside_the_ferry(Vec3::new(0.0, 0.0, -40.0), 0.0);
    // Only the guard of an engine at work would get out of the way in time.
    let hull = s.fight.crafts[0].ship.hull;
    run(&mut s, &Controls::default(), Orders::default(), 120.0);
    assert_eq!(s.flights[0].phase, Phase::Free);
    assert_eq!(s.fight.crafts[0].ship.hull, hull);
}
