//! Places in the start region Earth–Moon (AP-12a). Names are provisional (E-018).
//!
//! All states are in the frame "Revier Erde" (`crate::region`): geocentric, equatorial
//! ICRF/J2000, inertial. The orbits are ideal two-body circles or fixed geometric points.
//!
//! Simplifications (v0, deliberate): no perturbations (J2 of the Earth, Sun, Moon on the
//! Earth orbits; Earth on the lunar orbit), so the orbit planes stay fixed in space. The
//! geostationary place rotates with the Earth Rotation Angle about the J2000 pole; precession
//! and nutation of the Earth's pole (about 0.15° by 2030) and polar motion are neglected,
//! which shifts it by up to ~110 km. UT1 is taken as UTC (|UT1-UTC| < 0.9 s, < 3 km).
//!
//! Orbit choices (provisional, see docs/STUFE-1.md AP-12a):
//! * **Hochwacht**: circular, 400 km above the equatorial radius, inclination 51.6° to the
//!   equator (a typical crewed station orbit, reachable from mid-latitude launch sites),
//!   ascending node at right ascension 0°, at the node at J2000.0.
//! * **Ankerring**: geostationary, above 10° East (in view from Europe and Africa).
//! * **Waage**: the Earth–Moon Lagrange point L1 of the circular restricted three-body
//!   problem, on the line Earth–Moon at the fixed fraction (1 − γ) of the current distance.
//!   With the real, elliptic lunar orbit the point pulsates with the distance (the
//!   pulsating frame of the elliptic problem).
//! * **Selene**: circular, 100 km above the Moon's mean radius, polar: the orbit plane
//!   contains the ecliptic pole and is perpendicular to the direction of the vernal
//!   equinox. The Moon's equator is inclined only 1.5° to the ecliptic, so the orbit passes
//!   over both lunar poles (water ice near the south pole). At J2000.0 the station is in the
//!   ecliptic plane, moving north.

use crate::constants::{
    DEG_TO_RAD, EARTH_RADIUS, EARTH_ROTATION_RATE, EARTH_ROTATIONS_PER_DAY, GM_EARTH, GM_MOON,
    MOON_RADIUS, PI, SECONDS_PER_DAY,
};
use crate::ephemeris::ecliptic_to_equatorial;
use crate::moon::moon_state;
use crate::region::{EarthRegionState, MOON_MASS_FRACTION};
use crate::time::et_to_unix;
use crate::units::{Et, Meters};
use crate::vec3::{StateVector, Vec3};

/// The places of the start region.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum Place {
    /// Station Hochwacht, low Earth orbit 400 km.
    Hochwacht,
    /// Werft Ankerring, geostationary.
    Ankerring,
    /// Depot Waage, Earth–Moon L1.
    Waage,
    /// Station Selene, low lunar orbit 100 km.
    Selene,
}

impl Place {
    /// All places, from the Earth outwards.
    pub const ALL: [Self; 4] = [Self::Hochwacht, Self::Ankerring, Self::Waage, Self::Selene];
}

/// Altitude of Hochwacht above the Earth's equatorial radius.
pub const HOCHWACHT_ALTITUDE: Meters = Meters(400e3);
/// Inclination of Hochwacht's orbit to the J2000 equator.
pub const HOCHWACHT_INCLINATION_DEG: f64 = 51.6;
/// Geographic longitude of Ankerring (east positive).
pub const ANKERRING_LONGITUDE_DEG: f64 = 10.0;
/// Altitude of Selene above the Moon's mean radius.
pub const SELENE_ALTITUDE: Meters = Meters(100e3);

/// Circular orbit with radius `r` around a body with `gm`, in the plane spanned by the unit
/// vectors `p` (position at `t = 0`) and `q` (direction of motion at `t = 0`).
fn circular(gm: f64, r: f64, p: Vec3, q: Vec3, t: f64) -> StateVector {
    let n = (gm / (r * r * r)).sqrt();
    let u = n * t;
    let (s, c) = (libm::sin(u), libm::cos(u));
    StateVector {
        r: (p * c + q * s) * r,
        v: (q * c - p * s) * (r * n),
    }
}

