//! Weapons and what they do to ships (E-060). Expected values come from geometry, from the bell
//! curve and from the flow of gas through a hole.

use sim::arsenal::{self, DEBRIS, GUN_SPREAD, Organ, SEEKER, Shot, hit_chance, layout};
use sim::class::Class;
use sim::combat::{Controls, DECOY_LIFE, Decoy, Happening, Lock, Round, State, tubes};
use sim::condition::{Crew, DOSES, Gear, SUIT_TIME};
use sim::pilot::{Attitude, STEP};
use sim::rng::Rng;
use sim::vec3::Vec3;

/// Engines cold, hands off.
fn drift() -> Controls {
    Controls {
        drift: true,
        ..Controls::default()
    }
}

/// Two ships of different teams, the second `far` ahead of the first.
fn pair(seed: u32, far: f64) -> State {
    let mut s = State::empty(seed);
    s.enter(1);
    s.enter(2);
    s.crafts[1].ship.r = Vec3::new(far, 0.0, 0.0);
    s.crafts[1].ship.attitude = Attitude::facing(Vec3::new(-1.0, 0.0, 0.0));
    s.crafts[1].tubes = tubes(Class::Kestrel);
    s
}

#[test]
fn the_chance_to_hit_follows_the_bell_curve() {
    // Straight at the middle: 1 - exp(-r²/2σ²).
    for (radius, sigma) in [(0.35, 2.0), (3.0, 2.0), (3.0, 0.5)] {
        let x: f64 = radius * radius / (2.0 * sigma * sigma);
        let exact = 1.0 - libm::exp(-x);
        assert!(
            (hit_chance(0.0, radius, sigma) - exact).abs() < 0.01,
            "{radius} {sigma}"
        );
    }
    // Beside it: against rounds thrown one by one.
    let mut dice = Rng::new(5, &[]);
    for (off, radius, sigma) in [(2.0, 1.0, 1.0), (1.0, 3.0, 2.0), (4.0, 0.35, 3.0)] {
        let n = 200_000;
        let hits = (0..n).filter(|_| {
            let (x, y) = (off + dice.gauss() * sigma, dice.gauss() * sigma);
            x * x + y * y < radius * radius
        });
        let share = hits.count() as f64 / f64::from(n);
        let told = hit_chance(off, radius, sigma);
        assert!(
            (told - share).abs() < 0.02 + 0.1 * share,
            "{off} {radius} {sigma}: {told} {share}"
        );
    }
}

#[test]
fn a_bundle_hits_as_often_as_its_spread_says_and_less_from_afar() {
    let hits = |far: f64| {
        let mut n = 0;
        for seed in 0..40 {
            let mut s = pair(seed, far);
            let v = Vec3::new(arsenal::GUN_SPEED, 0.0, 0.0);
            s.rounds.push(Round {
                by: 1,
                team: 1,
                shot: Shot::Slug,
                many: 100,
                r: Vec3::ZERO,
                v,
                grow: GUN_SPREAD * v.x,
                age: 0.0,
                left: 10.0,
                clear: 0.0,
            });
            for _ in 0..(5.0 / STEP.0) as u32 {
                s.step(&[drift(), drift()]);
            }
            n += 100 - s.rounds.first().map_or(0, |r| r.many);
        }
        f64::from(n) / 4000.0
    };
    // Against rounds thrown one by one at the outline of a Kestrel seen from ahead.
    let mut dice = Rng::new(2, &[]);
    let mut thrown = |far: f64| {
        let sigma = GUN_SPREAD * far;
        let n = 20_000;
        let hit = (0..n).filter(|_| {
            let (y, z) = (dice.gauss() * sigma, dice.gauss() * sigma);
            let balls = Class::Kestrel.hull().iter();
            balls.clone().any(|(at, r)| {
                let (y, z) = (at.y - y, at.z - z);
                y * y + z * z < r * r
            })
        });
        hit.count() as f64 / f64::from(n)
    };
    let mut last = 1.0;
    for far in [1_000.0, 2_000.0, 4_000.0] {
        let (told, exact) = (hits(far), thrown(far));
        assert!((told - exact).abs() < 0.03, "{far} m: {told} {exact}");
        assert!(told < last);
        last = told;
    }
}

