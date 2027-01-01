//! Ships and stations from inside (E-055): where one can walk, and how a person moves there.
//!
//! **Axes.** On board of a ship the *axes of its decks*, see [`DECKS`]: y up to the nose, away from
//! the main engine, so that its thrust makes the floors floors; −x to the top of the hull, z to the
//! right, the origin in the middle of the ship. In a station the *hall axes*: the origin on the
//! station's axis at the height of its ports, y along that axis; the port of berth n lies in the
//! direction of [`spoke`] n · 45° at [`Plan::port`]. How a docked ship lies in them says [`Joint`].
//!
//! **Weight.** What pulls at whom, and where to, says [`crate::weight`]; how people stand, walk or
//! float there [`crate::person`]. The turning levels of the old stations are not built yet.
//!
//! A plan is a list of convex areas. One can stand where the middle of the body is inside at least
//! one of them, away from its walls; doors are narrow areas that reach into both rooms. That is all
//! there is to walls: whoever leaves is put back to the nearest place, which slides along them.
//! Whoever floats is kept in the air above the same areas. Through the decks of a ship leads one
//! shaft with a ladder, from the lowest deck out to the port. Its hatches are closed, and one can walk
//! over them, unless somebody climbs or floats through. Bigger ships have a lift beside it (AP-67).
//!
//! **Simplifications**: everything that stands around is a box or a cylinder, and there is
//! something to hold on to at every wall, floor and ceiling.

use crate::class::Class;
use crate::constants::PI;
use crate::country::{Country, once};
use crate::pilot::Attitude;
use crate::station::{Port, Station, spoke};
use crate::vec3::Vec3;

/// Floor of every lock below the middle of the port, m: all ships fit all stations.
pub const LOCK_FLOOR: f64 = -1.0;
/// Half the width of a person, m.
pub const BODY: f64 = 0.25;
/// Things this much higher than the soles are still stepped on, m.
const EASY: f64 = 0.03;
/// Half the room somebody needs who floats, m: they pull their legs in.
const GIRTH: f64 = 0.3;
/// How far the hands reach from the middle of the body, m.
const ARM: f64 = 1.1;
/// Most a person walks up without stairs, m.
const STEP_UP: f64 = 0.35;
/// How far a door reaches into the rooms on both sides, m.
const REACH: f64 = 0.45;
/// How far in front of a closed port one stops, m.
const CLOSED: f64 = 0.6;
/// Doors open for somebody who is this near, m.
pub const DOOR_OPENS: f64 = 2.1;
/// Whoever climbs is so far from the edge of the shaft, m, and may start so far outside of it.
const CLIMBS_OFF: f64 = 0.5;
/// See [`CLIMBS_OFF`].
const GRAB: f64 = 0.3;
/// Walls of a cab, and half the width of its doors, m.
pub const CAB_WALL: f64 = 0.12;
/// See [`CAB_WALL`].
pub const CAB_DOOR: f64 = 0.55;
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
    /// Green ground under an open sky, inside of a cylinder that turns.
    Park,
    /// Beds of vegetables under lamps.
    Garden,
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
    /// A tree; only its trunk is in the way.
    Tree,
    /// The foot of a spoke of Tidewater's cylinder.
    Spoke,
    /// A house in the country, with closed doors.
    House,
    /// Open water. Nobody wades into it.
    Water,
    /// A wall of the cab of a lift.
    Cab,
    /// A cabin of the [`crate::rail`] that waits. Its middle is that of its foot.
    Capsule,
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
            Self::Suits | Self::Bunk | Self::Capsule => 2.2,
            Self::Cab => 4.0,
            Self::Tree | Self::Spoke | Self::House | Self::Water => 6.0,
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

/// A way straight up and down through several decks: a round shaft with a ladder or a platform in it,
/// or the cab of a ship's lift.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shaft {
    /// Its middle, at any height.
    pub at: Vec3,
    /// Radius, m; of a cab half the width inside.
    pub radius: f64,
    /// Heights of the floors where it stops, from the lowest up.
    pub stops: &'static [f64],
    /// Height at which its shaft ends, m: at the port of a ship.
    pub end: f64,
}

/// The player's place at the helm. The seat lies on its back like that of a rocket: it looks to the
/// nose, and the main engine presses whoever sits there into its backrest.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Helm {
    /// Foot of the seat, at the wall it is mounted on. The head points along −x from there.
    pub at: Vec3,
    /// On the floor, where one stands after getting up.
    pub beside: Vec3,
}

/// Where boarders burn their way in (E-064): a free piece of wall.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Breach {
    /// On the floor, at the wall.
    pub at: Vec3,
    /// 1: on the right side of the ship, -1: on the left.
    pub side: f64,
    /// The same place on the outside of the hull, m, in the axes of the hull.
    pub skin: Vec3,
}

/// Where a shot came through the wall of a room (AP-91), in the axes of the plan.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Gash {
    /// On the wall, the floor or the ceiling.
    pub at: Vec3,
    /// Square to it, out of the room, length 1.
    pub out: Vec3,
    /// From there to the outside of the hull, m.
    pub deep: f64,
}

