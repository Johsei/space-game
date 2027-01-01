//! Bindings of ships and stations from inside (E-055). Translation only.
//!
//! Places count in the axes of the ship or station somebody is in, see `sim::inside`: x to the
//! nose or to the port, y up.

use sim::boarding::{BURN, TAKING};
use sim::folk::{Doing, Role};
use sim::inside::{self, Kind, Plan, What};
use sim::person::{EYES, GUN_LOAD, MAGAZINE, Neighbour, Place, Shot, TALL, Walk, Who};
use sim::sortie::{State, Watch};

use crate::pilot::{Quaternion, Vector};
use crate::sortie::{ShipModel, SortieStation};

/// What an area is for; decides how it looks.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum RoomKind {
    /// The way through the port; ends at the port plane.
    Lock,
    /// A sliding door.
    Door,
    /// An opening without a door.
    Gap,
    /// A way with nothing in it.
    Corridor,
    /// A long way with windows.
    Gallery,
    /// Suits and tools beside a lock.
    Airlock,
    /// The bridge of a ship.
    Bridge,
    /// Where a lift stops.
    Lobby,
    /// Tables, something to eat.
    Mess,
    /// Bunks.
    Quarters,
    /// Sick bay.
    Clinic,
    /// Crates and machines.
    Hold,
    /// Where many ways of a station meet.
    Hall,
    /// Desks and screens of a station.
    Office,
    /// Green ground under an open sky, inside of a cylinder that turns.
    Park,
    /// Beds of vegetables under lamps.
    Garden,
}

/// A convex piece of floor: a strip, or a disc if both ends are the same.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct PlanArea {
    /// What it is for.
    pub kind: RoomKind,
    /// One end of its middle line, on the floor.
    pub start: Vector,
    /// The other end.
    pub end: Vector,
    /// Half its width, or its radius, m.
    pub half_m: f64,
    /// Height of the ceiling, m.
    pub high_m: f64,
}

/// Something that stands in the way.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum FurnitureKind {
    /// A round table with seats.
    Table,
    /// A long seat.
    Bench,
    /// Plants under a lamp.
    Planter,
    /// Freight, tied down.
    Crate,
    /// A desk with screens.
    Console,
    /// Two bunks one above the other.
    Bunk,
    /// A bar or kitchen.
    Counter,
    /// Suits behind glass.
    Suits,
    /// The Earth as a big hologram.
    Globe,
    /// Something the picture of the bridge already has.
    Fixed,
    /// A tree; only its trunk is in the way.
    Tree,
    /// The foot of a spoke of Tidewater's cylinder.
    Spoke,
    /// A house in the country of the cylinder.
    House,
    /// Open water, round.
    Water,
    /// A wall of the cab of a lift, see [`PlanShaft::walls`].
    Cab,
    /// A waiting cabin, see [`rail_stops`].
    Capsule,
}

/// A thing that stands on the floor.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct Furniture {
    /// What it is.
    pub kind: FurnitureKind,
    /// The middle of its foot.
    pub at: Vector,
    /// Half its length along x, or its radius, m.
    pub half_x_m: f64,
    /// Half its length along z, m; 0: it is round.
    pub half_z_m: f64,
}

/// A way up and down through several decks: a shaft with a ladder or a round platform, or the cab of a
/// ship's lift.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct PlanShaft {
    /// Its middle, at any height.
    pub at: Vector,
    /// Radius, m; of a cab half its width inside.
    pub radius_m: f64,
    /// Heights of the floors where it stops, from the lowest up, m.
    pub stops_m: Vec<f64>,
    /// Height at which its shaft ends, m: at the port of a ship.
    pub end_m: f64,
    /// The walls around a cab at each of its stops, five for each; its doors open to −x.
    pub walls: Vec<Furniture>,
    /// Half the width of its doors, m.
    pub door_m: f64,
}

/// Where boarders come through the hull of a ship (E-064).
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct PlanBreach {
    /// On the floor inside, at the wall.
    pub at: Vector,
    /// The wall is on this side: 1 or -1 along z.
    pub side: f64,
    /// The same place outside, on the hull, in the axes of the hull.
    pub skin: Vector,
}

/// Everything one has to know about the inside of a ship or station.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct FloorPlan {
    /// The floor.
    pub areas: Vec<PlanArea>,
    /// What stands on it.
    pub things: Vec<Furniture>,
    /// The ladder through all decks of a ship; it hangs at +z.
    pub ladder: Option<PlanShaft>,
    /// In a ship a cab, elsewhere an open platform.
    pub lift: Option<PlanShaft>,
    /// The foot of the seat at the helm, at the wall it lies on; on ships only.
    pub helm: Option<Vector>,
    /// Where one stands beside it.
    pub beside: Option<Vector>,
    /// The plan is the same this many times around the y axis; it shows the part around x.
    pub ways: u32,
    /// Distance of the port from the origin, m: along x in a station, at the top in a ship.
    pub port_m: f64,
    /// Decks one above the other with the main engine below them: a ship. The plan is in the axes of
    /// its decks, see [`decks`].
    pub tower: bool,
    /// Where boarders come in; on ships only.
    pub breaches: Vec<PlanBreach>,
}

