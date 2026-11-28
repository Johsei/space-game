//! Voyages between places of the start region Earth–Moon (AP-12a), and "where is the ship
//! at time t?".
//!
//! Model (v0, E-018), deliberately simple:
//! * **Gravity is neglected.** The ship flies a straight line from the origin's position
//!   at departure to the target's position at arrival, with a burn–coast–burn profile
//!   (`crate::planner`). AP-04 replaces this with an integrated trajectory.
//! * **Matching the orbital velocity is neglected.** The ship leaves the origin and reaches
//!   the target with zero velocity relative to the frame "Revier Erde", not relative to the
//!   places, which move at 1–8 km/s. Docking and undocking simply switch to and from the
//!   place's state; the velocity jumps there.
//! * The flip (turning the ship around before braking) takes the last [`FLIP_DURATION`] of
//!   the coast phase, or the whole coast phase if it is shorter. A brachistochrone has no
//!   coast phase and thus no flip phase; the turn is then instantaneous.
//!
//! All states are in the frame "Revier Erde" (`crate::region`).

use core::fmt;

use crate::places::{Place, place_state};
use crate::planner::{self, Infeasible, Profile};
use crate::region::EarthRegionState;
use crate::units::{Et, Meters, MetersPerSecond, MetersPerSecondSquared, Seconds};
use crate::vec3::{StateVector, Vec3};

/// Duration of the flip at the end of the coast phase.
pub const FLIP_DURATION: Seconds = Seconds(300.0);

/// Maximum number of fixed-point steps for the fastest voyage.
const FASTEST_MAX_ITERATIONS: usize = 60;

/// What the ship is doing.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Phase {
    /// At the origin, before departure.
    Docked,
    /// First burn, accelerating towards the target.
    Accelerating,
    /// Engine off, coasting.
    Coasting,
    /// Engine off, turning the ship around for the braking burn.
    Flip,
    /// Second burn, decelerating.
    Braking,
    /// At the target, after arrival.
    Arrived,
}

/// A planned voyage. Fully determined by origin, target, departure, arrival and profile.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Voyage {
    /// Origin.
    pub from: Place,
    /// Target.
    pub to: Place,
    /// Departure.
    pub depart: Et,
    /// Arrival.
    pub arrive: Et,
    /// Origin's position at departure (start of the straight line).
    pub start: Vec3,
    /// Target's position at arrival (end of the straight line).
    pub end: Vec3,
    /// Burn–coast–burn profile over `|end − start|` in `arrive − depart`.
    pub profile: Profile,
}

/// Why no voyage could be planned.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum VoyageError {
    /// Origin and target are the same place.
    SamePlace,
    /// The arrival is not after the departure.
    ArrivalNotAfterDeparture,
    /// The arrival needs more acceleration than allowed (with the numbers).
    Infeasible(Infeasible),
}

impl fmt::Display for VoyageError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::SamePlace => f.write_str("origin and target are the same place"),
            Self::ArrivalNotAfterDeparture => f.write_str("arrival is not after departure"),
            Self::Infeasible(e) => write!(f, "{e}"),
        }
    }
}

impl std::error::Error for VoyageError {}

/// Where the ship is and what it does.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ShipState {
    /// Current phase.
    pub phase: Phase,
    /// Position and velocity in the frame "Revier Erde".
    pub state: EarthRegionState,
    /// Start of the current phase (`None` while docked before departure).
    pub phase_start: Option<Et>,
    /// End of the current phase (`None` after arrival).
    pub phase_end: Option<Et>,
}

/// Plan a voyage with fixed departure and arrival, burning at `acceleration` (the
/// propellant-optimal choice for a given g limit, see `crate::planner`).
///
/// Simplifications: gravity and matching the orbital velocity are neglected (module docs).
///
/// # Errors
/// [`VoyageError`] for the same place, an arrival not after departure, or an arrival too
/// early for `acceleration`.
pub fn plan_voyage(
    from: Place,
    to: Place,
    depart: Et,
    arrive: Et,
    acceleration: MetersPerSecondSquared,
    exhaust_velocity: Option<MetersPerSecond>,
) -> Result<Voyage, VoyageError> {
    if from == to {
        return Err(VoyageError::SamePlace);
    }
    let duration = arrive - depart;
    if duration.0 <= 0.0 {
        return Err(VoyageError::ArrivalNotAfterDeparture);
    }
    let start = place_state(from, depart).0.r;
    let end = place_state(to, arrive).0.r;
    let distance = Meters((end - start).norm());
    let profile =
        planner::profile_for_acceleration(distance, duration, acceleration, exhaust_velocity)
            .map_err(VoyageError::Infeasible)?;
    Ok(Voyage {
        from,
        to,
        depart,
        arrive,
        start,
        end,
        profile,
    })
}

