//! One flight near the Earth (E-035). Expected values come from Kepler's laws, the vis-viva
//! equation and the standard atmosphere.

use sim::class::Class;
use sim::combat::Controls;
use sim::constants::{GM_EARTH, PI, R_EARTH};
use sim::helm::{self, Jets, Rules, Steering};
use sim::person::Walk;
use sim::pilot::{self, Attitude, Port, STEP, Station, approach};
use sim::sight::Danger;
use sim::sortie::{
    AIR_TOP, Attack, Cause, Clearance, HEAT_LIMIT, Input, Mark, Orbit, Orders, Parked, Phase,
    Pointing, Reference, Start, State, TUBES, Warning, air_density, orbit_radius,
};
use sim::station;
use sim::{Meters, Seconds, Vec3};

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
    defence: true,
    reference: Reference::Auto,
    pointing: Pointing::Free,
};

fn lever() -> Rules {
    Rules {
        steering: Steering::Direct,
        // Newton alone; flying close to a station is tested in near.rs.
        fine: false,
        ..Rules::default()
    }
}

fn run(s: &mut State, c: &Controls, o: &Orders, seconds: f64) {
    for _ in 0..(seconds / STEP.0).round() as u32 {
        s.go(c, &lever(), o);
    }
}

/// Alone in the station's orbit, far from it, with `extra` m/s along the flight.
fn in_orbit(extra: f64) -> State {
    let mut s = State::new(1, Start::Approach);
    let a = orbit_radius().0;
    s.fight.crafts[0].ship.r = Vec3::new(a, 0.0, 0.0);
    s.fight.crafts[0].ship.v = Vec3::new(0.0, -(GM_EARTH / a).sqrt() - extra, 0.0);
    s
}

#[test]
fn a_docked_ship_goes_round_with_the_station() {
    let mut s = State::new(1, Start::Docked(Port::HIGHWATCH));
    let before = s.local(0);
    run(&mut s, &Controls::default(), &ORDERS, 60.0);
    assert!((s.local(0).r - before.r).norm() < 1e-6);
    // Half a degree in 7.7 s: 460 km in a minute.
    let v = (GM_EARTH / orbit_radius().0).sqrt();
    assert!((s.fight.crafts[0].ship.v.norm() - v).abs() < 0.1);
    assert!((s.fight.crafts[0].ship.r.x - 60.0 * v).abs() < 1_000.0);
}

#[test]
fn near_the_station_it_drifts_as_in_the_docking_flight() {
    let mut s = State::new(1, Start::Approach);
    let mut p = s.local(0);
    let off = pilot::Controls::default();
    for _ in 0..(120.0 / STEP.0) as u32 {
        s.go(&Controls::default(), &lever(), &ORDERS);
        p = pilot::step(&p, &off);
    }
    let gap = (s.local(0).r - p.r).norm();
    assert!(gap < 0.05, "{gap}");
}

#[test]
fn small_steps_and_time_lapse_agree() {
    let mut a = in_orbit(50.0);
    let mut b = a.clone();
    run(&mut a, &Controls::default(), &ORDERS, 200.0);
    assert_eq!(b.coast(Seconds(200.0)), Seconds(200.0));
    assert!((a.fight.crafts[0].ship.r - b.fight.crafts[0].ship.r).norm() < 0.5);
    let energy = |s: &State| {
        s.fight.crafts[0].ship.v.dot(s.fight.crafts[0].ship.v) / 2.0
            - GM_EARTH / s.fight.crafts[0].ship.r.norm()
    };
    assert!((energy(&a) / energy(&in_orbit(50.0)) - 1.0).abs() < 1e-7);
}

