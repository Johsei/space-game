//! Time-lapse lab (AP-05b) and event linter (AP-09b).
//!
//! ```text
//! lab lint                      check content/events against the design rules
//! lab run [--voyages N] [--out FILE] [--inject short-window]
//! ```
//!
//! `run` lets three kinds of players fly: one looks twice a day, one never looks after casting
//! off, one looks every half hour. It writes a report (Markdown, German) and fails if a
//! design rule is broken. `--inject short-window` breaks one on purpose, to test the check.

use std::collections::BTreeMap;
use std::fmt::Write as _;
use std::sync::Arc;
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Instant;

use sim::game::content::{Catalogue, MIN_WINDOW, lint};
use sim::game::crew::{START_CREDITS, StrainLevel};
use sim::game::events::DecidedBy;
use sim::game::offers::OfferKind;
use sim::game::orders::{Reaction, StandingOrders};
use sim::game::{Command, Entry, GameState, Location, NewGame};
use sim::region::Place;
use sim::time::{UtcDateTime, utc_to_et};
use sim::{Et, Seconds};

/// How a bot plays.
#[derive(Clone, Copy, Debug, PartialEq)]
enum Profile {
    /// Looks at 7:00 and 20:00.
    TwiceDaily,
    /// Casts off and only comes back after the arrival.
    Never,
    /// Looks every half hour between 7:00 and 23:00.
    Often,
}

impl Profile {
    const ALL: [Self; 3] = [Self::TwiceDaily, Self::Never, Self::Often];

    const fn name(self) -> &'static str {
        match self {
            Self::TwiceDaily => "schaut zweimal täglich",
            Self::Never => "schaut nie",
            Self::Often => "Vielspieler",
        }
    }

    /// The next time this player looks at the phone after `now` (hours of the day in UTC).
    fn next_look(self, now: Et, day0: Et) -> Et {
        let hours = (now - day0).as_hours();
        let day = (hours / 24.0).floor();
        let h = hours - 24.0 * day;
        let next = match self {
            Self::TwiceDaily | Self::Never => [7.0, 20.0, 31.0]
                .into_iter()
                .find(|&x| x > h + 1e-6)
                .unwrap_or(31.0),
            Self::Often => {
                let x = (h * 2.0 + 1e-6).floor() / 2.0 + 0.5;
                if x < 7.0 {
                    7.0
                } else if x > 23.0 {
                    31.0
                } else {
                    x
                }
            }
        };
        day0 + Seconds::from_hours(24.0 * day + next)
    }
}

/// What one or many games did.
#[derive(Clone, Debug, Default)]
struct Tally {
    voyages: u32,
    safe: u32,
    late: u32,
    events: u32,
    by_player: u32,
    by_default: u32,
    by_orders: u32,
    /// Decisions a player could still take, that needed a look: notifications.
    asked: u32,
    /// Flight time in hours.
    hours: f64,
    /// Whole time in hours.
    span: f64,
    /// Longest stretch of a voyage without an event or outcome, hours.
    idle: f64,
    /// Reaction mass per voyage, tonnes (sum).
    mass: f64,
    /// Highest strain level seen on arrival.
    exhausted: u32,
    credits: f64,
    games: u32,
    /// Per event and option: how often chosen, credits in total.
    options: BTreeMap<(usize, usize), (u32, f64)>,
    violations: BTreeMap<String, u32>,
}

impl Tally {
    fn add(&mut self, o: Self) {
        self.voyages += o.voyages;
        self.safe += o.safe;
        self.late += o.late;
        self.events += o.events;
        self.by_player += o.by_player;
        self.by_default += o.by_default;
        self.by_orders += o.by_orders;
        self.asked += o.asked;
        self.hours += o.hours;
        self.span += o.span;
        self.idle = self.idle.max(o.idle);
        self.mass += o.mass;
        self.exhausted += o.exhausted;
        self.credits += o.credits;
        self.games += o.games;
        for (k, (n, c)) in o.options {
            let e = self.options.entry(k).or_default();
            e.0 += n;
            e.1 += c;
        }
        for (k, n) in o.violations {
            *self.violations.entry(k).or_default() += n;
        }
    }