/// The fastest voyage at `acceleration` (brachistochrone: accelerate to the midpoint, flip,
/// brake). The target moves during the voyage, so the duration T solves
/// T = 2 √(|r_to(depart + T) − r_from(depart)| / a); found by fixed-point iteration from the
/// distance at departure (the target moves far slower than the ship, so it converges within
/// a few steps; at most 60).
///
/// Simplifications: gravity and matching the orbital velocity are neglected (module docs).
///
/// # Errors
/// [`VoyageError::SamePlace`] for the same place, [`VoyageError::Infeasible`] for a
/// non-positive acceleration.
pub fn plan_fastest_voyage(
    from: Place,
    to: Place,
    depart: Et,
    acceleration: MetersPerSecondSquared,
    exhaust_velocity: Option<MetersPerSecond>,
) -> Result<Voyage, VoyageError> {
    if from == to {
        return Err(VoyageError::SamePlace);
    }
    if acceleration.0 <= 0.0 {
        return Err(VoyageError::Infeasible(Infeasible::InvalidInput));
    }
    let start = place_state(from, depart).0.r;
    let duration_to = |arrive: Et| {
        let d = (place_state(to, arrive).0.r - start).norm();
        2.0 * (d / acceleration.0).sqrt()
    };
    let mut t = duration_to(depart);
    for _ in 0..FASTEST_MAX_ITERATIONS {
        let next = duration_to(depart + Seconds(t));
        if next == t {
            break;
        }
        t = next;
    }
    // Build the profile with the brachistochrone formula, not with
    // `profile_for_acceleration` at a = a_min: there the burn time (T − √(T² − 4d/a))/2 is
    // ill-conditioned (a rounding of 1e-12 under the root changes it by 1e-6 relative).
    let arrive = depart + Seconds(t);
    let end = place_state(to, arrive).0.r;
    let profile =
        planner::brachistochrone(Meters((end - start).norm()), acceleration, exhaust_velocity);
    Ok(Voyage {
        from,
        to,
        depart,
        arrive,
        start,
        end,
        profile,
    })
}

impl Voyage {
    /// Duration from departure to arrival.
    #[must_use]
    pub fn duration(&self) -> Seconds {
        self.arrive - self.depart
    }

    /// Phase boundaries: end of the first burn, start of the flip, start of the braking burn.
    #[must_use]
    pub fn milestones(&self) -> [Et; 3] {
        let burn = self.profile.burn_time;
        let flip = Seconds(FLIP_DURATION.0.min(self.profile.coast_time.0));
        let braking = self.arrive - burn;
        [self.depart + burn, braking - flip, braking]
    }

    /// Where the ship is at `et`, and what it does.
    #[must_use]
    pub fn ship_at(&self, et: Et) -> ShipState {
        let [burn_end, flip_start, braking_start] = self.milestones();
        if et < self.depart {
            return ShipState {
                phase: Phase::Docked,
                state: place_state(self.from, et),
                phase_start: None,
                phase_end: Some(self.depart),
            };
        }
        if et >= self.arrive {
            return ShipState {
                phase: Phase::Arrived,
                state: place_state(self.to, et),
                phase_start: Some(self.arrive),
                phase_end: None,
            };
        }
        let p = &self.profile;
        let a = p.acceleration.0;
        let d = p.distance.0;
        let tau = (et - self.depart).0;
        let (phase, start, end, s, v) = if et < burn_end {
            (
                Phase::Accelerating,
                self.depart,
                burn_end,
                0.5 * a * tau * tau,
                a * tau,
            )
        } else if et < braking_start {
            let tb = p.burn_time.0;
            let s = 0.5 * a * tb * tb + p.peak_speed.0 * (tau - tb);
            if et < flip_start {
                (Phase::Coasting, burn_end, flip_start, s, p.peak_speed.0)
            } else {
                (Phase::Flip, flip_start, braking_start, s, p.peak_speed.0)
            }
        } else {
            let left = (self.arrive - et).0;
            (
                Phase::Braking,
                braking_start,
                self.arrive,
                d - 0.5 * a * left * left,
                a * left,
            )
        };
        let dir = if d > 0.0 {
            (self.end - self.start) / d
        } else {
            Vec3::default()
        };
        ShipState {
            phase,
            state: EarthRegionState(StateVector {
                r: self.start + dir * s,
                v: dir * v,
            }),
            phase_start: Some(start),
            phase_end: Some(end),
        }
    }
}