impl From<Kind> for RoomKind {
    fn from(k: Kind) -> Self {
        match k {
            Kind::Lock => Self::Lock,
            Kind::Door => Self::Door,
            Kind::Gap => Self::Gap,
            Kind::Corridor => Self::Corridor,
            Kind::Gallery => Self::Gallery,
            Kind::Airlock => Self::Airlock,
            Kind::Bridge => Self::Bridge,
            Kind::Lobby => Self::Lobby,
            Kind::Mess => Self::Mess,
            Kind::Quarters => Self::Quarters,
            Kind::Clinic => Self::Clinic,
            Kind::Hold => Self::Hold,
            Kind::Hall => Self::Hall,
            Kind::Office => Self::Office,
            Kind::Park => Self::Park,
            Kind::Garden => Self::Garden,
        }
    }
}

impl From<What> for FurnitureKind {
    fn from(w: What) -> Self {
        match w {
            What::Table => Self::Table,
            What::Bench => Self::Bench,
            What::Planter => Self::Planter,
            What::Crate => Self::Crate,
            What::Console => Self::Console,
            What::Bunk => Self::Bunk,
            What::Counter => Self::Counter,
            What::Suits => Self::Suits,
            What::Globe => Self::Globe,
            What::Fixed => Self::Fixed,
            What::Tree => Self::Tree,
            What::Spoke => Self::Spoke,
            What::House => Self::House,
            What::Water => Self::Water,
            What::Cab => Self::Cab,
            What::Capsule => Self::Capsule,
        }
    }
}

impl From<inside::Thing> for Furniture {
    fn from(t: inside::Thing) -> Self {
        Self {
            kind: t.what.into(),
            at: t.at.into(),
            half_x_m: t.half.0,
            half_z_m: t.half.1,
        }
    }
}

impl From<&Plan> for FloorPlan {
    fn from(p: &Plan) -> Self {
        let area = |a: &inside::Area| PlanArea {
            kind: a.kind.into(),
            start: a.from.into(),
            end: a.to.into(),
            half_m: a.half,
            high_m: a.high,
        };
        let shaft = |l: inside::Shaft| {
            let stops = l.stops.iter().filter(|_| p.tower && p.lift == Some(l));
            PlanShaft {
                at: l.at.into(),
                radius_m: l.radius,
                stops_m: l.stops.to_vec(),
                end_m: l.end,
                walls: stops
                    .filter_map(|y| p.cab(*y))
                    .flatten()
                    .map(Into::into)
                    .collect(),
                door_m: inside::CAB_DOOR,
            }
        };
        Self {
            areas: p.areas.iter().map(area).collect(),
            things: p.things.iter().map(|t| (*t).into()).collect(),
            ladder: p.ladder.map(shaft),
            lift: p.lift.map(shaft),
            helm: p.helm.map(|h| h.at.into()),
            beside: p.helm.map(|h| h.beside.into()),
            ways: p.ways.into(),
            port_m: p.port,
            tower: p.tower,
            breaches: p
                .breaches
                .iter()
                .map(|b| PlanBreach {
                    at: b.at.into(),
                    side: b.side,
                    skin: b.skin.into(),
                })
                .collect(),
        }
    }
}

/// How the axes of a ship's decks lie in those of its hull: up is where the nose is.
#[uniffi::export]
#[must_use]
pub fn decks() -> Quaternion {
    inside::DECKS.into()
}

/// A class of ships from inside.
#[uniffi::export]
#[must_use]
pub fn ship_plan(model: ShipModel) -> FloorPlan {
    inside::ship(model.into()).into()
}

/// The parts of a station that do not turn, from inside.
#[uniffi::export]
#[must_use]
pub fn station_plan(station: SortieStation) -> FloorPlan {
    inside::station(station.into()).into()
}

/// Tidewater's cylinder from inside: the quarter one can walk through (AP-64). Its axes: x along the
/// axis of the station, y from the ground to it.
#[uniffi::export]
#[must_use]
pub fn quarter_plan() -> FloorPlan {
    (&sim::gateway::QUARTER).into()
}

/// What a plot of the country is.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum CountryGround {
    /// Grass with a few trees.
    Meadow,
    /// Houses around their gardens.
    Village,
    /// Trees, close together.
    Wood,
    /// Water, with trees at its shore.
    Lake,
    /// Fruit trees in rows.
    Orchard,
    /// Crops in strips.
    Field,
}

