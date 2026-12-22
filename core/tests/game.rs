//! First game (AP-12b/d): contracts, offers, event log, events. Expected values derived by
//! hand in the comments.

mod common;

use common::{assert_near, assert_rel, et_utc};
use sim::game::contracts::{ContractKind, generate_board, pay};
use sim::game::crew::{CrewMember, Ship};
use sim::game::crew::{
    EXHAUST_VELOCITY, REACTION_MASS_CAPACITY, Role, starting_crew, starting_ship,
};
use sim::game::events::{EventKind, MAX_WINDOW};
use sim::game::offers::{DEADLINE_MARGIN, Offer, OfferInfeasible, OfferKind, OfferRequest};
use sim::game::{
    Command, Entry, GameState, Happening, Location, Milestone, NewGame, NextStep, Rejection, replay,
};
use sim::region::Place;
use sim::voyage::VoyageError;
use sim::{Et, Kilograms, Meters, MetersPerSecondSquared, Seconds};

fn start() -> Et {
    et_utc(2027, 2, 19, 19, 30, 0.0)
}

fn offers(
    ship: &Ship,
    crew: &[CrewMember],
    origin: Place,
    destination: Place,
    depart: Et,
    deadline: Option<Et>,
) -> Vec<Offer> {
    let r = OfferRequest {
        ship,
        crew,
        origin,
        destination,
        depart,
        deadline,
    };
    let all = r.all();
    for o in &all {
        assert_eq!(*o, r.one(o.kind));
    }
    all
}

fn new_game(seed: u64) -> NewGame {
    NewGame {
        seed,
        ship_name: "Kestrel".into(),
        start: start(),
        home: Place::Hochwacht,
    }
}

/// pay = round50((1500 + 12/t + 6/(1000 km)) × (0.8 + 0.9/factor) × 1.3 for passengers).
/// 100 t over 384,400 km, factor 2: (1500 + 1200 + 2306.4) × 1.25 = 6258 → 6250;
/// as passengers × 1.3 = 8135.4 → 8150.
#[test]
fn pay_formula() {
    let (m, d) = (Kilograms::from_tonnes(100.0), Meters::from_km(384_400.0));
    assert_near(pay(m, d, 2.0, ContractKind::Cargo), 6_250.0, 0.0);
    assert_near(pay(m, d, 2.0, ContractKind::Passengers), 8_150.0, 0.0);
}

#[test]
fn board_is_seeded_and_sane() {
    for seed in 0..50 {
        for place in Place::ALL {
            let board = generate_board(seed, place, 3, start(), 10);
            assert_eq!(board, generate_board(seed, place, 3, start(), 10));
            assert!((2..=3).contains(&board.len()));
            for (i, c) in board.iter().enumerate() {
                assert_eq!(c.id, 10 + i as u32);
                assert_ne!(c.destination, place);
                assert!(c.deadline > start() + Seconds::from_hours(0.5));
                assert!(c.pay >= 1_000.0);
                match c.kind {
                    ContractKind::Cargo => assert_eq!(c.passengers, 0),
                    ContractKind::Passengers => {
                        assert!((4..=24).contains(&c.passengers));
                        assert_near(c.mass.0, 100.0 * f64::from(c.passengers), 1e-9);
                    }
                }
            }
        }
    }
    assert_ne!(
        generate_board(1, Place::Selene, 0, start(), 1),
        generate_board(2, Place::Selene, 0, start(), 1)
    );
}

