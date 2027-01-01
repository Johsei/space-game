//! The three stations near each other on one orbit, 400 km above the Earth (E-048), and
//! Tidewater, 3,000 km above the Moon (E-066): where they are, where their ports are, and what
//! they are made of for contact.
//!
//! **Frame.** The *station frame* of [`crate::pilot`]: origin in the middle of Highwatch, x along
//! the flight, y away from the Earth, z = x × y.
//!
//! Carillon is the main station, a tower of 1.3 km that points away from the Earth, with four
//! levels that turn. Its harbour is at the foot, which does not turn: eight arms like spokes.
//! Highwatch with its ring and the freight depot Longshore lie five and eight kilometres behind
//! it, with one port each. Besides these ports every station has a few small piers for the
//! traffic of [`crate::civil`].
//!
//! Tidewater is on its own at the Moon ([`crate::body`]): the frame has its origin in the middle
//! of the station, y along its axis. From the top: solar fields that follow the Sun, the turning
//! cylinder people live in, four dock tubes across the axis with twelve ports each, the yard.
//!
//! **Simplifications**: the houses of the levels are three-sided prisms, masts and dishes are
//! rounded; a wall that turns pushes the ship out of its way but adds no speed of its own.

use crate::body::Body;
use crate::class::{Ball, Class};
use crate::constants::PI;
use crate::pilot::Attitude;
use crate::units::{Meters, Radians};
use crate::vec3::Vec3;

/// Distance of the depot behind Highwatch on the same orbit.
pub const LONGSHORE_DISTANCE: Meters = Meters(3_000.0);
/// Distance of Carillon ahead of Highwatch on the same orbit.
pub const CARILLON_DISTANCE: Meters = Meters(5_000.0);
/// Radius of Highwatch's habitat ring.
pub const RING_RADIUS: Meters = Meters(170.0);
/// Turning rate of the ring, rad/s: half of Earth's weight on its floor, 1.6 turns a minute.
pub const RING_RATE: f64 = 0.17;
/// Turning rate of Carillon's levels, rad/s, neighbours against each other: two thirds of
/// Earth's weight in the tips of the biggest, 1.2 turns a minute.
pub const LEVEL_RATE: f64 = 0.128;
/// Carillon's levels from top to bottom: height of the ring and radius of the tips, m.
pub const LEVELS: [(f64, f64); 4] = [
    (330.0, 400.0),
    (175.0, 310.0),
    (30.0, 232.0),
    (-100.0, 172.0),
];
/// Carillon's ports: distance from the axis and height, m.
const ARMS: (f64, f64) = (172.0, -606.0);
/// Its piers: distance from the axis and height, m.
const CARILLON_PIERS: (f64, f64) = (62.0, -488.0);

/// Tidewater's cylinder: lower and upper end and radius, m.
pub const CYLINDER: (f64, f64, f64) = (550.0, 1_550.0, 400.0);
/// Turning rate of the cylinder, rad/s: Earth's weight on the floor of its shell, 1.5 turns a
/// minute.
pub const CYLINDER_RATE: f64 = 0.156_6;
/// Heights of the four dock tubes, m. Two of the biggest ships fit nose to tail in between.
pub const TUBES: [f64; 4] = [150.0, -350.0, -850.0, -1_350.0];
/// Half the length of a tube and its radius, m.
pub const TUBE: (f64, f64) = (345.0, 9.0);
/// Where its ports are along a tube, on both sides of it, m: the nearest to the axis first.
pub const BERTHS: [f64; 6] = [75.0, -75.0, 190.0, -190.0, 305.0, -305.0];
/// Distance of the ports from the middle of their tube, m.
const TUBE_PORT: f64 = 16.0;
/// The strut that holds docks and yard: from, to, radius, m.
pub const STRUT: (f64, f64, f64) = (-2_420.0, 550.0, 14.0);
/// Heights of the three rows of solar fields, m.
pub const FIELDS: [f64; 3] = [1_730.0, 2_000.0, 2_270.0];
/// A solar field: where it begins and ends beside the axis, half its height, m.
pub const FIELD: (f64, f64, f64) = (24.0, 570.0, 120.0);

/// An open chamber of the yard: a frame of girders around what is built in it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Chamber {
    /// Its middle in the station frame, m.
    pub centre: Vec3,
    /// Half its size, m.
    pub half: Vec3,
    /// What is built in it, lying along x with the bow away from the axis, and how far along that
    /// is, from 0 to 1.
    pub work: Option<(Class, f64)>,
}

const fn chamber(
    side: f64,
    (y, high): (f64, f64),
    (long, deep): (f64, f64),
    work: Option<(Class, f64)>,
) -> Chamber {
    Chamber {
        centre: Vec3::new(side * (32.0 + long), y, 0.0),
        half: Vec3::new(long, high, deep),
        work,
    }
}

