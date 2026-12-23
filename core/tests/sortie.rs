//! One flight near the Earth (E-035). Expected values come from Kepler's laws, the vis-viva
//! equation and the standard atmosphere.

use sim::combat::Controls;
use sim::constants::{GM_EARTH, PI, R_EARTH};
use sim::helm::{Jets, Rules, Steering};
use sim::pilot::{self, STEP, Station};
use sim::sortie::{
    AIR_TOP, Attack, Cause, HEAT_LIMIT, Orbit, Orders, Phase, Pointing, Reference, Start, State,
    TUBES, Warning, air_density, orbit_radius,
};
use sim::{Meters, Seconds, Vec3};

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
        s.step(c, &lever(), o);
    }
}

/// Alone in the station's orbit, far from it, with `extra` m/s along the flight.
fn in_orbit(extra: f64) -> State {
    let mut s = State::new(1, Start::Approach);
    let a = orbit_radius().0;
    s.fight.ship.r = Vec3::new(a, 0.0, 0.0);
    s.fight.ship.v = Vec3::new(0.0, -(GM_EARTH / a).sqrt() - extra, 0.0);
    s
}

#[test]
fn a_docked_ship_goes_round_with_the_station() {
    let mut s = State::new(1, Start::Docked);
    let before = s.local();
    run(&mut s, &Controls::default(), &ORDERS, 60.0);
    assert!((s.local().r - before.r).norm() < 1e-6);
    // Half a degree in 7.7 s: 460 km in a minute.
    let v = (GM_EARTH / orbit_radius().0).sqrt();
    assert!((s.fight.ship.v.norm() - v).abs() < 0.1);
    assert!((s.fight.ship.r.x - 60.0 * v).abs() < 1_000.0);
}

#[test]
fn near_the_station_it_drifts_as_in_the_docking_flight() {
    let mut s = State::new(1, Start::Approach);
    let mut p = s.local();
    let off = pilot::Controls::default();
    for _ in 0..(120.0 / STEP.0) as u32 {
        s.step(&Controls::default(), &lever(), &ORDERS);
        p = pilot::step(&p, &off);
    }
    let gap = (s.local().r - p.r).norm();
    assert!(gap < 0.05, "{gap}");
}

#[test]
fn small_steps_and_time_lapse_agree() {
    let mut a = in_orbit(50.0);
    let mut b = a.clone();
    run(&mut a, &Controls::default(), &ORDERS, 200.0);
    assert_eq!(b.coast(Seconds(200.0)), Seconds(200.0));
    assert!((a.fight.ship.r - b.fight.ship.r).norm() < 0.5);
    let energy =
        |s: &State| s.fight.ship.v.dot(s.fight.ship.v) / 2.0 - GM_EARTH / s.fight.ship.r.norm();
    assert!((energy(&a) / energy(&in_orbit(50.0)) - 1.0).abs() < 1e-7);
}

#[test]
fn braking_lowers_the_far_side_and_speeding_up_raises_it() {
    let a0 = orbit_radius().0;
    let v0 = (GM_EARTH / a0).sqrt();
    for extra in [-90.0, 100.0] {
        let s = in_orbit(extra);
        let o = s.orbit(64);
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
        assert!((o.points[0] - s.fight.ship.r).norm() < 1e-3);
        assert!((o.points[64] - s.fight.ship.r).norm() < 1e-3);
    }
    // 90 m/s are enough to come down into the air: 2a − r = 6,469 km, 91 km up.
    let low = in_orbit(-90.0).orbit(8).low.0;
    assert!((low - 91e3).abs() < 1e3, "{low}");
}

#[test]
fn the_times_to_the_lowest_and_highest_point_are_right() {
    let mut s = in_orbit(300.0);
    let o = s.orbit(8);
    let a = f64::midpoint(o.low.0, o.high.unwrap().0) + R_EARTH;
    let period = 2.0 * PI * (a * a * a / GM_EARTH).sqrt();
    assert!((o.period.unwrap().0 - period).abs() < 1e-3);
    assert!((o.to_high.unwrap().0 - period / 2.0).abs() < 1e-3);
    s.coast(o.to_high.unwrap());
    assert!((s.height().0 - o.high.unwrap().0).abs() < 5.0);
    assert!((s.fight.ship.r - o.high_at.unwrap()).norm() < 100.0);
    s.coast(s.orbit(1).to_low);
    assert!((s.height().0 - 400e3).abs() < 20.0);
    // The circle: 92.4 minutes at 400 km above the equator's radius.
    let circle = in_orbit(0.0).orbit(8);
    assert!((circle.period.unwrap().0 / 60.0 - 92.56).abs() < 0.05);
    assert!(circle.eccentricity < 1e-9);
}

