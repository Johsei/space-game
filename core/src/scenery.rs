//! What stands in the way of shots besides ships, missiles and drones (E-078): stations, the civil
//! traffic and ships that lie at a port. Built anew for a step, kept nowhere.
//!
//! **Simplifications**: a station is as solid as its outline ([`crate::station::solids`]); a
//! bundle of rounds ends whole where its middle does; neither stations nor civil vessels lose
//! more than their looks, and nobody minds.

use crate::Vec3;
use crate::body::Frame;
use crate::civil::Vessel;
use crate::class::{Ball, Class};
use crate::pilot::Attitude;
use crate::station::{Solid, Station};

/// Numbers from here on are parts of stations, see [`Thing::id`]; ships never get that far.
pub const STATIONS: u32 = 0xE000_0000;
/// Numbers from here on are civil vessels.
pub const VESSELS: u32 = 0xF000_0000;

/// Something that takes scars besides ships.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Thing {
    /// A part of a station that turns as one, see [`Station::part`]. 0 stands still.
    Station(Station, u8),
    /// A vessel of the civil traffic by its [`Vessel::number`].
    Vessel(u8),
}

impl Thing {
    /// Its number in [`crate::wear::Wear`] and in events.
    #[must_use]
    pub fn id(self) -> u32 {
        match self {
            Self::Station(s, part) => {
                let k = Station::ALL.iter().position(|x| *x == s).unwrap_or(0);
                STATIONS + 16 * k as u32 + u32::from(part)
            }
            Self::Vessel(n) => VESSELS + u32::from(n),
        }
    }

    /// What has this number; `None` for a ship.
    #[must_use]
    pub fn of(id: u32) -> Option<Self> {
        if id >= VESSELS {
            return u8::try_from(id - VESSELS).ok().map(Self::Vessel);
        }
        let k = id.checked_sub(STATIONS)?;
        let station = Station::ALL.get(k as usize / 16)?;
        Some(Self::Station(*station, (k % 16) as u8))
    }
}

/// Where a shot ended.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stop {
    /// What it hit, if that takes scars.
    pub thing: Option<Thing>,
    /// Share of the way until there.
    pub share: f64,
    /// The place in the axes of the thing, and the way there, length 1.
    pub at: Vec3,
    /// See [`Stop::at`].
    pub way: Vec3,
}

/// A station between two moments.
#[derive(Clone, Debug)]
struct Walls {
    station: Station,
    was: Frame,
    now: Frame,
    solids: Vec<Solid>,
    steps: u32,
    sun: Vec3,
}

/// Something made of balls between two moments: places and attitude.
#[derive(Clone, Copy, Debug)]
struct Hulk {
    thing: Option<Thing>,
    was: Vec3,
    now: Vec3,
    attitude: Attitude,
    hull: &'static [Ball],
    /// Radius of a ball around all of it, m.
    size: f64,
}

/// Everything that stands in the way during a step.
#[derive(Clone, Debug, Default)]
pub struct Scenery {
    walls: Vec<Walls>,
    hulks: Vec<Hulk>,
}

impl Scenery {
    /// Adds a station: its frame before and after the step, and what its turning parts need.
    pub fn station(&mut self, station: Station, was: Frame, now: Frame, steps: u32, sun: Vec3) {
        self.walls.push(Walls {
            station,
            was,
            now,
            solids: crate::station::solids(station, steps, sun),
            steps,
            sun,
        });
    }

    /// Adds a vessel of the civil traffic.
    pub fn vessel(&mut self, x: &Vessel, was: Frame, now: Frame, dt: f64) {
        self.hulks.push(Hulk {
            thing: Some(Thing::Vessel(x.number)),
            was: was.out(x.r, x.v).0,
            now: now.out(x.r + x.v * dt, x.v).0,
            attitude: now.turn.times(x.attitude),
            hull: x.kind.hull(),
            size: size(x.kind.hull()),
        });
    }

    /// Adds a ship that lies somewhere, place and attitude in the station frame.
    pub fn parked(&mut self, class: Class, r: Vec3, attitude: Attitude, was: Frame, now: Frame) {
        self.hulks.push(Hulk {
            thing: None,
            was: was.out(r, Vec3::ZERO).0,
            now: now.out(r, Vec3::ZERO).0,
            attitude: now.turn.times(attitude),
            hull: class.hull(),
            size: size(class.hull()),
        });
    }

