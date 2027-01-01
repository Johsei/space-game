//! Which way is down on board (AP-59), and how people stand, float and hold on there (AP-60).

use sim::arena::{Order, obey};
use sim::class::Class;
use sim::constants::G0;
use sim::helm::Steering;
use sim::inside::ship;
use sim::person::{MIDDLE, Person, Walk};
use sim::pilot::{Attitude, STEP, Station};
use sim::sortie::{Input, Start, State, Watch};
use sim::vec3::Vec3;
use sim::weight::Motion;

/// A Kestrel in free flight whose player has just got up.
fn aboard() -> State {
    let mut s = State::empty(5);
    s.enter(1, Class::Kestrel, Start::Raid);
    obey(&mut s, 0, Order::GetUp);
    // It lies still before anything is measured.
    for _ in 0..600 {
        s.step(&[]);
    }
    s
}

fn step(s: &mut State, walk: Walk) -> Person {
    s.step(&[Input {
        walk,
        ..Input::default()
    }]);
    s.flights[0].person
}

#[test]
fn a_thrown_ball_flies_as_seen_from_outside() {
    // Somebody lets go in a ship that turns faster and faster and pushes: from outside they fly
    // straight on. The way they take as seen from inside is integrated and compared with that.
    let push = Vec3::new(0.7, 3.0, -0.4);
    let axis = Vec3::new(0.0, 0.6, 0.8);
    let (rate, spin) = (0.3, 0.1);
    let (r0, v0) = (Vec3::new(2.0, 20.0, -1.0), Vec3::new(0.3, -0.2, 0.5));
    let (mut r, mut v) = (r0, v0);
    // The ship from outside: its middle, speed and attitude.
    let (mut at, mut speed) = (Vec3::ZERO, Vec3::ZERO);
    let turned = |t: f64| Attitude::about(axis, rate * t + spin * t * t / 2.0);
    let dt = 1e-4;
    let n = 20_000;
    for k in 0..n {
        let t = f64::from(k) * dt;
        let w = axis * (rate + spin * (t + dt / 2.0));
        let motion = Motion {
            push,
            rate: w,
            spin: axis * spin,
            arm: Vec3::ZERO,
            unrolled: false,
        };
        let half = v + motion.felt(r, v) * (dt / 2.0);
        let mid = r + v * (dt / 2.0);
        v = v + motion.felt(mid, half) * dt;
        r = r + half * dt;
        let a = turned(t + dt / 2.0).apply(push);
        at = at + speed * dt + a * (dt * dt / 2.0);
        speed = speed + a * dt;
    }
    let t = f64::from(n) * dt;
    let outside = r0 + (v0 + (axis * rate).cross(r0)) * t;
    let seen = turned(t).inverse().apply(outside - at);
    assert!((seen - r).norm() < 2e-3, "{seen:?} {r:?}");
}

#[test]
fn main_engine_turn_and_spin_give_the_weight_one_expects() {
    // One g of thrust: the floor carries one g.
    let still = Motion {
        push: Vec3::new(0.0, G0, 0.0),
        ..Motion::STILL
    };
    let down = still.felt(Vec3::new(1.0, 20.0, 1.0), Vec3::ZERO);
    assert!((down - Vec3::new(0.0, -G0, 0.0)).norm() < 1e-12);
    // 400 m from the axis at one and a half turns a minute: 0.157 rad/s, 9.87 m/s² outwards; whoever
    // flies against the turn with 62.8 m/s stands still for somebody outside, …
    let rate = 1.5 * 2.0 * std::f64::consts::PI / 60.0;
    let wheel = Motion {
        rate: Vec3::new(rate, 0.0, 0.0),
        ..Motion::STILL
    };
    let r = Vec3::new(0.0, 400.0, 0.0);
    assert!((wheel.felt(r, Vec3::ZERO).y - 9.87).abs() < 0.01);
    let against = Vec3::new(0.0, 0.0, -rate * 400.0);
    // … which from inside is a circle around the axis: it takes the same 9.87 m/s² inwards.
    let seen = wheel.felt(r, against);
    assert!((seen + Vec3::new(0.0, 9.87, 0.0)).norm() < 0.01, "{seen:?}");
}

#[test]
fn boots_hold_without_weight_and_let_go_when_switched_off() {
    let mut s = aboard();
    let start = s.flights[0].person;
    assert!(!start.adrift, "{start:?}");
    for _ in 0..120 {
        assert!(!step(&mut s, Walk::default()).adrift);
    }
    let loose = Walk {
        loose: true,
        ..Walk::default()
    };
    for _ in 0..60 {
        step(&mut s, loose);
    }
    let me = s.flights[0].person;
    assert!(me.adrift && me.r.y > start.r.y - 0.7, "{me:?}");
    // On again: after a while they stand.
    for _ in 0..600 {
        step(&mut s, Walk::default());
    }
    let me = s.flights[0].person;
    assert!(!me.adrift && (me.r.y - start.r.y).abs() < 1e-6, "{me:?}");
}

