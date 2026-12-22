//! Display model of the solar system for the 3D view (AP-13, E-013 "instruments as data").
//!
//! **Frame "Szene" (scene):** heliocentric, ecliptic of J2000, metres. The x-y plane is the
//! ecliptic, x points to the vernal equinox of J2000, z to the ecliptic north pole. The app
//! draws what this module returns and computes no positions itself.
//!
//! Contents: positions of the Sun, the planets, the Earth itself (not only the Earth–Moon
//! barycentre) and the Moon; places of the Earth region moved into the scene; orbit lines;
//! radii and the orientation of each body (pole and prime meridian).
//!
//! Simplifications (only for display):
//! * Orientation from the IAU/WGCCRE 2015 pole at J2000 without its slow precession and
//!   without periodic terms. The Earth turns with the Earth rotation angle
//!   ([`crate::region::earth_rotation_angle`], UT1 ≈ UTC), so day and night on the Earth sphere
//!   fall on the right longitudes. The rotation of the other bodies is shown for liveliness.
//! * Bodies are ellipsoids of revolution (equatorial and polar radius).

use crate::constants::{self, DEG_TO_RAD, GM_EARTH, GM_MOON};
use crate::ephemeris::{AnalyticEphemeris, Body, EphemerisError, equatorial_to_ecliptic};
use crate::moon;
use crate::region::earth_rotation_angle;
use crate::units::{Et, Meters, Seconds};
use crate::vec3::{StateVector, Vec3};

/// A body of the 3D view.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum SceneBody {
    /// The Sun.
    Sun,
    /// Mercury.
    Mercury,
    /// Venus.
    Venus,
    /// The Earth itself (centre of the Earth, not the Earth–Moon barycentre).
    Earth,
    /// The Moon.
    Moon,
    /// Mars.
    Mars,
    /// Jupiter.
    Jupiter,
    /// Saturn.
    Saturn,
    /// Uranus.
    Uranus,
    /// Neptune.
    Neptune,
}

impl SceneBody {
    /// All bodies, from the Sun outwards (the Moon after the Earth).
    pub const ALL: [Self; 10] = [
        Self::Sun,
        Self::Mercury,
        Self::Venus,
        Self::Earth,
        Self::Moon,
        Self::Mars,
        Self::Jupiter,
        Self::Saturn,
        Self::Uranus,
        Self::Neptune,
    ];

    /// Stable key for interfaces.
    #[must_use]
    pub const fn key(self) -> &'static str {
        match self {
            Self::Sun => "sun",
            Self::Mercury => "mercury",
            Self::Venus => "venus",
            Self::Earth => "earth",
            Self::Moon => "moon",
            Self::Mars => "mars",
            Self::Jupiter => "jupiter",
            Self::Saturn => "saturn",
            Self::Uranus => "uranus",
            Self::Neptune => "neptune",
        }
    }

    /// The planet of the analytic ephemeris, if the body is one.
    const fn planet(self) -> Option<Body> {
        match self {
            Self::Mercury => Some(Body::Mercury),
            Self::Venus => Some(Body::Venus),
            Self::Mars => Some(Body::Mars),
            Self::Jupiter => Some(Body::Jupiter),
            Self::Saturn => Some(Body::Saturn),
            Self::Uranus => Some(Body::Uranus),
            Self::Neptune => Some(Body::Neptune),
            Self::Sun | Self::Earth | Self::Moon => None,
        }
    }

    /// Physical data for the view, see [`Figure`].
    #[must_use]
    pub const fn figure(self) -> Figure {
        FIGURES[self as usize]
    }
}

/// Size and orientation constants of a body.
///
/// Radii: JPL "Planetary Physical Parameters" (equatorial radius; polar radius of the IAU
/// 2015 reference ellipsoid), Sun IAU 2015 nominal, Moon IAU mean radius.
/// Pole and prime meridian: IAU/WGCCRE 2015 (Archinal et al. 2018), constant terms and the
/// daily rate of W only. Mars from WGCCRE 2009 (Archinal et al. 2011): the 2015 model puts
/// part of the pole into periodic terms, without them its constant pole is 1.3° off.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Figure {
    /// Equatorial radius.
    pub equatorial_radius: Meters,
    /// Polar radius.
    pub polar_radius: Meters,
    /// Right ascension of the north pole (ICRF), degrees.
    pole_ra_deg: f64,
    /// Declination of the north pole (ICRF), degrees.
    pole_dec_deg: f64,
    /// Prime meridian angle at J2000, degrees.
    w0_deg: f64,
    /// Rotation of the prime meridian, degrees per day.
    w_rate_deg: f64,
}

