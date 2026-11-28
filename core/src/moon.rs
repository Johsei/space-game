//! Geocentric position of the Moon, analytic: Meeus, *Astronomical Algorithms* (2nd ed.,
//! 1998), chapter 47, the truncated ELP-2000/82 series (60 terms each for longitude and
//! distance, 60 for latitude).
//!
//! Meeus gives the accuracy of the series as about 10" in longitude and 4" in latitude
//! (compared with the full ELP-2000/82). The distance error is not quoted; the largest
//! omitted terms are of the order of 0.1-1 km.
//!
//! The series gives the geometric position referred to the mean ecliptic and equinox of the
//! date (no nutation, no aberration). It is precessed to the ecliptic of J2000 (Meeus 21.5,
//! rigorous ecliptic precession) and rotated to the equatorial ICRF/J2000 frame, the axes
//! of the frame "Revier Erde" (`crate::region`). The frame bias between the J2000 mean
//! equator/equinox and ICRF (< 0.03") is neglected.
//!
//! The velocity is the central difference of the position over ±60 s (the series has no
//! velocity terms). The truncation error of this difference is far below a mm/s.
//!
//! Time argument: TDB (Meeus' TD); TT-TDB (< 2 ms) does not matter at this accuracy.

use crate::constants::{DAYS_PER_JULIAN_CENTURY, DEG_TO_RAD, SECONDS_PER_DAY};
use crate::ephemeris::ecliptic_to_equatorial;
use crate::units::{Et, Meters, Radians, Seconds};
use crate::vec3::{StateVector, Vec3};

/// Geocentric ecliptic coordinates of the Moon referred to the mean equinox of the date.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct MoonOfDate {
    /// Ecliptic longitude λ, in [0, 2π).
    pub longitude: Radians,
    /// Ecliptic latitude β.
    pub latitude: Radians,
    /// Distance between the centres of Earth and Moon.
    pub distance: Meters,
}

/// Table 47.A: multiples of D, M, M', F; Σl in 1e-6 deg; Σr in 1e-3 km.
#[rustfmt::skip]
const TABLE_LR: [(i8, i8, i8, i8, f64, f64); 60] = [
    (0, 0, 1, 0, 6_288_774.0, -20_905_355.0),
    (2, 0, -1, 0, 1_274_027.0, -3_699_111.0),
    (2, 0, 0, 0, 658_314.0, -2_955_968.0),
    (0, 0, 2, 0, 213_618.0, -569_925.0),
    (0, 1, 0, 0, -185_116.0, 48_888.0),
    (0, 0, 0, 2, -114_332.0, -3_149.0),
    (2, 0, -2, 0, 58_793.0, 246_158.0),
    (2, -1, -1, 0, 57_066.0, -152_138.0),
    (2, 0, 1, 0, 53_322.0, -170_733.0),
    (2, -1, 0, 0, 45_758.0, -204_586.0),
    (0, 1, -1, 0, -40_923.0, -129_620.0),
    (1, 0, 0, 0, -34_720.0, 108_743.0),
    (0, 1, 1, 0, -30_383.0, 104_755.0),
    (2, 0, 0, -2, 15_327.0, 10_321.0),
    (0, 0, 1, 2, -12_528.0, 0.0),
    (0, 0, 1, -2, 10_980.0, 79_661.0),
    (4, 0, -1, 0, 10_675.0, -34_782.0),
    (0, 0, 3, 0, 10_034.0, -23_210.0),
    (4, 0, -2, 0, 8_548.0, -21_636.0),
    (2, 1, -1, 0, -7_888.0, 24_208.0),
    (2, 1, 0, 0, -6_766.0, 30_824.0),
    (1, 0, -1, 0, -5_163.0, -8_379.0),
    (1, 1, 0, 0, 4_987.0, -16_675.0),
    (2, -1, 1, 0, 4_036.0, -12_831.0),
    (2, 0, 2, 0, 3_994.0, -10_445.0),
    (4, 0, 0, 0, 3_861.0, -11_650.0),
    (2, 0, -3, 0, 3_665.0, 14_403.0),
    (0, 1, -2, 0, -2_689.0, -7_003.0),
    (2, 0, -1, 2, -2_602.0, 0.0),
    (2, -1, -2, 0, 2_390.0, 10_056.0),
    (1, 0, 1, 0, -2_348.0, 6_322.0),
    (2, -2, 0, 0, 2_236.0, -9_884.0),
    (0, 1, 2, 0, -2_120.0, 5_751.0),
    (0, 2, 0, 0, -2_069.0, 0.0),
    (2, -2, -1, 0, 2_048.0, -4_950.0),
    (2, 0, 1, -2, -1_773.0, 4_130.0),
    (2, 0, 0, 2, -1_595.0, 0.0),
    (4, -1, -1, 0, 1_215.0, -3_958.0),
    (0, 0, 2, 2, -1_110.0, 0.0),
    (3, 0, -1, 0, -892.0, 3_258.0),
    (2, 1, 1, 0, -810.0, 2_616.0),
    (4, -1, -2, 0, 759.0, -1_897.0),
    (0, 2, -1, 0, -713.0, -2_117.0),
    (2, 2, -1, 0, -700.0, 2_354.0),
    (2, 1, -2, 0, 691.0, 0.0),
    (2, -1, 0, -2, 596.0, 0.0),
    (4, 0, 1, 0, 549.0, -1_423.0),
    (0, 0, 4, 0, 537.0, -1_117.0),
    (4, -1, 0, 0, 520.0, -1_571.0),
    (1, 0, -2, 0, -487.0, -1_739.0),
    (2, 1, 0, -2, -399.0, 0.0),
    (0, 0, 2, -2, -381.0, -4_421.0),
    (1, 1, 1, 0, 351.0, 0.0),
    (3, 0, -2, 0, -340.0, 0.0),
    (4, 0, -3, 0, 330.0, 0.0),
    (2, -1, 2, 0, 327.0, 0.0),
    (0, 2, 1, 0, -323.0, 1_165.0),
    (1, 1, -1, 0, 299.0, 0.0),
    (2, 0, 3, 0, 294.0, 0.0),
    (2, 0, -1, -2, 0.0, 8_752.0),
];

