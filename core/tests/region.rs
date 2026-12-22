//! Earth–Moon region (AP-12a): places. Expected values derived independently in
//! the comments (orbital mechanics by hand, the L1 force balance).

mod common;

use common::{assert_near, et_utc};
use sim::constants::{GM_EARTH, GM_MOON, OBLIQUITY_J2000, RAD_TO_DEG};
use sim::moon;
use sim::region::{Centre, Place, earth_rotation_angle, height, l1_gamma};
use sim::{Et, Seconds, Vec3};

fn depart() -> Et {
    et_utc(2027, 2, 19, 19, 30, 0.0)
}

/// Hochwacht: r = 6378.137 + 400 = 6778.137 km, v = sqrt(GM/r)
/// = sqrt(3.98600436e14 / 6.778137e6) = 7668.6 m/s, inclination 51.6°.
#[test]
fn hochwacht_is_a_circular_leo() {
    let s = Place::Hochwacht.state(depart());
    assert_near(s.r.norm(), 6_778_137.0, 1e-3);
    assert_near(s.v.norm(), 7_668.6, 0.1);
    assert_near(s.r.dot(s.v) / (s.r.norm() * s.v.norm()), 0.0, 1e-12);
    let h = s.r.cross(s.v);
    assert_near(libm::acos(h.z / h.norm()) * RAD_TO_DEG, 51.6, 1e-9);
    // Period 2π sqrt(r³/GM) = 5553.6 s: one period later the station is back.
    let period = 2.0
        * std::f64::consts::PI
        * (6_778_137.0_f64 * 6_778_137.0 * 6_778_137.0 / GM_EARTH).sqrt();
    assert_near(period, 5_553.6, 0.1);
    let later = Place::Hochwacht.state(depart() + Seconds(period));
    assert_near((later.r - s.r).norm(), 0.0, 1e-2);
}

/// Earth rotation angle at 2000-01-01 12:00 UT1 is 0.7790572732640 turns = 280.4606°
/// (IERS Conventions 2010, eq. 5.15). UTC 12:00 vs UT1 differs by 0.36 s here (0.0015°).
#[test]
fn earth_rotation_angle_at_j2000() {
    let era = earth_rotation_angle(et_utc(2000, 1, 1, 12, 0, 0.0));
    assert_near(era.0 * RAD_TO_DEG, 280.460_6, 0.002);
}

/// Ankerring: geostationary radius (GM/ω²)^(1/3) = 42,164.2 km in the equator plane, at
/// rotation angle + 10°.
#[test]
fn ankerring_is_geostationary_over_10_east() {
    let et = et_utc(2000, 1, 1, 12, 0, 0.0);
    let s = Place::Ankerring.state(et);
    assert_near(s.r.norm() / 1e3, 42_164.2, 0.1);
    assert_near(s.r.z, 0.0, 1e-6);
    assert_near(s.v.norm(), 3_074.7, 0.1); // ω r = 7.2921e-5 · 42,164.2 km
    let lon = libm::atan2(s.r.y, s.r.x) * RAD_TO_DEG;
    assert_near(libm::fmod(lon + 360.0, 360.0), 290.460_6, 0.002);
}

/// L1: in the co-rotating frame (unit distance and angular rate) gravity of Earth and Moon
/// and the centrifugal term cancel at distance 1 − γ from the Earth:
/// (1 − μ)/(1 − γ)² − μ/γ² = 1 − μ − γ. Known value γ ≈ 0.1509 (L1 ≈ 326,400 km from the
/// Earth at the mean distance 384,400 km).
#[test]
fn waage_sits_at_l1() {
    let mu = GM_MOON / (GM_EARTH + GM_MOON);
    let g = l1_gamma();
    assert_near(
        (1.0 - mu) / ((1.0 - g) * (1.0 - g)) - mu / (g * g),
        1.0 - mu - g,
        1e-12,
    );
    assert_near(g, 0.1509, 0.0005);
    let et = depart();
    let w = Place::Waage.state(et).r;
    let m = moon::geocentric_position(et);
    assert_near(w.norm() / m.norm(), 1.0 - g, 1e-12);
    assert_near(w.cross(m).norm() / (w.norm() * m.norm()), 0.0, 1e-12);
}

