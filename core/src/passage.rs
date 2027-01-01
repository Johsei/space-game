//! From the Earth to the Moon and back with the own ship (AP-36a, E-075): from a station of one body to
//! a station of the other, in real time, whether the player is on board or not.
//!
//! The ship's computer flies. It casts off, takes the ship round the station to where nothing is in
//! the way of the engine, waits for the moment to ignite and then flies a [`voyage`](crate::voyage)
//! under the gravity of Earth, Moon and Sun. It ends at rest a few kilometres from the station;
//! from there the ship docks like any other, by hand or by its own pilot.
//!
//! **A passage is a few numbers** ([`Passage`]) from which everything follows again and again
//! ([`Course`]): the server, every phone and the next day come to the same place without telling each
//! other. So nothing has to be calculated while nobody is there, and it always ends safely
//! (architecture rule 5).
//!
//! **Simplifications.** The path is known beforehand: on it nothing pushes the ship, and it touches
//! nothing. Between casting off and ignition it moves as if on a rail in the station frame. Where one
//! burn follows another in a different direction the nose takes two minutes to swing over while the
//! thrust already goes the new way. The same mass and engine for all classes, see [`crate::class`].

use crate::body::{self, Body, Frame};
use crate::class::Class;
use crate::constants::G0;
use crate::game::crew;
use crate::helm::mass;
use crate::moon;
use crate::pilot::{Attitude, Port, Station};
use crate::region::{Centre, MOON_INFLUENCE};
use crate::time::{et_to_unix, unix_to_et};
use crate::units::{
    Et, Kilograms, Meters, MetersPerSecond, MetersPerSecondSquared, Seconds, UnixTime,
};
use crate::universe::{axes, is_near, to_ecliptic};
use crate::vec3::{StateVector, Vec3};
use crate::voyage::{End, FLIP_DURATION, SLOT, Voyage, Wish, fixed_voyage, plan_course};

/// How to fly: the corners of the travel triangle (Konzept §4.4). The numbers are provisional.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Pace {
    /// Accelerating and braking all the way at one g: everybody walks as on the ground.
    Fast,
    /// The same at 0.3 g.
    Gentle,
    /// Short burns at one g and a long coast without weight; overnight, with the least fuel.
    Coasting,
}

impl Pace {
    /// All of them, the earliest arrival first.
    pub const ALL: [Self; 3] = [Self::Fast, Self::Gentle, Self::Coasting];

    /// Acceleration during the burns.
    #[must_use]
    pub const fn acceleration(self) -> MetersPerSecondSquared {
        MetersPerSecondSquared(match self {
            Self::Fast | Self::Coasting => G0,
            Self::Gentle => 0.3 * G0,
        })
    }
}

/// So long the coasting passage takes at most: from the evening to the next morning.
pub const NIGHT: Seconds = Seconds(11.0 * 3_600.0);
/// Fuel that has to be left at the end, for docking and for the way out of trouble.
pub const RESERVE: Kilograms = Kilograms::from_tonnes(5.0);
/// How far from everything belonging to a station the engine burns, m.
const CLEAR: f64 = 400.0;
/// How far from the middle of a station the ship comes to rest, besides the station's own size, m.
const HALT: f64 = 2_500.0;
/// Hardest push while the ship moves away from the station, m/s².
const NUDGE: f64 = 0.5;
/// Time to turn the ship before the engine ignites.
const TURNING: Seconds = Seconds(60.0);
/// Half of the time in which the nose swings from one burn to the next.
const SWING: Seconds = Seconds(60.0);
/// The engine takes this long to its full push.
const SPOOL: f64 = 4.0;
/// Moments to ignite that are tried: one turn round the Earth.
const IGNITIONS: (u32, Seconds) = (19, Seconds(300.0));

/// A place in the station frame of a body, at rest there.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Roads {
    /// Whose station frame it is.
    pub body: Body,
    /// The place in it, m.
    pub at: Vec3,
}

impl End for Roads {
    fn state(&self, et: Et) -> StateVector {
        let (r, v) = Frame::new(self.body, et, Seconds::ZERO).out(self.at, Vec3::ZERO);
        let turn = to_stars(self.body, et);
        let near = StateVector {
            r: turn.apply(r - self.body.centre()),
            v: turn.apply(v),
        };
        let middle = middle(self.body, et);
        StateVector {
            r: near.r + middle.r,
            v: near.v + middle.v,
        }
    }

