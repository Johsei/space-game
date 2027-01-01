//! The room or the universe: calculates the world and tells every player about it.
//!
//! In a universe the ships come from the [`Book`] and go back into it. Whoever carries the bytes
//! asks for [`Host::saves`] after every [`Host::tick`] and [`Host::hang_up`] and keeps them. A host
//! lives as long as somebody is there; the next one starts from what was kept.

use std::collections::VecDeque;

use sim::arena::{Arena, Mode, Order, Pilot, SEATS, Setup};
use sim::body::Body;
use sim::person::Walk;
use sim::sortie::{Input, Phase};
use sim::trade::Deal;
use sim::universe::{Whereabouts, is_near};
use sim::{Et, Vec3};

use crate::book::{Book, Member, identity};
use crate::message::{
    Absent, Ask, Entry, Hello, News, Place, Progress, Refusal, Roster, Scars, Step, Tell, snapshot,
};

/// Steps of the world per [`Host::tick`]: twenty ticks a second.
pub const STEPS_PER_TICK: u32 = 3;
/// More steps of a player are not kept waiting: after a hiccup they would only be delay.
const LONGEST_QUEUE: usize = 20;
/// Without new steps the last one goes on for this many, then the sticks are let go.
const HOLD: u32 = 20;
/// Without new steps the ship's computer takes over after this many.
const SILENT: u32 = 3 * 60;
/// After this many steps without its player a ship leaves the room: two minutes, as long as
/// [`sim::universe::BREAK`].
const AWAY: u32 = 2 * 60 * 60;
/// In a universe the others see how the ship's computer docks a ship; so many steps at most.
const DOCKING: u32 = 10 * 60 * 60;
/// Every so many ticks a universe is written down with every small change: 15 s.
const NOTE: u32 = 15 * 20;
/// Every so many ticks everybody hears what hits have left on the hulls.
const WEAR: u32 = 4;

/// A connection, numbered by whoever carries the bytes.
pub type Line = u32;

/// Something to send.
#[derive(Clone, Debug, PartialEq)]
pub struct Letter {
    /// To whom.
    pub line: Line,
    /// What.
    pub bytes: Vec<u8>,
    /// Hang up afterwards.
    pub last: bool,
}

/// A player and the ship.
#[derive(Clone, Debug)]
struct Guest {
    /// See [`identity`].
    who: String,
    name: String,
    look: u8,
    id: u32,
    line: Option<Line>,
    queue: VecDeque<Step>,
    progress: Progress,
    input: Input,
    /// Steps since the last input.
    silent: u32,
    /// Which change of their business the player knows, see [`Book::business`].
    told: u32,
    /// [`sim::wear::Wear::version`] as the player knows it; `None`: nothing yet.
    worn: Option<u32>,
}

/// A room or a universe.
#[derive(Debug)]
pub struct Host {
    arena: Arena,
    guests: Vec<Guest>,
    letters: Vec<Letter>,
    roster: Roster,
    /// Nobody has chosen yet what is played in the room.
    fresh: bool,
    /// Of a universe.
    book: Option<Book>,
    away: Vec<Absent>,
    ticks: u32,
    /// Steps of the world after the last tick: fewer than before, and it is another one.
    steps: u32,
}

impl Host {
    /// An empty room. The first player chooses what is played.
    #[must_use]
    pub fn new(seed: u32) -> Self {
        Self {
            arena: Arena::new(seed, Setup::default()),
            guests: Vec::new(),
            letters: Vec::new(),
            roster: Roster::default(),
            fresh: true,
            book: None,
            away: Vec::new(),
            ticks: 0,
            steps: 0,
        }
    }

    /// The universe at a date with everybody who belongs to it, nobody of them there yet.
    #[must_use]
    pub fn universe(seed: u32, now: Et, members: Vec<Member>) -> Self {
        let mut host = Self {
            arena: Arena::universe(seed, now),
            book: Some(Book::new(members)),
            ..Self::new(seed)
        };
        host.park();
        host
    }

    /// The world, to look at.
    #[must_use]
    pub fn arena(&self) -> &Arena {
        &self.arena
    }

    /// To set up a situation in tests.
    pub fn arena_mut(&mut self) -> &mut Arena {
        &mut self.arena
    }

