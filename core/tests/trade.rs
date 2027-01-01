//! Account, jobs and supplies (AP-36b, AP-90). Expected sums are worked out by hand.

use sim::class::Class;
use sim::combat::{DECOYS, magazine, tubes};
use sim::helm::TANK;
use sim::station::{Port, Station};
use sim::trade::account::{Credits, ENTRIES, OPENING, Reason};
use sim::trade::jobs::{Job, JobId, Leg, Load, SLOTS, WINDOW, board, room};
use sim::trade::supply::{MERCY, Ware, quote};
use sim::trade::{Business, Deal, No};
use sim::units::{Et, Kilograms, Seconds};
use sim::universe::{Record, Whereabouts};

/// Some day in January 2027.
const NOW: Et = Et(852_100_000.0);

fn at(station: Station, class: Class) -> Record {
    let place = Whereabouts::Docked(Port::first(station));
    Record {
        place,
        ..Record::new(class, NOW)
    }
}

fn sum(b: &Business) -> i64 {
    b.account.entries.iter().map(|e| e.amount.0).sum()
}

/// The first offer from `now` on at a station that is like this, and when it stands there.
fn find(station: Station, like: impl Fn(&Job) -> bool) -> (Job, Et) {
    let mut now = NOW;
    loop {
        if let Some(job) = board(station, now).into_iter().find(&like) {
            return (job, now);
        }
        now = now + Seconds(WINDOW.0 / 5.0);
    }
}

#[test]
fn boards_follow_from_place_and_date_and_have_something_for_everybody() {
    for hour in 0..24 * 30 {
        let now = NOW + Seconds(3_600.0 * f64::from(hour));
        for station in Station::ALL {
            let jobs = board(station, now);
            assert_eq!(jobs.len(), SLOTS as usize);
            assert_eq!(jobs, board(station, now), "everybody sees the same");
            for job in &jobs {
                assert_eq!((job.from, job.id.job().as_ref()), (station, Some(job)));
                let (from, until) = job.id.stands();
                assert!(from <= now && now < until && until.0 - from.0 == WINDOW.0);
                assert!(job.pay.0 >= 250 && job.pay.0 % 10 == 0 && job.time.0 >= 7_200.0);
                // It leads away from here, or back here after something else.
                assert!(job.legs.len() > 1 || job.legs != [Leg::Dock(station)]);
                let far = job.legs.iter().any(|l| match l {
                    Leg::Dock(s) | Leg::Pass(s) => s.body() != station.body(),
                });
                // The fast passage takes a good four hours (E-075).
                assert!(!far || job.time.0 >= 10.0 * 3_600.0);
            }
            for class in Class::ALL {
                let b = Business::new(now);
                let ship = Record {
                    at: now,
                    ..at(station, class)
                };
                let some = |j: &&Job| b.may_take(j, &ship, now).is_ok();
                assert!(
                    jobs.iter().filter(some).count() >= 2,
                    "{class:?} {station:?}"
                );
            }
        }
    }
    // One after the other: an hour later not everything is new.
    let (a, b) = (
        board(Station::Longshore, NOW),
        board(Station::Longshore, NOW + Seconds(3_600.0)),
    );
    assert!(a.iter().filter(|j| b.contains(j)).count() >= SLOTS as usize - 1);
    assert_eq!(JobId(u32::MAX).job(), None);
}

#[test]
fn a_job_is_taken_brought_and_paid_once() {
    let (job, now) = find(Station::Longshore, |j| {
        matches!(j.load, Load::Freight(_, t) if t <= 10) && j.legs == [Leg::Dock(Station::Carillon)]
    });
    let mut b = Business::new(now);
    let mut ship = at(Station::Carillon, Class::Kestrel);
    assert_eq!(b.may_take(&job, &ship, now), Err(No::Elsewhere));
    assert!(!b.deal(Deal::Take(job.id), &mut ship, now));
    ship = at(Station::Longshore, Class::Kestrel);
    assert!(b.deal(Deal::Take(job.id), &mut ship, now));
    assert_eq!(b.may_take(&job, &ship, now), Err(No::Taken));
    assert!(!b.docked(Station::Highwatch, now), "the wrong place");
    let then = now + Seconds(600.0);
    assert!(b.docked(Station::Carillon, then));
    assert!(b.tasks.is_empty() && !b.docked(Station::Carillon, then));
    assert_eq!(b.account.balance, Credits(OPENING.0 + job.pay.0));
    assert_eq!(b.account.balance.0, sum(&b));
    let paid = b.account.entries[1];
    assert!(matches!(
        paid.reason,
        Reason::Job {
            from: Station::Longshore,
            to: Station::Carillon,
            late: false,
            ..
        }
    ));
    assert_eq!(b.may_take(&job, &ship, then), Err(No::Taken), "only once");
}

