//! Jobs: what a station has to offer at a time, and what they ask for.
//!
//! Nothing is kept of the boards: the offers of a place follow from the place and the date, so
//! server, phone and start page all see the same without asking. Everybody in a universe sees the
//! same offers and may take each of them once.
//!
//! A job is a list of [`Leg`]s, one after the other. New kinds of jobs are new lists, or a new
//! leg; what a place offers is a table ([`offers_of`]). All numbers are provisional.

use crate::class::Class;
use crate::rng::Rng;
use crate::station::Station;
use crate::units::{Et, Seconds};

use super::account::Credits;

/// Goods a ship can carry.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Good {
    /// Food.
    Food,
    /// Water.
    Water,
    /// Medicine.
    Medicine,
    /// Letters and parcels from the Earth.
    Mail,
    /// Metal from the recycling.
    Metal,
    /// Instruments and data.
    Instruments,
    /// Spare parts.
    Parts,
    /// Machines from the yard.
    Machines,
    /// Hull plates from the yard.
    Plates,
    /// Glass from moon dust.
    Glass,
}

impl Good {
    /// Nobody sends more of it at once, t.
    const fn most(self) -> u32 {
        match self {
            Self::Mail | Self::Medicine => 8,
            Self::Instruments => 25,
            _ => u32::MAX,
        }
    }
}

/// What is on board for a job.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Load {
    /// Nothing.
    Empty,
    /// So many tonnes of it.
    Freight(Good, u32),
    /// So many people.
    People(u32),
}

/// Who gives the job. Later they will remember (reputation, Konzept §8).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Client {
    /// The Charter: order in space.
    Charter,
    /// The League of free ports: trade.
    League,
    /// The yards and consortiums.
    Yards,
}

/// Something that has to be done.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Leg {
    /// Dock here.
    Dock(Station),
    /// Fly past this close by, see [`PASS`].
    Pass(Station),
}

/// As close as this to everything belonging to a station, m, and no faster than this against it, m/s.
pub const PASS: (f64, f64) = (300.0, 20.0);

/// The number of an offer: when, where and which.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct JobId(pub u32);

/// A job.
#[derive(Clone, Debug, PartialEq)]
pub struct Job {
    /// Its number.
    pub id: JobId,
    /// Who pays.
    pub client: Client,
    /// Where it is offered.
    pub from: Station,
    /// What the ship takes along, from the first to the last leg.
    pub load: Load,
    /// What to do, in this order.
    pub legs: Vec<Leg>,
    /// Time for it, from the moment one takes it. Later there is still [`LATE`] of the pay.
    pub time: Seconds,
    /// The pay.
    pub pay: Credits,
}

/// An offer stands for so long.
pub const WINDOW: Seconds = Seconds(8.0 * 3_600.0);
/// Offers at a station at any time. They change one after the other.
pub const SLOTS: u32 = 5;
/// Share of the pay for whoever comes late. More is never taken away: nobody has to be there at a
/// certain time (architecture rule 5).
pub const LATE: f64 = 0.5;

const HOUR: f64 = 3_600.0;
/// Tag of the offers in [`Rng`].
const TAG: u64 = 36;

/// Most a ship carries: tonnes and people.
#[must_use]
pub const fn room(class: Class) -> (u32, u32) {
    match class {
        Class::Kestrel => (10, 4),
        Class::Heron => (60, 16),
        Class::Albatross => (240, 60),
    }
}

