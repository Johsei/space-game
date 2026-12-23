//! The helm (E-035). Expected values come from Newton and the rocket equation.

use sim::combat::{BOOST, Controls, SIDE, State, ecliptic_north};
use sim::helm::{self, Around, Jets, REAL_SIDE, REAL_TURN_ACCELERATION, Rules, Steering, TANK};
use sim::pilot::STEP;
use sim::{Kilograms, Vec3};

fn at_rest(rules: Rules) -> State {
    let mut s = State::at_rest(1);
    s.crafts[0].rules = rules;
    s
}

fn direct() -> Rules {
    Rules {
        steering: Steering::Direct,
        ..Rules::default()
    }
}

fn run(s: &mut State, c: &Controls, seconds: f64) {
    for _ in 0..(seconds / STEP.0).round() as u32 {
        s.step(&[*c]);
    }
}

#[test]
fn the_lever_gives_steady_acceleration_and_no_top_speed() {
    let mut s = at_rest(direct());
    let half = Controls {
        throttle: 0.5,
        ..Controls::default()
    };
    run(&mut s, &half, 20.0);
    // v = a t with half of 50 m/s²: 500 m/s, more than the assist ever flies.
    assert!((s.crafts[0].ship.v.x - 0.5 * BOOST * 20.0).abs() < 1e-6);
    // Engine off: the speed stays.
    let v = s.crafts[0].ship.v;
    run(&mut s, &Controls::default(), 5.0);
    assert_eq!(s.crafts[0].ship.v, v);
}

#[test]
fn small_thrusters_push_along_each_axis() {
    // At the start the body axes are those of the frame.
    for (c, axis) in [
        (
            Controls {
                forward: -1.0,
                ..Controls::default()
            },
            Vec3::new(-1.0, 0.0, 0.0),
        ),
        (
            Controls {
                up: 1.0,
                ..Controls::default()
            },
            Vec3::new(0.0, 1.0, 0.0),
        ),
        (
            Controls {
                right: 1.0,
                ..Controls::default()
            },
            Vec3::new(0.0, 0.0, 1.0),
        ),
    ] {
        for (jets, a) in [(Jets::Agile, SIDE), (Jets::Realistic, REAL_SIDE)] {
            let mut s = at_rest(Rules { jets, ..direct() });
            run(&mut s, &c, 1.0);
            assert!((s.crafts[0].ship.v - axis * a).norm() < 1e-6, "{c:?}");
        }
    }
}

#[test]
fn without_help_turning_goes_on_until_countered() {
    let rules = Rules {
        jets: Jets::Realistic,
        stop_turning: false,
        manual_roll: true,
        ..direct()
    };
    let mut s = at_rest(rules);
    let right = Controls {
        yaw: 1.0,
        ..Controls::default()
    };
    run(&mut s, &right, 1.0);
    let rate = REAL_TURN_ACCELERATION;
    assert!(
        (s.crafts[0].ship.rate.y + rate).abs() < 1e-9,
        "turning right is about −y"
    );
    run(&mut s, &Controls::default(), 2.0);
    assert!(
        (s.crafts[0].ship.rate.y + rate).abs() < 1e-9,
        "nothing stops it"
    );
    // Angle: a t²/2 while the stick is held, then ω t (within half a step of the scheme).
    let nose = s.crafts[0].ship.attitude.nose();
    let angle = libm::atan2(nose.z, nose.x);
    assert!((angle - (0.5 * rate + rate * 2.0)).abs() < rate * STEP.0);
    let left = Controls {
        yaw: -1.0,
        ..Controls::default()
    };
    run(&mut s, &left, 1.0);
    assert!(
        s.crafts[0].ship.rate.norm() < 1e-9,
        "steering against it for as long stops it"
    );
}

#[test]
fn a_quarter_turn_takes_about_five_seconds_with_realistic_thrusters() {
    let mut s = at_rest(Rules {
        jets: Jets::Realistic,
        ..direct()
    });
    let c = Controls {
        yaw: 1.0,
        ..Controls::default()
    };
    let mut t = 0.0;
    while s.crafts[0].ship.attitude.nose().x > 0.0 && t < 20.0 {
        s.step(&[c]);
        t += STEP.0;
    }
    assert!((3.5..6.0).contains(&t), "{t}");
}

