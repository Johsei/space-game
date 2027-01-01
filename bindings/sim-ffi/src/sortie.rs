//! Bindings of the one flight near the Earth (E-035). Translation only. A [`Sortie`] never
//! changes; everything that happens gives a new one.

use std::sync::Arc;

use net::trial::Tape;
use sim::arsenal;
use sim::body::Body;
use sim::civil::{self, Kind};
use sim::class::Class;
use sim::pilot::{self, Port, STEP, Station};
use sim::scenery::Thing;
use sim::school::{School, Step};
use sim::sortie::{self as core, State};
use sim::stealth::{self, Level, Mood, Stealth};
use sim::time::unix_to_et;
use sim::trial;
use sim::units::Seconds;
use sim::units::UnixTime;
use sim::waves::Assault;

use crate::combat::{
    self, CombatControls, CombatEvent, CombatView, CrewGear, DamageView, GunView, HelmRules,
    Passing, ScarView,
};
use crate::foot::{self, FootView, FootWalk};
use crate::net::RoomSkill;
use crate::passage::{self, PassageView};
use crate::pilot::{Quaternion, Vector};

/// Where a flight begins.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum SortieStart {
    /// Docked at Carillon, the other two ships beside.
    Docked,
    /// In front of Highwatch's port.
    Approach,
    /// Away from the station, with an attack on its way.
    Raid,
    /// Docked at Highwatch with a Kestrel, for the guided first flight, see [`Sortie::lesson`].
    School,
}

/// How the waves of attackers stand (E-063).
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct Waves {
    /// How good the attackers are.
    pub skill: RoomSkill,
    /// The wave that is on or was last, from 1; 0 before the first.
    pub wave: u32,
    /// Waves held out.
    pub held: u32,
    /// Seconds until the next one, 0 while one is on.
    pub pause_s: f64,
    /// Instead of waves one crippled ship after the other, to be boarded (E-064).
    pub raid: bool,
}

/// How hard the stealth practice is.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum HuntLevel {
    /// Two hunters, not very good at shooting.
    Calm,
    /// Three.
    Alert,
    /// Four good ones.
    Alarm,
}

/// What a hunter is up to.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum HunterMood {
    /// On its round.
    Calm,
    /// It looks for something it has noticed.
    Curious,
    /// It attacks the ship.
    Hunting,
}

/// A hunter of the stealth practice; its ship is the one with the same number in
/// [`SortieView::ships`].
#[derive(Clone, Copy, Debug, uniffi::Record)]
pub struct Hunter {
    /// Its number.
    pub id: u32,
    /// What it is up to.
    pub mood: HunterMood,
    /// How sure it is that somebody is there, 0 to 1.
    pub notice: f64,
    /// It sees the ship now.
    pub sees: bool,
    /// The ship as it is now would be seen from here, m.
    pub sight_m: f64,
    /// How far away it is, m.
    pub distance_m: f64,
    /// Where it thinks the ship is, from the ship, m.
    pub guess: Option<Vector>,
}

/// How the stealth practice stands.
#[derive(Clone, Debug, uniffi::Record)]
pub struct Hunt {
    /// How hard it is.
    pub level: HuntLevel,
    /// The hunters that are left.
    pub hunters: Vec<Hunter>,
    /// How often the ship was found.
    pub found: u32,
    /// The time it took, s, once the ship is safe.
    pub done_s: Option<f64>,
    /// The way to the edge of the harbour, m; negative inside.
    pub way_m: f64,
    /// Size of the harbour, m.
    pub harbour_m: f64,
    /// It has to be slower than this there, m/s.
    pub limit_m_per_s: f64,
    /// Time to brake softly.
    pub brake: bool,
}

/// What a pupil is to do now, in this order.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum LessonStep {
    /// Open the latches.
    Undock,
    /// Turn the nose to the mark.
    Turn,
    /// Get going.
    Thrust,
    /// Stop.
    Halt,
    /// Bring down the practice drone.
    Shoot,
    /// Ask the station for a port.
    Ask,
    /// Back to the port.
    Dock,
    /// That was all.
    Done,
}

/// The guided first flight.
#[derive(Clone, Copy, Debug, uniffi::Record)]
pub struct Lesson {
    /// What is to be done.
    pub step: LessonStep,
    /// The speed to reach while thrust is asked for, m/s.
    pub fast_m_per_s: f64,
    /// Where the nose has to go, length 1; only while turning is asked for.
    pub aim: Option<Vector>,
}

/// Where the ship is in its flight.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum SortiePhase {
    /// Fixed to a station.
    Docked,
    /// Under way.
    Free,
    /// Burnt up in the air.
    BurntUp,
    /// Hit the ground.
    Ground,
    /// Ran into a station.
    Crash,
    /// Shot down.
    Shot,
    /// Whole, but nobody on board can act any more.
    CrewLost,
    /// Boarders have taken it.
    Taken,
}

/// Collision avoidance.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum SortieWarning {
    /// Nothing in the way.
    None,
    /// The ship holds itself off a wall.
    Avoiding,
    /// Coming close to a station in good time to stop.
    Approach,
    /// Now is the time to brake.
    Brake,
    /// Too late to stop before it.
    Collision,
}

/// Whether the ship may dock at its goal.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum SortieClearance {
    /// Nobody has asked.
    None,
    /// The station is about to answer.
    Asked,
    /// It may.
    Granted,
    /// Every port is taken.
    Full,
}

/// Something in sight that can be marked.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum SortieMark {
    /// A station.
    Station {
        /// Which one.
        station: SortieStation,
    },
    /// A civil vessel.
    Vessel {
        /// See [`SortieVessel::number`].
        number: u32,
    },
    /// Another ship or a drone.
    Ship {
        /// See [`SortieShip::id`] and [`CombatBody::id`].
        id: u32,
    },
}

/// What speed is measured against.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum SortieReference {
    /// The station when it is near, else the orbit.
    Auto,
    /// A circle at the ship's own height.
    Orbit,
    /// The station.
    Station,
}

/// Where the computer holds the nose while the player leaves the stick alone.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum SortiePointing {
    /// Nowhere.
    Free,
    /// Along the orbit.
    Ahead,
    /// Against the orbit.
    Back,
    /// Away from the Earth.
    Out,
    /// Towards the Earth.
    In,
    /// Against the motion relative to the reference.
    Against,
    /// At the port to dock at.
    Goal,
    /// At [`SortieOrders::mark`].
    Mark,
}