    fn violation(&mut self, what: String) {
        *self.violations.entry(what).or_default() += 1;
    }
}

const VOYAGES_PER_GAME: u32 = 10;

fn give(s: &mut GameState, at: Et, command: Command) -> bool {
    s.apply(&Entry { at, command }).is_ok()
}

/// One game of [`VOYAGES_PER_GAME`] voyages.
fn play(seed: u64, profile: Profile, catalogue: &Arc<Catalogue>) -> Tally {
    let day0 = utc_to_et(&UtcDateTime::new(2027, 2, 1, 0, 0, 0.0));
    // Start on different days, so the Moon stands everywhere.
    let start = day0 + Seconds::from_hours(24.0 * (seed % 28) as f64 + 19.0);
    let game = NewGame {
        seed,
        ship_name: "Labor".into(),
        start,
        home: Place::Highwatch,
        credits: START_CREDITS,
    };
    let mut s = GameState::with_catalogue(&game, Arc::clone(catalogue));
    // A quarter each: ask, ask, safe, bold.
    let reaction =
        [Reaction::Ask, Reaction::Ask, Reaction::Safe, Reaction::Bold][(seed % 4) as usize];
    let orders = StandingOrders {
        reactions: [reaction; 5],
        ..StandingOrders::default()
    };
    let mut t = Tally {
        games: 1,
        ..Tally::default()
    };
    give(&mut s, start, Command::SetOrders { orders });
    for n in 0..VOYAGES_PER_GAME {
        let at = profile.next_look(s.now, day0);
        s.advance(at);
        let Some(c) = s.board.first().cloned() else {
            t.violation("leeres Auftragsbrett".into());
            break;
        };
        give(&mut s, at, Command::Accept { contract: c.id });
        let offers = [OfferKind::Economical, OfferKind::Gentle, OfferKind::Fast];
        let first = (seed as usize + n as usize) % 3;
        let left = (0..3).any(|i| {
            give(
                &mut s,
                at,
                Command::Depart {
                    destination: c.destination,
                    offer: offers[(first + i) % 3],
                },
            )
        });
        let Some(arrive) = s.arrival().filter(|_| left) else {
            t.violation("kein Angebot fliegbar".into());
            break;
        };
        let known = s.events.len() - s.events.iter().filter(|e| !e.open).count();
        // Look, and decide what is open: bold and safe in turns.
        loop {
            if profile == Profile::Never {
                break;
            }
            let look = profile.next_look(s.now, day0);
            if look >= arrive {
                break;
            }
            s.advance(look);
            if let Some(e) = s.open_event().cloned() {
                let def = s.event_def(&e);
                let (bold, safe) = (def.bold, def.default);
                let decide = |option| Command::Decide {
                    event: e.id,
                    option,
                };
                if e.id % 3 == 0 || !give(&mut s, look, decide(bold)) {
                    give(&mut s, look, decide(safe));
                }
            }
        }
        let before = arrive - Seconds(1.0);
        if before > s.now {
            s.advance(before);
        }
        t.mass += (s.ship.reaction_mass_capacity.0 - s.ship.reaction_mass.0) / 1e3;
        let (credits, depart) = (s.credits, at);
        s.advance(arrive);
        t.voyages += 1;
        t.hours += (arrive - depart).as_hours();
        if s.location == Location::Docked(c.destination) && s.ship.reaction_mass.0 > 0.0 {
            t.safe += 1;
        } else {
            t.violation(format!("Reise endet nicht sicher (Seed {seed})"));
        }
        t.late += u32::from(arrive > c.deadline);
        if credits.max(s.credits) < 0.0 {
            t.violation("Schuldenfalle".into());
        }
        t.exhausted += u32::from(s.crew.iter().any(|c| c.level() == StrainLevel::Exhausted));
        let events: Vec<_> = s.events[known..].to_vec();
        let mut last = depart;
        for e in events {
            let def = s.event_def(&e);
            t.events += 1;
            for x in [Some(e.raised), e.outcome.map(|o| o.at)]
                .into_iter()
                .flatten()
            {
                t.idle = t.idle.max((x - last).as_hours());
                last = last.max(x);
            }
            if e.deadline - e.raised < MIN_WINDOW {
                t.violation(format!("Bedenkzeit unter einer Stunde: {}", def.key));
            }
            let (Some(r), Some(o)) = (e.resolution, e.outcome.filter(|o| o.known)) else {
                t.violation(format!("Ereignis bleibt offen: {}", def.key));
                continue;
            };
            match r.by {
                DecidedBy::Player => t.by_player += 1,
                DecidedBy::Default => {
                    t.by_default += 1;
                    if r.option != def.default {
                        t.violation(format!("falscher Standard: {}", def.key));
                    }
                }
                DecidedBy::Orders => t.by_orders += 1,
            }
            t.asked += u32::from(r.by != DecidedBy::Orders);
            let entry = t.options.entry((e.def, r.option)).or_default();
            entry.0 += 1;
            entry.1 += r.credits + o.credits;
        }
        t.idle = t.idle.max((arrive - last).as_hours());
    }
    t.span = (s.now - start).as_hours();
    t.credits = s.credits;
    t
}

