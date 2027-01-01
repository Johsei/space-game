//! One flight for everything near the Earth (E-035): from the station into any orbit, down into
//! the air, back to a port, and into a fight. Any number of ships fly in the same [`State`]; the
//! flight alone is the one with a single ship (E-042).
//!
//! **Frame.** Origin in the centre of the Earth, axes fixed against the stars. At the start x
//! points along the flight of Highwatch, y away from the Earth, z = x × y. The station runs on
//! its circle in the plane z = 0; the [`crate::pilot`] station frame turns with it.
//!
//! **What moves the ship.** Gravity of a round Earth, thrust ([`crate::helm`]), air below 200 km.
//! Close to a port the player can hand the thrusters to the docking computer: then the ship is
//! flown by [`crate::pilot`] in the station frame until it is docked or handed back.
//!
//! **Simplifications**, all on purpose: no Moon, no flattening of the Earth, the air does not
//! turn with the ground, drag does not depend on the attitude and the crew does not feel it,
//! turning rates are not converted between the two frames (0.065 degrees per second), missiles and
//! rounds fly through stations. The civil traffic ([`crate::civil`]) keeps to its timetable and
//! gives way to nobody; running into it harms only by the ship's own speed.
//!
//! In the universe ([`State::universe`]) the flight takes place at a date, and what happens to a
//! ship stays: [`State::record`] and [`State::resume`] carry it over, see [`crate::universe`].

use std::sync::Arc;

use crate::boarding::Boat;
use crate::body::{self, Body, Frame};
use crate::bots;
use crate::civil::{self, Vessel};
use crate::class::Class;
use crate::combat::{self, Controls, LAUNCH_RANGE};
use crate::condition::{self, Crew, Gear};
use crate::constants::{G0, PI};
use crate::folk::{Crowd, Folk};
use crate::helm::{self, Around, Beam, Near, Rules, Steering};
use crate::passage::{Course, Departure, Hindrance, Leg};
use crate::person::{Person, Place, Shot, Walk};
use crate::pilot::{self, Attitude, Port, STEP, Station};
use crate::rng::Rng;
use crate::scenery::{Scenery, Thing, VESSELS};
use crate::sight::{self, Danger, Passing};
use crate::trade::jobs::PASS;
use crate::units::{
    Et, Kilograms, Meters, MetersPerSecond, MetersPerSecondSquared, Radians, Seconds,
};
use crate::universe::{self, Record, Whereabouts};
use crate::vec3::Vec3;
use crate::wear;

/// Where the harbours are respected ([`State::harbours`]) a ship that casts off or starts there is not
/// attacked until it fires or has once been farther away than this (E-080). Nobody fights closer than this to a
/// station.
pub const HARBOUR: Meters = Meters(2_500.0);
/// Where ships meet to fight: ahead of Highwatch on its orbit, ten kilometres past Carillon and
/// clear of all harbours and civil traffic.
pub const MEETING: Meters = Meters(15_000.0);
/// How far from there each of them starts.
const APART: f64 = 2_500.0;
/// Above this there is no air worth calculating.
pub const AIR_TOP: Meters = Meters(200e3);
/// With nobody at the helm the computer takes over so long before the ship would reach air or ground …
const FALL_AHEAD: Seconds = Seconds(900.0);
/// … and from this speed on before a station.
const FALL_SPEED: MetersPerSecond = MetersPerSecond(3.0);
/// Below this height time runs at its own pace: here the ship starts to heat up.
pub const WARP_FLOOR: Meters = Meters(130e3);
/// An orbit whose lowest point is below this ends in the air: at 100 km the speed of an orbit
/// brings three quarters of the heat the hull bears, three kilometres lower all of it.
pub const BURN_HEIGHT: Meters = Meters(98e3);
/// The date of a flight that has none.
const DATE: Et = Et(8.5e8);
/// Closer to a station than this there is no time-lapse.
pub const WARP_ROOM: Meters = Meters(3_000.0);
/// The docking computer takes over within this distance of the port …
pub const BERTH_RANGE: Meters = Meters(1_500.0);
/// … and below this speed.
pub const BERTH_SPEED: MetersPerSecond = MetersPerSecond(40.0);
/// The ship's own pilot finds a port from this far.
pub const AUTODOCK_RANGE: Meters = Meters(12_000.0);
/// Heat flow the hull can shed for as long as it lasts, W/m²: about 1,070 K at the bow
/// (Stefan–Boltzmann with emissivity 0.8).
pub const HEAT_LIMIT: f64 = 60e3;
/// Up to this speed the ship keeps itself from touching a station; above, it only warns.
pub const GUARD_SPEED: MetersPerSecond = MetersPerSecond(30.0);

/// Drag coefficient times cross-section, m².
const DRAG_AREA: f64 = 250.0;
/// Radius of the bluntest part that meets the air first, m.
const NOSE_RADIUS: f64 = 2.0;
/// Sutton–Graves constant for the Earth's air, kg^½/m.
const SUTTON_GRAVES: f64 = 1.7415e-4;
/// Share of the hull lost per second for every [`HEAT_LIMIT`] too much.
const BURN_RATE: f64 = 0.06;
/// Step of the time-lapse.
const COAST_STEP: Seconds = Seconds(1.0);
/// The station counts as reference within this distance.
const STATION_REFERENCE: f64 = 20_000.0;
/// Other ships and boats closer than this are in the way of the ship's sensors, m.
const NEIGHBOURS: f64 = 500.0;
/// Stations and vessels this near to whoever shoots may be in the way, m.
const SHOOTING: f64 = 3_000.0;
/// Another vessel takes the place of a lost one only if nobody is nearer than this, m.
const WATCHED: f64 = 4_000.0;
/// Where the player's own three ships lie at Carillon, in the order of [`Class::ALL`]: on the
/// side that looks towards the other stations.
const HOME: [u8; 3] = [4, 3, 5];
/// The ports of Carillon in the order in which players of a room get them: the side towards
/// the [`MEETING`] place first.
const GUESTS: [u8; 8] = [0, 1, 7, 2, 6, 3, 5, 4];
/// The ship's own pilot gives way to others that would come this close, m, within the next …
const WIDE_BERTH: f64 = 70.0;
/// … seconds.
const FORESIGHT: f64 = 14.0;
/// So long a station takes to answer who asks for a port, s.
const ANSWER: f64 = 2.5;
/// Only this close to a station one can ask it for a port; the permission ends there, too.
pub const HAILING_RANGE: Meters = Meters(20_000.0);
/// The clamps of a port reach for a ship this far before it, m.
const CLAMP_REACH: f64 = 2.5;
/// The farthest it may be off the axis for them …
pub const CLAMP_OFFSET: Meters = Meters(1.2);
/// … the most it may be turned, 15 degrees …
pub const CLAMP_ANGLE: Radians = Radians(std::f64::consts::PI / 12.0);
/// … and the fastest it may move.
pub const CLAMP_SPEED: MetersPerSecond = MetersPerSecond(1.2);
/// They take so long to draw it in, s.
pub const CLAMP_TIME: Seconds = Seconds(3.0);

/// The guide beam of a port: how far it reaches, m, how much wider it gets with every metre, and
/// how far the nose may point aside, rad.
const BEAM: (f64, f64, f64) = (60.0, 0.12, 0.4);

/// How far the ship backs out after undocking, m.
const BACK_OUT: f64 = 55.0;
/// How far it goes sideways after leaving one of Tidewater's docks, m.
const SIDLE: f64 = 160.0;

/// Air density by height: km, kg/m³ (US Standard Atmosphere 1976). In between, the logarithm
/// runs straight.
const AIR: [(f64, f64); 9] = [
    (0.0, 1.225),
    (20.0, 8.891e-2),
    (40.0, 3.996e-3),
    (60.0, 3.097e-4),
    (80.0, 1.846e-5),
    (100.0, 5.604e-7),
    (120.0, 2.222e-8),
    (150.0, 2.076e-9),
    (200.0, 2.541e-10),
];

/// Where the flight begins.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Start {
    /// Docked at this port.
    Docked(Port),
    /// In front of Highwatch's port, standing still.
    Approach,
    /// At the [`MEETING`] place, the crew in suits, ready for [`crate::waves`].
    Raid,
    /// Round the [`MEETING`] place, nose towards it. The number spreads several ships around.
    Meeting(u32),
    /// At the edge of Carillon's harbour, nose towards the meeting place. The number spreads
    /// several ships around.
    Harbour(u32),
}

/// Why the ship was lost.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cause {
    /// Burnt up in the air.
    BurntUp,
    /// Hit the ground.
    Ground,
    /// Ran into a station.
    Crash,
    /// Shot down.
    Shot,
    /// Whole, but nobody on board can act any more.
    Crew,
    /// Boarders have taken it.
    Taken,
}

/// Where the ship is in its flight.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    /// Fixed to a station.
    Docked(Port),
    /// Under way.
    Free,
    /// Lost.
    Lost(Cause),
}

/// What speed is measured against.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Reference {
    /// The station within 20 km, else the orbit.
    #[default]
    Auto,
    /// A circle at the ship's own height in the plane of the station's orbit.
    Orbit,
    /// The station and everything that turns round the Earth with it like a wheel.
    Station,
}

/// Where the computer holds the nose while the player leaves the stick alone.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Pointing {
    /// Nowhere.
    #[default]
    Free,
    /// Along the orbit: thrust raises the far side.
    Ahead,
    /// Against the orbit: thrust lowers the far side.
    Back,
    /// Away from the Earth.
    Out,
    /// Towards the Earth.
    In,
    /// Against the motion relative to the reference: thrust brakes.
    Against,
    /// At the port to dock at.
    Goal,
    /// At something the player has marked.
    Mark(Mark),
}

/// Something in sight that can be marked.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Mark {
    /// The middle of a station.
    Station(Station),
    /// A vessel of the civil traffic, by its [`civil::Vessel::number`].
    Vessel(u8),
    /// The ship or drone with this number.
    Ship(u32),
}

/// Whether the ship may dock at the station of its [`Flight::goal`].
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub enum Clearance {
    /// Nobody has asked.
    #[default]
    None,
    /// Asked; the answer comes after this time.
    Asked(Seconds),
    /// The clamps will take the ship.
    Granted,
    /// Every port is taken.
    Full,
}

/// Collision avoidance.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Warning {
    /// Nothing in the way.
    None,
    /// The ship holds itself off a wall.
    Avoiding,
    /// Coming close to a station in good time to stop.
    Approach,
    /// On the way into something: now is the time to brake.
    Brake,
    /// Much too fast to stop before it.
    Collision,
}

/// An attack the player can call.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Attack {
    /// Three missiles.
    Missiles,
    /// Two drones.
    Drones,
}

impl Attack {
    fn waves(self) -> &'static [(f64, u32, u32)] {
        match self {
            Self::Missiles => &[(1.0, 3, 0)],
            Self::Drones => &[(1.0, 0, 2)],
        }
    }
}

/// What the player has switched on; may change with every step.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Orders {
    /// Hand the thrusters to the docking computer, see [`State::can_berth`].
    pub berth: bool,
    /// The ship's own pilot flies: fights when it must, else docks at the goal.
    pub autopilot: bool,
    /// The point defence may fire.
    pub defence: bool,
    /// What speed is measured against.
    pub reference: Reference,
    /// Where the nose is held.
    pub pointing: Pointing,
}

/// What the ship's computer goes on with when its player gets up from the helm in peace.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub enum Watch {
    /// It looks after the ship by itself: comes to rest, docks, see [`State::unattended`].
    #[default]
    Alone,
    /// Engines off, the ship keeps its course: nobody on board weighs anything.
    Coast,
    /// The lever stays where it was, 0 to 1: the thrust makes a floor.
    Burn(f64),
    /// It comes to rest, as it was told before.
    Stop,
}

