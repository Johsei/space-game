//! What a ship fights with and where it sits on the hull: missile tubes, the turrets of the point
//! defence, and everything inside that can be hit (E-060).
//!
//! This is data and the arithmetic of hitting; who fires at what and what comes of it is in
//! [`crate::combat`], what a hit does to a ship in [`crate::condition`]. A new weapon is a new
//! row here: a [`Make`] for what steers itself, a [`Shot`] for what flies straight on.
//!
//! **Places** are in body axes (x nose, y up, z right), in metres from the middle, and follow the
//! models in `app/src/probe3d`.
//!
//! **Hits in numbers.** A turret fires twenty-five rounds a second. They are not followed one by one but
//! as a bundle that flies on its own real way and grows: round its middle the rounds lie in a bell
//! curve whose width is the turret's spread times the way flown. Only when a bundle passes
//! something it is worked out how many of its rounds hit, and where. So the chance falls with the
//! square of the distance, and whoever changes course while the rounds are under way is missed,
//! without a rule for either.

use crate::class::{Ball, Class};
use crate::constants::PI;
use crate::units::Seconds;
use crate::vec3::Vec3;

/// Most turrets of the point defence on any ship.
pub const MOUNTS: usize = 8;

/// Muzzle velocity of the point defence, m/s.
pub const GUN_SPEED: f64 = 1_400.0;
/// Rounds a second out of one turret.
pub const GUN_RATE: f64 = 25.0;
/// Width of the bell curve (one standard deviation) in which its rounds fly, rad.
pub const GUN_SPREAD: f64 = 0.002_5;
/// How exactly a turret is laid, one standard deviation, rad.
pub const GUN_LAY: f64 = 0.002;
/// How fast it swings round, rad/s.
pub const GUN_SLEW: f64 = 2.5;
/// Steps between two bundles of a turret.
pub const GUN_BEAT: u32 = 12;
/// A turret sees a little more than half of the sky: this far off its axis, rad.
pub const GUN_FIELD: f64 = 100.0 * PI / 180.0;
/// Half the angle astern where no turret can fire while the engine burns: its plume is in the way.
pub const BLIND_ANGLE: f64 = 35.0 * PI / 180.0;

/// Speed at which a missile leaves its tube, m/s: pushed out by gas, the engine lights outside.
pub const EJECTION: f64 = 24.0;

/// What a make of guided missile can do. It has one engine and steers by pointing it: in a vacuum
/// there is nothing else to turn against.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Make {
    /// Thrust of the engine, m/s².
    pub burn: f64,
    /// Change of velocity it has fuel for, m/s.
    pub fuel: f64,
    /// Share of that it keeps for the end, where it has to follow a ship that dodges.
    pub reserve: f64,
    /// How fast it turns its nose, rad/s.
    pub turn: f64,
    /// Seconds from the tube to the engine.
    pub light: f64,
    /// It gives up after this time, s.
    pub life: f64,
    /// Goes off this far from the hull, m.
    pub fuse: f64,
    /// Radius of the disc one has to hit, m.
    pub radius: f64,
    /// Chance that a round of the point defence that hits stops it.
    pub frail: f64,
    /// Sideways thrust with which it winds its way in at the end, m/s², against the point defence.
    pub weave: f64,
}

/// Against ships.
pub const SEEKER: Make = Make {
    burn: 120.0,
    fuel: 1_900.0,
    reserve: 0.35,
    turn: 3.5,
    light: 0.6,
    life: 45.0,
    fuse: 4.0,
    radius: 0.35,
    frail: 0.3,
    weave: 30.0,
};
/// Against drones: small and quick.
pub const HUNTER: Make = Make {
    burn: 140.0,
    fuel: 1_100.0,
    reserve: 0.3,
    turn: 6.0,
    light: 0.4,
    life: 25.0,
    fuse: 9.0,
    radius: 0.25,
    frail: 0.9,
    weave: 0.0,
};

