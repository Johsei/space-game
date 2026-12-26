//! Boarding (E-064): over to another ship, through its hull, and to its helm. Nobody is lost.

use sim::arena::{Arena, Mode, Order, Pilot, Setup, obey};
use sim::boarding::{BURN, TAKING, outside, squad};
use sim::bots::Skill;
use sim::class::Class;
use sim::combat::Happening;
use sim::folk::{Doing, Role};
use sim::inside::ship;
use sim::person::{GUN_LOAD, MAGAZINE, Person, Place, Walk};
use sim::sortie::{Input, Phase, Start, State};
use sim::units::Seconds;
use sim::waves::Assault;
use sim::{Et, Vec3};

/// A player in a Kestrel and a helpless ship of a class ahead.
fn raid(class: Class) -> (State, u32) {
    let mut s = State::new(5, Start::Raid);
    let mut a = Assault::begin_raid(&mut s, Skill::Easy, Seconds(0.1));
    a.wave = Class::ALL.iter().position(|c| *c == class).unwrap() as u32;
    for _ in 0..30 {
        a.step(&mut s, Input::default());
    }
    let id = s.fight.crafts[1].id;
    assert_eq!(s.fight.crafts[1].ship.class, class);
    // Without its guns
    s.fight.crafts[1].ship.damage.mounts = u8::MAX;
    (s, id)
}

fn steps(s: &mut State, walk: Walk, n: u32) {
    for _ in 0..n {
        let x = Input {
            walk,
            ..Input::default()
        };
        s.step(&[x]);
    }
}

/// The step in which something happens, within a time.
fn until(s: &mut State, most: Seconds, what: impl Fn(&State) -> bool) -> f64 {
    let begin = s.time.0;
    while !what(s) {
        assert!(s.time.0 - begin < most.0, "not within {most:?}");
        steps(s, Walk::default(), 1);
    }
    s.time.0 - begin
}

#[test]
fn a_pod_and_a_suit_get_through_every_hull() {
    for class in Class::ALL {
        for pod in [true, false] {
            let (mut s, id) = raid(class);
            assert!(s.can_board(0, id));
            obey(&mut s, 0, Order::GoOver(id, pod));
            let Place::Pod(_) = s.flights[0].person.place else {
                panic!("still on board");
            };
            assert!(!s.can_board(0, id), "one at a time");
            let way = until(&mut s, Seconds(45.0), |s| !s.boats.is_empty());
            // 1.1 km at half of its thrust, there and stopped again: 2 √(d/a) and the turn.
            assert!(way > 5.0, "{class:?}: {way} s");
            let hole = until(&mut s, Seconds(10.0), |s| {
                s.flights[0].person.place == Place::Ship(id)
            });
            let burn = if pod { BURN.0.0 } else { BURN.1.0 };
            assert!((hole - burn).abs() < 0.1, "{hole} s");
            // Inside, beside the wall, on the floor
            let me = s.flights[0].person;
            let plan = ship(class);
            assert!(plan.free(me.r), "{me:?}");
            let near = |b: &sim::inside::Breach| (b.at - me.r).norm() < 1.5;
            assert!(plan.breaches.iter().any(near), "{me:?}");
            let friends = s.folk.iter().filter(|f| f.role == Role::Boarder(1)).count();
            assert_eq!(friends as u32, if pod { squad(Class::Kestrel) } else { 0 });
            assert!(s.folk.iter().any(|f| f.role == Role::Crew));
            assert_eq!(s.fight.crafts[1].boarded, s.fight.crafts[0].team);
        }
    }
}

#[test]
fn a_hole_is_at_the_hull_and_leads_into_a_room() {
    for class in Class::ALL {
        for n in 0..2 {
            let (at, out) = outside(class, n);
            let b = ship(class).breaches[usize::from(n)];
            assert!(ship(class).free(b.at + Vec3::new(0.0, 0.0, -b.side * 0.7)));
            // On the same side, and outside
            assert!(at.z * b.side > b.at.z * b.side, "{class:?}");
            assert!((out.z - b.side).abs() < 1e-9);
        }
    }
}