#[test]
fn every_missile_leaves_from_a_tube_of_its_own() {
    for class in Class::ALL {
        let mut s = pair(3, 5_000.0);
        s.crafts[1].ship.class = class;
        let target = s.crafts[0].id;
        // A broken tube takes its missile with it.
        s.crafts[1].ship.damage.launchers = 0b10;
        s.crafts[1].tubes = s.crafts[1].tubes_whole();
        let mut places = Vec::new();
        let all = layout(class).launchers.len();
        for _ in 0..all {
            let ship = s.crafts[1].ship;
            let before = s.missiles.len();
            s.launch(1, target);
            if s.missiles.len() == before {
                continue;
            }
            let m = s.missiles.last().expect("just launched");
            let at = ship.attitude.inverse().apply(m.r - ship.r);
            let tube = layout(class).launchers.iter();
            let n = tube
                .clone()
                .position(|t| (t.at - at).norm() < 0.01)
                .expect("from a tube");
            // Pushed out of it with the engine still cold.
            let v = ship.attitude.inverse().apply(m.v - ship.v);
            assert!((v - layout(class).launchers[n].out * arsenal::EJECTION).norm() < 0.01);
            assert!(!m.burning());
            places.push(n);
        }
        places.sort_unstable();
        let whole: Vec<usize> = (0..all).filter(|n| *n != 1).collect();
        assert_eq!(places, whole, "{class:?}");
        for _ in 0..(1.0 / STEP.0) as u32 {
            s.step(&[drift(), drift()]);
        }
        assert!(s.missiles.iter().any(|m| m.burning()), "they light outside");
        assert!(s.missiles.iter().all(|m| m.push <= SEEKER.burn));
    }
}

/// Sends one missile at ship 0, which does `c`; answers whether it hit.
fn chase(seed: u32, far: f64, defence: bool, c: Controls) -> (bool, State) {
    let mut s = pair(seed, far);
    s.crafts[0].defence = defence;
    let target = s.crafts[0].id;
    s.launch(1, target);
    for _ in 0..(50.0 / STEP.0) as u32 {
        s.step(&[c, drift()]);
        if s.missiles.is_empty() {
            break;
        }
    }
    (s.crafts[0].tally.missiles_hit > 0, s)
}

#[test]
fn only_the_point_defence_stops_a_missile_from_close_by() {
    let away = Controls {
        boost: true,
        drift: false,
        yaw: 1.0,
        ..drift()
    };
    let count = |defence: bool, c: Controls| {
        (0..20)
            .filter(|&seed| chase(seed, 5_000.0, defence, c).0)
            .count()
    };
    assert_eq!(count(false, drift()), 20, "nothing in its way");
    assert!(count(false, away) >= 18, "it turns with every turn");
    assert!(count(true, drift()) <= 5, "one alone is shot down");
}

#[test]
fn a_missile_without_fuel_flies_past() {
    // Straight away from it at 5 g: after its engine burnt 1,900 m/s, it still closes in, until
    // the ship is faster.
    let run = Controls {
        boost: true,
        drift: false,
        ..drift()
    };
    let mut s = pair(1, 11_000.0);
    s.crafts[0].defence = false;
    s.crafts[0].ship.attitude = Attitude::facing(Vec3::new(-1.0, 0.0, 0.0));
    s.crafts[0].ship.v = Vec3::new(-1_500.0, 0.0, 0.0);
    let target = s.crafts[0].id;
    s.launch(1, target);
    for _ in 0..(50.0 / STEP.0) as u32 {
        s.step(&[run, drift()]);
        assert!(s.missiles.iter().all(|m| m.fuel >= 0.0));
    }
    assert_eq!(s.crafts[0].tally.missiles_hit, 0);
}