/// Boarders (E-064): a small armoured ship for four. Its engine pushes harder than any warship
/// does for long, or it would never catch one; those inside lie in gel.
pub const POD: Make = Make {
    burn: 85.0,
    fuel: 2_200.0,
    reserve: 0.0,
    turn: 4.0,
    light: 0.7,
    life: 60.0,
    fuse: 0.0,
    radius: 1.3,
    frail: 0.002,
    weave: 0.0,
};
/// One person alone: slower, but there is hardly anything to hit.
pub const SUIT: Make = Make {
    burn: 60.0,
    fuel: 1_500.0,
    reserve: 0.0,
    turn: 4.0,
    light: 0.5,
    life: 60.0,
    fuse: 0.0,
    radius: 0.3,
    frail: 0.012,
    weave: 0.0,
};

/// What flies straight on.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Shot {
    /// Of a point defence.
    Slug,
    /// Of a drone's gun.
    Shell,
    /// What is left of a missile that was shot down; it flies on.
    Debris,
    /// Of the warhead of a missile.
    Splinter,
}

/// What one of them does to a ship.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Blow {
    /// Share of the hull it takes.
    pub harm: f64,
    /// Chance that it gets through the armour …
    pub pierce: f64,
    /// … and how far it gets inside, m.
    pub depth: f64,
    /// The hole it leaves in a room with air, m².
    pub hole: f64,
    /// Radius of what one sees of it on the hull, m (E-078): the round itself is much smaller,
    /// but it chips off plate and paint all around.
    pub scar: f64,
}

impl Shot {
    /// What it does to a ship.
    #[must_use]
    pub const fn blow(self) -> Blow {
        match self {
            Self::Slug => Blow {
                harm: 0.000_4,
                pierce: 0.08,
                depth: 10.0,
                hole: 0.002,
                scar: 0.12,
            },
            Self::Shell => Blow {
                harm: 0.016,
                pierce: 0.4,
                depth: 10.0,
                hole: 0.003,
                scar: 0.22,
            },
            Self::Debris => Blow {
                harm: 0.003,
                pierce: 0.3,
                depth: 6.0,
                hole: 0.002,
                scar: 0.16,
            },
            Self::Splinter => Blow {
                harm: 0.0,
                pierce: 1.0,
                depth: 12.0,
                hole: 0.006,
                scar: 0.2,
            },
        }
    }
}

/// Splinters of a warhead that get through the hull.
pub const SPLINTERS: u32 = 12;
/// Pieces of a missile that was shot down, and how fast they drift apart, m/s.
pub const DEBRIS: (u32, f64) = (8, 45.0);

/// Share of a bell curve of width `sigma` round the origin that lies in a disc of `radius`,
/// `off` away from it. Exact but for the last digits: strips across the disc, added up.
#[must_use]
pub fn hit_chance(off: f64, radius: f64, sigma: f64) -> f64 {
    const STRIPS: u32 = 24;
    if sigma < 1e-6 {
        return if off < radius { 1.0 } else { 0.0 };
    }
    if off > radius + 6.0 * sigma {
        return 0.0;
    }
    // Only the part of the disc where there is anything.
    let (from, to) = (
        (-radius).max(-6.0 * sigma - off),
        radius.min(6.0 * sigma - off),
    );
    let width = (to - from) / f64::from(STRIPS);
    let root = sigma * std::f64::consts::SQRT_2;
    let sum: f64 = (0..STRIPS)
        .map(|k| {
            let x = from + (f64::from(k) + 0.5) * width;
            let u = (x + off) / sigma;
            let half = (radius * radius - x * x).max(0.0).sqrt();
            libm::exp(-u * u / 2.0) * libm::erf(half / root)
        })
        .sum();
    (sum * width / (sigma * (2.0 * PI).sqrt())).clamp(0.0, 1.0)
}

/// Something fixed to the hull that points somewhere: place, m, and direction, length 1.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Hardpoint {
    /// Place.
    pub at: Vec3,
    /// Away from the hull.
    pub out: Vec3,
}

