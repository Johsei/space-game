//! Geocentric position of the Moon after Meeus, *Astronomical Algorithms* (2nd ed.), ch. 47.
//!
//! The abridged ELP-2000/82 theory of the book: 60 periodic terms for longitude and distance,
//! 60 for latitude. Meeus quotes an accuracy of about 10" in longitude and 4" in latitude.
//! The series gives coordinates referred to the mean ecliptic and equinox of date (no
//! nutation). They are rotated to the ecliptic of J2000 with the precession angles of Meeus
//! ch. 21 (eq. 21.5, Lieske 1977) and then to the equatorial ICRF/J2000 frame of the core.
//!
//! Coefficients transcribed from Meeus tables 47.A and 47.B (via the MIT-licensed port
//! `github.com/soniakeys/meeus`, `moonposition.go`), checked against example 47.a of the
//! book and the Horizons golden test (`core/tests/moon.rs`).
//!
//! Simplification: the velocity is the central difference of the position over ±30 s. Its
//! truncation error is below 1 mm/s (lunar acceleration ~3 mm/s², jerk tiny).

use crate::constants::{self, ARCSEC_TO_RAD, DEG_TO_RAD};
use crate::ephemeris::ecliptic_to_equatorial;
use crate::units::{Et, Radians, Seconds};
use crate::vec3::{StateVector, Vec3};

/// Geocentric ecliptic coordinates of the Moon, mean equinox of date (Meeus ch. 47).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct MoonEclipticOfDate {
    /// Ecliptic longitude λ.
    pub longitude: Radians,
    /// Ecliptic latitude β.
    pub latitude: Radians,
    /// Distance between the centres of Earth and Moon, m.
    pub distance: f64,
}

/// Horner evaluation, coefficients in ascending powers.
fn horner(t: f64, c: &[f64]) -> f64 {
    c.iter().rev().fold(0.0, |acc, &k| acc * t + k)
}

/// Julian centuries since J2000 (TDB). Meeus uses TT; TDB - TT < 2 ms is irrelevant here.
fn centuries(et: Et) -> f64 {
    et.0 / (constants::DAYS_PER_JULIAN_CENTURY * constants::SECONDS_PER_DAY)
}

