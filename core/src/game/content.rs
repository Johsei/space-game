//! Event content (AP-09): the files under `content/events/`, compiled into the core, their
//! parser and the linter for the design rules (AP-09b).
//!
//! The files are written in a subset of TOML: comments, `key = "text"`, `key = """text"""`,
//! numbers, `[low, high]`, and the tables `[[option]]` and `[[option.outcome]]`. German texts
//! are content, not formatting (E-025): the core carries them without looking inside.

use core::fmt;

use crate::game::crew::Role;
use crate::region::Place;
use crate::units::{Kilograms, Seconds};

/// The event files, compiled in. Order and content are part of the rules: a change shifts
/// running games, see [`crate::game::RULES_VERSION`].
const FILES: [(&str, &str); 10] = [
    file!("kuehlmittel"),
    file!("container"),
    file!("kontakt_ohne_transponder"),
    file!("sonnensturm"),
    file!("havarist"),
    file!("datenhaendler"),
    file!("mikrometeorit"),
    file!("geburt"),
    file!("kranker_passagier"),
    file!("blinder_passagier"),
];

macro_rules! file {
    ($name:literal) => {
        (
            $name,
            include_str!(concat!("../../../content/events/", $name, ".toml")),
        )
    };
}
use file;

/// Group of an event: standing orders react per category.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum Category {
    /// The own ship and its surroundings.
    Systems,
    /// Something to find.
    Find,
    /// Messages and offers.
    Radio,
    /// Crew and passengers.
    People,
    /// Other ships close by.
    Contact,
}

impl Category {
    /// All categories.
    pub const ALL: [Self; 5] = [
        Self::Systems,
        Self::Find,
        Self::Radio,
        Self::People,
        Self::Contact,
    ];

    /// Key in the files.
    #[must_use]
    pub const fn key(self) -> &'static str {
        match self {
            Self::Systems => "systems",
            Self::Find => "find",
            Self::Radio => "radio",
            Self::People => "people",
            Self::Contact => "contact",
        }
    }

    /// Index in [`Category::ALL`].
    #[must_use]
    pub const fn index(self) -> usize {
        self as usize
    }
}

/// Where a message comes from.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Sender {
    /// The own ship: no delay.
    Ship,
    /// The place of departure.
    Origin,
    /// The destination.
    Destination,
    /// A fixed place.
    Place(Place),
}

/// What must be aboard.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Needs {
    /// Nothing.
    Any,
    /// Passengers.
    Passengers,
    /// Freight.
    Cargo,
}

/// Effects on credits, reaction mass and crew.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Effect {
    /// Lowest and highest change of credits (negative: costs).
    pub credits: (f64, f64),
    /// Reaction mass burnt.
    pub reaction_mass: Kilograms,
    /// Strain per role (pilot, engineer, medic), g-hours, negative: recovery.
    pub strain: [f64; 3],
}

impl Effect {
    /// Strain for a role.
    #[must_use]
    pub const fn strain_of(&self, role: Role) -> f64 {
        self.strain[role as usize]
    }
}

/// A possible consequence of an option.
#[derive(Clone, Debug, PartialEq)]
pub struct OutcomeDef {
    /// Relative probability.
    pub weight: u32,
    /// What happened, for the log book.
    pub text: String,
    /// Its effect.
    pub effect: Effect,
}

/// An option of an event.
#[derive(Clone, Debug, PartialEq)]
pub struct OptionDef {
    /// Button text.
    pub label: String,
    /// Costs and effects at once.
    pub now: Effect,
    /// When the outcome is known, after the decision (at the latest on arrival).
    pub delay: Seconds,
    /// Possible outcomes, at least one.
    pub outcomes: Vec<OutcomeDef>,
}

impl OptionDef {
    /// Everything the option can do in total: `now` plus the range over all outcomes. The
    /// strain is the worst case per role.
    #[must_use]
    pub fn total(&self) -> Effect {
        let mut credits = (f64::INFINITY, f64::NEG_INFINITY);
        let mut strain = [f64::NEG_INFINITY; 3];
        for o in &self.outcomes {
            credits.0 = credits.0.min(o.effect.credits.0);
            credits.1 = credits.1.max(o.effect.credits.1);
            for (s, x) in strain.iter_mut().zip(o.effect.strain) {
                *s = s.max(x);
            }
        }
        Effect {
            credits: (
                self.now.credits.0 + credits.0,
                self.now.credits.1 + credits.1,
            ),
            reaction_mass: self.now.reaction_mass,
            strain: [0, 1, 2].map(|i| self.now.strain[i] + strain[i]),
        }
    }

