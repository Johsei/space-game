//! Bindings of the Earth–Moon region and the first game (AP-12).
//!
//! Translation only (architecture rule 1): the app keeps the log (setup and commands) and
//! asks the core for the state at a moment. Units in the field names, times as `et`.
//! Records are flat so the hosts can read them without unpacking tagged enums.

use sim::ephemeris::equatorial_to_ecliptic as equatorial_to_ecliptic_vec;
use sim::game::contracts::{Contract, ContractKind as CoreContractKind};
use sim::game::crew::{CrewMember, Role as CoreRole, StrainLevel as CoreStrainLevel};
use sim::game::events::{EventKind as CoreEventKind, GameEvent};
use sim::game::offers::{OfferInfeasible, OfferKind as CoreOfferKind};
use sim::game::{
    Command, Entry, GameState, Happening, Location, Milestone as CoreMilestone, NewGame, NextStep,
    Rejection,
};
use sim::region::Place as CorePlace;
use sim::voyage::{Phase as CorePhase, Voyage, VoyageError};
use sim::{Et, moon};

use std::sync::Arc;

use crate::scene::Point3;
use crate::{BodyState, Profile, to_body_state};

/// Places of the Earth–Moon region (names provisional).
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum Place {
    /// Station in low Earth orbit (400 km).
    Hochwacht,
    /// Shipyard in geostationary orbit.
    Ankerring,
    /// Depot at Earth–Moon L1.
    Waage,
    /// Station in low lunar orbit (100 km).
    Selene,
}

impl From<Place> for CorePlace {
    fn from(p: Place) -> Self {
        match p {
            Place::Hochwacht => Self::Hochwacht,
            Place::Ankerring => Self::Ankerring,
            Place::Waage => Self::Waage,
            Place::Selene => Self::Selene,
        }
    }
}

impl From<CorePlace> for Place {
    fn from(p: CorePlace) -> Self {
        match p {
            CorePlace::Hochwacht => Self::Hochwacht,
            CorePlace::Ankerring => Self::Ankerring,
            CorePlace::Waage => Self::Waage,
            CorePlace::Selene => Self::Selene,
        }
    }
}

/// Phase of the ship.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum Phase {
    /// Docked (before departure or with no voyage).
    Docked,
    /// Cast off, waiting for the ignition window in the origin's orbit.
    Holding,
    /// First burn.
    Burn,
    /// Zero-g coast.
    Coast,
    /// Turnaround.
    Flip,
    /// Braking burn.
    Braking,
    /// Docked at the destination.
    Arrived,
}

impl From<CorePhase> for Phase {
    fn from(p: CorePhase) -> Self {
        match p {
            CorePhase::Docked => Self::Docked,
            CorePhase::Holding => Self::Holding,
            CorePhase::Burn => Self::Burn,
            CorePhase::Coast => Self::Coast,
            CorePhase::Flip => Self::Flip,
            CorePhase::Braking => Self::Braking,
            CorePhase::Arrived => Self::Arrived,
        }
    }
}

/// Corner of the travel triangle.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum OfferKind {
    /// Fast.
    Fast,
    /// Economical.
    Economical,
    /// Gentle.
    Gentle,
}

impl From<OfferKind> for CoreOfferKind {
    fn from(k: OfferKind) -> Self {
        match k {
            OfferKind::Fast => Self::Fast,
            OfferKind::Economical => Self::Economical,
            OfferKind::Gentle => Self::Gentle,
        }
    }
}

impl From<CoreOfferKind> for OfferKind {
    fn from(k: CoreOfferKind) -> Self {
        match k {
            CoreOfferKind::Fast => Self::Fast,
            CoreOfferKind::Economical => Self::Economical,
            CoreOfferKind::Gentle => Self::Gentle,
        }
    }
}

/// Role on board.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum Role {
    /// Pilot.
    Pilot,
    /// Engineer.
    Engineer,
    /// Medic.
    Medic,
}

impl From<CoreRole> for Role {
    fn from(r: CoreRole) -> Self {
        match r {
            CoreRole::Pilot => Self::Pilot,
            CoreRole::Engineer => Self::Engineer,
            CoreRole::Medic => Self::Medic,
        }
    }
}

/// Strain level.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum StrainLevel {
    /// Fine.
    Fine,
    /// Strained.
    Strained,
    /// Exhausted.
    Exhausted,
}

