//! Seats on rails (AP-64): the quick way through the big stations.
//!
//! Under the ceiling of the long ways runs a rail. On it hang small capsules in which one lies, feet
//! first, and is brought from one [`Stop`] to another: in Carillon along each arm, in Tidewater from
//! any row of docks to the others, to the yard, and through the [`crate::gateway::RING`] and down a spoke
//! to the ground of the cylinder, in about a minute from one end to the other. At every bend a capsule
//! stops for a moment and is turned.
//!
//! **Simplifications**: there is always an empty capsule at every stop, and they never meet. Down the
//! spoke the cylinder turns away under them with up to 0.65 g; the seat swings into that, and nobody
//! feels it from the side.

use crate::constants::PI;
use crate::gateway::{GROUND, RING};
use crate::inside::{Plan, station, turned};
use crate::person::Place;
use crate::pilot::STEP;
use crate::station::{BERTHS, CYLINDER, Station, TUBES, spoke};
use crate::vec3::Vec3;

/// What pushes them, m/s²: 0.8 g along the body of somebody who lies.
pub const PUSH: f64 = 8.0;
/// Highest speed, m/s: along the axis of Tidewater …
const FAST: f64 = 140.0;
/// … in the arms of Carillon, where people walk below …
const SLOW: f64 = 15.0;
/// … and down the spoke of the cylinder.
const DOWN: f64 = 20.0;
/// How long a capsule takes to be turned at a bend, s.
const BEND: f64 = 1.2;
/// So near one gets in, m.
pub const GET_IN: f64 = 2.6;
/// Middle of a capsule above the floor, m.
pub const HANGS: f64 = 2.7;

/// Where one gets in and out.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stop {
    /// Ship or station.
    pub place: Place,
    /// Where one stands there, on the floor.
    pub foot: Vec3,
    /// Where the middle of the capsule waits.
    pub hangs: Vec3,
}

/// Somebody on their way.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Trip {
    /// Number of the stop where they got in …
    pub from: u8,
    /// … and where they get out.
    pub to: u8,
    /// How long they have been on their way, s.
    pub gone: f64,
}

/// A straight stretch, through the ring or not.
struct Leg {
    from: (Place, Vec3),
    to: (Place, Vec3),
    most: f64,
}

const DOCKS: Place = Place::Station(Station::Tidewater);
const RAIL: f64 = -1.0 + HANGS;
/// The rail on the axis of the cylinder, and where it bends down along the spoke.
const LOFT: f64 = GROUND - 1.3 + HANGS;
const SPOKE: f64 = 3.4;
/// Where the ring is in the axes of the cylinder, m.
const EDGE: f64 = RING - (CYLINDER.0 + CYLINDER.1) / 2.0;
/// The hub, the park and the yard come after the stops at the berths.
const HUB: u8 = 24;
/// Number of the stop in the park.
pub const PARK: u8 = 25;
/// And of that at the office of the yard.
pub const YARD: u8 = 26;

/// How many stops the rail has on which somebody in `place` could be: none in small stations.
#[must_use]
pub const fn stops(place: Place) -> u8 {
    match place {
        Place::Station(Station::Carillon) => 16,
        Place::Station(Station::Tidewater) | Place::Quarter => 27,
        _ => 0,
    }
}

/// Stop `n` of the rail that leads through `place`. In Carillon two for every arm, in Tidewater one for
/// every hall with two berths, in their order, then the hub, the park and the yard.
#[must_use]
pub fn stop(place: Place, n: u8) -> Option<Stop> {
    if n >= stops(place) {
        return None;
    }
    let (place, foot, hangs) = match (place, n) {
        (Place::Station(Station::Carillon), _) => {
            let plan = station(Station::Carillon);
            let x = if n.is_multiple_of(2) { 151.0 } else { 38.0 };
            let foot = turned(Vec3::new(x, -1.0, 0.0), plan.angle(n / 2));
            (place, foot, foot + Vec3::new(0.0, HANGS, 0.0))
        }
        (_, HUB) => {
            let foot = Vec3::new(-6.0, GROUND - 1.3, 0.0);
            (Place::Quarter, foot, Vec3::new(-6.0, LOFT, 0.0))
        }
        (_, PARK) => (
            Place::Quarter,
            Vec3::new(5.2, 0.0, 0.0),
            Vec3::new(SPOKE, 1.0, 0.0),
        ),
        (_, YARD) => {
            let foot = Vec3::new(0.0, -1.0, 1_481.0);
            (DOCKS, foot, foot + Vec3::new(0.0, HANGS, 0.0))
        }
        _ => {
            let n = usize::from(n);
            let foot = Vec3::new(BERTHS[n % 6], -1.0, -TUBES[n / 6]);
            (DOCKS, foot, foot + Vec3::new(0.0, HANGS, 0.0))
        }
    };
    Some(Stop { place, foot, hangs })
}

