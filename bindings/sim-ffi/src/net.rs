//! Bindings of the net logic (AP-27, E-043) and of the universe (AP-35, E-051). Translation only:
//! bytes, players and what they see. Unlike everything else here these two change in place; each
//! belongs to one connection or room.

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use net::book::Member;
use net::client::Client;
use net::host::Host;
use net::message::Refusal;
use sim::arena::{self, Mode, Order, Pilot, SEATS, Setup};
use sim::body::Body;
use sim::bots::Skill;
use sim::sortie::{Input, State};
use sim::time::{et_to_unix, unix_to_et};
use sim::trade::Deal;
use sim::trade::jobs::JobId;
use sim::units::{Et, Radians, Seconds, UnixTime};
use sim::universe::{Sky, lit};

use crate::combat::{self, CombatControls, CrewGear, HelmRules, ScarView};
use crate::foot::FootWalk;
use crate::passage::{self, PassageOffer};
use crate::pilot::{Quaternion, Vector};
use crate::sortie::{self, ShipModel, SortieOrbit, SortieOrders, SortieStation, SortieView};
use crate::trade::TradeWare;

/// Who fights whom.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum RoomMode {
    /// Everyone against everyone.
    Everyone,
    /// All players together against wave after wave.
    Together,
    /// Not a room but a universe: nobody fights, and every ship stays as it is.
    Universe,
}

/// How good computer opponents are.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum RoomSkill {
    /// For the first tries.
    Easy,
    /// Dodges and uses decoys.
    Medium,
    /// Leaves little to chance.
    Hard,
}

/// What the first player of a room chooses.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Record)]
pub struct RoomSetup {
    /// Who fights whom.
    pub mode: RoomMode,
    /// Computer opponents, for [`RoomMode::Everyone`].
    pub bots: u32,
    /// How good they are.
    pub skill: RoomSkill,
}

impl From<RoomSetup> for Setup {
    fn from(s: RoomSetup) -> Self {
        Self {
            mode: match s.mode {
                RoomMode::Everyone => Mode::Everyone,
                RoomMode::Together => Mode::Together,
                RoomMode::Universe => Mode::Universe,
            },
            bots: s.bots,
            skill: s.skill.into(),
        }
    }
}

impl From<RoomSkill> for Skill {
    fn from(s: RoomSkill) -> Self {
        match s {
            RoomSkill::Easy => Self::Easy,
            RoomSkill::Medium => Self::Medium,
            RoomSkill::Hard => Self::Hard,
        }
    }
}

impl From<Skill> for RoomSkill {
    fn from(s: Skill) -> Self {
        match s {
            Skill::Easy => Self::Easy,
            Skill::Medium => Self::Medium,
            Skill::Hard => Self::Hard,
        }
    }
}

impl From<Setup> for RoomSetup {
    fn from(s: Setup) -> Self {
        Self {
            mode: match s.mode {
                Mode::Everyone => RoomMode::Everyone,
                Mode::Together => RoomMode::Together,
                Mode::Universe => RoomMode::Universe,
            },
            bots: s.bots,
            skill: s.skill.into(),
        }
    }
}

/// Fixed numbers of the rooms.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct RoomScene {
    /// Players and host must have the same.
    pub version: u32,
    /// Most players.
    pub seats: u32,
    /// Most computer opponents.
    pub most_bots: u32,
    /// Longest name, characters.
    pub name_length: u32,
    /// Milliseconds between two calls of [`RoomHost::tick`].
    pub tick_ms: u32,
}

/// Fixed numbers of the rooms.
#[uniffi::export]
#[must_use]
pub fn room_scene() -> RoomScene {
    RoomScene {
        version: net::version(),
        seats: u32::try_from(SEATS).unwrap_or(u32::MAX),
        most_bots: arena::MOST_BOTS,
        name_length: u32::try_from(net::message::NAME).unwrap_or(u32::MAX),
        tick_ms: net::host::STEPS_PER_TICK * 1000 / 60,
    }
}

/// Something for one connection.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct RoomLetter {
    /// To whom.
    pub line: u32,
    /// What.
    pub bytes: Vec<u8>,
    /// Hang up afterwards.
    pub last: bool,
}

/// What is kept of a player of a universe: a text for the server to put away and to give back.
#[derive(Clone, Debug, PartialEq, Eq, uniffi::Record)]
pub struct Keepsake {
    /// Whose it is; a new one replaces the old one.
    pub id: String,
    /// See `docs/FORMATE.md`.
    pub text: String,
}

