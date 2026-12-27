//! The universe (E-049, E-051): the sky of a date, what is kept of a ship, and what becomes of it
//! while nobody is on board. Expected values come from the almanac (times of solstice and
//! equinox, equation of time), from Kepler's laws and from an integrator written here.

mod common;

use common::{assert_near, et_utc};
use sim::arena::{Arena, BACK_AFTER, Order, Pilot, alone};
use sim::body::Body;
use sim::class::Class;
use sim::combat::{Controls, DECOYS, magazine, tubes};
use sim::constants::{GM_EARTH, PI, RAD_TO_DEG};
use sim::ephemeris::equatorial_to_ecliptic;
use sim::helm::TANK;
use sim::pilot::{Attitude, Port, Station};
use sim::region::Place;
use sim::sortie::{Input, Orbit, Phase, Start, State};
use sim::units::{Kilograms, Radians};
use sim::universe::{BREAK, Record, Sky, Whereabouts, axes, drift, is_safe, lit, station_on_map};
use sim::{Et, Seconds, Vec3};

fn now() -> Et {
    et_utc(2026, 12, 24, 18, 0, 0.0)
}

/// Latitude and longitude of a direction as seen from the ground, degrees.
fn on_the_map(d: Vec3) -> (f64, f64) {
    (
        libm::asin(d.z / d.norm()) * RAD_TO_DEG,
        libm::atan2(d.y, d.x) * RAD_TO_DEG,
    )
}

/// The Sun is overhead where the almanac says: at the December solstice (21.12.2026 20:50 UTC)
/// 23.44° south, at the March equinox (20.03.2027 20:25 UTC) on the equator. Its longitude is
/// 15° west for every hour past noon, less the equation of time: +1.9 and −7.4 minutes.
///
/// The axis of the core's Earth stays where it was in 2000 (simplification in `region`). By the
/// equinox precession, 20.04″ a year, has moved the real one by 0.15° towards the Sun.
#[test]
fn the_sun_is_where_the_almanac_has_it() {
    let below = |et: Et| {
        // Whenever the flight began: the ground turns below it.
        let sky = Sky::at(et - Seconds(1_234.0), Seconds(1_234.0)).unwrap();
        assert_near(sky.sun.norm(), 1.0, 1e-12);
        on_the_map(sky.ground.inverse().apply(sky.sun))
    };
    let (lat, lon) = below(et_utc(2026, 12, 21, 20, 50, 0.0));
    assert_near(lat, -23.44, 0.02);
    assert_near(lon, -15.0 * (8.0 + 50.0 / 60.0) - 1.9 / 4.0, 0.15);
    let (lat, lon) = below(et_utc(2027, 3, 20, 20, 25, 0.0));
    assert_near(lat, -20.04 / 3600.0 * 27.2, 0.02);
    assert_near(lon, -15.0 * (8.0 + 25.0 / 60.0) + 7.4 / 4.0, 0.15);
}

/// Two stars by their places on the ecliptic (J2000). The pole star stands 0.74° from the pole.
/// Sirius culminates at midnight at the turn of the year: by the almanac for 2027 its right
/// ascension is 101.59° then, and sidereal time in Greenwich 100.42°.
#[test]
fn the_stars_are_where_the_almanac_has_them() {
    let star = |lon: f64, lat: f64| {
        let (lon, lat) = (lon / RAD_TO_DEG, lat / RAD_TO_DEG);
        let (s, c) = (libm::sin(lat), libm::cos(lat));
        Vec3::new(c * libm::cos(lon), c * libm::sin(lon), s)
    };
    let sky = Sky::at(et_utc(2026, 12, 31, 23, 0, 0.0), Seconds(3600.0)).unwrap();
    let above = |lon, lat| on_the_map(sky.ground.inverse().apply(sky.stars.apply(star(lon, lat))));
    assert_near(above(88.57, 66.10).0, 90.0 - 0.74, 0.02);
    let (lat, lon) = above(104.08, -39.61);
    assert_near(lat, -16.72, 0.02);
    assert_near(lon, 101.59 - 100.42, 0.06);
}

