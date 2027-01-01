//! What is left of hits on a hull (E-078): one short list of scars for every ship, the same for all
//! who look at it, from outside and from inside.
//!
//! Scars are in body axes (x nose, y up, z right). Those that touch grow together, and when a list
//! is full the two closest ones do: it never gets longer than [`MOST`], and nothing that was hit
//! looks whole again. Repairs close the biggest ones first, by as much as the hull gets back.
//!
//! **Simplifications**: a scar is round; the hull between two scars does not bend; what has been
//! torn off has no weight.

use crate::class::Ball;
use crate::inside::{Gash, Plan};
use crate::scenery::STATIONS;
use crate::vec3::Vec3;

/// Most scars of a ship.
pub const MOST: usize = 24;
/// No scar gets wider than this, m: then there is no hull left that could tear.
pub const WIDEST: f64 = 4.5;
/// Plate that only has marks is worn through when they have grown this wide, m.
pub const WORN: f64 = 0.55;
/// Seconds before the start at which everything kept from earlier happened: it is cold.
pub const COLD: f64 = -1000.0;
/// The crews of stations and civil vessels close a scar so long after it was made, s.
pub const MENDED: f64 = 1200.0;
/// So far a round goes on through what lies between the hull and a room, m.
const THROUGH: f64 = 10.0;
/// So far a warhead tears open what is behind the hull, m, and twice its radius.
const BLOWN: f64 = 2.0;
/// The hull loses this much to heat before it shows.
const SINGED: f64 = 0.01;

/// What kind of scar.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mark {
    /// A round was stopped by the plate.
    Pock,
    /// Something went through.
    Hole,
    /// A warhead has torn the hull open.
    Crater,
    /// The hull has run into something.
    Dent,
    /// Hot gas has eaten at it.
    Burn,
}

impl Mark {
    /// All of them.
    pub const ALL: [Self; 5] = [Self::Pock, Self::Hole, Self::Crater, Self::Dent, Self::Burn];

    /// Whether one can see through the plate.
    #[must_use]
    pub const fn open(self) -> bool {
        matches!(self, Self::Hole | Self::Crater)
    }

    /// Whether two of them become one.
    fn joins(self, o: Self) -> bool {
        let shot = |m: Self| !matches!(m, Self::Dent | Self::Burn);
        self == o || shot(self) && shot(o)
    }
}

/// A scar.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Scar {
    /// What kind.
    pub mark: Mark,
    /// Where on the hull, m.
    pub at: Vec3,
    /// Which way went what made it, length 1: outwards where it came out again.
    pub way: Vec3,
    /// Radius, m.
    pub size: f64,
    /// When it was hit last, s since the start.
    pub since: f64,
}

impl Scar {
    fn area(&self) -> f64 {
        self.size * self.size
    }

    /// Where it is open into a room of a ship with this plan: a round goes on until there, a
    /// warhead only tears what is close.
    #[must_use]
    pub fn gash(&self, plan: &Plan) -> Option<Gash> {
        let far = match self.mark {
            Mark::Hole => THROUGH,
            Mark::Crater => BLOWN + 2.0 * self.size,
            _ => return None,
        };
        // What went out again came from the room.
        let in_or_out = [self.way, self.way * -1.0];
        in_or_out
            .into_iter()
            .find_map(|way| plan.pierced(self.at, way, far))
    }

    /// Two become one that is as large as both.
    fn join(&self, o: &Self) -> Self {
        let (a, b) = (self.area(), o.area());
        let part = b / (a + b);
        let way = self.way * (1.0 - part) + o.way * part;
        let size = (a + b).sqrt().min(WIDEST);
        let mark = match (self.mark, o.mark) {
            (Mark::Dent | Mark::Burn, _) => self.mark,
            (Mark::Crater, _) | (_, Mark::Crater) => Mark::Crater,
            (Mark::Hole, _) | (_, Mark::Hole) => Mark::Hole,
            _ if size > WORN => Mark::Hole,
            _ => Mark::Pock,
        };
        Self {
            mark,
            at: self.at + (o.at - self.at) * part,
            way: if way.norm() > 0.1 {
                way / way.norm()
            } else {
                self.way
            },
            size,
            since: self.since.max(o.since),
        }
    }
}

/// The scars of a ship.
#[derive(Clone, Debug, PartialEq)]
pub struct Torn {
    /// Its number.
    pub of: u32,
    /// The scars.
    pub scars: Vec<Scar>,
    /// [`Wear::version`] when this changed last.
    pub version: u32,
    /// The hull when it was looked at last.
    hull: f64,
    /// Lost to heat and not shown yet.
    singed: f64,
}

/// The scars of all ships.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Wear {
    /// Ships that have been hit.
    pub all: Vec<Torn>,
    /// Counts the changes.
    pub version: u32,
}

impl Wear {
    /// The scars of a ship.
    #[must_use]
    pub fn of(&self, id: u32) -> &[Scar] {
        let torn = self.all.iter().find(|t| t.of == id);
        torn.map_or(&[], |t| &t.scars)
    }

    /// All hulls are as new.
    pub fn clear(&mut self) {
        self.all.clear();
        self.version += 1;
    }

