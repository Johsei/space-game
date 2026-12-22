//! The Earth–Moon region (AP-12a): local frame, places and voyages between them.
//!
//! **Frame "Revier Erde" (Earth region):** geocentric (Earth centre), equatorial ICRF/J2000,
//! metres and m/s. All states in this module are in this frame. It differs from the
//! heliocentric frame of [`crate::ephemeris`] only by the origin.
//!
//! Places (names provisional, E-018): Hochwacht (low Earth orbit), Ankerring (geostationary),
//! Waage (Earth–Moon L1), Selene (low lunar orbit). Their orbits are idealised, see
//! [`Place::state`].
//!
//! **Voyage model v0 (deliberate simplifications, E-018, replaced by AP-04):**
//! * Gravity is neglected. The ship flies a straight line from the origin's position at
//!   departure to the destination's position at arrival.
//! * Burn – coast – burn with constant acceleration (mass loss ignored for the acceleration,
//!   as in [`crate::planner`]). Every voyage has a coast of at least [`FLIP_DURATION`], the
//!   turnaround of the ship ("Wende").
//! * The ship starts and ends at rest in the region frame. Matching the orbital velocity of
//!   the places (up to 7.7 km/s at Hochwacht, 1.6 km/s around the Moon) is not modelled and
//!   not part of the delta-v.

use core::fmt;

use crate::constants::{self, GM_EARTH, GM_MOON, OBLIQUITY_J2000, R_EARTH, R_MOON};
use crate::moon;
use crate::planner::{self, Infeasible, Profile};
use crate::time::et_to_unix;
use crate::units::{Et, Meters, MetersPerSecond, MetersPerSecondSquared, Radians, Seconds};
use crate::vec3::{StateVector, Vec3};

/// A place in the Earth–Moon region (names provisional, E-018).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum Place {
    /// Station Hochwacht: circular low Earth orbit, 400 km, inclination 51.6°.
    Hochwacht,
    /// Werft Ankerring: geostationary over 10° east.
    Ankerring,
    /// Depot Waage: Earth–Moon Lagrange point L1.
    Waage,
    /// Station Selene: circular polar lunar orbit, 100 km.
    Selene,
}

impl Place {
    /// All places, from the Earth outwards.
    pub const ALL: [Self; 4] = [Self::Hochwacht, Self::Ankerring, Self::Waage, Self::Selene];

    /// Stable machine key (save games, bindings).
    #[must_use]
    pub const fn key(self) -> &'static str {
        match self {
            Self::Hochwacht => "hochwacht",
            Self::Ankerring => "ankerring",
            Self::Waage => "waage",
            Self::Selene => "selene",
        }
    }

    /// Place for a key.
    #[must_use]
    pub fn from_key(key: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|p| p.key() == key)
    }

    /// Index in [`Place::ALL`].
    #[must_use]
    pub const fn index(self) -> usize {
        match self {
            Self::Hochwacht => 0,
            Self::Ankerring => 1,
            Self::Waage => 2,
            Self::Selene => 3,
        }
    }

    /// State in the region frame at `et`.
    ///
    /// Idealisations (v0): Hochwacht's node does not regress (no J2), Ankerring uses the Earth
    /// rotation angle without precession and nutation of the equator (≈0.4° in 2027), Waage
    /// sits at the L1 ratio of the instantaneous Earth–Moon vector, Selene's orbit plane
    /// contains the ecliptic pole (≈ polar to the lunar equator, which is tilted 1.5°).
    #[must_use]
    pub fn state(self, et: Et) -> StateVector {
        match self {
            Self::Hochwacht => hochwacht(et),
            Self::Ankerring => ankerring(et),
            Self::Waage => {
                let m = moon::geocentric_state(et);
                let k = 1.0 - l1_gamma();
                StateVector {
                    r: m.r * k,
                    v: m.v * k,
                }
            }
            Self::Selene => selene(et),
        }
    }
}

/// Altitude of Hochwacht above the equatorial radius.
pub const HOCHWACHT_ALTITUDE: Meters = Meters(400e3);
/// Inclination of Hochwacht's orbit.
pub const HOCHWACHT_INCLINATION: Radians = Radians(51.6 * constants::DEG_TO_RAD);
/// Geographic longitude of Ankerring.
pub const ANKERRING_LONGITUDE: Radians = Radians(10.0 * constants::DEG_TO_RAD);
/// Altitude of Selene above the mean lunar radius.
pub const SELENE_ALTITUDE: Meters = Meters(100e3);
/// Rotation rate of the Earth relative to the stars (IERS), rad/s.
pub const EARTH_ROTATION_RATE: f64 = 7.292_115_146_706_979e-5;

