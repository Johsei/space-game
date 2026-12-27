//! Boarding (E-064): over to another ship in a pod or a suit, through its hull, and to its helm.
//!
//! From the own ship a player sends themselves after a ship of another team: with a few of the
//! crew in a *pod*, or alone in a *suit*. Both fly like guided missiles ([`crate::combat`]), so
//! the point defence of the target fires at them; a pod stands some rounds, a suit is hard to hit.
//! They do not go off but match speeds, take hold of the hull at a place that belongs to the class
//! ([`Breach`]) and burn a hole. Inside waits the crew ([`crate::folk`]).
//!
//! Whoever stands beside the helm for [`TAKING`] while nobody else holds the bridge has the ship:
//! it changes its team, its crew gives up, and it fights on for the others. One of them may take
//! its helm ([`State::change_ships`]) and leave the old ship to its computer.
//!
//! **Computer opponents do the same now and then (E-065)**: a pod with a few of their crew, never
//! to anybody who is not at home, never in the universe. Nobody leads those people, they go for the
//! bridge by themselves ([`Role::Boarder`] of 0). A player flying alone whose ship is taken has
//! lost it as if it had been shot down; in a room they get a new one.
//!
//! **Nobody is lost.** A pod that is shot down, a target that goes up, somebody who falls: the
//! player is back at their own helm. Meanwhile the ship's computer flies the own ship, and it does
//! not fire at one with own people on board. In the universe (E-049) nobody boards anybody.
//!
//! **Simplifications**: the new crew of a ship has everything on it working again at once; the way back needs no time; the hole is sealed, no air is lost; companions
//! are there again for the next pod; a pod flies through the radiators of its target.

use crate::arsenal::Make;
use crate::bots::Skill;
use crate::class::Class;
use crate::combat::{Craft, Happening, Kind, Lock, Missile};
use crate::folk::{Folk, Role, crew};
use crate::inside::{Breach, ship};
use crate::person::{Person, Place};
use crate::pilot::{Attitude, STEP};
use crate::rng::Rng;
use crate::sortie::{Phase, State};
use crate::units::{Meters, MetersPerSecond, Seconds};
use crate::vec3::Vec3;

/// How near the other ship has to be …
pub const RANGE: Meters = Meters(3_000.0);
/// … and how slowly it may move against the own one.
pub const SPEED: MetersPerSecond = MetersPerSecond(300.0);
/// How long it takes to burn through the hull from a pod, and with what a suit carries.
pub const BURN: (Seconds, Seconds) = (Seconds(5.0), Seconds(8.0));
/// How long one has to hold the bridge.
pub const TAKING: Seconds = Seconds(5.0);
/// Time until the next pod or suit is ready.
pub const READY: Seconds = Seconds(25.0);
/// Boarders this near to the helm have their hands on it, m.
const AT_HELM: f64 = 2.2;
/// So long after the last shot everything on board is as it was, s.
const AFTERMATH: f64 = 20.0;
/// This near to where it lies at the hull it takes hold, m, …
const HOLD: f64 = 2.5;
/// … if it is no faster than this against it, m/s.
const TOUCH: f64 = 14.0;
/// Fastest it closes in, m/s.
const CLOSING: f64 = 280.0;
/// It aims at a place this far beside the hull until it is on the right side of it, m.
const BESIDE: f64 = 45.0;
/// How far the middle of a pod, and of a suit, is outside while it burns, m: the collar at its bow
/// lies against the hull.
pub const OUTSIDE: (f64, f64) = (2.0, 1.15);
/// How fast it closes the last gap once it has taken hold: so much for every metre, 1/s, and so
/// much in any case, m/s. With that it meets the hull.
const DRAW_IN: (f64, f64) = (2.0, 1.2);
/// How it comes to rest before the hull: speed for every metre that is left, 1/s, and how firmly
/// it holds the speed it wants, 1/s.
const HALT: (f64, f64) = (2.5, 8.0);
/// Over this distance it turns its bow to the hull, m.
const LINE_UP: f64 = 60.0;
/// Time until a computer opponent has another pod ready, s.
const BOT_READY: f64 = 90.0;
/// How often a computer opponent thinks about it, s, and how likely it is then to do it, by
/// [`Skill`].
const BOT_THINKS: f64 = 5.0;
/// See [`BOT_THINKS`].
const BOT_BOARDS: [f64; 3] = [0.08, 0.15, 0.2];

