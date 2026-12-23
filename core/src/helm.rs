//! The helm: turns sticks, thrust lever and rules into turning, thrust and fuel burnt.
//!
//! **Two ways to steer** (E-035). *Assist*: the flight assist keeps burning until the ship moves
//! where the nose points, which feels like an aircraft. *Direct*: the lever sets the main
//! engine, small thrusters push along each axis, and nothing else happens. Both obey Newton: no
//! drag, no top speed.
//!
//! Between the two lie two half-automatic ways, both with the lever (E-038): with *Follow* it
//! sets the engine and the thrusters take away sideways speed, so the course turns after the
//! nose; with *Cruise* it sets the speed itself.
//!
//! **What is real.** Mass falls with the fuel, thrust stays, so a light ship accelerates
//! better. Fuel follows the rocket equation for two engines: the fusion drive with an exhaust
//! speed of 2,000 km/s and thrusters that blow out heated water with 4.4 km/s. Both take from
//! the same tank. The factors in [`Rules`] multiply consumption; 1 is real.
//!
//! **What is not.** [`Jets::Agile`] turns the ship ten times as hard as crew and structure
//! would bear (over 10 g in the bow); [`Jets::Realistic`] is what a ship 66 m long could do.
//! Equal moments of inertia about all axes, no gyroscopic coupling, the plume leaves exactly
//! along the axis.

use crate::combat::{BOOST, CREEP, CRUISE, MAIN, SPRINT};
use crate::combat::{Controls, SIDE, SIDE_WEAK, Ship, TURN_ACCELERATION, TURN_RATE, level};
use crate::constants::G0;
use crate::game::crew;
use crate::pilot::{Attitude, STEP};
use crate::units::{Kilograms, MetersPerSecond};
use crate::vec3::Vec3;

/// Exhaust speed of the small thrusters: water heated by the reactor.
pub const THRUSTER_EXHAUST: MetersPerSecond = MetersPerSecond(4_400.0);
/// Turning acceleration with [`Jets::Realistic`], rad/s²: about 1 g in the bow.
pub const REAL_TURN_ACCELERATION: f64 = 0.32;
/// Turning rate asked for at full stick with [`Jets::Realistic`], rad/s.
pub const REAL_TURN_RATE: f64 = 0.5;
/// Thrusters along each axis with [`Jets::Realistic`], m/s².
pub const REAL_SIDE: f64 = 2.5;
/// Without help from the computer the thrusters stop pushing at this rate, rad/s.
pub const MOST_RATE: f64 = 1.6;
/// Speed [`Steering::Cruise`] flies with the lever at full, m/s.
pub const CRUISE_MOST: MetersPerSecond = MetersPerSecond(400.0);
/// Length of the ship, m, for the moment of inertia of a rod.
pub const LENGTH: f64 = 66.0;
/// Distance between the thruster blocks at bow and stern, m.
pub const JET_ARM: f64 = 60.0;

/// Who turns the sticks into thrust.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Steering {
    /// The ship follows its nose.
    Assist,
    /// The lever sets the engine and the ship keeps whatever speed it has.
    Direct,
    /// Like [`Steering::Direct`], but thrusters brake every speed across the nose. Speed along it
    /// stays.
    Follow,
    /// The lever sets a speed along the nose, see [`cruise_speed`]; the ship holds it.
    Cruise,
}

/// How strong the small thrusters are.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Jets {
    /// For the feel.
    Agile,
    /// What a ship of this size could do.
    Realistic,
}

/// How the ship is flown; the player may change it at any time.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rules {
    /// Who turns the sticks into thrust.
    pub steering: Steering,
    /// Strength of the thrusters.
    pub jets: Jets,
    /// Turning ends when the stick is let go. Otherwise the ship turns on until it is stopped.
    pub stop_turning: bool,
    /// The player rolls the ship. Otherwise the horizon stays level.
    pub manual_roll: bool,
    /// Consumption of the main engine; 1 is real, 0 none.
    pub engine_burn: f64,
    /// Consumption of the thrusters; 1 is real, 0 none.
    pub jet_burn: f64,
}

