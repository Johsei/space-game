//! The civil traffic round the stations (E-048): ferries, freight, tugs and boats that go
//! about their business whether anybody watches or not.
//!
//! **A timetable, not a simulation.** Where everybody is follows from the time alone, so a
//! flight alone, the host of a room and all its players see the same without a word about it.
//! The price: nobody dodges. That is why the routes keep clear of the players' docks and of
//! each other (`core/tests/civil.rs` looks at every second of several hours).
//!
//! **They fly like ships.** A leg goes: open the latches and back out on thrusters, turn, burn,
//! coast, turn round, burn again to stop, turn to the pier, creep in. Main engines burn only
//! 200 m and more from a pier. Each piece obeys the thrust and turning rate of its [`Kind`];
//! the thrusters that hold the ship on its line against the tide of the orbit (below 0.1 m/s²)
//! are not shown.

use crate::body::Body;
use crate::class::Ball;
use crate::pilot::Attitude;
use crate::station::Station;
use crate::units::Seconds;
use crate::vec3::Vec3;

/// What sort of vessel it is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    /// Passengers between Carillon and Highwatch, 26 m.
    Ferry,
    /// A lattice full of containers, 48 m.
    Hauler,
    /// Water and fuel, 44 m.
    Tanker,
    /// Between the big freighters and the piers, 18 m.
    Tug,
    /// Comes from afar and stays in the roads, 150 m.
    Freighter,
    /// One seat and two arms, 7 m: looks after the outside of Carillon.
    Pod,
    /// Keeps an eye on everything, 32 m.
    Patrol,
}

const fn ball(x: f64, r: f64) -> Ball {
    (Vec3::new(x, 0.0, 0.0), r)
}

const FERRY: [Ball; 4] = [
    ball(11.5, 1.4),
    ball(7.0, 4.0),
    ball(0.0, 4.5),
    ball(-8.0, 5.0),
];
const HAULER: [Ball; 5] = [
    ball(22.5, 1.4),
    ball(17.0, 4.5),
    ball(6.0, 7.5),
    ball(-6.0, 7.5),
    ball(-18.0, 6.0),
];
const TANKER: [Ball; 5] = [
    ball(20.5, 1.4),
    ball(15.0, 4.5),
    ball(5.0, 7.0),
    ball(-7.0, 7.0),
    ball(-16.0, 6.0),
];
const TUG: [Ball; 3] = [ball(7.5, 1.4), ball(3.0, 3.6), ball(-4.5, 4.5)];
const FREIGHTER: [Ball; 9] = [
    ball(69.0, 6.0),
    ball(56.0, 9.0),
    ball(40.0, 15.0),
    ball(20.0, 16.0),
    ball(0.0, 16.0),
    ball(-20.0, 16.0),
    ball(-38.0, 14.0),
    ball(-54.0, 11.0),
    ball(-66.0, 9.0),
];
const POD: [Ball; 1] = [ball(0.0, 3.5)];
const PATROL: [Ball; 4] = [
    ball(13.0, 3.0),
    ball(6.0, 4.5),
    ball(-3.0, 5.5),
    ball(-11.0, 5.0),
];

impl Kind {
    /// All of them.
    pub const ALL: [Self; 7] = [
        Self::Ferry,
        Self::Hauler,
        Self::Tanker,
        Self::Tug,
        Self::Freighter,
        Self::Pod,
        Self::Patrol,
    ];

    /// Length, m.
    #[must_use]
    pub const fn length(self) -> f64 {
        match self {
            Self::Ferry => 26.0,
            Self::Hauler => 48.0,
            Self::Tanker => 44.0,
            Self::Tug => 18.0,
            Self::Freighter => 150.0,
            Self::Pod => 7.0,
            Self::Patrol => 32.0,
        }
    }

