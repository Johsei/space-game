//! Fighting close up: any number of ships, their guided missiles and decoys, and drones that
//! nobody flies (AP-15, E-030; several ships since AP-25, E-042).
//!
//! **Who is who.** Ships, missiles, drones and decoys share one series of numbers. Ships belong
//! to a team; everything a ship sends carries its number and team. Team 0 are the attackers
//! without a ship. Who is of another team is an enemy.
//!
//! **Frame.** Any frame that does not turn: every rule looks only at differences between things
//! at the same moment, so it does not matter how fast all of them move together. Where a thing
//! was at the start of the step is kept in `was`; guidance looks there, contact along the way
//! since. Gravity comes from outside, see [`Field`].
//!
//! **Mirror.** A phone that plays along knows the last state its server has sent and lets it run
//! on until now. In a [`State::mirror`] everything flies on, but nothing is decided: no hits, no
//! new attacks, no dice.
//!
//! **What it is for.** Five g is far above what the crew bears on voyages ([`crate::game`]);
//! here it lasts seconds, lying down in acceleration couches.
//!
//! **Body axes** as in [`crate::pilot`]: x nose, y up, z right.
//!
//! **Everything is Newtonian**: no drag, no top speed. What makes the ship handle like an
//! aircraft is the flight assist: it keeps burning until the ship moves where the nose points.
//! Drifting switches it off. The other way to fly, with a lever, is in [`crate::helm`]. All numbers are provisional starting values, chosen for the feel.
//!
//! The same seed and the same controls give the same fight everywhere.

use crate::class::{Ball, Class};
use crate::constants::PI;
use crate::helm::{self, Around, Rules};
use crate::pilot::{Attitude, STEP};
use crate::rng::Rng;
use crate::units::{Kilograms, MetersPerSecond, Seconds};
use crate::vec3::Vec3;

/// How long the ship has to hold out.
pub const DURATION: Seconds = Seconds(120.0);
/// Main engine in a fight, m/s² (2.5 g).
pub const MAIN: f64 = 25.0;
/// Main engine at full thrust, m/s² (5.1 g); wears the crew down.
pub const BOOST: f64 = 50.0;
/// Side engines along each axis, m/s².
pub const SIDE: f64 = 25.0;
/// Side engines while the crew has to recover, m/s².
pub const SIDE_WEAK: f64 = 14.0;
/// Turning rate at full stick, rad/s.
pub const TURN_RATE: f64 = 1.1;
/// Turning acceleration, rad/s².
pub const TURN_ACCELERATION: f64 = 3.2;
/// Speeds the flight assist aims at: usual, at full thrust, and braking, m/s.
pub const CRUISE: f64 = 130.0;
/// See [`CRUISE`].
pub const SPRINT: f64 = 330.0;
/// See [`CRUISE`].
pub const CREEP: f64 = 25.0;
/// Guided missiles on board after a visit to a station.
pub const TUBES: u32 = 6;
/// Decoys on board.
pub const DECOYS: u32 = 5;
/// Reach of the point defence, m.
pub const DEFENCE_RANGE: f64 = 1_200.0;
/// Half the angle astern that the point defence cannot cover: the plume is in the way.
pub const BLIND_ANGLE: f64 = 35.0 * PI / 180.0;
/// Muzzle velocity of the bow gun, m/s.
pub const GUN_SPEED: f64 = 1_400.0;
/// Reach of the bow gun, m.
pub const GUN_RANGE: f64 = 2_300.0;
/// The gun can be swung this far off the nose.
pub const GUN_SWING: f64 = 3.0 * PI / 180.0;
/// Guidance of the missiles: sideways acceleration, m/s².
pub const MISSILE_PULL: f64 = 46.0;

const MISSILE_BURN: f64 = 45.0;
const MISSILE_FUEL: f64 = 8.0;
const MISSILE_LIFE: f64 = 30.0;
const MISSILE_LAG: f64 = 0.4;
const MISSILE_FUSE: f64 = 13.0;
const MISSILE_DAMAGE: f64 = 0.34;
const SHOT_BURN: f64 = 120.0;
const SHOT_PULL: f64 = 100.0;
const SHOT_FUEL: f64 = 6.0;
const SHOT_LIFE: f64 = 25.0;
const SHOT_FUSE: f64 = 22.0;
/// How far from the way ahead a target may be for a launch: half the angle of the cone, rad.
pub const LAUNCH_ANGLE: f64 = 1.2;
const DRONE_PULL: f64 = 34.0;
const DRONE_REACH: f64 = 40_000.0;
const DRONE_ARMOUR: f64 = 6.0;
const DRONE_ROUND_SPEED: f64 = 850.0;
const DRONE_DAMAGE: f64 = 0.016;
const DRONE_RADIUS: f64 = 13.0;
/// Guided missiles a new ship of a class stands; the next one is the end.
#[must_use]
pub fn stands(class: Class) -> u32 {
    let mut hull = 1.0 - MISSILE_DAMAGE * class.harm();
    let mut n = 0;
    while hull > 0.0 {
        n += 1;
        hull -= MISSILE_DAMAGE * class.harm();
    }
    n
}

/// The fuses are made for a hull this thick, m; at a thicker one they go off farther out.
const HULL_RADIUS: f64 = 9.0;

/// Seconds between two missiles of [`State::intercept`].
const INTERCEPT_GAP: f64 = 0.8;

/// Missiles with the reach of [`crate::tactics`] are bigger: more agile and harder to stop.
const INTERCEPT_HEAVY: f64 = 2.0;

/// Reach of the launchers against ships, m.
pub const LAUNCH_RANGE: f64 = 12_000.0;
/// Within this distance the point defence also fires at drones and ships, m.
pub const CLOSE_RANGE: f64 = 800.0;
/// Missiles between ships come one or two at a time, not in waves: they last longer.
const SHIP_MISSILE_AGILE: f64 = 2.0;
const SHIP_MISSILE_TOUGH: f64 = 1.7;
/// How much longer than a missile a ship lasts in the fire of a point defence.
const SHIP_ARMOUR: f64 = 40.0;
/// Two ships may touch this fast without harm, m/s; above, every metre per second costs
/// [`RAM_DAMAGE`] of both hulls.
const RAM_FREE: f64 = 3.0;
const RAM_DAMAGE: f64 = 0.012;

/// Gravity at a place, m/s².
pub type Field = fn(Vec3) -> Vec3;

/// No gravity: a frame that falls along. Over two minutes and a few kilometres the differences
/// stay below 0.5 m/s², a hundredth of what the engines do.
#[must_use]
pub fn weightless(_: Vec3) -> Vec3 {
    Vec3::ZERO
}

/// The attack: seconds after the start, missiles, drones.
const WAVES: [(f64, u32, u32); 7] = [
    (3.0, 2, 0),
    (16.0, 0, 2),
    (38.0, 3, 0),
    (52.0, 0, 2),
    (70.0, 3, 1),
    (90.0, 0, 2),
    (100.0, 5, 0),
];