impl From<CoreStrainLevel> for StrainLevel {
    fn from(l: CoreStrainLevel) -> Self {
        match l {
            CoreStrainLevel::Fine => Self::Fine,
            CoreStrainLevel::Strained => Self::Strained,
            CoreStrainLevel::Exhausted => Self::Exhausted,
        }
    }
}

/// Freight or passengers.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum ContractKind {
    /// Freight.
    Cargo,
    /// Passengers.
    Passengers,
}

/// Kind of event.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum EventKind {
    /// Coolant leak in the drive.
    CoolantLeak,
    /// Drifting cargo container.
    DriftingContainer,
}

/// Milestone of a voyage.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum Milestone {
    /// Ignition.
    Ignition,
    /// End of the first burn.
    BurnEnd,
    /// Start of the turnaround.
    Flip,
    /// Start of the braking burn.
    Braking,
}

impl From<CoreMilestone> for Milestone {
    fn from(m: CoreMilestone) -> Self {
        match m {
            CoreMilestone::Ignition => Self::Ignition,
            CoreMilestone::BurnEnd => Self::BurnEnd,
            CoreMilestone::Flip => Self::Flip,
            CoreMilestone::Braking => Self::Braking,
        }
    }
}

/// How a game starts (the first line of the save game).
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct GameSetup {
    /// Seed of all random streams.
    pub seed: u32,
    /// Ship name.
    pub ship_name: String,
    /// Start as et.
    pub start_et: f64,
    /// Home place.
    pub home: Place,
}

/// A command of the player.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Enum)]
pub enum GameCommand {
    /// Take a job.
    Accept {
        /// Contract id.
        contract: u32,
    },
    /// Cast off.
    Depart {
        /// Destination.
        destination: Place,
        /// Offer.
        offer: OfferKind,
    },
    /// Choose an option of the open event.
    Decide {
        /// Event id.
        event: u32,
        /// Option index.
        option: u32,
    },
}

/// A command at a time (one line of the save game).
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct LogEntry {
    /// When, as et.
    pub at_et: f64,
    /// What.
    pub command: GameCommand,
}

/// Why a command was rejected.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum RejectionKind {
    /// Earlier than the game state.
    NotChronological,
    /// After the requested time.
    InFuture,
    /// Only possible while docked.
    NotDocked,
    /// No such job.
    UnknownContract,
    /// A job is already accepted.
    ContractAlreadyAccepted,
    /// The accepted job goes elsewhere.
    ContractElsewhere,
    /// Not enough reaction mass for the offer.
    NotEnoughReactionMass,
    /// The arrival is too early for the acceleration.
    ArrivalTooEarly,
    /// The offer cannot be planned otherwise.
    OfferImpossible,
    /// No open event with this id.
    NoOpenEvent,
    /// No such option.
    UnknownOption,
    /// The option needs more reaction mass than aboard.
    OptionUnavailable,
}

/// Errors of the game functions (thrown in JavaScript).
#[derive(Clone, Debug, PartialEq, uniffi::Error)]
pub enum GameError {
    /// Entry `index` of the log was rejected.
    Rejected {
        /// Index of the entry.
        index: u32,
        /// Why.
        kind: RejectionKind,
        /// The core's reason in English, for logs.
        message: String,
    },
}

impl core::fmt::Display for GameError {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        match self {
            Self::Rejected { index, message, .. } => write!(f, "entry {index}: {message}"),
        }
    }
}

impl std::error::Error for GameError {}

fn rejection_kind(r: Rejection) -> RejectionKind {
    match r {
        Rejection::NotChronological => RejectionKind::NotChronological,
        Rejection::InFuture => RejectionKind::InFuture,
        Rejection::NotDocked => RejectionKind::NotDocked,
        Rejection::UnknownContract => RejectionKind::UnknownContract,
        Rejection::ContractAlreadyAccepted => RejectionKind::ContractAlreadyAccepted,
        Rejection::ContractElsewhere { .. } => RejectionKind::ContractElsewhere,
        Rejection::Offer(OfferInfeasible::ReactionMass { .. }) => {
            RejectionKind::NotEnoughReactionMass
        }
        Rejection::Offer(OfferInfeasible::Voyage(VoyageError::ArrivalTooEarly { .. })) => {
            RejectionKind::ArrivalTooEarly
        }
        Rejection::Offer(_) => RejectionKind::OfferImpossible,
        Rejection::NoOpenEvent => RejectionKind::NoOpenEvent,
        Rejection::UnknownOption => RejectionKind::UnknownOption,
        Rejection::OptionUnavailable { .. } => RejectionKind::OptionUnavailable,
    }
}