    /// How much harder a hit is on it than on a Kestrel (see [`crate::class::Class::harm`]): nobody
    /// has armoured them, but the big ones are big.
    #[must_use]
    pub const fn harm(self) -> f64 {
        match self {
            Self::Pod => 6.0,
            Self::Tug => 3.0,
            Self::Ferry => 2.0,
            Self::Tanker => 1.6,
            Self::Hauler => 1.5,
            Self::Patrol => 1.2,
            Self::Freighter => 0.6,
        }
    }

    /// The hull as spheres in body axes.
    #[must_use]
    pub const fn hull(self) -> &'static [Ball] {
        match self {
            Self::Ferry => &FERRY,
            Self::Hauler => &HAULER,
            Self::Tanker => &TANKER,
            Self::Tug => &TUG,
            Self::Freighter => &FREIGHTER,
            Self::Pod => &POD,
            Self::Patrol => &PATROL,
        }
    }

    /// Main engine, m/s²; fastest, m/s; thrusters, m/s²; turning acceleration, rad/s².
    #[must_use]
    pub const fn drive(self) -> Drive {
        let (engine, speed, creep, turn) = match self {
            Self::Ferry => (2.0, 55.0, 0.35, 0.06),
            Self::Hauler => (1.2, 45.0, 0.3, 0.03),
            Self::Tanker => (1.0, 40.0, 0.3, 0.03),
            Self::Tug => (1.6, 40.0, 0.4, 0.1),
            Self::Freighter => (0.8, 140.0, 0.15, 0.008),
            Self::Pod => (0.3, 4.0, 0.3, 0.15),
            Self::Patrol => (3.0, 60.0, 0.5, 0.1),
        };
        Drive {
            engine,
            speed,
            creep,
            turn,
        }
    }
}

/// What a [`Kind`] can do.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Drive {
    /// Main engine, m/s².
    pub engine: f64,
    /// Fastest it goes, m/s.
    pub speed: f64,
    /// Thrusters along its axis, m/s².
    pub creep: f64,
    /// Turning, rad/s².
    pub turn: f64,
}

/// One of them at a moment, in the station frame.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Vessel {
    /// Whose station frame that is.
    pub body: Body,
    /// Its place in the timetable, the same at any time.
    pub number: u8,
    /// What it is.
    pub kind: Kind,
    /// Its name.
    pub name: &'static str,
    /// Middle, m.
    pub r: Vec3,
    /// Velocity, m/s.
    pub v: Vec3,
    /// Attitude.
    pub attitude: Attitude,
    /// Turning rate about the body axes, rad/s.
    pub rate: Vec3,
    /// Main engine, m/s²; 0 when it is off.
    pub engine: f64,
    /// Thrusters along the nose, m/s²; negative: backwards.
    pub push: f64,
    /// Fixed to a pier.
    pub docked: bool,
    /// Where it is or comes from, and where it goes next; nothing is a place in open space.
    pub way: (Option<Station>, Option<Station>),
}

/// Where a vessel stops.
#[derive(Clone, Copy, Debug)]
enum Stop {
    /// At a pier.
    Pier(Station, u8),
    /// In open space, nose this way.
    Roads(Vec3, Vec3),
}

impl Stop {
    const fn station(self) -> Option<Station> {
        match self {
            Self::Pier(station, _) => Some(station),
            Self::Roads(..) => None,
        }
    }
}

/// A stop, how long to stay there, s, and corners on the way to the next one.
#[derive(Clone, Copy, Debug)]
struct Call {
    at: Stop,
    stay: f64,
    by: &'static [Vec3],
}

/// Calls one after another, over and over.
#[derive(Clone, Copy, Debug)]
struct Route {
    body: Body,
    kind: Kind,
    name: &'static str,
    calls: &'static [Call],
    /// Length of a round, s, if it has to fit another one: the first stay gets longer.
    round: Option<f64>,
    /// How far into its round it is at time zero, s.
    ahead: f64,
}

const fn at(x: f64, y: f64, z: f64) -> Vec3 {
    Vec3::new(x, y, z)
}