/// How high the Sun stands over Highwatch, degrees.
fn sun_over_highwatch(et: Et) -> f64 {
    let up = Place::Highwatch.state(et).r;
    let sun = -sim::scene::earth_state(et).unwrap().r;
    libm::asin(equatorial_to_ecliptic(up).dot(sun) / up.norm() / sun.norm()) * RAD_TO_DEG
}

/// A flight in a light somebody has chosen gets the next date with that light, found here by
/// looking out of Highwatch every ten seconds for one turn round the Earth.
#[test]
fn a_chosen_light_has_a_date() {
    let a = Body::Earth.orbit().0;
    let turn = 2.0 * PI * (a * a * a / GM_EARTH).sqrt();
    for after in [now(), et_utc(2027, 6, 1, 3, 0, 0.0)] {
        let day: Vec<(f64, f64)> = (0..)
            .map(|i| f64::from(i) * 10.0)
            .take_while(|&t| t < turn)
            .map(|t| (t, sun_over_highwatch(after + Seconds(t))))
            .collect();
        let highest = day.iter().map(|d| d.1).fold(f64::MIN, f64::max);
        let lowest = day.iter().map(|d| d.1).fold(f64::MAX, f64::min);
        for height in [30.0, -18.0, 0.0] {
            assert!(lowest < height && height < highest);
            let found = lit(after, Radians(height / RAD_TO_DEG)).unwrap();
            assert_near(sun_over_highwatch(found), height, 0.1);
            // Nothing earlier would have done: the Sun crosses that height here for the first time.
            let wait = found.0 - after.0;
            let above = |d: &&(f64, f64)| d.0 < wait - 10.0 && d.1 > height;
            let below = |d: &&(f64, f64)| d.0 < wait - 10.0 && d.1 < height;
            assert!(wait >= 0.0 && wait <= turn);
            assert!(day.iter().find(above).is_none() || day.iter().find(below).is_none());
        }
        // Higher and lower than it ever gets
        let noon = lit(after, Radians(PI / 2.0)).unwrap();
        assert_near(sun_over_highwatch(noon), highest, 0.1);
        let midnight = lit(after, Radians(-PI / 2.0)).unwrap();
        assert_near(sun_over_highwatch(midnight), lowest, 0.1);
    }
}

/// The stations of the flight are the Highwatch of the map: same place and speed among the stars,
/// at the start and an hour later.
#[test]
fn the_flight_and_the_map_have_the_station_in_the_same_place() {
    let turn = axes(now());
    let mut s = State::empty(1);
    s.universe = Some(now());
    for minutes in [0.0, 13.0, 60.0] {
        s.time = Seconds(minutes * 60.0);
        let (r, v) = s.station(Station::Highwatch);
        let there = Place::Highwatch.state(now() + s.time);
        assert!((turn.apply(r) - there.r).norm() < 0.5, "{minutes}");
        assert!((turn.apply(v) - there.v).norm() < 1e-3, "{minutes}");
    }
    // Greenwich and the station turn against the same stars.
    let sky = Sky::at(now(), s.time).unwrap();
    let (r, _) = s.station(Station::Highwatch);
    let there = Place::Highwatch.state(now() + s.time).r;
    let turned = sim::region::earth_rotation_angle(now() + s.time).0;
    let (lat, lon) = on_the_map(sky.ground.inverse().apply(r));
    let (dec, ra) = on_the_map(there);
    assert_near(lat, dec, 1e-6);
    let gap = (lon - (ra - turned * RAD_TO_DEG)) / 360.0;
    assert_near((gap - gap.round()) * 360.0, 0.0, 1e-6);
}