#[test]
fn fast_enough_the_ship_leaves_the_earth() {
    // Escape takes √2 times the speed of the circle.
    let v0 = (GM_EARTH / orbit_radius().0).sqrt();
    assert!(in_orbit(0.414 * v0).orbit(8).high.is_some());
    let mut s = in_orbit(0.5 * v0);
    let o = s.orbit(32);
    assert!(o.high.is_none() && o.period.is_none() && o.to_low.0.abs() < 1e-6);
    // e = r v²/GM − 1 at the lowest point = 1.5² − 1
    assert!((o.eccentricity - 1.25).abs() < 1e-9);
    s.coast(Seconds(1_000.0));
    let later = s.orbit(32);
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
    assert!(lapse > 1_000.0 && s.phase == Phase::Free, "{lapse}");
    assert!((s.height().0 - 130e3).abs() < 2e3);
    let mut glow = 0.0_f64;
    for _ in 0..(900.0 / STEP.0) as u32 {
        s.step(&Controls::default(), &lever(), &ORDERS);
        glow = glow.max(s.heat);
        if s.phase != Phase::Free {
            break;
        }
    }
    assert_eq!(s.phase, Phase::Lost(Cause::BurntUp));
    let h = s.height().0;
    assert!((70e3..100e3).contains(&h), "{h}");
    assert!(glow > 1.0);
    // The limit is what a hull with emissivity 0.8 sheds at 1,070 K.
    assert!((5.670e-8 * 0.8 * libm::pow(1_070.0, 4.0) / HEAT_LIMIT - 1.0).abs() < 0.02);
}

#[test]
fn a_shallow_dip_can_be_flown_out_of() {
    // Down to 105 km: warm, but the ship comes round again.
    let mut s = in_orbit(-84.5);
    let low = s.orbit(1).low.0;
    assert!((100e3..110e3).contains(&low), "{low}");
    while s.can_warp() {
        s.coast(Seconds(10.0));
    }
    run(&mut s, &Controls::default(), &ORDERS, 1_500.0);
    assert_eq!(s.phase, Phase::Free);
    assert!(
        s.fight.ship.hull > 0.99 && s.height().0 > 130e3,
        "{:?}",
        s.height()
    );
}

#[test]
fn undocking_backs_out_and_the_pilot_finds_the_other_port() {
    let mut s = State::new(1, Start::Docked);
    s.fight.ship.hull = 0.5;
    s.undock();
    run(&mut s, &Controls::default(), &ORDERS, 60.0);
    let p = s.local();
    let far = (p.port() - Station::Hochwacht.port()).norm();
    assert!(
        (50.0..150.0).contains(&far) && s.phase == Phase::Free,
        "{far}"
    );
    let auto = Orders {
        autopilot: true,
        ..ORDERS
    };
    let mut t = 0.0;
    while s.phase == Phase::Free && t < 600.0 {
        s.step(&Controls::default(), &lever(), &auto);
        t += STEP.0;
    }
    assert_eq!(s.phase, Phase::Docked(Station::Depot), "{t}");
    assert_eq!(s.goal, Station::Hochwacht);
    assert!((s.fight.ship.hull - 1.0).abs() < 1e-12 && s.fight.tubes == TUBES);
    assert!(s.bump.0 < 0.7);
}

#[test]
fn the_docking_computer_takes_the_stick_as_a_speed() {
    let mut s = State::new(1, Start::Approach);
    assert!(s.can_berth());
    let berth = Orders {
        berth: true,
        ..ORDERS
    };
    let c = Controls {
        forward: 1.0,
        ..Controls::default()
    };
    run(&mut s, &c, &berth, 10.0);
    assert!(s.berthing);
    assert!(
        (4.0..15.5).contains(&s.local().v.norm()),
        "{}",
        s.local().v.norm()
    );
    run(&mut s, &Controls::default(), &berth, 25.0);
    assert!(s.local().v.norm() < 0.05, "letting go stops the ship");
}

/// Ship with its nose at the hub of the station, `gap` metres in front of the ring's plane but
/// beside the port, closing in.
fn towards_the_ring(gap: f64, speed: f64) -> State {
    let mut s = State::new(1, Start::Approach);
    let turn = s.station_attitude();
    let (r, v) = s.station(Station::Hochwacht);
    s.fight.ship.r = r + turn.apply(Vec3::new(-gap, pilot::RING_RADIUS.0, 0.0));
    s.fight.ship.v = v + turn.apply(Vec3::new(speed, 0.0, 0.0));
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
            s.step(&Controls::default(), &lever(), &ORDERS);
            warned |= s.warning == Warning::Avoiding;
            least = least.min(pilot::clearance(&s.local()).unwrap().0.0);
        }
        assert!(warned && s.phase == Phase::Free, "{speed}");
        assert!(s.bump.0 == 0.0 && least > 0.5, "{speed} {least}");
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
    assert!(s.phase == Phase::Free && s.bump.0 == 0.0);
    assert_eq!(s.warning, Warning::Avoiding);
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
        s.step(&c, &lever(), &ORDERS);
        warned |= s.warning == Warning::Collision;
    }
    assert!(warned);
    assert_eq!(s.phase, Phase::Lost(Cause::Crash));
}

