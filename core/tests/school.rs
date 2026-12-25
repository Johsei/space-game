//! The first flight: a pupil who does what is asked is through in three minutes, one who does
//! nothing loses nothing.

use sim::combat::{Controls, level};
use sim::helm::{Rules, Steering};
use sim::pilot::{Port, Station};
use sim::school::{School, Step};
use sim::sortie::{Clearance, Input, Phase, Start, State};
use sim::vec3::Vec3;

struct Pupil {
    world: State,
    school: School,
    sent: bool,
}

impl Pupil {
    fn new(seed: u32) -> Self {
        Self {
            world: State::new(seed, Start::Docked(Port::HIGHWATCH)),
            school: School::default(),
            sent: false,
        }
    }

    /// Stick towards a direction, as a thumb would.
    fn towards(&self, dir: Vec3) -> Controls {
        let craft = &self.world.fight.crafts[0];
        let (up, right) = level(craft.ship.attitude, craft.around.up);
        let side = dir.dot(right);
        let side = if dir.dot(craft.ship.attitude.nose()) < 0.0 {
            side.signum()
        } else {
            2.0 * side
        };
        Controls {
            yaw: side.clamp(-0.8, 0.8),
            pitch: (2.0 * dir.dot(up)).clamp(-0.8, 0.8),
            ..Controls::default()
        }
    }

    /// One step of somebody who does what the step asks for.
    fn obey(&mut self) {
        let mut x = Input {
            rules: Rules {
                steering: Steering::Direct,
                ..Rules::default()
            },
            ..Input::default()
        };
        match self.school.step {
            Step::Undock => {
                if self.world.flights[0].phase != Phase::Free {
                    self.world.undock(0);
                }
            }
            Step::Turn => x.controls = self.towards(self.school.aim),
            Step::Thrust => x.controls.throttle = 0.6,
            Step::Halt => x.controls.halt = true,
            Step::Shoot => {
                let drone = self.world.fight.drones.first().map(|d| (d.id, d.r));
                if let Some((id, r)) = drone {
                    let to = r - self.world.fight.crafts[0].ship.r;
                    x.controls = self.towards(to / to.norm());
                    if !self.sent && self.world.fight.can_launch(0, id) {
                        self.world.launch(0, id);
                        self.sent = true;
                    }
                }
            }
            Step::Ask => {
                if self.world.flights[0].clearance == Clearance::None {
                    self.world.ask(0, Station::Highwatch);
                }
            }
            Step::Dock => x.orders.autopilot = true,
            Step::Done => {}
        }
        self.step(x);
    }

    fn step(&mut self, x: Input) {
        self.world.step(&[x]);
        self.school.follow(&mut self.world, x.rules.steering);
    }
}

#[test]
fn a_willing_pupil_is_through_in_three_minutes() {
    for seed in 1..=20 {
        let mut p = Pupil::new(seed);
        let mut seen = vec![p.school.step];
        for _ in 0..180 * 60 {
            p.obey();
            if seen.last() != Some(&p.school.step) {
                seen.push(p.school.step);
                println!("{seed}: {:?} at {:.0} s", p.school.step, p.world.time.0);
            }
        }
        let all = [
            Step::Undock,
            Step::Turn,
            Step::Thrust,
            Step::Halt,
            Step::Shoot,
            Step::Ask,
            Step::Dock,
            Step::Done,
        ];
        assert_eq!(seen, all, "seed {seed}");
        assert!(matches!(p.world.flights[0].phase, Phase::Docked(_)));
    }
}

#[test]
fn whoever_puts_the_phone_down_loses_nothing() {
    for wait in [
        Step::Undock,
        Step::Turn,
        Step::Halt,
        Step::Shoot,
        Step::Dock,
    ] {
        let mut p = Pupil::new(7);
        for _ in 0..180 * 60 {
            if p.school.step == wait {
                break;
            }
            p.obey();
        }
        assert_eq!(p.school.step, wait);
        let idle = Input {
            rules: Rules {
                steering: Steering::Direct,
                ..Rules::default()
            },
            orders: sim::sortie::Orders {
                defence: true,
                ..Default::default()
            },
            ..Input::default()
        };
        for _ in 0..600 * 60 {
            p.step(idle);
        }
        let craft = &p.world.fight.crafts[0];
        assert!(craft.ship.hull >= 1.0, "{wait:?}: {}", craft.ship.hull);
        assert!(!matches!(p.world.flights[0].phase, Phase::Lost(_)));
        assert_eq!(p.school.step, wait, "waits for the pupil");
    }
}

#[test]
fn somebody_who_only_misses_gets_new_missiles_and_drones() {
    let mut p = Pupil::new(3);
    while p.school.step != Step::Shoot {
        p.obey();
    }
    p.world.fight.crafts[0].tubes = 0;
    p.step(Input::default());
    assert!(p.world.fight.crafts[0].tubes > 0);
    assert_eq!(p.world.fight.drones.len(), 1);
    // Gone without the pupil's doing, for example into the station
    p.world.fight.drones.clear();
    p.step(Input::default());
    assert_eq!(p.world.fight.drones.len(), 1);
}