const fn pier(station: Station, n: u8, stay: f64, by: &'static [Vec3]) -> Call {
    Call {
        at: Stop::Pier(station, n),
        stay,
        by,
    }
}

const fn roads(place: Vec3, nose: Vec3, stay: f64, by: &'static [Vec3]) -> Call {
    Call {
        at: Stop::Roads(place, nose),
        stay,
        by,
    }
}

use Station::{Carillon, Highwatch, Longshore, Tidewater};

/// Where the big ones wait, below and above the way between the stations, and their nose there.
const LOWER_ROADS: Vec3 = at(5_900.0, -1_150.0, 1_900.0);
const UPPER_ROADS: Vec3 = at(5_700.0, 850.0, -2_300.0);
const ALONG: Vec3 = at(-1.0, 0.0, 0.0);
/// Where a tug makes fast beside them.
const LOWER_SIDE: Vec3 = at(5_900.0, -1_150.0, 1_846.0);
const UPPER_SIDE: Vec3 = at(5_700.0, 850.0, -2_246.0);
/// Where they come from: so far away that they are out of sight.
const LOWER_FAR: Vec3 = at(-24_000.0, -9_000.0, 38_000.0);
const UPPER_FAR: Vec3 = at(-20_000.0, 14_000.0, -40_000.0);
/// A round of a big one, s: every 38 minutes each of them comes and goes.
const TIDE: f64 = 2_300.0;
/// The same at the Moon.
const MOON_ROADS: Vec3 = at(1_900.0, -1_000.0, 1_300.0);
const MOON_SIDE: Vec3 = at(1_900.0, -1_000.0, 1_246.0);
const MOON_FAR: Vec3 = at(26_000.0, 9_000.0, 38_000.0);

