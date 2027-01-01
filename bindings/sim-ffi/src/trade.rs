//! Money and jobs of a player (AP-36b, AP-90, E-077) from the text that is kept of them, see
//! [`crate::net::RoomClient::member`]: the same on board and from outside. Translation only.

use net::book::Member;

use sim::time::{et_to_unix, unix_to_et};
use sim::trade::account::{Bank, Reason};
use sim::trade::jobs::{Client, Good, Job, Leg, Load, board, room};
use sim::trade::supply::{Ware, quote};
use sim::trade::{No, Task};
use sim::units::{Et, UnixTime};
use sim::universe::Whereabouts;

use crate::sortie::SortieStation;

/// What a ship can carry.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum TradeGood {
    /// Food.
    Food,
    /// Water.
    Water,
    /// Medicine.
    Medicine,
    /// Letters and parcels.
    Mail,
    /// Scrap metal.
    Metal,
    /// Instruments.
    Instruments,
    /// Spare parts.
    Parts,
    /// Machines.
    Machines,
    /// Hull plates.
    Plates,
    /// Glass.
    Glass,
}

impl From<Good> for TradeGood {
    fn from(g: Good) -> Self {
        match g {
            Good::Food => Self::Food,
            Good::Water => Self::Water,
            Good::Medicine => Self::Medicine,
            Good::Mail => Self::Mail,
            Good::Metal => Self::Metal,
            Good::Instruments => Self::Instruments,
            Good::Parts => Self::Parts,
            Good::Machines => Self::Machines,
            Good::Plates => Self::Plates,
            Good::Glass => Self::Glass,
        }
    }
}

/// What is on board for a job: goods, people or neither.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Record)]
pub struct TradeLoad {
    /// Unset if it is no freight.
    pub good: Option<TradeGood>,
    /// Of the goods.
    pub tonnes: u32,
    /// Passengers.
    pub people: u32,
}

impl From<Load> for TradeLoad {
    fn from(l: Load) -> Self {
        let (good, tonnes, people) = match l {
            Load::Empty => (None, 0, 0),
            Load::Freight(good, t) => (Some(good.into()), t, 0),
            Load::People(n) => (None, 0, n),
        };
        Self {
            good,
            tonnes,
            people,
        }
    }
}

/// Who gives a job.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum TradeClient {
    /// The Charter.
    Charter,
    /// The League of free ports.
    League,
    /// The yards.
    Yards,
}

/// Something to buy for the ship.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum TradeWare {
    /// Fuel.
    Fuel,
    /// Mending the hull.
    Repairs,
    /// Guided missiles.
    Missiles,
    /// Decoys.
    Decoys,
}

impl From<Ware> for TradeWare {
    fn from(w: Ware) -> Self {
        match w {
            Ware::Fuel => Self::Fuel,
            Ware::Repairs => Self::Repairs,
            Ware::Missiles => Self::Missiles,
            Ware::Decoys => Self::Decoys,
        }
    }
}

impl From<TradeWare> for Ware {
    fn from(w: TradeWare) -> Self {
        match w {
            TradeWare::Fuel => Self::Fuel,
            TradeWare::Repairs => Self::Repairs,
            TradeWare::Missiles => Self::Missiles,
            TradeWare::Decoys => Self::Decoys,
        }
    }
}

/// A job.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct JobView {
    /// Its number.
    pub id: u32,
    /// Who pays.
    pub client: TradeClient,
    /// Where it is offered.
    pub from: SortieStation,
    /// Where it ends.
    pub to: SortieStation,
    /// A station to look at from nearby on the way.
    pub inspect: Option<SortieStation>,
    /// What is on board.
    pub load: TradeLoad,
    /// Time for it, s.
    pub time_s: f64,
    /// The pay, credits.
    pub pay: i32,
}

/// Credits for the app; nobody gets so rich that they do not fit.
fn credits(x: i64) -> i32 {
    i32::try_from(x).unwrap_or(if x < 0 { i32::MIN } else { i32::MAX })
}

fn job(j: &Job) -> JobView {
    let (mut to, mut inspect) = (j.from, None);
    for leg in &j.legs {
        match leg {
            Leg::Dock(s) => to = *s,
            Leg::Pass(s) => inspect = Some((*s).into()),
        }
    }
    JobView {
        id: j.id.0,
        client: match j.client {
            Client::Charter => TradeClient::Charter,
            Client::League => TradeClient::League,
            Client::Yards => TradeClient::Yards,
        },
        from: j.from.into(),
        to: to.into(),
        inspect,
        load: j.load.into(),
        time_s: j.time.0,
        pay: credits(j.pay.0),
    }
}

/// Why a job cannot be taken.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum JobHindrance {
    /// Not offered any more.
    Gone,
    /// The ship is not docked there.
    Elsewhere,
    /// The player had it already.
    Taken,
    /// No room on board.
    Full,
    /// Too many at once.
    Busy,
}

/// A job on a board.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct JobOffer {
    /// The job.
    pub job: JobView,
    /// So long it is still offered, s.
    pub left_s: f64,
    /// Why this player cannot take it now; unset if they can.
    pub hindrance: Option<JobHindrance>,
}

/// A job the player has.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct TaskView {
    /// The job.
    pub job: JobView,
    /// Where to go next.
    pub next: SortieStation,
    /// Only past it.
    pub pass: bool,
    /// Time left for the whole pay, s; negative: late.
    pub left_s: f64,
}

/// What money was paid for.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Enum)]
pub enum PaidFor {
    /// What everybody begins with.
    Opening,
    /// A job.
    Job {
        /// Where it came from.
        from: SortieStation,
        /// Where it went.
        to: SortieStation,
        /// What was on board.
        load: TradeLoad,
        /// Half the pay.
        late: bool,
    },
    /// Something bought.
    Bought {
        /// What.
        ware: TradeWare,
        /// Where.
        at: SortieStation,
    },
}

