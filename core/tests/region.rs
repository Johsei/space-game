//! Frame "Revier Erde" and the places of the start region (AP-12a).
//! Expected values derived independently (formulas in the comments).

mod common;

use common::{assert_near, assert_rel, et_of};
use sim::constants::{AU, GM_EARTH, GM_MOON, PI, RAD_TO_DEG};
use sim::moon::moon_state;
use sim::places::{Place, earth_moon_l1_gamma, earth_rotation_angle, place_state};
use sim::region::{EarthRegionState, MOON_MASS_FRACTION, earth_heliocentric};
use sim::time::{UtcDateTime, utc_to_et};
use sim::{AnalyticEphemeris, Body, Ephemeris, Et, StateVector, Vec3};

const ET: Et = Et(8.5e8); // 2026-12-07, arbitrary

#[test]
fn earth_centre_is_offset_from_the_barycentre_by_the_moon() {
    // The Earth–Moon barycentre lies ~4 670 km from the Earth's centre: a · m_moon/(m_e+m_m)
    // = 384 400 km / 82.30 = 4 671 km at the mean distance (varies with the distance).
    let eph = AnalyticEphemeris;
    let earth = earth_heliocentric(&eph, ET).unwrap();
    let emb = eph.state(Body::EarthMoonBarycenter, ET).unwrap();
    let offset = (emb.r - earth.r).norm();
    assert!((4_400e3..4_950e3).contains(&offset), "offset {offset}");
    // The offset points towards the Moon.
    let moon = moon_state(ET).r;
    assert!((emb.r - earth.r).dot(moon) / (offset * moon.norm()) > 0.999_999);
    assert_near(earth.r.norm() / AU, 0.985, 0.01); // early December, near perihelion
}

#[test]
fn region_and_heliocentric_frames_convert_back_and_forth() {
    let eph = AnalyticEphemeris;
    let local = EarthRegionState(StateVector {
        r: Vec3::new(1e8, -2e8, 3e7),
        v: Vec3::new(500.0, 20.0, -7.0),
    });
    let helio = local.to_heliocentric(&eph, ET).unwrap();
    let back = EarthRegionState::from_heliocentric(helio, &eph, ET).unwrap();
    assert!((back.0.r - local.0.r).norm() < 1e-4);
    assert!((back.0.v - local.0.v).norm() < 1e-9);
    // The Earth's centre itself is the origin.
    let origin = EarthRegionState::default()
        .to_heliocentric(&eph, ET)
        .unwrap();
    assert_eq!(origin, earth_heliocentric(&eph, ET).unwrap());
}

#[test]
fn hochwacht_circular_low_earth_orbit() {
    // r = 6 378.137 + 400 km; v = sqrt(GM/r) = 7 668.6 m/s; T = 2π sqrt(r³/GM) = 5 553.6 s.
    let r = 6_778_137.0;
    let v = (GM_EARTH / r).sqrt();
    let period = 2.0 * PI * (r * r * r / GM_EARTH).sqrt();
    assert_near(v, 7_668.6, 0.1);
    assert_near(period / 60.0, 92.56, 0.01);
    let s = place_state(Place::Hochwacht, ET).0;
    assert_rel(s.r.norm(), r, 1e-12);
    assert_rel(s.v.norm(), v, 1e-12);
    assert!(s.r.dot(s.v).abs() < 1e-3 * r * v); // circular: r ⟂ v
    // Inclination 51.6°: the orbit normal makes 51.6° with the pole.
    let n = s.r.cross(s.v);
    assert_near(libm::acos(n.z / n.norm()) * RAD_TO_DEG, 51.6, 1e-9);
    // One period later it is back (to 1 m: rounding of the large phase angle).
    let later = place_state(Place::Hochwacht, Et(ET.0 + period)).0;
    assert!((later.r - s.r).norm() < 1.0);
}

