//! The two bodies a flight can take place at (AP-62): the Earth with its three stations and the
//! Moon with Tidewater.
//!
//! **Places.** Every flight counts from the middle of the Earth, in axes that do not turn. The
//! Moon has a place of its own in them, [`Body::centre`], that does not move and is ten times as
//! far away as it really is, so that nobody runs into it by chance. A ship closer to it
//! than [`MOON_INFLUENCE`] is *at the Moon*: only the Moon pulls it, speeds are those against the
//! Moon, and x and z of the axes lie in the ecliptic there, y points to its north pole.
//!
//! **Simplification** (patched conics): at the Moon the pull of Earth and Sun is left out, and
//! near the Earth that of the Moon. At Tidewater the tide of the Earth is 0.03 % of the Moon's
//! gravity. Where the real Moon stands in the sky and on the map, and where the Earth stands seen
//! from the Moon, comes from the ephemeris ([`crate::universe`]), not from here. Nobody flies by
//! hand from one to the other yet; ships change over with [`crate::sortie::State::travel`].
//!
//! **Station frame.** At the Earth it turns with the orbit of the stations. At the Moon it is the
//! orbit of Tidewater, 3,000 km up, that goes round, while its axes stay as they are: the station
//! turns its solar fields to the Sun about its long axis, which points to the pole of the ecliptic.

use crate::constants::{DEG_TO_RAD, GM_EARTH, GM_MOON, PI, R_EARTH, R_MOON};
use crate::pilot::Attitude;
use crate::region::{HIGHWATCH_ALTITUDE, MOON_INFLUENCE};
use crate::sortie::{BURN_HEIGHT, WARP_FLOOR};
use crate::station::Station;
use crate::units::{Et, Meters, Radians, Seconds};
use crate::vec3::Vec3;

/// Height of Tidewater above the mean radius of the Moon.
pub const TIDEWATER_ALTITUDE: Meters = Meters(3_000e3);
/// Inclination of its orbit to the ecliptic: high enough to see both poles of the Moon, and
/// most of the time outside of its shadow.
pub const TIDEWATER_INCLINATION: Radians = Radians(30.0 * DEG_TO_RAD);

/// What a ship flies round.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Body {
    /// With Carillon, Highwatch and Longshore.
    Earth,
    /// With Tidewater.
    Moon,
}

impl Body {
    /// Both.
    pub const ALL: [Self; 2] = [Self::Earth, Self::Moon];

    /// The one that pulls a ship at `r`.
    #[must_use]
    pub fn at(r: Vec3) -> Self {
        if (r - Self::Moon.centre()).norm() < MOON_INFLUENCE.0 {
            Self::Moon
        } else {
            Self::Earth
        }
    }

    /// Its middle in the axes of a flight, m.
    #[must_use]
    pub const fn centre(self) -> Vec3 {
        match self {
            Self::Earth => Vec3::ZERO,
            Self::Moon => Vec3::new(4e9, 0.0, 0.0),
        }
    }

    /// Gravitational parameter, m³/s².
    #[must_use]
    pub const fn gm(self) -> f64 {
        match self {
            Self::Earth => GM_EARTH,
            Self::Moon => GM_MOON,
        }
    }

    /// Mean radius: height 0.
    #[must_use]
    pub const fn radius(self) -> Meters {
        Meters(match self {
            Self::Earth => R_EARTH,
            Self::Moon => R_MOON,
        })
    }

    /// Below this height time runs at its own pace: where a ship starts to heat up, or 20 km above
    /// the plains of the Moon.
    #[must_use]
    pub const fn warp_floor(self) -> Meters {
        match self {
            Self::Earth => WARP_FLOOR,
            Self::Moon => Meters(20e3),
        }
    }

    /// An orbit whose lowest point is below this height ends there: in the air, or on the highest
    /// mountains.
    #[must_use]
    pub const fn orbit_floor(self) -> Meters {
        match self {
            Self::Earth => BURN_HEIGHT,
            Self::Moon => Meters(11e3),
        }
    }