#[test]
fn braking_lowers_the_far_side_and_speeding_up_raises_it() {
    let a0 = orbit_radius().0;
    let v0 = (GM_EARTH / a0).sqrt();
    for extra in [-90.0, 100.0] {
        let s = in_orbit(extra);
        let o = s.orbit(0, 64);
        // Vis-viva: 1/a = 2/r − v²/GM; the far side is at 2a − r.
        let v = v0 + extra;
        let far = 2.0 / (2.0 / a0 - v * v / GM_EARTH) - a0 - R_EARTH;
        let (near, other) = if extra < 0.0 {
            (o.high.unwrap(), o.low)
        } else {
            (o.low, o.high.unwrap())
        };
        assert!(
            (near.0 - 400e3).abs() < 1.0 && (other.0 - far).abs() < 1.0,
            "{far} {o:?}"
        );
        // The path begins and ends at the ship.
        assert!((o.points[0] - s.fight.crafts[0].ship.r).norm() < 1e-3);
        assert!((o.points[64] - s.fight.crafts[0].ship.r).norm() < 1e-3);
    }
    // 90 m/s are enough to come down into the air: 2a − r = 6,469 km, 91 km up.
    let low = in_orbit(-90.0).orbit(0, 8).low.0;
    assert!((low - 91e3).abs() < 1e3, "{low}");
}

#[test]
fn the_times_to_the_lowest_and_highest_point_are_right() {
    let mut s = in_orbit(300.0);
    let o = s.orbit(0, 8);
    let a = f64::midpoint(o.low.0, o.high.unwrap().0) + R_EARTH;
    let period = 2.0 * PI * (a * a * a / GM_EARTH).sqrt();
    assert!((o.period.unwrap().0 - period).abs() < 1e-3);
    assert!((o.to_high.unwrap().0 - period / 2.0).abs() < 1e-3);
    s.coast(o.to_high.unwrap());
    assert!((s.height(0).0 - o.high.unwrap().0).abs() < 5.0);
    assert!((s.fight.crafts[0].ship.r - o.high_at.unwrap()).norm() < 100.0);
    s.coast(s.orbit(0, 1).to_low);
    assert!((s.height(0).0 - 400e3).abs() < 20.0);
    // The circle: 92.4 minutes at 400 km above the equator's radius.
    let circle = in_orbit(0.0).orbit(0, 8);
    assert!((circle.period.unwrap().0 / 60.0 - 92.56).abs() < 0.05);
    assert!(circle.eccentricity < 1e-9);
}

#[test]
fn fast_enough_the_ship_leaves_the_earth() {
    // Escape takes √2 times the speed of the circle.
    let v0 = (GM_EARTH / orbit_radius().0).sqrt();
    assert!(in_orbit(0.414 * v0).orbit(0, 8).high.is_some());
    let mut s = in_orbit(0.5 * v0);
    let o = s.orbit(0, 32);
    assert!(o.high.is_none() && o.period.is_none() && o.to_low.0.abs() < 1e-6);
    // e = r v²/GM − 1 at the lowest point = 1.5² − 1
    assert!((o.eccentricity - 1.25).abs() < 1e-9);
    s.coast(Seconds(1_000.0));
    let later = s.orbit(0, 32);
    assert!(
        (later.to_low.0 + 1_000.0).abs() < 1e-3,
        "{:?}",
        later.to_low
    );
    assert!(later.points.windows(2).all(|w| w[1].norm() > w[0].norm()));
    assert!(o.points.iter().all(|p| p.norm() < 61.0 * R_EARTH));
}

#[test]
fn straight_down_gives_a_path_too() {
    let r = Vec3::new(0.0, orbit_radius().0, 0.0);
    let o = Orbit::of(r, Vec3::ZERO, 16);
    assert!(o.low.0 < -6e6 && o.points.iter().all(|p| p.norm().is_finite()));
}

#[test]
fn the_air_is_that_of_the_standard_atmosphere() {
    assert!((air_density(Meters(0.0)) - 1.225).abs() < 1e-12);
    // 70 km: 8.283e-5 kg/m³
    assert!((air_density(Meters(70e3)) / 8.283e-5 - 1.0).abs() < 0.15);
    assert!(air_density(AIR_TOP) == 0.0 && air_density(Meters(119e3)) > 0.0);
}