/// The flight of one ship: where it is and what its computer does. The ship itself and its
/// weapons are the [`combat::Craft`] at the same place in the list.
#[derive(Clone, Debug, PartialEq)]
pub struct Flight {
    /// Where the ship is in its flight.
    pub phase: Phase,
    /// The port to dock at.
    pub goal: Port,
    /// Whether the station lets it in.
    pub clearance: Clearance,
    /// The clamps of the goal have the ship and need this long to draw it in.
    pub grip: Option<Seconds>,
    /// The docking computer has the thrusters.
    pub berthing: bool,
    /// The sticks ask for speeds, see [`helm::fine`].
    pub fine: bool,
    /// Heat flow as a share of [`HEAT_LIMIT`].
    pub heat: f64,
    /// Collision avoidance.
    pub warning: Warning,
    /// Hardest contact with a station.
    pub bump: MetersPerSecond,
    /// A place that moves along with the reference: things that stand still against it stay
    /// where they are as seen from here. For pictures.
    pub origin: Vec3,
    /// Backing out of the port it has just left.
    pub leaving: Option<Port>,
    /// The one who flies it: at the helm or on foot.
    pub person: Person,
    /// What goes on while they are on foot.
    pub watch: Watch,
    /// Nobody's: a computer opponent flies it, and there is only its crew on board.
    pub bot: bool,
    /// Seconds until the next pod or suit is ready.
    pub hangar: f64,
    /// Seconds they have held the bridge of another ship, see [`crate::boarding::TAKING`].
    pub holding: f64,
    /// Seconds that boarders have held the bridge of this ship.
    pub losing: f64,
    /// On its way to the other body, by itself; only in the universe. See [`crate::passage`].
    pub passage: Option<Arc<Course>>,
}

impl Flight {
    /// Of the ship with this number.
    fn new(id: u32, phase: Phase) -> Self {
        Self {
            phase,
            goal: Port::LONGSHORE,
            clearance: Clearance::None,
            grip: None,
            berthing: false,
            fine: false,
            heat: 0.0,
            warning: Warning::None,
            bump: MetersPerSecond::ZERO,
            origin: Vec3::ZERO,
            leaving: None,
            person: Person::at_helm(id),
            watch: Watch::Alone,
            bot: false,
            hangar: 0.0,
            holding: 0.0,
            losing: 0.0,
            passage: None,
        }
    }
}

/// What a player gives for one step.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Input {
    /// Sticks and lever.
    pub controls: Controls,
    /// How the ship is flown.
    pub rules: Rules,
    /// What is switched on.
    pub orders: Orders,
    /// On foot.
    pub walk: Walk,
}

/// How a ship has moved in a step, and what is left to do once all have.
enum Moved {
    /// By thrust and gravity; `true`: something is near enough to touch.
    Free(bool),
    /// By the docking computer, which knows where it is.
    Berthed(Box<pilot::State>),
    /// Not on its own.
    Held,
}

/// A ship that nobody flies, at a port.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct Parked {
    /// The kind of ship.
    pub class: Class,
    /// Where it lies.
    pub port: Port,
    /// The player can change over to it, see [`State::board`].
    pub own: bool,
}

/// Everything near the Earth at one moment: any number of ships, one time.
#[derive(Clone, Debug, PartialEq)]
pub struct State {
    /// Time since the start; runs faster than the fight's in the time-lapse.
    pub time: Seconds,
    /// The ships, and everything that is shot around.
    pub fight: combat::State,
    /// How each ship flies, in the order of [`combat::State::crafts`].
    pub flights: Vec<Flight>,
    /// Whoever has just cast off is not attacked, see [`HARBOUR`].
    pub harbours: bool,
    /// Ships that nobody flies.
    pub parked: Vec<Parked>,
    /// What the timetable of the civil traffic says at the start, see [`civil::vessels`];
    /// `None`: there is none.
    pub traffic: Option<Seconds>,
    /// The civil traffic now, in the station frame; follows from the two times.
    pub vessels: Vec<Vessel>,
    /// In a [`combat::State::mirror`]: the number of the one ship whose input is known. All
    /// others go on turning and pushing as they did.
    pub own: u32,
    /// The date at the start: where Tidewater and the Sun stand at the Moon. In the universe it is
    /// [`State::universe`].
    pub date: Et,
    /// In the universe (E-049): the date at the start. There a ship keeps its state: no port
    /// fills it up or mends it unless told to ([`State::refit`]). Weapons stay locked, and ships
    /// that touch push each other without harm.
    pub universe: Option<Et>,
    /// Ships of other teams are out to fight, see [`State::pressed`].
    pub war: bool,
    /// Everybody who is no player, where a player could meet them (E-064).
    pub folk: Vec<Folk>,
    /// Where they are.
    pub crowds: Vec<Crowd>,
    /// What holds on to hulls to get somebody inside, and the holes that are left.
    pub boats: Vec<Boat>,
    /// Shots with handguns in the last step.
    pub shots: Vec<Shot>,
    /// How good the crews of other ships are on foot.
    pub guards: bots::Skill,
    pub(crate) next_folk: u32,
    /// For everything on foot; the fight in space has dice of its own.
    pub(crate) dice: Rng,
}

/// Density of the air at a height, kg/m³.
#[must_use]
pub fn air_density(height: Meters) -> f64 {
    let km = height.0.max(0.0) / 1000.0;
    AIR.windows(2).find(|w| km < w[1].0).map_or(0.0, |w| {
        let t = (km - w[0].0) / (w[1].0 - w[0].0);
        w[0].1 * libm::exp(t * libm::log(w[1].1 / w[0].1))
    })
}

/// Gravity of the body a place belongs to, see [`crate::body`].
#[must_use]
pub fn gravity(r: Vec3) -> Vec3 {
    let body = Body::at(r);
    body.gravity(r - body.centre())
}

fn unit(v: Vec3, else_: Vec3) -> Vec3 {
    let n = v.norm();
    if n > 1e-9 { v / n } else { else_ }
}

impl State {
    /// A flight without anybody; the seed decides from where attacks come.
    #[must_use]
    pub fn empty(seed: u32) -> Self {
        Self {
            time: Seconds(0.0),
            fight: combat::State::empty(seed),
            flights: Vec::new(),
            harbours: false,
            parked: Vec::new(),
            traffic: None,
            vessels: Vec::new(),
            own: 0,
            date: DATE,
            universe: None,
            war: false,
            folk: Vec::new(),
            crowds: Vec::new(),
            boats: Vec::new(),
            shots: Vec::new(),
            guards: bots::Skill::Medium,
            next_folk: 0,
            dice: Rng::new(u64::from(seed), &[0xF007]),
        }
    }

    /// A flight of one Kestrel, nobody else around.
    #[must_use]
    pub fn new(seed: u32, start: Start) -> Self {
        let mut s = Self::empty(seed);
        s.enter(1, Class::Kestrel, start);
        s
    }

    /// A player's flight alone: the other two of their ships lie in their berths, and there is
    /// traffic. Without a `start` it begins docked in the ship's own berth.
    #[must_use]
    pub fn alone(seed: u32, class: Class, start: Option<Start>) -> Self {
        let mut s = Self::empty(seed);
        s.open(civil::opening(seed));
        for (c, berth) in Class::ALL.into_iter().zip(HOME) {
            let port = Port::carillon(berth);
            if c == class {
                s.enter(1, class, start.unwrap_or(Start::Docked(port)));
            } else {
                s.parked.push(Parked {
                    class: c,
                    port,
                    own: true,
                });
            }
        }
        s
    }

    /// Adds a ship of a team; answers its number.
    pub fn enter(&mut self, team: u32, class: Class, start: Start) -> u32 {
        let id = self.fight.enter(team);
        if let Some(c) = self.fight.crafts.last_mut() {
            c.ship.class = class;
        }
        self.flights.push(Flight::new(id, Phase::Free));
        self.begin(self.flights.len() - 1, start);
        id
    }

    /// Puts ship `i` at a start, as good as new.
    pub fn begin(&mut self, i: usize, start: Start) {
        let id = self.fight.crafts[i].id;
        self.clear_out(id);
        self.flights[i] = Flight {
            bot: self.flights[i].bot,
            ..Flight::new(id, Phase::Free)
        };
        let craft = &mut self.fight.crafts[i];
        craft.renew();
        if start == Start::Raid {
            // Nobody goes looking for a fight in overalls.
            craft.ship.crew = Crew::ready(Gear::Suit);
        }
        let class = craft.ship.class;
        let mut p = pilot::State::docked(class, Port::HIGHWATCH);
        p.status = pilot::Status::Free;
        match start {
            Start::Docked(port) => {
                p = pilot::State::docked(class, port);
                self.flights[i].phase = Phase::Docked(port);
            }
            Start::Approach => {
                let port = Port::HIGHWATCH;
                p.r = port.place() + port.axis() * 450.0 + Vec3::new(0.0, 40.0, 25.0);
            }
            Start::Raid => {
                p.r = Vec3::new(MEETING.0, 0.0, 0.0);
                p.attitude = Attitude::facing(Vec3::new(1.0, 0.0, 0.0));
            }
            Start::Harbour(n) => {
                let a = f64::from(n) * 2.399_963_229_728_653;
                let side = Vec3::new(0.0, libm::cos(a), libm::sin(a));
                p.r = Station::Carillon.centre()
                    + Vec3::new(HARBOUR.0 - 300.0, 0.0, 0.0)
                    + side * 250.0;
                p.attitude = Attitude::facing(Vec3::new(1.0, 0.0, 0.0));
            }
            Start::Meeting(n) => {
                // The golden angle spreads any number evenly.
                let a = f64::from(n) * 2.399_963_229_728_653;
                let way = Vec3::new(libm::cos(a), libm::sin(a), 0.0);
                p.r = way * APART + Vec3::new(MEETING.0, 0.0, 0.0);
                p.attitude = Attitude::facing(-way);
            }
        }
        self.put(i, &p);
        if matches!(start, Start::Harbour(_) | Start::Meeting(_)) {
            // At rest there, not with the speed of the station's middle.
            let c = &mut self.fight.crafts[i];
            c.ship.v = c.around.reference;
            c.was.1 = c.ship.v;
        }
        self.aim_for(
            i,
            match start {
                Start::Docked(port) => port.station.next(),
                Start::Approach => Station::Highwatch,
                Start::Raid | Start::Harbour(_) | Start::Meeting(_) => Station::Carillon,
            },
        );
        if matches!(start, Start::Approach) {
            self.flights[i].clearance = Clearance::Granted;
        }
    }

    /// Chooses the station to dock at next: its port that is free and quickest to reach. Nothing
    /// happens if it is not round the same body.
    pub fn aim_for(&mut self, i: usize, station: Station) {
        if station.body() != self.body(i) {
            return;
        }
        let r = self.local(i).r;
        let wanted = |p: Port| {
            let mut others = self.flights.iter().enumerate();
            others.any(|(k, f)| k != i && f.phase == Phase::Free && f.goal == p)
        };
        // One that somebody else is heading for only if there is no other.
        let cost = |p: Port| {
            let way = match station {
                // All lie side by side there; first come those that are the shortest way on foot.
                Station::Tidewater => (p.place() - r).norm() + 50.0 * f64::from(p.berth % 6 / 2),
                _ => (p.place() + p.axis() * 400.0 - r).norm(),
            };
            let taken = if self.occupied(i, p) {
                1e9
            } else if station.berths() > 1 && wanted(p) {
                1e6
            } else {
                0.0
            };
            way + taken
        };
        let best = station.ports().min_by(|&a, &b| cost(a).total_cmp(&cost(b)));
        let f = &mut self.flights[i];
        // Permission holds for all ports of a station.
        if f.goal.station != station {
            f.clearance = Clearance::None;
        }
        f.goal = best.unwrap_or(Port::first(station));
    }

    /// Whether ship `i` can ask this station for a port.
    #[must_use]
    pub fn can_ask(&self, i: usize, station: Station) -> bool {
        let f = &self.flights[i];
        f.phase == Phase::Free
            && f.grip.is_none()
            && f.passage.is_none()
            && (self.fight.crafts[i].ship.r - self.station(station).0).norm() < HAILING_RANGE.0
    }

    /// Asks a station for a port and heads for it. The answer takes a moment.
    pub fn ask(&mut self, i: usize, station: Station) {
        if self.can_ask(i, station) {
            self.aim_for(i, station);
            self.flights[i].clearance = Clearance::Asked(Seconds(ANSWER));
        }
    }

    /// The station answers; permission ends for whoever flies away.
    fn answer(&mut self, i: usize) {
        let goal = self.flights[i].goal;
        self.flights[i].clearance = match self.flights[i].clearance {
            Clearance::None => return,
            _ if !self.can_ask(i, goal.station) && self.flights[i].grip.is_none() => {
                Clearance::None
            }
            Clearance::Asked(left) if left.0 > STEP.0 => Clearance::Asked(Seconds(left.0 - STEP.0)),
            Clearance::Asked(_) if self.free_port(i, goal).is_none() => Clearance::Full,
            Clearance::Asked(_) => Clearance::Granted,
            as_before => as_before,
        };
    }

    /// Whether the ship may dock and is near enough to need help with it.
    #[must_use]
    pub fn is_guided(&self, i: usize) -> bool {
        let f = &self.flights[i];
        f.clearance == Clearance::Granted
            && f.phase == Phase::Free
            && (self.local(i).port() - f.goal.place()).norm() < BERTH_RANGE.0
    }