/// Table 47.B: multiples of D, M, M', F; Σb in 1e-6 deg.
#[rustfmt::skip]
const TABLE_B: [(i8, i8, i8, i8, f64); 60] = [
    (0, 0, 0, 1, 5_128_122.0),
    (0, 0, 1, 1, 280_602.0),
    (0, 0, 1, -1, 277_693.0),
    (2, 0, 0, -1, 173_237.0),
    (2, 0, -1, 1, 55_413.0),
    (2, 0, -1, -1, 46_271.0),
    (2, 0, 0, 1, 32_573.0),
    (0, 0, 2, 1, 17_198.0),
    (2, 0, 1, -1, 9_266.0),
    (0, 0, 2, -1, 8_822.0),
    (2, -1, 0, -1, 8_216.0),
    (2, 0, -2, -1, 4_324.0),
    (2, 0, 1, 1, 4_200.0),
    (2, 1, 0, -1, -3_359.0),
    (2, -1, -1, 1, 2_463.0),
    (2, -1, 0, 1, 2_211.0),
    (2, -1, -1, -1, 2_065.0),
    (0, 1, -1, -1, -1_870.0),
    (4, 0, -1, -1, 1_828.0),
    (0, 1, 0, 1, -1_794.0),
    (0, 0, 0, 3, -1_749.0),
    (0, 1, -1, 1, -1_565.0),
    (1, 0, 0, 1, -1_491.0),
    (0, 1, 1, 1, -1_475.0),
    (0, 1, 1, -1, -1_410.0),
    (0, 1, 0, -1, -1_344.0),
    (1, 0, 0, -1, -1_335.0),
    (0, 0, 3, 1, 1_107.0),
    (4, 0, 0, -1, 1_021.0),
    (4, 0, -1, 1, 833.0),
    (0, 0, 1, -3, 777.0),
    (4, 0, -2, 1, 671.0),
    (2, 0, 0, -3, 607.0),
    (2, 0, 2, -1, 596.0),
    (2, -1, 1, -1, 491.0),
    (2, 0, -2, 1, -451.0),
    (0, 0, 3, -1, 439.0),
    (2, 0, 2, 1, 422.0),
    (2, 0, -3, -1, 421.0),
    (2, 1, -1, 1, -366.0),
    (2, 1, 0, 1, -351.0),
    (4, 0, 0, 1, 331.0),
    (2, -1, 1, 1, 315.0),
    (2, -2, 0, -1, 302.0),
    (0, 0, 1, 3, -283.0),
    (2, 1, 1, -1, -229.0),
    (1, 1, 0, -1, 223.0),
    (1, 1, 0, 1, 223.0),
    (0, 1, -2, -1, -220.0),
    (2, 1, -1, -1, -220.0),
    (1, 0, 1, 1, -185.0),
    (2, -1, -2, -1, 181.0),
    (0, 1, 2, 1, -177.0),
    (4, 0, -2, -1, 176.0),
    (4, -1, -1, -1, 166.0),
    (1, 0, 1, -1, -164.0),
    (4, 0, 1, -1, 132.0),
    (1, 0, -1, -1, -119.0),
    (4, -1, 0, -1, 115.0),
    (2, -2, 0, 1, 107.0),
];

