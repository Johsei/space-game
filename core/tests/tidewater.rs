//! The Moon as a place and Tidewater as a station there (AP-62, AP-63, E-066).

use sim::body::{Body, sunward};
use sim::class::Class;
use sim::constants::{GM_MOON, R_MOON};
use sim::pilot::{self, Attitude, Status};
use sim::sortie::{Clearance, Input, Orders, Phase, Start, State};
use sim::station::{CYLINDER, CYLINDER_RATE, Port, Station, YARD, solids};
use sim::units::{Et, Seconds};
use sim::universe::{Record, Sky, Whereabouts, station_on_map};
use sim::vec3::Vec3;

const NOW: Et = Et(8.52e8);

fn docked(class: Class, berth: u8) -> State {
    let mut s = State::empty(3);
    let port = Port {
        station: Station::Tidewater,
        berth,
    };
    s.enter(1, class, Start::Docked(port));
    s
}

#[test]
fn the_people_in_the_cylinder_weigh_what_they_do_on_earth() {
    // ω²·r with 0.1566 rad/s and 400 m: 9.81 m/s².
    let floor = CYLINDER_RATE * CYLINDER_RATE * CYLINDER.2;
    assert!((floor - 9.81).abs() < 0.01, "{floor}");
}

#[test]
fn ships_of_every_class_fit_into_every_berth_together() {
    let walls = solids(Station::Tidewater, 0, Vec3::new(1.0, 0.0, 0.0));
    let hull = |port: Port| {
        let there = pilot::State::docked(Class::Albatross, port);
        let put = move |b: &(Vec3, f64)| (there.r + there.attitude.apply(b.0), b.1);
        Class::Albatross.hull().iter().map(put).collect::<Vec<_>>()
    };
    let ports: Vec<Port> = Station::Tidewater.ports().collect();
    assert_eq!(ports.len(), 48);
    for (i, &a) in ports.iter().enumerate() {
        for ball in hull(a) {
            // The bow touches the port itself.
            let bow = (ball.0 - a.place()).norm() < 6.0;
            assert!(
                bow || Station::Tidewater.room(&walls, ball).0 > 1.0,
                "{a:?}"
            );
        }
        for &b in &ports[..i] {
            if (a.place() - b.place()).norm() > 600.0 {
                continue;
            }
            for (p, r) in hull(a) {
                for (q, s) in hull(b) {
                    assert!((p - q).norm() - r - s > 20.0, "{a:?} {b:?}");
                }
            }
        }
    }
    // What is built in the yard fits into its chamber.
    for c in YARD {
        if let Some((class, _)) = c.work {
            assert!(class.length() < 2.0 * c.half.x, "{c:?}");
        }
    }
}

#[test]
fn a_ship_at_the_moon_falls_round_the_moon() {
    let mut s = docked(Class::Kestrel, 0);
    assert_eq!(s.body(0), Body::Moon);
    assert!(
        (s.height(0).0 - 3_000e3).abs() < 3_000.0,
        "{:?}",
        s.height(0)
    );
    s.undock(0);
    // Let go of everything a little outside, for ten minutes.
    for _ in 0..(120 * 60) {
        s.step(&[Input::default()]);
    }
    let ship = s.fight.crafts[0].ship;
    let orbit = s.orbit(0, 32);
    // Circle: v = √(µ/r).
    let r = (ship.r - Body::Moon.centre()).norm();
    let circle = (GM_MOON / r).sqrt();
    assert!((ship.v.norm() - circle).abs() < 3.0, "{}", ship.v.norm());
    assert!(orbit.eccentricity < 0.01);
    assert!((orbit.low.0 - (r - R_MOON)).abs() < 40e3);
    // No air.
    assert_eq!(s.flights[0].heat, 0.0);
    // Down is where the Moon is.
    let up = s.fight.crafts[0].around.up;
    assert!((up - (ship.r - Body::Moon.centre()) / r).norm() < 1e-5);
}

