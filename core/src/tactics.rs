//! The fight over long distances (AP-18, Konzept 5.8 part 1): tens of thousands of kilometres,
//! an hour and a half, orders instead of a stick.
//!
//! **The task.** A freighter has to reach the cover of a guard ship about 50,000 km away. Two
//! raiders wait on the way, among harmless traffic. Practice only, beside the game's log.
//!
//! **What decides** is who knows what. A burning engine is seen by everybody. A ship that coasts
//! is dark and only found close by or by radar, and radar tells everybody where its owner is.
//! Whoever is not seen lives on in the enemy's plot as a guess that grows with time
//! ([`Track::sigma`]). Missiles fly to that guess; their own seeker finds a dark ship only close
//! by. After burning out they have a fixed reserve for corrections.
//!
//! **Simplifications.** Everything moves in one plane. Gravity is left out: all ships fall alike,
//! and the differences are small against the engines. Light time (below 0.2 s) is left out.
//! Missiles are assumed to slow down for the last seconds; how that goes is part of
//! [`crate::combat`] and not calculated here. Own missiles hit with a fixed chance once they are
//! close. All numbers are provisional.
//!
//! The same seed and the same orders give the same fight everywhere.

use crate::combat;
use crate::constants::{G0, PI};
use crate::rng::Rng;
use crate::units::{Meters, MetersPerSecond, Radians, Seconds};
use crate::vec3::Vec3;

/// Length of a step.
pub const STEP: Seconds = Seconds(1.0);
/// Engine at cruise, m/s² (0.3 g).
pub const CRUISE: f64 = 0.3 * G0;
/// Engine at full thrust, m/s² (1 g); wears the crew down.
pub const FULL: f64 = G0;
/// Velocity change the tanks are good for.
pub const FUEL: MetersPerSecond = MetersPerSecond(40_000.0);
/// How close to the guard ship is safe.
pub const COVER: Meters = Meters(3.0e6);
/// The guard ship leaves after this time.
pub const DEADLINE: Seconds = Seconds(2.0 * 3600.0);
/// A dark ship is seen from here without radar.
pub const DARK_RANGE: Meters = Meters(5.0e6);
/// Reach of the radar.
pub const RADAR_RANGE: Meters = Meters(2.5e7);
/// Decoys on board.
pub const DECOYS: u32 = 3;
/// Missiles on board.
pub const MISSILES: u32 = 4;
/// How long a decoy burns.
pub const DECOY_LIFE: Seconds = Seconds(900.0);
/// Missile engine, m/s² (12 g).
pub const MISSILE_ACCELERATION: f64 = 12.0 * G0;
/// Velocity change for the boost.
pub const MISSILE_BOOST: f64 = 22_000.0;
/// Velocity change kept for corrections.
pub const MISSILE_RESERVE: f64 = 7_000.0;
/// A missile's seeker finds a dark ship from here, a cruising one from [`SEEKER_WARM`].
pub const SEEKER_DARK: Meters = Meters(6.0e5);
/// See [`SEEKER_DARK`].
pub const SEEKER_WARM: Meters = Meters(4.5e6);

const SEEKER_FULL: f64 = 8.0e6;
/// Speed at the start, towards the guard ship.
const START_SPEED: f64 = 2_000.0;
/// Uncertainty at which a raider dares to shoot.
const SURE: f64 = 1.5e6;
/// Beyond this nobody knows anything any more.
const NO_IDEA: f64 = 1.5e7;
const RELOAD: f64 = 1_300.0;
const HIT_CHANCE: f64 = 0.55;
/// Missiles this close in time join the fight close by.
const CLOSE_BY: f64 = 90.0;

/// What the engine does.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Power {
    /// Dark: coasting, engine off.
    #[default]
    Off,
    /// [`CRUISE`].
    Cruise,
    /// [`FULL`].
    Full,
}

/// Where the ship accelerates to.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub enum Course {
    /// Towards the guard ship, steering against sideways drift.
    #[default]
    Goal,
    /// In this direction, measured from +x towards +y.
    Heading(Radians),
}

/// Standing orders; they hold until changed.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Orders {
    /// Direction.
    pub course: Course,
    /// Engine.
    pub power: Power,
    /// Swing from side to side, so that nobody can tell where the ship will be.
    pub weave: bool,
    /// Radar on.
    pub radar: bool,
}

/// What somebody knows about a ship.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Track {
    /// Where it is thought to be, m.
    pub r: Vec3,
    /// How it is thought to move, m/s.
    pub v: Vec3,
    /// Radius of the uncertainty, m.
    pub sigma: f64,
    /// Seen right now.
    pub seen: bool,
    /// How long it has been seen (or not been seen), s.
    pub since: f64,
    /// Direction and share of the error.
    err: Vec3,
}

