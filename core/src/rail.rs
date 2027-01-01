//! Cabins in tunnels (AP-64, AP-68): the quick way through the big stations.
//!
//! Under the floor of the long ways runs a tunnel. At every [`Stop`] a small cabin has come up through a
//! hatch and stands on the floor, high enough to walk in, with a door on both sides and two seats. It
//! closes, is lowered into the tunnel on a platform between two masts and is off: in Carillon along each arm, in Tidewater from any row of
//! docks to the others, to the yard, and through the [`crate::gateway::RING`] to the hub of the cylinder
//! or down the outside of a spoke to its ground. So nobody who walks is ever near something fast.
//!
//! **Always pressed into the back of the seat**: a cabin pushes for the first half of a stretch and
//! brakes for the second, and in the middle the seat turns round, as a ship does. At every bend the
//! cabin stops and is turned. Only where it is gentle, up and down and over a few metres, the seat stays
//! as it is; along the spoke it looks away from it, over the country.
//!
//! **Simplifications**: there is always an empty cabin at every stop, and they never meet. The tunnel
//! runs on where the cylinder begins to turn; a real one would have to wait until both ends of it lie
//! before one another, which they do once in 40 s. Down the spoke the cylinder turns away under them
//! with up to 0.65 g; nobody feels it from the side.

use crate::constants::PI;
use crate::gateway::{GROUND, RING};
use crate::inside::{Plan, Thing, What, station, turned};
use crate::person::{Place, wrapped};
use crate::pilot::STEP;
use crate::station::{BERTHS, CYLINDER, Station, TUBES};
use crate::vec3::Vec3;

/// What pushes them along the tunnel, m/s²: 1 g into the back of the seat.
pub const PUSH: f64 = 9.81;
/// Highest speed, m/s: along the axis of Tidewater …
const FAST: f64 = 160.0;
/// … and in the arms of Carillon.
const SHORT: f64 = 25.0;
/// Down the spoke of the cylinder: speed and what brings them to it. Straight up and down the seat does
/// not turn, so it is gentle.
const DOWN: (f64, f64) = (20.0, 3.0);
/// The same on the platform that lowers it into the tunnel and lifts it out of it.
const SINK: (f64, f64) = (1.1, 0.8);
/// And over a few metres along the tunnel, from the hub to the spoke.
const HOP: (f64, f64) = (4.0, 1.5);
/// How long it takes to sit down and to close the doors before a trip, s …
const CLOSE: f64 = 2.2;
/// … and to open after it.
const OPEN: f64 = 1.2;
/// How long a cabin takes to be turned at a bend, s …
const BEND: f64 = 1.4;
/// … and the seat in the middle of a stretch.
const FLIP: f64 = 1.6;
/// So near its middle one gets in, m.
pub const GET_IN: f64 = 2.5;
/// Middle of a cabin above the floor of its stop, m: its own floor is level with that.
pub const MIDDLE: f64 = 1.0;
/// So far below the stops the tunnel lies, m.
pub const DEEP: f64 = 2.9;
/// Half the length and half the width of a cabin, m.
pub const CABIN: (f64, f64) = (1.3, 0.85);
/// The two masts that guide it on its way through the floor stand so far beyond its ends, m.
const MASTS: f64 = 0.36;
/// Beside a cabin, where one gets out, m from its middle.
const BESIDE: f64 = 1.6;

/// Where one gets in and out.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Stop {
    /// Ship or station.
    pub place: Place,
    /// Where one stands after getting out, on the floor.
    pub foot: Vec3,
    /// Middle of the cabin that waits there.
    pub waits: Vec3,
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
    /// Highest speed, m/s, and what brings them to it, m/s².
    most: f64,
    push: f64,
    /// How long the cabin stands before, s: doors, or the turn at a bend.
    waits: f64,
    /// Which way the seat looks when it comes here, rad; 0 along x, growing to the left …
    looks: f64,
    /// … how far the cabin is turned with it before it moves on, how far the seat in it …
    round: (f64, f64),
    /// … and how far the seat in the middle of the way.
    flip: f64,
}

