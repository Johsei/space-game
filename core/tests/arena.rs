//! Rules of a room with several players (E-043).

use sim::arena::{Arena, BACK_AFTER, BREAK, MOST_BOTS, Mode, Order, Pilot, Setup, fair};
use sim::bots::{Skill, duel};
use sim::class::Class;
use sim::combat::Controls;
use sim::helm::{Jets, Rules, Steering};
use sim::pilot::{Port, Station};
use sim::sortie::{Cause, HARBOUR, Input, Phase, Start};

fn room(mode: Mode, bots: u32) -> Arena {
    Arena::new(
        1,
        Setup {
            mode,
            bots,
            skill: Skill::Medium,
        },
    )
}

/// Lets the computer play for all players for a while.
fn play(a: &mut Arena, seconds: u32, skill: Skill) {
    for i in 0..a.seats.len() {
        // Cast off and out of the docks already.
        if matches!(a.world.flights[i].phase, Phase::Docked(_)) {
            a.world.begin(i, Start::Harbour(i as u32));
        }
    }
    for _ in 0..seconds * 60 {
        let mut given = Vec::new();
        for i in 0..a.seats.len() {
            if a.seats[i].pilot == Pilot::Player {
                let (x, shot) = duel(&a.world, i, skill);
                given.push((a.seats[i].id, x));
                if let Some(target) = shot {
                    a.obey(a.seats[i].id, Order::Launch(target));
                }
            }
        }
        a.step(&given);
        assert_eq!(a.seats.len(), a.world.fight.crafts.len());
        assert_eq!(a.seats.len(), a.world.flights.len());
    }
}

#[test]
fn players_start_in_the_harbour_apart_from_each_other() {
    let mut a = room(Mode::Everyone, 0);
    for _ in 0..8 {
        a.enter(Pilot::Player, Class::Kestrel);
    }
    a.step(&[]);
    for i in 0..8 {
        assert!(a.world.station_distance(i).0 < HARBOUR.0);
        assert!(a.world.fight.crafts[i].shelter);
        for k in 0..i {
            let gap = a.world.fight.crafts[i].ship.r - a.world.fight.crafts[k].ship.r;
            assert!(gap.norm() > 60.0, "{i} and {k}: {}", gap.norm());
        }
    }
    // Everyone against everyone.
    let mut teams: Vec<u32> = a.world.fight.crafts.iter().map(|c| c.team).collect();
    teams.sort_unstable();
    teams.dedup();
    assert_eq!(teams.len(), 8);
}

#[test]
fn a_lost_ship_is_back_after_ten_seconds_as_good_as_new() {
    let mut a = room(Mode::Everyone, 0);
    let me = a.enter(Pilot::Player, Class::Kestrel);
    a.enter(Pilot::Player, Class::Kestrel);
    a.world.begin(0, Start::Meeting(0));
    a.world.fight.crafts[0].ship.hull = 0.0;
    a.world.fight.crafts[0].ship.decoys = 0;
    a.step(&[]);
    assert_eq!(a.world.flights[0].phase, Phase::Lost(Cause::Shot));
    assert_eq!(a.seats[0].lost, 1);
    let mut steps = 0;
    while a.seats[0].back > 0.0 {
        a.step(&[]);
        steps += 1;
    }
    assert!((f64::from(steps) / 60.0 - BACK_AFTER.0).abs() < 0.1);
    assert_eq!(a.world.flights[0].phase, Phase::Free);
    assert_eq!(a.world.fight.crafts[0].id, me);
    assert_eq!(a.world.fight.crafts[0].ship.hull, 1.0);
    assert!(a.world.fight.crafts[0].ship.decoys > 0);
    assert_eq!(a.seats[0].lost, 1);
}

#[test]
fn everybody_flies_with_the_same_thrusters_and_consumption() {
    let x = Input {
        rules: Rules {
            jets: Jets::Realistic,
            engine_burn: 0.0,
            jet_burn: 0.0,
            manual_roll: true,
            ..Rules::default()
        },
        ..Input::default()
    };
    let y = fair(x);
    assert_eq!((y.rules.jets, y.rules.engine_burn), (Jets::Agile, 1.0));
    assert!(y.rules.jet_burn > 0.0 && y.rules.manual_roll);
}

