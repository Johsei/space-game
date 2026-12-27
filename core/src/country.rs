//! The country in Tidewater's cylinder (AP-69): villages, woods, lakes and fields on the inside of a drum,
//! 990 m long and once around the axis, all of it to be walked through.
//!
//! **Axes**: those of the cylinder in [`crate::gateway`], unrolled: x along the axis, z along the ground, so
//! that z and z + [`ROUND`] are the same place. The app rolls the picture up again.
//!
//! **Where things stand** is made up once, when this is compiled: from a chart of plots ([`CHART`]), the
//! ways between them, and a seeded generator. Nothing here changes while the game runs, so everybody sees
//! the same trees.

use crate::constants::PI;
use crate::gateway::GROUND;
use crate::inside::{Thing, What};
use crate::vec3::Vec3;

/// Once around on the ground, m.
pub const ROUND: f64 = 2.0 * PI * GROUND;
/// So far from the middle one can walk along the axis, m: up to the panes at the ends.
pub const END: f64 = 494.0;
/// Between the ways around the axis, and between those along it, m.
pub const PLOT: (f64, f64) = (165.0, ROUND / ROWS as f64);
/// Plots along the axis and around it.
const COLUMNS: usize = 6;
const ROWS: usize = 12;
/// Every other way around, and every third one along the axis, leads to the foot of a spoke.
const SPOKES: (i32, i32) = (2, 3);
/// Paved ground around the spokes, m.
pub const PLAZA: f64 = 6.6;
/// Around the middle spoke the park is laid out by hand, m.
pub const PARK: f64 = 44.0;

/// What a plot is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ground {
    /// Grass with a few trees and a place to sit.
    Meadow,
    /// Houses around their gardens.
    Village,
    /// Trees, close together.
    Wood,
    /// Water, with trees at its shore.
    Lake,
    /// Fruit trees in rows.
    Orchard,
    /// Crops in strips, and a barn.
    Field,
}

/// Every row goes along the axis, the first one begins at the park; the park itself is where the first and
/// the last row meet the middle.
const CHART: [&[u8; COLUMNS]; ROWS] = [
    b"OVMLVW", b"VWFOWV", b"LVOVMF", b"WMVWLO", b"FVLOVW", b"OWVMFV", b"VLMVWO", b"WVOFVL",
    b"MFWVOV", b"VOLWVM", b"WVFMOV", b"LWVMVF",
];

/// What the plot in this column and row is.
#[must_use]
pub const fn ground(column: usize, row: usize) -> Ground {
    match CHART[row % ROWS][column % COLUMNS] {
        b'V' => Ground::Village,
        b'W' => Ground::Wood,
        b'L' => Ground::Lake,
        b'O' => Ground::Orchard,
        b'F' => Ground::Field,
        _ => Ground::Meadow,
    }
}

/// A way, once around the axis or from one end to the other.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Way {
    /// Around the axis, or along it.
    pub around: bool,
    /// Its middle on the other axis, m …
    pub at: f64,
    /// … how far it winds to both sides, m …
    pub sway: f64,
    /// … and how long one of its waves is, m.
    pub wave: f64,
    /// Half its width, m.
    pub half: f64,
}

/// Number of ways around the axis and along it.
pub const WAYS: (usize, usize) = (7, ROWS);

/// Way `n` around the axis, from the end towards the docks on.
#[must_use]
pub const fn around(n: usize) -> Way {
    let k = n as i32 - 3;
    let end = k == 3 || k == -3;
    let winds = !end && k % SPOKES.0 != 0;
    Way {
        around: true,
        at: if end {
            487.0 * (k / 3) as f64
        } else {
            PLOT.0 * k as f64
        },
        sway: if winds { 14.0 } else { 0.0 },
        wave: ROUND / if k < 0 { 5.0 } else { 4.0 },
        half: if end {
            3.0
        } else if winds {
            1.3
        } else {
            1.6
        },
    }
}

/// Way `n` along the axis; the first one leads through the park.
#[must_use]
pub const fn along(n: usize) -> Way {
    let winds = n as i32 % SPOKES.1 != 0;
    let z = PLOT.1 * n as f64;
    Way {
        around: false,
        at: if n * 2 > ROWS { z - ROUND } else { z },
        sway: if winds { 9.0 } else { 0.0 },
        wave: if n.is_multiple_of(2) { 330.0 } else { 247.5 },
        half: if winds { 1.2 } else { 1.6 },
    }
}

