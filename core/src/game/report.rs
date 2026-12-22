//! The morning report as data (AP-05, Konzept 6.3): what happened since the player last
//! looked. The app words it.

use crate::game::events::DecidedBy;
use crate::game::{GameState, Happening, LogItem, Milestone};
use crate::units::Et;

/// Summary of a stretch of the log book.
#[derive(Clone, Debug, PartialEq)]
pub struct Report {
    /// From here (exclusive).
    pub since: Et,
    /// Lines worth reading, oldest first: everything but the start and those milestones that
    /// a later one has overtaken.
    pub items: Vec<LogItem>,
    /// Sum of all credits received and spent.
    pub credits: f64,
    /// Voyages that ended.
    pub arrivals: u32,
    /// Decisions the standing orders took.
    pub by_orders: u32,
    /// Decisions that fell to the default because nobody answered.
    pub by_default: u32,
}

/// The report since `since`.
#[must_use]
pub fn report(state: &GameState, since: Et) -> Report {
    let first = state.history.partition_point(|i| i.at <= since);
    let lines = &state.history[first..];
    let is_milestone = |i: &LogItem| matches!(i.happening, Happening::Milestone(_));
    let last_milestone = lines.iter().rposition(is_milestone);
    let arrived_later = |n: usize| {
        lines[n..]
            .iter()
            .any(|i| matches!(i.happening, Happening::Arrived { .. }))
    };
    let mut r = Report {
        since,
        items: Vec::new(),
        credits: 0.0,
        arrivals: 0,
        by_orders: 0,
        by_default: 0,
    };
    for (n, item) in lines.iter().enumerate() {
        match &item.happening {
            Happening::Started { .. } => continue,
            Happening::Milestone(m)
                if arrived_later(n) || (Some(n) != last_milestone && *m != Milestone::Ignition) =>
            {
                continue;
            }
            Happening::EventResolved { resolution, .. } => {
                r.credits += resolution.credits;
                match resolution.by {
                    DecidedBy::Orders => r.by_orders += 1,
                    DecidedBy::Default => r.by_default += 1,
                    DecidedBy::Player => {}
                }
            }
            Happening::EventOutcome { credits, .. } => r.credits += credits,
            Happening::Arrived {
                pay, refuel_cost, ..
            } => {
                r.credits += pay - refuel_cost;
                r.arrivals += 1;
            }
            _ => {}
        }
        r.items.push(item.clone());
    }
    r
}