impl Default for Rules {
    /// As in the first trial fight: assist, agile, no fuel burnt.
    fn default() -> Self {
        Self {
            steering: Steering::Assist,
            jets: Jets::Agile,
            stop_turning: true,
            manual_roll: false,
            engine_burn: 0.0,
            jet_burn: 0.0,
        }
    }
}

impl Rules {
    /// What the ship's own pilot needs: it only knows the assist. Consumption stays.
    #[must_use]
    pub fn for_autopilot(self) -> Self {
        Self {
            engine_burn: self.engine_burn,
            jet_burn: self.jet_burn,
            ..Self::default()
        }
    }
}

/// Speed asked for by the lever with [`Steering::Cruise`]. Square, so that there is room for slow
/// flight near a station: a tenth of the way is 4 m/s.
#[must_use]
pub fn cruise_speed(throttle: f64) -> MetersPerSecond {
    let x = throttle.clamp(0.0, 1.0);
    MetersPerSecond(CRUISE_MOST.0 * x * x)
}

/// Fuel in a full tank.
pub const TANK: Kilograms = crew::REACTION_MASS_CAPACITY;

/// Mass of the ship with `fuel` on board.
#[must_use]
pub fn mass(fuel: Kilograms) -> Kilograms {
    Kilograms(crew::DRY_MASS.0 + fuel.0)
}

fn stick(x: f64) -> f64 {
    x.clamp(-1.0, 1.0)
}

/// What the ship flies through and is measured against.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Around {
    /// Acceleration by gravity and air, m/s²; the crew does not feel it.
    pub pull: Vec3,
    /// Velocity that counts as standing still, m/s.
    pub reference: Vec3,
    /// Away from the ground, length 1: where a level horizon has its top.
    pub up: Vec3,
    /// Collision avoidance: the way out, length 1, and how hard to push there, m/s². Thrust
    /// against it is cut.
    pub guard: Option<(Vec3, f64)>,
}

impl Default for Around {
    /// A frame that falls with the ship, y away from the Earth.
    fn default() -> Self {
        Self {
            pull: Vec3::ZERO,
            reference: Vec3::ZERO,
            up: Vec3::new(0.0, 1.0, 0.0),
            guard: None,
        }
    }
}

/// Turns, pushes and moves the ship for one step of [`STEP`].
pub fn fly(s: &mut Ship, c: &Controls, rules: &Rules, around: &Around) {
    let dt = STEP.0;
    let full = mass(TANK).0;
    let light = full / mass(s.fuel).0;
    let dry = s.fuel.0 <= 0.0;
    let turning = turn(s, c, rules, around.up, if dry { 0.0 } else { light });

    let (engine, jets) = match rules.steering {
        Steering::Assist => assist(s, c, rules, around),
        Steering::Direct | Steering::Follow | Steering::Cruise => direct(s, c, rules, around),
    };
    let (engine, jets) = match around.guard {
        Some((out, push)) => (
            // Past the wall is not good enough: something else may stand there.
            if engine.dot(out) < 0.3 * engine.norm() {
                Vec3::ZERO
            } else {
                engine
            },
            jets - out * jets.dot(out).min(0.0) + out * push.min(side_most(rules)),
        ),
        None => (engine, jets),
    };
    let (engine, jets) = if dry {
        (Vec3::ZERO, Vec3::ZERO)
    } else {
        (engine * light, jets * light)
    };
    let thrust = engine + jets;
    // Constant acceleration during the step: exact for the thrust, second order for gravity.
    let before = s.v;
    s.v = s.v + (thrust + around.pull) * dt;
    s.r = s.r + (before + s.v) * (dt / 2.0);
    s.spent = MetersPerSecond(s.spent.0 + thrust.norm() * dt);
    s.thrust = s.attitude.inverse().apply(thrust);
    s.engine = engine.norm();

    // Force over exhaust speed is mass per second.
    let m = mass(s.fuel).0;
    let couple = m * LENGTH * LENGTH / 12.0 * turning / JET_ARM * 2.0;
    let burnt = rules.engine_burn * m * engine.norm() / crew::EXHAUST_VELOCITY.0
        + rules.jet_burn * (m * jets.norm() + couple) / THRUSTER_EXHAUST.0;
    s.fuel = Kilograms((s.fuel.0 - burnt * dt).max(0.0));

    // The crew bears three g for as long as a fight lasts; what is above adds up.
    let g = thrust.norm() / G0;
    s.strain = if g > 3.7 {
        s.strain + (g - 3.0) * 0.055 * dt
    } else {
        s.strain - 0.09 * dt
    }
    .clamp(0.0, 1.0);
    if s.strain >= 1.0 {
        s.exhausted = true;
    } else if s.strain < 0.5 {
        s.exhausted = false;
    }
}