/// Circular orbit: position and velocity from the angle `u` along the orbit in a plane given
/// by two orthonormal vectors `p` (u = 0) and `q` (u = 90°).
fn circular(radius: f64, mean_motion: f64, u: f64, p: Vec3, q: Vec3) -> StateVector {
    let (s, c) = (libm::sin(u), libm::cos(u));
    StateVector {
        r: (p * c + q * s) * radius,
        v: (q * c - p * s) * (radius * mean_motion),
    }
}

/// Angle `n · t` wrapped to one turn before it reaches the trigonometric functions.
fn phase(mean_motion: f64, et: Et) -> f64 {
    libm::fmod(mean_motion * et.0, 2.0 * constants::PI)
}

/// Hochwacht: node at the J2000 equinox, at the node at J2000 (arbitrary but fixed phase).
fn hochwacht(et: Et) -> StateVector {
    let r = R_EARTH + HOCHWACHT_ALTITUDE.0;
    let n = (GM_EARTH / (r * r * r)).sqrt();
    let (si, ci) = (
        libm::sin(HOCHWACHT_INCLINATION.0),
        libm::cos(HOCHWACHT_INCLINATION.0),
    );
    circular(
        r,
        n,
        phase(n, et),
        Vec3::new(1.0, 0.0, 0.0),
        Vec3::new(0.0, ci, si),
    )
}

/// Earth rotation angle (IERS 2010, eq. 5.15) with UT1 ≈ UTC, rad in [0, 2π).
#[must_use]
pub fn earth_rotation_angle(et: Et) -> Radians {
    // Days since 2000-01-01 12:00 UT, split into whole and fractional days for precision.
    // ERA = 2π (0.7790572732640 + 1.00273781191135448 Du); the whole days of Du add whole
    // turns and are dropped before multiplying.
    let du = et_to_unix(et).0 / constants::SECONDS_PER_DAY - 10_957.5;
    let frac = du - du.floor();
    let turns = 0.779_057_273_264 + 0.002_737_811_911_354_48 * du + frac;
    Radians(libm::fmod(turns, 1.0) * 2.0 * constants::PI)
}

/// Ankerring: geostationary radius from Kepler's third law, a = (GM / ω²)^(1/3).
fn ankerring(et: Et) -> StateVector {
    let w = EARTH_ROTATION_RATE;
    let r = libm::cbrt(GM_EARTH / (w * w));
    let u = earth_rotation_angle(et).0 + ANKERRING_LONGITUDE.0;
    circular(r, w, u, Vec3::new(1.0, 0.0, 0.0), Vec3::new(0.0, 1.0, 0.0))
}

/// Distance of L1 from the Moon as a fraction γ of the Earth–Moon distance.
///
/// Root of the collinear-point quintic of the restricted three-body problem
/// γ⁵ − (3 − μ)γ⁴ + (3 − 2μ)γ³ − μγ² + 2μγ − μ = 0 with μ = GM_moon / (GM_earth + GM_moon)
/// (Szebehely 1967). Newton iteration from the Hill approximation (μ/3)^(1/3), fixed cap of
/// 20 steps. γ ≈ 0.1509, so L1 is at 84.9 % of the way from the Earth to the Moon.
#[must_use]
pub fn l1_gamma() -> f64 {
    let mu = GM_MOON / (GM_EARTH + GM_MOON);
    let mut g = libm::cbrt(mu / 3.0);
    for _ in 0..20 {
        let f = ((((g - (3.0 - mu)) * g + (3.0 - 2.0 * mu)) * g - mu) * g + 2.0 * mu) * g - mu;
        let fp = (((5.0 * g - 4.0 * (3.0 - mu)) * g + 3.0 * (3.0 - 2.0 * mu)) * g - 2.0 * mu) * g
            + 2.0 * mu;
        let step = f / fp;
        g -= step;
        if step.abs() < 1e-16 {
            break;
        }
    }
    g
}

/// Selene: plane spanned by the ecliptic y axis and the ecliptic pole (equatorial
/// coordinates), at the ecliptic y axis at J2000.
fn selene(et: Et) -> StateVector {
    let r = R_MOON + SELENE_ALTITUDE.0;
    let n = (GM_MOON / (r * r * r)).sqrt();
    let (s, c) = (libm::sin(OBLIQUITY_J2000), libm::cos(OBLIQUITY_J2000));
    let local = circular(
        r,
        n,
        phase(n, et),
        Vec3::new(0.0, c, s),
        Vec3::new(0.0, -s, c),
    );
    let m = moon::geocentric_state(et);
    StateVector {
        r: m.r + local.r,
        v: m.v + local.v,
    }
}