const fn floor(x: f64) -> f64 {
    #[allow(clippy::cast_possible_truncation)] // Metres in a cylinder
    let whole = x as i64 as f64;
    if whole > x { whole - 1.0 } else { whole }
}

const fn root(x: f64) -> f64 {
    let mut r = if x > 1.0 { x } else { 1.0 };
    let mut n = 0;
    while n < 24 {
        r = 0.5 * (r + x / r);
        n += 1;
    }
    r
}

impl Way {
    /// Where its middle is on the other axis, m, this far along it: arcs one after the other, left and
    /// right, which join smoothly.
    #[must_use]
    pub const fn middle(&self, along: f64) -> f64 {
        let u = along / self.wave;
        let u = u - floor(u);
        let bow = if u < 0.5 {
            16.0 * u * (0.5 - u)
        } else {
            16.0 * (u - 0.5) * (u - 1.0)
        };
        self.at + self.sway * bow
    }
}

/// The same place with z between −[`ROUND`]/2 and [`ROUND`]/2.
#[must_use]
pub const fn once(z: f64) -> f64 {
    z - ROUND * floor(z / ROUND + 0.5)
}

/// How far it is from a place to the edge of the nearest paved ground, m; less than nothing on it.
#[must_use]
pub const fn off_way(x: f64, z: f64) -> f64 {
    let mut off = f64::INFINITY;
    let mut n = 0;
    while n < WAYS.0 {
        let w = around(n);
        off = off.min((x - w.middle(z)).abs() - w.half);
        n += 1;
    }
    n = 0;
    while n < WAYS.1 {
        let w = along(n);
        off = off.min(once(z - w.middle(x)).abs() - w.half);
        n += 1;
    }
    off.min(from_spoke(x, z) - PLAZA)
}

/// How far it is from a place to the middle of the nearest spoke, m.
const fn from_spoke(x: f64, z: f64) -> f64 {
    let (step_x, step_z) = (PLOT.0 * SPOKES.0 as f64, PLOT.1 * SPOKES.1 as f64);
    let (x, z) = (x / step_x, z / step_z);
    let n = floor(x + 0.5);
    let n = if n > 1.0 {
        1.0
    } else if n < -1.0 {
        -1.0
    } else {
        n
    };
    let (dx, dz) = ((x - n) * step_x, (z - floor(z + 0.5)) * step_z);
    root(dx * dx + dz * dz)
}

/// A thing in few bytes: there are more than a thousand.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
struct Small {
    what: What,
    /// Middle and halves, dm.
    x: i16,
    z: i16,
    half: (u8, u8),
}

const NOTHING: Small = Small {
    what: What::Tree,
    x: 0,
    z: 0,
    half: (0, 0),
};

/// All plots with what stands on them, one after the other.
#[derive(Debug, PartialEq, Eq)]
pub struct Country {
    things: [Small; MOST],
    /// Where the things of a plot begin; the last one is their number.
    from: [u16; COLUMNS * ROWS + 1],
}

/// Room for so many things.
const MOST: usize = 3600;

/// What stands on the plots.
pub static COUNTRY: Country = lay_out();

/// The next number between 0 and 1.
const fn roll(seed: &mut u64) -> f64 {
    let (next, r) = crate::rng::toss(*seed);
    *seed = next;
    r
}

struct Plotter {
    all: Country,
    count: usize,
    /// Where the plot begins that is being laid out.
    first: usize,
    corner: (f64, f64),
}

impl Plotter {
    /// Puts something down at `x`, `z` from the corner of the plot, with `gap` around it, if there is room.
    const fn put(&mut self, what: What, (x, z): (f64, f64), half: (f64, f64), gap: f64) -> bool {
        let (x, z) = (self.corner.0 + x, once(self.corner.1 + z));
        let size = half.0.max(half.1);
        let bench = matches!(what, What::Bench);
        let ways = if bench { 0.2 } else { 0.8 };
        let far = root(x * x + z * z);
        if off_way(x, z) < size + ways || far < PARK + size || x.abs() > 482.0 - size {
            return false;
        }
        let mut n = self.first;
        while n < self.count {
            let t = self.all.things[n].thing();
            let wide = t.half.0.max(t.half.1);
            let (dx, dz) = (x - t.at.x, once(z - t.at.z));
            // Water may join water.
            let room = if matches!((what, t.what), (What::Water, What::Water)) {
                0.0
            } else {
                wide + size + gap
            };
            if dx * dx + dz * dz < room * room {
                return false;
            }
            n += 1;
        }
        #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
        // Decimetres in the cylinder
        let small = Small {
            what,
            x: (x * 10.0) as i16,
            z: (z * 10.0) as i16,
            half: ((half.0 * 10.0) as u8, (half.1 * 10.0) as u8),
        };
        self.all.things[self.count] = small;
        self.count += 1;
        true
    }