/// A way through the country: its middle is at `at_m` on one axis, and winds to both sides along the other
/// one, in arcs of half a wave, see `sim::country::Way::middle`.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct CountryWay {
    /// Around the axis of the cylinder (along z), or along it.
    pub around: bool,
    /// Its middle on the other axis, m.
    pub at_m: f64,
    /// How far it winds, m.
    pub sway_m: f64,
    /// Length of a wave, m.
    pub wave_m: f64,
    /// Half its width, m.
    pub half_m: f64,
}

/// The country in Tidewater's cylinder (E-068), in the axes of the quarter, unrolled.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct CountryScene {
    /// Once around, m.
    pub round_m: f64,
    /// How far from the middle one can walk along the axis, m.
    pub end_m: f64,
    /// Size of a plot along the axis, m …
    pub plot_x_m: f64,
    /// … and around it, m.
    pub plot_z_m: f64,
    /// Radius of the paved ground around the spokes, m.
    pub plaza_m: f64,
    /// Row by row, the first one from z = 0 on, each from the end at the docks on.
    pub plots: Vec<CountryGround>,
    /// Those around the axis first.
    pub ways: Vec<CountryWay>,
    /// Everything that stands there, but not what is in [`quarter_plan`].
    pub things: Vec<Furniture>,
}

/// The country in Tidewater's cylinder.
#[uniffi::export]
#[must_use]
pub fn country_scene() -> CountryScene {
    use sim::country::{self, Ground};
    let (columns, rows) = (country::WAYS.0 - 1, country::WAYS.1);
    let plot = |n: usize| match country::ground(n % columns, n / columns) {
        Ground::Meadow => CountryGround::Meadow,
        Ground::Village => CountryGround::Village,
        Ground::Wood => CountryGround::Wood,
        Ground::Lake => CountryGround::Lake,
        Ground::Orchard => CountryGround::Orchard,
        Ground::Field => CountryGround::Field,
    };
    let way = |w: country::Way| CountryWay {
        around: w.around,
        at_m: w.at,
        sway_m: w.sway,
        wave_m: w.wave,
        half_m: w.half,
    };
    let around = (0..country::WAYS.0).map(country::around);
    CountryScene {
        round_m: country::ROUND,
        end_m: country::END,
        plot_x_m: country::PLOT.0,
        plot_z_m: country::PLOT.1,
        plaza_m: country::PLAZA,
        plots: (0..columns * rows).map(plot).collect(),
        ways: around
            .chain((0..rows).map(country::along))
            .map(way)
            .collect(),
        things: country::COUNTRY.all().map(Into::into).collect(),
    }
}

/// How far it is from a place in the country to the edge of the nearest paved ground, m.
#[uniffi::export]
#[must_use]
pub fn country_off_way_m(x: f64, z: f64) -> f64 {
    sim::country::off_way(x, z)
}

/// The cylinder around the quarter.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct QuarterScene {
    /// From the ground to the axis, m.
    pub ground_m: f64,
    /// Where the cylinder ends, towards the docks and away from them, m along x.
    pub docks_end_m: f64,
    /// See [`QuarterScene::docks_end_m`].
    pub far_end_m: f64,
}

/// The cylinder around the quarter.
#[uniffi::export]
#[must_use]
pub fn quarter_scene() -> QuarterScene {
    let (from, to, _) = sim::station::CYLINDER;
    QuarterScene {
        ground_m: sim::gateway::GROUND,
        docks_end_m: (from - to) / 2.0,
        far_end_m: (to - from) / 2.0,
    }
}

/// Where one gets into a capsule on rails.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct RailStop {
    /// In the cylinder of Tidewater; else in the parts that do not turn.
    pub quarter: bool,
    /// Where one stands, m.
    pub foot: Vector,
    /// Middle of the cabin that waits there, m.
    pub waits: Vector,
}

/// A straight piece of the rail, m.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct RailPart {
    /// From here
    pub start: Vector,
    /// to here.
    pub end: Vector,
}

/// All stops of a station; empty if it has no rail. In Carillon two for every arm, first the one at the
/// lock; in Tidewater one for every hall with two berths, then hub, park and yard.
#[uniffi::export]
#[must_use]
pub fn rail_stops(station: SortieStation) -> Vec<RailStop> {
    let place = Place::Station(station.into());
    let all = (0..sim::rail::stops(place)).filter_map(|n| sim::rail::stop(place, n));
    all.map(|s| RailStop {
        quarter: s.place == Place::Quarter,
        foot: s.foot.into(),
        waits: s.waits.into(),
    })
    .collect()
}

/// How long a capsule takes from one stop to another, s; nothing if the rail does not lead there.
#[uniffi::export]
#[must_use]
pub fn rail_seconds(station: SortieStation, from: u8, to: u8) -> Option<f64> {
    let place = Place::Station(station.into());
    sim::rail::leads(place, from, to).then(|| sim::rail::lasts(place, from, to))
}

