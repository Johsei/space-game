//! How something in sight moves against the own ship: whether it comes closer, how close it is
//! going to come and when, and whether there is still time to brake. For the marks in the
//! picture and on the map.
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

/// What there is to fear from something in sight.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Danger {
    /// It passes by, or there is time.
    None,
    /// On the way into it: now is the time to brake.
    Brake,
    /// It is too late to stop before it; only moving aside helps.
    Late,
}

/// While the way needed to stop is less than this share of the way left, there is time.
const TIMELY: f64 = 2.0 / 3.0;

/// `touch`: as near as the middles of both come when they touch. `stop`: the way the ship needs
/// to lose the closing speed.
#[must_use]
pub fn danger(p: &Passing, touch: Meters, stop: Meters) -> Danger {
    // So close by a ball no longer stands for what is really there; walls are for the sensors.
    let left = p.distance.0 - touch.0;
    if p.time.is_none() || p.nearest >= touch || left <= 0.0 || stop.0 < TIMELY * left {
        Danger::None
    } else if stop.0 < left {
        Danger::Brake
    } else {
        Danger::Late
    }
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