/// What can be hit inside a ship and on it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Organ {
    /// A block of thrusters, by its number.
    Jet(u8),
    /// A main engine, by its number.
    Engine(u8),
    /// The core of the reactor. Small, and well inside.
    Reactor,
    /// Reaction mass.
    Tank,
    /// Rooms with air.
    Cabin,
    /// Somebody of the crew, by their seat.
    Seat(u8),
    /// A turret of the point defence, by its number.
    Mount(u8),
    /// A missile tube, by its number.
    Launcher(u8),
}

/// Where it is, as a sphere in body axes.
pub type Part = (Organ, Ball);

/// What sits where on a class of ship.
#[derive(Clone, Copy, Debug)]
pub struct Layout {
    /// Rounds of its turrets against [`GUN_RATE`]: a warship has the bigger magazines.
    pub rate: f64,
    /// Turrets of the point defence.
    pub mounts: &'static [Hardpoint],
    /// Missile tubes, in the order in which they fire: sides take turns.
    pub launchers: &'static [Hardpoint],
    /// Guided missiles in the magazine, besides those in the tubes (E-065).
    pub stock: u32,
    /// How long its loader takes for each of them, one after the other.
    pub loader: Seconds,
    /// Share of each main engine in the thrust.
    pub engines: &'static [f64],
    /// What can be hit.
    pub parts: &'static [Part],
    /// Crew on duty.
    pub crew: u32,
    /// Air in the room where they are, m³.
    pub air: f64,
}

const fn put(organ: Organ, x: f64, y: f64, z: f64, r: f64) -> Part {
    (organ, (Vec3::new(x, y, z), r))
}

const fn point(at: (f64, f64, f64), out: (f64, f64, f64)) -> Hardpoint {
    Hardpoint {
        at: Vec3::new(at.0, at.1, at.2),
        out: Vec3::new(out.0, out.1, out.2),
    }
}

const UP: (f64, f64, f64) = (0.0, 1.0, 0.0);
const DOWN: (f64, f64, f64) = (0.0, -1.0, 0.0);
const RIGHT: (f64, f64, f64) = (0.0, 0.0, 1.0);
const LEFT: (f64, f64, f64) = (0.0, 0.0, -1.0);

const KESTREL: Layout = Layout {
    rate: 1.2,
    mounts: &[
        point((9.1, 6.6, 0.0), UP),
        point((9.1, -6.6, 0.0), DOWN),
        point((9.1, 0.0, 6.6), RIGHT),
        point((9.1, 0.0, -6.6), LEFT),
    ],
    // Two boxes of three in the places of two containers.
    launchers: &[
        point((5.55, 0.0, 7.4), RIGHT),
        point((5.55, 0.0, -7.4), LEFT),
        point((4.1, 0.0, 7.4), RIGHT),
        point((4.1, 0.0, -7.4), LEFT),
        point((2.65, 0.0, 7.4), RIGHT),
        point((2.65, 0.0, -7.4), LEFT),
    ],
    stock: 18,
    loader: Seconds(10.0),
    engines: &[1.0],
    parts: &[
        put(Organ::Jet(0), 15.6, 3.15, 3.15, 1.0),
        put(Organ::Jet(1), 15.6, 3.15, -3.15, 1.0),
        put(Organ::Jet(2), 15.6, -3.15, 3.15, 1.0),
        put(Organ::Jet(3), 15.6, -3.15, -3.15, 1.0),
        put(Organ::Jet(4), -10.2, 5.6, 5.6, 1.0),
        put(Organ::Jet(5), -10.2, 5.6, -5.6, 1.0),
        put(Organ::Jet(6), -10.2, -5.6, 5.6, 1.0),
        put(Organ::Jet(7), -10.2, -5.6, -5.6, 1.0),
        put(Organ::Engine(0), -30.0, 0.0, 0.0, 2.6),
        put(Organ::Reactor, -25.2, 0.0, 0.0, 1.0),
        put(Organ::Tank, -5.2, 3.2, 3.2, 3.2),
        put(Organ::Tank, -5.2, 3.2, -3.2, 3.2),
        put(Organ::Tank, -5.2, -3.2, 3.2, 3.2),
        put(Organ::Tank, -5.2, -3.2, -3.2, 3.2),
        put(Organ::Cabin, 17.0, 0.0, 0.0, 3.8),
        put(Organ::Cabin, 23.0, 1.0, 0.0, 3.2),
        put(Organ::Seat(0), 24.4, 3.0, 0.0, 0.45),
        put(Organ::Mount(0), 9.1, 6.9, 0.0, 0.9),
        put(Organ::Mount(1), 9.1, -6.9, 0.0, 0.9),
        put(Organ::Mount(2), 9.1, 0.0, 6.9, 0.9),
        put(Organ::Mount(3), 9.1, 0.0, -6.9, 0.9),
        put(Organ::Launcher(0), 5.55, 0.0, 5.0, 0.8),
        put(Organ::Launcher(1), 5.55, 0.0, -5.0, 0.8),
        put(Organ::Launcher(2), 4.1, 0.0, 5.0, 0.8),
        put(Organ::Launcher(3), 4.1, 0.0, -5.0, 0.8),
        put(Organ::Launcher(4), 2.65, 0.0, 5.0, 0.8),
        put(Organ::Launcher(5), 2.65, 0.0, -5.0, 0.8),
    ],
    crew: 1,
    air: 120.0,
};