#[test]
fn whose_pod_is_shot_down_is_at_the_own_helm_again() {
    let (mut s, id) = raid(Class::Heron);
    obey(&mut s, 0, Order::GoOver(id, true));
    steps(&mut s, Walk::default(), 60);
    s.fight.missiles.clear();
    steps(&mut s, Walk::default(), 1);
    assert!(s.flights[0].person.seated);
    let back = |h: &sim::combat::Event| h.what == Happening::TurnedBack;
    assert!(s.fight.happenings.iter().any(back));

    // So is whoever is on a ship that is destroyed, …
    let (mut s, id) = raid(Class::Heron);
    obey(&mut s, 0, Order::GoOver(id, false));
    until(&mut s, Seconds(60.0), |s| {
        s.flights[0].person.place == Place::Ship(id)
    });
    s.fight.crafts[1].ship.hull = 0.0;
    steps(&mut s, Walk::default(), 2);
    assert!(s.flights[0].person.seated);

    // … and whoever falls.
    let (mut s, id) = raid(Class::Kestrel);
    obey(&mut s, 0, Order::GoOver(id, false));
    until(&mut s, Seconds(60.0), |s| {
        s.flights[0].person.place == Place::Ship(id)
    });
    until(&mut s, Seconds(120.0), |s| s.flights[0].person.out > 0.0);
    until(&mut s, Seconds(5.0), |s| s.flights[0].person.seated);
    assert!(s.flights[0].person.health > 0.99);
}

/// Player 0 stands beside the helm of ship 1, whose crew has nobody left.
fn on_the_bridge(s: &mut State, id: u32) {
    let class = s.fight.crafts[1].ship.class;
    s.flights[0].person = Person::standing(
        Place::Ship(id),
        ship(class).helm.expect("a helm").beside,
        0.0,
    );
    steps(s, Walk::default(), 40);
    for f in &mut s.folk {
        f.doing = Doing::Down;
    }
}

#[test]
fn whoever_holds_the_bridge_has_the_ship_and_can_fly_it() {
    let (mut s, id) = raid(Class::Albatross);
    let own = s.fight.crafts[0].id;
    s.flights[0].person = Person::standing(
        Place::Ship(id),
        ship(Class::Albatross).helm.unwrap().beside,
        0.0,
    );
    steps(&mut s, Walk::default(), 40);
    assert!(s.bridge_held(id, 1), "somebody is on the bridge");
    on_the_bridge(&mut s, id);
    let time = until(&mut s, Seconds(10.0), |s| s.fight.crafts[1].team == 1);
    assert!((time - TAKING.0).abs() < 1.0, "{time} s");
    assert!(s.fight.crafts[1].prize);
    let taken = |h: &sim::combat::Event| h.what == Happening::Taken && h.to == id;
    assert!(s.fight.happenings.iter().any(taken));

    let there = s.fight.crafts[1].ship.r;
    obey(&mut s, 0, Order::SitDown);
    assert!(s.flights[0].person.seated);
    let c = &s.fight.crafts;
    assert_eq!((c[0].id, c[0].ship.class), (own, Class::Albatross));
    assert_eq!((c[1].id, c[1].ship.class), (id, Class::Kestrel));
    assert!((c[0].ship.r - there).norm() < 1.0);
    assert!(!c[0].prize && c[1].prize && c[1].team == 1);
}

#[test]
fn whoever_loses_the_own_ship_goes_on_with_the_taken_one() {
    let (mut s, id) = raid(Class::Heron);
    on_the_bridge(&mut s, id);
    until(&mut s, Seconds(10.0), |s| s.fight.crafts[1].prize);
    s.fight.crafts[0].ship.hull = 0.0;
    steps(&mut s, Walk::default(), 2);
    assert_eq!(s.flights[0].phase, Phase::Free);
    assert_eq!(s.fight.crafts[0].ship.class, Class::Heron);
    assert_eq!(s.flights[0].person.place, Place::Ship(s.fight.crafts[0].id));
}