/// An attack the player can call.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum SortieAttack {
    /// Three missiles.
    Missiles,
    /// Two drones.
    Drones,
}

/// What a ship flies round: the axes of a flight have their middle there.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum SortieBody {
    /// The Earth.
    Earth,
    /// The Moon.
    Moon,
}

impl From<Body> for SortieBody {
    fn from(b: Body) -> Self {
        match b {
            Body::Earth => Self::Earth,
            Body::Moon => Self::Moon,
        }
    }
}

impl From<SortieBody> for Body {
    fn from(b: SortieBody) -> Self {
        match b {
            SortieBody::Earth => Self::Earth,
            SortieBody::Moon => Self::Moon,
        }
    }
}

/// One of the stations.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum SortieStation {
    /// The main station with eight docks.
    Carillon,
    /// The watch post with its ring, five kilometres behind it.
    Highwatch,
    /// The freight depot three kilometres farther on.
    Longshore,
    /// The big one at the Moon.
    Tidewater,
}

impl From<SortieStation> for Station {
    fn from(p: SortieStation) -> Self {
        match p {
            SortieStation::Carillon => Self::Carillon,
            SortieStation::Highwatch => Self::Highwatch,
            SortieStation::Longshore => Self::Longshore,
            SortieStation::Tidewater => Self::Tidewater,
        }
    }
}

/// A class of ships to choose from.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum ShipModel {
    /// Small and nimble.
    Kestrel,
    /// In between.
    Heron,
    /// Long, sluggish, hard to bring down.
    Albatross,
}

impl From<ShipModel> for Class {
    fn from(m: ShipModel) -> Self {
        match m {
            ShipModel::Kestrel => Self::Kestrel,
            ShipModel::Heron => Self::Heron,
            ShipModel::Albatross => Self::Albatross,
        }
    }
}

impl From<Class> for ShipModel {
    fn from(c: Class) -> Self {
        match c {
            Class::Kestrel => Self::Kestrel,
            Class::Heron => Self::Heron,
            Class::Albatross => Self::Albatross,
        }
    }
}

/// What a class of ships can do.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct ShipFacts {
    /// Which one.
    pub model: ShipModel,
    /// From nose to tail, m.
    pub length_m: f64,
    /// From the middle to the port at the nose, m.
    pub port_m: f64,
    /// Main engine at its most, m/s².
    pub engine_m_per_s2: f64,
    /// Side engines, m/s².
    pub side_m_per_s2: f64,
    /// Fastest turning, rad/s.
    pub turn_rad_per_s: f64,
    /// Guided missiles it stands at least; the next one is the end.
    pub stands: u32,
    /// Turrets of the point defence, in body axes.
    pub guns: Vec<Hardpoint>,
    /// Missile tubes, in the order in which they fire.
    pub tubes: Vec<Hardpoint>,
    /// Missiles it carries besides those in the tubes.
    pub stock: u32,
    /// Time to load one of them into a tube, s.
    pub loader_s: f64,
    /// Blocks of thrusters.
    pub jets: Vec<Vector>,
    /// Main engines.
    pub engines: Vec<Vector>,
    /// Crew on duty.
    pub crew: u32,
}

/// Something on the hull, in body axes.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct Hardpoint {
    /// Where it sits, m.
    pub at: Vector,
    /// Away from the hull, length 1.
    pub out: Vector,
}

/// What the classes can do, in the order of [`ShipModel`].
#[uniffi::export]
#[must_use]
pub fn ship_facts() -> Vec<ShipFacts> {
    let points = |all: &[arsenal::Hardpoint]| {
        let all = all.iter().map(|p| Hardpoint {
            at: p.at.into(),
            out: p.out.into(),
        });
        all.collect()
    };
    let parts = |c: Class, of: fn(&arsenal::Organ) -> bool| -> Vec<Vector> {
        let all = arsenal::layout(c).parts.iter().filter(|p| of(&p.0));
        all.map(|p| p.1.0.into()).collect()
    };
    let facts = |c: Class| ShipFacts {
        guns: points(arsenal::layout(c).mounts),
        tubes: points(arsenal::layout(c).launchers),
        stock: arsenal::layout(c).stock,
        loader_s: arsenal::layout(c).loader.0,
        jets: parts(c, |o| matches!(o, arsenal::Organ::Jet(_))),
        engines: parts(c, |o| matches!(o, arsenal::Organ::Engine(_))),
        crew: arsenal::layout(c).crew,
        model: c.into(),
        length_m: c.length(),
        port_m: c.port(),
        engine_m_per_s2: sim::combat::BOOST * c.thrust().0,
        side_m_per_s2: sim::combat::SIDE * c.thrust().1,
        turn_rad_per_s: sim::helm::turning(c, &sim::helm::Rules::default()).1,
        stands: sim::combat::stands(c),
    };
    Class::ALL.map(facts).to_vec()
}

/// What sort of civil vessel it is.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum VesselKind {
    /// Passengers.
    Ferry,
    /// Containers.
    Hauler,
    /// Water and fuel.
    Tanker,
    /// Between the freighters and the piers.
    Tug,
    /// The big ones in the roads.
    Freighter,
    /// One seat and two arms.
    Pod,
    /// Keeps an eye on everything.
    Patrol,
}

impl From<Kind> for VesselKind {
    fn from(k: Kind) -> Self {
        match k {
            Kind::Ferry => Self::Ferry,
            Kind::Hauler => Self::Hauler,
            Kind::Tanker => Self::Tanker,
            Kind::Tug => Self::Tug,
            Kind::Freighter => Self::Freighter,
            Kind::Pod => Self::Pod,
            Kind::Patrol => Self::Patrol,
        }
    }
}