/// The yard, from the docks down.
pub const YARD: [Chamber; 10] = [
    chamber(
        1.0,
        (-1_735.0, 80.0),
        (130.0, 70.0),
        Some((Class::Albatross, 0.85)),
    ),
    chamber(
        -1.0,
        (-1_735.0, 80.0),
        (130.0, 70.0),
        Some((Class::Albatross, 0.35)),
    ),
    chamber(
        1.0,
        (-1_895.0, 60.0),
        (95.0, 55.0),
        Some((Class::Heron, 0.55)),
    ),
    chamber(
        -1.0,
        (-1_895.0, 60.0),
        (95.0, 55.0),
        Some((Class::Heron, 0.95)),
    ),
    chamber(
        1.0,
        (-2_010.0, 40.0),
        (55.0, 40.0),
        Some((Class::Kestrel, 0.7)),
    ),
    chamber(
        -1.0,
        (-2_010.0, 40.0),
        (55.0, 40.0),
        Some((Class::Kestrel, 0.25)),
    ),
    chamber(1.0, (-2_105.0, 40.0), (55.0, 40.0), None),
    chamber(
        -1.0,
        (-2_105.0, 40.0),
        (55.0, 40.0),
        Some((Class::Kestrel, 0.9)),
    ),
    chamber(
        1.0,
        (-2_270.0, 110.0),
        (150.0, 90.0),
        Some((Class::Albatross, 0.6)),
    ),
    chamber(-1.0, (-2_270.0, 110.0), (150.0, 90.0), None),
];

/// A station.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Station {
    /// The main station.
    Carillon,
    /// The watch post with its turning ring, at the origin.
    Highwatch,
    /// The freight depot behind it.
    Longshore,
    /// The gateway at the Moon, 4.8 km long.
    Tidewater,
}

impl Station {
    /// All of them.
    pub const ALL: [Self; 4] = [
        Self::Carillon,
        Self::Highwatch,
        Self::Longshore,
        Self::Tidewater,
    ];

    /// What it flies round.
    #[must_use]
    pub const fn body(self) -> Body {
        match self {
            Self::Tidewater => Body::Moon,
            _ => Body::Earth,
        }
    }

    /// Whether ships fly round it as round a tower, whatever their height: everything that sticks
    /// out does so to the sides.
    #[must_use]
    pub const fn upright(self) -> bool {
        matches!(self, Self::Carillon | Self::Tidewater)
    }

    /// Centre in the station frame.
    #[must_use]
    pub const fn centre(self) -> Vec3 {
        match self {
            Self::Carillon => Vec3::new(CARILLON_DISTANCE.0, 0.0, 0.0),
            Self::Highwatch | Self::Tidewater => Vec3::ZERO,
            Self::Longshore => Vec3::new(-LONGSHORE_DISTANCE.0, 0.0, 0.0),
        }
    }

    /// Number of docking ports.
    #[must_use]
    pub const fn berths(self) -> u8 {
        match self {
            Self::Carillon => 8,
            Self::Tidewater => 48,
            Self::Highwatch | Self::Longshore => 1,
        }
    }

    /// Its ports.
    pub fn ports(self) -> impl Iterator<Item = Port> {
        (0..self.berths()).map(move |berth| Port {
            station: self,
            berth,
        })
    }

    /// Where a flight usually goes next from here.
    #[must_use]
    pub const fn next(self) -> Self {
        match self {
            Self::Carillon => Self::Highwatch,
            Self::Highwatch => Self::Longshore,
            Self::Longshore => Self::Carillon,
            Self::Tidewater => Self::Tidewater,
        }
    }

    /// Radius of a ball around the centre with everything in it, m.
    #[must_use]
    pub const fn size(self) -> f64 {
        match self {
            Self::Carillon => 710.0,
            Self::Highwatch => 205.0,
            Self::Longshore => 65.0,
            Self::Tidewater => 2_470.0,
        }
    }

    /// The hall axes of [`crate::inside`]: their origin in the station frame and how they lie there.
    #[must_use]
    pub fn hall(self) -> (Vec3, Attitude) {
        let up = Vec3::new(0.0, 1.0, 0.0);
        match self {
            Self::Carillon => (
                Vec3::new(CARILLON_DISTANCE.0, ARMS.1, 0.0),
                Attitude::IDENTITY,
            ),
            Self::Highwatch => (Vec3::ZERO, Attitude::about(up, PI)),
            Self::Tidewater => (Vec3::ZERO, crate::gateway::docks_turn()),
            Self::Longshore => (
                Vec3::new(-LONGSHORE_DISTANCE.0, 0.0, 0.0),
                Attitude::IDENTITY,
            ),
        }
    }

