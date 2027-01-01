//! The side of a player: sends the sticks and shows the world as it is right now.
//!
//! What the host tells is old by the time it arrives, and what the player does takes as long to
//! get there. So the client goes on from the last snapshot through all steps that are not in it
//! yet. The own ship follows the same rules with the same numbers as at the host and is right to
//! the last bit; everybody else goes on turning and pushing as before, which over 150 ms is off
//! by about half a metre. Where a new snapshot disagrees, the picture glides over.

use std::collections::VecDeque;
use std::sync::Arc;

use sim::arena::{Mode, Order, Setup, alone, fair, obey};
use sim::class::Class;
use sim::combat::Event;
use sim::person::{Person, Place as Whereto, Shot, wrapped};
use sim::pilot::{Attitude, STEP};
use sim::scenery::STATIONS;
use sim::sortie::{Input, Phase, State};
use sim::trade::{Business, Deal};
use sim::wear::Wear;
use sim::{Seconds, Vec3};

use crate::book::{Member, identity};
use crate::host::STEPS_PER_TICK;
use crate::message::{Ask, Hello, Place, Refusal, Roster, Snapshot, Step, Tell, clean, rounded};

/// Without answers the own ship flies on alone for this many steps at most.
const MOST_AHEAD: usize = 120;
/// Most steps for one picture; after a longer break the rest is dropped.
const MOST_AT_ONCE: f64 = 12.0;
/// How long the picture takes to correct a wrong place, s. It starts and ends gently.
const GLIDE: f64 = 0.2;
/// Farther off than this it is a new place, not a wrong one, m.
const JUMP: f64 = 150.0;
/// Steps that wait at the host after a tick: fewest and most to aim for.
const RESERVE: (f64, f64) = (2.0, 14.0);

/// How far the picture of something is from where it is.
#[derive(Clone, Copy, Debug)]
struct Off {
    id: u32,
    place: Vec3,
    /// How fast `place` changes, m/s.
    speed: Vec3,
    turn: Attitude,
}

impl Off {
    /// Nearer to nothing after `dt`: a spring that does not swing.
    fn fade(&mut self, dt: f64) {
        let w = 1.0 / GLIDE;
        let e = libm::exp(-w * dt);
        let push = self.speed + self.place * w;
        self.place = (self.place + push * dt) * e;
        self.speed = (self.speed - push * (w * dt)) * e;
        self.turn = part(self.turn, e);
    }
}

/// Something with a place of its own in the picture.
struct Body {
    id: u32,
    r: Vec3,
    v: Vec3,
    attitude: Attitude,
    /// Of somebody on foot: `r` counts in the axes of this place.
    place: Option<Whereto>,
}

/// Number for somebody on foot whose ship has the number `id`, apart from those of all things.
const fn on_foot(id: u32) -> u32 {
    !id
}

/// The same for somebody who is no player.
const fn of_folk(id: u32) -> u32 {
    0x4000_0000 | id
}

/// A player in a room.
#[derive(Debug)]
pub struct Client {
    key: String,
    name: String,
    class: Class,
    setup: Setup,
    found: bool,
    /// See [`Hello::look`].
    pub look: u8,
    id: Option<u32>,
    refused: Option<Refusal>,
    business: Option<Business>,
    now: Option<State>,
    seen: Option<Snapshot>,
    /// Steps the host has not told about yet.
    open: VecDeque<Step>,
    unsent: Vec<Step>,
    orders: Vec<Order>,
    number: u32,
    rest: f64,
    off: Vec<Off>,
    roster: Roster,
    events: Vec<Event>,
    shots: Vec<Shot>,
    letters: Vec<Vec<u8>>,
    silent: f64,
    reserve: f64,
    waiting: f64,
    missed: u8,
    /// What the host has told about hits on the hulls.
    wear: Wear,
}

