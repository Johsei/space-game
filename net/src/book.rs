//! What is kept of a universe: who belongs to it and the ship of each, as a few lines of text
//! that anybody can read (`docs/FORMATE.md`).

use sha2::{Digest, Sha256};
use sim::body::Body;
use sim::class::Class;
use sim::helm::TANK;
use sim::passage::Passage;
use sim::pilot::{Attitude, Port, Station};
use sim::trade::{Business, Deal};
use sim::universe::{Record, Whereabouts};
use sim::wear::{COLD, MOST, Mark, Scar, WIDEST};
use sim::{Et, Kilograms, MetersPerSecondSquared, Vec3};

use crate::ledger;
use crate::message::{Refusal, clean};

/// Most players of a universe.
pub const MEMBERS: usize = 100;

/// A player of a universe and the ship: they have only this one.
#[derive(Clone, Debug, PartialEq)]
pub struct Member {
    /// See [`identity`].
    pub id: String,
    /// To show to the others.
    pub name: String,
    /// When the player was last there.
    pub seen: Et,
    /// The ship.
    pub ship: Record,
    /// What one sees of hits on it.
    pub scars: Vec<Scar>,
    /// Money and jobs; only for the player's own eyes.
    pub business: Business,
}

/// Everybody who belongs to a universe, and what has changed since it was last kept.
#[derive(Clone, Debug, Default)]
pub struct Book(Vec<Page>);

#[derive(Clone, Debug)]
struct Page {
    member: Member,
    fresh: bool,
    /// Counts the changes of the business, from 1.
    turn: u32,
}

impl Page {
    /// The business has changed: that counts at once.
    fn news(&mut self) {
        self.turn += 1;
        self.fresh = true;
    }
}

impl Book {
    /// As it was kept, in any order.
    #[must_use]
    pub fn new(members: Vec<Member>) -> Self {
        let page = |member| Page {
            member,
            fresh: false,
            turn: 1,
        };
        Self(members.into_iter().map(page).collect())
    }

    /// Everybody.
    pub fn members(&self) -> impl Iterator<Item = &Member> {
        self.0.iter().map(|p| &p.member)
    }

    fn page(&mut self, id: &str) -> Option<&mut Page> {
        self.0.iter_mut().find(|p| p.member.id == id)
    }

    /// Whether this player may come in; `found`: a new universe if there is none yet.
    ///
    /// # Errors
    /// [`Refusal::Unknown`]: there is none. [`Refusal::Full`]: nobody new gets in.
    pub fn admits(&self, id: &str, found: bool) -> Result<(), Refusal> {
        if self.0.is_empty() && !found {
            return Err(Refusal::Unknown);
        }
        if self.0.len() >= MEMBERS && self.members().all(|m| m.id != id) {
            return Err(Refusal::Full);
        }
        Ok(())
    }

    /// Somebody comes in; answers how the ship is by `now`. New members get one of this class.
    pub fn enter(&mut self, id: &str, name: &str, class: Class, now: Et) -> (Record, Vec<Scar>) {
        if let Some(p) = self.page(id) {
            p.fresh |= p.member.name != name;
            name.clone_into(&mut p.member.name);
            return (p.member.ship.by(now), p.member.scars.clone());
        }
        let member = Member::new(id, name, class, now);
        let ship = member.ship;
        self.0.push(Page {
            member,
            fresh: true,
            turn: 1,
        });
        (ship, Vec::new())
    }

    /// Money and jobs of a player, and a number that changes with them.
    #[must_use]
    pub fn business(&self, id: &str) -> Option<(&Business, u32)> {
        let p = self.0.iter().find(|p| p.member.id == id)?;
        Some((&p.member.business, p.turn))
    }

    /// Does what a player asks for, with the ship as it is now. Answers whether anything came of it.
    pub fn deal(&mut self, id: &str, deal: Deal, ship: &mut Record, now: Et) -> bool {
        let Some(p) = self.page(id) else {
            return false;
        };
        let done = p.member.business.deal(deal, ship, now);
        if done {
            p.news();
        }
        done
    }