    /// The port whose clamps reach the ship, if it may dock there.
    fn in_reach(&self, i: usize, p: &pilot::State) -> Option<Port> {
        let f = &self.flights[i];
        if f.clearance != Clearance::Granted || f.leaving.is_some() || p.v.norm() > CLAMP_SPEED.0 {
            return None;
        }
        f.goal.station.ports().find(|&port| {
            let a = pilot::approach(p, port);
            a.ahead.0 > -0.3
                && a.ahead.0 < CLAMP_REACH
                && a.offset() < CLAMP_OFFSET
                && a.angle < CLAMP_ANGLE
                && -p.v.dot(port.axis()) > -0.05
                && !self.occupied(i, port)
        })
    }

    /// The clamps draw the ship in, straight and evenly, whatever the sticks say.
    fn draw_in(&mut self, i: usize, left: Seconds) {
        let p = self.local(i);
        let port = self.flights[i].goal;
        let there = pilot::State::docked(p.class, port);
        let next = Seconds(left.0 - STEP.0);
        if next.0 <= 0.0 {
            let done = pilot::State {
                steps: p.steps,
                spent: p.spent,
                bump: p.bump,
                ..there
            };
            self.take(i, &done, self.time + STEP);
            self.flights[i].grip = None;
            self.settle(i, &done);
            return;
        }
        let share = STEP.0 / left.0;
        let way = there.r - p.r;
        let mut to = p.attitude.inverse().times(there.attitude);
        if to.w < 0.0 {
            to = Attitude { v: -to.v, w: -to.w };
        }
        let sine = to.v.norm();
        let turn = 2.0 * libm::atan2(sine, to.w) * share;
        let mut drawn = pilot::State {
            r: p.r + way * share,
            v: way / left.0,
            rate: Vec3::ZERO,
            ..p
        };
        if sine > 1e-9 {
            drawn.attitude = p.attitude.times(Attitude::about(to.v / sine, turn));
        }
        self.take(i, &drawn, self.time + STEP);
        let ship = &mut self.fight.crafts[i].ship;
        ship.thrust = Vec3::ZERO;
        ship.engine = 0.0;
        self.flights[i].grip = Some(next);
    }

    /// The port of a station that players get first.
    fn usual_port(&self, station: Station) -> Port {
        match station {
            Station::Carillon => Port::carillon(GUESTS[0]),
            station => Port::first(station),
        }
    }

    /// A free port of Carillon for somebody who joins.
    #[must_use]
    pub fn guest_berth(&self) -> Port {
        let first = Port::carillon(GUESTS[0]);
        self.free_port(usize::MAX, first).unwrap_or(first)
    }

    /// This port if it is free for ship `i`, else another one of the same station.
    pub(crate) fn free_port(&self, i: usize, port: Port) -> Option<Port> {
        let others: Vec<Port> = match port.station {
            Station::Carillon => GUESTS.map(Port::carillon).to_vec(),
            station => station.ports().collect(),
        };
        let mut all = std::iter::once(port).chain(others);
        all.find(|&p| !self.occupied(i, p))
    }

    /// Changes to another kind of ship, docked at Carillon only; in full order again, except in
    /// the universe. Alone, the player goes over to where that ship lies, and the other one
    /// stays behind.
    pub fn board(&mut self, i: usize, class: Class) {
        let Phase::Docked(port) = self.flights[i].phase else {
            return;
        };
        let old = self.fight.crafts[i].ship.class;
        if port.station != Station::Carillon || class == old {
            return;
        }
        let mut to = port;
        if let Some(there) = self.parked.iter_mut().find(|p| p.own && p.class == class) {
            to = std::mem::replace(&mut there.port, port);
            there.class = old;
        }
        let before = self.fight.crafts[i];
        self.fight.crafts[i].ship.class = class;
        self.begin(i, Start::Docked(to));
        if self.universe.is_some() {
            self.fight.crafts[i].keep(&before);
        }
        // Another hull: what the old one has seen stays with it.
        self.fight.wear.set(before.id, before.ship.hull, Vec::new());
    }

    /// Fills up and mends ship `i`. While the game is being tested this works anywhere, not only
    /// at a port (E-049).
    pub fn refit(&mut self, i: usize) {
        if !matches!(self.flights[i].phase, Phase::Lost(_)) {
            self.fight.crafts[i].supply();
        }
    }

    /// Ship `i` has got something at a station: fuel, ammunition and hull are now as in the record.
    pub fn restock(&mut self, i: usize, record: &Record) {
        let craft = &mut self.fight.crafts[i];
        if record.hull > craft.ship.hull {
            craft.ship.damage = Default::default();
        }
        craft.ship.fuel = record.fuel;
        craft.ship.hull = record.hull;
        craft.ship.decoys = record.decoys;
        (craft.tubes, craft.stock) = (record.tubes, record.stock);
    }

    /// Whether ship `i` is so close to a station, and so slow, that one sees everything there
    /// ([`PASS`]). Measured from the middle of the ship to the nearest part of the station.
    #[must_use]
    pub fn inspects(&self, i: usize, station: Station) -> bool {
        let p = self.local(i);
        let (near, slow) = PASS;
        if self.flights[i].phase != Phase::Free
            || self.body(i) != station.body()
            || p.v.norm() > slow
            || (p.r - station.centre()).norm() > station.size() + near
        {
            return false;
        }
        let walls = crate::station::solids(station, p.steps, p.site.sun);
        station.room(&walls, (p.r, 0.0)).0 <= near
    }

    /// The state of ship `i` to keep, `None` outside of the universe. A lost ship is a new one
    /// at Carillon.
    #[must_use]
    pub fn record(&self, i: usize) -> Option<Record> {
        let at = self.universe? + self.time;
        let craft = &self.fight.crafts[i];
        if let Some(course) = &self.flights[i].passage {
            let place = Whereabouts::Passage(course.passage);
            return Some(Record {
                at,
                ..self.keep(i, place)
            });
        }
        let p = self.local(i);
        let place = match self.flights[i].phase {
            Phase::Lost(_) => return Some(Record::new(craft.ship.class, at)),
            Phase::Docked(port) => Whereabouts::Docked(port),
            Phase::Free => Whereabouts::Free {
                body: self.body(i),
                r: p.r,
                v: p.v,
                attitude: p.attitude,
                goal: self.flights[i].goal.station,
            },
        };
        Some(Record {
            at,
            ..self.keep(i, place)
        })
    }

    /// Ship `i` as it is, at a place.
    fn keep(&self, i: usize, place: Whereabouts) -> Record {
        let craft = &self.fight.crafts[i];
        Record {
            class: craft.ship.class,
            fuel: craft.ship.fuel,
            hull: craft.ship.hull,
            tubes: craft.tubes,
            stock: craft.stock,
            decoys: craft.ship.decoys,
            lost: 0,
            place,
            at: self.date + self.time,
        }
    }

    /// Puts ship `i` where its record says, in the state it says. A port that is taken
    /// meanwhile: at another one of the station, else at rest in front of it.
    pub fn resume(&mut self, i: usize, record: &Record) {
        self.fight.crafts[i].ship.class = record.class;
        let place = match record.place {
            Whereabouts::Docked(port) => match self.free_port(i, port) {
                Some(port) => Whereabouts::Docked(port),
                None => {
                    let p = pilot::State::docked(record.class, port);
                    Whereabouts::Free {
                        body: port.station.body(),
                        r: port.roads(record.class),
                        v: Vec3::ZERO,
                        attitude: p.attitude,
                        goal: port.station,
                    }
                }
            },
            other => other,
        };
        match place {
            Whereabouts::Docked(port) => self.begin(i, Start::Docked(port)),
            Whereabouts::Passage(p) => {
                self.begin(i, Start::Docked(Port::first(p.goal)));
                // A course that was flown once is there again; if ever not, the ship has arrived.
                if let Some(course) = p.course(record.class) {
                    self.cast_off(i, course);
                    self.sail(i, Seconds::ZERO);
                    self.put_here(i);
                }
            }
            Whereabouts::Free {
                body,
                r,
                v,
                attitude,
                goal,
            } => {
                self.begin(i, Start::Docked(Port::first(body.home())));
                self.flights[i].phase = Phase::Free;
                let p = self.local(i);
                let p = pilot::State {
                    r,
                    v,
                    attitude,
                    ..p
                };
                self.put(i, &p);
                self.aim_for(i, goal);
                self.flights[i].clearance = Clearance::None;
            }
        }
        let craft = &mut self.fight.crafts[i];
        craft.ship.fuel = record.fuel;
        craft.ship.hull = record.hull;
        craft.ship.decoys = record.decoys;
        (craft.tubes, craft.stock) = (record.tubes, record.stock);
    }

    /// Brings ship `i` to a free berth of a station, at the Earth or at the Moon, as it is. For
    /// testing (E-049, E-066); the real way is [`Self::depart`]. Who is under fire stays.
    pub fn travel(&mut self, i: usize, station: Station) {
        let there = matches!(self.flights[i].phase, Phase::Docked(p) if p.station == station);
        let lost = matches!(self.flights[i].phase, Phase::Lost(_));
        if there || lost || self.pressed(i) {
            return;
        }
        let Some(port) = self.free_port(i, self.usual_port(station)) else {
            return;
        };
        let place = Whereabouts::Docked(port);
        let record = self.keep(i, place);
        self.resume(i, &record);
    }

    /// Ship `i` as somebody who wants to leave for the other body has to know it.
    #[must_use]
    pub fn departure(&self, i: usize) -> Departure {
        let p = self.local(i);
        Departure {
            class: p.class,
            fuel: self.fight.crafts[i].ship.fuel,
            body: self.body(i),
            port: match self.flights[i].phase {
                Phase::Docked(port) => Some(port),
                _ => None,
            },
            r: p.r,
            v: p.v,
            attitude: p.attitude,
        }
    }

    /// Whether ship `i` may leave for a station of the other body now.
    ///
    /// # Errors
    /// What is in the way.
    pub fn may_depart(&self, i: usize, goal: Station) -> Result<(), Hindrance> {
        let f = &self.flights[i];
        let ready = f.passage.is_none() && f.grip.is_none() && !matches!(f.phase, Phase::Lost(_));
        if self.universe.is_none() || !ready {
            return Err(Hindrance::NoWay);
        }
        self.departure(i).may_leave(goal)
    }

    /// Ship `i` leaves for a station of the other body, to ignite and to arrive at these dates, see
    /// [`Departure::plan`]. Nothing happens if that cannot be flown.
    pub fn depart(&mut self, i: usize, goal: Station, times: (Et, Et), push: f64) {
        let Some(began) = self.universe else {
            return;
        };
        let now = began + self.time;
        let from = self.departure(i);
        let (ignition, arrive) = times;
        let soon = ignition - now;
        // Whoever ordered it may have taken a moment.
        let sensible = soon.0 > 0.5 * from.time_to_leave().0
            && soon.0 < 4.0 * 3_600.0
            && (arrive - now).0 < 48.0 * 3_600.0
            && push > 0.0
            && push <= G0;
        if !sensible || self.may_depart(i, goal).is_err() {
            return;
        }
        let passage = from.passage(goal, now, times, MetersPerSecondSquared(push));
        if let Some(course) = passage.course(from.class)
            && course.affordable().is_ok()
        {
            self.cast_off(i, course);
        }
    }

    fn cast_off(&mut self, i: usize, course: Course) {
        let goal = course.passage.goal;
        let f = &mut self.flights[i];
        f.phase = Phase::Free;
        f.leaving = None;
        f.clearance = Clearance::None;
        f.goal = Port::first(goal);
        f.passage = Some(Arc::new(course));
    }

    /// What ship `i` does on its passage, if it is on one.
    #[must_use]
    pub fn leg(&self, i: usize) -> Option<Leg> {
        let course = self.flights[i].passage.as_ref()?;
        Some(course.fix(self.date + self.time).leg)
    }

    /// Calls off the passage of ship `i`. Only before ignition: afterwards there is no way back that
    /// would be shorter.
    pub fn call_off(&mut self, i: usize) {
        if self.leg(i) == Some(Leg::Leaving) {
            let home = self.body(i).home();
            self.flights[i].passage = None;
            self.fight.crafts[i].ship.rate = Vec3::ZERO;
            self.aim_for(i, home);
        }
    }

