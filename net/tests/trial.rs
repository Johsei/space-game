//! Times of the docking task are flown again before they count.

use net::trial::{Tape, replay};
use sim::pilot::{STEP, approach};
use sim::rng::Rng;
use sim::sortie::{Input, Phase, State};
use sim::trial::{LIMIT, solved, task};

/// A player with the docking computer: pushes towards the dot and ahead. `shaky`: thumbs that
/// are never still.
fn fly(day: u32, shaky: bool) -> (State, Tape) {
    let mut world = task(day);
    let mut tape = Tape::default();
    let mut rng = Rng::new(u64::from(day), &[1]);
    while world.flights[0].phase == Phase::Free && f64::from(tape.steps()) * STEP.0 < 290.0 {
        let a = approach(&world.local(0), world.flights[0].goal);
        let mut x = Input::default();
        x.orders.berth = true;
        // Would be cheating; does not get onto the tape.
        x.orders.autopilot = true;
        // Within the limits only from close by
        let line = a.offset().0 < 1.0 + 0.05 * a.distance.0;
        x.controls.right = (a.right.0 * 0.03).clamp(-1.0, 1.0);
        x.controls.up = (a.up.0 * 0.03).clamp(-1.0, 1.0);
        x.controls.forward = if line {
            1.0
        } else {
            (0.004 * (a.distance.0 - 150.0)).clamp(-1.0, 1.0)
        };
        if shaky {
            for c in [&mut x.controls.right, &mut x.controls.up] {
                *c = (*c + rng.range(-0.1, 0.1)).clamp(-1.0, 1.0);
            }
        }
        let x = tape.record(x);
        assert!(!x.orders.autopilot);
        world.step(&[x]);
    }
    (world, tape)
}

#[test]
fn a_flight_gives_the_same_time_again() {
    for day in 20_811..20_821 {
        let (world, tape) = fly(day, day % 2 == 0);
        assert!(solved(day, &world), "{day}: {:?}", world.flights[0].phase);
        let bytes = tape.finish();
        println!("{day}: {} steps, {} bytes", tape.steps(), bytes.len());
        assert_eq!(replay(day, &bytes), Some(tape.steps()), "{day}");
        // Another day has another task.
        assert_eq!(replay(day + 1, &bytes), None);
    }
}

#[test]
fn what_is_changed_does_not_count() {
    let day = 20_811;
    let (_, tape) = fly(day, true);
    let good = tape.finish();
    let steps = replay(day, &good).expect("solved");
    assert_eq!(replay(day, &[]), None, "nobody starts at the dock");
    for n in 1..60 {
        assert_eq!(replay(day, &good[..good.len() - n * 7]), None, "cut");
    }
    let mut longer = good.clone();
    longer.extend([0, 1]);
    assert_eq!(replay(day, &longer), None, "goes on at the dock");
    // Whatever comes over the network: no panic, and never a time that was not flown.
    let mut rng = Rng::new(5, &[]);
    for _ in 0..60 {
        let mut bad = good.clone();
        let at = rng.below(u32::try_from(bad.len()).unwrap()) as usize;
        bad[at] ^= 1 << rng.below(8);
        if let Some(t) = replay(day, &bad) {
            assert!(t.abs_diff(steps) < 1200, "{t} instead of {steps}");
        }
    }
    let far = [0, 0xff, 0xff, 0xff, 0xff, 0x0f];
    assert_eq!(replay(day, &far), None, "longer than the limit");
}

#[test]
fn whoever_dawdles_does_not_fill_the_memory() {
    let mut tape = Tape::default();
    let mut rng = Rng::new(9, &[]);
    for _ in 0..60 * 600 {
        let mut x = Input::default();
        for c in [
            &mut x.controls.yaw,
            &mut x.controls.pitch,
            &mut x.controls.right,
            &mut x.controls.up,
        ] {
            *c = rng.range(-1.0, 1.0);
        }
        tape.record(x);
    }
    let len = tape.finish().len();
    assert!(len < net::trial::LONGEST, "{len}");
    assert!(f64::from(tape.steps()) * STEP.0 < LIMIT.0 + 1.0);
}