/// The stop at which somebody stands or floats whose feet are at `r`.
#[must_use]
pub fn stop_at(place: Place, r: Vec3) -> Option<u8> {
    let far = |n: u8| {
        let s = stop(place, n).filter(|s| s.place == place)?;
        Some((n, (s.foot - r).norm()))
    };
    let all = (0..stops(place)).filter_map(far);
    let near = all.min_by(|a, b| a.1.total_cmp(&b.1))?;
    (near.1 < GET_IN).then_some(near.0)
}

/// Whether the rail leads from one stop to the other. In Carillon every arm has one of its own.
#[must_use]
pub const fn leads(place: Place, from: u8, to: u8) -> bool {
    let all = stops(place);
    let own = matches!(place, Place::Quarter | Place::Station(Station::Tidewater));
    from != to && from < all && to < all && (own || from / 2 == to / 2)
}

/// All stretches of a trip.
fn legs(place: Place, from: u8, to: u8) -> Option<Vec<Leg>> {
    if !leads(place, from, to) {
        return None;
    }
    let (a, b) = (stop(place, from)?, stop(place, to)?);
    if place == Place::Station(Station::Carillon) {
        return Some(vec![Leg {
            from: (a.place, a.hangs),
            to: (b.place, b.hangs),
            most: SLOW,
        }]);
    }
    // From both ends to the axis, then along it.
    let bend = |s: &Stop| match s.place {
        Place::Quarter => Vec3::new(if s.foot.y > 1.0 { s.hangs.x } else { SPOKE }, LOFT, 0.0),
        _ => Vec3::new(0.0, RAIL, s.hangs.z),
    };
    let (p, q) = (bend(&a), bend(&b));
    let mut all = Vec::new();
    let mut add = |from: (Place, Vec3), to: (Place, Vec3), most: f64| {
        if from.0 != to.0 || (from.1 - to.1).norm() > 0.01 {
            all.push(Leg { from, to, most });
        }
    };
    if a.place == b.place && (p - q).norm() < 0.01 {
        // Along the same tube
        add((a.place, a.hangs), (b.place, b.hangs), FAST);
        return Some(all);
    }
    let own = |s: &Stop| if s.place == DOCKS { FAST } else { DOWN };
    add((a.place, a.hangs), (a.place, p), own(&a));
    add((a.place, p), (b.place, q), FAST);
    add((b.place, q), (b.place, b.hangs), own(&b));
    Some(all)
}

impl Leg {
    /// The ring as seen from a side.
    fn ring(place: Place) -> Vec3 {
        if place == DOCKS {
            Vec3::new(0.0, RAIL, -RING)
        } else {
            Vec3::new(EDGE, LOFT, 0.0)
        }
    }

    fn halves(&self) -> (f64, f64) {
        if self.from.0 == self.to.0 {
            return ((self.to.1 - self.from.1).norm(), 0.0);
        }
        let there = (Self::ring(self.from.0) - self.from.1).norm();
        (there, (self.to.1 - Self::ring(self.to.0)).norm())
    }

    /// How long it takes, s: faster and faster, then slower and slower.
    fn time(&self) -> f64 {
        let (a, b) = self.halves();
        let long = a + b;
        if self.most * self.most / PUSH > long {
            2.0 * (long / PUSH).sqrt()
        } else {
            long / self.most + self.most / PUSH
        }
    }

    /// How far one is after `t`, and how fast.
    fn after(&self, t: f64) -> (f64, f64) {
        let (a, b) = self.halves();
        let (long, all) = (a + b, self.time());
        let most = self.most.min(PUSH * all / 2.0);
        let ramp = most / PUSH;
        if t < ramp {
            (PUSH * t * t / 2.0, PUSH * t)
        } else if t < all - ramp {
            (most * (t - ramp / 2.0), most)
        } else {
            let left = (all - t).max(0.0);
            (long - PUSH * left * left / 2.0, PUSH * left)
        }
    }

    /// Where that is, and which way it goes.
    fn at(&self, gone: f64) -> (Place, Vec3, Vec3) {
        let (first, _) = self.halves();
        let (place, from, to, gone) = if self.from.0 == self.to.0 {
            (self.from.0, self.from.1, self.to.1, gone)
        } else if gone < first {
            (self.from.0, self.from.1, Self::ring(self.from.0), gone)
        } else {
            (self.to.0, Self::ring(self.to.0), self.to.1, gone - first)
        };
        let way = (to - from) / (to - from).norm().max(1e-9);
        (place, from + way * gone, way)
    }