/// A pod or suit that has taken hold of a hull; later the hole it has made.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Boat {
    /// Its number, the same as in flight.
    pub id: u32,
    /// The ship it came from, and its team.
    pub by: u32,
    /// See [`Boat::by`].
    pub team: u32,
    /// The ship it holds on to.
    pub on: u32,
    /// Which of [`crate::inside::Plan::breaches`].
    pub hole: u8,
    /// A pod; else a suit.
    pub pod: bool,
    /// Seconds until it is through; 0: the hole is open.
    pub left: f64,
    /// From where it holds on to where it is, in the axes of the ship, m: it is drawn in.
    pub gap: Vec3,
}

/// How far the middle of a pod or suit is from the hull it holds on to.
const fn outside_by(pod: bool) -> f64 {
    if pod { OUTSIDE.0 } else { OUTSIDE.1 }
}

/// Where a pod or suit at `p` points its bow, in the axes of its target: at hole `n`, close by it
/// more and more straight at the hull.
fn bow(class: Class, n: u8, p: Vec3) -> Vec3 {
    let (at, out) = outside(class, n);
    let to = at - p;
    let far = to.norm();
    let near = (1.0 - far / LINE_UP).clamp(0.0, 1.0);
    let way = to / far.max(1e-6) * (1.0 - near) - out * near;
    way / way.norm().max(1e-6)
}

/// How many of the crew come along in a pod.
#[must_use]
pub const fn squad(class: Class) -> u32 {
    match class {
        Class::Kestrel => 2,
        Class::Heron | Class::Albatross => 3,
    }
}

/// Where hole `n` of a class is on the outside of its hull, in body axes, and the way out.
#[must_use]
pub fn outside(class: Class, n: u8) -> (Vec3, Vec3) {
    let holes = ship(class).breaches;
    let b = holes[usize::from(n) % holes.len()];
    (b.skin, Vec3::new(0.0, 0.0, b.side))
}

/// The hole on the side of a ship from which somebody at `r` comes.
fn nearest(craft: &Craft, (r, _): (Vec3, Vec3), from: Vec3) -> u8 {
    let p = craft.ship.attitude.inverse().apply(from - r);
    u8::from(p.z > 0.0)
}

/// Flies a pod or suit for one step: beside its target, then to the hole, at a speed at which it
/// can still stop.
pub(crate) fn steer(m: &mut Missile, make: &Make, target: &Craft) {
    let ship = &target.ship;
    let (r, v) = target.was;
    let (at, out) = outside(ship.class, nearest(target, target.was, m.r));
    let out = ship.attitude.apply(out);
    let hole = r + ship.attitude.apply(at) + out * outside_by(m.kind == Kind::Pod);
    let off = m.r - hole;
    let beside = off.dot(out) < 0.6 * off.norm() && off.norm() > 6.0;
    let goal = if beside { hole + out * BESIDE } else { hole };
    let to = goal - m.r;
    let far = to.norm().max(1e-6);
    // Far out it can stop with half of its thrust, the other half is left for whatever the other
    // one does; the last metres it only creeps, or it would go right through the hull.
    let soft = make.burn / (2.0 * HALT.0);
    let speed = ((make.burn * far + soft * soft).sqrt() - soft).min(CLOSING);
    // The hole goes round with its ship.
    let v = v + ship.attitude.apply(ship.rate.cross(at));
    let want = v + to / far * speed;
    // As it comes nearer it has to become slower: what that takes is known before it is late.
    let brake = if speed < CLOSING {
        make.burn * speed / (2.0 * (speed + soft))
    } else {
        0.0
    };
    let push = (want - m.v) * HALT.1 - to / far * brake + ship.attitude.apply(ship.thrust);
    let size = push.norm();
    if m.age < make.light || size < 1e-6 {
        m.push = 0.0;
        return;
    }
    m.push = size.min(make.burn).min(m.fuel / STEP.0);
    m.nose = push / size;
    m.fuel -= m.push * STEP.0;
}

