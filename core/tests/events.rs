//! Events (AP-05, AP-09, AP-09b): files, linter, queue, standing orders, outcomes, report.

mod common;

use std::sync::Arc;

use common::{assert_near, et_utc};
use sim::game::content::{Catalogue, Category, lint, parse_event};
use sim::game::crew::{START_CREDITS, starting_crew};
use sim::game::events::{DecidedBy, draw_outcome, event_count};
use sim::game::offers::OfferKind;
use sim::game::orders::{Reaction, StandingOrders};
use sim::game::report::report;
use sim::game::{
    Command, Entry, GameState, Happening, Location, NewGame, RULES_VERSION, Rejection,
};
use sim::region::Place;
use sim::{Et, Kilograms, Seconds};

fn start() -> Et {
    et_utc(2027, 2, 19, 19, 30, 0.0)
}

fn game(seed: u64) -> NewGame {
    NewGame {
        seed,
        ship_name: "Kestrel".into(),
        start: start(),
        home: Place::Highwatch,
        credits: START_CREDITS,
    }
}

/// Economical voyage to Selene that takes about 20 h (deadline in 22.7 h, margin and arrival slots before it).
fn twenty_hours(seed: u64, orders: Option<StandingOrders>) -> GameState {
    let mut s = GameState::new(&game(seed));
    if let Some(orders) = orders {
        let command = Command::SetOrders { orders };
        s.apply(&Entry {
            at: start(),
            command,
        })
        .expect("valid");
    }
    let mut c = s.board[0].clone();
    c.destination = Place::Selene;
    c.deadline = start() + Seconds::from_hours(22.7);
    s.board[0] = c.clone();
    for command in [
        Command::Accept { contract: c.id },
        Command::Depart {
            destination: Place::Selene,
            offer: OfferKind::Economical,
        },
    ] {
        s.apply(&Entry {
            at: start(),
            command,
        })
        .expect("feasible");
    }
    s
}

fn orders(r: Reaction) -> StandingOrders {
    StandingOrders {
        reactions: [r; 5],
        ..StandingOrders::default()
    }
}

/// Changing the rules without a new version would silently change running games.
#[test]
fn rules_version_follows_the_fingerprint() {
    assert_eq!(
        (RULES_VERSION, sim::determinism::REFERENCE_FINGERPRINT),
        (3, 10_271_302_551_475_694_713),
        "the rules have changed: raise RULES_VERSION, then update this pair"
    );
}

#[test]
fn built_in_events_follow_the_design_rules() {
    let c = Catalogue::built_in();
    assert_eq!(c.events.len(), 10);
    for e in &c.events {
        assert_eq!(lint(e), Vec::<String>::new(), "{}", e.key);
    }
    for category in Category::ALL {
        assert!(
            c.events.iter().any(|e| e.category == category),
            "{category:?}"
        );
    }
    // Every file in the folder is built in.
    let folder = concat!(env!("CARGO_MANIFEST_DIR"), "/../content/events");
    let files = std::fs::read_dir(folder)
        .expect("content/events")
        .filter(|f| {
            f.as_ref()
                .is_ok_and(|f| f.path().extension().is_some_and(|e| e == "toml"))
        })
        .count();
    assert_eq!(files, c.events.len());
}

/// Acceptance AP-09b: three broken examples are rejected with a reason.
#[test]
fn linter_rejects_broken_events() {
    let check = |text: &str, reasons: &[&str]| {
        let found = lint(&parse_event("bad", text).expect("readable"));
        assert_eq!(found.len(), reasons.len(), "{found:#?}");
        for r in reasons {
            assert!(found.iter().any(|f| f.contains(r)), "{r}: {found:#?}");
        }
    };
    check(
        include_str!("bad_events/eine_option.toml"),
        &["Nur eine Option", "kostet Reaktionsmasse", "4000 Cr"],
    );
    check(
        include_str!("bad_events/kurze_frist.toml"),
        &[
            "Bedenkzeit 0.5 h",
            "„sofort“",
            "„verlierst“",
            "„Warten“ ist nie besser",
        ],
    );
    check(
        include_str!("bad_events/scheinwahl.toml"),
        &["„Umständlich antworten“ ist nie besser als „Antworten“"],
    );
}

#[test]
fn parser_names_the_line() {
    let good = include_str!("bad_events/scheinwahl.toml");
    let line = |text: &str| parse_event("x", text).expect_err("broken").line;
    assert_eq!(line(&good.replace("window_h = 3", "window_h = drei")), 6);
    assert_eq!(line(&good.replace("needs = \"any\"", "nedes = \"any\"")), 0);
    assert_eq!(
        line(&good.replace("strain_pilot = 0.5", "strain_cook = 0.5")),
        20
    );
    assert_eq!(line(&good.replace("default = 0", "default = 2")), 0);
    let e = parse_event("x", good).expect("readable");
    assert_eq!(e.options[1].total().strain, [0.5, 0.0, 0.0]);
    assert_eq!(e.options[0].total().credits, (200.0, 200.0));
}