const ROUTES: [Route; 23] = [
    Route {
        body: Body::Earth,
        kind: Kind::Ferry,
        name: "Morning Line 1",
        calls: &[pier(Carillon, 2, 50.0, &[]), pier(Highwatch, 1, 50.0, &[])],
        round: None,
        ahead: 40.0,
    },
    Route {
        body: Body::Earth,
        kind: Kind::Ferry,
        name: "Morning Line 2",
        calls: &[pier(Carillon, 3, 50.0, &[]), pier(Highwatch, 3, 50.0, &[])],
        round: None,
        ahead: 290.0,
    },
    Route {
        body: Body::Earth,
        kind: Kind::Hauler,
        name: "Long Mary",
        calls: &[
            pier(Carillon, 1, 80.0, &[at(-2_600.0, -488.0, -420.0)]),
            pier(Longshore, 1, 110.0, &[at(-2_600.0, -420.0, -560.0)]),
        ],
        round: None,
        ahead: 75.0,
    },
    Route {
        body: Body::Earth,
        kind: Kind::Hauler,
        name: "East Wind",
        calls: &[
            pier(Carillon, 4, 80.0, &[at(-2_600.0, -488.0, 420.0)]),
            pier(Longshore, 3, 110.0, &[at(-2_600.0, -420.0, 560.0)]),
        ],
        round: None,
        ahead: 420.0,
    },
    Route {
        body: Body::Earth,
        kind: Kind::Tanker,
        name: "Three Birches",
        calls: &[
            pier(Highwatch, 2, 120.0, &[]),
            pier(Longshore, 0, 150.0, &[]),
        ],
        round: None,
        ahead: 130.0,
    },
    Route {
        body: Body::Earth,
        kind: Kind::Freighter,
        name: "Cassiopeia",
        calls: &[
            roads(LOWER_ROADS, ALONG, 900.0, &[]),
            roads(LOWER_FAR, ALONG, 60.0, &[]),
        ],
        round: Some(TIDE),
        ahead: 260.0,
    },
    Route {
        body: Body::Earth,
        kind: Kind::Tug,
        name: "Beaver",
        calls: &[
            pier(Carillon, 5, 40.0, &[]),
            roads(LOWER_SIDE, at(0.0, 0.0, 1.0), 70.0, &[]),
            pier(Carillon, 5, 40.0, &[]),
            roads(LOWER_SIDE, at(0.0, 0.0, 1.0), 70.0, &[]),
        ],
        round: Some(TIDE),
        ahead: 260.0,
    },
    Route {
        body: Body::Earth,
        kind: Kind::Freighter,
        name: "Halcyon",
        calls: &[
            roads(UPPER_ROADS, ALONG, 900.0, &[]),
            roads(UPPER_FAR, ALONG, 60.0, &[]),
        ],
        round: Some(TIDE),
        ahead: 1_410.0,
    },
    Route {
        body: Body::Earth,
        kind: Kind::Tug,
        name: "Little Uncle",
        calls: &[
            pier(Carillon, 0, 40.0, &[]),
            roads(UPPER_SIDE, at(0.0, 0.0, -1.0), 70.0, &[]),
            pier(Carillon, 0, 40.0, &[]),
            roads(UPPER_SIDE, at(0.0, 0.0, -1.0), 70.0, &[]),
        ],
        round: Some(TIDE),
        ahead: 1_410.0,
    },
    Route {
        body: Body::Earth,
        kind: Kind::Pod,
        name: "Wren",
        // Round the windows of the head
        calls: &[
            roads(at(5_100.0, 480.0, 0.0), at(-1.0, 0.0, 0.0), 25.0, &[]),
            roads(at(5_070.0, 480.0, 70.0), at(-0.707, 0.0, -0.707), 25.0, &[]),
            roads(at(5_000.0, 560.0, 100.0), at(0.0, 0.0, -1.0), 25.0, &[]),
            roads(at(4_930.0, 560.0, 70.0), at(0.707, 0.0, -0.707), 25.0, &[]),
            roads(at(4_900.0, 520.0, 0.0), at(1.0, 0.0, 0.0), 25.0, &[]),
            roads(at(4_930.0, 480.0, -70.0), at(0.707, 0.0, 0.707), 25.0, &[]),
            roads(at(5_000.0, 480.0, -100.0), at(0.0, 0.0, 1.0), 25.0, &[]),
            roads(at(5_070.0, 520.0, -70.0), at(-0.707, 0.0, 0.707), 25.0, &[]),
        ],
        round: None,
        ahead: 0.0,
    },
    Route {
        body: Body::Earth,
        kind: Kind::Pod,
        name: "Finch",
        // Under the arms of the harbour, on the side of the player's own berths
        calls: &[
            roads(at(4_850.0, -730.0, 0.0), at(0.6, 0.8, 0.0), 40.0, &[]),
            roads(at(4_890.0, -715.0, 90.0), at(0.6, 0.8, 0.0), 40.0, &[]),
            roads(at(4_890.0, -715.0, -90.0), at(0.6, 0.8, 0.0), 40.0, &[]),
        ],
        round: None,
        ahead: 0.0,
    },
    Route {
        body: Body::Earth,
        kind: Kind::Patrol,
        name: "Watch 7",
        calls: &[
            roads(at(6_250.0, 150.0, -300.0), at(1.0, 0.0, 0.0), 30.0, &[]),
            roads(at(4_300.0, 700.0, 1_100.0), at(1.0, 0.0, -0.5), 20.0, &[]),
            roads(at(0.0, 420.0, 950.0), at(0.0, 0.0, -1.0), 25.0, &[]),
            roads(at(-3_900.0, 250.0, 0.0), at(-1.0, 0.0, 0.0), 30.0, &[]),
            roads(at(0.0, 520.0, -950.0), at(0.0, 0.0, 1.0), 25.0, &[]),
            roads(at(4_300.0, 1_000.0, -900.0), at(1.0, -0.5, 0.5), 20.0, &[]),
        ],
        round: None,
        ahead: 0.0,
    },
    // At the Moon
    Route {
        body: Body::Moon,
        kind: Kind::Ferry,
        name: "Evening Line",
        // From a base on the ground
        calls: &[
            pier(Tidewater, 0, 90.0, &[at(1_400.0, 700.0, 900.0)]),
            roads(
                at(9_000.0, 1_500.0, 6_000.0),
                at(-1.0, 0.0, 0.0),
                30.0,
                &[at(1_400.0, 700.0, 900.0)],
            ),
        ],
        round: None,
        ahead: 0.0,
    },
    Route {
        body: Body::Moon,
        kind: Kind::Hauler,
        name: "Slow Anna",
        calls: &[
            pier(Tidewater, 4, 120.0, &[at(1_300.0, -850.0, -700.0)]),
            roads(
                at(3_000.0, -7_000.0, -5_000.0),
                at(0.0, 1.0, 0.0),
                60.0,
                &[at(1_300.0, -850.0, -700.0)],
            ),
        ],
        round: None,
        ahead: 250.0,
    },
    Route {
        body: Body::Moon,
        kind: Kind::Tanker,
        name: "Quiet Water",
        calls: &[
            pier(Tidewater, 3, 200.0, &[at(-1_300.0, -350.0, 600.0)]),
            roads(
                at(-8_000.0, -4_000.0, 6_000.0),
                at(1.0, 0.0, 0.0),
                60.0,
                &[at(-1_300.0, -350.0, 600.0)],
            ),
        ],
        round: None,
        ahead: 620.0,
    },
    Route {
        body: Body::Moon,
        kind: Kind::Freighter,
        name: "Long Harvest",
        calls: &[
            roads(MOON_ROADS, ALONG, 900.0, &[]),
            roads(MOON_FAR, ALONG, 60.0, &[]),
        ],
        round: Some(TIDE),
        ahead: 700.0,
    },
    Route {
        body: Body::Moon,
        kind: Kind::Tug,
        name: "Badger",
        calls: &[
            pier(Tidewater, 6, 40.0, &[]),
            roads(MOON_SIDE, at(0.0, 0.0, 1.0), 70.0, &[]),
            pier(Tidewater, 6, 40.0, &[]),
            roads(MOON_SIDE, at(0.0, 0.0, 1.0), 70.0, &[]),
        ],
        round: Some(TIDE),
        ahead: 700.0,
    },
    Route {
        body: Body::Moon,
        kind: Kind::Tug,
        name: "Otter",
        // Between the last tube and the chambers of the yard
        calls: &[
            pier(Tidewater, 7, 60.0, &[]),
            roads(at(-420.0, -1_895.0, 0.0), at(1.0, 0.0, 0.0), 120.0, &[]),
            roads(at(-420.0, -2_270.0, 0.0), at(1.0, 0.0, 0.0), 120.0, &[]),
        ],
        round: None,
        ahead: 0.0,
    },
    Route {
        body: Body::Moon,
        kind: Kind::Pod,
        name: "Siskin",
        calls: &[
            roads(at(120.0, -1_735.0, 100.0), at(0.0, 0.0, -1.0), 60.0, &[]),
            roads(at(200.0, -1_720.0, 100.0), at(0.0, 0.0, -1.0), 60.0, &[]),
            roads(at(160.0, -1_760.0, 104.0), at(0.0, 0.0, -1.0), 60.0, &[]),
        ],
        round: None,
        ahead: 0.0,
    },
    Route {
        body: Body::Moon,
        kind: Kind::Pod,
        name: "Linnet",
        calls: &[
            roads(at(-120.0, -1_735.0, 104.0), at(0.0, 0.0, -1.0), 60.0, &[]),
            roads(at(-220.0, -1_745.0, 100.0), at(0.0, 0.0, -1.0), 60.0, &[]),
            roads(at(-170.0, -1_700.0, 104.0), at(0.0, 0.0, -1.0), 60.0, &[]),
        ],
        round: None,
        ahead: 50.0,
    },
    Route {
        body: Body::Moon,
        kind: Kind::Pod,
        name: "Dunnock",
        calls: &[
            roads(at(150.0, -1_890.0, 84.0), at(0.0, 0.0, -1.0), 60.0, &[]),
            roads(at(90.0, -1_905.0, 88.0), at(0.0, 0.0, -1.0), 60.0, &[]),
        ],
        round: None,
        ahead: 20.0,
    },
    Route {
        body: Body::Moon,
        kind: Kind::Pod,
        name: "Plover",
        calls: &[
            roads(at(140.0, -2_270.0, 122.0), at(0.0, 0.0, -1.0), 60.0, &[]),
            roads(at(230.0, -2_250.0, 126.0), at(0.0, 0.0, -1.0), 60.0, &[]),
            roads(at(190.0, -2_300.0, 122.0), at(0.0, 0.0, -1.0), 60.0, &[]),
        ],
        round: None,
        ahead: 10.0,
    },
    Route {
        body: Body::Moon,
        kind: Kind::Patrol,
        name: "Watch 12",
        calls: &[
            roads(at(900.0, 2_700.0, -1_500.0), at(0.0, -1.0, 0.0), 30.0, &[]),
            roads(at(-1_500.0, 900.0, -1_500.0), at(0.0, -1.0, 0.0), 20.0, &[]),
            roads(
                at(-1_500.0, -1_800.0, -1_500.0),
                at(0.5, -1.0, 0.0),
                25.0,
                &[],
            ),
            roads(
                at(1_700.0, -2_900.0, -1_500.0),
                at(0.0, 1.0, 0.0),
                30.0,
                &[],
            ),
        ],
        round: None,
        ahead: 0.0,
    },
];