/// A civil vessel on its way.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct SortieVessel {
    /// The same at any time.
    pub number: u32,
    /// As a target of the weapons, like the number of a ship.
    pub id: u32,
    /// What is left of its hull, 0 to 1.
    pub hull: f64,
    /// What it is.
    pub kind: VesselKind,
    /// Its name.
    pub name: String,
    /// Middle from the player's ship, m.
    pub position: Vector,
    /// Velocity against the stations, m/s.
    pub velocity: Vector,
    /// Attitude (body x nose, y up, z right).
    pub attitude: Quaternion,
    /// Turning rate about the body axes, rad/s.
    pub rate: Vector,
    /// Main engine, m/s²; 0 when it is off.
    pub engine_m_per_s2: f64,
    /// Thrusters along the nose, m/s²; negative: backwards.
    pub push_m_per_s2: f64,
    /// Fixed to a pier.
    pub docked: bool,
    /// From nose to tail, m.
    pub length_m: f64,
    /// Where it is or comes from; unset in open space.
    pub from: Option<SortieStation>,
    /// Where it goes next.
    pub to: Option<SortieStation>,
    /// How it moves against the player's ship.
    pub passing: Passing,
}

/// One of the player's own ships that lies in its berth.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct ParkedShip {
    /// Which one.
    pub model: ShipModel,
    /// Middle from the player's ship, m.
    pub position: Vector,
    /// Attitude (body x nose, y up, z right).
    pub attitude: Quaternion,
}

impl From<SortieAttack> for core::Attack {
    fn from(a: SortieAttack) -> Self {
        match a {
            SortieAttack::Missiles => Self::Missiles,
            SortieAttack::Drones => Self::Drones,
        }
    }
}

impl From<core::Phase> for SortiePhase {
    fn from(p: core::Phase) -> Self {
        match p {
            core::Phase::Docked(_) => Self::Docked,
            core::Phase::Free => Self::Free,
            core::Phase::Lost(core::Cause::BurntUp) => Self::BurntUp,
            core::Phase::Lost(core::Cause::Ground) => Self::Ground,
            core::Phase::Lost(core::Cause::Crash) => Self::Crash,
            core::Phase::Lost(core::Cause::Shot) => Self::Shot,
            core::Phase::Lost(core::Cause::Crew) => Self::CrewLost,
            core::Phase::Lost(core::Cause::Taken) => Self::Taken,
        }
    }
}

impl From<Station> for SortieStation {
    fn from(s: Station) -> Self {
        match s {
            Station::Carillon => Self::Carillon,
            Station::Highwatch => Self::Highwatch,
            Station::Longshore => Self::Longshore,
            Station::Tidewater => Self::Tidewater,
        }
    }
}

/// What the player has switched on.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct SortieOrders {
    /// The docking computer has the thrusters.
    pub berth: bool,
    /// The ship's own pilot flies.
    pub autopilot: bool,
    /// The point defence may fire.
    pub defence: bool,
    /// What speed is measured against.
    pub reference: SortieReference,
    /// Where the nose is held.
    pub pointing: SortiePointing,
    /// What the player has marked, for [`SortiePointing::Mark`].
    pub mark: Option<SortieMark>,
}

impl From<SortieOrders> for core::Orders {
    fn from(o: SortieOrders) -> Self {
        Self {
            berth: o.berth,
            autopilot: o.autopilot,
            defence: o.defence,
            reference: match o.reference {
                SortieReference::Auto => core::Reference::Auto,
                SortieReference::Orbit => core::Reference::Orbit,
                SortieReference::Station => core::Reference::Station,
            },
            pointing: match o.pointing {
                SortiePointing::Free => core::Pointing::Free,
                SortiePointing::Ahead => core::Pointing::Ahead,
                SortiePointing::Back => core::Pointing::Back,
                SortiePointing::Out => core::Pointing::Out,
                SortiePointing::In => core::Pointing::In,
                SortiePointing::Against => core::Pointing::Against,
                SortiePointing::Goal => core::Pointing::Goal,
                SortiePointing::Mark => o.mark.map_or(core::Pointing::Free, |m| {
                    core::Pointing::Mark(match m {
                        SortieMark::Station { station } => core::Mark::Station(station.into()),
                        SortieMark::Vessel { number } => {
                            core::Mark::Vessel(u8::try_from(number).unwrap_or(u8::MAX))
                        }
                        SortieMark::Ship { id } => core::Mark::Ship(id),
                    })
                }),
            },
        }
    }
}

/// Instruments for the way to the port.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct SortieApproach {
    /// Between the ship's port and the station's, m.
    pub distance_m: f64,
    /// Speed at which the distance shrinks, m/s.
    pub closing_m_per_s: f64,
    /// Offset of the port as seen from the ship, m: to the right and up.
    pub right_m: f64,
    /// Up, m.
    pub up_m: f64,
    /// Angle between nose and port axis, rad.
    pub angle_rad: f64,
    /// Slow enough to dock.
    pub speed_ok: bool,
    /// Close enough to the axis.
    pub offset_ok: bool,
    /// Straight enough.
    pub angle_ok: bool,
}

/// Another ship.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct SortieShip {
    /// Its number.
    pub id: u32,
    /// What it is.
    pub model: ShipModel,
    /// On the player's side.
    pub friend: bool,
    /// From the same place as [`SortieView::fight`], m.
    pub position: Vector,
    /// Velocity against the same reference, m/s.
    pub velocity: Vector,
    /// Velocity against what stands still where it is, m/s, like [`SortieView::drift`].
    pub drift: Vector,
    /// How it moves against the player's ship.
    pub passing: Passing,
    /// Attitude (body x nose, y up, z right).
    pub attitude: Quaternion,
    /// Turning rate about the body axes, rad/s.
    pub rate: Vector,
    /// Thrust in body axes, m/s².
    pub thrust: Vector,
    /// Share of the main engine in it, m/s².
    pub engine_m_per_s2: f64,
    /// Hull left, 1 to 0.
    pub hull: f64,
    /// Where it is in its flight.
    pub phase: SortiePhase,
    /// Nobody can attack it now.
    pub sheltered: bool,
    /// In a universe: its player wants to fight.
    pub armed: bool,
    /// Its turrets.
    pub guns: Vec<GunView>,
    /// What is broken; of the air only whether some is left.
    pub damage: DamageView,
    /// It was taken from the other side.
    pub prize: bool,
    /// The player's side has people on board or on their way there.
    pub boarded: bool,
    /// The player can go over to it now.
    pub can_board: bool,
}