    /// Point in the station's own axes: y towards the port of Highwatch and Longshore, y up the
    /// tower of Carillon.
    pub(crate) fn local(self, p: Vec3) -> Vec3 {
        let d = p - self.centre();
        match self {
            Self::Carillon | Self::Tidewater => d,
            Self::Highwatch => Vec3::new(d.y, -d.x, d.z),
            Self::Longshore => Vec3::new(-d.y, d.x, d.z),
        }
    }

    /// Which of its parts that turn as one a place in its own axes belongs to, 0 for what stands
    /// still, and the angle of that part about y now.
    pub(crate) fn part(self, p: Vec3, steps: u32, sun: Vec3) -> (u8, f64) {
        let flat = (p.x * p.x + p.z * p.z).sqrt();
        match self {
            Self::Highwatch if flat > 23.5 && p.y.abs() < 16.0 => (1, ring_angle(steps).0),
            Self::Carillon => {
                let here = |&(i, &(y, _)): &(usize, &(f64, f64))| {
                    let (low, high) = if i + 1 == LEVELS.len() {
                        (y - 340.0, y + 50.0)
                    } else {
                        (y - 34.0, y + 70.0)
                    };
                    // The mast and its sails stand still between them.
                    (flat > 80.0 && p.y > low && p.y < high)
                        || (flat > 20.0 && (p.y - y).abs() < 28.5)
                };
                let level = LEVELS.iter().enumerate().find(here);
                level.map_or((0, 0.0), |(i, _)| (i as u8 + 1, level_angle(i, steps).0))
            }
            Self::Tidewater if p.y > CYLINDER.0 - 0.1 && p.y < CYLINDER.1 + 0.1 && flat > 20.0 => {
                (1, cylinder_angle(steps).0)
            }
            Self::Tidewater if p.y > CYLINDER.1 && flat > FIELD.0 - 1.0 => (2, field_angle(sun).0),
            _ => (0, 0.0),
        }
    }

    /// Direction from the station's own axes back to the station frame.
    fn global(self, d: Vec3) -> Vec3 {
        match self {
            Self::Carillon | Self::Tidewater => d,
            Self::Highwatch => Vec3::new(-d.y, d.x, d.z),
            Self::Longshore => Vec3::new(d.y, -d.x, d.z),
        }
    }

    /// End of a pier for small ships, and the direction it points to.
    #[must_use]
    pub fn pier(self, n: u8) -> Pier {
        let n = f64::from(n);
        let (at, out) = match self {
            Self::Carillon => {
                let out = spoke(PI / 6.0 + n * PI / 3.0);
                (
                    out * CARILLON_PIERS.0 + Vec3::new(0.0, CARILLON_PIERS.1, 0.0),
                    out,
                )
            }
            Self::Highwatch => {
                let out = spoke(n * PI / 2.0);
                (out * 46.0 + Vec3::new(0.0, 69.0, 0.0), out)
            }
            Self::Longshore => {
                let out = spoke(n * PI / 2.0);
                (out * 17.0 + Vec3::new(0.0, 20.0, 0.0), out)
            }
            Self::Tidewater => {
                // The ends of the tubes.
                let side = if (n as u32).is_multiple_of(2) {
                    1.0
                } else {
                    -1.0
                };
                let y = TUBES[(n as usize / 2) % TUBES.len()];
                (
                    Vec3::new(side * (TUBE.0 + 10.0), y, 0.0),
                    Vec3::new(side, 0.0, 0.0),
                )
            }
        };
        Pier {
            at: self.centre() + self.global(at),
            out: self.global(out),
        }
    }

    /// Throws out all parts that a ball does not reach.
    pub fn keep_near(self, walls: &mut Vec<Solid>, (at, radius): (Vec3, f64)) {
        let p = self.local(at);
        walls.retain(|w| w.room(p, radius).0 < 0.0);
    }

    /// Room between a hull and the nearest part of the station, and the direction away from it.
    /// `around` is a ball with the whole hull in it: parts farther from that than another part
    /// is from the hull need no closer look.
    #[must_use]
    pub fn nearest(self, walls: &[Solid], around: Ball, hull: &[Ball]) -> (f64, Vec3) {
        let middle = self.local(around.0);
        let hull: Vec<Ball> = hull.iter().map(|b| (self.local(b.0), b.1)).collect();
        let least: Vec<f64> = walls.iter().map(|w| w.room(middle, around.1).0).collect();
        let close = |wall: &Solid| {
            let all = hull.iter().map(|&(p, radius)| wall.room(p, radius));
            all.fold(
                (f64::INFINITY, Vec3::ZERO),
                |a, b| if b.0 < a.0 { b } else { a },
            )
        };
        let first = (0..walls.len()).min_by(|&a, &b| least[a].total_cmp(&least[b]));
        let mut best = first.map_or((f64::INFINITY, Vec3::ZERO), |i| close(&walls[i]));
        for (wall, &bound) in walls.iter().zip(&least) {
            if bound < best.0 {
                let room = close(wall);
                if room.0 < best.0 {
                    best = room;
                }
            }
        }
        (best.0, self.global(best.1))
    }