/// What a place has to offer.
#[derive(Clone, Copy)]
enum Kind {
    Carry(Good),
    Take,
    /// In a hurry, little to carry, good pay.
    Rush(Good),
    /// Look at a station from nearby and report.
    Inspect,
}
type Template = (Kind, &'static [Station]);

/// What each place lives from: the usual offers and the special ones.
const fn offers_of(at: Station) -> (Client, &'static [Template], &'static [Template]) {
    use Good::{Food, Glass, Instruments, Machines, Mail, Medicine, Metal, Parts, Plates, Water};
    use Kind::{Carry, Inspect, Rush, Take};
    use Station::{Carillon, Highwatch, Longshore, Tidewater};
    match at {
        // People, and what comes up from the Earth
        Carillon => (
            Client::League,
            &[
                (Take, &[Tidewater, Highwatch]),
                (Take, &[Tidewater]),
                (Carry(Food), &[Highwatch, Tidewater]),
                (Carry(Mail), &[Tidewater, Highwatch, Longshore]),
            ],
            &[
                (Rush(Medicine), &[Tidewater]),
                (Rush(Mail), &[Highwatch, Tidewater]),
            ],
        ),
        // The watch: eyes, instruments, and a crew that goes home
        Highwatch => (
            Client::Charter,
            &[
                (Take, &[Carillon]),
                (Carry(Instruments), &[Carillon, Tidewater]),
                (Carry(Metal), &[Longshore]),
            ],
            &[(Inspect, &[Carillon, Longshore])],
        ),
        // The depot: a lot of everything
        Longshore => (
            Client::League,
            &[
                (Carry(Water), &[Carillon, Highwatch, Tidewater]),
                (Carry(Food), &[Tidewater, Carillon]),
                (Carry(Metal), &[Tidewater]),
                (Carry(Parts), &[Highwatch, Carillon, Tidewater]),
            ],
            &[(Rush(Parts), &[Carillon, Highwatch, Tidewater])],
        ),
        // The city and its yard
        Tidewater => (
            Client::Yards,
            &[
                (Carry(Machines), &[Longshore, Carillon]),
                (Carry(Plates), &[Longshore]),
                (Carry(Glass), &[Carillon, Highwatch]),
                (Take, &[Carillon]),
            ],
            &[(Rush(Instruments), &[Highwatch, Carillon])],
        ),
    }
}

/// For which ship the offers are meant, by slot: for each there is always something. The last
/// one is a special one, which every ship can do.
const SIZES: [Class; SLOTS as usize] = [
    Class::Kestrel,
    Class::Heron,
    Class::Heron,
    Class::Albatross,
    Class::Kestrel,
];

impl JobId {
    const fn new(turn: u32, station: u32, slot: u32) -> Self {
        Self(turn << 8 | station << 4 | slot)
    }

    /// Since when and until when it is on the board.
    #[must_use]
    pub fn stands(self) -> (Et, Et) {
        let slot = f64::from(self.0 & 15) / f64::from(SLOTS);
        let from = (f64::from(self.0 >> 8) + slot) * WINDOW.0;
        (Et(from), Et(from + WINDOW.0))
    }

    /// The offer with this number; `None` if there is no such thing.
    #[must_use]
    pub fn job(self) -> Option<Job> {
        let (station, slot) = ((self.0 >> 4 & 15) as usize, self.0 & 15);
        let size = *SIZES.get(slot as usize)?;
        let from = *Station::ALL.get(station)?;
        let (client, usual, special) = offers_of(from);
        let list = if slot == SLOTS - 1 { special } else { usual };
        let mut rng = Rng::new(TAG, &[u64::from(self.0)]);
        let (kind, goals) = list[rng.below(list.len() as u32) as usize];
        let to = goals[rng.below(goals.len() as u32) as usize];
        let far = to.body() != from.body();
        let (tonnes, seats) = room(size);
        // At least a good third, so that bigger ships have something of it.
        let much = |most: u32, rng: &mut Rng| {
            let least = most * 2 / 5;
            (least + rng.below(most - least + 1)).max(1)
        };
        let (load, legs) = match kind {
            Kind::Carry(good) => (
                Load::Freight(good, much(tonnes, &mut rng).min(good.most())),
                vec![Leg::Dock(to)],
            ),
            Kind::Take => (Load::People(much(seats, &mut rng)), vec![Leg::Dock(to)]),
            Kind::Rush(good) => (Load::Freight(good, 1 + rng.below(3)), vec![Leg::Dock(to)]),
            Kind::Inspect => (Load::Empty, vec![Leg::Pass(to), Leg::Dock(from)]),
        };
        let rush = matches!(kind, Kind::Rush(_));
        let hours = match (rush, far) {
            // The coasting passage of a night is too slow for it.
            (true, true) => 10.0,
            (true, false) => 2.0,
            (false, true) => f64::from(36 + 12 * rng.below(4)),
            (false, false) => 12.0,
        };
        Some(Job {
            id: self,
            client,
            from,
            load,
            legs,
            time: Seconds(hours * HOUR),
            pay: pay(load, far, rush, rng.range(0.9, 1.15)),
        })
    }
}

/// The pay: so much for coming at all, and more by what is carried; `mood` is what this client
/// makes of it.
fn pay(load: Load, far: bool, rush: bool, mood: f64) -> Credits {
    let (base, tonne, person) = if far {
        (600.0, 45.0, 180.0)
    } else {
        (250.0, 6.0, 60.0)
    };
    let carried = match load {
        // For looking closely at something
        Load::Empty => 350.0,
        Load::Freight(_, t) => tonne * f64::from(t),
        Load::People(n) => person * f64::from(n),
    };
    let hurry = match (rush, far) {
        (true, true) => 1_800.0,
        (true, false) => 200.0,
        _ => 0.0,
    };
    Credits(((base + carried + hurry) * mood / 10.0).round() as i64 * 10)
}

/// What a station offers at a moment.
#[must_use]
pub fn board(at: Station, now: Et) -> Vec<Job> {
    let station = Station::ALL.iter().position(|s| *s == at).unwrap_or(0) as u32;
    (0..SLOTS)
        .filter_map(|slot| {
            let turn = now.0 / WINDOW.0 - f64::from(slot) / f64::from(SLOTS);
            // Before the year 2000 there are no jobs.
            (turn >= 0.0).then(|| JobId::new(turn as u32, station, slot).job())?
        })
        .collect()
}