    /// The stations round it.
    #[must_use]
    pub const fn stations(self) -> &'static [Station] {
        match self {
            Self::Earth => &[Station::Carillon, Station::Highwatch, Station::Longshore],
            Self::Moon => &[Station::Tidewater],
        }
    }

    /// Its main station.
    #[must_use]
    pub const fn home(self) -> Station {
        self.stations()[0]
    }

    /// Radius of the orbit of its stations.
    #[must_use]
    pub const fn orbit(self) -> Meters {
        Meters(match self {
            Self::Earth => R_EARTH + HIGHWATCH_ALTITUDE.0,
            Self::Moon => R_MOON + TIDEWATER_ALTITUDE.0,
        })
    }

    /// How fast they go round, rad/s.
    #[must_use]
    pub fn mean_motion(self) -> f64 {
        let a = self.orbit().0;
        (self.gm() / (a * a * a)).sqrt()
    }

    /// Gravity of a round body, at `r` from its middle.
    #[must_use]
    pub fn gravity(self, r: Vec3) -> Vec3 {
        let d = r.norm();
        r * (-self.gm() / (d * d * d))
    }

    /// At a right angle to the orbit of its stations in the axes of a flight, so that they go
    /// round it anticlockwise. Length 1.
    #[must_use]
    pub fn normal(self) -> Vec3 {
        match self {
            Self::Earth => Vec3::new(0.0, 0.0, -1.0),
            Self::Moon => {
                let i = TIDEWATER_INCLINATION.0;
                Vec3::new(0.0, libm::cos(i), libm::sin(i))
            }
        }
    }
}

/// Turn from the axes at the Moon to those of the ecliptic (x to the equinox, z to the pole).
#[must_use]
pub fn moon_axes() -> Attitude {
    Attitude::about(Vec3::new(1.0, 0.0, 0.0), PI / 2.0)
}

/// Where Tidewater is at a date and how it moves, from the middle of the Moon in the axes there.
/// Its place at J2000 is made up, like Highwatch's.
#[must_use]
pub fn tidewater(began: Et, time: Seconds) -> (Vec3, Vec3) {
    let n = Body::Moon.mean_motion();
    let a = Body::Moon.orbit().0;
    // The date is wrapped by itself, so that a long time since J2000 costs no digits.
    let u = libm::fmod(n * began.0, 2.0 * PI) + n * time.0;
    let (s, c) = (libm::sin(u), libm::cos(u));
    let p = Vec3::new(1.0, 0.0, 0.0);
    let q = Body::Moon.normal().cross(p);
    ((p * c + q * s) * a, (q * c - p * s) * (a * n))
}

/// Direction of the Sun at a date in the axes at the Moon, length 1: the ecliptic longitude of
/// the Astronomical Almanac's low precision formula, good to 0.02° in this century. The turn of
/// the equinox since J2000 (0.4° in 2030) is left out.
#[must_use]
pub fn sunward(et: Et) -> Vec3 {
    let days = et.0 / crate::constants::SECONDS_PER_DAY;
    let mean = (357.528 + 0.985_600_3 * days) * DEG_TO_RAD;
    let longitude = libm::fmod(280.460 + 0.985_647_4 * days, 360.0)
        + 1.915 * libm::sin(mean)
        + 0.020 * libm::sin(2.0 * mean);
    let l = longitude * DEG_TO_RAD;
    Vec3::new(libm::cos(l), 0.0, -libm::sin(l))
}

/// The station frame of a body at a moment, against the axes of a flight.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Frame {
    /// Whose it is.
    pub body: Body,
    /// Turn from the station frame to the flight.
    pub turn: Attitude,
    /// From the middle of the body to the middle of the frame, in the axes of the frame, m.
    pub arm: Vec3,
    /// Turning rate in its own axes, rad/s.
    rate: Vec3,
    /// How its middle moves besides, m/s.
    drift: Vec3,
}

/// Turn from the station frame at the Earth to the stars after `time`.
pub(crate) fn station_turn(time: Seconds) -> Attitude {
    let turns = Body::Earth.mean_motion() * time.0 / (2.0 * PI);
    Attitude::about(
        Vec3::new(0.0, 0.0, 1.0),
        -(turns - turns.floor()) * 2.0 * PI,
    )
}

