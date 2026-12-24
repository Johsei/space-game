//! Ships and stations from inside (E-055): where one can walk, and how a person moves there.
//!
//! **Axes.** On board of a ship those of its hull: x to the nose, y up, z to the right, the origin
//! in its middle. In a station the *hall axes*: y up like on a docked ship, the origin on the
//! station's axis at the height of its ports; the port of berth n lies in the direction of
//! [`spoke`] n · 45° at [`Plan::port`]. A docked ship and the station therefore differ only by a
//! turn about y, see [`Joint`].
//!
//! **Weight.** Nothing here turns, and a ship rarely pushes: everybody is weightless and walks on
//! soles that hold to the floor. All decks lie the same way, along the ship. The turning levels of
//! the stations, where people have weight, are not built yet.
//!
//! A plan is a list of convex areas. One can stand where the middle of the body is inside at least
//! one of them, away from its walls; doors are narrow areas that reach into both rooms. That is all
//! there is to walls: whoever leaves is put back to the nearest place, which slides along them.
//!
//! **Simplifications**: people do not bump into each other, the thrust of the ship does not throw
//! anybody over, and one runs faster than soles that stick would allow.

use crate::class::Class;
use crate::constants::PI;
use crate::station::{Station, spoke};
use crate::vec3::Vec3;

/// Floor of every lock below the middle of the port, m: all ships fit all stations.
pub const LOCK_FLOOR: f64 = -1.0;
/// Half the width of a person, m.
pub const BODY: f64 = 0.25;
/// Most a person walks up without stairs, m.
const STEP_UP: f64 = 0.35;
/// How far a door reaches into the rooms on both sides, m.
const REACH: f64 = 0.45;
/// How far in front of a closed port one stops, m.
const CLOSED: f64 = 0.6;

/// What an area is for; decides how it looks.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    /// The way through the port; ends at the port plane.
    Lock,
    /// A sliding door.
    Door,
    /// An opening without a door.
    Gap,
    /// A way with nothing in it.
    Corridor,
    /// A long way with windows.
    Gallery,
    /// Suits and tools beside a lock.
    Airlock,
    /// The bridge of a ship.
    Bridge,
    /// Where a lift stops.
    Lobby,
    /// Tables, something to eat.
    Mess,
    /// Bunks.
    Quarters,
    /// Sick bay.
    Clinic,
    /// Crates and machines.
    Hold,
    /// Where many ways of a station meet.
    Hall,
    /// Desks and screens of a station.
    Office,
}

/// A convex piece of floor: a strip from `from` to `to`, or a disc if both are the same.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Area {
    /// What it is for.
    pub kind: Kind,
    /// One end of its middle line, on the floor.
    pub from: Vec3,
    /// The other end. A different height makes it a slope or stairs.
    pub to: Vec3,
    /// Half its width, or its radius, m.
    pub half: f64,
    /// Height of the ceiling above the floor, m.
    pub high: f64,
}

/// Something that stands in the way.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum What {
    /// A round table with seats.
    Table,
    /// A long seat.
    Bench,
    /// Plants under a lamp.
    Planter,
    /// Freight, tied down.
    Crate,
    /// A desk with screens.
    Console,
    /// Two bunks one above the other.
    Bunk,
    /// A bar or kitchen.
    Counter,
    /// Suits behind glass.
    Suits,
    /// The Earth as a big hologram.
    Globe,
    /// Something the picture of a ship's bridge already has.
    Fixed,
}

/// A thing that stands on the floor.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Thing {
    /// What it is.
    pub what: What,
    /// The middle of its foot.
    pub at: Vec3,
    /// Half its length along x and along z, m; with 0 along z it is round.
    pub half: (f64, f64),
}

/// A round platform that goes up and down.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Lift {
    /// Its middle, at any height.
    pub at: Vec3,
    /// Radius, m.
    pub radius: f64,
    /// Heights of the floors where it stops, from the lowest up.
    pub stops: &'static [f64],
}

/// The player's place at the helm.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Helm {
    /// Floor under it.
    pub at: Vec3,
    /// Where one stands after getting up.
    pub beside: Vec3,
}

/// Everything one has to know about the inside of a ship or station.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Plan {
    /// The floor.
    pub areas: &'static [Area],
    /// What stands on it.
    pub things: &'static [Thing],
    /// The way between decks.
    pub lift: Option<Lift>,
    /// On ships only.
    pub helm: Option<Helm>,
    /// The plan is the same this many times around the y axis; it shows the part around x.
    pub ways: u8,
    /// Distance of the port from the origin, m.
    pub port: f64,
}

