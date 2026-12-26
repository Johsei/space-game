//! Stealth practice (AP-50, E-061): bring the own ship unseen past hunters into the harbour of
//! Carillon. It is the flight of [`sortie::State`] like any other, flown with the same sticks;
//! this only adds what the hunters see, what they make of it, and when it is done.
//!
//! **What decides is light.** A burning main engine is seen from far away, the more so the harder
//! it pushes; the hull hides its own plume from whoever is ahead. A ship that coasts is dark and
//! found only from close by ([`seen_from`]). Whoever is noticed is looked for where they would be
//! if they had gone on as they were ([`Hint`]): a change of course in the dark shakes hunters off.
//! A decoy is a light, too, and draws them to where it was dropped.
//!
//! **Simplifications.** Sight does not depend on the Sun, the Earth behind the ship or on stations
//! in the way. The player always knows where the hunters are: their own engines give them away.
//! All numbers are provisional.

use crate::bots::{self, Skill};
use crate::class::Class;
use crate::combat::{BOOST, Controls, SIDE, Ship};
use crate::condition::{Crew, Gear};
use crate::constants::PI;
use crate::helm::{Rules, Steering};
use crate::pilot::{Attitude, STEP, Station};
use crate::rng::Rng;
use crate::sortie::{HARBOUR, Input, Phase, State};
use crate::units::{Meters, MetersPerSecond, Seconds};
use crate::vec3::Vec3;

/// The way to Carillon at the start.
pub const WAY: Meters = Meters(24_000.0);
/// In the harbour, slower than this, the ship is safe.
pub const HARBOUR_SPEED: MetersPerSecond = MetersPerSecond(100.0);
/// A dark Kestrel is seen from here; bigger ships from farther away.
pub const DARK_SIGHT: Meters = Meters(2_500.0);
/// Its small thrusters at full strength are seen from here.
pub const JET_SIGHT: Meters = Meters(9_000.0);
/// Its main engine at full thrust is seen from here, from abeam or behind.
pub const ENGINE_SIGHT: Meters = Meters(20_000.0);
/// A decoy is seen from here.
pub const DECOY_SIGHT: Meters = Meters(9_000.0);
/// Guns that fire are seen from here.
pub const GUN_SIGHT: Meters = Meters(8_000.0);
/// A hunter that has found the ship turns its radar on it and does not lose it as easily.
const RADAR: f64 = 1.5;
/// Seconds to be sure: at the edge of sight, and right beside the ship.
const SURE: (f64, f64) = (10.0, 3.0);
/// Seconds until a sure hunter that sees nothing any more has forgotten everything.
const FORGET: f64 = 14.0;
/// From here on a hunter wants to know what that was.
const DOUBT: f64 = 0.35;
/// How long it looks for it, s.
const SEARCH: f64 = 50.0;
/// Without seeing the ship it still flies after it this long, s.
const TRAIL: f64 = 6.0;
/// This close to where the ship should be a hunter gives up looking, if there is nothing, m.
const LOOKED: f64 = 900.0;
/// How far to the sides a hunter goes on its round, m.
const ROUND: f64 = 6_500.0;
/// Speed on the round and while looking, as the lever of [`Steering::Cruise`]: 64 and 196 m/s.
const AMBLE: f64 = 0.4;
/// See [`AMBLE`].
const HURRY: f64 = 0.7;
/// Braking this softly hardly shows, m/s²: a twentieth of the lever.
const SOFT: f64 = 2.5;
/// Seconds to turn the engine against the way before that.
const TURN: f64 = 8.0;

/// How many hunters there are and how good they are.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Level {
    /// Two, not very good at shooting.
    #[default]
    Calm,
    /// Three.
    Alert,
    /// Four good ones.
    Alarm,
}

impl Level {
    fn hunters(self) -> (u32, Skill) {
        match self {
            Self::Calm => (2, Skill::Easy),
            Self::Alert => (3, Skill::Medium),
            Self::Alarm => (4, Skill::Hard),
        }
    }
}