    /// Whether nobody is connected: time stands still then.
    #[must_use]
    pub fn idle(&self) -> bool {
        self.guests.iter().all(|g| g.line.is_none())
    }

    /// Those who are connected, by [`Member::id`].
    #[must_use]
    pub fn present(&self) -> Vec<String> {
        let there = self.guests.iter().filter(|g| g.line.is_some());
        there.map(|g| g.who.clone()).collect()
    }

    /// Everybody who belongs to a universe, with the ships as they are at this moment.
    #[must_use]
    pub fn members(&self) -> Vec<Member> {
        let all = self.book.iter().flat_map(Book::members);
        let now = |m: &Member| {
            let guest = self.guests.iter().find(|g| g.who == m.id);
            guest
                .and_then(|g| self.arena.record(g.id))
                .unwrap_or(m.ship)
        };
        all.map(|m| Member {
            ship: now(m),
            ..m.clone()
        })
        .collect()
    }

    /// Takes the letters to send.
    pub fn letters(&mut self) -> Vec<Letter> {
        std::mem::take(&mut self.letters)
    }

    /// Takes what has changed in a universe and has to be kept.
    pub fn saves(&mut self) -> Vec<Member> {
        self.book.as_mut().map(Book::saves).unwrap_or_default()
    }

    /// The date in a universe.
    fn now(&self) -> Et {
        self.arena.world.universe.unwrap_or(Et(0.0)) + self.arena.world.time
    }

    fn send(&mut self, line: Line, tell: &Tell) {
        self.letters.push(Letter {
            line,
            bytes: tell.encode(),
            last: matches!(tell, Tell::Refused(_)),
        });
    }

    /// A message has come. Answers whether it made sense; if not, better hang up.
    pub fn receive(&mut self, line: Line, bytes: &[u8]) -> bool {
        let Some(ask) = Ask::decode(bytes) else {
            // Another version may speak differently: say so instead of keeping quiet.
            if bytes.first() == Some(&0) {
                self.send(line, &Tell::Refused(Refusal::Version));
            }
            return false;
        };
        let known = self.guests.iter().position(|g| g.line == Some(line));
        match (ask, known) {
            (Ask::Hello(hello), None) => {
                if hello.version == crate::version() {
                    self.welcome(line, hello);
                } else {
                    self.send(line, &Tell::Refused(Refusal::Version));
                }
                true
            }
            (Ask::Steps(steps), Some(i)) => {
                let g = &mut self.guests[i];
                for s in steps {
                    let next = g.queue.back().map_or(g.progress.done, |s| s.number);
                    // The connection keeps the order; anything else is no honest client.
                    if s.number != next.wrapping_add(1) {
                        return false;
                    }
                    g.queue.push_back(s);
                }
                true
            }
            (Ask::Restart(setup), Some(i)) => {
                if self.captain() == self.guests[i].id {
                    self.arena.restart(playable(setup));
                }
                true
            }
            (Ask::Deal(deal), Some(i)) => {
                self.deal(i, deal);
                true
            }
            // The rest of a connection that somebody else has taken over.
            (Ask::Steps(_) | Ask::Restart(_) | Ask::Deal(_), None) => true,
            (Ask::Hello(_), Some(_)) => false,
        }
    }

    /// A player wants to do business.
    fn deal(&mut self, i: usize, deal: Deal) {
        let now = self.now();
        let id = self.guests[i].id;
        let (Some(book), Some(n)) = (&mut self.book, self.arena.index(id)) else {
            return;
        };
        let world = &mut self.arena.world;
        if matches!(world.flights[n].phase, Phase::Lost(_)) {
            return;
        }
        let Some(mut ship) = world.record(n) else {
            return;
        };
        let who = &self.guests[i].who;
        if book.deal(who, deal, &mut ship, now) {
            world.restock(n, &ship);
            book.note(who, ship, None, true);
            self.tell_business();
        }
    }

    /// Tells every player about their own money and jobs, if there is something new.
    fn tell_business(&mut self) {
        let Some(book) = &self.book else {
            return;
        };
        for g in &mut self.guests {
            if let (Some(line), Some((b, turn))) = (g.line, book.business(&g.who))
                && g.told != turn
            {
                g.told = turn;
                self.letters.push(Letter {
                    line,
                    bytes: Tell::Business(Box::new(b.clone())).encode(),
                    last: false,
                });
            }
        }
    }