/// Input for one step, sticks from -1 to 1.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Controls {
    /// Turn the nose to the right.
    pub yaw: f64,
    /// Turn the nose up.
    pub pitch: f64,
    /// Roll to the right; counts with [`Rules::manual_roll`].
    pub roll: f64,
    /// Side engines to the right.
    pub right: f64,
    /// Side engines up.
    pub up: f64,
    /// Small thrusters ahead; counts with [`helm::Steering::Direct`].
    pub forward: f64,
    /// Lever of the main engine, 0 to 1; counts with [`helm::Steering::Direct`].
    pub throttle: f64,
    /// Stop turning and moving; counts with [`helm::Steering::Direct`].
    pub halt: bool,
    /// Come to rest with the main engine: the ship turns against its motion by itself, see
    /// [`helm::stop`]. Sticks and lever win over it.
    pub stop: bool,
    /// Full thrust.
    pub boost: bool,
    /// Slow down.
    pub brake: bool,
    /// Assist off: the ship keeps its course while the nose turns freely.
    pub drift: bool,
    /// Drop a decoy; counts when pressed anew.
    pub decoy: bool,
    /// Fire the bow gun even without a target.
    pub fire: bool,
}

/// The hull of a ship and everything in it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ship {
    /// What kind it is.
    pub class: Class,
    /// Position, m.
    pub r: Vec3,
    /// Velocity, m/s.
    pub v: Vec3,
    /// Attitude.
    pub attitude: Attitude,
    /// Turning rate about the body axes, rad/s.
    pub rate: Vec3,
    /// What is left of the hull, 1 to 0.
    pub hull: f64,
    /// Heat of the point defence, 0 to 1.
    pub heat: f64,
    /// The point defence is cooling down.
    pub overheated: bool,
    /// What the crew has had to bear, 0 to 1.
    pub strain: f64,
    /// The crew needs a break: no full thrust.
    pub exhausted: bool,
    /// Decoys left.
    pub decoys: u32,
    /// Share of the main engine in `thrust`, m/s².
    pub engine: f64,
    /// Thrust in body axes, m/s².
    pub thrust: Vec3,
    /// Velocity change spent, m/s.
    pub spent: MetersPerSecond,
    /// Fuel left, reaction mass for both engines; bigger classes count as a Kestrel here, see
    /// [`Class::heft`].
    pub fuel: Kilograms,
}

/// What a missile follows.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Lock {
    /// A ship.
    Ship(u32),
    /// A drone.
    Drone(u32),
    /// A decoy.
    Decoy(u32),
    /// Nothing any more.
    Lost,
}

/// Two makes of guided missiles.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    /// Against ships: heavy, can be dodged, led astray and shot down.
    Seeker,
    /// Against drones: small and agile.
    Hunter,
}

/// What a make can do.
struct Make {
    burn: f64,
    pull: f64,
    fuel: f64,
    life: f64,
    fuse: f64,
}

impl Kind {
    const fn make(self) -> Make {
        match self {
            Self::Seeker => Make {
                burn: MISSILE_BURN,
                pull: MISSILE_PULL,
                fuel: MISSILE_FUEL,
                life: MISSILE_LIFE,
                fuse: MISSILE_FUSE,
            },
            Self::Hunter => Make {
                burn: SHOT_BURN,
                pull: SHOT_PULL,
                fuel: SHOT_FUEL,
                life: SHOT_LIFE,
                fuse: SHOT_FUSE,
            },
        }
    }
}

/// A guided missile.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Missile {
    /// Number, unique in the fight.
    pub id: u32,
    /// The ship that sent it, 0 for none.
    pub by: u32,
    /// Its team.
    pub team: u32,
    /// Its make.
    pub kind: Kind,
    /// Position, m.
    pub r: Vec3,
    /// Velocity, m/s.
    pub v: Vec3,
    /// Age, s.
    pub age: f64,
    /// Until it is shot down, 1 to 0.
    pub armour: f64,
    /// How much more agile than usual it is.
    pub agile: f64,
    /// How much longer than usual it lasts in the fire of a point defence.
    pub tough: f64,
    /// The ship or drone it was sent after.
    pub after: u32,
    /// What it follows.
    pub lock: Lock,
    /// Sideways acceleration now, m/s².
    pub pull: Vec3,
}

impl Missile {
    /// Whether its engine burns.
    #[must_use]
    pub fn burning(&self) -> bool {
        self.age < self.kind.make().fuel && self.lock != Lock::Lost
    }
}

/// An unmanned attacker with a gun.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Drone {
    /// Number, unique in the fight.
    pub id: u32,
    /// The ship it attacks.
    pub after: u32,
    /// Position, m.
    pub r: Vec3,
    /// Velocity, m/s.
    pub v: Vec3,
    /// Direction of the nose.
    pub nose: Vec3,
    /// Hits left, 1 to 0.
    pub armour: f64,
    /// Seconds left of turning away after a pass.
    pub away: f64,
    /// Where it turns away to.
    pub aside: Vec3,
    /// Counts down through burst and pause, s.
    pub gun: f64,
    /// Place and velocity at the start of the step.
    pub was: (Vec3, Vec3),
}

/// A round in flight.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Round {
    /// The ship that fired it, 0 for a drone.
    pub by: u32,
    /// Its team.
    pub team: u32,
    /// Position, m.
    pub r: Vec3,
    /// Velocity, m/s.
    pub v: Vec3,
    /// Seconds until it is out of the fight.
    pub left: f64,
}

/// A burning decoy.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Decoy {
    /// Number, unique in the fight.
    pub id: u32,
    /// The ship that dropped it.
    pub by: u32,
    /// Position, m.
    pub r: Vec3,
    /// Velocity, m/s.
    pub v: Vec3,
    /// Seconds left.
    pub left: f64,
    /// Place and velocity at the start of the step.
    pub was: (Vec3, Vec3),
}

/// Something worth showing that happened in a step.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Happening {
    /// A wave of missiles is on its way.
    MissilesLaunched,
    /// Drones are coming.
    DronesComing,
    /// A missile hit the ship.
    MissileHit,
    /// A round hit the ship.
    RoundHit,
    /// A missile was shot down.
    MissileDown,
    /// A drone was destroyed.
    DroneDown,
    /// A missile followed a decoy.
    Decoyed,
    /// A missile flew past.
    Dodged,
    /// A round struck a drone.
    Struck,
    /// A ship was lost.
    ShipDown,
    /// Two ships ran into each other.
    Rammed,
}

/// Something that happened, where, and to whom.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Event {
    /// What.
    pub what: Happening,
    /// Where.
    pub at: Vec3,
    /// The ship it happened to, 0 for none.
    pub to: u32,
    /// The ship that did it, 0 for none.
    pub by: u32,
}

/// How it stands.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Outcome {
    /// Still going on.
    Fighting,
    /// Held out.
    Survived,
    /// The ship is lost.
    Lost,
}