#[test]
fn coming_late_halves_the_pay_and_nothing_else() {
    let (job, now) = find(Station::Carillon, |j| {
        j.legs == [Leg::Dock(Station::Tidewater)]
    });
    let mut b = Business::new(now);
    let mut ship = at(Station::Carillon, Class::Albatross);
    assert!(b.deal(Deal::Take(job.id), &mut ship, now));
    // A month without looking: the ship lies at Tidewater since long after the time agreed on.
    let then = Record {
        at: now + Seconds(30.0 * 86_400.0),
        ..at(Station::Tidewater, Class::Albatross)
    };
    assert!(b.catch_up(&then, &then, now + Seconds(31.0 * 86_400.0)));
    let paid = b.account.entries[1];
    // Pays are tens, so half of it is whole.
    assert_eq!((paid.amount.0, paid.at), (job.pay.0 / 2, then.at));
    assert!(matches!(paid.reason, Reason::Job { late: true, .. }));
}

#[test]
fn an_inspection_goes_past_and_back() {
    let (job, now) = find(Station::Highwatch, |j| j.load == Load::Empty);
    let [Leg::Pass(what), Leg::Dock(Station::Highwatch)] = job.legs[..] else {
        panic!("{job:?}");
    };
    let mut b = Business::new(now);
    assert!(b.deal(
        Deal::Take(job.id),
        &mut at(Station::Highwatch, Class::Kestrel),
        now
    ));
    assert!(
        !b.docked(Station::Highwatch, now),
        "nothing was looked at yet"
    );
    assert_eq!(b.to_pass().collect::<Vec<_>>(), [what]);
    assert!(b.passed(what, now) && b.to_pass().next().is_none());
    assert!(b.docked(Station::Highwatch, now));
    assert!(matches!(b.account.entries[1].reason, Reason::Job { to, .. } if to == what));
}

#[test]
fn a_ship_carries_what_it_has_room_for_and_loses_it_when_it_is_lost() {
    assert!(
        room(Class::Kestrel) < room(Class::Heron) && room(Class::Heron) < room(Class::Albatross)
    );
    let (big, now) = find(
        Station::Longshore,
        |j| matches!(j.load, Load::Freight(_, t) if t > 60),
    );
    let mut b = Business::new(now);
    assert!(!b.deal(
        Deal::Take(big.id),
        &mut at(Station::Longshore, Class::Heron),
        now
    ));
    assert!(b.deal(
        Deal::Take(big.id),
        &mut at(Station::Longshore, Class::Albatross),
        now
    ));
    assert!(b.fits(Class::Albatross) && !b.fits(Class::Heron));
    assert!(b.lost() && b.tasks.is_empty());
    assert_eq!(b.account.balance, OPENING, "the money is in the bank");
    assert!(!b.deal(
        Deal::Drop(big.id),
        &mut at(Station::Longshore, Class::Albatross),
        now
    ));
}

