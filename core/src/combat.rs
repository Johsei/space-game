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
//! **Weapons** (E-060) obey the same physics as the ships. What there is of them and where it sits
//! is in [`crate::arsenal`], what hits do in [`crate::condition`].
//!
//! *Missiles* are pushed out of a real tube, light their one engine outside and steer by pointing
//! it. They follow the target by proportional navigation and keep fuel for the end. One misses
//! only if it cannot do better: because its fuel is gone or its seeker follows something else.
//! The seeker looks four times a second. What it takes a decoy for depends on how hot ship and
//! decoy look from there, how wide the ship appears, whether the ship pushes, and how far apart
//! the two are ([`State::look`]).
//!
//! *The point defence* sends out bundles of rounds, see [`crate::arsenal`]: they fly on their own
//! way and hit what they meet, by the odds of a bell curve. It picks its targets itself, or fires
//! where the player wants ([`Controls::fire`]).
//!
//! **Simplifications**: rounds pass through friends and stations, turrets do not see the own hull
//! in their way except for the plume, there is no end to their ammunition, only to their cooling,
//! and the seeker sees all round.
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

use crate::arsenal::{
    self, BLIND_ANGLE, Blow, DEBRIS, EJECTION, GUN_BEAT, GUN_FIELD, GUN_LAY, GUN_RATE, GUN_SLEW,
    GUN_SPEED, GUN_SPREAD, HUNTER, MOUNTS, Make, POD, SEEKER, SPLINTERS, SUIT, Shot, hit_chance,
};
use crate::boarding;
use crate::class::{Ball, Class};
use crate::condition::{self, Crew, Damage, Harm};
use crate::constants::PI;
use crate::helm::{self, Around, Rules};
use crate::pilot::{Attitude, STEP};
use crate::rng::Rng;
use crate::scenery::{STATIONS, Scenery, Stop, Thing, VESSELS};
use crate::units::{Kilograms, MetersPerSecond, Seconds};
use crate::vec3::Vec3;
use crate::wear::{self, Mark, Scar, Wear};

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
/// Missile tubes of a class. After a visit to a station there is one in each, and the magazine is
/// full.
#[must_use]
pub fn tubes(class: Class) -> u32 {
    arsenal::layout(class).launchers.len() as u32
}

/// Guided missiles that its magazine holds besides.
#[must_use]
pub const fn magazine(class: Class) -> u32 {
    arsenal::layout(class).stock
}

/// Decoys on board.
pub const DECOYS: u32 = 5;
/// The point defence opens fire at missiles this far away, m.
pub const DEFENCE_RANGE: f64 = 2_200.0;
/// Rounds that fly longer than this, s, leave the turrets in fewer and bigger bundles: however far
/// away the target is, no more of them are under way.
const LONG_SHOT: f64 = 3.0;
/// Share of the hull that the warhead of a missile takes.
const MISSILE_DAMAGE: f64 = 0.34;
/// Radius of the crater it leaves, m.
const CRATER: f64 = 1.6;
/// A ship that was taken has at least this much of its hull once its new crew has seen to it.
const PRIZE_HULL: f64 = 0.5;
const DRONE_PULL: f64 = 34.0;
const DRONE_REACH: f64 = 40_000.0;
/// Rounds of a point defence that finish a drone.
const DRONE_ARMOUR: f64 = 12.0;
const DRONE_ROUND_SPEED: f64 = 850.0;
/// A drone has a turret of its own against missiles: it reaches this far, m, …
const DRONE_GUARD: f64 = 450.0;
/// … fires so many rounds every [`GUN_BEAT`] steps, …
const DRONE_ROUNDS: u32 = 2;
/// … and is laid this badly, one standard deviation, rad. It is a light one without a gunner.
const DRONE_LAY: f64 = 0.006;
/// Radius of the disc one has to hit, m.
const DRONE_RADIUS: f64 = 3.0;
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

/// Reach of the launchers against ships, m.
pub const LAUNCH_RANGE: f64 = 12_000.0;
/// Within these distances the point defence also fires at drones and ships by itself, m.
pub const DRONE_RANGE: f64 = 2_000.0;
/// See [`DRONE_RANGE`].
pub const CLOSE_RANGE: f64 = 800.0;
/// Hotter than this it only fires at missiles and drones by itself, and saves the rest.
const SPARE: f64 = 0.5;
/// Steps between two looks of a seeker.
const LOOK_BEAT: u32 = 15;
/// Chance that a seeker changes over to a decoy at one look, if it sees nothing else.
const LOOK: f64 = 0.1;
/// Farther apart than this it keeps ship and decoy apart, rad.
const LOOK_GATE: f64 = 0.06;
/// A ship that looks this wide is a shape and no longer a point, rad.
const LOOK_SHAPE: f64 = 0.05;
/// How hot a decoy looks; a small ship with cold engines is 1.
const DECOY_GLOW: f64 = 8.0;
/// Chance to find the ship again at one look, once nothing else is in sight.
const LOOK_AGAIN: f64 = 0.35;
/// How long a decoy burns, s.
pub const DECOY_LIFE: f64 = 7.0;
/// Seconds before impact at which a missile begins to wind its way in.
const WEAVE_TIME: f64 = 5.0;
/// … when it stops, so as not to miss, and how long one turn takes, s.
const WEAVE_END: f64 = 0.4;
/// See [`WEAVE_END`].
const WEAVE_TURN: f64 = 2.4;
/// So much room turrets leave beside everybody they must not hit, m.
const LINE: f64 = 4.0;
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
    (3.0, 3, 0),
    (16.0, 0, 2),
    (38.0, 6, 0),
    (52.0, 0, 3),
    (70.0, 8, 1),
    (90.0, 0, 2),
    (98.0, 12, 0),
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
    /// The point defence fires where the player wants, however far away that is: at `target`, else
    /// at what is nearest to the nose, see [`State::aim`]. With nobody there, straight ahead.
    pub fire: bool,
    /// The drone or ship chosen for that, 0 for none.
    pub target: u32,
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
    /// Turning rate about the body axes, rad/s, …
    pub rate: Vec3,
    /// … and how fast it changes, rad/s².
    pub spin: Vec3,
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
    /// How the crew is.
    pub crew: Crew,
    /// What is broken.
    pub damage: Damage,
}

impl Ship {
    /// What the main engines still give, 0 to 1: as many as still burn, and no more than the
    /// frames bear.
    #[must_use]
    pub fn engine_left(&self) -> f64 {
        self.damage.engine(self.class) * wear::frames(self.hull)
    }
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

/// Makes of guided missiles.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    /// Against ships.
    Seeker,
    /// Against drones.
    Hunter,
    /// A pod with boarders (E-064), see [`crate::boarding`].
    Pod,
    /// Somebody on their own, in a suit with an engine.
    Suit,
}

impl Kind {
    /// What it can do.
    #[must_use]
    pub const fn make(self) -> &'static Make {
        match self {
            Self::Seeker => &SEEKER,
            Self::Hunter => &HUNTER,
            Self::Pod => &POD,
            Self::Suit => &SUIT,
        }
    }

    /// Whether somebody is on board.
    #[must_use]
    pub const fn manned(self) -> bool {
        matches!(self, Self::Pod | Self::Suit)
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
    /// Where it points; its engine pushes that way.
    pub nose: Vec3,
    /// What the engine gives now, m/s².
    pub push: f64,
    /// Change of velocity it still has fuel for, m/s.
    pub fuel: f64,
    /// Age, s.
    pub age: f64,
    /// The ship or drone it was sent after.
    pub after: u32,
    /// What it follows.
    pub lock: Lock,
}