/// Which hole a pod at `r` is after.
#[must_use]
pub fn nearest_hole(target: &Craft, r: Vec3) -> u8 {
    nearest(target, (target.ship.r, target.ship.v), r)
}

impl State {
    /// Whether player `i` can send themselves over to ship `target` now.
    #[must_use]
    pub fn can_board(&self, i: usize, target: u32) -> bool {
        let (f, c) = (&self.flights[i], &self.fight.crafts[i]);
        let there = self.fight.index(target).is_some_and(|k| {
            let t = &self.fight.crafts[k];
            let foe = t.team != c.team && t.alive() && !t.shelter;
            foe && (t.ship.r - c.ship.r).norm() < RANGE.0
                && (t.ship.v - c.ship.v).norm() < SPEED.0
                && self.flights[k].phase == Phase::Free
        });
        there
            && self.universe.is_none()
            && f.phase == Phase::Free
            && f.hangar <= 0.0
            && !c.shelter
            && f.person.place == Place::Ship(c.id)
            && f.person.out <= 0.0
    }

    /// Player `i` goes over to ship `target`, in a pod with some of the crew or alone in a suit.
    pub fn go_over(&mut self, i: usize, target: u32, pod: bool) {
        if !self.can_board(i, target) || self.fight.mirror {
            return;
        }
        let c = self.fight.crafts[i];
        let Some(k) = self.fight.index(target) else {
            return;
        };
        let id = self.fight.id();
        let to = self.fight.crafts[k].ship.r - c.ship.r;
        // Out of the own hull at a hole that nobody had to burn: the side where the other one is.
        let (at, out) = outside(
            c.ship.class,
            nearest(&c, (c.ship.r, c.ship.v), c.ship.r + to),
        );
        let out = c.ship.attitude.apply(out);
        let r = c.ship.r + c.ship.attitude.apply(at) + out * 3.0;
        let kind = if pod { Kind::Pod } else { Kind::Suit };
        self.fight.missiles.push(Missile {
            id,
            by: c.id,
            team: c.team,
            kind,
            r,
            v: c.ship.v + out * 30.0,
            nose: out,
            push: 0.0,
            fuel: kind.make().fuel,
            age: 0.0,
            after: target,
            lock: Lock::Ship(target),
        });
        let f = &mut self.flights[i];
        if f.bot {
            // Its pilot stays where they are.
            f.hangar = BOT_READY;
            return;
        }
        f.hangar = READY.0;
        f.person = Person {
            health: f.person.health,
            ..Person::standing(Place::Pod(id), Vec3::ZERO, 0.0)
        };
        self.mark_boarded();
    }

    /// Whom the computer opponent on ship `i` sends a pod to now, if anybody. It remembers nothing:
    /// the same moment always gives the same answer.
    #[must_use]
    pub fn wants_to_board(&self, i: usize, skill: Skill) -> Option<u32> {
        let me = &self.fight.crafts[i];
        let beat = (BOT_THINKS / STEP.0) as u32;
        if !(self.fight.steps + me.id * 53).is_multiple_of(beat) || !me.alive() {
            return None;
        }
        let mut dice = Rng::new(u64::from(self.fight.steps), &[0xB0A2, u64::from(me.id)]);
        let often = match skill {
            Skill::Easy => BOT_BOARDS[0],
            Skill::Medium => BOT_BOARDS[1],
            Skill::Hard => BOT_BOARDS[2],
        };
        if dice.next_f64() >= often || self.crafts_boarded(i) {
            return None;
        }
        let far = |k: usize| (self.fight.crafts[k].ship.r - me.ship.r).norm();
        let prey = (0..self.flights.len()).filter(|&k| {
            let c = &self.fight.crafts[k];
            let home = self.flights[k].person.place == Place::Ship(c.id);
            // One at a time, and only where somebody can do something about it.
            let free = !self.crafts_boarded(k)
                && !(self.fight.missiles.iter()).any(|m| m.kind.manned() && m.after == c.id);
            !self.flights[k].bot && home && free && self.can_board(i, c.id)
        });
        prey.min_by(|&a, &b| far(a).total_cmp(&far(b)))
            .map(|k| self.fight.crafts[k].id)
    }

