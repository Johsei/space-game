//! Travel planner, 1D straight-line model.
//!
//! Simplifications (deliberate for AP-01, replaced by the integrator in AP-04):
//! * straight line from rest to rest, no gravity, no orbital velocity matching
//! * constant thrust acceleration during burns (mass loss ignored for the acceleration
//!   profile; it is accounted for in the mass ratio only)
//!
//! Profiles for a fixed arrival time T over distance d:
//!
//! ```text
//! Burn - coast - burn with acceleration a and burn time t_b per burn:
//!     d = a * t_b * (T - t_b)  ->  t_b = (T - sqrt(T^2 - 4 d / a)) / 2
//!     delta_v = 2 * a * t_b,  peak speed = a * t_b
//! Feasible only if a >= a_min = 4 d / T^2. At a = a_min the coast phase vanishes
//! (brachistochrone: t_b = T / 2, delta_v = a_min * T).
//! ```
//!
//! Key property: for fixed d and T, delta_v decreases monotonically with a. The
//! propellant-optimal profile within a g limit is therefore always "burn at the limit, coast
//! in between". The real trade-off is propellant versus g-load on the crew.

use core::fmt;

use crate::constants;
use crate::units::{Meters, MetersPerSecond, MetersPerSecondSquared, Seconds};

/// A burn-coast-burn (or pure brachistochrone) flight profile.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Profile {
    /// Straight-line distance.
    pub distance: Meters,
    /// Departure to arrival.
    pub duration: Seconds,
    /// Acceleration during the burns.
    pub acceleration: MetersPerSecondSquared,
    /// Duration of each burn (acceleration and deceleration burn are equal).
    pub burn_time: Seconds,
    /// Zero-g coast between the burns.
    pub coast_time: Seconds,
    /// Total delta-v.
    pub delta_v: MetersPerSecond,
    /// Peak speed at the end of the first burn.
    pub peak_speed: MetersPerSecond,
    /// m_start / m_end (Tsiolkovsky), 1 if the exhaust velocity is unknown.
    pub mass_ratio: f64,
    /// Propellant mass / start mass, 0 if the exhaust velocity is unknown.
    pub propellant_fraction: f64,
    /// Acceleration in g times total burn time in hours (crew load proxy).
    pub g_hours: f64,
}

/// All zero, mass ratio 1 (no propellant used).
impl Default for Profile {
    fn default() -> Self {
        Self {
            distance: Meters::ZERO,
            duration: Seconds::ZERO,
            acceleration: MetersPerSecondSquared::ZERO,
            burn_time: Seconds::ZERO,
            coast_time: Seconds::ZERO,
            delta_v: MetersPerSecond::ZERO,
            peak_speed: MetersPerSecond::ZERO,
            mass_ratio: 1.0,
            propellant_fraction: 0.0,
            g_hours: 0.0,
        }
    }
}

/// Why a requested trip is not possible. Physically impossible requests are a normal result,
/// not a panic.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Infeasible {
    /// Distance, duration and acceleration must be positive.
    InvalidInput,
    /// The arrival time needs more acceleration than allowed.
    ArrivalTooEarly {
        /// a_min = 4 d / T².
        needed: MetersPerSecondSquared,
        /// The allowed acceleration.
        limit: MetersPerSecondSquared,
    },
}

impl fmt::Display for Infeasible {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::InvalidInput => {
                f.write_str("distance, duration and acceleration must be positive")
            }
            Self::ArrivalTooEarly { needed, limit } => write!(
                f,
                "arrival too early: needs at least {:.3} g, limit is {:.3} g",
                needed.as_g(),
                limit.as_g()
            ),
        }
    }
}

impl std::error::Error for Infeasible {}

/// Relative tolerance for treating a == a_min as the brachistochrone limit.
const BRACHISTOCHRONE_TOLERANCE: f64 = 1e-12;

fn fill_propellant(p: &mut Profile, exhaust_velocity: Option<MetersPerSecond>) {
    if let Some(ve) = exhaust_velocity.filter(|ve| ve.0 > 0.0) {
        p.mass_ratio = mass_ratio(p.delta_v, ve);
        p.propellant_fraction = 1.0 - 1.0 / p.mass_ratio;
    }
    p.g_hours = (p.acceleration.0 / constants::G0) * (2.0 * p.burn_time.0) / 3600.0;
}

/// Tsiolkovsky: mass ratio m_start / m_end for a delta-v.
#[must_use]
pub fn mass_ratio(delta_v: MetersPerSecond, exhaust_velocity: MetersPerSecond) -> f64 {
    libm::exp(delta_v.0 / exhaust_velocity.0)
}