/// A room or a universe on the server.
#[derive(uniffi::Object)]
pub struct RoomHost(Mutex<Host>);

/// Nothing here panics while it holds the lock; if it did, going on is better than ending.
fn open<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

#[uniffi::export]
impl RoomHost {
    /// An empty room.
    #[uniffi::constructor]
    #[must_use]
    pub fn open(seed: u32) -> Arc<Self> {
        Arc::new(Self(Mutex::new(Host::new(seed))))
    }

    /// A universe right now, with everybody who belongs to it: the texts from
    /// [`RoomHost::saves`] in any order. What cannot be read is left out.
    #[uniffi::constructor]
    #[must_use]
    pub fn universe(seed: u32, unix_s: f64, kept: Vec<String>) -> Arc<Self> {
        let members = kept.iter().filter_map(|text| Member::decode(text));
        let now = unix_to_et(UnixTime(unix_s));
        Arc::new(Self(Mutex::new(Host::universe(
            seed,
            now,
            members.collect(),
        ))))
    }

    /// Takes what has to be kept of a universe since the last call: ask after every tick and
    /// every hang-up.
    #[must_use]
    pub fn saves(&self) -> Vec<Keepsake> {
        let members = open(&self.0).saves();
        let keep = |m: Member| Keepsake {
            text: m.encode(),
            id: m.id,
        };
        members.into_iter().map(keep).collect()
    }

    /// A message has come; `false`: nonsense, better hang up.
    #[must_use]
    pub fn receive(&self, line: u32, bytes: Vec<u8>) -> bool {
        open(&self.0).receive(line, &bytes)
    }

    /// A connection is gone.
    pub fn hang_up(&self, line: u32) {
        open(&self.0).hang_up(line);
    }

    /// The world goes on by one tick.
    pub fn tick(&self) {
        open(&self.0).tick();
    }

    /// Takes everything there is to send.
    #[must_use]
    pub fn letters(&self) -> Vec<RoomLetter> {
        let letters = open(&self.0).letters();
        letters
            .into_iter()
            .map(|l| RoomLetter {
                line: l.line,
                bytes: l.bytes,
                last: l.last,
            })
            .collect()
    }

    /// Those who are connected: [`Keepsake::id`] of each.
    #[must_use]
    pub fn present(&self) -> Vec<String> {
        open(&self.0).present()
    }

    /// Everybody who belongs to a universe as they are at this moment, for
    /// [`crate::glance::glance`]: texts like those from [`Self::saves`], but nothing has to be
    /// put away because of them.
    #[must_use]
    pub fn members(&self) -> Vec<String> {
        open(&self.0).members().iter().map(Member::encode).collect()
    }

    /// Nobody is connected.
    #[must_use]
    pub fn idle(&self) -> bool {
        open(&self.0).idle()
    }
}

/// Why a player cannot come in or stay.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum RoomRefusal {
    /// App and server are of different versions.
    Version,
    /// All seats are taken.
    Full,
    /// The same player has joined on another device.
    Elsewhere,
    /// There is no universe with this code.
    Unknown,
}

/// Who flies a ship.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum RoomPilot {
    /// A player.
    Player,
    /// The ship's computer, the player is not connected.
    Away,
    /// A computer opponent.
    Bot,
}

/// Somebody in the room.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct RoomEntry {
    /// Number of the ship.
    pub id: u32,
    /// Name; empty for computer opponents.
    pub name: String,
    /// Who flies.
    pub pilot: RoomPilot,
    /// Ships shot down.
    pub ships: u32,
    /// Drones shot down.
    pub drones: u32,
    /// Ships taken.
    pub taken: u32,
    /// Ships lost.
    pub lost: u32,
    /// What the player looks like, see [`RoomClient::look_like`].
    pub look: u8,
}

/// Somebody of a universe who is not there.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct AbsentPlayer {
    /// Name.
    pub name: String,
    /// The kind of ship.
    pub model: ShipModel,
    /// Where it is docked; unset on its way or on an orbit.
    pub docked_at: Option<SortieStation>,
    /// When the player was last there, Unix time in seconds.
    pub seen_unix_s: f64,
}