/// The ship.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct ShipView {
    /// Name.
    pub name: String,
    /// Dry mass in kg.
    pub dry_mass_kg: f64,
    /// Cargo aboard in kg.
    pub cargo_kg: f64,
    /// Reaction mass aboard in kg.
    pub reaction_mass_kg: f64,
    /// Tank capacity in kg.
    pub reaction_mass_capacity_kg: f64,
    /// Exhaust velocity in m/s.
    pub exhaust_velocity_m_per_s: f64,
}

/// One person.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct CrewView {
    /// Name.
    pub name: String,
    /// Role.
    pub role: Role,
    /// Comfort acceleration in m/s².
    pub comfort_m_per_s2: f64,
    /// Maximum acceleration in m/s².
    pub max_m_per_s2: f64,
    /// Strain in g-hours above comfort.
    pub strain: f64,
    /// Level of the strain.
    pub level: StrainLevel,
}

fn crew_view(c: &CrewMember) -> CrewView {
    CrewView {
        name: c.name.clone(),
        role: c.role.into(),
        comfort_m_per_s2: c.comfort.0,
        max_m_per_s2: c.max.0,
        strain: c.strain,
        level: c.level().into(),
    }
}

/// A job.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct ContractView {
    /// Id.
    pub id: u32,
    /// Freight or passengers.
    pub kind: ContractKind,
    /// Where it is offered.
    pub origin: Place,
    /// Destination.
    pub destination: Place,
    /// Mass aboard in kg.
    pub mass_kg: f64,
    /// Passengers, 0 for freight.
    pub passengers: u32,
    /// Offer time as et.
    pub offered_et: f64,
    /// Deadline as et.
    pub deadline_et: f64,
    /// Pay on time, credits.
    pub pay: f64,
    /// Distance between origin and destination at the offer time in m.
    pub distance_now_m: f64,
}

fn contract_view(c: &Contract) -> ContractView {
    ContractView {
        id: c.id,
        kind: match c.kind {
            CoreContractKind::Cargo => ContractKind::Cargo,
            CoreContractKind::Passengers => ContractKind::Passengers,
        },
        origin: c.origin.into(),
        destination: c.destination.into(),
        mass_kg: c.mass.0,
        passengers: c.passengers,
        offered_et: c.offered.0,
        deadline_et: c.deadline.0,
        pay: c.pay,
        distance_now_m: c
            .origin
            .state(c.offered)
            .distance_to(&c.destination.state(c.offered))
            .0,
    }
}

/// A voyage.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct VoyageView {
    /// Origin.
    pub origin: Place,
    /// Destination.
    pub destination: Place,
    /// Departure as et.
    pub depart_et: f64,
    /// Ignition as et (holding before).
    pub ignition_et: f64,
    /// End of the first burn as et.
    pub burn_end_et: f64,
    /// Start of the turnaround as et.
    pub flip_start_et: f64,
    /// Start of the braking burn as et.
    pub braking_start_et: f64,
    /// Arrival as et.
    pub arrive_et: f64,
    /// Flight profile.
    pub profile: Profile,
}

fn voyage_view(v: &Voyage) -> VoyageView {
    VoyageView {
        origin: v.origin.into(),
        destination: v.destination.into(),
        depart_et: v.depart.0,
        ignition_et: v.ignition.0,
        burn_end_et: v.burn_end.0,
        flip_start_et: v.flip_start().0,
        braking_start_et: v.braking_start.0,
        arrive_et: v.arrive.0,
        profile: v.profile.into(),
    }
}

/// Strain an option puts on a role.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct RoleStrain {
    /// Role.
    pub role: Role,
    /// Strain in g-hours above comfort equivalent.
    pub strain: f64,
}

/// One option of an event.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct EventOptionView {
    /// Change of credits (salvage not included).
    pub credits: f64,
    /// Reaction mass burnt in kg.
    pub reaction_mass_kg: f64,
    /// Strain per role.
    pub strain: Vec<RoleStrain>,
    /// Lowest salvage value, credits (salvage options only).
    pub salvage_min: Option<f64>,
    /// Highest salvage value, credits (salvage options only).
    pub salvage_max: Option<f64>,
}