#[test]
fn whoever_floats_gets_through_the_shaft_to_every_deck() {
    let mut s = aboard();
    let plan = ship(Class::Kestrel);
    let to = |s: &mut State, goal: Vec3, most: u32| {
        for _ in 0..most {
            let me = s.flights[0].person;
            let way = goal - me.r - MIDDLE;
            if way.norm() < 0.25 {
                return;
            }
            let flat = (way.x * way.x + way.z * way.z).sqrt();
            let walk = Walk {
                ahead: way.norm().min(1.0),
                facing: libm::atan2(-way.z, way.x) - me.turned,
                pitch: libm::atan2(way.y, flat),
                loose: true,
                ..Walk::default()
            };
            let me = step(s, walk);
            // Never in a wall
            let at = me.r + MIDDLE;
            assert!((plan.float(at, |_| false, true) - at).norm() < 1e-6 || !me.adrift);
        }
        panic!("not at {goal:?}: {:?}", s.flights[0].person);
    };
    let high = Vec3::new(0.0, 1.0, 0.0);
    to(&mut s, Vec3::new(-3.0, 23.5, 0.0), 900);
    to(&mut s, Vec3::new(0.0, 23.5, 0.0), 900);
    for y in [20.3, 17.7, 15.1] {
        to(&mut s, Vec3::new(0.0, y, 0.0) + high, 900);
        to(&mut s, Vec3::new(1.2, y, 0.0) + high, 900);
        to(&mut s, Vec3::new(0.0, y, 0.0) + high, 900);
    }
    // Up again, all the way to the port, which is shut.
    to(&mut s, Vec3::new(0.0, 27.5, 0.0), 1_800);
}

/// The lever at `throttle` for some seconds.
fn burn(s: &mut State, throttle: f64, seconds: f64) {
    let mut x = Input::default();
    x.rules.steering = Steering::Direct;
    x.controls.throttle = throttle;
    for _ in 0..(seconds / STEP.0).round() as u32 {
        s.step(&[x]);
    }
}

#[test]
fn the_ship_goes_on_as_it_was_left() {
    let mut s = State::empty(5);
    s.enter(1, Class::Heron, Start::Raid);
    // Hard thrust keeps everybody in their seat.
    burn(&mut s, 1.0, 3.0);
    assert!(s.felt_by(0).norm() > 2.0 * G0 && !s.can_get_up(0));
    s.get_up(0);
    assert!(s.flights[0].person.seated);
    // With a little less than a g one gets up, and it stays that: after 10 s the ship is 10 s times as
    // much faster, and the floor carries it.
    let light = 0.9 * G0 / (s.felt_by(0).norm());
    burn(&mut s, light, 3.0);
    let push = s.felt_by(0).norm();
    assert!((push - 0.9 * G0).abs() < 0.1, "{push}");
    s.get_up(0);
    let (v, nose) = (
        s.fight.crafts[0].ship.v,
        s.fight.crafts[0].ship.attitude.nose(),
    );
    let t = 10.0;
    for _ in 0..(t / STEP.0).round() as u32 {
        s.step(&[]);
    }
    let me = s.flights[0].person;
    assert!(!me.seated && !me.adrift, "{me:?}");
    let faster = (s.fight.crafts[0].ship.v - v).dot(nose);
    // Gravity adds or takes a little that the crew does not feel.
    assert!((faster - push * t).abs() < 0.1 * push * t, "{faster}");
    // Engine off: nobody weighs anything, and nothing brakes the ship.
    s.to_helm(0);
    burn(&mut s, 0.0, 1.0);
    s.get_up(0);
    for _ in 0..600 {
        s.step(&[]);
        assert!(s.fight.crafts[0].ship.engine == 0.0);
    }
    assert!(s.felt_by(0).norm() < 0.01 * G0);
}

#[test]
fn nobody_flies_into_a_station_because_the_helm_is_empty() {
    for speed in [40.0, 300.0] {
        let mut s = State::empty(5);
        s.enter(1, Class::Heron, Start::Raid);
        let (at, moves) = s.station(Station::Highwatch);
        let away = Vec3::new(1.0, 0.0, 0.0);
        let ship = &mut s.fight.crafts[0].ship;
        (ship.r, ship.v) = (at + away * 12_000.0, moves - away * speed);
        s.step(&[Input::default()]);
        burn(&mut s, 0.0, 0.1);
        s.get_up(0);
        assert_eq!(s.flights[0].watch, Watch::Coast);
        for _ in 0..(400.0 / STEP.0) as u32 {
            s.step(&[]);
        }
        let c = &s.fight.crafts[0];
        let hull = c.ship.hull;
        assert!(hull > 0.999 && s.flights[0].bump.0 < 0.5, "{speed}: {hull}");
        assert_eq!(s.flights[0].watch, Watch::Alone);
    }
}

