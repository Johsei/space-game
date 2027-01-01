//! What a station sells for the ship, and what it costs there. All prices are provisional.

use crate::class::Class;
use crate::combat::{DECOYS, magazine, tubes};
use crate::helm::TANK;
use crate::station::Station;
use crate::units::{Et, Kilograms};
use crate::universe::{Record, Whereabouts};

use super::account::{Account, Credits, Reason};

/// Something to buy.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Ware {
    /// Fuel for the main engine.
    Fuel,
    /// Mends the hull and whatever is broken.
    Repairs,
    /// Guided missiles.
    Missiles,
    /// Decoys.
    Decoys,
}

impl Ware {
    /// All of them.
    pub const ALL: [Self; 4] = [Self::Fuel, Self::Repairs, Self::Missiles, Self::Decoys];
}

/// A tonne of fuel.
const FUEL: f64 = 20.0;
/// The whole hull of a Kestrel; of the others by their mass.
const HULL: f64 = 4_000.0;
/// A guided missile.
const MISSILE: f64 = 150.0;
/// A decoy.
const DECOY: f64 = 50.0;
/// So much of tank and hull every station gives even to those who have nothing: nobody is ever stuck.
pub const MERCY: f64 = 0.25;

/// How dear things are at a station, as a share of the usual price: fuel, repairs, arms. What a
/// place lives from is cheap there.
const fn level(at: Station) -> (f64, f64, f64) {
    match at {
        Station::Carillon => (1.0, 1.0, 1.0),
        Station::Highwatch => (1.2, 1.3, 0.8),
        Station::Longshore => (0.8, 1.2, 1.2),
        Station::Tidewater => (0.9, 0.7, 1.0),
    }
}

/// What something costs for this ship.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Quote {
    /// What.
    pub ware: Ware,
    /// What the ship has, as a share of what it can have.
    pub level: f64,
    /// For all that is missing; nothing if nothing is.
    pub price: Credits,
}

/// Price of a whole one of this ware, for the whole ship.
fn whole(ware: Ware, class: Class, at: Station) -> f64 {
    let (fuel, hull, arms) = level(at);
    match ware {
        // The rules count the tank of a Kestrel for everybody; the others burn more by their mass.
        Ware::Fuel => FUEL * TANK.as_tonnes() * class.heft() * fuel,
        Ware::Repairs => HULL * class.heft() * hull,
        Ware::Missiles => MISSILE * f64::from(tubes(class) + magazine(class)) * arms,
        Ware::Decoys => DECOY * f64::from(DECOYS) * arms,
    }
}

/// Of how many single things it consists; 0 for what can be had in any amount.
fn pieces(ware: Ware, class: Class) -> u32 {
    match ware {
        Ware::Fuel | Ware::Repairs => 0,
        Ware::Missiles => tubes(class) + magazine(class),
        Ware::Decoys => DECOYS,
    }
}

fn share(ware: Ware, ship: &Record) -> f64 {
    match ware {
        Ware::Fuel => ship.fuel.0 / TANK.0,
        Ware::Repairs => ship.hull,
        Ware::Missiles => f64::from(ship.tubes + ship.stock) / f64::from(pieces(ware, ship.class)),
        Ware::Decoys => f64::from(ship.decoys) / f64::from(DECOYS),
    }
    .clamp(0.0, 1.0)
}

/// What all that is missing costs at a station.
#[must_use]
pub fn quote(ware: Ware, ship: &Record, at: Station) -> Quote {
    let level = share(ware, ship);
    let missing = (1.0 - level) * whole(ware, ship.class, at);
    Quote {
        ware,
        level,
        // Less than half a credit is as good as full.
        price: Credits(missing.round() as i64),
    }
}

/// Buys all that is missing, or as much as the money suffices for. Answers whether the ship has
/// changed: it has to be docked.
pub(super) fn buy(ware: Ware, ship: &mut Record, account: &mut Account, now: Et) -> bool {
    let Whereabouts::Docked(port) = ship.place else {
        return false;
    };
    let at = port.station;
    let Quote { level, price, .. } = quote(ware, ship, at);
    let money = account.balance.0.max(0);
    let mut paid = price.0.min(money);
    let (to, pieces) = (
        if paid == price.0 {
            1.0
        } else {
            level + (1.0 - level) * paid as f64 / price.0 as f64
        },
        pieces(ware, ship.class),
    );
    let old = *ship;
    match ware {
        Ware::Fuel => ship.fuel = Kilograms(TANK.0 * to.max(MERCY)),
        Ware::Repairs => ship.hull = to.max(MERCY),
        Ware::Missiles | Ware::Decoys => {
            let have = (f64::from(pieces) * level).round();
            // Nobody sells half a missile.
            let all = (f64::from(pieces) * to + 1e-9).floor().max(have);
            let missing = f64::from(pieces) - have;
            if missing > 0.0 {
                paid = (price.0 as f64 * (all - have) / missing).round() as i64;
            }
            let all = all as u32;
            if ware == Ware::Decoys {
                ship.decoys = all;
            } else {
                ship.tubes = all.min(tubes(ship.class));
                ship.stock = all - ship.tubes;
            }
        }
    }
    if paid > 0 {
        account.book(now, Credits(-paid), Reason::Bought(ware, at));
    }
    *ship != old
}