impl Client {
    /// A player before the first connection. The `key` is this player's secret, 8 to 40
    /// characters.
    #[must_use]
    pub fn new(key: &str, name: &str, class: Class, setup: Setup) -> Self {
        Self {
            key: key.to_owned(),
            name: clean(name),
            class,
            setup,
            found: false,
            look: 0,
            id: None,
            refused: None,
            business: None,
            now: None,
            seen: None,
            open: VecDeque::new(),
            unsent: Vec::new(),
            orders: Vec::new(),
            number: 0,
            rest: 0.0,
            off: Vec::new(),
            roster: Roster::default(),
            events: Vec::new(),
            shots: Vec::new(),
            letters: Vec::new(),
            silent: 0.0,
            reserve: 3.0,
            waiting: 3.0,
            missed: 0,
            wear: Wear::default(),
        }
    }

    /// A player of a universe before the first connection. `class` is for a new ship; `found`
    /// starts the universe if there is none yet.
    #[must_use]
    pub fn universe(key: &str, name: &str, class: Class, found: bool) -> Self {
        let mode = Mode::Universe;
        let setup = Setup {
            mode,
            ..Setup::default()
        };
        Self {
            found,
            ..Self::new(key, name, class, setup)
        }
    }

    /// A connection is there, the first or a new one.
    pub fn connected(&mut self) {
        self.id = None;
        self.refused = None;
        self.letters.clear();
        self.silent = 0.0;
        self.letters.push(
            Ask::Hello(Hello {
                version: crate::version(),
                key: self.key.clone(),
                name: self.name.clone(),
                class: self.class,
                setup: self.setup,
                found: self.found,
                look: self.look,
            })
            .encode(),
        );
    }

    /// Takes the messages to send.
    pub fn letters(&mut self) -> Vec<Vec<u8>> {
        std::mem::take(&mut self.letters)
    }

    /// Why the host does not want this player.
    #[must_use]
    pub fn refused(&self) -> Option<Refusal> {
        self.refused
    }

    /// Number of the player's ship.
    #[must_use]
    pub fn id(&self) -> Option<u32> {
        self.id
    }

    /// Who is there.
    #[must_use]
    pub fn roster(&self) -> &Roster {
        &self.roster
    }

    /// The last thing the host told.
    #[must_use]
    pub fn seen(&self) -> Option<&Snapshot> {
        self.seen.as_ref()
    }

    /// Seconds since the host was last heard.
    #[must_use]
    pub fn silent(&self) -> Seconds {
        Seconds(self.silent)
    }

    /// How far ahead of the last snapshot the picture is: the way there and back.
    #[must_use]
    pub fn ahead(&self) -> Seconds {
        Seconds(self.open.len() as f64 * STEP.0)
    }

    /// The world now, without the gliding.
    #[must_use]
    pub fn world(&self) -> Option<&State> {
        self.now.as_ref()
    }

    /// The own ship as a universe keeps it; unset in a room, and until the host has told about it.
    #[must_use]
    pub fn member(&self) -> Option<Member> {
        let now = self.world()?;
        let ship = now.record(now.fight.index(now.own)?)?;
        Some(Member {
            id: identity(&self.key),
            name: self.name.clone(),
            seen: ship.at,
            ship,
            scars: now.fight.wear.of(now.own).to_vec(),
            business: self.business.clone()?,
        })
    }

    /// Orders something with the next step.
    pub fn order(&mut self, order: Order) {
        if let Order::Board(class) = order {
            // The host does not do it either, see there.
            if self.business.as_ref().is_some_and(|b| !b.fits(class)) {
                return;
            }
            self.class = class;
        }
        if self.orders.len() < 8 {
            self.orders.push(order);
        }
    }

    /// Money and jobs, as the host has told last; unset in a room.
    #[must_use]
    pub fn business(&self) -> Option<&Business> {
        self.business.as_ref()
    }

    /// Wants to do business. The answer is a new [`Client::business`], or none if it was not possible.
    pub fn deal(&mut self, deal: Deal) {
        if self.id.is_some() {
            self.letters.push(Ask::Deal(deal).encode());
        }
    }