/// The way out between the tubes and the way back in, by the ship's computer alone.
#[test]
fn the_computer_leaves_and_finds_a_dock_between_the_tubes() {
    for (class, berth) in [
        (Class::Kestrel, 7),
        (Class::Heron, 14),
        (Class::Albatross, 26),
    ] {
        let mut s = docked(class, berth);
        // Everybody around is at home, so there is no room for mistakes.
        for k in (0..48).filter(|k| k % 3 != 1 && *k != berth) {
            s.parked.push(sim::sortie::Parked {
                class: Class::Albatross,
                port: Port {
                    station: Station::Tidewater,
                    berth: k,
                },
                own: false,
            });
        }
        s.undock(0);
        let mut t = 0;
        while s.flights[0].leaving.is_some() {
            s.step(&[Input::default()]);
            t += 1;
            assert!(
                t < 180 * 60,
                "{class:?} does not get out: {:?}",
                s.local(0).r
            );
        }
        assert!(s.local(0).r.z.abs() > 150.0);
        assert_eq!(s.fight.crafts[0].ship.hull, 1.0, "{class:?}");
        println!("{class:?} out after {} s", t / 60);
        // Out to one side, then back in.
        s.aim_for(0, Station::Tidewater);
        let auto = Input {
            orders: Orders {
                autopilot: true,
                ..Orders::default()
            },
            ..Input::default()
        };
        let mut t = 0;
        while !matches!(s.flights[0].phase, Phase::Docked(_)) {
            s.step(&[auto]);
            t += 1;
            let p = s.local(0);
            assert!(t < 600 * 60, "{class:?} finds no port: {:?} {:?}", p.r, p.v);
        }
        println!("{class:?} docked after {} s", t / 60);
        assert_eq!(s.fight.crafts[0].ship.hull, 1.0, "{class:?}");
        assert!(s.flights[0].bump.0 < 0.7);
    }
}

#[test]
fn the_computer_comes_home_from_all_around() {
    for (n, from) in [
        Vec3::new(3_000.0, 1_000.0, 200.0),
        Vec3::new(-2_500.0, -2_800.0, -900.0),
        Vec3::new(300.0, 3_800.0, 100.0),
        Vec3::new(0.0, -600.0, 1_500.0),
    ]
    .into_iter()
    .enumerate()
    {
        let mut s = docked(Class::Heron, 0);
        s.flights[0].phase = Phase::Free;
        let record = Record {
            place: Whereabouts::Free {
                body: Body::Moon,
                r: from,
                v: Vec3::ZERO,
                attitude: Attitude::IDENTITY,
                goal: Station::Tidewater,
            },
            ..Record::new(Class::Heron, NOW)
        };
        s.resume(0, &record);
        assert!((s.local(0).r - from).norm() < 1e-3);
        let auto = Input {
            orders: Orders {
                autopilot: true,
                ..Orders::default()
            },
            ..Input::default()
        };
        let mut t = 0;
        while !matches!(s.flights[0].phase, Phase::Docked(_)) {
            s.step(&[auto]);
            t += 1;
            let p = s.local(0);
            assert!(t < 900 * 60, "{n}: {:?} {:?} {:?}", p.r, p.v, p.status);
        }
        println!("{n} after {} s", t / 60);
        assert_eq!(s.fight.crafts[0].ship.hull, 1.0);
    }
}

#[test]
fn travelling_takes_the_ship_as_it_is() {
    let mut s = State::alone(5, Class::Heron, None);
    s.fight.crafts[0].ship.fuel.0 *= 0.5;
    let fuel = s.fight.crafts[0].ship.fuel;
    s.travel(0, Station::Tidewater);
    assert!(matches!(s.flights[0].phase, Phase::Docked(p) if p.station == Station::Tidewater));
    assert_eq!(s.body(0), Body::Moon);
    assert_eq!(s.flights[0].goal.station, Station::Tidewater);
    assert_eq!(s.fight.crafts[0].ship.fuel, fuel);
    s.step(&[Input::default()]);
    // Only the traffic one could meet.
    assert!(!s.vessels.is_empty() && s.vessels.iter().all(|x| x.body == Body::Moon));
    // Nobody can choose a station at the Earth from here, except by travelling.
    s.aim_for(0, Station::Highwatch);
    assert_eq!(s.flights[0].goal.station, Station::Tidewater);
    s.travel(0, Station::Carillon);
    assert_eq!(s.body(0), Body::Earth);
    assert!(matches!(s.flights[0].phase, Phase::Docked(p) if p.station == Station::Carillon));
}