const DOCKS: Place = Place::Station(Station::Tidewater);
/// Middle of the cabins in the tunnels of the docks, and of the one on the axis of the cylinder.
const RAIL: f64 = -1.0 + MIDDLE - DEEP;
const LOFT: f64 = GROUND - 1.3 + MIDDLE - DEEP;
/// Beside the spoke, m from the middle of it.
const SPOKE: f64 = 3.9;
/// Where the ring is in the axes of the cylinder, m.
const EDGE: f64 = RING - (CYLINDER.0 + CYLINDER.1) / 2.0;
/// Where the cabin waits in the hub, along the axis, and in the office of the yard, m.
const HUB_AT: f64 = -6.0;
const YARD_AT: f64 = 1_481.0;
/// How far out the stops in an arm of Carillon are, m: at the lock and at the hall.
const ARM: (f64, f64) = (151.0, 38.0);
/// The tunnels there lie so far beside the middle, m: whoever comes out of a lock walks straight on. Behind a
/// cabin there must be no room at all: through a gap of a few centimetres people try to get and hang.
const ASIDE: f64 = 1.7;
/// The hub, the park and the yard come after the stops at the berths.
const HUB: u8 = 24;
/// Number of the stop in the park.
pub const PARK: u8 = 25;
/// And of that at the office of the yard.
pub const YARD: u8 = 26;

/// A cabin that waits, as something one walks around: the tunnel under it runs along x, or along z.
const fn cabin(x: f64, y: f64, z: f64, along_x: bool) -> Thing {
    let (long, wide) = (CABIN.0 + MASTS, CABIN.1);
    Thing {
        what: What::Capsule,
        at: Vec3::new(x, y, z),
        half: if along_x { (long, wide) } else { (wide, long) },
    }
}
/// Those in every arm of Carillon.
pub(crate) const IN_ARMS: [Thing; 2] = [
    cabin(ARM.0, -1.0, ASIDE, true),
    cabin(ARM.1, -1.0, ASIDE, true),
];
/// Those in the hub of the cylinder and in its park.
pub(crate) const IN_CYLINDER: [Thing; 2] = [
    cabin(HUB_AT, GROUND - 1.3, 0.0, true),
    cabin(SPOKE, 0.0, 0.0, true),
];
/// The one in the yard.
pub(crate) const IN_YARD: Thing = cabin(0.0, -1.0, YARD_AT, false);
/// The one at the `k`-th pair of berths in the tube at `z`.
pub(crate) const fn in_docks(k: usize, z: f64) -> Thing {
    cabin(BERTHS[k], -1.0, z, true)
}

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
    let beside = Vec3::new(0.0, 0.0, BESIDE);
    let (place, floor, beside) = match (place, n) {
        (Place::Station(Station::Carillon), _) => {
            let angle = station(Station::Carillon).angle(n / 2);
            let x = if n.is_multiple_of(2) { ARM.0 } else { ARM.1 };
            let floor = turned(Vec3::new(x, -1.0, ASIDE), angle);
            (place, floor, -turned(beside, angle))
        }
        (_, HUB) => (Place::Quarter, Vec3::new(HUB_AT, GROUND - 1.3, 0.0), beside),
        (_, PARK) => (Place::Quarter, Vec3::new(SPOKE, 0.0, 0.0), beside),
        (_, YARD) => (
            DOCKS,
            Vec3::new(0.0, -1.0, YARD_AT),
            Vec3::new(BESIDE, 0.0, 0.0),
        ),
        _ => {
            let n = usize::from(n);
            (DOCKS, Vec3::new(BERTHS[n % 6], -1.0, -TUBES[n / 6]), beside)
        }
    };
    Some(Stop {
        place,
        foot: floor + beside,
        waits: floor + Vec3::new(0.0, MIDDLE, 0.0),
    })
}