    /// Room between a ball and the nearest part of the station, and the direction away from it.
    #[must_use]
    pub fn room(self, walls: &[Solid], (at, radius): (Vec3, f64)) -> (f64, Vec3) {
        let p = self.local(at);
        let mut best = (f64::INFINITY, Vec3::new(0.0, 1.0, 0.0));
        for wall in walls {
            let (gap, out) = wall.room(p, radius);
            if gap < best.0 {
                best = (gap, out);
            }
        }
        (best.0, self.global(best.1))
    }
}

/// Where something small can make fast.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Pier {
    /// Its end in the station frame.
    pub at: Vec3,
    /// Direction it points to, length 1.
    pub out: Vec3,
}

/// A docking port.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Port {
    /// Where it is.
    pub station: Station,
    /// Which one there, from 0.
    pub berth: u8,
}

impl Port {
    /// The one of Highwatch.
    pub const HIGHWATCH: Self = Self::first(Station::Highwatch);
    /// The one of Longshore.
    pub const LONGSHORE: Self = Self::first(Station::Longshore);

    /// The first one of a station.
    #[must_use]
    pub const fn first(station: Station) -> Self {
        Self { station, berth: 0 }
    }

    /// One of Carillon's eight; more start again from the first.
    #[must_use]
    pub const fn carillon(berth: u8) -> Self {
        Self {
            station: Station::Carillon,
            berth: berth % 8,
        }
    }

    /// Every port there is.
    pub fn all() -> impl Iterator<Item = Self> {
        Station::ALL.into_iter().flat_map(Station::ports)
    }

    /// Direction in which it looks, length 1. Those of Highwatch and Longshore face each other.
    #[must_use]
    pub fn axis(self) -> Vec3 {
        match self.station {
            Station::Carillon => spoke(f64::from(self.berth) * PI / 4.0),
            Station::Highwatch => Vec3::new(-1.0, 0.0, 0.0),
            Station::Longshore => Vec3::new(1.0, 0.0, 0.0),
            Station::Tidewater => Vec3::new(0.0, self.above(), 0.0),
        }
    }

    /// Of Tidewater's ports: 1 on the upper side of the tube, −1 on the lower. Twelve belong to a
    /// tube, the upper six first.
    fn above(self) -> f64 {
        if (self.berth / 6).is_multiple_of(2) {
            1.0
        } else {
            -1.0
        }
    }

    /// Where the middle of a ship waits that wants to this port and finds it taken, in the station
    /// frame: well clear of everything.
    #[must_use]
    pub fn roads(self, class: Class) -> Vec3 {
        match self.station {
            // In front of the port lies the next tube.
            Station::Tidewater => {
                self.place() + self.axis() * class.port() + Vec3::new(0.0, 0.0, 900.0)
            }
            _ => self.place() + self.axis() * (class.port() + 450.0),
        }
    }

    /// Its middle in the station frame.
    #[must_use]
    pub fn place(self) -> Vec3 {
        let arm = match self.station {
            Station::Carillon => {
                return Vec3::new(CARILLON_DISTANCE.0, ARMS.1, 0.0) + self.axis() * ARMS.0;
            }
            Station::Tidewater => {
                let n = usize::from(self.berth);
                let tube = Vec3::new(BERTHS[n % 6], TUBES[n / 12 % 4], 0.0);
                return tube + self.axis() * TUBE_PORT;
            }
            Station::Highwatch => HIGHWATCH_PORT,
            Station::Longshore => LONGSHORE_PORT,
        };
        self.station.centre() + self.axis() * arm
    }
}

/// Distance of the ports from the centre, m.
const HIGHWATCH_PORT: f64 = 114.6;
const LONGSHORE_PORT: f64 = 36.6;

/// Direction at an angle about the y axis, from x towards −z as in the models.
pub(crate) fn spoke(angle: f64) -> Vec3 {
    // The four main directions are exact, so that the ports there are.
    let round = |x: f64| if x.abs() < 1e-12 { 0.0 } else { x };
    Vec3::new(round(libm::cos(angle)), 0.0, round(-libm::sin(angle)))
}

fn turned(rate: f64, steps: u32) -> f64 {
    let turn = rate * f64::from(steps) * crate::pilot::STEP.0 / (2.0 * PI);
    (turn - turn.floor()) * 2.0 * PI
}

/// Angle of Highwatch's ring after `steps`.
#[must_use]
pub fn ring_angle(steps: u32) -> Radians {
    Radians(turned(RING_RATE, steps))
}

/// Angle of one of Carillon's [`LEVELS`] after `steps`, about y.
#[must_use]
pub fn level_angle(level: usize, steps: u32) -> Radians {
    let way = if level.is_multiple_of(2) { 1.0 } else { -1.0 };
    #[allow(clippy::cast_precision_loss)] // four of them
    let start = 0.35 + 0.55 * level as f64;
    Radians(start + way * turned(LEVEL_RATE, steps))
}