trait Max {
    fn max(self, other: Self) -> Self;
}

impl Max for Et {
    fn max(self, other: Self) -> Self {
        if other > self { other } else { self }
    }
}

/// Play all games of a profile on all cores.
fn run(profile: Profile, games: u64, catalogue: &Arc<Catalogue>) -> Tally {
    let next = AtomicU64::new(0);
    let threads = std::thread::available_parallelism().map_or(2, usize::from);
    let mut total = Tally::default();
    std::thread::scope(|scope| {
        let workers: Vec<_> = (0..threads)
            .map(|_| {
                scope.spawn(|| {
                    let mut t = Tally::default();
                    loop {
                        let seed = next.fetch_add(1, Ordering::Relaxed);
                        if seed >= games {
                            return t;
                        }
                        t.add(play(seed, profile, catalogue));
                    }
                })
            })
            .collect();
        for w in workers {
            total.add(w.join().expect("a worker panics only on a bug"));
        }
    });
    total
}

/// The report. No run times in it, so the same rules give the same file.
fn markdown(results: &[(Profile, Tally)], catalogue: &Catalogue) -> String {
    let mut m = String::from("# Bericht aus dem Zeitraffer-Labor\n\n");
    let mut row = |name: &str, f: &dyn Fn(&Tally) -> String| {
        let _ = write!(m, "| {name} |");
        for (_, t) in results {
            let _ = write!(m, " {} |", f(t));
        }
        m.push('\n');
    };
    let per = |a: f64, b: f64| if b > 0.0 { a / b } else { 0.0 };
    row("", &|_| String::new());
    row("---", &|_| "---".into());
    row("Reisen", &|t| t.voyages.to_string());
    row("davon sicher angekommen", &|t| {
        format!(
            "{:.1} %",
            per(f64::from(t.safe), f64::from(t.voyages)) * 100.0
        )
    });
    row("verspätet", &|t| {
        format!(
            "{:.1} %",
            per(f64::from(t.late), f64::from(t.voyages)) * 100.0
        )
    });
    row("Flugzeit im Mittel", &|t| {
        format!("{:.1} h", per(t.hours, f64::from(t.voyages)))
    });
    row("Ereignisse je Flugtag", &|t| {
        format!("{:.1}", per(f64::from(t.events), t.hours / 24.0))
    });
    row("Rückfragen je Tag", &|t| {
        format!("{:.1}", per(f64::from(t.asked), t.span / 24.0))
    });
    row("entschieden: Spieler / Standard / Dauerbefehl", &|t| {
        format!("{} / {} / {}", t.by_player, t.by_default, t.by_orders)
    });
    row("längster Leerlauf", &|t| format!("{:.1} h", t.idle));
    row("Reaktionsmasse je Reise", &|t| {
        format!("{:.1} t", per(t.mass, f64::from(t.voyages)))
    });
    row("Ankünfte mit erschöpfter Crew", &|t| {
        format!(
            "{:.1} %",
            per(f64::from(t.exhausted), f64::from(t.voyages)) * 100.0
        )
    });
    row("Guthaben nach 10 Reisen im Mittel", &|t| {
        format!("{:.0} Cr", per(t.credits, f64::from(t.games)))
    });
    // First row again with the names.
    let head: String = results
        .iter()
        .map(|(p, _)| format!(" {} |", p.name()))
        .collect();
    let empty = format!("|  |{}\n", "  |".repeat(results.len()));
    m = m.replacen(&empty, &format!("|  |{head}\n"), 1);

    m.push_str("\n## Ereignisse\n\n| Ereignis | Option | gewählt | Ertrag im Mittel |\n|---|---|---|---|\n");
    let mut all = Tally::default();
    for (_, t) in results {
        all.add(t.clone());
    }
    for (d, def) in catalogue.events.iter().enumerate() {
        for (o, opt) in def.options.iter().enumerate() {
            let (n, c) = all.options.get(&(d, o)).copied().unwrap_or_default();
            let _ = writeln!(
                m,
                "| {} | {} | {n} | {:+.0} Cr |",
                if o == 0 { def.title.as_str() } else { "" },
                opt.label,
                per(c, f64::from(n))
            );
        }
    }
    m.push_str("\n## Regelverletzungen\n\n");
    if all.violations.is_empty() {
        m.push_str("Keine.\n");
    }
    for (v, n) in &all.violations {
        let _ = writeln!(m, "- {v} ({n}×)");
    }
    m
}

