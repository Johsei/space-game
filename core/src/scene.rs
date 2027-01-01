//! Display model of the solar system for the 3D view (AP-13, E-013 "instruments as data").
//!
//! **Frame "Szene" (scene):** heliocentric, ecliptic of J2000, metres. The x-y plane is the
//! ecliptic, x points to the vernal equinox of J2000, z to the ecliptic north pole. The app
//! draws what this module returns and computes no positions itself.
//!
//! Contents: positions of the Sun, the planets, the Earth itself (not only the Earth–Moon
//! barycentre), the Moon and seven large moons of the giant planets; places of the Earth region moved into the scene; orbit lines;
//! radii and the orientation of each body (pole and prime meridian).
//!
//! Simplifications (only for display):
//! * Orientation from the IAU/WGCCRE 2015 pole at J2000 without its slow precession and
//!   without periodic terms. The Earth turns with the Earth rotation angle
//!   ([`crate::region::earth_rotation_angle`], UT1 ≈ UTC), so day and night on the Earth sphere
//!   fall on the right longitudes. The rotation of the other bodies is shown for liveliness.
//! * The moons of the giant planets run on fitted Kepler orbits ([`MOONS`]), good to about
//!   1.5° of their orbit between 2020 and 2050 (some thousand km), and turn one face to their
//!   planet.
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
    /// Io, moon of Jupiter.
    Io,
    /// Europa, moon of Jupiter.
    Europa,
    /// Ganymede, moon of Jupiter.
    Ganymede,
    /// Callisto, moon of Jupiter.
    Callisto,
    /// Titan, moon of Saturn.
    Titan,
    /// Titania, moon of Uranus.
    Titania,
    /// Triton, moon of Neptune.
    Triton,
}

