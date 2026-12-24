//! The chart of the region: what a reader of the chart relies on.

mod common;

use common::{assert_near, et_utc};
use sim::chart::{MOON_ROOM, point, radius};
use sim::moon;
use sim::region::{Place, l1_gamma};
use sim::{Et, Seconds, Vec3};

fn moments() -> impl Iterator<Item = Et> {
    let start = et_utc(2026, 12, 22, 19, 0, 0.0);
    (0..200).map(move |i| start + Seconds(f64::from(i) * 13_337.0))
}

#[test]
fn the_moon_is_on_top_and_the_earth_in_the_middle() {
    for et in moments() {
        let m = point(moon::geocentric_position(et), et);
        assert_near(m.x, 0.0, 1e-12);
        assert_near(m.y, 1.0, 1e-12);
        let e = point(Vec3::ZERO, et);
        assert_near(e.x.abs() + e.y.abs(), 0.0, 1e-12);
    }
}

/// Fulcrum sits on the line to the Moon at 1 - gamma = 0.8491 of the way:
/// 0.6 sqrt(0.8491) + 0.4 * 0.8491^3 = 0.5529 + 0.2449 = 0.7978.
#[test]
fn waage_is_a_fixed_point_with_room_to_the_moon() {
    assert_near(1.0 - l1_gamma(), 0.849_1, 1e-4);
    for et in moments() {
        let w = point(Place::Fulcrum.state(et).r, et);
        assert_near(w.x, 0.0, 1e-9);
        assert_near(w.y, 0.797_8, 2e-4);
    }
}

/// Orbits stay rings: 6,778 km and 42,164 km at 356,000 to 407,000 km to the Moon give
/// 0.6 sqrt(x) = 0.077..0.083 and 0.193..0.207.
#[test]
fn earth_orbits_are_rings_apart_from_each_other() {
    for et in moments() {
        let r = |p: Place| {
            let c = point(p.state(et).r, et);
            libm::hypot(c.x, c.y)
        };
        assert!((0.077..0.084).contains(&r(Place::Highwatch)));
        assert!((0.192..0.208).contains(&r(Place::Moorings)));
    }
}

#[test]
fn selene_keeps_close_to_the_moon_but_clear_of_waage() {
    let mut widest: f64 = 0.0;
    for et in moments() {
        let s = point(Place::Selene.state(et).r, et);
        let d = libm::hypot(s.x, s.y - 1.0);
        assert!(d < MOON_ROOM * 1.15, "{d}");
        widest = widest.max(d);
        assert!(s.y - 0.798 > 0.1);
    }
    assert!(widest > MOON_ROOM * 0.9);
}

/// Farther is farther: no two distances fall on the same ring.
#[test]
fn the_scale_is_monotonic() {
    let mut last = -1.0;
    for i in 0..=1200 {
        let r = radius(f64::from(i) / 1000.0);
        assert!(r > last);
        last = r;
    }
    assert_near(radius(1.0), 1.0, 1e-15);
}