#[test]
fn earth_rotation_angle_and_ankerring() {
    // ERA at JD(UT1) 2451545.0 = 2000-01-01 12:00 UT1 is 0.7790572732640 turns = 280.4606°
    // (equal to GMST at that instant to 0.001°, Meeus example 12.a gives 280.46061837°).
    let noon = utc_to_et(&UtcDateTime::new(2000, 1, 1, 12, 0, 0.0));
    assert_near(earth_rotation_angle(noon) * RAD_TO_DEG, 280.460_6, 1e-3);
    // Geostationary radius (GM/ω²)^(1/3) = 42 164.17 km, speed ω r = 3 074.7 m/s.
    let s = place_state(Place::Ankerring, ET).0;
    assert_near(s.r.norm() / 1e3, 42_164.17, 0.01);
    assert_near(s.v.norm(), 3_074.7, 0.1);
    assert_eq!(s.r.z, 0.0);
    // Above 10° East: right ascension − ERA = 10°.
    let lon = libm::atan2(s.r.y, s.r.x) - earth_rotation_angle(ET);
    let lon = libm::fmod(lon * RAD_TO_DEG + 540.0, 360.0) - 180.0;
    assert_near(lon, 10.0, 1e-9);
    // After one sidereal day (86 164.0905 s) at the same place (to 50 m).
    let later = place_state(Place::Ankerring, Et(ET.0 + 86_164.090_5)).0;
    assert!((later.r - s.r).norm() < 50.0);
}

#[test]
fn waage_is_the_earth_moon_l1_point() {
    // Literature: γ(L1) ≈ 0.1509 for the Earth–Moon system, i.e. ~326 000 km from the Earth
    // at the mean distance 384 400 km.
    let g = earth_moon_l1_gamma();
    assert_near(g, 0.150_93, 2e-5);
    // Independent check: in the frame rotating with the Moon (ω² = G(M+m)/D³), gravity of
    // Earth and Moon balances the centrifugal force at L1, x measured from the barycentre.
    // Masses from the same ratio μ as the core (DE440 EMRAT), total GM from GM_earth.
    let d = 384_400e3;
    let mu = MOON_MASS_FRACTION;
    let gm_total = GM_EARTH / (1.0 - mu);
    let (gm_e, gm_m) = ((1.0 - mu) * gm_total, mu * gm_total);
    let x_earth = (1.0 - g) * d; // L1 from the Earth's centre
    let x_bary = x_earth - mu * d;
    let w2 = gm_total / (d * d * d);
    let net = gm_e / (x_earth * x_earth) - gm_m / ((d - x_earth) * (d - x_earth)) - w2 * x_bary;
    assert!(net.abs() < 1e-12 * gm_e / (x_earth * x_earth), "net {net}");
    // The place lies on the line Earth–Moon at that fraction.
    let m = moon_state(ET);
    let s = place_state(Place::Waage, ET).0;
    assert!((s.r - m.r * (1.0 - g)).norm() < 1e-6);
    assert!((s.v - m.v * (1.0 - g)).norm() < 1e-9);
}

#[test]
fn selene_polar_low_lunar_orbit() {
    // r = 1 737.4 + 100 km; v = sqrt(GM_moon/r) = 1 633.4 m/s relative to the Moon.
    let r = 1_837_400.0;
    let m = moon_state(ET);
    let s = place_state(Place::Selene, ET).0;
    let rel_r = s.r - m.r;
    let rel_v = s.v - m.v;
    assert_rel(rel_r.norm(), r, 1e-12);
    assert_near(rel_v.norm(), 1_633.5, 0.2);
    assert_rel(rel_v.norm(), (GM_MOON / r).sqrt(), 1e-12);
    // Polar: the orbit normal lies in the ecliptic plane (along the vernal equinox, x).
    let n = rel_r.cross(rel_v);
    let n = n / n.norm();
    assert!((n - Vec3::new(1.0, 0.0, 0.0)).norm() < 1e-12);
    // Distance from the Earth: about the Moon's distance (356 000–407 000 km).
    assert!((350e6..410e6).contains(&s.r.norm()));
}

#[test]
fn places_are_deterministic() {
    for p in Place::ALL {
        let a = place_state(p, et_of(2027, 2, 20));
        let b = place_state(p, et_of(2027, 2, 20));
        assert_eq!(a, b);
    }
}