/// One event per 7 h begun, none below 3 h, at most 4.
#[test]
fn number_of_events() {
    for (h, n) in [
        (2.9, 0),
        (3.0, 1),
        (6.9, 1),
        (7.0, 2),
        (14.5, 3),
        (20.0, 3),
        (90.0, 4),
    ] {
        assert_eq!(event_count(Seconds::from_hours(h)), n, "{h} h");
    }
}

/// Acceptance AP-05: a 20-h voyage without any input ends safely for 1,000 seeds, whatever
/// the standing orders say, and the same seed gives the same log book.
#[test]
fn twenty_hours_without_input_end_safely_for_1000_seeds() {
    std::thread::scope(|scope| {
        for k in 0..4_u64 {
            scope.spawn(move || {
                for seed in (k * 250)..(k * 250 + 250) {
                    let o = match seed % 4 {
                        0 => None,
                        1 => Some(orders(Reaction::Safe)),
                        2 => Some(orders(Reaction::Bold)),
                        _ => Some(orders(Reaction::Ask)),
                    };
                    let run = || {
                        let mut s = twenty_hours(seed, o);
                        let arrive = s.arrival().expect("underway");
                        let h = (arrive - start()).as_hours();
                        assert!((19.5..21.5).contains(&h), "{h} h");
                        s.advance(arrive);
                        s
                    };
                    let s = run();
                    assert_eq!(s.location, Location::Docked(Place::Selene));
                    assert_eq!(s.ship.reaction_mass, s.ship.reaction_mass_capacity);
                    assert_eq!(s.events.len(), 3);
                    let mut last = start();
                    for e in &s.events {
                        assert!(e.raised > last && e.sent <= e.raised);
                        assert!((e.deadline - e.raised).0 >= 3_600.0);
                        last = e.deadline;
                        assert!(e.resolution.is_some());
                        assert!(e.outcome.expect("drawn").known);
                    }
                    if seed % 50 == 0 {
                        assert_eq!(s.history, run().history);
                    }
                }
            });
        }
    });
}

/// The deck: no event repeats before all that fit have come. Selene freight: 10 files minus
/// those that need passengers.
#[test]
fn events_do_not_repeat_soon() {
    let mut s = twenty_hours(5, None);
    let mut seen = Vec::new();
    for _ in 0..3 {
        s.advance(s.arrival().expect("underway"));
        let to = if s.location == Location::Docked(Place::Selene) {
            Place::Highwatch
        } else {
            Place::Selene
        };
        let at = s.now;
        s.apply(&Entry {
            at,
            command: Command::Depart {
                destination: to,
                offer: OfferKind::Gentle,
            },
        })
        .expect("feasible");
    }
    seen.extend(s.events.iter().map(|e| e.def));
    let n = seen.len();
    assert!(n >= 7, "{n}");
    seen.truncate(7);
    seen.sort_unstable();
    seen.dedup();
    assert_eq!(seen.len(), 7, "seven different events first");
}

#[test]
fn deciding_applies_costs_now_and_the_outcome_later() {
    let key = |s: &GameState, i: usize| s.event_def(&s.events[i]).key.clone();
    let mut s = (0..200)
        .map(|seed| twenty_hours(seed, None))
        .find(|s| key(s, 0) == "container")
        .expect("some seed");
    let e = s.events[0].clone();
    let decide = |option| Command::Decide {
        event: e.id,
        option,
    };
    let early = Entry {
        at: e.raised - Seconds(1.0),
        command: decide(0),
    };
    assert_eq!(s.apply(&early), Err(Rejection::NoOpenEvent));
    let at = e.raised + Seconds(600.0);
    s.advance(at);
    assert_eq!(s.open_event().map(|x| x.id), Some(e.id));
    let (credits, mass) = (s.credits, s.ship.reaction_mass.0);
    s.apply(&Entry {
        at,
        command: decide(0),
    })
    .expect("possible");
    // Container: 3 t at once, the find one hour later.
    assert_near(s.ship.reaction_mass.0, mass - 3_000.0, 1e-6);
    assert_near(s.credits, credits, 0.0);
    assert_eq!(
        s.events[0].resolution.expect("decided").by,
        DecidedBy::Player
    );
    let o = s.events[0].outcome.expect("drawn");
    assert!(!o.known);
    assert_near((o.at - at).0, 3_600.0, 1e-6);
    s.advance(o.at);
    let gained = s.credits - credits;
    assert!((100.0..=3_000.0).contains(&gained) && gained % 10.0 == 0.0);
    assert_eq!(
        s.apply(&Entry {
            at: o.at,
            command: decide(1)
        }),
        Err(Rejection::NoOpenEvent)
    );
}