/// The rails of a station, or of the cylinder of Tidewater.
#[uniffi::export]
#[must_use]
pub fn rail_parts(station: SortieStation, quarter: bool) -> Vec<RailPart> {
    let place = if quarter {
        Place::Quarter
    } else {
        Place::Station(station.into())
    };
    let part = |(a, b): (sim::vec3::Vec3, sim::vec3::Vec3)| RailPart {
        start: a.into(),
        end: b.into(),
    };
    sim::rail::rails(place).into_iter().map(part).collect()
}

/// The cabin of somebody else on their way, see [`TripView`].
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct CabinView {
    /// Which way its seat looks, rad …
    pub course_rad: f64,
    /// … and the cabin itself.
    pub cabin_rad: f64,
    /// How far its doors are open, 0..1.
    pub open: f64,
}

/// The player in a cabin.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct TripView {
    /// Number of the stop where it ends.
    pub to: u8,
    /// Seconds until then, and how many it takes on the whole.
    pub left_s: f64,
    /// See [`TripView::left_s`].
    pub lasts_s: f64,
    /// Which way the seat looks, rad …
    pub course_rad: f64,
    /// … and the cabin around it, whose two ends are alike.
    pub cabin_rad: f64,
    /// How far its doors are open, 0..1.
    pub open: f64,
    /// How far the tunnel lies behind it, up to where it begins, and before it, to where it ends or meets
    /// another one, m; nothing on the way up or down.
    pub behind_m: Option<f64>,
    /// See [`TripView::behind_m`].
    pub ahead_m: Option<f64>,
}

/// What somebody on foot wants.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct FootWalk {
    /// Forwards, -1..1 of the fastest run.
    pub ahead: f64,
    /// To the right, -1..1.
    pub aside: f64,
    /// Where they look, rad: 0 to the nose, growing to the left, as if no port had turned them.
    pub facing_rad: f64,
    /// Where they look, up, rad.
    pub pitch_rad: f64,
    /// As fast as they can.
    pub sprint: bool,
    /// Off the floor.
    pub jump: bool,
    /// Bent down; adrift: hold on.
    pub duck: bool,
    /// The magnetic boots are switched off.
    pub loose: bool,
    /// The handgun is in the hand.
    pub armed: bool,
    /// It is before the eye.
    pub aim: bool,
    /// Pull the trigger.
    pub fire: bool,
    /// A new magazine.
    pub load: bool,
}

/// Fixed numbers about people on foot.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct FootScene {
    /// Rounds in a magazine.
    pub magazine: u32,
    /// Height of the eyes of somebody who stands, m,
    pub eyes_m: f64,
    /// and of somebody who has ducked.
    pub eyes_low_m: f64,
    /// Height of somebody who stands, m,
    pub tall_m: f64,
    /// and of somebody who has ducked.
    pub tall_low_m: f64,
    /// How long one has to hold a bridge to take the ship, s.
    pub taking_s: f64,
    /// Seconds from taking hold until a pod is through the hull,
    pub burn_pod_s: f64,
    /// and a suit.
    pub burn_suit_s: f64,
}

/// Fixed numbers about people on foot.
#[uniffi::export]
#[must_use]
pub fn foot_scene() -> FootScene {
    FootScene {
        magazine: MAGAZINE,
        eyes_m: EYES.0,
        eyes_low_m: EYES.1,
        tall_m: TALL.0,
        tall_low_m: TALL.1,
        taking_s: TAKING.0,
        burn_pod_s: BURN.0.0,
        burn_suit_s: BURN.1.0,
    }
}

impl From<FootWalk> for Walk {
    fn from(w: FootWalk) -> Self {
        Self {
            ahead: w.ahead,
            aside: w.aside,
            facing: w.facing_rad,
            pitch: w.pitch_rad,
            sprint: w.sprint,
            jump: w.jump,
            duck: w.duck,
            loose: w.loose,
            armed: w.armed,
            aim: w.aim,
            fire: w.fire,
            load: w.load,
        }
    }
}

/// A ship or station one can walk to, or the one where the player is.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct NearPlace {
    /// It is this station,
    pub station: Option<SortieStation>,
    /// or the ship with this number
    pub ship: Option<u32>,
    /// of this class.
    pub model: Option<ShipModel>,
    /// The cylinder of the station, not the parts that do not turn.
    pub quarter: bool,
    /// Something at p there is here at p turned by this
    pub turn: Quaternion,
    /// and moved by this, m.
    pub at: Vector,
}

/// What somebody does; decides how they look.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum PersonDoing {
    /// Stands or walks.
    Stand,
    /// Talks to somebody.
    Talk,
    /// Has both hands on something.
    Work,
    /// Has a cup in the hand.
    Drink,
    /// Looks at something.
    Look,
    /// Sits on a bench.
    Sit,
    /// The gun in the hand, ready.
    Guard,
    /// Aims at somebody.
    Aim,
    /// Hands up.
    Yield,
    /// Lies on the floor.
    Down,
    /// Holds tight with both hands: the ship throws everybody about.
    Brace,
}