/// Coast reserved for the ship's turnaround between the burns ("Wende").
pub const FLIP_DURATION: Seconds = Seconds(600.0);

/// How the voyage is flown.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum VoyageSpec {
    /// As early as possible at this acceleration: burn, turnaround of [`FLIP_DURATION`], burn.
    Fastest {
        /// Acceleration during the burns.
        acceleration: MetersPerSecondSquared,
    },
    /// Arrive at exactly this time, burning at `acceleration` and coasting in between
    /// (propellant-optimal for this acceleration, see [`crate::planner`]).
    ArriveAt {
        /// Arrival time.
        arrive: Et,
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
    /// The arrival is too early for the acceleration (including the turnaround).
    ArrivalTooEarly {
        /// Acceleration the arrival would need.
        needed: MetersPerSecondSquared,
        /// The acceleration given.
        limit: MetersPerSecondSquared,
    },
}

impl fmt::Display for VoyageError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::SamePlace => f.write_str("origin and destination are the same place"),
            Self::InvalidAcceleration => f.write_str("acceleration must be positive"),
            Self::ArrivalNotAfterDeparture => f.write_str("arrival is not after departure"),
            Self::ArrivalTooEarly { needed, limit } => write!(
                f,
                "arrival too early: needs at least {:.3} g, limit is {:.3} g",
                needed.as_g(),
                limit.as_g()
            ),
        }
    }
}

impl std::error::Error for VoyageError {}

/// Phase of the ship.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Phase {
    /// Docked at the origin, before departure.
    Docked,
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
    /// Distance flown since departure along the straight line.
    pub flown: Meters,
    /// Current acceleration (0 when coasting or docked).
    pub acceleration: MetersPerSecondSquared,
}

/// A planned voyage from one place to another.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Voyage {
    /// Origin.
    pub origin: Place,
    /// Destination.
    pub destination: Place,
    /// Departure.
    pub depart: Et,
    /// Origin's position at departure.
    pub start: Vec3,
    /// Destination's position at arrival.
    pub end: Vec3,
    /// Flight profile over `|end - start|`.
    pub profile: Profile,
}

impl Voyage {
    /// Arrival time.
    #[must_use]
    pub fn arrive(&self) -> Et {
        self.depart + self.profile.duration
    }

    /// End of the first burn.
    #[must_use]
    pub fn burn_end(&self) -> Et {
        self.depart + self.profile.burn_time
    }

    /// Start of the turnaround ([`Phase::Flip`]).
    #[must_use]
    pub fn flip_start(&self) -> Et {
        self.braking_start() - Seconds(FLIP_DURATION.0.min(self.profile.coast_time.0))
    }

    /// Start of the braking burn.
    #[must_use]
    pub fn braking_start(&self) -> Et {
        self.arrive() - self.profile.burn_time
    }

    /// Where the ship is at `et`. Before departure it rides with the origin, after arrival
    /// with the destination.
    #[must_use]
    pub fn fix(&self, et: Et) -> ShipFix {
        let p = &self.profile;
        let docked = |place: Place, phase: Phase, flown: f64| ShipFix {
            state: place.state(et),
            phase,
            flown: Meters(flown),
            acceleration: MetersPerSecondSquared::ZERO,
        };
        if et < self.depart {
            return docked(self.origin, Phase::Docked, 0.0);
        }
        if et >= self.arrive() {
            return docked(self.destination, Phase::Arrived, p.distance.0);
        }
        let tau = (et - self.depart).0;
        let (a, tb, d) = (p.acceleration.0, p.burn_time.0, p.distance.0);
        let (s, speed, phase, acc) = if tau < tb {
            (0.5 * a * tau * tau, a * tau, Phase::Burn, a)
        } else if et < self.braking_start() {
            let phase = if et < self.flip_start() {
                Phase::Coast
            } else {
                Phase::Flip
            };
            (
                0.5 * a * tb * tb + p.peak_speed.0 * (tau - tb),
                p.peak_speed.0,
                phase,
                0.0,
            )
        } else {
            let rest = (self.arrive() - et).0;
            (d - 0.5 * a * rest * rest, a * rest, Phase::Braking, -a)
        };
        let dir = (self.end - self.start) / d;
        ShipFix {
            state: StateVector {
                r: self.start + dir * s,
                v: dir * speed,
            },
            phase,
            flown: Meters(s),
            acceleration: MetersPerSecondSquared(acc),
        }
    }
}