/// How an event ended.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct ResolutionView {
    /// Chosen option.
    pub option: u32,
    /// When, as et.
    pub at_et: f64,
    /// Whether the default applied.
    pub by_default: bool,
    /// Credits gained or lost.
    pub credits: f64,
}

/// An event of the current or last voyage.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct EventView {
    /// Id.
    pub id: u32,
    /// Kind.
    pub kind: EventKind,
    /// Raised at, as et.
    pub raised_et: f64,
    /// End of the decision window, as et.
    pub deadline_et: f64,
    /// Options.
    pub options: Vec<EventOptionView>,
    /// Safe default.
    pub default_option: u32,
    /// Set once decided or defaulted.
    pub resolution: Option<ResolutionView>,
}

fn event_view(e: &GameEvent) -> EventView {
    EventView {
        id: e.id,
        kind: match e.kind {
            CoreEventKind::CoolantLeak => EventKind::CoolantLeak,
            CoreEventKind::DriftingContainer => EventKind::DriftingContainer,
        },
        raised_et: e.raised.0,
        deadline_et: e.deadline.0,
        options: e
            .options
            .iter()
            .map(|o| EventOptionView {
                credits: o.credits,
                reaction_mass_kg: o.reaction_mass.0,
                strain: o
                    .strain
                    .iter()
                    .map(|&(role, strain)| RoleStrain {
                        role: role.into(),
                        strain,
                    })
                    .collect(),
                salvage_min: o.salvage.map(|s| s.0),
                salvage_max: o.salvage.map(|s| s.1),
            })
            .collect(),
        default_option: e.default_option as u32,
        resolution: e.resolution.map(|r| ResolutionView {
            option: r.option as u32,
            at_et: r.at.0,
            by_default: r.by_default,
            credits: r.credits,
        }),
    }
}

/// Kind of a log book line.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum HappeningKind {
    /// Game started (`place`).
    Started,
    /// Job accepted (`contract`, `place` = destination).
    Accepted,
    /// Cast off (`place` = destination, `offer`, `contract`, `arrive_et`).
    Departed,
    /// Milestone (`milestone`).
    Milestone,
    /// Event raised (`event`).
    EventRaised,
    /// Event decided or defaulted (`event`, `option`, `by_default`, `credits`).
    EventResolved,
    /// Docked (`place`, `contract`, `pay`, `late`, `refuel_kg`, `credits` = refuel cost).
    Arrived,
}

/// One log book line, flat: only the fields named at its kind are set.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct LogItemView {
    /// When, as et.
    pub at_et: f64,
    /// Kind.
    pub kind: HappeningKind,
    /// Place.
    pub place: Option<Place>,
    /// Contract id.
    pub contract: Option<u32>,
    /// Offer flown.
    pub offer: Option<OfferKind>,
    /// Arrival of a departure, as et.
    pub arrive_et: Option<f64>,
    /// Milestone.
    pub milestone: Option<Milestone>,
    /// Event id.
    pub event: Option<u32>,
    /// Event option.
    pub option: Option<u32>,
    /// Whether the event defaulted.
    pub by_default: Option<bool>,
    /// Credits of an event, or the refuel cost of an arrival.
    pub credits: Option<f64>,
    /// Pay of an arrival.
    pub pay: Option<f64>,
    /// Whether the arrival was late.
    pub late: Option<bool>,
    /// Reaction mass refilled in kg.
    pub refuel_kg: Option<f64>,
}