    /// Moves ship `i` along its passage to where it is `ahead` from now. At the end it is a ship at
    /// rest before the station like any other.
    fn sail(&mut self, i: usize, ahead: Seconds) {
        let Some(course) = self.flights[i].passage.clone() else {
            return;
        };
        let fix = course.fix(self.date + self.time + ahead);
        let (r, v, attitude) = fix.in_flight(self.date);
        let ship = &mut self.fight.crafts[i].ship;
        let turned = ship.attitude.inverse().times(attitude).vector();
        if Body::at(ship.r) != Body::at(r) {
            // From one body to the other everything starts from a new place.
            let f = &mut self.flights[i];
            f.origin = r + (f.origin - ship.r);
        }
        ship.rate = turned / STEP.0;
        (ship.r, ship.v, ship.attitude) = (r, v, attitude);
        ship.thrust = Vec3::new(fix.push, 0.0, 0.0);
        ship.engine = fix.push;
        ship.fuel = fix.fuel;
        ship.spent = MetersPerSecond(ship.spent.0 + fix.push * ahead.0);
        ship.strain = (ship.strain - 0.09 * ahead.0).max(0.0);
        ship.exhausted &= ship.strain >= 0.5;
        self.flights[i].heat = 0.0;
        if fix.leg == Leg::There {
            ship.rate = Vec3::ZERO;
            self.flights[i].passage = None;
            self.aim_for(i, course.passage.goal);
            self.flights[i].clearance = Clearance::None;
        }
    }

    /// Puts ship `i` somewhere new, as if it had always been there.
    pub(crate) fn put(&mut self, i: usize, p: &pilot::State) {
        self.take(i, p, self.time);
        self.put_here(i);
    }

    /// The same where it is.
    fn put_here(&mut self, i: usize) {
        self.to_helm(i);
        let ship = &self.fight.crafts[i].ship;
        let at = (ship.r, ship.v);
        self.fight.crafts[i].shelter = true;
        self.fight.crafts[i].was = at;
        self.fight.crafts[i].around = self.around(i, Reference::Auto, Vec3::ZERO);
        self.flights[i].origin = at.0;
        self.shelter(i);
    }

    /// Puts ship `i` at `r` in the station frame, at rest there, turned as `attitude` says.
    pub(crate) fn place(&mut self, i: usize, r: Vec3, attitude: Attitude) {
        let mut p = self.local(i);
        self.flights[i].phase = Phase::Free;
        (p.r, p.v, p.rate, p.attitude) = (r, Vec3::ZERO, Vec3::ZERO, attitude);
        self.put(i, &p);
        let c = &mut self.fight.crafts[i];
        c.shelter = false;
        c.was = (c.ship.r, c.ship.v);
    }

    /// Puts ship `i` at `r` with `v`, both in the axes of the flight, wherever that is.
    pub(crate) fn appear(&mut self, i: usize, r: Vec3, v: Vec3, attitude: Attitude) {
        self.flights[i].phase = Phase::Free;
        let ship = &mut self.fight.crafts[i].ship;
        (ship.r, ship.v, ship.attitude) = (r, v, attitude);
        ship.rate = Vec3::ZERO;
        let p = self.local(i);
        self.put(i, &p);
    }

    /// Takes a ship out.
    pub fn leave(&mut self, id: u32) {
        if let Some(i) = self.fight.index(id) {
            self.clear_out(id);
            self.fight.leave(id);
            self.flights.remove(i);
        }
    }

    /// Position of a station's centre and its velocity.
    #[must_use]
    pub fn station(&self, station: Station) -> (Vec3, Vec3) {
        self.by_wheel(station.body(), station.centre(), Vec3::ZERO)
    }

    /// The station frame of a body `ahead` from now.
    fn frame_in(&self, body: Body, ahead: Seconds) -> Frame {
        Frame::new(body, self.date, self.time + ahead)
    }

    /// The station frame of a body now.
    #[must_use]
    pub fn frame(&self, body: Body) -> Frame {
        self.frame_in(body, Seconds::ZERO)
    }

    /// What ship `i` flies round.
    #[must_use]
    pub fn body(&self, i: usize) -> Body {
        Body::at(self.fight.crafts[i].ship.r)
    }

    /// What the station frame of a body is like now.
    #[must_use]
    pub fn site(&self, body: Body) -> pilot::Site {
        match body {
            Body::Earth => pilot::Site::EARTH,
            Body::Moon => pilot::Site {
                body,
                up: self.frame(body).up(),
                sun: body::sunward(self.date + self.time),
            },
        }
    }

    /// Position and velocity of something that the stations of a body see at `r`, moving with `v`.
    #[must_use]
    pub fn by_wheel(&self, body: Body, r: Vec3, v: Vec3) -> (Vec3, Vec3) {
        self.frame(body).out(r, v)
    }

    /// The [`MEETING`] place now.
    #[must_use]
    pub fn meeting(&self) -> Vec3 {
        self.by_wheel(Body::Earth, Vec3::new(MEETING.0, 0.0, 0.0), Vec3::ZERO)
            .0
    }

    /// Turn from the station frame of a body to this one.
    #[must_use]
    pub fn station_attitude(&self, body: Body) -> Attitude {
        self.frame(body).turn
    }

    /// Steps the ring has turned for, see [`pilot::ring_angle`].
    #[must_use]
    pub fn ring_steps(&self) -> u32 {
        // At most the whole range; a flight of two years.
        #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
        let n = (self.time.0 / STEP.0).round().clamp(0.0, 4e9) as u32;
        n
    }

    /// Ship `i` as the station sees it.
    #[must_use]
    pub fn local(&self, i: usize) -> pilot::State {
        let ship = &self.fight.crafts[i].ship;
        let body = Body::at(ship.r);
        let frame = self.frame(body);
        let (r, v) = frame.back(ship.r, ship.v);
        pilot::State {
            steps: self.ring_steps(),
            status: match self.flights[i].phase {
                Phase::Docked(at) => pilot::Status::Docked(at),
                Phase::Free => pilot::Status::Free,
                Phase::Lost(_) => pilot::Status::Wrecked,
            },
            class: ship.class,
            target: self.flights[i].goal,
            r,
            v,
            attitude: frame.turn.inverse().times(ship.attitude),
            rate: ship.rate,
            spent: ship.spent,
            bump: MetersPerSecond::ZERO,
            burning: false,
            push: Vec3::ZERO,
            site: self.site(body),
            soft: self.flies_gently(i),
        }
    }

    /// Puts ship `i` where the station sees it at `time`.
    fn take(&mut self, i: usize, p: &pilot::State, time: Seconds) {
        let frame = self.frame_in(p.site.body, time - self.time);
        let ship = &mut self.fight.crafts[i].ship;
        (ship.r, ship.v) = frame.out(p.r, p.v);
        ship.attitude = frame.turn.times(p.attitude);
        ship.rate = p.rate;
    }

    /// Height of ship `i` above the round body below it.
    #[must_use]
    pub fn height(&self, i: usize) -> Meters {
        let body = self.body(i);
        let r = self.fight.crafts[i].ship.r - body.centre();
        Meters(r.norm() - body.radius().0)
    }

    /// Distance of ship `i` from the nearest station: from the middle of one that is no bigger
    /// than Carillon, else from where that would end.
    #[must_use]
    pub fn station_distance(&self, i: usize) -> Meters {
        let r = self.fight.crafts[i].ship.r;
        let far = |s: &Station| {
            let more = (s.size() - Station::Carillon.size()).max(0.0);
            ((self.station(*s).0 - r).norm() - more).max(0.0)
        };
        let far = self.body(i).stations().iter().map(far);
        Meters(far.fold(f64::INFINITY, f64::min))
    }

    /// Lets the civil traffic run by the timetable from this time on.
    pub fn open(&mut self, traffic: Seconds) {
        self.traffic = Some(traffic);
        self.follow_timetable();
    }

    /// Brings the civil traffic to where it is at [`State::time`].
    pub fn follow_timetable(&mut self) {
        if let Some(t) = self.traffic {
            // Nobody sees the traffic round a body where no player is.
            let there = |b: &Body| match self.flights.len() {
                0 => *b == Body::Earth,
                n => (0..n).any(|i| self.body(i) == *b),
            };
            let bodies = Body::ALL.into_iter().filter(there);
            self.vessels = bodies
                .flat_map(|b| civil::vessels(b, t + self.time))
                .collect();
            self.replace_lost();
            let down = |x: &Vessel| self.fight.vessel_hull(Thing::Vessel(x.number).id()) <= 0.0;
            self.vessels.retain(|x| !down(x));
        }
    }

    /// Vessels that were hit are mended after a while, and for those that are gone another one
    /// comes: where nobody sees it appear.
    fn replace_lost(&mut self) {
        if self.fight.mirror || self.fight.harmed.is_empty() {
            return;
        }
        let (now, frames) = (self.fight.time(), Body::ALL.map(|b| (b, self.frame(b))));
        let watched = |id: u32| {
            let place = self
                .vessels
                .iter()
                .find(|x| Thing::Vessel(x.number).id() == id);
            place.is_some_and(|x| {
                let frame = frames.iter().find(|f| f.0 == x.body);
                let at = frame.map_or(Vec3::ZERO, |f| f.1.out(x.r, x.v).0);
                let close = |c: &combat::Craft| (c.ship.r - at).norm() < WATCHED;
                self.fight.crafts.iter().any(close)
            })
        };
        let stays = |h: &combat::Harmed| {
            now.0 - h.since.0 < wear::MENDED || (h.hull <= 0.0 && watched(h.id))
        };
        let left = self.fight.harmed.iter().copied().filter(stays).collect();
        self.fight.harmed = left;
    }

    /// Tells the fight where the civil vessels are, now and after the next step, that somebody aims
    /// at.
    fn point_out(&mut self, inputs: &[Controls]) {
        let f = &self.fight;
        let chosen = inputs.iter().map(|c| c.target);
        let after = f.missiles.iter().map(|m| m.after);
        let wanted: Vec<u32> = chosen.chain(after).filter(|&id| id >= VESSELS).collect();
        let aimed = |x: &&Vessel| wanted.contains(&Thing::Vessel(x.number).id());
        let at = |x: &Vessel| {
            let now = self.frame_in(x.body, STEP);
            let (r, v) = now.out(x.r + x.v * STEP.0, x.v);
            combat::Bystander {
                id: Thing::Vessel(x.number).id(),
                kind: x.kind,
                was: self.frame(x.body).out(x.r, x.v),
                r,
                v,
                attitude: now.turn.times(x.attitude),
            }
        };
        let all = self.vessels.iter().filter(aimed).map(at).collect();
        self.fight.bystanders = all;
    }

    /// What stands in the way of shots during the next step (E-078): nothing while nobody has any
    /// reason to shoot.
    fn scenery(&self) -> Scenery {
        let mut all = Scenery::default();
        let f = &self.fight;
        let calm = f.rounds.is_empty() && f.missiles.is_empty() && f.drones.is_empty();
        // By hand they fire without looking, see [`combat::State::free_line`].
        let hostile = |c: &combat::Craft| c.alive() && c.team != f.crafts[0].team;
        if calm && !f.crafts.iter().any(hostile) {
            return all;
        }
        for body in Body::ALL {
            let (was, now) = (self.frame(body), self.frame_in(body, STEP));
            let near = |r: Vec3, reach: f64| {
                let at = was.out(r, Vec3::ZERO).0;
                let close = |x: &Vec3| (*x - at).norm() < reach;
                f.crafts.iter().any(|c| close(&c.ship.r))
                    || f.missiles.iter().any(|m| close(&m.r))
                    || f.rounds.iter().any(|p| close(&p.r))
            };
            let site = self.site(body);
            for &s in body.stations() {
                if near(s.centre(), s.size() + SHOOTING) {
                    all.station(s, was, now, self.ring_steps(), site.sun);
                }
            }
            for x in self.vessels.iter().filter(|x| x.body == body) {
                if near(x.r, SHOOTING) {
                    all.vessel(x, was, now, STEP.0);
                }
            }
            for p in self.parked.iter().filter(|p| p.port.station.body() == body) {
                let there = pilot::State::docked(p.class, p.port);
                if near(there.r, SHOOTING) {
                    all.parked(p.class, there.r, there.attitude, was, now);
                }
            }
        }
        all
    }

    /// Whether nothing fixed stands between ship `i` and its target: who aims a missile looks first.
    #[must_use]
    pub fn open_line(&self, i: usize, target: u32) -> bool {
        let from = self.fight.crafts[i].ship.r;
        let to = self.fight.place(target);
        to.is_none_or(|(to, _)| self.scenery().sees(from, to, 15.0))
    }