/// The map shows a ship where the flight has it, docked and on its way, now and an hour later.
#[test]
fn the_map_shows_the_ship_where_it_flies() {
    let later = now() + Seconds(3_600.0);
    for et in [now(), later] {
        let (r, v) = highwatch(et);
        let ahead = v / v.norm();
        // Carillon is five kilometres ahead on the same orbit, Longshore three behind.
        let gap = |s: Station| station_on_map(s, et).r - r;
        assert!((gap(Station::Carillon) - ahead * 5_000.0).norm() < 1e-3);
        assert!((gap(Station::Longshore) + ahead * 3_000.0).norm() < 1e-3);
        // Over the ground: the sky's own coordinates, less the turn of the Earth.
        let (dec, ra) = on_the_map(Place::Highwatch.state(et).r);
        let (lat, lon) = station_on_map(Station::Highwatch, et).below(et);
        let turned = sim::region::earth_rotation_angle(et).0;
        assert_near(lat.0 * RAD_TO_DEG, dec, 1e-6);
        let gap = (lon.0 + turned) / (2.0 * PI) - ra / 360.0;
        assert_near(gap - gap.round(), 0.0, 1e-9);
        let turned = station_on_map(Station::Highwatch, et).attitude;
        assert!((turned.apply(Vec3::new(1.0, 0.0, 0.0)) - ahead).norm() < 1e-9);
        assert!((turned.apply(Vec3::new(0.0, 1.0, 0.0)) - r / r.norm()).norm() < 1e-9);
        // Docked, a ship goes along with its station, nose to the port. Highwatch's looks back
        // to Longshore, so the nose points ahead.
        let ship = Record {
            place: Whereabouts::Docked(Port::HIGHWATCH),
            ..Record::new(Class::Kestrel, et)
        };
        let ship = ship.on_map();
        assert!((ship.r - r).norm() < 300.0 && (ship.r - r).dot(ahead) < -100.0);
        assert!((ship.v - v).norm() < 1.0);
        assert!((ship.attitude.apply(Vec3::new(1.0, 0.0, 0.0)) - ahead).norm() < 1e-9);
    }
    let place = Vec3::new(9_000.0, -4_000.0, 2_500.0);
    let start = free(place, Vec3::new(30.0, 5.0, -80.0));
    let mut a = Arena::universe(1, now());
    let id = a.bring(&start);
    for _ in 0..60 * 60 {
        a.step(&[]);
    }
    let ship = a.world.fight.crafts[a.index(id).unwrap()].ship;
    let minute = a.record(id).unwrap();
    assert_near(minute.at.0 - now().0, 60.0, 1e-6);
    let there = minute.on_map();
    let turn = |v: Vec3| equatorial_to_ecliptic(axes(now()).apply(v));
    assert!((turn(ship.r) - there.r).norm() < 1e-3);
    assert!((turn(ship.v) - there.v).norm() < 1e-6);
    let nose = Vec3::new(1.0, 0.0, 0.0);
    let gap = turn(ship.attitude.apply(nose)) - there.attitude.apply(nose);
    assert!(gap.norm() < 1e-9);
}

/// The Highwatch of the map, seen from the centre of the Earth.
fn highwatch(et: Et) -> (Vec3, Vec3) {
    let s = Place::Highwatch.state(et);
    (equatorial_to_ecliptic(s.r), equatorial_to_ecliptic(s.v))
}

/// Runge–Kutta of fourth order under the gravity of a point, in steps of a second.
fn fall(mut r: Vec3, mut v: Vec3, seconds: u32) -> (Vec3, Vec3) {
    let pull = |r: Vec3| r * (-GM_EARTH / (r.norm() * r.norm() * r.norm()));
    for _ in 0..seconds {
        let (a, b) = (v, pull(r));
        let (c, d) = (v + b * 0.5, pull(r + a * 0.5));
        let (e, f) = (v + d * 0.5, pull(r + c * 0.5));
        let (g, h) = (v + f, pull(r + e));
        r = r + (a + 2.0 * c + 2.0 * e + g) * (1.0 / 6.0);
        v = v + (b + 2.0 * d + 2.0 * f + h) * (1.0 / 6.0);
    }
    (r, v)
}

