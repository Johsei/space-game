//! The three offers of the travel triangle (AP-12b, Konzept §4.4): fast, economical, gentle.
//!
//! * **Fast:** as early as possible at the highest acceleration the whole crew tolerates.
//!   Most reaction mass, most strain.
//! * **Economical:** arrive at least [`DEADLINE_MARGIN`] before the deadline (without a contract: after
//!   twice the gentle duration), short burns at the highest tolerated acceleration and a long
//!   coast. Least reaction mass, little strain, slowest.
//! * **Gentle:** as early as possible at the lowest comfort acceleration of the crew. No
//!   strain, medium time and reaction mass.
//!
//! An offer that cannot be flown comes back as [`OfferInfeasible`] with the numbers (E-017).

use crate::game::crew::{
    CrewMember, REACTION_MASS_PRICE_PER_TONNE, Ship, comfort_limit, max_limit,
};
use crate::region::Place;
use crate::units::{Et, Kilograms, MetersPerSecondSquared, Seconds};
use crate::voyage::{Voyage, VoyageError, VoyageSpec, plan_voyage};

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

/// Everything the offers of one voyage depend on.
#[derive(Clone, Copy, Debug)]
pub struct OfferRequest<'a> {
    /// The ship as it lies in the dock.
    pub ship: &'a Ship,
    /// Its crew.
    pub crew: &'a [CrewMember],
    /// Where it is.
    pub origin: Place,
    /// Where it goes.
    pub destination: Place,
    /// Departure.
    pub depart: Et,
    /// Deadline of the job, if any.
    pub deadline: Option<Et>,
}

impl OfferRequest<'_> {
    fn plan(&self, spec: VoyageSpec) -> Result<Voyage, VoyageError> {
        plan_voyage(
            self.origin,
            self.destination,
            self.depart,
            spec,
            Some(self.ship.exhaust_velocity),
        )
    }

    fn fastest(&self, acceleration: MetersPerSecondSquared) -> Result<Voyage, VoyageError> {
        self.plan(VoyageSpec::Fastest { acceleration })
    }

    fn economical(&self, gentle: &Result<Voyage, VoyageError>) -> Result<Voyage, VoyageError> {
        let latest = match (self.deadline, gentle) {
            (Some(d), _) => d - DEADLINE_MARGIN,
            (None, Ok(g)) => self.depart + g.profile.duration * 2.0,
            (None, Err(e)) => return Err(*e),
        };
        let v = self.plan(VoyageSpec::ArriveBy {
            latest,
            acceleration: max_limit(self.crew),
        })?;
        Ok(match gentle {
            // On short hops the gentle voyage can be the cheapest of all.
            Ok(g) if g.arrive <= latest && g.profile.delta_v < v.profile.delta_v => g.clone(),
            _ => v,
        })
    }

    fn finish(&self, kind: OfferKind, voyage: Result<Voyage, VoyageError>) -> Offer {
        Offer {
            kind,
            plan: voyage
                .map_err(OfferInfeasible::Voyage)
                .and_then(|v| evaluate(self.ship, self.crew, v, self.deadline)),
        }
    }

    /// One offer, the same as in [`OfferRequest::all`].
    #[must_use]
    pub fn one(&self, kind: OfferKind) -> Offer {
        let voyage = match kind {
            OfferKind::Fast => self.fastest(max_limit(self.crew)),
            OfferKind::Economical => self.economical(&self.fastest(comfort_limit(self.crew))),
            OfferKind::Gentle => self.fastest(comfort_limit(self.crew)),
        };
        self.finish(kind, voyage)
    }

    /// The three offers in display order.
    #[must_use]
    pub fn all(&self) -> Vec<Offer> {
        let gentle = self.fastest(comfort_limit(self.crew));
        let economical = self.economical(&gentle);
        vec![
            self.finish(OfferKind::Fast, self.fastest(max_limit(self.crew))),
            self.finish(OfferKind::Economical, economical),
            self.finish(OfferKind::Gentle, gentle),
        ]
    }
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
        meets_deadline: deadline.map(|d| voyage.arrive <= d),
        voyage,
    })
}