    /// Mean over all outcomes: credits and summed strain.
    fn mean(&self) -> (f64, f64) {
        let sum: f64 = self.outcomes.iter().map(|o| f64::from(o.weight)).sum();
        let mean = |f: &dyn Fn(&Effect) -> f64| {
            f(&self.now)
                + self
                    .outcomes
                    .iter()
                    .map(|o| f64::from(o.weight) * f(&o.effect))
                    .sum::<f64>()
                    / sum
        };
        (
            mean(&|e| f64::midpoint(e.credits.0, e.credits.1)),
            mean(&|e| e.strain.iter().sum()),
        )
    }
}

/// An event as written in its file.
#[derive(Clone, Debug, PartialEq)]
pub struct EventDef {
    /// File name without extension.
    pub key: String,
    /// Title.
    pub title: String,
    /// Situation, paragraphs separated by a blank line.
    pub text: String,
    /// Group.
    pub category: Category,
    /// Where the message comes from.
    pub from: Sender,
    /// What must be aboard.
    pub needs: Needs,
    /// Decision window.
    pub window: Seconds,
    /// Index of the safe default.
    pub default: usize,
    /// Index of the option for the standing order "go for it".
    pub bold: usize,
    /// Options.
    pub options: Vec<OptionDef>,
}

/// All events of a game.
#[derive(Clone, Debug, PartialEq)]
pub struct Catalogue {
    /// The events, index = [`crate::game::events::GameEvent::def`].
    pub events: Vec<EventDef>,
}

impl Catalogue {
    /// The events compiled into the core.
    #[must_use]
    pub fn built_in() -> Self {
        Self {
            events: FILES
                .iter()
                .map(|(key, text)| {
                    parse_event(key, text).expect("built-in event files are checked by a test")
                })
                .collect(),
        }
    }
}

/// Why an event file cannot be read.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ParseError {
    /// Line number from 1, 0 for the whole file.
    pub line: usize,
    /// What is wrong.
    pub message: String,
}

impl fmt::Display for ParseError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "line {}: {}", self.line, self.message)
    }
}

impl std::error::Error for ParseError {}

#[derive(Clone, Debug, PartialEq)]
enum Value {
    Text(String),
    Number(f64),
    Range(f64, f64),
}

/// One table of the file with its keys.
#[derive(Default)]
struct Table {
    line: usize,
    keys: Vec<(String, Value, usize)>,
}

fn err<T>(line: usize, message: impl Into<String>) -> Result<T, ParseError> {
    Err(ParseError {
        line,
        message: message.into(),
    })
}

impl Table {
    fn take(&mut self, key: &str) -> Option<(Value, usize)> {
        let i = self.keys.iter().position(|(k, ..)| k == key)?;
        let (_, v, line) = self.keys.remove(i);
        Some((v, line))
    }

    fn text(&mut self, key: &str) -> Result<String, ParseError> {
        match self.take(key) {
            Some((Value::Text(s), _)) => Ok(s),
            Some((_, line)) => err(line, format!("`{key}` must be a text")),
            None => err(self.line, format!("`{key}` is missing")),
        }
    }

    fn number(&mut self, key: &str) -> Result<Option<f64>, ParseError> {
        match self.take(key) {
            Some((Value::Number(x), _)) => Ok(Some(x)),
            Some((_, line)) => err(line, format!("`{key}` must be a number")),
            None => Ok(None),
        }
    }

    fn index(&mut self, key: &str, len: usize) -> Result<usize, ParseError> {
        let line = self.line;
        match self.number(key)? {
            Some(x) => (0..len)
                .find(|&i| i as f64 == x)
                .map_or_else(|| err(line, format!("`{key}` is not an option number")), Ok),
            None => err(line, format!("`{key}` is missing")),
        }
    }

    fn effect(&mut self) -> Result<Effect, ParseError> {
        let credits = match self.take("credits") {
            None => (0.0, 0.0),
            Some((Value::Number(x), _)) => (x, x),
            Some((Value::Range(a, b), line)) => {
                if a > b {
                    return err(line, "`credits` range is upside down");
                }
                (a, b)
            }
            Some((_, line)) => return err(line, "`credits` must be a number or [low, high]"),
        };
        let mass = self.number("reaction_mass_t")?.unwrap_or(0.0);
        if mass < 0.0 {
            return err(self.line, "`reaction_mass_t` must not be negative");
        }
        let all = self.number("strain_all")?.unwrap_or(0.0);
        let mut strain = [all; 3];
        for (s, key) in strain
            .iter_mut()
            .zip(["strain_pilot", "strain_engineer", "strain_medic"])
        {
            *s += self.number(key)?.unwrap_or(0.0);
        }
        Ok(Effect {
            credits,
            reaction_mass: Kilograms::from_tonnes(mass),
            strain,
        })
    }

    fn finish(self) -> Result<(), ParseError> {
        match self.keys.first() {
            Some((key, _, line)) => err(*line, format!("unknown key `{key}`")),
            None => Ok(()),
        }
    }
}