/// Geocentric ecliptic longitude, latitude and distance of the Moon referred to the mean
/// equinox of date (Meeus eq. 47.1-47.6 and tables 47.A/B).
#[must_use]
pub fn ecliptic_of_date(et: Et) -> MoonEclipticOfDate {
    let t = centuries(et);
    let d = DEG_TO_RAD;
    // Mean longitude, mean elongation, mean anomalies of Sun and Moon, argument of latitude.
    let l1 = horner(
        t,
        &[
            218.316_447_7,
            481_267.881_234_21,
            -0.001_578_6,
            1.0 / 538_841.0,
            -1.0 / 65_194_000.0,
        ],
    ) * d;
    let el = horner(
        t,
        &[
            297.850_192_1,
            445_267.111_403_4,
            -0.001_881_9,
            1.0 / 545_868.0,
            -1.0 / 113_065_000.0,
        ],
    ) * d;
    let m = horner(
        t,
        &[
            357.529_109_2,
            35_999.050_290_9,
            -0.000_153_5,
            1.0 / 24_490_000.0,
        ],
    ) * d;
    let m1 = horner(
        t,
        &[
            134.963_396_4,
            477_198.867_505_5,
            0.008_741_4,
            1.0 / 69_699.0,
            -1.0 / 14_712_000.0,
        ],
    ) * d;
    let f = horner(
        t,
        &[
            93.272_095,
            483_202.017_523_3,
            -0.003_653_9,
            -1.0 / 3_526_000.0,
            1.0 / 863_310_000.0,
        ],
    ) * d;
    let a1 = (119.75 + 131.849 * t) * d;
    let a2 = (53.09 + 479_264.29 * t) * d;
    let a3 = (313.45 + 481_266.484 * t) * d;
    // Eccentricity of the Earth's orbit (eq. 47.6): terms with M are multiplied by E or E².
    let e = horner(t, &[1.0, -0.002_516, -0.000_007_4]);
    let e_factor = |m_mult: i32| match m_mult.abs() {
        0 => 1.0,
        1 => e,
        _ => e * e,
    };

    let mut sum_l = 3958.0 * libm::sin(a1) + 1962.0 * libm::sin(l1 - f) + 318.0 * libm::sin(a2);
    let mut sum_r = 0.0;
    let mut sum_b = -2235.0 * libm::sin(l1)
        + 382.0 * libm::sin(a3)
        + 175.0 * libm::sin(a1 - f)
        + 175.0 * libm::sin(a1 + f)
        + 127.0 * libm::sin(l1 - m1)
        - 115.0 * libm::sin(l1 + m1);
    for &[cd, cm, cm1, cf, sl, sr] in &TERMS_LR {
        let arg = f64::from(cd) * el + f64::from(cm) * m + f64::from(cm1) * m1 + f64::from(cf) * f;
        let k = e_factor(cm);
        sum_l += f64::from(sl) * k * libm::sin(arg);
        sum_r += f64::from(sr) * k * libm::cos(arg);
    }
    for &[cd, cm, cm1, cf, sb] in &TERMS_B {
        let arg = f64::from(cd) * el + f64::from(cm) * m + f64::from(cm1) * m1 + f64::from(cf) * f;
        sum_b += f64::from(sb) * e_factor(cm) * libm::sin(arg);
    }
    MoonEclipticOfDate {
        longitude: Radians(wrap_two_pi(l1 + sum_l * 1e-6 * d)),
        latitude: Radians(sum_b * 1e-6 * d),
        // Σr is in units of 0.001 km.
        distance: (385_000.56 + sum_r * 1e-3) * 1e3,
    }
}

/// Wrap an angle to [0, 2π).
fn wrap_two_pi(x: f64) -> f64 {
    let tau = 2.0 * constants::PI;
    let r = libm::fmod(x, tau);
    if r < 0.0 { r + tau } else { r }
}

/// Rotate a vector from the mean ecliptic and equinox of date to the ecliptic of J2000.
///
/// Meeus eq. 21.5 with start epoch J2000 gives the rotation J2000 → date as
/// `R3(-(Π + p)) · R1(η) · R3(Π)` (frame rotations), with
/// η = 47.0029" t − 0.03302" t² + 0.000060" t³,
/// Π = 174.876384° − 869.8089" t + 0.03536" t²,
/// p = 5029.0966" t + 1.11113" t² − 0.000006" t³ (t in Julian centuries since J2000).
/// This function applies the inverse.
#[must_use]
pub fn ecliptic_of_date_to_j2000(v: Vec3, et: Et) -> Vec3 {
    let t = centuries(et);
    let eta = horner(t, &[0.0, 47.002_9, -0.033_02, 0.000_060]) * ARCSEC_TO_RAD;
    let pi = 174.876_384 * DEG_TO_RAD + horner(t, &[0.0, -869.808_9, 0.035_36]) * ARCSEC_TO_RAD;
    let p = horner(t, &[0.0, 5_029.096_6, 1.111_13, -0.000_006]) * ARCSEC_TO_RAD;
    // Inverse = R3(-Π) · R1(-η) · R3(Π + p), applied right to left.
    let v = rot_z(v, pi + p);
    let v = rot_x(v, -eta);
    rot_z(v, -pi)
}

/// Frame rotation about z by `a`: coordinates in a frame turned by +a.
fn rot_z(v: Vec3, a: f64) -> Vec3 {
    let (s, c) = (libm::sin(a), libm::cos(a));
    Vec3::new(c * v.x + s * v.y, -s * v.x + c * v.y, v.z)
}