/// Hochwacht → Selene with the starting crew: fast at 0.6 g (the medic's maximum), gentle at
/// 0.15 g (her comfort limit), economical at 0.6 g arriving at least one hour before the deadline.
#[test]
fn three_offers_of_the_travel_triangle() {
    let ship = starting_ship("Kestrel");
    let crew = starting_crew();
    let deadline = start() + Seconds::from_hours(30.0);
    let o = offers(
        &ship,
        &crew,
        Place::Hochwacht,
        Place::Selene,
        start(),
        Some(deadline),
    );
    let kinds: Vec<_> = o.iter().map(|o| o.kind).collect();
    assert_eq!(kinds, OfferKind::ALL);
    let [fast, eco, gentle] = [0, 1, 2].map(|i| o[i].plan.clone().expect("feasible"));

    assert_rel(
        fast.voyage.profile.acceleration.0,
        MetersPerSecondSquared::from_g(0.6).0,
        1e-9,
    );
    assert_rel(
        gentle.voyage.profile.acceleration.0,
        MetersPerSecondSquared::from_g(0.15).0,
        1e-9,
    );
    assert_rel(
        eco.voyage.profile.acceleration.0,
        MetersPerSecondSquared::from_g(0.6).0,
        1e-12,
    );
    assert!(eco.voyage.arrive <= deadline - DEADLINE_MARGIN);
    assert!(fast.voyage.arrive < gentle.voyage.arrive);
    assert!(gentle.voyage.arrive < eco.voyage.arrive);
    assert!(eco.reaction_mass < gentle.reaction_mass);
    assert!(gentle.reaction_mass < fast.reaction_mass);
    assert_eq!(fast.meets_deadline, Some(true));
    assert_eq!(eco.meets_deadline, Some(true));

    // Tsiolkovsky: burnt = m0 (1 − exp(−Δv / v_e)), m0 = 600 t + 120 t.
    let m0 = 720e3;
    let dv = fast.voyage.profile.delta_v.0;
    assert_rel(
        fast.reaction_mass.0,
        m0 * (1.0 - libm::exp(-dv / EXHAUST_VELOCITY.0)),
        1e-12,
    );
    assert_rel(fast.cost, fast.reaction_mass.0 / 1e3 * 100.0, 1e-12);
    // Fast: at most Δv = a (T − t_f) ≈ 5.88 m/s² × ~4.6 h ≈ 97 km/s → ~4.7 % of 720 t ≈ 34 t,
    // less where the slots leave a coast.
    assert!(
        (20e3..40e3).contains(&fast.reaction_mass.0),
        "{}",
        fast.reaction_mass.0
    );

    // Strain: gentle has none; fast puts (0.6 − comfort) g × burn hours on each person.
    assert!(gentle.strain.iter().all(|&s| s == 0.0));
    let burn_h = 2.0 * fast.voyage.profile.burn_time.0 / 3_600.0;
    for (s, comfort) in fast.strain.iter().zip([0.5, 0.3, 0.15]) {
        assert_rel(*s, (0.6 - comfort) * burn_h, 1e-9);
    }
}

#[test]
fn infeasible_offers_say_why() {
    let mut ship = starting_ship("Kestrel");
    let crew = starting_crew();
    // Deadline in 2 h: Selene is ~10 h away even at 0.6 g, the economical offer cannot make
    // it and says which acceleration it would need.
    let o = offers(
        &ship,
        &crew,
        Place::Hochwacht,
        Place::Selene,
        start(),
        Some(start() + Seconds::from_hours(2.0)),
    );
    let Err(OfferInfeasible::Voyage(VoyageError::ArrivalTooEarly { needed, limit })) = o[1].plan
    else {
        panic!("expected ArrivalTooEarly, got {:?}", o[1].plan);
    };
    assert!(needed.0 > limit.0);
    assert_eq!(
        o[0].plan.as_ref().map(|p| p.meets_deadline),
        Ok(Some(false))
    );

    ship.reaction_mass = Kilograms::from_tonnes(5.0);
    let o = offers(&ship, &crew, Place::Hochwacht, Place::Selene, start(), None);
    let Err(OfferInfeasible::ReactionMass { needed, available }) = o[0].plan else {
        panic!("expected ReactionMass, got {:?}", o[0].plan);
    };
    assert!(needed.0 > available.0);
    assert_eq!(available, Kilograms::from_tonnes(5.0));
}

/// Accept the first job, cast off with the gentle offer, never touch the game again.
fn first_voyage(seed: u64) -> (NewGame, Vec<Entry>, Et) {
    let g = new_game(seed);
    let state = GameState::new(&g);
    let c = state.board[0].clone();
    let at = start() + Seconds(60.0);
    let entries = vec![
        Entry {
            at,
            command: Command::Accept { contract: c.id },
        },
        Entry {
            at,
            command: Command::Depart {
                destination: c.destination,
                offer: OfferKind::Gentle,
            },
        },
    ];
    let s = replay(&g, &entries, at).expect("valid");
    (g, entries, s.arrival().expect("underway"))
}