/// Every pier that somebody uses.
pub fn piers() -> impl Iterator<Item = (Station, u8)> {
    let mut all: Vec<(Station, u8)> = Vec::new();
    for call in ROUTES.iter().flat_map(|r| r.calls) {
        if let Stop::Pier(station, n) = call.at
            && !all.contains(&(station, n))
        {
            all.push((station, n));
        }
    }
    all.into_iter()
}

/// Distance from a pier to where the main engine may burn, m.
const CLEAR: f64 = 210.0;

/// A piece of the way.
#[derive(Clone, Copy, Debug)]
enum Piece {
    /// Nothing happens.
    Rest { docked: bool },
    /// Along the nose on thrusters, softly from rest to rest; negative: backwards.
    Creep { way: Vec3, long: f64 },
    /// From the nose it has to another.
    Turn { to: Vec3 },
    /// Burn, coast with half a turn on the way, burn against it; ends with the tail ahead.
    Burn { way: Vec3, long: f64 },
}

/// Share of the way and of the greatest speed after the share `t` of the time, for a soft
/// movement from rest to rest: 3t² − 2t³.
fn soft(t: f64) -> (f64, f64, f64) {
    (t * t * (3.0 - 2.0 * t), 6.0 * t * (1.0 - t), 6.0 - 12.0 * t)
}

