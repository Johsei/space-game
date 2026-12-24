//! The Earth–Moon region (AP-12a): local frame, and its places.
//!
//! **Frame "Revier Erde" (Earth region):** geocentric (Earth centre), equatorial ICRF/J2000,
//! metres and m/s. All states in this module are in this frame. It differs from the
//! heliocentric frame of [`crate::ephemeris`] only by the origin.
//!
//! Places (names provisional, E-018): Highwatch (low Earth orbit), Moorings (geostationary),
//! Fulcrum (Earth–Moon L1), Selene (low lunar orbit). Their orbits are idealised, see
//! [`Place::state`].
//!
//! Voyages between the places are in [`crate::voyage`].

use crate::constants::{self, GM_EARTH, GM_MOON, OBLIQUITY_J2000, R_EARTH, R_MOON};
use crate::moon;
use crate::time::et_to_unix;
use crate::units::{Et, Meters, MetersPerSecond, Radians, Seconds};
use crate::vec3::{StateVector, Vec3};

/// A place in the Earth–Moon region (names provisional, E-018).
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum Place {
    /// Station Highwatch: circular low Earth orbit, 400 km, inclination 51.6°.
    Highwatch,
    /// Werft Moorings: geostationary over 10° east.
    Moorings,
    /// Depot Fulcrum: Earth–Moon Lagrange point L1.
    Fulcrum,
    /// Station Selene: circular polar lunar orbit, 100 km.
    Selene,
}

impl Place {
    /// All places, from the Earth outwards.
    pub const ALL: [Self; 4] = [Self::Highwatch, Self::Moorings, Self::Fulcrum, Self::Selene];

    /// Stable machine key (save games, bindings).
    #[must_use]
    pub const fn key(self) -> &'static str {
        match self {
            Self::Highwatch => "highwatch",
            Self::Moorings => "moorings",
            Self::Fulcrum => "fulcrum",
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
            Self::Highwatch => 0,
            Self::Moorings => 1,
            Self::Fulcrum => 2,
            Self::Selene => 3,
        }
    }

    /// State in the region frame at `et`.
    ///
    /// Idealisations (v0): Highwatch's node does not regress (no J2), Moorings uses the Earth
    /// rotation angle without precession and nutation of the equator (≈0.4° in 2027), Fulcrum
    /// sits at the L1 ratio of the instantaneous Earth–Moon vector, Selene's orbit plane
    /// contains the ecliptic pole (≈ polar to the lunar equator, which is tilted 1.5°).
    #[must_use]
    pub fn state(self, et: Et) -> StateVector {
        match self {
            Self::Highwatch => highwatch(et),
            Self::Moorings => moorings(et),
            Self::Fulcrum => {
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

/// The body something in the region circles.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Centre {
    /// The Earth.
    Earth,
    /// The Moon.
    Moon,
}

/// Orbit of a place around its body.
#[derive(Clone, Debug, PartialEq)]
pub struct PlaceOrbit {
    /// The body in the middle.
    pub around: Centre,
    /// Time of one turn.
    pub period: Seconds,
    /// Speed relative to that body.
    pub speed: MetersPerSecond,
    /// Closed polyline relative to that body, equatorial, from the place's own position on.
    pub points: Vec<Vec3>,
}

impl Place {
    /// The place's orbit at `et` as a line of `samples` + 1 points, for drawing. `None` for
    /// Fulcrum: it rides on the line between Earth and Moon and circles neither.
    #[must_use]
    pub fn orbit(self, et: Et, samples: usize) -> Option<PlaceOrbit> {
        let around = match self {
            Self::Highwatch | Self::Moorings => Centre::Earth,
            Self::Selene => Centre::Moon,
            Self::Fulcrum => return None,
        };
        let s = self.state(et);
        let (r, v) = match around {
            Centre::Earth => (s.r, s.v),
            Centre::Moon => {
                let m = moon::geocentric_state(et);
                (s.r - m.r, s.v - m.v)
            }
        };
        // The orbits are circles: position and velocity span the plane.
        let radius = r.norm();
        let (p, q) = (r * (1.0 / radius), v * (1.0 / v.norm()));
        let turn = 2.0 * constants::PI;
        let points = (0..=samples)
            .map(|i| circular(radius, 0.0, turn * i as f64 / samples.max(1) as f64, p, q).r)
            .collect();
        Some(PlaceOrbit {
            around,
            period: Seconds(turn * radius / v.norm()),
            speed: MetersPerSecond(v.norm()),
            points,
        })
    }
}

/// Radius of the Moon's sphere of influence, a (m/M)^(2/5) = 66,200 km (rounded).
pub const MOON_INFLUENCE: Meters = Meters(66_200e3);

/// Height of a geocentric position above the body it belongs to: the Moon inside its sphere
/// of influence, else the Earth. Both as spheres (equatorial and mean radius).
#[must_use]
pub fn height(position: Vec3, et: Et) -> (Centre, Meters) {
    let from_moon = (position - moon::geocentric_position(et)).norm();
    if from_moon < MOON_INFLUENCE.0 {
        (Centre::Moon, Meters(from_moon - R_MOON))
    } else {
        (Centre::Earth, Meters(position.norm() - R_EARTH))
    }
}

/// Altitude of Highwatch above the equatorial radius.
pub const HIGHWATCH_ALTITUDE: Meters = Meters(400e3);
/// Inclination of Highwatch's orbit.
pub const HIGHWATCH_INCLINATION: Radians = Radians(51.6 * constants::DEG_TO_RAD);
/// Geographic longitude of Moorings.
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

/// Highwatch: node at the J2000 equinox, at the node at J2000 (arbitrary but fixed phase).
fn highwatch(et: Et) -> StateVector {
    let r = R_EARTH + HIGHWATCH_ALTITUDE.0;
    let n = (GM_EARTH / (r * r * r)).sqrt();
    let (si, ci) = (
        libm::sin(HIGHWATCH_INCLINATION.0),
        libm::cos(HIGHWATCH_INCLINATION.0),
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

/// Moorings: geostationary radius from Kepler's third law, a = (GM / ω²)^(1/3).
fn moorings(et: Et) -> StateVector {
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