const fn v(x: f64, y: f64, z: f64) -> Vec3 {
    Vec3::new(x, y, z)
}

/// A strip along x with its middle at `z`.
const fn along(kind: Kind, x: (f64, f64), y: f64, z: f64, half: f64, high: f64) -> Area {
    Area {
        kind,
        from: v(x.0, y, z),
        to: v(x.1, y, z),
        half,
        high,
    }
}

/// A strip along z with its middle at `x`.
const fn across(kind: Kind, x: f64, y: f64, z: (f64, f64), half: f64, high: f64) -> Area {
    Area {
        kind,
        from: v(x, y, z.0),
        to: v(x, y, z.1),
        half,
        high,
    }
}

const fn disc(kind: Kind, at: Vec3, half: f64, high: f64) -> Area {
    Area {
        kind,
        from: at,
        to: at,
        half,
        high,
    }
}

/// A door in a wall across x between two rooms.
const fn door(x: (f64, f64), y: f64, z: f64) -> Area {
    along(Kind::Door, x, y, z, 0.53, 2.06)
}

/// A door in a wall across z.
const fn side_door(x: f64, y: f64, z: (f64, f64)) -> Area {
    across(Kind::Door, x, y, z, 0.53, 2.06)
}

const fn gap(x: (f64, f64), y: f64, half: f64, high: f64) -> Area {
    along(Kind::Gap, x, y, 0.0, half, high)
}

const fn thing(what: What, x: f64, y: f64, z: f64, half: (f64, f64)) -> Thing {
    Thing {
        what,
        at: v(x, y, z),
        half,
    }
}

/// One small deck behind the lock and the cockpit in a dome above it.
const KESTREL: Plan = Plan {
    areas: &[
        along(Kind::Lock, (25.9, 28.2), -1.0, 0.0, 0.75, 2.05),
        door((25.7, 25.9), -1.0, 0.0),
        along(Kind::Airlock, (22.7, 25.7), -1.0, 0.0, 1.3, 2.15),
        door((22.5, 22.7), -1.0, 0.0),
        along(Kind::Mess, (18.3, 22.5), -1.0, 0.0, 2.2, 2.35),
        door((18.1, 18.3), -1.0, 0.0),
        along(Kind::Quarters, (14.6, 18.1), -1.0, 0.0, 2.5, 2.35),
        along(Kind::Bridge, (22.95, 24.2), 2.3, 0.0, 0.8, 2.4),
    ],
    things: &[
        thing(What::Suits, 24.2, -1.0, 1.1, (0.9, 0.2)),
        thing(What::Table, 20.4, -1.0, 1.15, (0.45, 0.0)),
        thing(What::Counter, 20.4, -1.0, -1.9, (1.5, 0.3)),
        thing(What::Bunk, 15.7, -1.0, 2.05, (1.0, 0.45)),
        thing(What::Bunk, 15.7, -1.0, -2.05, (1.0, 0.45)),
    ],
    lift: Some(Lift {
        at: v(23.45, 0.0, 0.0),
        radius: 0.45,
        stops: &[-1.0, 2.3],
    }),
    helm: Some(Helm {
        at: v(24.6, 2.3, 0.0),
        beside: v(23.5, 2.3, 0.0),
    }),
    ways: 1,
    port: 28.2,
};