#[test]
fn a_ship_left_at_the_moon_is_found_where_its_orbit_has_taken_it() {
    let mut s = docked(Class::Kestrel, 0);
    s.universe = Some(NOW);
    s.date = NOW;
    s.flights[0].phase = Phase::Free;
    // 200 km further out than the station, on a circle there.
    let there = Record {
        place: Whereabouts::Free {
            body: Body::Moon,
            r: Vec3::new(200e3, 0.0, 0.0),
            v: Vec3::ZERO,
            attitude: Attitude::IDENTITY,
            goal: Station::Tidewater,
        },
        ..Record::new(Class::Kestrel, NOW)
    };
    let hours = Seconds(7.0 * 3600.0);
    let later = there.by(NOW + hours);
    let Whereabouts::Free { body, .. } = later.place else {
        panic!("{later:?}")
    };
    assert_eq!(body, Body::Moon);
    // The same by small steps: Runge-Kutta in the test, by hand.
    let frame = sim::body::Frame::new(Body::Moon, NOW, Seconds::ZERO);
    let (mut r, mut v) = frame.out(Vec3::new(200e3, 0.0, 0.0), Vec3::ZERO);
    r = r - Body::Moon.centre();
    let pull = |r: Vec3| r * (-GM_MOON / (r.norm() * r.norm() * r.norm()));
    for _ in 0..(7 * 3600) {
        let (r1, v1) = (v, pull(r));
        let (r2, v2) = (v + v1 * 0.5, pull(r + r1 * 0.5));
        let (r3, v3) = (v + v2 * 0.5, pull(r + r2 * 0.5));
        let (r4, v4) = (v + v3, pull(r + r3));
        r = r + (r1 + r2 * 2.0 + r3 * 2.0 + r4) / 6.0;
        v = v + (v1 + v2 * 2.0 + v3 * 2.0 + v4) / 6.0;
    }
    let near = later.on_map().near;
    // The axes of the map: z to the pole, which is y here.
    let want = Vec3::new(r.x, -r.z, r.y);
    assert!((near - want).norm() < 100.0, "{near:?} {want:?}");
}

#[test]
fn sun_and_earth_stand_in_the_sky_of_the_moon_as_the_ephemeris_says() {
    let sky = Sky::seen(Body::Moon, NOW, Seconds(500.0)).unwrap();
    let quick = sunward(NOW + Seconds(500.0));
    assert!((sky.sun - quick).norm() < 0.01, "{:?} {quick:?}", sky.sun);
    let far = sky.other.norm();
    assert!((356e6..407e6).contains(&far), "{far}");
    // Longitude 0 looks at the Earth.
    let face = sky.ground.apply(Vec3::new(1.0, 0.0, 0.0));
    assert!(face.dot(sky.other) / far > 0.995);
    // On the map the station flies round the Moon, not round the Earth.
    let at = station_on_map(Station::Tidewater, NOW);
    assert!((at.near.norm() - 4_737.4e3).abs() < 100.0 && at.r.norm() > 350e6);
}

#[test]
fn docking_by_hand_needs_permission_and_the_right_place() {
    let mut s = docked(Class::Kestrel, 0);
    s.undock(0);
    while s.flights[0].leaving.is_some() {
        s.step(&[Input::default()]);
    }
    assert!(s.can_ask(0, Station::Tidewater));
    assert!(!s.can_ask(0, Station::Carillon));
    s.ask(0, Station::Tidewater);
    for _ in 0..200 {
        s.step(&[Input::default()]);
    }
    assert_eq!(s.flights[0].clearance, Clearance::Granted);
    assert_eq!(s.local(0).status, Status::Free);
}

/// The right stick used to do nothing for the whole way out, a good quarter of a minute (AP-70).
#[test]
fn a_ship_that_is_leaving_turns_as_soon_as_there_is_room() {
    for (class, berth) in [(Class::Kestrel, 7), (Class::Albatross, 26)] {
        let mut s = docked(class, berth);
        for k in (0..48).filter(|&k| k != berth) {
            s.parked.push(sim::sortie::Parked {
                class: Class::Albatross,
                port: Port {
                    station: Station::Tidewater,
                    berth: k,
                },
                own: false,
            });
        }
        s.undock(0);
        let nose = s.local(0).attitude.nose();
        let mut turning = Input::default();
        turning.controls.yaw = 1.0;
        let (mut steps, mut turned) = (0, None);
        while s.flights[0].leaving.is_some() {
            s.step(&[turning]);
            steps += 1;
            assert!(steps < 180 * 60, "{class:?} does not get out");
            if turned.is_none() && s.local(0).attitude.nose().dot(nose) < 0.97 {
                turned = Some(steps);
            }
        }
        println!("{class:?} turns after {turned:?} of {steps} steps");
        assert!(turned.unwrap() * 3 < steps * 2);
        assert_eq!(s.fight.crafts[0].ship.hull, 1.0, "{class:?} hit something");
        assert_eq!(s.flights[0].bump.0, 0.0, "{class:?} touched something");
    }
}
