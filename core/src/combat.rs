//! A trial of fighting by hand (AP-15, E-030): two minutes against guided missiles and attack
//! drones, close up.
//!
//! **What it is for.** It answers how flying in a fight should feel. It has nothing to do with
//! the game's log yet; the fight over thousands of kilometres that leads up to it is still to
//! come (Konzept 5.8). Five g is far above what the crew bears on voyages
//! ([`crate::game`]); here it lasts seconds, lying down in acceleration couches.
//!
//! **Frame.** A frame falling along with the ships in low orbit. y points away from the Earth,
//! x and z are level. Over two minutes and a few kilometres the differences in gravity stay
//! below 0.5 m/s², a hundredth of what the engines do, and are left out.
//!
//! **Body axes** as in [`crate::pilot`]: x nose, y up, z right.
//!
//! **Everything is Newtonian**: no drag, no top speed. What makes the ship handle like an
//! aircraft is the flight assist: it keeps burning until the ship moves where the nose points.
//! Drifting switches it off. The other way to fly, with a lever, is in [`crate::helm`]. All numbers are provisional starting values, chosen for the feel.
//!
//! The same seed and the same controls give the same fight everywhere.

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
/// Spheres that stand for the hull: place along the nose; all with radius [`HULL_RADIUS`].
const HULL: [f64; 4] = [20.0, 4.0, -12.0, -28.0];
const HULL_RADIUS: f64 = 9.0;

/// Seconds between two missiles of [`State::intercept`].
const INTERCEPT_GAP: f64 = 0.8;

/// Missiles with the reach of [`crate::tactics`] are bigger: more agile and harder to stop.
const INTERCEPT_HEAVY: f64 = 2.0;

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

/// The player's ship.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Ship {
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
    /// Fuel left, reaction mass for both engines.
    pub fuel: Kilograms,
}

/// What a missile follows.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Lock {
    /// The ship.
    Ship,
    /// A decoy.
    Decoy(u32),
    /// Nothing any more.
    Lost,
}

/// A guided missile.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Missile {
    /// Number, unique in the fight.
    pub id: u32,
    /// Position, m.
    pub r: Vec3,
    /// Velocity, m/s.
    pub v: Vec3,
    /// Age, s.
    pub age: f64,
    /// Until it is shot down, 1 to 0.
    pub armour: f64,
    /// What it follows.
    pub lock: Lock,
    /// Sideways acceleration now, m/s².
    pub pull: Vec3,
}

impl Missile {
    /// Whether its engine burns.
    #[must_use]
    pub fn burning(&self) -> bool {
        self.age < MISSILE_FUEL && self.lock != Lock::Lost
    }
}

/// An unmanned attacker with a gun.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Drone {
    /// Number, unique in the fight.
    pub id: u32,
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
}

/// A round in flight.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Round {
    /// Position, m.
    pub r: Vec3,
    /// Velocity, m/s.
    pub v: Vec3,
    /// Seconds until it is out of the fight.
    pub left: f64,
    /// Fired by the player's ship.
    pub own: bool,
}

/// A burning decoy.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Decoy {
    /// Number, unique in the fight.
    pub id: u32,
    /// Position, m.
    pub r: Vec3,
    /// Velocity, m/s.
    pub v: Vec3,
    /// Seconds left.
    pub left: f64,
}

/// A guided missile of the player's ship.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shot {
    /// Number, unique in the fight.
    pub id: u32,
    /// Position, m.
    pub r: Vec3,
    /// Velocity, m/s.
    pub v: Vec3,
    /// Age, s.
    pub age: f64,
    /// Number of the drone it follows.
    pub target: u32,
}

impl Shot {
    /// Whether its engine burns.
    #[must_use]
    pub fn burning(&self) -> bool {
        self.age < SHOT_FUEL
    }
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
}