/// A long neck to the lock, one deck in the hull, the bridge in the sail above.
const HERON: Plan = Plan {
    areas: &[
        along(Kind::Lock, (67.6, 70.0), -1.0, 0.0, 0.8, 2.1),
        door((67.4, 67.6), -1.0, 0.0),
        along(Kind::Corridor, (58.4, 67.4), -1.0, 0.0, 0.8, 2.1),
        gap((58.2, 58.4), -1.0, 0.7, 2.05),
        along(Kind::Airlock, (53.8, 58.2), -1.0, 0.0, 1.9, 2.3),
        gap((53.6, 53.8), -1.0, 0.7, 2.05),
        along(Kind::Corridor, (42.0, 53.6), -1.0, 0.0, 0.8, 2.1),
        gap((41.9, 42.1), -1.0, 0.75, 2.1),
        Area {
            kind: Kind::Corridor,
            from: v(31.4, 2.9, 0.0),
            to: v(42.0, -1.0, 0.0),
            half: 0.8,
            high: 2.1,
        },
        door((31.2, 31.4), 2.9, 0.0),
        along(Kind::Mess, (22.4, 31.2), 2.9, 0.0, 2.8, 2.35),
        door((22.2, 22.4), 2.9, 0.0),
        along(Kind::Lobby, (17.6, 22.2), 2.9, 0.0, 1.7, 2.35),
        door((17.4, 17.6), 2.9, 0.0),
        along(Kind::Hold, (5.4, 17.4), 2.9, 0.0, 4.6, 3.0),
        side_door(20.0, 2.9, (1.7, 1.9)),
        across(Kind::Quarters, 20.0, 2.9, (1.9, 5.4), 2.1, 2.35),
        // In the sail
        along(Kind::Lobby, (17.0, 20.9), 8.88, 0.0, 1.5, 2.35),
        door((20.9, 21.1), 8.95, 0.0),
        along(Kind::Bridge, (21.1, 24.1), 8.88, 0.0, 3.5, 2.5),
        along(Kind::Bridge, (21.1, 24.55), 9.0, 0.0, 1.2, 2.4),
    ],
    things: &[
        thing(What::Suits, 56.0, -1.0, 1.7, (1.2, 0.2)),
        thing(What::Table, 28.8, 2.9, 1.4, (0.55, 0.0)),
        thing(What::Table, 25.6, 2.9, 1.4, (0.55, 0.0)),
        thing(What::Counter, 27.2, 2.9, -2.45, (2.2, 0.35)),
        thing(What::Crate, 15.6, 2.9, 3.3, (1.2, 1.0)),
        thing(What::Crate, 12.4, 2.9, 3.3, (1.2, 1.0)),
        thing(What::Crate, 8.0, 2.9, 3.2, (1.6, 1.1)),
        thing(What::Crate, 14.8, 2.9, -3.3, (1.6, 1.0)),
        thing(What::Console, 9.4, 2.9, -4.1, (1.6, 0.4)),
        thing(What::Bunk, 18.4, 2.9, 4.0, (0.45, 1.0)),
        thing(What::Bunk, 21.6, 2.9, 4.0, (0.45, 1.0)),
        // Commander's place, stowage behind it
        thing(What::Fixed, 23.95, 9.0, 0.0, (0.75, 0.98)),
        thing(What::Fixed, 21.35, 8.88, 2.12, (0.25, 0.75)),
        thing(What::Fixed, 21.35, 8.88, -2.12, (0.25, 0.75)),
    ],
    lift: Some(Lift {
        at: v(19.0, 0.0, 0.0),
        radius: 0.8,
        stops: &[2.9, 8.88],
    }),
    helm: Some(Helm {
        at: v(23.4, 9.0, 0.0),
        beside: v(22.4, 9.0, 0.0),
    }),
    ways: 1,
    port: 70.0,
};

