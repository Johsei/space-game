//! Ephemerides: positions of solar-system bodies "on rails".
//!
//! * Frame: heliocentric (Sun centre), equatorial ICRF/J2000.
//! * Units: metres, metres per second.
//! * Time:  [`Et`], TDB seconds since J2000.

use core::fmt;

use crate::constants::{self, DEG_TO_RAD};
use crate::time::jd_tdb_to_et;
use crate::units::{Et, Meters, Radians, Seconds};
use crate::vec3::{StateVector, Vec3};

/// Solar-system bodies by NAIF ID. Barycentres (1..=8) for planets with moons.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub enum Body {
    /// The Sun (NAIF 10).
    Sun,
    /// Mercury barycentre (NAIF 1).
    Mercury,
    /// Venus barycentre (NAIF 2).
    Venus,
    /// Earth-Moon barycentre (NAIF 3). Called "earth" in user-facing names.
    EarthMoonBarycenter,
    /// Mars barycentre (NAIF 4).
    Mars,
    /// Jupiter barycentre (NAIF 5).
    Jupiter,
    /// Saturn barycentre (NAIF 6).
    Saturn,
    /// Uranus barycentre (NAIF 7).
    Uranus,
    /// Neptune barycentre (NAIF 8).
    Neptune,
}

const NAMES: [(Body, &str); 9] = [
    (Body::Sun, "sun"),
    (Body::Mercury, "mercury"),
    (Body::Venus, "venus"),
    (Body::EarthMoonBarycenter, "earth"),
    (Body::Mars, "mars"),
    (Body::Jupiter, "jupiter"),
    (Body::Saturn, "saturn"),
    (Body::Uranus, "uranus"),
    (Body::Neptune, "neptune"),
];

impl Body {
    /// The eight planets (barycentres), inner to outer.
    pub const PLANETS: [Self; 8] = [
        Self::Mercury,
        Self::Venus,
        Self::EarthMoonBarycenter,
        Self::Mars,
        Self::Jupiter,
        Self::Saturn,
        Self::Uranus,
        Self::Neptune,
    ];

    /// NAIF ID.
    #[must_use]
    pub const fn naif_id(self) -> i32 {
        match self {
            Self::Sun => 10,
            Self::Mercury => 1,
            Self::Venus => 2,
            Self::EarthMoonBarycenter => 3,
            Self::Mars => 4,
            Self::Jupiter => 5,
            Self::Saturn => 6,
            Self::Uranus => 7,
            Self::Neptune => 8,
        }
    }

    /// Body for a NAIF ID, if the core knows it.
    #[must_use]
    pub fn from_naif_id(id: i32) -> Option<Self> {
        NAMES.iter().map(|&(b, _)| b).find(|b| b.naif_id() == id)
    }

    /// Body for a user-facing name (case-insensitive, e.g. "Mars", "earth").
    #[must_use]
    pub fn from_name(name: &str) -> Option<Self> {
        NAMES
            .iter()
            .find(|(_, n)| n.eq_ignore_ascii_case(name))
            .map(|&(b, _)| b)
    }

    /// User-facing lower-case name.
    #[must_use]
    pub fn name(self) -> &'static str {
        NAMES
            .iter()
            .find(|(b, _)| *b == self)
            .map_or("unknown", |&(_, n)| n)
    }
}

/// Why an ephemeris could not deliver a state.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum EphemerisError {
    /// The analytic ephemeris is only valid 1800–2050.
    AnalyticOutOfRange,
    /// The analytic ephemeris has no elements for this body (e.g. moons).
    AnalyticUnsupportedBody,
    /// The time lies outside the Chebyshev segments of the body.
    ChebyshevOutOfRange,
}

impl fmt::Display for EphemerisError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match self {
            Self::AnalyticOutOfRange => "AnalyticEphemeris: et outside 1800-2050",
            Self::AnalyticUnsupportedBody => "AnalyticEphemeris: body not supported",
            Self::ChebyshevOutOfRange => "ChebyshevBody: time outside coverage",
        })
    }
}

impl std::error::Error for EphemerisError {}

/// Source of heliocentric states.
pub trait Ephemeris {
    /// Heliocentric state of `body` at `et`. Errors outside the valid span.
    ///
    /// # Errors
    /// [`EphemerisError`] if `et` is outside the valid span or the body is unknown to the source.
    fn state(&self, body: Body, et: Et) -> Result<StateVector, EphemerisError>;

    /// Start of the valid span.
    fn valid_from(&self) -> Et;

    /// End of the valid span.
    fn valid_until(&self) -> Et;
}