/// Kontakt anfunken: weights 3 and 2. Of 4,000 draws 60 % ± 3 % (4 sigma = 3.1 %).
#[test]
fn outcomes_follow_their_weights() {
    let c = Catalogue::built_in();
    let e = c
        .events
        .iter()
        .find(|e| e.key == "kontakt_ohne_transponder")
        .expect("exists");
    let friendly = (0..4_000)
        .map(|i| draw_outcome(9, i, 2, e))
        .inspect(|&(index, credits)| match index {
            0 => assert!((400.0..=800.0).contains(&credits)),
            _ => assert_near(credits, -1_500.0, 0.0),
        })
        .filter(|&(i, _)| i == 0)
        .count();
    assert!((2_276..=2_524).contains(&friendly), "{friendly}");
}

#[test]
fn standing_orders_decide_within_their_limits() {
    let c = Catalogue::built_in();
    let event = |key: &str| c.events.iter().find(|e| e.key == key).expect("exists");
    let crew = starting_crew();
    let tank = Kilograms::from_tonnes(100.0);
    let bold = orders(Reaction::Bold);
    assert_eq!(bold.decide(event("container"), tank, &crew), Some(0));
    // 3 t of 22 t would touch the reserve of 20 t.
    let low = Kilograms::from_tonnes(22.0);
    assert_eq!(bold.decide(event("container"), low, &crew), None);
    // Worst case of "Fachärztin": 700 − 200 = 500 Cr.
    let tight = StandingOrders {
        budget: 400.0,
        ..bold
    };
    assert_eq!(
        bold.decide(event("kranker_passagier"), tank, &crew),
        Some(0)
    );
    assert_eq!(tight.decide(event("kranker_passagier"), tank, &crew), None);
    // Repair: 1.5 g-hours for the engineer on top of 0.6 reach exhaustion (2.0).
    let mut tired = crew.clone();
    tired[1].strain = 0.6;
    assert_eq!(bold.decide(event("kuehlmittel"), tank, &tired), None);
    assert_eq!(
        orders(Reaction::Safe).decide(event("kuehlmittel"), low, &tired),
        Some(1)
    );
    assert_eq!(
        StandingOrders::default().decide(event("container"), tank, &crew),
        None
    );

    let mut s = GameState::new(&game(1));
    let command = Command::SetOrders {
        orders: StandingOrders {
            budget: f64::NAN,
            ..bold
        },
    };
    assert_eq!(
        s.apply(&Entry {
            at: start(),
            command
        }),
        Err(Rejection::InvalidOrders)
    );
}

/// The report adds up: credits of the report = change of credits, decisions are counted.
#[test]
fn report_sums_up_the_night() {
    for (reaction, seed) in [(Reaction::Safe, 3), (Reaction::Ask, 4)] {
        let mut s = twenty_hours(seed, Some(orders(reaction)));
        let since = s.now;
        let arrive = s.arrival().expect("underway");
        s.advance(arrive - Seconds(1.0));
        let on_the_way = report(&s, since);
        assert_eq!(on_the_way.arrivals, 0);
        let milestones = |r: &sim::game::report::Report| {
            r.items
                .iter()
                .filter(|i| matches!(i.happening, Happening::Milestone(_)))
                .count()
        };
        // Ignition and the last one (braking).
        assert_eq!(milestones(&on_the_way), 2);
        s.advance(arrive);
        let r = report(&s, since);
        assert_eq!(r.arrivals, 1);
        assert_eq!(milestones(&r), 0);
        assert_near(r.credits, s.credits - START_CREDITS, 1e-9);
        let expected = if reaction == Reaction::Safe {
            (3, 0)
        } else {
            (0, 3)
        };
        assert_eq!((r.by_orders, r.by_default), expected);
        assert!(report(&s, s.now).items.is_empty());
    }
}

/// Light time from Highwatch to a ship on the way to the Moon: at most 407,000 km / c = 1.36 s.
#[test]
fn messages_travel_at_light_speed() {
    let mut seen = 0;
    for seed in 0..60 {
        let s = twenty_hours(seed, None);
        for e in &s.events {
            let delay = (e.raised - e.sent).0;
            if s.event_def(e).key == "sonnensturm" {
                assert!((0.001..1.4).contains(&delay), "{delay}");
                seen += 1;
            }
            if s.event_def(e).key == "container" {
                assert_near(delay, 0.0, 0.0);
            }
        }
    }
    assert!(seen > 5);
}

#[test]
fn games_can_run_without_events() {
    let mut s = GameState::with_catalogue(&game(1), Arc::new(Catalogue { events: vec![] }));
    let command = Command::Depart {
        destination: Place::Selene,
        offer: OfferKind::Gentle,
    };
    s.apply(&Entry {
        at: start(),
        command,
    })
    .expect("feasible");
    assert!(s.events.is_empty());
}
