//! Voyages between the places of the Earth region under real gravity (AP-04).
//!
//! In low orbits gravity is stronger than a gentle drive (8.7 m/s² at Highwatch against
//! 1.5 m/s² at 0.15 g), so a ship cannot fly straight away. Every voyage has these phases:
//!
//! 1. **Holding:** the ship has cast off and rides along the orbit of the origin until the
//!    ignition window. Leaving at the right moment is what points the departure at the
//!    destination and keeps Earth and Moon out of the way.
//! 2. **Burn:** climb along the velocity until gravity is weaker than [`CLIMB_RATIO`] of the
//!    thrust (skipped where it already is), then the first burn of the transfer.
//! 3. **Coast** with the turnaround ("Wende") in its last [`FLIP_DURATION`].
//! 4. **Braking:** second burn of the transfer, then down to the orbit of the destination
//!    against the velocity (computed backwards in time from the docking).
//!
//! All burns have the same constant acceleration. The ship leaves with the velocity of the
//! origin and arrives with the velocity of the destination, both are part of the delta-v.
//!
//! Ignition and arrival lie on full [`SLOT`]s of UTC. The planner tries the ignition slots of
//! the next hours, filters with a gravity-free estimate and solves the remaining candidates
//! with [`crate::flight::transfer`]. A path that comes closer to a body than
//! [`EARTH_CLEARANCE`] or [`MOON_CLEARANCE`] is rejected.

use core::fmt;

use crate::constants::{self, GM_EARTH, GM_MOON, R_EARTH, R_MOON};
use crate::ephemeris::EphemerisError;
use crate::flight::{Burns, Path, RegionField, Step, free_space_burns, integrate, transfer};
use crate::planner::{self, Profile};
use crate::region::{Centre, Place};
use crate::time::{et_to_unix, unix_to_et};
use crate::units::{Et, Meters, MetersPerSecond, MetersPerSecondSquared, Seconds, UnixTime};
use crate::vec3::{StateVector, Vec3};

/// Coast reserved for the ship's turnaround between the burns ("Wende").
pub const FLIP_DURATION: Seconds = Seconds(600.0);
/// Grid of ignition and arrival times (UTC).
pub const SLOT: Seconds = Seconds(600.0);
/// Ignition slots tried after the departure: 2.5 h, more than one orbit of every low place.
const IGNITION_SLOTS: u32 = 16;
/// Arrival slots tried before the latest arrival: 2 h, one orbit of Highwatch or Selene.
const ARRIVAL_SLOTS: u32 = 12;
/// The climb ends where gravity falls below this share of the thrust.
pub const CLIMB_RATIO: f64 = 0.5;
/// Lowest altitude above the Earth on a voyage.
pub const EARTH_CLEARANCE: Meters = Meters(200e3);
/// Lowest altitude above the Moon on a voyage.
pub const MOON_CLEARANCE: Meters = Meters(40e3);

/// Where a voyage begins or ends: something that moves on an orbit of its own.
pub trait End: Copy {
    /// Its state in the region frame at a moment.
    fn state(&self, et: Et) -> StateVector;
    /// What it circles.
    fn around(&self) -> Centre;
}

impl End for Place {
    fn state(&self, et: Et) -> StateVector {
        Place::state(*self, et)
    }

    fn around(&self) -> Centre {
        // Fulcrum circles neither; the pull of the Earth is what a climb from there would meet.
        if *self == Self::Selene {
            Centre::Moon
        } else {
            Centre::Earth
        }
    }
}

/// How the voyage is flown.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum VoyageSpec {
    /// Arrival in the earliest slot that works at this acceleration.
    Fastest {
        /// Acceleration during the burns.
        acceleration: MetersPerSecondSquared,
    },
    /// Arrive at the latest at this time with as little delta-v as the planner finds, burning
    /// at `acceleration` and coasting in between. The arrival can be earlier so that the
    /// destination is in a good place on its orbit.
    ArriveBy {
        /// Latest arrival.
        latest: Et,
        /// Acceleration during the burns.
        acceleration: MetersPerSecondSquared,
    },
}