/// Frame rotation about x by `a`.
fn rot_x(v: Vec3, a: f64) -> Vec3 {
    let (s, c) = (libm::sin(a), libm::cos(a));
    Vec3::new(v.x, c * v.y + s * v.z, -s * v.y + c * v.z)
}

/// Geocentric position of the Moon, equatorial ICRF/J2000, m.
#[must_use]
pub fn geocentric_position(et: Et) -> Vec3 {
    let m = ecliptic_of_date(et);
    let (sl, cl) = (libm::sin(m.longitude.0), libm::cos(m.longitude.0));
    let (sb, cb) = (libm::sin(m.latitude.0), libm::cos(m.latitude.0));
    let of_date = Vec3::new(m.distance * cb * cl, m.distance * cb * sl, m.distance * sb);
    ecliptic_to_equatorial(ecliptic_of_date_to_j2000(of_date, et))
}

/// Half step of the central difference for the velocity.
const VELOCITY_HALF_STEP: Seconds = Seconds(30.0);

/// Geocentric state of the Moon, equatorial ICRF/J2000 (m, m/s).
#[must_use]
pub fn geocentric_state(et: Et) -> StateVector {
    let h = VELOCITY_HALF_STEP;
    let ahead = geocentric_position(et + h);
    let behind = geocentric_position(et - h);
    StateVector {
        r: geocentric_position(et),
        v: (ahead - behind) / (2.0 * h.0),
    }
}