/// Complete state of the fight.
#[derive(Clone, Debug, PartialEq)]
pub struct State {
    /// Steps of [`STEP`] since the start.
    pub steps: u32,
    /// How it stands.
    pub outcome: Outcome,
    /// The player's ship.
    pub ship: Ship,
    /// Missiles under way.
    pub missiles: Vec<Missile>,
    /// Drones.
    pub drones: Vec<Drone>,
    /// Rounds in flight.
    pub rounds: Vec<Round>,
    /// Decoys still burning.
    pub decoys: Vec<Decoy>,
    /// What the point defence fires at.
    pub defending: Option<Vec3>,
    /// What happened in the last step and where.
    pub happenings: Vec<(Happening, Vec3)>,
    /// Counts so far.
    pub tally: Tally,
    /// How long to hold out.
    pub duration: Seconds,
    /// How the ship is flown.
    pub rules: Rules,
    /// Gravity, reference and horizon. Gravity acts on everything here alike: over the few
    /// kilometres of a fight it hardly differs.
    pub around: Around,
    /// The point defence may fire.
    pub defence: bool,
    /// There is a bow gun.
    pub bow_gun: bool,
    /// The ship's own guided missiles under way.
    pub own: Vec<Shot>,
    /// Guided missiles left.
    pub tubes: u32,
    waves: Vec<(f64, u32, u32)>,
    /// How much more agile and sturdy than usual the missiles are.
    heavy: f64,
    wave: usize,
    next_id: u32,
    gun: f64,
    decoy_held: bool,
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
/// Hochwacht's orbit crosses the equator going north: the angle between the two planes is
/// inclination minus obliquity.
#[must_use]
pub fn ecliptic_north() -> Vec3 {
    let tilt = crate::region::HOCHWACHT_INCLINATION.0 - crate::constants::OBLIQUITY_J2000;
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

impl State {
    /// A new fight. `seed` decides from where the attacks come.
    #[must_use]
    pub fn new(seed: u32) -> Self {
        Self {
            steps: 0,
            outcome: Outcome::Fighting,
            ship: Ship {
                r: Vec3::ZERO,
                v: Vec3::new(CRUISE, 0.0, 0.0),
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
            missiles: Vec::new(),
            drones: Vec::new(),
            rounds: Vec::new(),
            decoys: Vec::new(),
            defending: None,
            happenings: Vec::new(),
            tally: Tally::default(),
            duration: DURATION,
            rules: Rules::default(),
            around: Around::default(),
            defence: true,
            bow_gun: true,
            own: Vec::new(),
            tubes: 0,
            waves: WAVES.to_vec(),
            heavy: 1.0,
            wave: 0,
            next_id: 1,
            gun: 0.0,
            decoy_held: false,
            rng: Rng::new(u64::from(seed), &[0xF164]),
        }
    }

    /// The last minute of a fight over long distances ([`crate::tactics`]): `missiles` have come
    /// through and the ship starts with what is left of its `hull`.
    #[must_use]
    pub fn intercept(seed: u32, missiles: u32, hull: f64) -> Self {
        let mut s = Self::new(seed);
        s.ship.hull = hull.clamp(0.0, 1.0);
        // Each from its own side and a little after the one before: one turn does not shake off
        // all of them.
        s.waves = (0..missiles)
            .map(|i| (2.0 + INTERCEPT_GAP * f64::from(i), 1, 0))
            .collect();
        s.heavy = INTERCEPT_HEAVY;
        s.duration = Seconds(28.0 + INTERCEPT_GAP * f64::from(missiles));
        s
    }

    /// As [`State::new`], but standing still: for flying with the lever.
    #[must_use]
    pub fn at_rest(seed: u32) -> Self {
        let mut s = Self::new(seed);
        s.ship.v = Vec3::ZERO;
        s
    }

    /// Time since the start.
    #[must_use]
    pub fn time(&self) -> Seconds {
        Seconds(f64::from(self.steps) * STEP.0)
    }

    /// One step of [`STEP`].
    pub fn step(&mut self, c: &Controls) {
        self.happenings.clear();
        if self.outcome != Outcome::Fighting {
            return;
        }
        helm::fly(&mut self.ship, c, &self.rules, &self.around);
        self.others(c);
        if self.outcome == Outcome::Fighting && self.time().0 >= self.duration.0 {
            self.outcome = Outcome::Survived;
        }
    }

    /// Changes to another frame: `r` and `v` are added to every position and velocity.
    ///
    /// Within a step the ship moves before everything else, so a step may only be made in a
    /// frame in which nothing is much faster than a missile.
    pub(crate) fn shift(&mut self, r: Vec3, v: Vec3) {
        let ship = &mut self.ship;
        (ship.r, ship.v) = (ship.r + r, ship.v + v);
        for b in &mut self.missiles {
            (b.r, b.v) = (b.r + r, b.v + v);
        }
        for b in &mut self.drones {
            (b.r, b.v) = (b.r + r, b.v + v);
        }
        for b in &mut self.rounds {
            (b.r, b.v) = (b.r + r, b.v + v);
        }
        for b in &mut self.decoys {
            (b.r, b.v) = (b.r + r, b.v + v);
        }
        for b in &mut self.own {
            (b.r, b.v) = (b.r + r, b.v + v);
        }
        self.defending = self.defending.map(|p| p + r);
        for h in &mut self.happenings {
            h.1 = h.1 + r;
        }
        self.around.reference = self.around.reference + v;
    }

    /// Everything but the ship's own motion, for one step.
    pub(crate) fn others(&mut self, c: &Controls) {
        self.steps += 1;
        self.raise_waves();
        self.drop_decoy(c.decoy);
        self.fly_missiles();
        self.fly_drones();
        self.fly_own();
        self.defend();
        self.fire(c);
        self.fly_rounds();
        if self.ship.hull <= 0.0 {
            self.ship.hull = 0.0;
            self.outcome = Outcome::Lost;
        }
    }

    fn id(&mut self) -> u32 {
        self.next_id += 1;
        self.next_id - 1
    }

    fn note(&mut self, h: Happening, at: Vec3) {
        self.happenings.push((h, at));
    }

    fn raise_waves(&mut self) {
        while let Some(&(at, missiles, drones)) = self.waves.get(self.wave) {
            if self.time().0 < at {
                return;
            }
            self.wave += 1;
            // All of a wave from about the same direction, more or less level.
            let sky = self.around.up;
            let ahead = Vec3::new(1.0, 0.0, 0.0);
            let ahead = unit(ahead - sky * ahead.dot(sky));
            let side = ahead.cross(sky);
            let from = self.rng.range(0.0, 2.0 * PI);
            for (n, distance) in [(missiles, 5_200.0), (drones, 3_000.0)] {
                for i in 0..n {
                    let a = from + (f64::from(i) - f64::from(n - 1) / 2.0) * 0.16;
                    let h = self.rng.range(-0.3, 0.3);
                    let dir = unit(ahead * libm::cos(a) + sky * h + side * libm::sin(a));
                    let distance = distance + 260.0 * f64::from(i);
                    let r = self.ship.r + dir * distance;
                    let id = self.id();
                    if distance > 4_500.0 {
                        self.missiles.push(Missile {
                            id,
                            r,
                            v: self.ship.v - dir * 140.0,
                            age: 0.0,
                            armour: 1.0,
                            lock: Lock::Ship,
                            pull: Vec3::ZERO,
                        });
                    } else {
                        let gun = self.rng.range(0.0, 1.5);
                        self.drones.push(Drone {
                            id,
                            r,
                            v: self.ship.v - dir * 120.0,
                            nose: -dir,
                            armour: 1.0,
                            away: 0.0,
                            aside: Vec3::ZERO,
                            gun,
                        });
                    }
                }
                if n > 0 {
                    let what = if distance > 4_500.0 {
                        Happening::MissilesLaunched
                    } else {
                        Happening::DronesComing
                    };
                    let at =
                        self.ship.r + (ahead * libm::cos(from) + side * libm::sin(from)) * distance;
                    self.note(what, at);
                }
            }
        }
    }

    fn drop_decoy(&mut self, pressed: bool) {
        let anew = pressed && !self.decoy_held;
        self.decoy_held = pressed;
        if anew && self.ship.decoys > 0 {
            self.ship.decoys -= 1;
            let id = self.id();
            let down = level(self.ship.attitude, self.around.up).0 * -30.0;
            self.decoys.push(Decoy {
                id,
                r: self.ship.r - self.ship.attitude.nose() * 30.0,
                v: self.around.reference + (self.ship.v - self.around.reference) * 0.9 + down,
                left: 7.0,
            });
            for i in 0..self.missiles.len() {
                let m = self.missiles[i];
                let near = (m.r - self.ship.r).norm() < 3_000.0;
                if m.lock == Lock::Ship && near && self.rng.next_f64() < 0.65 {
                    self.missiles[i].lock = Lock::Decoy(id);
                }
            }
        }
        for d in &mut self.decoys {
            d.v = d.v + self.around.pull * STEP.0;
            d.r = d.r + d.v * STEP.0;
            d.left -= STEP.0;
        }
        self.decoys.retain(|d| d.left > 0.0);
    }

    fn fly_missiles(&mut self) {
        let dt = STEP.0;
        let mut all = std::mem::take(&mut self.missiles);
        let ship = self.ship;
        let hull = HULL.map(|x| ship.r + ship.attitude.nose() * x);
        all.retain_mut(|m| {
            m.age += dt;
            let goal = match m.lock {
                Lock::Ship => Some((ship.r, ship.v)),
                Lock::Decoy(id) => self.decoys.iter().find(|d| d.id == id).map(|d| (d.r, d.v)),
                Lock::Lost => None,
            };
            if goal.is_none() {
                m.lock = Lock::Lost;
            }
            let before = m.r;
            let mut push = Vec3::ZERO;
            if let Some((r, v)) = goal {
                let to = r - m.r;
                let rel = v - m.v;
                // Proportional navigation, N = 4: turn as fast as the bearing drifts.
                let drift = to.cross(rel) / to.dot(to).max(1.0);
                let ask = at_most(rel.cross(drift) * 4.0, MISSILE_PULL * self.heavy);
                m.pull = m.pull + (ask - m.pull) * (dt * self.heavy / MISSILE_LAG);
                push = m.pull;
                if m.age < MISSILE_FUEL {
                    push = push + unit(to) * MISSILE_BURN;
                }
                if to.dot(rel) > 0.0 && to.norm() < 600.0 {
                    if m.lock == Lock::Ship {
                        self.tally.missiles_dodged += 1;
                        self.happenings.push((Happening::Dodged, m.r));
                    }
                    m.lock = Lock::Lost;
                }
            } else {
                m.pull = Vec3::ZERO;
            }
            m.v = m.v + (push + self.around.pull) * dt;
            m.r = m.r + m.v * dt;
            if let Lock::Decoy(_) = m.lock
                && let Some((r, _)) = goal
                && sweeps(before - r, m.r - r, 25.0)
            {
                self.tally.missiles_dodged += 1;
                self.happenings.push((Happening::Decoyed, m.r));
                return false;
            }
            // Missiles do not hit by chance once they have lost the ship's track.
            if m.lock == Lock::Ship
                && hull
                    .iter()
                    .any(|&h| sweeps(before - (h - ship.v * dt), m.r - h, MISSILE_FUSE))
            {
                self.tally.missiles_hit += 1;
                self.ship.hull -= MISSILE_DAMAGE;
                self.happenings.push((Happening::MissileHit, m.r));
                return false;
            }
            m.age < MISSILE_LIFE && (m.lock != Lock::Lost || (m.r - ship.r).norm() < 4_000.0)
        });
        self.missiles = all;
    }

    /// Nobody attacks until [`State::attack`].
    pub(crate) fn quiet(&mut self) {
        self.waves.clear();
        self.wave = 0;
    }

    /// Sets a new attack: seconds from now, missiles, drones.
    pub(crate) fn attack(&mut self, waves: &[(f64, u32, u32)]) {
        let now = self.time().0;
        self.waves.drain(..self.wave);
        self.wave = 0;
        self.waves
            .extend(waves.iter().map(|&(t, m, d)| (now + t, m, d)));
        self.waves.sort_by(|a, b| a.0.total_cmp(&b.0));
    }

    /// Whether anything hostile is here or on its way.
    #[must_use]
    pub fn threatened(&self) -> bool {
        self.wave < self.waves.len() || !self.missiles.is_empty() || !self.drones.is_empty()
    }

    /// Whether a guided missile can be sent after this drone now.
    #[must_use]
    pub fn can_launch(&self, target: u32) -> bool {
        let s = &self.ship;
        self.tubes > 0
            && self.drones.iter().any(|d| {
                let to = d.r - s.r;
                d.id == target && to.dot(s.attitude.nose()) > libm::cos(LAUNCH_ANGLE) * to.norm()
            })
    }

    /// Sends a guided missile after a drone. Nothing happens if [`State::can_launch`] says no.
    pub(crate) fn launch(&mut self, target: u32) {
        if !self.can_launch(target) {
            return;
        }
        self.tubes -= 1;
        let s = self.ship;
        let id = self.id();
        // Out of alternate sides of the bow, clear of the hull before the engine is at work.
        let side = if id.is_multiple_of(2) { 1.0 } else { -1.0 };
        let out = s.attitude.apply(Vec3::new(0.0, 0.0, side));
        self.own.push(Shot {
            id,
            r: s.r + s.attitude.nose() * 12.0 + out * 10.0,
            v: s.v + out * 18.0 + s.attitude.nose() * 40.0,
            age: 0.0,
            target,
        });
    }

    fn fly_own(&mut self) {
        let dt = STEP.0;
        let mut all = std::mem::take(&mut self.own);
        all.retain_mut(|m| {
            m.age += dt;
            let Some(i) = self.drones.iter().position(|d| d.id == m.target) else {
                // Without a target it follows the next best one.
                let next = self.drones.iter().min_by(|a, b| {
                    let far = |d: &Drone| (d.r - m.r).norm();
                    far(a).total_cmp(&far(b))
                });
                m.v = m.v + self.around.pull * dt;
                m.r = m.r + m.v * dt;
                return next.map(|d| m.target = d.id).is_some() && m.age < SHOT_LIFE;
            };
            let d = self.drones[i];
            let before = m.r;
            let (to, rel) = (d.r - m.r, d.v - m.v);
            let drift = to.cross(rel) / to.dot(to).max(1.0);
            let mut push = at_most(rel.cross(drift) * 4.0, SHOT_PULL);
            if m.burning() {
                push = push + unit(to) * SHOT_BURN;
            }
            m.v = m.v + (push + self.around.pull) * dt;
            m.r = m.r + m.v * dt;
            if sweeps(before - (d.r - d.v * dt), m.r - d.r, SHOT_FUSE) {
                self.drones[i].armour = 0.0;
                self.bury(i);
                return false;
            }
            m.age < SHOT_LIFE
        });
        self.own = all;
    }

    fn fly_drones(&mut self) {
        let dt = STEP.0;
        let ship = self.ship;
        let mut all = std::mem::take(&mut self.drones);
        for d in &mut all {
            let to = ship.r - d.r;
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
            let wanted = ship.v + course * pace;
            d.v = d.v + (at_most((wanted - d.v) * 1.2, DRONE_PULL) + self.around.pull) * dt;
            d.r = d.r + d.v * dt;
            let aim = if d.away > 0.0 {
                course
            } else {
                lead(to, ship.v - d.v, DRONE_ROUND_SPEED).map_or(dir, |(p, _)| unit(p))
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
                self.rounds.push(Round {
                    r: d.r + d.nose * 15.0,
                    v: d.v + unit(d.nose + off) * DRONE_ROUND_SPEED,
                    left: 2.6,
                    own: false,
                });
            }
        }
        // Outrun: they give up.
        all.retain(|d| (d.r - ship.r).norm() < DRONE_REACH);
        self.drones = all;
    }

    /// The point defence picks its targets itself: the nearest threat it can see.
    fn defend(&mut self) {
        let dt = STEP.0;
        let ship = self.ship;
        let astern = -ship.attitude.nose();
        let blind = libm::cos(BLIND_ANGLE);
        let seen = |r: Vec3| {
            let to = r - ship.r;
            let d = to.norm();
            (d < DEFENCE_RANGE && to.dot(astern) < blind * d).then_some(d)
        };
        let nearest = |a: Option<(f64, usize)>, b: Option<(f64, usize)>| match (a, b) {
            (Some(x), Some(y)) => Some(if y.0 < x.0 { y } else { x }),
            (x, y) => x.or(y),
        };
        self.defending = None;
        let missile = self
            .missiles
            .iter()
            .enumerate()
            .filter(|(_, m)| m.lock == Lock::Ship)
            .map(|(i, m)| seen(m.r).map(|d| (d, i)))
            .fold(None, nearest);
        let drone = self
            .drones
            .iter()
            .enumerate()
            .map(|(i, m)| seen(m.r).map(|d| (d, i)))
            .fold(None, nearest);
        if self.defence && !self.ship.overheated {
            // Missiles first.
            let harm = |d: f64| (0.25 + 1.5 * (1.0 - d / DEFENCE_RANGE)) * dt;
            if let Some((d, i)) = missile {
                let m = &mut self.missiles[i];
                m.armour -= harm(d) / self.heavy;
                self.defending = Some(m.r);
                if m.armour <= 0.0 {
                    let at = m.r;
                    self.missiles.remove(i);
                    self.tally.missiles_down += 1;
                    self.note(Happening::MissileDown, at);
                }
            } else if let Some((d, i)) = drone.filter(|&(d, _)| d < 800.0) {
                self.drones[i].armour -= harm(d) / DRONE_ARMOUR;
                self.defending = Some(self.drones[i].r);
                self.bury(i);
            }
        }
        let s = &mut self.ship;
        s.heat = (s.heat
            + if self.defending.is_some() {
                0.21 * dt
            } else {
                -0.12 * dt
            })
        .clamp(0.0, 1.0);
        if s.heat >= 1.0 {
            s.overheated = true;
        } else if s.heat < 0.45 {
            s.overheated = false;
        }
    }

    fn bury(&mut self, i: usize) {
        if self.drones[i].armour <= 0.0 {
            let at = self.drones[i].r;
            self.drones.remove(i);
            self.tally.drones_down += 1;
            self.note(Happening::DroneDown, at);
        }
    }

    /// Where the bow gun would have to point for the best target in reach: the one nearest to
    /// the nose. Direction, and whether the gun can swing there.
    #[must_use]
    pub fn aim(&self) -> Option<(Vec3, bool)> {
        let s = &self.ship;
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

    fn fire(&mut self, c: &Controls) {
        if !self.bow_gun {
            return;
        }
        self.gun = (self.gun - STEP.0).max(0.0);
        let aim = self.aim().filter(|a| a.1);
        if self.gun > 0.0 || (aim.is_none() && !c.fire) {
            return;
        }
        self.gun = 0.09;
        let s = self.ship;
        let nose = s.attitude.nose();
        let dir = aim.map_or(nose, |a| a.0);
        let mut spread = || self.rng.range(-0.003, 0.003);
        let off = Vec3::new(spread(), spread(), spread());
        self.rounds.push(Round {
            r: s.r + nose * 31.0,
            v: s.v + unit(dir + off) * GUN_SPEED,
            left: GUN_RANGE / GUN_SPEED,
            own: true,
        });
    }

    fn fly_rounds(&mut self) {
        let dt = STEP.0;
        let ship = self.ship;
        let hull = HULL.map(|x| ship.r + ship.attitude.nose() * x);
        let mut all = std::mem::take(&mut self.rounds);
        all.retain_mut(|p| {
            let before = p.r;
            p.v = p.v + self.around.pull * dt;
            p.r = p.r + p.v * dt;
            p.left -= dt;
            if p.own {
                let hit = self
                    .drones
                    .iter()
                    .position(|d| sweeps(before - (d.r - d.v * dt), p.r - d.r, DRONE_RADIUS));
                if let Some(i) = hit {
                    self.drones[i].armour -= 1.0 / DRONE_ARMOUR;
                    self.happenings.push((Happening::Struck, p.r));
                    self.bury(i);
                    return false;
                }
            } else if hull
                .iter()
                .any(|&h| sweeps(before - (h - ship.v * dt), p.r - h, HULL_RADIUS))
            {
                self.ship.hull -= DRONE_DAMAGE;
                self.happenings.push((Happening::RoundHit, p.r));
                return false;
            }
            p.left > 0.0
        });
        self.rounds = all;
    }
}

/// Seconds until something at `to` with relative velocity `rel` is here, if it comes closer.
#[must_use]
pub fn time_to_go(to: Vec3, rel: Vec3) -> Option<f64> {
    let closing = -to.dot(rel) / to.norm().max(1.0);
    (closing > 1.0).then(|| to.norm() / closing)
}

/// A pilot who can do it: for the tests, and to show the player how. Turns across the path of
/// the nearest missile and burns; drops decoys against several; hunts drones in between.
#[must_use]
pub fn instinct(s: &State) -> Controls {
    let ship = &s.ship;
    let (up, right) = level(ship.attitude, s.around.up);
    let nose = ship.attitude.nose();
    let mut c = Controls::default();
    let mut threats: Vec<(f64, Vec3)> = s
        .missiles
        .iter()
        .filter(|m| m.lock == Lock::Ship)
        .filter_map(|m| time_to_go(m.r - ship.r, m.v - ship.v).map(|t| (t, m.r - ship.r)))
        .collect();
    threats.sort_by(|a, b| a.0.total_cmp(&b.0));
    let turn_to = |c: &mut Controls, dir: Vec3| {
        let ahead = dir.dot(nose);
        let gain = 2.5;
        let (y, p) = (dir.dot(right), dir.dot(up));
        // Behind: turn round the short way.
        let y = if ahead < 0.0 { y.signum() } else { y * gain };
        c.yaw = y.clamp(-1.0, 1.0);
        c.pitch = (p * gain).clamp(-1.0, 1.0);
    };
    if let Some(&(t, to)) = threats.first()
        && t < 6.0
    {
        let dir = to / to.norm();
        // The way across that is nearest to where the nose points already.
        let across = unit(nose - dir * nose.dot(dir) + up * 0.05);
        turn_to(&mut c, across);
        c.boost = t < 3.5;
        if t < 2.0 {
            c.up = 1.0;
        }
        c.decoy = t < 3.2 && (threats.len() > 2 || ship.overheated) && s.steps.is_multiple_of(90);
    } else if let Some((dir, _)) = s.aim() {
        turn_to(&mut c, dir);
    } else if let Some(d) = s.drones.first() {
        turn_to(&mut c, unit(d.r - ship.r));
    } else {
        c.pitch = (-nose.dot(s.around.up)).clamp(-1.0, 1.0);
    }
    c
}