#[test]
fn stations_sell_by_their_own_prices_and_never_on_credit() {
    let half = |station, class| Record {
        fuel: Kilograms(TANK.0 / 2.0),
        ..at(station, class)
    };
    // 60 t of 120 t at 20 credits; the Heron has four times the mass; Longshore is a fifth cheaper.
    let price = |s, c| quote(Ware::Fuel, &half(s, c), s).price.0;
    assert_eq!(price(Station::Carillon, Class::Kestrel), 1_200);
    assert_eq!(price(Station::Carillon, Class::Heron), 4_800);
    assert_eq!(price(Station::Longshore, Class::Kestrel), 960);

    let mut b = Business::new(NOW);
    let mut ship = half(Station::Carillon, Class::Kestrel);
    assert!(b.deal(Deal::Buy(Ware::Fuel), &mut ship, NOW));
    assert_eq!((ship.fuel, b.account.balance.0), (TANK, 800));
    assert!(
        !b.deal(Deal::Buy(Ware::Fuel), &mut ship, NOW),
        "full is full"
    );
    // Eight of ten hundred credits buy five missiles at 150, not five and a third.
    (ship.tubes, ship.stock) = (0, 0);
    assert!(b.deal(Deal::Buy(Ware::Missiles), &mut ship, NOW));
    assert_eq!((ship.tubes + ship.stock, b.account.balance.0), (5, 50));
    assert!(ship.tubes <= tubes(Class::Kestrel) && ship.stock <= magazine(Class::Kestrel));
    // 50 credits are 2.5 t. Nobody is left with less than a quarter of a tank, whatever they have.
    ship.fuel = Kilograms(TANK.0 / 2.0);
    assert!(b.deal(Deal::Buy(Ware::Fuel), &mut ship, NOW));
    assert!((ship.fuel.as_tonnes() - 62.5).abs() < 1e-9 && b.account.balance.0 == 0);
    (ship.fuel, ship.hull, ship.decoys) = (Kilograms(0.0), 0.1, 2);
    assert!(
        b.deal(Deal::Buy(Ware::Fuel), &mut ship, NOW)
            && b.deal(Deal::Buy(Ware::Repairs), &mut ship, NOW)
    );
    assert!(!b.deal(Deal::Buy(Ware::Decoys), &mut ship, NOW));
    assert!((ship.fuel.0 / TANK.0 - MERCY).abs() < 1e-12 && (ship.hull - MERCY).abs() < 1e-12);
    assert!(ship.decoys == 2 && 2 < DECOYS && b.account.balance.0 == 0);
    assert_eq!(sum(&b), 0);
    // Nobody sells anything to a ship under way.
    let Whereabouts::Docked(port) = ship.place else {
        panic!()
    };
    ship.place = Whereabouts::Free {
        body: port.station.body(),
        r: port.place(),
        v: sim::Vec3::ZERO,
        attitude: sim::pilot::Attitude::IDENTITY,
        goal: port.station,
    };
    assert!(!b.deal(Deal::Buy(Ware::Fuel), &mut ship, NOW));
}

#[test]
fn trips_to_the_moon_pay_for_their_fuel_if_flown_as_meant() {
    // By the rocket equation at 2,000 km/s exhaust and 720 t: the sparing passage with some
    // 20 km/s takes 7.2 t, the gentle one 2 x sqrt(384,400 km x 0.3 g) = 67 km/s and 24 t (E-075).
    let fuel = |class, tonnes: f64| {
        let ship = Record {
            fuel: Kilograms(TANK.0 - 1_000.0 * tonnes),
            ..at(Station::Carillon, class)
        };
        quote(Ware::Fuel, &ship, Station::Carillon).price.0
    };
    // Half full and sparing: a good business with every ship.
    for class in Class::ALL {
        let (most, _) = room(class);
        let (job, _) = find(Station::Longshore, |j| {
            j.legs == [Leg::Dock(Station::Tidewater)]
                && matches!(j.load, Load::Freight(_, t) if t <= most && 2 * t > most)
                && j.time.0 > 11.0 * 3_600.0
        });
        assert!(
            job.pay.0 > 3 * fuel(class, 7.2) / 2,
            "{class:?}: {}",
            job.pay.0
        );
    }
    // In a hurry: for small ships.
    let (rush, _) = find(Station::Carillon, |j| j.time.0 == 10.0 * 3_600.0);
    assert!(rush.pay.0 > 2 * fuel(Class::Kestrel, 24.0));
    assert!(rush.pay.0 < fuel(Class::Albatross, 24.0));
}

#[test]
fn the_account_keeps_the_last_entries_and_the_right_balance() {
    let mut b = Business::new(NOW);
    let mut ship = at(Station::Carillon, Class::Kestrel);
    let mut now = NOW;
    for _ in 0..60 {
        let job = board(Station::Carillon, now).remove(0);
        ship.place = Whereabouts::Docked(Port::first(Station::Carillon));
        if b.deal(Deal::Take(job.id), &mut ship, now) {
            let [Leg::Dock(to)] = job.legs[..] else {
                panic!()
            };
            b.docked(to, now);
        }
        now = now + WINDOW;
        assert!(b.taken.len() <= 2, "offers that are gone are forgotten");
    }
    assert_eq!(b.account.entries.len(), ENTRIES);
    assert!(b.account.balance.0 > sum(&b));
}