/// Keplerian elements at J2000 and rates per Julian century.
/// a [au], e [-], I [deg], L mean longitude [deg], varpi longitude of perihelion [deg],
/// Omega longitude of ascending node [deg].
struct Elements {
    a: f64,
    a_dot: f64,
    e: f64,
    e_dot: f64,
    i: f64,
    i_dot: f64,
    l: f64,
    l_dot: f64,
    varpi: f64,
    varpi_dot: f64,
    node: f64,
    node_dot: f64,
}

#[rustfmt::skip]
#[allow(clippy::too_many_arguments)] // one argument per column of JPL's table
const fn el(a: f64, a_dot: f64, e: f64, e_dot: f64, i: f64, i_dot: f64, l: f64, l_dot: f64,
            varpi: f64, varpi_dot: f64, node: f64, node_dot: f64) -> Elements {
    Elements { a, a_dot, e, e_dot, i, i_dot, l, l_dot, varpi, varpi_dot, node, node_dot }
}

/// From <https://ssd.jpl.nasa.gov/planets/approx_pos.html> (Table 1, 1800 AD - 2050 AD),
/// in the order of [`Body::PLANETS`].
#[rustfmt::skip]
const TABLE1: [Elements; 8] = [
    // Mercury
    el(0.387_099_27, 0.000_000_37, 0.205_635_93, 0.000_019_06, 7.004_979_02, -0.005_947_49,
       252.250_323_50, 149_472.674_111_75, 77.457_796_28, 0.160_476_89, 48.330_765_93, -0.125_340_81),
    // Venus
    el(0.723_335_66, 0.000_003_90, 0.006_776_72, -0.000_041_07, 3.394_676_05, -0.000_788_90,
       181.979_099_50, 58_517.815_387_29, 131.602_467_18, 0.002_683_29, 76.679_842_55, -0.277_694_18),
    // Earth-Moon barycentre
    el(1.000_002_61, 0.000_005_62, 0.016_711_23, -0.000_043_92, -0.000_015_31, -0.012_946_68,
       100.464_571_66, 35_999.372_449_81, 102.937_681_93, 0.323_273_64, 0.0, 0.0),
    // Mars
    el(1.523_710_34, 0.000_018_47, 0.093_394_10, 0.000_078_82, 1.849_691_42, -0.008_131_31,
       -4.553_432_05, 19_140.302_684_99, -23.943_629_59, 0.444_410_88, 49.559_538_91, -0.292_573_43),
    // Jupiter
    el(5.202_887_00, -0.000_116_07, 0.048_386_24, -0.000_132_53, 1.304_396_95, -0.001_837_14,
       34.396_440_51, 3_034.746_127_75, 14.728_479_83, 0.212_526_68, 100.473_909_09, 0.204_691_06),
    // Saturn
    el(9.536_675_94, -0.001_250_60, 0.053_861_79, -0.000_509_91, 2.485_991_87, 0.001_936_09,
       49.954_244_23, 1_222.493_622_01, 92.598_878_31, -0.418_972_16, 113.662_424_48, -0.288_677_94),
    // Uranus
    el(19.189_164_64, -0.001_961_76, 0.047_257_44, -0.000_043_97, 0.772_637_83, -0.002_429_39,
       313.238_104_51, 428.482_027_85, 170.954_276_30, 0.408_052_81, 74.016_925_03, 0.042_405_89),
    // Neptune
    el(30.069_922_76, 0.000_262_91, 0.008_590_48, 0.000_051_05, 1.770_043_47, 0.000_353_72,
       -55.120_029_69, 218.459_453_25, 44.964_762_27, -0.322_414_64, 131.784_225_74, -0.005_086_64),
];

/// 1800-01-01 (TDB, rounded to the day; table validity is approximate anyway).
const VALID_FROM: Et = jd_tdb_to_et(2_378_496.5);
/// 2050-12-31 (TDB, rounded to the day).
const VALID_UNTIL: Et = jd_tdb_to_et(2_470_171.5);

/// JPL "Approximate Positions of the Planets", Table 1 (E. M. Standish).
///
/// Keplerian elements with linear rates, valid 1800 AD – 2050 AD. Accuracy: arcseconds to a
/// few arcminutes. Good enough for maps and planning, replaced by the SPICE-derived
/// Chebyshev ephemeris in AP-03. No moons.
///
/// Simplification: the velocity is the two-body velocity with the tabulated mean motion; the
/// slow drift of the elements is ignored there (< 0.01 % error).
#[derive(Clone, Copy, Debug, Default)]
pub struct AnalyticEphemeris;

