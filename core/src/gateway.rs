//! Tidewater from inside (AP-64, E-066), and the seats on rails that carry people through the big
//! stations.
//!
//! **Two places.** Docks and strut do not turn, so nobody weighs anything there; the cylinder turns, and
//! in its shell people weigh nearly what they weigh on the Earth. Each has a plan of its own as in
//! [`crate::inside`]. They meet on the axis at a [`RING`]: whoever floats through it is in the
//! other one from then on, which turns about them.
//!
//! **Axes of the docks**: x along the tubes, z down the strut towards the yard, the origin where the
//! station has its middle. Everything lies in one plane, so the plan is as flat as that of a ship's
//! deck, and the ports are left and right of the tubes. Which way is up is a matter of taste there.
//!
//! **Axes of the cylinder**: x along the axis, away from the docks, y inwards from the ground to the axis,
//! z along the circumference; the origin on the ground at the foot of the middle spoke.
//!
//! **The ground** goes once around the axis ([`crate::country`]): whoever walks on along z comes back from
//! the other side. The plan has it unrolled, the app rolls it up again.
//!
//! **Simplifications**: the rooms in the shell below the park are flat; over their 9 m to both sides the
//! real floor would rise by 0.1 m. Only this one quarter of the shell can be entered, and of the yard the
//! way to it. The houses in the country and the chambers of the yard are to be seen, not to be entered.

use crate::constants::PI;
use crate::country::{COUNTRY, END, PLOT, ROUND};
use crate::inside::{Area, Kind, Plan, Shaft, Thing, What};
use crate::pilot::Attitude;
use crate::station::{BERTHS, CYLINDER, CYLINDER_RATE, TUBES, spoke};
use crate::units::{Et, Radians};
use crate::vec3::Vec3;
use crate::weight::Motion;

/// Radius of the ground in the cylinder, m, as in `app/src/probe3d/tidewater.ts`.
pub const GROUND: f64 = 372.0;
/// Where docks and cylinder meet, height along the station's axis, m.
pub const RING: f64 = 530.0;
/// Height of the middle of the cylinder along the station's axis, m.
const MIDDLE: f64 = (CYLINDER.0 + CYLINDER.1) / 2.0;
/// The way through the ring is a gate like that of a berth, with this number.
pub const RING_GATE: u8 = 48;
/// From here on one sees the other side of the ring: z in the docks, x in the cylinder, m.
pub const NEAR_RING: (f64, f64) = (-300.0, -300.0);
/// It begins to get light and is dark again at these hours, UTC.
const DAY: (f64, f64) = (6.0, 21.0);

/// Floor and height of the ways, m.
const FLOOR: f64 = -1.0;
const HIGH: f64 = 4.0;
/// Half the width of the tubes and of the strut inside, m.
const WIDE: (f64, f64) = (3.4, 2.6);
/// Half the thickness of a wall with a door in it, m.
const WALL: f64 = 0.15;
/// Half the length of the hall at every pair of berths, and of the crossing in the middle, m.
const GATE: f64 = 13.0;
const CROSS: f64 = 9.0;
/// The hall at the last berths ends here, m: the tube is a little longer.
const PORT: f64 = 16.0;

const fn v(x: f64, y: f64, z: f64) -> Vec3 {
    Vec3::new(x, y, z)
}

const fn area(kind: Kind, from: Vec3, to: Vec3, half: f64, high: f64) -> Area {
    Area {
        kind,
        from,
        to,
        half,
        high,
    }
}

const fn thing(what: What, x: f64, y: f64, z: f64, half: (f64, f64)) -> Thing {
    Thing {
        what,
        at: v(x, y, z),
        half,
    }
}

const NOWHERE: Area = area(Kind::Gap, Vec3::ZERO, Vec3::ZERO, 0.0, 0.0);
const NOTHING: Thing = thing(What::Fixed, 0.0, 0.0, 0.0, (0.0, 0.0));