#[test]
fn too_deep_the_ship_burns_up() {
    let mut s = in_orbit(-140.0);
    let mut lapse = 0.0;
    while s.can_warp() {
        lapse += s.coast(Seconds(10.0)).0;
    }
    assert!(
        lapse > 1_000.0 && s.flights[0].phase == Phase::Free,
        "{lapse}"
    );
    assert!((s.height(0).0 - 130e3).abs() < 2e3);
    let mut glow = 0.0_f64;
    for _ in 0..(900.0 / STEP.0) as u32 {
        s.go(&Controls::default(), &lever(), &ORDERS);
        glow = glow.max(s.flights[0].heat);
        if s.flights[0].phase != Phase::Free {
            break;
        }
    }
    assert_eq!(s.flights[0].phase, Phase::Lost(Cause::BurntUp));
    let h = s.height(0).0;
    assert!((70e3..100e3).contains(&h), "{h}");
    assert!(glow > 1.0);
    // The limit is what a hull with emissivity 0.8 sheds at 1,070 K.
    assert!((5.670e-8 * 0.8 * libm::pow(1_070.0, 4.0) / HEAT_LIMIT - 1.0).abs() < 0.02);
}

#[test]
fn a_shallow_dip_can_be_flown_out_of() {
    // Down to 105 km: warm, but the ship comes round again.
    let mut s = in_orbit(-84.5);
    let low = s.orbit(0, 1).low.0;
    assert!((100e3..110e3).contains(&low), "{low}");
    while s.can_warp() {
        s.coast(Seconds(10.0));
    }
    run(&mut s, &Controls::default(), &ORDERS, 1_500.0);
    assert_eq!(s.flights[0].phase, Phase::Free);
    assert!(
        s.fight.crafts[0].ship.hull > 0.99 && s.height(0).0 > 130e3,
        "{:?}",
        s.height(0)
    );
}

#[test]
fn undocking_backs_out_and_the_pilot_finds_the_other_port() {
    let mut s = State::new(1, Start::Docked(Port::HIGHWATCH));
    s.fight.crafts[0].ship.hull = 0.5;
    s.undock(0);
    run(&mut s, &Controls::default(), &ORDERS, 60.0);
    let p = s.local(0);
    let far = (p.port() - Port::HIGHWATCH.place()).norm();
    assert!(
        (50.0..150.0).contains(&far) && s.flights[0].phase == Phase::Free,
        "{far}"
    );
    let auto = Orders {
        autopilot: true,
        ..ORDERS
    };
    let mut t = 0.0;
    while s.flights[0].phase == Phase::Free && t < 600.0 {
        s.go(&Controls::default(), &lever(), &auto);
        t += STEP.0;
    }
    assert_eq!(s.flights[0].phase, Phase::Docked(Port::LONGSHORE), "{t}");
    // The round goes on: Carillon, Highwatch, Longshore and again.
    assert_eq!(s.flights[0].goal.station, Station::Carillon);
    assert!((s.fight.crafts[0].ship.hull - 1.0).abs() < 1e-12 && s.fight.crafts[0].tubes == TUBES);
    assert!(s.flights[0].bump.0 < 0.7);
}

/// After a fight the ship is often too fast for docking. The autopilot was on and did nothing.
#[test]
fn the_pilot_stops_a_ship_that_is_too_fast_to_dock() {
    let auto = Orders {
        autopilot: true,
        ..ORDERS
    };
    let mut s = State::new(1, Start::Docked(Port::HIGHWATCH));
    s.undock(0);
    run(&mut s, &Controls::default(), &ORDERS, 30.0);
    // Away from both stations with 200 m/s, across the line between them.
    s.fight.crafts[0].ship.v = s.fight.crafts[0].ship.v + Vec3::new(0.0, 0.0, 200.0);
    run(&mut s, &Controls::default(), &ORDERS, 5.0);
    assert!(!s.can_autopilot(0), "too fast");
    let mut t = 0.0;
    while s.flights[0].phase == Phase::Free && t < 600.0 {
        s.go(&Controls::default(), &lever(), &auto);
        t += STEP.0;
    }
    assert_eq!(s.flights[0].phase, Phase::Docked(Port::LONGSHORE), "{t}");
    assert!(s.flights[0].bump.0 < 0.7);
    // Far from any port it comes to rest and waits.
    let mut s = State::new(1, Start::Docked(Port::HIGHWATCH));
    s.undock(0);
    run(&mut s, &Controls::default(), &ORDERS, 30.0);
    s.fight.crafts[0].ship.r = s.fight.crafts[0].ship.r + Vec3::new(0.0, 0.0, 20_000.0);
    s.fight.crafts[0].ship.v = s.fight.crafts[0].ship.v + Vec3::new(0.0, 0.0, 150.0);
    run(&mut s, &Controls::default(), &auto, 90.0);
    let v = (s.fight.crafts[0].ship.v - s.reference(0, auto.reference)).norm();
    assert!(v < 1.0 && s.flights[0].phase == Phase::Free, "{v}");
}