impl From<Doing> for PersonDoing {
    fn from(d: Doing) -> Self {
        match d {
            Doing::Stand => Self::Stand,
            Doing::Talk => Self::Talk,
            Doing::Work => Self::Work,
            Doing::Drink => Self::Drink,
            Doing::Look => Self::Look,
            Doing::Sit => Self::Sit,
            Doing::Guard => Self::Guard,
            Doing::Aim => Self::Aim,
            Doing::Yield => Self::Yield,
            Doing::Down => Self::Down,
            Doing::Brace => Self::Brace,
        }
    }
}

/// Why somebody is there.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum PersonRole {
    /// The player of a ship.
    Player,
    /// Belongs to the station.
    Local,
    /// Belongs to the ship.
    Crew,
    /// Has come along to board it.
    Boarder,
}

/// Somebody else.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct NearPerson {
    /// The number of a player's ship; of everybody else a number of their own.
    pub id: u32,
    /// Why they are there.
    pub role: PersonRole,
    /// On the other side.
    pub foe: bool,
    /// What they do.
    pub doing: PersonDoing,
    /// Where their feet are, m.
    pub at: Vector,
    /// How they move, m/s.
    pub velocity: Vector,
    /// Where they look, rad.
    pub heading_rad: f64,
    /// The same up, rad.
    pub pitch_rad: f64,
    /// How high they are above the floor, m.
    pub up_m: f64,
    /// How far they have ducked, 0 to 1.
    pub low: f64,
    /// Health, 1 to 0.
    pub health: f64,
    /// They change the magazine.
    pub loading: bool,
    /// At the helm.
    pub seated: bool,
    /// They sit in a cabin of the rail; [`NearPerson::at`] is on its floor.
    pub rides: Option<CabinView>,
    /// They float or fall: [`NearPerson::at`] is 1 m below the middle of the body.
    pub adrift: bool,
    /// On the way with a lift: how far the doors of the cab are closed, 0 to 1.
    pub cab_shut: Option<f64>,
    /// On a ladder, and whether up.
    pub climbs_up: Option<bool>,
    /// How their place lies here; heading and pitch count in its axes.
    pub turn: Quaternion,
}

/// A shot with a handgun, seen from where [`FootView`] sees it.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct GunShot {
    /// From here, m,
    pub start: Vector,
    /// to here.
    pub end: Vector,
    /// Who fired, see [`NearPerson::id`]; for the player their own ship.
    pub by: u32,
    /// Whether that is a player.
    pub by_player: bool,
    /// The one who looks has fired.
    pub mine: bool,
    /// Somebody was hit.
    pub hit: bool,
    /// Who, as in `by`, and whether that is a player.
    pub victim: Option<u32>,
    /// See `victim`.
    pub victim_player: bool,
    /// The one who looks was hit.
    pub hit_me: bool,
    /// In the head.
    pub head: bool,
    /// They will not get up so soon.
    pub down: bool,
}

/// A pod or suit on its way to a hull, at it, or the hole it has made there.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct BoatView {
    /// Its number, the same as in flight.
    pub id: u32,
    /// The ship it came from.
    pub by: u32,
    /// It belongs to the player's side.
    pub friend: bool,
    /// The ship it holds on to or is after.
    pub on: u32,
    /// On its way; else it holds on.
    pub flying: bool,
    /// Its middle from the player's ship, in the axes of the flight, m.
    pub position: Vector,
    /// How it moves, like [`super::sortie::SortieShip::velocity`], m/s.
    pub velocity: Vector,
    /// How it lies: x to its bow, y up, z right.
    pub attitude: Quaternion,
    /// What its engines give towards the bow, share of the most; negative: backwards.
    pub push: f64,
    /// Which of [`FloorPlan::breaches`].
    pub hole: u32,
    /// A pod; else a suit.
    pub pod: bool,
    /// How far it has burnt through, 0 to 1; 1: the hole is open.
    pub burnt: f64,
}

/// The pod or suit in which the player is.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct RideView {
    /// Its number.
    pub id: u32,
    /// A pod; else a suit.
    pub pod: bool,
    /// The ship it is after.
    pub on: u32,
    /// How far away its hull is, m; 0 once it holds on to it.
    pub distance_m: f64,
    /// How fast it comes closer, m/s.
    pub closing_m_per_s: f64,
    /// How far it has burnt through, 0 to 1, once it holds on to the hull.
    pub burnt: Option<f64>,
}

/// What the ship does while its player is on foot.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum ShipWatch {
    /// The ship's computer looks after it by itself: it brakes or docks.
    Alone,
    /// Engines off, on the course it had.
    Coast,
    /// It goes on pushing as it did.
    Burn,
    /// It comes to rest, as it was told before.
    Stop,
}

