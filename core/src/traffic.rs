//! Other ships in the Earth–Moon region (AP-09): scheduled traffic with transponders, and what
//! the own ship sees of it.
//!
//! Every ship flies between places on a fixed timetable derived from the seed, on real
//! trajectories under gravity ([`crate::voyage`]). What is seen is as old as the light:
//! a contact is where the ship *was* one light time ago. A running transponder is received
//! anywhere in the region; a silent ship is visible only while its drive burns ("burning
//! ships are visible", Konzept 5.1).
//!
//! Simplifications: no occultation by the Earth or the Moon, no measurement errors, and the
//! traffic does not take part in events yet.

use crate::constants::C;
use crate::region::Place;
use crate::rng::Rng;
use crate::units::{Et, MetersPerSecond, MetersPerSecondSquared, Seconds};
use crate::vec3::{StateVector, Vec3};
use crate::voyage::{Voyage, VoyageSpec, plan_voyage};

/// Type of ship, as its transponder says.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum ShipClass {
    /// Bulk freighter, slow.
    Freighter,
    /// Passenger liner on a fixed route.
    Liner,
    /// Tug.
    Tug,
    /// Patrol ship.
    Patrol,
}

/// One of the other ships.
struct Regular {
    name: &'static str,
    class: ShipClass,
    /// Acceleration in g.
    g: f64,
    /// Time from one departure to the next, hours. Longer than any of its voyages.
    period_h: f64,
    /// Places it visits in turn.
    route: &'static [Place],
    /// Flies without a transponder.
    silent: bool,
}

use Place::{Fulcrum, Highwatch, Moorings, Selene};

const fn regular(
    name: &'static str,
    class: ShipClass,
    g: f64,
    period_h: f64,
    route: &'static [Place],
    silent: bool,
) -> Regular {
    Regular {
        name,
        class,
        g,
        period_h,
        route,
        silent,
    }
}

/// The ships (names and timetable provisional).
static SHIPS: [Regular; 9] = [
    regular(
        "Morning Line 1",
        ShipClass::Liner,
        0.3,
        18.0,
        &[Highwatch, Selene],
        false,
    ),
    regular(
        "Morning Line 2",
        ShipClass::Liner,
        0.3,
        18.0,
        &[Selene, Highwatch],
        false,
    ),
    regular(
        "Long Mary",
        ShipClass::Freighter,
        0.08,
        34.0,
        &[Highwatch, Fulcrum, Selene],
        false,
    ),
    regular(
        "East Wind",
        ShipClass::Freighter,
        0.1,
        30.0,
        &[Moorings, Selene],
        false,
    ),
    regular(
        "Three Birches",
        ShipClass::Freighter,
        0.1,
        31.0,
        &[Fulcrum, Highwatch, Moorings],
        false,
    ),
    regular(
        "Beaver",
        ShipClass::Tug,
        0.2,
        14.0,
        &[Moorings, Highwatch],
        false,
    ),
    regular(
        "Little Uncle",
        ShipClass::Tug,
        0.2,
        21.0,
        &[Selene, Fulcrum],
        false,
    ),
    regular(
        "Watch 7",
        ShipClass::Patrol,
        0.4,
        26.0,
        &[Highwatch, Moorings, Fulcrum],
        false,
    ),
    regular(
        "",
        ShipClass::Tug,
        0.25,
        29.0,
        &[Fulcrum, Moorings, Selene],
        true,
    ),
];

const TAG_TRAFFIC: u64 = 5;

/// What the own ship knows of another ship.
#[derive(Clone, Debug, PartialEq)]
pub struct Contact {
    /// Index of the ship, stable over time.
    pub id: u32,
    /// Name from the transponder, `None` for a silent ship.
    pub name: Option<&'static str>,
    /// Class from the transponder.
    pub class: Option<ShipClass>,
    /// State in the region frame when the light left it.
    pub state: StateVector,
    /// Age of that information.
    pub age: Seconds,
    /// Whether its drive burnt then.
    pub burning: bool,
    /// Direction of its nose.
    pub nose: Vec3,
    /// Destination from the transponder, `None` when docked or silent.
    pub destination: Option<Place>,
    /// Place where it was docked.
    pub docked: Option<Place>,
}

struct Leg {
    from: Et,
    until: Et,
    at: Place,
    voyage: Option<Voyage>,
}

impl core::fmt::Debug for Leg {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        write!(f, "Leg({:?} from {:?})", self.at, self.from)
    }
}