#[test]
fn the_docking_computer_takes_the_stick_as_a_speed() {
    let mut s = State::new(1, Start::Approach);
    assert!(s.can_berth(0));
    let berth = Orders {
        berth: true,
        ..ORDERS
    };
    let c = Controls {
        forward: 1.0,
        ..Controls::default()
    };
    run(&mut s, &c, &berth, 10.0);
    assert!(s.flights[0].berthing);
    assert!(
        (4.0..15.5).contains(&s.local(0).v.norm()),
        "{}",
        s.local(0).v.norm()
    );
    run(&mut s, &Controls::default(), &berth, 25.0);
    assert!(s.local(0).v.norm() < 0.05, "letting go stops the ship");
}

/// Ship with its nose at the hub of the station, `gap` metres in front of the ring's plane but
/// beside the port, closing in.
fn towards_the_ring(gap: f64, speed: f64) -> State {
    let mut s = State::new(1, Start::Approach);
    let turn = s.station_attitude();
    let (r, v) = s.station(Station::Highwatch);
    s.fight.crafts[0].ship.r = r + turn.apply(Vec3::new(-gap, station::RING_RADIUS.0, 0.0));
    s.fight.crafts[0].ship.v = v + turn.apply(Vec3::new(speed, 0.0, 0.0));
    s
}

#[test]
fn slow_the_ship_keeps_itself_off_the_wall() {
    for speed in [1.0_f64, 6.0, 20.0] {
        // Slow drift from far off would miss: the tide carries the ship outwards.
        let gap = (100.0 * speed).min(400.0);
        let mut s = towards_the_ring(gap, speed);
        let mut warned = false;
        let mut least = f64::INFINITY;
        for _ in 0..(gap / speed / STEP.0) as u32 + 1_800 {
            s.go(&Controls::default(), &lever(), &ORDERS);
            warned |= s.flights[0].warning == Warning::Avoiding;
            least = least.min(pilot::clearance(&s.local(0)).unwrap().0.0);
        }
        assert!(warned && s.flights[0].phase == Phase::Free, "{speed}");
        assert!(s.flights[0].bump.0 == 0.0 && least > 0.5, "{speed} {least}");
    }
}

#[test]
fn pushed_against_the_wall_it_still_does_not_touch() {
    let mut s = towards_the_ring(60.0, 0.0);
    let c = Controls {
        forward: 1.0,
        throttle: 1.0,
        ..Controls::default()
    };
    // Later it slips along the ring, and past it nothing is in the way any more.
    run(&mut s, &c, &ORDERS, 6.0);
    assert!(s.flights[0].phase == Phase::Free && s.flights[0].bump.0 == 0.0);
    assert_eq!(s.flights[0].warning, Warning::Avoiding);
}

#[test]
fn at_full_thrust_from_afar_it_warns_and_crashes() {
    let mut s = towards_the_ring(1_400.0, 0.0);
    let c = Controls {
        throttle: 1.0,
        ..Controls::default()
    };
    let mut warned = false;
    for _ in 0..900 {
        s.go(&c, &lever(), &ORDERS);
        warned |= s.flights[0].warning == Warning::Collision;
    }
    assert!(warned);
    assert_eq!(s.flights[0].phase, Phase::Lost(Cause::Crash));
}