    fn around(&self) -> Centre {
        match self.body {
            Body::Earth => Centre::Earth,
            Body::Moon => Centre::Moon,
        }
    }
}

/// Turn from the axes of a flight that begins at `et`, at this body, to those of the region
/// (equatorial).
fn to_stars(body: Body, et: Et) -> Attitude {
    match body {
        Body::Earth => axes(et),
        Body::Moon => to_ecliptic().inverse().times(body::moon_axes()),
    }
}

/// The middle of a body in the region.
fn middle(body: Body, et: Et) -> StateVector {
    match body {
        Body::Earth => StateVector::default(),
        Body::Moon => moon::geocentric_state(et),
    }
}

/// The other one.
const fn other(body: Body) -> Body {
    match body {
        Body::Earth => Body::Moon,
        Body::Moon => Body::Earth,
    }
}

/// Everything one has to know of a passage.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Passage {
    /// Where it leads. It starts at the other body.
    pub goal: Station,
    /// The port that the ship leaves; `None`: it was under way.
    pub port: Option<Port>,
    /// Where the ship was at the start, in the station frame there …
    pub from: Vec3,
    /// … and how it was turned.
    pub attitude: Attitude,
    /// Casting off.
    pub depart: Et,
    /// Ignition.
    pub ignition: Et,
    /// At rest before the station.
    pub arrive: Et,
    /// Acceleration during the burns.
    pub acceleration: MetersPerSecondSquared,
    /// Fuel at the start.
    pub fuel: Kilograms,
}

/// What the ship does on a passage.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Leg {
    /// Moving away from the station and waiting for the moment to ignite.
    Leaving,
    /// Speeding up.
    Burn,
    /// Engine off: no weight.
    Coast,
    /// The same while the ship turns round.
    Flip,
    /// Slowing down.
    Braking,
    /// It is over.
    There,
}

/// A ship on a passage at a moment, in the region frame (from the middle of the Earth, equatorial).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Fix {
    /// The moment.
    pub at: Et,
    /// What it does.
    pub leg: Leg,
    /// Place and velocity.
    pub state: StateVector,
    /// How it is turned.
    pub attitude: Attitude,
    /// Push of the engine, m/s².
    pub push: f64,
    /// Fuel left.
    pub fuel: Kilograms,
}

impl Fix {
    /// The body it belongs to.
    #[must_use]
    pub fn body(&self) -> Body {
        if (self.state.r - middle(Body::Moon, self.at).r).norm() < MOON_INFLUENCE.0 {
            Body::Moon
        } else {
            Body::Earth
        }
    }

    /// Place and velocity from the middle of the body it belongs to, and how it is turned: in the
    /// axes that `turn` leads to.
    fn seen_from_body(&self, turn: Attitude) -> (Body, Vec3, Vec3, Attitude) {
        let body = self.body();
        let m = middle(body, self.at);
        (
            body,
            turn.apply(self.state.r - m.r),
            turn.apply(self.state.v - m.v),
            turn.times(self.attitude),
        )
    }

    /// In the axes of a flight that began at `began`, see [`crate::body`].
    #[must_use]
    pub fn in_flight(&self, began: Et) -> (Vec3, Vec3, Attitude) {
        let (body, r, v, a) = self.seen_from_body(to_stars(self.body(), began).inverse());
        (r + body.centre(), v, a)
    }

    /// In the axes of the map: the ecliptic.
    #[must_use]
    pub fn on_map(&self) -> (Body, Vec3, Vec3, Attitude) {
        self.seen_from_body(to_ecliptic())
    }
}

/// The whole way of a passage.
#[derive(Clone, Debug, PartialEq)]
pub struct Course {
    /// What it follows from.
    pub passage: Passage,
    /// The flight from ignition to the end.
    pub voyage: Voyage<Roads>,
    /// The way from the port to the place of ignition, in the station frame.
    way: Vec<Vec3>,
    /// When one burn follows another in a different direction.
    turns: Vec<Et>,
}