/// How hard a ship may push for its crew to get up, m/s².
#[must_use]
#[uniffi::export]
pub fn standing_limit_m_per_s2() -> f64 {
    sim::helm::WALKING
}

/// The player as a person.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct FootView {
    /// At the helm of the own ship.
    pub seated: bool,
    /// On board of the own ship.
    pub at_home: bool,
    /// Where the feet are, m.
    pub at: Vector,
    /// How they move, m/s.
    pub velocity: Vector,
    /// What has to be added to [`FootWalk::facing_rad`] for the direction in this place, rad.
    pub turned_rad: f64,
    /// The same for [`FootWalk::pitch_rad`].
    pub tipped_rad: f64,
    /// Nothing holds the player: they float or fall. [`FootView::at`] is 1 m below the middle of the
    /// body.
    pub adrift: bool,
    /// Something to hold on to is in reach.
    pub in_reach: bool,
    /// What the player weighs, m/s²: to where a floor would have to be to stand on.
    pub weight: Vector,
    /// The boots hold because the weight does not.
    pub booted: bool,
    /// Seated, and the ship pushes gently enough to get up.
    pub can_stand: bool,
    /// What the ship goes on with.
    pub watch: ShipWatch,
    /// Close enough to the own seat to take it.
    pub can_sit: bool,
    /// A ladder or lift leads up from here, or farther up than one is on the way to.
    pub can_ride_up: bool,
    /// The same down.
    pub can_ride_down: bool,
    /// On the ladder or in the lift, moving.
    pub riding: bool,
    /// In the cab of a ship's lift.
    pub cab: Option<CabRide>,
    /// At the ladder or on it, not at the lift.
    pub at_ladder: bool,
    /// Climbing, and whether up.
    pub climbs_up: Option<bool>,
    /// Beside this stop of the rail, see [`rail_stops`].
    pub stop: Option<u8>,
    /// On the way in a capsule; [`FootView::at`] is 1 m below its middle.
    pub trip: Option<TripView>,
    /// How bright the day in the cylinder of Tidewater is, 0 to 1.
    pub daylight: f64,
    /// Places in reach, the one where the player is first.
    pub places: Vec<NearPlace>,
    /// Everybody else in sight.
    pub people: Vec<NearPerson>,
    /// Origin of the place from the player's ship, in the axes of the flight, m.
    pub origin: Vector,
    /// Attitude of the place.
    pub attitude: Quaternion,
    /// In a pod or suit on the way to another ship.
    pub ride: Option<RideView>,
    /// How high the soles are above the floor, m.
    pub up_m: f64,
    /// How far the player has ducked, 0 to 1.
    pub low: f64,
    /// Health, 1 to 0.
    pub health: f64,
    /// Seconds until the player wakes up at their own helm; 0 while they are awake.
    pub out_s: f64,
    /// One may use a gun here.
    pub may_shoot: bool,
    /// It is in the hand.
    pub armed: bool,
    /// It is before the eye.
    pub aimed: bool,
    /// Left in the magazine.
    pub rounds: u32,
    /// How far a new one is in, 0 to 1; unset while nobody changes it.
    pub loading: Option<f64>,
    /// How far a shot may be off now, one standard deviation, rad.
    pub spread_rad: f64,
    /// On board of a ship of the other side.
    pub on_foe: bool,
    /// How far the ship is taken, 0 to 1.
    pub taking: f64,
    /// Beside the helm of a ship of the other side: it is being taken unless somebody holds it.
    pub at_foe_helm: bool,
    /// Somebody of the other side still holds that bridge.
    pub held: bool,
    /// Shots since the last view.
    pub shots: Vec<GunShot>,
}

/// A deck at which a lift stops.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct CabDeck {
    /// Height of its floor in the axes of the plan, m.
    pub y_m: f64,
    /// What one finds there, without the ways to it.
    pub rooms: Vec<RoomKind>,
}

/// The cab around the player.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct CabRide {
    /// Where it stops, from the lowest up.
    pub decks: Vec<CabDeck>,
    /// The number of the one it goes to, until its doors are open there.
    pub goal: Option<u8>,
    /// How far its doors are closed, 0 to 1.
    pub shut: f64,
}