/// Time for a soft movement over `long` that never needs more than `most` acceleration.
fn soft_time(long: f64, most: f64) -> f64 {
    (6.0 * long / most).sqrt()
}

fn angle_between(a: Vec3, b: Vec3) -> f64 {
    libm::atan2(a.cross(b).norm(), a.dot(b))
}

/// Attitude part of the way from `a` to `b`, both unit vectors, at angle `turned`, and the axis.
fn swing(a: Vec3, b: Vec3, turned: f64) -> (Vec3, Vec3) {
    let axis = a.cross(b);
    let n = axis.norm();
    let axis = if n > 1e-9 {
        axis / n
    } else {
        // Straight back: about the axis that keeps the top up, else about z.
        let up = Vec3::new(0.0, 1.0, 0.0);
        let level = up - a * a.dot(up);
        if level.norm() > 0.1 {
            level / level.norm()
        } else {
            Vec3::new(0.0, 0.0, 1.0)
        }
    };
    (Attitude::about(axis, turned).apply(a), axis)
}

/// Times of a [`Piece::Burn`]: burning, coasting, and the speed in between.
fn burn_times(drive: Drive, long: f64) -> (f64, f64, f64) {
    // Coasting lasts at least as long as half a turn takes.
    let flip = soft_time(crate::constants::PI, drive.turn);
    // v²/a + v·flip = long
    let a = drive.engine;
    let v = ((flip * flip * a * a + 4.0 * a * long).sqrt() - flip * a) / 2.0;
    let v = v.min(drive.speed);
    let burn = v / a;
    (burn, (long - v * burn) / v, v)
}