/// Counts for the report.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Tally {
    /// Missiles shot down.
    pub missiles_down: u32,
    /// Missiles flown past or led astray.
    pub missiles_dodged: u32,
    /// Missiles that hit.
    pub missiles_hit: u32,
    /// Drones destroyed.
    pub drones_down: u32,
    /// Ships of other teams destroyed.
    pub ships_down: u32,
}

/// A ship in the fight with all that belongs to it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Craft {
    /// Number, unique in the fight.
    pub id: u32,
    /// Who fights together.
    pub team: u32,
    /// The ship itself.
    pub ship: Ship,
    /// How it stands for this ship.
    pub outcome: Outcome,
    /// How the ship is flown.
    pub rules: Rules,
    /// What the ship flies through and is measured against.
    pub around: Around,
    /// The point defence may fire.
    pub defence: bool,
    /// Number of what the point defence fires at.
    pub defending: Option<u32>,
    /// There is a bow gun.
    pub bow_gun: bool,
    /// Guided missiles left.
    pub tubes: u32,
    /// Counts so far.
    pub tally: Tally,
    /// Under the protection of a station: does not attack and is not attacked.
    pub shelter: bool,
    /// The ship that last harmed it.
    pub struck_by: u32,
    /// Place and velocity at the start of the step.
    pub was: (Vec3, Vec3),
    /// Seconds until the bow gun is loaded.
    pub gun: f64,
    /// The key for a decoy is still down.
    pub decoy_held: bool,
    /// Seconds spent loading the next missile and the next decoy.
    pub loading: (f64, f64),
}

impl Craft {
    /// Whether it still takes part.
    #[must_use]
    pub fn alive(&self) -> bool {
        self.outcome == Outcome::Fighting
    }

    /// As good as new, standing still in the origin. Number, team, class and tally stay.
    pub(crate) fn renew(&mut self) {
        let mut fresh = State::empty(0);
        fresh.enter(self.team);
        fresh.crafts[0].ship.class = self.ship.class;
        *self = Self {
            id: self.id,
            tally: self.tally,
            tubes: TUBES,
            ..fresh.crafts[0]
        };
    }

    /// A station fills up everything and mends the hull.
    pub(crate) fn supply(&mut self) {
        let ship = &mut self.ship;
        ship.fuel = helm::TANK;
        ship.hull = 1.0;
        ship.heat = 0.0;
        ship.overheated = false;
        ship.strain = 0.0;
        ship.exhausted = false;
        ship.decoys = DECOYS;
        self.tubes = TUBES;
    }

    /// Takes over what another ship has left.
    pub(crate) fn keep(&mut self, o: &Self) {
        let (ship, old) = (&mut self.ship, &o.ship);
        (ship.fuel, ship.hull, ship.decoys) = (old.fuel, old.hull, old.decoys);
        self.tubes = o.tubes;
    }

    /// The hull as a target: places before and after the step, and the radius of each part.
    fn hull(&self) -> impl Iterator<Item = (Vec3, Vec3, f64)> {
        let put = |&(at, radius): &Ball| {
            let at = self.ship.attitude.apply(at);
            (self.was.0 + at, self.ship.r + at, radius)
        };
        self.ship.class.target().iter().map(put)
    }
}

/// An attack to come.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Wave {
    pub(crate) at: f64,
    pub(crate) missiles: u32,
    pub(crate) drones: u32,
    pub(crate) after: u32,
}

/// Complete state of the fight.
#[derive(Clone, Debug, PartialEq)]
pub struct State {
    /// Steps of [`STEP`] since the start.
    pub steps: u32,
    /// The ships.
    pub crafts: Vec<Craft>,
    /// Missiles under way.
    pub missiles: Vec<Missile>,
    /// Drones.
    pub drones: Vec<Drone>,
    /// Rounds in flight.
    pub rounds: Vec<Round>,
    /// Decoys still burning.
    pub decoys: Vec<Decoy>,
    /// What happened in the last step.
    pub happenings: Vec<Event>,
    /// How long to hold out.
    pub duration: Seconds,
    /// Everything flies on, nothing is decided.
    pub mirror: bool,
    /// How long the magazine takes to load the next guided missile, and the next decoy.
    /// Infinite: only a station fills up.
    pub reload: Seconds,
    pub(crate) waves: Vec<Wave>,
    /// How much more agile and sturdy than usual the missiles of the waves are.
    heavy: f64,
    pub(crate) next_id: u32,
    rng: Rng,
}

/// Where to aim so that a round of speed `speed` meets something at `r` moving with `v` (both
/// relative), and after what time.
#[must_use]
pub fn lead(r: Vec3, v: Vec3, speed: f64) -> Option<(Vec3, f64)> {
    // |r + v t| = speed t
    let a = v.dot(v) - speed * speed;
    let b = r.dot(v);
    let c = r.dot(r);
    let root = b * b - a * c;
    if root < 0.0 || a.abs() < 1e-9 {
        return None;
    }
    let t = (-b - root.sqrt()) / a;
    (t > 0.0).then(|| (r + v * t, t))
}

/// Whether the way from `a` to `b` comes within `radius` of the origin.
fn sweeps(a: Vec3, b: Vec3, radius: f64) -> bool {
    let d = b - a;
    let l = d.dot(d);
    let t = if l > 0.0 {
        (-a.dot(d) / l).clamp(0.0, 1.0)
    } else {
        0.0
    };
    (a + d * t).norm() < radius
}

fn unit(v: Vec3) -> Vec3 {
    let n = v.norm();
    if n > 1e-9 {
        v / n
    } else {
        Vec3::new(1.0, 0.0, 0.0)
    }
}

/// `v`, shortened to at most `most`.
fn at_most(v: Vec3, most: f64) -> Vec3 {
    let n = v.norm();
    if n > most { v * (most / n) } else { v }
}

/// The way from the plane of the ecliptic to its north in the frame of the fight (x along the
/// orbit, y away from the Earth, so the orbit's own north is −z). The fight takes place where
/// Highwatch's orbit crosses the equator going north: the angle between the two planes is
/// inclination minus obliquity.
#[must_use]
pub fn ecliptic_north() -> Vec3 {
    let tilt = crate::region::HIGHWATCH_INCLINATION.0 - crate::constants::OBLIQUITY_J2000;
    Vec3::new(libm::sin(tilt), 0.0, -libm::cos(tilt))
}

/// Up and right as the player sees them for this attitude under a sky in this direction: level where that has a meaning, and
/// never the other way round, so that a loop goes on over the top.
#[must_use]
pub fn level(attitude: Attitude, sky: Vec3) -> (Vec3, Vec3) {
    let nose = attitude.nose();
    let own_up = attitude.apply(Vec3::new(0.0, 1.0, 0.0));
    let up = sky - nose * nose.dot(sky);
    if up.norm() < 0.35 {
        return (own_up, nose.cross(own_up));
    }
    let up = unit(up) * if up.dot(own_up) < 0.0 { -1.0 } else { 1.0 };
    (up, nose.cross(up))
}

