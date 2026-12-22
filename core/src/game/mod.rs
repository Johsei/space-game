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
//! input. Events resolve by the standing orders or to their safe default.

pub mod content;
pub mod contracts;
pub mod crew;
pub mod events;
pub mod offers;
pub mod orders;
pub mod report;

use core::fmt;
use std::sync::Arc;

use crate::region::Place;
use crate::units::{Et, Kilograms, Meters, MetersPerSecondSquared};
use crate::voyage::{Phase, ShipFix, Voyage};
use content::{Catalogue, Effect, EventDef};
use contracts::{Contract, LATE_PAY_FACTOR, generate_board};
use crew::{CrewMember, REACTION_MASS_PRICE_PER_TONNE, Ship, starting_crew, starting_ship};
use events::{DecidedBy, Deck, GameEvent, Outcome, Resolution, draw_outcome, plan_events};
use offers::{Offer, OfferInfeasible, OfferKind, OfferRequest};
use orders::StandingOrders;

/// Version of everything that decides how a log replays: events, contracts, voyages,
/// numbers. Raise it with every change of these (a test holds a fingerprint). The host
/// stores it with the save game and repairs older ones (E-025).
pub const RULES_VERSION: u32 = 3;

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
    /// Credits at the start, normally [`crew::START_CREDITS`].
    pub credits: f64,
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
    /// Change the standing orders. They apply to events raised from now on.
    SetOrders {
        /// The new orders.
        orders: StandingOrders,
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
    /// The option costs more credits than there are.
    OptionUnaffordable,
    /// Negative or not a number.
    InvalidOrders,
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
            Self::OptionUnaffordable => f.write_str("option costs more credits than there are"),
            Self::InvalidOrders => f.write_str("standing orders need positive numbers"),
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
    /// What came of a decision is known.
    EventOutcome {
        /// Event id.
        event: u32,
        /// Credits gained or lost.
        credits: f64,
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
    /// All events of the game so far, and those still to come on this voyage: show only
    /// [`GameState::raised_events`].
    pub events: Vec<GameEvent>,
    /// Standing orders.
    pub orders: StandingOrders,
    /// Where the events come from.
    pub catalogue: Arc<Catalogue>,
    /// Log book, oldest first.
    pub history: Vec<LogItem>,
    voyages: u32,
    boards: u32,
    next_contract_id: u32,
    next_event_id: u32,
    milestones_done: usize,
    /// Events before this index belong to earlier voyages.
    first_event: usize,
    deck: Deck,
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
    Raise(usize),
    Deadline(usize),
    Outcome(usize),
    Arrive,
}

impl GameState {
    /// The state at the start of a game: docked at home, full tank, first board.
    #[must_use]
    pub fn new(g: &NewGame) -> Self {
        Self::with_catalogue(g, Arc::new(Catalogue::built_in()))
    }

    /// The same with other events (tests, `lab`).
    #[must_use]
    pub fn with_catalogue(g: &NewGame, catalogue: Arc<Catalogue>) -> Self {
        let board = generate_board(g.seed, g.home, 0, g.start, 1);
        let next_contract_id = 1 + board.len() as u32;
        Self {
            seed: g.seed,
            now: g.start,
            ship: starting_ship(&g.ship_name),
            crew: starting_crew(),
            credits: g.credits,
            location: Location::Docked(g.home),
            board,
            accepted: None,
            events: Vec::new(),
            orders: StandingOrders::default(),
            catalogue,
            history: vec![LogItem {
                at: g.start,
                happening: Happening::Started { place: g.home },
            }],
            voyages: 0,
            boards: 1,
            next_contract_id,
            next_event_id: 1,
            milestones_done: 0,
            first_event: 0,
            deck: Deck::default(),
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

    /// The open event: raised, not yet decided. There is never more than one.
    #[must_use]
    pub fn open_event(&self) -> Option<&GameEvent> {
        self.events[self.first_event..]
            .iter()
            .find(|e| e.open && e.resolution.is_none())
    }

    /// The events the player knows of, oldest first.
    pub fn raised_events(&self) -> impl Iterator<Item = &GameEvent> {
        self.events.iter().filter(|e| e.open)
    }

    /// The content of an event.
    #[must_use]
    pub fn event_def(&self, e: &GameEvent) -> &EventDef {
        &self.catalogue.events[e.def]
    }

    /// The next step of the voyage and its time, `None` when docked.
    #[must_use]
    pub fn next_step(&self) -> Option<(Et, NextStep)> {
        // Raises and outcomes are surprises: the countdown shows only what is planned.
        self.next_tick_where(|t| !matches!(t, Tick::Raise(_) | Tick::Outcome(_)))
            .map(|(at, tick)| {
                let step = match tick {
                    Tick::Milestone => NextStep::Milestone(MILESTONES[self.milestones_done]),
                    Tick::Deadline(_) => NextStep::EventDeadline,
                    Tick::Raise(_) | Tick::Outcome(_) | Tick::Arrive => NextStep::Arrival,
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
            Command::SetOrders { orders } => {
                // Also rejects NaN.
                if !(orders.reserve.0 >= 0.0 && orders.budget >= 0.0) {
                    return Err(Rejection::InvalidOrders);
                }
                self.orders = orders;
                Ok(())
            }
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
        for (i, e) in self.events.iter().enumerate().skip(self.first_event) {
            if !e.open {
                ticks.push((e.raised, Tick::Raise(i)));
            } else if e.resolution.is_none() {
                ticks.push((e.deadline, Tick::Deadline(i)));
            } else if let Some(o) = e.outcome.filter(|o| !o.known) {
                ticks.push((o.at, Tick::Outcome(i)));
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
            Tick::Raise(i) => {
                self.events[i].open = true;
                self.log(Happening::EventRaised {
                    event: self.events[i].id,
                });
                let def = &self.catalogue.events[self.events[i].def];
                if let Some(option) = self.orders.decide(def, self.ship.reaction_mass, &self.crew) {
                    self.resolve(i, option, DecidedBy::Orders);
                }
            }
            Tick::Deadline(i) => {
                let option = self.event_def(&self.events[i]).default;
                self.resolve(i, option, DecidedBy::Default);
            }
            Tick::Outcome(i) => self.reveal(i),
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
        self.first_event = self.events.len();
        let mut events = plan_events(
            self.seed,
            self.voyages,
            &plan.voyage,
            self.accepted.as_ref().map(|c| c.kind),
            &self.catalogue,
            &mut self.deck,
            self.next_event_id,
        );
        self.next_event_id += events.len() as u32;
        self.events.append(&mut events);
        self.voyages += 1;
        self.milestones_done = 0;
        let contract = self.accepted.as_ref().map(|c| c.id);
        self.log(Happening::Departed {
            voyage: plan.voyage,
            offer: kind,
            contract,
        });
        Ok(())
    }

    /// Whether ship and account can bear an option now. The default is always possible, even
    /// on credit.
    ///
    /// # Errors
    /// [`Rejection`] with the reason.
    pub fn option_possible(&self, def: &EventDef, option: usize) -> Result<(), Rejection> {
        let now = &def.options.get(option).ok_or(Rejection::UnknownOption)?.now;
        if option == def.default {
            return Ok(());
        }
        if now.reaction_mass > self.ship.reaction_mass {
            return Err(Rejection::OptionUnavailable {
                needed: now.reaction_mass,
                available: self.ship.reaction_mass,
            });
        }
        if now.credits.0 < 0.0 && self.credits + now.credits.0 < 0.0 {
            return Err(Rejection::OptionUnaffordable);
        }
        Ok(())
    }

    fn decide(&mut self, id: u32, option: usize) -> Result<(), Rejection> {
        let index = self
            .events
            .iter()
            .position(|e| e.id == id && e.open && e.resolution.is_none())
            .ok_or(Rejection::NoOpenEvent)?;
        self.option_possible(self.event_def(&self.events[index]), option)?;
        self.resolve(index, option, DecidedBy::Player);
        Ok(())
    }

    fn apply_effect(&mut self, effect: &Effect, credits: f64) {
        self.credits += credits;
        self.ship.reaction_mass.0 = (self.ship.reaction_mass.0 - effect.reaction_mass.0).max(0.0);
        for c in &mut self.crew {
            c.strain = (c.strain + effect.strain_of(c.role)).max(0.0);
        }
    }

    fn resolve(&mut self, index: usize, option: usize, by: DecidedBy) {
        let arrive = self.arrival().unwrap_or(self.now);
        let catalogue = Arc::clone(&self.catalogue);
        let e = &mut self.events[index];
        let def = &catalogue.events[e.def];
        let opt = &def.options[option];
        let resolution = Resolution {
            option,
            at: self.now,
            by,
            credits: opt.now.credits.0,
        };
        let (drawn, credits) = draw_outcome(self.seed, e.id, option, def);
        e.resolution = Some(resolution);
        e.outcome = Some(Outcome {
            index: drawn,
            at: Et((self.now + opt.delay).0.min(arrive.0)),
            credits,
            known: false,
        });
        let event = e.id;
        self.apply_effect(&opt.now, resolution.credits);
        self.log(Happening::EventResolved { event, resolution });
    }

    /// The outcome of a decision becomes known and takes effect.
    fn reveal(&mut self, index: usize) {
        let catalogue = Arc::clone(&self.catalogue);
        let e = &mut self.events[index];
        let (Some(r), Some(o)) = (e.resolution, e.outcome.as_mut()) else {
            return;
        };
        o.known = true;
        let (event, credits) = (e.id, o.credits);
        let effect = &catalogue.events[e.def].options[r.option].outcomes[o.index].effect;
        self.apply_effect(effect, credits);
        self.log(Happening::EventOutcome { event, credits });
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