#[test]
fn a_cold_ship_with_a_decoy_is_harder_to_tell() {
    let mut s = pair(1, 5_000.0);
    let ship = &mut s.crafts[0].ship;
    let from = Vec3::new(-2_500.0, 0.0, 0.0);
    let decoy = Decoy {
        id: 99,
        by: 1,
        r: Vec3::new(0.0, 60.0, 0.0),
        v: Vec3::ZERO,
        left: DECOY_LIFE,
        was: (Vec3::ZERO, Vec3::ZERO),
    };
    let cold = State::look(ship, from, &decoy);
    ship.engine = sim::combat::BOOST;
    ship.thrust = Vec3::new(sim::combat::BOOST, 0.0, 0.0);
    let hot = State::look(ship, from, &decoy);
    assert!(cold > 3.0 * hot && hot > 0.0, "{cold} {hot}");
    ship.engine = 0.0;
    ship.thrust = Vec3::ZERO;
    // From close by the ship is a shape.
    assert!(
        State::look(
            ship,
            from * 0.1,
            &Decoy {
                r: Vec3::new(0.0, 6.0, 0.0),
                ..decoy
            }
        ) < cold / 4.0
    );
    // Far beside it, or behind the missile, a decoy is nothing.
    let aside = Decoy {
        r: Vec3::new(0.0, 900.0, 0.0),
        ..decoy
    };
    assert_eq!(State::look(ship, from, &aside), 0.0);
    ship.class = Class::Albatross;
    assert!(
        State::look(ship, from, &decoy) < cold,
        "a big ship is hotter"
    );
}

#[test]
fn a_missile_that_lost_the_ship_goes_past_the_decoy_or_finds_it_again() {
    let (mut fooled, mut hit) = (0, 0);
    for seed in 0..60 {
        let mut s = pair(seed, 5_000.0);
        s.crafts[0].defence = false;
        s.launch(1, 1);
        let mut told = false;
        for k in 0..(40.0 / STEP.0) as u32 {
            let c = Controls {
                decoy: k % 400 < 5 && k > 300,
                ..drift()
            };
            s.step(&[c, drift()]);
            told |= s.happenings.iter().any(|h| h.what == Happening::Fooled);
            assert!(s.missiles.iter().all(|m| !matches!(m.lock, Lock::Drone(_))));
        }
        fooled += u32::from(told);
        hit += s.crafts[0].tally.missiles_hit;
    }
    // Good odds with cold engines, never certain.
    assert!((15..50).contains(&fooled), "{fooled}");
    assert!((10..55).contains(&hit), "{hit}");
}

#[test]
fn air_runs_out_through_a_hole() {
    let mut s = pair(1, 50_000.0);
    s.crafts[0].ship.damage.holes = 0.01;
    // dp/dt = -p A/V c √γ (2/(γ+1))^((γ+1)/(2(γ-1))), c = √(γRT), at 293 K.
    let c: f64 = (1.4_f64 * 287.05 * 293.0).sqrt();
    let flow = c * libm::pow(2.0 / 2.4, 3.0);
    let volume = layout(Class::Kestrel).air;
    for _ in 0..(20.0 / STEP.0) as u32 {
        s.step(&[drift(), drift()]);
    }
    let exact = libm::exp(-20.0 * 0.01 / volume * flow);
    let air = s.crafts[0].ship.damage.air;
    assert!((air / exact - 1.0).abs() < 0.01, "{air} {exact}");
}

#[test]
fn a_closed_suit_saves_the_crew_of_a_ship_without_air() {
    for gear in Gear::ALL {
        let mut s = pair(1, 50_000.0);
        s.crafts[0].ship.crew = Crew::ready(gear);
        s.crafts[0].ship.damage.holes = 0.05;
        for _ in 0..(60.0 / STEP.0) as u32 {
            s.step(&[drift(), drift()]);
        }
        // Who has a suit on closes it by themselves.
        assert_eq!(s.crafts[0].alive(), gear != Gear::Plain, "{gear:?}");
        assert!(s.crafts[0].ship.hull > 0.99, "the ship is whole either way");
    }
}

#[test]
fn nobody_gets_into_a_suit_under_thrust() {
    let dress = |c: Controls| {
        let mut s = pair(1, 50_000.0);
        s.crafts[0].ship.crew.told = Gear::Suit;
        for _ in 0..((SUIT_TIME + 0.1) / STEP.0) as u32 {
            s.step(&[c, drift()]);
        }
        s.crafts[0].ship.crew.gear()
    };
    assert_eq!(dress(drift()), Gear::Suit);
    let boost = Controls {
        boost: true,
        drift: false,
        ..drift()
    };
    assert_eq!(dress(boost), Gear::Plain);
}