/// Everything one has to know about the inside of a ship or station.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Plan {
    /// The floor.
    pub areas: &'static [Area],
    /// What stands on it.
    pub things: &'static [Thing],
    /// Its ladder hangs to starboard, at +z; on ships only.
    pub ladder: Option<Shaft>,
    /// In a ship a cab whose doors open to −x, see [`Plan::cab`]; elsewhere an open platform.
    pub lift: Option<Shaft>,
    /// On ships only.
    pub helm: Option<Helm>,
    /// Left and right; on ships only.
    pub breaches: &'static [Breach],
    /// The plan is the same this many times around the y axis; it shows the part around x.
    pub ways: u8,
    /// More of what stands there, in the country of Tidewater's cylinder. Its z goes once around.
    pub country: Option<&'static Country>,
    /// Distance of the port from the origin, m: along x in a station, at the top in a ship.
    pub port: f64,
    /// Decks one above the other with the main engine below them: a ship. Its plan is in the axes of
    /// its decks, see [`DECKS`].
    pub tower: bool,
}

/// From the axes of a ship's decks to those of its hull. Down is where the main engine is: the y of
/// the decks is the x of the hull, their −x its y, and z stays.
pub const DECKS: Attitude = Attitude {
    w: std::f64::consts::FRAC_1_SQRT_2,
    v: Vec3::new(0.0, 0.0, -std::f64::consts::FRAC_1_SQRT_2),
};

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

/// A hatch in a wall, one crawls through.
const fn hatch(x: (f64, f64), y: f64) -> Area {
    along(Kind::Gap, x, y, 0.0, 0.58, 1.2)
}

/// A room around the lift, from wall to wall along x.
const fn deck(kind: Kind, y: f64, x: (f64, f64), half: f64, high: f64) -> Area {
    along(kind, x, y, 0.0, half, high)
}

/// Five small decks one above the other, the cockpit beside the highest of them.
const KESTREL: Plan = Plan {
    areas: &[
        deck(Kind::Airlock, 22.9, (-1.7, 1.7), 1.5, 2.1),
        hatch((-2.4, -1.7), 22.9),
        along(Kind::Bridge, (-4.5, -2.4), 22.9, 0.0, 0.8, 2.9),
        deck(Kind::Mess, 20.3, (-2.5, 2.5), 2.2, 2.35),
        deck(Kind::Quarters, 17.7, (-2.9, 2.9), 2.4, 2.35),
        deck(Kind::Hold, 15.1, (-3.1, 3.1), 2.6, 2.35),
    ],
    things: &[
        thing(What::Suits, 0.9, 22.9, 1.3, (0.6, 0.2)),
        thing(What::Table, 1.6, 20.3, 1.15, (0.45, 0.0)),
        thing(What::Counter, -1.3, 20.3, -1.9, (1.0, 0.3)),
        thing(What::Bunk, 1.7, 17.7, 1.95, (1.0, 0.45)),
        thing(What::Bunk, 1.7, 17.7, -1.95, (1.0, 0.45)),
        thing(What::Bunk, -1.7, 17.7, 1.95, (1.0, 0.45)),
        thing(What::Crate, 2.1, 15.1, 0.9, (0.6, 0.6)),
        thing(What::Crate, -2.2, 15.1, -0.9, (0.6, 0.6)),
    ],
    // Too small for a lift
    lift: None,
    ladder: Some(Shaft {
        at: v(0.0, 0.0, 0.0),
        radius: 0.6,
        stops: &[15.1, 17.7, 20.3, 22.9],
        end: 28.2,
    }),
    helm: Some(Helm {
        at: v(-2.3, 24.6, 0.0),
        beside: v(-3.9, 22.9, 0.0),
    }),
    breaches: &[
        breach(0.0, 15.1, -2.6, v(16.1, 0.0, -4.15)),
        breach(0.0, 15.1, 2.6, v(16.1, 0.0, 4.15)),
    ],
    ways: 1,
    country: None,
    port: 28.2,
    tower: true,
};

