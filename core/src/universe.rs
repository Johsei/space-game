//! One universe with every ship in it exactly once (E-049, E-051): how the sky stands around a
//! flight that takes place right now, what is kept of a ship, and what has become of it while
//! its player was away.
//!
//! Being away never costs anything (architecture rule 5). After a short break the ship is where
//! it was. After a longer one its computer has docked it where it was heading if the stations were
//! near; on an orbit it simply goes on, unless that leads into the air or out of reach: then it is
//! home at Carillon. On the way to the other body it goes on and arrives, see [`crate::passage`].
//!
//! **Frame.** A place under way is kept as the stations see it, in the *station frame* of
//! [`crate::pilot`], which turns with their orbit. Together with the date it is a place among
//! the stars, see [`axes`].
//!
//! **Simplifications**: nobody follows the way of a ship that its computer brings in while
//! nobody looks: it is under way, and later it is there. Fuel for it is not counted.

use crate::body::{self, Body, Frame};
use crate::class::Class;
use crate::combat::{DECOYS, magazine, tubes};
use crate::constants::{OBLIQUITY_J2000, PI};
use crate::ephemeris::{EphemerisError, solve_kepler};
use crate::helm::TANK;
use crate::moon;
use crate::passage::{Fix, Passage};
use crate::pilot::Attitude;
use crate::region::{Place, earth_rotation_angle};
use crate::scene::earth_state;
use crate::sortie::{AIR_TOP, Orbit};
use crate::station::{Port, Station};
use crate::units::{Et, Kilograms, Meters, Radians, Seconds};
use crate::vec3::Vec3;

/// Away for no longer than this, a player finds the ship just as they left it.
pub const BREAK: Seconds = Seconds(120.0);
/// Closer than this to a station the ship's computer docks it when nobody is on board.
pub const HOMING: Meters = Meters(20_000.0);
/// Farther from the ground than this no ship is left alone: a quarter of the way to the Moon.
pub const REACH: Meters = Meters(100_000e3);
/// The same at the Moon, where the Earth pulls everything away that is farther out.
pub const REACH_AT_MOON: Meters = Meters(30_000e3);
/// Closer to the Moon's surface than this no ship is left alone either: the uneven gravity of the
/// Moon brings low orbits down.
pub const LOW_AT_MOON: Meters = Meters(50e3);

/// Axes of a flight that began at `began`, against the stars (geocentric, equatorial,
/// ICRF/J2000): x along the flight of Highwatch at that moment, y away from the Earth.
#[must_use]
pub fn axes(began: Et) -> Attitude {
    let s = Place::Highwatch.state(began);
    let y = s.r / s.r.norm();
    // The orbit is a circle, so this is a right angle already; take care of the last digits.
    let along = s.v - y * y.dot(s.v);
    let x = along / along.norm();
    Attitude::with_axes(x, y, x.cross(y))
}

/// The first moment from `after` on when the Sun stands `height` above the horizontal of
/// Highwatch, within one turn round the Earth. Where it never gets so high or so low it is the
/// moment that comes closest to it.
///
/// For flights that take place at no date but in a light somebody has chosen: the map then shows
/// the same side of the Earth as the picture.
///
/// # Errors
/// [`EphemerisError`] outside 1800–2050.
pub fn lit(after: Et, height: Radians) -> Result<Et, EphemerisError> {
    // On its way round, Highwatch's zenith is up·cos + ahead·sin of the angle flown. The Sun moves
    // on by 0.06° meanwhile; that does not matter here.
    let sun = Sky::at(after, Seconds::ZERO)?.sun;
    let highest = (sun.x * sun.x + sun.y * sun.y).sqrt();
    let noon = libm::atan2(sun.x, sun.y);
    let wide = libm::acos((libm::sin(height.0) / highest).clamp(-1.0, 1.0));
    let turn = |angle: f64| {
        let t = angle / (2.0 * PI);
        t - t.floor()
    };
    let way = turn(noon - wide).min(turn(noon + wide)) * 2.0 * PI;
    Ok(after + Seconds(way / Body::Earth.mean_motion()))
}