/// What a contact is thought to be.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    /// Not known yet.
    Unknown,
    /// A freighter on its way.
    Harmless,
    /// A raider.
    Hostile,
    /// A raider that has been hit and gives up.
    Beaten,
}

/// Another ship.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Contact {
    /// Number, unique in the fight.
    pub id: u32,
    /// Where it really is, m.
    pub r: Vec3,
    /// How it really moves, m/s.
    pub v: Vec3,
    /// Its engine, m/s².
    pub thrust: Vec3,
    /// Its radar is on.
    pub radar: bool,
    /// What the player knows of it.
    pub known: Option<Track>,
    /// What the player takes it for.
    pub kind: Kind,
    raider: bool,
    /// Pretends to be a freighter.
    poses: bool,
    missiles: u32,
    reload: f64,
    burn: f64,
    dir: Vec3,
    ping: f64,
}

/// What a missile follows.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Follows {
    /// Its owner's plot.
    Plot,
    /// The ship itself, with its own seeker.
    Ship,
    /// A decoy.
    Decoy(u32),
}

/// A missile under way.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Missile {
    /// Number, unique in the fight.
    pub id: u32,
    /// Fired by the player at this contact.
    pub at: Option<u32>,
    /// Position, m.
    pub r: Vec3,
    /// Velocity, m/s.
    pub v: Vec3,
    /// Boost left, m/s.
    pub boost: f64,
    /// Reserve left, m/s.
    pub reserve: f64,
    /// What it follows.
    pub follows: Follows,
    /// Its engine, m/s².
    pub thrust: Vec3,
    /// Where it expects to meet its target, m.
    pub meets: Vec3,
    /// When, s from now.
    pub time_to_go: f64,
}

/// A decoy: looks like the ship at cruise.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Decoy {
    /// Number, unique in the fight.
    pub id: u32,
    /// Position, m.
    pub r: Vec3,
    /// Velocity, m/s.
    pub v: Vec3,
    /// Its engine, m/s².
    pub thrust: Vec3,
    /// Seconds left.
    pub left: f64,
}

/// Something worth telling.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Happening {
    /// A new contact.
    NewContact,
    /// A contact turns out to be a raider.
    Raider,
    /// A contact turns out to be harmless.
    Harmless,
    /// The raiders see the ship.
    Seen,
    /// The raiders have lost it.
    Hidden,
    /// Found by a raider's radar.
    Pinged,
    /// Raiders have fired.
    Launch,
    /// A missile has found the ship with its own seeker.
    Locked,
    /// A missile flew past or ran dry.
    Missed,
    /// The raiders follow a decoy.
    Fooled,
    /// Missiles come through: now it is about seconds.
    Through,
    /// An own missile hit; the raider gives up.
    Hit,
    /// An own missile missed.
    OwnMissed,
    /// The crew needs a break.
    Exhausted,
    /// The tanks are empty.
    Dry,
}

/// How it stands.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome {
    /// Under way.
    Running,
    /// So many missiles are close by; see [`State::resolve`].
    Close(u32),
    /// Under the guard ship's cover.
    Reached,
    /// The ship is lost.
    Lost,
    /// Too late: the guard ship has left.
    TooLate,
}

/// The player's ship.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ship {
    /// Position, m.
    pub r: Vec3,
    /// Velocity, m/s.
    pub v: Vec3,
    /// Engine, m/s².
    pub thrust: Vec3,
    /// Hull, 1 to 0.
    pub hull: f64,
    /// Velocity change left in the tanks.
    pub fuel: MetersPerSecond,
    /// What the crew has had to bear, 0 to 1.
    pub strain: f64,
    /// No full thrust until the crew has rested.
    pub exhausted: bool,
    /// Decoys left.
    pub decoys: u32,
    /// Missiles left.
    pub missiles: u32,
}

/// Complete state.
#[derive(Clone, Debug, PartialEq)]
pub struct State {
    /// Time since the start.
    pub time: Seconds,
    /// How it stands.
    pub outcome: Outcome,
    /// The guard ship, m.
    pub goal: Vec3,
    /// The player's ship.
    pub ship: Ship,
    /// Orders that hold.
    pub orders: Orders,
    /// Everybody else.
    pub contacts: Vec<Contact>,
    /// What the raiders know about the player.
    pub plot: Option<Track>,
    /// Missiles of both sides.
    pub missiles: Vec<Missile>,
    /// Burning decoys.
    pub decoys: Vec<Decoy>,
    /// What happened since the last [`State::advance`] began, and where.
    pub happenings: Vec<(Happening, Vec3)>,
    /// The decoy the raiders take for the ship.
    fooled_by: Option<u32>,
    seed: u32,
    next_id: u32,
    rounds: u32,
    rng: Rng,
}