impl AnalyticEphemeris {
    /// Heliocentric state in the ecliptic-of-J2000 frame (the elements' native frame).
    ///
    /// # Errors
    /// [`EphemerisError`] outside 1800–2050 or for bodies without elements.
    pub fn state_ecliptic(&self, body: Body, et: Et) -> Result<StateVector, EphemerisError> {
        if body == Body::Sun {
            return Ok(StateVector::default());
        }
        if et < VALID_FROM || et > VALID_UNTIL {
            return Err(EphemerisError::AnalyticOutOfRange);
        }
        let idx = Body::PLANETS
            .iter()
            .position(|&b| b == body)
            .ok_or(EphemerisError::AnalyticUnsupportedBody)?;
        let o = Osculating::at(&TABLE1[idx], et);
        let (a, e) = (o.a, o.e);

        let ecc_anom = solve_kepler(Radians(o.mean_anomaly), e).0;
        let cos_e = libm::cos(ecc_anom);
        let sin_e = libm::sin(ecc_anom);
        let sqrt_1me2 = (1.0 - e * e).sqrt();

        // Mean motion from the tabulated mean-longitude rate (rad/s).
        let n = o.n;
        let e_dot = n / (1.0 - e * cos_e);

        // Orbital plane: x towards perihelion.
        let xp = a * (cos_e - e);
        let yp = a * sqrt_1me2 * sin_e;
        let vxp = -a * sin_e * e_dot;
        let vyp = a * sqrt_1me2 * cos_e * e_dot;

        let rotate = |x: f64, y: f64| o.rotate(x, y);
        Ok(StateVector {
            r: rotate(xp, yp),
            v: rotate(vxp, vyp),
        })
    }
}

/// Osculating elements of [`TABLE1`] at one instant (SI, radians), and the rotation from the
/// orbital plane (x towards perihelion) to the ecliptic of J2000.
struct Osculating {
    a: f64,
    e: f64,
    mean_anomaly: f64,
    /// Mean motion from the tabulated mean-longitude rate, rad/s.
    n: f64,
    co: f64,
    so: f64,
    cn: f64,
    sn: f64,
    ci: f64,
    si: f64,
}

impl Osculating {
    fn at(el: &Elements, et: Et) -> Self {
        // Centuries since J2000 directly from et. Going through the Julian date
        // (~2.46e6 days) would quantise time to ~50 microseconds, i.e. ~1 m of Mars motion.
        let cy = et.0 / (constants::DAYS_PER_JULIAN_CENTURY * constants::SECONDS_PER_DAY);

        let a = (el.a + el.a_dot * cy) * constants::AU;
        let e = el.e + el.e_dot * cy;
        let inc = (el.i + el.i_dot * cy) * DEG_TO_RAD;
        let l = (el.l + el.l_dot * cy) * DEG_TO_RAD;
        let varpi = (el.varpi + el.varpi_dot * cy) * DEG_TO_RAD;
        let node = (el.node + el.node_dot * cy) * DEG_TO_RAD;
        let omega = varpi - node; // argument of perihelion
        let n = el.l_dot * DEG_TO_RAD
            / (constants::DAYS_PER_JULIAN_CENTURY * constants::SECONDS_PER_DAY);
        Self {
            a,
            e,
            mean_anomaly: l - varpi,
            n,
            co: libm::cos(omega),
            so: libm::sin(omega),
            cn: libm::cos(node),
            sn: libm::sin(node),
            ci: libm::cos(inc),
            si: libm::sin(inc),
        }
    }

    fn rotate(&self, x: f64, y: f64) -> Vec3 {
        let Self {
            co,
            so,
            cn,
            sn,
            ci,
            si,
            ..
        } = *self;
        Vec3::new(
            (co * cn - so * sn * ci) * x + (-so * cn - co * sn * ci) * y,
            (co * sn + so * cn * ci) * x + (-so * sn + co * cn * ci) * y,
            (so * si) * x + (co * si) * y,
        )
    }
}

impl AnalyticEphemeris {
    /// The orbit of a planet as a closed polyline: the Kepler ellipse of the osculating
    /// elements at `et`, heliocentric, ecliptic of J2000, m. `samples` points evenly spaced in
    /// eccentric anomaly (denser where the orbit curves most), the first point repeated at the
    /// end. For maps only: the real path drifts slowly away from the ellipse (the elements
    /// change by their rates), which is far below what a map shows.
    ///
    /// Works for any `et`, also outside the 1800–2050 span of positions: the line is a shape,
    /// not a prediction.
    ///
    /// # Errors
    /// [`EphemerisError::AnalyticUnsupportedBody`] for the Sun.
    pub fn orbit_ellipse(
        &self,
        body: Body,
        et: Et,
        samples: usize,
    ) -> Result<Vec<Vec3>, EphemerisError> {
        let idx = Body::PLANETS
            .iter()
            .position(|&b| b == body)
            .ok_or(EphemerisError::AnalyticUnsupportedBody)?;
        let o = Osculating::at(&TABLE1[idx], et);
        let n = samples.max(3);
        let b = o.a * (1.0 - o.e * o.e).sqrt();
        #[allow(clippy::cast_precision_loss)] // n is a few hundred
        let points = (0..=n)
            .map(|i| {
                let ecc = 2.0 * constants::PI * (i % n) as f64 / n as f64;
                o.rotate(o.a * (libm::cos(ecc) - o.e), b * libm::sin(ecc))
            })
            .collect();
        Ok(points)
    }