/// Simple solids the stations are made of, in the station's own axes.
#[derive(Clone, Copy, Debug)]
pub enum Solid {
    /// All points within `radius` of the segment.
    Capsule {
        /// One end.
        a: Vec3,
        /// The other.
        b: Vec3,
        /// How thick.
        radius: f64,
    },
    /// Ring about the y axis.
    Ring {
        /// Of the middle line.
        radius: f64,
        /// How thick.
        tube: f64,
        /// Height.
        y: f64,
    },
    /// Upright cylinder about the y axis with flat ends.
    Drum {
        /// Lower end.
        from: f64,
        /// Upper end.
        to: f64,
        /// Radius.
        radius: f64,
    },
    /// Box with half its size, turned about the y axis.
    Slab {
        /// Direction of its own x axis as cosine and sine of [`spoke`]'s angle.
        turn: (f64, f64),
        /// Middle in its own axes.
        centre: Vec3,
        /// Half its size.
        half: Vec3,
    },
    /// Upright prism with three sides: tip on its own x axis, the side opposite across it.
    Prism {
        /// As for [`Solid::Slab`].
        turn: (f64, f64),
        /// Distance of the tip from the y axis.
        tip: f64,
        /// The other two corners, x and ±z.
        corner: (f64, f64),
        /// Lower end.
        from: f64,
        /// Upper end.
        to: f64,
    },
}

fn into(turn: (f64, f64), p: Vec3) -> Vec3 {
    Vec3::new(
        p.x * turn.0 - p.z * turn.1,
        p.y,
        p.x * turn.1 + p.z * turn.0,
    )
}

fn back(turn: (f64, f64), p: Vec3) -> Vec3 {
    into((turn.0, -turn.1), p)
}

impl Solid {
    /// Nearest point of the core line (or of the body) to `p` and the radius around it.
    fn nearest(&self, p: Vec3) -> (Vec3, f64) {
        match *self {
            Self::Capsule { a, b, radius } => {
                let d = b - a;
                let t = ((p - a).dot(d) / d.dot(d)).clamp(0.0, 1.0);
                (a + d * t, radius)
            }
            Self::Ring { radius, tube, y } => {
                let flat = (p.x * p.x + p.z * p.z).sqrt().max(1e-9);
                (Vec3::new(p.x * radius / flat, y, p.z * radius / flat), tube)
            }
            Self::Drum { from, to, radius } => {
                let flat = (p.x * p.x + p.z * p.z).sqrt();
                let k = if flat > radius { radius / flat } else { 1.0 };
                (Vec3::new(p.x * k, p.y.clamp(from, to), p.z * k), 0.0)
            }
            Self::Slab { turn, centre, half } => {
                let p = into(turn, p);
                let q = Vec3::new(
                    p.x.clamp(centre.x - half.x, centre.x + half.x),
                    p.y.clamp(centre.y - half.y, centre.y + half.y),
                    p.z.clamp(centre.z - half.z, centre.z + half.z),
                );
                (back(turn, q), 0.0)
            }
            Self::Prism {
                turn,
                tip,
                corner: (x, z),
                from,
                to,
            } => {
                let p = into(turn, p);
                let q = nearest_in_triangle((p.x, p.z.abs()), tip, (x, z));
                let side = if p.z < 0.0 { -q.1 } else { q.1 };
                (back(turn, Vec3::new(q.0, p.y.clamp(from, to), side)), 0.0)
            }
        }
    }

    /// Room between this and a ball, and the direction away from it, length 1.
    #[must_use]
    pub fn room(&self, p: Vec3, radius: f64) -> (f64, Vec3) {
        let (q, around) = self.nearest(p);
        let away = p - q;
        let long = away.norm();
        let out = if long > 1e-9 {
            away / long
        } else {
            Vec3::new(0.0, 1.0, 0.0)
        };
        (long - radius - around, out)
    }
}

/// Nearest point to `p` in the upper half of a triangle that lies the same on both sides of the
/// x axis: tip at `(tip, 0)`, corner at `corner`.
fn nearest_in_triangle(p: (f64, f64), tip: f64, corner: (f64, f64)) -> (f64, f64) {
    let (dx, dz) = (corner.0 - tip, corner.1);
    // Which side of the slanting edge; the triangle lies towards the axis.
    let outside = (p.0 - tip) * dz - p.1 * dx > 0.0;
    if !outside {
        return (p.0.max(corner.0), p.1.min(corner.1));
    }
    let t = (((p.0 - tip) * dx + p.1 * dz) / (dx * dx + dz * dz)).clamp(0.0, 1.0);
    (tip + dx * t, dz * t)
}