#[test]
fn guided_missiles_go_where_they_are_sent() {
    let mut hits = 0;
    for seed in 0..10 {
        let mut s = State::new(seed, Start::Approach);
        s.fight.crafts[0].ship.r = s.fight.crafts[0].ship.r + Vec3::new(20_000.0, 0.0, 0.0);
        s.call(0, Attack::Drones);
        assert!(!s.can_warp() && !s.can_berth(0));
        run(&mut s, &Controls::default(), &ORDERS, 1.1);
        assert_eq!(s.fight.drones.len(), 2);
        // Look at the first one, then fire.
        let to = s.fight.drones[0].r - s.fight.crafts[0].ship.r;
        s.fight.crafts[0].ship.attitude = pilot::Attitude::facing(to / to.norm());
        let id = s.fight.drones[0].id;
        s.launch(0, id);
        assert_eq!(s.fight.crafts[0].tubes, TUBES - 1);
        for _ in 0..(20.0 / STEP.0) as u32 {
            s.go(
                &Controls::default(),
                &lever(),
                &Orders {
                    defence: false,
                    ..ORDERS
                },
            );
            assert!(s.fight.crafts[0].defending().is_none());
        }
        hits += u32::from(!s.fight.drones.iter().any(|d| d.id == id));
    }
    assert!(hits >= 8, "{hits}");
}

#[test]
fn the_pilot_survives_a_raid_and_someone_asleep_does_not() {
    let fight = |seed, autopilot| {
        let mut s = State::new(seed, Start::Raid);
        let o = Orders {
            autopilot,
            defence: autopilot,
            ..ORDERS
        };
        run(&mut s, &Controls::default(), &o, 110.0);
        s.flights[0].phase
    };
    let won = (0..12).filter(|&i| fight(i, true) == Phase::Free).count();
    let slept = (0..12).filter(|&i| fight(i, false) == Phase::Free).count();
    assert!(
        won >= 9 && slept <= 2,
        "{won} {slept} {:?}",
        (0..12).map(|i| fight(i, true)).collect::<Vec<_>>()
    );
}

#[test]
fn speed_is_measured_against_what_is_near() {
    let mut s = in_orbit(0.0);
    assert!((s.fight.crafts[0].ship.v - s.reference(0, Reference::Orbit)).norm() < 1e-6);
    // On the circle both agree, 10 km higher the wheel is 1.5 n Δr faster.
    assert!((s.reference(0, Reference::Station) - s.reference(0, Reference::Auto)).norm() < 1e-6);
    s.fight.crafts[0].ship.r = Vec3::new(orbit_radius().0 + 10_000.0, 0.0, 0.0);
    let d = (s.reference(0, Reference::Station) - s.reference(0, Reference::Orbit)).norm();
    assert!(
        (d - 1.5 * pilot::mean_motion() * 10_000.0).abs() < 0.05,
        "{d}"
    );
}

#[test]
fn the_nose_goes_where_it_is_told_and_stays() {
    let mut s = in_orbit(0.0);
    s.fight.crafts[0].ship.v = s.fight.crafts[0].ship.v + Vec3::new(0.0, 0.0, 40.0);
    for (pointing, of) in [
        (Pointing::Back, -s.fight.crafts[0].ship.v),
        (Pointing::Out, s.fight.crafts[0].ship.r),
        (Pointing::Ahead, s.fight.crafts[0].ship.v),
        (Pointing::Against, Vec3::new(0.0, 0.0, -1.0)),
    ] {
        for (jets, seconds) in [(Jets::Agile, 8.0), (Jets::Realistic, 25.0)] {
            let mut s = s.clone();
            let rules = Rules {
                jets,
                stop_turning: false,
                ..lever()
            };
            let o = Orders { pointing, ..ORDERS };
            for _ in 0..(seconds / STEP.0) as u32 {
                s.go(&Controls::default(), &rules, &o);
            }
            let nose = s.fight.crafts[0].ship.attitude.nose();
            let cos = nose.dot(of) / of.norm();
            // The directions turn by 0.065 degrees per second with the orbit.
            assert!(cos > 0.999, "{pointing:?} {jets:?} {cos}");
            assert!(s.fight.crafts[0].ship.rate.norm() < 0.05);
        }
    }
}