impl Missile {
    /// Whether its engine burns.
    #[must_use]
    pub fn burning(&self) -> bool {
        self.push > 1.0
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
    /// Counts down through burst and pause, s; without end for one that never shoots.
    pub gun: f64,
    /// Place and velocity at the start of the step.
    pub was: (Vec3, Vec3),
}

/// Rounds in flight: one, or a bundle that spreads.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Round {
    /// The ship that fired it, 0 for a drone.
    pub by: u32,
    /// Its team.
    pub team: u32,
    /// What it is.
    pub shot: Shot,
    /// How many are left.
    pub many: u32,
    /// Position of the middle, m.
    pub r: Vec3,
    /// Velocity, m/s.
    pub v: Vec3,
    /// How fast the bell curve gets wider, m/s.
    pub grow: f64,
    /// Seconds since it was fired.
    pub age: f64,
    /// Seconds until it is out of the fight.
    pub left: f64,
    /// It flies at least so far before it can meet a station, m, see [`Scenery::stop`].
    pub clear: f64,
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
    /// A missile has changed over to a decoy.
    Fooled,
    /// It has found the ship again.
    Found,
    /// A block of thrusters is out.
    JetOut,
    /// A main engine is out.
    EngineOut,
    /// A turret of the point defence is out.
    GunOut,
    /// A missile tube is out.
    TubeOut,
    /// A tank leaks.
    TankHit,
    /// Air escapes from the cabin.
    Breach,
    /// Somebody of the crew is hit.
    CrewHit,
    /// The core of the reactor was hit: the ship goes up.
    ReactorHit,
    /// Nobody of the crew is left who could act.
    CrewOut,
    /// Boarders are on their way.
    Boarding,
    /// They have a hold on the hull and burn their way in.
    Latched,
    /// They are through.
    BrokenIn,
    /// They did not make it, and are back on their own ship.
    TurnedBack,
    /// The ship belongs to somebody else now.
    Taken,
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
    /// Ships of other teams taken.
    pub ships_taken: u32,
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
    /// The player aims the point defence, see [`Controls::fire`].
    pub by_hand: bool,
    /// What the player has chosen for it, see [`Controls::target`].
    pub target: u32,
    /// Where the turrets point, in body axes, in the order of [`arsenal::Layout::mounts`].
    pub mounts: [Vec3; MOUNTS],
    /// What each of them fires at now: a number, 0 for nothing, [`AHEAD`] for straight ahead.
    pub firing: [u32; MOUNTS],
    /// Tubes with a guided missile in them.
    pub tubes: u32,
    /// Guided missiles left in the magazine: one after the other goes into an empty tube.
    pub stock: u32,
    /// Counts so far.
    pub tally: Tally,
    /// Nobody can attack it, and it attacks nobody: at a port, and see [`State::truce`]. Right after
    /// it has cast off it is not attacked either, until it fires (E-080).
    pub shelter: bool,
    /// Its player wants to fight, where there is a [`State::truce`].
    pub armed: bool,
    /// The ship that last harmed it.
    pub struck_by: u32,
    /// Place and velocity at the start of the step.
    pub was: (Vec3, Vec3),
    /// The key for a decoy is still down.
    pub decoy_held: bool,
    /// Seconds spent loading the next missile and the next decoy.
    pub loading: (f64, f64),
    /// The team that has people on board of this ship, or on their way there; 0 for none. They do
    /// not fire at it.
    pub boarded: u32,
    /// Taken by its team, and nobody's own: one of them may sit down at its helm.
    pub prize: bool,
}

/// In [`Craft::firing`]: at nothing, straight ahead.
pub const AHEAD: u32 = u32::MAX;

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
            tubes: tubes(self.ship.class),
            stock: magazine(self.ship.class),
            ..fresh.crafts[0]
        };
        self.rest_mounts();
    }

    /// Turns the turrets to where they point when nothing is on: outwards.
    fn rest_mounts(&mut self) {
        let all = arsenal::layout(self.ship.class).mounts;
        self.mounts = [Vec3::new(1.0, 0.0, 0.0); MOUNTS];
        for (dir, mount) in self.mounts.iter_mut().zip(all) {
            *dir = mount.out;
        }
    }

    /// Missile tubes that still work.
    #[must_use]
    pub fn tubes_whole(&self) -> u32 {
        tubes(self.ship.class).saturating_sub(self.ship.damage.launchers.count_ones())
    }

    /// What the first turret that fires fires at, if anything.
    #[must_use]
    pub fn defending(&self) -> Option<u32> {
        self.firing.iter().copied().find(|&t| t != 0)
    }

    /// The tube the next missile leaves from, by its number.
    #[must_use]
    pub fn next_tube(&self) -> usize {
        let all = arsenal::layout(self.ship.class).launchers.len();
        let whole = (0..all).filter(|n| self.ship.damage.launchers >> n & 1 == 0);
        let spent = all.saturating_sub(self.tubes as usize);
        let count = (self.tubes_whole() as usize).max(1);
        whole.cycle().nth(spent % count).unwrap_or(0)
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
        ship.damage = Damage::default();
        ship.crew = Crew {
            told: ship.crew.told,
            dressed: ship.crew.dressed,
            ..Crew::default()
        };
        self.tubes = tubes(self.ship.class);
        self.stock = magazine(self.ship.class);
    }

    /// How far the next missile is loaded, 0 to 1; `None` if none is.
    #[must_use]
    pub fn tube_loading(&self) -> Option<f64> {
        let on = self.stock > 0 && self.tubes < self.tubes_whole();
        on.then(|| self.loading.0 / arsenal::layout(self.ship.class).loader.0)
    }

    /// Whoever has taken a ship brings its turrets, tubes and engines back to work, and shares
    /// their own missiles with it (E-065).
    pub(crate) fn revive(&mut self) {
        let d = &mut self.ship.damage;
        (d.engines, d.jets, d.mounts, d.launchers) = (0, 0, 0, 0);
        self.ship.crew = Crew {
            told: self.ship.crew.told,
            dressed: self.ship.crew.dressed,
            ..Crew::default()
        };
        self.ship.hull = self.ship.hull.max(PRIZE_HULL);
        self.ship.fuel.0 = self.ship.fuel.0.max(helm::TANK.0 / 2.0);
        self.tubes = self.tubes_whole();
        self.stock = self.stock.max(magazine(self.ship.class) / 2);
    }

    /// What the crew can do without a station: a share of the hull, the holes in the cabin, so
    /// many broken parts, engines first, a missile in every tube, and half a magazine from the
    /// supply. Whoever is hurt stays so.
    pub(crate) fn mend(&mut self, hull: f64, parts: u32) {
        let ship = &mut self.ship;
        ship.hull = (ship.hull + hull).min(1.0);
        let d = &mut ship.damage;
        (d.holes, d.air, d.leak) = (0.0, 1.0, 0.0);
        for _ in 0..parts {
            // The lowest bit that is set.
            let small = [&mut d.engines, &mut d.jets, &mut d.mounts];
            if let Some(bits) = small.into_iter().find(|b| **b != 0) {
                *bits &= *bits - 1;
            } else {
                d.launchers &= d.launchers.saturating_sub(1);
            }
        }
        self.ship.decoys = DECOYS;
        self.tubes = self.tubes_whole();
        let most = magazine(self.ship.class);
        self.stock = (self.stock + most / 2).min(most);
        self.loading = (0.0, 0.0);
    }

    /// Takes over what another ship has left.
    pub(crate) fn keep(&mut self, o: &Self) {
        let (ship, old) = (&mut self.ship, &o.ship);
        (ship.fuel, ship.hull, ship.decoys) = (old.fuel, old.hull, old.decoys);
        (self.tubes, self.stock) = (o.tubes, o.stock);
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

/// A civil vessel that somebody aims at (E-080); the others only stand in the way of shots.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Bystander {
    /// Its number, see [`Thing::id`].
    pub id: u32,
    /// What it is.
    pub kind: crate::civil::Kind,
    /// Place and velocity at the start of the step …
    pub was: (Vec3, Vec3),
    /// … and now.
    pub r: Vec3,
    /// See [`Bystander::r`].
    pub v: Vec3,
    /// Attitude.
    pub attitude: Attitude,
}

/// What a civil vessel has taken.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Harmed {
    /// Its number, see [`Thing::id`].
    pub id: u32,
    /// What is left of its hull, from 1; at 0 it is gone.
    pub hull: f64,
    /// When it was hit last.
    pub since: Seconds,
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
    /// How long it takes until there is another decoy. Infinite: only a station has more.
    pub reload: Seconds,
    /// What one sees of hits on the hulls.
    pub wear: Wear,
    /// The civil vessels that somebody aims at.
    pub bystanders: Vec<Bystander>,
    /// Civil vessels that were hit, until they are mended or replaced.
    pub harmed: Vec<Harmed>,
    /// Nobody is an enemy (the universe, E-049). Whoever is [`Craft::armed`] can be fired at by
    /// others who are, if they choose that ship.
    pub truce: bool,
    pub(crate) waves: Vec<Wave>,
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

/// Closer to straight up or down than this (sine of the angle) there is no level, see [`level`].
pub(crate) const LEVEL_ENDS: f64 = 0.35;

