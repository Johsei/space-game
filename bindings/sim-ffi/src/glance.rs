//! A universe seen from outside (AP-35, E-051): what the start page and the map show of it
//! without taking part. Translation only.

use net::book::{Member, identity};
use sim::helm::{self, TANK};
use sim::sortie::Orbit;
use sim::station::{LEVELS, Station, level_angle, ring_angle};
use sim::time::{et_to_unix, unix_to_et};
use sim::units::UnixTime;
use sim::universe::{Seen, Whereabouts, station_on_map};

use crate::pilot::{Quaternion, Vector};
use crate::sortie::{ShipModel, SortieOrbit, SortieStation, orbit_view};

/// Something on the map: from the centre of the Earth, in the axes of the 3D view.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct MapPlace {
    /// Place, m.
    pub position: Vector,
    /// Velocity, m/s.
    pub velocity: Vector,
    /// How it is turned: of ships from the axes of the body, of stations from the station frame.
    pub attitude: Quaternion,
}

impl From<Seen> for MapPlace {
    fn from(s: Seen) -> Self {
        Self {
            position: s.r.into(),
            velocity: s.v.into(),
            attitude: s.attitude.into(),
        }
    }
}

/// A ship of a universe.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct ShipGlance {
    /// Whose it is.
    pub name: String,
    /// It belongs to whoever asks.
    pub own: bool,
    /// Its player is flying it.
    pub there: bool,
    /// When the player was last there, Unix time in seconds.
    pub seen_unix_s: f64,
    /// The kind of ship.
    pub model: ShipModel,
    /// Hull left, 1 to 0.
    pub hull: f64,
    /// Fuel left, share of a full tank.
    pub fuel: f64,
    /// Change of velocity it is good for in the main engine, m/s.
    pub reserve_m_per_s: f64,
    /// Guided missiles left in the tubes, and besides them.
    pub tubes_left: u32,
    /// See above.
    pub stock: u32,
    /// Decoys left.
    pub decoys_left: u32,
    /// Ships lost so far.
    pub lost: u32,
    /// The station it is docked at; unset under way.
    pub docked_at: Option<SortieStation>,
    /// Which of its ports, from 0.
    pub berth: u32,
    /// Where it is.
    pub place: MapPlace,
    /// Height above the ground, m.
    pub height_m: f64,
    /// Latitude of the ground below, rad, north is positive.
    pub latitude_rad: f64,
    /// Longitude of the ground below, rad, east is positive.
    pub longitude_rad: f64,
    /// Its orbit, in the axes of [`MapPlace`].
    pub orbit: SortieOrbit,
}

/// A universe at a moment.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct UniverseGlance {
    /// Every ship, in the order given.
    pub ships: Vec<ShipGlance>,
    /// The main station.
    pub carillon: MapPlace,
    /// The watch post.
    pub highwatch: MapPlace,
    /// The freight depot.
    pub longshore: MapPlace,
    /// How far Highwatch's ring has turned, rad.
    pub ring_rad: f64,
    /// How far Carillon's levels have turned, from the top, rad.
    pub levels_rad: Vec<f64>,
}

/// Steps since midnight, UTC. Every flight counts from its own beginning, so ring and levels
/// stand somewhere else there; nobody sees both at once.
#[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)] // a day at most
fn steps(unix_s: f64) -> u32 {
    const DAY: u64 = 86_400 * 60;
    ((unix_s / sim::pilot::STEP.0) as u64 % DAY) as u32
}

/// How a universe is at a date, from what the server has told about it at any time before:
/// [`crate::net::RoomHost::members`] or [`crate::net::Keepsake::text`] and who was there. `key` is
/// the secret of whoever asks; orbits come as `points` + 1 places. What cannot be read is left
/// out.
#[uniffi::export]
#[must_use]
#[allow(clippy::needless_pass_by_value)] // the interface wants it so
pub fn glance(
    kept: Vec<String>,
    there: Vec<String>,
    key: String,
    unix_s: f64,
    points: u32,
) -> UniverseGlance {
    let now = unix_to_et(UnixTime(unix_s));
    let me = identity(&key);
    let ship = |m: Member| {
        let ship = m.ship.by(now);
        let at = ship.on_map();
        let (latitude, longitude) = at.below(now);
        let port = match ship.place {
            Whereabouts::Docked(port) => Some(port),
            Whereabouts::Free { .. } => None,
        };
        ShipGlance {
            own: m.id == me,
            there: there.contains(&m.id),
            name: m.name,
            seen_unix_s: et_to_unix(m.seen).0,
            model: ship.class.into(),
            hull: ship.hull,
            fuel: ship.fuel.0 / TANK.0,
            reserve_m_per_s: helm::reserve(ship.fuel).0,
            tubes_left: ship.tubes,
            stock: ship.stock,
            decoys_left: ship.decoys,
            lost: ship.lost,
            docked_at: port.map(|p| p.station.into()),
            berth: port.map_or(0, |p| p.berth.into()),
            place: at.into(),
            height_m: at.height().0,
            latitude_rad: latitude.0,
            longitude_rad: longitude.0,
            orbit: orbit_view(Orbit::of(at.r, at.v, points)),
        }
    };
    let station = |s: Station| station_on_map(s, now).into();
    UniverseGlance {
        ships: kept
            .iter()
            .filter_map(|text| Member::decode(text).map(ship))
            .collect(),
        carillon: station(Station::Carillon),
        highwatch: station(Station::Highwatch),
        longshore: station(Station::Longshore),
        ring_rad: ring_angle(steps(unix_s)).0,
        levels_rad: (0..LEVELS.len())
            .map(|i| level_angle(i, steps(unix_s)).0)
            .collect(),
    }
}

/// What [`glance`] needs of somebody who has a ship but has not been on board yet: until then the
/// server knows nothing of them.
#[uniffi::export]
#[must_use]
#[allow(clippy::needless_pass_by_value)] // the interface wants it so
pub fn new_member(key: String, name: String, model: ShipModel, unix_s: f64) -> String {
    let now = unix_to_et(UnixTime(unix_s));
    Member::new(&identity(&key), &name, model.into(), now).encode()
}