const fn along(from: f64, to: f64, radius: f64) -> Solid {
    Solid::Capsule {
        a: Vec3::new(0.0, from + radius, 0.0),
        b: Vec3::new(0.0, to - radius, 0.0),
        radius,
    }
}

const fn drum(from: f64, to: f64, radius: f64) -> Solid {
    Solid::Drum { from, to, radius }
}

const fn slab(centre: Vec3, half: Vec3) -> Solid {
    Solid::Slab {
        turn: (1.0, 0.0),
        centre,
        half,
    }
}

/// An arm that sticks out from the y axis at height `y`.
fn arm(way: Vec3, y: f64, from: f64, to: f64, radius: f64) -> Solid {
    let up = Vec3::new(0.0, y, 0.0);
    Solid::Capsule {
        a: up + way * (from + radius),
        b: up + way * (to - radius),
        radius,
    }
}

/// Outline of a station; the sizes follow the models in `app/src/probe3d`.
#[must_use]
pub fn solids(station: Station, steps: u32, sun: Vec3) -> Vec<Solid> {
    match station {
        Station::Carillon => carillon(steps),
        Station::Highwatch => highwatch(steps),
        Station::Longshore => longshore(),
        Station::Tidewater => tidewater(sun),
    }
}

/// Angle of Tidewater's cylinder about its long axis at the same time.
#[must_use]
pub fn cylinder_angle(steps: u32) -> Radians {
    let round = 2.0 * crate::constants::PI;
    Radians((CYLINDER_RATE * f64::from(steps) * crate::pilot::STEP.0) % round)
}

/// Angle about the long axis (y) that turns Tidewater's solar fields, which lie along x and y,
/// across the light of the Sun: `sun` is the direction to it.
#[must_use]
pub fn field_angle(sun: Vec3) -> Radians {
    // Their normal, z before, points along (sun.x, 0, sun.z) after.
    Radians(libm::atan2(sun.x, sun.z))
}

/// `sun`: direction to it. The cylinder is round, so its turning does not matter.
fn tidewater(sun: Vec3) -> Vec<Solid> {
    let mut all = vec![
        drum(CYLINDER.0, CYLINDER.1, CYLINDER.2),
        along(STRUT.0, STRUT.1 + 10.0, STRUT.2),
        along(CYLINDER.1 - 10.0, 2_420.0, 10.0),
    ];
    for y in TUBES {
        let (long, radius) = TUBE;
        let end = Vec3::new(long - radius, 0.0, 0.0);
        let mid = Vec3::new(0.0, y, 0.0);
        all.push(Solid::Capsule {
            a: mid - end,
            b: mid + end,
            radius,
        });
        for (x, side) in BERTHS.into_iter().flat_map(|x| [(x, 1.0), (x, -1.0)]) {
            let out = Vec3::new(0.0, side, 0.0);
            let foot = Vec3::new(x, y, 0.0);
            all.push(Solid::Capsule {
                a: foot + out * radius,
                b: foot + out * (TUBE_PORT - 1.7),
                radius: 1.6,
            });
        }
        for side in [1.0, -1.0] {
            all.push(Solid::Capsule {
                a: mid + Vec3::new(side * (long - 5.0), 0.0, 0.0),
                b: mid + Vec3::new(side * (long + 7.4), 0.0, 0.0),
                radius: 2.5,
            });
        }
    }
    // The fields stand across the light.
    let flat = (sun.x * sun.x + sun.z * sun.z).sqrt().max(1e-9);
    let turn = (sun.z / flat, sun.x / flat);
    let (from, to, high) = FIELD;
    for (y, side) in FIELDS.into_iter().flat_map(|y| [(y, 1.0), (y, -1.0)]) {
        all.push(Solid::Slab {
            turn,
            centre: Vec3::new(side * (from + to) / 2.0, y, 0.0),
            half: Vec3::new((to - from) / 2.0, high, 0.6),
        });
    }
    for c in YARD {
        all.extend(girders(&c));
        if let Some((class, _)) = c.work {
            let half = class.length() / 2.0 - class.length() * 0.12;
            all.push(Solid::Capsule {
                a: c.centre - Vec3::new(half, 0.0, 0.0),
                b: c.centre + Vec3::new(half, 0.0, 0.0),
                radius: class.length() * 0.12,
            });
        }
        let foot = Vec3::new(0.0, c.centre.y, 0.0);
        let side = c.centre.x.signum();
        all.push(Solid::Capsule {
            a: foot,
            b: foot + Vec3::new(side * 32.0, 0.0, 0.0),
            radius: 3.0,
        });
    }
    all
}