    fn torn(&mut self, id: u32, hull: f64) -> &mut Torn {
        let i = self.all.iter().position(|t| t.of == id);
        let i = i.unwrap_or_else(|| {
            self.all.push(Torn {
                of: id,
                scars: Vec::new(),
                version: 0,
                hull,
                singed: 0.0,
            });
            self.all.len() - 1
        });
        &mut self.all[i]
    }

    /// Puts all scars of a ship as they are known to be; its hull is like this now.
    pub fn set(&mut self, id: u32, hull: f64, scars: Vec<Scar>) {
        self.version += 1;
        let version = self.version;
        let t = self.torn(id, hull);
        (t.scars, t.hull, t.version) = (scars, hull, version);
    }

    /// One more.
    pub(crate) fn add(&mut self, id: u32, hull: f64, new: Scar) {
        self.version += 1;
        let version = self.version;
        let t = self.torn(id, hull);
        t.version = version;
        let all = &mut t.scars;
        let touches =
            |s: &Scar| s.mark.joins(new.mark) && (s.at - new.at).norm() < s.size.max(new.size);
        if let Some(s) = all.iter_mut().find(|s| touches(s)) {
            *s = s.join(&new);
            return;
        }
        all.push(new);
        if all.len() <= MOST {
            return;
        }
        let pairs = (0..all.len()).flat_map(|i| (0..i).map(move |j| (i, j)));
        let gap = |&(i, j): &(usize, usize)| (all[i].at - all[j].at).norm();
        let close = pairs
            .filter(|&(i, j)| all[i].mark.joins(all[j].mark))
            .min_by(|x, y| gap(x).total_cmp(&gap(y)));
        if id >= STATIONS && close.is_none_or(|p| gap(&p) > 3.0 * WIDEST) {
            // So large that they are far apart: one of the smallest goes instead.
            let small = (0..all.len()).min_by(|&i, &j| all[i].size.total_cmp(&all[j].size));
            all.remove(small.unwrap_or(0));
            return;
        }
        // Five kinds, and more than five scars: there always are two that go together.
        if let Some((i, j)) = close {
            let last = all.remove(i);
            all[j] = all[j].join(&last);
        }
    }

    /// The plate was worked on here before: nothing stops a round any more.
    pub(crate) fn open(&self, id: u32, at: Vec3) -> bool {
        let there = |s: &Scar| s.mark.open() && (s.at - at).norm() < s.size;
        self.of(id).iter().any(there)
    }

    /// Heat has taken `loss` of the hull, where `at` faces the wind.
    pub(crate) fn singe(&mut self, id: u32, hull: f64, loss: f64, at: Vec3, since: f64) {
        let t = self.torn(id, hull);
        t.singed += loss;
        if t.singed < SINGED {
            return;
        }
        t.singed = 0.0;
        let scar = Scar {
            mark: Mark::Burn,
            at,
            way: at * (-1.0 / at.norm().max(1e-9)),
            size: 0.9,
            since,
        };
        self.add(id, hull, scar);
    }

    /// Takes note of how the hulls are now. What has got better was mended: the biggest scars are
    /// closed first. `hull` is `None` for ships that are gone. Stations and civil vessels see to
    /// theirs by themselves ([`MENDED`]).
    pub(crate) fn follow(&mut self, now: f64, hull: impl Fn(u32) -> Option<f64>) {
        self.all.retain_mut(|t| {
            if t.of >= STATIONS {
                let many = t.scars.len();
                t.scars.retain(|s| now - s.since < MENDED);
                if t.scars.len() < many {
                    self.version += 1;
                    t.version = self.version;
                }
                // The list stays, empty: only so the others hear that it is.
                return true;
            }
            let Some(now) = hull(t.of) else {
                return false;
            };
            if now > t.hull && !t.scars.is_empty() {
                let left = ((1.0 - now) / (1.0 - t.hull)).clamp(0.0, 1.0);
                mend(&mut t.scars, left);
                self.version += 1;
                t.version = self.version;
            }
            t.hull = now;
            true
        });
    }
}

/// Only this share of everything torn stays.
fn mend(scars: &mut Vec<Scar>, left: f64) {
    let all: f64 = scars.iter().map(Scar::area).sum();
    let mut close = all * (1.0 - left);
    if left <= 0.0 {
        scars.clear();
    }
    scars.sort_by(|a, b| b.size.total_cmp(&a.size));
    while let Some(s) = scars.first_mut().filter(|_| close > 1e-9) {
        let area = s.area();
        if area > close {
            s.size = (area - close).sqrt();
            return;
        }
        close -= area;
        scars.remove(0);
    }
}

/// Where a hull meets a wall that lies in this direction (length 1).
pub(crate) fn front(hull: &[Ball], way: Vec3) -> Vec3 {
    let tip = |b: &Ball| b.0 + way * b.1;
    let far = hull.iter().map(tip);
    far.max_by(|a, b| a.dot(way).total_cmp(&b.dot(way)))
        .unwrap_or(Vec3::ZERO)
}

/// How much of the thrust the frames still bear when this much of the hull is left: all of it down
/// to a half, then less and less, and two fifths at the very end.
#[must_use]
pub fn frames(hull: f64) -> f64 {
    (0.4 + 1.2 * hull).clamp(0.4, 1.0)
}