    /// Where something that flew from `before` to `after` during the step was stopped. Else the
    /// room that `after` has left to the nearest station, m: it cannot hit one before that.
    pub fn stop(&self, before: Vec3, after: Vec3, clear: f64) -> Result<Stop, f64> {
        let mut best: Option<Stop> = None;
        let mut room = f64::INFINITY;
        let nearer = |best: &Option<Stop>, share: f64| best.is_none_or(|b| share < b.share);
        for h in &self.hulks {
            let (a, b) = (before - h.was, after - h.now);
            if let Some((share, at, way)) = h.meet(a, b).filter(|m| nearer(&best, m.0)) {
                let thing = h.thing;
                best = Some(Stop {
                    thing,
                    share,
                    at,
                    way,
                });
            }
        }
        if clear > 0.0 && best.is_none() {
            return Err(clear);
        }
        for w in &self.walls {
            let put = |f: &Frame, p: Vec3| w.station.local(f.back(p, Vec3::ZERO).0);
            let (a, b) = (put(&w.was, before), put(&w.now, after));
            match w.meet(a, b) {
                Ok((share, at)) if nearer(&best, share) => {
                    let (part, angle) = w.station.part(at, w.steps, w.sun);
                    best = Some(Stop {
                        thing: Some(Thing::Station(w.station, part)),
                        share,
                        at: about_y(at, -angle),
                        way: about_y(unit(b - a), -angle),
                    });
                }
                Ok(_) => {}
                Err(left) => room = room.min(left),
            }
        }
        best.ok_or(room)
    }

    /// Whether nothing stands between two places at the end of the step, with `beside` m to spare.
    #[must_use]
    pub fn sees(&self, from: Vec3, to: Vec3, beside: f64) -> bool {
        let blocked = |h: &Hulk| {
            let way = to - from;
            let t = ((h.now - from).dot(way) / way.dot(way).max(1e-9)).clamp(0.0, 1.0);
            (from + way * t - h.now).norm() < h.size + beside
                && h.hull.iter().any(|b| {
                    let at = h.now + h.attitude.apply(b.0);
                    let t = ((at - from).dot(way) / way.dot(way).max(1e-9)).clamp(0.0, 1.0);
                    (from + way * t - at).norm() < b.1 + beside
                })
        };
        if self.hulks.iter().any(blocked) {
            return false;
        }
        self.walls.iter().all(|w| {
            let put = |p: Vec3| w.station.local(w.now.back(p, Vec3::ZERO).0);
            w.meet(put(from), put(to)).is_err()
        })
    }
}

impl Hulk {
    /// Share of the way from `a` to `b` (relative to its middle) at which it is hit, where, and the
    /// way there, both in its own axes.
    fn meet(&self, a: Vec3, b: Vec3) -> Option<(f64, Vec3, Vec3)> {
        let long = (b - a).norm();
        if long < 1e-9 || a.norm() > self.size + long {
            return None;
        }
        let back = self.attitude.inverse();
        let (a, way) = (back.apply(a), back.apply((b - a) / long));
        let hit = |&(middle, radius): &Ball| {
            let to = middle - a;
            let along = to.dot(way);
            let off = to.dot(to) - along * along;
            let d = along - (radius * radius - off).max(0.0).sqrt();
            (off < radius * radius && d >= 0.0 && d <= long).then_some(d)
        };
        let d = self.hull.iter().filter_map(hit).min_by(f64::total_cmp)?;
        Some((d / long, a + way * d, way))
    }
}

impl Walls {
    /// Share of the way from `a` to `b` in the station's own axes at which it hits, and where;
    /// else the room at the end, m.
    fn meet(&self, a: Vec3, b: Vec3) -> Result<(f64, Vec3), f64> {
        let long = (b - a).norm();
        let outside = |p: Vec3| p.norm() - self.station.size();
        if outside(a).min(outside(b)) > long {
            return Err(outside(b));
        }
        let way = unit(b - a);
        let gap = |p: Vec3| {
            let gaps = self.solids.iter().map(|s| s.room(p, 0.0).0);
            gaps.fold(f64::INFINITY, f64::min)
        };
        let mut d = 0.0;
        loop {
            let left = gap(a + way * d);
            if left < TOUCH {
                return Ok((d / long.max(1e-9), a + way * d));
            }
            if d + left > long {
                // As far from the last place as it can be seen from there.
                return Err(left - (long - d));
            }
            d += left;
        }
    }
}

/// Nearer than this, m, is a hit.
const TOUCH: f64 = 0.05;

fn size(hull: &[Ball]) -> f64 {
    hull.iter().map(|b| b.0.norm() + b.1).fold(0.0, f64::max)
}

fn unit(v: Vec3) -> Vec3 {
    v / v.norm().max(1e-12)
}

/// Turned about the y axis.
pub(crate) fn about_y(p: Vec3, angle: f64) -> Vec3 {
    let (s, c) = (libm::sin(angle), libm::cos(angle));
    Vec3::new(p.x * c + p.z * s, p.y, p.z * c - p.x * s)
}