/// Tsiolkovsky: delta-v for a mass ratio.
#[must_use]
pub fn delta_v_from_mass_ratio(ratio: f64, exhaust_velocity: MetersPerSecond) -> MetersPerSecond {
    MetersPerSecond(exhaust_velocity.0 * libm::log(ratio))
}

/// Minimum acceleration for arriving after `duration`: a_min = 4 d / T².
#[must_use]
pub fn min_acceleration(distance: Meters, duration: Seconds) -> MetersPerSecondSquared {
    MetersPerSecondSquared(4.0 * distance.0 / (duration.0 * duration.0))
}

/// Fastest trip at constant acceleration (accelerate to the midpoint, flip, decelerate).
#[must_use]
pub fn brachistochrone(
    distance: Meters,
    acceleration: MetersPerSecondSquared,
    exhaust_velocity: Option<MetersPerSecond>,
) -> Profile {
    let burn = (distance.0 / acceleration.0).sqrt(); // t/2 = sqrt(d/a)
    let peak = acceleration.0 * burn;
    let mut p = Profile {
        distance,
        acceleration,
        burn_time: Seconds(burn),
        duration: Seconds(2.0 * burn),
        coast_time: Seconds::ZERO,
        peak_speed: MetersPerSecond(peak),
        delta_v: MetersPerSecond(2.0 * peak),
        ..Profile::default()
    };
    fill_propellant(&mut p, exhaust_velocity);
    p
}

/// Profile for a fixed arrival using exactly `acceleration` during the burns.
///
/// # Errors
/// [`Infeasible`] for non-positive input or if `acceleration` is below a_min.
pub fn profile_for_acceleration(
    distance: Meters,
    duration: Seconds,
    acceleration: MetersPerSecondSquared,
    exhaust_velocity: Option<MetersPerSecond>,
) -> Result<Profile, Infeasible> {
    let a_min = min_acceleration(distance, duration);
    if distance.0 <= 0.0 || duration.0 <= 0.0 || acceleration.0 <= 0.0 {
        return Err(Infeasible::InvalidInput);
    }
    if acceleration.0 < a_min.0 * (1.0 - BRACHISTOCHRONE_TOLERANCE) {
        return Err(Infeasible::ArrivalTooEarly {
            needed: a_min,
            limit: acceleration,
        });
    }
    let (d, t, a) = (distance.0, duration.0, acceleration.0);
    let disc = t * t - 4.0 * d / a;
    // disc can be slightly negative from rounding at the brachistochrone limit.
    let burn = 0.5 * (t - (if disc > 0.0 { disc } else { 0.0 }).sqrt());
    let peak = a * burn;
    let mut p = Profile {
        distance,
        duration,
        acceleration,
        burn_time: Seconds(burn),
        coast_time: Seconds(t - 2.0 * burn),
        peak_speed: MetersPerSecond(peak),
        delta_v: MetersPerSecond(2.0 * peak),
        ..Profile::default()
    };
    fill_propellant(&mut p, exhaust_velocity);
    Ok(p)
}

/// Arrive after exactly `duration`, never exceeding `max_acceleration`. Returns the
/// propellant-optimal profile (burn at `max_acceleration`, coast in between).
///
/// # Errors
/// [`Infeasible`] for non-positive input or if the arrival needs more than `max_acceleration`.
pub fn plan_fixed_arrival(
    distance: Meters,
    duration: Seconds,
    max_acceleration: MetersPerSecondSquared,
    exhaust_velocity: Option<MetersPerSecond>,
) -> Result<Profile, Infeasible> {
    // delta_v(a) is monotonically decreasing in a, so the limit is the optimum.
    profile_for_acceleration(distance, duration, max_acceleration, exhaust_velocity)
}

/// Maximum straight-line distance reachable in `duration` with `acceleration` and a delta-v
/// budget. Basis for the reachability map (isochrones).
#[must_use]
pub fn reachable_distance(
    duration: Seconds,
    acceleration: MetersPerSecondSquared,
    delta_v_budget: MetersPerSecond,
) -> Meters {
    let (t, a, dv) = (duration.0, acceleration.0, delta_v_budget.0);
    if t <= 0.0 || a <= 0.0 || dv <= 0.0 {
        return Meters::ZERO;
    }
    if dv >= a * t {
        return Meters(a * t * t / 4.0);
    }
    let t_b = dv / (2.0 * a);
    Meters(a * t_b * (t - t_b))
}

/// Travel-triangle table: the same trip at several accelerations.
#[must_use]
pub fn compare_accelerations(
    distance: Meters,
    duration: Seconds,
    accelerations: &[MetersPerSecondSquared],
    exhaust_velocity: Option<MetersPerSecond>,
) -> Vec<Result<Profile, Infeasible>> {
    accelerations
        .iter()
        .map(|&a| profile_for_acceleration(distance, duration, a, exhaust_velocity))
        .collect()
}