    /// Everything that may touch ship `i` besides walls: balls in the station frame, m, and how
    /// they move, m/s.
    fn neighbours(&self, i: usize, p: &pilot::State) -> Vec<(Vec3, f64, Vec3)> {
        let mut all = Vec::new();
        let mut add = |r: Vec3, attitude: Attitude, balls: &[(Vec3, f64)], v: Vec3| {
            if (r - p.r).norm() < NEIGHBOURS {
                let put = |b: &(Vec3, f64)| (r + attitude.apply(b.0), b.1, v);
                all.extend(balls.iter().map(put));
            }
        };
        let docked = self
            .flights
            .iter()
            .enumerate()
            .filter_map(|(k, f)| match f.phase {
                Phase::Docked(at) if k != i => Some((self.fight.crafts[k].ship.class, at)),
                _ => None,
            });
        let parked = self.parked.iter().map(|p| (p.class, p.port));
        for (class, port) in docked.chain(parked) {
            if port.station.body() != p.site.body {
                continue;
            }
            let there = pilot::State::docked(class, port);
            add(there.r, there.attitude, class.hull(), Vec3::ZERO);
        }
        for x in self.vessels.iter().filter(|x| x.body == p.site.body) {
            add(x.r, x.attitude, x.kind.hull(), x.v);
        }
        all
    }

    /// Velocity that counts as standing still for ship `i`.
    #[must_use]
    pub fn reference(&self, i: usize, by: Reference) -> Vec3 {
        self.still(self.fight.crafts[i].ship.r, self.by_station(i, by))
    }

    /// Velocity of ship `k` against what counts as standing still for ship `i` at the place where
    /// `k` is. Ships that lie at different stations do not move against each other, although one
    /// flies in another direction than the other: that is how the map has to show it.
    #[must_use]
    pub fn drift(&self, k: usize, i: usize, by: Reference) -> Vec3 {
        let ship = &self.fight.crafts[k].ship;
        ship.v - self.still(ship.r, self.by_station(i, by))
    }

    /// Velocity that counts as standing still at `r`: with the stations, or on a circle.
    fn still(&self, r: Vec3, by_station: bool) -> Vec3 {
        let body = Body::at(r);
        if by_station {
            return self.frame(body).still(r);
        }
        let r = r - body.centre();
        // Above the poles of the plane no direction is better than another.
        unit(body.normal().cross(r), Vec3::ZERO) * (body.gm() / r.norm()).sqrt()
    }

    /// How something at `r` with `v` moves against ship `i`, and what there is to fear from it.
    /// `half`: half as long as it is.
    #[must_use]
    pub fn sees(&self, i: usize, (r, v): (Vec3, Vec3), half: Meters) -> (Passing, Danger) {
        let craft = &self.fight.crafts[i];
        let ship = &craft.ship;
        let p = sight::passing(r - ship.r, v - ship.v);
        let touch = half + Meters(ship.class.length() / 2.0);
        let stop = helm::braking(ship, &craft.rules, ship.v - v);
        (p, sight::danger(&p, touch, stop))
    }

    /// The same for a station. One flies there on purpose, so it is told to brake only when it is
    /// time to.
    #[must_use]
    pub fn sees_station(&self, i: usize, station: Station) -> (Passing, Danger) {
        let (p, danger) = self.sees(i, self.station(station), Meters(station.size()));
        if danger != Danger::Brake {
            return (p, danger);
        }
        let craft = &self.fight.crafts[i];
        let left = p.distance.0 - station.size() - craft.ship.class.length() / 2.0;
        let stop = helm::braking(
            &craft.ship,
            &craft.rules,
            craft.ship.v - self.station(station).1,
        );
        let near = stop.0 > 0.9 * left;
        (p, if near { danger } else { Danger::None })
    }

    /// Whether `by` means the station here and now.
    #[must_use]
    pub fn by_station(&self, i: usize, by: Reference) -> bool {
        match by {
            Reference::Auto => self.station_distance(i).0 < STATION_REFERENCE,
            Reference::Orbit => false,
            Reference::Station => true,
        }
    }

    fn around(&self, i: usize, by: Reference, drag: Vec3) -> Around {
        let ship = &self.fight.crafts[i].ship;
        // Gravity in the middle of the step's way.
        let r = ship.r + ship.v * (STEP.0 / 2.0);
        Around {
            pull: gravity(r) + drag,
            reference: self.reference(i, by),
            up: unit(ship.r - Body::at(ship.r).centre(), Vec3::new(0.0, 1.0, 0.0)),
            guard: None,
            near: None,
            beam: None,
        }
    }

    /// Drag and heat; both are nothing above [`AIR_TOP`].
    fn air(&mut self, i: usize) -> Vec3 {
        let rho = match self.body(i) {
            Body::Earth => air_density(self.height(i)),
            Body::Moon => 0.0,
        };
        let ship = &mut self.fight.crafts[i].ship;
        let v = ship.v.norm();
        let heat = SUTTON_GRAVES * (rho / NOSE_RADIUS).sqrt() * v * v * v / HEAT_LIMIT;
        self.flights[i].heat = heat;
        let drag = ship.v * (-0.5 * rho * v * DRAG_AREA / helm::mass(ship.fuel).0);
        if heat > 1.0 {
            let loss = (heat - 1.0) * BURN_RATE * STEP.0;
            ship.hull -= loss;
            let way = ship.v / v;
            self.fight.singe(i, loss, way);
        }
        drag
    }

    /// Whether another ship than `i` is in this port.
    #[must_use]
    pub fn occupied(&self, i: usize, port: Port) -> bool {
        self.parked.iter().any(|p| p.port == port)
            || self
                .flights
                .iter()
                .enumerate()
                .any(|(k, f)| k != i && f.phase == Phase::Docked(port))
    }

    /// Whether somebody is after ship `i`: missiles or drones, and where there is
    /// [`State::war`] also ships that could send some.
    #[must_use]
    pub fn pressed(&self, i: usize) -> bool {
        let f = &self.fight;
        let near = |k: usize| {
            f.foe(i, k) && (f.crafts[k].ship.r - f.crafts[i].ship.r).norm() < LAUNCH_RANGE
        };
        f.threatened(i) || (self.war && !f.crafts[i].shelter && (0..f.crafts.len()).any(near))
    }

    /// Whether the docking computer can take over: near a free port, slow, nothing is after the ship.
    #[must_use]
    pub fn can_berth(&self, i: usize) -> bool {
        self.flights[i].clearance == Clearance::Granted
            && self.port_within(i, BERTH_RANGE, BERTH_SPEED)
            && !self.fight.threatened(i)
    }

    /// Whether ship `i` flies slower than `speed` within `range` of its goal, and that is free.
    fn port_within(&self, i: usize, range: Meters, speed: MetersPerSecond) -> bool {
        let p = self.local(i);
        let goal = self.flights[i].goal;
        self.flights[i].phase == Phase::Free
            && self.flights[i].passage.is_none()
            && (p.port() - goal.place()).norm() < range.0
            && p.v.norm() < speed.0
            && !self.occupied(i, goal)
    }

    /// Whether the ship's own pilot has something to do: a fight or a port in reach.
    #[must_use]
    pub fn can_autopilot(&self, i: usize) -> bool {
        self.flights[i].phase == Phase::Free
            && (self.pressed(i) || self.port_within(i, AUTODOCK_RANGE, MetersPerSecond(80.0)))
    }

    /// Whether time may run faster: alone, nothing near, nobody attacks, no air.
    #[must_use]
    pub fn can_warp(&self) -> bool {
        self.flights.len() == 1
            && self.flights[0].phase == Phase::Free
            && self.flights[0].passage.is_none()
            && !self.pressed(0)
            && self.height(0).0 > self.body(0).warp_floor().0
            && self.station_distance(0).0 > WARP_ROOM.0
    }

    /// Opens the latches; the ship backs out by itself until the player takes over.
    pub fn undock(&mut self, i: usize) {
        let Phase::Docked(at) = self.flights[i].phase else {
            return;
        };
        let p = self.local(i).undock();
        let f = &mut self.flights[i];
        f.phase = Phase::Free;
        f.clearance = Clearance::None;
        f.leaving = Some(at);
        self.take(i, &p, self.time);
        self.aim_for(i, self.flights[i].goal.station);
    }

    /// Calls attackers on ship `i`, unless it is docked or lost.
    pub fn call(&mut self, i: usize, attack: Attack) {
        if self.flights[i].phase == Phase::Free {
            let id = self.fight.crafts[i].id;
            self.fight.attack(id, attack.waves());
        }
    }

    /// Sends a guided missile after somebody, or straight ahead, see [`combat::State::can_launch`].
    /// Whoever does has no protection any more.
    pub fn launch(&mut self, i: usize, target: u32) {
        if self.may_fire(i) && self.fight.can_launch(i, target) {
            self.fight.launch(i, target);
            self.fight.crafts[i].shelter = false;
        }
    }

    /// Whether the weapons of ship `i` are free: under way, and in the universe only if its player
    /// wants that.
    #[must_use]
    pub fn may_fire(&self, i: usize) -> bool {
        self.phase_is_free(i)
            && (self.universe.is_none()
                || self.fight.crafts[i].armed && self.flights[i].passage.is_none())
    }

    /// Everything ship `i` can send a guided missile after now.
    #[must_use]
    pub fn targets(&self, i: usize) -> Vec<u32> {
        if self.may_fire(i) {
            self.fight.targets(i)
        } else {
            Vec::new()
        }
    }

    /// Whether ship `i` may put its weapons away: nothing is after it, and nothing it has sent
    /// is still under way.
    #[must_use]
    pub fn can_disarm(&self, i: usize) -> bool {
        let id = self.fight.crafts[i].id;
        !self.fight.threatened(i) && !self.fight.missiles.iter().any(|m| m.by == id)
    }

    /// The player of ship `i` wants to fight, or no longer (E-080). In the universe only whoever
    /// does can be attacked, and only by others who do.
    pub fn arm(&mut self, i: usize, on: bool) {
        let lost = matches!(self.flights[i].phase, Phase::Lost(_));
        if self.universe.is_some() && !lost && (on || self.can_disarm(i)) {
            self.fight.crafts[i].armed = on;
            self.shelter(i);
        }
    }

    /// Nobody is there any more who could want to fight.
    pub(crate) fn disarm(&mut self, i: usize) {
        self.fight.crafts[i].armed = false;
        self.shelter(i);
    }

    /// Tells the crew of ship `i` what to wear.
    pub fn dress(&mut self, i: usize, gear: Gear) {
        self.fight.crafts[i].ship.crew.told = gear;
    }

    /// Gives the crew of ship `i` something to bear more, see [`crate::condition::Crew::dose`]. Not in
    /// the universe, where it would last.
    pub fn dose(&mut self, i: usize) {
        if self.universe.is_none() && self.phase_is_free(i) {
            self.fight.crafts[i].ship.crew.dose();
        }
    }

    fn phase_is_free(&self, i: usize) -> bool {
        self.flights[i].phase == Phase::Free
    }

    /// Whether the player has a hand on anything that moves or turns the ship.
    fn touched(c: &Controls) -> bool {
        c.halt || c.stop || helm::steered(c)
    }

    /// One step of [`STEP`] for everybody. One input for every ship, in their order; a ship
    /// without one is left alone.
    pub fn step(&mut self, inputs: &[Input]) {
        self.fight.happenings.clear();
        self.shots.clear();
        // Of the others the host says how they move.
        let known = |s: &Self, i: usize| !s.fight.mirror || s.fight.crafts[i].id == s.own;
        // What the ship's own pilots do they decide before anybody has moved.
        let inputs: Vec<Input> = (0..self.flights.len())
            .map(|i| self.decide(i, inputs.get(i).copied().unwrap_or_default()))
            .collect();
        let free = self.universe.is_none();
        let controls = inputs.iter().enumerate().map(|(i, x)| {
            let armed = free || self.may_fire(i);
            Controls {
                fire: x.controls.fire && armed,
                decoy: x.controls.decoy && armed,
                ..x.controls
            }
        });
        let controls: Vec<Controls> = controls.collect();
        self.fight.truce = !free;
        for (i, c) in controls.iter().enumerate() {
            // Whoever fires has no protection any more.
            if c.fire && self.may_fire(i) {
                self.fight.crafts[i].shelter = false;
            }
        }
        let moved: Vec<Moved> = (0..inputs.len())
            .map(|i| {
                let before = self.fight.crafts[i].ship.rate;
                let moved = self.fly(i, &inputs[i]);
                if known(self, i) {
                    let ship = &mut self.fight.crafts[i].ship;
                    ship.spin = (ship.rate - before) / STEP.0;
                }
                moved
            })
            .collect();
        self.point_out(&controls);
        let scene = self.scenery();
        self.fight.others(&controls, gravity, &scene);
        self.time.0 += STEP.0;
        self.follow_timetable();
        for (i, moved) in moved.iter().enumerate() {
            self.arrive(i, moved, &inputs[i]);
        }
        let free: Vec<bool> = self
            .flights
            .iter()
            .map(|f| f.phase == Phase::Free)
            .collect();
        self.fight.ram(|i| free[i], self.universe.is_none());
        for i in 0..self.flights.len() {
            self.finish(i);
            self.shelter(i);
        }
        for (i, x) in inputs.iter().enumerate() {
            let known = known(self, i);
            self.tread(i, known.then_some(&x.walk));
        }
        self.live();
        self.board_ships();
    }

