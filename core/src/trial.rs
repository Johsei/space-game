//! The docking task of the day: the same for everybody, flown by hand, the fastest wins.
//! Everything follows from the number of the day, so nobody has to be told the task. All fly a
//! [`Class::Kestrel`], and there is no traffic.

use crate::class::Class;
use crate::pilot::{self, Attitude, Port, STEP};
use crate::rng::Rng;
use crate::sortie::{Clearance, Input, Mark, Phase, Pointing, Start, State};
use crate::units::Seconds;
use crate::vec3::Vec3;

/// Slower than this does not count.
pub const LIMIT: Seconds = Seconds(300.0);

fn dice(day: u32) -> Rng {
    Rng::new(u64::from(day), &[0x7421_a1de])
}

/// The port to dock at.
#[must_use]
pub fn goal(day: u32) -> Port {
    if dice(day).below(2) == 0 {
        Port::HIGHWATCH
    } else {
        Port::LONGSHORE
    }
}

/// The task of a day, counted from 1 January 1970: free in space some hundred metres before
/// one of the two ports, drifting, the nose anywhere.
#[must_use]
pub fn task(day: u32) -> State {
    let goal = goal(day);
    let mut rng = dice(day);
    // The first number has gone into the port.
    rng.next_u64();
    let mut world = State::new(day, Start::Approach);
    let mut any = || {
        let z = rng.range(-1.0, 1.0);
        let a = rng.range(0.0, 2.0 * std::f64::consts::PI);
        let r = (1.0 - z * z).sqrt();
        Vec3::new(r * libm::cos(a), r * libm::sin(a), z)
    };
    let (aside, drift, nose) = (any(), any(), any());
    let axis = goal.axis();
    let aside = aside - axis * aside.dot(axis);
    let mut p = pilot::State::docked(Class::Kestrel, goal);
    p.status = pilot::Status::Free;
    p.r = goal.place()
        + axis * rng.range(350.0, 700.0)
        + aside / aside.norm().max(1e-9) * rng.range(80.0, 300.0);
    p.v = drift * rng.range(1.0, 6.0);
    p.attitude = Attitude::facing(nose);
    world.flights[0].goal = goal;
    world.flights[0].clearance = Clearance::Granted;
    world.put(0, &p);
    world
}

/// What of a player's input counts: no pilot but the player, no weapons.
#[must_use]
pub fn allow(mut input: Input) -> Input {
    input.orders.autopilot = false;
    input.orders.defence = false;
    input.controls.decoy = false;
    input.controls.fire = false;
    // There is nobody else to look at.
    if matches!(
        input.orders.pointing,
        Pointing::Mark(Mark::Vessel(_) | Mark::Ship(_))
    ) {
        input.orders.pointing = Pointing::Free;
    }
    input
}

/// Whether the ship is where the task wants it.
#[must_use]
pub fn solved(day: u32, world: &State) -> bool {
    world.flights[0].phase == Phase::Docked(goal(day))
}

/// How long the ship's own pilot takes for the task: something to beat.
#[must_use]
pub fn par(day: u32) -> Option<Seconds> {
    let mut world = task(day);
    let mut input = Input::default();
    input.orders.autopilot = true;
    let mut steps = 0_u32;
    while world.flights[0].phase == Phase::Free {
        steps += 1;
        if f64::from(steps) * STEP.0 > LIMIT.0 {
            return None;
        }
        world.step(&[input]);
    }
    solved(day, &world).then_some(Seconds(f64::from(steps) * STEP.0))
}