/// The sky as it stands in the axes of a flight, see [`crate::body`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Sky {
    /// Direction to the Sun, length 1.
    pub sun: Vec3,
    /// From the middle of the Earth to that of the Moon, or the other way round at the Moon: where
    /// the other one stands, m.
    pub other: Vec3,
    /// Turn from the stars (ecliptic of J2000, as in the catalogue and on the map) to the
    /// flight.
    pub stars: Attitude,
    /// Turn from the ground (z to the North Pole, x to longitude 0 on the equator; at the Moon the
    /// same, longitude 0 looks at the Earth) to the flight.
    pub ground: Attitude,
    /// The same for the other body.
    pub other_ground: Attitude,
}

impl Sky {
    /// The sky `time` after a flight began at `began`.
    ///
    /// # Errors
    /// [`EphemerisError`] outside 1800–2050.
    pub fn at(began: Et, time: Seconds) -> Result<Self, EphemerisError> {
        Self::seen(Body::Earth, began, time)
    }

    /// The same at either body.
    ///
    /// # Errors
    /// [`EphemerisError`] outside 1800–2050.
    pub fn seen(body: Body, began: Et, time: Seconds) -> Result<Self, EphemerisError> {
        let et = began + time;
        let moon = to_ecliptic().apply(moon::geocentric_position(et));
        let sun = -earth_state(et)?.r;
        let away = match body {
            Body::Earth => Body::Moon,
            Body::Moon => Body::Earth,
        };
        let (stars, sun, other) = match body {
            Body::Earth => {
                let stars = axes(began).inverse().times(to_ecliptic().inverse());
                (stars, sun, moon)
            }
            Body::Moon => (body::moon_axes().inverse(), sun - moon, -moon),
        };
        Ok(Self {
            sun: stars.apply(sun / sun.norm()),
            other: stars.apply(other),
            stars,
            ground: stars.times(ground(body, et)),
            other_ground: stars.times(ground(away, et)),
        })
    }
}

/// Where a ship is.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Whereabouts {
    /// At a port.
    Docked(Port),
    /// Under way, as the stations see it.
    Free {
        /// Whose station frame it is in.
        body: Body,
        /// Place in the station frame, m.
        r: Vec3,
        /// Velocity in it, m/s.
        v: Vec3,
        /// How the ship is turned in it.
        attitude: Attitude,
        /// The station its player wants to dock at next.
        goal: Station,
    },
    /// On its way from one body to the other.
    Passage(Passage),
}

/// Something as the map has it: from the centre of the Earth, in the axes of [`crate::scene`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Seen {
    /// What it flies round.
    pub body: Body,
    /// Place from the middle of that, m.
    pub near: Vec3,
    /// Place, m.
    pub r: Vec3,
    /// Velocity, m/s.
    pub v: Vec3,
    /// How it is turned.
    pub attitude: Attitude,
}

impl From<Fix> for Seen {
    fn from(fix: Fix) -> Self {
        let (body, near, v, attitude) = fix.on_map();
        let r = match body {
            Body::Earth => near,
            Body::Moon => near + to_ecliptic().apply(moon::geocentric_position(fix.at)),
        };
        Self {
            body,
            near,
            r,
            v,
            attitude,
        }
    }
}

impl Seen {
    /// Height above the ground.
    #[must_use]
    pub fn height(&self) -> Meters {
        Meters(self.near.norm() - self.body.radius().0)
    }

    /// The place on the ground below it at `now`: latitude and longitude, north and east are
    /// positive.
    #[must_use]
    pub fn below(&self, now: Et) -> (Radians, Radians) {
        let g = ground(self.body, now).inverse().apply(self.near);
        (
            Radians(libm::asin(g.z / g.norm())),
            Radians(libm::atan2(g.y, g.x)),
        )
    }
}

/// Turn from the ground of a body (z to its north pole, x to longitude 0) to the ecliptic.
///
/// The Moon turns once for each time round and always shows the same face. Its poles are taken for
/// those of the ecliptic, 1.5 degrees off, and longitude 0 follows the Earth exactly: no libration.
fn ground(body: Body, now: Et) -> Attitude {
    let pole = Vec3::new(0.0, 0.0, 1.0);
    match body {
        Body::Earth => {
            let turned = Attitude::about(pole, earth_rotation_angle(now).0);
            to_ecliptic().times(turned)
        }
        Body::Moon => {
            let earth = to_ecliptic().apply(-moon::geocentric_position(now));
            let y = pole.cross(earth);
            let y = y / y.norm();
            Attitude::with_axes(y.cross(pole), y, pole)
        }
    }
}

