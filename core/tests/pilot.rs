//! Flying by hand (AP-11). Expected values come from the closed solution of the
//! Clohessy–Wiltshire equations, from kinematics, or from geometry.

use sim::pilot::{
    Advice, Attitude, Controls, ENGINE_LOCK, MAIN_ACCELERATION, Pointing, STEP, State, Station,
    Status, THRUSTER_ACCELERATION, TURN_ACCELERATION, TURN_RATE, WRECK_SPEED, advice, approach,
    autopilot, limit, mean_motion, pace, step,
};
use sim::rng::Rng;
use sim::{MetersPerSecond, Seconds, Vec3, pilot};

fn free(r: Vec3, v: Vec3) -> State {
    let mut s = State::docked(Station::Hochwacht).undock();
    s.r = r;
    s.v = v;
    s
}

fn run(mut s: State, c: &Controls, seconds: f64) -> State {
    for _ in 0..(seconds / STEP.0).round() as u32 {
        s = step(&s, c);
    }
    s
}

#[test]
fn coasting_follows_the_closed_solution() {
    // Clohessy–Wiltshire with y radial, x along-track (Curtis, Orbital Mechanics, 7.4):
    //   y = (4 - 3 cos) y0 + sin/n vy0 + 2/n (1 - cos) vx0
    //   x = x0 + 6 (sin - nt) y0 - 2/n (1 - cos) vy0 + (4 sin - 3 nt)/n vx0
    //   z = cos z0 + sin/n vz0
    let n = mean_motion();
    // One turn takes 92.6 minutes at 400 km.
    assert!((2.0 * std::f64::consts::PI / n / 60.0 - 92.56).abs() < 0.05);
    let (r0, v0) = (Vec3::new(-900.0, 40.0, -30.0), Vec3::new(0.3, -0.2, 0.1));
    let t = 600.0;
    let s = run(free(r0, v0), &Controls::default(), t);
    let (sin, cos) = (libm::sin(n * t), libm::cos(n * t));
    let y = (4.0 - 3.0 * cos) * r0.y + sin / n * v0.y + 2.0 / n * (1.0 - cos) * v0.x;
    let x = r0.x + 6.0 * (sin - n * t) * r0.y - 2.0 / n * (1.0 - cos) * v0.y
        + (4.0 * sin - 3.0 * n * t) / n * v0.x;
    let z = cos * r0.z + sin / n * v0.z;
    assert!((s.r - Vec3::new(x, y, z)).norm() < 1e-6, "{:?}", s.r);
}

#[test]
fn a_stop_on_the_same_orbit_stays_there() {
    // On the orbit itself (y = z = 0) rest is an equilibrium: that is why the depot can be there.
    let s = run(
        free(Vec3::new(-1_500.0, 0.0, 0.0), Vec3::ZERO),
        &Controls::default(),
        300.0,
    );
    assert!((s.r - Vec3::new(-1_500.0, 0.0, 0.0)).norm() < 1e-9);
}

#[test]
fn engines_accelerate_as_named() {
    let s0 = free(Vec3::new(-1_500.0, 0.0, 0.0), Vec3::ZERO);
    assert!(s0.engine_free());
    let main = Controls {
        main: true,
        ..Controls::default()
    };
    let s = run(s0, &main, 10.0);
    // v = a t; the tide adds only about 2 n v t / 2 = 0.3 m/s across.
    assert!((s.v.x - 10.0 * MAIN_ACCELERATION.0).abs() < 0.01);
    assert!((s.spent.0 - 80.0).abs() < 1e-9);
    let up = Controls {
        push: Vec3::new(0.0, 5.0, 0.0), // clamped to 1
        ..Controls::default()
    };
    let s = run(s0, &up, 10.0);
    assert!((s.v.y - 10.0 * THRUSTER_ACCELERATION.0).abs() < 0.01);
}