const fn figure(eq_km: f64, polar_km: f64, ra: f64, dec: f64, w0: f64, w_rate: f64) -> Figure {
    Figure {
        equatorial_radius: Meters(eq_km * 1000.0),
        polar_radius: Meters(polar_km * 1000.0),
        pole_ra_deg: ra,
        pole_dec_deg: dec,
        w0_deg: w0,
        w_rate_deg: w_rate,
    }
}

/// In the order of [`SceneBody`]. The Earth's W comes from the Earth rotation angle instead
/// (see [`orientation`]); its numbers here are the IAU ones for reference.
#[rustfmt::skip]
const FIGURES: [Figure; 10] = [
    figure(695_700.0, 695_700.0, 286.13, 63.87, 84.176, 14.184_400_0),          // Sun
    figure(2_440.53, 2_438.26, 281.0103, 61.4155, 329.5988, 6.138_510_8),      // Mercury
    figure(6_051.8, 6_051.8, 272.76, 67.16, 160.20, -1.481_368_8),             // Venus
    figure(6_378.136_6, 6_356.751_9, 0.0, 90.0, 190.147, 360.985_623_5),         // Earth
    figure(1_737.4, 1_737.4, 269.9949, 66.5392, 38.3213, 13.176_358_15),       // Moon
    figure(3_396.19, 3_376.20, 317.681_43, 52.886_50, 176.630, 350.891_982_26),   // Mars (2009)
    figure(71_492.0, 66_854.0, 268.056_595, 64.495_303, 284.95, 870.536_000_0), // Jupiter
    figure(60_268.0, 54_364.0, 40.589, 83.537, 38.90, 810.793_902_4),          // Saturn
    figure(25_559.0, 24_973.0, 257.311, -15.175, 203.81, -501.160_092_8),      // Uranus
    figure(24_764.0, 24_341.0, 299.36, 43.46, 249.978, 541.139_775_7),         // Neptune
];

/// Inner edge of Saturn's C ring, m.
pub const SATURN_RING_INNER: Meters = Meters(74_658e3);
/// Outer edge of Saturn's A ring, m.
pub const SATURN_RING_OUTER: Meters = Meters(136_775e3);
/// Cassini division between B and A ring, inner and outer edge, m.
pub const SATURN_CASSINI_DIVISION: (Meters, Meters) = (Meters(117_580e3), Meters(122_170e3));

/// Sidereal month (Moon's orbital period relative to the stars), 27.321661 days.
pub const SIDEREAL_MONTH: Seconds = Seconds(27.321_661 * constants::SECONDS_PER_DAY);

/// Fraction of the Earth–Moon distance from the Earth to the barycentre,
/// μ* = GM_moon / (GM_earth + GM_moon) ≈ 0.01215.
#[must_use]
pub fn moon_mass_fraction() -> f64 {
    GM_MOON / (GM_EARTH + GM_MOON)
}

/// State of the Earth's centre in the scene frame (heliocentric, ecliptic, m and m/s).
///
/// The analytic ephemeris gives the Earth–Moon barycentre B. With the geocentric Moon M,
/// the Earth sits at E = B − μ*·M (definition of the barycentre: (m_E·E + m_M·(E + M)) /
/// (m_E + m_M) = B). The shift is about 4,700 km, more than 0.7 Earth radii.
///
/// # Errors
/// [`EphemerisError`] outside 1800–2050.
pub fn earth_state(et: Et) -> Result<StateVector, EphemerisError> {
    let b = AnalyticEphemeris.state_ecliptic(Body::EarthMoonBarycenter, et)?;
    let m = moon::geocentric_state(et);
    let k = moon_mass_fraction();
    Ok(StateVector {
        r: b.r - equatorial_to_ecliptic(m.r) * k,
        v: b.v - equatorial_to_ecliptic(m.v) * k,
    })
}

/// Position of a body in the scene frame, m.
///
/// # Errors
/// [`EphemerisError`] outside 1800–2050.
pub fn position(body: SceneBody, et: Et) -> Result<Vec3, EphemerisError> {
    match body {
        SceneBody::Sun => Ok(Vec3::default()),
        SceneBody::Earth => Ok(earth_state(et)?.r),
        SceneBody::Moon => {
            Ok(earth_state(et)?.r + equatorial_to_ecliptic(moon::geocentric_position(et)))
        }
        _ => {
            let planet = body.planet().expect("every other body is a planet");
            Ok(AnalyticEphemeris.state_ecliptic(planet, et)?.r)
        }
    }
}

