//! What a fight does to a ship and the people in it (E-060): what is broken, how much air is
//! left, what the crew wears and has taken, and how much of the ship still answers.
//!
//! **Hits.** Whatever gets through the armour goes straight on for a few metres. What lies on
//! that way is known ([`arsenal::Layout`]), so nothing decides "a tenth of the hits break an
//! engine": big things are hit often, the core of the reactor hardly ever, because it is small and
//! lies deep.
//!
//! **Air.** A hole lets it out at the speed of sound, however big the difference in pressure:
//! dp/dt = −p · A/V · 199 m/s. The hole of a single round takes minutes to empty a cabin, that of a
//! warhead seconds. Below four tenths of the usual pressure people faint, in a vacuum after twelve
//! seconds. A closed suit is all that helps.
//!
//! **Simplifications**: the crew sits in one room, holes stay open until a station mends them, a
//! suit does not stop a round, and an engine that is out does not push the ship round, because the
//! others are swivelled against it.

use crate::arsenal::{self, Blow, Layout, Organ};
use crate::class::Class;
use crate::combat::Ship;
use crate::constants::G0;
use crate::helm;
use crate::pilot::STEP;
use crate::rng::Rng;
use crate::units::Kilograms;
use crate::vec3::Vec3;

/// Seconds to get into a pressure suit, and to put the helmet on.
pub const SUIT_TIME: f64 = 15.0;
/// See [`SUIT_TIME`].
pub const HELMET_TIME: f64 = 3.0;
/// Nobody gets into a suit while they weigh more than this, g.
pub const SUIT_LOAD: f64 = 1.6;
/// How long a dose works, and how long its after-effects last, s.
pub const STIM_TIME: f64 = 75.0;
/// See [`STIM_TIME`].
pub const STIM_AFTER: f64 = 60.0;
/// Doses on board.
pub const DOSES: u32 = 2;
/// How much more the crew bears with it, g, and how much less afterwards.
const STIM_BEARS: f64 = 1.7;
const STIM_TIRED: f64 = 0.7;
/// A suit presses the blood back into the head, g.
const SUIT_BEARS: f64 = 0.3;
/// Engine and thrusters give more than anybody would bear without it.
const STIM_THRUST: f64 = 1.35;
const STIM_TURN: f64 = 1.25;
/// Sound in cabin air (293 K) times the choked flow of a gas with two-atom molecules, m/s.
const OUTFLOW: f64 = 198.6;
/// Share of the usual pressure below which people faint, and how long that takes in a vacuum, s.
pub const THIN_AIR: f64 = 0.4;
/// See [`THIN_AIR`].
pub const FAINT_TIME: f64 = 12.0;
/// A tank that is hit loses this share of a full load a second, until its valves are shut, s.
const LEAK: f64 = 0.004;
const LEAK_TIME: f64 = 10.0;

/// What the crew wears.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord)]
pub enum Gear {
    /// Overalls.
    #[default]
    Plain,
    /// Pressure suit, helmet off.
    Suit,
    /// Suit and helmet, closed.
    Sealed,
}

impl Gear {
    /// All of them.
    pub const ALL: [Self; 3] = [Self::Plain, Self::Suit, Self::Sealed];
}

/// How the crew is.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Crew {
    /// What they were told to wear.
    pub told: Gear,
    /// How far they are: 0 overalls, 1 suit on, 2 helmet closed.
    pub dressed: f64,
    /// Seconds the last dose still works; below zero the seconds of its after-effects left.
    pub stim: f64,
    /// Doses left.
    pub doses: u32,
    /// Fainting for want of air, 0 to 1.
    pub faint: f64,
    /// Who is hurt, one bit a seat …
    pub hurt: u8,
    /// … and who is out.
    pub out: u8,
}

/// What is broken. A bit that is set is a part that is out.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Damage {
    /// Blocks of thrusters.
    pub jets: u8,
    /// Main engines.
    pub engines: u8,
    /// Turrets of the point defence.
    pub mounts: u8,
    /// Missile tubes.
    pub launchers: u16,
    /// Holes in the cabin, m².
    pub holes: f64,
    /// Air in it, share of the usual pressure.
    pub air: f64,
    /// Seconds until the leaking tank is shut off.
    pub leak: f64,
}

