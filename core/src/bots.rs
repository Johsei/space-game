//! Pilots that can do it: the ship's own pilot for fights, the computer opponents (AP-25), and
//! the yardstick for the balance in the tests. They know what a player sees and answer what a
//! player could press.

use crate::combat::{self, Controls, Lock, State, level, time_to_go};
use crate::condition::Gear;
use crate::helm::Rules;
use crate::sortie::{self, Input};
use crate::vec3::Vec3;

fn unit(v: Vec3) -> Vec3 {
    v / v.norm().max(1e-9)
}

/// Stick towards a direction.
pub(crate) fn turn_to(c: &mut Controls, s: &State, i: usize, dir: Vec3) {
    let craft = &s.crafts[i];
    let (up, right) = level(craft.ship.attitude, craft.around.up);
    let ahead = dir.dot(craft.ship.attitude.nose());
    let gain = 2.5;
    let (y, p) = (dir.dot(right), dir.dot(up));
    // Behind: turn round the short way.
    let y = if ahead < 0.0 { y.signum() } else { y * gain };
    c.yaw = y.clamp(-1.0, 1.0);
    c.pitch = (p * gain).clamp(-1.0, 1.0);
}

/// Missiles on their way to ship `i`: seconds left and the way to them, soonest first.
fn threats(s: &State, i: usize) -> Vec<(f64, Vec3)> {
    let craft = &s.crafts[i];
    let ship = &craft.ship;
    let mut all: Vec<(f64, Vec3)> = s
        .missiles
        .iter()
        .filter(|m| m.lock == Lock::Ship(craft.id))
        .filter_map(|m| time_to_go(m.r - ship.r, m.v - ship.v).map(|t| (t, m.r - ship.r)))
        .collect();
    all.sort_by(|a, b| a.0.total_cmp(&b.0));
    all
}

/// Against missiles: the nose towards the soonest, so that every turret sees it, and cold engines
/// with a decoy, so that the decoy is the brightest thing there is. Running helps only from far
/// away; near, it blinds the guns and the seeker likes it. Nothing if none is near.
fn evade(s: &State, i: usize) -> Option<Controls> {
    let threats = threats(s, i);
    let &(_, to) = threats.first().filter(|x| x.0 < 10.0)?;
    let craft = &s.crafts[i];
    let mut c = Controls {
        drift: true,
        ..Controls::default()
    };
    turn_to(&mut c, s, i, unit(to));
    let burning = |d: &combat::Decoy| d.by == craft.id && d.left > 1.5;
    c.decoy = (700.0..4_500.0).contains(&to.norm())
        && !s.decoys.iter().any(burning)
        && s.steps.is_multiple_of(30);
    Some(c)
}

/// Flies ship `i` against missiles and drones, for the assist: dodges, and hunts drones in
/// between.
#[must_use]
pub fn instinct(s: &State, i: usize) -> Controls {
    if let Some(c) = evade(s, i) {
        return c;
    }
    let craft = &s.crafts[i];
    let mut c = Controls::default();
    let drone = s.drones.iter().find(|d| d.after == craft.id);
    if let Some(a) = s.aim(i) {
        turn_to(&mut c, s, i, a.dir);
    } else if let Some(d) = drone {
        turn_to(&mut c, s, i, unit(d.r - craft.ship.r));
    } else {
        c.pitch = (-craft.ship.attitude.nose().dot(craft.around.up)).clamp(-1.0, 1.0);
    }
    c
}

/// How good a computer opponent is.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Skill {
    /// Flies straight at you, shoots now and then, dodges late and never drops a decoy.
    Easy,
    /// Sends three at once, uses the guns by hand, dodges in time and uses decoys against many.
    /// Its crew wears suits.
    #[default]
    Medium,
    /// Sends five from farther away, more than a point defence can take on at once, answers every
    /// missile with a decoy, and never flies straight where guns reach. Its crew is ready for a
    /// ship without air.
    Hard,
}

impl Skill {
    /// Seconds before impact at which it starts to dodge.
    fn alert(self) -> f64 {
        match self {
            Self::Easy => 2.0,
            Self::Medium => 4.0,
            Self::Hard => 4.0,
        }
    }

    /// From how far away it uses the guns by hand, m; by itself a ship does so close by.
    fn guns(self) -> f64 {
        match self {
            Self::Easy => 0.0,
            Self::Medium => 2_000.0,
            Self::Hard => 2_600.0,
        }
    }

    /// Here it turns away, m: before the guns of the others are worth much, or just so that they
    /// do not run into each other.
    fn room(self) -> f64 {
        match self {
            Self::Easy => 700.0,
            Self::Medium => 1_100.0,
            Self::Hard => 700.0,
        }
    }

    /// Hotter than this it does not fire the guns at ships: missiles may come.
    fn reserve(self) -> f64 {
        if self == Self::Hard { 0.35 } else { 0.5 }
    }