    /// The ship has flown past a station.
    pub fn passed(&mut self, id: &str, at: Station, now: Et) {
        if let Some(p) = self.page(id)
            && p.member.business.passed(at, now)
        {
            p.news();
        }
    }

    /// The ship is lost, with everything on board.
    pub fn lost(&mut self, id: &str) {
        if let Some(p) = self.page(id)
            && p.member.business.lost()
        {
            p.news();
        }
    }

    /// Writes down how a ship is, and pays for what it has brought. A new place, class or loss counts at once, everything else
    /// only if `all` is wanted: under way there is something new in every step. `scars`: if they are known.
    pub fn note(&mut self, id: &str, ship: Record, scars: Option<&[Scar]>, all: bool) {
        let Some(p) = self.page(id) else {
            return;
        };
        let old = p.member.ship;
        if p.member.business.catch_up(&old, &ship, ship.at) {
            p.news();
        }
        let port = |s: &Record| match s.place {
            Whereabouts::Docked(port) => (Some(port), None),
            Whereabouts::Free { .. } => (None, None),
            // From the first moment on it goes on without its player.
            Whereabouts::Passage(p) => (None, Some(p)),
        };
        let turned = (old.class, old.lost, port(&old)) != (ship.class, ship.lost, port(&ship));
        if turned || all && old != (Record { at: old.at, ..ship }) {
            p.member.ship = ship;
            if let Some(scars) = scars {
                // A new ship in place of a lost one has none.
                let torn = ship.hull < 1.0;
                p.member.scars = if torn { scars.to_vec() } else { Vec::new() };
            }
            p.fresh = true;
        }
    }

    /// The player is there; that alone is not worth keeping before they `leave`.
    pub fn see(&mut self, id: &str, now: Et, leave: bool) {
        if let Some(p) = self.page(id) {
            p.member.seen = now;
            p.fresh |= leave;
        }
    }

    /// Those for whom `there` does not hold, the last to leave first, and how their ships are by
    /// `now`.
    #[must_use]
    pub fn away(&self, there: impl Fn(&str) -> bool, now: Et) -> Vec<Member> {
        let away = self.members().filter(|m| !there(&m.id));
        let mut away: Vec<Member> = away
            .map(|m| Member {
                ship: m.ship.by(now),
                ..m.clone()
            })
            .collect();
        away.sort_by(|a, b| b.seen.0.total_cmp(&a.seen.0).then_with(|| a.id.cmp(&b.id)));
        away
    }

    /// Whom to keep: everybody who has changed since the last call.
    pub fn saves(&mut self) -> Vec<Member> {
        let fresh = self.0.iter_mut().filter(|p| p.fresh);
        fresh
            .map(|p| {
                p.fresh = false;
                p.member.clone()
            })
            .collect()
    }
}

/// What a player is called where things are kept: does not lead back to the secret.
#[must_use]
pub fn identity(key: &str) -> String {
    let hash = Sha256::digest(format!("ship {key}").as_bytes());
    hash.iter().take(16).map(|b| format!("{b:02x}")).collect()
}

const MARKS: [(&str, Mark); 5] = [
    ("Pock", Mark::Pock),
    ("Hole", Mark::Hole),
    ("Crater", Mark::Crater),
    ("Dent", Mark::Dent),
    ("Burn", Mark::Burn),
];
const BODIES: [(&str, Body); 2] = [("Earth", Body::Earth), ("Moon", Body::Moon)];
const CLASSES: [(&str, Class); 3] = [
    ("Kestrel", Class::Kestrel),
    ("Heron", Class::Heron),
    ("Albatross", Class::Albatross),
];
pub(crate) const STATIONS: [(&str, Station); 4] = [
    ("Tidewater", Station::Tidewater),
    ("Carillon", Station::Carillon),
    ("Highwatch", Station::Highwatch),
    ("Longshore", Station::Longshore),
];