/// The flight at one moment. All axes are fixed against the stars.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct SortieView {
    /// Ship and enemies, seen from a place that moves along with the reference of the speed.
    pub fight: CombatView,
    /// Time since the start, s.
    pub time_s: f64,
    /// Where the ship is in its flight.
    pub phase: SortiePhase,
    /// What the player flies.
    pub model: ShipModel,
    /// The station to dock at.
    pub goal: SortieStation,
    /// Its port chosen for this ship, counted from 0.
    pub berth: u32,
    /// Where the ship is docked.
    pub docked_at: Option<SortieStation>,
    /// What the ship flies round; stations, ships and traffic are those there.
    pub body: SortieBody,
    /// Ship from the centre of that body, m.
    pub position: Vector,
    /// Velocity round it, m/s.
    pub velocity: Vector,
    /// Velocity against what stands still where the ship is, m/s: everything that turns round the
    /// Earth with the stations if they are near, else a circle at the ship's height.
    pub drift: Vector,
    /// Centre of Carillon from the ship, m.
    pub carillon: Vector,
    /// Centre of Highwatch from the ship, m.
    pub highwatch: Vector,
    /// Centre of Longshore from the ship, m.
    pub longshore: Vector,
    /// Centre of Tidewater from the ship, m.
    pub tidewater: Vector,
    /// How Carillon, Highwatch, Longshore and Tidewater move against the ship.
    pub passing_stations: Vec<Passing>,
    /// How the port to dock at moves against the ship.
    pub passing_goal: Passing,
    /// Turn from the station frame (at the Earth x along the flight, y away from the ground; at the
    /// Moon y to the north of the ecliptic) to this one.
    pub station_attitude: Quaternion,
    /// Angle of Highwatch's ring, rad.
    pub ring_rad: f64,
    /// Angles of Carillon's levels from top to bottom, rad.
    pub levels_rad: Vec<f64>,
    /// Angle of Tidewater's cylinder about its long axis, rad.
    pub cylinder_rad: f64,
    /// Angle about the same axis that turns its solar fields to the Sun, rad.
    pub fields_rad: f64,
    /// The automatic reference is the station here, not the orbit.
    pub near_station: bool,
    /// Height above the round body, m.
    pub height_m: f64,
    /// Heat flow as a share of what the hull bears.
    pub heat: f64,
    /// Collision avoidance.
    pub warning: SortieWarning,
    /// Whether it may dock at the goal.
    pub clearance: SortieClearance,
    /// Stations that would hear it ask for a port, in the order of `passing_stations`.
    pub can_ask: Vec<bool>,
    /// It may dock and is near: time for the docking gauges.
    pub guided: bool,
    /// The clamps of the port have closed around the ship so far, 0 to 1.
    pub clamps: f64,
    /// The docking computer flies.
    pub berthing: bool,
    /// Close to a station: the sticks ask for speeds and let go means stop.
    pub fine: bool,
    /// Backing out of the port by itself; turning has to wait.
    pub leaving: bool,
    /// It could.
    pub can_berth: bool,
    /// The ship's own pilot has something to do.
    pub can_autopilot: bool,
    /// Time may run faster.
    pub can_warp: bool,
    /// Enemies are here or on their way.
    pub threatened: bool,
    /// Enemies a guided missile can be sent after now, and what the player has chosen. With a missile
    /// in a tube one can always be sent after nobody, 0: it flies straight ahead.
    pub targets: Vec<u32>,
    /// The other ships.
    pub ships: Vec<SortieShip>,
    /// Ships that nobody flies: the player's own others, in a universe those of players who are
    /// away.
    pub parked: Vec<ParkedShip>,
    /// The civil traffic.
    pub traffic: Vec<SortieVessel>,
    /// Nobody can attack the ship: until it leaves the station or fires, in a universe until its
    /// player wants to fight.
    pub sheltered: bool,
    /// In a universe: the player wants to fight.
    pub armed: bool,
    /// They may stop it now.
    pub can_disarm: bool,
    /// Hardest contact with a station, m/s.
    pub bump_m_per_s: f64,
    /// The way to the port.
    pub approach: SortieApproach,
    /// The player as a person.
    pub foot: FootView,
    /// Pods and suits under way and at any hull, and the holes they have made.
    pub boats: Vec<foot::BoatView>,
    /// Seconds until the next pod or suit is ready.
    pub ready_s: f64,
    /// Others are inside the own ship or burn through its hull.
    pub intruders: bool,
    /// How far they have taken it, 0 to 1.
    pub losing: f64,
    /// The passage it is on; the sticks do nothing until it is over.
    pub passage: Option<PassageView>,
}

/// The orbit of the ship with its engines off.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct SortieOrbit {
    /// Height of the lowest point, m; negative when the path meets the ground.
    pub low_m: f64,
    /// Height of the highest point; nothing when the ship leaves the Earth.
    pub high_m: Option<f64>,
    /// Time once round, s.
    pub period_s: Option<f64>,
    /// Time to the lowest point, s.
    pub to_low_s: f64,
    /// Time to the highest point, s.
    pub to_high_s: Option<f64>,
    /// Lowest point.
    pub low_at: Vector,
    /// Highest point.
    pub high_at: Option<Vector>,
    /// The path from the ship on.
    pub points: Vec<Vector>,
    /// The path comes down into air that heats the ship.
    pub burns: bool,
}

/// Fixed numbers.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct SortieScene {
    /// Length of a step, s.
    pub step_s: f64,
    /// Radius of the Earth, m.
    pub earth_radius_m: f64,
    /// Radius of the Moon, m.
    pub moon_radius_m: f64,
    /// Radius of the station's orbit, m.
    pub orbit_radius_m: f64,
    /// Below this height there is no time-lapse, m.
    pub warp_floor_m: f64,
    /// The same at the Moon.
    pub moon_warp_floor_m: f64,
    /// An orbit that comes lower than this ends in the air, m.
    pub burn_height_m: f64,
    /// Largest offset for docking, m.
    pub offset_limit_m: f64,
    /// Every port, those of one station in the order of [`SortieView::berth`].
    pub ports: Vec<PortScene>,
    /// The small piers for the traffic.
    pub piers: Vec<PortScene>,
    /// The chambers of Tidewater's yard.
    pub yard: Vec<YardChamber>,
}

/// A chamber of the yard: an open box of struts, from the middle of the station, m.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct YardChamber {
    /// Middle.
    pub at: Vector,
    /// Half its size along each axis.
    pub half: Vector,
    /// What is built there; its nose points along x.
    pub model: Option<ShipModel>,
    /// How far that is, 0 to 1.
    pub done: f64,
}