    /// Puts the ship's own pilot in the player's place where the player wants it.
    fn decide(&mut self, i: usize, mut x: Input) -> Input {
        if self.flights[i].person.seated {
            self.flights[i].watch = Self::handed_over(&x);
        } else {
            if self.pressed(i) || self.ends_badly(i) {
                self.flights[i].watch = Watch::Alone;
            }
            x = Input {
                walk: x.walk,
                ..self.unattended(i, x.rules)
            };
        }
        let gentle = self.flies_gently(i);
        x.rules.gentle = gentle;
        // The ship's own pilot does not wait for an order when the air goes.
        let ship = &mut self.fight.crafts[i].ship;
        if x.orders.autopilot && ship.damage.holes > 0.0 {
            ship.crew.told = Gear::Sealed;
        }
        if self.flights[i].phase != Phase::Free
            || !x.orders.autopilot
            || !self.pressed(i)
            || (x.orders.berth && self.can_berth(i))
        {
            return x;
        }
        x.rules = Rules {
            gentle,
            ..x.rules.for_autopilot()
        };
        x.orders.pointing = Pointing::Free;
        if self.war && self.fight.drones.is_empty() {
            // Against ships it needs more than quick reactions.
            let middle = self.fight.crafts[i].ship.r;
            let (fly, shot) = bots::duel_near(self, i, bots::Skill::Hard, middle, f64::INFINITY);
            x.controls = fly.controls;
            if let Some(target) = shot {
                self.fight.launch(i, target);
            }
            return x;
        }
        x.controls = bots::instinct(&self.fight, i);
        // One guided missile for every drone.
        let me = self.fight.crafts[i].id;
        let next = self.fight.drones.iter().map(|d| d.id).find(|&id| {
            let sent = |m: &combat::Missile| m.by == me && m.after == id;
            !self.fight.missiles.iter().any(sent) && self.fight.can_launch(i, id)
        });
        if let Some(id) = next {
            self.fight.launch(i, id);
        }
        x
    }

    /// What a ship with these orders goes on with when its player gets up now.
    fn handed_over(x: &Input) -> Watch {
        let c = &x.controls;
        if x.orders.autopilot || x.orders.berth {
            Watch::Alone
        } else if c.stop || c.halt {
            Watch::Stop
        } else if matches!(x.rules.steering, Steering::Direct | Steering::Follow)
            && c.throttle > 0.02
        {
            Watch::Burn(c.throttle.min(1.0))
        } else {
            Watch::Coast
        }
    }

    /// Whether ship `i` must not go on by itself as it does: into a station, into the ground or the air
    /// soon, or on its last fuel.
    fn ends_badly(&self, i: usize) -> bool {
        if self.flights[i].watch == Watch::Alone || self.flights[i].phase != Phase::Free {
            return false;
        }
        let f = &self.flights[i];
        let craft = &self.fight.crafts[i];
        let body = self.body(i);
        let orbit = self.orbit(i, 1);
        let floor = match body {
            Body::Earth => AIR_TOP,
            Body::Moon => universe::LOW_AT_MOON,
        };
        let falls = orbit.low.0 < floor.0 && orbit.to_low.0 > 0.0 && orbit.to_low.0 < FALL_AHEAD.0;
        // What lies in the way is seen only close by; a ship that turns gently needs longer.
        let rules = Rules {
            gentle: true,
            ..craft.rules
        };
        let hits = body.stations().iter().any(|s| {
            let (at, moves) = self.station(*s);
            let (to, v) = (at - craft.ship.r, craft.ship.v - moves);
            let room = s.size() + craft.ship.class.length();
            let ahead = to.dot(v) / v.norm().max(1e-6);
            let stop = helm::braking(&craft.ship, &rules, v).0;
            let aside = (to.dot(to) - ahead * ahead).max(0.0).sqrt();
            v.norm() > FALL_SPEED.0 && aside < room && ahead > 0.0 && ahead < room + 1.3 * stop
        });
        let off = self.universe.is_some() && !universe::is_safe(body, &orbit);
        let dry = matches!(f.watch, Watch::Burn(_)) && craft.ship.fuel.0 < 0.1 * helm::TANK.0;
        falls || hits || off || dry || matches!(f.warning, Warning::Brake | Warning::Collision)
    }

    /// Whether the ship's computer keeps a floor under the feet of the people on board, see
    /// [`Rules::gentle`]: while its player walks about there in peace, and while they and the crew
    /// fight against boarders. Whoever is at the helm themselves may throw everybody about.
    fn flies_gently(&self, i: usize) -> bool {
        let me = &self.flights[i].person;
        let on_foot = !me.seated && me.place == Place::Ship(self.fight.crafts[i].id);
        let by_itself = self.flights[i].bot || !me.seated;
        (on_foot && !self.pressed(i)) || (by_itself && self.crafts_boarded(i))
    }

    /// What the ship's computer does with ship `i` while nobody is at the helm.
    #[must_use]
    pub fn unattended(&self, i: usize, rules: Rules) -> Input {
        let gentle = self.flies_gently(i);
        let rules = Rules {
            steering: Steering::Direct,
            stop_turning: true,
            gentle,
            ..rules
        };
        let mut x = Input {
            rules,
            ..Input::default()
        };
        x.orders.pointing = Pointing::Free;
        x.orders.defence = true;
        let f = &self.flights[i];
        let watched = f.person.place == Place::Ship(self.fight.crafts[i].id) && !f.person.seated;
        if f.watch != Watch::Alone && watched {
            match f.watch {
                Watch::Burn(lever) => x.controls.throttle = lever,
                Watch::Stop => x.controls.stop = true,
                Watch::Alone | Watch::Coast => {}
            }
            return x;
        }
        if self.universe.is_some() {
            // As in `Record::by`: near the stations it docks, on an orbit it goes on, unless that
            // ends badly.
            x.orders.autopilot = universe::is_near(self.body(i), self.local(i).r);
            x.controls.halt =
                !x.orders.autopilot && !universe::is_safe(self.body(i), &self.orbit(i, 1));
        } else {
            x.controls.halt = true;
            // Where nobody can harm it the ship waits; outside it fights or goes there. It does
            // not leave its player behind on another ship.
            let me = &self.flights[i].person;
            let away = me.place != Place::Ship(self.fight.crafts[i].id);
            let abroad = away && !matches!(me.place, Place::Station(_));
            x.orders.autopilot = !self.fight.crafts[i].shelter && (!abroad || self.pressed(i));
        }
        if gentle && x.controls.halt {
            // With the main engine: that gives everybody a floor.
            (x.controls.halt, x.controls.stop) = (false, true);
        }
        x
    }

    /// Moves ship `i` for one step.
    fn fly(&mut self, i: usize, x: &Input) -> Moved {
        let craft = &mut self.fight.crafts[i];
        craft.was = (craft.ship.r, craft.ship.v);
        let reference = craft.around.reference;
        let f = &mut self.flights[i];
        f.warning = Warning::None;
        f.berthing = false;
        f.fine = false;
        f.origin = f.origin + reference * STEP.0;
        if f.passage.is_some() && (!self.fight.mirror || self.fight.crafts[i].id == self.own) {
            self.sail(i, STEP);
            return Moved::Held;
        }
        let f = &mut self.flights[i];
        match f.phase {
            Phase::Docked(at) => {
                f.heat = 0.0;
                let class = self.fight.crafts[i].ship.class;
                let mut p = pilot::State::docked(class, at);
                p.steps = self.ring_steps();
                self.take(i, &p, self.time + STEP);
                let craft = &mut self.fight.crafts[i];
                craft.ship.thrust = Vec3::ZERO;
                craft.ship.engine = 0.0;
                return Moved::Held;
            }
            Phase::Lost(Cause::Crash | Cause::Ground) => {
                // The wreck stays where it hit.
                let mut p = self.local(i);
                p.rate = Vec3::ZERO;
                self.take(i, &p, self.time + STEP);
                return Moved::Held;
            }
            Phase::Lost(_) => {
                self.glide(i);
                return Moved::Held;
            }
            Phase::Free => {}
        }
        if self.fight.mirror && self.fight.crafts[i].id != self.own {
            self.glide(i);
            return Moved::Held;
        }
        if let Some(left) = self.flights[i].grip {
            self.draw_in(i, left);
            return Moved::Held;
        }
        self.answer(i);
        let goal = self.flights[i].goal;
        if goal.station.berths() > 1 && self.occupied(i, goal) {
            self.aim_for(i, goal.station);
        }
        let threatened = self.pressed(i);
        // The ship's own pilot asks by itself.
        let silent = matches!(self.flights[i].clearance, Clearance::None | Clearance::Full);
        if x.orders.autopilot
            && silent
            && self.flights[i].leaving.is_none()
            && self.can_autopilot(i)
        {
            self.ask(i, goal.station);
        }
        let craft = &mut self.fight.crafts[i];
        craft.defence = x.orders.defence;
        craft.rules = x.rules;
        // Turning alone does not stop the ship from backing out. It waits only until there is room
        // for it, see [`Self::may_turn`].
        let push = Controls {
            yaw: 0.0,
            pitch: 0.0,
            roll: 0.0,
            ..x.controls
        };
        if Self::touched(&push) {
            self.flights[i].leaving = None;
        }
        if self.flights[i].leaving.is_some() && !threatened {
            self.back_out(i, &x.controls, &x.orders)
        } else if x.orders.berth && self.can_berth(i) {
            self.dock_step(i, x, x.orders.autopilot)
        } else if x.orders.autopilot && !threatened && self.can_autopilot(i) {
            self.dock_step(i, x, true)
        } else if x.orders.autopilot && !threatened {
            // Nothing to fight and no port to take: too fast for it, too far away or occupied.
            // An autopilot that is on never lets the ship drift on; once slow, it docks. The
            // thrusters alone would take minutes and lead through whatever lies ahead.
            let stop = Controls {
                stop: true,
                ..Controls::default()
            };
            self.free_step(i, &stop, &x.orders)
        } else {
            self.free_step(i, &x.controls, &x.orders)
        }
    }

    /// Goes on turning and pushing as before, under gravity.
    fn glide(&mut self, i: usize) {
        let ship = &mut self.fight.crafts[i].ship;
        let push = ship.attitude.apply(ship.thrust);
        let rate = ship.rate.norm();
        if rate > 1e-12 {
            ship.attitude = ship
                .attitude
                .times(Attitude::about(ship.rate / rate, rate * STEP.0));
        }
        let before = ship.v;
        ship.v = ship.v + (push + gravity(ship.r + ship.v * (STEP.0 / 2.0))) * STEP.0;
        ship.r = ship.r + (before + ship.v) * (STEP.0 / 2.0);
    }

    /// Whether a ship that is leaving can turn to any side without touching a wall or a neighbour.
    fn may_turn(&self, i: usize, p: &pilot::State, station: Station) -> bool {
        let around = p.class.length() / 2.0 + 2.0;
        let walls = crate::station::solids(station, p.steps, p.site.sun);
        station.room(&walls, (p.r, around)).0 > 0.0
            && self
                .neighbours(i, p)
                .iter()
                .all(|&(at, radius, _)| (at - p.r).norm() > radius + around)
    }

