//! Events underway (AP-12d): one per voyage of at least [`MIN_VOYAGE`], seeded.
//!
//! Design rules 1–3 (Konzept §3): every event has a decision window of hours, a safe default
//! that is applied without the player, and at least two real options. The content is
//! provisional (AP-09 brings event files with a schema).
//!
//! Simplification v0: no option changes the trajectory. Effects are credits, reaction mass
//! and crew strain, applied when the option is chosen or the window closes.

use crate::game::crew::Role;
use crate::region::Voyage;
use crate::rng::Rng;
use crate::units::{Et, Kilograms, Seconds};

/// Kind of event.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum EventKind {
    /// Coolant pressure drops in the drive: repair now underway, or at the shipyard on arrival.
    CoolantLeak,
    /// A drifting cargo container near the course: salvage it, or ignore it.
    DriftingContainer,
}

/// Effects of one option.
#[derive(Clone, Debug, PartialEq)]
pub struct EventOption {
    /// Change of credits (negative: costs). For salvage the value is only known afterwards,
    /// see [`EventOption::salvage`].
    pub credits: f64,
    /// Reaction mass burnt.
    pub reaction_mass: Kilograms,
    /// Strain added per role, g-hours above comfort equivalent.
    pub strain: Vec<(Role, f64)>,
    /// Salvage value range the player sees before deciding, credits.
    pub salvage: Option<(f64, f64)>,
}

/// How an event ended.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Resolution {
    /// Chosen option (index into `options`).
    pub option: usize,
    /// When.
    pub at: Et,
    /// `true` if the window closed and the default was applied.
    pub by_default: bool,
    /// Credits actually gained or lost (salvage revealed).
    pub credits: f64,
}

/// An event of one voyage.
#[derive(Clone, Debug, PartialEq)]
pub struct GameEvent {
    /// Unique within a game.
    pub id: u32,
    /// Kind.
    pub kind: EventKind,
    /// When it is raised.
    pub raised: Et,
    /// End of the decision window: the default applies then.
    pub deadline: Et,
    /// Options; [`GameEvent::default_option`] is the safe one.
    pub options: Vec<EventOption>,
    /// Index of the safe default.
    pub default_option: usize,
    /// Salvage value, hidden until resolved (only for [`EventKind::DriftingContainer`]).
    pub salvage_value: f64,
    /// Set once decided or defaulted.
    pub resolution: Option<Resolution>,
}

/// Voyages shorter than this have no event.
pub const MIN_VOYAGE: Seconds = Seconds(3.0 * 3_600.0);
/// Longest decision window.
pub const MAX_WINDOW: Seconds = Seconds(4.0 * 3_600.0);
/// Repair at the shipyard after a coolant leak, credits.
pub const SHIPYARD_REPAIR_COST: f64 = 1_200.0;
/// Reaction mass for salvaging the container.
pub const SALVAGE_REACTION_MASS: Kilograms = Kilograms::from_tonnes(3.0);
/// Salvage value range, credits.
pub const SALVAGE_VALUE: (f64, f64) = (500.0, 3_000.0);

/// Tag of the event stream in [`Rng`].
const TAG_EVENT: u64 = 2;

/// The event of voyage number `voyage_index`, if the voyage is long enough. Raised between
/// 20 % and 60 % of the voyage, so the window (up to [`MAX_WINDOW`], at most until arrival)
/// is at least 0.4 × 3 h = 1.2 h.
#[must_use]
pub fn plan_event(seed: u64, voyage_index: u32, voyage: &Voyage, id: u32) -> Option<GameEvent> {
    let duration = voyage.profile.duration;
    if duration.0 < MIN_VOYAGE.0 {
        return None;
    }
    let mut rng = Rng::new(seed, &[TAG_EVENT, u64::from(voyage_index)]);
    let raised = voyage.depart + duration * rng.range(0.2, 0.6);
    let deadline = Et((raised + MAX_WINDOW).0.min(voyage.arrive().0));
    let kind = if rng.below(2) == 0 {
        EventKind::CoolantLeak
    } else {
        EventKind::DriftingContainer
    };
    let salvage_value = (rng.range(SALVAGE_VALUE.0, SALVAGE_VALUE.1) / 50.0).round() * 50.0;
    let (options, default_option) = match kind {
        // 0: repair underway (engineer works in zero g for hours), 1: shipyard (default).
        EventKind::CoolantLeak => (
            vec![
                EventOption {
                    credits: 0.0,
                    reaction_mass: Kilograms::ZERO,
                    strain: vec![(Role::Engineer, 1.5), (Role::Pilot, 0.3)],
                    salvage: None,
                },
                EventOption {
                    credits: -SHIPYARD_REPAIR_COST,
                    reaction_mass: Kilograms::ZERO,
                    strain: vec![],
                    salvage: None,
                },
            ],
            1,
        ),
        // 0: salvage (reaction mass, pilot strain, unknown value), 1: ignore (default).
        EventKind::DriftingContainer => (
            vec![
                EventOption {
                    credits: 0.0,
                    reaction_mass: SALVAGE_REACTION_MASS,
                    strain: vec![(Role::Pilot, 0.8)],
                    salvage: Some(SALVAGE_VALUE),
                },
                EventOption {
                    credits: 0.0,
                    reaction_mass: Kilograms::ZERO,
                    strain: vec![],
                    salvage: None,
                },
            ],
            1,
        ),
    };
    Some(GameEvent {
        id,
        kind,
        raised,
        deadline,
        options,
        default_option,
        salvage_value,
        resolution: None,
    })
}
