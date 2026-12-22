//! The fight over long distances (AP-18) on the core's interface. Translates types only.

use std::sync::Arc;

use sim::tactics::{self as core, Course, Follows, Happening, Kind, Orders, Outcome, Power, State};
use sim::{Radians, Vec3};

use crate::combat::Combat;
use crate::pilot::Vector;

/// What the engine does.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum TacticsPower {
    /// Coasting, dark.
    Off,
    /// Cruise.
    Cruise,
    /// Full thrust.
    Full,
}

/// Standing orders.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct TacticsOrders {
    /// Direction from +x towards +y, rad; unset: towards the guard ship.
    pub heading_rad: Option<f64>,
    /// Engine.
    pub power: TacticsPower,
    /// Swing from side to side.
    pub weave: bool,
    /// Radar on.
    pub radar: bool,
}

impl From<TacticsOrders> for Orders {
    fn from(o: TacticsOrders) -> Self {
        Self {
            course: o
                .heading_rad
                .map_or(Course::Goal, |a| Course::Heading(Radians(a))),
            power: match o.power {
                TacticsPower::Off => Power::Off,
                TacticsPower::Cruise => Power::Cruise,
                TacticsPower::Full => Power::Full,
            },
            weave: o.weave,
            radar: o.radar,
        }
    }
}

impl From<Orders> for TacticsOrders {
    fn from(o: Orders) -> Self {
        Self {
            heading_rad: match o.course {
                Course::Goal => None,
                Course::Heading(Radians(a)) => Some(a),
            },
            power: match o.power {
                Power::Off => TacticsPower::Off,
                Power::Cruise => TacticsPower::Cruise,
                Power::Full => TacticsPower::Full,
            },
            weave: o.weave,
            radar: o.radar,
        }
    }
}

/// What a contact is taken for.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum TacticsKind {
    /// Not known yet.
    Unknown,
    /// A freighter.
    Harmless,
    /// A raider.
    Hostile,
    /// A raider that gives up.
    Beaten,
}

/// What somebody knows about a ship.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct TacticsTrack {
    /// Where it is thought to be, m.
    pub position: Vector,
    /// How it is thought to move, m/s.
    pub velocity: Vector,
    /// Radius of the uncertainty, m.
    pub sigma_m: f64,
    /// Seen right now.
    pub seen: bool,
}

impl From<core::Track> for TacticsTrack {
    fn from(t: core::Track) -> Self {
        Self {
            position: t.r.into(),
            velocity: t.v.into(),
            sigma_m: t.sigma,
            seen: t.seen,
        }
    }
}

/// Another ship, as far as the player knows it.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct TacticsContact {
    /// Number, unique in the fight.
    pub id: u32,
    /// What it is taken for.
    pub kind: TacticsKind,
    /// What is known.
    pub track: TacticsTrack,
    /// Its engine burns, as far as seen.
    pub burning: bool,
    /// Its radar is on.
    pub radar: bool,
}

/// What a missile follows.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum TacticsFollows {
    /// Its owner's plot.
    Plot,
    /// The ship itself.
    Ship,
    /// A decoy.
    Decoy,
}

/// A missile.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct TacticsMissile {
    /// Number, unique in the fight.
    pub id: u32,
    /// Fired by the player.
    pub own: bool,
    /// Position, m.
    pub position: Vector,
    /// Velocity, m/s.
    pub velocity: Vector,
    /// Its engine burns.
    pub burning: bool,
    /// What it follows.
    pub follows: TacticsFollows,
    /// Where it expects to meet its target, m.
    pub meets: Vector,
    /// When, s from now.
    pub time_to_go_s: f64,
    /// Share of the reserve for corrections that is left.
    pub reserve: f64,
}

/// A burning decoy.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct TacticsDecoy {
    /// Number, unique in the fight.
    pub id: u32,
    /// Position, m.
    pub position: Vector,
    /// Seconds left.
    pub left_s: f64,
}

/// Something worth telling.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum TacticsHappening {
    /// A new contact.
    NewContact,
    /// A contact turns out to be a raider.
    Raider,
    /// A contact turns out to be harmless.
    Harmless,
    /// The raiders see the ship.
    Seen,
    /// The raiders have lost it.
    Hidden,
    /// Found by a raider's radar.
    Pinged,
    /// Raiders have fired.
    Launch,
    /// A missile has found the ship with its own seeker.
    Locked,
    /// A missile flew past.
    Missed,
    /// The raiders follow a decoy.
    Fooled,
    /// Missiles come through.
    Through,
    /// An own missile hit.
    Hit,
    /// An own missile missed.
    OwnMissed,
    /// The crew needs a break.
    Exhausted,
    /// The tanks are empty.
    Dry,
}