fn log_item_view(item: &sim::game::LogItem) -> LogItemView {
    let mut v = LogItemView {
        at_et: item.at.0,
        kind: HappeningKind::Started,
        place: None,
        contract: None,
        offer: None,
        arrive_et: None,
        milestone: None,
        event: None,
        option: None,
        by_default: None,
        credits: None,
        pay: None,
        late: None,
        refuel_kg: None,
    };
    match &item.happening {
        Happening::Started { place } => v.place = Some((*place).into()),
        Happening::Accepted { contract } => {
            v.kind = HappeningKind::Accepted;
            v.contract = Some(contract.id);
            v.place = Some(contract.destination.into());
        }
        Happening::Departed {
            voyage,
            offer,
            contract,
        } => {
            v.kind = HappeningKind::Departed;
            v.place = Some(voyage.destination.into());
            v.offer = Some((*offer).into());
            v.contract = *contract;
            v.arrive_et = Some(voyage.arrive.0);
        }
        Happening::Milestone(m) => {
            v.kind = HappeningKind::Milestone;
            v.milestone = Some((*m).into());
        }
        Happening::EventRaised { event } => {
            v.kind = HappeningKind::EventRaised;
            v.event = Some(*event);
        }
        Happening::EventResolved { event, resolution } => {
            v.kind = HappeningKind::EventResolved;
            v.event = Some(*event);
            v.option = Some(resolution.option as u32);
            v.by_default = Some(resolution.by_default);
            v.credits = Some(resolution.credits);
        }
        Happening::Arrived {
            place,
            contract,
            pay,
            late,
            refuel,
            refuel_cost,
        } => {
            v.kind = HappeningKind::Arrived;
            v.place = Some((*place).into());
            v.contract = *contract;
            v.pay = Some(*pay);
            v.late = Some(*late);
            v.refuel_kg = Some(refuel.0);
            v.credits = Some(*refuel_cost);
        }
    }
    v
}

/// What comes next on a voyage.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum NextStepKind {
    /// Ignition.
    Ignition,
    /// End of the first burn.
    BurnEnd,
    /// Turnaround.
    Flip,
    /// Braking burn.
    Braking,
    /// Decision window closes.
    EventDeadline,
    /// Arrival.
    Arrival,
}

/// The whole game at one moment.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct GameView {
    /// The moment, as et.
    pub now_et: f64,
    /// Ship.
    pub ship: ShipView,
    /// Crew.
    pub crew: Vec<CrewView>,
    /// Credits.
    pub credits: f64,
    /// Place if docked.
    pub docked_at: Option<Place>,
    /// Current voyage if underway.
    pub voyage: Option<VoyageView>,
    /// Ship state in the region frame (geocentric, equatorial ICRF/J2000).
    pub position: BodyState,
    /// Phase.
    pub phase: Phase,
    /// Distance flown on the current voyage in m.
    pub flown_m: f64,
    /// Current acceleration in m/s² (negative when braking).
    pub acceleration_m_per_s2: f64,
    /// Direction of the ship's nose, unit vector, ecliptic of J2000.
    pub nose: Point3,
    /// Jobs on offer here.
    pub board: Vec<ContractView>,
    /// Accepted job.
    pub accepted: Option<ContractView>,
    /// Event of the current or last voyage.
    pub event: Option<EventView>,
    /// Id of the open event (raised, undecided), if any.
    pub open_event: Option<u32>,
    /// Next step of the voyage.
    pub next_step: Option<NextStepKind>,
    /// Its time as et.
    pub next_step_et: Option<f64>,
    /// Log book, oldest first.
    pub history: Vec<LogItemView>,
}

fn new_game(s: &GameSetup) -> NewGame {
    NewGame {
        seed: u64::from(s.seed),
        ship_name: s.ship_name.clone(),
        start: Et(s.start_et),
        home: s.home.into(),
    }
}

fn entry(e: &LogEntry) -> Entry {
    Entry {
        at: Et(e.at_et),
        command: match e.command {
            GameCommand::Accept { contract } => Command::Accept { contract },
            GameCommand::Depart { destination, offer } => Command::Depart {
                destination: destination.into(),
                offer: offer.into(),
            },
            GameCommand::Decide { event, option } => Command::Decide {
                event,
                option: option as usize,
            },
        },
    }
}

fn rejected(index: usize, r: Rejection) -> GameError {
    GameError::Rejected {
        index: index as u32,
        kind: rejection_kind(r),
        message: r.to_string(),
    }
}

/// A game after its last command. Planning a voyage under gravity costs milliseconds, so the
/// host opens a save once and asks this object instead of replaying the log every second.
/// It never changes: a new command gives a new session.
#[derive(Debug, uniffi::Object)]
pub struct GameSession {
    base: GameState,
    commands: usize,
}

impl GameSession {
    /// State at `now_et`, not before the last command.
    fn at(&self, now_et: f64) -> GameState {
        let mut s = self.base.clone();
        if now_et > s.now.0 {
            s.advance(Et(now_et));
        }
        s
    }
}