/// Moves something under an acceleration that stays the same during the step.
fn drift(r: &mut Vec3, v: &mut Vec3, a: Vec3) {
    let before = *v;
    *v = *v + a * STEP.0;
    *r = *r + (before + *v) * (STEP.0 / 2.0);
}

impl State {
    /// A fight without anybody in it.
    #[must_use]
    pub fn empty(seed: u32) -> Self {
        Self {
            steps: 0,
            crafts: Vec::new(),
            missiles: Vec::new(),
            drones: Vec::new(),
            rounds: Vec::new(),
            decoys: Vec::new(),
            happenings: Vec::new(),
            duration: Seconds(f64::INFINITY),
            mirror: false,
            reload: Seconds(f64::INFINITY),
            waves: Vec::new(),
            heavy: 1.0,
            next_id: 1,
            rng: Rng::new(u64::from(seed), &[0xF164]),
        }
    }

    /// One ship against waves of missiles and drones. `seed` decides from where they come.
    #[must_use]
    pub fn new(seed: u32) -> Self {
        let mut s = Self::empty(seed);
        s.duration = DURATION;
        let id = s.enter(1);
        let craft = &mut s.crafts[0];
        craft.ship.v = Vec3::new(CRUISE, 0.0, 0.0);
        craft.bow_gun = true;
        s.attack(id, &WAVES);
        s
    }

    /// The last minute of a fight over long distances ([`crate::tactics`]): `missiles` have come
    /// through and the ship starts with what is left of its `hull`.
    #[must_use]
    pub fn intercept(seed: u32, missiles: u32, hull: f64) -> Self {
        let mut s = Self::new(seed);
        s.crafts[0].ship.hull = hull.clamp(0.0, 1.0);
        // Each from its own side and a little after the one before: one turn does not shake off
        // all of them.
        s.waves = (0..missiles)
            .map(|i| Wave {
                at: 2.0 + INTERCEPT_GAP * f64::from(i),
                missiles: 1,
                drones: 0,
                after: 1,
            })
            .collect();
        s.heavy = INTERCEPT_HEAVY;
        s.duration = Seconds(28.0 + INTERCEPT_GAP * f64::from(missiles));
        s
    }

    /// As [`State::new`], but standing still: for flying with the lever.
    #[must_use]
    pub fn at_rest(seed: u32) -> Self {
        let mut s = Self::new(seed);
        s.crafts[0].ship.v = Vec3::ZERO;
        s
    }

    /// Adds a ship of a team, standing still in the origin, without guided missiles; answers its
    /// number.
    pub fn enter(&mut self, team: u32) -> u32 {
        let id = self.id();
        self.crafts.push(Craft {
            id,
            team,
            ship: Ship {
                class: Class::Kestrel,
                r: Vec3::ZERO,
                v: Vec3::ZERO,
                attitude: Attitude::facing(Vec3::new(1.0, 0.0, 0.0)),
                rate: Vec3::ZERO,
                hull: 1.0,
                heat: 0.0,
                overheated: false,
                strain: 0.0,
                exhausted: false,
                decoys: DECOYS,
                thrust: Vec3::ZERO,
                engine: 0.0,
                spent: MetersPerSecond::ZERO,
                fuel: helm::TANK,
            },
            outcome: Outcome::Fighting,
            rules: Rules::default(),
            around: Around::default(),
            defence: true,
            defending: None,
            bow_gun: false,
            tubes: 0,
            tally: Tally::default(),
            shelter: false,
            struck_by: 0,
            was: (Vec3::ZERO, Vec3::ZERO),
            gun: 0.0,
            decoy_held: false,
            loading: (0.0, 0.0),
        });
        id
    }

    /// Takes a ship out of the fight.
    pub fn leave(&mut self, id: u32) {
        self.crafts.retain(|c| c.id != id);
        self.waves.retain(|w| w.after != id);
    }

    /// Place of a ship in [`State::crafts`].
    #[must_use]
    pub fn index(&self, id: u32) -> Option<usize> {
        self.crafts.iter().position(|c| c.id == id)
    }

    /// Time since the start.
    #[must_use]
    pub fn time(&self) -> Seconds {
        Seconds(f64::from(self.steps) * STEP.0)
    }

    /// One step of [`STEP`] without gravity, for a fight on its own. One input for every ship.
    pub fn step(&mut self, inputs: &[Controls]) {
        self.happenings.clear();
        if !self.crafts.iter().any(Craft::alive) {
            return;
        }
        for (craft, c) in self.crafts.iter_mut().zip(inputs) {
            craft.was = (craft.ship.r, craft.ship.v);
            if craft.alive() {
                helm::fly(&mut craft.ship, c, &craft.rules, &craft.around);
            }
        }
        self.others(inputs, weightless);
        if self.time().0 >= self.duration.0 {
            for craft in self.crafts.iter_mut().filter(|c| c.alive()) {
                craft.outcome = Outcome::Survived;
            }
        }
    }

    /// Changes to another frame: `r` and `v` are added to every position and velocity.
    pub(crate) fn shift(&mut self, r: Vec3, v: Vec3) {
        let go = |(a, b): (&mut Vec3, &mut Vec3)| {
            *a = *a + r;
            *b = *b + v;
        };
        for c in &mut self.crafts {
            go((&mut c.ship.r, &mut c.ship.v));
            go((&mut c.was.0, &mut c.was.1));
            c.around.reference = c.around.reference + v;
        }
        self.missiles
            .iter_mut()
            .for_each(|b| go((&mut b.r, &mut b.v)));
        self.drones
            .iter_mut()
            .for_each(|b| go((&mut b.r, &mut b.v)));
        self.rounds
            .iter_mut()
            .for_each(|b| go((&mut b.r, &mut b.v)));
        self.decoys
            .iter_mut()
            .for_each(|b| go((&mut b.r, &mut b.v)));
        for h in &mut self.happenings {
            h.at = h.at + r;
        }
    }

    /// Everything but the ships' own motion, for one step. The ships have moved already and
    /// know where they were.
    pub(crate) fn others(&mut self, inputs: &[Controls], field: Field) {
        self.steps += 1;
        self.load();
        self.raise_waves();
        self.drop_decoys(inputs, field);
        let fired = self.fly_drones(field);
        self.fly_missiles(field);
        self.fly_rounds(field);
        self.rounds.extend(fired);
        if self.mirror {
            return;
        }
        for i in 0..self.crafts.len() {
            self.defend(i);
            self.fire(i, inputs.get(i).is_some_and(|c| c.fire));
        }
        for i in 0..self.crafts.len() {
            if self.crafts[i].ship.hull <= 0.0 {
                self.fall(i);
            }
        }
    }

    fn id(&mut self) -> u32 {
        self.next_id += 1;
        self.next_id - 1
    }

    fn note(&mut self, what: Happening, at: Vec3, to: u32, by: u32) {
        self.happenings.push(Event { what, at, to, by });
    }