    /// Scatters up to `n` trees.
    const fn trees(&mut self, seed: &mut u64, n: usize, gap: f64) {
        let mut k = 0;
        while k < n {
            let at = (roll(seed) * PLOT.0, roll(seed) * PLOT.1);
            self.put(What::Tree, at, (0.3, 0.0), gap);
            k += 1;
        }
    }

    const fn village(&mut self, seed: &mut u64) {
        let mut n = 0;
        while n < 15 {
            let (i, j) = ((n % 3) as f64, (n / 3) as f64);
            let at = (
                32.0 + 50.0 * i + 14.0 * (roll(seed) - 0.5),
                24.0 + 36.0 * j + 8.0 * (roll(seed) - 0.5),
            );
            let half = (4.0 + 3.0 * roll(seed), 4.0 + 4.0 * roll(seed));
            // The middle is a green.
            if n != 7 && self.put(What::House, at, half, 4.0) {
                let side = if roll(seed) < 0.5 { 1.0 } else { -1.0 };
                let bed = (at.0 + side * (half.0 + 2.6), at.1);
                self.put(What::Planter, bed, (0.5, 2.2), -2.0);
            }
            n += 1;
        }
        self.put(What::Table, (78.0, 92.0), (0.6, 0.0), 1.5);
        self.put(What::Table, (85.0, 99.0), (0.6, 0.0), 1.5);
        self.put(What::Bench, (82.0, 86.0), (1.4, 0.3), 1.0);
        self.trees(seed, 26, 1.5);
    }

    const fn lake(&mut self, seed: &mut u64) {
        let (x, z) = (74.0 + 16.0 * roll(seed), 86.0 + 22.0 * roll(seed));
        let r = 19.0 + 5.0 * roll(seed);
        self.put(What::Water, (x, z), (r, 0.0), 0.0);
        let lean = 20.0 * (roll(seed) - 0.5);
        self.put(What::Water, (x + lean, z + 0.95 * r), (0.8 * r, 0.0), 0.0);
        self.put(What::Water, (x - lean, z - 0.95 * r), (0.72 * r, 0.0), 0.0);
        self.put(
            What::Water,
            (x - 1.4 * lean, z - 1.7 * r),
            (0.45 * r, 0.0),
            0.0,
        );
        self.put(What::Bench, (x + r + 3.2, z - 4.0), (0.3, 1.4), 0.6);
        self.put(What::Bench, (x + r + 3.2, z + 3.0), (0.3, 1.4), 0.6);
        self.put(What::Bench, (x - r - 3.2, z + 1.0), (0.3, 1.4), 0.6);
        self.trees(seed, 34, 2.5);
    }

    const fn orchard(&mut self, seed: &mut u64) {
        let mut n = 0;
        while n < 54 {
            let (i, j) = ((n % 6) as f64, (n / 6) as f64);
            if roll(seed) < 0.93 {
                self.put(
                    What::Tree,
                    (40.0 + 17.0 * i, 26.0 + 18.0 * j),
                    (0.2, 0.0),
                    0.5,
                );
            }
            n += 1;
        }
        self.put(What::Bench, (31.0, 98.0), (0.3, 1.4), 0.5);
    }

    const fn field(&mut self, seed: &mut u64) {
        self.put(
            What::House,
            (124.0, 40.0 + 100.0 * roll(seed)),
            (7.0, 11.0),
            2.0,
        );
        let mut n = 0;
        while n < 9 {
            self.put(What::Tree, (22.0, 24.0 + 18.0 * n as f64), (0.3, 0.0), 1.0);
            n += 1;
        }
    }

    const fn meadow(&mut self, seed: &mut u64) {
        self.put(What::Table, (70.0, 80.0), (0.6, 0.0), 1.5);
        self.put(What::Table, (77.0, 86.0), (0.6, 0.0), 1.5);
        self.put(What::Bench, (92.0, 110.0), (1.4, 0.3), 1.0);
        self.trees(seed, 16, 6.0);
    }