#[test]
fn an_orbit_goes_on_by_itself() {
    let circle = (GM_EARTH / Body::Earth.orbit().0).sqrt();
    let near = Vec3::new(0.0, Body::Earth.orbit().0, 0.0);
    for (r, v, seconds) in [
        // Round, long and backwards, on the way up from the middle of a long one.
        (near, Vec3::new(circle, 0.0, 0.0), 700),
        (near, Vec3::new(1.3 * circle, 0.0, 900.0), 9_000),
        (near * 1.5, Vec3::new(-0.8 * circle, 900.0, 300.0), 12_345),
    ] {
        let far = drift(Body::Earth, r, v, Seconds(f64::from(seconds))).expect("a safe orbit");
        let near = fall(r, v, seconds);
        assert!((far.0 - near.0).norm() < 5.0, "{}", (far.0 - near.0).norm());
        assert!((far.1 - near.1).norm() < 0.01);
        // Kepler's third law: once round and everything is as before. A thousand times too.
        let a = 1.0 / (2.0 / r.norm() - v.dot(v) / GM_EARTH);
        let round = 2.0 * PI * (a * a * a / GM_EARTH).sqrt();
        for times in [1.0, 1_000.0] {
            let again = drift(Body::Earth, r, v, Seconds(times * round)).unwrap();
            assert!((again.0 - r).norm() < 0.1 * times.max(10.0) / 10.0);
        }
    }
}

#[test]
fn an_orbit_through_the_air_or_away_from_the_earth_is_not_safe() {
    let r = Vec3::new(0.0, Body::Earth.orbit().0, 0.0);
    let circle = (GM_EARTH / r.norm()).sqrt();
    let safe = |share: f64| {
        is_safe(
            Body::Earth,
            &Orbit::of(Body::Earth, r, Vec3::new(circle * share, 0.0, 0.0), 1),
        )
    };
    // The other end of the orbit from the energy: r / (2 / share² − 1). For 0.995 it is 266 km
    // high, for 0.99 only 136 km, and for 1.3 it lies at 30,500 km.
    assert!(safe(1.0) && safe(0.995) && safe(1.3));
    assert!(!safe(0.99) && !safe(0.0));
    // At 1.41 it would be 1.1 million kilometres away, from √2 on the ship never comes back.
    assert!(!safe(1.41) && !safe(1.5));
}

fn free(r: Vec3, v: Vec3) -> Record {
    Record {
        fuel: Kilograms(12_345.0),
        hull: 0.4,
        tubes: 2,
        decoys: 1,
        lost: 3,
        place: Whereabouts::Free {
            body: Body::Earth,
            r,
            v,
            attitude: Attitude::about(Vec3::new(0.0, 0.6, 0.8), 1.0),
            goal: Station::Longshore,
        },
        ..Record::new(Class::Heron, now())
    }
}

#[test]
fn after_a_short_break_everything_is_as_it_was() {
    let kept = free(Vec3::new(900.0, 50.0, -400.0), Vec3::new(-20.0, 3.0, 1.0));
    let later = kept.by(now() + BREAK);
    assert_eq!(
        later,
        Record {
            at: later.at,
            ..kept
        }
    );
    // Also where it would end badly: nobody loses a ship by loading the page again.
    let falling = free(Vec3::new(0.0, -300e3, 90e3), Vec3::new(500.0, -300.0, 0.0));
    let later = falling.by(now() + Seconds(60.0));
    assert_eq!(later.place, falling.place);
}

#[test]
fn near_a_station_the_computer_docks_where_the_player_was_heading() {
    let kept = free(Vec3::new(900.0, 50.0, -400.0), Vec3::new(-20.0, 3.0, 1.0));
    for hours in [0.05, 1.0, 5_000.0] {
        let later = kept.by(now() + Seconds(hours * 3600.0));
        assert_eq!(later.place, Whereabouts::Docked(Port::LONGSHORE));
        assert_eq!((later.fuel, later.hull, later.lost), (kept.fuel, 0.4, 3));
        assert_eq!(
            (later.class, later.tubes, later.decoys),
            (Class::Heron, 2, 1)
        );
        assert_eq!(later.by(later.at + Seconds(9e6)).place, later.place);
    }
}

#[test]
fn who_would_not_come_back_is_brought_home() {
    let home = Whereabouts::Docked(Port::first(Station::Carillon));
    // On the way into the air, straight up and away.
    for (r, v) in [
        (Vec3::new(0.0, -300e3, 90e3), Vec3::new(500.0, -300.0, 0.0)),
        (Vec3::new(0.0, 900e3, 0.0), Vec3::new(4_000.0, 9_000.0, 0.0)),
    ] {
        assert_eq!(free(r, v).by(now() + Seconds(200.0)).place, home);
    }
}