fn unit(v: Vec3) -> Vec3 {
    let n = v.norm();
    if n > 1e-9 {
        v / n
    } else {
        Vec3::new(1.0, 0.0, 0.0)
    }
}

fn at_most(v: Vec3, most: f64) -> Vec3 {
    let n = v.norm();
    if n > most { v * (most / n) } else { v }
}

fn towards(angle: f64) -> Vec3 {
    Vec3::new(libm::cos(angle), libm::sin(angle), 0.0)
}

fn turned(v: Vec3, angle: f64) -> Vec3 {
    let (s, c) = (libm::sin(angle), libm::cos(angle));
    Vec3::new(v.x * c - v.y * s, v.x * s + v.y * c, 0.0)
}

/// Seconds until something that closes with `closing` and still has `boost` at `accel` has covered
/// `distance`; `None` if never.
#[must_use]
pub fn time_to_cover(distance: f64, closing: f64, boost: f64, accel: f64) -> Option<f64> {
    let burn = boost / accel;
    let burnt = closing * burn + 0.5 * accel * burn * burn;
    if boost > 0.0 && distance < burnt {
        let root = (closing * closing + 2.0 * accel * distance).sqrt();
        return Some((root - closing) / accel);
    }
    let coast = closing + boost;
    (coast > 1.0).then(|| burn + (distance - burnt) / coast)
}

impl Track {
    fn new(r: Vec3, v: Vec3, sigma: f64, rng: &mut Rng) -> Self {
        let err = towards(rng.range(0.0, 2.0 * PI)) * rng.range(0.3, 0.8);
        Self {
            r: r + err * sigma,
            v,
            sigma,
            seen: true,
            since: 0.0,
            err,
        }
    }

    /// A second of looking: sharper with time, much sharper by radar.
    fn look(&mut self, r: Vec3, v: Vec3, distance: f64, radar: bool) {
        if !self.seen {
            self.seen = true;
            self.since = 0.0;
        }
        self.since += STEP.0;
        let best = if radar {
            2_000.0 + 2e-4 * distance
        } else {
            distance * (0.012 + 0.05 * libm::exp(-self.since / 240.0))
        };
        let pace = if radar { 5.0 } else { 40.0 };
        self.sigma += (best - self.sigma) / pace;
        self.r = r + self.err * self.sigma;
        self.v = v + self.err * (self.sigma / 3_000.0);
    }

    /// A second without: only a guess, and it might be burning.
    fn guess(&mut self) {
        if self.seen {
            self.seen = false;
            self.since = 0.0;
        }
        self.since += STEP.0;
        self.r = self.r + self.v * STEP.0;
        self.sigma += (30.0 + 0.5 * CRUISE * self.since) * STEP.0;
    }
}

impl Contact {
    /// Whether it is out to get the player and still can.
    #[must_use]
    pub fn fights(&self) -> bool {
        self.raider && self.kind != Kind::Beaten
    }

    fn burns(&self) -> bool {
        self.thrust.norm() > 0.0
    }
}

impl State {
    /// A new fight; `seed` places everybody.
    #[must_use]
    pub fn new(seed: u32) -> Self {
        let mut rng = Rng::new(u64::from(seed), &[0x7AC7]);
        let goal = Vec3::new(rng.range(-6.0e6, 6.0e6), rng.range(4.8e7, 5.4e7), 0.0);
        let mut contacts = Vec::new();
        let left = if rng.next_f64() < 0.5 { -1.0 } else { 1.0 };
        for i in 0..4_u32 {
            let raider = i < 2;
            let side = if i % 2 == 0 { left } else { -left };
            let r = if raider {
                Vec3::new(side * rng.range(5.0e6, 1.5e7), rng.range(2.2e7, 4.2e7), 0.0)
            } else {
                Vec3::new(side * rng.range(8.0e6, 2.4e7), rng.range(6.0e6, 4.4e7), 0.0)
            };
            let dir = towards(rng.range(0.0, 2.0 * PI));
            // One raider of two pretends to be a freighter.
            let poses = raider && i == 1;
            contacts.push(Contact {
                id: 0,
                r,
                v: dir
                    * if raider && !poses {
                        rng.range(200.0, 900.0)
                    } else {
                        rng.range(1_500.0, 4_000.0)
                    },
                thrust: Vec3::ZERO,
                radar: false,
                known: None,
                kind: Kind::Unknown,
                raider,
                poses,
                missiles: 6,
                reload: rng.range(300.0, 900.0),
                burn: 0.0,
                dir,
                ping: rng.range(900.0, 1_800.0),
            });
        }
        // Numbers must not tell who is who.
        for i in (1..contacts.len()).rev() {
            #[allow(clippy::cast_possible_truncation)]
            let k = rng.below(i as u32 + 1) as usize;
            contacts.swap(i, k);
        }
        for (i, c) in (1..).zip(&mut contacts) {
            c.id = i;
        }
        Self {
            time: Seconds(0.0),
            outcome: Outcome::Running,
            goal,
            ship: Ship {
                r: Vec3::ZERO,
                v: unit(goal) * START_SPEED,
                thrust: Vec3::ZERO,
                hull: 1.0,
                fuel: FUEL,
                strain: 0.0,
                exhausted: false,
                decoys: DECOYS,
                missiles: MISSILES,
            },
            orders: Orders::default(),
            contacts,
            plot: None,
            missiles: Vec::new(),
            decoys: Vec::new(),
            happenings: Vec::new(),
            fooled_by: None,
            seed,
            next_id: 10,
            rounds: 0,
            rng,
        }
    }