/// From 0 to 1 with no speed at both ends.
fn smooth(x: f64) -> f64 {
    let x = x.clamp(0.0, 1.0);
    x * x * (3.0 - 2.0 * x)
}

fn unit(v: Vec3) -> Vec3 {
    let n = v.norm();
    if n > 0.0 { v / n } else { v }
}

/// Between two attitudes, on the shortest way.
fn between(a: Attitude, b: Attitude, share: f64) -> Attitude {
    let turn = a.inverse().times(b).vector();
    let angle = turn.norm();
    if angle < 1e-12 {
        return a;
    }
    a.times(Attitude::about(turn / angle, angle * share))
}

/// Nose along `nose` in the region frame, top towards the pole of the ecliptic.
fn level(nose: Vec3) -> Attitude {
    let turn = to_stars(Body::Moon, Et(0.0));
    turn.times(Attitude::facing(unit(turn.inverse().apply(nose))))
}

/// The place next to `at` from which a straight way towards `way` (length 1) passes no station of
/// the body closer than [`CLEAR`].
fn beside(body: Body, mut at: Vec3, way: Vec3) -> Vec3 {
    // Three stations at most: twice round is enough.
    for _ in 0..2 {
        for s in body.stations() {
            let to = s.centre() - at;
            let ahead = to.dot(way).max(0.0);
            let off = at + way * ahead - s.centre();
            let room = s.size() + CLEAR;
            if off.norm() >= room {
                continue;
            }
            let side = off - way * off.dot(way);
            // Straight through the middle every side is as good as another.
            let any = way.cross(Vec3::new(0.0, 1.0, 0.0));
            let side = if side.norm() > 1.0 { side } else { any };
            let have = off - side * (off.dot(side) / side.dot(side));
            let need = (room * room - have.dot(have)).max(0.0).sqrt();
            at = at + unit(side) * (need - off.dot(unit(side)) + 1.0);
        }
    }
    at
}

impl Passage {
    /// Where the ship comes from.
    #[must_use]
    pub const fn origin(&self) -> Body {
        other(self.goal.body())
    }

    /// The first part of the way: out of the port and away from the station. Empty for a ship that
    /// is under way already.
    fn way_out(&self, class: Class) -> Vec<Vec3> {
        let mut way = vec![self.from];
        if let Some(port) = self.port {
            if port.station == Station::Tidewater {
                way.push(self.from + port.axis() * 55.0);
            }
            way.push(port.roads(class));
        }
        way
    }

    /// Flies it: everything about it, `None` if there is no such way.
    #[must_use]
    pub fn course(&self, class: Class) -> Option<Course> {
        let mut way = self.way_out(class);
        let last = way.last().copied().unwrap_or(self.from);
        let start = |at| Roads {
            body: self.origin(),
            at,
        };
        let end = |at| Roads {
            body: self.goal.body(),
            at,
        };
        let fly = |a: Vec3, b: Vec3| {
            fixed_voyage(
                (start(a), end(b)),
                (self.depart, self.ignition, self.arrive),
                self.acceleration,
                crew::EXHAUST_VELOCITY,
            )
        };
        // The direction of the burns hardly depends on a few kilometres: fly once to learn it.
        let home = self.goal.centre();
        let v = fly(last, home)?;
        let push = |body: Body, et: Et| {
            let turn = to_stars(body, et).times(Frame::new(body, et, Seconds::ZERO).turn);
            unit(turn.inverse().apply(v.path.thrust(et)))
        };
        let away = push(self.origin(), self.ignition);
        let from = push(self.goal.body(), self.arrive);
        let begin = beside(self.origin(), last, away);
        let halt = home + from * (self.goal.size() + HALT);
        let voyage = fly(begin, beside(self.goal.body(), halt, from))?;
        // Round the nearest station, not through it.
        let near = |s: &&Station| (last - s.centre()).norm();
        let by_distance = |a: &&Station, b: &&Station| near(a).total_cmp(&near(b));
        if let Some(s) = self.origin().stations().iter().min_by(by_distance) {
            let (a, b) = (last - s.centre(), begin - s.centre());
            let angle = libm::acos((unit(a).dot(unit(b))).clamp(-1.0, 1.0));
            let axis = unit(a.cross(b));
            for i in 1..12 {
                let x = f64::from(i) / 12.0;
                let turned = Attitude::about(axis, angle * x).apply(unit(a));
                if angle > 0.1 {
                    way.push(s.centre() + turned * (a.norm() + (b.norm() - a.norm()) * x));
                }
            }
        }
        way.push(begin);
        let steps = voyage.path.steps().windows(2);
        let turns = steps
            .filter(|s| {
                let (a, b) = (s[0].thrust1, s[1].thrust0);
                a.norm() > 0.0 && b.norm() > 0.0 && (a - b).norm() > 0.01 * a.norm()
            })
            .map(|s| s[1].t0)
            .collect();
        Some(Course {
            passage: *self,
            voyage,
            way,
            turns,
        })
    }
}