/// Why a voyage cannot be planned.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum VoyageError {
    /// Origin and destination are the same place.
    SamePlace,
    /// The acceleration is not positive.
    InvalidAcceleration,
    /// The arrival is not after the departure.
    ArrivalNotAfterDeparture,
    /// The arrival is too early for the acceleration.
    ArrivalTooEarly {
        /// Acceleration the arrival would need, estimated without gravity in steps of 10 %.
        needed: MetersPerSecondSquared,
        /// The acceleration given.
        limit: MetersPerSecondSquared,
    },
    /// No safe path found (for example a thrust too weak to climb).
    NoPath,
    /// The ephemeris has no state for the time.
    Ephemeris(EphemerisError),
}

impl fmt::Display for VoyageError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::SamePlace => f.write_str("origin and destination are the same place"),
            Self::InvalidAcceleration => f.write_str("acceleration must be positive"),
            Self::ArrivalNotAfterDeparture => f.write_str("arrival is not after departure"),
            Self::ArrivalTooEarly { needed, limit } => write!(
                f,
                "arrival too early: needs about {:.3} g, limit is {:.3} g",
                needed.as_g(),
                limit.as_g()
            ),
            Self::NoPath => f.write_str("no safe path found"),
            Self::Ephemeris(e) => write!(f, "{e}"),
        }
    }
}

impl std::error::Error for VoyageError {}

/// Phase of the ship.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Phase {
    /// Docked at the origin, before departure.
    Docked,
    /// Cast off, riding along the origin's orbit until ignition.
    Holding,
    /// First burn, accelerating towards the destination.
    Burn,
    /// Zero-g coast.
    Coast,
    /// Turnaround: the last [`FLIP_DURATION`] of the coast.
    Flip,
    /// Second burn, decelerating.
    Braking,
    /// Docked at the destination.
    Arrived,
}

/// Where the ship is at a moment.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ShipFix {
    /// State in the region frame.
    pub state: StateVector,
    /// Phase of the voyage.
    pub phase: Phase,
    /// Distance flown along the path since ignition.
    pub flown: Meters,
    /// Current acceleration (0 when coasting or docked, negative when braking).
    pub acceleration: MetersPerSecondSquared,
    /// Thrust acceleration as a vector in the region frame (zero without thrust).
    pub thrust: Vec3,
    /// Direction of the nose, unit vector in the region frame: along the thrust, turning
    /// during [`Phase::Flip`], along the orbit when docked or holding.
    pub nose: Vec3,
}

impl ShipFix {
    /// Docked at a place.
    #[must_use]
    pub fn docked(place: impl End, et: Et, phase: Phase, flown: Meters) -> Self {
        let state = place.state(et);
        Self {
            state,
            phase,
            flown,
            acceleration: MetersPerSecondSquared::ZERO,
            thrust: Vec3::ZERO,
            nose: unit(state.v),
        }
    }
}

/// A planned voyage from one place to another.
#[derive(Clone, Debug, PartialEq)]
pub struct Voyage<E = Place> {
    /// Origin.
    pub origin: E,
    /// Destination.
    pub destination: E,
    /// Departure (casting off).
    pub depart: Et,
    /// Ignition of the first burn.
    pub ignition: Et,
    /// End of the first burn.
    pub burn_end: Et,
    /// Start of the braking burn.
    pub braking_start: Et,
    /// Arrival.
    pub arrive: Et,
    /// Path in the region frame from ignition to arrival.
    pub path: Path,
    /// Summary: `distance` is the length of the path, `duration` runs from departure to
    /// arrival (holding included), `burn_time` is the mean of the two burns, `delta_v` covers
    /// everything (climb, orbital velocities, gravity losses), `peak_speed` is geocentric.
    pub profile: Profile,
}

impl<E: End> Voyage<E> {
    /// Start of the turnaround ([`Phase::Flip`]).
    #[must_use]
    pub fn flip_start(&self) -> Et {
        self.braking_start - FLIP_DURATION
    }