#[test]
fn pictures_are_taken_from_a_place_that_moves_along() {
    let mut s = State::new(1, Start::Approach);
    let c = Controls {
        throttle: 0.4,
        up: 1.0,
        ..Controls::default()
    };
    let before = s.flights[0].origin;
    run(&mut s, &c, &ORDERS, 3.0);
    // 20 m/s² ahead and 25 up for 3 s: 144 m; the orbit has carried both on by 23 km.
    let way = (s.fight.crafts[0].ship.r - s.flights[0].origin).norm();
    assert!(
        (way - 0.5 * 9.0 * (20.0_f64 * 20.0 + 25.0 * 25.0).sqrt()).abs() < 2.0,
        "{way}"
    );
    assert!((s.flights[0].origin - before).norm() > 22_000.0);
}

#[test]
fn the_ring_gives_half_a_g() {
    // ω²r on the floor, 7.5 m outside the middle of the section
    let floor = station::RING_RADIUS.0 + 7.5;
    let g = station::RING_RATE * station::RING_RATE * floor / 9.80665;
    assert!((0.5..0.55).contains(&g), "{g}");
}

#[test]
fn the_open_hangar_is_as_solid_as_it_looks() {
    // Beside the neck, straight at the hangar's rim: the ship stops before it.
    let mut s = State::new(1, Start::Approach);
    let turn = s.station_attitude();
    let (r, v) = s.station(Station::Highwatch);
    s.fight.crafts[0].ship.r = r + turn.apply(Vec3::new(-260.0, 24.0, 0.0));
    s.fight.crafts[0].ship.v = v + turn.apply(Vec3::new(5.0, 0.0, 0.0));
    run(&mut s, &Controls::default(), &ORDERS, 60.0);
    assert!(s.flights[0].phase == Phase::Free && s.flights[0].bump.0 == 0.0);
    // The drum ends 90 m from the centre; nose cone 28 m ahead of the ship's middle.
    let x = s.local(0).r.x;
    assert!((-130.0..-118.0).contains(&x), "{x}");
}

/// Two ships at stations three kilometres apart fly in slightly different directions: the wheel
/// on which they sit turns by 1.13 mrad a second, that makes 3.4 m/s. Still neither drifts.
#[test]
fn what_lies_at_a_station_does_not_drift() {
    let mut s = State::empty(3);
    let a = s.enter(0, Class::Kestrel, Start::Docked(Port::HIGHWATCH));
    let far = Port {
        station: Station::Longshore,
        ..Port::HIGHWATCH
    };
    let b = s.enter(0, Class::Kestrel, Start::Docked(far));
    let (a, b) = (s.fight.index(a).unwrap(), s.fight.index(b).unwrap());
    let apart = (s.fight.crafts[a].ship.v - s.fight.crafts[b].ship.v).norm();
    let way = (s.fight.crafts[a].ship.r - s.fight.crafts[b].ship.r).norm();
    let a0 = orbit_radius().0;
    let pace = (GM_EARTH / (a0 * a0 * a0)).sqrt();
    assert!(
        (apart - pace * way).abs() < 1e-6 && way > 2_000.0,
        "{apart} {way}"
    );
    assert!(s.drift(b, a, Reference::Auto).norm() < 1e-6);
    assert!(s.drift(a, a, Reference::Station).norm() < 1e-6);
    // Under way it is the speed its own instruments show.
    s.fight.crafts[b].ship.v = s.fight.crafts[b].ship.v + Vec3::new(3.0, 0.0, 4.0);
    assert!((s.drift(b, a, Reference::Auto) - Vec3::new(3.0, 0.0, 4.0)).norm() < 1e-6);
    // Against the orbit the same ship is as fast as against the station, at this height.
    let gap = s.drift(b, a, Reference::Orbit) - s.drift(b, a, Reference::Station);
    assert!(gap.norm() < 1.0, "{gap:?}");
}