#[test]
fn a_player_whose_ship_is_taken_gets_a_new_one() {
    let mut a = Arena::new(
        3,
        Setup {
            mode: Mode::Everyone,
            ..Setup::default()
        },
    );
    let one = a.enter(Pilot::Player, Class::Kestrel);
    let two = a.enter(Pilot::Player, Class::Heron);
    for i in 0..2 {
        a.world.begin(i, Start::Meeting(i as u32));
        a.world.fight.crafts[i].shelter = false;
    }
    // Two runs out of the pit to them
    let helm = ship(Class::Heron).helm.unwrap().beside;
    a.world.flights[1].person = Person::standing(Place::Ship(two), Vec3::new(43.0, 0.0, 0.0), 0.0);
    a.world.flights[0].person = Person::standing(Place::Ship(two), helm, 0.0);
    for _ in 0..40 {
        a.step(&[]);
    }
    for f in &mut a.world.folk {
        f.doing = Doing::Down;
    }
    for _ in 0..400 {
        a.step(&[]);
    }
    assert_eq!(a.seats.len(), 3);
    assert_eq!(a.world.fight.crafts.len(), 3);
    let prize = a.world.fight.crafts[2];
    assert_eq!(
        (prize.ship.class, prize.team, prize.prize),
        (Class::Heron, one, true)
    );
    assert_eq!(a.world.flights[0].person.place, Place::Ship(prize.id));
    let new = &a.world.fight.crafts[1];
    assert_eq!((new.id, new.team, new.prize), (two, two, false));
    assert!(a.world.flights[1].person.seated && new.shelter);
    // Once the taken ship is lost it does not come back.
    a.world.fight.crafts[2].ship.hull = 0.0;
    for _ in 0..700 {
        a.step(&[]);
    }
    assert_eq!(a.seats.len(), 2);
    assert!(a.world.flights[0].person.seated);
}

#[test]
fn nobody_boards_or_shoots_in_the_universe_or_a_harbour() {
    let (mut s, id) = raid(Class::Kestrel);
    s.universe = Some(Et(0.0));
    assert!(!s.can_board(0, id));
    s.flights[0].person = Person::standing(Place::Ship(id), Vec3::new(17.4, -1.0, 1.0), 0.0);
    assert!(!s.may_shoot(0));
    s.universe = None;
    assert!(s.may_shoot(0) && !s.can_board(0, id));
    s.fight.crafts[1].shelter = true;
    assert!(!s.may_shoot(0));
}

#[test]
fn the_gun_has_a_magazine_and_walls_stop_it() {
    let (mut s, id) = raid(Class::Heron);
    let lobby = ship(Class::Heron).breaches[0].at;
    let r = ship(Class::Heron).stand(lobby + Vec3::new(0.0, 0.0, 1.0), |_| false);
    s.flights[0].person = Person::standing(Place::Ship(id), r, 0.0);
    let walk = Walk {
        armed: true,
        aim: true,
        fire: true,
        facing: 1.5,
        ..Walk::default()
    };
    let (mut shots, mut time) = (0, 0.0);
    while s.flights[0].person.gun.loading <= 0.0 {
        steps(&mut s, walk, 1);
        time += 1.0 / 60.0;
        for x in s.shots.iter().filter(|x| x.place == Place::Ship(id)) {
            shots += 1;
            assert!((x.to - x.from).norm() < 40.0);
        }
        assert!(time < 10.0);
        s.flights[0].person.health = 1.0;
        s.folk.clear();
    }
    assert_eq!(shots, MAGAZINE);
    steps(
        &mut s,
        Walk {
            fire: false,
            ..walk
        },
        (GUN_LOAD * 60.0) as u32 + 2,
    );
    assert_eq!(s.flights[0].person.gun.rounds, MAGAZINE);
}