/// The twelve edges of a chamber.
fn girders(c: &Chamber) -> impl Iterator<Item = Solid> {
    let (m, h) = (c.centre, c.half);
    let edge = move |a: Vec3, b: Vec3| Solid::Capsule {
        a: m + a,
        b: m + b,
        radius: 2.5,
    };
    [(1.0, 1.0), (1.0, -1.0), (-1.0, 1.0), (-1.0, -1.0)]
        .into_iter()
        .flat_map(move |(p, q)| {
            [
                edge(
                    Vec3::new(-h.x, p * h.y, q * h.z),
                    Vec3::new(h.x, p * h.y, q * h.z),
                ),
                edge(
                    Vec3::new(p * h.x, -h.y, q * h.z),
                    Vec3::new(p * h.x, h.y, q * h.z),
                ),
                edge(
                    Vec3::new(p * h.x, q * h.y, -h.z),
                    Vec3::new(p * h.x, q * h.y, h.z),
                ),
            ]
        })
}

fn highwatch(steps: u32) -> Vec<Solid> {
    let port = HIGHWATCH_PORT;
    let mut all = vec![
        // Docking neck, out of the open hangar
        along(port - 12.6, port - 0.1, 1.6),
        along(port - 28.6, port - 2.6, 6.0),
        drum(48.0, 90.0, 31.0),
        // Command deck
        drum(22.0, 48.0, 30.0),
        drum(28.0, 40.0, 50.0),
        // Hub, spine with tanks, reactor
        drum(-14.0, 22.0, 23.0),
        drum(-64.0, -14.0, 28.0),
        drum(-192.0, -64.0, 10.0),
        drum(-190.0, -150.0, 20.0),
    ];
    // The habitat's section is a rounded oblong.
    for y in [7.0, 0.0, -7.0] {
        all.push(Solid::Ring {
            radius: RING_RADIUS.0,
            tube: 8.0,
            y,
        });
    }
    // Radiators
    for side in [-1.0, 1.0] {
        all.push(slab(
            Vec3::new(side * 62.0, -107.0, 0.0),
            Vec3::new(50.0, 37.0, 0.6),
        ));
        all.push(slab(
            Vec3::new(0.0, -107.0, side * 62.0),
            Vec3::new(0.6, 37.0, 50.0),
        ));
    }
    // Spokes, turning with the ring, and the piers
    let turned = ring_angle(steps).0;
    for i in 0..4 {
        let a = turned + f64::from(i) * PI / 2.0;
        let d = Vec3::new(libm::sin(a), 0.0, libm::cos(a));
        all.push(Solid::Capsule {
            a: d * 20.0,
            b: d * (RING_RADIUS.0 - 6.0),
            radius: 6.2,
        });
        if i != 0 {
            all.push(arm(spoke(f64::from(i) * PI / 2.0), 69.0, 26.0, 46.0, 2.5));
        }
    }
    all
}

fn longshore() -> Vec<Solid> {
    let mut all = vec![along(24.0, 36.5, 1.6), along(-46.0, 34.0, 4.6)];
    for (x, z) in [(1.0, 1.0), (1.0, -1.0), (-1.0, 1.0), (-1.0, -1.0)] {
        all.push(Solid::Capsule {
            a: Vec3::new(9.5 * x, -22.0, 9.5 * z),
            b: Vec3::new(9.5 * x, 6.0, 9.5 * z),
            radius: 7.2,
        });
    }
    for side in [-1.0, 1.0] {
        all.push(slab(
            Vec3::new(side * 34.0, -38.0, 0.0),
            Vec3::new(24.0, 0.3, 6.5),
        ));
    }
    for i in [0, 1, 3] {
        all.push(arm(spoke(f64::from(i) * PI / 2.0), 20.0, 0.0, 17.0, 2.0));
    }
    all
}

/// Share of the radius where the houses of a level begin, and half the angle they span, rad.
const HOUSE: (f64, f64) = (0.62, 0.64);

fn carillon(steps: u32) -> Vec<Solid> {
    let mut all = vec![
        // Mast with its lines, bearings of the levels below
        along(-525.0, 440.0, 19.0),
        // Head: bowl, deck, cone, masts
        drum(419.0, 461.0, 50.0),
        drum(461.0, 502.0, 63.0),
        drum(502.0, 547.0, 78.0),
        drum(547.0, 580.0, 63.0),
        drum(580.0, 612.0, 49.0),
        drum(612.0, 645.0, 36.0),
        drum(645.0, 668.0, 42.0),
        along(640.0, 707.0, 12.0),
        // Foot
        drum(-528.0, -498.0, 38.0),
        drum(-554.0, -528.0, 53.0),
        drum(-578.0, -554.0, 66.0),
        drum(-633.0, -578.0, 84.0),
        drum(-667.0, -633.0, 96.0),
    ];
    for i in 0..8 {
        let way = spoke(f64::from(i) * PI / 4.0);
        let (end, y) = ARMS;
        all.push(arm(way, y, end - 14.0, end - 0.1, 1.6));
        all.push(arm(way, y, 60.0, end - 1.6, 11.0));
        // Tanks under the arm
        all.push(arm(way, y - 13.0, 95.0, 141.0, 11.0));
    }
    let diagonal = |i: i32| {
        let a = PI / 4.0 + f64::from(i) * PI / 2.0;
        (libm::cos(a), libm::sin(a))
    };
    for (low, high, wide) in [
        (208.0, 292.0, 58.0),
        (64.0, 140.0, 48.0),
        (-68.0, -4.0, 38.0),
        (-480.0, -190.0, 34.0),
    ] {
        for i in 0..4 {
            all.push(Solid::Slab {
                turn: diagonal(i),
                centre: Vec3::new(19.0 + wide / 2.0, (low + high) / 2.0, 0.0),
                half: Vec3::new(wide / 2.0, (high - low) / 2.0, 0.6),
            });
        }
    }
    let (end, y) = CARILLON_PIERS;
    for i in 0..6 {
        let way = spoke(PI / 6.0 + f64::from(i) * PI / 3.0);
        all.push(arm(way, y, 12.0, end, 3.5));
    }
    for (i, &(y, r)) in LEVELS.iter().enumerate() {
        level(
            &mut all,
            y,
            r,
            level_angle(i, steps).0,
            i + 1 == LEVELS.len(),
        );
    }
    all
}