    /// The tally of a ship, if it is still there.
    fn count(&mut self, id: u32, add: impl FnOnce(&mut Tally)) {
        if let Some(c) = self.crafts.iter_mut().find(|c| c.id == id) {
            add(&mut c.tally);
        }
    }

    fn hurt(&mut self, i: usize, damage: f64, by: u32) {
        let c = &mut self.crafts[i];
        c.ship.hull -= damage * c.ship.class.harm();
        if by != 0 {
            c.struck_by = by;
        }
    }

    /// A ship is lost. Whoever harmed it last gets it counted.
    pub(crate) fn fall(&mut self, i: usize) {
        let c = &mut self.crafts[i];
        if c.outcome == Outcome::Lost {
            return;
        }
        c.ship.hull = 0.0;
        c.ship.thrust = Vec3::ZERO;
        c.ship.engine = 0.0;
        c.defending = None;
        c.outcome = Outcome::Lost;
        let (at, id, by) = (c.ship.r, c.id, c.struck_by);
        self.note(Happening::ShipDown, at, id, by);
        self.count(by, |t| t.ships_down += 1);
    }

    /// The magazines load what is missing.
    fn load(&mut self) {
        let takes = self.reload.0;
        for c in self.crafts.iter_mut().filter(|c| c.alive()) {
            for (have, most, spent) in [
                (&mut c.tubes, TUBES, &mut c.loading.0),
                (&mut c.ship.decoys, DECOYS, &mut c.loading.1),
            ] {
                if *have >= most {
                    *spent = 0.0;
                    continue;
                }
                *spent += STEP.0;
                if *spent >= takes {
                    *spent -= takes;
                    *have += 1;
                }
            }
        }
    }

    fn raise_waves(&mut self) {
        let now = self.time().0;
        while !self.mirror && self.waves.first().is_some_and(|w| w.at <= now) {
            let wave = self.waves.remove(0);
            let Some(craft) = self
                .crafts
                .iter()
                .find(|c| c.id == wave.after && c.alive())
                .copied()
            else {
                continue;
            };
            let (r0, v0) = craft.was;
            // All of a wave from about the same direction, more or less level.
            let sky = craft.around.up;
            let ahead = Vec3::new(1.0, 0.0, 0.0);
            let ahead = unit(ahead - sky * ahead.dot(sky));
            let side = ahead.cross(sky);
            let from = self.rng.range(0.0, 2.0 * PI);
            for (n, distance, manned) in [
                (wave.missiles, 5_200.0, false),
                (wave.drones, 3_000.0, true),
            ] {
                for i in 0..n {
                    let a = from + (f64::from(i) - f64::from(n - 1) / 2.0) * 0.16;
                    let h = self.rng.range(-0.3, 0.3);
                    let dir = unit(ahead * libm::cos(a) + sky * h + side * libm::sin(a));
                    let r = r0 + dir * (distance + 260.0 * f64::from(i));
                    let id = self.id();
                    if manned {
                        let v = v0 - dir * 120.0;
                        let gun = self.rng.range(0.0, 1.5);
                        self.drones.push(Drone {
                            id,
                            after: craft.id,
                            r,
                            v,
                            nose: -dir,
                            armour: 1.0,
                            away: 0.0,
                            aside: Vec3::ZERO,
                            gun,
                            was: (r, v),
                        });
                    } else {
                        self.missiles.push(Missile {
                            id,
                            by: 0,
                            team: 0,
                            kind: Kind::Seeker,
                            r,
                            v: v0 - dir * 140.0,
                            age: 0.0,
                            armour: 1.0,
                            agile: self.heavy,
                            tough: self.heavy,
                            after: craft.id,
                            lock: Lock::Ship(craft.id),
                            pull: Vec3::ZERO,
                        });
                    }
                }
                if n > 0 {
                    let what = if manned {
                        Happening::DronesComing
                    } else {
                        Happening::MissilesLaunched
                    };
                    let at = r0 + (ahead * libm::cos(from) + side * libm::sin(from)) * distance;
                    self.note(what, at, craft.id, 0);
                }
            }
        }
    }

    fn drop_decoys(&mut self, inputs: &[Controls], field: Field) {
        for (i, c) in inputs.iter().enumerate().take(self.crafts.len()) {
            let craft = &mut self.crafts[i];
            let anew = c.decoy && !craft.decoy_held;
            craft.decoy_held = c.decoy;
            if !anew || !craft.alive() || craft.ship.decoys == 0 {
                continue;
            }
            craft.ship.decoys -= 1;
            if self.mirror {
                continue;
            }
            let craft = *craft;
            let (r, v) = craft.was;
            let id = self.id();
            let down = level(craft.ship.attitude, craft.around.up).0 * -30.0;
            let still = craft.around.reference;
            let (r, v) = (
                r - craft.ship.attitude.nose() * 30.0,
                still + (v - still) * 0.9 + down,
            );
            self.decoys.push(Decoy {
                id,
                by: craft.id,
                r,
                v,
                left: 7.0,
                was: (r, v),
            });
            for m in &mut self.missiles {
                let near = (m.r - craft.was.0).norm() < 3_000.0;
                if m.lock == Lock::Ship(craft.id) && near && self.rng.next_f64() < 0.65 {
                    m.lock = Lock::Decoy(id);
                }
            }
        }
        for d in &mut self.decoys {
            d.was = (d.r, d.v);
            let fall = field(d.r);
            drift(&mut d.r, &mut d.v, fall);
            d.left -= STEP.0;
        }
        self.decoys.retain(|d| d.left > 0.0);
    }

    /// Where the target of a missile was at the start of the step, and its velocity then.
    fn followed(&self, lock: Lock) -> Option<(Vec3, Vec3)> {
        match lock {
            Lock::Ship(id) => self
                .crafts
                .iter()
                .find(|c| c.id == id && c.alive() && !c.shelter)
                .map(|c| c.was),
            Lock::Drone(id) => self.drones.iter().find(|d| d.id == id).map(|d| d.was),
            Lock::Decoy(id) => self.decoys.iter().find(|d| d.id == id).map(|d| d.was),
            Lock::Lost => None,
        }
    }

    fn fly_missiles(&mut self, field: Field) {
        let mut all = std::mem::take(&mut self.missiles);
        all.retain_mut(|m| self.fly_missile(m, field));
        self.missiles = all;
    }