/// Berths first, in their order: the n-th [`Kind::Lock`] is the gate with the number n.
const BERTH_AREAS: usize = 2 * 48;
/// Of every tube: the crossing, and on both sides three halls, three corridors and six gaps.
const TUBE_AREAS: usize = 1 + 2 * 12;
/// Of the strut between two tubes: five corridors and six gaps.
const SPANS: usize = 5;
const SPAN_AREAS: usize = 2 * SPANS + 1;
/// The ring itself, four corridors and five gaps on the way there, and six areas towards the yard.
const DOCK_AREAS: usize = 1 + BERTH_AREAS + 4 * TUBE_AREAS + 3 * SPAN_AREAS + 9 + 6;

/// Position z of tube `t` on the plan, m.
const fn row(t: usize) -> f64 {
    -TUBES[t]
}

/// Corridors from `from` to `to` along z with gaps between and before them.
const fn fill_strut(
    all: &mut [Area; DOCK_AREAS],
    mut n: usize,
    (from, to): (f64, f64),
    parts: usize,
    last: bool,
) -> usize {
    let long = (to - from) / parts as f64;
    let mut k = 0;
    while k < parts {
        let z = from + long * k as f64;
        all[n] = area(
            Kind::Gap,
            v(0.0, FLOOR, z - WALL),
            v(0.0, FLOOR, z + WALL),
            1.9,
            3.4,
        );
        all[n + 1] = area(
            Kind::Corridor,
            v(0.0, FLOOR, z + WALL),
            v(0.0, FLOOR, z + long - WALL),
            WIDE.1,
            HIGH,
        );
        n += 2;
        k += 1;
    }
    if last {
        all[n] = area(
            Kind::Gap,
            v(0.0, FLOOR, to - WALL),
            v(0.0, FLOOR, to + WALL),
            1.9,
            3.4,
        );
        n += 1;
    }
    n
}

#[allow(clippy::too_many_lines)] // One after the other, as one walks
const fn dock_areas() -> [Area; DOCK_AREAS] {
    let mut all = [NOWHERE; DOCK_AREAS];
    let mut n = 0;
    // The ways to the ships
    let mut berth = 0;
    while berth < 48 {
        let z = row(berth / 12);
        // The upper six of a tube lie towards the cylinder.
        let side = if (berth / 6) % 2 == 0 { -1.0 } else { 1.0 };
        let x = BERTHS[berth % 6];
        all[n] = area(
            Kind::Lock,
            v(x, FLOOR, z + side * (WIDE.0 + 2.0 * WALL)),
            v(x, FLOOR, z + side * PORT),
            0.9,
            2.2,
        );
        n += 1;
        berth += 1;
    }
    // The ring, on the axis
    all[n] = area(
        Kind::Lock,
        v(0.0, -1.3, -RING + 6.0),
        v(0.0, -1.3, -RING),
        1.3,
        2.6,
    );
    n += 1;
    berth = 0;
    while berth < 48 {
        let z = row(berth / 12);
        let side = if (berth / 6) % 2 == 0 { -1.0 } else { 1.0 };
        let x = BERTHS[berth % 6];
        all[n] = area(
            Kind::Door,
            v(x, FLOOR, z + side * WIDE.0),
            v(x, FLOOR, z + side * (WIDE.0 + 2.0 * WALL)),
            0.75,
            2.2,
        );
        n += 1;
        berth += 1;
    }
    let mut t = 0;
    while t < 4 {
        let z = row(t);
        all[n] = area(
            Kind::Lobby,
            v(-CROSS, FLOOR, z),
            v(CROSS, FLOOR, z),
            WIDE.0,
            HIGH,
        );
        n += 1;
        let mut s = 0;
        while s < 2 {
            let side = if s == 0 { 1.0 } else { -1.0 };
            let mut at = CROSS;
            let mut k = 0;
            while k < 3 {
                let hall = BERTHS[2 * k];
                let ends = [at, hall - GATE - 2.0 * WALL];
                let mut j = 0;
                while j < 2 {
                    all[n] = area(
                        Kind::Gap,
                        v(side * ends[j], FLOOR, z),
                        v(side * (ends[j] + 2.0 * WALL), FLOOR, z),
                        2.7,
                        3.4,
                    );
                    n += 1;
                    j += 1;
                }
                all[n] = area(
                    Kind::Corridor,
                    v(side * (at + 2.0 * WALL), FLOOR, z),
                    v(side * (hall - GATE - 2.0 * WALL), FLOOR, z),
                    WIDE.0,
                    HIGH,
                );
                all[n + 1] = area(
                    Kind::Gallery,
                    v(side * (hall - GATE), FLOOR, z),
                    v(side * (hall + GATE), FLOOR, z),
                    WIDE.0,
                    HIGH,
                );
                n += 2;
                at = hall + GATE;
                k += 1;
            }
            s += 1;
        }
        if t < 3 {
            n = fill_strut(
                &mut all,
                n,
                (z + WIDE.0 + WALL, row(t + 1) - WIDE.0 - WALL),
                SPANS,
                true,
            );
        }
        t += 1;
    }
    // From the ring, which is narrower, to the first tube …
    let first = n;
    n = fill_strut(
        &mut all,
        n,
        (-RING + 6.0 + WALL, row(0) - WIDE.0 - WALL),
        4,
        true,
    );
    (all[first].half, all[first].high) = (1.2, 2.3);
    // … and from the last one to the yard: its office, and a window on the first chamber.
    let end = row(3) + WIDE.0;
    all[n] = area(
        Kind::Gap,
        v(0.0, FLOOR, end),
        v(0.0, FLOOR, end + 2.0 * WALL),
        1.9,
        3.4,
    );
    all[n + 1] = area(
        Kind::Corridor,
        v(0.0, FLOOR, end + 2.0 * WALL),
        v(0.0, FLOOR, 1_459.0),
        WIDE.1,
        HIGH,
    );
    all[n + 2] = area(
        Kind::Gap,
        v(0.0, FLOOR, 1_459.0),
        v(0.0, FLOOR, 1_459.3),
        1.9,
        3.4,
    );
    all[n + 3] = area(
        Kind::Office,
        v(0.0, FLOOR, 1_459.3),
        v(0.0, FLOOR, 1_500.7),
        8.0,
        4.6,
    );
    all[n + 4] = area(
        Kind::Gap,
        v(0.0, FLOOR, 1_500.7),
        v(0.0, FLOOR, 1_501.0),
        1.9,
        3.4,
    );
    all[n + 5] = area(
        Kind::Gallery,
        v(0.0, FLOOR, 1_501.0),
        v(0.0, FLOOR, 1_580.0),
        WIDE.1,
        HIGH,
    );
    n += 6;
    assert!(n == DOCK_AREAS);
    all
}

