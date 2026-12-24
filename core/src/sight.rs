//! How something in sight moves against the own ship: whether it comes closer, how close it is
//! going to come and when. For the marks in the picture and on the map.
//!
//! **Simplification**: both go straight on. Close by that holds for minutes, because gravity
//! pulls both the same way. Farther ahead than [`FORESIGHT`] it says nothing.

use crate::units::{Meters, MetersPerSecond, Seconds};
use crate::vec3::Vec3;

/// Nobody looks farther ahead than this.
pub const FORESIGHT: Seconds = Seconds(600.0);

/// Slower than this against each other two things stand still, m/s.
const STILL: f64 = 1e-3;

/// Something passes by, or comes straight on.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Passing {
    /// How far away it is.
    pub distance: Meters,
    /// Speed at which the distance shrinks; negative when it grows.
    pub closing: MetersPerSecond,
    /// How close it comes from now on: the distance now if it is moving away.
    pub nearest: Meters,
    /// Time until it is closest. `None` when that is behind, or too far ahead to tell.
    pub time: Option<Seconds>,
}

/// Reads place and velocity, both against the own ship.
#[must_use]
pub fn passing(r: Vec3, v: Vec3) -> Passing {
    let distance = r.norm();
    // In the same place there is no direction to come from.
    let closing = if distance > 1e-6 {
        -r.dot(v) / distance
    } else {
        -v.norm()
    };
    let speed = v.norm();
    let time = (closing > 0.0 && speed > STILL)
        .then(|| Seconds(closing * distance / (speed * speed)))
        .filter(|t| t.0 <= FORESIGHT.0);
    let nearest = time.map_or(distance, |t| (r + v * t.0).norm());
    Passing {
        distance: Meters(distance),
        closing: MetersPerSecond(closing),
        nearest: Meters(nearest),
        time,
    }
}
