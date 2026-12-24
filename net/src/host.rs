//! The room: calculates the world and tells every player about it.

use std::collections::VecDeque;

use sim::arena::{Arena, Order, Pilot, SEATS, Setup};
use sim::class::Class;
use sim::sortie::Input;

use crate::message::{Ask, Entry, News, Place, Progress, Refusal, Roster, Step, Tell, snapshot};

/// Steps of the world per [`Host::tick`]: twenty ticks a second.
pub const STEPS_PER_TICK: u32 = 3;
/// More steps of a player are not kept waiting: after a hiccup they would only be delay.
const LONGEST_QUEUE: usize = 20;
/// Without new steps the last one goes on for this many, then the sticks are let go.
const HOLD: u32 = 20;
/// Without new steps the ship's computer takes over after this many.
const SILENT: u32 = 3 * 60;
/// After this many steps without its player a ship leaves the room: two minutes.
const AWAY: u32 = 2 * 60 * 60;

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
    key: String,
    name: String,
    id: u32,
    line: Option<Line>,
    queue: VecDeque<Step>,
    progress: Progress,
    input: Input,
    /// Steps since the last input.
    silent: u32,
}

/// A room.
#[derive(Debug)]
pub struct Host {
    arena: Arena,
    guests: Vec<Guest>,
    letters: Vec<Letter>,
    roster: Roster,
    /// Nobody has chosen yet.
    fresh: bool,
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
        }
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

    /// Takes the letters to send.
    pub fn letters(&mut self) -> Vec<Letter> {
        std::mem::take(&mut self.letters)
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
            (
                Ask::Hello {
                    version,
                    key,
                    name,
                    class,
                    setup,
                },
                None,
            ) => {
                if version == crate::version() {
                    self.welcome(line, key, name, class, setup);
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
                    self.arena.restart(setup);
                }
                true
            }
            // The rest of a connection that somebody else has taken over.
            (Ask::Steps(_) | Ask::Restart(_), None) => true,
            (Ask::Hello { .. }, Some(_)) => false,
        }
    }

    fn welcome(&mut self, line: Line, key: String, name: String, class: Class, setup: Setup) {
        let i = if let Some(i) = self.guests.iter().position(|g| g.key == key) {
            if let Some(old) = self.guests[i].line {
                self.send(old, &Tell::Refused(Refusal::Elsewhere));
            }
            // Has thought better of it meanwhile.
            self.arena.obey(self.guests[i].id, Order::Board(class));
            i
        } else {
            if self.guests.len() >= SEATS {
                self.send(line, &Tell::Refused(Refusal::Full));
                return;
            }
            if self.fresh {
                self.arena.restart(setup);
                self.fresh = false;
            }
            self.guests.push(Guest {
                key,
                name: String::new(),
                id: self.arena.enter(Pilot::Player, class),
                line: None,
                queue: VecDeque::new(),
                progress: Progress::default(),
                input: Input::default(),
                silent: 0,
            });
            self.guests.len() - 1
        };
        let g = &mut self.guests[i];
        g.name = name;
        g.line = Some(line);
        g.queue.clear();
        g.progress = Progress::default();
        g.silent = 0;
        let id = g.id;
        self.arena.hand_over(id, Pilot::Player);
        self.send(line, &Tell::Welcome(id));
        // The next tick tells everybody who is there.
        self.roster = Roster::default();
    }

    /// The connection is gone: the ship's computer takes over at once.
    pub fn hang_up(&mut self, line: Line) {
        if let Some(g) = self.guests.iter_mut().find(|g| g.line == Some(line)) {
            g.line = None;
            g.queue.clear();
            g.silent = SILENT;
        }
    }

    /// The first player who is there may choose.
    fn captain(&self) -> u32 {
        let first = self.guests.iter().find(|g| g.line.is_some());
        first.map_or(0, |g| g.id)
    }

    /// Twenty times a second: the world goes on, everybody hears about it.
    pub fn tick(&mut self) {
        let mut news = Vec::new();
        for _ in 0..STEPS_PER_TICK {
            self.step();
            self.gather(&mut news);
        }
        self.say_goodbye();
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
                bytes: snapshot(&self.arena, i, progress, &news),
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
        let arena = &mut self.arena;
        self.guests.retain(|g| {
            let stays = g.silent < AWAY + SILENT;
            if !stays {
                arena.leave(g.id);
            }
            stays
        });
    }

    /// Remembers what happened in the step so that it can be shown in the right place later.
    fn gather(&self, news: &mut Vec<News>) {
        let s = &self.arena.world;
        let back = s.station_attitude().inverse();
        for e in &s.fight.happenings {
            // Whatever has to do with a ship moves on with it.
            let ship = s.fight.index(e.to).map(|i| s.fight.crafts[i].ship.r);
            news.push(News {
                what: e.what,
                at: match ship {
                    Some(r) => Place::Ship(e.to, e.at - r),
                    None => Place::Station(back.apply(e.at) - station_middle()),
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
            }
        });
        Roster {
            entries: entries.collect(),
            captain: self.captain(),
            setup: a.setup,
            best: a.best,
        }
    }
}

/// The middle of the station frame, seen from the centre of the Earth and turned with it.
pub(crate) fn station_middle() -> sim::Vec3 {
    sim::Vec3::new(0.0, sim::sortie::orbit_radius().0, 0.0)
}