    /// The way out of the port it has just left. The player may turn the ship meanwhile.
    fn back_out(&mut self, i: usize, c: &Controls, orders: &Orders) -> Moved {
        let p = self.local(i);
        let Some(port) = self.flights[i].leaving else {
            return self.free_step(i, c, orders);
        };
        // Of its middle, which stays where it is when the ship turns.
        let way = p.r - pilot::State::docked(p.class, port).r;
        let (wish, out) = if port.station == Station::Tidewater {
            Self::aside(way, port)
        } else {
            let out = way.norm() > BACK_OUT;
            (if out { Vec3::ZERO } else { port.axis() }, out)
        };
        // The fine control backs the ship out quickly and holds it there.
        let rules = &mut self.fight.crafts[i].rules;
        rules.steering = helm::Steering::Direct;
        rules.fine = true;
        let stick = p.attitude.inverse().apply(wish);
        let turn = if self.may_turn(i, &p, port.station) {
            1.0
        } else {
            0.0
        };
        let c = Controls {
            forward: stick.x,
            up: stick.y,
            right: stick.z,
            yaw: c.yaw * turn,
            pitch: c.pitch * turn,
            roll: c.roll * turn,
            ..Controls::default()
        };
        let moved = self.free_step(i, &c, orders);
        if out && p.v.norm() < 0.05 {
            self.flights[i].leaving = None;
        }
        moved
    }

    /// Where to push between Tidewater's tubes, where a ship's length behind the port the next one
    /// lies, and whether that is done: a little back, then sideways out of the row, to the side that
    /// is nearer to free space.
    fn aside(way: Vec3, port: Port) -> (Vec3, bool) {
        let back = way.dot(port.axis());
        if way.z.abs() > SIDLE {
            return (Vec3::ZERO, true);
        }
        // Gently at first; the last metres of the way back overlap with the way out.
        let aside = ((back - 4.0) / 8.0).clamp(0.0, 1.0);
        let wish = port.axis() * ((16.0 - back) / 6.0).clamp(0.0, 1.0)
            + Vec3::new(0.0, 0.0, if way.z < -0.1 { -aside } else { aside });
        (wish, false)
    }

    /// The docking computer has the thrusters: the stick asks for a speed, the nose lines up.
    fn dock_step(&mut self, i: usize, x: &Input, alone: bool) -> Moved {
        self.flights[i].berthing = true;
        let before = self.local(i);
        let was = before.spent;
        let c = &x.controls;
        let docking = if let Some(way) = self.give_way(&before).filter(|_| alone) {
            pilot::Controls {
                push: before.attitude.inverse().apply(way),
                ..pilot::Controls::default()
            }
        } else if alone {
            pilot::autopilot(&before)
        } else {
            // Two sticks at full together ask for no more speed than one: above
            // [`pilot::CRUISING`] letting go would no longer stop the ship.
            let push = Vec3::new(c.forward, c.up, c.right);
            pilot::Controls {
                push: push / push.norm().max(1.0),
                turn: Vec3::new(c.roll, -c.yaw, c.pitch),
                main: false,
                assist: true,
                pointing: pilot::Pointing::Dock,
                course: Vec3::ZERO,
            }
        };
        let p = pilot::step(&before, &docking);
        self.take(i, &p, self.time + STEP);
        let ship = &mut self.fight.crafts[i].ship;
        let engine = if p.burning {
            pilot::MAIN_ACCELERATION.0
        } else {
            0.0
        };
        ship.engine = engine;
        ship.thrust = p.push * pilot::THRUSTER_ACCELERATION.0 + Vec3::new(engine, 0.0, 0.0);
        let m = helm::mass(ship.fuel).0;
        let jets = (p.spent.0 - was.0 - engine * STEP.0).max(0.0);
        let burnt = x.rules.jet_burn * m * jets / helm::THRUSTER_EXHAUST.0
            + x.rules.engine_burn * m * engine * STEP.0 / crate::game::crew::EXHAUST_VELOCITY.0;
        ship.fuel = Kilograms((ship.fuel.0 - burnt).max(0.0));
        ship.spent = p.spent;
        ship.strain = (ship.strain - 0.09 * STEP.0).max(0.0);
        self.flights[i].heat = 0.0;
        Moved::Berthed(Box::new(p))
    }

    /// The way aside, length 1, if somebody of the civil traffic is about to come too close.
    /// In front of the port the ship has right of way.
    fn give_way(&self, p: &pilot::State) -> Option<Vec3> {
        if (p.port() - p.target.place()).norm() < 150.0 {
            return None;
        }
        let near = self.vessels.iter().filter(|x| x.body == p.site.body);
        near.into_iter().find_map(|x| {
            let (to, rel) = (x.r - p.r, x.v - p.v);
            let t = (-to.dot(rel) / rel.dot(rel).max(1e-9)).clamp(0.0, FORESIGHT);
            let miss = to + rel * t;
            let room = WIDE_BERTH + (p.class.length() + x.kind.length()) / 2.0;
            // Whoever is leaving already needs no push.
            (miss.norm() < room && t > 0.0).then(|| unit(-miss, Vec3::new(0.0, 0.0, 1.0)))
        })
    }

    /// Lever and thrusters under gravity.
    fn free_step(&mut self, i: usize, c: &Controls, orders: &Orders) -> Moved {
        let drag = self.air(i);
        let p = self.local(i);
        let beam = self.beam(i, &p);
        let c = &self.hold(i, c, orders, beam);
        let mut around = self.around(i, orders.reference, drag);
        around.beam = beam;
        let room = pilot::clearance(&p);
        if let Some((gap, out)) = room {
            around.guard = self.watch(i, c, &p, gap, out, Vec3::ZERO);
        }
        let others = self.neighbours(i, &p);
        let near = room.is_some() || !others.is_empty();
        if around.guard.is_none()
            && let Some((gap, out, v)) = nearest(&p, &others)
        {
            around.guard = self.watch(i, c, &p, Meters(gap), out, v);
        }
        if !self.pressed(i) && self.by_station(i, orders.reference) {
            around.near = Some(self.next_to(i, room));
        }
        let craft = &mut self.fight.crafts[i];
        self.flights[i].fine = helm::fine(&craft.ship, c, &craft.rules, &around);
        craft.around = around;
        // From here on everything counts from where the ship was, so that a speed of 7.7 km/s
        // costs no digits.
        let (r, v) = craft.was;
        craft.ship.r = Vec3::ZERO;
        craft.ship.v = Vec3::ZERO;
        let mut falling = around;
        falling.reference = around.reference - v;
        helm::fly(&mut craft.ship, c, &craft.rules, &falling);
        craft.ship.r = r + v * STEP.0 + craft.ship.r;
        craft.ship.v = v + craft.ship.v;
        Moved::Free(near)
    }

    /// What follows once everybody has moved and the clock has gone on: contact and ports.
    fn arrive(&mut self, i: usize, moved: &Moved, x: &Input) {
        match moved {
            Moved::Held => {
                let mut up = self.around(i, x.orders.reference, Vec3::ZERO);
                if self.flights[i].passage.is_some() && !self.by_station(i, Reference::Auto) {
                    // Between the bodies no orbit is a measure: against the middle of the nearer one.
                    up.reference = Vec3::ZERO;
                }
                self.fight.crafts[i].around = up;
            }
            Moved::Berthed(p) => {
                if self.gripped(i, p) {
                    return;
                }
                self.fight.crafts[i].around = self.around(i, Reference::Station, Vec3::ZERO);
                let taken = matches!(p.status, pilot::Status::Docked(at) if self.occupied(i, at));
                if !taken {
                    self.settle(i, p);
                }
            }
            Moved::Free(near) => {
                // Speed and what it is measured against belong to the same moment.
                self.fight.crafts[i].around.reference = self.reference(i, x.orders.reference);
                if !near || self.flights[i].phase != Phase::Free {
                    return;
                }
                let mut p = self.local(i);
                if self.gripped(i, &p) {
                    return;
                }
                let latched = self.flights[i].clearance == Clearance::Granted
                    && pilot::latch(&mut p)
                    && matches!(p.status, pilot::Status::Docked(at) if !self.occupied(i, at));
                if !latched {
                    p = self.local(i);
                    pilot::collide(&mut p);
                    self.touch(i, &mut p);
                }
                if p.status != pilot::Status::Free || p.bump.0 > 0.0 {
                    self.take(i, &p, self.time);
                    self.settle(i, &p);
                }
            }
        }
    }

    /// The guide beam of a port that expects ship `i`, if it is in it with its nose about right.
    fn beam(&self, i: usize, p: &pilot::State) -> Option<Beam> {
        let f = &self.flights[i];
        if f.clearance != Clearance::Granted || f.leaving.is_some() {
            return None;
        }
        let port = f.goal.station.ports().find(|&port| {
            let a = pilot::approach(p, port);
            a.ahead.0 > -4.0
                && a.ahead.0 < BEAM.0
                && a.offset().0 < 2.5 + BEAM.1 * a.ahead.0.max(0.0)
                && a.angle.0 < BEAM.2
                && !self.occupied(i, port)
        })?;
        let axis = port.axis();
        let to = port.place() - p.port();
        let ahead = -to.dot(axis);
        let turn = self.station_attitude(p.site.body);
        Some(Beam {
            way: turn.apply(-axis),
            aside: turn.apply(to + axis * ahead),
            ahead: Meters(ahead),
        })
    }

    /// Lets the clamps take the ship if they reach it.
    fn gripped(&mut self, i: usize, p: &pilot::State) -> bool {
        let Some(port) = self.in_reach(i, p) else {
            return false;
        };
        let f = &mut self.flights[i];
        f.goal = port;
        f.grip = Some(CLAMP_TIME);
        true
    }

    /// Pushes ship `i` away from other ships and boats. Harm comes only from its own speed:
    /// whoever drifts in the way of the traffic is shoved aside.
    fn touch(&mut self, i: usize, p: &mut pilot::State) {
        if p.status != pilot::Status::Free {
            return;
        }
        let others = self.neighbours(i, p);
        let Some((gap, out, v)) = nearest(p, &others).filter(|x| x.0 < 0.0) else {
            return;
        };
        let own = -p.v.dot(out);
        pilot::shove(p, -gap, out, v);
        let way = p.attitude.inverse().apply(-out);
        self.fight.bump(i, own, way);
        if self.fight.crafts[i].ship.hull <= 0.0 {
            p.status = pilot::Status::Wrecked;
        }
    }

    /// Direction of a [`Pointing`], if it has one now.
    fn direction(&self, i: usize, orders: &Orders) -> Option<Vec3> {
        let ship = &self.fight.crafts[i].ship;
        let way = match orders.pointing {
            Pointing::Free => return None,
            Pointing::Ahead => ship.v,
            Pointing::Back => -ship.v,
            Pointing::Out => ship.r - self.body(i).centre(),
            Pointing::In => self.body(i).centre() - ship.r,
            Pointing::Against => self.reference(i, orders.reference) - ship.v,
            Pointing::Goal => {
                let port = self.flights[i].goal;
                let there = self.by_wheel(port.station.body(), port.place(), Vec3::ZERO);
                there.0 - ship.r
            }
            Pointing::Mark(Mark::Station(s)) => self.station(s).0 - ship.r,
            Pointing::Mark(Mark::Vessel(n)) => {
                let x = self.vessels.iter().find(|x| x.number == n)?;
                self.by_wheel(x.body, x.r, x.v).0 - ship.r
            }
            Pointing::Mark(Mark::Ship(id)) => {
                // A drone has a number like a ship.
                self.fight.place(id)?.0 - ship.r
            }
        };
        // Below walking pace the direction of motion means nothing.
        let n = way.norm();
        (n > 0.5).then(|| way / n)
    }

    /// Adds what the sticks need to do so that the nose goes where `orders` wants it.
    fn hold(&mut self, i: usize, c: &Controls, orders: &Orders, beam: Option<Beam>) -> Controls {
        let mut out = *c;
        if c.yaw.abs() > 0.02 || c.pitch.abs() > 0.02 || c.halt || c.stop {
            return out;
        }
        let beam = beam.map(|b| b.way);
        let Some(way) = self.direction(i, orders).or(beam) else {
            return out;
        };
        let craft = &mut self.fight.crafts[i];
        craft.rules.stop_turning = true;
        (out.yaw, out.pitch) = helm::aim(&craft.ship, &craft.rules, craft.around.up, way);
        out
    }

    /// The nearest station for the helm: its walls if the sensors see them, else its middle.
    fn next_to(&self, i: usize, room: Option<(Meters, Vec3)>) -> Near {
        if let Some((gap, out)) = room {
            return Near {
                gap,
                out: self.station_attitude(self.body(i)).apply(out),
            };
        }
        let r = self.fight.crafts[i].ship.r;
        // From afar every station is a ball, with a ship before it.
        let ball = self.body(i).stations().iter().map(|&s| {
            let way = r - self.station(s).0;
            (way.norm() - s.size() - 45.0, way)
        });
        let next = ball.min_by(|a, b| a.0.total_cmp(&b.0));
        let (gap, way) = next.unwrap_or((f64::INFINITY, Vec3::ZERO));
        Near {
            gap: Meters(gap.max(0.0)),
            out: unit(way, Vec3::new(0.0, 1.0, 0.0)),
        }
    }