/// Three decks: lock and cabins in the bow below, the mess in the broad hull, the bridge on its
/// tower.
const ALBATROSS: Plan = Plan {
    areas: &[
        along(Kind::Lock, (105.2, 108.2), -1.0, 0.0, 0.9, 2.2),
        door((105.0, 105.2), -1.0, 0.0),
        along(Kind::Corridor, (80.0, 105.0), -1.0, 0.0, 1.0, 2.2),
        door((79.8, 80.0), -1.0, 0.0),
        along(Kind::Airlock, (69.8, 79.8), -1.0, 0.0, 4.5, 3.4),
        door((69.6, 69.8), -1.0, 0.0),
        along(Kind::Corridor, (47.4, 69.6), -1.0, 0.0, 1.3, 2.4),
        side_door(63.0, -1.0, (1.3, 1.5)),
        across(Kind::Quarters, 63.0, -1.0, (1.5, 6.3), 3.4, 2.4),
        side_door(63.0, -1.0, (-1.5, -1.3)),
        across(Kind::Clinic, 63.0, -1.0, (-6.3, -1.5), 3.4, 2.4),
        gap((47.2, 47.4), -1.0, 1.1, 2.3),
        along(Kind::Lobby, (41.4, 47.2), -1.0, 0.0, 2.6, 2.6),
        along(Kind::Mess, (39.0, 57.0), 8.9, 0.0, 5.5, 3.2),
        // On the tower
        along(Kind::Lobby, (42.0, 46.4), 26.7, 0.0, 1.7, 2.5),
        door((46.4, 46.6), 26.7, 0.0),
        along(Kind::Bridge, (46.65, 51.85), 26.7, 0.0, 7.3, 4.3),
        along(Kind::Bridge, (51.85, 54.1), 26.7, 0.0, 1.7, 4.3),
        gap((51.6, 52.1), 26.7, 1.65, 4.3),
        // Stairs at both sides down into the pit
        Area {
            kind: Kind::Bridge,
            from: v(51.9, 26.7, 4.6),
            to: v(53.25, 25.73, 4.6),
            half: 0.6,
            high: 4.3,
        },
        Area {
            kind: Kind::Bridge,
            from: v(51.9, 26.7, -4.6),
            to: v(53.25, 25.73, -4.6),
            half: 0.6,
            high: 4.3,
        },
        along(Kind::Gap, (51.7, 52.1), 26.6, 4.6, 0.58, 4.3),
        along(Kind::Gap, (51.7, 52.1), 26.6, -4.6, 0.58, 4.3),
        along(Kind::Gap, (53.1, 53.5), 25.75, 4.6, 0.58, 4.3),
        along(Kind::Gap, (53.1, 53.5), 25.75, -4.6, 0.58, 4.3),
        along(Kind::Bridge, (53.2, 54.9), 25.73, 0.0, 5.6, 4.9),
        along(Kind::Bridge, (54.3, 56.9), 25.73, 0.0, 3.7, 4.9),
    ],
    things: &[
        thing(What::Suits, 76.6, -1.0, 4.2, (2.2, 0.25)),
        thing(What::Suits, 76.6, -1.0, -4.2, (2.2, 0.25)),
        thing(What::Crate, 71.6, -1.0, 3.4, (1.1, 0.9)),
        thing(What::Bunk, 60.2, -1.0, 4.6, (0.45, 1.0)),
        thing(What::Bunk, 65.8, -1.0, 4.6, (0.45, 1.0)),
        thing(What::Bunk, 60.2, -1.0, -4.6, (0.45, 1.0)),
        thing(What::Console, 65.4, -1.0, -5.7, (0.9, 0.4)),
        thing(What::Table, 48.6, 8.9, 3.0, (0.6, 0.0)),
        thing(What::Table, 48.6, 8.9, -3.0, (0.6, 0.0)),
        thing(What::Table, 52.4, 8.9, 3.0, (0.6, 0.0)),
        thing(What::Table, 52.4, 8.9, -3.0, (0.6, 0.0)),
        thing(What::Planter, 50.5, 8.9, 0.0, (1.3, 0.45)),
        thing(What::Counter, 40.0, 8.9, 3.6, (0.4, 1.6)),
        // Captain's stand, benches, screens and posts of the bridge
        thing(What::Fixed, 51.14, 26.7, 0.0, (0.26, 0.95)),
        thing(What::Fixed, 47.0, 26.7, 4.0, (0.3, 1.6)),
        thing(What::Fixed, 47.0, 26.7, -4.0, (0.3, 1.6)),
        thing(What::Fixed, 49.5, 26.7, 5.6, (0.3, 0.75)),
        thing(What::Fixed, 49.5, 26.7, -5.6, (0.3, 0.75)),
        thing(What::Fixed, 50.8, 26.7, 3.35, (0.75, 0.0)),
        thing(What::Fixed, 50.8, 26.7, -3.35, (0.75, 0.0)),
        thing(What::Fixed, 53.2, 26.7, 1.0, (0.8, 0.0)),
        thing(What::Fixed, 53.2, 26.7, -1.0, (0.8, 0.0)),
        thing(What::Fixed, 55.6, 25.73, 0.0, (0.85, 0.0)),
        thing(What::Fixed, 56.9, 25.73, 1.45, (0.8, 0.0)),
        thing(What::Fixed, 56.9, 25.73, -1.45, (0.8, 0.0)),
        thing(What::Fixed, 55.0, 25.73, 2.9, (0.8, 0.0)),
        thing(What::Fixed, 55.0, 25.73, -2.9, (0.8, 0.0)),
    ],
    lift: Some(Lift {
        at: v(44.0, 0.0, 0.0),
        radius: 1.0,
        stops: &[-1.0, 8.9, 26.7],
    }),
    helm: Some(Helm {
        at: v(50.0, 26.7, 0.0),
        beside: v(49.4, 26.7, 0.0),
    }),
    ways: 1,
    port: 108.2,
};

