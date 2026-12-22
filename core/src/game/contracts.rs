//! Contract board (AP-12b): seeded offers of freight and passenger jobs at each place.
//!
//! All numbers are provisional balancing values, named as constants. The board depends only
//! on the game seed, the place, the board number and the time, never on hidden state, so the
//! same save game always shows the same board.

use crate::region::Place;
use crate::rng::Rng;
use crate::time::{et_to_unix, unix_to_et};
use crate::units::{Et, Kilograms, Meters, MetersPerSecondSquared, Seconds, UnixTime};
use crate::voyage::fastest_duration;

/// Kind of job.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum ContractKind {
    /// Freight.
    Cargo,
    /// Passengers.
    Passengers,
}

/// A job: bring something to a place by a deadline.
#[derive(Clone, Debug, PartialEq)]
pub struct Contract {
    /// Unique within a game.
    pub id: u32,
    /// Freight or passengers.
    pub kind: ContractKind,
    /// Where the job is offered.
    pub origin: Place,
    /// Where it goes.
    pub destination: Place,
    /// Mass aboard (freight, or passengers with luggage and supplies).
    pub mass: Kilograms,
    /// Number of passengers, 0 for freight.
    pub passengers: u32,
    /// When the job was offered.
    pub offered: Et,
    /// Latest arrival for the full pay.
    pub deadline: Et,
    /// Pay on time, credits. Late delivery pays [`LATE_PAY_FACTOR`] of it.
    pub pay: f64,
}

/// Acceleration that scales the deadlines (a gentle crew, Konzept §4.4).
pub const REFERENCE_ACCELERATION: MetersPerSecondSquared = MetersPerSecondSquared::from_g(0.15);
/// Added to the gravity-free reference duration: waiting for the window, climb and descent.
pub const MANOEUVRE_ALLOWANCE: Seconds = Seconds(3.0 * 3_600.0);
/// Deadline = offer time + factor × reference duration, factor drawn from this range.
pub const DEADLINE_FACTOR: (f64, f64) = (1.3, 3.0);
/// Freight mass range in tonnes.
pub const CARGO_TONNES: (f64, f64) = (20.0, 150.0);
/// Passengers per job.
pub const PASSENGERS: (u32, u32) = (4, 24);
/// Mass per passenger with luggage and supplies.
pub const PASSENGER_MASS: Kilograms = Kilograms::from_tonnes(0.1);
/// Share of pay for a late arrival.
pub const LATE_PAY_FACTOR: f64 = 0.5;

/// Tag of the board stream in [`Rng`].
const TAG_BOARD: u64 = 1;

/// Pay for a job: base + mass + distance, more for tight deadlines and passengers, rounded
/// to 50 credits: (1500 + 12/t + 6/(1000 km)) × (0.8 + 0.9 / factor) × (1.3 for passengers).
#[must_use]
pub fn pay(mass: Kilograms, distance: Meters, deadline_factor: f64, kind: ContractKind) -> f64 {
    let base = 1_500.0 + 12.0 * mass.as_tonnes() + 6.0 * distance.0 / 1e6;
    let urgency = 0.8 + 0.9 / deadline_factor;
    let passengers = match kind {
        ContractKind::Cargo => 1.0,
        ContractKind::Passengers => 1.3,
    };
    (base * urgency * passengers / 50.0).round() * 50.0
}

/// The jobs at `place`, board number `board` (0 at the start, +1 per arrival), offered at
/// `now`, with ids from `first_id`. Two or three jobs, each to another place.
#[must_use]
pub fn generate_board(
    seed: u64,
    place: Place,
    board: u32,
    now: Et,
    first_id: u32,
) -> Vec<Contract> {
    let mut rng = Rng::new(seed, &[TAG_BOARD, place.index() as u64, u64::from(board)]);
    let count = 2 + rng.below(2);
    let others: Vec<Place> = Place::ALL.into_iter().filter(|&p| p != place).collect();
    let here = place.state(now).r;
    (0..count)
        .map(|i| {
            let destination = others[rng.below(others.len() as u32) as usize];
            let kind = if rng.next_f64() < 0.35 {
                ContractKind::Passengers
            } else {
                ContractKind::Cargo
            };
            let (mass, passengers) = match kind {
                ContractKind::Cargo => {
                    let t = rng.range(CARGO_TONNES.0, CARGO_TONNES.1);
                    (Kilograms::from_tonnes((t / 5.0).round() * 5.0), 0)
                }
                ContractKind::Passengers => {
                    let n = PASSENGERS.0 + rng.below(PASSENGERS.1 - PASSENGERS.0 + 1);
                    (Kilograms(PASSENGER_MASS.0 * f64::from(n)), n)
                }
            };
            let distance = Meters((destination.state(now).r - here).norm());
            let factor = rng.range(DEADLINE_FACTOR.0, DEADLINE_FACTOR.1);
            let reference =
                fastest_duration(distance, REFERENCE_ACCELERATION) + MANOEUVRE_ALLOWANCE;
            // Deadlines on the full quarter hour UTC, so they read well.
            let deadline = et_to_unix(now + Seconds(factor * reference.0));
            let deadline = unix_to_et(UnixTime((deadline.0 / 900.0).ceil() * 900.0));
            Contract {
                id: first_id + i,
                kind,
                origin: place,
                destination,
                mass,
                passengers,
                offered: now,
                deadline,
                pay: pay(mass, distance, factor, kind),
            }
        })
        .collect()
}
