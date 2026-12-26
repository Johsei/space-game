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
//! **Simplifications**: the thrust of the ship does not throw anybody over, one runs faster than
//! soles that stick would allow, and everything that stands around is a box or a cylinder.

use crate::class::Class;
use crate::constants::PI;
use crate::station::{Station, spoke};
use crate::vec3::Vec3;

/// Floor of every lock below the middle of the port, m: all ships fit all stations.
pub const LOCK_FLOOR: f64 = -1.0;
/// Half the width of a person, m.
pub const BODY: f64 = 0.25;
/// Things this much higher than the soles are still stepped on, m.
const EASY: f64 = 0.03;
/// Most a person walks up without stairs, m.
const STEP_UP: f64 = 0.35;
/// How far a door reaches into the rooms on both sides, m.
const REACH: f64 = 0.45;
/// How far in front of a closed port one stops, m.
const CLOSED: f64 = 0.6;
/// Doors open for somebody who is this near, m.
pub const DOOR_OPENS: f64 = 2.1;
/// What one looks and shoots along is followed in steps of this length, m.
const FEEL: f64 = 0.07;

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

impl What {
    /// How high it is, m: whoever is higher gets over it, and it stops shots below. As in
    /// `app/src/probe3d/inside/furniture.ts`.
    #[must_use]
    pub const fn tall(self) -> f64 {
        match self {
            Self::Bench => 0.46,
            Self::Planter => 0.9,
            Self::Counter | Self::Globe => 1.0,
            Self::Table => 1.06,
            Self::Fixed => 1.1,
            Self::Console => 1.25,
            Self::Crate => 1.45,
            Self::Suits | Self::Bunk => 2.2,
        }
    }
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

/// Where boarders burn their way in (E-064): a free piece of wall.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Breach {
    /// On the floor, at the wall.
    pub at: Vec3,
    /// 1: on the right side of the ship, -1: on the left.
    pub side: f64,
    /// The same place on the outside of the hull, m.
    pub skin: Vec3,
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
    /// Left and right; on ships only.
    pub breaches: &'static [Breach],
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

const fn breach(x: f64, y: f64, z: f64, skin: Vec3) -> Breach {
    Breach {
        at: v(x, y, z),
        side: if z < 0.0 { -1.0 } else { 1.0 },
        skin,
    }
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
    breaches: &[
        breach(17.4, -1.0, -2.5, v(17.4, 0.0, -4.05)),
        breach(17.4, -1.0, 2.5, v(17.4, 0.0, 4.05)),
    ],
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
    breaches: &[
        breach(12.1, 2.9, -4.6, v(9.2, 3.4, -16.9)),
        breach(10.4, 2.9, 4.6, v(9.2, 3.4, 16.9)),
    ],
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
        along(Kind::Gap, (51.7, 51.9), 26.6, 4.6, 0.58, 4.3),
        along(Kind::Gap, (51.7, 51.9), 26.6, -4.6, 0.58, 4.3),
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
    breaches: &[
        breach(73.6, -1.0, -4.5, v(73.6, 0.0, -8.7)),
        breach(73.6, -1.0, 4.5, v(73.6, 0.0, 8.7)),
    ],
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
    breaches: &[],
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
    breaches: &[],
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
    breaches: &[],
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

impl Area {
    /// The middle of its floor.
    #[must_use]
    pub fn mid(&self) -> Vec3 {
        (self.from + self.to) / 2.0
    }

    /// Whether `p` is in the air of the area, from wall to wall.
    fn holds(&self, p: Vec3) -> bool {
        let line = self.to - self.from;
        let long = flat(line);
        let d = p - self.from;
        if long == 0.0 {
            return flat(d) < self.half && d.y > 0.0 && d.y < self.high;
        }
        let way = Vec3::new(line.x / long, 0.0, line.z / long);
        let t = d.x * way.x + d.z * way.z;
        let s = d.z * way.x - d.x * way.z;
        // Neighbours touch each other exactly.
        let y = d.y - line.y * (t / long).clamp(0.0, 1.0);
        t > -0.01 && t < long + 0.01 && s.abs() < self.half && y > 0.0 && y < self.high
    }
}

impl Thing {
    /// Whether `p` is above its foot, `room` wider all around.
    fn under(&self, p: Vec3, room: f64) -> bool {
        let d = p - self.at;
        let (hx, hz) = self.half;
        if hz == 0.0 {
            flat(d) < hx + room
        } else {
            d.x.abs() < hx + room && d.z.abs() < hz + room
        }
    }

    /// Whether the straight way from `a` to `b` leads over its foot, `room` wider all around.
    fn crosses(&self, a: Vec3, b: Vec3, room: f64) -> bool {
        let way = b - a;
        let long = flat(way);
        let near = flat(self.at - a) < long + self.half.0 + self.half.1 + 2.0;
        // 5 cm at a time is less than any thing is wide.
        let n = (long / 0.05).ceil().max(1.0);
        #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)] // A few hundred
        let steps = n as u32;
        near && (0..=steps).any(|k| self.under(a + way * (f64::from(k) / n), room - 0.01))
    }

    /// Where somebody at `p` stands who must not stand inside of it.
    fn push(&self, p: Vec3) -> Vec3 {
        if (p.y - self.at.y).abs() > 0.6 {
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
        self.stand_over(p, 0.0, open)
    }

    /// The same for somebody whose soles are `up` above the floor: over whatever is lower.
    #[must_use]
    pub fn stand_over(&self, p: Vec3, up: f64, open: impl Fn(u8) -> bool) -> Vec3 {
        let (n, mut q) = self.fold(p);
        let open = open(n);
        // Twice: out of a thing, back from the wall behind it.
        for _ in 0..2 {
            q = self.floor(q, open);
            for t in self.things.iter().filter(|t| t.what.tall() > up + EASY) {
                q = t.push(q);
            }
        }
        turned(self.floor(q, open), self.angle(n))
    }

    /// How high above the floor the soles of somebody at `p` can come down who is `up` above it:
    /// on the floor, or on a thing.
    #[must_use]
    pub fn top(&self, p: Vec3, up: f64) -> f64 {
        let (_, q) = self.fold(p);
        let under = |t: &&Thing| {
            (q.y - t.at.y).abs() < 0.6 && t.what.tall() <= up + EASY && t.under(q, 0.0)
        };
        let all = self.things.iter().filter(under);
        all.map(|t| t.what.tall()).fold(0.0, f64::max)
    }

    /// Height of the ceiling above the floor at `p`.
    #[must_use]
    pub fn ceiling(&self, p: Vec3) -> f64 {
        let (_, q) = self.fold(p);
        let q = q + v(0.0, 0.1, 0.0);
        let over = self.areas.iter().filter(|a| a.holds(q));
        // Within a sill the lowest counts.
        over.map(|a| a.high).reduce(f64::min).unwrap_or(2.0)
    }

    /// How far one sees or shoots from `from` along `dir` (length 1), at most `far`. `shut` says of
    /// a door, by the middle of its floor, whether it is closed.
    #[must_use]
    pub fn reach(&self, from: Vec3, dir: Vec3, far: f64, shut: impl Fn(Vec3) -> bool) -> f64 {
        let (mut last, mut gone) = (0, 0.0);
        while gone < far {
            let (n, q) = self.fold(from + dir * gone);
            if !self.areas.get(last).is_some_and(|a| a.holds(q)) {
                let Some(k) = self.areas.iter().position(|a| a.holds(q)) else {
                    return gone;
                };
                last = k;
            }
            let a = &self.areas[last];
            if a.kind == Kind::Door && shut(turned(a.mid(), self.angle(n))) {
                return gone;
            }
            let hit = |t: &Thing| {
                let y = q.y - t.at.y;
                y > 0.0 && y < t.what.tall() && t.under(q, 0.0)
            };
            if self.things.iter().any(hit) {
                return gone;
            }
            gone += FEEL;
        }
        far
    }

    /// Whether somebody can stand exactly at `p`.
    #[must_use]
    pub fn free(&self, p: Vec3) -> bool {
        (self.stand(p, |_| false) - p).norm() < 0.05
    }

    /// Area `k` of way `n`: the nearest place in it, as in [`Area::nearest`], in the axes of the
    /// whole place.
    fn in_area(&self, (n, k): (u8, usize), p: Vec3) -> Vec3 {
        let angle = self.angle(n);
        turned(self.areas[k].nearest(turned(p, -angle), false), angle)
    }

    /// Where one gets from one area into another, near `p`; `None` if they do not touch.
    fn crossing(&self, a: (u8, usize), b: (u8, usize), p: Vec3) -> Option<Vec3> {
        let (one, two) = (&self.areas[a.1], &self.areas[b.1]);
        let apart = flat(turned(one.mid(), self.angle(a.0)) - turned(two.mid(), self.angle(b.0)));
        let size = |x: &Area| flat(x.to - x.from) / 2.0 + x.half + REACH;
        if apart > size(one) + size(two) {
            return None;
        }
        // Back and forth between two convex areas ends in a place that both have, if there is one.
        // On stairs that may be too high above the other one, or something stands there: then again
        // from its middle.
        let starts = [p, turned(two.mid(), self.angle(b.0))];
        let find = |start: Vec3| {
            let mut q = start;
            for _ in 0..16 {
                q = self.in_area(b, q);
                q = self.in_area(a, q);
            }
            let there = self.in_area(b, q);
            let fits = flat(there - q) < 0.05 && (there.y - q.y).abs() < STEP_UP;
            fits.then_some(q)
        };
        let first = find(starts[0]);
        if first.is_some_and(|q| self.free(q)) {
            return first;
        }
        let other = find(starts[1]);
        let (Some(one), Some(other)) = (first, other) else {
            return first.or(other);
        };
        // What lies between two places that both areas have both have, too.
        let between = (1..=12).map(|k| one + (other - one) * (f64::from(k) / 12.0));
        between.into_iter().find(|&q| self.free(q)).or(first)
    }

    /// The first thing to do on the way on foot from `a` to `b`, both on the floor: the shortest
    /// way from area to area (Dijkstra), around whatever stands in it. `None`: no way leads there.
    #[must_use]
    pub fn way(&self, a: Vec3, b: Vec3) -> Option<Leg> {
        struct Node {
            area: (u8, usize),
            at: Vec3,
            cost: f64,
            /// What to do first to get here.
            first: Option<Leg>,
            done: bool,
        }
        // The hall in the middle belongs to all ways.
        let all = |n: u8, k: usize| {
            (
                if flat(self.areas[k].mid()) == 0.0 {
                    0
                } else {
                    n
                },
                k,
            )
        };
        let on = |area, p: Vec3| {
            let q = self.in_area(area, p);
            flat(q - p) < 0.3 && (q.y - p.y).abs() < STEP_UP
        };
        let (from, to) = (self.fold(a).0, self.fold(b).0);
        let mut nodes: Vec<Node> = (0..self.areas.len())
            .map(|k| all(from, k))
            .filter(|&area| on(area, a))
            .map(|area| Node {
                area,
                at: a,
                cost: 0.0,
                first: None,
                done: false,
            })
            .collect();
        loop {
            let open = (nodes.iter().enumerate()).filter(|(_, n)| !n.done);
            let (i, _) = open.min_by(|x, y| x.1.cost.total_cmp(&y.1.cost))?;
            nodes[i].done = true;
            let Node {
                area,
                at,
                cost,
                first,
                ..
            } = nodes[i];
            if on(area, b) {
                return Some(match first {
                    None => Leg::Walk(self.aside(a, b)),
                    Some(Leg::Walk(p)) => Leg::Walk(self.aside(a, p)),
                    ride => ride?,
                });
            }
            let middle = flat(self.areas[area.1].mid()) == 0.0;
            let ways = if middle && self.ways > 1 {
                [from, to]
            } else {
                [area.0; 2]
            };
            let mut next = Vec::new();
            for (j, &n) in ways.iter().enumerate() {
                if j == 1 && ways[0] == ways[1] {
                    continue;
                }
                for k in (0..self.areas.len()).filter(|&k| k != area.1) {
                    let b = all(n, k);
                    if nodes.iter().any(|x| x.done && x.area == b) {
                        continue;
                    }
                    if let Some(q) = self.crossing(area, b, at) {
                        let leg = if flat(q - a) > 0.15 {
                            Some(Leg::Walk(q))
                        } else {
                            None
                        };
                        next.push((b, q, flat(q - at), leg));
                    }
                }
            }
            if let Some(l) = self.lift {
                let stop = |k: usize, y: f64| {
                    let q = self.areas[k].nearest(v(l.at.x, y, l.at.z), false);
                    flat(q - l.at) < 0.3 && (q.y - y).abs() < 0.1
                };
                let here = l.stops.iter().copied().find(|&y| stop(area.1, y));
                for &y in here.iter().flat_map(|_| l.stops) {
                    let floor = here.unwrap_or(y);
                    if y == floor {
                        continue;
                    }
                    let up = v(l.at.x, y, l.at.z);
                    for k in (0..self.areas.len()).filter(|&k| stop(k, y)) {
                        let to_lift = flat(l.at - at);
                        let leg = if flat(l.at - a) > l.radius * 0.5 {
                            Leg::Walk(v(l.at.x, floor, l.at.z))
                        } else {
                            Leg::Ride(y > floor)
                        };
                        next.push(((0, k), up, to_lift + 3.0 + (y - floor).abs(), Some(leg)));
                    }
                }
            }
            for (area, q, more, leg) in next {
                let cost = cost + more;
                let first = first.or(leg);
                match nodes.iter_mut().find(|x| x.area == area) {
                    Some(x) if x.cost <= cost => {}
                    Some(x) => (x.at, x.cost, x.first) = (q, cost, first),
                    None => nodes.push(Node {
                        area,
                        at: q,
                        cost,
                        first,
                        done: false,
                    }),
                }
            }
        }
    }

    /// Whether one gets from `a` straight to `b` without running into a thing.
    fn straight(&self, a: Vec3, b: Vec3) -> bool {
        (0..self.ways).all(|n| {
            let (a, b) = (turned(a, -self.angle(n)), turned(b, -self.angle(n)));
            let near = |t: &&Thing| (t.at.y - a.y).abs() < 0.6;
            let mut things = self.things.iter().filter(near);
            !things.any(|t| t.crosses(a, b, BODY * 0.8))
        })
    }

    /// Where to walk to from `a` to get to `b` in the same room: straight, or around what stands
    /// in between (A* on a grid, for some metres).
    fn aside(&self, a: Vec3, b: Vec3) -> Vec3 {
        const GRID: f64 = 0.2;
        const MOST: usize = 900;
        struct Cell {
            key: (i32, i32),
            at: Vec3,
            gone: f64,
            from: usize,
            done: bool,
        }
        if self.straight(a, b) {
            return b;
        }
        let mut cells = vec![Cell {
            key: (0, 0),
            at: a,
            gone: 0.0,
            from: 0,
            done: false,
        }];
        let mut best = 0;
        while cells.len() < MOST {
            let open = cells.iter().enumerate().filter(|(_, c)| !c.done);
            let cost = |c: &Cell| c.gone + flat(b - c.at);
            let Some((i, _)) = open.min_by(|x, y| cost(x.1).total_cmp(&cost(y.1))) else {
                break;
            };
            cells[i].done = true;
            let Cell { key, at, gone, .. } = cells[i];
            if flat(b - at) < flat(b - cells[best].at) {
                best = i;
            }
            if flat(b - at) < GRID {
                break;
            }
            for (x, z) in [
                (1, 0),
                (-1, 0),
                (0, 1),
                (0, -1),
                (1, 1),
                (1, -1),
                (-1, 1),
                (-1, -1),
            ] {
                let k = (key.0 + x, key.1 + z);
                let to = v(
                    a.x + f64::from(k.0) * GRID,
                    at.y,
                    a.z + f64::from(k.1) * GRID,
                );
                let gone = gone + GRID * f64::from(x * x + z * z).sqrt();
                if let Some(old) = cells.iter_mut().find(|c| c.key == k) {
                    if !old.done && gone < old.gone {
                        (old.gone, old.from) = (gone, i);
                    }
                    continue;
                }
                let real = self.stand(to, |_| false);
                if flat(real - to) < 0.03 {
                    cells.push(Cell {
                        key: k,
                        at: real,
                        gone,
                        from: i,
                        done: false,
                    });
                }
            }
        }
        // Back along the way to the last place one can see from here.
        let mut i = best;
        while cells[i].from != 0 && !self.straight(a, cells[i].at) {
            i = cells[i].from;
        }
        if i == 0 { b } else { cells[i].at }
    }

    /// Where there is something to do: beside everything that stands around, and what one does
    /// there.
    #[must_use]
    pub fn spots(&self) -> Vec<Spot> {
        let mut all = Vec::new();
        for n in 0..self.ways {
            for t in self.things {
                let (hx, hz) = t.half;
                let round = hz == 0.0;
                let hz = if round { hx } else { hz };
                // One for every metre along the sides, but not in corners.
                for (dx, dz, long) in [
                    (0.0, 1.0, hx),
                    (0.0, -1.0, hx),
                    (1.0, 0.0, hz),
                    (-1.0, 0.0, hz),
                ] {
                    let count = if round {
                        1.0
                    } else {
                        libm::floor(long * 2.0 / 0.9).max(1.0)
                    };
                    let gap = if t.what == What::Bench { -0.05 } else { 0.12 };
                    let (ax, az) = (hx + BODY + gap, hz + BODY + gap);
                    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)] // A few
                    for k in 0..count as u32 {
                        let s = ((f64::from(k) + 0.5) / count - 0.5) * 2.0 * long;
                        let at = t.at + v(dx * ax + dz * s, 0.0, dz * az + dx * s);
                        let to = if t.what == What::Bench { 1.0 } else { -1.0 };
                        let looks = libm::atan2(-to * dz, to * dx) + self.angle(n);
                        let spot = Spot {
                            at: turned(at, self.angle(n)),
                            looks,
                            what: t.what,
                        };
                        let reach = if t.what == What::Bench { 0.12 } else { 0.05 };
                        let at = self.stand(spot.at, |_| false);
                        if (at - spot.at).norm() < reach {
                            all.push(Spot { at, ..spot });
                        }
                    }
                }
            }
        }
        all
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

/// The next thing to do on a way, see [`Plan::way`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Leg {
    /// Straight there.
    Walk(Vec3),
    /// With the lift one is standing on, `true` for up.
    Ride(bool),
}

/// A place beside a thing.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Spot {
    /// Where one stands or sits, on the floor.
    pub at: Vec3,
    /// Where one looks there, rad as in [`spoke`].
    pub looks: f64,
    /// What one is beside of.
    pub what: What,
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
