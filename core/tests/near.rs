//! Flying close to a station (E-039): the ship must come to rest before it, turning must be
//! nothing but turning, and a stick must be a speed.

use sim::class::Class;
use sim::combat::{Controls, SIDE};
use sim::helm::{Jets, REAL_SIDE, Rules, Steering, approach_speed};
use sim::person::Walk;
use sim::pilot::{Port, STEP, Station};
use sim::sortie::{Clearance, Input, Orders, Phase, Pointing, Reference, Start, State};
use sim::{Meters, Vec3};

/// A flight on its own: one input for the one ship.
trait Alone {
    fn go(&mut self, c: &Controls, rules: &Rules, orders: &Orders);
}

impl Alone for State {
    fn go(&mut self, c: &Controls, rules: &Rules, orders: &Orders) {
        self.step(&[Input {
            controls: *c,
            rules: *rules,
            orders: *orders,
            walk: Walk::default(),
        }]);
    }
}

const ORDERS: Orders = Orders {
    berth: false,
    autopilot: false,
    defence: false,
    reference: Reference::Auto,
    pointing: Pointing::Free,
};

const ALL: [Steering; 4] = [
    Steering::Direct,
    Steering::Follow,
    Steering::Cruise,
    Steering::Assist,
];

fn with(steering: Steering) -> Rules {
    Rules {
        steering,
        ..Rules::default()
    }
}

fn run(s: &mut State, c: &Controls, rules: &Rules, o: &Orders, seconds: f64) {
    for _ in 0..(seconds / STEP.0).round() as u32 {
        s.go(c, rules, o);
    }
}

fn to_port(s: &State, port: Port) -> f64 {
    (port.place() - s.local(0).port()).norm()
}

/// In the station's rest frame: `at` metres from the port of `goal` along its axis, `side` beside
/// it, with `speed` past it.
fn passing(at: f64, side: f64, speed: f64) -> State {
    let mut s = State::new(1, Start::Approach);
    s.flights[0].goal = Port::LONGSHORE;
    let (centre, moving) = s.station(Station::Longshore);
    let turn = s.station_attitude(sim::body::Body::Earth);
    let x = turn.apply(Vec3::new(1.0, 0.0, 0.0));
    let z = turn.apply(Vec3::new(0.0, 0.0, 1.0));
    s.fight.crafts[0].ship.r = centre + x * at + z * side;
    s.fight.crafts[0].ship.v = moving - x * speed;
    s
}

fn bow_to_port() -> Orders {
    Orders {
        pointing: Pointing::Goal,
        ..ORDERS
    }
}

#[test]
fn whoever_steers_at_the_station_stops_before_it_instead_of_circling() {
    // The case from the phone: 1.3 km beside it, 148 m/s, the crew worn out. Fourteen m/s² bend
    // such a flight to a circle of 148²/14 = 1.6 km, so it went round and round.
    let mut s = passing(300.0, 1_300.0, 148.0);
    s.fight.crafts[0].ship.exhausted = true;
    s.fight.crafts[0].ship.strain = 0.9;
    run(
        &mut s,
        &Controls::default(),
        &with(Steering::Assist),
        &bow_to_port(),
        90.0,
    );
    assert_eq!(s.flights[0].phase, Phase::Free);
    assert!(s.local(0).v.norm() < 0.1, "{:?}", s.local(0).v);
    assert!(to_port(&s, Port::LONGSHORE) < 450.0);
    assert!(!s.fight.crafts[0].ship.exhausted && s.fight.crafts[0].ship.strain < 0.1);
}

#[test]
fn no_steering_with_a_speed_of_its_own_crashes_into_the_station() {
    for (steering, throttle, boost) in [
        (Steering::Assist, 0.0, false),
        (Steering::Assist, 0.0, true),
        (Steering::Cruise, 1.0, false),
        (Steering::Cruise, 0.3, false),
    ] {
        let mut s = passing(300.0, 6_000.0, 0.0);
        // Nobody has asked for a port, so nobody lets it in.
        s.flights[0].clearance = Clearance::None;
        let c = Controls {
            throttle,
            boost,
            ..Controls::default()
        };
        let mut fastest: f64 = 0.0;
        for _ in 0..300 {
            run(&mut s, &c, &with(steering), &bow_to_port(), 1.0);
            fastest = fastest.max(s.local(0).v.norm());
            assert_eq!(
                s.flights[0].phase,
                Phase::Free,
                "{steering:?} {throttle} {boost}"
            );
        }
        assert!(fastest > 30.0);
        assert!(s.local(0).v.norm() < 1.5, "{steering:?} {:?}", s.local(0).v);
        assert!(
            to_port(&s, Port::LONGSHORE) < 450.0,
            "{steering:?} {}",
            to_port(&s, Port::LONGSHORE)
        );
    }
}