    /// Tells every player what has changed on the hulls since they heard of it last.
    fn tell_wear(&mut self) {
        let fight = &self.arena.world.fight;
        let another = fight.steps < self.steps;
        self.steps = fight.steps;
        for g in &mut self.guests {
            let Some(line) = g.line else {
                continue;
            };
            let old = g.worn.filter(|_| !another);
            let changed = fight.wear.all.iter();
            let changed = changed.filter(|t| old.is_none_or(|v| t.version > v));
            let scars = Scars {
                anew: old.is_none(),
                ships: changed.map(|t| (t.of, t.scars.clone())).collect(),
            };
            g.worn = Some(fight.wear.version);
            if !scars.ships.is_empty() || another {
                self.letters.push(Letter {
                    line,
                    bytes: Tell::Wear(scars).encode(),
                    last: false,
                });
            }
        }
    }

    fn welcome(&mut self, line: Line, hello: Hello) {
        let who = identity(&hello.key);
        let i = if let Some(i) = self.guests.iter().position(|g| g.who == who) {
            if let Some(old) = self.guests[i].line {
                self.send(old, &Tell::Refused(Refusal::Elsewhere));
            }
            if self.book.is_none() {
                // Has thought better of it meanwhile.
                self.arena
                    .obey(self.guests[i].id, Order::Board(hello.class));
            }
            i
        } else {
            if let Err(why) = self.make_room(&who, hello.found) {
                self.send(line, &Tell::Refused(why));
                return;
            }
            self.admit(who, &hello);
            self.guests.len() - 1
        };
        let g = &mut self.guests[i];
        g.name = hello.name;
        g.look = hello.look;
        g.line = Some(line);
        g.queue.clear();
        g.progress = Progress::default();
        g.silent = 0;
        g.told = 0;
        g.worn = None;
        let id = g.id;
        self.arena.hand_over(id, Pilot::Player);
        self.send(line, &Tell::Welcome(id));
        self.tell_business();
        // The next tick tells everybody who is there.
        self.roster = Roster::default();
    }

    /// Whether there is a seat for this player, and one is found if possible.
    fn make_room(&mut self, who: &str, found: bool) -> Result<(), Refusal> {
        if let Some(book) = &self.book {
            book.admits(who, found)?;
        }
        if self.guests.len() < SEATS {
            return Ok(());
        }
        // In a universe a ship is not lost with its seat: whoever has been away longest makes
        // room.
        let gone = |i: &usize| self.book.is_some() && self.guests[*i].line.is_none();
        let away = (0..self.guests.len()).filter(gone);
        let longest = away.max_by_key(|&i| self.guests[i].silent);
        self.part(longest.ok_or(Refusal::Full)?);
        Ok(())
    }

    /// Puts a player's ship into the world, last in the list.
    fn admit(&mut self, who: String, hello: &Hello) {
        let now = self.now();
        let ship = self
            .book
            .as_mut()
            .map(|b| b.enter(&who, &hello.name, hello.class, now));
        if self.fresh && ship.is_none() {
            self.arena.restart(playable(hello.setup));
            self.fresh = false;
        }
        self.guests.push(Guest {
            who,
            name: String::new(),
            look: 0,
            id: 0,
            line: None,
            queue: VecDeque::new(),
            progress: Progress::default(),
            input: Input::default(),
            silent: 0,
            told: 0,
            worn: None,
        });
        // The ship no longer lies in its berth as one of those whose players are away.
        self.park();
        let id = match ship {
            Some((ship, scars)) => {
                let id = self.arena.bring(&ship);
                self.arena.world.fight.wear.set(id, ship.hull, scars);
                id
            }
            None => self.arena.enter(Pilot::Player, hello.class),
        };
        if let Some(g) = self.guests.last_mut() {
            g.id = id;
        }
        self.park();
    }

    /// Takes a player's ship out of the world; in a universe it goes on in the book.
    fn part(&mut self, i: usize) {
        let g = self.guests.remove(i);
        if let (Some(book), Some(ship)) = (&mut self.book, self.arena.record(g.id)) {
            let short = g.silent < AWAY + SILENT;
            let scars = self.arena.world.fight.wear.of(g.id);
            let ship = if short { ship } else { ship.alone() };
            book.note(&g.who, ship, Some(scars), true);
        }
        self.arena.leave(g.id);
        self.park();
    }