const HERON: Layout = Layout {
    rate: 0.8,
    mounts: &[
        point((15.5, 6.9, 9.6), (0.0, 0.957_8, 0.287_3)),
        point((15.5, 6.9, -9.6), (0.0, 0.957_8, -0.287_3)),
        point((-43.0, 7.1, 13.6), (0.0, 0.957_8, 0.287_3)),
        point((-43.0, 7.1, -13.6), (0.0, 0.957_8, -0.287_3)),
        point((15.4, -3.4, 6.6), (0.0, -0.371_4, 0.928_5)),
        point((15.4, -3.4, -6.6), (0.0, -0.371_4, -0.928_5)),
        point((-11.4, 18.5, 0.0), UP),
        point((-13.0, -13.2, 0.0), DOWN),
    ],
    launchers: &[
        point((-6.75, 8.7, 12.8), UP),
        point((-6.75, 8.7, -12.8), UP),
        point((-9.58, 8.7, 12.8), UP),
        point((-9.58, 8.7, -12.8), UP),
        point((-12.42, 8.7, 12.8), UP),
        point((-12.42, 8.7, -12.8), UP),
        point((-15.25, 8.7, 12.8), UP),
        point((-15.25, 8.7, -12.8), UP),
    ],
    stock: 32,
    loader: Seconds(10.0),
    engines: &[0.4, 0.3, 0.3],
    parts: &[
        put(Organ::Jet(0), 47.0, 3.4, 4.2, 1.6),
        put(Organ::Jet(1), 47.0, 3.4, -4.2, 1.6),
        put(Organ::Jet(2), 42.0, -3.6, 3.6, 1.6),
        put(Organ::Jet(3), 42.0, -3.6, -3.6, 1.6),
        put(Organ::Jet(4), -31.0, 8.0, 13.0, 1.6),
        put(Organ::Jet(5), -31.0, 8.0, -13.0, 1.6),
        put(Organ::Jet(6), -30.0, 1.0, 16.0, 1.6),
        put(Organ::Jet(7), -30.0, 1.0, -16.0, 1.6),
        put(Organ::Engine(0), -55.0, 0.0, 0.0, 4.6),
        put(Organ::Engine(1), -52.0, 0.0, 16.4, 3.8),
        put(Organ::Engine(2), -52.0, 0.0, -16.4, 3.8),
        put(Organ::Reactor, -38.0, 0.0, 0.0, 1.6),
        put(Organ::Tank, 32.0, 0.0, 0.0, 4.0),
        put(Organ::Tank, 12.0, 0.0, 0.0, 5.0),
        put(Organ::Tank, -4.0, 0.0, 0.0, 5.0),
        put(Organ::Tank, -20.0, 0.0, 0.0, 5.0),
        put(Organ::Cabin, 22.0, 9.6, 0.0, 4.0),
        put(Organ::Cabin, 13.0, 10.0, 0.0, 4.5),
        put(Organ::Seat(0), 23.4, 9.8, 0.0, 0.45),
        put(Organ::Seat(1), 25.6, 9.3, 1.5, 0.45),
        put(Organ::Seat(2), 25.6, 9.3, -1.5, 0.45),
        put(Organ::Seat(3), 21.6, 9.4, 1.8, 0.45),
        put(Organ::Mount(0), 15.5, 7.6, 9.8, 1.0),
        put(Organ::Mount(1), 15.5, 7.6, -9.8, 1.0),
        put(Organ::Mount(2), -43.0, 7.8, 13.8, 1.0),
        put(Organ::Mount(3), -43.0, 7.8, -13.8, 1.0),
        put(Organ::Mount(4), 15.4, -3.7, 7.4, 1.0),
        put(Organ::Mount(5), 15.4, -3.7, -7.4, 1.0),
        put(Organ::Mount(6), -11.4, 19.3, 0.0, 1.0),
        put(Organ::Mount(7), -13.0, -14.0, 0.0, 1.0),
        put(Organ::Launcher(0), -6.75, 5.5, 12.8, 1.1),
        put(Organ::Launcher(1), -6.75, 5.5, -12.8, 1.1),
        put(Organ::Launcher(2), -9.58, 5.5, 12.8, 1.1),
        put(Organ::Launcher(3), -9.58, 5.5, -12.8, 1.1),
        put(Organ::Launcher(4), -12.42, 5.5, 12.8, 1.1),
        put(Organ::Launcher(5), -12.42, 5.5, -12.8, 1.1),
        put(Organ::Launcher(6), -15.25, 5.5, 12.8, 1.1),
        put(Organ::Launcher(7), -15.25, 5.5, -12.8, 1.1),
    ],
    crew: 4,
    air: 400.0,
};