/// Lines joined to paragraphs: a single line break is a space, a blank line stays.
fn paragraphs(raw: &str) -> String {
    let mut out: Vec<String> = vec![String::new()];
    for line in raw.lines().map(str::trim) {
        let last = out.last_mut().expect("never empty");
        if line.is_empty() {
            if !last.is_empty() {
                out.push(String::new());
            }
        } else {
            if !last.is_empty() {
                last.push(' ');
            }
            last.push_str(line);
        }
    }
    out.retain(|p| !p.is_empty());
    out.join("\n\n")
}

fn value(s: &str, line: usize) -> Result<Value, ParseError> {
    let number = |s: &str| {
        s.trim()
            .parse::<f64>()
            .ok()
            .filter(|x| x.is_finite())
            .map_or_else(|| err(line, format!("cannot read `{}`", s.trim())), Ok)
    };
    if let Some(t) = s.strip_prefix('"').and_then(|t| t.strip_suffix('"')) {
        if t.contains(['"', '\\']) {
            return err(line, "quotes and backslashes are not supported in texts");
        }
        Ok(Value::Text(t.to_owned()))
    } else if let Some(t) = s.strip_prefix('[').and_then(|t| t.strip_suffix(']')) {
        match t.split_once(',') {
            Some((a, b)) => Ok(Value::Range(number(a)?, number(b)?)),
            None => err(line, "a range needs two numbers"),
        }
    } else {
        Ok(Value::Number(number(s)?))
    }
}

/// An option table with its outcome tables.
type OptionTables = (Table, Vec<Table>);

/// Split a file into the event table and its options with their outcomes.
fn tables(text: &str) -> Result<(Table, Vec<OptionTables>), ParseError> {
    let mut event = Table::default();
    let mut options: Vec<OptionTables> = Vec::new();
    let mut lines = text.lines().enumerate();
    while let Some((i, raw)) = lines.next() {
        let n = i + 1;
        let line = raw.trim();
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let new = || Table {
            line: n,
            keys: Vec::new(),
        };
        if line.starts_with('[') {
            match (line, options.last_mut()) {
                ("[[option]]", _) => options.push((new(), Vec::new())),
                ("[[option.outcome]]", Some(o)) => o.1.push(new()),
                _ => return err(n, format!("unexpected table `{line}`")),
            }
            continue;
        }
        let Some((key, v)) = line.split_once('=') else {
            return err(n, "expected `key = value`");
        };
        let (key, v) = (key.trim(), v.trim());
        let v = if v == "\"\"\"" {
            let mut raw = String::new();
            loop {
                match lines.next() {
                    Some((_, l)) if l.trim() == "\"\"\"" => break,
                    Some((_, l)) => {
                        raw.push_str(l);
                        raw.push('\n');
                    }
                    None => return err(n, "text is not closed"),
                }
            }
            Value::Text(paragraphs(&raw))
        } else {
            value(v, n)?
        };
        let table = match options.last_mut() {
            None => &mut event,
            Some((o, outcomes)) => outcomes.last_mut().unwrap_or(o),
        };
        if table.keys.iter().any(|(k, ..)| k == key) {
            return err(n, format!("`{key}` stands twice"));
        }
        table.keys.push((key.to_owned(), v, n));
    }
    Ok((event, options))
}

/// Read one event file.
///
/// # Errors
/// [`ParseError`] with the line for anything missing, unknown or unreadable.
pub fn parse_event(key: &str, text: &str) -> Result<EventDef, ParseError> {
    let (mut e, option_tables) = tables(text)?;
    let mut options = Vec::new();
    for (mut o, outcome_tables) in option_tables {
        let mut outcomes = Vec::new();
        for mut t in outcome_tables {
            let line = t.line;
            let weight = t.number("weight")?.unwrap_or(1.0);
            let weight = (1..=100_u32)
                .find(|&w| f64::from(w) == weight)
                .map_or_else(|| err(line, "`weight` must be a whole number 1-100"), Ok)?;
            outcomes.push(OutcomeDef {
                weight,
                text: t.text("text")?,
                effect: t.effect()?,
            });
            t.finish()?;
        }
        if outcomes.is_empty() {
            return err(o.line, "an option needs at least one outcome");
        }
        options.push(OptionDef {
            label: o.text("label")?,
            now: o.effect()?,
            delay: Seconds::from_hours(o.number("delay_h")?.unwrap_or(0.0)),
            outcomes,
        });
        o.finish()?;
    }
    let category = e.text("category")?;
    let Some(category) = Category::ALL.into_iter().find(|c| c.key() == category) else {
        return err(0, format!("unknown category `{category}`"));
    };
    let from = match e.text("from")?.as_str() {
        "ship" => Sender::Ship,
        "origin" => Sender::Origin,
        "destination" => Sender::Destination,
        other => match Place::from_key(other) {
            Some(p) => Sender::Place(p),
            None => return err(0, format!("unknown sender `{other}`")),
        },
    };
    let needs = match e.text("needs")?.as_str() {
        "any" => Needs::Any,
        "passengers" => Needs::Passengers,
        "cargo" => Needs::Cargo,
        other => return err(0, format!("unknown `needs`: `{other}`")),
    };
    let window = e
        .number("window_h")?
        .map_or_else(|| err(0, "`window_h` is missing"), Ok)?;
    let def = EventDef {
        key: key.to_owned(),
        title: e.text("title")?,
        text: e.text("text")?,
        category,
        from,
        needs,
        window: Seconds::from_hours(window),
        default: e.index("default", options.len())?,
        bold: e.index("bold", options.len())?,
        options,
    };
    e.finish()?;
    Ok(def)
}