    /// Shows the ships of everybody of a universe who is away. Where they lie is where their
    /// players will find them.
    fn park(&mut self) {
        let now = self.now();
        let Some(book) = &mut self.book else {
            return;
        };
        let guests = &self.guests;
        let mut away = book.away(|id| guests.iter().any(|g| g.who == id), now);
        let ships: Vec<_> = away.iter().map(|m| m.ship).collect();
        for (m, port) in away.iter_mut().zip(self.arena.park(&ships)) {
            if let Some(port) = port {
                m.ship.place = Whereabouts::Docked(port);
                book.note(&m.id, m.ship, None, false);
            }
        }
        self.away = away
            .into_iter()
            .map(|m| Absent {
                name: m.name,
                class: m.ship.class,
                port: match m.ship.place {
                    Whereabouts::Docked(port) => Some(port),
                    Whereabouts::Free { .. } | Whereabouts::Passage(_) => None,
                },
                seen: m.seen,
            })
            .collect();
    }

    /// Keeps the book of a universe up to date, now and then with every small change.
    fn note(&mut self, all: bool) {
        let now = self.now();
        let Some(book) = &mut self.book else {
            return;
        };
        let world = &self.arena.world;
        for g in &self.guests {
            let Some(i) = self.arena.index(g.id) else {
                continue;
            };
            // A lost ship counts as a new one at Carillon, but what was on board never gets there.
            if matches!(world.flights[i].phase, Phase::Lost(_)) {
                book.lost(&g.who);
            }
            let passed: Vec<_> = book
                .business(&g.who)
                .into_iter()
                .flat_map(|(b, _)| b.to_pass())
                .filter(|&s| world.inspects(i, s))
                .collect();
            for station in passed {
                book.passed(&g.who, station, now);
            }
            if let Some(ship) = self.arena.record(g.id) {
                book.note(&g.who, ship, Some(world.fight.wear.of(g.id)), all);
            }
            if g.line.is_some() {
                book.see(&g.who, now, false);
            }
        }
    }

    /// The connection is gone: the ship's computer takes over at once.
    pub fn hang_up(&mut self, line: Line) {
        let Some(i) = self.guests.iter().position(|g| g.line == Some(line)) else {
            return;
        };
        // Perhaps this was the last one, and nothing more happens in this world.
        self.note(true);
        let now = self.now();
        let g = &mut self.guests[i];
        if let Some(book) = &mut self.book {
            book.see(&g.who, now, true);
        }
        g.line = None;
        g.queue.clear();
        g.silent = SILENT;
    }

    /// The first player who is there may choose; in a universe there is nothing to choose.
    fn captain(&self) -> u32 {
        let first = self.guests.iter().find(|g| g.line.is_some());
        first.filter(|_| self.book.is_none()).map_or(0, |g| g.id)
    }

    /// Twenty times a second: the world goes on, everybody hears about it.
    pub fn tick(&mut self) {
        let mut news = Vec::new();
        let mut shots = Vec::new();
        for _ in 0..STEPS_PER_TICK {
            self.step();
            shots.extend_from_slice(&self.arena.world.shots);
            self.gather(&mut news);
        }
        self.say_goodbye();
        self.ticks = self.ticks.wrapping_add(1);
        let all = self.ticks.is_multiple_of(NOTE);
        self.note(all);
        self.tell_business();
        if self.ticks.is_multiple_of(WEAR) {
            self.tell_wear();
        }
        if all {
            self.park();
        }
        let roster = self.roster();
        if roster != self.roster {
            self.roster = roster.clone();
            let tell = Tell::Roster(roster);
            for line in self.lines() {
                self.send(line, &tell);
            }
        }
        for g in &self.guests {
            let (Some(line), Some(i)) = (g.line, self.arena.index(g.id)) else {
                continue;
            };
            let progress = Progress {
                waiting: g.queue.len() as u32,
                ..g.progress
            };
            self.letters.push(Letter {
                line,
                bytes: snapshot(&self.arena, i, progress, (&news, &shots)),
                last: false,
            });
        }
    }