/// Duration of the fastest voyage over `distance` at `acceleration` with a coast of
/// [`FLIP_DURATION`]: d = a·t_b·(t_b + t_f) gives T = 2 t_b + t_f = sqrt(t_f² + 4 d / a).
#[must_use]
pub fn fastest_duration(distance: Meters, acceleration: MetersPerSecondSquared) -> Seconds {
    let tf = FLIP_DURATION.0;
    Seconds((tf * tf + 4.0 * distance.0 / acceleration.0).sqrt())
}

/// Coarse step when searching the earliest arrival of a fastest voyage.
const SEARCH_STEP: f64 = 120.0;
/// Longest voyage the search considers (far beyond any trip in the region).
const SEARCH_LIMIT: f64 = 60.0 * constants::SECONDS_PER_DAY;

/// Plan a voyage between two places.
///
/// For [`VoyageSpec::Fastest`] the destination moves while the ship flies, so the arrival
/// time T solves T = fastest_duration(|r_dest(depart + T) − r_origin(depart)|). The earliest
/// root is found by a coarse scan (120 s) and 60 bisection steps (fixed counts, deterministic).
///
/// # Errors
/// [`VoyageError`] for the same place, a non-positive acceleration, or an arrival that is not
/// after departure or too early for the acceleration.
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
    let start = origin.state(depart).r;
    let fastest = matches!(spec, VoyageSpec::Fastest { .. });
    let (arrive, acceleration) = match spec {
        VoyageSpec::Fastest { acceleration } => {
            if acceleration.0 <= 0.0 {
                return Err(VoyageError::InvalidAcceleration);
            }
            (
                earliest_arrival(start, destination, depart, acceleration),
                acceleration,
            )
        }
        VoyageSpec::ArriveAt {
            arrive,
            acceleration,
        } => {
            if acceleration.0 <= 0.0 {
                return Err(VoyageError::InvalidAcceleration);
            }
            if arrive <= depart {
                return Err(VoyageError::ArrivalNotAfterDeparture);
            }
            (arrive, acceleration)
        }
    };
    let end = destination.state(arrive).r;
    let distance = Meters((end - start).norm());
    let duration = arrive - depart;
    // The turnaround needs a coast of FLIP_DURATION: d = a·t_b·(T − t_b) with
    // t_b = (T − t_f)/2 needs a ≥ 4 d / (T² − t_f²).
    let tf = FLIP_DURATION.0;
    let needed = 4.0 * distance.0 / (duration.0 * duration.0 - tf * tf);
    // The search of a fastest voyage meets its root to rounding (~1e-12 relative).
    let tolerance = if fastest { 1e-9 } else { 1e-12 };
    if duration.0 <= tf || acceleration.0 < needed * (1.0 - tolerance) {
        let needed = if duration.0 <= tf {
            f64::INFINITY
        } else {
            needed
        };
        return Err(VoyageError::ArrivalTooEarly {
            needed: MetersPerSecondSquared(needed),
            limit: acceleration,
        });
    }
    // A fastest voyage burns at exactly the acceleration that leaves a coast of t_f (equal to
    // the requested one up to the rounding of the search).
    let a = MetersPerSecondSquared(if fastest { needed } else { acceleration.0 });
    let profile = planner::profile_for_acceleration(distance, duration, a, exhaust_velocity)
        .map_err(|e| match e {
            Infeasible::ArrivalTooEarly { needed, limit } => {
                VoyageError::ArrivalTooEarly { needed, limit }
            }
            Infeasible::InvalidInput => VoyageError::InvalidAcceleration,
        })?;
    Ok(Voyage {
        origin,
        destination,
        depart,
        start,
        end,
        profile,
    })
}

/// Earliest T > 0 with T ≥ fastest_duration(distance to the destination at depart + T).
fn earliest_arrival(start: Vec3, destination: Place, depart: Et, a: MetersPerSecondSquared) -> Et {
    // g(T) = T − fastest_duration(d(T)) is negative for small T.
    let g = |t: f64| {
        let d = Meters((destination.state(depart + Seconds(t)).r - start).norm());
        t - fastest_duration(d, a).0
    };
    let mut lo = 0.0;
    let mut hi = SEARCH_STEP;
    while g(hi) < 0.0 && hi < SEARCH_LIMIT {
        lo = hi;
        hi += SEARCH_STEP;
    }
    for _ in 0..60 {
        let mid = 0.5 * (lo + hi);
        if g(mid) < 0.0 {
            lo = mid;
        } else {
            hi = mid;
        }
    }
    depart + Seconds(hi)
}