/// Hochwacht: circular low Earth orbit.
fn hochwacht(et: Et) -> StateVector {
    let i = HOCHWACHT_INCLINATION_DEG * DEG_TO_RAD;
    // Node at right ascension 0: p = x axis, q = in the orbit plane, 90° ahead.
    let p = Vec3::new(1.0, 0.0, 0.0);
    let q = Vec3::new(0.0, libm::cos(i), libm::sin(i));
    circular(GM_EARTH, EARTH_RADIUS + HOCHWACHT_ALTITUDE.0, p, q, et.0)
}

/// Radius of the geostationary orbit: GM / ω² = r³.
#[must_use]
pub fn geostationary_radius() -> Meters {
    Meters(libm::cbrt(
        GM_EARTH / (EARTH_ROTATION_RATE * EARTH_ROTATION_RATE),
    ))
}

/// Earth Rotation Angle (IERS 2010) at `et`, with UT1 = UTC, in rad.
#[must_use]
pub fn earth_rotation_angle(et: Et) -> f64 {
    // Days of UT1 since JD 2451545.0 (2000-01-01 12:00 UT1); Unix epoch is JD 2440587.5.
    let du = et_to_unix(et).0 / SECONDS_PER_DAY - 10_957.5;
    // ERA = 2π (0.7790572732640 + 1.00273781191135448 Du), with the integer part of Du
    // split off first so the fraction keeps its precision.
    let frac = du - libm::floor(du) + 0.779_057_273_264 + (EARTH_ROTATIONS_PER_DAY - 1.0) * du;
    2.0 * PI * (frac - libm::floor(frac))
}

/// Ankerring: geostationary above a fixed longitude.
fn ankerring(et: Et) -> StateVector {
    let theta = earth_rotation_angle(et) + ANKERRING_LONGITUDE_DEG * DEG_TO_RAD;
    let r = geostationary_radius().0;
    let (s, c) = (libm::sin(theta), libm::cos(theta));
    let w = EARTH_ROTATION_RATE;
    StateVector {
        r: Vec3::new(r * c, r * s, 0.0),
        v: Vec3::new(-r * w * s, r * w * c, 0.0),
    }
}

/// Distance of the Earth–Moon L1 point from the Moon, as fraction γ of the Earth–Moon
/// distance: root of γ⁵ − (3−μ)γ⁴ + (3−2μ)γ³ − μγ² + 2μγ − μ = 0 (circular restricted
/// three-body problem, μ = m_moon / (m_earth + m_moon)). Newton's method from the Hill
/// approximation (μ/3)^(1/3), fixed number of steps.
#[must_use]
pub fn earth_moon_l1_gamma() -> f64 {
    let mu = MOON_MASS_FRACTION;
    let mut g = libm::cbrt(mu / 3.0);
    for _ in 0..20 {
        let f = ((((g - (3.0 - mu)) * g + (3.0 - 2.0 * mu)) * g - mu) * g + 2.0 * mu) * g - mu;
        let df = (((5.0 * g - 4.0 * (3.0 - mu)) * g + 3.0 * (3.0 - 2.0 * mu)) * g - 2.0 * mu) * g
            + 2.0 * mu;
        g -= f / df;
    }
    g
}

/// Waage: Earth–Moon L1, moving with the Moon (fixed fraction of its state vector).
fn waage(et: Et) -> StateVector {
    let k = 1.0 - earth_moon_l1_gamma();
    let m = moon_state(et);
    StateVector {
        r: m.r * k,
        v: m.v * k,
    }
}

/// Selene: circular polar orbit around the Moon.
fn selene(et: Et) -> StateVector {
    // Orbit plane spanned by the ecliptic y axis and the ecliptic pole (J2000).
    let p = ecliptic_to_equatorial(Vec3::new(0.0, 1.0, 0.0));
    let q = ecliptic_to_equatorial(Vec3::new(0.0, 0.0, 1.0));
    let orbit = circular(GM_MOON, MOON_RADIUS + SELENE_ALTITUDE.0, p, q, et.0);
    let m = moon_state(et);
    StateVector {
        r: m.r + orbit.r,
        v: m.v + orbit.v,
    }
}

/// State of a place in the frame "Revier Erde".
#[must_use]
pub fn place_state(place: Place, et: Et) -> EarthRegionState {
    EarthRegionState(match place {
        Place::Hochwacht => hochwacht(et),
        Place::Ankerring => ankerring(et),
        Place::Waage => waage(et),
        Place::Selene => selene(et),
    })
}