    /// What its crew wears.
    #[must_use]
    pub fn gear(self) -> Gear {
        match self {
            Self::Easy | Self::Medium => Gear::Suit,
            Self::Hard => Gear::Sealed,
        }
    }

    /// Missiles at once, and the farthest shot, m.
    fn salvo(self) -> (u32, f64) {
        match self {
            Self::Easy => (1, 4_000.0),
            Self::Medium => (3, 5_000.0),
            Self::Hard => (5, 7_000.0),
        }
    }
}

/// This far from the meeting place a computer opponent turns back, m.
const LEASH: f64 = 9_000.0;

/// Flies ship `i` against other ships, and against drones if there are any: what to press, and
/// what to send a missile after.
#[must_use]
pub fn duel(s: &sortie::State, i: usize, skill: Skill) -> (Input, Option<u32>) {
    duel_near(s, i, skill, s.meeting(), LEASH)
}

/// The same, but it turns back when it is farther than `leash` from `middle`, both in m.
#[must_use]
pub fn duel_near(
    s: &sortie::State,
    i: usize,
    skill: Skill,
    middle: Vec3,
    leash: f64,
) -> (Input, Option<u32>) {
    let fight = &s.fight;
    let craft = &fight.crafts[i];
    let ship = &craft.ship;
    let mut x = Input {
        rules: Rules::default(),
        ..Input::default()
    };
    x.orders.defence = true;
    let drones = fight.drones.iter().map(|d| (d.id, d.r));
    let ships = (0..fight.crafts.len())
        .filter(|&k| fight.foe(i, k))
        .map(|k| (fight.crafts[k].id, fight.crafts[k].ship.r));
    let prey = drones
        .chain(ships)
        .map(|(id, r)| (id, r - ship.r))
        .min_by(|a, b| a.1.norm().total_cmp(&b.1.norm()));

    let home = middle - ship.r;
    let coming = threats(fight, i);
    let within = |t: f64| coming.iter().filter(|x| x.0 < t).count();
    // One missile alone is the business of the point defence, as long as that is not too hot.
    let covered = within(skill.alert()) <= 1 && skill != Skill::Easy && ship.heat < 0.7;
    let alert = within(skill.alert()) > 0 && !covered;
    x.controls = if let Some(c) = evade(fight, i).filter(|_| alert) {
        Controls {
            decoy: match skill {
                Skill::Easy => false,
                Skill::Medium => c.decoy && coming.len() > 1,
                Skill::Hard => c.decoy,
            },
            ..c
        }
    } else {
        let mut c = Controls::default();
        let nose = ship.attitude.nose();
        let up = craft.around.up;
        let guns = fight
            .aim(i)
            .filter(|a| (a.r - ship.r).norm() < skill.guns());
        let way = match prey {
            // Nobody fights in a harbour.
            _ if home.norm() > leash || craft.shelter => home,
            // Past it on one side rather than into it.
            Some((_, to)) if to.norm() < skill.room() => {
                nose - to * (nose.dot(to) / to.dot(to)) + up * 0.05
            }
            Some((_, to)) => guns.map_or(to, |a| a.dir),
            // Nobody to fight: round the meeting place.
            None => home.cross(up) + home * 0.3,
        };
        turn_to(&mut c, fight, i, unit(way));
        // Close by the guns are faster than a missile.
        c.fire = coming.is_empty()
            && ship.heat < skill.reserve()
            && guns.is_some_and(|a| a.ready && a.chance > 0.35);
        if skill == Skill::Hard && guns.is_some() {
            // Never where the rounds go that are under way already.
            let swing = fight.time().0 * 2.0 + f64::from(craft.id);
            c.up = libm::sin(swing).signum();
            c.right = libm::cos(swing).signum();
            // Near enough: the nose stays on the other one while the ship coasts past.
            c.drift = prey.is_some_and(|(_, to)| to.norm() < 1_800.0);
        }
        c.boost = skill != Skill::Easy
            && prey.is_some_and(|(_, to)| to.norm() > 5_000.0 && to.dot(nose) > 0.0);
        c
    };

    let (most, reach) = skill.salvo();
    let pause = if skill == Skill::Easy { 900 } else { 120 };
    // A salvo starts once its missiles are loaded and the last one is over; its missiles follow
    // each other every third of a second, so that they reach the point defence together.
    let ready = |id: u32| {
        let sent = |m: &&combat::Missile| m.by == craft.id && m.after == id;
        let mine: Vec<f64> = fight.missiles.iter().filter(sent).map(|m| m.age).collect();
        match mine.len() {
            0 => craft.tubes >= most && (fight.steps + craft.id * 97).is_multiple_of(pause),
            n => mine.iter().all(|&age| (0.3..3.0).contains(&age)) && n < most as usize,
        }
    };
    let shot = prey
        .filter(|&(id, to)| to.norm() < reach && ready(id) && fight.can_launch(i, id))
        .map(|(id, _)| id);
    (x, shot)
}