/// Somewhere to make fast.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct PortScene {
    /// Where it is.
    pub station: SortieStation,
    /// From the centre of that station, in the station frame, m.
    pub at: Vector,
    /// Direction it points to, length 1.
    pub out: Vector,
}

/// Fixed numbers.
#[uniffi::export]
#[must_use]
pub fn sortie_scene() -> SortieScene {
    SortieScene {
        step_s: pilot::STEP.0,
        earth_radius_m: sim::constants::R_EARTH,
        moon_radius_m: sim::constants::R_MOON,
        orbit_radius_m: Body::Earth.orbit().0,
        warp_floor_m: Body::Earth.warp_floor().0,
        moon_warp_floor_m: Body::Moon.warp_floor().0,
        burn_height_m: core::BURN_HEIGHT.0,
        offset_limit_m: core::CLAMP_OFFSET.0,
        ports: Port::all()
            .map(|p| PortScene {
                station: p.station.into(),
                at: (p.place() - p.station.centre()).into(),
                out: p.axis().into(),
            })
            .collect(),
        piers: civil::piers()
            .map(|(station, n)| {
                let pier = station.pier(n);
                PortScene {
                    station: station.into(),
                    at: (pier.at - station.centre()).into(),
                    out: pier.out.into(),
                }
            })
            .collect(),
        yard: sim::station::YARD
            .iter()
            .map(|c| YardChamber {
                at: c.centre.into(),
                half: c.half.into(),
                model: c.work.map(|w| w.0.into()),
                done: c.work.map_or(0.0, |w| w.1),
            })
            .collect(),
    }
}

/// A flight at one moment.
#[derive(uniffi::Object)]
pub struct Sortie {
    state: State,
    school: Option<School>,
    hunt: Option<Stealth>,
    assault: Option<Assault>,
    /// What the player does in the docking task: only that decides what happens.
    tape: Option<Tape>,
    events: Vec<CombatEvent>,
    shots: Vec<sim::person::Shot>,
}

impl Sortie {
    pub(crate) const fn state(&self) -> &State {
        &self.state
    }

    /// The docking task knows no other way to change anything than [`Self::advance`].
    fn after(&self, change: impl FnOnce(&mut State)) -> Arc<Self> {
        let mut state = self.state.clone();
        if self.tape.is_none() {
            change(&mut state);
        }
        Arc::new(Self {
            state,
            school: self.school,
            hunt: self.hunt.clone(),
            assault: self.assault.clone(),
            tape: self.tape.clone(),
            events: Vec::new(),
            shots: Vec::new(),
        })
    }

    fn war(&self, begin: impl FnOnce(&mut State) -> Assault) -> Arc<Self> {
        let mut state = self.state.clone();
        let other = self.school.is_some() || self.hunt.is_some() || self.tape.is_some();
        let assault = if other || self.assault.is_some() {
            self.assault.clone()
        } else {
            Some(begin(&mut state))
        };
        Arc::new(Self {
            state,
            school: self.school,
            hunt: self.hunt.clone(),
            assault,
            tape: self.tape.clone(),
            events: Vec::new(),
            shots: Vec::new(),
        })
    }
}

#[uniffi::export]
impl Sortie {
    /// A new flight; the seed decides from where attacks come and how the traffic begins. The
    /// guided first flight is one with a Kestrel, whatever is asked for.
    #[uniffi::constructor]
    #[must_use]
    pub fn start(seed: u32, start: SortieStart, model: ShipModel) -> Arc<Self> {
        Arc::new(Self {
            state: match start {
                SortieStart::School => State::new(seed, core::Start::Docked(Port::HIGHWATCH)),
                SortieStart::Docked => State::alone(seed, model.into(), None),
                SortieStart::Approach => {
                    State::alone(seed, model.into(), Some(core::Start::Approach))
                }
                SortieStart::Raid => State::alone(seed, model.into(), Some(core::Start::Raid)),
            },
            school: (start == SortieStart::School).then(School::default),
            hunt: None,
            assault: None,
            tape: None,
            events: Vec::new(),
            shots: Vec::new(),
        })
    }

    /// The docking task of a day, counted from 1 January 1970.
    #[uniffi::constructor]
    #[must_use]
    pub fn trial(day: u32) -> Arc<Self> {
        Arc::new(Self {
            state: trial::task(day),
            school: None,
            hunt: None,
            assault: None,
            tape: Some(Tape::default()),
            events: Vec::new(),
            shots: Vec::new(),
        })
    }

    /// The stealth practice: unseen past hunters into the harbour of Carillon.
    #[uniffi::constructor]
    #[must_use]
    pub fn sneak(seed: u32, model: ShipModel, level: HuntLevel) -> Arc<Self> {
        let (state, hunt) = Stealth::begin(
            seed,
            model.into(),
            match level {
                HuntLevel::Calm => Level::Calm,
                HuntLevel::Alert => Level::Alert,
                HuntLevel::Alarm => Level::Alarm,
            },
        );
        Arc::new(Self {
            state,
            school: None,
            hunt: Some(hunt),
            assault: None,
            tape: None,
            events: Vec::new(),
            shots: Vec::new(),
        })
    }

    /// The same flight with waves of attackers from now on, the first after `first_s` seconds.
    /// Nothing changes in the first flight, the docking task and the stealth practice.
    #[must_use]
    pub fn assail(&self, skill: RoomSkill, first_s: f64) -> Arc<Self> {
        self.war(|s| Assault::begin(s, skill.into(), Seconds(first_s)))
    }

    /// The same with crippled ships to board, one after the other (E-064).
    #[must_use]
    pub fn raid(&self, skill: RoomSkill, first_s: f64) -> Arc<Self> {
        self.war(|s| Assault::begin_raid(s, skill.into(), Seconds(first_s)))
    }

    /// How the waves stand; nothing where there are none.
    #[must_use]
    pub fn waves(&self) -> Option<Waves> {
        self.assault.as_ref().map(|a| Waves {
            skill: a.skill.into(),
            wave: a.wave,
            held: a.held,
            pause_s: a.pause.max(0.0),
            raid: a.raid,
        })
    }

    /// Seconds flown in the docking task; nothing in any other flight.
    #[must_use]
    pub fn trial_time(&self) -> Option<f64> {
        self.tape.as_ref().map(|t| f64::from(t.steps()) * STEP.0)
    }