/// Acceptance AP-12b and design rule 1: every accepted voyage ends safely at its destination
/// without any input, events resolve to their default; same log and seed → same state.
#[test]
fn every_voyage_ends_safely_without_input() {
    for seed in 0..120 {
        let (g, entries, arrive) = first_voyage(seed);
        let s = replay(&g, &entries, arrive + Seconds(1.0)).expect("valid");
        assert_eq!(
            s,
            replay(&g, &entries, arrive + Seconds(1.0)).expect("valid")
        );
        let first = &GameState::new(&g).board[0];
        assert_eq!(s.location, Location::Docked(first.destination));
        assert_eq!(s.ship.reaction_mass, REACTION_MASS_CAPACITY);
        assert_eq!(s.ship.cargo, Kilograms::ZERO);
        assert!(s.accepted.is_none());
        assert!((2..=3).contains(&s.board.len()), "new board on arrival");
        if let Some(e) = &s.event {
            let r = e.resolution.expect("resolved by default");
            assert!(r.by_default);
            assert_eq!(r.option, e.default_option);
            // Design rule 2: windows of hours.
            assert!((e.deadline - e.raised).0 >= 3_600.0);
            assert!((e.deadline - e.raised).0 <= MAX_WINDOW.0);
        }
        let arrived = s
            .history
            .iter()
            .find_map(|i| match &i.happening {
                Happening::Arrived { pay, late, .. } => Some((*pay, *late)),
                _ => None,
            })
            .expect("arrived");
        // The gentle offer always meets the deadline (deadline factor ≥ 1.3 at 0.15 g).
        assert_eq!(arrived, (first.pay, false));
        let milestones: Vec<_> = s
            .history
            .iter()
            .filter_map(|i| match i.happening {
                Happening::Milestone(m) => Some(m),
                _ => None,
            })
            .collect();
        assert_eq!(
            milestones,
            [
                Milestone::Ignition,
                Milestone::BurnEnd,
                Milestone::Flip,
                Milestone::Braking
            ]
        );
    }
}

/// Three voyages in a row, each with the first job and the economical offer where possible:
/// the ship always ends up docked, credits move only by pay, events and refuelling.
#[test]
fn chained_voyages_stay_consistent() {
    for seed in 100..130 {
        let g = new_game(seed);
        let mut entries = Vec::new();
        let mut s = GameState::new(&g);
        for _ in 0..3 {
            let c = s.board[0].clone();
            let at = s.now + Seconds(30.0);
            entries.push(Entry {
                at,
                command: Command::Accept { contract: c.id },
            });
            let probe = replay(&g, &entries, at).expect("valid");
            let offer = probe
                .offers(c.destination)
                .into_iter()
                .find(|o| o.plan.is_ok())
                .expect("one offer is always feasible");
            entries.push(Entry {
                at,
                command: Command::Depart {
                    destination: c.destination,
                    offer: offer.kind,
                },
            });
            let underway = replay(&g, &entries, at).expect("valid");
            s = replay(
                &g,
                &entries,
                underway.arrival().expect("underway") + Seconds(5.0),
            )
            .expect("valid");
            assert_eq!(s.location, Location::Docked(c.destination));
        }
        let income: f64 = s
            .history
            .iter()
            .map(|i| match &i.happening {
                Happening::Arrived {
                    pay, refuel_cost, ..
                } => pay - refuel_cost,
                Happening::EventResolved { resolution, .. } => resolution.credits,
                _ => 0.0,
            })
            .sum();
        assert_near(s.credits, 5_000.0 + income, 1e-6);
    }
}

/// Strain on a fast voyage: burn L/2, recover 0.25/h during the coast,
/// burn L/2 again (L = (0.6 − 0.15) g × burn hours for the medic).
#[test]
fn strain_builds_up_on_fast_voyages_and_recovers() {
    let g = new_game(7);
    let entries = [Entry {
        at: start(),
        command: Command::Depart {
            destination: Place::Selene,
            offer: OfferKind::Fast,
        },
    }];
    let s = replay(&g, &entries, start()).expect("valid");
    let Location::Underway(v) = s.location else {
        panic!("underway");
    };
    let first = (0.6 - 0.15) * (v.burn_end - v.ignition).0 / 3_600.0;
    let second = (0.6 - 0.15) * (v.arrive - v.braking_start).0 / 3_600.0;
    let coast_h = v.profile.coast_time.0 / 3_600.0;
    let mut expected = first;
    let s = replay(&g, &entries, v.arrive).expect("valid");
    // Events may add strain to pilot and engineer, never to the medic.
    let medic = s
        .crew
        .iter()
        .find(|c| c.role == Role::Medic)
        .expect("medic");
    expected = (expected - 0.25 * coast_h).max(0.0) + second;
    assert_rel(medic.strain, expected, 1e-9);
    // Ten hours docked later: recovered by 2.5 g-hours.
    let later = replay(&g, &entries, v.arrive + Seconds::from_hours(10.0)).expect("valid");
    let medic = later
        .crew
        .iter()
        .find(|c| c.role == Role::Medic)
        .expect("medic");
    assert_near(medic.strain, (expected - 2.5).max(0.0), 1e-9);
}

/// Find a seed whose first gentle voyage has an event of the given kind.
fn seed_with_event(kind: EventKind) -> (NewGame, Vec<Entry>) {
    for seed in 0..500 {
        let (g, entries, _) = first_voyage(seed);
        let s = replay(&g, &entries, entries[1].at).expect("valid");
        if s.event.as_ref().is_some_and(|e| e.kind == kind) {
            return (g, entries);
        }
    }
    panic!("no seed with {kind:?}");
}