/// Of every hall at two berths: suits, freight, a bench, a desk and a cabin; of every crossing plants and
/// benches; in the office of the yard desks.
const DOCK_THINGS: usize = 4 * (6 * 5 + 4) + 11;

const fn dock_things() -> [Thing; DOCK_THINGS] {
    let mut all = [NOTHING; DOCK_THINGS];
    let mut n = 0;
    let mut t = 0;
    while t < 4 {
        let z = row(t);
        let mut k = 0;
        while k < 6 {
            let (x, side) = (BERTHS[k], if k % 2 == 0 { 1.0 } else { -1.0 });
            all[n] = thing(
                What::Suits,
                x + side * 4.6,
                FLOOR,
                z + side * 3.05,
                (2.2, 0.25),
            );
            all[n + 1] = thing(
                What::Crate,
                x - side * 5.2,
                FLOOR,
                z + side * 2.4,
                (1.2, 0.8),
            );
            all[n + 2] = thing(
                What::Bench,
                x - side * 4.4,
                FLOOR,
                z - side * 3.0,
                (1.6, 0.25),
            );
            all[n + 3] = thing(
                What::Console,
                x + side * 4.4,
                FLOOR,
                z - side * 2.9,
                (1.4, 0.4),
            );
            all[n + 4] = crate::rail::in_docks(k, z);
            n += 5;
            k += 1;
        }
        all[n] = thing(What::Planter, 6.0, FLOOR, z + 2.8, (1.8, 0.4));
        all[n + 1] = thing(What::Planter, -6.0, FLOOR, z - 2.8, (1.8, 0.4));
        all[n + 2] = thing(What::Bench, 6.0, FLOOR, z - 3.0, (1.8, 0.25));
        all[n + 3] = thing(What::Counter, -6.0, FLOOR, z + 2.8, (1.8, 0.35));
        n += 4;
        t += 1;
    }
    let mut k = 0;
    while k < 4 {
        let z = 1_466.0 + 9.0 * k as f64;
        all[n] = thing(What::Console, 5.4, FLOOR, z, (0.45, 1.5));
        all[n + 1] = thing(What::Console, -5.4, FLOOR, z, (0.45, 1.5));
        n += 2;
        k += 1;
    }
    all[n] = thing(What::Globe, 0.0, FLOOR, 1_474.0, (1.4, 0.0));
    all[n + 1] = thing(What::Table, 0.0, FLOOR, 1_488.0, (0.7, 0.0));
    all[n + 2] = crate::rail::IN_YARD;
    n += 3;
    assert!(n == DOCK_THINGS);
    all
}