    /// Everything the player has done in the docking task, for [`replay_trial`].
    #[must_use]
    pub fn tape(&self) -> Vec<u8> {
        self.tape.as_ref().map(Tape::finish).unwrap_or_default()
    }

    /// The flight `steps` steps later, with the same input all the while.
    #[must_use]
    pub fn advance(
        &self,
        controls: CombatControls,
        rules: HelmRules,
        orders: SortieOrders,
        walk: FootWalk,
        steps: u32,
    ) -> Arc<Self> {
        let mut state = self.state.clone();
        let mut school = self.school;
        let mut hunt = self.hunt.clone();
        let mut assault = self.assault.clone();
        let mut tape = self.tape.clone();
        let mut events = Vec::new();
        let mut shots = Vec::new();
        let input = core::Input {
            controls: controls.into(),
            rules: rules.into(),
            orders: orders.into(),
            walk: walk.into(),
        };
        for _ in 0..steps {
            // A lost ship ends the flight alone, and the dock ends the task.
            let phase = state.flights[0].phase;
            let over = match phase {
                core::Phase::Lost(_) => true,
                core::Phase::Docked(_) => tape.is_some(),
                core::Phase::Free => false,
            };
            if !over {
                let input = tape.as_mut().map_or(input, |t| t.record(input));
                match (&mut hunt, &mut assault) {
                    (Some(h), _) => h.step(&mut state, input),
                    (_, Some(a)) => a.step(&mut state, input),
                    _ => state.step(&[input]),
                }
                events.extend(events_of(&state, 0));
                shots.extend_from_slice(&state.shots);
                if let Some(s) = &mut school {
                    s.follow(&mut state, input.rules.steering);
                }
            }
        }
        Arc::new(Self {
            state,
            school,
            hunt,
            assault,
            tape,
            events,
            shots,
        })
    }

    /// The flight up to `seconds` later in the time-lapse, engines off. Ends early where that
    /// is not allowed.
    #[must_use]
    pub fn coast(&self, seconds: f64) -> Arc<Self> {
        self.after(|s| {
            s.coast(Seconds(seconds));
        })
    }

    /// Opens the latches.
    #[must_use]
    pub fn undock(&self) -> Arc<Self> {
        self.after(|s| s.undock(0))
    }

    /// Chooses the station to dock at.
    #[must_use]
    pub fn aim_for(&self, station: SortieStation) -> Arc<Self> {
        self.after(|s| s.aim_for(0, station.into()))
    }

    /// The same flight on a real date: it tells where Sun, Earth and Moon stand.
    #[must_use]
    pub fn dated(&self, unix_s: f64) -> Arc<Self> {
        self.after(|s| s.date = unix_to_et(UnixTime(unix_s)))
    }

    /// Sun, stars and ground as they stand where the ship is.
    #[must_use]
    pub fn sky(&self) -> Option<crate::net::RoomSky> {
        crate::net::sky(self.state.body(0), self.state.date, self.state.time)
    }

    /// Brings the ship to a station at once, for testing.
    #[must_use]
    pub fn travel(&self, station: SortieStation) -> Arc<Self> {
        self.after(|s| s.travel(0, station.into()))
    }

    /// Asks a station for a port and heads for it.
    #[must_use]
    pub fn ask(&self, station: SortieStation) -> Arc<Self> {
        self.after(|s| s.ask(0, station.into()))
    }

    /// Goes over to another ship; only docked at Carillon.
    #[must_use]
    pub fn board(&self, model: ShipModel) -> Arc<Self> {
        self.after(|s| s.board(0, model.into()))
    }

    /// Calls attackers.
    #[must_use]
    pub fn call(&self, attack: SortieAttack) -> Arc<Self> {
        self.after(|s| {
            s.call(0, attack.into());
        })
    }

    /// Sends a guided missile after a drone.
    #[must_use]
    pub fn launch(&self, target: u32) -> Arc<Self> {
        self.after(|s| s.launch(0, target))
    }

    /// Goes over to another ship, in a pod with some of the crew or alone in a suit.
    #[must_use]
    pub fn go_over(&self, target: u32, pod: bool) -> Arc<Self> {
        self.after(|s| s.go_over(0, target, pod))
    }

    /// Tells the crew what to wear.
    #[must_use]
    pub fn dress(&self, gear: CrewGear) -> Arc<Self> {
        self.after(|s| s.dress(0, gear.into()))
    }

    /// Gives the crew something to bear more g.
    #[must_use]
    pub fn dose(&self) -> Arc<Self> {
        self.after(|s| s.dose(0))
    }

    /// Gets up from the helm.
    #[must_use]
    pub fn get_up(&self) -> Arc<Self> {
        self.after(|s| s.get_up(0))
    }

    /// Takes the helm again, standing beside it.
    #[must_use]
    pub fn sit_down(&self) -> Arc<Self> {
        self.after(|s| s.sit_down(0))
    }

    /// To the own helm from wherever one is, for testing.
    #[must_use]
    pub fn to_helm(&self) -> Arc<Self> {
        self.after(|s| s.to_helm(0))
    }

    /// The lift goes up or down.
    #[must_use]
    pub fn ride(&self, up: bool) -> Arc<Self> {
        self.after(|s| s.ride(0, up))
    }

    /// The cab around the player goes to the deck of this number, see [`crate::foot::CabRide`].
    #[must_use]
    pub fn ride_to(&self, deck: u8) -> Arc<Self> {
        self.after(|s| s.ride_to(0, deck))
    }

    /// Gets into the capsule beside the player, to this stop, see [`crate::foot::rail_stops`].
    #[must_use]
    pub fn get_in(&self, stop: u8) -> Arc<Self> {
        self.after(|s| s.get_in(0, stop))
    }

    /// The orbit of the ship as `points` + 1 places.
    #[must_use]
    pub fn orbit(&self, points: u32) -> SortieOrbit {
        orbit(&self.state, 0, points)
    }

    /// How far the guided first flight has come; nothing in any other flight.
    #[must_use]
    pub fn lesson(&self) -> Option<Lesson> {
        self.school.map(|s| Lesson {
            step: match s.step {
                Step::Undock => LessonStep::Undock,
                Step::Turn => LessonStep::Turn,
                Step::Thrust => LessonStep::Thrust,
                Step::Halt => LessonStep::Halt,
                Step::Shoot => LessonStep::Shoot,
                Step::Ask => LessonStep::Ask,
                Step::Dock => LessonStep::Dock,
                Step::Done => LessonStep::Done,
            },
            fast_m_per_s: s.fast.0,
            aim: (s.step == Step::Turn).then(|| s.aim.into()),
        })
    }