/// The lock far out in the neck, five decks below it, the bridge in the sail beside the shaft.
const HERON: Plan = Plan {
    areas: &[
        deck(Kind::Airlock, 60.4, (-2.8, 2.4), 2.2, 2.3),
        deck(Kind::Quarters, 44.0, (-4.0, 4.0), 3.2, 2.35),
        deck(Kind::Mess, 33.0, (-5.0, 5.0), 4.0, 2.6),
        deck(Kind::Lobby, 21.1, (-2.6, 2.6), 2.4, 2.5),
        gap((-2.8, -2.6), 21.1, 0.8, 2.1),
        along(Kind::Corridor, (-8.6, -2.8), 21.1, 0.0, 0.9, 2.2),
        door((-8.88, -8.6), 21.1, 0.0),
        along(Kind::Bridge, (-11.4, -8.88), 21.1, 0.0, 3.4, 6.4),
        deck(Kind::Hold, 8.2, (-5.0, 5.0), 4.6, 3.4),
    ],
    things: &[
        thing(What::Suits, 1.3, 60.4, 2.0, (0.9, 0.2)),
        thing(What::Bunk, 2.9, 44.0, 2.75, (1.0, 0.45)),
        thing(What::Bunk, 2.9, 44.0, -2.75, (1.0, 0.45)),
        thing(What::Bunk, -2.9, 44.0, 2.75, (1.0, 0.45)),
        thing(What::Table, 2.8, 33.0, 1.9, (0.55, 0.0)),
        thing(What::Table, 3.5, 33.0, -2.4, (0.55, 0.0)),
        thing(What::Counter, -4.6, 33.0, 0.0, (0.35, 2.2)),
        thing(What::Console, 2.2, 21.1, 0.7, (0.4, 1.0)),
        thing(What::Crate, 3.4, 8.2, 3.3, (1.2, 1.0)),
        thing(What::Crate, 3.4, 8.2, -3.3, (1.2, 1.0)),
        thing(What::Crate, 0.4, 8.2, 3.4, (1.2, 0.9)),
        thing(What::Crate, -1.2, 8.2, -3.6, (1.1, 0.9)),
        thing(What::Console, 4.5, 8.2, 0.0, (0.4, 1.4)),
        // Stowage of the bridge
        thing(What::Fixed, -9.1, 21.1, 2.4, (0.25, 0.75)),
        thing(What::Fixed, -9.1, 21.1, -2.4, (0.25, 0.75)),
    ],
    lift: Some(Shaft {
        at: v(1.55, 0.0, -1.36),
        radius: 0.7,
        stops: &[8.2, 21.1, 33.0, 44.0, 60.4],
        end: 62.9,
    }),
    ladder: Some(Shaft {
        at: v(0.0, 0.0, 0.0),
        radius: 0.85,
        stops: &[8.2, 21.1, 33.0, 44.0, 60.4],
        end: 70.0,
    }),
    helm: Some(Helm {
        at: v(-9.0, 23.4, 0.0),
        beside: v(-10.2, 21.1, 0.0),
    }),
    breaches: &[
        breach(-3.4, 8.2, -4.6, v(9.2, 3.4, -16.9)),
        breach(-3.4, 8.2, 4.6, v(9.2, 3.4, 16.9)),
    ],
    ways: 1,
    country: None,
    port: 70.0,
    tower: true,
};

/// Six decks from the lock in the bow down into the broad hull, and a long way across to the bridge
/// on its tower.
const ALBATROSS: Plan = Plan {
    areas: &[
        deck(Kind::Airlock, 96.0, (-3.2, 3.2), 3.0, 3.0),
        deck(Kind::Quarters, 84.5, (-5.0, 5.0), 4.4, 2.5),
        deck(Kind::Hold, 72.6, (-5.4, 5.4), 4.5, 3.2),
        deck(Kind::Mess, 60.0, (-7.0, 7.0), 5.5, 3.2),
        deck(Kind::Clinic, 53.3, (-5.0, 5.0), 4.2, 2.6),
        deck(Kind::Lobby, 46.6, (-3.2, 3.2), 2.8, 3.0),
        gap((-3.4, -3.2), 46.6, 1.0, 2.3),
        along(Kind::Corridor, (-26.4, -3.4), 46.6, 0.0, 1.1, 2.4),
        door((-26.7, -26.4), 46.6, 0.0),
        along(Kind::Bridge, (-31.0, -26.7), 46.6, 0.0, 7.2, 9.6),
    ],
    things: &[
        thing(What::Suits, 1.4, 96.0, 2.7, (1.4, 0.25)),
        thing(What::Suits, -1.6, 96.0, -2.7, (1.4, 0.25)),
        thing(What::Bunk, 3.6, 84.5, 3.9, (1.0, 0.45)),
        thing(What::Bunk, 3.6, 84.5, -3.9, (1.0, 0.45)),
        thing(What::Bunk, -3.6, 84.5, 3.9, (1.0, 0.45)),
        thing(What::Bunk, -3.6, 84.5, -3.9, (1.0, 0.45)),
        thing(What::Table, 3.4, 84.5, 0.0, (0.6, 0.0)),
        thing(What::Crate, 3.6, 72.6, 3.55, (1.1, 0.9)),
        thing(What::Crate, 3.6, 72.6, -3.55, (1.1, 0.9)),
        thing(What::Crate, -3.4, 72.6, 1.4, (0.9, 1.1)),
        thing(What::Console, 5.0, 72.6, 0.0, (0.35, 1.3)),
        thing(What::Table, 3.8, 60.0, 3.0, (0.6, 0.0)),
        thing(What::Table, 3.8, 60.0, -3.0, (0.6, 0.0)),
        thing(What::Table, -3.4, 60.0, 3.0, (0.6, 0.0)),
        thing(What::Planter, -3.6, 60.0, -3.4, (1.3, 0.45)),
        thing(What::Counter, 6.4, 60.0, 0.0, (0.4, 1.6)),
        thing(What::Bunk, 3.8, 53.3, 3.0, (1.0, 0.45)),
        thing(What::Bunk, 3.8, 53.3, -3.5, (1.0, 0.45)),
        thing(What::Console, -4.5, 53.3, 0.0, (0.4, 1.2)),
        thing(What::Console, 2.7, 46.6, 1.0, (0.35, 1.2)),
        // Benches of the bridge
        thing(What::Fixed, -27.1, 46.6, 4.0, (0.4, 1.6)),
        thing(What::Fixed, -27.1, 46.6, -4.0, (0.4, 1.6)),
    ],
    lift: Some(Shaft {
        at: v(2.1, 0.0, -1.7),
        radius: 0.8,
        stops: &[46.6, 53.3, 60.0, 72.6, 84.5, 96.0],
        end: 99.2,
    }),
    ladder: Some(Shaft {
        at: v(0.0, 0.0, 0.0),
        radius: 1.0,
        stops: &[46.6, 53.3, 60.0, 72.6, 84.5, 96.0],
        end: 108.2,
    }),
    helm: Some(Helm {
        at: v(-26.7, 50.0, 0.0),
        beside: v(-28.3, 46.6, 0.0),
    }),
    breaches: &[
        breach(0.0, 72.6, -4.5, v(73.6, 0.0, -8.7)),
        breach(0.0, 72.6, 4.5, v(73.6, 0.0, 8.7)),
    ],
    ways: 1,
    country: None,
    port: 108.2,
    tower: true,
};