impl Course {
    /// Where the ship is on its way to the place of ignition, in the station frame.
    fn leaving(&self, et: Et) -> Vec3 {
        let p = &self.passage;
        let length = |w: &[Vec3]| w.windows(2).map(|x| (x[1] - x[0]).norm()).sum::<f64>();
        // It stops where the way turns sharply: at the end of the pier and before the station.
        let legs = match p.port.map(|x| x.station) {
            Some(Station::Tidewater) => 2,
            Some(_) => 1,
            None => 0,
        };
        let cuts: Vec<&[Vec3]> = (0..legs)
            .map(|i| &self.way[i..=i + 1])
            .chain([&self.way[legs..]])
            .collect();
        // x²(3 − 2x) over the time T pushes with 6·L/T² at most.
        let time = |l: f64| (6.0 * l / NUDGE).sqrt();
        let all: f64 = cuts.iter().map(|c| time(length(c))).sum();
        let given = (p.ignition - p.depart).0 - TURNING.0;
        let mut t = (et - p.depart).0 * (all / given.max(1.0)).max(1.0);
        for cut in &cuts {
            let l = length(cut);
            let total = time(l);
            if t < total {
                let mut s = l * smooth(t / total);
                for x in cut.windows(2) {
                    let d = (x[1] - x[0]).norm();
                    if s <= d && d > 0.0 {
                        return x[0] + (x[1] - x[0]) * (s / d);
                    }
                    s -= d;
                }
                break;
            }
            t -= total;
        }
        // Between two cuts this is where the next begins; `t` is left over only at the end.
        self.way.last().copied().unwrap_or(p.from)
    }

    /// The direction of the nose while the engine burns, in the region frame.
    fn burning(&self, et: Et) -> Attitude {
        let v = &self.voyage;
        // Inside of a burn, not at its ends.
        let et = if et <= v.burn_end {
            Et(et.0.clamp(v.ignition.0, v.burn_end.0 - 1.0))
        } else {
            Et(et.0.clamp(v.braking_start.0 + 1.0, v.arrive.0))
        };
        level(v.path.thrust(et))
    }

    /// The same, turning over slowly from one burn to the next.
    fn steered(&self, et: Et) -> Attitude {
        let v = &self.voyage;
        let burn = |a: Et, b: Et| {
            let near = |t: &&Et| (et - **t).0.abs() < SWING.0;
            let Some(&t) = self.turns.iter().find(near) else {
                return self.burning(et);
            };
            let (from, to) = (t - SWING, t + SWING);
            let (from, to) = (Et(from.0.max(a.0)), Et(to.0.min(b.0)));
            between(
                self.burning(from),
                self.burning(to),
                smooth((et - from) / (to - from)),
            )
        };
        if et <= v.burn_end {
            burn(v.ignition, v.burn_end - Seconds(1.0))
        } else if et >= v.braking_start {
            burn(v.braking_start + Seconds(1.0), v.arrive)
        } else {
            let x = (et - v.flip_start()) / FLIP_DURATION;
            between(
                self.burning(v.burn_end),
                self.burning(v.braking_start + Seconds(1.0)),
                smooth(x),
            )
        }
    }

    /// How long the engine has burnt until `et`.
    fn burnt(&self, et: Et) -> f64 {
        let v = &self.voyage;
        let first = (et.0.min(v.burn_end.0) - v.ignition.0).max(0.0);
        first + (et.0.min(v.arrive.0) - v.braking_start.0).max(0.0)
    }