    fn lines(&self) -> Vec<Line> {
        self.guests.iter().filter_map(|g| g.line).collect()
    }

    fn step(&mut self) {
        let mut given = Vec::with_capacity(self.guests.len());
        for g in &mut self.guests {
            // Too far behind: some steps are skipped, but no order gets lost.
            while g.queue.len() > LONGEST_QUEUE {
                if let Some(old) = g.queue.pop_front() {
                    g.progress.done = old.number;
                    for order in old.orders {
                        self.arena.obey(g.id, order);
                    }
                }
            }
            if let Some(s) = g.queue.pop_front() {
                if g.silent >= SILENT {
                    self.arena.hand_over(g.id, Pilot::Player);
                }
                g.silent = 0;
                g.progress.done = s.number;
                g.input = s.input;
                for order in s.orders {
                    // What is on board has to find room in the new ship.
                    let fits = |class| {
                        let b = self.book.as_ref().and_then(|b| b.business(&g.who));
                        b.is_none_or(|(b, _)| b.fits(class))
                    };
                    if matches!(order, Order::Board(class) if !fits(class)) {
                        continue;
                    }
                    self.arena.obey(g.id, order);
                }
            } else {
                g.silent = g.silent.saturating_add(1);
                if g.line.is_some() && g.progress.done > 0 {
                    g.progress.missed = g.progress.missed.wrapping_add(1);
                }
                if g.silent >= SILENT {
                    self.arena.hand_over(g.id, Pilot::Computer);
                } else if g.silent >= HOLD {
                    g.input.controls = Default::default();
                    g.input.walk = Walk {
                        facing: g.input.walk.facing,
                        pitch: g.input.walk.pitch,
                        armed: g.input.walk.armed,
                        loose: g.input.walk.loose,
                        ..Walk::default()
                    };
                }
            }
            // Before the first word nobody is at the sticks.
            if g.progress.done > 0 {
                given.push((g.id, g.input));
            }
        }
        self.arena.step(&given);
    }

    /// Players who have been away for too long leave with their ships.
    fn say_goodbye(&mut self) {
        for i in (0..self.guests.len()).rev() {
            let g = &self.guests[i];
            let away = g.silent.saturating_sub(SILENT);
            if away >= AWAY && (away >= DOCKING || !self.is_docking(g.id)) {
                self.part(i);
            }
        }
    }

    /// Whether a ship of a universe is about to dock.
    fn is_docking(&self, id: u32) -> bool {
        let world = &self.arena.world;
        let near = |i: usize| {
            world.flights[i].phase == Phase::Free && is_near(world.body(i), world.local(i).r)
        };
        self.book.is_some() && self.arena.index(id).is_some_and(near)
    }

    /// Remembers what happened in the step so that it can be shown in the right place later.
    fn gather(&self, news: &mut Vec<News>) {
        let s = &self.arena.world;
        for e in &s.fight.happenings {
            // Whatever has to do with a ship moves on with it.
            let ship = s.fight.index(e.to).map(|i| s.fight.crafts[i].ship.r);
            news.push(News {
                what: e.what,
                at: match ship {
                    Some(r) => Place::Ship(e.to, e.at - r),
                    None => {
                        let body = Body::at(e.at);
                        Place::Station(body, s.frame(body).back(e.at, Vec3::ZERO).0)
                    }
                },
                to: e.to,
                by: e.by,
            });
        }
    }

    fn roster(&self) -> Roster {
        let a = &self.arena;
        let entries = a.seats.iter().zip(&a.world.fight.crafts).map(|(s, c)| {
            let guest = self.guests.iter().find(|g| g.id == s.id);
            Entry {
                id: s.id,
                name: guest.map(|g| g.name.clone()).unwrap_or_default(),
                pilot: s.pilot,
                ships: c.tally.ships_down,
                drones: c.tally.drones_down,
                lost: s.lost,
                taken: c.tally.ships_taken,
                look: guest.map_or(0, |g| g.look),
            }
        });
        Roster {
            entries: entries.collect(),
            captain: self.captain(),
            setup: a.setup,
            best: a.best,
            away: self.away.clone(),
        }
    }
}

/// What can be played in a room: a universe is something else.
fn playable(setup: Setup) -> Setup {
    if setup.mode == Mode::Universe {
        return Setup::default();
    }
    setup
}