    /// Everything about boarding for one step.
    pub(crate) fn board_ships(&mut self) {
        for f in &mut self.flights {
            f.hangar = (f.hangar - STEP.0).max(0.0);
        }
        for b in &mut self.boats {
            let far = b.gap.norm();
            let step = (DRAW_IN.0 * far + DRAW_IN.1) * STEP.0;
            b.gap = b.gap * (1.0 - step / far.max(step));
        }
        if !self.fight.mirror {
            self.latch();
            self.burn();
            self.come_home();
            self.hold_bridges();
            self.lose_bridges();
            self.settle_down();
        } else {
            for b in &mut self.boats {
                // The host says when they are through.
                b.left = if b.gap.norm() > 0.0 {
                    b.left
                } else if b.left > 0.0 {
                    (b.left - STEP.0).max(1e-3)
                } else {
                    0.0
                };
            }
        }
        self.mark_boarded();
    }

    /// Pods and suits that have reached their ship take hold of it.
    fn latch(&mut self) {
        let mut held = Vec::new();
        let new = |m: &&Missile| m.kind.manned() && m.age < 1.5 * STEP.0;
        if let Some(&m) = self.fight.missiles.iter().find(new) {
            self.fight.note(Happening::Boarding, m.r, m.after, m.by);
        }
        for m in self.fight.missiles.iter().filter(|m| m.kind.manned()) {
            let Some(k) = self.fight.index(m.after) else {
                continue;
            };
            let c = &self.fight.crafts[k];
            let hole = nearest(c, (c.ship.r, c.ship.v), m.r);
            let pod = m.kind == Kind::Pod;
            let (at, out) = outside(c.ship.class, hole);
            let gap = c.ship.attitude.inverse().apply(m.r - c.ship.r) - at - out * outside_by(pod);
            if c.alive() && gap.norm() < HOLD && (m.v - c.ship.v).norm() < TOUCH {
                held.push(Boat {
                    id: m.id,
                    by: m.by,
                    team: m.team,
                    gap,
                    on: c.id,
                    hole,
                    pod,
                    left: if pod { BURN.0.0 } else { BURN.1.0 },
                });
            }
        }
        for b in held {
            self.fight.missiles.retain(|m| m.id != b.id);
            // Two do not fit side by side; through an old hole it goes fast.
            let old = |o: &Boat| o.on == b.on && o.hole == b.hole;
            let open = self.boats.iter().any(|o| old(o) && o.left <= 0.0);
            self.boats.retain(|o| !old(o) || o.left > 0.0);
            let left = if open { 1.0 } else { b.left };
            self.boats.push(Boat { left, ..b });
            if let Some(k) = self.fight.index(b.on) {
                let c = &self.fight.crafts[k];
                let (r, class) = (c.ship.r, c.ship.class);
                self.fight.note(Happening::Latched, r, b.on, b.by);
                self.raise_alarm(b.on, ship(class).breaches[usize::from(b.hole)].at);
            }
        }
    }

    /// Burns on; whoever is through goes in.
    fn burn(&mut self) {
        for n in 0..self.boats.len() {
            let b = self.boats[n];
            if b.left <= 0.0 {
                continue;
            }
            if b.gap.norm() > 0.0 {
                // Its collar does not touch the hull yet.
                continue;
            }
            self.boats[n].left = (b.left - STEP.0).max(0.0);
            if self.boats[n].left <= 0.0 {
                self.enter_through(&b);
            }
        }
    }