    /// Fuel left at `et`, by the rocket equation.
    #[must_use]
    pub fn fuel(&self, et: Et) -> Kilograms {
        let p = &self.passage;
        let dv = p.acceleration.0 * self.burnt(et);
        let all = mass(p.fuel).0 * libm::exp(-dv / crew::EXHAUST_VELOCITY.0);
        Kilograms((all - mass(Kilograms::ZERO).0).max(0.0))
    }

    /// Where the ship is at a moment and what it does. Before the start and after the end it stays
    /// where it is with the station.
    #[must_use]
    pub fn fix(&self, et: Et) -> Fix {
        let (p, v) = (&self.passage, &self.voyage);
        let fuel = self.fuel(et);
        if et < p.ignition {
            let place = |et: Et| Roads {
                body: p.origin(),
                at: self.leaving(Et(et.0.max(p.depart.0))),
            };
            let turn =
                to_stars(p.origin(), et).times(Frame::new(p.origin(), et, Seconds::ZERO).turn);
            let half = Seconds(0.5);
            let mut state = place(et).state(et);
            // The part that is its own way.
            state.v = state.v + turn.apply(place(et + half).at - place(et - half).at);
            // It turns in the last part of the time, away from the walls.
            let long = (p.ignition - p.depart).0;
            let x = ((et - p.depart).0 / long - 0.6) / 0.4;
            return Fix {
                at: et,
                leg: Leg::Leaving,
                state,
                attitude: between(turn.times(p.attitude), self.steered(p.ignition), smooth(x)),
                push: 0.0,
                fuel,
            };
        }
        let (leg, lit) = if et >= p.arrive {
            (Leg::There, None)
        } else if et < v.burn_end {
            (Leg::Burn, Some((v.ignition, v.burn_end)))
        } else if et < v.flip_start() {
            (Leg::Coast, None)
        } else if et < v.braking_start {
            (Leg::Flip, None)
        } else {
            (Leg::Braking, Some((v.braking_start, v.arrive)))
        };
        let push = lit.map_or(0.0, |(from, to)| {
            let edge = (et - from).0.min((to - et).0);
            p.acceleration.0 * (edge / SPOOL).clamp(0.0, 1.0)
        });
        Fix {
            at: et,
            leg,
            state: if et >= p.arrive {
                v.destination.state(et)
            } else {
                v.path.at(et)
            },
            attitude: self.steered(Et(et.0.min(p.arrive.0))),
            push,
            fuel,
        }
    }

    /// Where it ends, in the station frame there, and how the ship is turned in it.
    #[must_use]
    pub fn end(&self) -> (Vec3, Attitude) {
        let p = &self.passage;
        let body = p.goal.body();
        let turn = to_stars(body, p.arrive)
            .times(Frame::new(body, p.arrive, Seconds::ZERO).turn)
            .inverse();
        (
            self.voyage.destination.at,
            turn.times(self.steered(p.arrive)),
        )
    }

    /// The way as a line, `points` + 1 places from ignition to the end, from the middle of `body` as
    /// it stands at `et`, in the axes that `turn` leads to.
    fn drawn(&self, body: Body, et: Et, turn: Attitude, points: u32) -> Vec<Vec3> {
        let v = &self.voyage;
        let (long, here) = (v.arrive - v.ignition, middle(body, et).r);
        (0..=points)
            .map(|i| v.ignition + long * (f64::from(i) / f64::from(points.max(1))))
            .map(|t| turn.apply(v.path.at(t).r - here))
            .collect()
    }

    /// The way as a line on the map at `et`, in the axes and from the middle of the body that
    /// [`Fix::on_map`] tells for that moment.
    #[must_use]
    pub fn line(&self, et: Et, points: u32) -> Vec<Vec3> {
        self.drawn(self.fix(et).body(), et, to_ecliptic(), points)
    }

    /// The same in the axes of a flight that began at `began`.
    #[must_use]
    pub fn line_in_flight(&self, began: Et, et: Et, points: u32) -> Vec<Vec3> {
        let body = self.fix(et).body();
        self.drawn(body, et, to_stars(body, began).inverse(), points)
    }

    /// How far it is yet.
    #[must_use]
    pub fn left(&self, et: Et) -> Meters {
        Meters((self.fix(et).state.r - self.voyage.destination.state(et).r).norm())
    }
}