/// Eight arms that meet in one hall.
const CARILLON: Plan = Plan {
    areas: &[
        along(Kind::Lock, (167.0, 172.0), -1.0, 0.0, 0.9, 2.2),
        door((166.8, 167.0), -1.0, 0.0),
        along(Kind::Airlock, (156.0, 166.8), -1.0, 0.0, 4.4, 3.4),
        door((155.8, 156.0), -1.0, 0.0),
        along(Kind::Gallery, (84.0, 155.8), -1.0, 0.0, 2.6, 3.0),
        gap((83.6, 84.0), -1.0, 2.0, 2.7),
        along(Kind::Corridor, (34.0, 83.6), -1.0, 0.0, 3.0, 3.6),
        gap((29.4, 34.4), -1.0, 2.4, 3.2),
        disc(Kind::Hall, v(0.0, -1.0, 0.0), 30.0, 13.0),
    ],
    things: &[
        thing(What::Suits, 163.0, -1.0, 4.1, (2.4, 0.25)),
        thing(What::Crate, 158.4, -1.0, -3.2, (1.2, 0.9)),
        thing(What::Bench, 161.6, -1.0, -3.9, (1.4, 0.3)),
        thing(What::Bench, 120.0, -1.0, 2.25, (1.6, 0.25)),
        thing(What::Bench, 100.0, -1.0, -2.25, (1.6, 0.25)),
        thing(What::Planter, 78.0, -1.0, 2.5, (1.6, 0.35)),
        thing(What::Planter, 58.0, -1.0, -2.5, (1.6, 0.35)),
        thing(What::Counter, 46.0, -1.0, 2.6, (2.2, 0.35)),
        thing(What::Planter, 19.0, -1.0, 0.0, (1.7, 0.0)),
        thing(What::Table, 22.6, -1.0, 4.6, (0.6, 0.0)),
        thing(What::Table, 22.6, -1.0, -4.6, (0.6, 0.0)),
        thing(What::Globe, 0.0, -1.0, 0.0, (5.0, 0.0)),
    ],
    lift: None,
    helm: None,
    ways: 8,
    port: 172.0,
};

/// Lock, a gallery above the hangar, and the broad promenade in the disc of the command deck.
const HIGHWATCH: Plan = Plan {
    areas: &[
        along(Kind::Lock, (110.4, 114.6), -1.0, 0.0, 0.9, 2.2),
        door((110.2, 110.4), -1.0, 0.0),
        along(Kind::Airlock, (92.0, 110.2), -1.0, 0.0, 4.4, 3.8),
        door((91.8, 92.0), -1.0, 0.0),
        along(Kind::Gallery, (50.0, 91.8), -1.0, 0.0, 2.6, 3.0),
        gap((49.6, 50.0), -1.0, 2.0, 2.7),
        along(Kind::Corridor, (38.4, 49.6), -1.0, 0.0, 2.4, 3.0),
        gap((37.2, 38.8), -1.0, 2.0, 2.8),
        across(Kind::Office, 34.0, -1.0, (-41.0, 41.0), 3.6, 4.2),
    ],
    things: &[
        thing(What::Suits, 105.0, -1.0, 4.1, (2.6, 0.25)),
        thing(What::Bench, 98.0, -1.0, -3.9, (1.8, 0.3)),
        thing(What::Crate, 95.0, -1.0, 3.4, (1.4, 0.9)),
        thing(What::Bench, 70.0, -1.0, 2.25, (1.8, 0.25)),
        thing(What::Console, 34.0, -1.0, 8.0, (1.4, 0.45)),
        thing(What::Console, 34.0, -1.0, -8.0, (1.4, 0.45)),
        thing(What::Console, 34.0, -1.0, 12.5, (1.4, 0.45)),
        thing(What::Console, 34.0, -1.0, -12.5, (1.4, 0.45)),
        thing(What::Globe, 32.4, -1.0, 0.0, (1.4, 0.0)),
        thing(What::Planter, 34.0, -1.0, 20.0, (0.5, 2.2)),
        thing(What::Planter, 34.0, -1.0, -20.0, (0.5, 2.2)),
        thing(What::Table, 32.4, -1.0, 27.0, (0.6, 0.0)),
        thing(What::Table, 35.4, -1.0, 30.0, (0.6, 0.0)),
        thing(What::Table, 32.4, -1.0, 33.0, (0.6, 0.0)),
        thing(What::Counter, 37.0, -1.0, 25.0, (0.35, 1.8)),
        thing(What::Bench, 31.0, -1.0, -28.0, (0.3, 1.8)),
        thing(What::Bench, 31.0, -1.0, -34.0, (0.3, 1.8)),
    ],
    lift: None,
    helm: None,
    ways: 1,
    port: 114.6,
};