    /// Moves a missile; answers whether it is still there.
    fn fly_missile(&mut self, m: &mut Missile, field: Field) -> bool {
        let make = m.kind.make();
        m.age += STEP.0;
        let before = m.r;
        let mut goal = self.followed(m.lock);
        if goal.is_none() && m.kind == Kind::Hunter {
            // Without a target it follows the next best one.
            let far = |d: &&Drone| (d.was.0 - before).norm();
            let next = self.drones.iter().min_by(|a, b| far(a).total_cmp(&far(b)));
            let Some(d) = next else {
                return false;
            };
            m.lock = Lock::Drone(d.id);
            m.after = d.id;
            goal = Some(d.was);
        }
        let Some((r, v)) = goal else {
            m.lock = Lock::Lost;
            m.pull = Vec3::ZERO;
            let fall = field(m.r);
            drift(&mut m.r, &mut m.v, fall);
            let gone = self
                .index(m.after)
                .is_none_or(|i| (self.crafts[i].ship.r - m.r).norm() > 4_000.0);
            return m.age < make.life && !gone;
        };
        let to = r - m.r;
        let rel = v - m.v;
        // Proportional navigation, N = 4: turn as fast as the bearing drifts.
        let bearing = to.cross(rel) / to.dot(to).max(1.0);
        let ask = at_most(rel.cross(bearing) * 4.0, make.pull * m.agile);
        m.pull = match m.kind {
            Kind::Seeker => m.pull + (ask - m.pull) * (STEP.0 * m.agile / MISSILE_LAG),
            Kind::Hunter => ask,
        };
        let mut push = m.pull;
        if m.age < make.fuel {
            push = push + unit(to) * make.burn;
        }
        drift(&mut m.r, &mut m.v, push + field(before));
        if self.met(m, before, make.fuse) {
            return false;
        }
        if m.kind == Kind::Seeker && to.dot(rel) > 0.0 && to.norm() < 600.0 && !self.mirror {
            if let Lock::Ship(id) = m.lock {
                self.count(id, |t| t.missiles_dodged += 1);
                self.note(Happening::Dodged, m.r, id, m.by);
            }
            m.lock = Lock::Lost;
        }
        m.age < make.life
    }

    /// Whether a missile has reached what it follows, and what comes of it. Missiles do not hit
    /// by chance what they do not follow.
    fn met(&mut self, m: &Missile, before: Vec3, fuse: f64) -> bool {
        match m.lock {
            Lock::Ship(id) => {
                let Some(i) = self.index(id) else {
                    return false;
                };
                let near = |(a, b, radius): (Vec3, Vec3, f64)| {
                    sweeps(before - a, m.r - b, fuse + radius - HULL_RADIUS)
                };
                if !self.crafts[i].hull().any(near) {
                    return false;
                }
                if !self.mirror {
                    self.count(id, |t| t.missiles_hit += 1);
                    self.hurt(i, MISSILE_DAMAGE, m.by);
                    self.note(Happening::MissileHit, m.r, id, m.by);
                }
            }
            Lock::Drone(id) => {
                let Some(i) = self.drones.iter().position(|d| d.id == id) else {
                    return false;
                };
                let d = self.drones[i];
                if !sweeps(before - d.was.0, m.r - d.r, fuse) {
                    return false;
                }
                if !self.mirror {
                    self.drones[i].armour = 0.0;
                    self.bury(i, m.by);
                }
            }
            Lock::Decoy(id) => {
                let Some(d) = self.decoys.iter().find(|d| d.id == id) else {
                    return false;
                };
                if !sweeps(before - d.was.0, m.r - d.r, 25.0) {
                    return false;
                }
                let by = d.by;
                if !self.mirror {
                    self.count(by, |t| t.missiles_dodged += 1);
                    self.note(Happening::Decoyed, m.r, by, m.by);
                }
            }
            Lock::Lost => return false,
        }
        true
    }

    /// Sets a new attack on a ship: seconds from now, missiles, drones.
    pub(crate) fn attack(&mut self, after: u32, waves: &[(f64, u32, u32)]) {
        let now = self.time().0;
        self.waves
            .extend(waves.iter().map(|&(t, missiles, drones)| Wave {
                at: now + t,
                missiles,
                drones,
                after,
            }));
        self.waves.sort_by(|a, b| a.at.total_cmp(&b.at));
    }

    /// Keeps one harmless drone at a place, for practice; a new one if there is none.
    pub(crate) fn hold_drone(&mut self, after: u32, r: Vec3, v: Vec3) {
        if self.drones.is_empty() {
            let id = self.id();
            self.drones.push(Drone {
                id,
                after,
                r,
                v,
                nose: Vec3::new(1.0, 0.0, 0.0),
                armour: 1.0,
                away: 0.0,
                aside: Vec3::ZERO,
                gun: 0.0,
                was: (r, v),
            });
        }
        let d = &mut self.drones[0];
        (d.r, d.v) = (r, v);
        // Always in the pause between two bursts
        d.gun = 3.0;
    }

    /// Whether an attack is still to come.
    #[must_use]
    pub fn expected(&self) -> bool {
        !self.waves.is_empty()
    }

    /// Calls off all attacks to come.
    pub fn call_off(&mut self) {
        self.waves.clear();
    }

    /// Makes a [`State::mirror`] know that an attack on this ship is still to come.
    pub fn expect(&mut self, after: u32) {
        self.waves.push(Wave {
            at: f64::INFINITY,
            missiles: 0,
            drones: 0,
            after,
        });
    }

    /// Whether missiles or drones are after a ship or will be.
    #[must_use]
    pub fn threatened(&self, i: usize) -> bool {
        let id = self.crafts[i].id;
        self.waves.iter().any(|w| w.after == id)
            || self.missiles.iter().any(|m| m.after == id)
            || self.drones.iter().any(|d| d.after == id)
    }

    /// Whether ship `i` may be fought by ship `by`.
    #[must_use]
    pub fn foe(&self, by: usize, i: usize) -> bool {
        let (a, b) = (&self.crafts[by], &self.crafts[i]);
        a.team != b.team && b.alive() && !b.shelter
    }

    /// Whether ship `i` can send a guided missile after this drone or ship now.
    #[must_use]
    pub fn can_launch(&self, i: usize, target: u32) -> bool {
        let c = &self.crafts[i];
        let ahead = |to: Vec3| to.dot(c.ship.attitude.nose()) > libm::cos(LAUNCH_ANGLE) * to.norm();
        let ship = |j: usize| {
            let to = self.crafts[j].ship.r - c.ship.r;
            self.foe(i, j) && to.norm() < LAUNCH_RANGE && ahead(to)
        };
        c.tubes > 0
            && c.alive()
            && !c.shelter
            && (self
                .drones
                .iter()
                .any(|d| d.id == target && ahead(d.r - c.ship.r))
                || self.index(target).is_some_and(ship))
    }

    /// Everything ship `i` can send a guided missile after now.
    #[must_use]
    pub fn targets(&self, i: usize) -> Vec<u32> {
        let drones = self.drones.iter().map(|d| d.id);
        drones
            .chain(self.crafts.iter().map(|c| c.id))
            .filter(|&id| self.can_launch(i, id))
            .collect()
    }