#[test]
fn a_dose_makes_the_ship_quicker_and_the_crew_pays_for_it() {
    let boost = Controls {
        boost: true,
        drift: false,
        ..drift()
    };
    let speed = |crew: Crew| {
        let mut s = pair(1, 50_000.0);
        s.crafts[0].ship.crew = crew;
        for _ in 0..(3.0 / STEP.0) as u32 {
            s.step(&[boost, drift()]);
        }
        (s.crafts[0].ship.v.x, s.crafts[0].ship.strain)
    };
    let mut dosed = Crew::default();
    dosed.dose();
    assert_eq!(dosed.doses, DOSES - 1);
    assert!(!dosed.can_dose(), "one after the other");
    let tired = Crew {
        stim: -30.0,
        ..Crew::default()
    };
    let (plain, with, after) = (speed(Crew::default()), speed(dosed), speed(tired));
    assert!((with.0 / plain.0 - 1.35).abs() < 0.01, "{with:?} {plain:?}");
    assert!(after.1 > plain.1, "worn out sooner afterwards");
}

#[test]
fn a_ship_answers_with_what_is_left_of_it() {
    let boost = Controls {
        boost: true,
        drift: false,
        ..drift()
    };
    let turn = Controls {
        yaw: 1.0,
        ..drift()
    };
    let fly = |class: Class, engines: u8, jets: u8, c: Controls| {
        let mut s = pair(1, 50_000.0);
        let ship = &mut s.crafts[0].ship;
        ship.class = class;
        ship.damage.engines = engines;
        ship.damage.jets = jets;
        for _ in 0..(1.0 / STEP.0) as u32 {
            s.step(&[c, drift()]);
        }
        (s.crafts[0].ship.v.x, s.crafts[0].ship.rate.norm())
    };
    for class in Class::ALL {
        let whole = fly(class, 0, 0, boost).0;
        let engines = layout(class).engines;
        assert!((engines.iter().sum::<f64>() - 1.0).abs() < 1e-12);
        let one = fly(class, 1, 0, boost).0;
        assert!(
            (one / whole - (1.0 - engines[0])).abs() < 0.01,
            "{class:?} {one} {whole}"
        );
        let (all, most) = (fly(class, 0, 0, turn).1, fly(class, 0, 0b1, turn).1);
        let none = fly(class, 0, 0xff, turn).1;
        assert!(
            none > 0.0 && none < most && most < all,
            "{class:?} {none} {most} {all}"
        );
    }
}

/// The core of the reactor is small and lies deep: rounds from everywhere hardly ever find it,
/// while tanks and rooms are hit all the time.
#[test]
fn what_is_small_is_rarely_hit() {
    let mut dice = Rng::new(9, &[]);
    for class in Class::ALL {
        let parts = layout(class).parts;
        let size = |wanted: fn(&Organ) -> bool| {
            let all = parts.iter().filter(|p| wanted(&p.0));
            all.map(|p| p.1.1 * p.1.1).sum::<f64>()
        };
        let core = size(|o| matches!(o, Organ::Reactor));
        assert!(
            core * 20.0 < size(|o| matches!(o, Organ::Tank | Organ::Cabin)),
            "{class:?}"
        );
        // Every part lies inside the hull or sits on it, as far as the spheres follow it, and
        // everybody sits in a room with air.
        for (organ, (at, r)) in parts {
            let to = |balls: &[(Vec3, f64)]| {
                let all = balls.iter().map(|b| (b.0 - *at).norm() - b.1 - r);
                all.fold(f64::MAX, f64::min)
            };
            if matches!(organ, Organ::Seat(_)) {
                let rooms = parts.iter().filter(|p| p.0 == Organ::Cabin);
                let rooms: Vec<_> = rooms.map(|p| p.1).collect();
                assert!(to(&rooms) < 0.0, "{class:?} {organ:?}");
            } else {
                assert!(to(class.hull()) < 2.0, "{class:?} {organ:?}");
            }
        }
    }
    let (mut hits, mut blown) = (0, 0);
    for seed in 0..300 {
        let mut s = pair(seed, 600.0);
        let way = Vec3::new(dice.gauss(), dice.gauss(), dice.gauss());
        let way = way / way.norm();
        s.rounds.push(Round {
            by: 2,
            team: 2,
            shot: Shot::Slug,
            many: 60,
            r: way * -400.0,
            v: way * arsenal::GUN_SPEED,
            grow: 7.0,
            age: 0.0,
            left: 1.0,
            clear: 0.0,
        });
        for _ in 0..60 {
            s.step(&[drift(), drift()]);
            let seen = |w| s.happenings.iter().any(|h| h.what == w);
            blown += u32::from(seen(Happening::ReactorHit));
        }
        hits += u32::from(s.crafts[0].ship.hull < 1.0);
    }
    assert!(hits > 290 && blown <= 9, "{hits} {blown}");
}