#[uniffi::export]
impl GameSession {
    /// Rebuild a game from its log.
    ///
    /// # Errors
    /// [`GameError::Rejected`] with the first entry the core rejects.
    #[uniffi::constructor]
    pub fn open(setup: GameSetup, entries: Vec<LogEntry>) -> Result<Arc<Self>, GameError> {
        let mut base = GameState::new(&new_game(&setup));
        for (i, e) in entries.iter().enumerate() {
            base.apply(&entry(e)).map_err(|r| rejected(i, r))?;
        }
        Ok(Arc::new(Self {
            base,
            commands: entries.len(),
        }))
    }

    /// The game with one more command.
    ///
    /// # Errors
    /// [`GameError::Rejected`] if the core rejects it.
    pub fn with_command(&self, command: LogEntry) -> Result<Arc<Self>, GameError> {
        let mut base = self.base.clone();
        base.apply(&entry(&command))
            .map_err(|r| rejected(self.commands, r))?;
        Ok(Arc::new(Self {
            base,
            commands: self.commands + 1,
        }))
    }

    /// The game at `now_et` (or at the last command if that is later).
    #[must_use]
    pub fn view(&self, now_et: f64) -> GameView {
        view(&self.at(now_et))
    }

    /// The three offers for a voyage to `destination` at `now_et` (empty underway).
    #[must_use]
    pub fn offers(&self, now_et: f64, destination: Place) -> Vec<OfferView> {
        offer_views(&self.at(now_et), destination)
    }

    /// Path of the current voyage, geocentric in the ecliptic of J2000 (for map and 3D view),
    /// `samples` + 1 points at equal times from ignition to arrival. Empty when docked.
    #[must_use]
    pub fn route(&self, samples: u32) -> Vec<Point3> {
        match &self.base.location {
            Location::Underway(v) if samples > 0 => (0..=samples)
                .map(|i| {
                    let x = f64::from(i) / f64::from(samples);
                    equatorial_to_ecliptic_vec(
                        v.path.at(v.ignition + (v.arrive - v.ignition) * x).r,
                    )
                    .into()
                })
                .collect(),
            _ => Vec::new(),
        }
    }
}

fn view(s: &GameState) -> GameView {
    let fix = s.fix();
    let (docked_at, voyage) = match &s.location {
        Location::Docked(p) => (Some((*p).into()), None),
        Location::Underway(v) => (None, Some(voyage_view(v))),
    };
    let next = s.next_step();
    GameView {
        now_et: s.now.0,
        ship: ShipView {
            name: s.ship.name.clone(),
            dry_mass_kg: s.ship.dry_mass.0,
            cargo_kg: s.ship.cargo.0,
            reaction_mass_kg: s.ship.reaction_mass.0,
            reaction_mass_capacity_kg: s.ship.reaction_mass_capacity.0,
            exhaust_velocity_m_per_s: s.ship.exhaust_velocity.0,
        },
        crew: s.crew.iter().map(crew_view).collect(),
        credits: s.credits,
        docked_at,
        voyage,
        position: to_body_state(fix.state),
        phase: fix.phase.into(),
        flown_m: fix.flown.0,
        acceleration_m_per_s2: fix.acceleration.0,
        nose: equatorial_to_ecliptic_vec(fix.nose).into(),
        board: s.board.iter().map(contract_view).collect(),
        accepted: s.accepted.as_ref().map(contract_view),
        event: s.event.as_ref().map(event_view),
        open_event: s.open_event().map(|e| e.id),
        next_step: next.map(|(_, step)| match step {
            NextStep::Milestone(CoreMilestone::Ignition) => NextStepKind::Ignition,
            NextStep::Milestone(CoreMilestone::BurnEnd) => NextStepKind::BurnEnd,
            NextStep::Milestone(CoreMilestone::Flip) => NextStepKind::Flip,
            NextStep::Milestone(CoreMilestone::Braking) => NextStepKind::Braking,
            NextStep::EventDeadline => NextStepKind::EventDeadline,
            NextStep::Arrival => NextStepKind::Arrival,
        }),
        next_step_et: next.map(|(at, _)| at.0),
        history: s.history.iter().map(log_item_view).collect(),
    }
}

/// Kind of [`OfferView::infeasible`].
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum OfferProblem {
    /// Not enough reaction mass (`needed_kg`, `available_kg`).
    ReactionMass,
    /// The arrival is too early for the acceleration (`needed_m_per_s2`, `limit_m_per_s2`).
    ArrivalTooEarly,
    /// Not possible otherwise.
    Impossible,
}

