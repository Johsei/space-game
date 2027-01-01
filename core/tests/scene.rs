//! Display model of the 3D view (AP-13). Expected values come from independent sources named
//! in the comments: published obliquities (NASA planetary fact sheets), observed ring-plane
//! crossings of Saturn, the definition of the barycentre, the solar time at Greenwich.

mod common;

use common::{assert_near, et_of, et_utc};
use sim::constants::{AU, GM_EARTH, GM_MOON, RAD_TO_DEG};
use sim::ephemeris::{AnalyticEphemeris, Body};
use sim::region::Place;
use sim::scene::{self, SceneBody};
use sim::{Et, Vec3};

fn deg_between(a: Vec3, b: Vec3) -> f64 {
    libm::acos((a.dot(b) / (a.norm() * b.norm())).clamp(-1.0, 1.0)) * RAD_TO_DEG
}

/// Elevation of direction `d` above the plane with normal `n`, degrees.
fn elevation(n: Vec3, d: Vec3) -> f64 {
    libm::asin(n.dot(d) / (n.norm() * d.norm())) * RAD_TO_DEG
}

/// μ* = GM_moon / (GM_earth + GM_moon) = 1 / (1 + 81.30057) = 0.0121506.
/// The Earth sits μ*·|M| from the barycentre, opposite to the Moon: 4,300–4,950 km.
#[test]
fn earth_is_offset_from_the_barycentre_against_the_moon() {
    assert_near(
        scene::moon_mass_fraction(),
        1.0 / (1.0 + GM_EARTH / GM_MOON),
        1e-15,
    );
    assert_near(scene::moon_mass_fraction(), 0.012_150_6, 1e-7);
    for day in 0..30 {
        let et = et_of(2027, 1, 1) + common::DAY * f64::from(day);
        let b = AnalyticEphemeris
            .state_ecliptic(Body::EarthMoonBarycenter, et)
            .unwrap()
            .r;
        let e = scene::position(SceneBody::Earth, et).unwrap();
        let m = scene::position(SceneBody::Moon, et).unwrap();
        let offset = (e - b).norm();
        assert!((4.3e6..4.95e6).contains(&offset), "offset {offset}");
        // Barycentre definition: (m_E·E + m_M·M) / (m_E + m_M) = B.
        let k = scene::moon_mass_fraction();
        let bary = e * (1.0 - k) + m * k;
        assert!(
            (bary - b).norm() < 1e-3,
            "barycentre off by {}",
            (bary - b).norm()
        );
    }
}

/// Perihelion of the Earth on 2027-01-03: 0.98330 AU (Earth itself, not the barycentre).
#[test]
fn earth_perihelion_2027() {
    let r = scene::position(SceneBody::Earth, et_utc(2027, 1, 3, 0, 0, 0.0))
        .unwrap()
        .norm();
    assert_near(r / AU, 0.983_3, 0.000_3);
}

/// Obliquity of each body's equator to its own orbit (NASA fact sheets): Earth 23.44°,
/// Mars 25.19°, Jupiter 3.13°, Saturn 26.73°, Uranus 97.77°, Neptune 28.32°, Venus 177.36°.
/// The fact sheets measure from the spin axis, the IAU north pole lies on the north side of
/// the solar system's invariable plane. For the two retrograde rotators (Venus, Uranus) the
/// IAU pole is the opposite of the spin axis: 180° − 97.77° = 82.23°, 180° − 177.36° = 2.64°.
#[test]
fn obliquities_match_published_values() {
    let et = et_of(2027, 1, 1);
    let cases = [
        (SceneBody::Earth, Body::EarthMoonBarycenter, 23.44),
        (SceneBody::Mars, Body::Mars, 25.19),
        (SceneBody::Jupiter, Body::Jupiter, 3.13),
        (SceneBody::Saturn, Body::Saturn, 26.73),
        (SceneBody::Uranus, Body::Uranus, 180.0 - 97.77),
        (SceneBody::Neptune, Body::Neptune, 28.32),
        (SceneBody::Venus, Body::Venus, 180.0 - 177.36),
    ];
    for (body, planet, expected) in cases {
        let s = AnalyticEphemeris.state_ecliptic(planet, et).unwrap();
        let normal = s.r.cross(s.v);
        let pole = scene::orientation(body, et).pole;
        let got = deg_between(pole, normal);
        assert!(
            (got - expected).abs() < 0.1,
            "{body:?}: {got:.3}° instead of {expected}°"
        );
    }
}