/// Something in the station frame of `now` on the map.
fn on_map(now: Et, body: Body, (r, v): (Vec3, Vec3), attitude: Attitude) -> Seen {
    let turn = match body {
        Body::Earth => to_ecliptic().times(axes(now)),
        Body::Moon => body::moon_axes(),
    };
    let (r, v) = from_middle(body, now, r, v);
    let (near, v) = (turn.apply(r), turn.apply(v));
    // The velocity stays the one against the body: that is the one its orbit follows from.
    let r = match body {
        Body::Earth => near,
        Body::Moon => near + to_ecliptic().apply(moon::geocentric_position(now)),
    };
    Seen {
        body,
        near,
        r,
        v,
        attitude: turn.times(attitude),
    }
}

/// Turn from the equatorial axes to those of the ecliptic, both of J2000.
pub(crate) fn to_ecliptic() -> Attitude {
    Attitude::about(Vec3::new(1.0, 0.0, 0.0), OBLIQUITY_J2000).inverse()
}

/// The middle of a station at `now` on the map. Its axes are those of the station frame.
#[must_use]
pub fn station_on_map(station: Station, now: Et) -> Seen {
    let at = (station.centre(), Vec3::ZERO);
    on_map(now, station.body(), at, Attitude::IDENTITY)
}

/// The state of a ship: the only one there is, whoever looks at it and from where.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Record {
    /// The kind of ship.
    pub class: Class,
    /// Fuel left.
    pub fuel: Kilograms,
    /// Hull left, from 1 down to 0.
    pub hull: f64,
    /// Guided missiles left in the tubes …
    pub tubes: u32,
    /// … and in the magazine.
    pub stock: u32,
    /// Decoys left.
    pub decoys: u32,
    /// Ships lost so far.
    pub lost: u32,
    /// Where it is …
    pub place: Whereabouts,
    /// … and when.
    pub at: Et,
}

impl Record {
    /// A new ship, docked at Carillon.
    #[must_use]
    pub fn new(class: Class, at: Et) -> Self {
        Self {
            class,
            fuel: TANK,
            hull: 1.0,
            tubes: tubes(class),
            stock: magazine(class),
            decoys: DECOYS,
            lost: 0,
            place: Whereabouts::Docked(Port::first(Station::Carillon)),
            at,
        }
    }

    /// The ship on the map.
    #[must_use]
    pub fn on_map(&self) -> Seen {
        match self.place {
            Whereabouts::Docked(port) => {
                let there = port.place() + port.axis() * self.class.port();
                on_map(
                    self.at,
                    port.station.body(),
                    (there, Vec3::ZERO),
                    Attitude::facing(-port.axis()),
                )
            }
            Whereabouts::Free {
                body,
                r,
                v,
                attitude,
                ..
            } => on_map(self.at, body, (r, v), attitude),
            Whereabouts::Passage(p) => match p.course(self.class) {
                Some(course) => course.fix(self.at).into(),
                None => station_on_map(p.goal, self.at),
            },
        }
    }

    /// What the ship's computer makes of it once nobody is on board. At a station with several
    /// ports it takes the first; who puts the ship there looks for a free one, see
    /// [`crate::sortie::State::resume`].
    #[must_use]
    pub fn alone(self) -> Self {
        let place = match self.place {
            Whereabouts::Free { body, r, goal, .. } if is_near(body, r) => {
                let goal = if goal.body() == body {
                    goal
                } else {
                    body.home()
                };
                Whereabouts::Docked(Port::first(goal))
            }
            Whereabouts::Free { body, r, v, .. } => {
                let (r, v) = from_middle(body, self.at, r, v);
                if is_safe(body, &Orbit::of(body, r, v, 1)) {
                    self.place
                } else {
                    Whereabouts::Docked(Port::first(body.home()))
                }
            }
            // The course is known to its end.
            other => other,
        };
        Self { place, ..self }
    }