/// One wheel with its three houses.
fn level(all: &mut Vec<Solid>, y: f64, r: f64, angle: f64, last: bool) {
    let ring = 0.52 * r;
    let high = 26.0 + 0.075 * r;
    all.push(drum(y - 28.0, y + 28.0, 30.0));
    all.push(Solid::Ring {
        radius: ring,
        tube: 5.0 + 0.017 * r,
        y,
    });
    // Outline of a house shrunk by `f` about its middle, which has moved in by `shift`.
    let cx = 0.72 * r;
    let house = |turn: (f64, f64), f: f64, shift: f64, from: f64, to: f64| {
        let near = HOUSE.0 * r * libm::cos(HOUSE.1);
        let put = |x: f64| cx - shift + (x - cx) * f;
        Solid::Prism {
            turn,
            tip: put(r),
            corner: (put(near), HOUSE.0 * r * libm::sin(HOUSE.1) * f),
            from: y + from,
            to: y + to,
        }
    };
    for i in 0..3 {
        let a = angle + f64::from(i) * 2.0 * PI / 3.0;
        let turn = (libm::cos(a), libm::sin(a));
        let way = spoke(a);
        all.push(Solid::Capsule {
            a: Vec3::new(0.0, y, 0.0) + way * 26.0,
            b: Vec3::new(0.0, y, 0.0) + way * ring,
            radius: 1.4 + 0.017 * r,
        });
        all.push(house(turn, 0.55, 0.0, 0.5 * high, 0.85 * high));
        all.push(house(turn, 0.24, 0.0, 0.85 * high, 1.22 * high));
        if !last {
            all.push(house(turn, 1.0, 0.0, -0.6 * high, 0.5 * high));
            continue;
        }
        all.push(house(turn, 1.0, 0.0, 0.25 * high, 0.5 * high));
        // Runs out into a long point below.
        let (top, long) = (0.3 * high, 0.3 * high + 336.0);
        for k in 0..6 {
            let (t0, t1) = (f64::from(k) / 6.0, f64::from(k + 1) / 6.0);
            all.push(house(
                turn,
                0.86 * (1.0 - t0) + 0.012,
                0.09 * r * (t0 + t1) / 2.0,
                top - long * t1,
                top - long * t0,
            ));
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_prism_keeps_its_distance_on_every_side() {
        // Tip at 10, corners at (4, ±3): an isosceles triangle.
        let q = |x: f64, z: f64| nearest_in_triangle((x, z), 10.0, (4.0, 3.0));
        assert_eq!(q(6.0, 1.0), (6.0, 1.0), "inside");
        assert_eq!(q(12.0, 0.0), (10.0, 0.0), "beyond the tip");
        assert_eq!(q(1.0, 2.0), (4.0, 2.0), "behind the far side");
        assert_eq!(q(1.0, 9.0), (4.0, 3.0), "round the corner");
        // From (7, 1.5), the middle of the edge, two metres along its normal (3, 6)/√45.
        let (nx, nz) = (3.0 / 45.0_f64.sqrt(), 6.0 / 45.0_f64.sqrt());
        let p = q(7.0 + 2.0 * nx, 1.5 + 2.0 * nz);
        assert!((p.0 - 7.0).abs() < 1e-12 && (p.1 - 1.5).abs() < 1e-12);
    }

    #[test]
    fn own_axes_and_back_are_the_same_place() {
        for station in Station::ALL {
            for p in [Vec3::new(1.0, 2.0, 3.0), Vec3::new(-4.0, 0.5, 9.0)] {
                let there = station.local(station.centre() + p);
                assert!((station.global(there) - p).norm() < 1e-12);
            }
        }
    }
}