/// What a hunter is up to.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Mood {
    /// On its round.
    #[default]
    Calm,
    /// Something was there: it goes and looks.
    Curious,
    /// It knows the ship and attacks.
    Hunting,
}

/// Where a hunter thinks the ship is: as last seen, and since then straight on, in the station
/// frame.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hint {
    /// Place, m.
    pub r: Vec3,
    /// Velocity, m/s.
    pub v: Vec3,
}

/// One hunter's head; its ship is the [`crate::combat::Craft`] with the same number.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Watch {
    /// Number of its ship.
    pub id: u32,
    /// What it is up to.
    pub mood: Mood,
    /// How sure it is that there is something, 0 to 1.
    pub notice: f64,
    /// It sees the ship now.
    pub sees: bool,
    /// The ship as it is now would be seen from here.
    pub sight: Meters,
    /// Where it thinks the ship is, unless [`Mood::Calm`].
    pub hint: Option<Hint>,
    /// Seconds left to look for it.
    left: f64,
    /// Both ends of its round, in the station frame, and which it goes to.
    round: [Vec3; 2],
    back: bool,
}

/// The practice beside its flight: ship 0 is the player's, the others are the hunters'.
#[derive(Clone, Debug, PartialEq)]
pub struct Stealth {
    /// How hard it is.
    pub level: Level,
    /// The hunters.
    pub watches: Vec<Watch>,
    /// How often the ship was found.
    pub found: u32,
    /// The time it took, once the ship is safe.
    pub done: Option<Seconds>,
}

/// From how far away a ship is seen by somebody at `from`. Light grows with thrust and size, and
/// what arrives falls with the square of the distance: sights add up like the sides of a
/// right-angled triangle.
#[must_use]
pub fn seen_from(ship: &Ship, from: Vec3) -> Meters {
    let size = libm::cbrt(ship.class.heft());
    let to = from - ship.r;
    let ahead = to.dot(ship.attitude.nose()) / to.norm().max(1e-9);
    // Its own hull is in front of the plume for whoever is ahead.
    let open = (1.1 - ahead).clamp(0.15, 1.0);
    let engine = ENGINE_SIGHT.0 * ENGINE_SIGHT.0 * (ship.engine / BOOST).clamp(0.0, 1.0) * open;
    let jets = (ship.thrust - Vec3::new(ship.engine, 0.0, 0.0)).norm() / SIDE;
    let jets = JET_SIGHT.0 * JET_SIGHT.0 * jets.clamp(0.0, 1.0);
    let dark = DARK_SIGHT.0 * DARK_SIGHT.0;
    Meters(size * (dark + jets + engine).sqrt())
}

/// Where the harbour is, in the station frame.
fn harbour() -> Vec3 {
    Station::Carillon.centre()
}

fn unit(v: Vec3) -> Vec3 {
    v / v.norm().max(1e-9)
}

