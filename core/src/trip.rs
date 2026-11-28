//! A trip between two bodies with a fixed arrival time: everything the planner screen shows.
//!
//! Composes ephemeris and 1D planner. Used by `simplan` and by the bindings (AP-06a), so the
//! CLI, the web app and later the native app show the same numbers from one implementation
//! (architecture rule 1: the edges compute nothing themselves).
//!
//! Model (AP-01/02, replaced by the integrator in AP-04): straight line from the origin's
//! position at departure to the target's position at arrival, no gravity, no orbital velocity
//! matching. The orbital speed difference is reported separately and is not in the profile.

use core::fmt;

use crate::constants;
use crate::ephemeris::{Body, Ephemeris, EphemerisError};
use crate::planner::{self, Infeasible, Profile};
use crate::units::{Et, Meters, MetersPerSecond, MetersPerSecondSquared, Seconds};

/// Accelerations of the travel-triangle table in g, in addition to continuous acceleration.
/// Only values above the minimum acceleration of the trip are listed.
pub const TRIANGLE_ACCELERATIONS_G: [f64; 4] = [0.5, 1.0, 2.0, 3.0];

/// What the player asks for.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TripRequest {
    /// Where the ship starts (position at departure).
    pub origin: Body,
    /// Where it goes (position at arrival).
    pub target: Body,
    /// Departure.
    pub depart: Et,
    /// Arrival.
    pub arrive: Et,
    /// g limit of the crew.
    pub max_acceleration: MetersPerSecondSquared,
    /// Exhaust velocity of the drive, `None` if unknown (no propellant figures then).
    pub exhaust_velocity: Option<MetersPerSecond>,
}

/// One row of the travel triangle: the same trip at another acceleration.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TriangleRow {
    /// Acceleration of this row.
    pub acceleration: MetersPerSecondSquared,
    /// `true` for the continuous-acceleration row (a = a_min, no coast phase).
    pub continuous: bool,
    /// The profile, or why it is not possible.
    pub profile: Result<Profile, Infeasible>,
}

/// The planned trip.
#[derive(Clone, Debug, PartialEq)]
pub struct TripPlan {
    /// The request this plan answers.
    pub request: TripRequest,
    /// `arrive - depart`.
    pub duration: Seconds,
    /// Origin at departure to target at arrival (the distance the profile covers).
    pub distance: Meters,
    /// Origin to target, both at departure.
    pub distance_now: Meters,
    /// Light travel time over `distance_now`.
    pub light_time_now: Seconds,
    /// |v_target(arrival) - v_origin(departure)|, not yet part of the profile.
    pub orbital_speed_difference: MetersPerSecond,
    /// Propellant-optimal profile within the g limit, or why the arrival is not possible.
    pub recommended: Result<Profile, Infeasible>,
    /// Duration of the fastest trip (brachistochrone) at the g limit.
    pub fastest_duration: Seconds,
    /// Travel triangle: continuous acceleration first, then [`TRIANGLE_ACCELERATIONS_G`]
    /// above the minimum acceleration.
    pub triangle: Vec<TriangleRow>,
}

/// Why no plan could be made at all. An arrival that is too early is not an error but a
/// plan whose `recommended` is `Err`.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum TripError {
    /// Origin and target are the same body.
    SameBody,
    /// The arrival is not after the departure.
    ArrivalNotAfterDeparture,
    /// The ephemeris has no state for one of the times.
    Ephemeris(EphemerisError),
}

impl fmt::Display for TripError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::SameBody => f.write_str("origin and target are the same body"),
            Self::ArrivalNotAfterDeparture => f.write_str("arrival is not after departure"),
            Self::Ephemeris(e) => write!(f, "{e}"),
        }
    }
}

impl std::error::Error for TripError {}

impl From<EphemerisError> for TripError {
    fn from(e: EphemerisError) -> Self {
        Self::Ephemeris(e)
    }
}

/// Plan a trip with a fixed arrival time.
///
/// # Errors
/// [`TripError`] if origin equals target, the arrival is not after the departure, or the
/// ephemeris has no state for one of the times.
pub fn plan_trip(eph: &impl Ephemeris, request: TripRequest) -> Result<TripPlan, TripError> {
    if request.origin == request.target {
        return Err(TripError::SameBody);
    }
    let duration = request.arrive - request.depart;
    if duration.0 <= 0.0 {
        return Err(TripError::ArrivalNotAfterDeparture);
    }

    let s_origin = eph.state(request.origin, request.depart)?;
    let s_target_arrival = eph.state(request.target, request.arrive)?;
    let s_target_now = eph.state(request.target, request.depart)?;

    let distance = s_origin.distance_to(&s_target_arrival);
    let distance_now = s_origin.distance_to(&s_target_now);
    let ve = request.exhaust_velocity;
    let max_a = request.max_acceleration;

    let a_min = planner::min_acceleration(distance, duration);
    let mut triangle = vec![TriangleRow {
        acceleration: a_min,
        continuous: true,
        profile: planner::profile_for_acceleration(distance, duration, a_min, ve),
    }];
    triangle.extend(
        TRIANGLE_ACCELERATIONS_G
            .iter()
            .map(|&g| MetersPerSecondSquared::from_g(g))
            .filter(|&a| a > a_min)
            .map(|a| TriangleRow {
                acceleration: a,
                continuous: false,
                profile: planner::profile_for_acceleration(distance, duration, a, ve),
            }),
    );

    Ok(TripPlan {
        request,
        duration,
        distance,
        distance_now,
        light_time_now: Seconds(distance_now.0 / constants::C),
        orbital_speed_difference: s_origin.relative_speed(&s_target_arrival),
        recommended: planner::plan_fixed_arrival(distance, duration, max_a, ve),
        fastest_duration: planner::brachistochrone(distance, max_a, None).duration,
        triangle,
    })
}
