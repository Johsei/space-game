//! The first flight: three minutes that show everything a player needs in a room with others.
//! The core decides what counts as done; the app finds the words for it. The practice drone
//! keeps its place beside the ship and does not shoot.

use crate::combat::{self, CREEP};
use crate::helm::Steering;
use crate::pilot::{Port, STEP};
use crate::sortie::{Clearance, Phase, Reference, State};
use crate::units::MetersPerSecond;
use crate::vec3::Vec3;

/// What the pupil is to do now, in this order.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Step {
    /// Open the latches and let the ship back out.
    Undock,
    /// Turn the nose to [`School::aim`].
    Turn,
    /// Get going: [`FAST`].
    Thrust,
    /// Stop: [`SLOW`].
    Halt,
    /// Bring down the practice drone.
    Shoot,
    /// Ask the station for a port.
    Ask,
    /// Back to the port.
    Dock,
    /// That was all.
    Done,
}

/// Fast enough to have felt the engine. The assist is faster by itself and slower to stop.
const FAST: MetersPerSecond = MetersPerSecond(25.0);
const FAST_ASSIST: MetersPerSecond = MetersPerSecond(100.0);
/// As good as standing still.
const SLOW: MetersPerSecond = MetersPerSecond(2.0);
/// How far the pupil has to turn, rad: away from the station, so that the way ahead is free.
const TURN: f64 = 1.9;
/// How close the nose has to be, cosine of 10 degrees, and for how long, s.
const NEAR: f64 = 0.984_807_753_012_208;
const HOLD: f64 = 0.5;
/// Where the practice drone is: metres from the ship, and radians to the right of its nose.
const DRONE_AWAY: f64 = 2_200.0;
const DRONE_ASIDE: f64 = 0.9;

/// How far a pupil has come.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct School {
    /// What is to be done.
    pub step: Step,
    /// The speed to reach during [`Step::Thrust`].
    pub fast: MetersPerSecond,
    /// Where the nose has to go during [`Step::Turn`]; length 1.
    pub aim: Vec3,
    held: f64,
    /// Drones the pupil had brought down before.
    down: u32,
    /// The practice drone as seen from the ship, m.
    drone: Vec3,
}

impl Default for School {
    fn default() -> Self {
        Self {
            step: Step::Undock,
            fast: FAST,
            aim: Vec3::new(1.0, 0.0, 0.0),
            held: 0.0,
            down: 0,
            drone: Vec3::ZERO,
        }
    }
}

impl School {
    /// Looks at the pupil's ship, the only one in `world`, after every step.
    pub fn follow(&mut self, world: &mut State, steering: Steering) {
        let speed = {
            let v = world.fight.crafts[0].ship.v - world.reference(0, Reference::Auto);
            MetersPerSecond(v.norm())
        };
        let flight = &mut world.flights[0];
        let craft = &mut world.fight.crafts[0];
        let docked = matches!(flight.phase, Phase::Docked(_));
        let nose = craft.ship.attitude.nose();
        let assist = steering == Steering::Assist;
        self.fast = if assist { FAST_ASSIST } else { FAST };
        match self.step {
            Step::Undock => {
                if flight.phase == Phase::Free && flight.leaving.is_none() {
                    self.aim = aside(nose, craft.around.up, TURN);
                    self.step = Step::Turn;
                }
            }
            Step::Turn => {
                let there = nose.dot(self.aim) > NEAR;
                self.held = if there { self.held + STEP.0 } else { 0.0 };
                if self.held >= HOLD {
                    self.step = Step::Thrust;
                }
            }
            Step::Thrust => {
                if speed >= self.fast {
                    self.step = Step::Halt;
                }
            }
            Step::Halt => {
                // The assist never stops the ship altogether.
                let creep = if assist { CREEP } else { 0.0 };
                if speed.0 <= creep + SLOW.0 {
                    self.down = craft.tally.drones_down;
                    self.drone = aside(nose, craft.around.up, DRONE_ASIDE) * DRONE_AWAY;
                    self.step = Step::Shoot;
                }
            }
            Step::Shoot => {
                if craft.tubes == 0 {
                    craft.tubes = combat::tubes(craft.ship.class);
                }
                let (id, place, v) = (craft.id, craft.ship.r + self.drone, craft.ship.v);
                if craft.tally.drones_down > self.down {
                    flight.goal = Port::HIGHWATCH;
                    self.step = Step::Ask;
                } else if !docked {
                    world.fight.hold_drone(id, place, v);
                }
            }
            Step::Ask => {
                if docked || flight.clearance == Clearance::Granted {
                    self.step = Step::Dock;
                }
            }
            Step::Dock => {
                if docked {
                    self.step = Step::Done;
                }
            }
            Step::Done => {}
        }
    }
}

/// The nose turned to the right by an angle, level with the ground.
fn aside(nose: Vec3, up: Vec3, angle: f64) -> Vec3 {
    let right = nose.cross(up);
    let right = right / right.norm().max(1e-9);
    nose * libm::cos(angle) + right * libm::sin(angle)
}
