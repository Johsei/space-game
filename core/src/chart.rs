//! The chart of the Earth–Moon region: an instrument as data (E-013). Clients scale the points
//! to their screen and draw them, nothing else.
//!
//! **Frame "chart":** the Earth at the origin, the Moon always at (0, 1), seen from ecliptic
//! north. The chart turns with the Moon and breathes with its distance, so a voyage to the
//! Moon ends at the Moon, though it moves while the ship is under way.
//!
//! Distances from the Earth are compressed, so that a 400 km orbit and the Moon fit on one
//! screen, and the surroundings of the Moon are magnified, so that a station 100 km above it
//! does not hide in its disc. Directions are true around the Earth, distances only ordered.

use crate::ephemeris::equatorial_to_ecliptic;
use crate::moon;
use crate::units::Et;
use crate::vec3::Vec3;

/// A point on the chart. The Moon is at (0, 1).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ChartPoint {
    /// To the right.
    pub x: f64,
    /// Up, towards the Moon.
    pub y: f64,
}

/// How far from the Moon's centre its surroundings are pushed out, in chart units.
pub const MOON_ROOM: f64 = 0.065;
/// The push fades out at this distance from the Moon, in Earth–Moon distances. It ends short
/// of L1 (0.151).
const MOON_FADE: f64 = 0.14;

/// Distance from the Earth on the chart, from the distance in Earth–Moon distances. The root
/// opens up the low orbits, the cube makes room between L1 and the Moon.
#[must_use]
pub fn radius(x: f64) -> f64 {
    0.6 * x.sqrt() + 0.4 * x * x * x
}

/// Place a geocentric equatorial position at `et` on the chart.
#[must_use]
pub fn point(position: Vec3, et: Et) -> ChartPoint {
    let moon = moon::geocentric_position(et);
    let scale = 1.0 / moon.norm();
    let (p, m) = (
        equatorial_to_ecliptic(position) * scale,
        equatorial_to_ecliptic(moon) * scale,
    );
    // Turn the Moon's direction (within the ecliptic plane) upwards.
    let flat = libm::hypot(m.x, m.y);
    let (ux, uy) = (m.x / flat, m.y / flat);
    let turned = |v: Vec3| (v.x * uy - v.y * ux, v.x * ux + v.y * uy);

    let (x, y) = turned(p);
    let across = libm::hypot(x, y);
    // The full distance, not the projected one: an inclined orbit stays on its ring.
    let k = if across > 0.0 {
        radius(p.norm()) / across
    } else {
        0.0
    };
    let mut at = ChartPoint { x: x * k, y: y * k };

    let from_moon = p - m;
    let d = from_moon.norm();
    if d > 0.0 && d < MOON_FADE {
        let fade = 1.0 - d / MOON_FADE;
        let (dx, dy) = turned(from_moon);
        at.x += MOON_ROOM * fade * dx / d;
        at.y += MOON_ROOM * fade * dy / d;
    }
    at
}