    fn enter_through(&mut self, b: &Boat) {
        let Some(k) = self.fight.index(b.on) else {
            return;
        };
        let class = self.fight.crafts[k].ship.class;
        let plan = ship(class);
        let Breach { at, side, .. } = plan.breaches[usize::from(b.hole)];
        self.fight
            .note(Happening::BrokenIn, self.fight.crafts[k].ship.r, b.on, b.by);
        self.daze(b.on, at);
        // The way in, rad: from the left wall to the right side and the other way round.
        let heading = side * crate::constants::PI / 2.0;
        let place = Place::Ship(b.on);
        let there = |x: f64, z: f64| plan.stand(at + Vec3::new(x, 0.0, -side * z), |_| false);
        let mut leader = 0;
        for f in &mut self.flights {
            let me = f.person;
            if me.place == Place::Pod(b.id) {
                leader = b.by;
                let mut gun = me.gun;
                gun.out = true;
                f.person = Person {
                    health: me.health,
                    gun,
                    // Where they look stays where they look.
                    turned: crate::person::wrapped(heading - me.heading),
                    ..Person::standing(place, there(0.0, 0.7), heading)
                };
            }
        }
        if b.pod {
            let from = self.fight.index(b.by);
            let many = if leader == 0 {
                // As many as have a chance against the crew that is there.
                crew(class).0.div_ceil(2)
            } else {
                from.map_or(2, |i| squad(self.fight.crafts[i].ship.class))
            };
            for n in 0..many {
                let x = [-0.6, 0.6, 0.0, 0.9][n as usize % 4];
                let z = if n < 2 { 0.4 } else { 1.4 };
                let who = Person::standing(place, there(x, z), heading);
                self.add_folk(b.team, Role::Boarder(leader), who);
            }
        }
    }

    /// Whose pod is gone, or whose target cannot be boarded any more, is back at their own helm.
    /// Whoever loses the own ship while they are on one they have taken goes on with that one.
    fn come_home(&mut self) {
        for i in 0..self.flights.len() {
            let gone = matches!(self.flights[i].phase, Phase::Lost(_));
            let (own, team) = (self.fight.crafts[i].id, self.fight.crafts[i].team);
            let id = match self.flights[i].person.place {
                Place::Pod(id) => id,
                Place::Ship(on) if on != own => {
                    let Some(k) = self.fight.index(on) else {
                        self.to_helm(i);
                        continue;
                    };
                    let c = &self.fight.crafts[k];
                    if !c.alive() {
                        let r = self.fight.crafts[i].ship.r;
                        self.fight.note(Happening::TurnedBack, r, own, 0);
                        self.to_helm(i);
                    } else if gone && c.prize && c.team == team {
                        self.change_ships(i, k);
                    }
                    continue;
                }
                _ => continue,
            };
            let flies = self.fight.missiles.iter().find(|m| m.id == id);
            let good = |on: u32| self.worth_boarding(on, team);
            let held = self.boats.iter().find(|b| b.id == id && b.left > 0.0);
            let on = flies.filter(|m| m.lock != Lock::Lost).map(|m| m.after);
            if on.or(held.map(|b| b.on)).is_some_and(good) {
                continue;
            }
            self.fight.missiles.retain(|m| m.id != id);
            self.boats.retain(|b| b.id != id);
            let r = self.fight.crafts[i].ship.r;
            self.fight.note(Happening::TurnedBack, r, own, 0);
            self.to_helm(i);
        }
        // Computer opponents give up the same way, only that nobody has to be brought back.
        let led = |id: u32| {
            let mut all = self.flights.iter();
            all.any(|f| f.person.place == Place::Pod(id))
        };
        let on = self.boats.iter().filter(|b| b.left > 0.0);
        let on = on.map(|b| (b.id, b.on, b.team));
        let way = self.fight.missiles.iter().filter(|m| m.kind.manned());
        let way = way.map(|m| (m.id, m.after, m.team));
        let idle: Vec<u32> = way
            .chain(on)
            .filter(|&(id, on, team)| !led(id) && !self.worth_boarding(on, team))
            .map(|x| x.0)
            .collect();
        self.fight.missiles.retain(|m| !idle.contains(&m.id));
        self.boats.retain(|b| !idle.contains(&b.id));
    }