/// The ship that goes on while nobody looks is where it would be if somebody had looked.
#[test]
fn an_orbit_is_the_same_with_and_without_the_player() {
    let mut s = State::empty(1);
    s.universe = Some(now());
    let i = 0;
    s.enter(1, Class::Albatross, Start::Approach);
    s.resume(
        i,
        &free(Vec3::new(300e3, 60e3, 20e3), Vec3::new(40.0, -15.0, 60.0)),
    );
    let kept = s.record(i).unwrap();
    assert_eq!(s.coast(Seconds(4_000.0)).0, 4_000.0);
    let there = now() + s.time;
    let mut t = State::empty(2);
    t.universe = Some(there);
    t.enter(1, Class::Kestrel, Start::Approach);
    t.resume(i, &kept.by(there));
    let stars = |s: &State| {
        let ship = &s.fight.crafts[i].ship;
        let turn = axes(s.universe.unwrap());
        (turn.apply(ship.r), turn.apply(ship.v))
    };
    let (a, b) = (stars(&s), stars(&t));
    assert!((a.0 - b.0).norm() < 5.0, "{}", (a.0 - b.0).norm());
    assert!((a.1 - b.1).norm() < 0.01);
    // The nose keeps its direction against the stars.
    let nose = |s: &State| axes(s.universe.unwrap()).apply(s.fight.crafts[i].ship.attitude.nose());
    assert!((nose(&s) - nose(&t)).norm() < 1e-6);
    assert_eq!(t.fight.crafts[i].ship.class, Class::Heron);
    assert_near(t.fight.crafts[i].ship.hull, 0.4, 1e-12);
}

#[test]
fn what_is_kept_comes_back_unchanged() {
    let mut s = State::empty(1);
    s.universe = Some(now());
    s.time = Seconds(777.0);
    s.enter(1, Class::Kestrel, Start::Approach);
    let docked = Record {
        place: Whereabouts::Docked(Port::carillon(6)),
        ..free(Vec3::ZERO, Vec3::ZERO)
    };
    let flying = free(Vec3::new(2_000.0, 500.0, 900.0), Vec3::new(12.0, 0.5, -7.0));
    for kept in [docked, flying] {
        s.resume(0, &kept);
        let again = s.record(0).unwrap();
        let bare = |r: Record| Record {
            place: docked.place,
            lost: 0,
            at: now(),
            ..r
        };
        assert_eq!(bare(again), bare(kept));
        assert_eq!(again.at, now() + Seconds(777.0));
        match (again.place, kept.place) {
            (
                Whereabouts::Free {
                    body: Body::Earth,
                    r,
                    v,
                    attitude,
                    goal,
                },
                Whereabouts::Free {
                    body: Body::Earth,
                    r: r0,
                    v: v0,
                    attitude: a0,
                    goal: g0,
                },
            ) => {
                assert!((r - r0).norm() < 1e-6 && (v - v0).norm() < 1e-6);
                assert!((attitude.nose() - a0.nose()).norm() < 1e-9);
                assert_eq!(goal, g0);
            }
            (a, b) => assert_eq!(a, b),
        }
    }
    // Outside of the universe nothing is kept.
    s.universe = None;
    assert_eq!(s.record(0), None);
}

#[test]
fn a_taken_port_is_left_to_whoever_is_there() {
    let mut a = Arena::universe(1, now());
    let at = |port| Record {
        place: Whereabouts::Docked(port),
        ..Record::new(Class::Kestrel, now())
    };
    // Carillon has room for everybody, whatever berth they had.
    for _ in 0..8 {
        a.bring(&at(Port::carillon(2)));
    }
    let mut berths: Vec<u8> = (a.world.flights.iter())
        .map(|f| match f.phase {
            Phase::Docked(p) => p.berth,
            other => panic!("{other:?}"),
        })
        .collect();
    assert_eq!(berths[0], 2);
    berths.sort_unstable();
    assert_eq!(berths, (0..8).collect::<Vec<_>>());
    // Highwatch has one port: the second ship waits before it, at rest and out of its way.
    let mut a = Arena::universe(1, now());
    a.bring(&at(Port::HIGHWATCH));
    a.bring(&at(Port::HIGHWATCH));
    assert_eq!(a.world.flights[0].phase, Phase::Docked(Port::HIGHWATCH));
    assert_eq!(a.world.flights[1].phase, Phase::Free);
    let p = a.world.local(1);
    assert!((p.port() - Port::HIGHWATCH.place()).norm() > 300.0);
    assert!(p.v.norm() < 1e-6);
    for _ in 0..600 {
        a.step(&[]);
    }
    assert!(a.world.local(1).v.norm() < 1.0);
}