static AREAS: [Area; DOCK_AREAS] = dock_areas();
static THINGS: [Thing; DOCK_THINGS] = dock_things();

/// The four tubes, the strut between them, and the way to the yard.
pub static DOCKS: Plan = Plan {
    areas: &AREAS,
    things: &THINGS,
    lift: None,
    ladder: None,
    helm: None,
    breaches: &[],
    ways: 1,
    country: None,
    port: PORT,
    tower: false,
};

/// Floors of the levels in the shell, from the outermost in, and the ground, m.
const LEVELS: &[f64] = &[-14.0, -9.5, -5.0, 0.0];
/// Middle of their lift on the plan, x, m.
const WELL: f64 = -14.0;
/// Floor of the ways on the axis, m.
const LOFT: f64 = GROUND - 1.3;

const fn on(kind: Kind, x: (f64, f64), y: f64, z: f64, half: f64, high: f64) -> Area {
    area(kind, v(x.0, y, z), v(x.1, y, z), half, high)
}

const fn over(kind: Kind, x: f64, y: f64, z: (f64, f64), half: f64, high: f64) -> Area {
    area(kind, v(x, y, z.0), v(x, y, z.1), half, high)
}

/// Half the width of the corridors in the shell, m.
const HALL: f64 = 1.7;
/// Where a room beside them begins and ends, m from their middle.
const ROOM: (f64, f64) = (HALL + 2.0 * WALL, 9.0);

/// A door from a corridor to the side.
const fn aside(x: f64, y: f64, side: f64) -> Area {
    over(Kind::Door, x, y, (side * HALL, side * ROOM.0), 0.6, 2.1)
}

/// The room behind it.
const fn chamber(kind: Kind, x: f64, y: f64, side: f64, half: f64) -> Area {
    over(kind, x, y, (side * ROOM.0, side * ROOM.1), half, 3.0)
}

/// Lobby and corridor of a level: what is the same on all of them.
const fn lobby(y: f64) -> Area {
    on(Kind::Lobby, (WELL - 4.0, WELL + 4.0), y, 0.0, 3.6, 3.3)
}
const fn sill(y: f64) -> Area {
    on(
        Kind::Gap,
        (WELL + 4.0, WELL + 4.0 + 2.0 * WALL),
        y,
        0.0,
        1.4,
        2.6,
    )
}
const fn hall(y: f64) -> Area {
    on(
        Kind::Corridor,
        (WELL + 4.0 + 2.0 * WALL, 26.0),
        y,
        0.0,
        HALL,
        3.0,
    )
}

/// The foot of a spoke in this row along the axis, so many quarters around it.
const fn spoke_foot(row: f64, quarter: f64) -> Thing {
    let x = 2.0 * PLOT.0 * row;
    thing(What::Spoke, x, 0.0, quarter * ROUND / 4.0, (1.5, 0.0))
}