#[test]
fn after_undocking_turning_is_only_turning() {
    for steering in ALL {
        let mut s = State::new(1, Start::Docked(Port::HIGHWATCH));
        let docked = s.local(0).attitude.nose();
        s.undock(0);
        // Turning at once must neither stop the ship in the door nor make it drift.
        let turn = Controls {
            yaw: 0.6,
            pitch: 0.3,
            ..Controls::default()
        };
        run(&mut s, &turn, &with(steering), &ORDERS, 3.0);
        let mut waited = 3;
        while s.flights[0].leaving.is_some() {
            run(&mut s, &turn, &with(steering), &ORDERS, 1.0);
            waited += 1;
            assert!(waited < 12, "still backing out");
        }
        run(&mut s, &turn, &with(steering), &ORDERS, 1.0);
        let (before, nose) = (s.local(0).r, s.local(0).attitude.nose());
        assert!(nose.dot(docked) < 0.6, "it has turned on its way out");
        // Back again: held on, the nose would by now point straight up and stay there.
        let turn = Controls {
            yaw: -0.6,
            pitch: -0.3,
            ..Controls::default()
        };
        run(&mut s, &turn, &with(steering), &ORDERS, 3.0);
        assert!(s.flights[0].fine);
        assert!(s.local(0).attitude.nose().dot(nose) < 0.6, "it turns");
        let way = (s.local(0).r - before).norm();
        assert!(way < 0.3, "{steering:?} moved {way} m while turning");
    }
}

#[test]
fn close_by_a_stick_is_a_speed_and_letting_go_means_stop() {
    for steering in ALL {
        let mut s = passing(320.0, 0.0, 0.0);
        let half = Controls {
            right: 0.5,
            ..Controls::default()
        };
        run(&mut s, &half, &with(steering), &ORDERS, 3.0);
        // Half of twelve, across the way to the station so that nothing limits it.
        assert!(
            (s.local(0).v.norm() - 6.0).abs() < 0.3,
            "{:?}",
            s.local(0).v
        );
        run(&mut s, &Controls::default(), &with(steering), &ORDERS, 3.0);
        assert!(s.local(0).v.norm() < 0.05);
        // What the player reads says so too.
        assert!(s.seen(0).crafts[0].ship.v.norm() < 0.05);
    }
}

#[test]
fn the_assist_can_leave_again_and_the_lever_is_never_in_doubt() {
    // Away from the station: full thrust leads out of the zone and up to speed.
    let away = Orders {
        pointing: Pointing::Out,
        ..ORDERS
    };
    let mut s = passing(320.0, 0.0, 0.0);
    run(
        &mut s,
        &Controls::default(),
        &with(Steering::Assist),
        &away,
        15.0,
    );
    let ahead = Controls {
        boost: true,
        ..Controls::default()
    };
    run(&mut s, &ahead, &with(Steering::Assist), &away, 8.0);
    assert!(s.local(0).v.norm() > 100.0);
    // With the lever Newton rules, near or not: half of 50 m/s² for a second. Faster than the
    // fine control allows, the ship keeps its speed.
    let mut s = passing(320.0, 0.0, 0.0);
    run(
        &mut s,
        &Controls::default(),
        &with(Steering::Direct),
        &away,
        15.0,
    );
    let engine = Controls {
        throttle: 0.5,
        ..Controls::default()
    };
    run(&mut s, &engine, &with(Steering::Direct), &away, 1.0);
    let v = s.local(0).v.norm();
    assert!((v - 25.0).abs() < 0.2, "{v}");
    run(
        &mut s,
        &Controls::default(),
        &with(Steering::Direct),
        &away,
        2.0,
    );
    assert!((s.local(0).v.norm() - v).abs() < 0.2);
}

#[test]
fn the_approach_speed_leaves_room_to_stop() {
    for jets in [Jets::Agile, Jets::Realistic] {
        let rules = Rules {
            jets,
            ..with(Steering::Assist)
        };
        let side = if jets == Jets::Agile { SIDE } else { REAL_SIDE };
        for gap in [5.0, 50.0, 500.0, 5_000.0] {
            // v² / 2a must fit into the gap.
            let v = approach_speed(Meters(gap), Class::Kestrel, &rules).0;
            assert!(v * v / (2.0 * side) < gap, "{gap} {v}");
        }
    }
}

#[test]
fn stop_ends_before_the_station_and_keeps_the_exhaust_away_from_it() {
    let stop = Controls {
        stop: true,
        ..Controls::default()
    };
    // 100 m/s from 1.5 km: 650 m while turning round, 142 m at 3.6 g.
    for jets in [Jets::Agile, Jets::Realistic] {
        let rules = Rules {
            jets,
            ..with(Steering::Direct)
        };
        let mut s = passing(1_500.0, 0.0, 100.0);
        let mut burning = 0;
        for _ in 0..(25.0 / STEP.0) as u32 {
            run(&mut s, &stop, &rules, &ORDERS, STEP.0);
            burning += u32::from(s.fight.crafts[0].ship.engine > 0.0);
            assert_eq!(s.flights[0].phase, Phase::Free);
            assert!(to_port(&s, Port::LONGSHORE) > 400.0);
        }
        // Ninety of the hundred m/s, give or take what one step of 0.6 m/s does.
        let seconds = f64::from(burning) * STEP.0;
        assert!(
            (seconds - 90.0 / (3.6 * 9.80665)).abs() < 0.1,
            "{seconds} s"
        );
        assert!(s.local(0).v.norm() < 0.01, "{:?}", s.local(0).v);
    }
    // 15 m/s from close by: 45 m with real thrusters, no need for the engine.
    let rules = Rules {
        jets: Jets::Realistic,
        ..with(Steering::Direct)
    };
    let mut s = passing(180.0, 0.0, 15.0);
    for _ in 0..(12.0 / STEP.0) as u32 {
        run(&mut s, &stop, &rules, &ORDERS, STEP.0);
        assert!(s.fight.crafts[0].ship.engine == 0.0);
    }
    assert!(s.local(0).v.norm() < 0.01, "{:?}", s.local(0).v);
    assert_eq!(s.flights[0].bump.0, 0.0);
}