/// The ships of players who are away lie at Carillon, but never in anybody's way.
#[test]
fn ships_of_absent_players_leave_room_for_the_others() {
    let at = |port| Record {
        place: Whereabouts::Docked(port),
        ..Record::new(Class::Heron, now())
    };
    let mut a = Arena::universe(1, now());
    let mut away = vec![
        at(Port::carillon(3)),
        free(Vec3::new(300e3, 60e3, 20e3), Vec3::ZERO),
        at(Port::HIGHWATCH),
        at(Port::LONGSHORE),
        at(Port::carillon(3)),
    ];
    let shown = a.park(&away);
    let ports = |a: &Arena| a.world.parked.iter().map(|p| p.port).collect::<Vec<_>>();
    // One keeps its berth, the next gets another one, and the others are not at Carillon.
    assert_eq!(ports(&a).len(), 2);
    assert_eq!(
        shown,
        [Some(ports(&a)[0]), None, None, None, Some(ports(&a)[1])]
    );
    assert_eq!(ports(&a)[0], Port::carillon(3));
    assert_ne!(ports(&a)[1], Port::carillon(3));
    assert!(
        a.world
            .parked
            .iter()
            .all(|p| !p.own && p.class == Class::Heron)
    );
    // However many are away: three berths stay free, and one for everybody who is there and for
    // whoever comes next.
    away.extend((0..60).map(|n| at(Port::carillon(n))));
    for there in 0..=8 {
        a.park(&away);
        assert_eq!(
            a.world.parked.len(),
            7_usize.saturating_sub(there).min(5),
            "{there} players"
        );
        let mut all = ports(&a);
        all.extend(a.world.flights.iter().filter_map(|f| match f.phase {
            Phase::Docked(p) => Some(p),
            _ => None,
        }));
        all.sort_by_key(|p| p.berth);
        all.dedup();
        assert_eq!(
            all.len(),
            a.world.parked.len() + there,
            "nobody shares a berth"
        );
        if there < 8 {
            let id = a.bring(&Record::new(Class::Kestrel, now()));
            let new = a.world.flights[a.index(id).unwrap()].phase;
            assert!(
                matches!(new, Phase::Docked(p) if p.station == Station::Carillon),
                "{there}: {new:?}"
            );
        }
    }
}

fn universe(records: &[Record]) -> (Arena, Vec<u32>) {
    let mut a = Arena::universe(1, now());
    let ids = records.iter().map(|r| a.bring(r)).collect();
    (a, ids)
}