/// The quarter at the foot of the middle spoke, and the way there along the axis.
pub static QUARTER: Plan = Plan {
    areas: &[
        // The ring, the way along the axis, and the hub over the spoke
        on(
            Kind::Lock,
            (RING - MIDDLE + 6.0, RING - MIDDLE),
            LOFT,
            0.0,
            1.3,
            2.6,
        ),
        on(
            Kind::Gap,
            (RING - MIDDLE + 6.3, RING - MIDDLE + 6.0),
            LOFT,
            0.0,
            1.2,
            2.3,
        ),
        on(Kind::Gallery, (-513.7, -414.1), LOFT, 0.0, 2.6, 3.4),
        on(Kind::Gap, (-414.1, -413.8), LOFT, 0.0, 1.9, 3.36),
        on(Kind::Gallery, (-413.8, -314.2), LOFT, 0.0, 2.6, 3.4),
        on(Kind::Gap, (-314.2, -313.9), LOFT, 0.0, 1.9, 3.36),
        on(Kind::Gallery, (-313.9, -214.3), LOFT, 0.0, 2.6, 3.4),
        on(Kind::Gap, (-214.3, -214.0), LOFT, 0.0, 1.9, 3.36),
        on(Kind::Gallery, (-214.0, -114.4), LOFT, 0.0, 2.6, 3.4),
        on(Kind::Gap, (-114.4, -114.1), LOFT, 0.0, 1.9, 3.36),
        on(Kind::Gallery, (-114.1, -14.5), LOFT, 0.0, 2.6, 3.4),
        on(Kind::Gap, (-14.5, -14.2), LOFT, 0.0, 1.9, 3.36),
        on(Kind::Gallery, (-14.2, 14.2), LOFT, 0.0, 3.4, 3.4),
        // The green ground
        // All of the ground, once around: a little more than that, so that nobody meets an edge.
        on(Kind::Park, (-END, END), 0.0, 0.0, ROUND / 2.0 + 5.0, 60.0),
        // First level below it: where people meet
        lobby(LEVELS[2]),
        sill(LEVELS[2]),
        hall(LEVELS[2]),
        aside(0.0, LEVELS[2], 1.0),
        chamber(Kind::Clinic, 0.0, LEVELS[2], 1.0, 5.0),
        aside(0.0, LEVELS[2], -1.0),
        chamber(Kind::Office, 0.0, LEVELS[2], -1.0, 5.0),
        aside(16.0, LEVELS[2], 1.0),
        chamber(Kind::Hold, 16.0, LEVELS[2], 1.0, 5.0),
        aside(16.0, LEVELS[2], -1.0),
        chamber(Kind::Hold, 16.0, LEVELS[2], -1.0, 5.0),
        on(Kind::Gap, (26.0, 26.3), LEVELS[2], 0.0, 1.4, 2.6),
        on(Kind::Mess, (26.3, 44.3), LEVELS[2], 0.0, 8.0, 3.6),
        // Second: where they live
        lobby(LEVELS[1]),
        sill(LEVELS[1]),
        hall(LEVELS[1]),
        aside(-4.0, LEVELS[1], 1.0),
        chamber(Kind::Quarters, -4.0, LEVELS[1], 1.0, 3.0),
        aside(-4.0, LEVELS[1], -1.0),
        chamber(Kind::Quarters, -4.0, LEVELS[1], -1.0, 3.0),
        aside(4.0, LEVELS[1], 1.0),
        chamber(Kind::Quarters, 4.0, LEVELS[1], 1.0, 3.0),
        aside(4.0, LEVELS[1], -1.0),
        chamber(Kind::Quarters, 4.0, LEVELS[1], -1.0, 3.0),
        aside(12.0, LEVELS[1], 1.0),
        chamber(Kind::Quarters, 12.0, LEVELS[1], 1.0, 3.0),
        aside(12.0, LEVELS[1], -1.0),
        chamber(Kind::Quarters, 12.0, LEVELS[1], -1.0, 3.0),
        aside(20.0, LEVELS[1], 1.0),
        chamber(Kind::Quarters, 20.0, LEVELS[1], 1.0, 3.0),
        aside(20.0, LEVELS[1], -1.0),
        chamber(Kind::Quarters, 20.0, LEVELS[1], -1.0, 3.0),
        on(Kind::Gap, (26.0, 26.3), LEVELS[1], 0.0, 1.4, 2.6),
        on(Kind::Mess, (26.3, 38.3), LEVELS[1], 0.0, 6.0, 3.3),
        // Third and outermost: what keeps them alive
        lobby(LEVELS[0]),
        sill(LEVELS[0]),
        hall(LEVELS[0]),
        aside(2.0, LEVELS[0], 1.0),
        chamber(Kind::Garden, 2.0, LEVELS[0], 1.0, 8.0),
        aside(2.0, LEVELS[0], -1.0),
        chamber(Kind::Garden, 2.0, LEVELS[0], -1.0, 8.0),
        aside(18.0, LEVELS[0], 1.0),
        chamber(Kind::Hold, 18.0, LEVELS[0], 1.0, 5.0),
        aside(18.0, LEVELS[0], -1.0),
        chamber(Kind::Hold, 18.0, LEVELS[0], -1.0, 5.0),
    ],
    things: &[
        // On the axis
        thing(What::Bench, 9.0, LOFT, 3.0, (1.6, 0.25)),
        thing(What::Bench, -9.0, LOFT, -3.0, (1.6, 0.25)),
        thing(What::Planter, 9.0, LOFT, -2.9, (1.8, 0.4)),
        thing(What::Planter, -9.0, LOFT, 2.9, (1.8, 0.4)),
        // In the park: the foot of the spoke, woods at the edge, a place with tables
        thing(What::Spoke, 0.0, 0.0, 0.0, (1.5, 0.0)),
        crate::rail::IN_CYLINDER[0],
        crate::rail::IN_CYLINDER[1],
        // The other spokes; those on the far side stand where z begins anew, so on both sides of it.
        spoke_foot(-1.0, 0.0),
        spoke_foot(1.0, 0.0),
        spoke_foot(-1.0, 1.0),
        spoke_foot(0.0, 1.0),
        spoke_foot(1.0, 1.0),
        spoke_foot(-1.0, -1.0),
        spoke_foot(0.0, -1.0),
        spoke_foot(1.0, -1.0),
        spoke_foot(-1.0, 2.0),
        spoke_foot(0.0, 2.0),
        spoke_foot(1.0, 2.0),
        spoke_foot(-1.0, -2.0),
        spoke_foot(0.0, -2.0),
        spoke_foot(1.0, -2.0),
        thing(What::Tree, 9.0, 0.0, 9.0, (0.35, 0.0)),
        thing(What::Tree, 13.5, 0.0, 15.0, (0.35, 0.0)),
        thing(What::Tree, 6.0, 0.0, 17.5, (0.35, 0.0)),
        thing(What::Tree, 20.0, 0.0, 21.0, (0.35, 0.0)),
        thing(What::Tree, 12.0, 0.0, 26.0, (0.35, 0.0)),
        thing(What::Tree, 27.0, 0.0, 13.0, (0.35, 0.0)),
        thing(What::Tree, 33.0, 0.0, 6.0, (0.35, 0.0)),
        thing(What::Tree, 22.0, 0.0, 31.0, (0.35, 0.0)),
        thing(What::Tree, -3.0, 0.0, 30.0, (0.35, 0.0)),
        thing(What::Tree, -14.0, 0.0, 27.0, (0.35, 0.0)),
        thing(What::Tree, -25.0, 0.0, 22.0, (0.35, 0.0)),
        thing(What::Tree, -33.0, 0.0, 11.0, (0.35, 0.0)),
        thing(What::Tree, -36.0, 0.0, -4.0, (0.35, 0.0)),
        thing(What::Tree, -29.0, 0.0, -17.0, (0.35, 0.0)),
        thing(What::Tree, -20.0, 0.0, -27.0, (0.35, 0.0)),
        thing(What::Tree, -7.0, 0.0, -33.0, (0.35, 0.0)),
        thing(What::Tree, 8.0, 0.0, -35.0, (0.35, 0.0)),
        thing(What::Tree, 23.0, 0.0, -29.0, (0.35, 0.0)),
        thing(What::Tree, 34.0, 0.0, -12.0, (0.35, 0.0)),
        thing(What::Tree, 10.0, 0.0, -9.5, (0.35, 0.0)),
        thing(What::Bench, 6.0, 0.0, 3.6, (1.4, 0.3)),
        thing(What::Bench, 6.0, 0.0, -3.6, (1.4, 0.3)),
        thing(What::Bench, 22.0, 0.0, 3.0, (1.4, 0.3)),
        thing(What::Bench, 22.0, 0.0, -3.0, (1.4, 0.3)),
        thing(What::Bench, -3.0, 0.0, 19.0, (0.3, 1.4)),
        thing(What::Bench, 3.0, 0.0, -21.0, (0.3, 1.4)),
        thing(What::Planter, -8.0, 0.0, 4.6, (1.8, 0.5)),
        thing(What::Planter, -8.0, 0.0, -4.6, (1.8, 0.5)),
        thing(What::Table, 15.0, 0.0, -14.0, (0.6, 0.0)),
        thing(What::Table, 19.0, 0.0, -17.0, (0.6, 0.0)),
        thing(What::Table, 14.0, 0.0, -19.0, (0.6, 0.0)),
        thing(What::Table, 20.0, 0.0, -11.5, (0.6, 0.0)),
        thing(What::Counter, 25.0, 0.0, -19.0, (0.4, 2.4)),
        // First level
        thing(What::Planter, WELL - 2.6, LEVELS[2], 2.9, (1.0, 0.4)),
        thing(What::Planter, WELL - 2.6, LEVELS[2], -2.9, (1.0, 0.4)),
        thing(What::Bunk, -3.0, LEVELS[2], 8.3, (1.0, 0.45)),
        thing(What::Bunk, 3.0, LEVELS[2], 8.3, (1.0, 0.45)),
        thing(What::Console, 4.4, LEVELS[2], 4.6, (0.4, 1.2)),
        thing(What::Console, -2.4, LEVELS[2], -7.0, (1.4, 0.4)),
        thing(What::Console, 2.4, LEVELS[2], -7.0, (1.4, 0.4)),
        thing(What::Table, 3.0, LEVELS[2], -4.0, (0.55, 0.0)),
        thing(What::Crate, 12.8, LEVELS[2], 7.6, (1.2, 0.9)),
        thing(What::Crate, 19.2, LEVELS[2], 7.6, (1.2, 0.9)),
        thing(What::Counter, 16.0, LEVELS[2], -7.6, (2.4, 0.4)),
        thing(What::Crate, 12.4, LEVELS[2], -4.0, (0.9, 0.9)),
        thing(What::Counter, 43.4, LEVELS[2], 0.0, (0.4, 3.0)),
        thing(What::Table, 30.0, LEVELS[2], 4.6, (0.6, 0.0)),
        thing(What::Table, 30.0, LEVELS[2], -4.6, (0.6, 0.0)),
        thing(What::Table, 35.4, LEVELS[2], 4.6, (0.6, 0.0)),
        thing(What::Table, 35.4, LEVELS[2], -4.6, (0.6, 0.0)),
        thing(What::Table, 35.4, LEVELS[2], 0.0, (0.6, 0.0)),
        thing(What::Planter, 40.4, LEVELS[2], 6.8, (1.6, 0.45)),
        thing(What::Planter, 40.4, LEVELS[2], -6.8, (1.6, 0.45)),
        // Second level: the same in all cabins
        thing(What::Bunk, -5.6, LEVELS[1], 8.4, (1.0, 0.45)),
        thing(What::Table, -2.2, LEVELS[1], 5.6, (0.45, 0.0)),
        thing(What::Bunk, -2.4, LEVELS[1], -8.4, (1.0, 0.45)),
        thing(What::Table, -5.8, LEVELS[1], -5.6, (0.45, 0.0)),
        thing(What::Bunk, 2.4, LEVELS[1], 8.4, (1.0, 0.45)),
        thing(What::Table, 5.8, LEVELS[1], 5.6, (0.45, 0.0)),
        thing(What::Bunk, 5.6, LEVELS[1], -8.4, (1.0, 0.45)),
        thing(What::Table, 2.2, LEVELS[1], -5.6, (0.45, 0.0)),
        thing(What::Bunk, 10.4, LEVELS[1], 8.4, (1.0, 0.45)),
        thing(What::Table, 13.8, LEVELS[1], 5.6, (0.45, 0.0)),
        thing(What::Bunk, 13.6, LEVELS[1], -8.4, (1.0, 0.45)),
        thing(What::Table, 10.2, LEVELS[1], -5.6, (0.45, 0.0)),
        thing(What::Bunk, 18.4, LEVELS[1], 8.4, (1.0, 0.45)),
        thing(What::Table, 21.8, LEVELS[1], 5.6, (0.45, 0.0)),
        thing(What::Bunk, 21.6, LEVELS[1], -8.4, (1.0, 0.45)),
        thing(What::Table, 18.2, LEVELS[1], -5.6, (0.45, 0.0)),
        thing(What::Bench, 32.0, LEVELS[1], 5.5, (1.8, 0.3)),
        thing(What::Bench, 32.0, LEVELS[1], -5.5, (1.8, 0.3)),
        thing(What::Table, 32.0, LEVELS[1], 0.0, (0.7, 0.0)),
        thing(What::Planter, 37.4, LEVELS[1], 3.4, (0.45, 1.6)),
        thing(What::Planter, 37.4, LEVELS[1], -3.4, (0.45, 1.6)),
        // Third level: beds of vegetables, tanks
        thing(What::Planter, -2.6, LEVELS[0], 7.8, (2.6, 0.5)),
        thing(What::Planter, 5.6, LEVELS[0], 7.8, (2.6, 0.5)),
        thing(What::Planter, -2.6, LEVELS[0], 4.9, (2.6, 0.5)),
        thing(What::Planter, 6.6, LEVELS[0], 4.9, (2.6, 0.5)),
        thing(What::Planter, -2.6, LEVELS[0], -7.8, (2.6, 0.5)),
        thing(What::Planter, 5.6, LEVELS[0], -7.8, (2.6, 0.5)),
        thing(What::Planter, -2.6, LEVELS[0], -4.9, (2.6, 0.5)),
        thing(What::Planter, 6.6, LEVELS[0], -4.9, (2.6, 0.5)),
        thing(What::Crate, 15.0, LEVELS[0], 7.6, (1.0, 0.9)),
        thing(What::Crate, 21.0, LEVELS[0], 7.6, (1.0, 0.9)),
        thing(What::Console, 18.0, LEVELS[0], -8.0, (1.6, 0.4)),
        thing(What::Crate, 21.0, LEVELS[0], -5.0, (0.7, 0.9)),
    ],
    lift: Some(Shaft {
        at: v(WELL, 0.0, 0.0),
        radius: 1.2,
        stops: LEVELS,
        end: 3.0,
    }),
    ladder: None,
    helm: None,
    breaches: &[],
    ways: 1,
    country: Some(&COUNTRY),
    port: 0.0,
    tower: false,
};