#[test]
fn main_engine_is_locked_near_a_port() {
    let port = Station::Depot.port();
    let main = Controls {
        main: true,
        ..Controls::default()
    };
    let near = free(port + Vec3::new(ENGINE_LOCK.0 - 5.0, 0.0, 0.0), Vec3::ZERO);
    assert!(!step(&near, &main).burning);
    let far = free(port + Vec3::new(ENGINE_LOCK.0 + 5.0, 0.0, 0.0), Vec3::ZERO);
    assert!(step(&far, &main).burning);
}

#[test]
fn assist_stops_the_ship() {
    let s0 = free(Vec3::new(-1_500.0, 60.0, 20.0), Vec3::new(2.0, -1.0, 0.5));
    let hold = Controls {
        assist: true,
        ..Controls::default()
    };
    let s = run(s0, &hold, 10.0);
    assert!(s.v.norm() < 1e-3, "{}", s.v.norm());
    let later = run(s, &hold, 60.0);
    assert!((later.r - s.r).norm() < 0.05);
}

#[test]
fn assist_flies_at_the_pace_asked_for() {
    // 100 m from the port the pace is 3 m/s; half the stick asks for half of it.
    let mut s0 = free(Vec3::new(-1_500.0, 0.0, 0.0), Vec3::ZERO);
    s0.r = Station::Depot.port() + Vec3::new(100.0, 0.0, 0.0) - s0.attitude.nose() * 28.2;
    assert!((pace(&s0).0 - 3.0).abs() < 1e-9);
    let c = Controls {
        push: Vec3::new(0.0, 0.5, 0.0),
        assist: true,
        ..Controls::default()
    };
    let s = run(s0, &c, 5.0);
    assert!((s.v.y - pace(&s).0 / 2.0).abs() < 0.01, "{:?}", s.v);
    // Simply holding "forward" in line docks within the limits.
    let mut s = at_the_door(150.0, 0.0, 0.0);
    let ahead = Controls {
        push: Vec3::new(1.0, 0.0, 0.0),
        assist: true,
        pointing: Pointing::Dock,
        ..Controls::default()
    };
    s = run(s, &ahead, 200.0);
    assert_eq!(s.status, Status::Docked(Station::Depot));
    assert_eq!(s.bump, MetersPerSecond::ZERO);
}

#[test]
fn assist_keeps_the_course_while_cruising() {
    let s0 = free(Vec3::new(-300.0, 0.0, 0.0), Vec3::new(-30.0, 0.5, 0.0));
    let miss = |assist| {
        let c = Controls {
            assist,
            ..Controls::default()
        };
        let s = run(s0, &c, 80.0);
        assert!((s.v.x + 30.0).abs() < 0.5, "the speed stays: {}", s.v.x);
        s.r.y.abs()
    };
    // Without assist the Coriolis term -2 n v = -0.068 m/s² pulls down: 0.5 a t² = -217 m, and
    // the initial 0.5 m/s add 40 m.
    assert!((miss(false) - 177.0).abs() < 5.0, "{}", miss(false));
    assert!(miss(true) < 2.0, "{}", miss(true));
}

#[test]
fn engine_held_in_brake_mode_stops_and_does_not_fly_back() {
    let s0 = free(Vec3::new(-1_000.0, 0.0, 0.0), Vec3::new(-30.0, 0.0, 0.0));
    let c = Controls {
        main: true,
        pointing: Pointing::Brake,
        ..Controls::default()
    };
    let s = run(s0, &c, 30.0);
    assert!(s.v.norm() < 1.1, "{}", s.v.norm());
    // Turned already (it faces the station it left, against the motion): 29 m/s.
    assert!((s.spent.0 - 29.0).abs() < 0.2, "{}", s.spent.0);
}