fn lint_all(catalogue: &Catalogue) -> bool {
    let mut ok = true;
    for e in &catalogue.events {
        let found = lint(e);
        println!(
            "{} {}",
            if found.is_empty() { "ok    " } else { "FEHLER" },
            e.key
        );
        for f in &found {
            println!("       {f}");
        }
        ok &= found.is_empty();
    }
    ok
}

fn main() {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let option = |name: &str| {
        args.iter()
            .position(|a| a == name)
            .and_then(|i| args.get(i + 1))
            .map(String::as_str)
    };
    let mut catalogue = Catalogue::built_in();
    let ok = match args.first().map(String::as_str) {
        Some("lint") => lint_all(&catalogue),
        Some("run") => {
            if option("--inject") == Some("short-window") {
                catalogue.events[0].window = Seconds(1_800.0);
            }
            let voyages: u64 = option("--voyages").map_or(10_000, |v| v.parse().unwrap_or(10_000));
            let games = voyages.div_ceil(u64::from(VOYAGES_PER_GAME) * 3);
            let catalogue = Arc::new(catalogue);
            let begin = Instant::now();
            let results = Profile::ALL.map(|p| (p, run(p, games, &catalogue)));
            let text = markdown(&results, &catalogue);
            print!("{text}");
            eprintln!("{:.1} s", begin.elapsed().as_secs_f64());
            if let Some(file) = option("--out") {
                std::fs::write(file, &text).expect("the report can be written");
            }
            results.iter().all(|(_, t)| t.violations.is_empty())
        }
        _ => {
            eprintln!(
                "usage: lab lint | lab run [--voyages N] [--out FILE] [--inject short-window]"
            );
            false
        }
    };
    if !ok {
        std::process::exit(1);
    }
}
