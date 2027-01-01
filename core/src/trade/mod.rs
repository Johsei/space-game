//! Money and work in the universe (AP-36b, AP-90, E-077): the account of a player, the jobs they have
//! taken, and what a station sells.
//!
//! [`Business`] is everything kept of it, one for each player. It knows no ship and no world: whoever
//! has them says what has happened ([`Business::docked`], [`Business::passed`], [`Business::lost`]),
//! or asks for a [`Deal`]. So it is the same whether the ship is flown, goes on alone or is only
//! looked at from the start page.
//!
//! **Simplifications**: freight has no mass in flight. It is at most 3 % of a full ship
//! (240 t of 7,900 t on an Albatross). Loading takes no time.

pub mod account;
pub mod jobs;
pub mod supply;

use crate::class::Class;
use crate::station::Station;
use crate::units::{Et, Seconds};
use crate::universe::{BREAK, Record, Whereabouts};

use account::{Account, Credits, Reason};
use jobs::{Job, JobId, LATE, Leg, Load, room};
use supply::Ware;

/// Most jobs at a time.
pub const JOBS: usize = 6;

/// A job somebody has taken.
#[derive(Clone, Debug, PartialEq)]
pub struct Task {
    /// What was agreed on.
    pub job: Job,
    /// So many legs are done.
    pub done: usize,
    /// Until then for the whole pay.
    pub due: Et,
}

impl Task {
    /// What comes next.
    #[must_use]
    pub fn next(&self) -> Option<Leg> {
        self.job.legs.get(self.done).copied()
    }
}

/// Something a player asks for.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Deal {
    /// Take this job.
    Take(JobId),
    /// Give it back. That costs nothing but the pay.
    Drop(JobId),
    /// Fill up with this, as far as the money goes.
    Buy(Ware),
}

/// Why a job cannot be taken.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum No {
    /// It is not offered, or not any more.
    Gone,
    /// The ship is not docked where it is offered.
    Elsewhere,
    /// The player had it already.
    Taken,
    /// The ship has no room for it.
    Full,
    /// Too many at once.
    Busy,
}

/// What a player owns and has to do.
#[derive(Clone, Debug, PartialEq)]
pub struct Business {
    /// The money.
    pub account: Account,
    /// The jobs, the oldest first.
    pub tasks: Vec<Task>,
    /// Offers taken that may still stand on a board.
    pub taken: Vec<JobId>,
}

impl Business {
    /// That of somebody new.
    #[must_use]
    pub fn new(at: Et) -> Self {
        Self {
            account: Account::new(at),
            tasks: Vec::new(),
            taken: Vec::new(),
        }
    }

    /// What is on board: tonnes and people.
    #[must_use]
    pub fn aboard(&self) -> (u32, u32) {
        self.tasks
            .iter()
            .fold((0, 0), |(t, p), x| add((t, p), x.job.load))
    }

    /// Whether everything on board would fit into such a ship.
    #[must_use]
    pub fn fits(&self, class: Class) -> bool {
        within(self.aboard(), class)
    }

    /// Whether somebody with this ship may take an offer at this moment.
    ///
    /// # Errors
    /// What is in the way.
    pub fn may_take(&self, job: &Job, ship: &Record, now: Et) -> Result<(), No> {
        let (from, until) = job.id.stands();
        if now < from || now >= until {
            return Err(No::Gone);
        }
        if self.taken.contains(&job.id) {
            return Err(No::Taken);
        }
        if !matches!(ship.place, Whereabouts::Docked(p) if p.station == job.from) {
            return Err(No::Elsewhere);
        }
        if self.tasks.len() >= JOBS {
            return Err(No::Busy);
        }
        if !within(add(self.aboard(), job.load), ship.class) {
            return Err(No::Full);
        }
        Ok(())
    }