/// State of a vessel on its way.
#[derive(Clone, Copy)]
struct Now {
    r: Vec3,
    nose: Vec3,
}

impl Piece {
    fn time(&self, drive: Drive, nose: Vec3) -> f64 {
        match *self {
            Self::Rest { .. } => 0.0,
            Self::Creep { long, .. } => soft_time(long.abs(), drive.creep),
            Self::Turn { to } => soft_time(angle_between(nose, to), drive.turn),
            Self::Burn { long, .. } => {
                let (burn, coast, _) = burn_times(drive, long);
                2.0 * burn + coast
            }
        }
    }

    fn end(&self, now: Now) -> Now {
        match *self {
            Self::Rest { .. } => now,
            Self::Creep { way, long } => Now {
                r: now.r + way * long,
                ..now
            },
            Self::Turn { to } => Now { nose: to, ..now },
            Self::Burn { way, long } => Now {
                r: now.r + way * long,
                nose: -way,
            },
        }
    }

    /// The vessel `t` seconds into this piece that takes `whole`.
    fn during(&self, route: &Route, now: Now, t: f64, whole: f64) -> Vessel {
        let drive = route.kind.drive();
        let mut out = Vessel {
            number: 0,
            body: route.body,
            kind: route.kind,
            name: route.name,
            r: now.r,
            v: Vec3::ZERO,
            attitude: Attitude::facing(now.nose),
            rate: Vec3::ZERO,
            engine: 0.0,
            push: 0.0,
            docked: false,
            way: (None, None),
        };
        let share = if whole > 0.0 { t / whole } else { 0.0 };
        match *self {
            Self::Rest { docked } => out.docked = docked,
            Self::Creep { way, long } => {
                let (s, v, a) = soft(share);
                out.r = now.r + way * (long * s);
                out.v = way * (long * v / whole);
                out.push = way.dot(now.nose) * long * a / (whole * whole);
            }
            Self::Turn { to } => turn(&mut out, now.nose, to, share, whole),
            Self::Burn { way, long } => {
                let (burn, coast, v) = burn_times(drive, long);
                let a = drive.engine;
                let (s, speed) = if t < burn {
                    out.engine = a;
                    (0.5 * a * t * t, a * t)
                } else if t < burn + coast {
                    let flip = soft_time(crate::constants::PI, drive.turn);
                    // Turned round just in time.
                    let since = t - burn - (coast - flip);
                    if since > 0.0 {
                        turn(&mut out, way, -way, (since / flip).min(1.0), flip);
                    }
                    (0.5 * v * burn + v * (t - burn), v)
                } else {
                    let left = 2.0 * burn + coast - t;
                    out.engine = a;
                    out.attitude = Attitude::facing(-way);
                    (long - 0.5 * a * left * left, a * left)
                };
                out.r = now.r + way * s;
                out.v = way * speed;
            }
        }
        out
    }
}

/// Turns the vessel softly from one direction to another.
fn turn(out: &mut Vessel, from: Vec3, to: Vec3, share: f64, whole: f64) {
    let angle = angle_between(from, to);
    let (s, v, _) = soft(share);
    let (nose, axis) = swing(from, to, angle * s);
    out.attitude = Attitude::facing(nose);
    if whole > 0.0 {
        out.rate = out.attitude.inverse().apply(axis * (angle * v / whole));
    }
}