/// Up and right as the player sees them for this attitude under a sky in this direction: level where that has a meaning, and
/// never the other way round, so that a loop goes on over the top.
#[must_use]
pub fn level(attitude: Attitude, sky: Vec3) -> (Vec3, Vec3) {
    let nose = attitude.nose();
    let own_up = attitude.apply(Vec3::new(0.0, 1.0, 0.0));
    let up = sky - nose * nose.dot(sky);
    if up.norm() < LEVEL_ENDS {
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
            wear: Wear::default(),
            bystanders: Vec::new(),
            harmed: Vec::new(),
            truce: false,
            waves: Vec::new(),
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
        s.attack(id, &WAVES);
        s
    }

    /// One ship standing still, and nobody who wants anything from it: for flying with the lever.
    #[must_use]
    pub fn at_rest(seed: u32) -> Self {
        let mut s = Self::empty(seed);
        s.enter(1);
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
                spin: Vec3::ZERO,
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
                crew: Crew::default(),
                damage: Damage::default(),
            },
            outcome: Outcome::Fighting,
            rules: Rules::default(),
            around: Around::default(),
            defence: true,
            by_hand: false,
            target: 0,
            mounts: [Vec3::ZERO; MOUNTS],
            firing: [0; MOUNTS],
            tubes: 0,
            stock: 0,
            tally: Tally::default(),
            shelter: false,
            armed: false,
            struck_by: 0,
            was: (Vec3::ZERO, Vec3::ZERO),
            decoy_held: false,
            loading: (0.0, 0.0),
            boarded: 0,
            prize: false,
        });
        self.crafts.last_mut().expect("just added").rest_mounts();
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
        self.others(inputs, weightless, &Scenery::default());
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
        for b in &mut self.bystanders {
            go((&mut b.r, &mut b.v));
            go((&mut b.was.0, &mut b.was.1));
        }
        for h in &mut self.happenings {
            h.at = h.at + r;
        }
    }

    /// Everything but the ships' own motion, for one step. The ships have moved already and
    /// know where they were.
    pub(crate) fn others(&mut self, inputs: &[Controls], field: Field, scene: &Scenery) {
        self.steps += 1;
        for (i, craft) in self.crafts.iter_mut().enumerate() {
            craft.target = inputs.get(i).map_or(0, |c| c.target);
        }
        for craft in self.crafts.iter_mut().filter(|c| c.alive()) {
            condition::pass(&mut craft.ship);
        }
        self.load();
        self.raise_waves();
        self.drop_decoys(inputs, field);
        let mut fired = self.fly_drones(field);
        self.fly_missiles(field, scene);
        // Once both have moved: a step at 7.7 km/s is 128 m.
        self.guard_drones(&mut fired);
        self.fly_rounds(field, scene);
        self.rounds.extend(fired);
        if self.mirror {
            return;
        }
        let (crafts, now) = (&self.crafts, f64::from(self.steps) * STEP.0);
        self.wear.follow(now, |id| {
            let c = crafts.iter().find(|c| c.id == id);
            c.map(|c| c.ship.hull)
        });
        for i in 0..self.crafts.len() {
            self.crafts[i].by_hand = inputs.get(i).is_some_and(|c| c.fire);
            self.defend(i, scene);
        }
        for i in 0..self.crafts.len() {
            let c = &self.crafts[i];
            if c.ship.hull <= 0.0 {
                self.fall(i);
            } else if c.alive() && c.ship.crew.lost(arsenal::layout(c.ship.class).crew) {
                let (at, id, by) = (c.ship.r, c.id, c.struck_by);
                self.note(Happening::CrewOut, at, id, by);
                self.drop_out(i);
            }
        }
    }

    pub(crate) fn id(&mut self) -> u32 {
        self.next_id += 1;
        self.next_id - 1
    }

    pub(crate) fn note(&mut self, what: Happening, at: Vec3, to: u32, by: u32) {
        self.happenings.push(Event { what, at, to, by });
    }

    /// The tally of a ship, if it is still there.
    pub(crate) fn count(&mut self, id: u32, add: impl FnOnce(&mut Tally)) {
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

    /// Something has left its mark on ship `i`, in body axes.
    fn scar(&mut self, i: usize, mark: Mark, at: Vec3, way: Vec3, size: f64) {
        let c = &self.crafts[i];
        let scar = Scar {
            mark,
            at,
            way,
            size,
            since: self.time().0,
        };
        self.wear.add(c.id, c.ship.hull, scar);
    }

    /// The hull of ship `i` scrapes along something at `speed`; the `way` there in body axes.
    fn dent(&mut self, i: usize, at: Vec3, way: Vec3, speed: f64) {
        let size = (0.5 + (speed - RAM_FREE) * 0.08).min(3.0);
        self.scar(i, Mark::Dent, at, way, size);
    }

    /// Heat has taken `loss` of the hull of ship `i`, which flies along `way` (length 1).
    pub(crate) fn singe(&mut self, i: usize, loss: f64, way: Vec3) {
        if self.mirror {
            return;
        }
        let (since, c) = (self.time().0, &self.crafts[i]);
        let ahead = c.ship.attitude.inverse().apply(way);
        let at = wear::front(c.ship.class.target(), ahead);
        self.wear.singe(c.id, c.ship.hull, loss, at, since);
    }

    /// A ship is lost. Whoever harmed it last gets it counted.
    pub(crate) fn fall(&mut self, i: usize) {
        let c = &mut self.crafts[i];
        if c.outcome == Outcome::Lost {
            return;
        }
        c.ship.hull = 0.0;
        let (at, id, by) = (c.ship.r, c.id, c.struck_by);
        self.note(Happening::ShipDown, at, id, by);
        self.drop_out(i);
    }

    /// A ship is out of the fight, in one piece or not.
    fn drop_out(&mut self, i: usize) {
        let c = &mut self.crafts[i];
        c.ship.thrust = Vec3::ZERO;
        c.ship.engine = 0.0;
        c.firing = [0; MOUNTS];
        c.outcome = Outcome::Lost;
        let by = c.struck_by;
        self.count(by, |t| t.ships_down += 1);
    }

    /// Something that got as far as the hull of ship `i` at `at`, on its way along `way` (length
    /// 1), both in body axes: what it takes, and if it gets through, what it breaks inside.
    fn strike(&mut self, i: usize, at: Vec3, way: Vec3, blow: Blow, by: u32) {
        self.hurt(i, blow.harm, by);
        let (id, class) = (self.crafts[i].id, self.crafts[i].ship.class);
        let luck = self.rng.next_f64();
        let through = luck < blow.pierce || self.wear.open(id, at);
        // Splinters start inside: of them one only sees where they come out.
        if blow.harm > 0.0 {
            let mark = if through { Mark::Hole } else { Mark::Pock };
            self.scar(i, mark, at, way, blow.scar);
        }
        if !through {
            return;
        }
        if let Some(out) = skin(class, at, -way).filter(|o| (*o - at).dot(way) > 1.0)
            && (out - at).norm() < blow.depth
        {
            self.scar(i, Mark::Hole, out, way, blow.scar);
        }
        let c = &mut self.crafts[i];
        let harms = condition::pierce(&mut c.ship, at, way, blow, &mut self.rng);
        let (id, place) = (c.id, c.ship.r + c.ship.attitude.apply(at));
        let tubes = c.tubes_whole();
        c.tubes = c.tubes.min(tubes);
        for harm in harms {
            let what = match harm {
                Harm::Jet => Happening::JetOut,
                Harm::Engine => Happening::EngineOut,
                Harm::Mount => Happening::GunOut,
                Harm::Launcher => Happening::TubeOut,
                Harm::Tank => Happening::TankHit,
                Harm::Breach => Happening::Breach,
                Harm::Crew => Happening::CrewHit,
                Harm::Reactor => {
                    self.crafts[i].ship.hull = 0.0;
                    Happening::ReactorHit
                }
            };
            self.note(what, place, id, by);
        }
    }

    /// The warhead of a missile goes off at `at`, m, on its way along `way`: it takes its share of
    /// the hull, and its splinters go on inside in a cone.
    fn blast(&mut self, i: usize, at: Vec3, way: Vec3, by: u32) {
        self.hurt(i, MISSILE_DAMAGE, by);
        let ship = self.crafts[i].ship;
        let back = ship.attitude.inverse();
        // Where the hull begins on the way to its nearest part.
        let from = back.apply(at - ship.r);
        let near = ship.class.target().iter().min_by(|a, b| {
            let gap = |x: &Ball| (x.0 - from).norm() - x.1;
            gap(a).total_cmp(&gap(b))
        });
        let Some(&(middle, radius)) = near else {
            return;
        };
        let out = unit(from - middle);
        let skin = middle + out * radius.min((from - middle).norm());
        let ahead = unit(back.apply(way) - out * 1.5);
        self.scar(i, Mark::Crater, skin, ahead, CRATER);
        for _ in 0..SPLINTERS {
            let mut off = || self.rng.gauss() * 0.35;
            let way = unit(ahead + Vec3::new(off(), off(), off()));
            let start = skin + Vec3::new(off(), off(), off()) * 4.0;
            self.strike(i, start, way, Shot::Splinter.blow(), by);
        }
    }

    /// The loaders put missiles from the magazine into empty tubes; decoys come back where there
    /// is a supply of them.
    fn load(&mut self) {
        let takes = self.reload.0;
        for c in self.crafts.iter_mut().filter(|c| c.alive()) {
            let whole = c.tubes_whole();
            let loader = arsenal::layout(c.ship.class).loader.0;
            let left = if c.tubes < whole { c.stock } else { 0 };
            if turn_out(left > 0, loader, &mut c.loading.0) {
                c.tubes += 1;
                c.stock -= 1;
            }
            if turn_out(c.ship.decoys < DECOYS, takes, &mut c.loading.1) {
                c.ship.decoys += 1;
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
                            nose: -dir,
                            push: 0.0,
                            fuel: Kind::Seeker.make().fuel,
                            age: 0.0,
                            after: craft.id,
                            lock: Lock::Ship(craft.id),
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
                left: DECOY_LIFE,
                was: (r, v),
            });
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
                .map(|c| c.was)
                .or_else(|| self.bystander(id).map(|b| b.was)),
            Lock::Drone(id) => self.drones.iter().find(|d| d.id == id).map(|d| d.was),
            Lock::Decoy(id) => self.decoys.iter().find(|d| d.id == id).map(|d| d.was),
            Lock::Lost => None,
        }
    }

    fn fly_missiles(&mut self, field: Field, scene: &Scenery) {
        let mut all = std::mem::take(&mut self.missiles);
        all.retain_mut(|m| {
            let before = m.r;
            if !self.fly_missile(m, field) {
                return false;
            }
            // Whoever is on board steers round it.
            let Some(stop) = scene
                .stop(before, m.r, 0.0)
                .ok()
                .filter(|_| !m.kind.manned())
            else {
                return true;
            };
            let place = before + (m.r - before) * stop.share;
            self.hit(&stop, place, m.by, None);
            false
        });
        self.missiles = all;
    }

    /// How hot a ship looks from `from`: its hull, by its size, and the plume of its engine, which
    /// its own hull hides from ahead.
    fn glow(ship: &Ship, from: Vec3) -> f64 {
        let hull = libm::cbrt(ship.class.heft() * ship.class.heft());
        let ahead = unit(from - ship.r).dot(ship.attitude.nose());
        let seen = (1.1 - ahead).clamp(0.15, 1.0);
        hull * (1.0 + 6.0 * ship.engine / BOOST * seen)
    }

    /// Chance that a seeker at `from` that follows this ship changes over to a decoy at one look.
    /// A decoy is brighter than a ship with cold engines and no match for one at full thrust; it
    /// does not push, which gives it away beside one that does; and from close by a ship is no
    /// point any more but a shape.
    #[must_use]
    pub fn look(ship: &Ship, from: Vec3, decoy: &Decoy) -> f64 {
        let (to_ship, to_decoy) = (ship.r - from, decoy.r - from);
        let (far, d) = (to_ship.norm().max(1.0), to_decoy.norm().max(1.0));
        let apart = unit(to_ship).cross(unit(to_decoy)).norm();
        if to_ship.dot(to_decoy) < 0.0 || apart > LOOK_GATE {
            return 0.0;
        }
        let own = Self::glow(ship, from) / (far * far);
        let other = DECOY_GLOW * (decoy.left / 2.0).min(1.0) / (d * d);
        let calm = 1.0 - 0.7 * (ship.thrust.norm() / BOOST).min(1.0);
        let wide = ship.class.length() / far / LOOK_SHAPE;
        LOOK * other / (own + other) * calm / (1.0 + wide * wide)
    }

    /// A look of the seeker of a missile: whether it stays with what it follows.
    fn seek(&mut self, m: &mut Missile) {
        let due = (self.steps + m.id * 7).is_multiple_of(LOOK_BEAT);
        if self.mirror || !due || m.kind != Kind::Seeker {
            return;
        }
        let Some(i) = self.index(m.after).filter(|&i| {
            let c = &self.crafts[i];
            c.alive() && !c.shelter
        }) else {
            return;
        };
        let id = self.crafts[i].id;
        match m.lock {
            Lock::Ship(_) => {
                for d in &self.decoys {
                    let chance = Self::look(&self.crafts[i].ship, m.r, d);
                    if chance > 0.0 && self.rng.next_f64() < chance {
                        m.lock = Lock::Decoy(d.id);
                        let by = d.by;
                        self.note(Happening::Fooled, m.r, by, m.by);
                        return;
                    }
                }
            }
            Lock::Lost if m.fuel > 0.0 => {
                let ship = &self.crafts[i].ship;
                let comes = time_to_go(ship.r - m.r, ship.v - m.v).is_some();
                if comes && self.rng.next_f64() < LOOK_AGAIN {
                    m.lock = Lock::Ship(id);
                    self.note(Happening::Found, m.r, id, m.by);
                }
            }
            _ => {}
        }
    }

    /// Moves a missile; answers whether it is still there.
    fn fly_missile(&mut self, m: &mut Missile, field: Field) -> bool {
        let make = m.kind.make();
        m.age += STEP.0;
        let before = m.r;
        self.seek(m);
        let mut goal = self.followed(m.lock);
        let ship = self.index(m.after).map(|i| &self.crafts[i]);
        if m.kind == Kind::Seeker && ship.is_some_and(|c| c.boarded == m.team && m.team != 0) {
            // Own people are on board.
            goal = None;
        }
        if let Some(c) = ship.filter(|_| m.kind.manned() && goal.is_some()) {
            boarding::steer(m, make, c);
            let push = m.nose * m.push;
            drift(&mut m.r, &mut m.v, push + field(before));
            return m.age < make.life;
        }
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
            m.push = 0.0;
            if m.after == 0 && m.age >= make.light && m.fuel > 0.0 {
                // Sent after nobody: straight ahead, for as long as its engine burns.
                m.push = make.burn;
                m.fuel -= make.burn * STEP.0;
            }
            drift(&mut m.r, &mut m.v, m.nose * m.push + field(before));
            if m.after == 0 && self.met(m, before, make) {
                return false;
            }
            let gone = match self.index(m.after) {
                Some(i) => (self.crafts[i].ship.r - m.r).norm() > 6_000.0,
                // Who sent nobody after anybody sees it go.
                None => m.after != 0 && m.after < STATIONS,
            };
            return m.age < make.life && !gone;
        };
        let (to, rel) = (r - m.r, v - m.v);
        if m.age >= make.light {
            guide(m, make, to, rel);
        }
        let push = m.nose * m.push;
        drift(&mut m.r, &mut m.v, push + field(before));
        if self.met(m, before, make) {
            return false;
        }
        // Past it: only who can still turn round comes back.
        let past = to.dot(rel) > 0.0 && m.age > make.light + 2.0;
        if m.kind != Kind::Hunter && past && m.fuel < rel.norm() + 100.0 && !self.mirror {
            if let Lock::Ship(id) = m.lock {
                self.count(id, |t| t.missiles_dodged += 1);
                self.note(Happening::Dodged, m.r, id, m.by);
            }
            m.lock = Lock::Lost;
        }
        m.age < make.life
    }

    /// Whether a missile has reached what it follows, and what comes of it. Missiles do not hit
    /// by chance what they do not follow, but for those that follow nothing from the start.
    fn met(&mut self, m: &Missile, before: Vec3, make: &Make) -> bool {
        let lock = match m.lock {
            Lock::Lost if m.after == 0 => {
                let met = self.crafts.iter().find(|c| {
                    let near = |(a, b, radius): (Vec3, Vec3, f64)| {
                        sweeps(before - a, m.r - b, make.fuse + radius)
                    };
                    c.id != m.by && c.alive() && !c.shelter && c.hull().any(near)
                });
                met.map_or(Lock::Lost, |c| Lock::Ship(c.id))
            }
            lock => lock,
        };
        match lock {
            Lock::Ship(id) if id >= STATIONS => return self.met_bystander(id, m, before, make),
            Lock::Ship(id) => {
                let Some(i) = self.index(id) else {
                    return false;
                };
                let near = |(a, b, radius): (Vec3, Vec3, f64)| {
                    sweeps(before - a, m.r - b, make.fuse + radius)
                };
                if !self.crafts[i].hull().any(near) {
                    return false;
                }
                if !self.mirror {
                    self.count(id, |t| t.missiles_hit += 1);
                    self.note(Happening::MissileHit, m.r, id, m.by);
                    let way = unit(m.v - self.crafts[i].ship.v);
                    // Between two steps it flies far; it goes off where it came near.
                    let at = self.nearest_point(i, before, m.r);
                    self.blast(i, at, way, m.by);
                }
            }
            Lock::Drone(id) => {
                let Some(i) = self.drones.iter().position(|d| d.id == id) else {
                    return false;
                };
                let d = self.drones[i];
                if !sweeps(before - d.was.0, m.r - d.r, make.fuse) {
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

    /// The same for a civil vessel.
    fn met_bystander(&mut self, id: u32, m: &Missile, before: Vec3, make: &Make) -> bool {
        let Some(b) = self.bystander(id).copied() else {
            return false;
        };
        let near = |part: &&Ball| {
            let off = b.attitude.apply(part.0);
            sweeps(before - b.was.0 - off, m.r - b.r - off, make.fuse + part.1)
        };
        let Some(&(middle, radius)) = b.kind.hull().iter().find(near) else {
            return false;
        };
        let back = b.attitude.inverse();
        // It goes off on the side it came from.
        let out = unit(back.apply(before - b.was.0) - middle);
        let stop = Stop {
            thing: Thing::of(id),
            share: 1.0,
            at: middle + out * radius,
            way: back.apply(unit(m.v - b.v)),
        };
        self.hit(&stop, m.r, m.by, None);
        true
    }

    fn bystander(&self, id: u32) -> Option<&Bystander> {
        self.bystanders.iter().find(|b| b.id == id)
    }

    /// Where on its way from `before` to `after` in this step something came nearest to ship `i`.
    fn nearest_point(&self, i: usize, before: Vec3, after: Vec3) -> Vec3 {
        let c = &self.crafts[i];
        let (a, b) = (before - c.was.0, after - c.ship.r);
        let gap = |x: Vec3| {
            let parts = c.ship.class.target().iter();
            parts
                .map(|p| (c.ship.attitude.apply(p.0) - x).norm() - p.1)
                .fold(f64::INFINITY, f64::min)
        };
        let way = (0..=8).map(|k| a + (b - a) * (f64::from(k) / 8.0));
        let near = way.min_by(|x, y| gap(*x).total_cmp(&gap(*y))).unwrap_or(b);
        c.ship.r + near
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
        // Never done with the pause between two bursts.
        d.gun = f64::INFINITY;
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
        a.team != b.team && b.alive() && !b.shelter && b.boarded != a.team
    }

    /// Whether ship `by` may fire at ship `i` if its player has chosen that one.
    fn fair_game(&self, by: usize, i: usize) -> bool {
        let b = &self.crafts[i];
        self.foe(by, i) || (self.truce && by != i && b.armed && b.alive() && !b.shelter)
    }

    /// Whether this missile is after the side of ship `i`.
    #[must_use]
    pub fn hunts(&self, i: usize, m: &Missile) -> bool {
        let c = &self.crafts[i];
        m.team != c.team || (self.truce && m.by != c.id && m.after == c.id)
    }

    /// Whether ship `i` can send a guided missile after this drone, ship or civil vessel now; 0:
    /// straight ahead, after nobody.
    #[must_use]
    pub fn can_launch(&self, i: usize, target: u32) -> bool {
        let c = &self.crafts[i];
        let ship = |j: usize| {
            self.fair_game(i, j) && (self.crafts[j].ship.r - c.ship.r).norm() < LAUNCH_RANGE
        };
        let near = |b: &Bystander| (b.r - c.ship.r).norm() < LAUNCH_RANGE;
        c.tubes > 0
            && c.alive()
            && (target == 0
                || self.drones.iter().any(|d| d.id == target)
                || self.index(target).is_some_and(ship)
                || self.bystander(target).is_some_and(near))
    }

    /// Everything ship `i` can send a guided missile after now: enemies, and what its player has
    /// chosen, whoever that is.
    #[must_use]
    pub fn targets(&self, i: usize) -> Vec<u32> {
        let drones = self.drones.iter().map(|d| d.id);
        drones
            .chain(self.crafts.iter().map(|c| c.id))
            .filter(|&id| self.index(id).is_none_or(|k| self.foe(i, k)))
            .chain(Some(self.crafts[i].target).filter(|&t| t != 0 && !self.hostile(i, t)))
            .filter(|&id| self.can_launch(i, id))
            .collect()
    }

    /// Whether this is a drone or an enemy of ship `i`.
    fn hostile(&self, i: usize, id: u32) -> bool {
        self.drones.iter().any(|d| d.id == id) || self.index(id).is_some_and(|k| self.foe(i, k))
    }

    /// Sends a guided missile after a drone or ship. Nothing happens if [`State::can_launch`]
    /// says no.
    pub fn launch(&mut self, i: usize, target: u32) {
        if !self.can_launch(i, target) {
            return;
        }
        let tube = self.crafts[i].next_tube();
        self.crafts[i].tubes -= 1;
        if self.mirror {
            return;
        }
        let c = self.crafts[i];
        let s = c.ship;
        let id = self.id();
        // Pushed out of its tube, with whatever the turning of the ship adds there.
        let tube = arsenal::layout(s.class).launchers[tube];
        let out = s.attitude.apply(tube.out);
        let swing = s.attitude.apply(s.rate.cross(tube.at));
        let r = s.r + s.attitude.apply(tube.at);
        let manned = !self.drones.iter().any(|d| d.id == target);
        let kind = if manned { Kind::Seeker } else { Kind::Hunter };
        self.missiles.push(Missile {
            id,
            by: c.id,
            team: c.team,
            kind,
            r,
            v: s.v + out * EJECTION + swing,
            nose: out,
            push: 0.0,
            fuel: kind.make().fuel,
            age: 0.0,
            after: target,
            lock: if target == 0 {
                Lock::Lost
            } else if manned {
                Lock::Ship(target)
            } else {
                Lock::Drone(target)
            },
        });
        if manned {
            self.note(Happening::MissilesLaunched, r, target, c.id);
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
                    shot: Shot::Shell,
                    many: 1,
                    r: d.r + d.nose * 15.0,
                    v: d.v + unit(d.nose + off) * DRONE_ROUND_SPEED,
                    grow: 0.0,
                    age: 0.0,
                    left: 2.6,
                    clear: 0.0,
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

    /// The turrets of the drones, against the missile that is nearest to them of those that follow
    /// them; adds the rounds they fire.
    fn guard_drones(&mut self, fired: &mut Vec<Round>) {
        if self.mirror {
            return;
        }
        for d in &self.drones {
            if d.gun.is_infinite() || !(self.steps + 5 * d.id).is_multiple_of(GUN_BEAT) {
                continue;
            }
            let far = |m: &&Missile| (m.r - d.r).norm();
            let next = (self.missiles.iter())
                .filter(|m| m.lock == Lock::Drone(d.id) && far(m) < DRONE_GUARD)
                .min_by(|a, b| far(a).total_cmp(&far(b)));
            let Some((way, t)) = next.and_then(|m| lead(m.r - d.r, m.v - d.v, GUN_SPEED)) else {
                continue;
            };
            let mut off = || self.rng.gauss() * DRONE_LAY;
            let way = unit(unit(way) + Vec3::new(off(), off(), off()));
            fired.push(Round {
                by: 0,
                team: 0,
                shot: Shot::Slug,
                many: DRONE_ROUNDS,
                r: d.r,
                v: d.v + way * GUN_SPEED,
                grow: GUN_SPREAD * GUN_SPEED,
                age: 0.0,
                left: t + 0.3,
                clear: 0.0,
            });
        }
    }

    /// What ship `i`'s point defence should fire at by itself, in this order: number, place,
    /// velocity. Missiles after the own side, soonest first, then drones and ships close by.
    fn dangers(&self, i: usize) -> Vec<(u32, Vec3, Vec3)> {
        let craft = &self.crafts[i];
        let ship = &craft.ship;
        let far = |r: Vec3| (r - ship.r).norm();
        let mine = |id: u32| {
            let k = self.index(id);
            k.is_some_and(|k| k == i || (!self.truce && self.crafts[k].team == craft.team))
        };
        let mut missiles: Vec<_> = self
            .missiles
            .iter()
            .filter(|m| {
                self.hunts(i, m)
                    && matches!(m.lock, Lock::Ship(id) if mine(id))
                    && far(m.r) < DEFENCE_RANGE
            })
            .map(|m| {
                let left = time_to_go(m.r - ship.r, m.v - ship.v).unwrap_or(60.0);
                (left, (m.id, m.r, m.v))
            })
            .collect();
        missiles.sort_by(|a, b| a.0.total_cmp(&b.0));
        let mut rest: Vec<_> = self
            .drones
            .iter()
            .filter(|d| far(d.r) < DRONE_RANGE)
            .map(|d| (d.id, d.r, d.v))
            .chain(
                (0..self.crafts.len())
                    .filter(|&k| !craft.shelter && ship.heat < SPARE && self.foe(i, k))
                    .map(|k| &self.crafts[k])
                    .filter(|c| far(c.ship.r) < CLOSE_RANGE)
                    .map(|c| (c.id, c.ship.r, c.ship.v)),
            )
            .collect();
        rest.sort_by(|a, b| far(a.1).total_cmp(&far(b.1)));
        missiles.into_iter().map(|m| m.1).chain(rest).collect()
    }

    /// The turrets of ship `i`: each picks a target it can see, swings there and fires. The
    /// soonest missile gets all of them; if several come, they share out, two turrets each.
    fn defend(&mut self, i: usize, scene: &Scenery) {
        let dt = STEP.0;
        let craft = self.crafts[i];
        self.crafts[i].firing = [0; MOUNTS];
        if !craft.alive() {
            return;
        }
        let ship = craft.ship;
        let back = ship.attitude.inverse();
        let dangers = if craft.defence && !ship.overheated && !craft.by_hand {
            self.dangers(i)
        } else {
            Vec::new()
        };
        let by_hand = craft.by_hand && !ship.overheated && !craft.shelter;
        let hand = self.aim(i).filter(|_| by_hand);
        // Way to where a round meets it, in body axes, and how long it flies.
        let meet = |at: Vec3, r: Vec3, v: Vec3| {
            let from = ship.r + ship.attitude.apply(at);
            lead(r - from, v - ship.v, GUN_SPEED).map(|(p, t)| (back.apply(unit(p)), t))
        };
        let bears = |out: Vec3, way: Vec3| bears(&ship, out, way);
        let arsenal::Layout { mounts, rate, .. } = *arsenal::layout(ship.class);
        // A pod with boarders that was chosen gets everything there is.
        let pods: Vec<u32> = (self.missiles.iter())
            .filter(|m| self.boards(i, m))
            .map(|m| m.id)
            .collect();
        let first = pods.iter().copied().find(|&id| id == craft.target);
        let mut taken: Vec<u32> = vec![0; dangers.len()];
        let mut at_work = 0.0;
        let mut whole = 0.0;
        // A hurt gunner lays badly.
        let lay = GUN_LAY * (2.0 - ship.crew.able(arsenal::layout(ship.class).crew));
        for (k, mount) in mounts.iter().enumerate() {
            if ship.damage.mounts >> k & 1 == 1 {
                continue;
            }
            whole += 1.0;
            let goal = if by_hand {
                match &hand {
                    Some(a) => meet(mount.at, a.r, a.v).map(|(way, t)| (a.id, way, t)),
                    None => Some((AHEAD, Vec3::new(1.0, 0.0, 0.0), 1.5)),
                }
                .filter(|g| bears(mount.out, g.1))
            } else {
                let seen = dangers.iter().enumerate().filter_map(|(n, d)| {
                    let (way, t) = meet(mount.at, d.1, d.2)?;
                    bears(mount.out, way).then_some((n, d.0, way, t))
                });
                // Two on each, and what is left over on the soonest.
                let next = seen
                    // By itself a ship spares one turret for a pod: seekers are quicker.
                    .filter(|(n, id, ..)| {
                        Some(*id) == first || taken[*n] == 0 || !pods.contains(id)
                    })
                    .min_by_key(|(n, id, ..)| {
                        let round = taken[*n] / 2;
                        (Some(*id) != first, round, *n)
                    });
                next.map(|(n, id, way, t)| {
                    taken[n] += 1;
                    (id, way, t)
                })
            };
            let Some((id, way, t)) = goal else {
                continue;
            };
            let dir = &mut self.crafts[i].mounts[k];
            *dir = swing(*dir, way, GUN_SLEW * dt);
            if dir.dot(way) < 0.999_99 {
                continue;
            }
            self.crafts[i].firing[k] = id;
            at_work += 1.0;
            let beat = GUN_BEAT * (1 + (t / LONG_SHOT) as u32);
            if !(self.steps + 5 * k as u32).is_multiple_of(beat) {
                continue;
            }
            // Whoever aims by hand sees to it who stands there.
            let from = ship.r + ship.attitude.apply(mount.at);
            let there = from + ship.attitude.apply(way) * (GUN_SPEED * t);
            if !by_hand && !self.free_line(i, from, there, scene) {
                continue;
            }
            let mut off = || self.rng.gauss() * lay;
            let off = Vec3::new(off(), off(), off());
            let aim = ship.attitude.apply(unit(way + off));
            self.rounds.push(Round {
                by: craft.id,
                team: craft.team,
                shot: Shot::Slug,
                many: (GUN_RATE * rate * f64::from(beat) * dt + 0.5) as u32,
                r: ship.r + ship.attitude.apply(mount.at),
                v: ship.v + aim * GUN_SPEED,
                grow: GUN_SPREAD * GUN_SPEED,
                age: 0.0,
                left: t + (0.2 * t).max(0.6),
                clear: 0.0,
            });
        }
        let c = &mut self.crafts[i];
        let warming = if at_work > 0.0 {
            0.03 + 0.07 * at_work / whole
        } else {
            -0.12
        };
        c.ship.heat = (c.ship.heat + warming * dt).clamp(0.0, 1.0);
        if c.ship.heat >= 1.0 {
            c.ship.overheated = true;
        } else if c.ship.heat < 0.6 {
            c.ship.overheated = false;
        }
    }

    /// Where the thing with this number is, and how fast.
    #[must_use]
    pub fn place(&self, id: u32) -> Option<(Vec3, Vec3)> {
        let missile = self.missiles.iter().find(|m| m.id == id);
        let drone = || self.drones.iter().find(|d| d.id == id).map(|d| (d.r, d.v));
        let ship = || {
            self.index(id)
                .map(|k| (self.crafts[k].ship.r, self.crafts[k].ship.v))
        };
        let bystander = || self.bystander(id).map(|b| (b.r, b.v));
        let all = missile.map(|m| (m.r, m.v)).or_else(drone).or_else(ship);
        all.or_else(bystander)
    }

    /// The turrets of ship `i`: where each points (body axes), and whether it fires. A
    /// [`State::mirror`] knows only what they fire at.
    pub fn turrets(&self, i: usize) -> impl Iterator<Item = (Vec3, bool)> + '_ {
        let c = &self.crafts[i];
        let back = c.ship.attitude.inverse();
        let mounts = arsenal::layout(c.ship.class).mounts.iter().enumerate();
        mounts.map(move |(k, mount)| {
            let from = c.ship.r + c.ship.attitude.apply(mount.at);
            let way = match c.firing[k] {
                _ if !self.mirror => c.mounts[k],
                0 => mount.out,
                AHEAD => Vec3::new(1.0, 0.0, 0.0),
                id => self
                    .place(id)
                    .and_then(|(r, v)| lead(r - from, v - c.ship.v, GUN_SPEED))
                    .map_or(mount.out, |(p, _)| back.apply(unit(p))),
            };
            (way, c.firing[k] != 0)
        })
    }

    /// Where the target of a ship's point defence is.
    #[must_use]
    pub fn defended(&self, i: usize) -> Option<Vec3> {
        self.place(self.crafts[i].defending()?).map(|p| p.0)
    }

    fn bury(&mut self, i: usize, by: u32) {
        if self.drones[i].armour <= 0.0 {
            let d = self.drones.remove(i);
            self.count(by, |t| t.drones_down += 1);
            self.note(Happening::DroneDown, d.r, 0, by);
        }
    }

    /// What the point defence of ship `i` fires at by hand: what has been chosen
    /// ([`Controls::target`]), else what is nearest to the nose.
    #[must_use]
    pub fn aim(&self, i: usize) -> Option<Aim> {
        let chosen = self.crafts[i].target;
        self.aims(i)
            .find(|a| a.id == chosen)
            .or_else(|| self.aim_ahead(i, f64::INFINITY))
    }

    /// The drone or ship of another team nearest to the nose of ship `i`, of those that rounds
    /// meet within `reach`, m.
    #[must_use]
    pub fn aim_ahead(&self, i: usize, reach: f64) -> Option<Aim> {
        let ship = &self.crafts[i].ship;
        let nose = ship.attitude.nose();
        self.aims(i)
            .filter(|a| (a.r - ship.r + (a.v - ship.v) * a.after).norm() < reach)
            .max_by(|a, b| a.dir.dot(nose).total_cmp(&b.dir.dot(nose)))
    }

    /// Whether this is a pod or suit of another team on its way to the team of ship `i` (E-065).
    #[must_use]
    pub fn boards(&self, i: usize, m: &Missile) -> bool {
        let team = self.crafts[i].team;
        let ours = |id: u32| self.index(id).is_some_and(|k| self.crafts[k].team == team);
        m.kind.manned() && m.team != team && matches!(m.lock, Lock::Ship(id) if ours(id))
    }

    /// Everything the guns of ship `i` could fire at by hand.
    fn aims(&self, i: usize) -> impl Iterator<Item = Aim> + '_ {
        let c = &self.crafts[i];
        let s = &c.ship;
        let back = s.attitude.inverse();
        let mounts = arsenal::layout(s.class).mounts;
        let drones = self.drones.iter().map(|d| (d.id, d.r, d.v, None));
        let coming = self.missiles.iter();
        let pods = coming.filter(move |m| self.boards(i, m));
        let drones = drones.chain(pods.map(|m| (m.id, m.r, m.v, None)));
        let ships = (0..self.crafts.len())
            .filter(move |&k| {
                let chosen = self.crafts[k].id == self.crafts[i].target;
                self.foe(i, k) || (chosen && self.fair_game(i, k))
            })
            .map(|k| &self.crafts[k])
            .map(|c| (c.id, c.ship.r, c.ship.v, Some(&c.ship)));
        // Nobody fires at those by accident.
        let chosen = self.bystanders.iter().filter(move |b| b.id == c.target);
        let ships = ships.chain(chosen.map(|b| (b.id, b.r, b.v, None)));
        drones.chain(ships).filter_map(move |(id, r, v, ship)| {
            let (p, after) = lead(r - s.r, v - s.v, GUN_SPEED)?;
            let dir = unit(p);
            let way = back.apply(dir);
            Some(Aim {
                id,
                r,
                v,
                dir,
                after,
                ready: (mounts.iter().enumerate())
                    .any(|(k, m)| s.damage.mounts >> k & 1 == 0 && bears(s, m.out, way)),
                chance: chance(ship, dir, after),
            })
        })
    }

    fn fly_rounds(&mut self, field: Field, scene: &Scenery) {
        let mut all = std::mem::take(&mut self.rounds);
        all.retain_mut(|p| self.fly_round(p, field, scene));
        // Debris of missiles shot down just now.
        all.append(&mut self.rounds);
        self.rounds = all;
    }

    /// Moves a bundle of rounds; answers whether any of it is still there.
    fn fly_round(&mut self, p: &mut Round, field: Field, scene: &Scenery) -> bool {
        let before = p.r;
        let fall = field(p.r);
        drift(&mut p.r, &mut p.v, fall);
        p.left -= STEP.0;
        p.age += STEP.0;
        let sigma = p.grow * p.age;
        // Where the middle of the bundle passes something in this step: how far off, and which way
        // it goes. Everything about the hit is decided at that moment.
        let after = p.r;
        let passes = |was: Vec3, now: Vec3| {
            let (a, b) = (before - was, after - now);
            let way = b - a;
            let (from, to) = (a.dot(way), b.dot(way));
            (from < 0.0 && to >= 0.0).then(|| (a - way * (from / way.dot(way)), unit(way)))
        };
        for i in 0..self.crafts.len() {
            let c = self.crafts[i];
            // Drones and debris have no side, 0, as a ship has none on board that nobody has boarded.
            let held = p.team != 0 && c.boarded == p.team;
            // Those of its own side are in the way like all others, but whoever fired it.
            let own = c.id == p.by || (p.team == 0 && c.team == 0);
            if own || !c.alive() || c.shelter || held {
                continue;
            }
            let Some((off, way)) = passes(c.was.0, c.ship.r) else {
                continue;
            };
            if off.norm() > c.ship.class.length() / 2.0 + 10.0 + 4.0 * sigma {
                continue;
            }
            let back = c.ship.attitude.inverse();
            let (off, way) = (back.apply(off), back.apply(way));
            let a = unit(way.cross(if way.x.abs() < 0.9 {
                Vec3::new(1.0, 0.0, 0.0)
            } else {
                Vec3::new(0.0, 1.0, 0.0)
            }));
            let b = way.cross(a);
            let mut first = None;
            for _ in 0..p.many {
                let at = if sigma > 0.0 && !self.mirror {
                    off + a * (self.rng.gauss() * sigma) + b * (self.rng.gauss() * sigma)
                } else {
                    off
                };
                let Some(at) = skin(c.ship.class, at, way) else {
                    continue;
                };
                first = first.or(Some(at));
                p.many -= 1;
                if !self.mirror {
                    self.strike(i, at, way, p.shot.blow(), p.by);
                }
            }
            if let Some(at) = first.filter(|_| !self.mirror) {
                let at = c.ship.r + c.ship.attitude.apply(at);
                self.note(Happening::RoundHit, at, c.id, p.by);
            }
        }
        if (p.team != 0 || p.shot == Shot::Slug) && !self.mirror {
            self.graze(p, sigma, passes);
        }
        if p.many > 0 {
            p.clear -= (after - before).norm();
            match scene.stop(before, after, p.clear) {
                Ok(stop) => {
                    let way = before + (after - before) * stop.share;
                    self.hit(&stop, way, p.by, Some((p.shot.blow(), p.many)));
                    return false;
                }
                Err(room) => p.clear = room,
            }
        }
        p.many > 0 && p.left > 0.0
    }

    /// Something ended at a station or a civil vessel, `place` in the fight: so many rounds, or a
    /// warhead.
    fn hit(&mut self, stop: &Stop, place: Vec3, by: u32, rounds: Option<(Blow, u32)>) {
        if self.mirror {
            return;
        }
        let id = stop.thing.map_or(0, crate::scenery::Thing::id);
        let (what, size, pierce, harm) = match rounds {
            None => (Happening::MissileHit, CRATER, 1.0, MISSILE_DAMAGE),
            Some((b, many)) => {
                let harm = b.harm * f64::from(many);
                (Happening::RoundHit, b.scar, b.pierce, harm)
            }
        };
        self.note(what, place, id, by);
        if id == 0 {
            return;
        }
        let mark = if rounds.is_none() {
            Mark::Crater
        } else if self.rng.next_f64() < pierce || self.wear.open(id, stop.at) {
            Mark::Hole
        } else {
            Mark::Pock
        };
        let scar = Scar {
            mark,
            at: stop.at,
            way: stop.way,
            size,
            since: self.time().0,
        };
        self.wear.add(id, 1.0, scar);
        self.harm_vessel(id, harm, place, by);
    }

    /// A civil vessel loses so much of its hull. Nobody is credited with its end.
    fn harm_vessel(&mut self, id: u32, harm: f64, place: Vec3, by: u32) {
        let now = self.time();
        let at = self.harmed.iter().position(|h| h.id == id);
        let Some(n) = at.or_else(|| {
            (id >= VESSELS).then(|| {
                self.harmed.push(Harmed {
                    id,
                    hull: 1.0,
                    since: now,
                });
                self.harmed.len() - 1
            })
        }) else {
            return;
        };
        let h = &mut self.harmed[n];
        let stood = h.hull > 0.0;
        h.hull -= harm;
        h.since = now;
        if stood && h.hull <= 0.0 {
            h.hull = 0.0;
            self.note(Happening::ShipDown, place, id, by);
        }
    }

    /// What is left of the hull of a civil vessel; at 0 it was destroyed.
    #[must_use]
    pub fn vessel_hull(&self, id: u32) -> f64 {
        let hit = self.harmed.iter().find(|h| h.id == id);
        hit.map_or(1.0, |h| h.hull)
    }

    /// Whether ship `i` can fire from `from` at something at `to` without hitting a station, a
    /// civil vessel or its own side.
    #[must_use]
    pub fn free_line(&self, i: usize, from: Vec3, to: Vec3, scene: &Scenery) -> bool {
        let me = &self.crafts[i];
        let way = to - from;
        let long = way.norm().max(1e-9);
        let ours = |c: &&Craft| c.id != me.id && c.team == me.team && c.alive() && !c.shelter;
        let in_line = |c: &Craft| {
            c.ship.class.hull().iter().any(|b| {
                let at = c.ship.r + c.ship.attitude.apply(b.0) - from;
                let along = at.dot(way) / long;
                let off = (at.dot(at) - along * along).max(0.0).sqrt();
                // What misses goes on behind the target.
                along > 0.0 && along < long + 300.0 && off < b.1 + LINE + 2.0 * GUN_SPREAD * along
            })
        };
        !self.crafts.iter().filter(ours).any(in_line) && scene.sees(from, to, LINE)
    }

    /// Whether a bundle meets missiles or drones.
    fn graze(
        &mut self,
        p: &mut Round,
        sigma: f64,
        passes: impl Fn(Vec3, Vec3) -> Option<(Vec3, Vec3)>,
    ) {
        let hits = |rng: &mut Rng, off: Vec3, radius: f64, many: u32| {
            let one = hit_chance(off.norm(), radius, sigma);
            (0..if one > 0.0 { many } else { 0 })
                .filter(|_| rng.next_f64() < one)
                .count() as u32
        };
        for k in (0..self.drones.len()).rev().filter(|_| p.team != 0) {
            let d = self.drones[k];
            let Some((off, _)) = passes(d.was.0, d.r) else {
                continue;
            };
            let n = hits(&mut self.rng, off, DRONE_RADIUS, p.many);
            if n > 0 {
                p.many -= n;
                self.drones[k].armour -= f64::from(n) / DRONE_ARMOUR;
                self.note(Happening::Struck, d.r, 0, p.by);
                self.bury(k, p.by);
            }
        }
        for k in (0..self.missiles.len()).rev() {
            let m = self.missiles[k];
            // Where it was at the start of the step: its own push matters less than a centimetre.
            if m.team == p.team && (!self.truce || m.by == p.by) {
                continue;
            }
            let Some((off, _)) = passes(m.r - m.v * STEP.0, m.r) else {
                continue;
            };
            let make = m.kind.make();
            let n = hits(&mut self.rng, off, make.radius, p.many);
            p.many -= n;
            if (0..n).any(|_| self.rng.next_f64() < make.frail) {
                self.missiles.remove(k);
                self.count(p.by, |t| t.missiles_down += 1);
                self.note(Happening::MissileDown, m.r, p.by, m.by);
                self.rounds.push(Round {
                    by: m.by,
                    team: m.team,
                    shot: Shot::Debris,
                    many: DEBRIS.0,
                    r: m.r,
                    v: m.v,
                    grow: DEBRIS.1,
                    age: 0.0,
                    left: 3.0,
                    clear: 0.0,
                });
            }
        }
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
                    .flat_map(|x| b.hull().map(move |y| (x, y)))
                    .map(|(x, y)| ((x, y), x.2 + y.2 - (x.1 - y.1).norm()))
                    .max_by(|x, y| x.1.total_cmp(&y.1));
                let Some(((x, y), deep)) = deepest.filter(|d| d.1 > 0.0) else {
                    continue;
                };
                let out = unit(x.1 - y.1);
                // Where they meet, on either hull.
                let on = |s: &Ship, ball: (Vec3, Vec3, f64), way: Vec3| {
                    let back = s.attitude.inverse();
                    (back.apply(ball.1 - s.r + way * ball.2), back.apply(way))
                };
                let (here, there) = (on(&a.ship, x, -out), on(&b.ship, y, out));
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
                    self.dent(i, here.0, here.1, speed);
                    self.dent(j, there.0, there.1, speed);
                    self.hurt(i, harm, ib);
                    self.hurt(j, harm, ia);
                    self.note(Happening::Rammed, at, ia, ib);
                    self.note(Happening::Rammed, at, ib, ia);
                }
            }
        }
    }

    /// Ship `i` has run into something at `speed` that gives no way; where it lies as seen from the
    /// ship, in body axes, length 1.
    pub(crate) fn bump(&mut self, i: usize, speed: f64, way: Vec3) {
        if !self.mirror && speed > RAM_FREE {
            let at = wear::front(self.crafts[i].ship.class.hull(), way);
            self.dent(i, at, way, speed);
            self.hurt(i, (speed - RAM_FREE) * RAM_DAMAGE, 0);
            let (at, id) = (self.crafts[i].ship.r, self.crafts[i].id);
            self.note(Happening::Rammed, at, id, 0);
        }
    }
}