#[test]
fn rolling_turns_only_about_the_nose() {
    let mut s = at_rest(Rules {
        manual_roll: true,
        ..direct()
    });
    let c = Controls {
        roll: 1.0,
        ..Controls::default()
    };
    run(&mut s, &c, 1.0);
    let up = s.crafts[0].ship.attitude.apply(Vec3::new(0.0, 1.0, 0.0));
    assert!((s.crafts[0].ship.attitude.nose() - Vec3::new(1.0, 0.0, 0.0)).norm() < 1e-9);
    assert!(
        up.z > 0.5,
        "rolling right tips the top to the right: {up:?}"
    );
    run(&mut s, &Controls::default(), 1.0);
    let still = s.crafts[0].ship.attitude;
    run(&mut s, &Controls::default(), 1.0);
    assert!(
        (s.crafts[0].ship.attitude.apply(up) - still.apply(up)).norm() < 1e-9,
        "it stays rolled"
    );
}

#[test]
fn halt_stops_turning_and_moving() {
    let mut s = at_rest(Rules {
        stop_turning: false,
        ..direct()
    });
    let c = Controls {
        yaw: 0.7,
        throttle: 0.4,
        right: 1.0,
        ..Controls::default()
    };
    run(&mut s, &c, 2.0);
    let halt = Controls {
        halt: true,
        ..Controls::default()
    };
    run(&mut s, &halt, 7.0);
    assert!(
        s.crafts[0].ship.v.norm() < 0.1 && s.crafts[0].ship.rate.norm() < 0.02,
        "{:?}",
        s.crafts[0].ship.v
    );
}

#[test]
fn fuel_follows_the_rocket_equation() {
    for (factor, seconds) in [(1.0, 20.0), (50.0, 20.0)] {
        let mut s = at_rest(Rules {
            engine_burn: factor,
            ..direct()
        });
        let c = Controls {
            throttle: 0.7,
            ..Controls::default()
        };
        let m0 = helm::mass(TANK).0;
        run(&mut s, &c, seconds);
        let m1 = helm::mass(s.crafts[0].ship.fuel).0;
        // Δv = v_e ln(m0/m1) with v_e = 2,000 km/s, over `factor` for the higher consumption.
        let dv = 2.0e6 / factor * libm::log(m0 / m1);
        assert!(
            (s.crafts[0].ship.v.x / dv - 1.0).abs() < 1e-3,
            "{} {dv}",
            s.crafts[0].ship.v.x
        );
    }
    // Two minutes at 5 g cost about two tons with the real fusion drive: 700 t · 6 km/s / 2000 km/s.
    let mut s = at_rest(Rules {
        engine_burn: 1.0,
        ..direct()
    });
    s.duration = sim::Seconds(1e9);
    let c = Controls {
        throttle: 1.0,
        ..Controls::default()
    };
    for _ in 0..(120.0 / STEP.0) as u32 {
        let rules = s.crafts[0].rules;
        helm::fly(&mut s.crafts[0].ship, &c, &rules, &Around::default());
        s.crafts[0].ship.exhausted = false;
        s.crafts[0].ship.strain = 0.0;
    }
    let burnt = TANK.0 - s.crafts[0].ship.fuel.0;
    assert!((burnt / 2_100.0 - 1.0).abs() < 0.05, "{burnt}");
}

#[test]
fn thrusters_empty_the_tank_in_half_a_minute() {
    let mut s = at_rest(Rules {
        jet_burn: 1.0,
        ..direct()
    });
    let c = Controls {
        up: 1.0,
        ..Controls::default()
    };
    let mut t = 0.0;
    while s.crafts[0].ship.fuel.0 > 0.0 && t < 60.0 {
        let rules = s.crafts[0].rules;
        helm::fly(&mut s.crafts[0].ship, &c, &rules, &Around::default());
        t += STEP.0;
    }
    // Constant force F = 700 t · 25 m/s² and v_e = 4.4 km/s: 120 t last 120e3 · 4400 / F.
    assert!((t - 120e3 * 4_400.0 / (720e3 * 25.0)).abs() < 1.5, "{t}");
    // Dry: nothing pushes, nothing turns, everything goes on as it was.
    let (v, rate) = (s.crafts[0].ship.v, s.crafts[0].ship.rate);
    let all = Controls {
        yaw: 1.0,
        throttle: 1.0,
        up: 1.0,
        ..Controls::default()
    };
    let rules = s.crafts[0].rules;
    helm::fly(&mut s.crafts[0].ship, &all, &rules, &Around::default());
    assert_eq!((s.crafts[0].ship.v, s.crafts[0].ship.rate), (v, rate));
    assert_eq!(s.crafts[0].ship.fuel, Kilograms::ZERO);
}

