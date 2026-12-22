//! Standing orders (AP-05): what the ship's computer decides on its own, and how far it may
//! go. A small set of rules the player can read in one glance (Konzept 6.3).

use crate::game::content::{Category, EventDef};
use crate::game::crew::{CrewMember, STRAIN_EXHAUSTED};
use crate::units::Kilograms;

/// What to do with an event of a category.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Reaction {
    /// Ask the player. Without an answer the safe default applies.
    Ask,
    /// Take the safe default at once.
    Safe,
    /// Take the bold option if it stays within the limits, else ask.
    Bold,
}

/// The standing orders.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct StandingOrders {
    /// Reaction per category, indexed by [`Category::index`].
    pub reactions: [Reaction; 5],
    /// The computer keeps at least this much reaction mass aboard.
    pub reserve: Kilograms,
    /// The computer risks at most this much per decision, credits.
    pub budget: f64,
}

impl Default for StandingOrders {
    /// Ask about everything, keep 20 t, risk at most 1,000 Cr (provisional).
    fn default() -> Self {
        Self {
            reactions: [Reaction::Ask; 5],
            reserve: Kilograms::from_tonnes(20.0),
            budget: 1_000.0,
        }
    }
}

impl StandingOrders {
    /// The option the orders take for `event` at once, `None`: ask the player. The bold
    /// option must keep the reserve, cost no more than the budget in the worst case and
    /// leave nobody exhausted.
    #[must_use]
    pub fn decide(
        &self,
        event: &EventDef,
        reaction_mass: Kilograms,
        crew: &[CrewMember],
    ) -> Option<usize> {
        match self.reactions[Category::index(event.category)] {
            Reaction::Ask => None,
            Reaction::Safe => Some(event.default),
            Reaction::Bold => {
                let total = event.options[event.bold].total();
                let within = reaction_mass.0 - total.reaction_mass.0 >= self.reserve.0
                    && total.credits.0 >= -self.budget
                    && crew
                        .iter()
                        .all(|c| c.strain + total.strain_of(c.role) < STRAIN_EXHAUSTED);
                within.then_some(event.bold)
            }
        }
    }
}