impl Stealth {
    /// A new practice: the flight with everybody in it, and what the hunters know.
    #[must_use]
    pub fn begin(seed: u32, class: Class, level: Level) -> (State, Self) {
        let mut rng = Rng::new(u64::from(seed), &[0x57EA]);
        let mut world = State::alone(seed, class, None);
        world.harbours = true;
        let start = harbour() + Vec3::new(WAY.0, 0.0, 0.0);
        world.place(0, start, Attitude::facing(Vec3::new(-1.0, 0.0, 0.0)));
        world.aim_for(0, Station::Carillon);
        let own = &mut world.fight.crafts[0];
        // A courier: guns and decoys, nothing to clear the way with.
        (own.tubes, own.stock) = (0, 0);
        own.ship.crew = Crew::ready(Gear::Suit);
        let (n, skill) = level.hunters();
        let watches = (0..n)
            .map(|k| {
                let far = 8_000.0 + 7_500.0 * f64::from(k) / f64::from(n - 1);
                let a = rng.range(0.0, PI);
                let side = Vec3::new(0.0, libm::sin(a) * 0.5, libm::cos(a)) * ROUND;
                let off = Vec3::new(0.0, rng.range(-700.0, 700.0), rng.range(-700.0, 700.0));
                let middle = harbour() + Vec3::new(far, 0.0, 0.0) + off;
                let round = [middle - side, middle + side];
                let id = world.enter(2, Class::Kestrel, crate::sortie::Start::Meeting(k));
                let i = world.flights.len() - 1;
                let r = middle + side * rng.range(-1.0, 1.0);
                let back = rng.next_f64() < 0.5;
                let way = round[usize::from(!back)] - r;
                world.place(i, r, Attitude::facing(unit(way)));
                let craft = &mut world.fight.crafts[i];
                craft.tubes = crate::combat::tubes(Class::Kestrel);
                craft.ship.crew = Crew::ready(skill.gear());
                Watch {
                    id,
                    mood: Mood::Calm,
                    notice: 0.0,
                    sees: false,
                    sight: DARK_SIGHT,
                    hint: None,
                    left: 0.0,
                    round,
                    back,
                }
            })
            .collect();
        let s = Self {
            level,
            watches,
            found: 0,
            done: None,
        };
        (world, s)
    }

    /// Time to brake: softly from now on the ship just gets slow enough before the harbour.
    #[must_use]
    pub fn brakes(&self, world: &State) -> bool {
        let me = world.local(0);
        let to = harbour() - me.r;
        let closing = me.v.dot(unit(to));
        let needs = (closing * closing - HARBOUR_SPEED.0 * HARBOUR_SPEED.0) / (2.0 * SOFT);
        closing > HARBOUR_SPEED.0 && to.norm() - HARBOUR.0 < needs + closing * TURN
    }

    /// One step of everything; `input` is the player's.
    pub fn step(&mut self, world: &mut State, input: Input) {
        let mut inputs = vec![Input::default(); world.flights.len()];
        inputs[0] = input;
        for w in &self.watches {
            let Some(i) = world.fight.index(w.id) else {
                continue;
            };
            let (x, shot) = self.fly(world, i, w);
            inputs[i] = x;
            if let Some(target) = shot {
                world.launch(i, target);
            }
        }
        world.step(&inputs);
        self.look(world);
    }

    /// What a hunter does with its ship, and whom it sends a missile after.
    fn fly(&self, world: &State, i: usize, w: &Watch) -> (Input, Option<u32>) {
        if let (Mood::Hunting, Some(h)) = (w.mood, w.hint) {
            // As long as it is on the trail; only what it sees gets a missile.
            if w.left > FORGET - TRAIL {
                let place = world.by_wheel(h.r, h.v).0;
                let (x, shot) = bots::duel_near(world, i, self.level.hunters().1, place, 40_000.0);
                return (x, shot.filter(|_| w.sees));
            }
        }
        let r = world.local(i).r;
        let (to, throttle) = w
            .hint
            .map_or_else(|| (w.round[usize::from(!w.back)], AMBLE), |h| (h.r, HURRY));
        let way = world.station_attitude().apply(unit(to - r));
        let mut c = Controls::default();
        bots::turn_to(&mut c, &world.fight, i, way);
        // Turn first, then go.
        let ahead = world.fight.crafts[i].ship.attitude.nose().dot(way);
        c.throttle = if ahead > 0.9 { throttle } else { 0.0 };
        let mut x = Input {
            controls: c,
            rules: Rules {
                steering: Steering::Cruise,
                ..Rules::default()
            },
            ..Input::default()
        };
        x.orders.defence = true;
        (x, None)
    }