#[test]
fn gravity_moves_the_ship_but_not_the_crew() {
    let mut s = at_rest(direct());
    helm::fly(
        &mut s.crafts[0].ship,
        &Controls::default(),
        &direct(),
        &Around {
            pull: Vec3::new(0.0, -8.7, 0.0),
            ..Around::default()
        },
    );
    assert!((s.crafts[0].ship.v.y + 8.7 * STEP.0).abs() < 1e-12);
    assert!(s.crafts[0].ship.thrust.norm() < 1e-12 && s.crafts[0].ship.spent.0 < 1e-12);
}

#[test]
fn the_ecliptic_leans_as_the_two_planes_do() {
    // Inclination 51.6° minus obliquity 23.4393° = 28.1607°
    let n = ecliptic_north();
    assert!((n.x - 0.471_944).abs() < 1e-5 && n.y == 0.0 && (n.z + 0.881_632).abs() < 1e-5);
    assert!((n.norm() - 1.0).abs() < 1e-12);
}

fn with(steering: Steering) -> Rules {
    Rules {
        steering,
        ..Rules::default()
    }
}

#[test]
fn follow_takes_away_sideways_speed_and_keeps_the_rest() {
    let mut s = at_rest(with(Steering::Follow));
    s.crafts[0].ship.v = Vec3::new(100.0, 0.0, 40.0);
    // At most 25 m/s²: 40 m/s need at least 1.6 s, the last bit fades with 0.4 s.
    run(&mut s, &Controls::default(), 1.0);
    assert!(
        (s.crafts[0].ship.v.z - (40.0 - SIDE)).abs() < 1.0,
        "{:?}",
        s.crafts[0].ship.v
    );
    run(&mut s, &Controls::default(), 4.0);
    assert!(s.crafts[0].ship.v.z.abs() < 0.05 && s.crafts[0].ship.v.y.abs() < 0.05);
    assert!((s.crafts[0].ship.v.x - 100.0).abs() < 1e-6);
    // Pushing sideways still works, and the lever is the engine as before.
    let c = Controls {
        right: 1.0,
        throttle: 0.5,
        ..Controls::default()
    };
    run(&mut s, &c, 1.0);
    assert!((s.crafts[0].ship.v.z - SIDE).abs() < 0.1);
    assert!((s.crafts[0].ship.v.x - (100.0 + 0.5 * BOOST)).abs() < 1e-6);
}

#[test]
fn cruise_holds_the_speed_of_the_lever() {
    // Square: half the way is a quarter of 400 m/s.
    assert!((helm::cruise_speed(0.5).0 - 100.0).abs() < 1e-9);
    let mut s = at_rest(with(Steering::Cruise));
    let c = Controls {
        throttle: 0.5,
        ..Controls::default()
    };
    run(&mut s, &c, 6.0);
    assert!((s.crafts[0].ship.v - Vec3::new(100.0, 0.0, 0.0)).norm() < 0.1);
    // Lever off: the ship stops, braking with at most 25 m/s².
    run(&mut s, &Controls::default(), 2.0);
    assert!(
        (s.crafts[0].ship.v.x - 50.0).abs() < 1.0,
        "{}",
        s.crafts[0].ship.v.x
    );
    run(&mut s, &Controls::default(), 5.0);
    assert!(s.crafts[0].ship.v.norm() < 0.05);
    // Measured against what surrounds the ship.
    let around = Around {
        reference: Vec3::new(7_000.0, 0.0, 0.0),
        ..Around::default()
    };
    s.crafts[0].ship.v = around.reference;
    for _ in 0..360 {
        helm::fly(&mut s.crafts[0].ship, &c, &with(Steering::Cruise), &around);
    }
    assert!(
        (s.crafts[0].ship.v.x - 7_100.0).abs() < 0.2,
        "{}",
        s.crafts[0].ship.v.x
    );
}

#[test]
fn cruise_turns_the_course_with_the_nose() {
    let mut s = at_rest(with(Steering::Cruise));
    let c = Controls {
        throttle: 0.5,
        ..Controls::default()
    };
    run(&mut s, &c, 6.0);
    let turning = Controls { yaw: 1.0, ..c };
    run(&mut s, &turning, 1.0);
    run(&mut s, &c, 8.0);
    let nose = s.crafts[0].ship.attitude.nose();
    assert!(nose.x < 0.9, "it has turned");
    assert!((s.crafts[0].ship.v - nose * 100.0).norm() < 0.3);
}