    /// Sidereal orbital period from the tabulated mean-longitude rate.
    ///
    /// # Errors
    /// [`EphemerisError::AnalyticUnsupportedBody`] for the Sun.
    pub fn sidereal_period(&self, body: Body) -> Result<Seconds, EphemerisError> {
        let idx = Body::PLANETS
            .iter()
            .position(|&b| b == body)
            .ok_or(EphemerisError::AnalyticUnsupportedBody)?;
        Ok(Seconds(
            360.0 / TABLE1[idx].l_dot
                * constants::DAYS_PER_JULIAN_CENTURY
                * constants::SECONDS_PER_DAY,
        ))
    }
}

impl Ephemeris for AnalyticEphemeris {
    fn state(&self, body: Body, et: Et) -> Result<StateVector, EphemerisError> {
        let ecl = self.state_ecliptic(body, et)?;
        Ok(StateVector {
            r: ecliptic_to_equatorial(ecl.r),
            v: ecliptic_to_equatorial(ecl.v),
        })
    }

    fn valid_from(&self) -> Et {
        VALID_FROM
    }

    fn valid_until(&self) -> Et {
        VALID_UNTIL
    }
}

/// Rotation ecliptic-of-J2000 → equatorial ICRF.
#[must_use]
pub fn ecliptic_to_equatorial(v: Vec3) -> Vec3 {
    let c = libm::cos(constants::OBLIQUITY_J2000);
    let s = libm::sin(constants::OBLIQUITY_J2000);
    Vec3::new(v.x, c * v.y - s * v.z, s * v.y + c * v.z)
}

/// Rotation equatorial ICRF → ecliptic-of-J2000.
#[must_use]
pub fn equatorial_to_ecliptic(v: Vec3) -> Vec3 {
    let c = libm::cos(constants::OBLIQUITY_J2000);
    let s = libm::sin(constants::OBLIQUITY_J2000);
    Vec3::new(v.x, c * v.y + s * v.z, -s * v.y + c * v.z)
}

/// Wrap an angle to [-π, π).
fn wrap_pi(x: f64) -> f64 {
    let mut x = libm::fmod(x + constants::PI, 2.0 * constants::PI);
    if x < 0.0 {
        x += 2.0 * constants::PI;
    }
    x - constants::PI
}

/// Solve Kepler's equation M = E − e·sin E for the eccentric anomaly E.
/// Newton iteration with a fixed cap of 30 steps for determinism.
#[must_use]
pub fn solve_kepler(mean_anomaly: Radians, eccentricity: f64) -> Radians {
    let m = wrap_pi(mean_anomaly.0);
    let mut e_anom = if eccentricity < 0.8 {
        m
    } else if m < 0.0 {
        -constants::PI
    } else {
        constants::PI
    };
    for _ in 0..30 {
        let f = e_anom - eccentricity * libm::sin(e_anom) - m;
        let fp = 1.0 - eccentricity * libm::cos(e_anom);
        let step = f / fp;
        e_anom -= step;
        if step.abs() < 1e-15 {
            break;
        }
    }
    Radians(e_anom)
}

/// Distance between two bodies at the same `et` (geometric, no light-time correction).
///
/// # Errors
/// [`EphemerisError`] if the ephemeris has no state for one of the bodies.
pub fn distance_between(
    eph: &impl Ephemeris,
    a: Body,
    b: Body,
    et: Et,
) -> Result<Meters, EphemerisError> {
    Ok(eph.state(a, et)?.distance_to(&eph.state(b, et)?))
}

/// Heliocentric state in the ecliptic-of-J2000 frame, from any ephemeris. For maps: the x-y
/// plane is the ecliptic, x points to the vernal equinox of J2000.
///
/// # Errors
/// [`EphemerisError`] if the ephemeris has no state for the body.
pub fn state_ecliptic(
    eph: &impl Ephemeris,
    body: Body,
    et: Et,
) -> Result<StateVector, EphemerisError> {
    let s = eph.state(body, et)?;
    Ok(StateVector {
        r: equatorial_to_ecliptic(s.r),
        v: equatorial_to_ecliptic(s.v),
    })
}