/// All pods and suits on their way or at a hull, and the holes they have made, for ship `i`. `seen`
/// is the fight as it sees it. From far away to the hull they are always in this one list, so that
/// nothing jumps in the picture.
pub(crate) fn boats(s: &State, i: usize, seen: &sim::combat::State) -> Vec<BoatView> {
    let burn = |pod: bool| if pod { BURN.0.0 } else { BURN.1.0 };
    let own = &s.fight.crafts[i];
    let home = (own.ship.r, own.ship.attitude);
    let flying = s.fight.missiles.iter().zip(&seen.missiles);
    let flying = flying.filter(|(m, _)| m.kind.manned()).map(|(m, there)| {
        let (r, attitude) = s.pod_axes(m.id).unwrap_or((m.r, home.1));
        let hole = |k: usize| sim::boarding::nearest_hole(&s.fight.crafts[k], m.r);
        BoatView {
            id: m.id,
            by: m.by,
            friend: m.team == own.team,
            on: m.after,
            flying: true,
            position: (r - home.0).into(),
            velocity: there.v.into(),
            attitude: attitude.into(),
            push: m.push / m.kind.make().burn * m.nose.dot(attitude.nose()),
            hole: s.fight.index(m.after).map_or(0, hole).into(),
            pod: m.kind == sim::combat::Kind::Pod,
            burnt: 0.0,
        }
    });
    let holding = s.boats.iter().filter_map(|b| {
        let (r, attitude) = s.pod_axes(b.id)?;
        Some(BoatView {
            id: b.id,
            by: b.by,
            friend: b.team == own.team,
            on: b.on,
            flying: false,
            position: (r - home.0).into(),
            velocity: seen.crafts[s.fight.index(b.on)?].ship.v.into(),
            attitude: attitude.into(),
            push: 0.0,
            hole: b.hole.into(),
            pod: b.pod,
            burnt: (1.0 - b.left / burn(b.pod)).clamp(0.0, 1.0),
        })
    });
    flying.chain(holding).collect()
}

fn ride(s: &State, i: usize) -> Option<RideView> {
    let Place::Pod(id) = s.flights[i].person.place else {
        return None;
    };
    if let Some(b) = s.boats.iter().find(|b| b.id == id) {
        let burn = if b.pod { BURN.0.0 } else { BURN.1.0 };
        return Some(RideView {
            id,
            pod: b.pod,
            on: b.on,
            distance_m: 0.0,
            closing_m_per_s: 0.0,
            burnt: Some((1.0 - b.left / burn).clamp(0.0, 1.0)),
        });
    }
    let m = s.fight.missiles.iter().find(|m| m.id == id)?;
    let c = &s.fight.crafts[s.fight.index(m.after)?];
    let hole = |n| sim::boarding::outside(c.ship.class, n).0;
    let far = |n| (c.ship.r + c.ship.attitude.apply(hole(n)) - m.r).norm();
    let to = c.ship.r - m.r;
    Some(RideView {
        id,
        pod: m.kind == sim::combat::Kind::Pod,
        on: m.after,
        distance_m: far(0).min(far(1)),
        closing_m_per_s: (m.v - c.ship.v).dot(to / to.norm().max(1e-6)),
        burnt: None,
    })
}