    /// Does what a player asks for, if that is possible. Answers whether anything has changed.
    pub fn deal(&mut self, deal: Deal, ship: &mut Record, now: Et) -> bool {
        match deal {
            Deal::Take(id) => {
                let Some(job) = id.job() else {
                    return false;
                };
                if self.may_take(&job, ship, now).is_err() {
                    return false;
                }
                self.taken.retain(|t| now < t.stands().1);
                self.taken.push(id);
                self.tasks.push(Task {
                    due: now + job.time,
                    job,
                    done: 0,
                });
                true
            }
            Deal::Drop(id) => {
                let before = self.tasks.len();
                self.tasks.retain(|t| t.job.id != id);
                self.tasks.len() != before
            }
            Deal::Buy(ware) => supply::buy(ware, ship, &mut self.account, now),
        }
    }

    /// Goes on with every job for which this was next, and pays for those that are done.
    fn reach(&mut self, leg: Leg, at: Et) -> bool {
        if self.tasks.iter().all(|t| t.next() != Some(leg)) {
            return false;
        }
        for t in &mut self.tasks {
            if t.next() == Some(leg) {
                t.done += 1;
            }
        }
        let (over, open) = std::mem::take(&mut self.tasks)
            .into_iter()
            .partition(|t| t.next().is_none());
        self.tasks = open;
        for Task { job, due, .. } in over {
            let late = at > due;
            let pay = if late {
                Credits((job.pay.0 as f64 * LATE).round() as i64)
            } else {
                job.pay
            };
            let to = match job.legs.last() {
                Some(Leg::Dock(s) | Leg::Pass(s)) => *s,
                None => job.from,
            };
            // Of an inspection one wants to know what was looked at.
            let to = match (job.load, job.legs.first()) {
                (Load::Empty, Some(Leg::Pass(s))) => *s,
                _ => to,
            };
            self.account.book(
                at,
                pay,
                Reason::Job {
                    from: job.from,
                    to,
                    load: job.load,
                    late,
                },
            );
        }
        true
    }

    /// The ship lies at a station. Answers whether that has changed anything.
    pub fn docked(&mut self, at: Station, now: Et) -> bool {
        self.reach(Leg::Dock(at), now)
    }

    /// The ship has flown past a station, near and slow enough ([`jobs::PASS`]).
    pub fn passed(&mut self, at: Station, now: Et) -> bool {
        self.reach(Leg::Pass(at), now)
    }

    /// The stations that have to be passed next.
    pub fn to_pass(&self) -> impl Iterator<Item = Station> {
        self.tasks.iter().filter_map(|t| match t.next() {
            Some(Leg::Pass(s)) => Some(s),
            _ => None,
        })
    }

    /// The ship is lost, and everything on board. The money is not.
    pub fn lost(&mut self) -> bool {
        let before = self.tasks.len();
        self.tasks.retain(|t| t.job.load == Load::Empty);
        self.tasks.len() != before
    }

    /// What has happened by `now` to somebody who was away: `then` is the ship as it was left,
    /// `ship` as it has become ([`Record::by`]).
    pub fn catch_up(&mut self, then: &Record, ship: &Record, now: Et) -> bool {
        let Whereabouts::Docked(port) = ship.place else {
            return false;
        };
        let at = match then.place {
            Whereabouts::Docked(old) if old.station == port.station => then.at,
            Whereabouts::Docked(_) => now,
            // The ship's computer has docked it.
            Whereabouts::Passage(p) => p.arrive + Seconds(BREAK.0),
            Whereabouts::Free { .. } => then.at + BREAK,
        };
        self.docked(port.station, if at < now { at } else { now })
    }
}

fn add((t, p): (u32, u32), load: Load) -> (u32, u32) {
    match load {
        Load::Empty => (t, p),
        Load::Freight(_, x) => (t + x, p),
        Load::People(n) => (t, p + n),
    }
}

fn within((t, p): (u32, u32), class: Class) -> bool {
    let most = room(class);
    t <= most.0 && p <= most.1
}