/// Straight at Highwatch at 300 m/s, nose ahead. Half a turn at 1.1 rad/s and 3.2 rad/s² takes
/// 4.4 s, that is 1,312 m; 300² / (2 · 35.3) = 1,275 m; the last 10 m/s 11 m: 2,597 m. The station
/// is a ball of 205 m, the Kestrel half as long as 66 m.
#[test]
fn it_says_when_to_brake_before_a_station() {
    let mut s = State::new(1, Start::Approach);
    let (r, v) = s.station(Station::Highwatch);
    let mut fear = |gap: f64, aside: f64, nose: f64| {
        let x = gap + 205.0 + 33.0;
        let ship = &mut s.fight.crafts[0].ship;
        ship.r = r + Vec3::new(-x, aside, 0.0);
        ship.v = v + Vec3::new(300.0, 0.0, 0.0);
        ship.attitude = Attitude::about(Vec3::new(0.0, 1.0, 0.0), nose);
        let (p, danger) = s.sees(
            0,
            s.station(Station::Highwatch),
            Meters(Station::Highwatch.size()),
        );
        assert!((p.time.unwrap().0 - x / 300.0).abs() < 1e-6);
        danger
    };
    assert_eq!(fear(2_597.0 * 1.52, 0.0, 0.0), Danger::None);
    assert_eq!(fear(2_597.0 * 1.48, 0.0, 0.0), Danger::Brake);
    assert_eq!(fear(2_610.0, 0.0, 0.0), Danger::Brake);
    assert_eq!(fear(2_585.0, 0.0, 0.0), Danger::Late);
    assert_eq!(fear(2_585.0, 250.0, 0.0), Danger::None);
    // Tail first it has only to light the engine: 1,286 m.
    assert_eq!(fear(1_286.0 * 1.52, 0.0, PI), Danger::None);
    assert_eq!(fear(1_300.0, 0.0, PI), Danger::Brake);
    assert_eq!(fear(1_270.0, 0.0, PI), Danger::Late);
}

/// Free before the port of Highwatch: so far before it, off its axis and turned.
fn before_the_port(ahead: f64, aside: f64, turned: f64) -> State {
    let mut s = State::new(1, Start::Approach);
    let port = Port::HIGHWATCH;
    let mut p = s.local(0);
    p.attitude = p
        .attitude
        .times(Attitude::about(Vec3::new(0.0, 1.0, 0.0), turned));
    p.r = Vec3::ZERO;
    let reach = p.port();
    p.r = port.place() + port.axis() * ahead + Vec3::new(0.0, aside, 0.0) - reach;
    p.v = Vec3::ZERO;
    let (r, v) = s.by_wheel(p.r, p.v);
    let attitude = s.station_attitude().times(p.attitude);
    let ship = &mut s.fight.crafts[0].ship;
    (ship.r, ship.v, ship.attitude) = (r, v, attitude);
    s
}

#[test]
fn a_station_answers_and_only_then_lets_the_ship_in() {
    let mut s = before_the_port(1.5, 0.3, 0.0);
    s.flights[0].clearance = Clearance::None;
    let by_hand = Rules {
        fine: true,
        ..lever()
    };
    let ahead = Controls {
        forward: 1.0,
        ..Controls::default()
    };
    for _ in 0..360 {
        s.go(&ahead, &by_hand, &ORDERS);
    }
    assert_eq!(s.flights[0].phase, Phase::Free, "nobody has asked");
    // It is not stuck there either.
    let back = Controls {
        forward: -1.0,
        ..Controls::default()
    };
    for _ in 0..480 {
        s.go(&back, &by_hand, &ORDERS);
    }
    let away = approach(&s.local(0), Port::HIGHWATCH).ahead.0;
    assert!(away > 8.0, "{away} m");

    s.ask(0, Station::Highwatch);
    run(&mut s, &Controls::default(), &ORDERS, 2.0);
    assert!(matches!(s.flights[0].clearance, Clearance::Asked(_)));
    run(&mut s, &Controls::default(), &ORDERS, 1.0);
    assert_eq!(s.flights[0].clearance, Clearance::Granted);
    s.aim_for(0, Station::Longshore);
    assert_eq!(s.flights[0].clearance, Clearance::None, "another station");
}

