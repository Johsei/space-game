//! Pilots that can do it: the ship's own pilot for fights, the computer opponents (AP-25), and
//! the yardstick for the balance in the tests. They know what a player sees and answer what a
//! player could press.

use crate::class::Class;
use crate::combat::{self, Controls, Lock, State, level, time_to_go};
use crate::condition::Gear;
use crate::helm::Rules;
use crate::sortie::{self, Input};
use crate::vec3::Vec3;
use std::f64::consts::PI;

/// They only fire the guns at what is this near, m …
const GUN_REACH: f64 = 6_000.0;
/// … and this near to the nose, rad, where most turrets bear.
const GUN_AIM: f64 = 25.0 * PI / 180.0;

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

/// Closer than this no two ships shall pass each other, m, and this long before, s, a pilot
/// sees it coming.
const PASSING: (f64, f64) = (250.0, 7.0);

/// The way out for ship `i` if it is about to run into another one: across the way they come
/// together, length 1.
fn swerve(s: &State, i: usize) -> Option<Vec3> {
    let me = &s.crafts[i];
    let gap = |c: &combat::Craft| {
        let (r, v) = (c.ship.r - me.ship.r, c.ship.v - me.ship.v);
        let t = -r.dot(v) / v.dot(v).max(1.0);
        let miss = r + v * t;
        ((0.0..PASSING.1).contains(&t) && miss.norm() < PASSING.0).then_some((t, miss, v))
    };
    let others = s.crafts.iter().filter(|c| c.id != me.id && c.alive());
    let (_, miss, v) = others.filter_map(gap).min_by(|a, b| a.0.total_cmp(&b.0))?;
    // Head on both have to go to different sides: everybody to its own right.
    let right = unit(v).cross(me.around.up) * -30.0;
    Some(unit(right - miss))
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
    if let Some(a) = s.aim_ahead(i, GUN_REACH) {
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

/// A pilot and those who fight beside it (E-063): what they do together instead of each alone.
struct Squad {
    /// Its place among them, from 0, and how many they are.
    rank: (usize, usize),
    /// The biggest other one.
    anchor: Option<usize>,
}

impl Squad {
    fn of(s: &State, i: usize) -> Self {
        let mates = || {
            let me = &s.crafts[i];
            (0..s.crafts.len())
                .filter(|&k| s.crafts[k].team == me.team && s.crafts[k].alive())
                .filter(|&k| !s.crafts[k].shelter)
        };
        let big = |k: &usize| s.crafts[*k].ship.class.heft();
        Self {
            rank: (mates().filter(|&k| k < i).count(), mates().count()),
            anchor: mates()
                .filter(|&k| k != i)
                .max_by(|a, b| big(a).total_cmp(&big(b))),
        }
    }

    fn alone(&self) -> bool {
        self.rank.1 < 2
    }

    /// Fans out: from far away each one comes from another side, so that no turn of the prey
    /// faces all of them. `to` is the way to it.
    fn fan(&self, to: Vec3, up: Vec3) -> Vec3 {
        let (k, n) = (self.rank.0 as f64, self.rank.1 as f64);
        let side = unit(to.cross(up));
        let angle = ((k - (n - 1.0) / 2.0) * FAN).clamp(-MOST_FAN, MOST_FAN);
        let away = to * libm::cos(angle) + side * (to.norm() * libm::sin(angle));
        // Every other one a little higher or lower.
        away + up
            * (to.norm()
                * if self.rank.0.is_multiple_of(2) {
                    0.1
                } else {
                    -0.1
                })
    }
}

/// Angle from one to the next when they fan out, and the most, rad.
const FAN: f64 = 0.55;
/// See [`FAN`].
const MOST_FAN: f64 = 1.1;
/// Those who fight together send their missiles so that all arrive at once: every so many
/// seconds.
const VOLLEY: f64 = 12.0;

/// How long a missile needs for so many metres: with its engine burning evenly at first, then
/// carried on, s.
fn flight_time(far: f64) -> f64 {
    let m = combat::Kind::Seeker.make();
    let speed = m.fuel * (1.0 - m.reserve);
    let burnt = speed * speed / (2.0 * m.burn);
    let burning = libm::sqrt(2.0 * far.min(burnt) / m.burn);
    m.light + burning + (far - burnt).max(0.0) / speed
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
    if s.crafts_boarded(i) {
        // Everybody has their hands full.
        x.rules.stop_turning = true;
        x.controls.halt = true;
        return (x, None);
    }
    let drones = fight.drones.iter().map(|d| (d.id, d.r));
    let ships = (0..fight.crafts.len())
        .filter(|&k| fight.foe(i, k))
        .map(|k| (fight.crafts[k].id, fight.crafts[k].ship.r));
    // The nearest, but who is hurt already seems nearer to a good pilot.
    let worth = |id: u32, to: Vec3| {
        let hull = fight.index(id).map_or(1.0, |k| fight.crafts[k].ship.hull);
        to.norm()
            * if skill == Skill::Easy {
                1.0
            } else {
                0.5 + 0.5 * hull
            }
    };
    let prey = drones
        .chain(ships)
        .map(|(id, r)| (id, r - ship.r))
        .min_by(|a, b| worth(a.0, a.1).total_cmp(&worth(b.0, b.1)));
    let squad = Squad::of(fight, i);
    let team = skill != Skill::Easy && !squad.alone();
    // Big ships stay behind and send missiles, the small ones go in.
    let room = match ship.class {
        Class::Kestrel => skill.room(),
        _ if !team => skill.room(),
        Class::Heron => skill.room().max(1_800.0),
        Class::Albatross => skill.room().max(2_800.0),
    };
    // Hurt or hot it goes behind the biggest of its friends until it is better.
    let cover = squad
        .anchor
        .filter(|_| team && (ship.hull < 0.45 || ship.heat > 0.75 || ship.exhausted))
        .and_then(|k| {
            let friend = fight.crafts[k].ship.r - ship.r;
            let (_, to) = prey?;
            Some(friend + unit(friend - to) * 500.0)
        });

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
            .aim_ahead(i, GUN_REACH)
            .filter(|a| (a.r - ship.r).norm() < skill.guns());
        let way = match prey {
            // Nobody fights in a harbour.
            _ if home.norm() > leash || craft.shelter => home,
            Some(_) if cover.is_some_and(|c| c.norm() > 300.0) => cover.unwrap_or(home),
            // Past it on one side rather than into it.
            Some((_, to)) if to.norm() < room => {
                nose - to * (nose.dot(to) / to.dot(to)) + up * 0.05
            }
            Some((_, to)) if team && guns.is_none() && to.norm() > 2_500.0 => squad.fan(to, up),
            Some((_, to)) => guns.map_or(to, |a| a.dir),
            // Nobody to fight: round the meeting place.
            None => home.cross(up) + home * 0.3,
        };
        turn_to(&mut c, fight, i, unit(way));
        // Close by the guns are faster than a missile.
        c.fire = coming.is_empty()
            && ship.heat < skill.reserve()
            && guns.is_some_and(|a| a.dir.dot(nose) > libm::cos(GUN_AIM) && a.chance > 0.35)
            && guns.is_some_and(|a| s.open_line(i, a.id));
        c.target = guns.map_or(0, |a| a.id);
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
    if let Some(away) = swerve(fight, i) {
        let body = ship.attitude.inverse().apply(away);
        (x.controls.up, x.controls.right) = (body.y.clamp(-1.0, 1.0), body.z.clamp(-1.0, 1.0));
        x.controls.drift = false;
        turn_to(&mut x.controls, fight, i, unit(ship.attitude.nose() + away));
    }

    let (salvo, reach) = skill.salvo();
    // For a drone two are enough.
    let drone = |id: u32| fight.drones.iter().any(|d| d.id == id);
    let most = salvo.min(if prey.is_some_and(|p| drone(p.0)) {
        2
    } else {
        salvo
    });
    let pause = if skill == Skill::Easy { 900 } else { 120 };
    // A salvo starts once its missiles are loaded and the last one is over; its missiles follow
    // each other every third of a second, so that they reach the point defence together.
    // Several share a clock instead, by which all their missiles arrive together; and nobody
    // waits when the guns of the prey are too hot to fire.
    let now = |id: u32, far: f64| {
        let k = fight.index(id).map(|k| &fight.crafts[k].ship);
        if skill != Skill::Easy && k.is_some_and(|s| s.overheated) {
            return true;
        }
        if !team {
            return craft.tubes >= most && (fight.steps + craft.id * 97).is_multiple_of(pause);
        }
        let there = libm::fmod(fight.time().0 + flight_time(far), VOLLEY);
        craft.tubes >= most.min(craft.tubes_whole()) && there < 0.3
    };
    let ready = |id: u32, far: f64| {
        let sent = |m: &&combat::Missile| m.by == craft.id && m.after == id;
        let mine: Vec<f64> = fight.missiles.iter().filter(sent).map(|m| m.age).collect();
        match mine.len() {
            0 => now(id, far),
            n => mine.iter().all(|&age| (0.3..3.0).contains(&age)) && n < most as usize,
        }
    };
    let shot = prey
        .filter(|&(id, to)| to.norm() < reach && ready(id, to.norm()) && fight.can_launch(i, id))
        .filter(|&(id, _)| s.open_line(i, id))
        .map(|(id, _)| id);
    (x, shot)
}
