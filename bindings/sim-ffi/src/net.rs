//! Bindings of the net logic (AP-27, E-043). Translation only: bytes, players and what they see.
//! Unlike everything else here these two change in place; each belongs to one connection or
//! room.

use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use net::client::Client;
use net::host::Host;
use net::message::Refusal;
use sim::arena::{self, Mode, Order, Pilot, SEATS, Setup};
use sim::bots::Skill;
use sim::sortie::Input;
use sim::units::Seconds;

use crate::combat::{CombatControls, HelmRules};
use crate::sortie::{self, ShipModel, SortieOrbit, SortieOrders, SortieStation, SortieView};

/// Who fights whom.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum RoomMode {
    /// Everyone against everyone.
    Everyone,
    /// All players together against wave after wave.
    Together,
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
            },
            bots: s.bots,
            skill: match s.skill {
                RoomSkill::Easy => Skill::Easy,
                RoomSkill::Medium => Skill::Medium,
                RoomSkill::Hard => Skill::Hard,
            },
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

/// A room on the server.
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
    /// Ships lost.
    pub lost: u32,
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

/// A player in a room.
#[derive(uniffi::Object)]
pub struct RoomClient(Mutex<Client>);

#[uniffi::export]
impl RoomClient {
    /// A player. The key is a secret of 8 to 40 characters that belongs to this device.
    #[uniffi::constructor]
    #[must_use]
    pub fn join(key: String, name: String, model: ShipModel, setup: RoomSetup) -> Arc<Self> {
        Arc::new(Self(Mutex::new(Client::new(
            &key,
            &name,
            model.into(),
            setup.into(),
        ))))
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
    ) {
        let input = Input {
            controls: controls.into(),
            rules: rules.into(),
            orders: orders.into(),
        };
        open(&self.0).advance(Seconds(seconds), &input);
    }

    /// Opens the latches.
    pub fn undock(&self) {
        open(&self.0).order(Order::Undock);
    }

    /// Chooses the station to dock at.
    pub fn aim_for(&self, station: SortieStation) {
        open(&self.0).order(Order::AimFor(station.into()));
    }

    /// Another ship: at once when docked at Carillon, else after the next loss.
    pub fn board(&self, model: ShipModel) {
        open(&self.0).order(Order::Board(model.into()));
    }

    /// Sends a guided missile.
    pub fn launch(&self, target: u32) {
        open(&self.0).order(Order::Launch(target));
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
        Some(sortie::view(&s, me, events))
    }

    /// The orbit of the own ship as `points` + 1 places.
    #[must_use]
    pub fn orbit(&self, points: u32) -> Option<SortieOrbit> {
        let c = open(&self.0);
        let s = c.world()?;
        Some(sortie::orbit(s, s.fight.index(s.own)?, points))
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
                    lost: e.lost,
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