#[test]
fn guided_missiles_go_where_they_are_sent() {
    let mut hits = 0;
    for seed in 0..10 {
        let mut s = State::new(seed, Start::Approach);
        s.fight.ship.r = s.fight.ship.r + Vec3::new(20_000.0, 0.0, 0.0);
        s.call(Attack::Drones);
        assert!(!s.can_warp() && !s.can_berth());
        run(&mut s, &Controls::default(), &ORDERS, 1.1);
        assert_eq!(s.fight.drones.len(), 2);
        // Look at the first one, then fire.
        let to = s.fight.drones[0].r - s.fight.ship.r;
        s.fight.ship.attitude = pilot::Attitude::facing(to / to.norm());
        let id = s.fight.drones[0].id;
        s.launch(id);
        assert_eq!(s.fight.tubes, TUBES - 1);
        for _ in 0..(20.0 / STEP.0) as u32 {
            s.step(
                &Controls::default(),
                &lever(),
                &Orders {
                    defence: false,
                    ..ORDERS
                },
            );
            assert!(s.fight.defending.is_none());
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
        s.phase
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
    assert!((s.fight.ship.v - s.reference(Reference::Orbit)).norm() < 1e-6);
    // On the circle both agree, 10 km higher the wheel is 1.5 n Δr faster.
    assert!((s.reference(Reference::Station) - s.reference(Reference::Auto)).norm() < 1e-6);
    s.fight.ship.r = Vec3::new(orbit_radius().0 + 10_000.0, 0.0, 0.0);
    let d = (s.reference(Reference::Station) - s.reference(Reference::Orbit)).norm();
    assert!(
        (d - 1.5 * pilot::mean_motion() * 10_000.0).abs() < 0.05,
        "{d}"
    );
}

#[test]
fn the_nose_goes_where_it_is_told_and_stays() {
    let mut s = in_orbit(0.0);
    s.fight.ship.v = s.fight.ship.v + Vec3::new(0.0, 0.0, 40.0);
    for (pointing, of) in [
        (Pointing::Back, -s.fight.ship.v),
        (Pointing::Out, s.fight.ship.r),
        (Pointing::Ahead, s.fight.ship.v),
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
                s.step(&Controls::default(), &rules, &o);
            }
            let nose = s.fight.ship.attitude.nose();
            let cos = nose.dot(of) / of.norm();
            // The directions turn by 0.065 degrees per second with the orbit.
            assert!(cos > 0.999, "{pointing:?} {jets:?} {cos}");
            assert!(s.fight.ship.rate.norm() < 0.05);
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
    let before = s.origin;
    run(&mut s, &c, &ORDERS, 3.0);
    // 20 m/s² ahead and 25 up for 3 s: 144 m; the orbit has carried both on by 23 km.
    let way = (s.fight.ship.r - s.origin).norm();
    assert!(
        (way - 0.5 * 9.0 * (20.0_f64 * 20.0 + 25.0 * 25.0).sqrt()).abs() < 2.0,
        "{way}"
    );
    assert!((s.origin - before).norm() > 22_000.0);
}

#[test]
fn the_ring_gives_half_a_g() {
    // ω²r on the floor, 7.5 m outside the middle of the section
    let floor = pilot::RING_RADIUS.0 + 7.5;
    let g = pilot::RING_RATE * pilot::RING_RATE * floor / 9.80665;
    assert!((0.5..0.55).contains(&g), "{g}");
}

#[test]
fn the_open_hangar_is_as_solid_as_it_looks() {
    // Beside the neck, straight at the hangar's rim: the ship stops before it.
    let mut s = State::new(1, Start::Approach);
    let turn = s.station_attitude();
    let (r, v) = s.station(Station::Hochwacht);
    s.fight.ship.r = r + turn.apply(Vec3::new(-260.0, 24.0, 0.0));
    s.fight.ship.v = v + turn.apply(Vec3::new(5.0, 0.0, 0.0));
    run(&mut s, &Controls::default(), &ORDERS, 60.0);
    assert!(s.phase == Phase::Free && s.bump.0 == 0.0);
    // The drum ends 90 m from the centre; nose cone 28 m ahead of the ship's middle.
    let x = s.local().r.x;
    assert!((-130.0..-118.0).contains(&x), "{x}");
}
