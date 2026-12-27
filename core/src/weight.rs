//! Which way is down (AP-59, E-066): what a body feels inside a ship or station, and which way it
//! goes when it lets go.
//!
//! Gravity pulls at a ship and at everybody in it alike, so nobody on board feels it. What one
//! feels is everything else that moves the walls: thrust, air, the ship turning, a station spinning.
//! Seen from inside, somebody who holds on to nothing is accelerated by
//!
//! `-push - spin × r - rate × (rate × r) - 2 rate × v`
//!
//! with the push on the origin of the place, how fast it turns and how fast that changes, all in the
//! axes of the place: the walls come nearer, a turning ship throws outwards, and whoever moves in a
//! turning place is carried aside (Coriolis).
//!
//! **Simplifications**: the parts of the stations that do not spin turn once in an orbit; that and
//! the tide across a ship are a millionth of g and count as nothing. The jolt when two hulls touch
//! is not felt.

use crate::constants::G0;
use crate::vec3::Vec3;

/// How a place moves, in its own axes.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Motion {
    /// Acceleration of its origin by everything but gravity, m/s².
    pub push: Vec3,
    /// Turning rate, rad/s.
    pub rate: Vec3,
    /// How fast that changes, rad/s².
    pub spin: Vec3,
    /// Where the origin is, seen from the axis it turns about, m.
    pub arm: Vec3,
    /// The place is part of the shell of a cylinder about its x axis, rolled out flat along z: wherever
    /// one stands there, down is down.
    pub unrolled: bool,
}

impl Motion {
    /// Nothing pulls at anybody.
    pub const STILL: Self = Self {
        push: Vec3::ZERO,
        rate: Vec3::ZERO,
        spin: Vec3::ZERO,
        arm: Vec3::ZERO,
        unrolled: false,
    };

    /// How somebody at `r` who moves with `v`, both against the place, is accelerated against it
    /// when nothing holds them, m/s². Whoever stands there weighs that much per kilogram.
    #[must_use]
    pub fn felt(&self, r: Vec3, v: Vec3) -> Vec3 {
        let mut r = r + self.arm;
        if self.unrolled {
            r.z = 0.0;
        }
        let still = -self.push - self.spin.cross(r) - self.rate.cross(self.rate.cross(r));
        still - self.rate.cross(v) * 2.0
    }
}

/// The same as a share of what one weighs on the Earth.
#[must_use]
pub fn in_g(a: Vec3) -> f64 {
    a.norm() / G0
}