    /// Where the ship is at `et`. Before departure it rides with the origin, after arrival
    /// with the destination.
    #[must_use]
    pub fn fix(&self, et: Et) -> ShipFix {
        if et < self.ignition {
            let phase = if et < self.depart {
                Phase::Docked
            } else {
                Phase::Holding
            };
            return ShipFix::docked(self.origin, et, phase, Meters::ZERO);
        }
        if et >= self.arrive {
            return ShipFix::docked(self.destination, et, Phase::Arrived, self.profile.distance);
        }
        let a = self.profile.acceleration;
        let (phase, acceleration) = if et < self.burn_end {
            (Phase::Burn, a)
        } else if et < self.flip_start() {
            (Phase::Coast, MetersPerSecondSquared::ZERO)
        } else if et < self.braking_start {
            (Phase::Flip, MetersPerSecondSquared::ZERO)
        } else {
            (Phase::Braking, -a)
        };
        let thrust = self.path.thrust(et);
        // Attitude at the end of the first burn and at the start of the braking burn.
        let before = || unit(self.path.thrust(self.burn_end - Seconds(1.0)));
        let after = || unit(self.path.thrust(self.braking_start + Seconds(1.0)));
        let nose = match phase {
            Phase::Coast => before(),
            Phase::Flip => turn(before(), after(), (et - self.flip_start()) / FLIP_DURATION),
            _ => unit(thrust),
        };
        ShipFix {
            state: self.path.at(et),
            phase,
            flown: self.path.length_until(et),
            acceleration,
            thrust,
            nose,
        }
    }
}

fn unit(v: Vec3) -> Vec3 {
    let n = v.norm();
    if n > 0.0 { v / n } else { v }
}

/// Direction after the fraction `x` of the turn from unit vector `a` to `b` on the shortest
/// way, at constant rate. Exactly opposite directions turn about an arbitrary normal.
fn turn(a: Vec3, b: Vec3, x: f64) -> Vec3 {
    let side = b - a * a.dot(b);
    let side = if side.norm() > 1e-9 {
        side
    } else {
        let e = if a.x.abs() < 0.5 {
            Vec3::new(1.0, 0.0, 0.0)
        } else {
            Vec3::new(0.0, 1.0, 0.0)
        };
        e - a * a.dot(e)
    };
    let side = unit(side);
    let angle = libm::atan2(side.dot(b), a.dot(b)) * x.clamp(0.0, 1.0);
    a * libm::cos(angle) + side * libm::sin(angle)
}

/// Duration of the fastest voyage over `distance` at `acceleration` without gravity, from
/// rest to rest with a coast of [`FLIP_DURATION`]: d = a·t_b·(t_b + t_f) gives
/// T = 2 t_b + t_f = sqrt(t_f² + 4 d / a). Scale for deadlines and search ranges.
#[must_use]
pub fn fastest_duration(distance: Meters, acceleration: MetersPerSecondSquared) -> Seconds {
    let tf = FLIP_DURATION.0;
    Seconds((tf * tf + 4.0 * distance.0 / acceleration.0).sqrt())
}

/// First slot at or after `et`.
fn slot_from(et: Et) -> Et {
    unix_to_et(UnixTime((et_to_unix(et).0 / SLOT.0).ceil() * SLOT.0))
}

/// Last slot at or before `et`.
fn slot_until(et: Et) -> Et {
    unix_to_et(UnixTime((et_to_unix(et).0 / SLOT.0).floor() * SLOT.0))
}

/// The end of a climb (or, backwards in time, the start of a descent).
#[derive(Clone, Debug)]
struct Leg {
    /// Ignition or arrival.
    dock: Et,
    /// Where it meets the transfer.
    at: Et,
    state: StateVector,
    /// Steps, forwards in time.
    steps: Vec<Step>,
}

/// Longest climb: far more than any crew acceleration needs.
const MAX_CLIMB: Seconds = Seconds(12.0 * 3_600.0);