#[test]
fn what_is_left_of_a_missile_flies_on() {
    let mut s = pair(1, 5_000.0);
    s.launch(1, 1);
    let mut debris = 0;
    for _ in 0..(30.0 / STEP.0) as u32 {
        s.step(&[drift(), drift()]);
        let all = s.rounds.iter().filter(|r| r.shot == Shot::Debris);
        debris = debris.max(all.map(|r| r.many).sum());
    }
    assert!(s.crafts[0].tally.missiles_down == 1 && debris == DEBRIS.0);
}

#[test]
fn by_hand_the_guns_fire_at_what_the_nose_points_at() {
    let fire = Controls {
        fire: true,
        ..drift()
    };
    let mut s = pair(1, 1_500.0);
    let aim = s.aim(0).expect("somebody is there");
    assert!(
        aim.ready && aim.id == s.crafts[1].id && aim.chance > 0.3,
        "{aim:?}"
    );
    for _ in 0..(3.0 / STEP.0) as u32 {
        s.step(&[fire, drift()]);
    }
    assert!(s.crafts[1].ship.hull < 1.0);
    assert_eq!(s.crafts[0].defending(), Some(aim.id));
    // With nobody there they fire straight ahead.
    s.crafts.truncate(1);
    for _ in 0..(3.0 / STEP.0) as u32 {
        s.step(&[fire]);
    }
    assert_eq!(s.crafts[0].defending(), Some(sim::combat::AHEAD));
}

#[test]
fn by_hand_the_guns_reach_the_chosen_target_wherever_it_is() {
    // One right before the nose, the chosen one far away on every side.
    for (way, far) in [
        (Vec3::new(0.0, 1.0, 0.0), 8_000.0),
        (Vec3::new(0.0, 0.0, -1.0), 20_000.0),
        (Vec3::new(-1.0, 0.0, 0.0), 60_000.0),
    ] {
        let mut s = pair(3, 1_500.0);
        s.enter(3);
        s.crafts[2].ship.r = way * far;
        let id = s.crafts[2].id;
        let fire = Controls {
            fire: true,
            target: id,
            ..drift()
        };
        let mut most = 0;
        for _ in 0..(9.0 / STEP.0) as u32 {
            s.step(&[fire, drift(), drift()]);
            most = most.max(s.rounds.len());
        }
        assert_eq!(s.crafts[0].defending(), Some(id), "{far}");
        assert_eq!(s.crafts[1].ship.hull, 1.0, "the wrong one was hit");
        // All of them on their way there: the gunner is off by 2 mrad, 6 of that never happen.
        assert!(!s.rounds.is_empty());
        for p in &s.rounds {
            let off = libm::acos((p.v / p.v.norm()).dot(way).min(1.0));
            assert!(off < 0.02, "{far}: {off}");
        }
        // Four turrets, bundles for at most 3 s each time.
        assert!(most < 4 * 25, "{most} bundles");
    }
}

#[test]
fn from_far_away_as_many_rounds_hit_as_the_sight_says() {
    let (mut hits, mut shots, mut told) = (0, 0, 0.0);
    for seed in 0..30 {
        let mut s = pair(seed, 7_000.0);
        s.crafts[1].defence = false;
        s.crafts[1].ship.attitude = Attitude::facing(Vec3::new(0.0, 1.0, 0.0));
        let whole = s.crafts[1].ship;
        told = s.aim(0).expect("somebody is there").chance;
        for n in 0..(14.0 / STEP.0) as u32 {
            // However many hit it, the next ones find it as it was.
            s.crafts[1].ship = whole;
            let fire = Controls {
                fire: n < 360,
                ..drift()
            };
            // Nothing leaves the list but what has flown its time and what has hit.
            let still = |p: &&Round| p.left > STEP.0;
            let before: u32 = s.rounds.iter().filter(still).map(|p| p.many).sum();
            s.step(&[fire, drift()]);
            let many = |new: bool| -> u32 {
                let all = s.rounds.iter().filter(|p| (p.age == 0.0) == new);
                all.map(|p| p.many).sum()
            };
            shots += many(true);
            hits += before - many(false);
        }
    }
    let share = f64::from(hits) / f64::from(shots);
    assert!((share / told - 1.0).abs() < 0.2, "{share} {told}");
}
