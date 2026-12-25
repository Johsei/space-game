//! Bindings of ships and stations from inside (E-055). Translation only.
//!
//! Places count in the axes of the ship or station somebody is in, see `sim::inside`: x to the
//! nose or to the port, y up.

use sim::inside::{self, Kind, Plan, What};
use sim::person::{Neighbour, Place, Walk};
use sim::sortie::State;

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

/// A round platform that goes up and down.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct PlanLift {
    /// Its middle, at any height.
    pub at: Vector,
    /// Radius, m.
    pub radius_m: f64,
    /// Heights of the floors where it stops, from the lowest up, m.
    pub stops_m: Vec<f64>,
}

/// Everything one has to know about the inside of a ship or station.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct FloorPlan {
    /// The floor.
    pub areas: Vec<PlanArea>,
    /// What stands on it.
    pub things: Vec<Furniture>,
    /// The way between decks.
    pub lift: Option<PlanLift>,
    /// The floor under the seat at the helm; on ships only.
    pub helm: Option<Vector>,
    /// The plan is the same this many times around the y axis; it shows the part around x.
    pub ways: u32,
    /// Distance of the port from the origin, m.
    pub port_m: f64,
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
        let thing = |t: &inside::Thing| Furniture {
            kind: t.what.into(),
            at: t.at.into(),
            half_x_m: t.half.0,
            half_z_m: t.half.1,
        };
        Self {
            areas: p.areas.iter().map(area).collect(),
            things: p.things.iter().map(thing).collect(),
            lift: p.lift.map(|l| PlanLift {
                at: l.at.into(),
                radius_m: l.radius,
                stops_m: l.stops.to_vec(),
            }),
            helm: p.helm.map(|h| h.at.into()),
            ways: p.ways.into(),
            port_m: p.port,
        }
    }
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

/// What somebody on foot wants.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct FootWalk {
    /// Forwards, -1..1 of the fastest run.
    pub ahead: f64,
    /// To the right, -1..1.
    pub aside: f64,
    /// Where they look, rad: 0 to the nose, growing to the left, as if no port had turned them.
    pub facing_rad: f64,
}

impl From<FootWalk> for Walk {
    fn from(w: FootWalk) -> Self {
        Self {
            ahead: w.ahead,
            aside: w.aside,
            facing: w.facing_rad,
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
    /// Something at p there is here at p turned about y by this, rad,
    pub angle_rad: f64,
    /// and moved by this, m.
    pub at: Vector,
}

/// Somebody else.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct NearPerson {
    /// The number of a player's ship, or of somebody who belongs to the station.
    pub id: u32,
    /// Belongs to the station.
    pub local: bool,
    /// Where their feet are, m.
    pub at: Vector,
    /// How they move, m/s.
    pub velocity: Vector,
    /// Where they look, rad.
    pub heading_rad: f64,
    /// At the helm.
    pub seated: bool,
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
    /// Close enough to the own seat to take it.
    pub can_sit: bool,
    /// The lift goes up from here.
    pub can_ride_up: bool,
    /// The lift goes down from here.
    pub can_ride_down: bool,
    /// On the lift, moving.
    pub riding: bool,
    /// Places in reach, the one where the player is first.
    pub places: Vec<NearPlace>,
    /// Everybody else in sight.
    pub people: Vec<NearPerson>,
    /// Origin of the place from the player's ship, in the axes of the flight, m.
    pub origin: Vector,
    /// Attitude of the place.
    pub attitude: Quaternion,
}

/// The player of ship `i` as a person.
pub(crate) fn view(s: &State, i: usize) -> FootView {
    let me = s.whereabouts(i);
    let own = &s.fight.crafts[i];
    let still = !me.seated && me.lift.is_none();
    let stop = |up| still && s.plan(me.place).is_some_and(|p| p.stop(me.r, up).is_some());
    let place = |n: Neighbour| {
        let (station, ship) = match n.place {
            Place::Station(x) => (Some(x.into()), None),
            Place::Ship(id) => (None, Some(id)),
        };
        let craft = ship.and_then(|id| s.fight.index(id));
        NearPlace {
            station,
            ship,
            model: craft.map(|k| s.fight.crafts[k].ship.class.into()),
            angle_rad: n.angle,
            at: n.at.into(),
        }
    };
    let people = s.people_near(i).into_iter().map(|p| NearPerson {
        id: p.who.unwrap_or_else(u32::from),
        local: p.who.is_err(),
        at: p.r.into(),
        velocity: p.v.into(),
        heading_rad: p.heading,
        seated: p.seated,
    });
    let home = (own.ship.r, own.ship.attitude);
    let (r, attitude) = s.axes_of(me.place).unwrap_or(home);
    FootView {
        seated: me.seated,
        at_home: me.place == Place::Ship(own.id),
        at: me.r.into(),
        velocity: me.v.into(),
        turned_rad: me.turned,
        can_sit: s.can_sit(i),
        can_ride_up: stop(true),
        can_ride_down: stop(false),
        riding: me.lift.is_some(),
        places: s.neighbours_of(i).into_iter().map(place).collect(),
        people: people.collect(),
        origin: (r - own.ship.r).into(),
        attitude: attitude.into(),
    }
}
