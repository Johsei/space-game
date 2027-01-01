//! Several ships in one world (E-042). Expected values come from the conservation laws and from
//! the rule that no direction, place or steady motion is special.

use sim::bots::{Skill, duel};
use sim::class::Class;
use sim::combat::{Controls, Event, Happening, magazine, tubes};
use sim::condition::Crew;
use sim::pilot::{Attitude, Port, STEP, Station};
use sim::sortie::{Cause, HARBOUR, Input, Orders, Phase, Start, State};
use sim::{Seconds, Vec3};

const IDLE: Input = Input {
    controls: Controls {
        yaw: 0.0,
        pitch: 0.0,
        roll: 0.0,
        right: 0.0,
        up: 0.0,
        forward: 0.0,
        throttle: 0.0,
        halt: false,
        stop: false,
        boost: false,
        brake: false,
        drift: false,
        decoy: false,
        fire: false,
        target: 0,
    },
    rules: sim::helm::Rules {
        gentle: false,
        steering: sim::helm::Steering::Direct,
        jets: sim::helm::Jets::Agile,
        stop_turning: true,
        manual_roll: false,
        fine: false,
        engine_burn: 1.0,
        jet_burn: 1.0,
    },
    orders: Orders {
        berth: false,
        autopilot: false,
        defence: false,
        reference: sim::sortie::Reference::Orbit,
        pointing: sim::sortie::Pointing::Free,
    },
    walk: sim::person::Walk {
        loose: false,
        ahead: 0.0,
        aside: 0.0,
        facing: 0.0,
        pitch: 0.0,
        sprint: false,
        jump: false,
        duck: false,
        armed: false,
        aim: false,
        fire: false,
        load: false,
    },
};

/// Two ships of different teams at the meeting place, `gap` metres apart, nose to nose, on the
/// same orbit.
fn pair(seed: u32, gap: f64) -> State {
    let mut s = State::empty(seed);
    s.harbours = true;
    s.enter(1, Class::Kestrel, Start::Meeting(0));
    s.enter(2, Class::Kestrel, Start::Meeting(0));
    let middle = s.meeting();
    let v = s.fight.crafts[0].around.reference;
    for (i, side) in [(0, -0.5), (1, 0.5)] {
        let ship = &mut s.fight.crafts[i].ship;
        ship.r = middle + Vec3::new(gap * side, 0.0, 0.0);
        ship.v = v;
        ship.attitude = Attitude::facing(Vec3::new(-side, 0.0, 0.0));
    }
    s
}

fn happened(s: &State, what: Happening) -> Vec<Event> {
    let all = s.fight.happenings.iter().copied();
    all.filter(|e| e.what == what).collect()
}

/// Lets two computer pilots fight; answers who is left after `minutes`.
fn game(seed: u32, a: Skill, b: Skill, minutes: u32) -> (State, Vec<Event>) {
    let mut s = State::empty(seed);
    s.harbours = true;
    s.fight.reload = Seconds(12.0);
    s.enter(1, Class::Kestrel, Start::Meeting(seed));
    s.enter(2, Class::Kestrel, Start::Meeting(seed + 1 + seed % 3));
    for (c, skill) in s.fight.crafts.iter_mut().zip([a, b]) {
        c.ship.crew = Crew::ready(skill.gear());
    }
    let mut seen = Vec::new();
    for _ in 0..minutes * 3600 {
        let moves = [duel(&s, 0, a), duel(&s, 1, b)];
        for (i, (_, shot)) in moves.iter().enumerate() {
            if let Some(target) = shot {
                s.launch(i, *target);
            }
        }
        s.step(&moves.map(|m| m.0));
        seen.extend_from_slice(&s.fight.happenings);
        if s.fight.crafts.iter().any(|c| !c.alive()) {
            break;
        }
    }
    (s, seen)
}

#[test]
fn better_opponents_win_more_often() {
    for (good, bad) in [(Skill::Medium, Skill::Easy), (Skill::Hard, Skill::Medium)] {
        let (mut won, mut lost) = (0, 0);
        for seed in 0..24 {
            // Each side in turn, so that neither order nor place helps.
            let swap = seed % 2 == 1;
            let (a, b) = if swap { (bad, good) } else { (good, bad) };
            let (s, _) = game(seed, a, b, 4);
            let alive = [s.fight.crafts[0].alive(), s.fight.crafts[1].alive()];
            if alive[0] != alive[1] {
                if alive[usize::from(swap)] {
                    won += 1;
                } else {
                    lost += 1;
                }
            }
        }
        assert!(
            won >= 2 * lost.max(3),
            "{good:?} against {bad:?}: {won} to {lost}"
        );
    }
}