pub(crate) fn name<T: PartialEq>(list: &[(&'static str, T)], x: &T) -> &'static str {
    list.iter().find(|y| y.1 == *x).map_or("", |y| y.0)
}

pub(crate) fn named<T: Copy>(list: &[(&str, T)], name: &str) -> Option<T> {
    list.iter().find(|y| y.0 == name).map(|y| y.1)
}

/// Real numbers separated by blanks, exactly `N` of them.
fn numbers<const N: usize>(text: &str) -> Option<[f64; N]> {
    let all: Option<Vec<f64>> = text.split(' ').map(|x| x.parse().ok()).collect();
    let all: [f64; N] = all?.try_into().ok()?;
    all.iter().all(|x| x.is_finite()).then_some(all)
}

impl Member {
    /// Somebody new, with a new ship.
    #[must_use]
    pub fn new(id: &str, name: &str, class: Class, now: Et) -> Self {
        Self {
            id: id.to_owned(),
            name: clean(name),
            seen: now,
            ship: Record::new(class, now),
            scars: Vec::new(),
            business: Business::new(now),
        }
    }

    /// As everything has become by `now` if nobody was on board meanwhile.
    #[must_use]
    pub fn by(mut self, now: Et) -> Self {
        let ship = self.ship.by(now);
        self.business.catch_up(&self.ship, &ship, now);
        self.ship = ship;
        self
    }

    /// One line for each fact: its name, a blank, the value. Numbers are written so that they
    /// come back to the last bit.
    #[must_use]
    pub fn encode(&self) -> String {
        let s = &self.ship;
        let three = |v: Vec3| format!("{} {} {}", v.x, v.y, v.z);
        let mut lines = vec![
            format!("id {}", self.id),
            format!("name {}", self.name),
            format!("seen {}", self.seen.0),
            format!("class {}", name(&CLASSES, &s.class)),
            format!("fuel {}", s.fuel.0),
            format!("hull {}", s.hull),
            format!("missiles {}", s.tubes),
            format!("magazine {}", s.stock),
            format!("decoys {}", s.decoys),
            format!("lost {}", s.lost),
            format!("at {}", s.at.0),
        ];
        lines.extend(self.scars.iter().map(|s| {
            let (at, way) = (s.at, s.way);
            let mark = name(&MARKS, &s.mark);
            format!(
                "scar {mark} {:.2} {:.2} {:.2} {:.3} {:.3} {:.3} {:.2}",
                at.x, at.y, at.z, way.x, way.y, way.z, s.size
            )
        }));
        match s.place {
            Whereabouts::Docked(p) => {
                lines.push(format!(
                    "docked {} {}",
                    name(&STATIONS, &p.station),
                    p.berth
                ));
            }
            Whereabouts::Free {
                body,
                r,
                v,
                attitude: a,
                goal,
            } => lines.extend([
                format!("near {}", name(&BODIES, &body)),
                format!("place {}", three(r)),
                format!("speed {}", three(v)),
                format!("attitude {} {}", a.w, three(a.v)),
                format!("goal {}", name(&STATIONS, &goal)),
            ]),
            Whereabouts::Passage(p) => {
                lines.extend([
                    format!("passage {}", name(&STATIONS, &p.goal)),
                    format!("place {}", three(p.from)),
                    format!("attitude {} {}", p.attitude.w, three(p.attitude.v)),
                    format!("depart {}", p.depart.0),
                    format!("ignite {}", p.ignition.0),
                    format!("arrive {}", p.arrive.0),
                    format!("push {}", p.acceleration.0),
                    format!("tank {}", p.fuel.0),
                ]);
                if let Some(port) = p.port {
                    lines.push(format!(
                        "from {} {}",
                        name(&STATIONS, &port.station),
                        port.berth
                    ));
                }
            }
        }
        lines.push(ledger::write(&self.business));
        lines.join("\n")
    }

    /// Reads what [`Member::encode`] has written. Lines nobody knows are skipped, and what is
    /// missing or makes no sense is as on a new ship: a later version may know more or less.
    /// `None`: this is no member at all.
    #[must_use]
    pub fn decode(text: &str) -> Option<Self> {
        let get = |key: &str| {
            let mut all = text.lines().filter_map(|l| l.split_once(' '));
            all.find(|l| l.0 == key).map(|l| l.1)
        };
        let one = |key: &str| get(key).and_then(numbers::<1>).map(|[x]| x);
        let three = |key: &str| {
            let v = get(key).and_then(numbers::<3>);
            v.map(|[x, y, z]| Vec3::new(x, y, z))
        };
        let count = |key: &str| get(key).and_then(|x| x.parse::<u32>().ok());
        let id = get("id").filter(|id| !id.is_empty())?.to_owned();
        let at = Et(one("at")?);
        let new = Record::new(named(&CLASSES, get("class")?)?, at);
        let station = |key: &str| get(key).and_then(|x| named(&STATIONS, x));
        let port = |key: &str| {
            let (station, berth) = get(key)?.split_once(' ')?;
            let (station, berth) = (named(&STATIONS, station)?, berth.parse().ok()?);
            (berth < station.berths()).then_some(Port { station, berth })
        };
        let attitude = || {
            let [w, x, y, z] = get("attitude").and_then(numbers::<4>)?;
            let v = Vec3::new(x, y, z);
            let n = (w * w + v.dot(v)).sqrt();
            // One that is right already stays as it is, to the last bit.
            let n = if (n - 1.0).abs() < 1e-9 { 1.0 } else { n };
            (n > 0.5).then(|| Attitude { w: w / n, v: v / n })
        };
        let passage = || {
            let p = Passage {
                goal: station("passage")?,
                port: port("from"),
                from: three("place")?,
                attitude: attitude()?,
                depart: Et(one("depart")?),
                ignition: Et(one("ignite")?),
                arrive: Et(one("arrive")?),
                acceleration: MetersPerSecondSquared(one("push")?),
                fuel: Kilograms(one("tank")?.clamp(0.0, TANK.0)),
            };
            Some(Whereabouts::Passage(p))
        };
        let free = || {
            Some(Whereabouts::Free {
                body: get("near")
                    .and_then(|x| named(&BODIES, x))
                    .unwrap_or(Body::Earth),
                r: three("place")?,
                v: three("speed")?,
                attitude: attitude()?,
                goal: station("goal").unwrap_or(Station::Carillon),
            })
        };
        let scar = |line: &str| {
            let (mark, rest) = line.strip_prefix("scar ")?.split_once(' ')?;
            let [x, y, z, a, b, c, size] = numbers(rest)?;
            Some(Scar {
                mark: named(&MARKS, mark)?,
                at: Vec3::new(x, y, z),
                way: Vec3::new(a, b, c),
                size: size.clamp(0.0, WIDEST),
                since: COLD,
            })
        };
        Some(Self {
            id,
            scars: text.lines().filter_map(scar).take(MOST).collect(),
            name: clean(get("name").unwrap_or_default()),
            seen: one("seen").map_or(at, Et),
            business: ledger::read(text, at),
            ship: Record {
                fuel: Kilograms(one("fuel").unwrap_or(TANK.0).clamp(0.0, TANK.0)),
                hull: one("hull").unwrap_or(1.0).clamp(0.01, 1.0),
                tubes: count("missiles").unwrap_or(new.tubes).min(new.tubes),
                stock: count("magazine").unwrap_or(new.stock).min(new.stock),
                decoys: count("decoys").unwrap_or(new.decoys).min(new.decoys),
                lost: count("lost").unwrap_or(0),
                place: port("docked")
                    .map(Whereabouts::Docked)
                    .or_else(passage)
                    .or_else(free)
                    .unwrap_or(new.place),
                ..new
            },
        })
    }
}
