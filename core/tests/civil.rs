//! The civil traffic (E-048): the timetable has to be possible for ships, and nobody may come
//! near anybody else, a wall or the way to a player's dock.

use std::collections::BTreeMap;

use sim::body::Body;
use sim::civil::{Kind, OUT_OF_SIGHT, Vessel, vessels};
use sim::class::Class;
use sim::pilot::State;
use sim::sortie::MEETING;
use sim::station::solids;
use sim::{Seconds, Vec3};

/// Longer than two rounds of the slowest route, s.
const LONG: u32 = 6_000;

fn balls(x: &Vessel) -> Vec<(Vec3, f64)> {
    let put = |b: &(Vec3, f64)| (x.r + x.attitude.apply(b.0), b.1);
    x.kind.hull().iter().map(put).collect()
}

fn room(a: &[(Vec3, f64)], b: &[(Vec3, f64)]) -> f64 {
    let all = a.iter().flat_map(|x| b.iter().map(move |y| (x, y)));
    all.map(|(x, y)| (x.0 - y.0).norm() - x.1 - y.1)
        .fold(f64::INFINITY, f64::min)
}

#[test]
fn there_is_always_something_going_on() {
    let mut kinds = BTreeMap::new();
    let mut busy = 0;
    for t in (0..LONG).step_by(20) {
        let all = vessels(Body::Earth, Seconds(f64::from(t)));
        let moving = all.iter().filter(|x| x.v.norm() > 1.0).count();
        assert!(all.len() >= 10 && moving >= 1, "{t}: {moving}");
        busy += moving;
        for x in all {
            *kinds.entry(format!("{:?}", x.kind)).or_insert(0) += 1;
        }
    }
    assert_eq!(kinds.len(), Kind::ALL.len(), "{kinds:?}");
    let mean = busy as f64 / f64::from(LONG / 20);
    assert!(mean > 4.0, "{mean} on their way");
}

#[test]
fn hulls_are_as_long_as_they_say() {
    for kind in Kind::ALL {
        let nose = kind.hull().iter().map(|b| b.0.x + b.1);
        let tail = kind.hull().iter().map(|b| b.0.x - b.1);
        let long = nose.fold(f64::MIN, f64::max) - tail.fold(f64::MAX, f64::min);
        assert!((long - kind.length()).abs() < 1.5, "{kind:?}: {long}");
    }
}

/// Velocity is the change of place, and no piece of the way needs more than the engines have.
#[test]
fn nobody_jumps_and_nobody_is_stronger_than_the_engines() {
    // Near the Earth and at the Moon
    Body::ALL
        .into_iter()
        .for_each(nobody_jumps_and_nobody_is_stronger_than_the_engines_at);
}

fn nobody_jumps_and_nobody_is_stronger_than_the_engines_at(body: Body) {
    let dt = 0.02;
    for t in 0..LONG {
        let t = f64::from(t) + 0.37;
        let (a, b) = (vessels(body, Seconds(t)), vessels(body, Seconds(t + dt)));
        for x in &a {
            let Some(y) = b.iter().find(|y| y.name == x.name) else {
                assert!(x.r.norm() > OUT_OF_SIGHT - 100.0);
                continue;
            };
            let drive = x.kind.drive();
            let mean = (x.v + y.v) / 2.0;
            let gone = (y.r - x.r) / dt;
            assert!((gone - mean).norm() < 0.02, "{} {t}: {gone:?}", x.name);
            let push = (y.v - x.v).norm() / dt;
            let most = drive.engine.max(drive.creep);
            assert!(push < most * 1.01, "{} {t}: {push} m/s²", x.name);
            assert!(x.v.norm() < drive.speed * 1.001);
            let turned = (x.attitude.nose() - y.attitude.nose()).norm() / dt;
            assert!((turned - x.rate.norm()).abs() < 0.01, "{} {t}", x.name);
            // The nose looks along the thrust while the main engine burns.
            if x.engine > 0.0 && y.engine > 0.0 {
                let along = (y.v - x.v).dot(x.attitude.nose()) / dt;
                assert!((along - x.engine).abs() < 0.02, "{} {t}: {along}", x.name);
            }
        }
    }
}

#[test]
fn nobody_comes_near_anybody_else() {
    // Near the Earth and at the Moon
    Body::ALL
        .into_iter()
        .for_each(nobody_comes_near_anybody_else_at);
}