#[test]
fn salvage_decision_changes_credits_and_reaction_mass() {
    let (g, mut entries) = seed_with_event(EventKind::DriftingContainer);
    let s = replay(&g, &entries, entries[1].at).expect("valid");
    let e = s.event.clone().expect("event");
    // Before the event is raised there is nothing to decide.
    let early = Entry {
        at: e.raised - Seconds(60.0),
        command: Command::Decide {
            event: e.id,
            option: 0,
        },
    };
    let mut probe = replay(&g, &entries, early.at).expect("valid");
    assert_eq!(probe.apply(&early), Err(Rejection::NoOpenEvent));

    let at = e.raised + Seconds(600.0);
    let open = replay(&g, &entries, at).expect("valid");
    assert_eq!(open.open_event().map(|e| e.id), Some(e.id));
    // The countdown shows the earliest planned step; the window end is one of them.
    let (t, step) = open.next_step().expect("underway");
    assert!(t <= e.deadline);
    if step == NextStep::EventDeadline {
        assert_eq!(t, e.deadline);
    }
    entries.push(Entry {
        at,
        command: Command::Decide {
            event: e.id,
            option: 0,
        },
    });
    let decided = replay(&g, &entries, at).expect("valid");
    assert_near(decided.credits, open.credits + e.salvage_value, 1e-9);
    assert_near(
        decided.ship.reaction_mass.0,
        open.ship.reaction_mass.0 - 3_000.0,
        1e-6,
    );
    let r = decided
        .event
        .as_ref()
        .and_then(|e| e.resolution)
        .expect("resolved");
    assert!(!r.by_default);
    assert!(decided.open_event().is_none());
    // Deciding twice is rejected.
    let mut again = decided.clone();
    assert_eq!(
        again.apply(&Entry {
            at,
            command: Command::Decide {
                event: e.id,
                option: 1
            }
        }),
        Err(Rejection::NoOpenEvent)
    );
}

#[test]
fn coolant_leak_defaults_to_the_shipyard() {
    let (g, entries) = seed_with_event(EventKind::CoolantLeak);
    let s = replay(&g, &entries, entries[1].at).expect("valid");
    let e = s.event.clone().expect("event");
    let before = replay(&g, &entries, e.deadline - Seconds(1.0)).expect("valid");
    let after = replay(&g, &entries, e.deadline).expect("valid");
    assert_near(after.credits, before.credits - 1_200.0, 1e-9);
    let r = after
        .event
        .as_ref()
        .and_then(|e| e.resolution)
        .expect("resolved");
    assert!(r.by_default && r.option == 1);
}

#[test]
fn rejected_commands() {
    let g = new_game(3);
    let s = GameState::new(&g);
    let c = s.board[0].clone();
    let other = Place::ALL
        .into_iter()
        .find(|&p| p != c.destination && p != Place::Hochwacht)
        .expect("another place");
    let at = start() + Seconds(10.0);
    let accept = Entry {
        at,
        command: Command::Accept { contract: c.id },
    };
    let mut s1 = s.clone();
    s1.apply(&accept).expect("accepted");
    assert_eq!(
        s1.clone().apply(&accept),
        Err(Rejection::ContractAlreadyAccepted)
    );
    assert_eq!(
        s1.clone().apply(&Entry {
            at,
            command: Command::Depart {
                destination: other,
                offer: OfferKind::Gentle
            }
        }),
        Err(Rejection::ContractElsewhere {
            destination: c.destination
        })
    );
    assert_eq!(
        s.clone().apply(&Entry {
            at,
            command: Command::Accept { contract: 999 }
        }),
        Err(Rejection::UnknownContract)
    );
    assert_eq!(
        s1.clone().apply(&Entry {
            at: start(),
            command: Command::Accept { contract: c.id }
        }),
        Err(Rejection::NotChronological)
    );
    let err = replay(&g, &[accept], start()).expect_err("in the future");
    assert_eq!(err.rejection, Rejection::InFuture);
    assert_eq!(err.index, 0);
}

#[test]
fn history_since_returns_the_night() {
    let (g, entries, arrive) = first_voyage(11);
    let s = replay(&g, &entries, arrive + Seconds::from_hours(1.0)).expect("valid");
    let since = entries[1].at + Seconds(1.0);
    let night = s.history_since(since);
    assert!(night.iter().all(|i| i.at >= since));
    assert!(matches!(
        night.last().map(|i| &i.happening),
        Some(Happening::Arrived { .. })
    ));
    assert_eq!(
        night.len() + s.history.iter().filter(|i| i.at < since).count(),
        s.history.len()
    );
}