/// How the axes of the docks lie in those of the station.
#[must_use]
pub fn docks_turn() -> Attitude {
    Attitude::about(v(1.0, 0.0, 0.0), PI / 2.0)
}

/// Where the axes of the quarter are in those of the station when the cylinder has turned by `angle`:
/// origin and attitude.
#[must_use]
pub fn quarter_axes(angle: Radians) -> (Vec3, Attitude) {
    let turn = Attitude::about(v(0.0, 1.0, 0.0), angle.0);
    let own = Attitude::about(v(0.0, 0.0, 1.0), PI / 2.0);
    (
        v(0.0, MIDDLE, 0.0) + spoke(angle.0) * GROUND,
        turn.times(own),
    )
}

/// The same in the axes of the docks.
#[must_use]
pub fn quarter_from_docks(angle: Radians) -> (Vec3, Attitude) {
    let (at, turn) = quarter_axes(angle);
    let back = docks_turn().inverse();
    (back.apply(at), back.times(turn))
}

/// How bright the tube on the axis shines, 0 at night to 1 by day: the people in the cylinder keep the hours
/// of the Earth, and it takes an hour to get light and dark.
#[must_use]
pub fn daylight(now: Et) -> f64 {
    // J2000 was at noon.
    let day = now.0 / 86_400.0 + 0.5;
    let hour = 24.0 * (day - day.floor());
    let k = (hour - DAY.0).min(DAY.1 - hour).clamp(0.0, 1.0);
    k * k * (3.0 - 2.0 * k)
}

/// How the walls of the cylinder move.
#[must_use]
pub const fn quarter_motion() -> Motion {
    Motion {
        push: Vec3::ZERO,
        rate: v(CYLINDER_RATE, 0.0, 0.0),
        spin: Vec3::ZERO,
        arm: v(0.0, -GROUND, 0.0),
        unrolled: true,
    }
}