impl Route {
    /// Where the middle of the vessel is at a stop, and its nose there.
    fn berth(&self, stop: Stop) -> Now {
        match stop {
            Stop::Pier(station, n) => {
                let pier = station.pier(n);
                Now {
                    r: pier.at + pier.out * (self.kind.length() / 2.0),
                    nose: -pier.out,
                }
            }
            Stop::Roads(r, nose) => Now {
                r,
                nose: nose / nose.norm(),
            },
        }
    }

    /// Everything the vessel does from one stop to the next.
    fn leg(&self, from: &Call, to: &Call) -> Vec<Piece> {
        let (a, b) = (self.berth(from.at), self.berth(to.at));
        let clear = |stop: Stop| match stop {
            Stop::Pier(..) => CLEAR,
            Stop::Roads(..) => 0.0,
        };
        let mut all = Vec::new();
        let mut here = a.r - a.nose * clear(from.at);
        if clear(from.at) > 0.0 {
            all.push(Piece::Creep {
                way: -a.nose,
                long: CLEAR,
            });
        }
        let gate = b.r - b.nose * clear(to.at);
        for next in from.by.iter().copied().chain([gate]) {
            let way = next - here;
            let long = way.norm();
            let way = way / long.max(1e-9);
            all.push(Piece::Turn { to: way });
            all.push(Piece::Burn { way, long });
            here = next;
        }
        all.push(Piece::Turn { to: b.nose });
        if clear(to.at) > 0.0 {
            all.push(Piece::Creep {
                way: b.nose,
                long: CLEAR,
            });
        }
        all
    }

    fn now(&self, time: f64) -> Vessel {
        let drive = self.kind.drive();
        let n = self.calls.len();
        // The whole round as pieces with their times.
        let mut all: Vec<(Piece, Now, f64, usize)> = Vec::new();
        for (i, call) in self.calls.iter().enumerate() {
            let mut now = self.berth(call.at);
            let docked = matches!(call.at, Stop::Pier(..));
            all.push((Piece::Rest { docked }, now, call.stay, i));
            for piece in self.leg(call, &self.calls[(i + 1) % n]) {
                let time = piece.time(drive, now.nose);
                all.push((piece, now, time, i));
                now = piece.end(now);
            }
        }
        let busy: f64 = all.iter().map(|x| x.2).sum();
        let round = self.round.map_or(busy, |r| r.max(busy));
        // Whoever waits for another one stays longer at the first stop.
        all[0].2 += round - busy;
        let t = (time + self.ahead) / round;
        let mut t = (t - t.floor()) * round;
        let way = |i: usize| {
            (
                self.calls[i].at.station(),
                self.calls[(i + 1) % n].at.station(),
            )
        };
        for (piece, now, whole, i) in &all {
            if t < *whole {
                return Vessel {
                    way: way(*i),
                    ..piece.during(self, *now, t, *whole)
                };
            }
            t -= whole;
        }
        Vessel {
            way: way(0),
            ..all[0].0.during(self, all[0].1, 0.0, all[0].2)
        }
    }
}

/// All of the traffic round a body at a time of the timetable. Farther away than [`OUT_OF_SIGHT`]
/// nobody is told of.
#[must_use]
pub fn vessels(body: Body, time: Seconds) -> Vec<Vessel> {
    (0..)
        .zip(&ROUTES)
        .filter(|(_, r)| r.body == body)
        .map(|(number, r)| Vessel {
            number,
            ..r.now(time.0)
        })
        .filter(|x| x.r.norm() < OUT_OF_SIGHT)
        .collect()
}

/// Distance from the middle of the station frame from which on nobody counts any more, m.
pub const OUT_OF_SIGHT: f64 = 40_000.0;

/// What the timetable says at the start of a flight.
#[must_use]
pub fn opening(seed: u32) -> Seconds {
    Seconds(f64::from(seed % 7_200))
}
