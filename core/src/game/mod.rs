//! The first game (AP-12b/d): ship, crew, contracts, voyages and events in the Earth–Moon
//! region, kept as an event log (Konzept §8.7).
//!
//! The state is never stored, only the log: a [`NewGame`] and the player's commands with
//! their times. [`replay`] rebuilds the state at any moment. Between commands time alone
//! moves the game on: milestones of the voyage, events and their defaults, the arrival with
//! pay and refuelling, a new contract board. Same log and same time → same state, on every
//! platform (deterministic, seeded).
//!
//! Design rule 1: every voyage that is accepted ends at its destination without any further
//! input. Events resolve to their safe default when the window closes.

pub mod contracts;
pub mod crew;
pub mod events;
pub mod offers;

use core::fmt;

use crate::region::Place;
use crate::units::{Et, Kilograms, Meters, MetersPerSecondSquared};
use crate::voyage::{Phase, ShipFix, Voyage};
use contracts::{Contract, LATE_PAY_FACTOR, generate_board};
use crew::{
    CrewMember, REACTION_MASS_PRICE_PER_TONNE, START_CREDITS, Ship, starting_crew, starting_ship,
};
use events::{GameEvent, Resolution, plan_event};
use offers::{Offer, OfferInfeasible, OfferKind, OfferRequest};

/// How a game starts.
#[derive(Clone, Debug, PartialEq)]
pub struct NewGame {
    /// Seed of every random stream of the game.
    pub seed: u64,
    /// Ship name chosen by the player.
    pub ship_name: String,
    /// Start time.
    pub start: Et,
    /// Place where the ship starts docked.
    pub home: Place,
}

/// A command of the player.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Command {
    /// Take a job from the board.
    Accept {
        /// Contract id.
        contract: u32,
    },
    /// Cast off ("ablegen") with one of the three offers.
    Depart {
        /// Where to. Must be the destination of the accepted job, if any.
        destination: Place,
        /// Which offer.
        offer: OfferKind,
    },
    /// Choose an option of the open event.
    Decide {
        /// Event id.
        event: u32,
        /// Option index.
        option: usize,
    },
}

/// A command at a time.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Entry {
    /// When the player gave it.
    pub at: Et,
    /// What.
    pub command: Command,
}

/// Why a command is not accepted.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Rejection {
    /// The command is earlier than the state it applies to.
    NotChronological,
    /// The command lies after the requested time.
    InFuture,
    /// Only possible while docked.
    NotDocked,
    /// No such job on the board.
    UnknownContract,
    /// A job is already accepted (v0: one at a time).
    ContractAlreadyAccepted,
    /// The accepted job goes elsewhere.
    ContractElsewhere {
        /// Destination of the accepted job.
        destination: Place,
    },
    /// The offer cannot be flown.
    Offer(OfferInfeasible),
    /// No open event with this id.
    NoOpenEvent,
    /// No such option.
    UnknownOption,
    /// The option needs more reaction mass than is aboard.
    OptionUnavailable {
        /// Reaction mass the option needs.
        needed: Kilograms,
        /// Reaction mass aboard.
        available: Kilograms,
    },
}

impl fmt::Display for Rejection {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NotChronological => f.write_str("command is earlier than the game state"),
            Self::InFuture => f.write_str("command lies in the future"),
            Self::NotDocked => f.write_str("only possible while docked"),
            Self::UnknownContract => f.write_str("no such contract on the board"),
            Self::ContractAlreadyAccepted => f.write_str("a contract is already accepted"),
            Self::ContractElsewhere { destination } => {
                write!(f, "the accepted contract goes to {}", destination.key())
            }
            Self::Offer(e) => write!(f, "offer not possible: {e:?}"),
            Self::NoOpenEvent => f.write_str("no open event with this id"),
            Self::UnknownOption => f.write_str("no such option"),
            Self::OptionUnavailable { needed, available } => write!(
                f,
                "option needs {:.1} t reaction mass, {:.1} t aboard",
                needed.as_tonnes(),
                available.as_tonnes()
            ),
        }
    }
}