#[test]
fn the_clamps_draw_in_a_ship_that_is_near_enough() {
    // At rest, a metre off the axis and turned by 12 degrees, hands off: 3 s and it is in.
    let mut s = before_the_port(2.0, 1.0, 0.21);
    let mut far = approach(&s.local(0), Port::HIGHWATCH).distance.0;
    let mut steps = 0;
    while s.flights[0].phase == Phase::Free {
        s.go(&Controls::default(), &lever(), &ORDERS);
        let now = approach(&s.local(0), Port::HIGHWATCH).distance.0;
        assert!(now <= far + 0.01, "straight in: {now} after {far}");
        far = now;
        steps += 1;
        assert!(steps < 200);
    }
    assert_eq!(s.flights[0].phase, Phase::Docked(Port::HIGHWATCH));
    assert!((175..=185).contains(&steps), "{steps}");
    // Too far off the axis, too much turned: nothing takes it.
    for (aside, turned) in [(1.4, 0.0), (0.0, 0.45)] {
        let mut s = before_the_port(2.0, aside, turned);
        run(&mut s, &Controls::default(), &ORDERS, 0.2);
        assert_eq!(s.flights[0].grip, None);
    }
}

#[test]
fn the_stick_forward_is_enough_to_dock_from_the_right_place() {
    // Every class, a little off the axis, as somebody flies who just pushes the stick.
    for class in Class::ALL {
        let mut s = State::alone(1, class, Some(Start::Approach));
        let port = Port::HIGHWATCH;
        let p = pilot::State::docked(class, port);
        let (r, v) = s.by_wheel(
            p.r + port.axis() * 40.0 + Vec3::new(0.0, 0.7, 0.0),
            Vec3::ZERO,
        );
        let ship = &mut s.fight.crafts[0].ship;
        (ship.r, ship.v) = (r, v);
        let by_hand = Rules {
            fine: true,
            ..lever()
        };
        let ahead = Controls {
            forward: 1.0,
            ..Controls::default()
        };
        for _ in 0..90 * 60 {
            s.go(&ahead, &by_hand, &ORDERS);
        }
        assert_eq!(s.flights[0].phase, Phase::Docked(port), "{class:?}");
    }
}

#[test]
fn a_full_station_says_so() {
    let mut s = State::new(1, Start::Approach);
    s.parked.push(Parked {
        class: Class::Heron,
        port: Port::HIGHWATCH,
        own: false,
    });
    s.ask(0, Station::Highwatch);
    run(&mut s, &Controls::default(), &ORDERS, 3.0);
    assert_eq!(s.flights[0].clearance, Clearance::Full);
}

#[test]
fn the_alarm_waits_until_it_is_nearly_too_late() {
    // 45 m/s straight at the ring, as in the report of 25.12.2026.
    let first = |room: f64| {
        let mut s = towards_the_ring(0.0, 45.0);
        let (r, turn) = (s.fight.crafts[0].ship.r, s.station_attitude());
        let mut away = room;
        // The sensors count from hull to wall, not from the middles.
        for _ in 0..4 {
            s.fight.crafts[0].ship.r = r + turn.apply(Vec3::new(-away, 0.0, 0.0));
            away += room - pilot::clearance(&s.local(0)).unwrap().0.0;
        }
        s.go(&Controls::default(), &lever(), &ORDERS);
        s.flights[0].warning
    };
    let s = towards_the_ring(900.0, 45.0);
    let ship = &s.fight.crafts[0].ship;
    let v = ship.v - s.reference(0, Reference::Station);
    let stop = helm::braking(ship, &lever(), v).0;
    assert_eq!(first(stop / 0.8), Warning::Approach);
    assert_eq!(first(stop / 1.1), Warning::Brake);
    assert_eq!(first(stop / 1.5), Warning::Collision);
}

#[test]
fn the_nose_goes_to_what_is_marked() {
    let mut s = State::alone(5, Class::Kestrel, Some(Start::Approach));
    s.follow_timetable();
    for mark in [Mark::Station(Station::Carillon), Mark::Vessel(0)] {
        let orders = Orders {
            pointing: Pointing::Mark(mark),
            ..ORDERS
        };
        run(&mut s, &Controls::default(), &orders, 20.0);
        let there = match mark {
            Mark::Station(x) => s.station(x).0,
            _ => s.by_wheel(s.vessels[0].r, s.vessels[0].v).0,
        };
        let way = there - s.fight.crafts[0].ship.r;
        let nose = s.fight.crafts[0].ship.attitude.nose();
        assert!(nose.dot(way) / way.norm() > 0.998, "{mark:?}");
    }
}