/// Shortest decision window (design rule 2).
pub const MIN_WINDOW: Seconds = Seconds(3_600.0);
/// Longest decision window.
pub const MAX_WINDOW: Seconds = Seconds(12.0 * 3_600.0);
/// Highest cost the safe default may have, credits.
pub const MAX_DEFAULT_COST: f64 = 1_500.0;
/// Highest strain the safe default may put on one person, g-hours.
pub const MAX_DEFAULT_STRAIN: f64 = 1.0;
/// Words that push instead of asking (design rules 3 and 4).
const PRESSURE: [&str; 7] = [
    "sofort",
    "jetzt tippen",
    "schnell entscheiden",
    "letzte chance",
    "verpass",
    "verlierst",
    "nur noch heute",
];

/// Check an event against the design rules (Konzept §3). Empty: everything is fine.
/// Messages in German, they are read by the person who writes the events.
#[must_use]
pub fn lint(e: &EventDef) -> Vec<String> {
    let mut found = Vec::new();
    if e.options.len() < 2 {
        found.push("Nur eine Option: Ein Ereignis braucht mindestens zwei echte Optionen.".into());
    }
    if e.window < MIN_WINDOW {
        found.push(format!(
            "Bedenkzeit {:.1} h: Entscheidungsfenster dauern Stunden, mindestens eine.",
            e.window.as_hours()
        ));
    }
    if e.window > MAX_WINDOW {
        found.push("Bedenkzeit über 12 h: So lange dauert kaum eine Reise im Revier.".into());
    }
    let default = &e.options[e.default];
    let total = default.total();
    if total.reaction_mass.0 > 0.0 {
        found.push(
            "Der Standard kostet Reaktionsmasse: Er muss immer möglich sein, auch mit leeren \
             Tanks."
                .into(),
        );
    }
    if total.credits.0 < -MAX_DEFAULT_COST {
        found.push(format!(
            "Der Standard kann {:.0} Cr kosten: Wer nicht antwortet, wird bestraft (höchstens \
             {MAX_DEFAULT_COST:.0} Cr).",
            -total.credits.0
        ));
    }
    if total.strain.iter().any(|&s| s > MAX_DEFAULT_STRAIN) {
        found.push("Der Standard belastet jemanden zu stark: höchstens 1 g-Stunde.".into());
    }
    for (i, a) in e.options.iter().enumerate() {
        for (j, b) in e.options.iter().enumerate() {
            // b dominates a: nowhere worse, so nobody would ever choose a.
            let (ta, tb) = (a.total(), b.total());
            let ((ma, sa), (mb, sb)) = (a.mean(), b.mean());
            let no_worse = tb.credits.0 >= ta.credits.0
                && mb >= ma
                && tb.credits.1 >= ta.credits.1
                && tb.reaction_mass.0 <= ta.reaction_mass.0
                && sb <= sa;
            if i != j && no_worse && (a.now != b.now || i > j) {
                found.push(format!(
                    "„{}“ ist nie besser als „{}“: Das ist keine echte Wahl.",
                    a.label, b.label
                ));
            }
        }
        if a.label.chars().count() > 40 {
            found.push(format!(
                "„{}“ ist zu lang für einen Knopf (40 Zeichen).",
                a.label
            ));
        }
        if a.outcomes.iter().any(|o| o.text.trim().is_empty()) {
            found.push(format!("„{}“ hat eine Folge ohne Text.", a.label));
        }
    }
    if e.title.chars().count() > 45 {
        found.push("Die Überschrift ist zu lang (45 Zeichen).".into());
    }
    let words = format!("{} {}", e.title, e.text).to_lowercase();
    for w in PRESSURE {
        if words.contains(w) {
            found.push(format!("Der Text drängt („{w}“): kein Zwang, keine Panik."));
        }
    }
    found
}