impl From<Happening> for TacticsHappening {
    fn from(h: Happening) -> Self {
        match h {
            Happening::NewContact => Self::NewContact,
            Happening::Raider => Self::Raider,
            Happening::Harmless => Self::Harmless,
            Happening::Seen => Self::Seen,
            Happening::Hidden => Self::Hidden,
            Happening::Pinged => Self::Pinged,
            Happening::Launch => Self::Launch,
            Happening::Locked => Self::Locked,
            Happening::Missed => Self::Missed,
            Happening::Fooled => Self::Fooled,
            Happening::Through => Self::Through,
            Happening::Hit => Self::Hit,
            Happening::OwnMissed => Self::OwnMissed,
            Happening::Exhausted => Self::Exhausted,
            Happening::Dry => Self::Dry,
        }
    }
}

/// How it stands.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum TacticsOutcome {
    /// Under way.
    Running,
    /// Missiles are close by: fly by hand or leave it to the computer.
    Close,
    /// Under the guard ship's cover.
    Reached,
    /// The ship is lost.
    Lost,
    /// The guard ship has left.
    TooLate,
}

/// Everything there is to show.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct TacticsView {
    /// Time since the start, s.
    pub time_s: f64,
    /// The guard ship leaves in this many seconds.
    pub left_s: f64,
    /// How it stands.
    pub outcome: TacticsOutcome,
    /// Missiles close by, with [`TacticsOutcome::Close`].
    pub close: u32,
    /// The guard ship, m.
    pub goal: Vector,
    /// The ship, m.
    pub position: Vector,
    /// Its velocity, m/s.
    pub velocity: Vector,
    /// Its engine, m/s².
    pub thrust: Vector,
    /// Hull, 1 to 0.
    pub hull: f64,
    /// Share of the reaction mass left.
    pub fuel: f64,
    /// What the crew has had to bear, 0 to 1.
    pub strain: f64,
    /// No full thrust until the crew has rested.
    pub exhausted: bool,
    /// Decoys left.
    pub decoys_left: u32,
    /// Missiles left.
    pub missiles_left: u32,
    /// Orders that hold.
    pub orders: TacticsOrders,
    /// What the raiders think where the ship is.
    pub plot: Option<TacticsTrack>,
    /// They are looking at a decoy.
    pub fooled: bool,
    /// Known contacts.
    pub contacts: Vec<TacticsContact>,
    /// Missiles.
    pub missiles: Vec<TacticsMissile>,
    /// Decoys.
    pub decoys: Vec<TacticsDecoy>,
    /// What happened during the last [`Tactics::advance`].
    pub happenings: Vec<TacticsHappening>,
}

/// Fixed numbers.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct TacticsScene {
    /// Length of a step, s.
    pub step_s: f64,
    /// Radius of the guard ship's cover, m.
    pub cover_m: f64,
    /// Reach of the radar, m.
    pub radar_m: f64,
    /// A dark ship is seen from here, m.
    pub dark_m: f64,
    /// A missile's seeker finds a dark ship from here, m.
    pub seeker_dark_m: f64,
}

/// Fixed numbers.
#[uniffi::export]
#[must_use]
pub fn tactics_scene() -> TacticsScene {
    TacticsScene {
        step_s: core::STEP.0,
        cover_m: core::COVER.0,
        radar_m: core::RADAR_RANGE.0,
        dark_m: core::DARK_RANGE.0,
        seeker_dark_m: core::SEEKER_DARK.0,
    }
}

/// What the ship's computer advises.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct TacticsAdvice {
    /// Orders.
    pub orders: TacticsOrders,
    /// Drop a decoy now.
    pub decoy: bool,
    /// Fire at this contact.
    pub fire_at: Option<u32>,
}

/// A fight at one moment.
#[derive(uniffi::Object)]
pub struct Tactics {
    state: State,
}

impl Tactics {
    fn with(&self, change: impl FnOnce(&mut State)) -> Arc<Self> {
        let mut state = self.state.clone();
        change(&mut state);
        Arc::new(Self { state })
    }
}

#[uniffi::export]
impl Tactics {
    /// A new fight; the seed places everybody.
    #[uniffi::constructor]
    #[must_use]
    pub fn start(seed: u32) -> Arc<Self> {
        Arc::new(Self {
            state: State::new(seed),
        })
    }

    /// The same moment with new orders.
    #[must_use]
    pub fn order(&self, orders: TacticsOrders) -> Arc<Self> {
        self.with(|s| s.orders = orders.into())
    }

