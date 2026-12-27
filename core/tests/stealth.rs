//! The stealth practice (AP-50): what is seen from where, what hunters make of it, and whether
//! flying quietly pays.

use sim::Vec3;
use sim::class::Class;
use sim::combat::Controls;
use sim::helm::{Rules, Steering};
use sim::pilot::Station;
use sim::sortie::{HARBOUR, Input, Phase, State};
use sim::stealth::{HARBOUR_SPEED, Level, Mood, Stealth, seen_from};

fn input(controls: Controls) -> Input {
    let mut x = Input {
        controls,
        rules: Rules {
            steering: Steering::Direct,
            engine_burn: 1.0,
            jet_burn: 0.1,
            ..Rules::default()
        },
        ..Input::default()
    };
    x.orders.defence = true;
    x
}

/// Turns the nose to `way` (axes of the world) with the sticks a player has.
fn turn(world: &State, way: Vec3, c: &mut Controls) -> f64 {
    let craft = &world.fight.crafts[0];
    let (yaw, pitch) = sim::helm::aim(&craft.ship, &craft.rules, craft.around.up, way);
    (c.yaw, c.pitch) = (yaw, pitch);
    craft.ship.attitude.nose().dot(way)
}

/// Flies to the harbour. Quiet: little thrust, dark in between, thrusters to the side where a
/// hunter would come close. Loud: full thrust, straight on.
fn pilot(world: &State, s: &Stealth, quiet: bool, braking: &mut bool) -> Controls {
    let me = world.local(0);
    let back = world.station_attitude(sim::body::Body::Earth);
    let to = Station::Carillon.centre() - me.r;
    let far = to.norm() - HARBOUR.0;
    let along = to / to.norm();
    let closing = me.v.dot(along);
    let (push, cruise) = if quiet { (0.1, 190.0) } else { (1.0, 420.0) };
    let mut c = Controls::default();
    let brake = if quiet { 0.05 } else { 1.0 };
    let slow = (closing * closing - 70.0 * 70.0) / (2.0 * brake * 50.0);
    *braking |= closing > 80.0 && far < slow + closing * 5.0;
    if *braking {
        let v = me.v / me.v.norm();
        if me.v.norm() > 75.0 && turn(world, back.apply(-v), &mut c) > 0.98 {
            c.throttle = brake;
        }
        return c;
    }
    let straight = turn(world, back.apply(along), &mut c) > 0.99;
    if straight && closing < cruise && far > 2.0 * slow {
        c.throttle = push;
    }
    // Sideways: keep to the line, but out of the way of whoever comes too close.
    let mut wish = Vec3::ZERO;
    for w in s.watches.iter().filter(|_| quiet) {
        let k = world.fight.index(w.id).unwrap();
        let other = world.local(k);
        let (r, v) = (other.r - me.r, other.v - along * cruise);
        let t = (-r.dot(v) / v.dot(v).max(1.0)).clamp(0.0, 120.0);
        let miss = r + v * t;
        let away = miss - along * miss.dot(along);
        if away.norm() < 4_500.0 && r.dot(along) > -500.0 {
            wish = wish - away * (70.0 / away.norm().max(1.0) * (15_000.0 / r.norm()).min(2.0));
        }
    }
    let across = me.v - along * closing;
    let side = (wish - across) * 0.02;
    let side = back.apply(side - along * side.dot(along));
    let craft = &world.fight.crafts[0];
    let (up, right) = sim::combat::level(craft.ship.attitude, craft.around.up);
    c.up = side.dot(up).clamp(-0.15, 0.15);
    c.right = side.dot(right).clamp(-0.15, 0.15);
    c
}

/// Seconds to the harbour (or none), and how often the ship was found.
fn fly(seed: u32, level: Level, quiet: bool) -> (Option<f64>, u32, f64) {
    let (mut world, mut s) = Stealth::begin(seed, Class::Kestrel, level);
    let mut braking = false;
    for _ in 0..60 * 600 {
        let c = pilot(&world, &s, quiet, &mut braking);
        s.step(&mut world, input(c));
        if s.done.is_some() || matches!(world.flights[0].phase, Phase::Lost(_)) {
            break;
        }
    }
    (
        s.done.map(|t| t.0),
        s.found,
        world.fight.crafts[0].ship.hull,
    )
}

#[test]
fn quiet_pays() {
    for level in [Level::Calm, Level::Alarm] {
        let all = |quiet| (0..16).map(move |seed| fly(seed, level, quiet));
        let unseen = |x: &(Option<f64>, u32, f64)| x.0.is_some() && x.1 == 0;
        let quiet = all(true).filter(unseen).count();
        assert!(quiet >= 5, "{level:?}: {quiet} of 16 unseen");
        let loud: Vec<_> = all(false).collect();
        assert_eq!(loud.iter().filter(|x| unseen(x)).count(), 0, "{level:?}");
        // Under full thrust one gets through at most where the hunters are bad shots.
        let home = loud.iter().filter(|x| x.0.is_some()).count();
        assert!(level == Level::Calm || home <= 4, "{home} of 16 home");
    }
}

/// From 200 to 100 m/s with 2.5 m/s²: 6 km, and 1.6 km while the ship turns.
#[test]
fn says_when_to_brake() {
    let (mut world, s) = Stealth::begin(1, Class::Kestrel, Level::Calm);
    assert!(!s.brakes(&world), "at rest");
    let mut at = |km: f64, speed: f64| {
        let r = Station::Carillon.centre() + Vec3::new(HARBOUR.0 + km * 1e3, 0.0, 0.0);
        let (r, v) = world.by_wheel(sim::body::Body::Earth, r, Vec3::new(-speed, 0.0, 0.0));
        (world.fight.crafts[0].ship.r, world.fight.crafts[0].ship.v) = (r, v);
        s.brakes(&world)
    };
    assert!(!at(7.7, 200.0));
    assert!(at(7.5, 200.0));
    assert!(!at(0.1, 99.0), "slow enough");
}

