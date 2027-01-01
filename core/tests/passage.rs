//! From the Earth to the Moon and back with the own ship (AP-36a), see `sim::passage`.

use sim::arena::{Arena, Mode, Order, Pilot};
use sim::body::Body;
use sim::class::Class;
use sim::constants::G0;
use sim::helm::{Steering, TANK};
use sim::passage::{Course, Departure, Hindrance, Leg, Pace};
use sim::pilot::{self, Port, STEP, Station};
use sim::sortie::{Input, Phase};
use sim::universe::{Record, Whereabouts, station_on_map};
use sim::{Et, Kilograms, Vec3};

/// 1 January 2027.
const NOW: Et = Et(852_076_869.0);

fn at_port(port: Port, class: Class) -> Departure {
    let p = pilot::State::docked(class, port);
    Departure {
        class,
        fuel: TANK,
        body: port.station.body(),
        port: Some(port),
        r: p.r,
        v: p.v,
        attitude: p.attitude,
    }
}

fn from_home(goal: Station, class: Class) -> Departure {
    let start = match goal.body() {
        Body::Moon => Port::first(Station::Carillon),
        Body::Earth => Port::first(Station::Tidewater),
    };
    at_port(start, class)
}

fn courses() -> impl Iterator<Item = Course> {
    let goals = [Station::Tidewater, Station::Carillon];
    goals.into_iter().flat_map(|goal| {
        [0.0, 9.0].into_iter().flat_map(move |days| {
            let now = Et(NOW.0 + days * 86_400.0);
            let d = from_home(goal, Class::Kestrel);
            Pace::ALL.map(|pace| d.plan(goal, pace, now).expect("there is a way"))
        })
    })
}

#[test]
fn every_pace_gets_there_in_its_time_with_the_fuel_the_rocket_equation_asks_for() {
    for c in courses() {
        let p = c.passage;
        let hours = (p.arrive - p.depart).0 / 3_600.0;
        // t = 2·√(d/a) over 384,000 km ± 6 %: 3.5 h at 1 g, 6.4 h at 0.3 g. Besides that the way out,
        // the climb, the turn (10 min) and ten minutes until the next slot.
        let push = p.acceleration.0 / G0;
        let long = (c.voyage.braking_start - c.voyage.burn_end).0 > 4.0 * 3_600.0;
        match (push > 0.9, long) {
            (true, false) => assert!((3.3..4.6).contains(&hours), "{hours}"),
            (false, false) => assert!((6.0..8.3).contains(&hours), "{hours}"),
            (_, true) => assert!((8.0..11.01).contains(&hours), "{hours}"),
        }
        // Mass 600 t empty, 720 t full, exhaust 2,000 km/s.
        let burn =
            (c.voyage.burn_end - c.voyage.ignition).0 + (p.arrive - c.voyage.braking_start).0;
        let left = 720e3 * libm::exp(-p.acceleration.0 * burn / 2e6) - 600e3;
        assert!((c.fuel(p.arrive).0 - left).abs() < 1.0);
        // Enough for there and back.
        assert!(left > 60e3, "{left}");
    }
}

#[test]
fn it_moves_without_jumps_from_the_port_to_rest_before_the_other_station() {
    for c in courses() {
        let p = c.passage;
        let from = c.fix(p.depart);
        let start = c.fix(Et(p.depart.0 - 1.0)).state.r - from.state.r;
        assert!(start.norm() < 8_000.0, "it lies at the port before");
        let mut last = from;
        let mut t = p.depart.0;
        while t < p.arrive.0 + 60.0 {
            t += 1.0;
            let f = c.fix(Et(t));
            let way = (last.state.v + f.state.v) * 0.5;
            let off = (f.state.r - last.state.r - way).norm();
            assert!(off < 3.0, "{:?} {} s: {off} m", f.leg, t - p.depart.0);
            // Slowly enough for people on their feet, see `sortie::State::flies_gently`.
            let turn = last.attitude.inverse().times(f.attitude);
            assert!(
                2.0 * turn.v.norm() < 0.055,
                "{:?} {}",
                f.leg,
                t - p.depart.0
            );
            last = f;
        }
        assert_eq!(last.leg, Leg::There);
        // At rest with the station, close enough for the ship's own pilot, outside of all walls.
        let s = station_on_map(p.goal, last.at);
        let (_, near, v, _) = last.on_map();
        let gap = (near - s.near).norm();
        assert!((v - s.v).norm() < 5.0, "{}", (v - s.v).norm());
        assert!(gap > p.goal.size() + 300.0 && gap < 12_000.0, "{gap}");
    }
}

#[test]
fn the_way_leads_through_no_station() {
    for c in courses() {
        let p = c.passage;
        // While the engine burns near a station and in the last minutes.
        let near = |body: Body, from: Et, to: Et| {
            let mut t = from.0;
            while t <= to.0 {
                let f = c.fix(Et(t));
                for s in body.stations() {
                    let gap = (f.on_map().1 - station_on_map(*s, Et(t)).near).norm();
                    assert!(gap > s.size() + 200.0, "{s:?} {gap}");
                }
                t += 0.5;
            }
        };
        near(p.origin(), p.ignition, Et(p.ignition.0 + 200.0));
        near(p.goal.body(), Et(p.arrive.0 - 200.0), p.arrive);
    }
}