    /// Whether people of `team` still want to get into ship `id`.
    fn worth_boarding(&self, id: u32, team: u32) -> bool {
        self.fight.index(id).is_some_and(|k| {
            let c = &self.fight.crafts[k];
            c.alive() && !c.shelter && c.team != team
        })
    }

    /// Boarders without a leader who are on ship `id` and still on their feet: their teams.
    fn stormed(&self, id: u32) -> impl Iterator<Item = (u32, Vec3)> + '_ {
        let there = move |f: &&Folk| f.me.place == Place::Ship(id) && f.role == Role::Boarder(0);
        let awake = self.folk.iter().filter(there).filter(|f| f.awake());
        awake.map(|f| (f.team, f.me.r))
    }

    /// Notes which ships have people of another team on board or on their way.
    fn mark_boarded(&mut self) {
        for k in 0..self.fight.crafts.len() {
            let (id, team) = (self.fight.crafts[k].id, self.fight.crafts[k].team);
            let flying = |pod: u32| {
                let m = self.fight.missiles.iter().find(|m| m.id == pod);
                let b = self.boats.iter().find(|b| b.id == pod);
                m.map(|m| m.after).or(b.map(|b| b.on)) == Some(id)
            };
            let on = self.flights.iter().zip(&self.fight.crafts).find(|(f, c)| {
                c.team != team
                    && match f.person.place {
                        Place::Ship(x) => x == id,
                        Place::Pod(pod) => flying(pod),
                        Place::Station(_) | Place::Quarter => false,
                    }
            });
            let storm = self.stormed(id).map(|s| s.0).find(|t| *t != team);
            let on = on.map(|(_, c)| c.team).or(storm);
            self.fight.crafts[k].boarded = on.unwrap_or(0);
        }
    }

    /// Whether boarders are inside ship `i` or at its hull.
    #[must_use]
    pub fn crafts_boarded(&self, i: usize) -> bool {
        let id = self.fight.crafts[i].id;
        let team = self.fight.crafts[i].team;
        let inside = self.flights.iter().zip(&self.fight.crafts);
        let mut inside = inside.filter(|(f, c)| c.team != team && f.person.out <= 0.0);
        inside.any(|(f, _)| f.person.place == Place::Ship(id))
            || self.boats.iter().any(|b| b.on == id && b.left > 0.0)
            || self.stormed(id).any(|s| s.0 != team)
    }

    /// How long boarders without a leader hold the bridge of each ship; long enough, and they have
    /// it.
    fn lose_bridges(&mut self) {
        for k in 0..self.flights.len() {
            let c = self.fight.crafts[k];
            let helm = ship(c.ship.class).helm.map(|h| h.beside);
            let at_it = |r: Vec3| helm.is_some_and(|h| (h - r).norm() < AT_HELM);
            let team = (self.stormed(c.id))
                .find(|s| s.0 != c.team && at_it(s.1))
                .map(|s| s.0)
                .filter(|_| c.alive());
            if team.is_some() && self.whereabouts(k).seated {
                // They are pulled out of the seat.
                self.leave_seat(k);
            }
            let team = team.filter(|&t| !self.bridge_held(c.id, t));
            let losing = &mut self.flights[k].losing;
            let Some(team) = team else {
                *losing = (*losing - 2.0 * STEP.0).max(0.0);
                continue;
            };
            *losing += STEP.0;
            if *losing >= TAKING.0 {
                *losing = 0.0;
                let from = self.boats.iter().find(|b| b.on == c.id && b.team == team);
                self.change_hands(k, team, from.map_or(0, |b| b.by));
            }
        }
    }

    /// After a fight: once nobody is left to fight against for a while, whoever was knocked out
    /// gets up again, the boarders are led away, and the holes are welded up.
    fn settle_down(&mut self) {
        for n in 0..self.crowds.len() {
            let Place::Ship(id) = self.crowds[n].place else {
                continue;
            };
            let Some(k) = self.fight.index(id) else {
                continue;
            };
            let over = self.crowds[n].alarm.is_some()
                && !self.crowds[n].beaten
                && !self.flights[k].bot
                && !self.crafts_boarded(k);
            let c = &mut self.crowds[n];
            c.calm = if over { c.calm + STEP.0 } else { 0.0 };
            // Nobody vanishes before somebody's eyes.
            let watched = (self.flights.iter())
                .any(|f| f.person.place == Place::Ship(id) && !f.person.seated);
            if c.calm < AFTERMATH || (watched && c.calm < 4.0 * AFTERMATH) {
                continue;
            }
            (c.calm, c.alarm) = (0.0, None);
            let team = self.fight.crafts[k].team;
            self.boats.retain(|b| b.on != id);
            self.recover(id, team);
        }
    }

    /// Whoever holds a bridge long enough has the ship.
    fn hold_bridges(&mut self) {
        for i in 0..self.flights.len() {
            let me = self.flights[i].person;
            let (team, own) = (self.fight.crafts[i].team, self.fight.crafts[i].id);
            let k = self.beside_helm(i).filter(|&k| {
                let c = &self.fight.crafts[k];
                k != i && c.team != team && c.alive() && me.out <= 0.0
            });
            let free = k.filter(|&k| !self.bridge_held(self.fight.crafts[k].id, team));
            let held = &mut self.flights[i].holding;
            let Some(k) = free else {
                *held = (*held - 2.0 * STEP.0).max(0.0);
                continue;
            };
            *held += STEP.0;
            if *held >= TAKING.0 {
                *held = 0.0;
                self.take_ship(k, own);
            }
        }
    }

    /// Ship `k` belongs to the team of ship `by` from now on.
    fn take_ship(&mut self, k: usize, by: u32) {
        let Some(i) = self.fight.index(by) else {
            return;
        };
        self.change_hands(k, self.fight.crafts[i].team, by);
    }

    /// Ship `k` belongs to `team` from now on; people from ship `by` have taken it.
    fn change_hands(&mut self, k: usize, team: u32, by: u32) {
        let (id, r) = (self.fight.crafts[k].id, self.fight.crafts[k].ship.r);
        self.give_up(id);
        let c = &mut self.fight.crafts[k];
        c.team = team;
        c.prize = true;
        c.boarded = 0;
        c.struck_by = 0;
        c.revive();
        self.fight.count(by, |t| t.ships_taken += 1);
        self.fight.note(Happening::Taken, r, id, by);
        // What it has sent no longer knows friend from foe: it goes off.
        self.fight
            .missiles
            .retain(|m| m.by != id || m.kind.manned());
    }

    /// Player `i` changes over to ship `k`, one that was taken; the old ship is `k` from then on.
    /// Every player's ship keeps its number, so only what flies under it changes.
    pub(crate) fn change_ships(&mut self, i: usize, k: usize) {
        let (a, b) = (self.fight.crafts[i].id, self.fight.crafts[k].id);
        let swap = |id: &mut u32| {
            *id = match *id {
                x if x == a => b,
                x if x == b => a,
                x => x,
            };
        };
        self.fight.crafts.swap(i, k);
        self.flights.swap(i, k);
        let person = self.flights[i].person;
        self.flights[i].person = self.flights[k].person;
        self.flights[k].person = person;
        let (hangar, bot) = (self.flights[i].hangar, self.flights[i].bot);
        (self.flights[i].hangar, self.flights[i].bot) =
            (self.flights[k].hangar, self.flights[k].bot);
        (self.flights[k].hangar, self.flights[k].bot) = (hangar, bot);
        let (one, two) = (self.fight.crafts[i], self.fight.crafts[k]);
        for (n, id, old, prize) in [(i, a, two, false), (k, b, one, true)] {
            let c = &mut self.fight.crafts[n];
            (c.id, c.tally, c.prize) = (id, old.tally, prize);
        }
        // Whoever is somewhere, or after something, is there and after it still.
        let people = self.flights.iter_mut().map(|f| &mut f.person);
        let folk = self.folk.iter_mut().map(|f| &mut f.me);
        for p in people.chain(folk) {
            if let Place::Ship(id) = &mut p.place {
                swap(id);
            }
        }
        for c in &mut self.crowds {
            if let Place::Ship(id) = &mut c.place {
                swap(id);
            }
        }
        for m in &mut self.fight.missiles {
            swap(&mut m.after);
            if let Lock::Ship(id) = &mut m.lock {
                swap(id);
            }
        }
        for d in &mut self.fight.drones {
            swap(&mut d.after);
        }
        for b in &mut self.boats {
            swap(&mut b.on);
        }
    }

    /// Makes a ship of its own out of ship `k`, with everybody on board, when `k` gets a new one:
    /// the ship of a player that somebody has taken. Answers its number.
    pub(crate) fn split_off(&mut self, k: usize) -> u32 {
        let old = self.fight.crafts[k].id;
        let id = self.fight.id();
        let mut c = self.fight.crafts[k];
        c.id = id;
        c.tally = Default::default();
        let mut f = self.flights[k].clone();
        f.person = Person::at_helm(id);
        f.bot = true;
        self.fight.crafts.push(c);
        self.flights.push(f);
        for (n, f) in self.flights.iter_mut().enumerate() {
            // Its own player is about to get the new one.
            if n != k && f.person.place == Place::Ship(old) {
                f.person.place = Place::Ship(id);
            }
        }
        for f in &mut self.folk {
            if f.me.place == Place::Ship(old) {
                f.me.place = Place::Ship(id);
            }
        }
        for c in &mut self.crowds {
            if c.place == Place::Ship(old) {
                c.place = Place::Ship(id);
            }
        }
        for b in &mut self.boats {
            if b.on == old {
                b.on = id;
            }
        }
        id
    }

    /// Where the axes of a pod or suit are, in flight or at the hull: x to where it is going, y up
    /// as on the ship it is after.
    #[must_use]
    pub fn pod_axes(&self, id: u32) -> Option<(Vec3, Attitude)> {
        let axes = |nose: Vec3, up: Vec3| {
            let side = nose.cross(up);
            let side = if side.norm() > 1e-6 {
                side / side.norm()
            } else {
                Attitude::facing(nose).apply(Vec3::new(0.0, 0.0, 1.0))
            };
            Attitude::with_axes(nose, side.cross(nose), side)
        };
        let up = Vec3::new(0.0, 1.0, 0.0);
        if let Some(m) = self.fight.missiles.iter().find(|m| m.id == id) {
            let c = &self.fight.crafts[self.fight.index(m.after)?];
            let p = c.ship.attitude.inverse().apply(m.r - c.ship.r);
            let nose = bow(c.ship.class, nearest(c, (c.ship.r, c.ship.v), m.r), p);
            let nose = c.ship.attitude.apply(nose);
            return Some((m.r, axes(nose, c.ship.attitude.apply(up))));
        }
        let b = self.boats.iter().find(|b| b.id == id)?;
        let ship = &self.fight.crafts[self.fight.index(b.on)?].ship;
        let (at, out) = outside(ship.class, b.hole);
        let p = at + out * outside_by(b.pod) + b.gap;
        let nose = ship.attitude.apply(bow(ship.class, b.hole, p));
        let at = ship.r + ship.attitude.apply(p);
        Some((at, axes(nose, ship.attitude.apply(up))))
    }

    /// Ships that `team` has taken and nobody of them is on, beyond the newest `most`.
    pub(crate) fn spare_prizes(&self, team: u32, most: usize) -> Vec<u32> {
        let here = |id: u32| {
            let mut others = self.flights.iter().zip(&self.fight.crafts);
            others.any(|(f, c)| c.id != id && f.person.place == Place::Ship(id))
        };
        let prizes = self
            .fight
            .crafts
            .iter()
            .filter(|c| c.prize && c.team == team && c.alive());
        let mut all: Vec<u32> = prizes.map(|c| c.id).collect();
        all.sort_unstable();
        all.truncate(all.len().saturating_sub(most));
        all.retain(|&id| !here(id));
        all
    }
}