    /// Whether the raiders take a decoy for the ship.
    #[must_use]
    pub fn fooled(&self) -> bool {
        self.fooled_by.is_some()
    }

    /// `steps` steps with these orders; stops early when the outcome changes.
    pub fn advance(&mut self, steps: u32) {
        self.happenings.clear();
        for _ in 0..steps {
            if self.outcome != Outcome::Running {
                return;
            }
            self.step();
        }
    }

    fn note(&mut self, h: Happening, at: Vec3) {
        self.happenings.push((h, at));
    }

    fn id(&mut self) -> u32 {
        self.next_id += 1;
        self.next_id - 1
    }

    fn step(&mut self) {
        self.time.0 += STEP.0;
        self.fly();
        self.fly_contacts();
        for d in &mut self.decoys {
            d.v = d.v + d.thrust * STEP.0;
            d.r = d.r + d.v * STEP.0;
            d.left -= STEP.0;
        }
        self.decoys.retain(|d| d.left > 0.0);
        self.look_out();
        self.enemy_looks();
        self.raiders_fire();
        self.fly_missiles();
        if self.outcome == Outcome::Running {
            if (self.goal - self.ship.r).norm() < COVER.0 {
                self.outcome = Outcome::Reached;
            } else if self.time.0 >= DEADLINE.0 {
                self.outcome = Outcome::TooLate;
            }
        }
    }

    // --- the ship ---------------------------------------------------------------------------

    /// Engine of a ship under `orders`, m/s².
    fn engine(&self, ship: &Ship, orders: &Orders, time: f64) -> Vec3 {
        let most = match orders.power {
            Power::Off => return Vec3::ZERO,
            Power::Full if !ship.exhausted => FULL,
            Power::Full | Power::Cruise => CRUISE,
        };
        if ship.fuel.0 <= 0.0 {
            return Vec3::ZERO;
        }
        let dir = match orders.course {
            Course::Heading(Radians(a)) => towards(a),
            Course::Goal => {
                let to = unit(self.goal - ship.r);
                let drift = ship.v - to * ship.v.dot(to);
                let against = at_most(drift * (-1.0 / 200.0), 0.95 * most);
                let rest = (most * most - against.dot(against)).max(0.0).sqrt();
                unit(against + to * rest)
            }
        };
        // Four minutes to each side: long enough to move the point of impact by hundreds of
        // kilometres.
        let swing = if !orders.weave {
            0.0
        } else if time % 480.0 < 240.0 {
            0.9
        } else {
            -0.9
        };
        turned(dir, swing) * most
    }

    /// The ship after a second under `orders`.
    fn flown(&self, ship: &Ship, orders: &Orders, time: f64) -> Ship {
        let mut s = *ship;
        s.thrust = self.engine(ship, orders, time);
        s.v = s.v + s.thrust * STEP.0;
        s.r = s.r + s.v * STEP.0;
        s.fuel.0 = (s.fuel.0 - s.thrust.norm() * STEP.0).max(0.0);
        let hard = s.thrust.norm() > 0.5 * FULL;
        s.strain =
            (s.strain + if hard { 1.0 / 1_200.0 } else { -1.0 / 1_500.0 } * STEP.0).clamp(0.0, 1.0);
        if s.strain >= 1.0 {
            s.exhausted = true;
        } else if s.strain < 0.4 {
            s.exhausted = false;
        }
        s
    }

    fn fly(&mut self) {
        let before = self.ship;
        self.ship = self.flown(&before, &self.orders, self.time.0);
        if self.ship.exhausted && !before.exhausted {
            self.note(Happening::Exhausted, self.ship.r);
        }
        if self.ship.fuel.0 <= 0.0 && before.fuel.0 > 0.0 {
            self.note(Happening::Dry, self.ship.r);
        }
    }