#[test]
fn what_is_in_the_way_is_said() {
    let home = from_home(Station::Tidewater, Class::Heron);
    let ask = |d: Departure| d.plan(Station::Tidewater, Pace::Fast, NOW).err();
    assert_eq!(ask(home), None);
    let goal = home.plan(Station::Highwatch, Pace::Fast, NOW);
    assert_eq!(goal.err(), Some(Hindrance::Here));
    let free = |x: f64, v: f64| Departure {
        port: None,
        r: Station::Carillon.centre() + Vec3::new(x, 0.0, 0.0),
        v: Vec3::new(v, 0.0, 0.0),
        ..home
    };
    assert_eq!(ask(free(3_000.0, 0.0)), None);
    assert_eq!(ask(free(300.0, 0.0)), Some(Hindrance::Close));
    assert_eq!(ask(free(50e3, 0.0)), Some(Hindrance::Far));
    assert_eq!(ask(free(3_000.0, 60.0)), Some(Hindrance::Fast));
    // 1 g all the way takes some 35 t.
    let dry = Departure {
        fuel: Kilograms(25e3),
        ..home
    };
    assert_eq!(ask(dry), Some(Hindrance::Fuel));
}

/// Hands off the sticks.
fn let_go() -> Input {
    let mut x = Input::default();
    x.rules.steering = Steering::Direct;
    x
}

/// A universe with one ship that has just been told to leave.
fn under_way(class: Class) -> (Arena, u32, Course) {
    let mut a = Arena::universe(7, NOW);
    let id = a.bring(&Record::new(class, NOW));
    assert_eq!(a.setup.mode, Mode::Universe);
    let c = a
        .world
        .departure(0)
        .plan(Station::Tidewater, Pace::Fast, NOW);
    let p = c.as_ref().expect("a way").passage;
    let times = (p.ignition, p.arrive);
    a.obey(id, Order::Depart(p.goal, times, p.acceleration.0));
    let c = a.world.flights[0].passage.clone().expect("under way");
    (a, id, (*c).clone())
}

#[test]
fn a_ship_flies_it_and_the_book_knows_where_it_is() {
    let (mut a, id, c) = under_way(Class::Kestrel);
    for _ in 0..6_000 {
        a.step(&[(id, let_go())]);
    }
    let w = &a.world;
    let now = NOW + w.time;
    // Where the course says, whoever asks.
    let there = c.fix(now);
    let ship = &w.fight.crafts[0].ship;
    assert!((ship.r - there.in_flight(NOW).0).norm() < 1e-6);
    let record = a.record(id).expect("in the universe");
    assert_eq!(record.place, Whereabouts::Passage(c.passage));
    assert!((record.on_map().r - there.on_map().1).norm() < 1e-6);
    // Who comes back finds it at the same place.
    let mut b = Arena::universe(8, now);
    b.bring(&record.by(now));
    assert_eq!(b.world.flights[0].passage.as_deref(), Some(&c));
    let seen = b.record(1).expect("in the universe").on_map();
    assert!((seen.r - record.on_map().r).norm() < 1e-3);
}

#[test]
fn it_arrives_whether_somebody_is_there_or_not() {
    let (mut a, id, c) = under_way(Class::Heron);
    let record = a.record(id).expect("in the universe");
    let p = c.passage;
    // Nobody looks: half way it is half way, in the morning it lies at a port of Tidewater.
    let half = record.by(Et(0.5 * (p.depart.0 + p.arrive.0)));
    assert_eq!(half.place, Whereabouts::Passage(p));
    assert!(half.fuel.0 < TANK.0 && half.fuel.0 > c.fuel(p.arrive).0);
    let morning = record.by(Et(p.depart.0 + 12.0 * 3_600.0));
    let berth = Port::first(Station::Tidewater);
    assert_eq!(morning.place, Whereabouts::Docked(berth));
    assert_eq!(morning.fuel, c.fuel(p.arrive));
    assert_eq!(record.alone(), record);
    // Somebody is on board: the last minute, and from there on it is a ship before a station.
    a.world.time = (p.arrive - NOW) - sim::Seconds(20.0);
    for _ in 0..(21.0 / STEP.0) as u32 {
        a.step(&[(id, let_go())]);
    }
    let w = &a.world;
    assert!(w.flights[0].passage.is_none() && w.flights[0].phase == Phase::Free);
    assert_eq!(w.flights[0].goal.station, Station::Tidewater);
    assert!(w.local(0).v.norm() < 1.0, "{:?}", w.local(0).v);
    // Its own pilot docks it.
    a.hand_over(id, Pilot::Computer);
    let mut left = 15 * 60 * 60;
    while a.world.flights[0].phase == Phase::Free && left > 0 {
        a.step(&[]);
        left -= 1;
    }
    let port =
        matches!(a.world.flights[0].phase, Phase::Docked(p) if p.station == Station::Tidewater);
    assert!(port, "{:?}", a.world.local(0).r);
    println!("docked after {} s", 15 * 60 - left / 60);
}

#[test]
fn until_the_engine_ignites_one_may_stay() {
    let (mut a, id, c) = under_way(Class::Kestrel);
    for _ in 0..600 {
        a.step(&[(id, let_go())]);
    }
    a.obey(id, Order::CallOff);
    assert!(a.world.flights[0].passage.is_none());
    assert_eq!(a.world.flights[0].goal.station, Station::Carillon);
    assert!(a.world.local(0).v.norm() < 30.0);
    // Later there is no way back.
    let (mut a, id, _) = under_way(Class::Kestrel);
    a.world.time = c.passage.ignition - NOW + sim::Seconds(60.0);
    a.step(&[(id, let_go())]);
    a.obey(id, Order::CallOff);
    assert!(a.world.flights[0].passage.is_some());
}