    /// What has become of the ship by `now` if nobody was on board meanwhile.
    #[must_use]
    pub fn by(self, now: Et) -> Self {
        if let Whereabouts::Passage(p) = self.place {
            return self.under_way(p, now);
        }
        let away = Seconds(now.0 - self.at.0);
        if away.0 <= BREAK.0 {
            return Self { at: now, ..self };
        }
        let mut s = self.alone();
        s.at = now;
        if let Whereabouts::Free {
            body,
            r,
            v,
            attitude,
            ..
        } = &mut s.place
        {
            let there = from_middle(*body, self.at, *r, *v);
            if let Some(there) = drift(*body, there.0, there.1, away) {
                // Among the stars the station frame of then and the one of now are two.
                let frame = Frame::new(*body, self.at, away);
                (*r, *v) = frame.back(there.0 + body.centre(), there.1);
                *attitude = frame.turn.inverse().times(*attitude);
            }
        }
        s
    }
}

impl Record {
    /// What has become of a ship on a passage: it goes on, or it has come to rest at the end, and what
    /// happens from there on is as for any other.
    fn under_way(self, p: Passage, now: Et) -> Self {
        let Some(course) = p.course(self.class) else {
            // Cannot be: it was flown before. Then it is there already.
            let place = Whereabouts::Docked(Port::first(p.goal));
            return Self {
                place,
                at: now,
                ..self
            };
        };
        let fuel = course.fuel(now);
        if now < p.arrive {
            return Self {
                fuel,
                at: now,
                ..self
            };
        }
        let (r, attitude) = course.end();
        let place = Whereabouts::Free {
            body: p.goal.body(),
            r,
            v: Vec3::ZERO,
            attitude,
            goal: p.goal,
        };
        Self {
            fuel,
            place,
            at: p.arrive,
            ..self
        }
        .by(now)
    }
}

/// Place and velocity from the middle of a body, of something in its station frame at `now`; the
/// axes are those of a flight that begins at that moment.
fn from_middle(body: Body, now: Et, r: Vec3, v: Vec3) -> (Vec3, Vec3) {
    let (r, v) = Frame::new(body, now, Seconds::ZERO).out(r, v);
    (r - body.centre(), v)
}

/// Whether a place in the station frame is so close to a station that the ship's computer docks.
#[must_use]
pub fn is_near(body: Body, r: Vec3) -> bool {
    let near = |s: &Station| (r - s.centre()).norm() < HOMING.0;
    body.stations().iter().any(near)
}

/// Whether a ship on this orbit can be left alone: it stays out of the air and in reach.
#[must_use]
pub fn is_safe(body: Body, orbit: &Orbit) -> bool {
    let (low, high) = match body {
        Body::Earth => (AIR_TOP, REACH),
        Body::Moon => (LOW_AT_MOON, REACH_AT_MOON),
    };
    orbit.low.0 > low.0 && orbit.high.is_some_and(|h| h.0 < high.0)
}

/// Where a ship is on its orbit round a body (from its middle) after `time` with all engines off, `None` if the orbit is not
/// [safe](is_safe). By Kepler's equation, so that weeks cost no more than minutes.
#[must_use]
pub fn drift(body: Body, r: Vec3, v: Vec3, time: Seconds) -> Option<(Vec3, Vec3)> {
    let mu = body.gm();
    let orbit = Orbit::of(body, r, v, 1);
    let period = orbit.period.filter(|_| is_safe(body, &orbit))?.0;
    let e = orbit.eccentricity;
    let pace = 2.0 * PI / period;
    let a = libm::cbrt(mu / (pace * pace));
    // Towards the lowest point, and at a right angle to it along the flight.
    let ahead = orbit.low_at / orbit.low_at.norm();
    let normal = r.cross(v);
    let side = (normal / normal.norm()).cross(ahead);
    // Whole turns change nothing.
    let since = (time.0 - orbit.to_low.0) / period;
    let mean = (since - since.floor()) * 2.0 * PI;
    let ecc = solve_kepler(Radians(mean), e).0;
    let (s, c) = (libm::sin(ecc), libm::cos(ecc));
    let flat = (1.0 - e * e).sqrt();
    let fast = (mu / a).sqrt() / (1.0 - e * c);
    Some((
        ahead * (a * (c - e)) + side * (a * flat * s),
        ahead * (-fast * s) + side * (fast * flat * c),
    ))
}