    /// Where these orders lead: a point every `every` seconds, starting now.
    #[must_use]
    pub fn forecast(&self, orders: &Orders, every: u32, points: u32) -> Vec<Vec3> {
        let mut ship = self.ship;
        let mut time = self.time.0;
        let mut out = vec![ship.r];
        for _ in 0..points {
            for _ in 0..every.max(1) {
                time += STEP.0;
                ship = self.flown(&ship, orders, time);
            }
            out.push(ship.r);
            if (self.goal - ship.r).norm() < COVER.0 {
                break;
            }
        }
        out
    }

    /// Drops a decoy that burns on along the ship's present way. False when none is left.
    pub fn drop_decoy(&mut self) -> bool {
        if self.ship.decoys == 0 || self.outcome != Outcome::Running {
            return false;
        }
        self.ship.decoys -= 1;
        let id = self.id();
        let dir = if self.ship.thrust.norm() > 0.0 {
            unit(self.ship.thrust)
        } else {
            unit(self.ship.v)
        };
        self.decoys.push(Decoy {
            id,
            r: self.ship.r,
            v: self.ship.v,
            thrust: dir * CRUISE,
            left: DECOY_LIFE.0,
        });
        true
    }

    /// Fires a missile at a contact known to be hostile. False when that is not possible.
    pub fn fire(&mut self, contact: u32) -> bool {
        let target = self
            .contacts
            .iter()
            .find(|c| c.id == contact && c.kind == Kind::Hostile && c.known.is_some());
        if target.is_none() || self.ship.missiles == 0 || self.outcome != Outcome::Running {
            return false;
        }
        self.ship.missiles -= 1;
        let (r, v) = (self.ship.r, self.ship.v);
        self.launch(Some(contact), r, v);
        true
    }

    fn launch(&mut self, at: Option<u32>, r: Vec3, v: Vec3) {
        let id = self.id();
        self.missiles.push(Missile {
            id,
            at,
            r,
            v,
            boost: MISSILE_BOOST,
            reserve: MISSILE_RESERVE,
            follows: Follows::Plot,
            thrust: Vec3::ZERO,
            meets: r,
            time_to_go: 0.0,
        });
    }

    // --- the others -------------------------------------------------------------------------

    fn fly_contacts(&mut self) {
        let plot = self.plot;
        let own: Vec<(Option<u32>, Vec3, f64)> = self
            .missiles
            .iter()
            .filter(|m| m.at.is_some())
            .map(|m| (m.at, m.r, m.time_to_go))
            .collect();
        for c in &mut self.contacts {
            let threat = own
                .iter()
                .find(|(at, _, t)| *at == Some(c.id) && *t < 240.0);
            c.thrust = Vec3::ZERO;
            if !c.raider || (c.poses && c.kind == Kind::Unknown) {
                c.thrust = c.dir;
            }
            if c.fights() {
                if let Some((_, from, _)) = threat {
                    // Out of the way, across the missile's course
                    let across = turned(unit(*from - c.r), PI / 2.0);
                    c.thrust = across * if across.dot(c.v) < 0.0 { -FULL } else { FULL };
                } else if c.burn > 0.0 {
                    c.burn -= STEP.0;
                    c.thrust = c.dir * FULL;
                }
                c.reload -= STEP.0;
                // Nothing on the plot for long: a sweep with the radar
                c.ping -= STEP.0;
                let blind = plot.is_none_or(|p| !p.seen);
                if c.ping < 0.0 && !blind {
                    c.ping = 500.0;
                }
                c.radar = c.ping < 0.0 && !c.poses;
                if c.ping < -60.0 {
                    c.ping = 900.0;
                }
            } else {
                c.radar = false;
            }
            c.v = c.v + c.thrust * STEP.0;
            c.r = c.r + c.v * STEP.0;
        }
    }

    /// What the player's sensors show.
    fn look_out(&mut self) {
        let mut notes = Vec::new();
        for c in &mut self.contacts {
            let d = (c.r - self.ship.r).norm();
            let echo = self.orders.radar && d < RADAR_RANGE.0;
            let seen = echo || c.burns() || c.radar || d < DARK_RANGE.0;
            match (&mut c.known, seen) {
                (None, true) => {
                    c.known = Some(Track::new(c.r, c.v, 0.07 * d, &mut self.rng));
                    notes.push((Happening::NewContact, c.r));
                }
                (Some(t), true) => t.look(c.r, c.v, d, echo),
                (Some(t), false) => {
                    t.guess();
                    if t.sigma > NO_IDEA {
                        c.known = None;
                    }
                }
                (None, false) => {}
            }
            // An echo shows the shape, and so does a long look from nearby.
            let sure = c.known.is_some_and(|t| {
                t.seen && t.since > 30.0 && (echo || (d < 1.2e7 && t.since > 400.0)) || c.radar
            });
            if c.kind == Kind::Unknown && sure {
                c.kind = if c.raider {
                    Kind::Hostile
                } else {
                    Kind::Harmless
                };
                notes.push((
                    if c.raider {
                        Happening::Raider
                    } else {
                        Happening::Harmless
                    },
                    c.r,
                ));
            }
        }
        self.happenings.extend(notes);
    }