/// Follows the advice literally, as a beginner on the phone would.
#[test]
fn following_the_advice_reaches_the_dock() {
    let mut s = State::docked(Station::Hochwacht);
    let mut seen = vec![];
    while s.status != Status::Docked(Station::Depot) && s.steps < 60 * 900 {
        let tip = advice(&s).expect("no wreck");
        if seen.last() != Some(&tip) {
            seen.push(tip);
        }
        let mut c = Controls {
            assist: true,
            ..Controls::default()
        };
        match tip {
            Advice::Undock => s = s.undock(),
            Advice::BackOut => c.push.x = -1.0,
            Advice::Burn => {
                c.pointing = Pointing::Target;
                let to = s.target.port() - s.r;
                c.main = s.attitude.nose().dot(to / to.norm()) > 0.999;
            }
            Advice::Coast => {}
            Advice::Brake => {
                c.pointing = Pointing::Brake;
                c.main = true;
            }
            Advice::SlowDown => c.pointing = Pointing::Dock,
            Advice::Dock => {
                c.pointing = Pointing::Dock;
                let a = approach(&s, s.target);
                c.push = Vec3::new(
                    if a.offset().0 > 0.3 + 0.1 * a.ahead.0 {
                        0.0
                    } else {
                        1.0
                    },
                    (a.up.0 * 0.5).clamp(-1.0, 1.0),
                    (a.right.0 * 0.5).clamp(-1.0, 1.0),
                );
            }
        }
        s = step(&s, &c);
    }
    let minutes = f64::from(s.steps) * STEP.0 / 60.0;
    assert_eq!(s.status, Status::Docked(Station::Depot), "{seen:?} {s:?}");
    assert_eq!(s.bump, MetersPerSecond::ZERO);
    assert!(minutes < 5.0, "{minutes}");
    use Advice::{BackOut, Brake, Burn, Coast, Dock, Undock};
    assert_eq!(
        seen,
        [Undock, BackOut, Burn, Coast, Brake, Dock],
        "{minutes}"
    );
}

#[test]
fn stick_turns_at_the_named_rate_and_letting_go_stops() {
    let s0 = free(Vec3::new(-1_500.0, 0.0, 0.0), Vec3::ZERO);
    let yaw = Controls {
        turn: Vec3::new(0.0, 1.0, 0.0),
        ..Controls::default()
    };
    // Speeding up takes rate / acceleration = 1.2 s and covers half the angle of full rate.
    let ramp = TURN_RATE / TURN_ACCELERATION;
    let s = run(s0, &yaw, 5.0);
    let angle = TURN_RATE * (5.0 - ramp / 2.0);
    // Yaw to the left turns the nose from +x towards -z.
    assert!((s.attitude.nose().x - libm::cos(angle)).abs() < 0.01);
    assert!((s.attitude.nose().z + libm::sin(angle)).abs() < 0.01);
    let s = run(s, &Controls::default(), ramp + 0.1);
    assert!(s.rate.norm() < 1e-12);
}

#[test]
fn pointing_modes_find_their_direction() {
    let s0 = free(Vec3::new(-1_500.0, 80.0, -50.0), Vec3::new(-3.0, 1.0, 2.0));
    let port = Station::Depot.port();
    for (pointing, seconds) in [
        (Pointing::Target, 20.0),
        (Pointing::Brake, 20.0),
        (Pointing::Dock, 20.0),
    ] {
        let c = Controls {
            pointing,
            ..Controls::default()
        };
        let s = run(s0, &c, seconds);
        let want = match pointing {
            Pointing::Target => port - s.r,
            Pointing::Brake => -s.v,
            _ => -Station::Depot.axis(),
        };
        let cos = s.attitude.nose().dot(want / want.norm());
        assert!(cos > 0.99999, "{pointing:?}: {cos}");
        assert!(s.attitude.apply(Vec3::new(0.0, 1.0, 0.0)).y > 0.95);
    }
}

#[test]
fn facing_gives_a_rotation_for_every_direction() {
    for d in [
        (1.0, 0.0, 0.0),
        (-1.0, 0.0, 0.0),
        (0.0, 1.0, 0.0),
        (0.0, -1.0, 0.0),
        (0.0, 0.0, 1.0),
        (0.0, 0.0, -1.0),
        (0.6, 0.0, -0.8),
        (-0.48, 0.6, 0.64),
    ] {
        let d = Vec3::new(d.0, d.1, d.2);
        let q = Attitude::facing(d);
        assert!((q.nose() - d).norm() < 1e-12, "{d:?}");
        let (y, z) = (
            q.apply(Vec3::new(0.0, 1.0, 0.0)),
            q.apply(Vec3::new(0.0, 0.0, 1.0)),
        );
        assert!((d.cross(y) - z).norm() < 1e-12, "{d:?}");
    }
}