/// Two rooms between the lock and the tanks.
const LONGSHORE: Plan = Plan {
    areas: &[
        along(Kind::Lock, (32.6, 36.6), -1.0, 0.0, 0.9, 2.2),
        door((32.4, 32.6), -1.0, 0.0),
        along(Kind::Airlock, (26.6, 32.4), -1.0, 0.0, 3.0, 2.8),
        door((26.4, 26.6), -1.0, 0.0),
        along(Kind::Office, (16.8, 26.4), -1.0, 0.0, 3.4, 2.7),
    ],
    things: &[
        thing(What::Suits, 29.6, -1.0, 2.7, (1.6, 0.25)),
        thing(What::Crate, 28.4, -1.0, -2.1, (1.2, 0.8)),
        thing(What::Console, 19.0, -1.0, -2.9, (1.4, 0.4)),
        thing(What::Table, 23.0, -1.0, 1.9, (0.6, 0.0)),
        thing(What::Counter, 18.4, -1.0, 3.0, (1.2, 0.35)),
    ],
    lift: None,
    helm: None,
    ways: 1,
    port: 36.6,
};

/// Plan of a class of ships.
#[must_use]
pub const fn ship(class: Class) -> &'static Plan {
    match class {
        Class::Kestrel => &KESTREL,
        Class::Heron => &HERON,
        Class::Albatross => &ALBATROSS,
    }
}

/// Plan of the parts of a station that do not turn.
#[must_use]
pub const fn station(station: Station) -> &'static Plan {
    match station {
        Station::Carillon => &CARILLON,
        Station::Highwatch => &HIGHWATCH,
        Station::Longshore => &LONGSHORE,
    }
}

/// Turns a vector by `angle` about y, x towards −z as in [`spoke`].
#[must_use]
pub fn turned(p: Vec3, angle: f64) -> Vec3 {
    let d = spoke(angle);
    // d is (cos, 0, −sin).
    Vec3::new(p.x * d.x + p.z * -d.z, p.y, p.z * d.x + p.x * d.z)
}

fn flat(p: Vec3) -> f64 {
    (p.x * p.x + p.z * p.z).sqrt()
}

impl Area {
    /// The nearest place in the area where somebody can stand, with the height of the floor.
    /// `open`: one can go through the port.
    #[must_use]
    pub fn nearest(&self, p: Vec3, open: bool) -> Vec3 {
        let line = self.to - self.from;
        let long = flat(line);
        if long == 0.0 {
            let out = Vec3::new(p.x - self.from.x, 0.0, p.z - self.from.z);
            let far = flat(out);
            let most = self.half - BODY;
            let k = if far > most { most / far } else { 1.0 };
            return self.from + out * k;
        }
        let way = Vec3::new(line.x / long, 0.0, line.z / long);
        let side = Vec3::new(-way.z, 0.0, way.x);
        let d = p - self.from;
        let (first, last) = match self.kind {
            Kind::Door | Kind::Gap => (-REACH, long + REACH),
            // Every port lies in the direction of x.
            Kind::Lock if open => (BODY, long + 1.0),
            Kind::Lock => (BODY, long - CLOSED),
            _ => (BODY, long - BODY),
        };
        let t = (d.x * way.x + d.z * way.z).clamp(first, last);
        let most = self.half - BODY;
        let s = (d.x * side.x + d.z * side.z).clamp(-most, most);
        let up = line.y * (t / long).clamp(0.0, 1.0);
        self.from + way * t + side * s + Vec3::new(0.0, up, 0.0)
    }
}

impl Thing {
    /// Where somebody at `p` stands who must not stand inside of it.
    fn push(&self, p: Vec3) -> Vec3 {
        if (p.y - self.at.y).abs() > 1.0 {
            return p;
        }
        let d = p - self.at;
        let (hx, hz) = self.half;
        let inner = if hz == 0.0 {
            // Round: everything within the radius counts from its middle.
            let far = flat(d).max(1e-9);
            let k = hx.min(far) / far;
            Vec3::new(d.x * k, 0.0, d.z * k)
        } else {
            Vec3::new(d.x.clamp(-hx, hx), 0.0, d.z.clamp(-hz, hz))
        };
        let out = Vec3::new(d.x - inner.x, 0.0, d.z - inner.z);
        let gap = flat(out);
        if gap >= BODY {
            return p;
        }
        if gap > 1e-9 {
            return p + out * (BODY / gap - 1.0);
        }
        // Inside: out by the nearest side.
        if hz == 0.0 {
            let far = flat(d);
            let way = if far > 1e-9 {
                d / far
            } else {
                v(1.0, 0.0, 0.0)
            };
            return self.at + Vec3::new(way.x, 0.0, way.z) * (hx + BODY) + v(0.0, d.y, 0.0);
        }
        let (gx, gz) = (hx + BODY - d.x.abs(), hz + BODY - d.z.abs());
        if gx < gz {
            Vec3::new(self.at.x + (hx + BODY).copysign(d.x), p.y, p.z)
        } else {
            Vec3::new(p.x, p.y, self.at.z + (hz + BODY).copysign(d.z))
        }
    }
}

