//! Ship and crew of the first voyage (AP-12b). All numbers are provisional starting values
//! (Konzept §13: start value of v_e and mass ratios, g health model), named as constants.
//!
//! Crew model v0 (E-018): every person has a comfort and a maximum acceleration. Above the
//! comfort limit a visible strain builds up, measured in g-hours above comfort; at or below
//! it the strain recovers at [`STRAIN_RECOVERY_PER_HOUR`]. No injuries in v0. The maximum
//! is never exceeded: offers above it are not made.

use crate::constants::G0;
use crate::units::{Kilograms, MetersPerSecond, MetersPerSecondSquared};

/// Role on board.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Role {
    /// Flies the ship.
    Pilot,
    /// Keeps the drive running.
    Engineer,
    /// Ship's doctor.
    Medic,
}

/// One person of the crew.
#[derive(Clone, Debug, PartialEq)]
pub struct CrewMember {
    /// Name (provisional).
    pub name: String,
    /// Role.
    pub role: Role,
    /// Acceleration this person tolerates without strain.
    pub comfort: MetersPerSecondSquared,
    /// Acceleration this person must never be exposed to.
    pub max: MetersPerSecondSquared,
    /// Accumulated strain in g-hours above comfort.
    pub strain: f64,
}

/// Recovery of strain per hour at or below the comfort limit (g-hours per hour).
pub const STRAIN_RECOVERY_PER_HOUR: f64 = 0.25;
/// Strain from which a person counts as strained.
pub const STRAIN_STRAINED: f64 = 0.5;
/// Strain from which a person counts as exhausted.
pub const STRAIN_EXHAUSTED: f64 = 2.0;

/// Strain level for display (the app words it).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum StrainLevel {
    /// Below [`STRAIN_STRAINED`].
    Fine,
    /// Below [`STRAIN_EXHAUSTED`].
    Strained,
    /// From [`STRAIN_EXHAUSTED`].
    Exhausted,
}

impl CrewMember {
    /// Level of the current strain.
    #[must_use]
    pub fn level(&self) -> StrainLevel {
        strain_level(self.strain)
    }

    /// Strain after `hours` at `acceleration`.
    #[must_use]
    pub fn strain_after(
        &self,
        strain: f64,
        acceleration: MetersPerSecondSquared,
        hours: f64,
    ) -> f64 {
        let over = (acceleration.0 - self.comfort.0) / G0;
        if over > 0.0 {
            strain + over * hours
        } else {
            (strain - STRAIN_RECOVERY_PER_HOUR * hours).max(0.0)
        }
    }

    /// Load (without recovery) of `burn_hours` at `acceleration`, g-hours above comfort.
    #[must_use]
    pub fn load(&self, acceleration: MetersPerSecondSquared, burn_hours: f64) -> f64 {
        ((acceleration.0 - self.comfort.0) / G0).max(0.0) * burn_hours
    }
}

/// Level for a strain value.
#[must_use]
pub fn strain_level(strain: f64) -> StrainLevel {
    if strain >= STRAIN_EXHAUSTED {
        StrainLevel::Exhausted
    } else if strain >= STRAIN_STRAINED {
        StrainLevel::Strained
    } else {
        StrainLevel::Fine
    }
}

/// Lowest comfort acceleration of the crew: the gentle profile.
#[must_use]
pub fn comfort_limit(crew: &[CrewMember]) -> MetersPerSecondSquared {
    crew.iter()
        .map(|c| c.comfort)
        .fold(MetersPerSecondSquared(f64::INFINITY), |a, b| {
            if b < a { b } else { a }
        })
}

/// Lowest maximum acceleration of the crew: nobody is ever exposed to more.
#[must_use]
pub fn max_limit(crew: &[CrewMember]) -> MetersPerSecondSquared {
    crew.iter()
        .map(|c| c.max)
        .fold(MetersPerSecondSquared(f64::INFINITY), |a, b| {
            if b < a { b } else { a }
        })
}

/// The ship.
#[derive(Clone, Debug, PartialEq)]
pub struct Ship {
    /// Name, given by the player.
    pub name: String,
    /// Mass without cargo and reaction mass.
    pub dry_mass: Kilograms,
    /// Cargo and passengers aboard.
    pub cargo: Kilograms,
    /// Reaction mass aboard.
    pub reaction_mass: Kilograms,
    /// Tank capacity for reaction mass.
    pub reaction_mass_capacity: Kilograms,
    /// Exhaust velocity of the drive.
    pub exhaust_velocity: MetersPerSecond,
}

impl Ship {
    /// Current total mass.
    #[must_use]
    pub fn mass(&self) -> Kilograms {
        Kilograms(self.dry_mass.0 + self.cargo.0 + self.reaction_mass.0)
    }
}

/// Dry mass of the starting ship (provisional).
pub const DRY_MASS: Kilograms = Kilograms::from_tonnes(600.0);
/// Reaction mass capacity of the starting ship (provisional).
pub const REACTION_MASS_CAPACITY: Kilograms = Kilograms::from_tonnes(120.0);
/// Exhaust velocity, Konzept §4.2 starting value.
pub const EXHAUST_VELOCITY: MetersPerSecond = MetersPerSecond::from_km_per_s(2_000.0);
/// Price of reaction mass, credits per tonne (provisional).
pub const REACTION_MASS_PRICE_PER_TONNE: f64 = 100.0;
/// Credits at the start (provisional).
pub const START_CREDITS: f64 = 5_000.0;

/// The starting ship with a full tank and no cargo.
#[must_use]
pub fn starting_ship(name: &str) -> Ship {
    Ship {
        name: name.to_owned(),
        dry_mass: DRY_MASS,
        cargo: Kilograms::ZERO,
        reaction_mass: REACTION_MASS_CAPACITY,
        reaction_mass_capacity: REACTION_MASS_CAPACITY,
        exhaust_velocity: EXHAUST_VELOCITY,
    }
}

/// The starting crew (names and limits provisional). The medic grew up in a lunar habitat
/// and tolerates the least (Konzept §4.5), so she sets the gentle profile at 0.15 g.
#[must_use]
pub fn starting_crew() -> Vec<CrewMember> {
    let person = |name: &str, role, comfort: f64, max: f64| CrewMember {
        name: name.to_owned(),
        role,
        comfort: MetersPerSecondSquared::from_g(comfort),
        max: MetersPerSecondSquared::from_g(max),
        strain: 0.0,
    };
    vec![
        person("Ilka Brandt", Role::Pilot, 0.5, 1.5),
        person("Tomás Reyes", Role::Engineer, 0.3, 1.0),
        person("Yuna Sato", Role::Medic, 0.15, 0.6),
    ]
}