    /// Asks to start all over.
    pub fn restart(&mut self, setup: Setup) {
        self.setup = setup;
        self.letters.push(Ask::Restart(setup).encode());
    }

    /// What has happened since the last call, in the places of the world now.
    pub fn events(&mut self) -> Vec<Event> {
        std::mem::take(&mut self.events)
    }

    /// The shots with handguns since the last call, as the host has seen them.
    pub fn shots(&mut self) -> Vec<Shot> {
        std::mem::take(&mut self.shots)
    }

    /// Time goes on by `dt` with this input.
    pub fn advance(&mut self, dt: Seconds, input: &Input) {
        self.go_on(dt, Some(input));
    }

    /// Time goes on by `dt` and the player is there but not at the sticks: the ship's computer
    /// does the same as without them.
    pub fn rest(&mut self, dt: Seconds) {
        self.go_on(dt, None);
    }

    fn go_on(&mut self, dt: Seconds, input: Option<&Input>) {
        let dt = if dt.0.is_finite() { dt.0.max(0.0) } else { 0.0 };
        self.silent += dt;
        for o in &mut self.off {
            o.fade(dt);
        }
        if self.id.is_none() || self.now.is_none() {
            return;
        }
        // A little faster or slower, so that at the host there is always a step ready, but no
        // more than needed.
        let pace = 1.0 + ((self.reserve - self.waiting) * 0.01).clamp(-0.06, 0.04);
        self.rest = (self.rest + dt * pace / STEP.0).min(MOST_AT_ONCE);
        while self.rest >= 1.0 && self.open.len() < MOST_AHEAD {
            self.rest -= 1.0;
            self.number += 1;
            let Some(now) = &mut self.now else {
                return;
            };
            let input = match (input, now.fight.index(now.own)) {
                (Some(x), _) => *x,
                (None, Some(me)) => alone(now, me),
                (None, None) => Input::default(),
            };
            let step = Step {
                number: self.number,
                input: rounded(&input),
                orders: std::mem::take(&mut self.orders),
            };
            follow(now, &step);
            self.unsent.push(step.clone());
            self.open.push_back(step);
            if self.unsent.len() >= STEPS_PER_TICK as usize {
                let steps = std::mem::take(&mut self.unsent);
                self.letters.push(Ask::Steps(steps).encode());
            }
        }
    }

    /// A message from the host. Answers whether it made sense.
    pub fn receive(&mut self, bytes: &[u8]) -> bool {
        match Tell::decode(bytes) {
            None => return false,
            Some(Tell::Welcome(id)) => {
                if self.now.as_ref().is_some_and(|now| now.own != id) {
                    self.now = None;
                    self.off.clear();
                }
                // With the old ship the old picture stays until the host has told more.
                self.id = Some(id);
                self.number = 0;
                self.open.clear();
                self.unsent.clear();
                self.seen = None;
                self.wear.clear();
                self.rest = 0.0;
            }
            Some(Tell::Refused(why)) => {
                self.id = None;
                self.refused = Some(why);
            }
            Some(Tell::Roster(r)) => {
                self.roster = r;
                self.setup = self.roster.setup;
            }
            Some(Tell::Snapshot(s)) => self.look(*s),
            Some(Tell::Business(b)) => self.business = Some(*b),
            Some(Tell::Wear(x)) => {
                if x.anew {
                    self.wear.clear();
                }
                for (id, scars) in x.ships {
                    self.wear.set(id, 1.0, scars);
                }
            }
        }
        true
    }