impl Plan {
    /// Which of the ways around the y axis is nearest, and the place as seen from there.
    #[must_use]
    pub fn fold(&self, p: Vec3) -> (u8, Vec3) {
        if self.ways == 1 {
            return (0, p);
        }
        let part = 2.0 * PI / f64::from(self.ways);
        let n = libm::round(libm::atan2(-p.z, p.x) / part);
        // Between −4 and 4
        #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
        let n = (if n < 0.0 { n + f64::from(self.ways) } else { n }) as u8 % self.ways;
        (n, turned(p, -self.angle(n)))
    }

    /// Direction of way `n`, rad.
    #[must_use]
    pub fn angle(&self, n: u8) -> f64 {
        2.0 * PI * f64::from(n) / f64::from(self.ways)
    }

    /// Where somebody ends up who wants to be at `p`: the nearest place on a floor at about that
    /// height. `open`: one can go through the port of way n.
    #[must_use]
    pub fn stand(&self, p: Vec3, open: impl Fn(u8) -> bool) -> Vec3 {
        let (n, mut q) = self.fold(p);
        let open = open(n);
        // Twice: out of a thing, back from the wall behind it.
        for _ in 0..2 {
            q = self.floor(q, open);
            for t in self.things {
                q = t.push(q);
            }
        }
        turned(self.floor(q, open), self.angle(n))
    }

    fn floor(&self, p: Vec3, open: bool) -> Vec3 {
        let mut best: Option<(f64, Vec3)> = None;
        for a in self.areas {
            let q = a.nearest(p, open);
            let off = flat(q - p);
            let up = (q.y - p.y).abs();
            if up > STEP_UP {
                continue;
            }
            // Of several under the feet the highest: a platform on a floor.
            let better =
                best.is_none_or(|(d, b)| off < d - 1e-9 || ((off - d).abs() <= 1e-9 && q.y > b.y));
            if better {
                best = Some((off, q));
            }
        }
        best.map_or(p, |b| b.1)
    }

    /// Whether somebody at `p` stands on the lift.
    #[must_use]
    pub fn on_lift(&self, p: Vec3) -> bool {
        self.lift.is_some_and(|l| {
            flat(p - l.at) < l.radius && l.stops.iter().any(|y| (y - p.y).abs() < 0.05)
        })
    }

    /// Height of the next stop from here, if there is one.
    #[must_use]
    pub fn stop(&self, p: Vec3, up: bool) -> Option<f64> {
        let stops = self.lift.filter(|_| self.on_lift(p))?.stops;
        if up {
            stops.iter().copied().find(|&y| y > p.y + 0.1)
        } else {
            stops.iter().rev().copied().find(|&y| y < p.y - 0.1)
        }
    }
}

/// How a docked ship lies against its station: a turn about y and where the port is.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Joint {
    /// Turn about y, rad, as in [`turned`].
    pub angle: f64,
    /// The port in the hall axes.
    pub at: Vec3,
    /// Distance of the ship's port from its middle.
    nose: f64,
}

impl Joint {
    /// Of a class at a berth.
    #[must_use]
    pub fn new(class: Class, place: Station, berth: u8) -> Self {
        let plan = station(place);
        let way = plan.angle(berth);
        Self {
            angle: way + PI,
            at: spoke(way) * plan.port,
            nose: ship(class).port,
        }
    }

    /// From the ship into the hall.
    #[must_use]
    pub fn out(&self, p: Vec3) -> Vec3 {
        turned(p - v(self.nose, 0.0, 0.0), self.angle) + self.at
    }

    /// From the hall into the ship.
    #[must_use]
    pub fn back(&self, p: Vec3) -> Vec3 {
        turned(p - self.at, -self.angle) + v(self.nose, 0.0, 0.0)
    }
}