impl SceneBody {
    /// Sun, planets and Moon from the Sun outwards, then the moons of the giant planets.
    pub const ALL: [Self; 17] = [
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
        Self::Io,
        Self::Europa,
        Self::Ganymede,
        Self::Callisto,
        Self::Titan,
        Self::Titania,
        Self::Triton,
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
            Self::Io => "io",
            Self::Europa => "europa",
            Self::Ganymede => "ganymede",
            Self::Callisto => "callisto",
            Self::Titan => "titan",
            Self::Titania => "titania",
            Self::Triton => "triton",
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
            _ => None,
        }
    }

    /// Orbit of a moon of a giant planet.
    fn moon_orbit(self) -> Option<&'static MoonOrbit> {
        MOONS.iter().find(|m| m.body == self)
    }

    /// The body it circles: the Sun for planets, `None` for the Sun itself.
    #[must_use]
    pub fn parent(self) -> Option<Self> {
        match self {
            Self::Sun => None,
            Self::Moon => Some(Self::Earth),
            _ => Some(self.moon_orbit().map_or(Self::Sun, |m| m.parent)),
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
const FIGURES: [Figure; 17] = [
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
    // Moons: JPL mean radii. Their orientation comes from the orbit, see `orientation`.
    figure(1_821.49, 1_821.49, 0.0, 90.0, 0.0, 0.0), // Io
    figure(1_560.80, 1_560.80, 0.0, 90.0, 0.0, 0.0), // Europa
    figure(2_631.20, 2_631.20, 0.0, 90.0, 0.0, 0.0), // Ganymede
    figure(2_410.30, 2_410.30, 0.0, 90.0, 0.0, 0.0), // Callisto
    figure(2_574.76, 2_574.76, 0.0, 90.0, 0.0, 0.0), // Titan
    figure(788.9, 788.9, 0.0, 90.0, 0.0, 0.0), // Titania
    figure(1_352.60, 1_352.60, 0.0, 90.0, 0.0, 0.0), // Triton
];

/// Kepler orbit of a moon around its planet, eccentricity to first order.
#[derive(Clone, Copy, Debug, PartialEq)]
struct MoonOrbit {
    body: SceneBody,
    parent: SceneBody,
    /// Orbit normal at J2000: right ascension and declination (ICRF), degrees.
    pole_deg: (f64, f64),
    /// Its change, degrees per Julian century.
    pole_rate_deg: (f64, f64),
    /// Mean longitude at J2000 from the ascending node on the ICRF equator, degrees.
    longitude_deg: f64,
    /// Mean motion, degrees per day.
    rate_deg: f64,
    /// Semi-major axis, km.
    radius_km: f64,
    /// e sin ϖ and e cos ϖ (ϖ: longitude of the periapsis from the same node).
    ecc_sin: f64,
    ecc_cos: f64,
}

/// Fitted by least squares to JPL Horizons vectors 2020-2050 (`tools/fit_moons.py`).
static MOONS: [MoonOrbit; 7] = [
    MoonOrbit {
        body: SceneBody::Io,
        parent: SceneBody::Jupiter,
        pole_deg: (267.987_082, 64.511_465_7),
        pole_rate_deg: (0.199_450_512, -0.043_121_417),
        longitude_deg: 20.010_231,
        rate_deg: 203.488_953,
        radius_km: 421_759.8,
        ecc_sin: -0.000_040_028,
        ecc_cos: 0.000_092_076,
    },
    MoonOrbit {
        body: SceneBody::Europa,
        parent: SceneBody::Jupiter,
        pole_deg: (266.678_157, 65.303_258),
        pole_rate_deg: (3.901_103_88, -2.324_232_44),
        longitude_deg: 215.743_854,
        rate_deg: 101.374_629,
        radius_km: 671_022.3,
        ecc_sin: 0.000_106_555,
        ecc_cos: 0.000_208_191,
    },
    MoonOrbit {
        body: SceneBody::Ganymede,
        parent: SceneBody::Jupiter,
        pole_deg: (268.526_016, 64.217_276_7),
        pole_rate_deg: (-1.769_568_3, 0.556_022_665),
        longitude_deg: 221.359_959,
        rate_deg: 50.317_651_2,
        radius_km: 1_070_431.8,
        ecc_sin: -0.000_060_594,
        ecc_cos: 0.002_007_877,
    },
    MoonOrbit {
        body: SceneBody::Callisto,
        parent: SceneBody::Jupiter,
        pole_deg: (268.158_656, 64.701_382),
        pole_rate_deg: (0.134_614_855, 0.207_758_181),
        longitude_deg: 80.886_486_6,
        rate_deg: 21.571_068_7,
        radius_km: 1_882_790.3,
        ecc_sin: 0.002_156_201,
        ecc_cos: 0.006_860_679,
    },
    MoonOrbit {
        body: SceneBody::Titan,
        parent: SceneBody::Saturn,
        pole_deg: (32.943_522_4, 83.667_992),
        pole_rate_deg: (10.933_025_6, -0.039_641_51),
        longitude_deg: 15.189_834_8,
        rate_deg: 22.576_676_4,
        radius_km: 1_222_364.5,
        ecc_sin: -0.020_551_61,
        ecc_cos: -0.019_904_195,
    },
    MoonOrbit {
        body: SceneBody::Titania,
        parent: SceneBody::Uranus,
        pole_deg: (77.252_588_2, 15.125_353_8),
        pole_rate_deg: (0.222_298_574, 0.031_141_95),
        longitude_deg: 281.556_881,
        rate_deg: 41.351_415_3,
        radius_km: 436_281.1,
        ecc_sin: -0.001_353_149,
        ecc_cos: 0.000_044_982,
    },
    MoonOrbit {
        body: SceneBody::Triton,
        parent: SceneBody::Neptune,
        pole_deg: (118.569_225, -19.469_064_2),
        pole_rate_deg: (21.525_531_6, -4.463_400_43),
        longitude_deg: 60.229_065_3,
        rate_deg: 61.257_587_1,
        radius_km: 354_759.0,
        ecc_sin: 0.000_125_176,
        ecc_cos: -0.000_015_981,
    },
];

impl MoonOrbit {
    fn pole_and_node(&self, days: f64) -> (Vec3, Vec3) {
        let t = days / constants::DAYS_PER_JULIAN_CENTURY;
        let ra = (self.pole_deg.0 + self.pole_rate_deg.0 * t) * DEG_TO_RAD;
        let dec = (self.pole_deg.1 + self.pole_rate_deg.1 * t) * DEG_TO_RAD;
        pole_and_node(ra, dec)
    }

    /// Position relative to the planet at mean longitude `longitude` (radians) on the orbit
    /// plane of `days` after J2000, ICRF, m. To first order in e:
    /// r = a (1 − e cos M), ν = M + 2 e sin M.
    fn at_longitude(&self, days: f64, longitude: f64) -> Vec3 {
        let (pole, node) = self.pole_and_node(days);
        let (s, c) = (libm::sin(longitude), libm::cos(longitude));
        let r = self.radius_km * 1e3 * (1.0 - self.ecc_cos * c - self.ecc_sin * s);
        let v = longitude + 2.0 * (self.ecc_cos * s - self.ecc_sin * c);
        (node * libm::cos(v) + pole.cross(node) * libm::sin(v)) * r
    }

    fn at(&self, et: Et) -> Vec3 {
        let days = et.0 / constants::SECONDS_PER_DAY;
        let l = libm::fmod(self.longitude_deg + self.rate_deg * days, 360.0) * DEG_TO_RAD;
        self.at_longitude(days, l)
    }
}

/// Unit vectors to the pole at (α, δ) and to the ascending node of its equator on the ICRF
/// equator, at α + 90°.
fn pole_and_node(ra: f64, dec: f64) -> (Vec3, Vec3) {
    let pole = Vec3::new(
        libm::cos(dec) * libm::cos(ra),
        libm::cos(dec) * libm::sin(ra),
        libm::sin(dec),
    );
    (pole, Vec3::new(-libm::sin(ra), libm::cos(ra), 0.0))
}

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
            if let Some(m) = body.moon_orbit() {
                return Ok(position(m.parent, et)? + equatorial_to_ecliptic(m.at(et)));
            }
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

/// What a list of bodies tells of one.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Facts {
    /// Gravity at the equator, m/s²: GM over the square of the equatorial radius, without what the rotation takes away.
    /// Of the Sun and the giant planets at the height where their radius is measured.
    pub gravity: f64,
    /// Time of one turn against the stars; negative: backwards.
    pub turn: Seconds,
    /// Time of one orbit round its [`SceneBody::parent`]; nothing for the Sun.
    pub orbit: Option<Seconds>,
}

/// GM of every body alone, km³/s², in the order of [`SceneBody`]. JPL DE440 and the satellite ephemerides JUP365, SAT441,
/// URA111 and NEP097.
const MASSES: [f64; 17] = [
    132_712_440_041.279_4, // Sun
    22_031.868_551,
    324_858.592,
    398_600.435_507,
    4_902.800_118, // Moon
    42_828.373_62,
    126_686_531.9,
    37_931_206.23,
    5_793_951.256,
    6_835_099.97,
    5_959.915_5, // Io
    3_202.712_1,
    9_887.832_8,
    7_179.283_4,
    8_978.137_1, // Titan
    226.943_7,
    1_428.495_5,
];

/// Gravity, turn and orbit of a body.
#[must_use]
pub fn facts(body: SceneBody) -> Facts {
    let Figure {
        equatorial_radius: r,
        w_rate_deg,
        ..
    } = body.figure();
    let day = |deg: f64| Seconds(360.0 / deg * constants::SECONDS_PER_DAY);
    let orbit = match body {
        SceneBody::Sun => None,
        SceneBody::Earth => AnalyticEphemeris
            .sidereal_period(Body::EarthMoonBarycenter)
            .ok(),
        SceneBody::Moon => Some(SIDEREAL_MONTH),
        _ => body
            .moon_orbit()
            .map(|m| day(m.rate_deg))
            .or_else(|| AnalyticEphemeris.sidereal_period(body.planet()?).ok()),
    };
    Facts {
        gravity: MASSES[body as usize] * 1e9 / (r.0 * r.0),
        // The large moons turn one face to their planet.
        turn: body
            .moon_orbit()
            .map_or_else(|| day(w_rate_deg), |m| day(m.rate_deg)),
        orbit,
    }
}

/// How far it is from a place of the scene to the surface of every body, and how long light needs for it, in the order of
/// [`SceneBody::ALL`]. Bodies count as balls with their equatorial radius; on one of them it is 0.
///
/// # Errors
/// [`EphemerisError`] outside 1800–2050.
pub fn ways(from: Vec3, et: Et) -> Result<Vec<(SceneBody, Meters, Seconds)>, EphemerisError> {
    SceneBody::ALL
        .iter()
        .map(|&b| {
            let far = ((position(b, et)? - from).norm() - b.figure().equatorial_radius.0).max(0.0);
            Ok((b, Meters(far), Seconds(far / constants::C)))
        })
        .collect()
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
    let days = et.0 / constants::SECONDS_PER_DAY;
    if let Some(m) = body.moon_orbit() {
        // Bound rotation: longitude 0 faces the planet.
        let (pole, _) = m.pole_and_node(days);
        let r = m.at(et);
        return Orientation {
            pole: equatorial_to_ecliptic(pole),
            prime_meridian: equatorial_to_ecliptic(-r / r.norm()),
        };
    }
    let f = body.figure();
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
    let (pole, node) = pole_and_node(ra, dec);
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
/// it. Moons of the giant planets: the same relative to their planet
/// ([`SceneBody::parent`]). Earth: the ellipse of the Earth–Moon barycentre. Sun: empty.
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
            if let Some(m) = body.moon_orbit() {
                let days = et.0 / constants::SECONDS_PER_DAY;
                #[allow(clippy::cast_precision_loss)] // n is a few hundred
                let at = |i: usize| (i % n) as f64 / n as f64 * 2.0 * constants::PI;
                return Ok((0..=n)
                    .map(|i| equatorial_to_ecliptic(m.at_longitude(days, at(i))))
                    .collect());
            }
            let planet = body.planet().expect("every other body is a planet");
            AnalyticEphemeris.orbit_ellipse(planet, et, n)
        }
    }
}
