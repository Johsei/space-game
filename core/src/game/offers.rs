//! The three offers of the travel triangle (AP-12b, Konzept §4.4): fast, economical, gentle.
//!
//! * **Fast:** as early as possible at the highest acceleration the whole crew tolerates.
//!   Most reaction mass, most strain.
//! * **Economical:** arrive [`DEADLINE_MARGIN`] before the deadline (without a contract: after
//!   twice the gentle duration), short burns at the highest tolerated acceleration and a long
//!   coast. Least reaction mass, little strain, slowest.
//! * **Gentle:** as early as possible at the lowest comfort acceleration of the crew. No
//!   strain, medium time and reaction mass.
//!
//! An offer that cannot be flown comes back as [`OfferInfeasible`] with the numbers (E-017).

use crate::game::crew::{
    CrewMember, REACTION_MASS_PRICE_PER_TONNE, Ship, comfort_limit, max_limit,
};
use crate::region::{Place, Voyage, VoyageError, VoyageSpec, plan_voyage};
use crate::units::{Et, Kilograms, MetersPerSecondSquared, Seconds};

/// Which corner of the travel triangle.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum OfferKind {
    /// Fast ("schnell").
    Fast,
    /// Economical ("sparsam").
    Economical,
    /// Gentle ("schonend").
    Gentle,
}

impl OfferKind {
    /// All kinds in display order.
    pub const ALL: [Self; 3] = [Self::Fast, Self::Economical, Self::Gentle];
}

/// Arrival of the economical offer before the deadline.
pub const DEADLINE_MARGIN: Seconds = Seconds(3_600.0);

/// A flyable offer.
#[derive(Clone, Debug, PartialEq)]
pub struct OfferPlan {
    /// The voyage.
    pub voyage: Voyage,
    /// Reaction mass burnt (Tsiolkovsky with the current total mass).
    pub reaction_mass: Kilograms,
    /// Cost of refilling it at the destination, credits.
    pub cost: f64,
    /// Strain each crew member takes on during the burns (same order as the crew), g-hours
    /// above comfort, without recovery.
    pub strain: Vec<f64>,
    /// Whether it arrives by the deadline, `None` without a contract.
    pub meets_deadline: Option<bool>,
}

/// Why an offer cannot be flown.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum OfferInfeasible {
    /// The reaction mass aboard does not suffice.
    ReactionMass {
        /// Reaction mass the voyage needs.
        needed: Kilograms,
        /// Reaction mass aboard.
        available: Kilograms,
    },
    /// The voyage cannot be planned (for the economical offer: the deadline is too close for
    /// the highest tolerated acceleration).
    Voyage(VoyageError),
}

/// One offer.
#[derive(Clone, Debug, PartialEq)]
pub struct Offer {
    /// Which corner.
    pub kind: OfferKind,
    /// The plan, or why not.
    pub plan: Result<OfferPlan, OfferInfeasible>,
}

/// The three offers for a voyage from `origin` to `destination` departing at `depart`.
#[must_use]
pub fn offers(
    ship: &Ship,
    crew: &[CrewMember],
    origin: Place,
    destination: Place,
    depart: Et,
    deadline: Option<Et>,
) -> Vec<Offer> {
    let gentle_a = comfort_limit(crew);
    let max_a = max_limit(crew);
    let plan = |spec| {
        plan_voyage(
            origin,
            destination,
            depart,
            spec,
            Some(ship.exhaust_velocity),
        )
    };
    let gentle = plan(VoyageSpec::Fastest {
        acceleration: gentle_a,
    });
    let economical_arrival = match (deadline, &gentle) {
        (Some(d), _) => Ok(d - DEADLINE_MARGIN),
        (None, Ok(g)) => Ok(depart + g.profile.duration * 2.0),
        (None, Err(e)) => Err(*e),
    };
    let voyages = [
        (
            OfferKind::Fast,
            plan(VoyageSpec::Fastest {
                acceleration: max_a,
            }),
        ),
        (
            OfferKind::Economical,
            economical_arrival.and_then(|arrive| {
                plan(VoyageSpec::ArriveAt {
                    arrive,
                    acceleration: max_a,
                })
            }),
        ),
        (OfferKind::Gentle, gentle),
    ];
    voyages
        .into_iter()
        .map(|(kind, voyage)| Offer {
            kind,
            plan: voyage
                .map_err(OfferInfeasible::Voyage)
                .and_then(|v| evaluate(ship, crew, v, deadline)),
        })
        .collect()
}

/// Reaction mass, cost and strain of a voyage.
fn evaluate(
    ship: &Ship,
    crew: &[CrewMember],
    voyage: Voyage,
    deadline: Option<Et>,
) -> Result<OfferPlan, OfferInfeasible> {
    let p = &voyage.profile;
    // m_end = m_start / mass_ratio, burnt = m_start (1 - 1/mass_ratio).
    let needed = Kilograms(ship.mass().0 * p.propellant_fraction);
    if needed.0 > ship.reaction_mass.0 {
        return Err(OfferInfeasible::ReactionMass {
            needed,
            available: ship.reaction_mass,
        });
    }
    let burn_hours = 2.0 * p.burn_time.0 / 3_600.0;
    Ok(OfferPlan {
        reaction_mass: needed,
        cost: needed.as_tonnes() * REACTION_MASS_PRICE_PER_TONNE,
        strain: crew
            .iter()
            .map(|c| c.load(MetersPerSecondSquared(p.acceleration.0), burn_hours))
            .collect(),
        meets_deadline: deadline.map(|d| voyage.arrive() <= d),
        voyage,
    })
}