/// A line of the account.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct AccountEntry {
    /// When, Unix time.
    pub at_unix_s: f64,
    /// Credits, negative if they went out.
    pub amount: i32,
    /// What for.
    pub reason: PaidFor,
}

/// Who keeps the money.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum TradeBank {
    /// The bank of the free ports.
    Perigee,
}

/// Money and jobs of a player.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct BusinessView {
    /// Who keeps the money.
    pub bank: TradeBank,
    /// How much there is, credits.
    pub balance: i32,
    /// The last entries, the newest first.
    pub entries: Vec<AccountEntry>,
    /// The jobs, the oldest first.
    pub tasks: Vec<TaskView>,
    /// On board and how much fits, t.
    pub tonnes: u32,
    /// See above.
    pub most_tonnes: u32,
    /// Passengers and how many fit.
    pub people: u32,
    /// See above.
    pub most_people: u32,
}

/// What something costs for the own ship.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct SupplyOffer {
    /// What.
    pub ware: TradeWare,
    /// What there is on board, 0 to 1.
    pub level: f64,
    /// For all that is missing, credits; 0 if nothing is.
    pub price: i32,
}

fn read(member: &str, unix_s: f64) -> Option<(Member, Et)> {
    let now = unix_to_et(UnixTime(unix_s));
    Some((Member::decode(member)?.by(now), now))
}

fn task(t: &Task, now: Et) -> Option<TaskView> {
    let (next, pass) = match t.next()? {
        Leg::Dock(s) => (s, false),
        Leg::Pass(s) => (s, true),
    };
    Some(TaskView {
        job: job(&t.job),
        next: next.into(),
        pass,
        left_s: (t.due - now).0,
    })
}

/// Money and jobs of the player of this text at a date; unset if it is none.
#[uniffi::export]
#[must_use]
#[allow(clippy::needless_pass_by_value)] // the interface wants it so
pub fn business(member: String, unix_s: f64) -> Option<BusinessView> {
    let (m, now) = read(&member, unix_s)?;
    let (b, most) = (&m.business, room(m.ship.class));
    let (tonnes, people) = b.aboard();
    let entries = b.account.entries.iter().rev().map(|e| AccountEntry {
        at_unix_s: et_to_unix(e.at).0,
        amount: credits(e.amount.0),
        reason: match e.reason {
            Reason::Opening => PaidFor::Opening,
            Reason::Job {
                from,
                to,
                load,
                late,
            } => PaidFor::Job {
                from: from.into(),
                to: to.into(),
                load: load.into(),
                late,
            },
            Reason::Bought(ware, at) => PaidFor::Bought {
                ware: ware.into(),
                at: at.into(),
            },
        },
    });
    Some(BusinessView {
        bank: match b.account.bank {
            Bank::Perigee => TradeBank::Perigee,
        },
        balance: credits(b.account.balance.0),
        entries: entries.collect(),
        tasks: b.tasks.iter().filter_map(|t| task(t, now)).collect(),
        tonnes,
        most_tonnes: most.0,
        people,
        most_people: most.1,
    })
}

/// What a station offers the player of this text at a date, the longest still to come first.
#[uniffi::export]
#[must_use]
#[allow(clippy::needless_pass_by_value)] // the interface wants it so
pub fn job_board(member: String, station: SortieStation, unix_s: f64) -> Vec<JobOffer> {
    let Some((m, now)) = read(&member, unix_s) else {
        return Vec::new();
    };
    let offer = |j: &Job| JobOffer {
        job: job(j),
        left_s: (j.id.stands().1 - now).0,
        hindrance: m
            .business
            .may_take(j, &m.ship, now)
            .err()
            .map(|no| match no {
                No::Gone => JobHindrance::Gone,
                No::Elsewhere => JobHindrance::Elsewhere,
                No::Taken => JobHindrance::Taken,
                No::Full => JobHindrance::Full,
                No::Busy => JobHindrance::Busy,
            }),
    };
    let mut all: Vec<JobOffer> = board(station.into(), now).iter().map(offer).collect();
    all.sort_by(|a, b| b.left_s.total_cmp(&a.left_s));
    all
}

/// What the station at which the ship of this text is docked sells for it; empty under way.
#[uniffi::export]
#[must_use]
#[allow(clippy::needless_pass_by_value)] // the interface wants it so
pub fn supplies(member: String, unix_s: f64) -> Vec<SupplyOffer> {
    let Some((m, _)) = read(&member, unix_s) else {
        return Vec::new();
    };
    let Whereabouts::Docked(port) = m.ship.place else {
        return Vec::new();
    };
    let all = Ware::ALL
        .into_iter()
        .map(|w| quote(w, &m.ship, port.station));
    all.map(|q| SupplyOffer {
        ware: q.ware.into(),
        level: q.level,
        price: credits(q.price.0),
    })
    .collect()
}

/// Something from [`crate::net::RoomHost::members`] or [`crate::net::Keepsake::text`] for the one who
/// asks: money and jobs are left out unless the `key` is that of their owner.
#[uniffi::export]
#[must_use]
#[allow(clippy::needless_pass_by_value)] // the interface wants it so
pub fn told_to(key: String, members: Vec<String>) -> Vec<String> {
    let mine = format!("id {}", net::book::identity(&key));
    let own = |text: &str| text.lines().any(|l| l == mine);
    members
        .into_iter()
        .map(|text| {
            if own(&text) {
                text
            } else {
                net::ledger::without(&text)
            }
        })
        .collect()
}