/// The sky around a flight that takes place at a date, in the axes of its positions.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct RoomSky {
    /// The date, Unix time in seconds.
    pub unix_s: f64,
    /// Direction to the Sun, length 1.
    pub sun: Vector,
    /// Turn from the stars (ecliptic of J2000, as in the catalogue) to the flight.
    pub stars: Quaternion,
    /// Turn from the ground (z to the North Pole, x to longitude 0 on the equator) to the
    /// flight.
    pub ground: Quaternion,
    /// From the middle of the Earth to that of the Moon, m; at the Moon the other way round.
    pub other: Vector,
    /// How that one is turned, like `ground`.
    pub other_ground: Quaternion,
}

pub(crate) fn sky(body: Body, began: Et, time: Seconds) -> Option<RoomSky> {
    let sky = Sky::seen(body, began, time).ok()?;
    Some(RoomSky {
        unix_s: et_to_unix(began + time).0,
        sun: sky.sun.into(),
        stars: sky.stars.into(),
        ground: sky.ground.into(),
        other: sky.other.into(),
        other_ground: sky.other_ground.into(),
    })
}

/// The sky at the beginning of a flight that belongs to no date, only to a light: it gets the
/// first one from `unix_s` on at which the Sun stands so high over Highwatch. Unset outside
/// 1800–2050.
#[uniffi::export]
#[must_use]
pub fn sky_for_light(unix_s: f64, sun_height_rad: f64) -> Option<RoomSky> {
    let began = lit(unix_to_et(UnixTime(unix_s)), Radians(sun_height_rad)).ok()?;
    sky(Body::Earth, began, Seconds::ZERO)
}

/// How it stands in the room.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct RoomView {
    /// Number of the own ship; unset until the host has said welcome.
    pub me: Option<u32>,
    /// The host does not want this player.
    pub refused: Option<RoomRefusal>,
    /// The own player may start all over.
    pub captain: bool,
    /// What is played.
    pub setup: RoomSetup,
    /// Everybody.
    pub entries: Vec<RoomEntry>,
    /// Who else belongs to the universe, the last to leave first.
    pub away: Vec<AbsentPlayer>,
    /// The wave that is on or was last.
    pub wave: u32,
    /// Most waves held out in one go.
    pub best: u32,
    /// Seconds to the next wave.
    pub pause_s: f64,
    /// Seconds until the own lost ship is back.
    pub back_s: f64,
    /// Seconds since the host was last heard.
    pub silent_s: f64,
    /// How far ahead of the host's last word the picture is, s.
    pub ahead_s: f64,
}

/// A player in a room or a universe.
#[derive(uniffi::Object)]
pub struct RoomClient(
    Mutex<Client>,
    /// What [`RoomClient::view`] has shown last.
    Mutex<Option<State>>,
);

impl RoomClient {
    /// Does something with what was shown last, and with the number of the own ship in it.
    pub(crate) fn with_shown<T>(&self, f: impl FnOnce(&State, usize) -> T) -> Option<T> {
        let s = open(&self.1);
        let s = s.as_ref()?;
        Some(f(s, s.fight.index(s.own)?))
    }
}

#[uniffi::export]
impl RoomClient {
    /// A player. The key is a secret of 8 to 40 characters that belongs to this device.
    #[uniffi::constructor]
    #[must_use]
    pub fn join(key: String, name: String, model: ShipModel, setup: RoomSetup) -> Arc<Self> {
        let client = Client::new(&key, &name, model.into(), setup.into());
        Arc::new(Self(Mutex::new(client), Mutex::default()))
    }

    /// A player of a universe. The key is the way to the own ship, on any device. `model` is for
    /// a new ship; `found` starts the universe if there is none yet, otherwise a mistyped code is
    /// told apart ([`RoomRefusal::Unknown`]).
    #[uniffi::constructor]
    #[must_use]
    pub fn universe(key: String, name: String, model: ShipModel, found: bool) -> Arc<Self> {
        let client = Client::universe(&key, &name, model.into(), found);
        Arc::new(Self(Mutex::new(client), Mutex::default()))
    }

    /// A connection is there, the first or a new one.
    pub fn connected(&self) {
        open(&self.0).connected();
    }

    /// Takes the messages to send.
    #[must_use]
    pub fn letters(&self) -> Vec<Vec<u8>> {
        open(&self.0).letters()
    }