/// Somebody who lives or works in a station.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Local {
    /// Tells them apart; also how they look.
    pub number: u8,
    /// Where they stand, hall axes.
    pub r: Vec3,
    /// Where they look, rad as in [`spoke`].
    pub heading: f64,
    /// How fast they walk, m/s.
    pub pace: f64,
}

/// Walks to and fro between two places and stops for a while at each.
struct Beat {
    from: Vec3,
    to: Vec3,
    /// How long at each end, s.
    pause: f64,
    /// Where they look there.
    looks: (f64, f64),
}

const fn beat(from: (f64, f64), to: (f64, f64), pause: f64, looks: (f64, f64)) -> Beat {
    Beat {
        from: v(from.0, LOCK_FLOOR, from.1),
        to: v(to.0, LOCK_FLOOR, to.1),
        pause,
        looks,
    }
}

/// Somebody who stays where they are.
const fn stay(at: (f64, f64), looks: f64) -> Beat {
    beat(at, at, 1.0, (looks, looks))
}

/// Walking pace of the locals, m/s.
const PACE: f64 = 1.15;

const CARILLON_PEOPLE: [Beat; 12] = [
    // In the hall: around the tables and the globe
    stay((23.6, 5.3), 2.4),
    stay((21.7, 5.4), 0.6),
    stay((-16.3, 13.6), 1.0),
    beat((10.0, 14.0), (-12.0, 16.0), 9.0, (1.8, 1.2)),
    beat((-14.0, -4.0), (-1.0, -24.0), 14.0, (0.3, 1.4)),
    beat((7.5, -3.0), (25.0, -10.5), 11.0, (2.9, 5.6)),
    beat((-8.0, 5.0), (-24.0, 10.0), 16.0, (0.4, 3.0)),
    // On the arms where players dock first
    beat((38.0, -1.6), (150.0, -1.6), 12.0, (PI, 0.0)),
    stay((46.0, 1.9), 1.57),
    beat((-40.0, 1.5), (-120.0, 1.5), 18.0, (0.0, PI)),
    stay((-160.0, 1.6), 0.0),
    beat((-153.0, -1.2), (-86.0, -1.2), 10.0, (PI, 0.0)),
];

const HIGHWATCH_PEOPLE: [Beat; 7] = [
    stay((98.0, 0.9), 0.2),
    beat((88.0, -1.2), (52.0, -1.2), 9.0, (1.57, 4.7)),
    stay((34.0, 9.0), 1.57),
    stay((34.0, -9.0), 4.71),
    beat((36.6, 16.0), (36.6, -16.0), 8.0, (4.7, 1.57)),
    stay((33.3, 26.2), 3.8),
    beat((31.2, -14.0), (31.2, -24.0), 12.0, (PI, PI)),
];

const LONGSHORE_PEOPLE: [Beat; 3] = [
    stay((19.0, -2.0), 1.57),
    stay((22.0, 1.3), 5.4),
    beat((30.6, -0.1), (25.0, 0.1), 15.0, (0.2, 3.0)),
];

/// Everybody who can be met in a station after `time`: always the same for everybody.
#[must_use]
pub fn locals(place: Station, time: f64) -> Vec<Local> {
    let beats: &[Beat] = match place {
        Station::Carillon => &CARILLON_PEOPLE,
        Station::Highwatch => &HIGHWATCH_PEOPLE,
        Station::Longshore => &LONGSHORE_PEOPLE,
    };
    let all = beats.iter().enumerate();
    #[allow(clippy::cast_possible_truncation)] // a dozen
    all.map(|(i, b)| b.at(i as u8, time)).collect()
}

impl Beat {
    fn at(&self, number: u8, time: f64) -> Local {
        let line = self.to - self.from;
        let long = flat(line);
        let stay = |r, heading| Local {
            number,
            r,
            heading,
            pace: 0.0,
        };
        if long == 0.0 {
            return stay(self.from, self.looks.0);
        }
        let walk = long / PACE;
        let round = 2.0 * (walk + self.pause);
        // Everybody starts somewhere else.
        let t = libm::fmod(time + 7.3 * f64::from(number), round);
        let way = libm::atan2(-line.z, line.x);
        let (from, heading, t) = if t < walk + self.pause {
            (self.from, way, t)
        } else {
            (self.to, way + PI, t - walk - self.pause)
        };
        if t >= walk {
            let there = from == self.from;
            return if there {
                stay(self.to, self.looks.1)
            } else {
                stay(self.from, self.looks.0)
            };
        }
        Local {
            number,
            r: from + spoke(heading) * (PACE * t),
            heading,
            pace: PACE,
        }
    }
}