    /// Sends a guided missile after a drone or ship. Nothing happens if [`State::can_launch`]
    /// says no.
    pub(crate) fn launch(&mut self, i: usize, target: u32) {
        if !self.can_launch(i, target) {
            return;
        }
        self.crafts[i].tubes -= 1;
        if self.mirror {
            return;
        }
        let c = self.crafts[i];
        let s = c.ship;
        let id = self.id();
        // Out of alternate sides of the bow, clear of the hull before the engine is at work.
        let side = if id.is_multiple_of(2) { 1.0 } else { -1.0 };
        let out = s.attitude.apply(Vec3::new(0.0, 0.0, side));
        let manned = self.index(target).is_some();
        self.missiles.push(Missile {
            id,
            by: c.id,
            team: c.team,
            kind: if manned { Kind::Seeker } else { Kind::Hunter },
            r: s.r + s.attitude.nose() * 12.0 + out * 10.0,
            v: s.v + out * 18.0 + s.attitude.nose() * 40.0,
            age: 0.0,
            armour: 1.0,
            agile: SHIP_MISSILE_AGILE,
            tough: SHIP_MISSILE_TOUGH,
            after: target,
            lock: if manned {
                Lock::Ship(target)
            } else {
                Lock::Drone(target)
            },
            pull: Vec3::ZERO,
        });
        if manned {
            self.note(Happening::MissilesLaunched, s.r, target, c.id);
        }
    }

    /// Moves the drones; answers the rounds they have fired.
    fn fly_drones(&mut self, field: Field) -> Vec<Round> {
        let dt = STEP.0;
        let mut fired = Vec::new();
        let mut all = std::mem::take(&mut self.drones);
        for d in &mut all {
            d.was = (d.r, d.v);
            let pull = field(d.r);
            let far = |c: &&Craft| (c.was.0 - d.r).norm();
            let prey = |c: &&Craft| c.alive() && !c.shelter;
            let ship = self
                .crafts
                .iter()
                .filter(prey)
                .find(|c| c.id == d.after)
                .or_else(|| {
                    let all = self.crafts.iter().filter(prey);
                    all.min_by(|a, b| far(a).total_cmp(&far(b)))
                });
            let Some(ship) = ship.filter(|_| !self.mirror) else {
                drift(&mut d.r, &mut d.v, pull);
                continue;
            };
            d.after = ship.id;
            let (r, v) = ship.was;
            let to = r - d.r;
            let distance = to.norm();
            let dir = to / distance.max(1.0);
            if d.away <= 0.0 && distance < 420.0 {
                // Past the ship on one side, then out again.
                let turn = self.rng.range(0.0, 2.0 * PI);
                let any = Vec3::new(0.0, libm::cos(turn), libm::sin(turn));
                d.aside = unit(unit(any - dir * any.dot(dir)) * 1.4 + dir * 0.6);
                d.away = self.rng.range(5.0, 7.0);
            }
            d.away -= dt;
            let (course, pace) = if d.away > 0.0 {
                (d.aside, 190.0)
            } else {
                (dir, 95.0)
            };
            let wanted = v + course * pace;
            let push = at_most((wanted - d.v) * 1.2, DRONE_PULL);
            drift(&mut d.r, &mut d.v, push + pull);
            let aim = if d.away > 0.0 {
                course
            } else {
                lead(to, v - d.was.1, DRONE_ROUND_SPEED).map_or(dir, |(p, _)| unit(p))
            };
            d.nose = unit(d.nose + (aim - d.nose) * (2.2 * dt));
            // Bursts of 1.2 s with pauses.
            d.gun -= dt;
            if d.gun <= 0.0 {
                d.gun = self.rng.range(3.4, 4.6);
            }
            let burst = d.gun < 1.2 && d.away <= 0.0 && distance < 1_500.0;
            let beat = libm::floor(d.gun * 9.0) != libm::floor((d.gun - dt) * 9.0);
            if burst && beat && d.nose.dot(aim) > 0.995 {
                let mut spread = || self.rng.range(-0.008, 0.008);
                let off = Vec3::new(spread(), spread(), spread());
                fired.push(Round {
                    by: 0,
                    team: 0,
                    r: d.r + d.nose * 15.0,
                    v: d.v + unit(d.nose + off) * DRONE_ROUND_SPEED,
                    left: 2.6,
                });
            }
        }
        // Outrun: they give up.
        all.retain(|d| {
            self.crafts
                .iter()
                .any(|c| (d.r - c.ship.r).norm() < DRONE_REACH)
        });
        self.drones = all;
        fired
    }

    /// The point defence of ship `i` picks its targets itself: the nearest threat it can see,
    /// missiles before drones before ships.
    fn defend(&mut self, i: usize) {
        let dt = STEP.0;
        let craft = self.crafts[i];
        if !craft.alive() {
            return;
        }
        let ship = craft.ship;
        let astern = -ship.attitude.nose();
        let blind = libm::cos(BLIND_ANGLE);
        // Nearest of those it sees within `reach`.
        let nearest = |all: &mut dyn Iterator<Item = (usize, Vec3)>, reach: f64| {
            all.map(|(k, r)| (r - ship.r, k))
                .filter(|(to, _)| {
                    let d = to.norm();
                    d < reach && to.dot(astern) < blind * d
                })
                .map(|(to, k)| (to.norm(), k))
                .min_by(|a, b| a.0.total_cmp(&b.0))
        };
        let team = |id: u32| self.index(id).map(|k| self.crafts[k].team);
        let missile = nearest(
            &mut self
                .missiles
                .iter()
                .enumerate()
                .filter(|(_, m)| {
                    m.team != craft.team
                        && matches!(m.lock, Lock::Ship(id) if team(id) == Some(craft.team))
                })
                .map(|(k, m)| (k, m.r)),
            DEFENCE_RANGE,
        );
        let drone = nearest(
            &mut self.drones.iter().enumerate().map(|(k, d)| (k, d.r)),
            CLOSE_RANGE,
        );
        let foe = nearest(
            &mut (0..self.crafts.len())
                .filter(|&k| !craft.shelter && self.foe(i, k))
                .map(|k| (k, self.crafts[k].ship.r)),
            CLOSE_RANGE,
        );
        let mut defending = None;
        if craft.defence && !ship.overheated {
            let harm = |d: f64| (0.25 + 1.5 * (1.0 - d / DEFENCE_RANGE)) * dt;
            if let Some((d, k)) = missile {
                let m = &mut self.missiles[k];
                m.armour -= harm(d) / m.tough;
                defending = Some(m.id);
                if m.armour <= 0.0 {
                    let m = self.missiles.remove(k);
                    self.count(craft.id, |t| t.missiles_down += 1);
                    self.note(Happening::MissileDown, m.r, craft.id, m.by);
                }
            } else if let Some((d, k)) = drone {
                self.drones[k].armour -= harm(d) / DRONE_ARMOUR;
                defending = Some(self.drones[k].id);
                self.bury(k, craft.id);
            } else if let Some((d, k)) = foe {
                defending = Some(self.crafts[k].id);
                self.hurt(k, harm(d) / SHIP_ARMOUR, craft.id);
            }
        }
        let c = &mut self.crafts[i];
        c.defending = defending;
        let warming = if defending.is_some() { 0.21 } else { -0.12 };
        c.ship.heat = (c.ship.heat + warming * dt).clamp(0.0, 1.0);
        if c.ship.heat >= 1.0 {
            c.ship.overheated = true;
        } else if c.ship.heat < 0.45 {
            c.ship.overheated = false;
        }
    }