/// The stop at which somebody stands or floats whose feet are at `r`: on either side of its cabin.
#[must_use]
pub fn stop_at(place: Place, r: Vec3) -> Option<u8> {
    let far = |n: u8| {
        let s = stop(place, n).filter(|s| s.place == place)?;
        Some((n, (s.waits - Vec3::new(0.0, MIDDLE, 0.0) - r).norm()))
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
    let most = if place == Place::Station(Station::Carillon) {
        SHORT
    } else {
        FAST
    };
    let level = |p: Vec3, q: Vec3| {
        if (p - q).norm() < 30.0 {
            HOP
        } else {
            (most, PUSH)
        }
    };
    // Below a stop, and where its tunnel meets that along the axis. From the park it goes up the spoke.
    let park = |s: &Stop| s.place == Place::Quarter && s.waits.y < GROUND / 2.0;
    let under = |s: &Stop| {
        if park(s) {
            Vec3::new(SPOKE, LOFT, 0.0)
        } else {
            s.waits - Vec3::new(0.0, DEEP, 0.0)
        }
    };
    let bend = |s: &Stop| match s.place {
        DOCKS => Vec3::new(0.0, RAIL, s.waits.z),
        _ => under(s),
    };
    let rise = |s: &Stop| if park(s) { DOWN } else { SINK };
    let mut ways = Vec::new();
    let mut add = |from, to, how| ways.push((from, to, how));
    let (p, q) = (under(&a), under(&b));
    add((a.place, a.waits), (a.place, p), rise(&a));
    if a.place == b.place
        && ((bend(&a) - bend(&b)).norm() < 0.01 || place != DOCKS && a.place == place)
    {
        // Along the same tube
        add((a.place, p), (b.place, q), level(p, q));
    } else {
        // Each to the axis, and along it, through the ring if they lie on both sides of it
        add((a.place, p), (a.place, bend(&a)), level(p, bend(&a)));
        let through = if a.place == b.place {
            level(bend(&a), bend(&b))
        } else {
            (most, PUSH)
        };
        add((a.place, bend(&a)), (b.place, bend(&b)), through);
        add((b.place, bend(&b)), (b.place, q), level(bend(&b), q));
    }
    add((b.place, q), (b.place, b.waits), rise(&b));
    let end = (b.place, b.waits);
    let mut all: Vec<Leg> = ways
        .into_iter()
        .filter(|(from, to, _)| from.0 != to.0 || (from.1 - to.1).norm() > 0.01)
        .map(|(from, to, (most, push))| Leg {
            from,
            to,
            most,
            push,
            waits: 0.0,
            looks: 0.0,
            round: (0.0, 0.0),
            flip: 0.0,
        })
        .collect();
    // Where the seat looks: ahead when it begins to move, away from the spoke, otherwise as before.
    let faces = |leg: &Leg| leg.course().or((leg.push == DOWN.1).then_some(0.0));
    let mut looks = all.iter().find_map(faces).unwrap_or(0.0);
    // It turns there to the left and back to the right: past the other seat, never past the wall.
    let mut half = PI;
    for (n, leg) in all.iter_mut().enumerate() {
        let turn = faces(leg).map_or(0.0, |f| wrapped(f - looks));
        // Both ends of the cabin are alike: only the seat turns back.
        let seat = turn.abs() > 0.75 * PI;
        leg.looks = looks;
        leg.round = if seat {
            (turn - turn.signum() * PI, half)
        } else {
            (turn, 0.0)
        };
        if seat {
            half = -half;
        }
        leg.waits = match n {
            0 => CLOSE,
            _ if turn.abs() > 0.1 => BEND,
            _ => 0.0,
        };
        if leg.push == PUSH && leg.moves() > 2.0 * FLIP {
            leg.flip = half;
            half = -half;
        }
        looks = renamed(
            leg.from.0,
            leg.to.0,
            looks + leg.round.0 + leg.round.1 + leg.flip,
        );
    }
    all.push(Leg {
        from: end,
        to: end,
        most: 1.0,
        push: 1.0,
        waits: OPEN,
        looks,
        round: (0.0, 0.0),
        flip: 0.0,
    });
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

    /// How long it moves, s: faster and faster, then slower and slower.
    fn moves(&self) -> f64 {
        let (a, b) = self.halves();
        let long = a + b;
        if self.most * self.most / self.push > long {
            2.0 * (long / self.push).sqrt()
        } else {
            long / self.most + self.most / self.push
        }
    }

    /// How long it takes, s.
    fn time(&self) -> f64 {
        self.waits + self.moves()
    }

    /// How far one is `t` after it began to move, and how fast.
    fn after(&self, t: f64) -> (f64, f64) {
        let (a, b) = self.halves();
        let (long, all) = (a + b, self.moves());
        let most = self.most.min(self.push * all / 2.0);
        let ramp = most / self.push;
        if t <= 0.0 {
            (0.0, 0.0)
        } else if t < ramp {
            (self.push * t * t / 2.0, self.push * t)
        } else if t < all - ramp {
            (most * (t - ramp / 2.0), most)
        } else {
            let left = (all - t).max(0.0);
            (long - self.push * left * left / 2.0, self.push * left)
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

    /// Its direction where it begins, rad: 0 along x, growing to the left; up and down there is none.
    fn course(&self) -> Option<f64> {
        let way = self.at(0.0).2;
        (way.x.abs() + way.z.abs() > 0.5).then(|| libm::atan2(-way.z, way.x))
    }
}

/// What a direction on the plan is called in `to` that is `course` in `from`: the ways through the ring
/// go on straight, but the axes of the two places lie differently.
#[must_use]
pub fn renamed(from: Place, to: Place, course: f64) -> f64 {
    match (from, to) {
        (DOCKS, Place::Quarter) => course - PI / 2.0,
        (Place::Quarter, DOCKS) => course + PI / 2.0,
        _ => course,
    }
}

/// How somebody moves on a [`Trip`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Seat {
    /// Where they are now: it may be another place than the one where they got in.
    pub place: Place,
    /// Middle of the cabin there.
    pub at: Vec3,
    /// How it moves, m/s.
    pub v: Vec3,
    /// How far cabin and seat have turned them in this step, rad.
    pub bends: f64,
    /// Which way the seat looks, rad: 0 along x, growing to the left …
    pub course: f64,
    /// … and the cabin around it, whose two ends are alike.
    pub cabin: f64,
    /// How far its doors are open, 0..1.
    pub open: f64,
    /// How far it is from where its tunnel begins, and to where it ends or meets another one, m;
    /// `None` on the way up or down.
    pub along: Option<(f64, f64)>,
}

/// From 0 to 1 while `t` goes from 0 to `all`, softly.
fn soft(t: f64, all: f64) -> f64 {
    let k = (t / all).clamp(0.0, 1.0);
    k * k * (3.0 - 2.0 * k)
}

/// Where a cabin is on its way through `place`; `None` once it has arrived.
#[must_use]
pub fn seat(place: Place, trip: &Trip) -> Option<Seat> {
    let mut t = trip.gone;
    let open = (1.0 - t / CLOSE).max(1.0 - (lasts(place, trip.from, trip.to) - t) / OPEN);
    for leg in legs(place, trip.from, trip.to)? {
        let (all, moves) = (leg.time(), leg.moves());
        if t >= all {
            t -= all;
            continue;
        }
        let turned = |t: f64| soft(t, leg.waits.max(STEP.0));
        let round = |t: f64| leg.round.0 * turned(t);
        let flip = |t: f64| {
            leg.round.1 * turned(t) + leg.flip * soft(t - leg.waits - (moves - FLIP) / 2.0, FLIP)
        };
        let (gone, fast) = leg.after(t - leg.waits);
        let (place, at, way) = leg.at(gone);
        let cabin = leg.looks + round(t);
        let level = leg.course().is_some();
        return Some(Seat {
            place,
            at,
            v: way * fast,
            bends: round(t) + flip(t) - round(t - STEP.0) - flip(t - STEP.0),
            course: wrapped(renamed(leg.from.0, place, cabin + flip(t))),
            cabin: wrapped(renamed(leg.from.0, place, cabin)),
            open: open.clamp(0.0, 1.0),
            along: level.then(|| (gone, leg.halves().0 + leg.halves().1 - gone)),
        });
    }
    None
}

/// Which way the seat of a cabin looks that sets off, rad: 0 along x, growing to the left.
#[must_use]
pub fn sets_off(place: Place, from: u8, to: u8) -> f64 {
    let all = legs(place, from, to).unwrap_or_default();
    all.first().map_or(0.0, |leg| leg.looks)
}

/// How long a trip takes, s.
#[must_use]
pub fn lasts(place: Place, from: u8, to: u8) -> f64 {
    let all = legs(place, from, to).unwrap_or_default();
    all.iter().map(Leg::time).sum()
}

/// The tunnels of a place, stretch by stretch, for the picture: every one once, at the height of the
/// middle of the cabins.
#[must_use]
pub fn rails(place: Place) -> Vec<(Vec3, Vec3)> {
    match place {
        Place::Station(Station::Carillon) => {
            let plan: &Plan = station(Station::Carillon);
            let at = |x: f64, n: u8| turned(Vec3::new(x, RAIL, ASIDE), plan.angle(n));
            (0..plan.ways)
                .map(|n| (at(ARM.1, n), at(ARM.0, n)))
                .collect()
        }
        DOCKS => {
            let (first, last) = (BERTHS[5], BERTHS[4]);
            let tube = |z: &f64| (Vec3::new(first, RAIL, -z), Vec3::new(last, RAIL, -z));
            let mut all: Vec<_> = TUBES.iter().map(tube).collect();
            all.push((Vec3::new(0.0, RAIL, -RING), Vec3::new(0.0, RAIL, YARD_AT)));
            all
        }
        Place::Quarter => vec![(Vec3::new(EDGE, LOFT, 0.0), Vec3::new(SPOKE, LOFT, 0.0))],
        _ => Vec::new(),
    }
}