/// Eight arms that meet in one hall.
const CARILLON: Plan = Plan {
    areas: &[
        along(Kind::Lock, (167.0, 172.0), -1.0, 0.0, 0.9, 2.2),
        door((166.8, 167.0), -1.0, 0.0),
        along(Kind::Airlock, (156.0, 166.8), -1.0, 0.0, 4.4, 3.4),
        door((155.8, 156.0), -1.0, 0.0),
        along(Kind::Gallery, (84.0, 155.8), -1.0, 0.0, 2.6, 3.6),
        gap((83.6, 84.0), -1.0, 2.0, 3.2),
        along(Kind::Corridor, (34.0, 83.6), -1.0, 0.0, 3.0, 3.8),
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
        crate::rail::IN_ARMS[0],
        crate::rail::IN_ARMS[1],
    ],
    lift: None,
    ladder: None,
    helm: None,
    breaches: &[],
    ways: 8,
    country: None,
    port: 172.0,
    tower: false,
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
    ladder: None,
    helm: None,
    breaches: &[],
    ways: 1,
    country: None,
    port: 114.6,
    tower: false,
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
    ladder: None,
    helm: None,
    breaches: &[],
    ways: 1,
    country: None,
    port: 36.6,
    tower: false,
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
        Station::Tidewater => &crate::gateway::DOCKS,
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
            // Its port is at the far end.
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
    /// How far away it is at least from `p` along the floor, m: quicker than to look exactly, in a plan
    /// with hundreds of them.
    fn off(&self, p: Vec3) -> f64 {
        let room = self.half + 1.0;
        let x = (self.from.x.min(self.to.x) - p.x).max(p.x - self.from.x.max(self.to.x));
        let z = (self.from.z.min(self.to.z) - p.z).max(p.z - self.from.z.max(self.to.z));
        x.max(z) - room
    }

    /// The middle of its floor.
    #[must_use]
    pub fn mid(&self) -> Vec3 {
        (self.from + self.to) / 2.0
    }

    /// Whether it surely does not touch another one: their boxes do not.
    fn apart(&self, other: &Self) -> bool {
        let gap = |a: (f64, f64), b: (f64, f64)| {
            (a.0.min(a.1) - b.0.max(b.1)).max(b.0.min(b.1) - a.0.max(a.1))
        };
        let x = gap((self.from.x, self.to.x), (other.from.x, other.to.x));
        let z = gap((self.from.z, self.to.z), (other.from.z, other.to.z));
        x.max(z) > self.half + other.half + 2.0 * REACH
    }

    /// The nearest place in its air where the middle of somebody can float.
    fn float(&self, p: Vec3, open: bool) -> Vec3 {
        let line = self.to - self.from;
        let long = flat(line);
        let d = p - self.from;
        let most = (self.half - GIRTH).max(0.05);
        let (at, up) = if long == 0.0 {
            let far = flat(d);
            let k = if far > most { most / far } else { 1.0 };
            (v(d.x * k, 0.0, d.z * k), 0.0)
        } else {
            let way = v(line.x / long, 0.0, line.z / long);
            let side = v(-way.z, 0.0, way.x);
            let (first, last) = match self.kind {
                Kind::Door | Kind::Gap => (-REACH, long + REACH),
                Kind::Lock if open => (GIRTH, long + 1.0),
                _ => (GIRTH, long - GIRTH),
            };
            let t = (d.x * way.x + d.z * way.z).clamp(first, last.max(first));
            let s = (d.x * side.x + d.z * side.z).clamp(-most, most);
            (way * t + side * s, line.y * (t / long).clamp(0.0, 1.0))
        };
        let y = (d.y - up).clamp(GIRTH, (self.high - GIRTH).max(GIRTH));
        self.from + at + v(0.0, up + y, 0.0)
    }

    /// Whether `p` is in the air of the area, from wall to wall.
    fn holds(&self, p: Vec3) -> bool {
        if self.off(p) > 0.0 {
            return false;
        }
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

impl Area {
    /// The wall, floor or ceiling that is nearest to `p` in its air among those through which one
    /// gets in along `way`: the place on it, and the way out.
    fn pierced(&self, p: Vec3, way: Vec3) -> Option<(Vec3, Vec3)> {
        let line = self.to - self.from;
        let long = flat(line);
        let d = p - self.from;
        let up = v(0.0, 1.0, 0.0);
        let mut floor = d.y;
        let mut faces = Vec::with_capacity(6);
        if long == 0.0 {
            let r = flat(d);
            if r > 1e-6 {
                faces.push((self.half - r, v(d.x / r, 0.0, d.z / r)));
            }
        } else {
            let ahead = v(line.x / long, 0.0, line.z / long);
            let side = v(-ahead.z, 0.0, ahead.x);
            let (t, s) = (d.dot(ahead), d.dot(side));
            floor -= line.y * (t / long).clamp(0.0, 1.0);
            faces.extend([
                (long - t, ahead),
                (t, ahead * -1.0),
                (self.half - s, side),
                (self.half + s, side * -1.0),
            ]);
        }
        faces.extend([(floor, up * -1.0), (self.high - floor, up)]);
        let open = faces.into_iter().filter(|f| f.1.dot(way) < -0.05);
        // Back along the way to the plane of each: the first one met on the way in was the last.
        let back = |f: &(f64, Vec3)| f.0 / -f.1.dot(way);
        let first = open.min_by(|a, b| back(a).total_cmp(&back(b)))?;
        Some((p - way * back(&first), first.1))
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

    /// Where the middle of somebody floats at `p` who must not be inside of it.
    fn fend_off(&self, p: Vec3) -> Vec3 {
        let d = p - self.at;
        let top = self.what.tall() + GIRTH;
        if d.y < -GIRTH || d.y >= top || !self.under(p, GIRTH) {
            return p;
        }
        let (hx, hz) = self.half;
        // Out by the nearest side, or over it.
        let up = top - d.y;
        if hz == 0.0 {
            let far = flat(d).max(1e-6);
            let out = hx + GIRTH - far;
            return if up < out {
                p + v(0.0, up, 0.0)
            } else {
                p + v(d.x, 0.0, d.z) * (out / far)
            };
        }
        let (gx, gz) = (hx + GIRTH - d.x.abs(), hz + GIRTH - d.z.abs());
        if up < gx.min(gz) {
            p + v(0.0, up, 0.0)
        } else if gx < gz {
            p + v(gx.copysign(d.x), 0.0, 0.0)
        } else {
            p + v(0.0, 0.0, gz.copysign(d.z))
        }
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

impl Shaft {
    /// Whether `p` is in it, `room` wider all around.
    pub(crate) fn holds(&self, p: Vec3, room: f64) -> bool {
        let inside = p.y > self.stops[0] - 0.1 && p.y < self.end + 0.1;
        flat(p - self.at) < self.radius + room && inside
    }
}

impl Plan {
    /// The walls around the cab of a ship's lift on the deck at about height `y`: behind it, on both
    /// sides, and beside its doors.
    #[must_use]
    pub fn cab(&self, y: f64) -> Option<[Thing; 5]> {
        let l = self.lift.filter(|_| self.tower)?;
        let floor = l.stops.iter().copied().rfind(|s| *s < y + 0.6)?;
        let r = l.radius;
        // Where nobody fits between it and the wall of the room the two are one.
        let middle = v(l.at.x, floor, l.at.z);
        let room = self
            .areas
            .iter()
            .find(|a| a.holds(middle + v(0.0, 1.0, 0.0)))?;
        let fill = |gap: f64| if gap < 2.0 * BODY + 0.1 { gap } else { 0.0 };
        let back = fill(room.to.x - middle.x - r - CAB_WALL);
        let left = fill(room.half + middle.z - r - CAB_WALL);
        let wall = |x: (f64, f64), z: (f64, f64)| {
            let mid = |a: (f64, f64)| (a.0 + a.1) / 2.0;
            let half = ((x.1 - x.0) / 2.0, (z.1 - z.0) / 2.0);
            thing(What::Cab, l.at.x + mid(x), floor, l.at.z + mid(z), half)
        };
        let (front, end) = ((-r - CAB_WALL, -r), r + CAB_WALL);
        Some([
            wall((r, end + back), (-end - left, end)),
            wall((-r, r), (r, end)),
            wall((-r, r), (-end - left, -r)),
            wall(front, (CAB_DOOR, end)),
            wall(front, (-end - left, -CAB_DOOR)),
        ])
    }

    /// Everything that stands within `room` around `p`.
    fn around(&self, p: Vec3, room: f64) -> impl Iterator<Item = Thing> {
        self.between(p, p, room)
    }

    /// Everything that stands within `room` around the straight way from `a` to `b`; in the country more.
    fn between(&self, a: Vec3, b: Vec3, room: f64) -> impl Iterator<Item = Thing> {
        // Rooms below the ground have nothing to do with it.
        let country = self
            .country
            .filter(|_| a.y.min(b.y) > -1.0 && a.y.max(b.y) < 60.0);
        let low = (a.x.min(b.x) - room, a.z.min(b.z) - room);
        let high = (a.x.max(b.x) + room, a.z.max(b.z) + room);
        let far = country.into_iter().flat_map(move |c| c.near(low, high));
        let cab = self.cab(a.y).into_iter().flatten().filter(move |t| {
            let (x, z) = t.half;
            t.at.x + x > low.0 && t.at.x - x < high.0 && t.at.z + z > low.1 && t.at.z - z < high.1
        });
        self.things.iter().copied().chain(cab).chain(far)
    }

    /// The same place with the smallest z: once around the country one is back where one was.
    #[must_use]
    pub fn once(&self, p: Vec3) -> Vec3 {
        if self.country.is_some() {
            v(p.x, p.y, once(p.z))
        } else {
            p
        }
    }

    /// The shortest way from `a` to `b`, which may lead across the line where z begins anew.
    #[must_use]
    pub fn gap(&self, a: Vec3, b: Vec3) -> Vec3 {
        self.once(b - a)
    }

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

    /// Which gate is nearest to `p` as seen from its way `n`: the way itself, or, where one way has many,
    /// the number of the [`Kind::Lock`] in the plan.
    fn gate(&self, n: u8, q: Vec3) -> u8 {
        if self.ways > 1 {
            return n;
        }
        let locks = self.areas.iter().filter(|a| a.kind == Kind::Lock);
        let near = locks
            .enumerate()
            .min_by(|a, b| a.1.off(q).total_cmp(&b.1.off(q)));
        // At most the berths of a station and the ring
        #[allow(clippy::cast_possible_truncation)]
        near.map_or(0, |(k, _)| k as u8)
    }

    /// Whether somebody whose feet are at `p` has gone out through a gate, and through which one.
    #[must_use]
    pub fn left_by(&self, p: Vec3) -> Option<u8> {
        let (n, q) = self.fold(p);
        let gate = self.gate(n, q);
        let (from, to) = self.lock(if self.ways > 1 { 0 } else { gate })?;
        let way = (to - from) / flat(to - from);
        ((q - to).dot(way) > 0.0 && flat(q - to) < 2.0).then_some(gate)
    }

    /// The way through a gate as it lies in the plan: from inside to the port, on the floor.
    fn lock(&self, k: u8) -> Option<(Vec3, Vec3)> {
        let mut locks = self.areas.iter().filter(|a| a.kind == Kind::Lock);
        locks.nth(k.into()).map(|a| (a.from, a.to))
    }

    /// Where somebody stands who has just come in through gate `k`, and the way ahead, length 1.
    #[must_use]
    pub fn entrance(&self, k: u8) -> (Vec3, Vec3) {
        let (n, k) = if self.ways > 1 { (k, 0) } else { (0, k) };
        let (from, to) = self.lock(k).unwrap_or_default();
        let way = (from - to) / flat(from - to).max(1e-9);
        let angle = self.angle(n);
        (turned(to + way, angle), turned(way, angle))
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
        let open = open(self.gate(n, q));
        // Twice: out of a thing, back from the wall behind it.
        for _ in 0..2 {
            q = self.floor(q, open);
            for t in self.around(q, 1.0) {
                if t.what.tall() > up + EASY {
                    q = t.push(q);
                }
            }
        }
        turned(self.floor(q, open), self.angle(n))
    }

    /// How high above the floor the soles of somebody at `p` can come down who is `up` above it:
    /// on the floor, or on a thing.
    #[must_use]
    pub fn top(&self, p: Vec3, up: f64) -> f64 {
        let (_, q) = self.fold(p);
        let under =
            |t: &Thing| (q.y - t.at.y).abs() < 0.6 && t.what.tall() <= up + EASY && t.under(q, 0.0);
        let all = self.around(q, 1.0).filter(under);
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

    /// Whether somebody at `p` stands in no thing, not even a little: behind one that is almost at the wall
    /// [`Plan::stand`] gives a place, but nobody gets there.
    fn fits(&self, p: Vec3) -> bool {
        let (_, q) = self.fold(p);
        self.around(q, 1.0).all(|t| flat(t.push(q) - q) < 0.01)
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
        if self.ways == 1 && one.apart(two) {
            return None;
        }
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
            // Up to the next deck or two one climbs, farther people wait for the lift.
            for (l, wait, slow) in [(self.lift, 6.0, 0.6), (self.ladder, 2.0, 1.4)] {
                let Some(l) = l else {
                    continue;
                };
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
                        next.push((
                            (0, k),
                            up,
                            to_lift + wait + (y - floor).abs() * slow,
                            Some(leg),
                        ));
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
            let near = |t: &Thing| (t.at.y - a.y).abs() < 0.6;
            let mut things = self.between(a, b, 1.0).filter(near);
            !things.any(|t| t.crosses(a, b, BODY * 0.8))
        })
    }

    /// Where to walk to from `a` to get to `b` in the same room: straight, or around what stands
    /// in between (A* on a grid, for some metres; around houses in larger steps).
    fn aside(&self, a: Vec3, b: Vec3) -> Vec3 {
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
        let outside = self.country.is_some() && a.y.abs() < 1.0;
        let grid = if outside && flat(b - a) > 12.0 {
            0.8
        } else {
            0.2
        };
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
            if flat(b - at) < grid {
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
                    a.x + f64::from(k.0) * grid,
                    at.y,
                    a.z + f64::from(k.1) * grid,
                );
                let gone = gone + grid * f64::from(x * x + z * z).sqrt();
                if let Some(old) = cells.iter_mut().find(|c| c.key == k) {
                    if !old.done && gone < old.gone {
                        (old.gone, old.from) = (gone, i);
                    }
                    continue;
                }
                let real = self.stand(to, |_| false);
                if flat(real - to) < 0.03 && self.fits(real) {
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
        self.spots_of(self.things.iter().copied())
    }

    /// The same within `far` around `p`, also in the country.
    #[must_use]
    pub fn spots_around(&self, p: Vec3, far: f64) -> Vec<Spot> {
        let near = |r: Vec3| self.gap(p, r).norm() < far;
        // One way around the axis stands for all of them.
        let things = self.around(p, far);
        let things = things.filter(|t| self.ways > 1 || near(t.at));
        let mut all = self.spots_of(things);
        all.retain(|s| near(s.at));
        all
    }

    fn spots_of(&self, things: impl Iterator<Item = Thing>) -> Vec<Spot> {
        let mut all = Vec::new();
        // Nobody stands around before the doors of a cabin.
        let none = |t: &Thing| {
            matches!(
                t.what,
                What::House | What::Water | What::Cab | What::Capsule
            )
        };
        for t in things.filter(|t| !none(t)) {
            for n in 0..self.ways {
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
            if best.is_some_and(|(d, _)| a.off(p) > d) {
                continue;
            }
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

    /// Where the middle of somebody ends up who floats and wants to be at `p`: the nearest place in the
    /// air of a room, off the walls and off whatever stands there. `open`: one can go through the port of
    /// way n; `hatches`: those of the shaft between the decks are open.
    #[must_use]
    pub fn float(&self, p: Vec3, open: impl Fn(u8) -> bool, hatches: bool) -> Vec3 {
        let (n, mut q) = self.fold(p);
        let open = open(self.gate(n, q));
        for _ in 0..2 {
            q = self.air(q, open, hatches);
            for t in self.around(q, 1.0) {
                q = t.fend_off(q);
            }
        }
        turned(self.air(q, open, hatches), self.angle(n))
    }

    /// The nearest place in the air of any room.
    fn air(&self, p: Vec3, open: bool, hatches: bool) -> Vec3 {
        let mut best = (f64::INFINITY, p);
        for a in self.areas {
            if a.off(p) < best.0 {
                let q = a.float(p, open);
                let off = (q - p).norm();
                if off < best.0 - 1e-9 {
                    best = (off, q);
                }
            }
        }
        let mut rate = |q: Vec3| {
            let off = (q - p).norm();
            if off < best.0 - 1e-9 {
                best = (off, q);
            }
        };
        if let Some(l) = self.ladder.or(self.lift.filter(|_| !self.tower)) {
            let most = (l.radius - GIRTH).max(0.1);
            let out = v(p.x - l.at.x, 0.0, p.z - l.at.z);
            let far = flat(out);
            let out = if far > most { out * (most / far) } else { out };
            let (low, high) = if hatches {
                (l.stops[0], f64::INFINITY)
            } else {
                // The hatch below and the one above are closed.
                let below = l.stops.iter().copied().rfind(|y| *y < p.y);
                let low = below.unwrap_or(l.stops[0]);
                let above = l.stops.iter().copied().find(|y| *y > low + 0.1);
                (low, above.unwrap_or(f64::INFINITY))
            };
            let end = if open && self.tower {
                l.end + 1.0
            } else {
                l.end - GIRTH
            };
            let y = p.y.clamp(low + GIRTH, (high - GIRTH).min(end));
            rate(v(l.at.x, y, l.at.z) + out);
        }
        best.1
    }

    /// Where something that met the hull of a ship at `at` on the way `way` (both in the axes of the
    /// hull, `way` of length 1) came into a room, at most `far` m further on.
    ///
    /// **Simplifications**: whatever lies between the hull and the room is in nobody's way, and
    /// what has come in goes no further.
    #[must_use]
    pub fn pierced(&self, at: Vec3, way: Vec3, far: f64) -> Option<Gash> {
        const STEP: f64 = 0.05;
        let back = DECKS.inverse();
        let (at, way) = (back.apply(at), back.apply(way));
        let steps = (far / STEP) as u32;
        (1..=steps).find_map(|k| {
            let deep = f64::from(k) * STEP;
            let p = at + way * deep;
            let room = self.areas.iter().find(|a| a.holds(p))?;
            let (at, out) = room.pierced(p, way)?;
            Some(Gash { at, out, deep })
        })
    }

    /// Whether the arms of somebody who floats at `p` reach anything to hold on to.
    #[must_use]
    pub fn in_reach(&self, p: Vec3) -> bool {
        let ways = [
            v(1.0, 0.0, 0.0),
            v(-1.0, 0.0, 0.0),
            v(0.0, 1.0, 0.0),
            v(0.0, -1.0, 0.0),
            v(0.0, 0.0, 1.0),
            v(0.0, 0.0, -1.0),
        ];
        ways.into_iter().any(|way| {
            let there = p + way * ARM;
            (self.float(there, |_| false, true) - there).norm() > 0.02
        })
    }

    /// The floor under somebody who floats at `p`: how far below their middle, if there is one.
    #[must_use]
    pub fn floor_below(&self, p: Vec3) -> Option<f64> {
        let (_, q) = self.fold(p);
        let floors = self.areas.iter().filter(|a| a.holds(q));
        let floors = floors.map(|a| q.y - a.nearest(q, false).y);
        floors.filter(|d| *d > 0.0).reduce(f64::min)
    }

    /// What the rooms are for that one comes to on the deck at height `y`, every kind once: not the ways there.
    #[must_use]
    pub fn rooms_on(&self, y: f64) -> Vec<Kind> {
        let way = [
            Kind::Lock,
            Kind::Door,
            Kind::Gap,
            Kind::Corridor,
            Kind::Lobby,
        ];
        let mut all = Vec::new();
        for a in self.areas {
            if (a.from.y - y).abs() < 1.0 && !way.contains(&a.kind) && !all.contains(&a.kind) {
                all.push(a.kind);
            }
        }
        all
    }

    /// Whether somebody at `p` is on the bridge.
    #[must_use]
    pub fn on_bridge(&self, p: Vec3) -> bool {
        let mut bridge = self.areas.iter().filter(|a| a.kind == Kind::Bridge);
        bridge.any(|a| {
            let q = a.nearest(p, false);
            flat(q - p) < 0.6 && (-1.5..a.high).contains(&(p.y - q.y))
        })
    }

    /// Whether somebody at `p` is in the shaft with the ladder, `room` wider all around.
    #[must_use]
    pub fn in_shaft(&self, p: Vec3, room: f64) -> bool {
        self.ladder.is_some_and(|l| l.holds(p, room))
    }

    /// Where the feet of somebody are who climbs, at any height.
    #[must_use]
    pub fn rungs(&self) -> Option<Vec3> {
        let l = self.ladder?;
        Some(l.at + v(0.0, 0.0, l.radius - CLIMBS_OFF))
    }

    /// Height of the next stop above or below somebody at the ladder or in the lift, if there is one.
    #[must_use]
    pub fn stop(&self, p: Vec3, up: bool) -> Option<f64> {
        let ladder = self.ladder.filter(|l| l.holds(p, GRAB));
        let shaft = ladder.or(self.lift.filter(|l| l.holds(p, 0.0)))?;
        let stops = shaft.stops;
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

/// How a docked ship lies against its station.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Joint {
    /// From the axes of its decks to those of the hall.
    pub turn: Attitude,
    /// The port in the hall axes.
    pub at: Vec3,
    /// Height of the ship's port above its middle.
    nose: f64,
}

impl Joint {
    /// Of a class at a berth.
    #[must_use]
    pub fn new(class: Class, place: Station, berth: u8) -> Self {
        let port = Port {
            station: place,
            berth,
        };
        let (at, turn) = place.hall();
        let back = turn.inverse();
        Self {
            turn: back.times(Attitude::facing(-port.axis())).times(DECKS),
            at: back.apply(port.place() - at),
            nose: ship(class).port,
        }
    }

    /// From the ship into the hall.
    #[must_use]
    pub fn out(&self, p: Vec3) -> Vec3 {
        self.turn.apply(p - v(0.0, self.nose, 0.0)) + self.at
    }

    /// From the hall into the ship.
    #[must_use]
    pub fn back(&self, p: Vec3) -> Vec3 {
        self.turn.inverse().apply(p - self.at) + v(0.0, self.nose, 0.0)
    }
}