/// The traffic around a moment. Planning costs some milliseconds per ship, so the host keeps
/// this object while [`Traffic::covers`] holds.
#[derive(Debug)]
pub struct Traffic {
    from: Et,
    until: Et,
    /// The legs of each ship that touch the covered time.
    legs: Vec<Vec<Leg>>,
}

/// Time covered around the requested moment: light time is seconds, the host asks again
/// after this.
const COVERED: Seconds = Seconds(2.0 * 3_600.0);
const BEFORE: Seconds = Seconds(60.0);

impl Traffic {
    /// Plan the traffic from shortly before `et` for two hours.
    #[must_use]
    pub fn around(seed: u64, et: Et) -> Self {
        let (from, until) = (et - BEFORE, et + COVERED);
        let legs = SHIPS
            .iter()
            .enumerate()
            .map(|(k, s)| {
                let period = Seconds::from_hours(s.period_h);
                let shift = Rng::new(seed, &[TAG_TRAFFIC, k as u64]).range(0.0, s.period_h);
                let epoch = Et(shift * 3_600.0);
                let first = ((from - epoch) / period).floor();
                let last = ((until - epoch) / period).floor();
                let mut legs = Vec::new();
                let mut n = first;
                while n <= last {
                    legs.push(leg(s, epoch + period * n, period, n));
                    n += 1.0;
                }
                legs
            })
            .collect();
        Self { from, until, legs }
    }

    /// Whether [`Traffic::seen_from`] can answer for `et`.
    #[must_use]
    pub fn covers(&self, et: Et) -> bool {
        et >= self.from + BEFORE && et <= self.until
    }

    /// Everything an observer at `position` (region frame) sees at `et`.
    #[must_use]
    pub fn seen_from(&self, position: Vec3, et: Et) -> Vec<Contact> {
        self.legs
            .iter()
            .enumerate()
            .filter_map(|(k, legs)| {
                let at = |t: Et| {
                    let l = legs
                        .iter()
                        .rev()
                        .find(|l| l.from <= t)
                        .or_else(|| legs.first())?;
                    Some((l, t))
                };
                // Light time equation: two rounds are plenty at a few km/s and a second.
                let mut age = Seconds(0.0);
                for _ in 0..3 {
                    let (l, t) = at(et - age)?;
                    age = Seconds((state(l, t).0.r - position).norm() / C);
                }
                let (l, t) = at(et - age)?;
                let (state, burning, nose, under_way) = state(l, t);
                let ship = &SHIPS[k];
                (!ship.silent || burning).then(|| Contact {
                    id: k as u32,
                    name: (!ship.silent).then_some(ship.name),
                    class: (!ship.silent).then_some(ship.class),
                    state,
                    age,
                    burning,
                    nose,
                    destination: l
                        .voyage
                        .as_ref()
                        .filter(|_| under_way && !ship.silent)
                        .map(|v| v.destination),
                    docked: (!under_way).then(|| {
                        l.voyage
                            .as_ref()
                            .filter(|v| t >= v.arrive)
                            .map_or(l.at, |v| v.destination)
                    }),
                })
            })
            .collect()
    }
}

fn leg(ship: &Regular, depart: Et, period: Seconds, n: f64) -> Leg {
    let len = ship.route.len();
    let i = (0..len)
        .find(|&i| (n / len as f64).floor() * len as f64 + i as f64 == n)
        .unwrap_or(0);
    let (from, to) = (ship.route[i], ship.route[(i + 1) % len]);
    let spec = VoyageSpec::Fastest {
        acceleration: MetersPerSecondSquared::from_g(ship.g),
    };
    let voyage = plan_voyage(from, to, depart, spec, None::<MetersPerSecond>)
        .ok()
        // A leg that takes too long is cancelled: the ship stays, the timetable holds.
        .filter(|v| v.arrive < depart + period);
    Leg {
        from: depart,
        until: depart + period,
        at: from,
        voyage,
    }
}

/// State, drive, nose, under way.
fn state(l: &Leg, t: Et) -> (StateVector, bool, Vec3, bool) {
    debug_assert!(t <= l.until);
    match &l.voyage {
        Some(v) => {
            let fix = v.fix(t);
            let under_way = t > v.depart && t < v.arrive;
            (fix.state, fix.acceleration.0 != 0.0, fix.nose, under_way)
        }
        None => (l.at.state(t), false, Vec3::new(0.0, 0.0, 1.0), false),
    }
}