    /// What everybody sees after a step, and what comes of it.
    fn look(&mut self, world: &State) {
        let own = &world.fight.crafts[0];
        let there = world.flights[0].phase == Phase::Free && own.alive() && !own.shelter;
        let me = world.local(0);
        let hint = Hint { r: me.r, v: me.v };
        if self.done.is_none()
            && own.alive()
            && (me.r - harbour()).norm() < HARBOUR.0
            && me.v.norm() <= HARBOUR_SPEED.0
        {
            self.done = Some(world.time);
        }
        let shoots = own.firing.iter().any(|&f| f != 0);
        // The freshest light of a decoy that the player has dropped.
        let back = world.station_attitude().inverse();
        let hunted = self.watches.iter().any(|w| w.mood == Mood::Hunting);
        let mut call = None;
        for w in &mut self.watches {
            let Some(i) = world.fight.index(w.id) else {
                continue;
            };
            let craft = &world.fight.crafts[i];
            if !craft.alive() {
                (w.mood, w.notice, w.sees, w.hint) = (Mood::Calm, 0.0, false, None);
                continue;
            }
            let r = craft.ship.r;
            let mut sight = seen_from(&own.ship, r).0;
            if shoots {
                sight = sight.max(GUN_SIGHT.0);
            }
            if w.mood == Mood::Hunting {
                sight *= RADAR;
            }
            w.sight = Meters(sight);
            let far = (own.ship.r - r).norm();
            w.sees = there && self.done.is_none() && far < sight;
            if let Some(h) = &mut w.hint {
                h.r = h.r + h.v * STEP.0;
            }
            if w.sees {
                let sure = SURE.1 + (SURE.0 - SURE.1) * far / sight;
                w.notice = (w.notice + STEP.0 / sure).min(1.0);
                if w.mood != Mood::Calm || w.notice > DOUBT {
                    w.hint = Some(hint);
                    w.left = if w.mood == Mood::Hunting {
                        FORGET
                    } else {
                        SEARCH
                    };
                }
                if w.notice > DOUBT && w.mood == Mood::Calm {
                    w.mood = Mood::Curious;
                }
                if w.notice >= 1.0 && w.mood != Mood::Hunting {
                    (w.mood, w.left) = (Mood::Hunting, FORGET);
                    call = w.hint;
                }
                continue;
            }
            w.left -= STEP.0;
            w.notice = (w.notice - STEP.0 / FORGET).max(0.0);
            // A decoy draws whoever does not have the ship itself in sight.
            let lure = world
                .fight
                .decoys
                .iter()
                .rfind(|d| d.by == own.id && d.left > 0.0 && (d.r - r).norm() < DECOY_SIGHT.0);
            if let Some(d) = lure {
                let arm = back.apply(d.r) - Vec3::new(0.0, crate::sortie::orbit_radius().0, 0.0);
                w.hint = Some(Hint {
                    r: arm,
                    v: Vec3::ZERO,
                });
                (w.mood, w.left) = (Mood::Curious, SEARCH);
                w.notice = w.notice.max(DOUBT);
                continue;
            }
            let empty = w.hint.is_none_or(|h| {
                let place = world.by_wheel(h.r, h.v).0;
                (place - r).norm() < LOOKED || (h.r - harbour()).norm() < HARBOUR.0 + 500.0
            });
            match w.mood {
                Mood::Hunting if w.left <= 0.0 => (w.mood, w.left) = (Mood::Curious, SEARCH),
                Mood::Curious if w.left <= 0.0 || empty => (w.mood, w.hint) = (Mood::Calm, None),
                _ => {}
            }
            if w.mood == Mood::Calm {
                let to = w.round[usize::from(!w.back)];
                if (to - world.local(i).r).norm() < 800.0 {
                    w.back = !w.back;
                }
            }
        }
        if let Some(h) = call {
            // It tells the others by radio.
            if !hunted {
                self.found += 1;
            }
            for w in self.watches.iter_mut().filter(|w| w.mood == Mood::Calm) {
                (w.mood, w.hint, w.left) = (Mood::Curious, Some(h), SEARCH);
            }
        }
        if self.done.is_some() {
            for w in &mut self.watches {
                (w.mood, w.notice, w.sees, w.hint) = (Mood::Calm, 0.0, false, None);
            }
        }
    }
}