#[test]
fn whoever_shoots_a_ship_down_gets_it_counted() {
    let (s, seen) = (0..20)
        .map(|seed| game(seed, Skill::Medium, Skill::Easy, 4))
        .find(|(s, _)| s.fight.crafts[0].alive() && !s.fight.crafts[1].alive())
        .expect("medium wins some");
    let down = seen.iter().find(|e| e.what == Happening::ShipDown);
    let down = down.expect("it is told");
    assert_eq!(down.to, s.fight.crafts[1].id);
    if down.by != 0 {
        assert_eq!(down.by, s.fight.crafts[0].id);
        assert_eq!(s.fight.crafts[0].tally.ships_down, 1);
    }
    assert!(matches!(s.flights[1].phase, Phase::Lost(_)));
}

#[test]
fn the_same_seed_and_input_give_the_same_fight() {
    let a = game(5, Skill::Medium, Skill::Hard, 1);
    let b = game(5, Skill::Medium, Skill::Hard, 1);
    assert_eq!(a, b);
}

#[test]
fn a_ship_far_away_changes_nothing() {
    let mut alone = State::new(3, Start::Approach);
    let mut shared = State::new(3, Start::Approach);
    shared.enter(2, Class::Kestrel, Start::Meeting(4));
    let x = Input {
        controls: Controls {
            yaw: 0.2,
            pitch: -0.1,
            throttle: 0.5,
            up: 0.3,
            ..Controls::default()
        },
        ..IDLE
    };
    for _ in 0..600 {
        alone.step(&[x]);
        shared.step(&[x, IDLE]);
    }
    assert_eq!(alone.fight.crafts[0], shared.fight.crafts[0]);
    assert_eq!(alone.flights[0], shared.flights[0]);
}

#[test]
fn a_fight_does_not_know_how_fast_it_moves() {
    // The same fight without gravity, once at rest and once at 7.7 km/s far away.
    use sim::combat::State;
    let boost = (
        Vec3::new(3e6, -2e6, 1e6),
        Vec3::new(7_000.0, 3_000.0, -1_000.0),
    );
    let mut still = State::empty(11);
    still.enter(1);
    still.enter(2);
    still.crafts[1].ship.r = Vec3::new(3_000.0, 200.0, -100.0);
    still.crafts[1].ship.attitude = Attitude::facing(Vec3::new(-1.0, 0.0, 0.0));
    let mut moving = still.clone();
    for c in &mut moving.crafts {
        c.ship.r = c.ship.r + boost.0;
        c.ship.v = c.ship.v + boost.1;
        c.around.reference = boost.1;
    }
    let turn = |t: u32| Controls {
        yaw: if t < 200 { 0.4 } else { -0.3 },
        fire: true,
        ..Controls::default()
    };
    for t in 0..900 {
        still.step(&[turn(t), Controls::default()]);
        moving.step(&[turn(t), Controls::default()]);
    }
    let gone = boost.0 + boost.1 * (900.0 * STEP.0);
    for (a, b) in still.crafts.iter().zip(&moving.crafts) {
        assert!((b.ship.r - gone - a.ship.r).norm() < 1e-3);
        assert!((b.ship.v - boost.1 - a.ship.v).norm() < 1e-6);
        assert!((a.ship.hull - b.ship.hull).abs() < 1e-9);
        assert_eq!(a.tally, b.tally);
    }
    assert_eq!(still.rounds.len(), moving.rounds.len());
}

#[test]
fn ships_that_collide_keep_their_momentum_and_both_are_damaged() {
    let mut s = pair(1, 120.0);
    for (i, extra) in [(0, 20.0), (1, -10.0)] {
        let v = &mut s.fight.crafts[i].ship.v;
        *v = *v + Vec3::new(extra, 0.0, 0.0);
    }
    let mut before = (Vec3::ZERO, Vec3::ZERO);
    for _ in 0..600 {
        before = (s.fight.crafts[0].ship.v, s.fight.crafts[1].ship.v);
        s.step(&[IDLE, IDLE]);
        if !happened(&s, Happening::Rammed).is_empty() {
            break;
        }
    }
    assert_eq!(happened(&s, Happening::Rammed).len(), 2, "each is told");
    let [a, b] = [0, 1].map(|i| s.fight.crafts[i].ship);
    let fall = sim::sortie::gravity(a.r) * STEP.0;
    let change = (a.v + b.v) - (before.0 + before.1) - fall * 2.0;
    assert!(change.norm() < 1e-3, "momentum changed by {change:?}");
    // Two equal bodies that bounce with a third of their speed.
    let away = (b.v - a.v).dot(Vec3::new(1.0, 0.0, 0.0));
    assert!((away - 10.0).abs() < 0.2, "{away}");
    assert!((a.hull - b.hull).abs() < 1e-12 && a.hull < 1.0);
}