/// What came of a hit inside.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Harm {
    /// A block of thrusters is out.
    Jet,
    /// A main engine is out.
    Engine,
    /// A turret is out.
    Mount,
    /// A missile tube is out.
    Launcher,
    /// A tank leaks.
    Tank,
    /// Air escapes.
    Breach,
    /// Somebody is hit.
    Crew,
    /// The reactor goes up, and the ship with it.
    Reactor,
}

impl Default for Crew {
    fn default() -> Self {
        Self {
            told: Gear::Plain,
            dressed: 0.0,
            stim: 0.0,
            doses: DOSES,
            faint: 0.0,
            hurt: 0,
            out: 0,
        }
    }
}

impl Default for Damage {
    fn default() -> Self {
        Self {
            jets: 0,
            engines: 0,
            mounts: 0,
            launchers: 0,
            holes: 0.0,
            air: 1.0,
            leak: 0.0,
        }
    }
}

impl Crew {
    /// A crew that has got dressed in time.
    #[must_use]
    pub fn ready(gear: Gear) -> Self {
        Self {
            told: gear,
            dressed: match gear {
                Gear::Plain => 0.0,
                Gear::Suit => 1.0,
                Gear::Sealed => 2.0,
            },
            ..Self::default()
        }
    }

    /// What they wear now.
    #[must_use]
    pub fn gear(&self) -> Gear {
        if self.dressed >= 2.0 {
            Gear::Sealed
        } else if self.dressed >= 1.0 {
            Gear::Suit
        } else {
            Gear::Plain
        }
    }

    /// Whether a dose may be given now.
    #[must_use]
    pub fn can_dose(&self) -> bool {
        self.doses > 0 && self.stim == 0.0
    }

    /// Gives a dose; nothing happens if none is left or the last one still tells.
    pub fn dose(&mut self) {
        if self.can_dose() {
            self.doses -= 1;
            self.stim = STIM_TIME;
        }
    }

    /// Share of the crew that can still work; the hurt count half.
    #[must_use]
    pub fn able(&self, seats: u32) -> f64 {
        let out = f64::from(self.out.count_ones());
        let hurt = f64::from((self.hurt & !self.out).count_ones());
        (1.0 - (out + hurt / 2.0) / f64::from(seats.max(1))).max(0.0)
    }

    /// Nobody is left who could do anything.
    #[must_use]
    pub fn lost(&self, seats: u32) -> bool {
        self.faint >= 1.0 || self.out.count_ones() >= seats
    }

    /// How much more g than usual they bear.
    #[must_use]
    pub fn bears(&self, seats: u32) -> f64 {
        let stim = if self.stim > 0.0 {
            STIM_BEARS
        } else if self.stim < 0.0 {
            -STIM_TIRED
        } else {
            0.0
        };
        let suit = if self.dressed >= 1.0 { SUIT_BEARS } else { 0.0 };
        stim + suit + (self.able(seats) - 1.0)
    }

    /// How much more than usual engine and thrusters are allowed to give.
    #[must_use]
    pub fn vigour(&self) -> f64 {
        if self.stim > 0.0 { STIM_THRUST } else { 1.0 }
    }

    /// The same for turning.
    #[must_use]
    pub fn swing(&self) -> f64 {
        if self.stim > 0.0 { STIM_TURN } else { 1.0 }
    }
}

impl Damage {
    /// What the main engines still give, 0 to 1.
    #[must_use]
    pub fn engine(&self, class: Class) -> f64 {
        if self.engines == 0 {
            return 1.0;
        }
        let shares = arsenal::layout(class).engines.iter().enumerate();
        shares
            .filter(|&(i, _)| self.engines >> i & 1 == 0)
            .map(|(_, share)| share)
            .sum()
    }

    /// What the thrusters still give, 0 to 1: pushing, and turning, where those far from the
    /// middle count most. The gyros of the ship turn it a little even without any.
    #[must_use]
    pub fn jets(&self, class: Class) -> (f64, f64) {
        if self.jets == 0 {
            return (1.0, 1.0);
        }
        let (mut push, mut turn, mut all) = ((0.0, 0.0), (0.0, 0.0), 0.0);
        for (organ, (at, _)) in arsenal::layout(class).parts {
            if let Organ::Jet(n) = organ {
                let works = if self.jets >> n & 1 == 0 { 1.0 } else { 0.0 };
                all += 1.0;
                push.0 += works;
                turn.0 += works * at.x.abs();
                turn.1 += at.x.abs();
            }
        }
        push.1 = all;
        (push.0 / push.1, (turn.0 / turn.1).max(0.1))
    }
}