/// Julian centuries (TDB) since J2000.
fn centuries(et: Et) -> f64 {
    et.0 / (DAYS_PER_JULIAN_CENTURY * SECONDS_PER_DAY)
}

/// Degrees reduced to [0, 360) before conversion, so the large polynomial values keep their
/// precision in the trigonometric functions.
fn deg(x: f64) -> f64 {
    let r = libm::fmod(x, 360.0);
    (if r < 0.0 { r + 360.0 } else { r }) * DEG_TO_RAD
}

/// Meeus 47: position of the Moon referred to the mean ecliptic and equinox of the date.
#[must_use]
pub fn moon_of_date(et: Et) -> MoonOfDate {
    let t = centuries(et);
    let t2 = t * t;
    let t3 = t2 * t;
    let t4 = t3 * t;
    // Fundamental arguments (47.1-47.5), degrees.
    let lp = 218.316_447_7 + 481_267.881_234_21 * t - 0.001_578_6 * t2 + t3 / 538_841.0
        - t4 / 65_194_000.0;
    let d = 297.850_192_1 + 445_267.111_403_4 * t - 0.001_881_9 * t2 + t3 / 545_868.0
        - t4 / 113_065_000.0;
    let m = 357.529_109_2 + 35_999.050_290_9 * t - 0.000_153_6 * t2 + t3 / 24_490_000.0;
    let mp = 134.963_396_4 + 477_198.867_505_5 * t + 0.008_741_4 * t2 + t3 / 69_699.0
        - t4 / 14_712_000.0;
    let f = 93.272_095_0 + 483_202.017_523_3 * t - 0.003_653_9 * t2 - t3 / 3_526_000.0
        + t4 / 863_310_000.0;
    let a1 = 119.75 + 131.849 * t;
    let a2 = 53.09 + 479_264.290 * t;
    let a3 = 313.45 + 481_266.484 * t;
    // Eccentricity of the Earth's orbit (47.6); terms with M are multiplied by E^|M|.
    let e = 1.0 - 0.002_516 * t - 0.000_007_4 * t2;
    let e_factor = |k: i8| match k.unsigned_abs() {
        0 => 1.0,
        1 => e,
        _ => e * e,
    };
    let (lp_r, d_r, m_r, mp_r, f_r) = (deg(lp), deg(d), deg(m), deg(mp), deg(f));
    let arg = |cd: i8, cm: i8, cmp: i8, cf: i8| {
        f64::from(cd) * d_r + f64::from(cm) * m_r + f64::from(cmp) * mp_r + f64::from(cf) * f_r
    };

    let mut sum_l = 0.0;
    let mut sum_r = 0.0;
    for &(cd, cm, cmp, cf, l, r) in &TABLE_LR {
        let a = arg(cd, cm, cmp, cf);
        let ef = e_factor(cm);
        sum_l += ef * l * libm::sin(a);
        sum_r += ef * r * libm::cos(a);
    }
    let mut sum_b = 0.0;
    for &(cd, cm, cmp, cf, b) in &TABLE_B {
        sum_b += e_factor(cm) * b * libm::sin(arg(cd, cm, cmp, cf));
    }
    // Additive terms (Venus, Jupiter, flattening of the Earth).
    sum_l +=
        3958.0 * libm::sin(deg(a1)) + 1962.0 * libm::sin(lp_r - f_r) + 318.0 * libm::sin(deg(a2));
    sum_b += -2235.0 * libm::sin(lp_r)
        + 382.0 * libm::sin(deg(a3))
        + 175.0 * libm::sin(deg(a1) - f_r)
        + 175.0 * libm::sin(deg(a1) + f_r)
        + 127.0 * libm::sin(lp_r - mp_r)
        - 115.0 * libm::sin(lp_r + mp_r);

    MoonOfDate {
        longitude: Radians(deg(lp + sum_l / 1e6)),
        latitude: Radians(sum_b / 1e6 * DEG_TO_RAD),
        distance: Meters((385_000.56 + sum_r / 1000.0) * 1000.0),
    }
}