/// Places calculated by hand: sights add up like the sides of a right-angled triangle.
#[test]
fn light_gives_away() {
    let (world, _) = Stealth::begin(1, Class::Kestrel, Level::Calm);
    let mut ship = world.fight.crafts[0].ship;
    let nose = ship.attitude.nose();
    let (ahead, behind) = (ship.r + nose * 5e3, ship.r - nose * 5e3);
    let is = |ship: &_, from, km: f64| {
        let d = seen_from(ship, from).0;
        assert!((d - km * 1e3).abs() < 1.0, "{d} m instead of {km} km");
    };
    is(&ship, ahead, 2.5);
    // Full thrust: 20 km from behind, a share of 0.15 of that light from ahead.
    ship.engine = 50.0;
    ship.thrust = Vec3::new(50.0, 0.0, 0.0);
    is(&ship, behind, 20.155_64);
    is(&ship, ahead, 8.139_41);
    // A quarter of the thrust, half as far.
    ship.engine = 12.5;
    ship.thrust = Vec3::new(12.5, 0.0, 0.0);
    is(&ship, behind, 10.307_76);
    // Thrusters at full strength.
    ship.engine = 0.0;
    ship.thrust = Vec3::new(0.0, 25.0, 0.0);
    is(&ship, ahead, 9.340_77);
    // Four times the mass: 4^(1/3) times the size.
    ship.thrust = Vec3::ZERO;
    ship.class = Class::Heron;
    is(&ship, ahead, 3.968_50);
}

/// Lets time pass with the same input.
fn pass(world: &mut State, s: &mut Stealth, seconds: u32, c: Controls) {
    for _ in 0..60 * seconds {
        s.step(world, input(c));
    }
}

#[test]
fn who_waits_in_the_dark_is_left_alone() {
    let (mut world, mut s) = Stealth::begin(5, Class::Kestrel, Level::Alarm);
    pass(&mut world, &mut s, 180, Controls::default());
    assert!(s.watches.iter().all(|w| w.mood == Mood::Calm && !w.sees));
    assert_eq!((s.found, s.done), (0, None));
}

#[test]
fn hunters_look_where_the_ship_would_be_and_forget() {
    let (mut world, mut s) = Stealth::begin(5, Class::Kestrel, Level::Calm);
    let full = Controls {
        boost: true,
        pitch: 1.0,
        ..Controls::default()
    };
    while s.watches.iter().all(|w| w.mood == Mood::Calm) {
        s.step(&mut world, input(full));
        assert!(world.time.0 < 60.0, "nobody has seen full thrust");
    }
    let nearest = |s: &Stealth| {
        let w = s.watches.iter().find(|w| w.mood != Mood::Calm).unwrap();
        w.hint.unwrap()
    };
    let before = nearest(&s);
    // Dark from now on, and a push to the side while nobody is near.
    pass(&mut world, &mut s, 2, Controls::default());
    let after = nearest(&s);
    let gone = after.r - before.r;
    assert!((gone - after.v * 2.0).norm() < 0.1 * gone.norm() + 5.0);
    while s.watches.iter().any(|w| w.mood != Mood::Calm) {
        s.step(&mut world, input(Controls::default()));
        assert!(world.time.0 < 300.0, "they never give up");
    }
}

#[test]
fn a_decoy_draws_them() {
    let (mut world, mut s) = Stealth::begin(5, Class::Kestrel, Level::Calm);
    // Seven kilometres beside a hunter, in the dark.
    let k = world.fight.index(s.watches[0].id).unwrap();
    let aside = world.local(k).r + Vec3::new(0.0, 7_000.0, 0.0);
    let at = world.by_wheel(sim::body::Body::Earth, aside, Vec3::ZERO);
    let ship = &mut world.fight.crafts[0].ship;
    (ship.r, ship.v) = at;
    let drop = Controls {
        decoy: true,
        ..Controls::default()
    };
    pass(&mut world, &mut s, 1, drop);
    let w = s.watches.iter().find(|w| w.mood == Mood::Curious).unwrap();
    assert!(!w.sees, "it looks for the light, not for the ship");
    assert!((w.hint.unwrap().r - world.local(0).r).norm() < 200.0);
}

#[test]
fn only_a_slow_ship_is_safe_in_the_harbour() {
    let harbour = Station::Carillon.centre();
    for (speed, safe) in [
        (HARBOUR_SPEED.0 - 1.0, true),
        (HARBOUR_SPEED.0 + 20.0, false),
    ] {
        let (mut world, mut s) = Stealth::begin(5, Class::Kestrel, Level::Calm);
        let out = Vec3::new(HARBOUR.0 - 200.0, 0.0, 0.0);
        let (r, v) = world.by_wheel(
            sim::body::Body::Earth,
            harbour + out,
            Vec3::new(-speed, 0.0, 0.0),
        );
        let ship = &mut world.fight.crafts[0].ship;
        (ship.r, ship.v) = (r, v);
        s.step(&mut world, input(Controls::default()));
        assert_eq!(s.done.is_some(), safe, "{speed} m/s");
    }
}

#[test]
fn the_same_seed_gives_the_same_practice() {
    let run = || {
        let (mut world, mut s) = Stealth::begin(9, Class::Heron, Level::Alert);
        let c = Controls {
            throttle: 0.6,
            ..Controls::default()
        };
        pass(&mut world, &mut s, 40, c);
        (world, s)
    };
    assert_eq!(run(), run());
}