/// What a round, once inside, breaks on its way: from `at` along `way` (length 1), both in body
/// axes. The dice say whether a thing on that way is really out.
pub(crate) fn pierce(s: &mut Ship, at: Vec3, way: Vec3, blow: Blow, dice: &mut Rng) -> Vec<Harm> {
    let mut harms = Vec::new();
    for &(organ, (place, radius)) in arsenal::layout(s.class).parts {
        let to = place - at;
        let along = to.dot(way);
        if along < -radius || along > blow.depth + radius || (to - way * along).norm() > radius {
            continue;
        }
        let luck = dice.next_f64();
        let d = &mut s.damage;
        let mut out = |bits: &mut u8, n: u8, chance: f64, harm: Harm| {
            if luck < chance && *bits >> n & 1 == 0 {
                *bits |= 1 << n;
                harms.push(harm);
            }
        };
        match organ {
            Organ::Jet(n) => out(&mut d.jets, n, 0.5, Harm::Jet),
            Organ::Engine(n) => out(&mut d.engines, n, 0.2, Harm::Engine),
            Organ::Mount(n) => out(&mut d.mounts, n, 0.5, Harm::Mount),
            Organ::Launcher(n) => {
                if luck < 0.4 && d.launchers >> n & 1 == 0 {
                    d.launchers |= 1 << n;
                    harms.push(Harm::Launcher);
                }
            }
            Organ::Reactor => {
                if luck < 0.12 {
                    harms.push(Harm::Reactor);
                }
            }
            Organ::Tank => {
                if luck < 0.4 {
                    d.leak = LEAK_TIME;
                    harms.push(Harm::Tank);
                }
            }
            Organ::Cabin => {
                d.holes += blow.hole;
                harms.push(Harm::Breach);
            }
            Organ::Seat(n) => {
                if luck < 0.7 && s.crew.out >> n & 1 == 0 {
                    // Who is hurt already does not get up again.
                    if s.crew.hurt >> n & 1 == 1 {
                        s.crew.out |= 1 << n;
                    }
                    s.crew.hurt |= 1 << n;
                    harms.push(Harm::Crew);
                }
            }
        }
    }
    harms
}

/// One step of [`STEP`] for crew, air and tanks.
pub(crate) fn pass(s: &mut Ship) {
    let dt = STEP.0;
    let layout: &Layout = arsenal::layout(s.class);
    let (crew, damage) = (&mut s.crew, &mut s.damage);

    let goal = match crew.told {
        Gear::Plain => 0.0,
        // Whoever has a suit on reaches for the helmet when the ears pop.
        Gear::Suit if crew.dressed < 1.0 || damage.air > 0.9 => 1.0,
        Gear::Suit | Gear::Sealed => 2.0,
    };
    let g = s.thrust.norm() / G0;
    let helmet = crew.dressed > 1.0 || (crew.dressed >= 1.0 && goal > 1.0);
    if crew.dressed != goal && (helmet || g < SUIT_LOAD) {
        let step = dt / if helmet { HELMET_TIME } else { SUIT_TIME };
        // The suit is on before the helmet comes, and the other way round.
        let stage = if helmet { (1.0, 2.0) } else { (0.0, 1.0) };
        let to: f64 = goal.clamp(stage.0, stage.1);
        let way = to - crew.dressed;
        crew.dressed = if way.abs() <= step {
            to
        } else {
            crew.dressed + step * way.signum()
        };
    }

    if crew.stim > 0.0 {
        crew.stim -= dt;
        if crew.stim <= 0.0 {
            crew.stim = -STIM_AFTER;
        }
    } else if crew.stim < 0.0 {
        crew.stim = (crew.stim + dt).min(0.0);
    }

    if damage.holes > 0.0 {
        damage.air *= libm::exp(-damage.holes / layout.air * OUTFLOW * dt);
    }
    crew.faint = if damage.air < THIN_AIR && crew.dressed < 2.0 {
        crew.faint + (1.0 - damage.air / THIN_AIR) / FAINT_TIME * dt
    } else {
        crew.faint - dt / 20.0
    }
    .clamp(0.0, 1.0);

    if damage.leak > 0.0 {
        damage.leak = (damage.leak - dt).max(0.0);
        s.fuel = Kilograms((s.fuel.0 - LEAK * helm::TANK.0 * dt).max(0.0));
    }
}
