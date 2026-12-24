//! Pilots that can do it: the ship's own pilot for fights, the computer opponents (AP-25), and
//! the yardstick for the balance in the tests. They know what a player sees and answer what a
//! player could press.

use crate::combat::{self, Controls, Lock, State, level, time_to_go};
use crate::helm::Rules;
use crate::sortie::{self, Input};
use crate::vec3::Vec3;

fn unit(v: Vec3) -> Vec3 {
    v / v.norm().max(1e-9)
}

/// Stick towards a direction.
fn turn_to(c: &mut Controls, s: &State, i: usize, dir: Vec3) {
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

/// Turns across the path of the nearest missile and burns; drops decoys against several.
/// Nothing if none is near.
fn evade(s: &State, i: usize) -> Option<Controls> {
    let threats = threats(s, i);
    let &(t, to) = threats.first().filter(|x| x.0 < 6.0)?;
    let craft = &s.crafts[i];
    let nose = craft.ship.attitude.nose();
    let up = level(craft.ship.attitude, craft.around.up).0;
    let mut c = Controls::default();
    let dir = to / to.norm();
    // The way across that is nearest to where the nose points already.
    let across = unit(nose - dir * nose.dot(dir) + up * 0.05);
    turn_to(&mut c, s, i, across);
    c.boost = t < 3.5;
    if t < 2.0 {
        c.up = 1.0;
    }
    c.decoy = t < 3.2 && (threats.len() > 2 || craft.ship.overheated) && s.steps.is_multiple_of(90);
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
    if let Some((dir, _)) = s.aim(i) {
        turn_to(&mut c, s, i, dir);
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
    /// Sends two at once, dodges in time and uses decoys against many.
    #[default]
    Medium,
    /// Sends two from farther away, dodges early and drops a decoy whenever one could get
    /// through.
    Hard,
}

impl Skill {
    /// Seconds before impact at which it starts to dodge.
    fn alert(self) -> f64 {
        match self {
            Self::Easy => 2.0,
            Self::Medium => 4.0,
            Self::Hard => 6.0,
        }
    }

    /// Missiles at once, and the farthest shot, m.
    fn salvo(self) -> (u32, f64) {
        match self {
            Self::Easy => (1, 4_000.0),
            Self::Medium => (2, 5_000.0),
            Self::Hard => (2, 6_000.0),
        }
    }
}

/// This far from the meeting place a computer opponent turns back, m.
const LEASH: f64 = 9_000.0;
/// Closer than this it does not press the attack, m: beyond the reach of a point defence.
const STANDOFF: f64 = 1_300.0;
/// Even a bold one turns away here, m, so that they do not run into each other.
const PASSING: f64 = 700.0;

/// Flies ship `i` against other ships, and against drones if there are any: what to press, and
/// what to send a missile after.
#[must_use]
pub fn duel(s: &sortie::State, i: usize, skill: Skill) -> (Input, Option<u32>) {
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

    let home = s.meeting() - ship.r;
    let coming = threats(fight, i);
    let within = |t: f64| coming.iter().filter(|x| x.0 < t).count();
    // One missile alone is the business of the point defence, if that can see it.
    let covered = within(skill.alert()) == 1
        && !ship.overheated
        && coming[0].1.dot(ship.attitude.nose()) > 0.0;
    let alert = within(skill.alert()) > 0 && (skill == Skill::Easy || !covered);
    x.controls = if let Some(c) = evade(fight, i).filter(|_| alert) {
        Controls {
            decoy: match skill {
                Skill::Easy => false,
                Skill::Medium => c.decoy,
                // One of a pair always gets through the point defence.
                Skill::Hard => within(3.0) > 1 && fight.steps.is_multiple_of(60),
            },
            ..c
        }
    } else {
        let mut c = Controls::default();
        let nose = ship.attitude.nose();
        let up = craft.around.up;
        let room = if skill == Skill::Easy {
            PASSING
        } else {
            STANDOFF
        };
        let way = match prey {
            // Nobody fights in a harbour.
            _ if home.norm() > LEASH || craft.shelter => home,
            // Past it on one side rather than into it.
            Some((_, to)) if to.norm() < room => {
                nose - to * (nose.dot(to) / to.dot(to)) + up * 0.05
            }
            Some((_, to)) => to,
            // Nobody to fight: round the meeting place.
            None => home.cross(up) + home * 0.3,
        };
        turn_to(&mut c, fight, i, unit(way));
        c.boost = skill != Skill::Easy
            && prey.is_some_and(|(_, to)| to.norm() > 5_000.0 && to.dot(nose) > 0.0);
        c
    };

    let (most, reach) = skill.salvo();
    // A salvo starts once its missiles are loaded and the last one is over; its missiles follow
    // each other every half second, so that they reach the point defence together.
    let ready = |id: u32| {
        let sent = |m: &&combat::Missile| m.by == craft.id && m.after == id;
        let mine: Vec<f64> = fight.missiles.iter().filter(sent).map(|m| m.age).collect();
        match mine.len() {
            0 => craft.tubes >= most && (fight.steps + craft.id * 97).is_multiple_of(120),
            n => mine.iter().all(|&age| (0.5..3.0).contains(&age)) && n < most as usize,
        }
    };
    let shot = prey
        .filter(|&(id, to)| to.norm() < reach && ready(id) && fight.can_launch(i, id))
        .map(|(id, _)| id);
    (x, shot)
}
