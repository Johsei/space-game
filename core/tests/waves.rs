//! Waves of attackers (E-063).

use sim::bots::{self, Skill};
use sim::class::Class;
use sim::pilot::Attitude;
use sim::sortie::{HARBOUR, Input, Orders, Phase, Start, State};
use sim::units::Seconds;
use sim::vec3::Vec3;
use sim::waves::{Assault, BREAK, MOST_SHIPS, wave};

const SKILLS: [Skill; 3] = [Skill::Easy, Skill::Medium, Skill::Hard];

fn raid(seed: u32, class: Class, skill: Skill) -> (State, Assault) {
    let mut s = State::alone(seed, class, Some(Start::Raid));
    let a = Assault::begin(&mut s, skill, Seconds(1.0));
    (s, a)
}

#[test]
fn real_ships_come_in_rising_number() {
    for skill in SKILLS {
        for players in [1, 2, 4, 8] {
            let all: Vec<_> = (1..=40).map(|n| wave(n, players, skill)).collect();
            assert!(all[0].ships.is_empty() && all[0].drones > 0);
            for (w, next) in all.iter().zip(&all[1..]) {
                assert!(w.ships.len() <= next.ships.len() && w.hull <= 1.0);
                let first = next.ships[0].0;
                assert!(next.ships.iter().all(|s| s.0.heft() <= first.heft()));
            }
            assert_eq!(all[39].ships.len(), MOST_SHIPS);
        }
    }
    let alone = |n| wave(n, 1, Skill::Medium).ships.len();
    assert_eq!([2, 5, 8, 11].map(alone), [1, 2, 3, 4]);
    assert!(wave(5, 4, Skill::Medium).ships.len() > alone(5));
}

#[test]
fn the_autopilot_holds_out_some_waves_and_someone_asleep_does_not() {
    let held = |seed, autopilot| {
        let (mut s, mut a) = raid(seed, Class::ALL[seed as usize % 3], Skill::Medium);
        let x = Input {
            orders: Orders {
                autopilot,
                defence: autopilot,
                ..Orders::default()
            },
            ..Input::default()
        };
        while s.flights[0].phase == Phase::Free && s.time.0 < 420.0 && a.held < 3 {
            a.step(&mut s, x);
        }
        a.held
    };
    let sum = |autopilot| (0..9).map(|seed| held(seed, autopilot)).sum::<u32>();
    let (awake, asleep) = (sum(true), sum(false));
    assert!(awake >= 18 && asleep <= 4, "{awake} {asleep} of 27");
}

#[test]
fn a_harbour_keeps_them_waiting_and_nobody_arrives_in_one() {
    let mut s = State::alone(3, Class::Kestrel, None);
    let mut a = Assault::begin(&mut s, Skill::Medium, Seconds(1.0));
    for _ in 0..600 {
        a.step(&mut s, Input::default());
    }
    assert_eq!((a.wave, s.fight.crafts.len()), (0, 1), "docked");
    for seed in 0..12 {
        // Five kilometres from Carillon: some directions lead right through its harbour.
        let (mut s, mut a) = raid(seed, Class::Kestrel, Skill::Medium);
        a.wave = 9;
        while s.fight.crafts.len() == 1 {
            a.step(&mut s, Input::default());
        }
        for i in 1..s.fight.crafts.len() {
            assert!(!s.fight.crafts[i].shelter);
            assert!(s.station_distance(i) > HARBOUR);
        }
    }
}

#[test]
fn the_crew_mends_and_loads_between_two_waves() {
    let (mut s, mut a) = raid(5, Class::Heron, Skill::Medium);
    while a.wave == 0 {
        a.step(&mut s, Input::default());
    }
    // Until everything of the first wave is there.
    for _ in 0..330 {
        a.step(&mut s, Input::default());
    }
    s.fight.drones.clear();
    s.fight.missiles.clear();
    let own = &mut s.fight.crafts[0];
    (own.ship.hull, own.ship.damage.jets, own.tubes) = (0.2, 0b111, 0);
    a.step(&mut s, Input::default());
    a.step(&mut s, Input::default());
    let own = &s.fight.crafts[0];
    assert!((own.ship.hull - 0.7).abs() < 1e-9 && own.tubes > 3);
    assert_eq!(own.ship.damage.jets.count_ones(), 1);
    assert!(a.held == 1 && a.pause > BREAK.0 - 0.1);
}