/// Why an offer cannot be flown, as numbers (E-017).
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct OfferInfeasibility {
    /// What is wrong.
    pub problem: OfferProblem,
    /// Reaction mass needed in kg.
    pub needed_kg: Option<f64>,
    /// Reaction mass aboard in kg.
    pub available_kg: Option<f64>,
    /// Acceleration needed in m/s².
    pub needed_m_per_s2: Option<f64>,
    /// Highest acceleration the crew tolerates in m/s².
    pub limit_m_per_s2: Option<f64>,
}

/// One offer of the travel triangle.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct OfferView {
    /// Corner.
    pub kind: OfferKind,
    /// The voyage, if possible.
    pub voyage: Option<VoyageView>,
    /// Reaction mass burnt in kg.
    pub reaction_mass_kg: f64,
    /// Refill cost, credits.
    pub cost: f64,
    /// Strain per crew member (crew order), g-hours above comfort.
    pub strain: Vec<f64>,
    /// Whether it meets the deadline of the accepted job, if any.
    pub meets_deadline: Option<bool>,
    /// Why not, otherwise.
    pub infeasible: Option<OfferInfeasibility>,
}

fn offer_views(s: &GameState, destination: Place) -> Vec<OfferView> {
    s.offers(destination.into())
        .into_iter()
        .map(|o| match o.plan {
            Ok(p) => OfferView {
                kind: o.kind.into(),
                voyage: Some(voyage_view(&p.voyage)),
                reaction_mass_kg: p.reaction_mass.0,
                cost: p.cost,
                strain: p.strain,
                meets_deadline: p.meets_deadline,
                infeasible: None,
            },
            Err(e) => {
                let none = OfferInfeasibility {
                    problem: OfferProblem::Impossible,
                    needed_kg: None,
                    available_kg: None,
                    needed_m_per_s2: None,
                    limit_m_per_s2: None,
                };
                let infeasible = match e {
                    OfferInfeasible::ReactionMass { needed, available } => OfferInfeasibility {
                        problem: OfferProblem::ReactionMass,
                        needed_kg: Some(needed.0),
                        available_kg: Some(available.0),
                        ..none
                    },
                    OfferInfeasible::Voyage(VoyageError::ArrivalTooEarly { needed, limit }) => {
                        OfferInfeasibility {
                            problem: OfferProblem::ArrivalTooEarly,
                            needed_m_per_s2: Some(needed.0),
                            limit_m_per_s2: Some(limit.0),
                            ..none
                        }
                    }
                    OfferInfeasible::Voyage(_) => none,
                };
                OfferView {
                    kind: o.kind.into(),
                    voyage: None,
                    reaction_mass_kg: 0.0,
                    cost: 0.0,
                    strain: Vec::new(),
                    meets_deadline: None,
                    infeasible: Some(infeasible),
                }
            }
        })
        .collect()
}

/// State of a place in the region frame (geocentric, equatorial ICRF/J2000).
#[uniffi::export]
#[must_use]
pub fn place_state(place: Place, et: f64) -> BodyState {
    to_body_state(CorePlace::from(place).state(Et(et)))
}

/// Geocentric state of the Moon (Meeus ch. 47), equatorial ICRF/J2000.
#[uniffi::export]
#[must_use]
pub fn moon_state(et: f64) -> BodyState {
    to_body_state(moon::geocentric_state(Et(et)))
}

/// Ecliptic of J2000 from equatorial ICRF/J2000 (for maps: x-y is the ecliptic plane, close
/// to the lunar orbit).
#[uniffi::export]
#[must_use]
pub fn equatorial_to_ecliptic(state: BodyState) -> BodyState {
    let conv = |x, y, z| sim::ephemeris::equatorial_to_ecliptic(sim::Vec3::new(x, y, z));
    let r = conv(state.x_m, state.y_m, state.z_m);
    let v = conv(state.vx_m_per_s, state.vy_m_per_s, state.vz_m_per_s);
    BodyState {
        x_m: r.x,
        y_m: r.y,
        z_m: r.z,
        vx_m_per_s: v.x,
        vy_m_per_s: v.y,
        vz_m_per_s: v.z,
    }
}