#[test]
fn a_station_protects_who_casts_off_but_nobody_who_flees_there() {
    let mut s = pair(2, 1_000.0);
    let target = s.fight.crafts[1].id;
    // The same two ships next to the station.
    let move_by = s.station(Station::Highwatch).0 - s.meeting() + Vec3::new(0.0, 800.0, 0.0);
    for c in &mut s.fight.crafts {
        c.ship.r = c.ship.r + move_by;
    }
    s.step(&[IDLE, IDLE]);
    assert!(s.station_distance(0).0 < HARBOUR.0 && s.station_distance(1).0 < HARBOUR.0);
    assert_eq!(s.targets(0), [target]);

    // At a port and right after it nobody can be aimed at, until they fire themselves.
    for i in 0..2 {
        s.begin(i, Start::Docked(Port::carillon(i as u8)));
        assert!(!s.may_fire(i));
        s.undock(i);
    }
    s.step(&[IDLE, IDLE]);
    assert!(s.targets(0).is_empty() && s.targets(1).is_empty());
    s.launch(0, 0);
    assert_eq!(s.fight.missiles.len(), 1, "a missile after nobody");
    s.step(&[IDLE, IDLE]);
    assert!(s.targets(0).is_empty());
    assert_eq!(s.targets(1), [s.fight.crafts[0].id]);
}

/// Somewhere near the first vessel that is under way, its player looking at it.
fn beside_a_vessel() -> (State, Input, u32) {
    let mut s = State::alone(3, Class::Kestrel, Some(Start::Meeting(0)));
    let x = *s.vessels.iter().find(|x| !x.docked).expect("traffic");
    let (r, v) = s.frame(x.body).out(x.r, x.v);
    let off = Vec3::new(0.0, 0.0, 1_200.0);
    let ship = &mut s.fight.crafts[0].ship;
    (ship.r, ship.v) = (r + off, v);
    ship.attitude = sim::pilot::Attitude::facing(off * (-1.0 / 1_200.0));
    let mut input = IDLE;
    let id = sim::scenery::Thing::Vessel(x.number).id();
    input.controls.target = id;
    (s, input, id)
}

#[test]
fn a_civil_vessel_is_hit_only_by_choice_and_another_one_comes() {
    let (mut s, input, id) = beside_a_vessel();
    s.step(&[IDLE]);
    assert!(s.targets(0).is_empty() && s.fight.aim(0).is_none());
    s.step(&[input]);
    assert_eq!(s.targets(0), [id]);
    assert_eq!(s.fight.aim(0).map(|a| a.id), Some(id));
    let (mut down, mut fired) = (0, 0);
    for k in 0..3_600 {
        if k % 300 == 0 && s.fight.vessel_hull(id) > 0.0 {
            s.launch(0, id);
            fired += 1;
        }
        s.step(&[input]);
        down += happened(&s, Happening::ShipDown).len();
    }
    assert_eq!(down, 1, "{fired} missiles, {}", s.fight.vessel_hull(id));
    let there = |s: &State| {
        let mut all = s.vessels.iter();
        all.any(|x| sim::scenery::Thing::Vessel(x.number).id() == id)
    };
    assert!(!there(&s) && s.targets(0).is_empty());
    assert_eq!(s.fight.crafts[0].tally.ships_down, 0);
    // Twenty minutes later, where nobody looks.
    s.fight.steps += (sim::wear::MENDED / STEP.0) as u32;
    s.fight.crafts[0].ship.r = s.fight.crafts[0].ship.r * 1.5;
    s.step(&[IDLE]);
    s.step(&[IDLE]);
    assert!(there(&s) && s.fight.harmed.is_empty());
}

#[test]
fn guns_wear_a_civil_vessel_down() {
    let (mut s, mut input, id) = beside_a_vessel();
    input.controls.fire = true;
    for _ in 0..600 {
        s.step(&[input]);
    }
    assert!(s.fight.vessel_hull(id) < 1.0);
}

#[test]
fn a_ship_that_reaches_the_harbour_is_left_alone() {
    let mut s = pair(3, 3_000.0);
    let target = s.fight.crafts[1].id;
    s.launch(0, target);
    assert_eq!(s.fight.missiles.len(), 1);
    let home = s.station(Station::Highwatch).0 + Vec3::new(0.0, 900.0, 0.0);
    s.fight.crafts[1].ship.r = home;
    for _ in 0..1_200 {
        s.step(&[IDLE, IDLE]);
    }
    assert_eq!(s.fight.crafts[1].ship.hull, 1.0);
}