const ALBATROSS: Layout = Layout {
    rate: 0.8,
    mounts: &[
        point((60.0, 12.9, 13.0), (0.0, 0.943_9, 0.330_4)),
        point((60.0, 12.9, -13.0), (0.0, 0.943_9, -0.330_4)),
        point((-13.0, 14.3, 13.2), (0.0, 0.943_9, 0.330_4)),
        point((-13.0, 14.3, -13.2), (0.0, 0.943_9, -0.330_4)),
        point((86.0, 6.4, 5.0), (0.0, -0.624_7, 0.780_9)),
        point((86.0, 6.4, -5.0), (0.0, -0.624_7, -0.780_9)),
        point((14.0, -20.6, 10.0), (0.0, 0.287_3, 0.957_8)),
        point((14.0, -20.6, -10.0), (0.0, 0.287_3, -0.957_8)),
    ],
    launchers: &[
        point((-31.25, 15.1, 11.6), UP),
        point((-31.25, 15.1, -11.6), UP),
        point((-34.35, 15.1, 11.6), UP),
        point((-34.35, 15.1, -11.6), UP),
        point((-37.45, 15.1, 11.6), UP),
        point((-37.45, 15.1, -11.6), UP),
        point((-40.55, 15.1, 11.6), UP),
        point((-40.55, 15.1, -11.6), UP),
        point((-43.65, 15.1, 11.6), UP),
        point((-43.65, 15.1, -11.6), UP),
    ],
    stock: 60,
    loader: Seconds(18.0),
    engines: &[0.4, 0.3, 0.3],
    parts: &[
        put(Organ::Jet(0), 84.0, 13.4, 7.4, 2.2),
        put(Organ::Jet(1), 84.0, 13.4, -7.4, 2.2),
        put(Organ::Jet(2), 76.0, -1.4, 9.4, 2.2),
        put(Organ::Jet(3), 76.0, -1.4, -9.4, 2.2),
        put(Organ::Jet(4), -56.0, 15.6, 11.0, 2.2),
        put(Organ::Jet(5), -56.0, 15.6, -11.0, 2.2),
        put(Organ::Jet(6), -31.0, -27.0, 6.6, 2.2),
        put(Organ::Jet(7), -31.0, -27.0, -6.6, 2.2),
        put(Organ::Engine(0), -86.0, 0.6, 0.0, 5.0),
        put(Organ::Engine(1), -80.0, 0.6, 11.0, 4.5),
        put(Organ::Engine(2), -80.0, 0.6, -11.0, 4.5),
        put(Organ::Reactor, -62.0, 2.0, 0.0, 2.2),
        put(Organ::Tank, 24.0, -20.0, 0.0, 8.0),
        put(Organ::Tank, 2.0, -20.0, 0.0, 8.0),
        put(Organ::Tank, -20.0, -18.0, 0.0, 8.0),
        put(Organ::Cabin, 48.0, 25.0, 0.0, 6.5),
        put(Organ::Cabin, 30.0, 22.0, 0.0, 7.0),
        put(Organ::Seat(0), 50.0, 27.5, 0.0, 0.45),
        put(Organ::Seat(1), 53.0, 25.0, 2.0, 0.45),
        put(Organ::Seat(2), 53.0, 25.0, -2.0, 0.45),
        put(Organ::Seat(3), 50.0, 25.0, 4.0, 0.45),
        put(Organ::Seat(4), 50.0, 25.0, -4.0, 0.45),
        put(Organ::Seat(5), 47.0, 25.0, 3.5, 0.45),
        put(Organ::Seat(6), 47.0, 25.0, -3.5, 0.45),
        put(Organ::Seat(7), 46.0, 27.5, 1.5, 0.45),
        put(Organ::Mount(0), 60.0, 13.8, 13.3, 1.2),
        put(Organ::Mount(1), 60.0, 13.8, -13.3, 1.2),
        put(Organ::Mount(2), -13.0, 15.2, 13.5, 1.2),
        put(Organ::Mount(3), -13.0, 15.2, -13.5, 1.2),
        put(Organ::Mount(4), 86.0, 5.8, 5.8, 1.2),
        put(Organ::Mount(5), 86.0, 5.8, -5.8, 1.2),
        put(Organ::Mount(6), 14.0, -20.3, 11.0, 1.2),
        put(Organ::Mount(7), 14.0, -20.3, -11.0, 1.2),
        put(Organ::Launcher(0), -31.25, 11.5, 11.6, 1.2),
        put(Organ::Launcher(1), -31.25, 11.5, -11.6, 1.2),
        put(Organ::Launcher(2), -34.35, 11.5, 11.6, 1.2),
        put(Organ::Launcher(3), -34.35, 11.5, -11.6, 1.2),
        put(Organ::Launcher(4), -37.45, 11.5, 11.6, 1.2),
        put(Organ::Launcher(5), -37.45, 11.5, -11.6, 1.2),
        put(Organ::Launcher(6), -40.55, 11.5, 11.6, 1.2),
        put(Organ::Launcher(7), -40.55, 11.5, -11.6, 1.2),
        put(Organ::Launcher(8), -43.65, 11.5, 11.6, 1.2),
        put(Organ::Launcher(9), -43.65, 11.5, -11.6, 1.2),
    ],
    crew: 8,
    air: 1_100.0,
};

/// What sits where on a ship of this class.
#[must_use]
pub const fn layout(class: Class) -> &'static Layout {
    match class {
        Class::Kestrel => &KESTREL,
        Class::Heron => &HERON,
        Class::Albatross => &ALBATROSS,
    }
}