/// Selene: r = 1737.4 + 100 = 1837.4 km around the Moon, v = sqrt(4.9028e12 / 1.8374e6)
/// = 1633.5 m/s, orbit plane contains the ecliptic pole (normal = J2000 x axis).
#[test]
fn selene_is_a_polar_low_lunar_orbit() {
    let et = depart();
    let s = Place::Selene.state(et);
    let m = moon::geocentric_state(et);
    let (r, v) = (s.r - m.r, s.v - m.v);
    assert_near(r.norm(), 1_837_400.0, 1e-3);
    assert_near(v.norm(), (GM_MOON / 1_837_400.0).sqrt(), 1e-6);
    assert_near(v.norm(), 1_633.5, 0.1);
    let normal = r.cross(v);
    assert_near(normal.y.abs() + normal.z.abs(), 0.0, 1e-3 * normal.norm());
    let pole = Vec3::new(0.0, -libm::sin(OBLIQUITY_J2000), libm::cos(OBLIQUITY_J2000));
    assert_near(normal.dot(pole), 0.0, 1e-6 * normal.norm());
}

/// The orbit line starts at the station, closes, and stays in its plane; the periods are
/// 92.6 min (see above), one sidereal day (86,164 s) and for Selene
/// 2 pi sqrt((1837.4 km)^3 / GM_moon) = 7,067 s. Speeds sqrt(GM / r): 7,668.6 m/s at
/// 6,778.137 km, 3,074.7 m/s at 42,164 km, 1,633.5 m/s.
#[test]
fn orbits_of_the_places() {
    let et = depart();
    for (place, around, period, speed) in [
        (Place::Hochwacht, Centre::Earth, 5_553.6, 7_668.6),
        (Place::Ankerring, Centre::Earth, 86_164.1, 3_074.7),
        (Place::Selene, Centre::Moon, 7_067.0, 1_633.5),
    ] {
        let o = place.orbit(et, 90).expect("circles a body");
        assert_eq!(o.around, around);
        assert_near(o.period.0, period, 1.0);
        assert_near(o.speed.0, speed, 0.5);
        let centre = match around {
            Centre::Earth => Vec3::ZERO,
            Centre::Moon => moon::geocentric_position(et),
        };
        assert_eq!(o.points.len(), 91);
        assert_near((o.points[0] + centre - place.state(et).r).norm(), 0.0, 1.0);
        assert_near((o.points[90] - o.points[0]).norm(), 0.0, 1e-3);
        // A quarter turn later the station is where the line says (Selene: relative to the
        // Moon, which has moved on).
        let later = et + Seconds(o.period.0 / 3.0);
        let centre = match around {
            Centre::Earth => Vec3::ZERO,
            Centre::Moon => moon::geocentric_position(later),
        };
        let there = place.state(later).r - centre;
        // Ankerring's rotation angle and the finite steps leave a few km.
        assert_near((o.points[30] - there).norm() / there.norm(), 0.0, 1e-3);
    }
    assert!(Place::Waage.orbit(et, 90).is_none());
}

#[test]
fn heights_over_earth_and_moon() {
    let et = depart();
    let (c, h) = height(Place::Hochwacht.state(et).r, et);
    assert_eq!(c, Centre::Earth);
    assert_near(h.0, 400e3, 1e-3);
    let (c, h) = height(Place::Selene.state(et).r, et);
    assert_eq!(c, Centre::Moon);
    assert_near(h.0, 100e3, 1e-3);
    // Geostationary: 42,164 - 6,378 = 35,786 km.
    let (c, h) = height(Place::Ankerring.state(et).r, et);
    assert_eq!(c, Centre::Earth);
    assert_near(h.0, 35_786e3, 1e3);
}