#[test]
fn a_port_takes_one_ship() {
    let mut s = State::empty(4);
    s.enter(1, Class::Kestrel, Start::Docked(Port::HIGHWATCH));
    s.enter(1, Class::Kestrel, Start::Approach);
    assert!(s.occupied(1, Port::HIGHWATCH));
    assert!(!s.can_berth(1));
    let berth = Input {
        orders: Orders {
            autopilot: true,
            berth: true,
            ..IDLE.orders
        },
        ..IDLE
    };
    for _ in 0..12_000 {
        s.step(&[IDLE, berth]);
    }
    assert_eq!(s.flights[1].phase, Phase::Free);
    s.leave(1);
    assert_eq!(s.fight.crafts.len(), 1);
    assert_eq!(s.flights.len(), 1);
    for _ in 0..12_000 {
        s.step(&[berth]);
    }
    assert_eq!(s.flights[0].phase, Phase::Docked(Port::HIGHWATCH));
}

#[test]
fn missiles_come_from_the_magazine_until_it_is_empty() {
    // (class, tubes, magazine, seconds for one)
    let all = [
        (Class::Kestrel, 6, 18, 10.0),
        (Class::Heron, 8, 32, 10.0),
        (Class::Albatross, 10, 60, 18.0),
    ];
    for (class, full, stock, loader) in all {
        assert_eq!((tubes(class), magazine(class)), (full, stock));
        let mut s = pair(5, 6_000.0);
        s.fight.crafts[0].ship.class = class;
        (s.fight.crafts[0].tubes, s.fight.crafts[0].stock) = (full, stock);
        let target = s.fight.crafts[1].id;
        s.launch(0, target);
        s.launch(0, target);
        let mut left = |more: f64| {
            // One step more, for rounding.
            for _ in 0..(more * 60.0) as u32 + 1 {
                s.step(&[IDLE, IDLE]);
            }
            let c = &mut s.fight.crafts[0];
            let now = (c.tubes, c.stock);
            // Nothing is left for the second one.
            c.stock = 0;
            now
        };
        assert_eq!(left(loader), (full - 1, stock - 1), "{class:?}");
        assert_eq!(left(loader), (full - 1, 0), "{class:?}");
    }
}

#[test]
fn a_lost_ship_drifts_on_and_can_start_again() {
    let mut s = pair(6, 5_000.0);
    s.fight.crafts[1].ship.hull = 0.0;
    s.step(&[IDLE, IDLE]);
    assert_eq!(s.flights[1].phase, Phase::Lost(Cause::Shot));
    let from = s.fight.crafts[1].ship;
    for _ in 0..60 {
        s.step(&[IDLE, IDLE]);
    }
    // A second of free fall.
    let g = sim::sortie::gravity(from.r);
    let to = from.r + from.v + g * 0.5;
    assert!((s.fight.crafts[1].ship.r - to).norm() < 1e-2);

    let id = s.fight.crafts[1].id;
    let tally = s.fight.crafts[1].tally;
    s.begin(1, Start::Docked(Port::HIGHWATCH));
    assert_eq!(s.fight.crafts[1].id, id);
    assert_eq!(s.fight.crafts[1].tally, tally);
    assert!(s.fight.crafts[1].alive());
    assert_eq!(s.flights[1].phase, Phase::Docked(Port::HIGHWATCH));
}

#[test]
fn a_mirror_moves_on_like_the_original_but_decides_nothing() {
    let mut s = pair(7, 4_000.0);
    s.fight.crafts[1].ship.v = s.fight.crafts[1].ship.v + Vec3::new(-60.0, 20.0, 0.0);
    let target = s.fight.crafts[1].id;
    s.launch(0, target);
    for _ in 0..60 {
        s.step(&[IDLE, IDLE]);
    }
    let mut mirror = s.clone();
    mirror.fight.mirror = true;
    mirror.own = s.fight.crafts[0].id;
    // A tenth of a second, as over a network.
    for _ in 0..6 {
        s.step(&[IDLE, IDLE]);
        mirror.step(&[IDLE, IDLE]);
    }
    for (a, b) in s.fight.crafts.iter().zip(&mirror.fight.crafts) {
        assert!((a.ship.r - b.ship.r).norm() < 1e-3);
    }
    let [a, b] = [&s, &mirror].map(|s| s.fight.missiles[0].r);
    assert!((a - b).norm() < 1.0, "{}", (a - b).norm());
    // Even a missile on target does no harm here; that is the server's to say.
    for _ in 0..1_800 {
        mirror.step(&[IDLE, IDLE]);
    }
    assert_eq!(mirror.fight.crafts[1].ship.hull, 1.0);
}