#[test]
fn without_a_player_the_ship_holds_still_and_defends_itself() {
    let mut a = room(Mode::Everyone, 0);
    let me = a.enter(Pilot::Player, Class::Kestrel);
    a.enter(Pilot::Player, Class::Kestrel);
    a.world.begin(0, Start::Meeting(0));
    let full = Input {
        controls: Controls {
            throttle: 1.0,
            boost: true,
            ..Controls::default()
        },
        ..Input::default()
    };
    a.step(&[(me, full)]);
    a.hand_over(me, Pilot::Computer);
    a.step(&[]);
    assert!(a.world.fight.crafts[0].defence);
    assert_eq!(a.world.fight.crafts[0].ship.engine, 0.0);
    // A missile makes it act.
    let foe = a.world.fight.crafts[1].id;
    a.world.begin(1, Start::Meeting(3));
    a.obey(foe, Order::Launch(me));
    a.obey(foe, Order::Launch(me));
    assert_eq!(a.world.fight.missiles.len(), 2);
    let mut moved: f64 = 0.0;
    for _ in 0..600 {
        a.step(&[]);
        moved = moved.max(a.world.fight.crafts[0].ship.thrust.norm());
    }
    assert!(moved > 10.0, "it evades");
}

#[test]
fn orders_reach_only_the_own_ship() {
    let mut a = room(Mode::Together, 0);
    let me = a.enter(Pilot::Player, Class::Kestrel);
    a.enter(Pilot::Player, Class::Kestrel);
    a.world.begin(0, Start::Docked(Port::HIGHWATCH));
    let before = a.world.clone();
    a.obey(99, Order::Undock);
    assert_eq!(a.world, before);
    a.obey(me, Order::Undock);
    assert_eq!(a.world.flights[0].phase, Phase::Free);
    a.obey(me, Order::AimFor(Station::Highwatch));
    assert_eq!(a.world.flights[0].goal, Port::HIGHWATCH);
    assert_eq!(a.world.flights[1], before.flights[1]);
}

#[test]
fn opponents_fill_the_room_and_come_back() {
    let mut a = room(Mode::Everyone, 99);
    assert_eq!(a.seats.len(), MOST_BOTS as usize);
    a.enter(Pilot::Player, Class::Kestrel);
    play(&mut a, 150, Skill::Hard);
    // A ship that was taken stays as one more, its pilot comes back in a new one.
    let own = a.seats.iter().filter(|s| !s.extra).count();
    assert_eq!(own, MOST_BOTS as usize + 1);
    let lost: u32 = a.seats.iter().map(|s| s.lost).sum();
    let shot: u32 = a
        .world
        .fight
        .crafts
        .iter()
        .map(|c| c.tally.ships_down)
        .sum();
    assert!(lost >= 2 && shot >= 1, "lost {lost}, shot {shot}");
}

#[test]
fn waves_come_one_after_the_other_and_grow() {
    let mut a = room(Mode::Together, 3);
    assert!(a.seats.is_empty(), "computer opponents come with the waves");
    let me = a.enter(Pilot::Player, Class::Kestrel);
    // In the harbour nothing happens.
    for _ in 0..2_000 {
        a.step(&[]);
    }
    assert_eq!(a.wave, 0);
    a.world.begin(0, Start::Meeting(0));
    a.step(&[]);
    a.step(&[]);
    assert_eq!(a.wave, 1);
    // Whoever cannot be hurt sees many waves; cut them short by hand.
    let mut most = (0, 0);
    for wave in 1..=6 {
        assert_eq!(a.wave, wave);
        for _ in 0..600 {
            a.step(&[]);
            a.world.fight.crafts[0].ship.hull = 1.0;
        }
        let ships = a.seats.iter().filter(|s| s.id != me).count();
        let drones = a.world.fight.drones.len();
        assert!(ships >= most.0 && ships + drones > 0);
        most = (ships, drones);
        a.world.fight.drones.clear();
        a.world.fight.missiles.clear();
        for i in 1..a.seats.len() {
            a.world.fight.crafts[i].ship.hull = 0.0;
        }
        a.step(&[]);
        a.step(&[]);
        assert!(a.pause > 0.0, "a break after wave {wave}");
        assert_eq!(a.best, wave);
        for _ in 0..(BREAK.0 * 60.0) as u32 + 2 {
            a.step(&[]);
            a.world.begin(0, Start::Meeting(0));
        }
    }
    assert!(most.0 >= 2, "ships in wave 6: {}", most.0);
}