    /// What the raiders know. They share one plot.
    fn enemy_looks(&mut self) {
        let raiders: Vec<Contact> = self
            .contacts
            .iter()
            .copied()
            .filter(Contact::fights)
            .collect();
        let near = |r: Vec3| {
            raiders
                .iter()
                .map(|c| (c.r - r).norm())
                .fold(f64::INFINITY, f64::min)
        };
        if raiders.is_empty() {
            self.plot = None;
            return;
        }
        let d = near(self.ship.r);
        let pinged = raiders
            .iter()
            .any(|c| c.radar && (c.r - self.ship.r).norm() < RADAR_RANGE.0);
        let bright = self.ship.thrust.norm() > 0.0 || self.orders.radar || pinged;
        let ship_seen = bright || d < DARK_RANGE.0;

        // Which light is the ship? They keep to the one they follow while it burns.
        if let Some(id) = self.fooled_by {
            if pinged || !self.decoys.iter().any(|x| x.id == id) {
                self.fooled_by = None;
            }
        } else if let Some(plot) = self.plot {
            let near_plot = |r: Vec3| (r - plot.r).norm() < 2.0e6 + 2.0 * plot.sigma;
            let decoy = self.decoys.iter().find(|x| near_plot(x.r)).copied();
            if let Some(x) = decoy {
                // With the ship dark the decoy is the only light. With both burning they
                // look again once a minute.
                let look = self.time.0 % 60.0 < STEP.0;
                if !ship_seen || (look && !pinged && self.rng.next_f64() < 0.25) {
                    self.fooled_by = Some(x.id);
                    self.note(Happening::Fooled, x.r);
                }
            }
        }
        let decoy = self
            .fooled_by
            .and_then(|id| self.decoys.iter().find(|x| x.id == id))
            .copied();
        let (r, v, seen) = match decoy {
            Some(x) => (x.r, x.v, true),
            None => (self.ship.r, self.ship.v, ship_seen),
        };
        let was = self.plot.is_some_and(|p| p.seen) && self.fooled_by.is_none();
        match (&mut self.plot, seen) {
            (None, true) => {
                self.plot = Some(Track::new(r, v, 0.07 * near(r), &mut self.rng));
            }
            (Some(p), true) => p.look(r, v, near(r), pinged),
            (Some(p), false) => {
                p.guess();
                if p.sigma > NO_IDEA {
                    self.plot = None;
                }
            }
            (None, false) => {}
        }
        let is = self.plot.is_some_and(|p| p.seen) && self.fooled_by.is_none();
        if is && !was {
            let what = if pinged {
                Happening::Pinged
            } else {
                Happening::Seen
            };
            self.note(what, self.ship.r);
        } else if was && !is && self.fooled_by.is_none() {
            self.note(Happening::Hidden, self.ship.r);
        }
    }

    fn raiders_fire(&mut self) {
        let Some(plot) = self.plot else { return };
        // A short look by radar is enough, and what was seen a minute ago is still good.
        let fresh = if plot.seen {
            plot.since > 40.0
        } else {
            plot.since < 90.0
        };
        if !fresh || plot.sigma > SURE {
            return;
        }
        for i in 0..self.contacts.len() {
            let c = self.contacts[i];
            if !c.fights() || c.missiles == 0 || c.reload > 0.0 {
                continue;
            }
            let to = plot.r - c.r;
            let d = to.norm();
            let closing = (c.v - plot.v).dot(unit(to));
            let time = time_to_cover(d, closing, MISSILE_BOOST, MISSILE_ACCELERATION);
            if time.is_none_or(|t| t > 1_500.0) {
                continue;
            }
            let n = (2 + self.rng.below(2)).min(c.missiles);
            for k in 0..n {
                // A little apart, so that they do not all fail for the same reason
                let aside = turned(unit(to), PI / 2.0) * (f64::from(k) * 60.0 - 60.0);
                self.launch(None, c.r, c.v + aside);
            }
            let side = if self.rng.next_f64() < 0.5 { -1.0 } else { 1.0 };
            let away = turned(unit(to), side * 1.3);
            let me = &mut self.contacts[i];
            me.missiles -= n;
            me.reload = RELOAD;
            me.burn = 240.0;
            me.dir = away;
            me.poses = false;
            if me.kind != Kind::Hostile {
                me.kind = Kind::Hostile;
            }
            self.note(Happening::Launch, c.r);
        }
    }