    /// Looks for walls in the way. Slow, the thrusters hold the ship off; fast, only a warning
    /// is left. The last metres to a port are free. `moving`: the wall itself, m/s.
    fn watch(
        &mut self,
        i: usize,
        c: &Controls,
        p: &pilot::State,
        Meters(gap): Meters,
        out: Vec3,
        moving: Vec3,
    ) -> Option<(Vec3, f64)> {
        let u = -(p.v - moving).dot(out);
        let strong = helm::side_least(p.class, &self.fight.crafts[i].rules);
        if u > GUARD_SPEED.0 {
            let craft = &self.fight.crafts[i];
            let v = self.station_attitude(p.site.body).apply(p.v - moving);
            let stop = helm::braking(&craft.ship, &craft.rules, v).0;
            // One flies towards a station on purpose; as long as there is room to stop that is no
            // reason to be alarmed.
            self.flights[i].warning = if stop > 1.3 * gap {
                Warning::Collision
            } else if stop > 0.85 * gap {
                Warning::Brake
            } else if gap / u < 30.0 {
                Warning::Approach
            } else {
                Warning::None
            };
            return None;
        }
        let docking = p.site.ports().any(|port| {
            let a = pilot::approach(p, port);
            a.ahead.0.abs() < 40.0 && a.offset().0 < 3.0 && a.angle.0 < 0.3
        });
        // Without permission the ship stays off a port like off any other wall.
        let allowed = u <= 0.0 || self.flights[i].clearance == Clearance::Granted;
        if docking && allowed && u < 1.5 {
            return None;
        }
        let rules = &self.fight.crafts[i].rules;
        if gap > helm::holding(p.class, rules, MetersPerSecond(u)).0 {
            return None;
        }
        // A ship at rest in the shadow of a wall is not worth a warning unless it is pushed there.
        if u > 0.1 || Self::touched(c) {
            self.flights[i].warning = Warning::Avoiding;
        }
        let push = (u.max(0.0) / 0.3 + (3.0 - gap).clamp(0.0, 1.0) * 0.5).min(strong);
        let turn = self.station_attitude(p.site.body);
        Some((turn.apply(out), push))
    }

    /// Takes over what the station frame says about contact and latches.
    fn settle(&mut self, i: usize, p: &pilot::State) {
        let f = &mut self.flights[i];
        f.bump = MetersPerSecond(f.bump.0.max(p.bump.0));
        match p.status {
            pilot::Status::Free => {}
            pilot::Status::Docked(at) => {
                f.phase = Phase::Docked(at);
                f.leaving = None;
                f.clearance = Clearance::None;
                f.grip = None;
                if self.universe.is_none() {
                    self.fight.crafts[i].supply();
                }
                self.aim_for(i, at.station.next());
            }
            pilot::Status::Wrecked => self.lose(i, Cause::Crash),
        }
    }

    pub(crate) fn lose(&mut self, i: usize, cause: Cause) {
        self.flights[i].phase = Phase::Lost(cause);
        self.fight.crafts[i].armed = false;
        // Without a crew it drifts on in one piece.
        self.fight.fall(i);
    }

    fn finish(&mut self, i: usize) {
        if let Phase::Lost(_) = self.flights[i].phase {
            return;
        }
        if self.height(i).0 <= 0.0 {
            self.lose(i, Cause::Ground);
        } else if self.fight.crafts[i].ship.hull <= 0.0 {
            self.lose(
                i,
                if self.flights[i].heat > 1.0 {
                    Cause::BurntUp
                } else {
                    Cause::Shot
                },
            );
        } else if !self.fight.crafts[i].alive() {
            self.lose(i, Cause::Crew);
        }
    }

    /// Whether nobody can attack ship `i`: at a port, and until it has left the station or fired;
    /// in the universe whoever does not want to fight.
    fn shelter(&mut self, i: usize) {
        let craft = &self.fight.crafts[i];
        self.fight.crafts[i].shelter = match self.flights[i].phase {
            Phase::Docked(_) => true,
            _ if self.universe.is_some() => !craft.armed || self.flights[i].passage.is_some(),
            _ => craft.shelter && self.harbours && self.station_distance(i).0 < HARBOUR.0,
        };
    }

    /// Lets `time` pass with all engines off, for a ship on its own. Stops early where
    /// time-lapse is not allowed; answers how much has passed.
    pub fn coast(&mut self, time: Seconds) -> Seconds {
        self.fight.happenings.clear();
        if !self.can_warp() {
            return Seconds(0.0);
        }
        let mut done = 0.0;
        let off = self.fight.crafts[0].ship.r - self.flights[0].origin;
        // What the ship has shot or dropped is soon out of sight.
        self.fight.missiles.clear();
        self.fight.decoys.clear();
        while done < time.0 && self.can_warp() {
            let dt = COAST_STEP.0.min(time.0 - done);
            let ship = &mut self.fight.crafts[0].ship;
            (ship.r, ship.v) = kepler_step(ship.r, ship.v, dt);
            ship.rate = Vec3::ZERO;
            ship.thrust = Vec3::ZERO;
            ship.engine = 0.0;
            ship.strain = (ship.strain - 0.09 * dt).max(0.0);
            for _ in 0..(dt / STEP.0) as u32 {
                condition::pass(&mut self.fight.crafts[0].ship);
            }
            self.time.0 += dt;
            done += dt;
        }
        self.follow_timetable();
        let f = &mut self.flights[0];
        f.origin = self.fight.crafts[0].ship.r - off;
        f.heat = 0.0;
        f.warning = Warning::None;
        self.fight.crafts[0].around = self.around(0, Reference::Auto, Vec3::ZERO);
        Seconds(done)
    }

    /// The fight as seen from the [`Flight::origin`] of ship `i`: speeds are those against its
    /// reference.
    #[must_use]
    pub fn seen(&self, i: usize) -> combat::State {
        let mut f = self.fight.clone();
        f.shift(-self.flights[i].origin, -f.crafts[i].around.reference);
        f
    }

    /// The orbit ship `i` is on, engines off and without air.
    #[must_use]
    pub fn orbit(&self, i: usize, points: u32) -> Orbit {
        let ship = &self.fight.crafts[i].ship;
        let body = self.body(i);
        Orbit::of(body, ship.r - body.centre(), ship.v, points)
    }
}

/// The nearest of the `others` to a ship: room, direction away from it, and how it moves.
fn nearest(p: &pilot::State, others: &[(Vec3, f64, Vec3)]) -> Option<(f64, Vec3, Vec3)> {
    let hull = p.class.hull().iter();
    let hull: Vec<(Vec3, f64)> = hull.map(|b| (p.r + p.attitude.apply(b.0), b.1)).collect();
    others
        .iter()
        .flat_map(|&(at, radius, v)| {
            hull.iter().map(move |&(r, own)| {
                let away = r - at;
                let far = away.norm();
                (far - own - radius, unit(away, Vec3::new(0.0, 1.0, 0.0)), v)
            })
        })
        .min_by(|a, b| a.0.total_cmp(&b.0))
}

/// Runge–Kutta of fourth order under gravity alone.
fn kepler_step(r: Vec3, v: Vec3, dt: f64) -> (Vec3, Vec3) {
    let (r1, v1) = (v, gravity(r));
    let (r2, v2) = (v + v1 * (dt / 2.0), gravity(r + r1 * (dt / 2.0)));
    let (r3, v3) = (v + v2 * (dt / 2.0), gravity(r + r2 * (dt / 2.0)));
    let (r4, v4) = (v + v3 * dt, gravity(r + r3 * dt));
    (
        r + (r1 + 2.0 * r2 + 2.0 * r3 + r4) * (dt / 6.0),
        v + (v1 + 2.0 * v2 + 2.0 * v3 + v4) * (dt / 6.0),
    )
}

/// A path round a body, from its middle.
#[derive(Clone, Debug, PartialEq)]
pub struct Orbit {
    /// Height of the lowest point; negative when the path ends on the ground.
    pub low: Meters,
    /// Height of the highest point, `None` when the ship leaves for good.
    pub high: Option<Meters>,
    /// Time once round.
    pub period: Option<Seconds>,
    /// Time to the lowest point; negative when an escaping ship is past it.
    pub to_low: Seconds,
    /// Time to the highest point.
    pub to_high: Option<Seconds>,
    /// 0 for a circle, from 1 on the ship escapes.
    pub eccentricity: f64,
    /// Lowest point.
    pub low_at: Vec3,
    /// Highest point.
    pub high_at: Option<Vec3>,
    /// The path, from the ship once round, or far out.
    pub points: Vec<Vec3>,
}

impl Orbit {
    /// The path through a place with a velocity, as `points` + 1 places.
    #[must_use]
    pub fn of(body: Body, r: Vec3, v: Vec3, points: u32) -> Self {
        let (mu, ground) = (body.gm(), body.radius().0);
        let d = r.norm();
        let h = r.cross(v);
        let e_vec = v.cross(h) / mu - r / d;
        // By energy, so that a fall straight down does not count as an escape.
        let shape = 2.0 / d - v.dot(v) / mu;
        let bound = shape > 0.0;
        let e = if bound {
            e_vec.norm().min(1.0 - 1e-9)
        } else {
            e_vec.norm().max(1.0)
        };
        // Semi-latus rectum; straight up or down it is nothing, a metre keeps the formulas going.
        let p = (h.dot(h) / mu).max(1.0);
        // On a circle the ship itself counts as the lowest point.
        let ahead = if e > 1e-9 { e_vec / e } else { r / d };
        let normal = unit(h, Vec3::new(0.0, 0.0, -1.0));
        let side = normal.cross(ahead);
        let at = |nu: f64| {
            let (s, c) = (libm::sin(nu), libm::cos(nu));
            (ahead * c + side * s) * (p / (1.0 + e * c))
        };
        let nu = libm::atan2(r.dot(side), r.dot(ahead));
        let low = p / (1.0 + e);
        let n = points.max(1);
        if bound {
            let a = 1.0 / shape;
            let mean = (mu / (a * a * a)).sqrt();
            let period = 2.0 * PI / mean;
            // Mean anomaly of the ship
            let ecc = 2.0
                * libm::atan2(
                    (1.0 - e).sqrt() * libm::sin(nu / 2.0),
                    (1.0 + e).sqrt() * libm::cos(nu / 2.0),
                );
            let now = ecc - e * libm::sin(ecc);
            let to_low = if now > 0.0 { 2.0 * PI - now } else { -now } / mean;
            let to_high = (PI - now) / mean;
            // Even steps of the eccentric anomaly keep the far end smooth.
            let b = a * (1.0 - e * e).sqrt();
            let path = (0..=n)
                .map(|i| {
                    let x = ecc + 2.0 * PI * f64::from(i) / f64::from(n);
                    ahead * (a * (libm::cos(x) - e)) + side * (b * libm::sin(x))
                })
                .collect();
            return Self {
                low: Meters(low - ground),
                high: Some(Meters(a * (1.0 + e) - ground)),
                period: Some(Seconds(period)),
                to_low: Seconds(to_low),
                to_high: Some(Seconds(to_high)),
                eccentricity: e,
                low_at: ahead * low,
                high_at: Some(ahead * (-a * (1.0 + e))),
                points: path,
            };
        }
        // Escape: time from the lowest point by Barker's (e = 1) or Kepler's hyperbolic equation.
        let half = libm::tan(nu / 2.0);
        let since = if e - 1.0 < 1e-6 {
            0.5 * (p * p * p / mu).sqrt() * (half + half * half * half / 3.0)
        } else {
            let a = p / (e * e - 1.0);
            let x = 2.0
                * libm::atanh((((e - 1.0) / (e + 1.0)).sqrt() * half).clamp(-0.999_999, 0.999_999));
            (e * libm::sinh(x) - x) / (mu / (a * a * a)).sqrt()
        };
        // From the Earth about as far as the Moon.
        let far = 60.0 * ground;
        let end = libm::acos(((p / far - 1.0) / e).clamp(-1.0, 1.0)).max(nu);
        Self {
            low: Meters(low - ground),
            high: None,
            period: None,
            to_low: Seconds(-since),
            to_high: None,
            eccentricity: e,
            low_at: ahead * low,
            high_at: None,
            points: (0..=n)
                .map(|i| at(nu + (end - nu) * f64::from(i) / f64::from(n)))
                .collect(),
        }
    }
}