/// Shares of single missiles and of pairs that kill the drone they were sent after.
#[test]
fn a_drone_defends_itself_but_not_against_two() {
    // The ship itself stays out of it.
    let idle = Input {
        orders: Orders {
            defence: false,
            ..Orders::default()
        },
        ..Input::default()
    };
    let kills = |missiles: u32, aimed: bool| {
        (0..40)
            .filter(|&seed| {
                let mut s = State::alone(seed, Class::Kestrel, Some(Start::Raid));
                s.call(0, sim::sortie::Attack::Drones);
                while s.fight.drones.is_empty() {
                    s.step(&[idle]);
                }
                s.fight.drones.truncate(1);
                let id = s.fight.drones[0].id;
                if aimed {
                    let to = s.fight.drones[0].r - s.fight.crafts[0].ship.r;
                    s.fight.crafts[0].ship.attitude = Attitude::facing(to / to.norm());
                }
                let mut sent = 0;
                for step in 0..1500 {
                    if sent < missiles && step % 20 == 0 {
                        s.launch(0, id);
                        sent += 1;
                    }
                    s.step(&[idle]);
                    if s.fight.drones.is_empty() {
                        return true;
                    }
                }
                false
            })
            .count()
    };
    for aimed in [false, true] {
        let (one, two) = (kills(1, aimed), kills(2, aimed));
        println!("{one} {two}");
        assert!(
            (10..=32).contains(&one) && two >= 24 && two > one,
            "{one} {two} of 40"
        );
    }
}

/// Two that fly at each other with 400 m/s pass, whoever sits at the helm.
#[test]
fn computer_pilots_do_not_ram() {
    for seed in 0..12 {
        let mut s = State::alone(seed, Class::Kestrel, Some(Start::Raid));
        s.enter(2, Class::Albatross, Start::Raid);
        let there = s.fight.crafts[0].ship.r + Vec3::new(0.0, 0.0, 3_000.0);
        s.fight.crafts[1].ship.r = there;
        s.fight.crafts[0].ship.v = s.fight.crafts[0].ship.v + Vec3::new(0.0, 0.0, 200.0);
        s.fight.crafts[1].ship.v = s.fight.crafts[1].ship.v - Vec3::new(0.0, 0.0, 200.0);
        let mut near = f64::INFINITY;
        for _ in 0..1200 {
            let x: Vec<Input> = (0..2)
                .map(|i| bots::duel(&s, i, SKILLS[(seed as usize + i) % 3]).0)
                .collect();
            for c in &mut s.fight.crafts {
                c.ship.hull = 1.0;
            }
            s.step(&x);
            near = near.min((s.fight.crafts[0].ship.r - s.fight.crafts[1].ship.r).norm());
        }
        assert!(near > 60.0, "{near} m with seed {seed}");
    }
}

/// Three from different distances: their missiles are there at the same time.
#[test]
fn salvos_of_several_arrive_together() {
    let mut s = State::alone(1, Class::Kestrel, Some(Start::Raid));
    let own = s.fight.crafts[0].ship;
    for far in [2_600.0, 3_600.0, 4_800.0] {
        s.enter(2, Class::Heron, Start::Raid);
        let c = s.fight.crafts.last_mut().unwrap();
        (c.ship.r, c.ship.v) = (own.r + Vec3::new(0.0, 0.0, far), own.v);
    }
    let mut there = [None; 4];
    while s.time.0 < 40.0 && there[1..].iter().any(Option::is_none) {
        for i in 1..4 {
            // They stay where they are, so that only the choice of the moment counts.
            if let (_, Some(id)) = bots::duel(&s, i, Skill::Medium) {
                s.launch(i, id);
            }
        }
        s.step(&[Input::default(); 4]);
        s.fight.crafts[0].ship.hull = 1.0;
        for m in &s.fight.missiles {
            let i = s.fight.index(m.by).unwrap();
            if (m.r - s.fight.crafts[0].ship.r).norm() < 400.0 {
                there[i].get_or_insert(s.time.0);
            }
        }
    }
    let times: Vec<f64> = there[1..].iter().map(|t| t.expect("a salvo")).collect();
    let (first, last) = times
        .iter()
        .fold((f64::INFINITY, 0.0_f64), |(a, b), &t| (a.min(t), b.max(t)));
    println!("{times:?}");
    assert!(last - first < 2.5, "{times:?}");
}