#[test]
fn when_all_are_lost_at_once_it_starts_all_over() {
    let mut a = room(Mode::Together, 0);
    for _ in 0..2 {
        a.enter(Pilot::Player, Class::Kestrel);
    }
    a.pause = 0.01;
    a.world.begin(0, Start::Meeting(0));
    a.world.begin(1, Start::Meeting(1));
    a.step(&[]);
    a.step(&[]);
    a.step(&[]);
    assert_eq!(a.wave, 1);
    // One alone is not the end.
    a.world.fight.crafts[0].ship.hull = 0.0;
    a.step(&[]);
    assert_eq!(a.wave, 1);
    a.world.fight.crafts[1].ship.hull = 0.0;
    a.step(&[]);
    assert_eq!((a.wave, a.best), (0, 0));
    assert!(a.world.fight.drones.is_empty() && !a.world.fight.expected());
}

#[test]
fn players_can_hold_out_some_waves_but_not_for_ever() {
    for skill in [Skill::Easy, Skill::Medium, Skill::Hard] {
        let mut a = Arena::new(
            3,
            Setup {
                mode: Mode::Together,
                bots: 0,
                skill,
            },
        );
        a.enter(Pilot::Player, Class::Kestrel);
        a.enter(Pilot::Player, Class::Kestrel);
        play(&mut a, 420, Skill::Medium);
        println!(
            "{skill:?}: best {} now {} lost {:?}",
            a.best,
            a.wave,
            a.seats.iter().map(|s| s.lost).collect::<Vec<_>>()
        );
        assert!(a.best >= 1);
    }
}

#[test]
fn waves_do_not_drag_on() {
    // Two good players against the default: about a wave a minute, over several rooms.
    let mut waves = 0;
    for seed in 1..=4 {
        let mut a = room(Mode::Together, 0);
        a.world.fight.steps = seed * 1009;
        a.enter(Pilot::Player, Class::Kestrel);
        a.enter(Pilot::Player, Class::Kestrel);
        play(&mut a, 300, Skill::Medium);
        waves += a.best.max(a.wave);
    }
    assert!(waves >= 14, "{waves} waves in four times five minutes");
}

#[test]
fn a_new_choice_starts_all_over_with_the_same_ships() {
    let mut a = room(Mode::Everyone, 2);
    let me = a.enter(Pilot::Player, Class::Kestrel);
    play(&mut a, 30, Skill::Medium);
    a.restart(Setup {
        mode: Mode::Together,
        bots: 0,
        skill: Skill::Easy,
    });
    assert_eq!(a.seats.len(), 1);
    assert_eq!(a.seats[0].id, me);
    assert_eq!((a.wave, a.seats[0].lost), (0, 0));
    assert_eq!(a.world.fight.crafts[0].tally, Default::default());
}

#[test]
fn a_ship_without_a_player_waits_in_the_shelter() {
    let mut a = room(Mode::Everyone, 0);
    a.enter(Pilot::Computer, Class::Kestrel);
    let from = a.world.fight.crafts[0].ship.r - a.world.flights[0].origin;
    for _ in 0..60 * 60 {
        a.step(&[]);
    }
    let c = &a.world.fight.crafts[0];
    assert!((c.ship.v - c.around.reference).norm() < 0.2);
    assert!((c.ship.r - a.world.flights[0].origin - from).norm() < 20.0);
}

#[test]
fn ships_start_at_rest() {
    // Without the assistant nothing would stop them from drifting apart.
    let mut a = room(Mode::Everyone, 0);
    let ids = [
        a.enter(Pilot::Player, Class::Kestrel),
        a.enter(Pilot::Player, Class::Kestrel),
    ];
    let gap = |a: &Arena| {
        let c = &a.world.fight.crafts;
        (c[0].ship.r - c[1].ship.r).norm()
    };
    let before = gap(&a);
    let x = Input {
        rules: Rules {
            steering: Steering::Direct,
            ..Rules::default()
        },
        ..Input::default()
    };
    for _ in 0..60 * 60 {
        a.step(&[(ids[0], x), (ids[1], x)]);
    }
    let speed = |i: usize| {
        let c = &a.world.fight.crafts[i];
        (c.ship.v - c.around.reference).norm()
    };
    // Only the tides are left: n² · 2.2 km · 3 is a hundredth of a metre per second squared.
    assert!(
        speed(0) < 1.0 && speed(1) < 1.0,
        "{} {}",
        speed(0),
        speed(1)
    );
    assert!((gap(&a) - before).abs() < 25.0);
}