#[test]
fn a_port_mends_only_what_it_is_told_to() {
    let worn = Record {
        place: Whereabouts::Docked(Port::carillon(0)),
        ..free(Vec3::ZERO, Vec3::ZERO)
    };
    let (mut a, ids) = universe(&[worn]);
    let me = ids[0];
    let state = |a: &Arena| {
        let c = &a.world.fight.crafts[0];
        (c.ship.fuel.0, c.ship.hull, c.tubes, c.ship.decoys)
    };
    let old = (12_345.0, 0.4, 2, 1);
    // Nothing left that could go into the tubes on the way
    a.world.fight.crafts[0].stock = 0;
    a.step(&[]);
    assert_eq!(state(&a), old);
    // Out, and in again with the docking computer.
    a.obey(me, Order::Undock);
    a.obey(me, Order::AimFor(Station::Carillon));
    let mut x = Input::default();
    x.orders.autopilot = true;
    for _ in 0..60 * 400 {
        a.step(&[(me, x)]);
        if matches!(a.world.flights[0].phase, Phase::Docked(_)) {
            break;
        }
    }
    assert!(matches!(a.world.flights[0].phase, Phase::Docked(p) if p.station == Station::Carillon));
    let c = state(&a);
    assert!(
        c.0 < old.0 && c.0 > 0.9 * old.0,
        "flying costs a little: {}",
        c.0
    );
    assert_eq!((c.1, c.2, c.3), (0.4, 2, 1));
    // Another kind of ship has the same marks. Nobody changes over anywhere but there.
    a.obey(me, Order::Board(Class::Albatross));
    assert_eq!(a.world.fight.crafts[0].ship.class, Class::Albatross);
    assert_eq!(state(&a), c);
    a.obey(me, Order::Undock);
    a.obey(me, Order::Board(Class::Kestrel));
    assert_eq!(a.record(me).unwrap().class, Class::Albatross);
    assert_eq!(a.seats[0].class, Class::Albatross);
    a.obey(me, Order::Refit);
    let big = Class::Albatross;
    assert_eq!(state(&a), (TANK.0, 1.0, tubes(big), DECOYS));
    assert_eq!(a.record(me).unwrap().stock, magazine(big));
}

#[test]
fn for_testing_a_ship_can_be_brought_home_from_anywhere() {
    let (mut a, ids) = universe(&[
        free(Vec3::new(300e3, 60e3, 20e3), Vec3::ZERO),
        Record::new(Class::Kestrel, now()),
    ]);
    a.obey(ids[0], Order::Travel(Station::Carillon));
    let there = a.world.flights[0].phase;
    assert!(matches!(there, Phase::Docked(p) if p.station == Station::Carillon));
    assert_ne!(there, a.world.flights[1].phase);
    assert_near(a.world.fight.crafts[0].ship.hull, 0.4, 0.0);
    // In a room neither works: there they would be a way out of a fight.
    let mut room = Arena::new(1, sim::arena::Setup::default());
    let me = room.enter(Pilot::Player, Class::Kestrel);
    room.world.begin(0, Start::Meeting(0));
    room.world.fight.crafts[0].ship.hull = 0.4;
    let before = room.world.clone();
    room.obey(me, Order::Refit);
    room.obey(me, Order::Travel(Station::Carillon));
    assert_eq!(room.world, before);
}

#[test]
fn players_cannot_harm_each_other() {
    let (mut a, ids) = universe(&[
        free(Vec3::new(9_000.0, 0.0, 0.0), Vec3::new(25.0, 0.0, 0.0)),
        free(Vec3::new(9_260.0, 0.0, 0.0), Vec3::new(-25.0, 0.0, 0.0)),
    ]);
    let mut x = Input::default();
    x.orders.defence = true;
    x.rules.steering = sim::helm::Steering::Direct;
    x.rules.stop_turning = false;
    x.controls = Controls {
        fire: true,
        decoy: true,
        ..Controls::default()
    };
    a.obey(ids[0], Order::Launch(ids[1]));
    let mut near = f64::INFINITY;
    for _ in 0..60 * 12 {
        a.step(&[(ids[0], x), (ids[1], x)]);
        let f = &a.world.fight;
        near = near.min((f.crafts[0].ship.r - f.crafts[1].ship.r).norm());
        assert!(f.rounds.is_empty() && f.missiles.is_empty() && f.decoys.is_empty());
    }
    assert!(near < 160.0, "they have met: {near}");
    for c in &a.world.fight.crafts {
        assert_near(c.ship.hull, 0.4, 0.0);
    }
}