    /// Its direction where it begins, rad as in [`spoke`]; up and down there is none.
    fn course(&self) -> Option<f64> {
        let way = self.at(0.0).2;
        (way.y.abs() < 0.5).then(|| libm::atan2(-way.z, way.x))
    }
}

/// How somebody moves on a [`Trip`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Seat {
    /// Where they are now: it may be another place than the one where they got in.
    pub place: Place,
    /// Middle of the capsule there.
    pub at: Vec3,
    /// How it moves, m/s.
    pub v: Vec3,
    /// How far the bends have turned it in this step, rad.
    pub bends: f64,
    /// Which way the feet point, rad as in [`spoke`].
    pub course: f64,
}

/// Where a capsule is on its way through `place`; `None` once it has arrived.
#[must_use]
pub fn seat(place: Place, trip: &Trip) -> Option<Seat> {
    let mut t = trip.gone;
    let mut course = None;
    for leg in legs(place, trip.from, trip.to)? {
        let all = leg.time();
        if t >= all {
            t -= all;
            course = leg.course().or(course);
            // Through the ring what was ahead has another name.
            if leg.from.0 != leg.to.0 {
                course = Some(if leg.to.0 == DOCKS { -PI / 2.0 } else { 0.0 });
            }
            continue;
        }
        let (gone, fast) = leg.after(t);
        let (place, at, way) = leg.at(gone);
        let turn = |t: f64| {
            let k = (t / BEND).clamp(0.0, 1.0);
            k * k * (3.0 - 2.0 * k)
        };
        let (mut bends, mut points) = (0.0, course.or(leg.course()).unwrap_or(0.0));
        if let (Some(a), Some(b)) = (course, leg.course()) {
            let round = crate::person::wrapped(b - a);
            bends = round * (turn(t) - turn(t - STEP.0));
            points = a + round * turn(t);
        }
        if place != leg.from.0 {
            points = if place == DOCKS { -PI / 2.0 } else { 0.0 };
        }
        return Some(Seat {
            place,
            at: dip(place, at),
            v: way * fast,
            bends,
            course: points,
        });
    }
    None
}

/// Which way a capsule sets off, rad as in [`spoke`].
#[must_use]
pub fn sets_off(place: Place, from: u8, to: u8) -> f64 {
    let all = legs(place, from, to).unwrap_or_default();
    all.iter().find_map(Leg::course).unwrap_or(0.0)
}

/// How long a trip takes, s.
#[must_use]
pub fn lasts(place: Place, from: u8, to: u8) -> f64 {
    let all = legs(place, from, to).unwrap_or_default();
    all.iter().map(Leg::time).sum()
}

/// Through the ring the rail runs on the axis.
fn dip(place: Place, p: Vec3) -> Vec3 {
    let (to_ring, axis) = match place {
        DOCKS => (p.z + RING, 0.0),
        Place::Quarter => (p.x - EDGE, GROUND),
        _ => return p,
    };
    if p.y < axis {
        return p;
    }
    let k = ((to_ring - 7.0) / 20.0).clamp(0.0, 1.0);
    let k = k * k * (3.0 - 2.0 * k);
    Vec3::new(p.x, axis + (p.y - axis) * k, p.z)
}

/// The rails of a place, stretch by stretch, for the picture: every rail once.
#[must_use]
pub fn rails(place: Place) -> Vec<(Vec3, Vec3)> {
    let up = Vec3::new(0.0, HANGS, 0.0);
    match place {
        Place::Station(Station::Carillon) => {
            let plan: &Plan = station(Station::Carillon);
            let ends = |n: u8| (spoke(plan.angle(n)) * 38.0, spoke(plan.angle(n)) * 151.0);
            let floor = Vec3::new(0.0, -1.0, 0.0) + up;
            (0..plan.ways)
                .map(ends)
                .map(|(a, b)| (a + floor, b + floor))
                .collect()
        }
        DOCKS => {
            let (first, last) = (BERTHS[5], BERTHS[4]);
            let tube = |z: &f64| (Vec3::new(first, RAIL, -z), Vec3::new(last, RAIL, -z));
            let mut all: Vec<_> = TUBES.iter().map(tube).collect();
            all.push((
                Vec3::new(0.0, RAIL, -RING + 27.0),
                Vec3::new(0.0, RAIL, 1_481.0),
            ));
            all
        }
        Place::Quarter => vec![(
            Vec3::new(EDGE + 27.0, LOFT, 0.0),
            Vec3::new(SPOKE, LOFT, 0.0),
        )],
        _ => Vec::new(),
    }
}
