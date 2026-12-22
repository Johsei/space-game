//! A trip between two bodies with a fixed arrival time: everything the planner screen shows.
//!
//! Composes ephemeris and 1D planner. Used by `simplan` and by the bindings (AP-06a), so the
//! CLI, the web app and later the native app show the same numbers from one implementation
//! (architecture rule 1: the edges compute nothing themselves).
//!
//! Two models:
//! * [`plan_trip`] (AP-01/02): straight line from the origin's position at departure to the
//!   target's position at arrival, no gravity, no orbital velocity matching. The orbital speed
//!   difference is reported separately and is not in the profile. Fast enough for tables.
//! * [`fly_trip`] (AP-04): the same trip integrated in the gravity of Sun and planets, from a
//!   holding point at the origin to one at the target, orbital velocities matched.

use core::fmt;

use crate::constants;
use crate::ephemeris::{Body, Ephemeris, EphemerisError};
use crate::flight::{Path, SolarField, planet_gm, transfer};
use crate::planner::{self, Infeasible, Profile};
use crate::units::{Et, Meters, MetersPerSecond, MetersPerSecondSquared, Seconds};
use crate::vec3::{StateVector, Vec3};
use crate::voyage::FLIP_DURATION;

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

/// Altitude of the holding points above the surface, where gravity allows it.
pub const HOLDING_ALTITUDE: Meters = Meters(500e3);

/// Equatorial radius of a planet, m (IAU).
const fn radius(body: Body) -> f64 {
    match body {
        Body::Sun => 695_700e3,
        Body::Mercury => 2_440.5e3,
        Body::Venus => 6_051.8e3,
        Body::EarthMoonBarycenter => 6_378.137e3,
        Body::Mars => 3_396.19e3,
        Body::Jupiter => 71_492e3,
        Body::Saturn => 60_268e3,
        Body::Uranus => 25_559e3,
        Body::Neptune => 24_764e3,
    }
}

/// A trip flown under gravity.
#[derive(Clone, Debug, PartialEq)]
pub struct Flight {
    /// Path in the heliocentric frame, equatorial ICRF/J2000.
    pub path: Path,
    /// Holding point at the target: planned state at arrival (at rest relative to the target).
    pub hold: StateVector,
    /// End of the first burn.
    pub burn_end: Et,
    /// Start of the braking burn.
    pub braking_start: Et,
    /// Total delta-v, orbital velocities and gravity included.
    pub delta_v: MetersPerSecond,
}

/// Fly a trip at exactly its `max_acceleration`: from a holding point at the origin (at rest
/// relative to it) to one at the target. Both lie on the line between the two bodies,
/// [`HOLDING_ALTITUDE`] above the surface or, if gravity there is more than half the thrust,
/// as far out as it takes. `Ok(None)` if the arrival is too early.
///
/// Simplification: Earth and Moon are one mass at their barycentre.
///
/// # Errors
/// As [`plan_trip`].
pub fn fly_trip(eph: &impl Ephemeris, request: TripRequest) -> Result<Option<Flight>, TripError> {
    if request.origin == request.target {
        return Err(TripError::SameBody);
    }
    if request.arrive <= request.depart {
        return Err(TripError::ArrivalNotAfterDeparture);
    }
    let a = request.max_acceleration;
    if a.0 <= 0.0 {
        return Ok(None);
    }
    let origin = eph.state(request.origin, request.depart)?;
    let target = eph.state(request.target, request.arrive)?;
    let line = target.r - origin.r;
    let line = line / line.norm();
    let hold = |body: Body, s: StateVector, towards: Vec3| StateVector {
        r: s.r
            + towards
                * (radius(body) + HOLDING_ALTITUDE.0).max((2.0 * planet_gm(body) / a.0).sqrt()),
        v: s.v,
    };
    let from = hold(request.origin, origin, line);
    let to = hold(request.target, target, -line);
    let field = SolarField::new(request.depart, request.arrive)?;
    let t = transfer(
        &field,
        &from,
        request.depart,
        &to,
        request.arrive,
        a,
        FLIP_DURATION,
    );
    Ok(t.map(|t| Flight {
        path: Path::new(t.steps),
        hold: to,
        burn_end: request.depart + t.burns.first_time,
        braking_start: request.arrive - t.burns.second_time,
        delta_v: a * (t.burns.first_time + t.burns.second_time),
    }))
}