/// Climb from `place` starting at `dock` (`forwards`), or descend to it arriving at `dock`.
/// `None` if the thrust is too weak.
fn climb(
    field: &RegionField,
    place: impl End,
    dock: Et,
    acceleration: MetersPerSecondSquared,
    forwards: bool,
) -> Option<Leg> {
    let a = acceleration.0;
    let lunar = place.around() == Centre::Moon;
    let body = |t: Et| {
        if lunar {
            field.moon(t)
        } else {
            StateVector::default()
        }
    };
    let gm = if lunar { GM_MOON } else { GM_EARTH };
    let weak = |t: Et, s: &StateVector| {
        let r = (s.r - body(t).r).norm();
        gm / (r * r) < CLIMB_RATIO * a
    };
    let state = place.state(dock);
    if weak(dock, &state) {
        return Some(Leg {
            dock,
            at: dock,
            state,
            steps: Vec::new(),
        });
    }
    // Speed up on the way out, slow down on the way in.
    let sign = if forwards { a } else { -a };
    let thrust = |t: Et, s: &StateVector| {
        let v = s.v - body(t).v;
        v * (sign / v.norm())
    };
    let end = dock + if forwards { MAX_CLIMB } else { -MAX_CLIMB };
    let mut steps = Vec::new();
    let (at, state) = integrate(field, thrust, state, dock, end, |step| {
        steps.push(*step);
        !weak(step.t1, &step.s1)
    });
    if !weak(at, &state) {
        return None;
    }
    if !forwards {
        steps.reverse();
        for s in &mut steps {
            *s = Step {
                t0: s.t1,
                t1: s.t0,
                s0: s.s1,
                s1: s.s0,
                a0: s.a1,
                a1: s.a0,
                thrust0: s.thrust1,
                thrust1: s.thrust0,
            };
        }
    }
    Some(Leg {
        dock,
        at,
        state,
        steps,
    })
}

/// Whether a position keeps clear of Earth and Moon, with `margin` of the clearances.
fn clear(field: &RegionField, t: Et, r: Vec3, margin: f64) -> bool {
    r.norm() > R_EARTH + EARTH_CLEARANCE.0 * margin
        && (r - field.moon(t).r).norm() > R_MOON + MOON_CLEARANCE.0 * margin
}

/// Delta-v of the gravity-free transfer between two legs, `None` if the time does not suffice
/// or the path cuts through a body.
fn estimate(field: &RegionField, out: &Leg, inn: &Leg, a: MetersPerSecondSquared) -> Option<f64> {
    let time = inn.at - out.at;
    if time.0 <= FLIP_DURATION.0 {
        return None;
    }
    let b: Burns = free_space_burns(&out.state, &inn.state, time, a)?;
    let burning = b.first_time.0 + b.second_time.0;
    if burning + FLIP_DURATION.0 > time.0 {
        return None;
    }
    let s = &out.state;
    for i in 1..24 {
        let t = time.0 * f64::from(i) / 24.0;
        let t1 = t.min(b.first_time.0);
        let t2 = (t - (time.0 - b.second_time.0)).max(0.0);
        let r = s.r + s.v * t + b.first * (t1 * (t - 0.5 * t1)) + b.second * (0.5 * t2 * t2);
        if !clear(field, out.at + Seconds(t), r, 0.0) {
            return None;
        }
    }
    Some(a.0 * (burning + (out.at - out.dock).0 + (inn.dock - inn.at).0))
}

struct Search<'a, E> {
    field: &'a RegionField,
    origin: E,
    destination: E,
    depart: Et,
    acceleration: MetersPerSecondSquared,
    exhaust_velocity: Option<MetersPerSecond>,
    climbs: Vec<Leg>,
}