    /// How the stealth practice stands; nothing in any other flight.
    #[must_use]
    pub fn hunt(&self) -> Option<Hunt> {
        self.hunt.as_ref().map(|h| hunt_view(&self.state, h))
    }

    /// The scars of a ship, see [`CombatView::worn`].
    #[must_use]
    pub fn scars(&self, id: u32) -> Vec<ScarView> {
        combat::scars(&self.state.fight, id)
    }

    /// Everything there is to show.
    #[must_use]
    pub fn view(&self) -> SortieView {
        view(&self.state, 0, self.events.clone(), &self.shots)
    }
}

fn hunt_view(s: &State, h: &Stealth) -> Hunt {
    let own = s.fight.crafts[0].ship.r;
    let hunters = h.watches.iter().filter_map(|w| {
        let craft = s.fight.crafts.iter().find(|c| c.id == w.id && c.alive())?;
        Some(Hunter {
            id: w.id,
            mood: match w.mood {
                Mood::Calm => HunterMood::Calm,
                Mood::Curious => HunterMood::Curious,
                Mood::Hunting => HunterMood::Hunting,
            },
            notice: w.notice,
            sees: w.sees,
            sight_m: w.sight.0,
            distance_m: (craft.ship.r - own).norm(),
            guess: w
                .hint
                .map(|x| (s.by_wheel(Body::Earth, x.r, x.v).0 - own).into()),
        })
    });
    Hunt {
        level: match h.level {
            Level::Calm => HuntLevel::Calm,
            Level::Alert => HuntLevel::Alert,
            Level::Alarm => HuntLevel::Alarm,
        },
        hunters: hunters.collect(),
        found: h.found,
        done_s: h.done.map(|t| t.0),
        way_m: (s.station(Station::Carillon).0 - own).norm() - core::HARBOUR.0,
        harbour_m: core::HARBOUR.0,
        limit_m_per_s: stealth::HARBOUR_SPEED.0,
        brake: h.brakes(s),
    }
}

/// The orbit of ship `i`, or the way of the passage it is on.
pub(crate) fn orbit(s: &State, i: usize, points: u32) -> SortieOrbit {
    if let (Some(course), Some(began)) = (&s.flights[i].passage, s.universe) {
        let now = began + s.time;
        let way = course.line_in_flight(began, now, points);
        return passage::line(way, course.passage.arrive - now);
    }
    orbit_view(s.body(i), s.orbit(i, points))
}

/// The path of anything through a place with a velocity, both from the centre of a body and in
/// axes that do not turn, as `points` + 1 places.
#[uniffi::export]
#[must_use]
pub fn path_of(body: SortieBody, position: Vector, velocity: Vector, points: u32) -> SortieOrbit {
    let path = core::Orbit::of(body.into(), position.into(), velocity.into(), points);
    orbit_view(body.into(), path)
}

pub(crate) fn orbit_view(body: Body, o: core::Orbit) -> SortieOrbit {
    SortieOrbit {
        low_m: o.low.0,
        high_m: o.high.map(|x| x.0),
        period_s: o.period.map(|x| x.0),
        to_low_s: o.to_low.0,
        to_high_s: o.to_high.map(|x| x.0),
        low_at: o.low_at.into(),
        high_at: o.high_at.map(Into::into),
        points: o.points.into_iter().map(Into::into).collect(),
        // An escaping ship past its lowest point does not come back.
        burns: o.low.0 < body.orbit_floor().0 && (o.high.is_some() || o.to_low.0 > 0.0),
    }
}

/// What happened in the last step, seen from where [`view`] sees it.
pub(crate) fn events_of(s: &State, i: usize) -> impl Iterator<Item = CombatEvent> + '_ {
    let origin = s.flights[i].origin;
    combat::events_of(&s.fight).map(move |e| CombatEvent {
        at: (sim::Vec3::from(e.at) - origin).into(),
        ..e
    })
}