    /// Goes on from what the host tells.
    fn look(&mut self, mut s: Snapshot) {
        if self.id != Some(s.world.own) {
            return;
        }
        // The way of a passage is calculated once, not twenty times a second.
        if let Some(i) = s.world.fight.index(s.world.own)
            && let Some(p) = s.passage
        {
            let known = self.now.as_ref().and_then(|now| {
                let i = now.fight.index(now.own)?;
                let course = now.flights[i].passage.clone()?;
                (course.passage == p).then_some(course)
            });
            let class = s.world.fight.crafts[i].ship.class;
            s.world.flights[i].passage = known.or_else(|| p.course(class).map(Arc::new));
        }
        self.silent = 0.0;
        while self.open.front().is_some_and(|x| x.number <= s.done) {
            self.open.pop_front();
        }
        // Ships that are gone take their scars with them, stations stay.
        let crafts = &s.world.fight.crafts;
        let there = |id| id >= STATIONS || crafts.iter().any(|c| c.id == id);
        self.wear.all.retain(|t| there(t.of));
        s.world.fight.wear = self.wear.clone();
        let mut new = s.world.clone();
        for step in &self.open {
            follow(&mut new, step);
        }
        self.keep_pace(&s);
        self.glide(&new);
        for n in &s.news {
            let at = match n.at {
                Place::Ship(id, off) => match new.fight.index(id) {
                    Some(i) => new.fight.crafts[i].ship.r + self.off(id).place + off,
                    None => continue,
                },
                Place::Station(body, r) => new.frame(body).out(r, Vec3::ZERO).0,
            };
            self.events.push(Event {
                what: n.what,
                at,
                to: n.to,
                by: n.by,
            });
        }
        // Nobody is looking: only the latest matter.
        let old = self.events.len().saturating_sub(100);
        self.events.drain(..old);
        self.shots.extend_from_slice(&s.shots);
        let old = self.shots.len().saturating_sub(40);
        self.shots.drain(..old);
        self.now = Some(new);
        self.seen = Some(s);
    }

    /// Learns how many steps have to wait at the host so that it never runs out.
    fn keep_pace(&mut self, s: &Snapshot) {
        if s.done == 0 {
            self.missed = s.missed;
            return;
        }
        self.waiting += (f64::from(s.waiting) - self.waiting) * 0.05;
        let missed = s.missed.wrapping_sub(self.missed);
        self.missed = s.missed;
        self.reserve += if missed > 0 {
            f64::from(missed.min(3))
        } else {
            // One step less after half a minute without trouble.
            -1.0 / 600.0
        };
        self.reserve = self.reserve.clamp(RESERVE.0, RESERVE.1);
    }

    fn off(&self, id: u32) -> Off {
        let none = Off {
            id,
            place: Vec3::ZERO,
            speed: Vec3::ZERO,
            turn: Attitude::IDENTITY,
        };
        self.off
            .iter()
            .find(|o| o.id == id)
            .copied()
            .unwrap_or(none)
    }

    /// Whatever is in another place than the picture had it glides there.
    fn glide(&mut self, new: &State) {
        let Some(old) = &self.now else {
            return;
        };
        // Places count from the player's origin, which moves along with the orbit.
        let (Some(from), Some(to)) = (origin(old), origin(new)) else {
            return;
        };
        let was = bodies(old);
        let off = bodies(new).into_iter().filter_map(|b| {
            let a = was.iter().find(|a| a.id == b.id)?;
            let last = self.off(b.id);
            let moved = if b.place.is_some() {
                Vec3::ZERO
            } else {
                to - from
            };
            let place = a.r + last.place - b.r + moved;
            (a.place == b.place && place.norm() < JUMP).then_some(Off {
                id: b.id,
                place,
                speed: a.v + last.speed - b.v,
                turn: last.turn.times(a.attitude).times(b.attitude.inverse()),
            })
        });
        self.off = off.collect();
    }