impl<E: End> Search<'_, E> {
    /// Candidates arriving at `arrive`: descents and the climbs with their estimated delta-v.
    fn candidates(&self, arrive: Et) -> Vec<(f64, &Leg, Leg)> {
        let Some(inn) = climb(
            self.field,
            self.destination,
            arrive,
            self.acceleration,
            false,
        ) else {
            return Vec::new();
        };
        self.climbs
            .iter()
            .filter_map(|out| {
                estimate(self.field, out, &inn, self.acceleration).map(|dv| (dv, out, inn.clone()))
            })
            .collect()
    }

    /// Solve one candidate under gravity.
    fn solve(&self, out: &Leg, inn: &Leg) -> Option<Voyage<E>> {
        let a = self.acceleration;
        let t = transfer(
            self.field,
            &out.state,
            out.at,
            &inn.state,
            inn.at,
            a,
            FLIP_DURATION,
        )?;
        let mut steps = out.steps.clone();
        steps.extend(t.steps);
        steps.extend_from_slice(&inn.steps);
        if !steps
            .iter()
            .all(|s| clear(self.field, s.t1, s.s1.r, 1.0) || s.t1 >= inn.dock)
        {
            return None;
        }
        let path = Path::new(steps);
        let burn_end = out.at + t.burns.first_time;
        let braking_start = inn.at - t.burns.second_time;
        let burning = (burn_end - out.dock).0 + (inn.dock - braking_start).0;
        let delta_v = MetersPerSecond(a.0 * burning);
        let mass_ratio = self
            .exhaust_velocity
            .map_or(1.0, |ve| planner::mass_ratio(delta_v, ve));
        Some(Voyage {
            origin: self.origin,
            destination: self.destination,
            depart: self.depart,
            ignition: out.dock,
            burn_end,
            braking_start,
            arrive: inn.dock,
            profile: Profile {
                distance: path.length_until(inn.dock),
                duration: inn.dock - self.depart,
                acceleration: a,
                burn_time: Seconds(0.5 * burning),
                coast_time: braking_start - burn_end,
                delta_v,
                peak_speed: path.peak_speed(),
                mass_ratio,
                propellant_fraction: 1.0 - 1.0 / mass_ratio,
                g_hours: a.as_g() * burning / 3_600.0,
            },
            path,
        })
    }

    /// The first of the `tries` candidates with the lowest estimate that works.
    fn first(&self, arrive: Et, tries: usize) -> Option<Voyage<E>> {
        let mut c = self.candidates(arrive);
        c.sort_by(|a, b| a.0.total_cmp(&b.0));
        c.iter()
            .take(tries)
            .find_map(|(_, out, inn)| self.solve(out, inn))
    }

    fn fastest(&self, scale: Seconds) -> Option<Voyage<E>> {
        let mut arrive = slot_from(slot_from(self.depart) + scale * 0.4);
        let limit = slot_from(self.depart) + search_span(scale);
        while arrive < limit {
            if let Some(v) = self.first(arrive, 3) {
                return Some(v);
            }
            arrive = arrive + SLOT;
        }
        None
    }

    /// Lowest delta-v over [`ARRIVAL_SLOTS`] slots before `latest` and as many spread over
    /// the time before (on short hops a long coast is not the cheapest).
    fn cheapest_by(&self, latest: Et) -> Option<Voyage<E>> {
        let last = slot_until(latest);
        let n = f64::from(ARRIVAL_SLOTS);
        let early = last - SLOT * n;
        let spread = ((early - self.depart).0.max(0.0) / n / SLOT.0)
            .ceil()
            .max(1.0);
        let arrivals = (0..ARRIVAL_SLOTS)
            .map(|j| last - SLOT * f64::from(j))
            .chain((0..ARRIVAL_SLOTS).map(|j| early - SLOT * (spread * f64::from(j))));
        let mut best: Option<Voyage<E>> = None;
        for v in arrivals
            .filter(|&t| t > self.depart)
            .filter_map(|t| self.first(t, 2))
        {
            if best
                .as_ref()
                .is_none_or(|b| v.profile.delta_v < b.profile.delta_v)
            {
                best = Some(v);
            }
        }
        best
    }
}

/// How far ahead a fastest voyage is searched.
fn search_span(scale: Seconds) -> Seconds {
    scale * 2.5 + Seconds(8.0 * 3_600.0)
}

/// Plan a voyage between two places, casting off at `depart`.
///
/// # Errors
/// [`VoyageError`] for the same place, a non-positive acceleration, a latest arrival that is
/// not after the departure or too early for the acceleration, or if no safe path is found.
pub fn plan_voyage(
    origin: Place,
    destination: Place,
    depart: Et,
    spec: VoyageSpec,
    exhaust_velocity: Option<MetersPerSecond>,
) -> Result<Voyage, VoyageError> {
    if origin == destination {
        return Err(VoyageError::SamePlace);
    }
    let (VoyageSpec::Fastest { acceleration } | VoyageSpec::ArriveBy { acceleration, .. }) = spec;
    if acceleration.0.partial_cmp(&0.0) != Some(core::cmp::Ordering::Greater) {
        return Err(VoyageError::InvalidAcceleration);
    }
    // Everything below depends on the first slot only, so a plan does not change while the
    // player reads it (until the slot passes).
    let start = slot_from(depart);
    let distance = origin.state(start).distance_to(&destination.state(start));
    let scale = fastest_duration(distance, acceleration);
    let end = match spec {
        VoyageSpec::Fastest { .. } => start + search_span(scale),
        VoyageSpec::ArriveBy { latest, .. } if latest <= depart => {
            return Err(VoyageError::ArrivalNotAfterDeparture);
        }
        VoyageSpec::ArriveBy { latest, .. } => latest,
    };
    // Climbs and descents may reach a little beyond the voyage itself.
    let margin = Seconds(constants::SECONDS_PER_DAY);
    let field = RegionField::new(start - margin, end + margin).map_err(VoyageError::Ephemeris)?;
    let search = |acceleration, slots: u32| Search {
        field: &field,
        origin,
        destination,
        depart,
        acceleration,
        exhaust_velocity,
        climbs: (0..slots)
            .filter_map(|i| {
                let ignition = start + SLOT * f64::from(i);
                climb(&field, origin, ignition, acceleration, true)
            })
            .collect(),
    };
    let s = search(acceleration, IGNITION_SLOTS);
    match spec {
        VoyageSpec::Fastest { .. } => s.fastest(scale).ok_or(VoyageError::NoPath),
        VoyageSpec::ArriveBy { latest, .. } => s.cheapest_by(latest).ok_or_else(|| {
            let mut needed = acceleration;
            for _ in 0..60 {
                needed = needed * 1.1;
                if !search(needed, 3).candidates(slot_until(latest)).is_empty() {
                    return VoyageError::ArrivalTooEarly {
                        needed,
                        limit: acceleration,
                    };
                }
            }
            VoyageError::ArrivalTooEarly {
                needed: MetersPerSecondSquared(f64::INFINITY),
                limit: acceleration,
            }
        }),
    }
}