    /// Benches at the ways around the axis that begin a plot, and where they pass a spoke.
    const fn rest(&mut self, column: usize) {
        let way = around(column);
        let mut n = 0;
        while n < 3 {
            let z = PLOT.1 * (0.2 + 0.3 * n as f64);
            let x = way.middle(self.corner.1 + z) + way.half + 0.6 - self.corner.0;
            if x > 1.0 {
                self.put(What::Bench, (x, z), (0.3, 1.4), 0.4);
            }
            n += 1;
        }
    }
}

const fn lay_out() -> Country {
    let mut p = Plotter {
        all: Country {
            things: [NOTHING; MOST],
            from: [0; COLUMNS * ROWS + 1],
        },
        count: 0,
        first: 0,
        corner: (0.0, 0.0),
    };
    let mut n = 0;
    while n < COLUMNS * ROWS {
        let (column, row) = (n % COLUMNS, n / COLUMNS);
        let mut seed = 6_900 + 31 * n as u64;
        p.first = p.count;
        #[allow(clippy::cast_possible_truncation)] // Less than MOST
        {
            p.all.from[n] = p.count as u16;
        }
        p.corner = (PLOT.0 * (column as f64 - 3.0), PLOT.1 * row as f64);
        p.rest(column);
        match ground(column, row) {
            Ground::Village => p.village(&mut seed),
            Ground::Wood => p.trees(&mut seed, 64, 4.0),
            Ground::Lake => p.lake(&mut seed),
            Ground::Orchard => p.orchard(&mut seed),
            Ground::Field => p.field(&mut seed),
            Ground::Meadow => p.meadow(&mut seed),
        }
        n += 1;
    }
    #[allow(clippy::cast_possible_truncation)] // Less than MOST
    {
        p.all.from[n] = p.count as u16;
    }
    p.all
}

impl Small {
    const fn thing(self) -> Thing {
        Thing {
            what: self.what,
            at: Vec3::new(self.x as f64 / 10.0, 0.0, self.z as f64 / 10.0),
            half: (self.half.0 as f64 / 10.0, self.half.1 as f64 / 10.0),
        }
    }
}

impl Country {
    /// Everything that stands there, each thing once.
    pub fn all(&self) -> impl Iterator<Item = Thing> {
        let count = usize::from(self.from[COLUMNS * ROWS]);
        self.things[..count].iter().map(|t| t.thing())
    }

    /// What stands on or touches a piece of ground, at the z that is nearest to it. People ask this many
    /// times a step, so it only looks at the plots there, and counts in decimetres until something fits.
    pub fn near(&self, low: (f64, f64), high: (f64, f64)) -> impl Iterator<Item = Thing> {
        #[allow(clippy::cast_possible_truncation)] // A few
        let plot = |x: f64, long: f64| floor(x / long) as i32;
        #[allow(clippy::cast_possible_truncation, clippy::cast_possible_wrap)] // Six and twelve
        let (last, rows) = (COLUMNS as i32 - 1, ROWS as i32);
        let column = |x: f64| (plot(x, PLOT.0) + 3).clamp(0, last);
        let columns = column(low.0)..=column(high.0);
        #[allow(clippy::cast_possible_truncation)] // Decimetres
        let dm = |x: f64| floor(x * 10.0) as i32;
        let (west, east) = (dm(low.0), dm(high.0) + 1);
        (plot(low.1, PLOT.1)..=plot(high.1, PLOT.1)).flat_map(move |unrolled| {
            let row = unrolled.rem_euclid(rows);
            // The second half of the rows lies at negative z.
            let turns = unrolled.div_euclid(rows) + i32::from(2 * row >= rows);
            let shift = ROUND * f64::from(turns);
            let (south, north) = (dm(low.1 - shift), dm(high.1 - shift) + 1);
            columns.clone().flat_map(move |c| {
                #[allow(clippy::cast_sign_loss)] // Clamped
                let n = COLUMNS * row as usize + c as usize;
                let (from, to) = (usize::from(self.from[n]), usize::from(self.from[n + 1]));
                let there = move |t: &&Small| {
                    let (x, z) = (i32::from(t.x), i32::from(t.z));
                    let (hx, hz) = (i32::from(t.half.0), i32::from(t.half.1));
                    let hz = if t.half.1 == 0 { hx } else { hz };
                    x + hx >= west && x - hx <= east && z + hz >= south && z - hz <= north
                };
                self.things[from..to].iter().filter(there).map(move |t| {
                    let mut t = t.thing();
                    t.at.z += shift;
                    t
                })
            })
        })
    }
}