    // --- missiles ---------------------------------------------------------------------------

    /// How far a seeker sees something with this engine.
    fn seeker(thrust: Vec3) -> f64 {
        let a = thrust.norm();
        if a > 0.5 * FULL {
            SEEKER_FULL
        } else if a > 0.0 {
            SEEKER_WARM.0
        } else {
            SEEKER_DARK.0
        }
    }

    fn fly_missiles(&mut self) {
        let mut notes = Vec::new();
        let mut through = 0;
        let mut all = std::mem::take(&mut self.missiles);
        for m in &mut all {
            let target = if m.at.is_none() {
                self.enemy_target(m, &mut notes)
            } else {
                self.own_target(m)
            };
            m.thrust = Vec3::ZERO;
            if let Some((r, v)) = target {
                Self::guide(m, r, v);
            } else {
                m.time_to_go -= STEP.0;
            }
            m.v = m.v + m.thrust * STEP.0;
            m.r = m.r + m.v * STEP.0;
        }
        // Those that will meet their target join the fight close by, the others are gone.
        let meets = |m: &Missile| {
            let miss = (m.meets - m.r - m.v * m.time_to_go).norm();
            miss < 0.35 * MISSILE_ACCELERATION * m.time_to_go * m.time_to_go
                && miss * 2.0 < m.reserve * m.time_to_go.max(1.0)
        };
        let near = all.iter().any(|m| {
            m.at.is_none() && m.follows == Follows::Ship && m.time_to_go < 25.0 && meets(m)
        });
        let mut keep = Vec::new();
        for m in all {
            if near && m.follows == Follows::Ship && m.time_to_go < CLOSE_BY && meets(&m) {
                through += 1;
            } else if m.time_to_go > 0.0 {
                keep.push(m);
            } else if let Some(id) = m.at {
                self.own_arrives(&m, id, &mut notes);
            } else {
                notes.push((Happening::Missed, m.r));
            }
        }
        self.missiles = keep;
        if through > 0 {
            notes.push((Happening::Through, self.ship.r));
            self.outcome = Outcome::Close(through);
        }
        self.happenings.extend(notes);
    }

    /// Where an enemy missile goes: what its seeker finds, or its owner's plot.
    fn enemy_target(
        &self,
        m: &mut Missile,
        notes: &mut Vec<(Happening, Vec3)>,
    ) -> Option<(Vec3, Vec3)> {
        let ship = Self::seeker(self.ship.thrust) / (self.ship.r - m.r).norm();
        let decoy = self
            .decoys
            .iter()
            .map(|d| (SEEKER_WARM.0 * 1.15 / (d.r - m.r).norm(), d))
            .max_by(|a, b| a.0.total_cmp(&b.0));
        match decoy {
            Some((s, d)) if s > 1.0 && s > ship => {
                m.follows = Follows::Decoy(d.id);
                return Some((d.r, d.v));
            }
            _ => {}
        }
        if ship > 1.0 {
            if m.follows != Follows::Ship {
                m.follows = Follows::Ship;
                notes.push((Happening::Locked, m.r));
            }
            return Some((self.ship.r, self.ship.v));
        }
        m.follows = Follows::Plot;
        self.plot.map(|p| (p.r, p.v))
    }

    fn own_target(&self, m: &mut Missile) -> Option<(Vec3, Vec3)> {
        let c = self.contacts.iter().find(|c| Some(c.id) == m.at)?;
        if (c.r - m.r).norm() < Self::seeker(c.thrust) {
            m.follows = Follows::Ship;
            return Some((c.r, c.v));
        }
        m.follows = Follows::Plot;
        c.known.map(|t| (t.r, t.v))
    }

    fn own_arrives(&mut self, m: &Missile, id: u32, notes: &mut Vec<(Happening, Vec3)>) {
        let chance = self.rng.next_f64();
        let Some(c) = self.contacts.iter_mut().find(|c| c.id == id) else {
            return;
        };
        if m.follows == Follows::Ship && (c.r - m.r).norm() < 1.0e5 && chance < HIT_CHANCE {
            if c.fights() {
                c.kind = Kind::Beaten;
                notes.push((Happening::Hit, c.r));
            }
        } else {
            notes.push((Happening::OwnMissed, m.r));
        }
    }