/// A position of the Earth region (frame "Revier Erde": geocentric, equatorial) moved into
/// the scene frame. For the ship, the places and voyage lines.
///
/// # Errors
/// [`EphemerisError`] outside 1800–2050.
pub fn from_region(local: Vec3, et: Et) -> Result<Vec3, EphemerisError> {
    Ok(earth_state(et)?.r + equatorial_to_ecliptic(local))
}

/// Orientation of a body: unit vectors in the scene frame.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Orientation {
    /// North pole (IAU: the pole on the north side of the invariable plane).
    pub pole: Vec3,
    /// Direction of the prime meridian (longitude 0) in the equator plane.
    pub prime_meridian: Vec3,
}

/// Pole and prime meridian of a body at `et` (IAU convention: W is measured from the
/// ascending node of the body's equator on the ICRF equator, at right ascension α₀ + 90°).
#[must_use]
pub fn orientation(body: SceneBody, et: Et) -> Orientation {
    let f = body.figure();
    let days = et.0 / constants::SECONDS_PER_DAY;
    let (mut ra_deg, mut dec_deg, mut w_deg) = (
        f.pole_ra_deg,
        f.pole_dec_deg,
        f.w0_deg + f.w_rate_deg * days,
    );
    if body == SceneBody::Neptune {
        // Neptune's pole wobbles by more than half a degree (WGCCRE 2015):
        // N = 357.85° + 52.316° T, α₀ += 0.70 sin N, δ₀ −= 0.51 cos N, W −= 0.48 sin N.
        let t = days / constants::DAYS_PER_JULIAN_CENTURY;
        let n = (357.85 + 52.316 * t) * DEG_TO_RAD;
        ra_deg += 0.70 * libm::sin(n);
        dec_deg -= 0.51 * libm::cos(n);
        w_deg -= 0.48 * libm::sin(n);
    }
    let (ra, dec) = (ra_deg * DEG_TO_RAD, dec_deg * DEG_TO_RAD);
    let pole = Vec3::new(
        libm::cos(dec) * libm::cos(ra),
        libm::cos(dec) * libm::sin(ra),
        libm::sin(dec),
    );
    let node = Vec3::new(-libm::sin(ra), libm::cos(ra), 0.0);
    let w = if body == SceneBody::Earth {
        // Greenwich from the Earth rotation angle; the node of the Earth's equator lies at
        // α = 90°, so W = ERA − 90°.
        earth_rotation_angle(et).0 - 90.0 * DEG_TO_RAD
    } else {
        libm::fmod(w_deg, 360.0) * DEG_TO_RAD
    };
    let prime = node * libm::cos(w) + pole.cross(node) * libm::sin(w);
    Orientation {
        pole: equatorial_to_ecliptic(pole),
        prime_meridian: equatorial_to_ecliptic(prime),
    }
}

/// Orbit line of a body as a closed polyline with `samples` + 1 points.
///
/// Planets: the Kepler ellipse at `et`, heliocentric (see
/// [`AnalyticEphemeris::orbit_ellipse`]). Moon: its path over one sidereal month centred on
/// `et`, **relative to the Earth** (geocentric, ecliptic); add the Earth's position to draw
/// it. Earth: the ellipse of the Earth–Moon barycentre. Sun: empty.
///
/// # Errors
/// [`EphemerisError`] only for the Earth line outside the valid span of the barycentre data
/// (never: the ellipse works at any time).
pub fn orbit(body: SceneBody, et: Et, samples: usize) -> Result<Vec<Vec3>, EphemerisError> {
    let n = samples.max(3);
    match body {
        SceneBody::Sun => Ok(Vec::new()),
        SceneBody::Earth => AnalyticEphemeris.orbit_ellipse(Body::EarthMoonBarycenter, et, n),
        SceneBody::Moon => {
            #[allow(clippy::cast_precision_loss)] // n is a few hundred
            let points = (0..=n)
                .map(|i| {
                    let frac = (i % n) as f64 / n as f64 - 0.5;
                    let t = et + Seconds(frac * SIDEREAL_MONTH.0);
                    equatorial_to_ecliptic(moon::geocentric_position(t))
                })
                .collect();
            Ok(points)
        }
        _ => {
            let planet = body.planet().expect("every other body is a planet");
            AnalyticEphemeris.orbit_ellipse(planet, et, n)
        }
    }
}