/// `distance` in front of the depot's port, in line, moving towards it.
fn at_the_door(distance: f64, side: f64, speed: f64) -> State {
    let mut s = State::docked(Station::Depot).undock();
    s.target = Station::Depot;
    s.r = s.r + Vec3::new(distance - 0.3, 0.0, side);
    s.v = Vec3::new(-speed, 0.0, 0.0);
    s
}

#[test]
fn docking_within_the_limits_only() {
    let none = Controls::default();
    let ok = run(at_the_door(2.0, 0.3, 0.4), &none, 6.0);
    assert_eq!(ok.status, Status::Docked(Station::Depot));
    assert_eq!(ok.target, Station::Hochwacht);
    // Too fast: it bounces off and keeps flying.
    let fast = run(at_the_door(2.0, 0.0, limit::SPEED.0 + 0.4), &none, 6.0);
    assert_eq!(fast.status, Status::Free);
    assert!((fast.bump.0 - 1.0).abs() < 0.01 && fast.v.x > 0.0);
    // Too far to the side.
    let off = run(at_the_door(2.0, limit::OFFSET.0 + 0.3, 0.4), &none, 6.0);
    assert_eq!(off.status, Status::Free);
    // Skewed by more than the limit.
    let mut skew = at_the_door(2.0, 0.0, 0.4);
    skew.attitude = Attitude::about(Vec3::new(0.0, 1.0, 0.0), limit::ANGLE.0 * 1.5)
        .times(Attitude::facing(-Station::Depot.axis()));
    assert_eq!(run(skew, &none, 6.0).status, Status::Free);
    // Far too fast: wrecked, and it stays wrecked.
    let wreck = run(at_the_door(8.0, 0.0, WRECK_SPEED.0 + 1.0), &none, 6.0);
    assert_eq!(wreck.status, Status::Wrecked);
    assert_eq!(run(wreck, &none, 1.0).r, wreck.r);
}

#[test]
fn instruments_show_the_offset_as_seen_from_the_ship() {
    // Looking along -x with the top up, right is -z. The ship sits 0.3 m towards +z, so the
    // port is 0.3 m to its right.
    let a = approach(&at_the_door(10.0, 0.3, 0.2), Station::Depot);
    assert!((a.ahead.0 - 10.0).abs() < 1e-9);
    assert!((a.right.0 - 0.3).abs() < 1e-9 && a.up.0.abs() < 1e-9);
    assert!((a.closing.0 - 0.2 * 10.0 / libm::hypot(10.0, 0.3)).abs() < 1e-9);
    assert!(a.angle.0 < 1e-6);
}

#[test]
fn undocking_leaves_without_touching() {
    for station in [Station::Hochwacht, Station::Depot] {
        let s = run(State::docked(station).undock(), &Controls::default(), 60.0);
        assert_eq!(s.status, Status::Free);
        assert_eq!(s.bump, MetersPerSecond::ZERO, "{station:?}");
        assert!(approach(&s, station).distance.0 > 14.0);
    }
}

#[test]
fn autopilot_flies_both_ways_and_docks_softly() {
    for start in [Station::Hochwacht, Station::Depot] {
        let mut s = State::docked(start).undock();
        let mut fastest = 0.0_f64;
        let mut touch = 0.0;
        while s.status == Status::Free && s.steps < 60 * 900 {
            touch = s.v.norm();
            s = step(&s, &autopilot(&s));
            fastest = fastest.max(s.v.norm());
        }
        let minutes = f64::from(s.steps) * STEP.0 / 60.0;
        assert_eq!(s.status, Status::Docked(start.other()), "{minutes} {s:?}");
        assert!(fastest > 50.0, "it uses the main engine: {fastest}");
        assert_eq!(s.bump, MetersPerSecond::ZERO);
        assert!(touch < 0.3, "{touch}");
        assert!(minutes < 5.0, "{minutes}");
    }
}