    /// Guidance for one second: push away the miss that would come of flying straight on, and
    /// spend the rest of the boost on speed.
    fn guide(m: &mut Missile, r: Vec3, v: Vec3) {
        let to = r - m.r;
        let d = to.norm();
        let dir = unit(to);
        let closing = (m.v - v).dot(dir);
        let Some(t) = time_to_cover(d, closing, m.boost, MISSILE_ACCELERATION) else {
            m.time_to_go = -1.0;
            return;
        };
        m.time_to_go = t;
        m.meets = r + v * t;
        let miss = to + (v - m.v) * t;
        let aside = miss - dir * miss.dot(dir);
        let t = t.max(2.0);
        let wanted = at_most(aside * (3.0 / (t * t)), 0.95 * MISSILE_ACCELERATION);
        if m.boost > 0.0 {
            let a = wanted.dot(wanted);
            let ahead = (MISSILE_ACCELERATION * MISSILE_ACCELERATION - a).sqrt();
            m.thrust = wanted + dir * ahead;
            m.boost = (m.boost - MISSILE_ACCELERATION * STEP.0).max(0.0);
        } else if aside.norm() > 3_000.0 && m.reserve > 0.0 {
            m.thrust = at_most(wanted, m.reserve);
            m.reserve -= m.thrust.norm() * STEP.0;
        }
    }

    // --- close by ---------------------------------------------------------------------------

    /// The fight close by for the missiles that have come through; nothing unless
    /// [`Outcome::Close`].
    #[must_use]
    pub fn close_fight(&self) -> Option<combat::State> {
        let Outcome::Close(n) = self.outcome else {
            return None;
        };
        Some(combat::State::intercept(
            self.seed.wrapping_add(self.rounds.wrapping_mul(7919)),
            n,
            self.ship.hull,
        ))
    }

    /// Goes on after the fight close by with what is left of the hull.
    pub fn resolve(&mut self, hull: f64) {
        if !matches!(self.outcome, Outcome::Close(_)) {
            return;
        }
        self.rounds += 1;
        self.ship.hull = hull.clamp(0.0, self.ship.hull);
        self.outcome = if self.ship.hull > 0.0 {
            Outcome::Running
        } else {
            Outcome::Lost
        };
    }

    /// Lets the ship's computer fly the fight close by.
    pub fn resolve_by_computer(&mut self) {
        let Some(mut fight) = self.close_fight() else {
            return;
        };
        while fight.crafts[0].alive() {
            let c = crate::bots::instinct(&fight, 0);
            fight.step(&[c]);
        }
        self.resolve(fight.crafts[0].ship.hull);
    }
}

/// What the ship's computer would do: orders, whether to drop a decoy, whom to fire at.
///
/// It runs for the guard ship. When missiles come near, it leaves a decoy and goes dark until
/// they have passed. Without decoys it breaks away across their course. When time gets short it
/// runs.
#[must_use]
pub fn advise(s: &State) -> (Orders, bool, Option<u32>) {
    let mut orders = Orders {
        course: Course::Goal,
        power: Power::Cruise,
        weave: false,
        radar: false,
    };
    let nearest = s
        .missiles
        .iter()
        .filter(|m| m.at.is_none())
        .min_by(|a, b| a.time_to_go.total_cmp(&b.time_to_go));
    let mut decoy = false;
    // How far the ship gets in the time left, coasting and at cruise
    let left = (DEADLINE.0 - s.time.0 - 300.0).max(0.0);
    let far = (s.goal - s.ship.r).norm() - COVER.0;
    let coasting = s.ship.v.dot(unit(s.goal - s.ship.r)).max(0.0) * left;
    let late = coasting + 0.5 * CRUISE * left * left < 1.6 * far && coasting < far;
    if late {
        orders.power = Power::Full;
    }
    if let Some(m) = nearest.filter(|m| m.time_to_go < 600.0 && !late) {
        let lit = s.plot.is_some_and(|p| p.seen) && s.fooled_by.is_none();
        let burning = !s.decoys.is_empty();
        if m.follows == Follows::Ship || (s.ship.decoys == 0 && !burning) {
            // Nothing left to hide behind: across its course, as hard as possible
            let across = turned(unit(s.ship.r - m.r), PI / 2.0);
            let to = unit(s.goal - s.ship.r);
            let across = if across.dot(to) < 0.0 {
                -across
            } else {
                across
            };
            orders.course = Course::Heading(Radians(libm::atan2(across.y, across.x)));
            orders.power = Power::Full;
        } else if m.time_to_go < 480.0 {
            decoy = lit && !burning;
            orders.power = Power::Off;
        }
    }
    let busy = |id| s.missiles.iter().filter(|m| m.at == Some(id)).count() >= 2;
    let fire = s
        .contacts
        .iter()
        .find(|c| {
            c.kind == Kind::Hostile
                && c.known.is_some_and(|t| t.seen && t.sigma < 8.0e5)
                && !busy(c.id)
        })
        .map(|c| c.id);
    (orders, decoy, fire)
}