#[test]
fn a_ladder_is_climbed_hand_over_hand_and_a_lift_ridden() {
    let plan = ship(Class::Heron);
    let (ladder, lift) = (plan.ladder.unwrap(), plan.lift.unwrap());
    let mut s = State::empty(5);
    s.enter(1, Class::Heron, Start::Raid);
    burn(&mut s, 1.0, 1.0);
    let full = s.felt_by(0).norm();
    burn(&mut s, 0.9 * G0 / full, 4.0);
    s.get_up(0);
    let stand = |s: &mut State, at: Vec3, y: f64| {
        let me = &mut s.flights[0].person;
        (me.r, me.v) = (Vec3::new(at.x, y, at.z), Vec3::ZERO);
        s.ride(0, true);
        assert!(s.flights[0].person.lift.is_some());
    };
    let ahead = |ahead| Walk {
        ahead,
        ..Walk::default()
    };
    // At 0.9 g nobody climbs faster than people do, about 1.3 m/s, and always beside the rungs.
    let from = ladder.stops[1];
    stand(&mut s, ladder.at, from);
    let rungs = plan.rungs().unwrap();
    let mut n = 0;
    while s.flights[0].person.lift.is_some() {
        let me = step(&mut s, Walk::default());
        n += 1;
        assert!(me.v.y.abs() < 1.31 && n < 60 * 20, "{me:?}");
        let off = me.r.x.abs().max((me.r.z - rungs.z).abs());
        assert!(me.r.y < from + 0.1 || off < 0.02, "{me:?}");
    }
    let took = f64::from(n) * STEP.0;
    let high = ladder.stops[2] - from;
    assert!((s.flights[0].person.r.y - ladder.stops[2]).abs() < 1e-9);
    assert!(took > high / 1.3 && took < high / 1.3 + 2.0, "{took} s");
    // Half way the stick turns them back.
    stand(&mut s, ladder.at, from);
    for _ in 0..240 {
        step(&mut s, ahead(1.0));
    }
    assert_eq!(s.flights[0].person.lift, Some(ladder.stops[2]));
    step(&mut s, ahead(-1.0));
    assert_eq!(s.flights[0].person.lift, Some(from));
    // The cab is faster, and does not care for the stick.
    stand(&mut s, lift.at, from);
    let mut was = s.flights[0].person;
    let (mut fastest, mut hardest, mut n) = (0.0_f64, 0.0_f64, 0);
    while s.flights[0].person.lift.is_some() {
        let me = step(&mut s, ahead(-1.0));
        fastest = fastest.max(me.v.y);
        hardest = hardest.max((me.v.y - was.v.y).abs() / STEP.0);
        // It never moves with open doors.
        assert!(was.r == me.r || me.shut >= 1.0, "{me:?}");
        was = me;
        n += 1;
    }
    assert!((s.flights[0].person.r.y - lift.stops[2]).abs() < 1e-9);
    assert!(fastest > 3.0 && f64::from(n) * STEP.0 < took);
    // Nobody is thrown off their feet: a quick lift in a house has 1.5 m/s².
    assert!(hardest < 2.2, "{hardest} m/s²");
}

#[test]
fn a_lift_goes_to_the_deck_one_chooses() {
    let cab = ship(Class::Albatross).lift.unwrap();
    let mut s = State::empty(5);
    s.enter(1, Class::Albatross, Start::Raid);
    s.get_up(0);
    let (low, high) = (cab.stops[0], *cab.stops.last().unwrap());
    let me = &mut s.flights[0].person;
    (me.r, me.v) = (Vec3::new(cab.at.x, low, cab.at.z), Vec3::ZERO);
    // Where it is already it does not go, and there is no seventh deck.
    for n in [0, 6] {
        s.ride_to(0, n);
        assert_eq!(s.flights[0].person.lift, None);
    }
    s.ride_to(0, 5);
    let mut t = 0.0;
    while s.flights[0].person.lift.is_some() && t < 60.0 {
        step(&mut s, Walk::default());
        t += STEP.0;
    }
    assert!((s.flights[0].person.r.y - high).abs() < 1e-9);
    // 49.4 m at 3.5 m/s, 2.5 s to gain and to lose that speed, and the doors twice
    let least = (high - low) / 3.5 + 3.5 / 1.4 + 2.0;
    assert!(t > least && t < least + 2.5, "{t} s, at least {least} s");
}