/// Saturn's rings: seen edge-on from the Earth on 2025-03-23 (ring-plane crossing), the Sun
/// crossed the ring plane on 2009-08-11 (Saturn equinox), widest opening from the Earth in
/// October 2017 (about 27°). The opening changes by ~0.01° a day, 0.3° is ±30 days.
#[test]
fn saturn_ring_plane_crossings() {
    let opening_from = |et: Et, viewer: SceneBody| {
        let sat = scene::position(SceneBody::Saturn, et).unwrap();
        let v = scene::position(viewer, et).unwrap();
        elevation(scene::orientation(SceneBody::Saturn, et).pole, v - sat)
    };
    assert!(opening_from(et_of(2025, 3, 23), SceneBody::Earth).abs() < 0.3);
    assert!(opening_from(et_of(2009, 8, 11), SceneBody::Sun).abs() < 0.3);
    let widest = opening_from(et_of(2017, 10, 16), SceneBody::Earth).abs();
    assert!((26.5..27.2).contains(&widest), "opening {widest}");
}

/// The prime meridian of the Earth faces the Sun at local noon in Greenwich: on 2027-06-21 the
/// equation of time is −1.6 min, true noon comes at 12:01.6 UTC. At 12:00 the Sun has not yet
/// reached the meridian and stands 1.6 min × 0.25°/min = 0.4° east of Greenwich.
#[test]
fn greenwich_faces_the_sun_at_noon() {
    let et = et_utc(2027, 6, 21, 12, 0, 0.0);
    let o = scene::orientation(SceneBody::Earth, et);
    let earth = scene::position(SceneBody::Earth, et).unwrap();
    let to_sun = -earth;
    let east = o.pole.cross(o.prime_meridian);
    let lon = libm::atan2(to_sun.dot(east), to_sun.dot(o.prime_meridian)) * RAD_TO_DEG;
    assert_near(lon, 0.4, 0.3);
    // Latitude of the subsolar point at the solstice: +23.44°.
    assert_near(elevation(o.pole, to_sun), 23.44, 0.05);
}

#[test]
fn orientations_are_orthonormal() {
    let et = et_of(2027, 3, 1);
    for body in SceneBody::ALL {
        let o = scene::orientation(body, et);
        assert_near(o.pole.norm(), 1.0, 1e-12);
        assert_near(o.prime_meridian.norm(), 1.0, 1e-12);
        assert_near(o.pole.dot(o.prime_meridian), 0.0, 1e-12);
    }
}

/// Orbit lines are closed and pass through the body. Ellipse radii between perihelion and
/// aphelion a(1 ∓ e); the current position lies on the drawn ellipse (it is the same
/// osculating orbit), so its distance to the nearest vertex is at most half a chord.
#[test]
fn orbit_lines_pass_through_the_planets() {
    let et = et_of(2027, 2, 20);
    let n = 360;
    for body in SceneBody::ALL {
        let line = scene::orbit(body, et, n).unwrap();
        if body == SceneBody::Sun {
            assert!(line.is_empty());
            continue;
        }
        assert_eq!(line.len(), n + 1);
        assert_eq!(line[0], line[n]);
        let pos = match body {
            SceneBody::Moon => {
                scene::position(SceneBody::Moon, et).unwrap()
                    - scene::position(SceneBody::Earth, et).unwrap()
            }
            SceneBody::Earth => {
                AnalyticEphemeris
                    .state_ecliptic(Body::EarthMoonBarycenter, et)
                    .unwrap()
                    .r
            }
            _ => {
                scene::position(body, et).unwrap()
                    - scene::position(body.parent().unwrap(), et).unwrap()
            }
        };
        let nearest = line
            .iter()
            .map(|p| (*p - pos).norm())
            .fold(f64::INFINITY, f64::min);
        // Longest chord: circumference / n at the largest radius ≈ 2π·r_max / n · 1.1.
        let r_max = line.iter().map(|p| p.norm()).fold(0.0, f64::max);
        let chord = 2.0 * sim::constants::PI * r_max / f64::from(360) * 1.1;
        assert!(nearest < chord / 2.0, "{body:?}: {nearest} m from the line");
    }
    // Moon line relative to the Earth: 356,000–407,000 km.
    for p in scene::orbit(SceneBody::Moon, et, n).unwrap() {
        assert!((3.55e8..4.08e8).contains(&p.norm()));
    }
}

/// Lines work beyond 2050 (Neptune's orbit takes 165 years); positions do not.
#[test]
fn orbit_lines_work_at_any_time() {
    let et = et_of(2100, 1, 1);
    assert!(scene::orbit(SceneBody::Neptune, et, 64).is_ok());
    assert!(scene::position(SceneBody::Neptune, et).is_err());
}

/// Highwatch in the scene: 6,778 km from the Earth's centre.
#[test]
fn region_places_move_into_the_scene() {
    let et = et_of(2027, 2, 20);
    let local = Place::Highwatch.state(et).r;
    let p = scene::from_region(local, et).unwrap();
    let e = scene::position(SceneBody::Earth, et).unwrap();
    assert_near((p - e).norm(), 6_778_137.0, 1e-2);
}