/// Turning acceleration of a full tank, rad/s², and the rate asked for at full stick, rad/s.
#[must_use]
pub fn turning(rules: &Rules) -> (f64, f64) {
    match rules.jets {
        Jets::Agile => (TURN_ACCELERATION, TURN_RATE),
        Jets::Realistic => (REAL_TURN_ACCELERATION, REAL_TURN_RATE),
    }
}

/// Turns the ship; answers the turning acceleration the thrusters gave, rad/s².
fn turn(s: &mut Ship, c: &Controls, rules: &Rules, sky: Vec3, light: f64) -> f64 {
    let dt = STEP.0;
    let (yaw, pitch, roll) = (stick(c.yaw), stick(c.pitch), stick(c.roll));
    let (most, pace) = turning(rules);
    let most = most * light;
    let y_axis = Vec3::new(0.0, 1.0, 0.0);
    // The sticks refer to the ship itself or, with a level horizon, to what the player sees.
    let (up, right) = if rules.manual_roll {
        (
            s.attitude.apply(y_axis),
            s.attitude.apply(Vec3::new(0.0, 0.0, 1.0)),
        )
    } else {
        level(s.attitude, sky)
    };
    let back = s.attitude.inverse();
    let mut wanted = back.apply(up * (-yaw * pace) + right * (pitch * pace));
    let slow = pace / TURN_RATE;
    wanted.x = if rules.manual_roll {
        roll * pace
    } else {
        // The ship leans into the turn.
        let own_up = s.attitude.apply(y_axis);
        let bank = libm::atan2(own_up.dot(right), own_up.dot(up));
        ((0.75 * yaw - bank) * 3.0 * slow).clamp(-1.6 * slow, 1.6 * slow)
    };
    let step = most * dt;
    let follow = |w: f64, r: f64| r + (w - r).clamp(-step, step);
    let push = |w: f64, r: f64| r + w / pace * step;
    let before = s.rate;
    let stopping = rules.stop_turning || c.halt;
    let pick = |w: f64, r: f64| if stopping { follow(w, r) } else { push(w, r) };
    s.rate = Vec3::new(
        // Without manual roll the ship keeps the horizon level on its own.
        if rules.manual_roll {
            pick(wanted.x, s.rate.x)
        } else {
            follow(wanted.x, s.rate.x)
        },
        pick(wanted.y, s.rate.y),
        pick(wanted.z, s.rate.z),
    );
    if !stopping && s.rate.norm() > MOST_RATE && s.rate.norm() > before.norm() {
        s.rate = before;
    }
    let speed = s.rate.norm();
    if speed > 1e-12 {
        s.attitude = s
            .attitude
            .times(Attitude::about(s.rate / speed, speed * dt));
        let n = (s.attitude.w * s.attitude.w + s.attitude.v.dot(s.attitude.v)).sqrt();
        s.attitude.w /= n;
        s.attitude.v = s.attitude.v / n;
    }
    (s.rate - before).norm() / dt
}