/// Precession of ecliptic coordinates (Meeus 21.5, rigorous) from the ecliptic and equinox
/// of epoch `t0` to that of `t0 + dt` (both in Julian centuries since J2000).
fn precess_ecliptic(lon: f64, lat: f64, t0: f64, dt: f64) -> (f64, f64) {
    let arcsec = DEG_TO_RAD / 3600.0;
    let (tt, t) = (t0, dt);
    let eta = ((47.0029 - 0.066_03 * tt + 0.000_598 * tt * tt) * t
        + (-0.033_02 + 0.000_598 * tt) * t * t
        + 0.000_060 * t * t * t)
        * arcsec;
    let pi = 174.876_384 * DEG_TO_RAD + (3289.4789 * tt + 0.606_22 * tt * tt) * arcsec
        - ((869.8089 + 0.504_91 * tt) * t - 0.035_36 * t * t) * arcsec;
    let p = ((5029.0966 + 2.222_26 * tt - 0.000_042 * tt * tt) * t
        + (1.111_13 - 0.000_042 * tt) * t * t
        - 0.000_006 * t * t * t)
        * arcsec;
    let (se, ce) = (libm::sin(eta), libm::cos(eta));
    let (sb, cb) = (libm::sin(lat), libm::cos(lat));
    let (sl, cl) = (libm::sin(pi - lon), libm::cos(pi - lon));
    let a = ce * cb * sl - se * sb;
    let b = cb * cl;
    let c = ce * sb + se * cb * sl;
    (p + pi - libm::atan2(a, b), libm::asin(c.clamp(-1.0, 1.0)))
}

/// Geocentric position of the Moon in the equatorial ICRF/J2000 frame (frame "Revier Erde").
#[must_use]
pub fn moon_position(et: Et) -> Vec3 {
    let m = moon_of_date(et);
    let t = centuries(et);
    // From the ecliptic of date (epoch t) back to J2000 (interval -t).
    let (lon, lat) = precess_ecliptic(m.longitude.0, m.latitude.0, t, -t);
    let (sl, cl) = (libm::sin(lon), libm::cos(lon));
    let (sb, cb) = (libm::sin(lat), libm::cos(lat));
    let r = m.distance.0;
    ecliptic_to_equatorial(Vec3::new(r * cb * cl, r * cb * sl, r * sb))
}

/// Step of the central difference for the velocity.
const VELOCITY_STEP: Seconds = Seconds(60.0);

/// Geocentric state of the Moon in the frame "Revier Erde" (equatorial ICRF/J2000, Earth's
/// centre). Velocity from the central difference of the position over ±60 s.
#[must_use]
pub fn moon_state(et: Et) -> StateVector {
    let h = VELOCITY_STEP;
    let ahead = moon_position(et + h);
    let behind = moon_position(et - h);
    StateVector {
        r: moon_position(et),
        v: (ahead - behind) * (1.0 / (2.0 * h.0)),
    }
}