/// The player of ship `i` as a person, with the shots since the last view.
#[allow(clippy::too_many_lines)] // One field after the other
pub(crate) fn view(s: &State, i: usize, shots: &[Shot]) -> FootView {
    let me = s.whereabouts(i);
    let own = &s.fight.crafts[i];
    let still = !me.seated && me.lift.is_none();
    let ways = !me.seated && !me.adrift && me.trip.is_none();
    let stop = |up| ways && s.next_stop(&me, up).is_some();
    let plan = s.plan(me.place);
    let weight = s.felt_by(i);
    let place = |n: Neighbour| {
        let (station, ship) = match n.place {
            Place::Station(x) => (Some(x.into()), None),
            Place::Quarter => (Some(SortieStation::Tidewater), None),
            Place::Ship(id) => (None, Some(id)),
            Place::Pod(_) => (None, None),
        };
        let craft = ship.and_then(|id| s.fight.index(id));
        NearPlace {
            station,
            ship,
            quarter: n.place == Place::Quarter,
            model: craft.map(|k| s.fight.crafts[k].ship.class.into()),
            turn: n.turn.into(),
            at: n.at.into(),
        }
    };
    let people = s.people_near(i).into_iter().map(|p| {
        let (id, role) = match p.who {
            Who::Player(id) => (id, PersonRole::Player),
            Who::Folk(id) => {
                let role = s.folk.iter().find(|f| f.id == id).map(|f| f.role);
                let role = match role {
                    Some(Role::Crew) => PersonRole::Crew,
                    Some(Role::Boarder(_)) => PersonRole::Boarder,
                    _ => PersonRole::Local,
                };
                (id, role)
            }
        };
        let q = p.person;
        NearPerson {
            id,
            role,
            foe: p.team != 0 && p.team != own.team,
            doing: p.doing.into(),
            at: q.r.into(),
            velocity: q.v.into(),
            heading_rad: q.heading,
            pitch_rad: q.pitch,
            up_m: q.up,
            low: q.low,
            health: q.health,
            loading: q.gun.loading > 0.0,
            seated: q.seated,
            rides: q
                .trip
                .and_then(|t| sim::rail::seat(q.place, &t))
                .map(|s| CabinView {
                    course_rad: s.course,
                    cabin_rad: s.cabin,
                    open: s.open,
                }),
            adrift: q.adrift,
            cab_shut: (q.lift.is_some() && s.cab_of(&q).is_some()).then_some(q.shut),
            climbs_up: p.climbs,
            turn: p.turn.into(),
        }
    });
    let near = s.neighbours_of(i);
    let shots = shots.iter().filter_map(|x| {
        let n = near.iter().find(|n| n.place == x.place)?;
        let here = |p| (n.turn.apply(p) + n.at).into();
        let (by, by_player) = match x.by {
            Who::Player(id) => (id, true),
            Who::Folk(id) => (id, false),
        };
        Some(GunShot {
            start: here(x.from),
            end: here(x.to),
            by,
            by_player,
            mine: x.by == Who::Player(own.id),
            hit: x.hit.is_some(),
            victim: x.hit.map(|w| match w {
                Who::Player(id) | Who::Folk(id) => id,
            }),
            victim_player: matches!(x.hit, Some(Who::Player(_))),
            hit_me: x.hit == Some(Who::Player(own.id)),
            head: x.head,
            down: x.down,
        })
    });
    let aboard = match me.place {
        Place::Ship(id) => s.fight.index(id),
        _ => None,
    };
    let foe = |k: &usize| s.fight.crafts[*k].team != own.team;
    let helm = s.beside_helm(i).filter(foe);
    let home = (own.ship.r, own.ship.attitude);
    let (r, attitude) = s.axes_of(me.place).unwrap_or(home);
    FootView {
        seated: me.seated,
        at_home: me.place == Place::Ship(own.id),
        at: me.r.into(),
        velocity: me.v.into(),
        turned_rad: me.turned,
        tipped_rad: me.tipped,
        adrift: me.adrift,
        in_reach: s
            .plan(me.place)
            .is_some_and(|p| p.in_reach(me.r + sim::person::MIDDLE)),
        weight: weight.into(),
        booted: !me.seated && !me.adrift && !me.loose && weight.y > -sim::person::HEAVY,
        can_stand: s.can_get_up(i),
        watch: match s.flights[i].watch {
            Watch::Alone => ShipWatch::Alone,
            Watch::Coast => ShipWatch::Coast,
            Watch::Burn(_) => ShipWatch::Burn,
            Watch::Stop => ShipWatch::Stop,
        },
        can_sit: s.can_sit(i),
        can_ride_up: stop(true),
        can_ride_down: stop(false),
        riding: me.lift.is_some(),
        cab: s.cab_of(&me).map(|c| CabRide {
            decks: c
                .stops
                .iter()
                .map(|y| CabDeck {
                    y_m: *y,
                    rooms: plan.map_or(Vec::new(), |p| {
                        p.rooms_on(*y).into_iter().map(Into::into).collect()
                    }),
                })
                .collect(),
            goal: me
                .lift
                .and_then(|y| c.stops.iter().position(|s| (s - y).abs() < 0.1))
                .map(|n| n as u8),
            shut: if me.lift.is_some() { me.shut } else { 0.0 },
        }),
        at_ladder: ways && plan.is_some_and(|p| me.at_ladder(p)),
        climbs_up: plan.and_then(|p| me.climbs(p)),
        stop: (still && me.trip.is_none())
            .then(|| sim::rail::stop_at(me.place, me.r))
            .flatten(),
        trip: me.trip.map(|t| {
            let (seat, all) = (
                sim::rail::seat(me.place, &t),
                sim::rail::lasts(me.place, t.from, t.to),
            );
            TripView {
                to: t.to,
                left_s: all - t.gone,
                lasts_s: all,
                course_rad: seat.map_or(0.0, |s| s.course),
                cabin_rad: seat.map_or(0.0, |s| s.cabin),
                open: seat.map_or(1.0, |s| s.open),
                behind_m: seat.and_then(|s| s.along).map(|a| a.0),
                ahead_m: seat.and_then(|s| s.along).map(|a| a.1),
            }
        }),
        daylight: sim::gateway::daylight(s.date + s.time),
        places: near.iter().copied().map(place).collect(),
        people: people.collect(),
        origin: (r - own.ship.r).into(),
        attitude: attitude.into(),
        ride: ride(s, i),
        up_m: me.up,
        low: me.low,
        health: me.health,
        out_s: me.out,
        may_shoot: s.may_shoot(i),
        armed: me.gun.out,
        aimed: me.gun.aimed,
        rounds: me.gun.rounds,
        loading: (me.gun.loading > 0.0).then(|| 1.0 - me.gun.loading / GUN_LOAD),
        spread_rad: me.spread(),
        on_foe: aboard.filter(foe).is_some(),
        taking: s.flights[i].holding / TAKING.0,
        at_foe_helm: helm.is_some(),
        held: helm.is_some_and(|k| s.bridge_held(s.fight.crafts[k].id, own.team)),
        shots: shots.collect(),
    }
}