impl std::error::Error for Rejection {}

/// Where the ship is.
#[derive(Clone, Debug, PartialEq)]
pub enum Location {
    /// Docked at a place.
    Docked(Place),
    /// On a voyage.
    Underway(Voyage),
}

/// Milestones of a voyage.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Milestone {
    /// Ignition of the first burn, the ship leaves the origin's orbit.
    Ignition,
    /// End of the first burn ("Brennschluss"), zero g from here.
    BurnEnd,
    /// Start of the turnaround ("Wende").
    Flip,
    /// Start of the braking burn.
    Braking,
}

/// Something that happened, for the log book and the morning report.
#[derive(Clone, Debug, PartialEq)]
pub enum Happening {
    /// The game started.
    Started {
        /// Home place.
        place: Place,
    },
    /// A job was accepted.
    Accepted {
        /// The job.
        contract: Contract,
    },
    /// The ship cast off.
    Departed {
        /// The voyage.
        voyage: Voyage,
        /// The offer flown.
        offer: OfferKind,
        /// The job aboard, if any.
        contract: Option<u32>,
    },
    /// A milestone of the voyage.
    Milestone(Milestone),
    /// An event was raised.
    EventRaised {
        /// Event id.
        event: u32,
    },
    /// An event was decided or defaulted.
    EventResolved {
        /// Event id.
        event: u32,
        /// How.
        resolution: Resolution,
    },
    /// The ship docked at its destination.
    Arrived {
        /// Where.
        place: Place,
        /// The job delivered, if any.
        contract: Option<u32>,
        /// Pay received, credits.
        pay: f64,
        /// Whether the job was late.
        late: bool,
        /// Reaction mass refilled.
        refuel: Kilograms,
        /// Its cost, credits.
        refuel_cost: f64,
    },
}

/// One log book line.
#[derive(Clone, Debug, PartialEq)]
pub struct LogItem {
    /// When.
    pub at: Et,
    /// What.
    pub happening: Happening,
}

/// What comes next on a voyage, for countdowns.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum NextStep {
    /// A milestone.
    Milestone(Milestone),
    /// An event's window closes and its default applies.
    EventDeadline,
    /// Arrival.
    Arrival,
}

/// The whole game at one moment.
#[derive(Clone, Debug, PartialEq)]
pub struct GameState {
    /// Seed of the game.
    pub seed: u64,
    /// The moment this state describes.
    pub now: Et,
    /// The ship.
    pub ship: Ship,
    /// The crew, strain as of `now`.
    pub crew: Vec<CrewMember>,
    /// Credits.
    pub credits: f64,
    /// Where the ship is.
    pub location: Location,
    /// Jobs on offer here (empty underway).
    pub board: Vec<Contract>,
    /// The accepted job, if any (aboard once underway).
    pub accepted: Option<Contract>,
    /// The event of the current or last voyage.
    pub event: Option<GameEvent>,
    /// Log book, oldest first.
    pub history: Vec<LogItem>,
    voyages: u32,
    boards: u32,
    next_contract_id: u32,
    next_event_id: u32,
    milestones_done: usize,
    event_raised: bool,
}

/// Why a log cannot be replayed.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ReplayError {
    /// Index of the entry that was rejected.
    pub index: usize,
    /// Why.
    pub rejection: Rejection,
}

/// Rebuild the state at `now` from a new game and the player's commands.
///
/// # Errors
/// [`ReplayError`] with the first entry that is rejected (a corrupted or foreign log).
pub fn replay(new_game: &NewGame, entries: &[Entry], now: Et) -> Result<GameState, ReplayError> {
    let mut state = GameState::new(new_game);
    for (index, entry) in entries.iter().enumerate() {
        if entry.at > now {
            return Err(ReplayError {
                index,
                rejection: Rejection::InFuture,
            });
        }
        state
            .apply(entry)
            .map_err(|rejection| ReplayError { index, rejection })?;
    }
    if now > state.now {
        state.advance(now);
    }
    Ok(state)
}