/// What the point defence is aimed at by hand.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Aim {
    /// Its number.
    pub id: u32,
    /// Where it is, m.
    pub r: Vec3,
    /// Its velocity, m/s.
    pub v: Vec3,
    /// Where to shoot so that rounds and target meet, length 1.
    pub dir: Vec3,
    /// How long a round flies until then, s.
    pub after: f64,
    /// At least one turret can turn there.
    pub ready: bool,
    /// Share of the rounds that would hit, if it goes on as it does now.
    pub chance: f64,
}

/// Whether a turret that looks along `out` can fire along `way` (both in body axes, length 1): not
/// through the hull, and not into the flame of the own engine.
fn bears(ship: &Ship, out: Vec3, way: Vec3) -> bool {
    way.dot(out) > libm::cos(GUN_FIELD) && (ship.engine < 1.0 || -way.x < libm::cos(BLIND_ANGLE))
}

/// Share of rounds that hit after flying for `t`: a drone if there is no ship. The target goes
/// on pushing meanwhile, so the bell curve no longer lies over its middle.
fn chance(ship: Option<&Ship>, way: Vec3, t: f64) -> f64 {
    let sigma = (GUN_SPREAD * GUN_SPREAD + GUN_LAY * GUN_LAY).sqrt() * GUN_SPEED * t;
    let Some(ship) = ship else {
        return hit_chance(0.0, DRONE_RADIUS, sigma);
    };
    let gone = ship.attitude.apply(ship.thrust) * (t * t / 2.0);
    // Several balls side by side: whoever misses one may still hit the next.
    let missed: f64 = ship
        .class
        .target()
        .iter()
        .map(|&(at, radius)| {
            let at = ship.attitude.apply(at) + gone;
            let off = (at - way * at.dot(way)).norm();
            // Balls overlap from end to end, so each counts with half of its width.
            1.0 - hit_chance(off, radius * 0.8, sigma)
        })
        .product();
    1.0 - missed
}