/// What [`plan_course`] is asked for.
#[derive(Clone, Copy, Debug)]
pub(crate) struct Wish {
    /// Casting off.
    pub depart: Et,
    /// The first moment to ignite …
    pub ready: Et,
    /// … and how many more to try, this far apart.
    pub tries: (u32, Seconds),
    /// Acceleration during the burns.
    pub acceleration: MetersPerSecondSquared,
    /// With a long coast: arrive by then with as little delta-v as possible. Else: as early as possible.
    pub latest: Option<Et>,
}

/// Like [`plan_voyage`], but between any two ends and with ignition at any moment. Arrivals lie on
/// full [`SLOT`]s.
pub(crate) fn plan_course<E: End>(
    (origin, destination): (E, E),
    wish: Wish,
    exhaust_velocity: MetersPerSecond,
) -> Option<Voyage<E>> {
    let (from, to) = (origin.state(wish.ready), destination.state(wish.ready));
    let scale = fastest_duration(from.distance_to(&to), wish.acceleration);
    let end = wish.latest.unwrap_or(wish.ready + search_span(scale));
    let margin = Seconds(constants::SECONDS_PER_DAY);
    let field = RegionField::new(wish.depart - margin, end + margin).ok()?;
    let ignitions = (0..wish.tries.0).map(|i| wish.ready + wish.tries.1 * f64::from(i));
    let search = Search {
        field: &field,
        origin,
        destination,
        depart: wish.depart,
        acceleration: wish.acceleration,
        exhaust_velocity: Some(exhaust_velocity),
        climbs: ignitions
            .filter_map(|t| climb(&field, origin, t, wish.acceleration, true))
            .collect(),
    };
    match wish.latest {
        Some(latest) => search.cheapest_by(latest),
        None => search.fastest(scale),
    }
}

/// The one voyage between two ends that ignites and arrives at these moments, `None` if there is
/// no safe one. Unlike [`plan_voyage`] this searches for nothing: the moments may be any, and the same
/// numbers always give the same path.
#[must_use]
pub fn fixed_voyage<E: End>(
    (origin, destination): (E, E),
    (depart, ignition, arrive): (Et, Et, Et),
    acceleration: MetersPerSecondSquared,
    exhaust_velocity: MetersPerSecond,
) -> Option<Voyage<E>> {
    if acceleration.0.partial_cmp(&0.0) != Some(core::cmp::Ordering::Greater) || arrive <= ignition
    {
        return None;
    }
    let margin = Seconds(constants::SECONDS_PER_DAY);
    let field = RegionField::new(ignition - margin, arrive + margin).ok()?;
    let out = climb(&field, origin, ignition, acceleration, true)?;
    let inn = climb(&field, destination, arrive, acceleration, false)?;
    estimate(&field, &out, &inn, acceleration)?;
    let search = Search {
        field: &field,
        origin,
        destination,
        depart,
        acceleration,
        exhaust_velocity: Some(exhaust_velocity),
        climbs: Vec::new(),
    };
    search.solve(&out, &inn)
}