    /// The world to show: with everything gliding, and going on for the part of a step that has
    /// passed since the last whole one.
    #[must_use]
    pub fn shown(&self) -> Option<State> {
        let mut s = self.now.clone()?;
        let dt = self.rest.min(1.0) * STEP.0;
        s.time.0 += dt;
        s.follow_timetable();
        let move_on = |p: &mut Person, id: u32| {
            let o = self.off(id);
            p.r = p.r + p.v * dt + o.place;
            p.up = (p.up + p.rise * dt).max(0.0);
            p.heading = wrapped(p.heading + 2.0 * libm::atan2(o.turn.v.y, o.turn.w));
        };
        for f in &mut s.folk {
            move_on(&mut f.me, of_folk(f.id));
        }
        for (c, f) in s.fight.crafts.iter_mut().zip(&mut s.flights) {
            let o = self.off(c.id);
            if !f.person.seated {
                move_on(&mut f.person, on_foot(c.id));
            }
            f.origin = f.origin + c.around.reference * dt;
            if matches!(f.phase, Phase::Docked(_)) {
                // Moves in a circle with the station; it has to stay exactly at the port.
                c.ship.r =
                    c.ship.r + c.ship.v * dt + sim::sortie::gravity(c.ship.r) * (dt * dt / 2.0);
                continue;
            }
            c.ship.r = c.ship.r + c.ship.v * dt + o.place;
            let rate = c.ship.rate.norm();
            if rate > 1e-9 {
                let turned = Attitude::about(c.ship.rate / rate, rate * dt);
                c.ship.attitude = c.ship.attitude.times(turned);
            }
            c.ship.attitude = o.turn.times(c.ship.attitude);
        }
        for m in &mut s.fight.missiles {
            m.r = m.r + m.v * dt + self.off(m.id).place;
        }
        for d in &mut s.fight.drones {
            d.r = d.r + d.v * dt + self.off(d.id).place;
        }
        for p in &mut s.fight.rounds {
            p.r = p.r + p.v * dt;
        }
        for d in &mut s.fight.decoys {
            d.r = d.r + d.v * dt;
        }
        Some(s)
    }
}

/// One step of the own player in a world where everybody else just goes on.
fn follow(world: &mut State, step: &Step) {
    let Some(me) = world.fight.index(world.own) else {
        return;
    };
    for &order in &step.orders {
        obey(world, me, order);
    }
    let mut inputs = vec![Input::default(); world.flights.len()];
    inputs[me] = fair(step.input);
    world.step(&inputs);
}

fn origin(s: &State) -> Option<Vec3> {
    Some(s.flights[s.fight.index(s.own)?].origin)
}

fn bodies(s: &State) -> Vec<Body> {
    let f = &s.fight;
    let plain = |id, r, v| Body {
        id,
        r,
        v,
        attitude: Attitude::IDENTITY,
        place: None,
    };
    let walking = s.flights.iter().zip(&f.crafts);
    let walking = walking.filter(|(f, _)| !f.person.seated);
    let walking = walking.map(|(f, c)| (on_foot(c.id), &f.person));
    let folk = s.folk.iter().map(|f| (of_folk(f.id), &f.me));
    let people = walking.chain(folk).map(|(id, p)| Body {
        attitude: Attitude::about(Vec3::new(0.0, 1.0, 0.0), p.heading),
        place: Some(p.place),
        ..plain(id, p.r, p.v)
    });
    let ships = f.crafts.iter().map(|c| Body {
        attitude: c.ship.attitude,
        ..plain(c.id, c.ship.r, c.ship.v)
    });
    let missiles = f.missiles.iter().map(|m| plain(m.id, m.r, m.v));
    let drones = f.drones.iter().map(|d| plain(d.id, d.r, d.v));
    ships.chain(missiles).chain(drones).chain(people).collect()
}

/// A turn, only `share` of it.
fn part(a: Attitude, share: f64) -> Attitude {
    // The short way round.
    let (v, w) = if a.w < 0.0 { (-a.v, -a.w) } else { (a.v, a.w) };
    let n = v.norm();
    if n < 1e-9 {
        return Attitude::IDENTITY;
    }
    Attitude::about(v / n, 2.0 * libm::atan2(n, w) * share)
}