// Meeus table 47.A: multiples of D, M, M', F; coefficient of sin for Σl (1e-6 deg) and of
// cos for Σr (1e-3 km).
#[rustfmt::skip]
const TERMS_LR: [[i32; 6]; 60] = [
    [0, 0, 1, 0, 6288774, -20905355],
    [2, 0, -1, 0, 1274027, -3699111],
    [2, 0, 0, 0, 658314, -2955968],
    [0, 0, 2, 0, 213618, -569925],
    [0, 1, 0, 0, -185116, 48888],
    [0, 0, 0, 2, -114332, -3149],
    [2, 0, -2, 0, 58793, 246158],
    [2, -1, -1, 0, 57066, -152138],
    [2, 0, 1, 0, 53322, -170733],
    [2, -1, 0, 0, 45758, -204586],
    [0, 1, -1, 0, -40923, -129620],
    [1, 0, 0, 0, -34720, 108743],
    [0, 1, 1, 0, -30383, 104755],
    [2, 0, 0, -2, 15327, 10321],
    [0, 0, 1, 2, -12528, 0],
    [0, 0, 1, -2, 10980, 79661],
    [4, 0, -1, 0, 10675, -34782],
    [0, 0, 3, 0, 10034, -23210],
    [4, 0, -2, 0, 8548, -21636],
    [2, 1, -1, 0, -7888, 24208],
    [2, 1, 0, 0, -6766, 30824],
    [1, 0, -1, 0, -5163, -8379],
    [1, 1, 0, 0, 4987, -16675],
    [2, -1, 1, 0, 4036, -12831],
    [2, 0, 2, 0, 3994, -10445],
    [4, 0, 0, 0, 3861, -11650],
    [2, 0, -3, 0, 3665, 14403],
    [0, 1, -2, 0, -2689, -7003],
    [2, 0, -1, 2, -2602, 0],
    [2, -1, -2, 0, 2390, 10056],
    [1, 0, 1, 0, -2348, 6322],
    [2, -2, 0, 0, 2236, -9884],
    [0, 1, 2, 0, -2120, 5751],
    [0, 2, 0, 0, -2069, 0],
    [2, -2, -1, 0, 2048, -4950],
    [2, 0, 1, -2, -1773, 4130],
    [2, 0, 0, 2, -1595, 0],
    [4, -1, -1, 0, 1215, -3958],
    [0, 0, 2, 2, -1110, 0],
    [3, 0, -1, 0, -892, 3258],
    [2, 1, 1, 0, -810, 2616],
    [4, -1, -2, 0, 759, -1897],
    [0, 2, -1, 0, -713, -2117],
    [2, 2, -1, 0, -700, 2354],
    [2, 1, -2, 0, 691, 0],
    [2, -1, 0, -2, 596, 0],
    [4, 0, 1, 0, 549, -1423],
    [0, 0, 4, 0, 537, -1117],
    [4, -1, 0, 0, 520, -1571],
    [1, 0, -2, 0, -487, -1739],
    [2, 1, 0, -2, -399, 0],
    [0, 0, 2, -2, -381, -4421],
    [1, 1, 1, 0, 351, 0],
    [3, 0, -2, 0, -340, 0],
    [4, 0, -3, 0, 330, 0],
    [2, -1, 2, 0, 327, 0],
    [0, 2, 1, 0, -323, 1165],
    [1, 1, -1, 0, 299, 0],
    [2, 0, 3, 0, 294, 0],
    [2, 0, -1, -2, 0, 8752],
];
// Meeus table 47.B: multiples of D, M, M', F; coefficient of sin for Σb (1e-6 deg).
#[rustfmt::skip]
const TERMS_B: [[i32; 5]; 60] = [
    [0, 0, 0, 1, 5128122],
    [0, 0, 1, 1, 280602],
    [0, 0, 1, -1, 277693],
    [2, 0, 0, -1, 173237],
    [2, 0, -1, 1, 55413],
    [2, 0, -1, -1, 46271],
    [2, 0, 0, 1, 32573],
    [0, 0, 2, 1, 17198],
    [2, 0, 1, -1, 9266],
    [0, 0, 2, -1, 8822],
    [2, -1, 0, -1, 8216],
    [2, 0, -2, -1, 4324],
    [2, 0, 1, 1, 4200],
    [2, 1, 0, -1, -3359],
    [2, -1, -1, 1, 2463],
    [2, -1, 0, 1, 2211],
    [2, -1, -1, -1, 2065],
    [0, 1, -1, -1, -1870],
    [4, 0, -1, -1, 1828],
    [0, 1, 0, 1, -1794],
    [0, 0, 0, 3, -1749],
    [0, 1, -1, 1, -1565],
    [1, 0, 0, 1, -1491],
    [0, 1, 1, 1, -1475],
    [0, 1, 1, -1, -1410],
    [0, 1, 0, -1, -1344],
    [1, 0, 0, -1, -1335],
    [0, 0, 3, 1, 1107],
    [4, 0, 0, -1, 1021],
    [4, 0, -1, 1, 833],
    [0, 0, 1, -3, 777],
    [4, 0, -2, 1, 671],
    [2, 0, 0, -3, 607],
    [2, 0, 2, -1, 596],
    [2, -1, 1, -1, 491],
    [2, 0, -2, 1, -451],
    [0, 0, 3, -1, 439],
    [2, 0, 2, 1, 422],
    [2, 0, -3, -1, 421],
    [2, 1, -1, 1, -366],
    [2, 1, 0, 1, -351],
    [4, 0, 0, 1, 331],
    [2, -1, 1, 1, 315],
    [2, -2, 0, -1, 302],
    [0, 0, 1, 3, -283],
    [2, 1, 1, -1, -229],
    [1, 1, 0, -1, 223],
    [1, 1, 0, 1, 223],
    [0, 1, -2, -1, -220],
    [2, 1, -1, -1, -220],
    [1, 0, 1, 1, -185],
    [2, -1, -2, -1, 181],
    [0, 1, 2, 1, -177],
    [4, 0, -2, -1, 176],
    [4, -1, -1, -1, 166],
    [1, 0, 1, -1, -164],
    [4, 0, 1, -1, 132],
    [1, 0, -1, -1, -119],
    [4, -1, 0, -1, 115],
    [2, -2, 0, 1, 107],
];
