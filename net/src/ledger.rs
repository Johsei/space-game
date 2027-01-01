//! A player's account and jobs as lines of text (`docs/FORMATE.md`): the same for the server's
//! memory, for the way to the player, and for their phone.

use sim::station::Station;
use sim::trade::account::{Account, Bank, Credits, ENTRIES, Entry, Reason};
use sim::trade::jobs::{Client, Good, Job, JobId, Leg, Load};
use sim::trade::supply::Ware;
use sim::trade::{Business, JOBS, Task};
use sim::{Et, Seconds};

use crate::book::{STATIONS, name, named};

/// What these lines begin with. Nobody else gets to see them.
const KEYS: [&str; 5] = ["bank ", "balance ", "entry ", "task ", "taken "];

const BANKS: [(&str, Bank); 1] = [("Perigee", Bank::Perigee)];
const WARES: [(&str, Ware); 4] = [
    ("Fuel", Ware::Fuel),
    ("Repairs", Ware::Repairs),
    ("Missiles", Ware::Missiles),
    ("Decoys", Ware::Decoys),
];
const CLIENTS: [(&str, Client); 3] = [
    ("Charter", Client::Charter),
    ("League", Client::League),
    ("Yards", Client::Yards),
];
const GOODS: [(&str, Good); 10] = [
    ("Food", Good::Food),
    ("Water", Good::Water),
    ("Medicine", Good::Medicine),
    ("Mail", Good::Mail),
    ("Metal", Good::Metal),
    ("Instruments", Good::Instruments),
    ("Parts", Good::Parts),
    ("Machines", Good::Machines),
    ("Plates", Good::Plates),
    ("Glass", Good::Glass),
];

fn load(x: Load) -> String {
    match x {
        Load::Empty => "empty".into(),
        Load::Freight(good, t) => format!("freight {} {t}", name(&GOODS, &good)),
        Load::People(n) => format!("people {n}"),
    }
}

/// The words of a line, one after the other.
struct Words<'a>(std::str::SplitWhitespace<'a>);

impl Words<'_> {
    fn number<T: std::str::FromStr>(&mut self) -> Option<T> {
        self.0.next()?.parse().ok()
    }

    fn time(&mut self) -> Option<f64> {
        self.number().filter(|x: &f64| x.is_finite())
    }

    fn one<T: Copy>(&mut self, list: &[(&str, T)]) -> Option<T> {
        named(list, self.0.next()?)
    }

    fn station(&mut self) -> Option<Station> {
        self.one(&STATIONS)
    }

    fn load(&mut self) -> Option<Load> {
        Some(match self.0.next()? {
            "empty" => Load::Empty,
            "freight" => Load::Freight(self.one(&GOODS)?, self.number().filter(|&t| t < 1_000)?),
            "people" => Load::People(self.number().filter(|&n| n < 1_000)?),
            _ => return None,
        })
    }

    fn entry(mut self) -> Option<Entry> {
        Some(Entry {
            at: Et(self.time()?),
            amount: Credits(self.number()?),
            reason: match self.0.next()? {
                "opening" => Reason::Opening,
                "bought" => Reason::Bought(self.one(&WARES)?, self.station()?),
                when @ ("job" | "late") => Reason::Job {
                    late: when == "late",
                    from: self.station()?,
                    to: self.station()?,
                    load: self.load()?,
                },
                _ => return None,
            },
        })
    }

    fn task(mut self) -> Option<Task> {
        let (id, done, due) = (JobId(self.number()?), self.number()?, Et(self.time()?));
        let (time, pay) = (Seconds(self.time()?), Credits(self.number()?));
        let (client, from, load) = (self.one(&CLIENTS)?, self.station()?, self.load()?);
        let mut legs = Vec::new();
        while let Some(what) = self.0.next() {
            let at = self.station()?;
            legs.push(match what {
                "dock" => Leg::Dock(at),
                "pass" => Leg::Pass(at),
                _ => return None,
            });
        }
        let job = Job {
            id,
            client,
            from,
            load,
            legs,
            time,
            pay,
        };
        (done < job.legs.len()).then_some(Task { job, done, due })
    }
}

/// As lines.
#[must_use]
pub fn write(b: &Business) -> String {
    let mut lines = vec![
        format!("bank {}", name(&BANKS, &b.account.bank)),
        format!("balance {}", b.account.balance.0),
    ];
    for e in &b.account.entries {
        let why = match e.reason {
            Reason::Opening => "opening".into(),
            Reason::Bought(ware, at) => {
                format!("bought {} {}", name(&WARES, &ware), name(&STATIONS, &at))
            }
            Reason::Job {
                from,
                to,
                load: l,
                late,
            } => format!(
                "{} {} {} {}",
                if late { "late" } else { "job" },
                name(&STATIONS, &from),
                name(&STATIONS, &to),
                load(l)
            ),
        };
        lines.push(format!("entry {} {} {why}", e.at.0, e.amount.0));
    }
    for Task { job: j, done, due } in &b.tasks {
        let mut line = format!(
            "task {} {done} {} {} {} {} {} {}",
            j.id.0,
            due.0,
            j.time.0,
            j.pay.0,
            name(&CLIENTS, &j.client),
            name(&STATIONS, &j.from),
            load(j.load)
        );
        for leg in &j.legs {
            let (what, at) = match leg {
                Leg::Dock(s) => ("dock", s),
                Leg::Pass(s) => ("pass", s),
            };
            line += &format!(" {what} {}", name(&STATIONS, at));
        }
        lines.push(line);
    }
    if !b.taken.is_empty() {
        let all: Vec<String> = b.taken.iter().map(|t| t.0.to_string()).collect();
        lines.push(format!("taken {}", all.join(" ")));
    }
    lines.join("\n")
}

/// Reads them among others; whoever has none yet is somebody new since `at`. What makes no sense
/// is left out.
#[must_use]
pub fn read(text: &str, at: Et) -> Business {
    let of = |key: &'static str| text.lines().filter_map(move |l| l.strip_prefix(key));
    let words = |l| Words(str::split_whitespace(l));
    let mut b = Business::new(at);
    if let Some(balance) = of("balance ").find_map(|l| words(l).number::<i64>()) {
        b.account = Account {
            bank: of("bank ")
                .find_map(|l| words(l).one(&BANKS))
                .unwrap_or(Bank::Perigee),
            // More than anybody can have is nonsense.
            balance: Credits(balance.clamp(0, 1_000_000_000)),
            entries: of("entry ")
                .filter_map(|l| words(l).entry())
                .take(ENTRIES)
                .collect(),
        };
    }
    b.tasks = of("task ")
        .filter_map(|l| words(l).task())
        .take(JOBS)
        .collect();
    b.taken = of("taken ")
        .flat_map(str::split_whitespace)
        .filter_map(|x| x.parse().ok().map(JobId))
        .collect();
    b
}

/// The same text without these lines: for everybody else.
#[must_use]
pub fn without(text: &str) -> String {
    let others = text
        .lines()
        .filter(|l| !KEYS.iter().any(|k| l.starts_with(k)));
    others.collect::<Vec<_>>().join("\n")
}