    /// Where the target of a ship's point defence is.
    #[must_use]
    pub fn defended(&self, i: usize) -> Option<Vec3> {
        let id = self.crafts[i].defending?;
        let missile = self.missiles.iter().find(|m| m.id == id).map(|m| m.r);
        let drone = || self.drones.iter().find(|d| d.id == id).map(|d| d.r);
        let ship = || self.index(id).map(|k| self.crafts[k].ship.r);
        missile.or_else(drone).or_else(ship)
    }

    fn bury(&mut self, i: usize, by: u32) {
        if self.drones[i].armour <= 0.0 {
            let d = self.drones.remove(i);
            self.count(by, |t| t.drones_down += 1);
            self.note(Happening::DroneDown, d.r, 0, by);
        }
    }

    /// Where the bow gun of ship `i` would have to point for the best target in reach: the one
    /// nearest to the nose. Direction, and whether the gun can swing there.
    #[must_use]
    pub fn aim(&self, i: usize) -> Option<(Vec3, bool)> {
        let s = &self.crafts[i].ship;
        let nose = s.attitude.nose();
        self.drones
            .iter()
            .filter_map(|d| lead(d.r - s.r, d.v - s.v, GUN_SPEED))
            .filter(|&(p, _)| p.norm() < GUN_RANGE * 1.6)
            .map(|(p, t)| (unit(p), t))
            .max_by(|a, b| a.0.dot(nose).total_cmp(&b.0.dot(nose)))
            .map(|(p, t)| {
                let close = t * GUN_SPEED < GUN_RANGE;
                (p, close && p.dot(nose) > libm::cos(GUN_SWING))
            })
    }

    fn fire(&mut self, i: usize, pressed: bool) {
        if !self.crafts[i].bow_gun || !self.crafts[i].alive() {
            return;
        }
        let gun = (self.crafts[i].gun - STEP.0).max(0.0);
        let aim = self.aim(i).filter(|a| a.1);
        let fires = gun <= 0.0 && (aim.is_some() || pressed);
        self.crafts[i].gun = if fires { 0.09 } else { gun };
        if !fires {
            return;
        }
        let c = self.crafts[i];
        let nose = c.ship.attitude.nose();
        let dir = aim.map_or(nose, |a| a.0);
        let mut spread = || self.rng.range(-0.003, 0.003);
        let off = Vec3::new(spread(), spread(), spread());
        self.rounds.push(Round {
            by: c.id,
            team: c.team,
            r: c.ship.r + nose * 31.0,
            v: c.ship.v + unit(dir + off) * GUN_SPEED,
            left: GUN_RANGE / GUN_SPEED,
        });
    }

    fn fly_rounds(&mut self, field: Field) {
        let mut all = std::mem::take(&mut self.rounds);
        all.retain_mut(|p| {
            let before = p.r;
            let fall = field(p.r);
            drift(&mut p.r, &mut p.v, fall);
            p.left -= STEP.0;
            let ship = self.crafts.iter().position(|c| {
                c.team != p.team
                    && c.alive()
                    && !c.shelter
                    && c.hull()
                        .any(|(a, b, radius)| sweeps(before - a, p.r - b, radius))
            });
            let drone = self
                .drones
                .iter()
                .position(|d| p.team != 0 && sweeps(before - d.was.0, p.r - d.r, DRONE_RADIUS));
            if self.mirror {
                return ship.is_none() && drone.is_none() && p.left > 0.0;
            }
            if let Some(i) = ship {
                self.hurt(i, DRONE_DAMAGE, p.by);
                self.note(Happening::RoundHit, p.r, self.crafts[i].id, p.by);
                return false;
            }
            if let Some(i) = drone {
                self.drones[i].armour -= 1.0 / DRONE_ARMOUR;
                self.note(Happening::Struck, p.r, 0, p.by);
                self.bury(i, p.by);
                return false;
            }
            p.left > 0.0
        });
        self.rounds = all;
    }

    /// Ships that touch push each other away; fast, it costs both of them if it is to `harm`. A
    /// third of the speed is left, shared out by mass, and nobody starts to turn.
    pub(crate) fn ram(&mut self, solid: impl Fn(usize) -> bool, harm: bool) {
        for i in 0..self.crafts.len() {
            for j in 0..i {
                let (a, b) = (&self.crafts[i], &self.crafts[j]);
                let apart = a.ship.r - b.ship.r;
                let reach = (a.ship.class.length() + b.ship.class.length()) / 2.0 + 60.0;
                if !(a.alive() && b.alive() && solid(i) && solid(j)) || apart.norm() > reach {
                    continue;
                }
                let deepest = a
                    .hull()
                    .flat_map(|x| b.hull().map(move |y| (x.1 - y.1, x.2 + y.2)))
                    .map(|(gap, room)| (gap, room - gap.norm()))
                    .max_by(|x, y| x.1.total_cmp(&y.1));
                let Some((gap, deep)) = deepest.filter(|d| d.1 > 0.0) else {
                    continue;
                };
                let out = unit(gap);
                let speed = -(a.ship.v - b.ship.v).dot(out);
                let (ma, mb) = (a.ship.class.heft(), b.ship.class.heft());
                // The heavy one gives way less.
                let (sa, sb) = (mb / (ma + mb), ma / (ma + mb));
                let (ia, ib) = (a.id, b.id);
                let at = b.ship.r + apart / 2.0;
                self.crafts[i].ship.r = self.crafts[i].ship.r + out * (deep * sa);
                self.crafts[j].ship.r = self.crafts[j].ship.r - out * (deep * sb);
                if speed <= 0.0 {
                    continue;
                }
                let kick = out * (speed * (1.0 + 1.0 / 3.0));
                self.crafts[i].ship.v = self.crafts[i].ship.v + kick * sa;
                self.crafts[j].ship.v = self.crafts[j].ship.v - kick * sb;
                if harm && !self.mirror && speed > RAM_FREE {
                    let harm = (speed - RAM_FREE) * RAM_DAMAGE;
                    self.hurt(i, harm, ib);
                    self.hurt(j, harm, ia);
                    self.note(Happening::Rammed, at, ia, ib);
                    self.note(Happening::Rammed, at, ib, ia);
                }
            }
        }
    }

    /// Ship `i` has run into something at `speed` that gives no way.
    pub(crate) fn bump(&mut self, i: usize, speed: f64) {
        if !self.mirror && speed > RAM_FREE {
            self.hurt(i, (speed - RAM_FREE) * RAM_DAMAGE, 0);
            let (at, id) = (self.crafts[i].ship.r, self.crafts[i].id);
            self.note(Happening::Rammed, at, id, 0);
        }
    }
}

/// Seconds until something at `to` with relative velocity `rel` is here, if it comes closer.
#[must_use]
pub fn time_to_go(to: Vec3, rel: Vec3) -> Option<f64> {
    let closing = -to.dot(rel) / to.norm().max(1.0);
    (closing > 1.0).then(|| to.norm() / closing)
}
