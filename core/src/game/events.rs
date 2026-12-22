//! Events underway (AP-05, AP-09): a seeded queue per voyage, drawn from the catalogue.
//!
//! Design rules 1–3 (Konzept §3): every event has a decision window of hours, a safe default
//! that is applied without the player, and at least two real options. The linter in
//! [`crate::game::content`] checks the files, [`plan_events`] the time table.
//!
//! Simplification v1: no option changes the trajectory, and the other ships in the texts are
//! not the ones of [`crate::traffic`]. Effects are credits, reaction mass and crew strain.

use crate::constants::C;
use crate::game::content::{Catalogue, Effect, EventDef, Needs, Sender};
use crate::game::contracts::ContractKind;
use crate::rng::Rng;
use crate::units::{Et, Seconds};
use crate::voyage::Voyage;

/// Who decided.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum DecidedBy {
    /// The player.
    Player,
    /// Nobody answered in time: the safe default.
    Default,
    /// The standing orders.
    Orders,
}

/// How an event was decided.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Resolution {
    /// Chosen option (index into the options).
    pub option: usize,
    /// When.
    pub at: Et,
    /// Who.
    pub by: DecidedBy,
    /// Credits paid at once (0 or negative) or received.
    pub credits: f64,
}

/// What came of it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Outcome {
    /// Index into the option's outcomes.
    pub index: usize,
    /// When it is known.
    pub at: Et,
    /// Credits gained or lost by it.
    pub credits: f64,
    /// Whether that time has come. The player never sees a pending outcome.
    pub known: bool,
}

/// An event of a voyage.
#[derive(Clone, Debug, PartialEq)]
pub struct GameEvent {
    /// Unique within a game.
    pub id: u32,
    /// Index into the catalogue.
    pub def: usize,
    /// When the message was sent (before `raised` by the light time).
    pub sent: Et,
    /// When it is raised.
    pub raised: Et,
    /// End of the decision window: the default applies then.
    pub deadline: Et,
    /// Whether `raised` has passed.
    pub open: bool,
    /// Set once decided or defaulted.
    pub resolution: Option<Resolution>,
    /// Drawn with the decision.
    pub outcome: Option<Outcome>,
}

/// Voyages shorter than this have no event.
pub const MIN_VOYAGE: Seconds = Seconds(3.0 * 3_600.0);
/// One more event per this much voyage time (dramaturgy budget, Konzept 6.6).
pub const HOURS_PER_EVENT: f64 = 7.0;
/// At most this many per voyage.
pub const MAX_EVENTS: u32 = 4;

/// Tags of the event streams in [`Rng`].
const TAG_TIMES: u64 = 2;
const TAG_DECK: u64 = 3;
const TAG_OUTCOME: u64 = 4;

/// Number of events of a voyage: none below [`MIN_VOYAGE`], then one per 7 h begun.
#[must_use]
pub fn event_count(duration: Seconds) -> u32 {
    if duration < MIN_VOYAGE {
        return 0;
    }
    let more = (duration.as_hours() / HOURS_PER_EVENT).floor();
    (1..MAX_EVENTS)
        .find(|&n| f64::from(n) > more)
        .unwrap_or(MAX_EVENTS)
}

/// A shuffled deck of events: every event comes once before one repeats. Events that do not
/// fit stay for a later voyage.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Deck {
    cards: Vec<usize>,
    /// Number of decks shuffled so far.
    shuffled: u32,
}

impl Deck {
    /// Draw the next event that fits and is not in `used`.
    fn draw(
        &mut self,
        seed: u64,
        catalogue: &Catalogue,
        fits: impl Fn(&EventDef) -> bool,
        used: &[usize],
    ) -> Option<usize> {
        for _ in 0..2 {
            if let Some(i) = self
                .cards
                .iter()
                .position(|&d| fits(&catalogue.events[d]) && !used.contains(&d))
            {
                return Some(self.cards.remove(i));
            }
            // Shuffle a new deck under what is left (Fisher-Yates).
            let mut rng = Rng::new(seed, &[TAG_DECK, u64::from(self.shuffled)]);
            self.shuffled += 1;
            let mut new: Vec<usize> = (0..catalogue.events.len())
                .filter(|i| !self.cards.contains(i))
                .collect();
            for i in (1..new.len()).rev() {
                new.swap(i, rng.below(i as u32 + 1) as usize);
            }
            self.cards.append(&mut new);
        }
        None
    }
}

/// The events of voyage number `voyage_index`. The time from 10 % to 85 % of the voyage is
/// split evenly; each event is raised early in its part and its window ends with the part at
/// the latest, so there is never more than one open decision and the windows stay above an
/// hour (3 h voyage: part 2.25 h, raised at most 30 % into it → at least 1.57 h).
#[must_use]
pub fn plan_events(
    seed: u64,
    voyage_index: u32,
    voyage: &Voyage,
    aboard: Option<ContractKind>,
    catalogue: &Catalogue,
    deck: &mut Deck,
    first_id: u32,
) -> Vec<GameEvent> {
    let duration = voyage.arrive - voyage.depart;
    let count = event_count(duration);
    let mut rng = Rng::new(seed, &[TAG_TIMES, u64::from(voyage_index)]);
    let part = duration * (0.75 / f64::from(count.max(1)));
    let mut used = Vec::new();
    let mut events = Vec::new();
    for i in 0..count {
        let begin = voyage.depart + duration * 0.1 + part * f64::from(i);
        let raised = begin + part * rng.range(0.05, 0.3);
        let fits = |e: &EventDef| match e.needs {
            Needs::Any => true,
            Needs::Passengers => aboard == Some(ContractKind::Passengers),
            Needs::Cargo => aboard == Some(ContractKind::Cargo),
        };
        let Some(def) = deck.draw(seed, catalogue, fits, &used) else {
            break;
        };
        used.push(def);
        let e = &catalogue.events[def];
        events.push(GameEvent {
            id: first_id + events.len() as u32,
            def,
            sent: raised - light_time(e.from, voyage, raised),
            raised,
            deadline: Et((raised + e.window).0.min((begin + part).0)),
            open: false,
            resolution: None,
            outcome: None,
        });
    }
    events
}

/// Light time from the sender to the ship at `et`. Both hardly move in that second.
fn light_time(from: Sender, voyage: &Voyage, et: Et) -> Seconds {
    let place = match from {
        Sender::Ship => return Seconds(0.0),
        Sender::Origin => voyage.origin,
        Sender::Destination => voyage.destination,
        Sender::Place(p) => p,
    };
    Seconds((voyage.fix(et).state.r - place.state(et).r).norm() / C)
}

/// Draw the outcome of `option`: which one, and the credits in its range (rounded to 10).
#[must_use]
pub fn draw_outcome(seed: u64, event: u32, option: usize, def: &EventDef) -> (usize, f64) {
    let outcomes = &def.options[option].outcomes;
    let mut rng = Rng::new(seed, &[TAG_OUTCOME, u64::from(event), option as u64]);
    let mut ticket = rng.below(outcomes.iter().map(|o| o.weight).sum());
    let index = outcomes
        .iter()
        .position(|o| {
            let hit = ticket < o.weight;
            ticket = ticket.saturating_sub(o.weight);
            hit
        })
        .unwrap_or(0);
    let Effect { credits, .. } = outcomes[index].effect;
    let value = rng.range(credits.0, credits.1);
    (index, (value / 10.0).round() * 10.0)
}