fn nobody_comes_near_anybody_else_at(body: Body) {
    let mut least: BTreeMap<(&str, &str), (f64, u32)> = BTreeMap::new();
    for t in 0..3 * LONG {
        let all = vessels(body, Seconds(f64::from(t)));
        for (i, a) in all.iter().enumerate() {
            for b in &all[..i] {
                if (a.r - b.r).norm() > 400.0 {
                    continue;
                }
                let mut gap = room(&balls(a), &balls(b));
                // Two at piers of the same station lie closer, and slowly.
                let slow = |x: &Vessel| x.docked || x.engine == 0.0 && x.v.norm() < 12.0;
                if slow(a)
                    && slow(b)
                    && body
                        .stations()
                        .iter()
                        .any(|s| (a.r - s.centre()).norm() < s.size().max(300.0))
                {
                    assert!(gap > 15.0, "{} {} {t}: {gap}", a.name, b.name);
                    gap += 25.0;
                }
                let x = least.entry((b.name, a.name)).or_insert((gap, t));
                if gap < x.0 {
                    *x = (gap, t);
                }
            }
        }
    }
    for (who, (gap, t)) in &least {
        println!("{who:?}: {gap:.0} m at {t} s");
        // A tug beside its freighter is there on purpose.
        let beside = ["Cassiopeia", "Halcyon", "Long Harvest"].contains(&who.0);
        assert!(*gap > if beside { 15.0 } else { 40.0 }, "{who:?} {gap} {t}");
    }
}

#[test]
fn nobody_touches_a_wall_or_leaves_a_plume_on_one() {
    // Near the Earth and at the Moon
    Body::ALL
        .into_iter()
        .for_each(nobody_touches_a_wall_or_leaves_a_plume_on_one_at);
}

fn nobody_touches_a_wall_or_leaves_a_plume_on_one_at(body: Body) {
    let mut least: BTreeMap<&str, (f64, u32)> = BTreeMap::new();
    // Every other second, for as long as it takes the slow turning walls to stand anywhere.
    for t in (0..2 * LONG).step_by(2) {
        let sun = Vec3::new(1.0, 0.0, 0.0);
        let stations = body.stations();
        let walls: Vec<_> = stations.iter().map(|&s| solids(s, t * 60, sun)).collect();
        for x in vessels(body, Seconds(f64::from(t))) {
            for (station, walls) in stations.iter().zip(&walls) {
                if (x.r - station.centre()).norm() > station.size() + 300.0 {
                    continue;
                }
                let gap = balls(&x).into_iter().map(|b| station.room(walls, b).0);
                let gap = gap.fold(f64::INFINITY, f64::min);
                if x.docked {
                    assert!(gap.abs() < 1.0, "{} is at its pier: {gap}", x.name);
                    continue;
                }
                assert!(gap > -0.6, "{} touches at {t}: {gap}", x.name);
                if x.engine > 0.0 {
                    // 150 m behind the engine nothing may be in the way.
                    let tail = x.r - x.attitude.nose() * (x.kind.length() / 2.0);
                    for k in 1..15 {
                        let at = tail - x.attitude.nose() * (10.0 * f64::from(k));
                        let gap = station.room(walls, (at, 2.0)).0;
                        assert!(gap > 5.0, "{} {t}: {gap}", x.name);
                    }
                }
                let e = least.entry(x.name).or_insert((gap, t));
                if gap < e.0 {
                    *e = (gap, t);
                }
            }
        }
    }
    println!("{least:?}");
}

/// The corridor before every port belongs to the players, and so does the meeting place.
#[test]
fn nobody_crosses_the_way_to_a_port() {
    // Near the Earth and at the Moon
    Body::ALL
        .into_iter()
        .for_each(nobody_crosses_the_way_to_a_port_at);
}

fn nobody_crosses_the_way_to_a_port_at(body: Body) {
    let meeting =
        |r: Vec3| body == Body::Earth && (r - Vec3::new(MEETING.0, 0.0, 0.0)).norm() < 6_000.0;
    for t in 0..2 * LONG {
        for x in vessels(body, Seconds(f64::from(t))) {
            assert!(!meeting(x.r), "{} {t}", x.name);
            for port in body.stations().iter().flat_map(|s| s.ports()) {
                if (x.r - port.place()).norm() > 700.0 {
                    continue;
                }
                // An Albatross docked there, and the way of its middle before it.
                let there = State::docked(Class::Albatross, port);
                let lane: Vec<(Vec3, f64)> = (0..20)
                    .map(|k| (there.r + port.axis() * (15.0 * f64::from(k)), 18.0))
                    .collect();
                let gap = room(&lane, &balls(&x));
                assert!(gap > 15.0, "{} {port:?} {t}: {gap}", x.name);
            }
        }
    }
}

#[test]
fn the_same_time_gives_the_same_picture() {
    let t = Seconds(1_234.5);
    assert_eq!(vessels(Body::Earth, t), vessels(Body::Earth, t));
}