    /// A message has come; `false`: nonsense.
    #[must_use]
    pub fn receive(&self, bytes: Vec<u8>) -> bool {
        open(&self.0).receive(&bytes)
    }

    /// Time goes on.
    pub fn advance(
        &self,
        seconds: f64,
        controls: CombatControls,
        rules: HelmRules,
        orders: SortieOrders,
        walk: FootWalk,
    ) {
        let input = Input {
            controls: controls.into(),
            rules: rules.into(),
            orders: orders.into(),
            walk: walk.into(),
        };
        open(&self.0).advance(Seconds(seconds), &input);
    }

    /// Time goes on, the player is there but not at the sticks yet: the ship's computer does what
    /// it does without them.
    pub fn rest(&self, seconds: f64) {
        open(&self.0).rest(Seconds(seconds));
    }

    /// Opens the latches.
    pub fn undock(&self) {
        open(&self.0).order(Order::Undock);
    }

    /// Chooses the station to dock at.
    pub fn aim_for(&self, station: SortieStation) {
        open(&self.0).order(Order::AimFor(station.into()));
    }

    /// Asks a station for a port and heads for it.
    pub fn ask(&self, station: SortieStation) {
        open(&self.0).order(Order::Ask(station.into()));
    }

    /// Another ship: at once when docked at Carillon, else after the next loss.
    pub fn board(&self, model: ShipModel) {
        open(&self.0).order(Order::Board(model.into()));
    }

    /// Sends a guided missile.
    pub fn launch(&self, target: u32) {
        open(&self.0).order(Order::Launch(target));
    }

    /// Goes over to another ship, in a pod with some of the crew or alone in a suit.
    pub fn go_over(&self, target: u32, pod: bool) {
        open(&self.0).order(Order::GoOver(target, pod));
    }

    /// Tells the crew what to wear.
    pub fn dress(&self, gear: CrewGear) {
        open(&self.0).order(Order::Dress(gear.into()));
    }

    /// Gives the crew something to bear more g.
    pub fn dose(&self) {
        open(&self.0).order(Order::Dose);
    }

    /// The player wants to fight, or no longer; in a universe only. Not as long as something is
    /// after the ship or sent by it.
    pub fn arm(&self, on: bool) {
        open(&self.0).order(Order::Arm(on));
    }

    /// Fills up and mends the ship; in a universe only.
    pub fn refit(&self) {
        open(&self.0).order(Order::Refit);
    }

    /// Takes a job from the board of the station where the ship is docked.
    pub fn take_job(&self, id: u32) {
        open(&self.0).deal(Deal::Take(JobId(id)));
    }

    /// Gives a job back.
    pub fn drop_job(&self, id: u32) {
        open(&self.0).deal(Deal::Drop(JobId(id)));
    }

    /// Fills up with something at the station, as far as the money goes.
    pub fn buy(&self, ware: TradeWare) {
        open(&self.0).deal(Deal::Buy(ware.into()));
    }

    /// Brings the ship to a station, for testing; in a universe only.
    pub fn travel(&self, station: SortieStation) {
        open(&self.0).order(Order::Travel(station.into()));
    }

    /// How the own ship could fly to a station of the other body from here, right now. Takes some
    /// milliseconds: ask when somebody is going to read it.
    #[must_use]
    pub fn offers(&self, goal: SortieStation) -> Vec<PassageOffer> {
        let c = open(&self.0);
        let Some((s, i)) = c.world().and_then(|s| Some((s, s.fight.index(s.own)?))) else {
            return Vec::new();
        };
        passage::offers(s, i, goal.into())
    }

    /// Leaves for a station of the other body as offered a moment ago.
    pub fn depart(&self, goal: SortieStation, offer: PassageOffer) {
        let et = |unix_s: f64| unix_to_et(UnixTime(unix_s));
        let times = (et(offer.ignition_unix_s), et(offer.arrive_unix_s));
        open(&self.0).order(Order::Depart(goal.into(), times, offer.push_m_per_s2));
    }

    /// Stays after all; only before the engine has ignited.
    pub fn call_off(&self) {
        open(&self.0).order(Order::CallOff);
    }

    /// Gets up from the helm.
    pub fn get_up(&self) {
        open(&self.0).order(Order::GetUp);
    }

    /// Takes the helm again, standing beside it.
    pub fn sit_down(&self) {
        open(&self.0).order(Order::SitDown);
    }

