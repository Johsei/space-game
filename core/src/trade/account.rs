//! Money and where it lies: an account with what went in and out of it.

use crate::station::Station;
use crate::units::Et;

use super::jobs::Load;
use super::supply::Ware;

/// Money, in whole credits: sums have to come out to the last one.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, PartialOrd, Ord)]
pub struct Credits(pub i64);

/// Who keeps the money. Only one bank so far; the name is provisional.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Bank {
    /// The bank of the free ports.
    Perigee,
}

/// What money was paid for.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Reason {
    /// What everybody begins with.
    Opening,
    /// A job that was done.
    Job {
        /// Where it came from.
        from: Station,
        /// Where it ended.
        to: Station,
        /// What was on board.
        load: Load,
        /// After the time agreed on.
        late: bool,
    },
    /// Something for the ship.
    Bought(Ware, Station),
}

/// A line of the account.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Entry {
    /// When.
    pub at: Et,
    /// What came in, or went out if negative.
    pub amount: Credits,
    /// What for.
    pub reason: Reason,
}

/// So many of the last entries are kept.
pub const ENTRIES: usize = 40;
/// What everybody begins with (provisional).
pub const OPENING: Credits = Credits(2_000);

/// An account.
#[derive(Clone, Debug, PartialEq)]
pub struct Account {
    /// Where it is.
    pub bank: Bank,
    /// What is in it; never below zero, nobody lends anything.
    pub balance: Credits,
    /// The last entries, the oldest first.
    pub entries: Vec<Entry>,
}

impl Account {
    /// A new one with the opening sum.
    #[must_use]
    pub fn new(at: Et) -> Self {
        let mut new = Self {
            bank: Bank::Perigee,
            balance: Credits(0),
            entries: Vec::new(),
        };
        new.book(at, OPENING, Reason::Opening);
        new
    }

    /// Something comes in or goes out. The only way to change the balance.
    pub(super) fn book(&mut self, at: Et, amount: Credits, reason: Reason) {
        self.balance.0 += amount.0;
        self.entries.push(Entry { at, amount, reason });
        let old = self.entries.len().saturating_sub(ENTRIES);
        self.entries.drain(..old);
    }
}