/// Radii in the order of magnitude everyone knows: Jupiter about 11 Earths, the Sun about 109.
#[test]
fn radii() {
    let r = |b: SceneBody| b.figure().equatorial_radius.0;
    assert_near(r(SceneBody::Jupiter) / r(SceneBody::Earth), 11.2, 0.05);
    assert_near(r(SceneBody::Sun) / r(SceneBody::Earth), 109.1, 0.1);
    for b in SceneBody::ALL {
        assert!(b.figure().polar_radius.0 <= b.figure().equatorial_radius.0);
    }
}

/// The moons of the giant planets against JPL Horizons 2021-2049 (tests/golden/
/// horizons_moons.csv, other epochs than the fit used): within 1.5° of the orbit.
/// Periods from the JPL list: Io 1.769 d, Titan 15.945 d, Triton retrograde.
#[test]
fn giant_planet_moons_match_horizons() {
    let ids = [
        (501, SceneBody::Io),
        (502, SceneBody::Europa),
        (503, SceneBody::Ganymede),
        (504, SceneBody::Callisto),
        (606, SceneBody::Titan),
        (703, SceneBody::Titania),
        (801, SceneBody::Triton),
    ];
    let Some(rows) = common::golden_rows_by_id("horizons_moons.csv") else {
        return;
    };
    for (id, body) in ids {
        let mut n = 0;
        for (_, et, s) in rows.iter().filter(|r| r.0 == id) {
            let parent = scene::position(body.parent().unwrap(), *et).unwrap();
            let got = scene::position(body, *et).unwrap() - parent;
            let want = sim::ephemeris::equatorial_to_ecliptic(s.r);
            assert!(deg_between(got, want) < 1.5, "{body:?} at {et:?}");
            assert!((got.norm() / want.norm() - 1.0).abs() < 0.01, "{body:?}");
            // Orbit normal along the pole (Horizons velocity), one face to the planet.
            let o = scene::orientation(body, *et);
            let normal = sim::ephemeris::equatorial_to_ecliptic(s.r.cross(s.v));
            assert!(deg_between(o.pole, normal) < 1.0, "{body:?} pole");
            assert!(deg_between(o.prime_meridian, -want) < 1.5, "{body:?} face");
            n += 1;
        }
        assert!(n > 50, "{body:?}: {n} rows");
    }
}

/// NASA planetary fact sheets: equatorial gravity from GM and radius alone, length of the sidereal
/// day, sidereal orbit.
#[test]
fn bodies_have_the_gravity_day_and_year_of_the_fact_sheets() {
    // Body, m/s², sidereal rotation in hours, sidereal orbit in days
    for (body, gravity, hours, days) in [
        (SceneBody::Mercury, 3.70, 1_407.6, 87.969),
        (SceneBody::Venus, 8.87, -5_832.6, 224.701),
        (SceneBody::Earth, 9.80, 23.934_5, 365.256),
        (SceneBody::Moon, 1.62, 655.72, 27.321_7),
        (SceneBody::Mars, 3.71, 24.622_9, 686.980),
        (SceneBody::Jupiter, 24.79, 9.925_0, 4_332.589),
        (SceneBody::Saturn, 10.44, 10.656, 10_759.22),
        (SceneBody::Uranus, 8.87, -17.24, 30_685.4),
        (SceneBody::Neptune, 11.15, 16.11, 60_189.0),
        (SceneBody::Io, 1.80, 42.459, 1.769),
        (SceneBody::Titan, 1.35, 382.69, 15.945),
        (SceneBody::Triton, 0.78, 141.04, 5.877),
    ] {
        let f = scene::facts(body);
        assert_near(f.gravity, gravity, 0.01);
        assert!(
            (f.turn.0 / 3_600.0 / hours - 1.0).abs() < 0.03,
            "{body:?} {:?}",
            f.turn
        );
        assert!(
            (f.orbit.unwrap().0 / 86_400.0 / days - 1.0).abs() < 0.005,
            "{body:?} {:?}",
            f.orbit
        );
    }
    assert!(scene::facts(SceneBody::Sun).orbit.is_none());
}

/// Light from the Sun to the Earth takes 499.0 s for one AU between the centres; the Sun's surface is 2.3 s closer.
#[test]
fn light_from_the_sun_needs_eight_minutes() {
    let et = et_of(2027, 1, 1);
    let earth = scene::position(SceneBody::Earth, et).unwrap();
    let ways = scene::ways(earth, et).unwrap();
    let (_, far, light) = ways[0];
    // Early in January the Earth is closest to the Sun: 0.9833 AU.
    assert_near(light.0, 499.005 * 0.983_3 - 2.32, 0.1);
    assert_near(far.0, 0.983_3 * AU - 695.7e6, 2e7);
    assert!(ways.iter().any(|w| w.0 == SceneBody::Earth && w.1.0 < 1e-9));
}