/// Everything there is to show for ship `i`.
pub(crate) fn view(
    s: &State,
    i: usize,
    events: Vec<CombatEvent>,
    shots: &[sim::person::Shot],
) -> SortieView {
    let flight = &s.flights[i];
    let craft = &s.fight.crafts[i];
    let ship = &craft.ship;
    let seen = s.seen(i);
    let a = pilot::approach(&s.local(i), flight.goal);
    let past = |at, half| Passing::from(s.sees(i, at, sim::Meters(half)));
    let body = s.body(i);
    let others = (0..seen.crafts.len()).filter(|&k| k != i && s.body(k) == body);
    let ships = others.map(|k| {
        let c = &seen.crafts[k];
        let there = &s.fight.crafts[k].ship;
        SortieShip {
            id: c.id,
            model: c.ship.class.into(),
            friend: c.team == craft.team,
            position: c.ship.r.into(),
            velocity: c.ship.v.into(),
            drift: s.drift(k, i, core::Reference::Auto).into(),
            passing: past((there.r, there.v), there.class.length() / 2.0),
            attitude: c.ship.attitude.into(),
            rate: c.ship.rate.into(),
            thrust: c.ship.thrust.into(),
            engine_m_per_s2: c.ship.engine,
            hull: c.ship.hull,
            phase: s.flights[k].phase.into(),
            sheltered: c.shelter,
            armed: c.armed,
            guns: combat::guns(&seen, k),
            damage: combat::damage(&c.ship),
            prize: c.prize,
            boarded: c.boarded != 0 && c.boarded == craft.team,
            can_board: s.can_board(i, c.id),
        }
    });
    let station = |x: Station| (s.station(x).0 - ship.r).into();
    let turn = s.station_attitude(body);
    let place = |r: sim::Vec3| (s.by_wheel(body, r, sim::Vec3::ZERO).0 - ship.r).into();
    let parked = s.parked.iter().filter(|p| p.port.station.body() == body);
    let parked = parked.map(|p| {
        let there = pilot::State::docked(p.class, p.port);
        ParkedShip {
            model: p.class.into(),
            position: place(there.r),
            attitude: turn.times(there.attitude).into(),
        }
    });
    let traffic = s.vessels.iter().filter(|x| x.body == body);
    let traffic = traffic.map(|x| SortieVessel {
        number: x.number.into(),
        id: Thing::Vessel(x.number).id(),
        hull: s.fight.vessel_hull(Thing::Vessel(x.number).id()),
        kind: x.kind.into(),
        name: x.name.to_owned(),
        position: place(x.r),
        velocity: turn.apply(x.v).into(),
        attitude: turn.times(x.attitude).into(),
        rate: x.rate.into(),
        engine_m_per_s2: x.engine,
        push_m_per_s2: x.push,
        docked: x.docked,
        length_m: x.kind.length(),
        from: x.way.0.map(Into::into),
        to: x.way.1.map(Into::into),
        passing: past(s.by_wheel(body, x.r, x.v), x.kind.length() / 2.0),
    });
    SortieView {
        model: ship.class.into(),
        parked: parked.collect(),
        traffic: traffic.collect(),
        ships: ships.collect(),
        sheltered: craft.shelter,
        armed: craft.armed,
        can_disarm: s.can_disarm(i),
        time_s: s.time.0,
        fight: {
            let fight = combat::view(&seen, i, events);
            let aim = fight.aim.filter(|_| s.may_fire(i));
            CombatView { aim, ..fight }
        },
        phase: flight.phase.into(),
        goal: flight.goal.station.into(),
        berth: flight.goal.berth.into(),
        docked_at: match flight.phase {
            core::Phase::Docked(port) => Some(port.station.into()),
            _ => None,
        },
        body: body.into(),
        position: (ship.r - body.centre()).into(),
        velocity: ship.v.into(),
        drift: s.drift(i, i, core::Reference::Auto).into(),
        carillon: station(Station::Carillon),
        highwatch: station(Station::Highwatch),
        longshore: station(Station::Longshore),
        tidewater: station(Station::Tidewater),
        passing_stations: Station::ALL
            .map(|x| Passing::from(s.sees_station(i, x)))
            .to_vec(),
        // Its port lies at its walls: there is danger as long as there is from the station.
        passing_goal: Passing {
            danger: Passing::from(s.sees_station(i, flight.goal.station)).danger,
            ..past(
                s.by_wheel(
                    flight.goal.station.body(),
                    flight.goal.place(),
                    sim::Vec3::ZERO,
                ),
                0.0,
            )
        },
        station_attitude: turn.into(),
        ring_rad: sim::station::ring_angle(s.ring_steps()).0,
        levels_rad: (0..sim::station::LEVELS.len())
            .map(|i| sim::station::level_angle(i, s.ring_steps()).0)
            .collect(),
        cylinder_rad: sim::station::cylinder_angle(s.ring_steps()).0,
        fields_rad: sim::station::field_angle(s.site(Body::Moon).sun).0,
        near_station: s.by_station(i, core::Reference::Auto),
        height_m: s.height(i).0,
        heat: flight.heat,
        warning: match flight.warning {
            core::Warning::None => SortieWarning::None,
            core::Warning::Avoiding => SortieWarning::Avoiding,
            core::Warning::Approach => SortieWarning::Approach,
            core::Warning::Brake => SortieWarning::Brake,
            core::Warning::Collision => SortieWarning::Collision,
        },
        clearance: match flight.clearance {
            core::Clearance::None => SortieClearance::None,
            core::Clearance::Asked(_) => SortieClearance::Asked,
            core::Clearance::Granted => SortieClearance::Granted,
            core::Clearance::Full => SortieClearance::Full,
        },
        can_ask: Station::ALL.map(|x| s.can_ask(i, x)).to_vec(),
        guided: s.is_guided(i),
        clamps: match (flight.phase, flight.grip) {
            (core::Phase::Docked(_), _) => 1.0,
            (_, Some(left)) => 1.0 - left.0 / core::CLAMP_TIME.0,
            _ => 0.0,
        },
        berthing: flight.berthing,
        fine: flight.fine,
        leaving: flight.leaving.is_some(),
        can_berth: s.can_berth(i),
        can_autopilot: s.can_autopilot(i),
        can_warp: s.can_warp(),
        threatened: s.fight.threatened(i),
        targets: s.targets(i),
        bump_m_per_s: flight.bump.0,
        approach: SortieApproach {
            distance_m: a.distance.0,
            closing_m_per_s: a.closing.0,
            right_m: a.right.0,
            up_m: a.up.0,
            angle_rad: a.angle.0,
            speed_ok: a.speed <= core::CLAMP_SPEED || flight.grip.is_some(),
            offset_ok: a.offset() <= core::CLAMP_OFFSET,
            angle_ok: a.angle <= core::CLAMP_ANGLE,
        },
        foot: foot::view(s, i, shots),
        boats: foot::boats(s, i, &seen),
        ready_s: flight.hangar,
        intruders: s.crafts_boarded(i),
        losing: flight.losing / sim::boarding::TAKING.0,
        passage: passage::view_of(s, i),
    }
}

/// The docking task of a day.
#[derive(Clone, Copy, Debug, uniffi::Record)]
pub struct TrialScene {
    /// The station to dock at.
    pub goal: SortieStation,
    /// How long the ship's own pilot takes, s.
    pub par_s: Option<f64>,
    /// Slower does not count, s.
    pub limit_s: f64,
}

/// The docking task of a day. Takes a few milliseconds: the ship's own pilot flies it.
#[uniffi::export]
#[must_use]
pub fn trial_scene(day: u32) -> TrialScene {
    TrialScene {
        goal: trial::goal(day).station.into(),
        par_s: trial::par(day).map(|t| t.0),
        limit_s: trial::LIMIT.0,
    }
}

/// Longest tape of a docking task that is looked at, bytes.
#[uniffi::export]
#[must_use]
pub fn longest_tape() -> u32 {
    u32::try_from(net::trial::LONGEST).unwrap_or(u32::MAX)
}

/// Flies a tape of the docking task again. The number of steps to the dock, nothing if it does
/// not count.
#[uniffi::export]
#[must_use]
pub fn replay_trial(day: u32, tape: Vec<u8>) -> Option<u32> {
    net::trial::replay(day, &tape)
}

/// A name fit to show to others.
#[uniffi::export]
#[must_use]
pub fn clean_name(name: String) -> String {
    net::message::clean(&name)
}