#[test]
fn autopilot_takes_over_from_odd_places() {
    for (r, v) in [
        ((-600.0, 150.0, -200.0), (5.0, 3.0, 0.0)),
        ((-1_500.0, -300.0, 250.0), (0.0, 0.0, 0.0)),
        ((-2_700.0, 60.0, 60.0), (0.0, -1.0, 1.0)),
        ((-1_800.0, 0.0, 0.0), (-45.0, 1.0, 0.0)),
    ] {
        let mut s = free(Vec3::new(r.0, r.1, r.2), Vec3::new(v.0, v.1, v.2));
        while s.status == Status::Free && s.steps < 60 * 1200 {
            s = step(&s, &autopilot(&s));
        }
        assert_eq!(s.status, Status::Docked(Station::Depot), "{r:?} {s:?}");
    }
}

#[test]
fn autopilot_gets_home_from_all_around_without_touching() {
    let mut rng = Rng::new(11, &[]);
    let mut slowest: f64 = 0.0;
    for n in 0..60 {
        let target = if n % 2 == 0 {
            Station::Hochwacht
        } else {
            Station::Depot
        };
        let any = |rng: &mut Rng| {
            let z = rng.range(-1.0, 1.0);
            let a = rng.range(0.0, 2.0 * std::f64::consts::PI);
            let r = libm::sqrt(1.0 - z * z);
            Vec3::new(r * libm::cos(a), r * libm::sin(a), z)
        };
        let far = rng.range(300.0, 3_000.0);
        let r = target.centre() + any(&mut rng) * far;
        let v = any(&mut rng) * rng.range(0.0, 15.0);
        let mut s = free(r, v);
        s.target = target;
        s.attitude = Attitude::facing(any(&mut rng));
        while s.status == Status::Free && s.steps < 60 * 900 {
            s = step(&s, &autopilot(&s));
        }
        let time = f64::from(s.steps) * STEP.0;
        assert_eq!(s.status, Status::Docked(target), "{n}: {r:?} {v:?} {s:?}");
        assert_eq!(s.bump, MetersPerSecond::ZERO, "{n}: {r:?} {v:?}");
        println!("{n}: {far:.0} m, {time:.0} s");
        slowest = slowest.max(time);
    }
    assert!(slowest < 300.0, "{slowest}");
}

/// Clohessy-Wiltshire, closed form, for a start at the origin of the orbit with velocity along y:
/// x = 2v/n (cos nt - 1), y = v/n sin nt.
#[test]
fn the_way_ahead_with_engines_off_follows_the_closed_solution() {
    let n = pilot::mean_motion();
    let start = Vec3::new(1_500.0, 0.0, 0.0);
    let s = free(start, Vec3::new(0.0, 2.0, 0.0));
    let c = pilot::coast(&s, Seconds(10.0), 30);
    assert_eq!(c.path.len(), 31);
    assert_eq!(c.end, Status::Free);
    assert!(!c.touches);
    let mut t = 0.0;
    for p in &c.path {
        let x = 2.0 * 2.0 / n * (libm::cos(n * t) - 1.0);
        let y = 2.0 / n * libm::sin(n * t);
        assert!((p.x - start.x - x).abs() < 0.3, "x at {t} s: {p:?}");
        assert!((p.y - y).abs() < 0.3, "y at {t} s: {p:?}");
        t += 10.0;
    }
}

#[test]
fn the_way_ahead_ends_at_a_station() {
    // 100 m before Hochwacht's port, straight at it with 5 m/s: about 14 s to the wall.
    let port = Station::Hochwacht.port();
    let axis = Station::Hochwacht.axis();
    let s = free(port + axis * (100.0 + pilot::SHIP_PORT.0), axis * -5.0);
    let c = pilot::coast(&s, Seconds(2.0), 60);
    assert!(c.touches || c.end == Status::Wrecked);
    assert!(c.path.len() < 14, "{} points", c.path.len());
    // Docked: nowhere to go.
    let d = pilot::coast(&State::docked(Station::Hochwacht), Seconds(2.0), 60);
    assert_eq!(d.path.len(), 2);
}