/// A ship that could leave.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Departure {
    /// The kind of ship.
    pub class: Class,
    /// Its fuel.
    pub fuel: Kilograms,
    /// The body whose station frame the rest is in.
    pub body: Body,
    /// The port it lies at.
    pub port: Option<Port>,
    /// Where it is.
    pub r: Vec3,
    /// How fast it moves there.
    pub v: Vec3,
    /// How it is turned.
    pub attitude: Attitude,
}

/// Why a ship cannot leave from here.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Hindrance {
    /// The goal is at the same body.
    Here,
    /// Too far from every station.
    Far,
    /// Under way, but too close to a station: the way would lead through walls.
    Close,
    /// Too fast.
    Fast,
    /// Not enough fuel for this way to fly.
    Fuel,
    /// The planner finds no way.
    NoWay,
}

/// Up to this speed against the stations a ship under way may begin a passage.
pub const CALM: MetersPerSecond = MetersPerSecond(15.0);

impl Departure {
    /// Whether the ship may leave for a station.
    ///
    /// # Errors
    /// What is in the way.
    pub fn may_leave(&self, goal: Station) -> Result<(), Hindrance> {
        if goal.body() == self.body {
            return Err(Hindrance::Here);
        }
        if self.port.is_some() {
            return Ok(());
        }
        if !is_near(self.body, self.r) {
            return Err(Hindrance::Far);
        }
        let room = |s: &Station| (self.r - s.centre()).norm() - s.size();
        if self
            .body
            .stations()
            .iter()
            .any(|s| room(s) < self.class.length())
        {
            return Err(Hindrance::Close);
        }
        if self.v.norm() > CALM.0 {
            return Err(Hindrance::Fast);
        }
        Ok(())
    }

    /// A passage from here with these numbers.
    #[must_use]
    pub fn passage(
        &self,
        goal: Station,
        depart: Et,
        (ignition, arrive): (Et, Et),
        acceleration: MetersPerSecondSquared,
    ) -> Passage {
        Passage {
            goal,
            port: self.port,
            from: self.r,
            attitude: self.attitude,
            depart,
            ignition,
            arrive,
            acceleration,
            fuel: self.fuel,
        }
    }

    /// The best passage of this kind that leaves at `now`.
    ///
    /// # Errors
    /// What is in the way.
    pub fn plan(&self, goal: Station, pace: Pace, now: Et) -> Result<Course, Hindrance> {
        self.may_leave(goal)?;
        let ends = (
            Roads {
                body: self.body,
                at: self.r,
            },
            Roads {
                body: goal.body(),
                at: goal.centre(),
            },
        );
        let night = unix_to_et(UnixTime(
            (et_to_unix(now + NIGHT).0 / SLOT.0).floor() * SLOT.0,
        ));
        let wish = Wish {
            depart: now,
            ready: now + self.time_to_leave(),
            tries: IGNITIONS,
            acceleration: pace.acceleration(),
            latest: (pace == Pace::Coasting).then_some(night),
        };
        let v = plan_course(ends, wish, crew::EXHAUST_VELOCITY).ok_or(Hindrance::NoWay)?;
        let times = (v.ignition, v.arrive);
        let course = self
            .passage(goal, now, times, pace.acceleration())
            .course(self.class)
            .ok_or(Hindrance::NoWay)?;
        course.affordable()?;
        Ok(course)
    }

    /// How long the way out takes at least, with time to turn.
    #[must_use]
    pub const fn time_to_leave(&self) -> Seconds {
        Seconds(match (self.port, self.body) {
            (Some(_), Body::Moon) => 420.0,
            (None, Body::Moon) => 300.0,
            _ => 240.0,
        })
    }
}

impl Course {
    /// Whether the fuel suffices.
    ///
    /// # Errors
    /// [`Hindrance::Fuel`]
    pub fn affordable(&self) -> Result<(), Hindrance> {
        if self.fuel(self.passage.arrive).0 < RESERVE.0 {
            return Err(Hindrance::Fuel);
        }
        Ok(())
    }

    /// Length of the way.
    #[must_use]
    pub fn distance(&self) -> Meters {
        self.voyage.profile.distance
    }
}