fn side_most(rules: &Rules) -> f64 {
    match rules.jets {
        Jets::Realistic => REAL_SIDE,
        Jets::Agile => SIDE,
    }
}

fn side_power(s: &Ship, rules: &Rules) -> f64 {
    match rules.jets {
        Jets::Agile if s.exhausted => SIDE_WEAK,
        _ => side_most(rules),
    }
}

/// The ship follows its nose. Main engine and thrusters, m/s².
fn assist(s: &Ship, c: &Controls, rules: &Rules, around: &Around) -> (Vec3, Vec3) {
    // The player's up and right count, not the leaning ship's.
    let (up, right) = level(s.attitude, around.up);
    let v = s.v - around.reference;
    let nose = s.attitude.nose();
    let boost = c.boost && !s.exhausted;
    let side = side_power(s, rules);
    let mut thrust = Vec3::ZERO;
    let mut jets = Vec3::ZERO;
    let along = v.dot(nose);
    if c.drift {
        if boost {
            thrust = nose * BOOST;
        }
    } else {
        let goal = if boost {
            SPRINT
        } else if c.brake {
            CREEP
        } else {
            CRUISE
        };
        let engine = if boost { BOOST } else { MAIN };
        let ask = ((goal - along) / 0.4).clamp(-side_most(rules), engine);
        // Only the thrusters can push back.
        if ask > 0.0 {
            thrust = nose * ask;
        } else {
            jets = nose * ask;
        }
    }
    for (axis, x) in [(up, stick(c.up)), (right, stick(c.right))] {
        let a = if x.abs() > 0.05 {
            x * side
        } else if c.drift {
            0.0
        } else {
            (-v.dot(axis) / 0.4).clamp(-side, side)
        };
        jets = jets + axis * a;
    }
    (thrust, jets)
}

/// The lever sets engine or speed, the sticks set the thrusters. Main engine and thrusters, m/s².
fn direct(s: &Ship, c: &Controls, rules: &Rules, around: &Around) -> (Vec3, Vec3) {
    let side = side_power(s, rules);
    let nose = s.attitude.nose();
    let most = if s.exhausted { MAIN } else { BOOST };
    let lever = if c.boost {
        1.0
    } else {
        c.throttle.clamp(0.0, 1.0)
    };
    let mut engine = nose * (lever * BOOST).min(most);
    let ask = if c.halt {
        // Stand still against the local reference.
        let v = (s.v - around.reference) * (-1.0 / 0.4);
        let n = v.norm();
        return (Vec3::ZERO, if n > side { v * (side / n) } else { v });
    } else {
        let (up, right) = if rules.manual_roll {
            (
                s.attitude.apply(Vec3::new(0.0, 1.0, 0.0)),
                s.attitude.apply(Vec3::new(0.0, 0.0, 1.0)),
            )
        } else {
            level(s.attitude, around.up)
        };
        let push = nose * stick(c.forward) + up * stick(c.up) + right * stick(c.right);
        if rules.steering == Steering::Direct {
            push * side
        } else {
            let v = s.v - around.reference;
            let mut jets = nose * (stick(c.forward) * side);
            // An axis nobody pushes along comes to rest.
            for (axis, x) in [(up, stick(c.up)), (right, stick(c.right))] {
                let a = if x.abs() > 0.05 {
                    x * side
                } else {
                    (-v.dot(axis) / 0.4).clamp(-side, side)
                };
                jets = jets + axis * a;
            }
            if rules.steering == Steering::Cruise && !c.boost && c.forward.abs() <= 0.05 {
                let lack = cruise_speed(c.throttle).0 - v.dot(nose);
                let a = (lack / 0.4).clamp(-side, most);
                // Fine work is for the thrusters, and only they can push back.
                if a > side.min(3.0) {
                    engine = nose * a;
                } else {
                    engine = Vec3::ZERO;
                    jets = jets + nose * a;
                }
            } else if rules.steering == Steering::Cruise && !c.boost {
                engine = Vec3::ZERO;
            }
            jets
        }
    };
    (engine, ask)
}