/// Internal happenings that time alone triggers, in processing order on equal times.
#[derive(Clone, Copy, Debug, PartialEq, Eq, PartialOrd, Ord)]
enum Tick {
    Milestone,
    Raise,
    Deadline,
    Arrive,
}

impl GameState {
    /// The state at the start of a game: docked at home, full tank, first board.
    #[must_use]
    pub fn new(g: &NewGame) -> Self {
        let board = generate_board(g.seed, g.home, 0, g.start, 1);
        let next_contract_id = 1 + board.len() as u32;
        Self {
            seed: g.seed,
            now: g.start,
            ship: starting_ship(&g.ship_name),
            crew: starting_crew(),
            credits: START_CREDITS,
            location: Location::Docked(g.home),
            board,
            accepted: None,
            event: None,
            history: vec![LogItem {
                at: g.start,
                happening: Happening::Started { place: g.home },
            }],
            voyages: 0,
            boards: 1,
            next_contract_id,
            next_event_id: 1,
            milestones_done: 0,
            event_raised: false,
        }
    }

    /// What the offers for a voyage to `destination` now depend on, `None` underway or if the
    /// ship is already there. Uses the deadline of the accepted job if it goes there.
    fn offer_request(&self, destination: Place) -> Option<OfferRequest<'_>> {
        let Location::Docked(origin) = self.location else {
            return None;
        };
        (origin != destination).then(|| OfferRequest {
            ship: &self.ship,
            crew: &self.crew,
            origin,
            destination,
            depart: self.now,
            deadline: self
                .accepted
                .as_ref()
                .filter(|c| c.destination == destination)
                .map(|c| c.deadline),
        })
    }

    /// The three offers for a voyage to `destination` now (empty underway or to the same
    /// place).
    #[must_use]
    pub fn offers(&self, destination: Place) -> Vec<Offer> {
        self.offer_request(destination)
            .map_or_else(Vec::new, |r| r.all())
    }

    /// Where the ship is now.
    #[must_use]
    pub fn fix(&self) -> ShipFix {
        match &self.location {
            Location::Docked(place) => {
                ShipFix::docked(*place, self.now, Phase::Docked, Meters::ZERO)
            }
            Location::Underway(v) => v.fix(self.now),
        }
    }

    /// The open event: raised, not yet resolved.
    #[must_use]
    pub fn open_event(&self) -> Option<&GameEvent> {
        self.event
            .as_ref()
            .filter(|e| self.event_raised && e.resolution.is_none())
    }

    /// The next step of the voyage and its time, `None` when docked.
    #[must_use]
    pub fn next_step(&self) -> Option<(Et, NextStep)> {
        // A raise is a surprise: the countdown shows only what is planned.
        self.next_tick_where(|t| t != Tick::Raise)
            .map(|(at, tick)| {
                let step = match tick {
                    Tick::Milestone => NextStep::Milestone(MILESTONES[self.milestones_done]),
                    Tick::Deadline => NextStep::EventDeadline,
                    Tick::Raise | Tick::Arrive => NextStep::Arrival,
                };
                (at, step)
            })
    }

    /// Arrival time of the current voyage.
    #[must_use]
    pub fn arrival(&self) -> Option<Et> {
        match &self.location {
            Location::Underway(v) => Some(v.arrive),
            Location::Docked(_) => None,
        }
    }

    /// Log book lines from `since` (inclusive) to now: the material of the morning report.
    #[must_use]
    pub fn history_since(&self, since: Et) -> &[LogItem] {
        let first = self.history.partition_point(|item| item.at < since);
        &self.history[first..]
    }

    /// Apply a command at its time (after letting time run up to it).
    ///
    /// # Errors
    /// [`Rejection`] if the command is not possible at that moment; the state is then
    /// advanced to the command's time but otherwise unchanged.
    pub fn apply(&mut self, entry: &Entry) -> Result<(), Rejection> {
        if entry.at < self.now {
            return Err(Rejection::NotChronological);
        }
        self.advance(entry.at);
        match entry.command {
            Command::Accept { contract } => self.accept(contract),
            Command::Depart { destination, offer } => self.depart(destination, offer),
            Command::Decide { event, option } => self.decide(event, option),
        }
    }

    /// Let time run to `to`: milestones, events, defaults, arrival. Never goes back.
    pub fn advance(&mut self, to: Et) {
        while let Some((at, tick)) = self.next_tick() {
            if at > to {
                break;
            }
            self.advance_strain(at);
            self.now = at;
            self.process(tick);
        }
        if to > self.now {
            self.advance_strain(to);
            self.now = to;
        }
    }

    fn log(&mut self, happening: Happening) {
        self.history.push(LogItem {
            at: self.now,
            happening,
        });
    }

    fn next_tick(&self) -> Option<(Et, Tick)> {
        self.next_tick_where(|_| true)
    }

    fn next_tick_where(&self, keep: impl Fn(Tick) -> bool) -> Option<(Et, Tick)> {
        let Location::Underway(v) = &self.location else {
            return None;
        };
        let milestones = [v.ignition, v.burn_end, v.flip_start(), v.braking_start];
        let mut ticks = vec![(v.arrive, Tick::Arrive)];
        if let Some(&at) = milestones.get(self.milestones_done) {
            ticks.push((at, Tick::Milestone));
        }
        if let Some(e) = &self.event {
            if !self.event_raised {
                ticks.push((e.raised, Tick::Raise));
            } else if e.resolution.is_none() {
                ticks.push((e.deadline, Tick::Deadline));
            }
        }
        ticks
            .into_iter()
            .filter(|&(_, t)| keep(t))
            .min_by(|a, b| a.0.0.total_cmp(&b.0.0).then(a.1.cmp(&b.1)))
    }

    fn process(&mut self, tick: Tick) {
        match tick {
            Tick::Milestone => {
                let m = MILESTONES[self.milestones_done];
                self.milestones_done += 1;
                self.log(Happening::Milestone(m));
            }
            Tick::Raise => {
                self.event_raised = true;
                let id = self.event.as_ref().map_or(0, |e| e.id);
                self.log(Happening::EventRaised { event: id });
            }
            Tick::Deadline => {
                if let Some(option) = self.event.as_ref().map(|e| e.default_option) {
                    self.resolve(option, true);
                }
            }
            Tick::Arrive => self.arrive(),
        }
    }

    /// Strain from `self.now` to `to` along the current location.
    fn advance_strain(&mut self, to: Et) {
        let mut segments: Vec<(Et, Et, MetersPerSecondSquared)> = Vec::new();
        match &self.location {
            Location::Docked(_) => segments.push((self.now, to, MetersPerSecondSquared::ZERO)),
            Location::Underway(v) => {
                let a = v.profile.acceleration;
                let zero = MetersPerSecondSquared::ZERO;
                segments.push((v.depart, v.ignition, zero));
                segments.push((v.ignition, v.burn_end, a));
                segments.push((v.burn_end, v.braking_start, zero));
                segments.push((v.braking_start, v.arrive, a));
                segments.push((v.arrive, Et(f64::INFINITY), zero));
            }
        }
        for (from, until, a) in segments {
            let lo = from.0.max(self.now.0);
            let hi = until.0.min(to.0);
            if hi > lo {
                let hours = (hi - lo) / 3_600.0;
                for c in &mut self.crew {
                    c.strain = c.strain_after(c.strain, a, hours);
                }
            }
        }
    }

    fn accept(&mut self, id: u32) -> Result<(), Rejection> {
        if !matches!(self.location, Location::Docked(_)) {
            return Err(Rejection::NotDocked);
        }
        if self.accepted.is_some() {
            return Err(Rejection::ContractAlreadyAccepted);
        }
        let index = self
            .board
            .iter()
            .position(|c| c.id == id)
            .ok_or(Rejection::UnknownContract)?;
        let contract = self.board.remove(index);
        self.accepted = Some(contract.clone());
        self.log(Happening::Accepted { contract });
        Ok(())
    }

    fn depart(&mut self, destination: Place, kind: OfferKind) -> Result<(), Rejection> {
        if !matches!(self.location, Location::Docked(_)) {
            return Err(Rejection::NotDocked);
        }
        if let Some(c) = self
            .accepted
            .as_ref()
            .filter(|c| c.destination != destination)
        {
            return Err(Rejection::ContractElsewhere {
                destination: c.destination,
            });
        }
        let offer =
            self.offer_request(destination)
                .map(|r| r.one(kind))
                .ok_or(Rejection::Offer(OfferInfeasible::Voyage(
                    crate::voyage::VoyageError::SamePlace,
                )))?;
        let plan = offer.plan.map_err(Rejection::Offer)?;
        self.ship.reaction_mass.0 -= plan.reaction_mass.0;
        self.ship.cargo = self.accepted.as_ref().map_or(Kilograms::ZERO, |c| c.mass);
        self.location = Location::Underway(plan.voyage.clone());
        self.board.clear();
        self.event = plan_event(self.seed, self.voyages, &plan.voyage, self.next_event_id);
        if self.event.is_some() {
            self.next_event_id += 1;
        }
        self.voyages += 1;
        self.milestones_done = 0;
        self.event_raised = false;
        let contract = self.accepted.as_ref().map(|c| c.id);
        self.log(Happening::Departed {
            voyage: plan.voyage,
            offer: kind,
            contract,
        });
        Ok(())
    }

    fn decide(&mut self, id: u32, option: usize) -> Result<(), Rejection> {
        let e = self
            .open_event()
            .filter(|e| e.id == id)
            .ok_or(Rejection::NoOpenEvent)?;
        let opt = e.options.get(option).ok_or(Rejection::UnknownOption)?;
        if opt.reaction_mass.0 > self.ship.reaction_mass.0 {
            return Err(Rejection::OptionUnavailable {
                needed: opt.reaction_mass,
                available: self.ship.reaction_mass,
            });
        }
        self.resolve(option, false);
        Ok(())
    }

    fn resolve(&mut self, option: usize, by_default: bool) {
        let Some(e) = self.event.as_mut() else {
            return;
        };
        let opt = &e.options[option];
        let credits = opt.credits + opt.salvage.map_or(0.0, |_| e.salvage_value);
        let resolution = Resolution {
            option,
            at: self.now,
            by_default,
            credits,
        };
        e.resolution = Some(resolution);
        let (id, reaction_mass, strain) = (e.id, opt.reaction_mass, opt.strain.clone());
        self.credits += credits;
        self.ship.reaction_mass.0 -= reaction_mass.0;
        for (role, s) in strain {
            for c in self.crew.iter_mut().filter(|c| c.role == role) {
                c.strain += s;
            }
        }
        self.log(Happening::EventResolved {
            event: id,
            resolution,
        });
    }

    fn arrive(&mut self) {
        let Location::Underway(v) = &self.location else {
            return;
        };
        let destination = v.destination;
        let contract = self.accepted.take();
        let (pay, late) = match &contract {
            Some(c) if self.now <= c.deadline => (c.pay, false),
            Some(c) => (c.pay * LATE_PAY_FACTOR, true),
            None => (0.0, false),
        };
        let refuel = Kilograms(self.ship.reaction_mass_capacity.0 - self.ship.reaction_mass.0);
        let refuel_cost = refuel.as_tonnes() * REACTION_MASS_PRICE_PER_TONNE;
        self.credits += pay - refuel_cost;
        self.ship.reaction_mass = self.ship.reaction_mass_capacity;
        self.ship.cargo = Kilograms::ZERO;
        self.location = Location::Docked(destination);
        self.board = generate_board(
            self.seed,
            destination,
            self.boards,
            self.now,
            self.next_contract_id,
        );
        self.boards += 1;
        self.next_contract_id += self.board.len() as u32;
        self.log(Happening::Arrived {
            place: destination,
            contract: contract.map(|c| c.id),
            pay,
            late,
            refuel,
            refuel_cost,
        });
    }
}

const MILESTONES: [Milestone; 4] = [
    Milestone::Ignition,
    Milestone::BurnEnd,
    Milestone::Flip,
    Milestone::Braking,
];