#[test]
fn a_lost_ship_is_a_new_one_at_carillon() {
    let (mut a, ids) = universe(&[free(Vec3::new(9_000.0, 0.0, 0.0), Vec3::ZERO)]);
    a.world.fight.crafts[0].ship.hull = 0.0;
    a.step(&[]);
    assert!(matches!(a.world.flights[0].phase, Phase::Lost(_)));
    // Whoever leaves now finds the new ship, too.
    let kept = a.record(ids[0]).unwrap();
    assert_eq!(
        kept.place,
        Whereabouts::Docked(Port::first(Station::Carillon))
    );
    assert_eq!((kept.hull, kept.fuel, kept.lost), (1.0, TANK, 4));
    for _ in 0..(BACK_AFTER.0 * 60.0) as u32 + 1 {
        a.step(&[]);
    }
    assert!(matches!(a.world.flights[0].phase, Phase::Docked(p) if p.station == Station::Carillon));
    assert_eq!(a.record(ids[0]).unwrap().lost, 4);
    assert_near(a.world.fight.crafts[0].ship.hull, 1.0, 0.0);
}

/// Who has come back but has not yet taken the sticks sends what the ship's computer would do:
/// for the ship it makes no difference.
#[test]
fn the_ship_goes_on_the_same_before_the_player_takes_over() {
    let start = [
        free(
            Vec3::new(8_000.0, -900.0, 700.0),
            Vec3::new(-20.0, 4.0, 6.0),
        ),
        free(Vec3::new(0.0, -150e3, 0.0), Vec3::new(-400.0, 0.0, 0.0)),
    ];
    let (mut a, ids) = universe(&start);
    let (mut b, _) = universe(&start);
    for &id in &ids {
        a.hand_over(id, Pilot::Computer);
    }
    for _ in 0..60 * 30 {
        a.step(&[]);
        let given: Vec<_> = ids
            .iter()
            .zip(0..)
            .map(|(&id, i)| (id, alone(&b.world, i)))
            .collect();
        b.step(&given);
    }
    assert!(alone(&b.world, 0).orders.autopilot);
    assert!(alone(&b.world, 1).controls.halt);
    for i in 0..2 {
        assert_eq!(a.world.fight.crafts[i].ship, b.world.fight.crafts[i].ship);
    }
}

/// While others are there, the ship of somebody who has left does what they would find anyway.
#[test]
fn without_a_player_the_ship_docks_or_stays_on_its_orbit() {
    let (mut a, ids) = universe(&[
        Record::new(Class::Heron, now()),
        free(Vec3::new(300e3, 60e3, 20e3), Vec3::new(40.0, -15.0, 60.0)),
        free(Vec3::new(0.0, -150e3, 0.0), Vec3::new(-400.0, 0.0, 0.0)),
    ]);
    a.obey(ids[0], Order::Undock);
    for id in &ids {
        a.hand_over(*id, Pilot::Computer);
    }
    let orbit = |a: &Arena, i: usize| a.world.orbit(i, 1);
    let before = orbit(&a, 1);
    assert!(!is_safe(Body::Earth, &orbit(&a, 2)));
    let mut docked = None;
    for t in 0..60 * 600 {
        a.step(&[]);
        if docked.is_none() && matches!(a.world.flights[0].phase, Phase::Docked(_)) {
            docked = Some(t / 60);
        }
    }
    // Five kilometres to Highwatch, where the way usually leads from Carillon.
    println!("docked after {docked:?} s");
    assert_eq!(a.world.flights[0].phase, Phase::Docked(Port::HIGHWATCH));
    let after = orbit(&a, 1);
    assert_near(after.low.0, before.low.0, 10.0);
    assert_near(after.high.unwrap().0, before.high.unwrap().0, 10.0);
    // This one would have ended in the air.
    assert!(
        is_safe(Body::Earth, &orbit(&a, 2)),
        "{:?}",
        orbit(&a, 2).low
    );
    assert_near(a.world.fight.crafts[2].ship.hull, 0.4, 0.0);
}

#[test]
fn the_traffic_follows_the_calendar() {
    let (a, b) = (Arena::universe(1, now()), Arena::universe(9, now()));
    assert_eq!(a.world.vessels, b.world.vessels);
    let mut c = Arena::universe(1, now());
    for _ in 0..600 {
        c.step(&[]);
    }
    let d = Arena::universe(5, now() + Seconds(10.0));
    for (x, y) in c.world.vessels.iter().zip(&d.world.vessels) {
        assert_eq!(x.name, y.name);
        assert!(
            (x.r - y.r).norm() < 0.01,
            "{}: {}",
            x.name,
            (x.r - y.r).norm()
        );
    }
}