    /// To the own helm from wherever one is, for testing.
    pub fn to_helm(&self) {
        open(&self.0).order(Order::ToHelm);
    }

    /// The lift goes up or down.
    pub fn ride(&self, up: bool) {
        open(&self.0).order(Order::Ride(up));
    }

    /// The cab around the player goes to the deck of this number, see [`crate::foot::CabRide`].
    pub fn ride_to(&self, deck: u8) {
        open(&self.0).order(Order::RideTo(deck));
    }

    /// Gets into the capsule beside the player, to this stop, see [`crate::foot::rail_stops`].
    pub fn get_in(&self, stop: u8) {
        open(&self.0).order(Order::GetIn(stop));
    }

    /// What the others see of the player, from the next connection on: a number that means
    /// something to the app only.
    pub fn look_like(&self, look: u8) {
        open(&self.0).look = look;
    }

    /// Asks to start all over; only the captain is heard.
    pub fn restart(&self, setup: RoomSetup) {
        open(&self.0).restart(setup.into());
    }

    /// The flight as it is now, with everything that has happened since the last call. Unset
    /// until the host has told about it.
    #[must_use]
    pub fn view(&self) -> Option<SortieView> {
        let mut c = open(&self.0);
        let mut s = c.shown()?;
        let me = s.fight.index(s.own)?;
        s.fight.happenings = c.events();
        let events = sortie::events_of(&s, me).collect();
        let shots = c.shots();
        let view = sortie::view(&s, me, events, &shots);
        *open(&self.1) = Some(s);
        Some(view)
    }

    /// The scars of a ship, see [`crate::combat::CombatView::worn`].
    #[must_use]
    pub fn scars(&self, id: u32) -> Vec<ScarView> {
        let c = open(&self.0);
        c.world()
            .map(|s| combat::scars(&s.fight, id))
            .unwrap_or_default()
    }

    /// The orbit of the own ship as `points` + 1 places.
    #[must_use]
    pub fn orbit(&self, points: u32) -> Option<SortieOrbit> {
        let c = open(&self.0);
        let s = c.world()?;
        Some(sortie::orbit(s, s.fight.index(s.own)?, points))
    }

    /// The sky of a universe as it is now; unset in a room.
    #[must_use]
    pub fn sky(&self) -> Option<RoomSky> {
        let c = open(&self.0);
        let s = c.world()?;
        let began = s.universe?;
        sky(s.body(s.fight.index(s.own)?), began, s.time)
    }

    /// The own ship as the server is going to tell it to those outside, for
    /// [`crate::glance::glance`]; unset in a room.
    #[must_use]
    pub fn member(&self) -> Option<String> {
        open(&self.0).member().map(|m| m.encode())
    }

    /// How it stands in the room.
    #[must_use]
    pub fn room(&self) -> RoomView {
        let c = open(&self.0);
        let r = c.roster();
        let seen = c.seen();
        RoomView {
            me: c.id(),
            refused: c.refused().map(|r| match r {
                Refusal::Version => RoomRefusal::Version,
                Refusal::Full => RoomRefusal::Full,
                Refusal::Elsewhere => RoomRefusal::Elsewhere,
                Refusal::Unknown => RoomRefusal::Unknown,
            }),
            captain: c.id().is_some_and(|id| id == r.captain),
            setup: r.setup.into(),
            entries: r
                .entries
                .iter()
                .map(|e| RoomEntry {
                    id: e.id,
                    name: e.name.clone(),
                    pilot: match e.pilot {
                        Pilot::Player => RoomPilot::Player,
                        Pilot::Computer => RoomPilot::Away,
                        Pilot::Bot(_) => RoomPilot::Bot,
                    },
                    ships: e.ships,
                    drones: e.drones,
                    taken: e.taken,
                    lost: e.lost,
                    look: e.look,
                })
                .collect(),
            away: r
                .away
                .iter()
                .map(|a| AbsentPlayer {
                    name: a.name.clone(),
                    model: a.class.into(),
                    docked_at: a.port.map(|p| p.station.into()),
                    seen_unix_s: et_to_unix(a.seen).0,
                })
                .collect(),
            wave: seen.map_or(0, |s| s.wave),
            best: r.best,
            pause_s: seen.map_or(0.0, |s| s.pause),
            back_s: seen.map_or(0.0, |s| s.back),
            silent_s: c.silent().0,
            ahead_s: c.ahead().0,
        }
    }
}