impl Frame {
    /// At a body, `time` after a flight began at the date `began`.
    #[must_use]
    pub fn new(body: Body, began: Et, time: Seconds) -> Self {
        match body {
            Body::Earth => Self {
                body,
                turn: station_turn(time),
                arm: Vec3::new(0.0, body.orbit().0, 0.0),
                rate: body.normal() * body.mean_motion(),
                drift: Vec3::ZERO,
            },
            Body::Moon => {
                let (arm, drift) = tidewater(began, time);
                Self {
                    body,
                    turn: Attitude::IDENTITY,
                    arm,
                    rate: Vec3::ZERO,
                    drift,
                }
            }
        }
    }

    /// Place and velocity in the flight of something in the frame.
    #[must_use]
    pub fn out(&self, r: Vec3, v: Vec3) -> (Vec3, Vec3) {
        let arm = r + self.arm;
        (
            self.turn.apply(arm) + self.body.centre(),
            self.turn.apply(v + self.rate.cross(arm)) + self.drift,
        )
    }

    /// The same back again.
    #[must_use]
    pub fn back(&self, r: Vec3, v: Vec3) -> (Vec3, Vec3) {
        let turn = self.turn.inverse();
        let arm = turn.apply(r - self.body.centre());
        (
            arm - self.arm,
            turn.apply(v - self.drift) - self.rate.cross(arm),
        )
    }

    /// Velocity in the flight of something that stands still in the frame at `r` (in the flight).
    #[must_use]
    pub fn still(&self, r: Vec3) -> Vec3 {
        // The rate points along the axis the frame turns about, so it is the same in both axes.
        self.rate.cross(r - self.body.centre()) + self.drift
    }

    /// Away from the body, in the axes of the frame, length 1.
    #[must_use]
    pub fn up(&self) -> Vec3 {
        self.arm / self.arm.norm()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn tidewater_goes_round_the_moon_as_gravity_wants_it() {
        // 2π·√(a³/µ) with a = 4,737.4 km and µ = 4,902.8 km³/s² is 25,570 s … by hand:
        // a³ = 1.06321e11 km³, a³/µ = 2.16858e7 s², root 4,656.8 s, times 2π = 29,260 s.
        let period = 2.0 * PI / Body::Moon.mean_motion();
        assert!((period - 29_260.0).abs() < 15.0, "{period}");
        let began = Et(8.5e8);
        let (r, v) = tidewater(began, Seconds(1000.0));
        assert!((r.norm() - 4_737.4e3).abs() < 1.0 && (v.norm() - 1_017.3).abs() < 0.5);
        // Its place changes as its velocity says, that as gravity says.
        let (r1, v1) = tidewater(began, Seconds(1001.0));
        let (r0, v0) = tidewater(began, Seconds(999.0));
        assert!(((r1 - r0) / 2.0 - v).norm() < 1e-4);
        assert!(((v1 - v0) / 2.0 - Body::Moon.gravity(r)).norm() < 1e-6);
        // 30° to the ecliptic, whose pole is y here.
        let tilt = r.cross(v);
        assert!((tilt.y / tilt.norm() - libm::cos(PI / 6.0)).abs() < 1e-12);
        // The same moment, however long the flight.
        let (again, _) = tidewater(began + Seconds(400.0), Seconds(600.0));
        assert!((again - r).norm() < 1e-3);
    }

    #[test]
    fn in_and_out_of_a_station_frame_is_the_same_place() {
        for body in Body::ALL {
            let f = Frame::new(body, Et(8.5e8), Seconds(700.0));
            let (r, v) = (Vec3::new(3_000.0, -200.0, 40.0), Vec3::new(1.0, -7.0, 20.0));
            let (there, moving) = f.out(r, v);
            assert_eq!(Body::at(there), body);
            let (r1, v1) = f.back(there, moving);
            assert!((r1 - r).norm() < 5e-6 && (v1 - v).norm() < 1e-9);
            assert!((f.out(r, Vec3::ZERO).1 - f.still(there)).norm() < 1e-9);
        }
    }

    #[test]
    fn the_sun_is_where_the_seasons_say() {
        // 20 March 2027 20:25 UTC: the equinox, longitude 0 of date, so −0.38° counted from J2000.
        let equinox = Et(858_846_369.0);
        let s = sunward(equinox);
        assert!(s.x > 0.9999 && s.z.abs() < 0.01, "{s:?}");
    }
}