    /// A decoy is dropped, if one is left.
    #[must_use]
    pub fn drop_decoy(&self) -> Arc<Self> {
        self.with(|s| {
            s.drop_decoy();
        })
    }

    /// A missile is fired at this contact, if that is allowed.
    #[must_use]
    pub fn fire(&self, contact: u32) -> Arc<Self> {
        self.with(|s| {
            s.fire(contact);
        })
    }

    /// The fight `steps` steps later; stops early when the outcome changes.
    #[must_use]
    pub fn advance(&self, steps: u32) -> Arc<Self> {
        self.with(|s| s.advance(steps))
    }

    /// Where these orders lead: a point every `every_s` seconds, starting now.
    #[must_use]
    pub fn forecast(&self, orders: TacticsOrders, every_s: u32, points: u32) -> Vec<Vector> {
        self.state
            .forecast(&orders.into(), every_s, points)
            .into_iter()
            .map(Vector::from)
            .collect()
    }

    /// What the ship's computer would do now.
    #[must_use]
    pub fn advice(&self) -> TacticsAdvice {
        let (orders, decoy, fire_at) = core::advise(&self.state);
        TacticsAdvice {
            orders: orders.into(),
            decoy,
            fire_at,
        }
    }

    /// The fight close by, to fly by hand; unset unless missiles have come through.
    #[must_use]
    pub fn close_fight(&self) -> Option<Arc<Combat>> {
        self.state.close_fight().map(Combat::of)
    }

    /// Goes on after the fight close by with what is left of the hull.
    #[must_use]
    pub fn resolve(&self, hull: f64) -> Arc<Self> {
        self.with(|s| s.resolve(hull))
    }

    /// The ship's computer flies the fight close by.
    #[must_use]
    pub fn resolve_by_computer(&self) -> Arc<Self> {
        self.with(State::resolve_by_computer)
    }

    /// Everything there is to show.
    #[must_use]
    pub fn view(&self) -> TacticsView {
        let s = &self.state;
        TacticsView {
            time_s: s.time.0,
            left_s: (core::DEADLINE.0 - s.time.0).max(0.0),
            outcome: match s.outcome {
                Outcome::Running => TacticsOutcome::Running,
                Outcome::Close(_) => TacticsOutcome::Close,
                Outcome::Reached => TacticsOutcome::Reached,
                Outcome::Lost => TacticsOutcome::Lost,
                Outcome::TooLate => TacticsOutcome::TooLate,
            },
            close: match s.outcome {
                Outcome::Close(n) => n,
                _ => 0,
            },
            goal: s.goal.into(),
            position: s.ship.r.into(),
            velocity: s.ship.v.into(),
            thrust: s.ship.thrust.into(),
            hull: s.ship.hull,
            fuel: s.ship.fuel.0 / core::FUEL.0,
            strain: s.ship.strain,
            exhausted: s.ship.exhausted,
            decoys_left: s.ship.decoys,
            missiles_left: s.ship.missiles,
            orders: s.orders.into(),
            plot: s.plot.map(Into::into),
            fooled: s.fooled(),
            contacts: s
                .contacts
                .iter()
                .filter_map(|c| {
                    let track = c.known?;
                    Some(TacticsContact {
                        id: c.id,
                        kind: match c.kind {
                            Kind::Unknown => TacticsKind::Unknown,
                            Kind::Harmless => TacticsKind::Harmless,
                            Kind::Hostile => TacticsKind::Hostile,
                            Kind::Beaten => TacticsKind::Beaten,
                        },
                        track: track.into(),
                        burning: track.seen && c.thrust != Vec3::ZERO,
                        radar: c.radar,
                    })
                })
                .collect(),
            missiles: s
                .missiles
                .iter()
                .map(|m| TacticsMissile {
                    id: m.id,
                    own: m.at.is_some(),
                    position: m.r.into(),
                    velocity: m.v.into(),
                    burning: m.thrust != Vec3::ZERO,
                    follows: match m.follows {
                        Follows::Plot => TacticsFollows::Plot,
                        Follows::Ship => TacticsFollows::Ship,
                        Follows::Decoy(_) => TacticsFollows::Decoy,
                    },
                    meets: m.meets.into(),
                    time_to_go_s: m.time_to_go,
                    reserve: (m.reserve / core::MISSILE_RESERVE).clamp(0.0, 1.0),
                })
                .collect(),
            decoys: s
                .decoys
                .iter()
                .map(|d| TacticsDecoy {
                    id: d.id,
                    position: d.r.into(),
                    left_s: d.left,
                })
                .collect(),
            happenings: s.happenings.iter().map(|h| h.0.into()).collect(),
        }
    }
}