/// Where a line through `at` along `way` (length 1), in body axes, first meets the hull.
fn skin(class: Class, at: Vec3, way: Vec3) -> Option<Vec3> {
    let first = class
        .hull()
        .iter()
        .filter_map(|&(middle, radius)| {
            let to = middle - at;
            let along = to.dot(way);
            let off = to.dot(to) - along * along;
            (off < radius * radius).then(|| along - (radius * radius - off).sqrt())
        })
        .min_by(f64::total_cmp)?;
    Some(at + way * first)
}

/// Turns a missile and lights its engine, one step. `to` is the way to its target, `rel` how that
/// moves against it.
fn guide(m: &mut Missile, make: &Make, to: Vec3, rel: Vec3) {
    let dt = STEP.0;
    let far = to.norm().max(1.0);
    let los = to / far;
    let closing = -rel.dot(los);
    let left = far / closing.max(1.0);
    let spare = m.fuel > make.fuel * make.reserve;
    let want = if closing < 150.0 {
        // Fresh out of the tube, or carried past: first take on the right course.
        at_most(los * 250.0 + rel, 250.0) * (make.burn / 100.0)
    } else {
        // Proportional navigation, N = 4: turn as fast as the bearing drifts.
        let bearing = to.cross(rel) / (far * far);
        let across = rel.cross(bearing) * 4.0;
        let mut want = across;
        if spare {
            // As much ahead as the engine has left over.
            let n = across.norm().min(make.burn);
            want = at_most(across, n) + los * (make.burn * make.burn - n * n).sqrt();
        }
        if (WEAVE_END..WEAVE_TIME).contains(&left) && make.weave > 0.0 {
            let turn = 2.0 * PI * m.age / WEAVE_TURN + f64::from(m.id);
            let a = unit(los.cross(if los.y.abs() < 0.9 {
                Vec3::new(0.0, 1.0, 0.0)
            } else {
                Vec3::new(1.0, 0.0, 0.0)
            }));
            let b = los.cross(a);
            want = want + (a * libm::cos(turn) + b * libm::sin(turn)) * make.weave;
        }
        want
    };
    let ask = at_most(want, make.burn);
    let size = ask.norm();
    if m.fuel <= 0.0 || size < 2.0 {
        m.push = 0.0;
        // The nose looks where the target is.
        m.nose = swing(m.nose, los, make.turn * dt);
        return;
    }
    let way = ask / size;
    m.nose = swing(m.nose, way, make.turn * dt);
    // It only pushes once it points about right.
    m.push = size * m.nose.dot(way).max(0.0);
    if m.nose.dot(way) < 0.5 {
        m.push = 0.0;
    }
    m.push = m.push.min(m.fuel / dt);
    m.fuel -= m.push * dt;
}

/// One step of work that `takes` so many seconds for each piece; answers whether one is done.
fn turn_out(wanted: bool, takes: f64, spent: &mut f64) -> bool {
    if !wanted {
        *spent = 0.0;
        return false;
    }
    *spent += STEP.0;
    let done = *spent >= takes;
    if done {
        *spent -= takes;
    }
    done
}

/// `from` turned towards `to` (both of length 1) by at most `most`.
fn swing(from: Vec3, to: Vec3, most: f64) -> Vec3 {
    let axis = from.cross(to);
    let off = libm::atan2(axis.norm(), from.dot(to));
    if off <= most {
        return to;
    }
    let axis = if axis.norm() > 1e-6 {
        unit(axis)
    } else {
        unit(from.cross(Vec3::new(0.3, 0.5, 0.8)))
    };
    unit(Attitude::about(axis, most).apply(from))
}

/// Seconds until something at `to` with relative velocity `rel` is here, if it comes closer.
#[must_use]
pub fn time_to_go(to: Vec3, rel: Vec3) -> Option<f64> {
    let closing = -to.dot(rel) / to.norm().max(1.0);
    (closing > 1.0).then(|| to.norm() / closing)
}
