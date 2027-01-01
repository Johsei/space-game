//! Bindings of moving bodies (AP-88). Translation only.

use std::collections::HashMap;
use std::sync::{Arc, Mutex, MutexGuard, PoisonError};

use sim::limbs::{Build, POINTS};
use sim::person::Who;
use sim::sortie::State;
use sim::troupe::Troupe as Core;

use crate::net::RoomClient;
use crate::pilot::Vector;
use crate::sortie::Sortie;

/// Numbers for each body in the answers of [`Troupe`], see [`body_row`].
const ROW: usize = 5 + 3 * POINTS;

#[derive(Default)]
struct Bodies {
    core: Core,
    men: HashMap<(bool, u32), bool>,
}

/// The bodies of everybody around a player on foot. They go on from picture to picture beside the flight and change
/// nothing in it.
#[derive(Default, uniffi::Object)]
pub struct Troupe(Mutex<Bodies>);

/// How many numbers there are for each body: whether it is a player's (1 or 0), its number ([`crate::foot::NearPerson`]), where
/// the face looks, rad, whether nobody is at home (1 or 0), how often a foot has come down so far, then x, y, z of every joint from the feet, m: to the left of the
/// face, up, ahead. The joints: hips, between the shoulders, head; then left and right shoulder, elbow, wrist, hip, knee, ankle,
/// ball of the foot.
#[uniffi::export]
#[must_use]
pub fn body_row() -> u32 {
    ROW as u32
}

impl Troupe {
    fn open(&self) -> MutexGuard<'_, Bodies> {
        self.0.lock().unwrap_or_else(PoisonError::into_inner)
    }

    fn go(&self, state: &State, i: usize, seconds: f64) -> Vec<f64> {
        let mut all = self.open();
        let Bodies { core, men } = &mut *all;
        let build = |who| {
            let key = key(who);
            if men.get(&key) == Some(&true) {
                Build::MAN
            } else {
                Build::WOMAN
            }
        };
        let mut out = Vec::new();
        for p in core.step(seconds.clamp(0.0, 0.1), state, i, build) {
            let (player, id) = key(p.who);
            out.extend([
                f64::from(u8::from(player)),
                f64::from(id),
                p.face,
                f64::from(u8::from(p.limp)),
                f64::from(p.steps),
            ]);
            out.extend(p.joints.iter().flat_map(|q| [q.x, q.y, q.z]));
        }
        out
    }
}

const fn key(who: Who) -> (bool, u32) {
    match who {
        Who::Player(id) => (true, id),
        Who::Folk(id) => (false, id),
    }
}

const fn who(player: bool, id: u32) -> Who {
    if player {
        Who::Player(id)
    } else {
        Who::Folk(id)
    }
}

#[uniffi::export]
impl Troupe {
    /// Nobody yet.
    #[uniffi::constructor]
    #[must_use]
    pub fn new() -> Arc<Self> {
        Arc::default()
    }

    /// Goes on by `seconds` to where everybody is in a flight, and answers how they hold themselves, see [`body_row`]; the own
    /// body among them. Whoever sits or rides is left out.
    #[must_use]
    pub fn follow(&self, flight: Arc<Sortie>, seconds: f64) -> Vec<f64> {
        self.go(flight.state(), 0, seconds)
    }

    /// The same for a room or a universe.
    #[must_use]
    pub fn follow_room(&self, room: Arc<RoomClient>, seconds: f64) -> Vec<f64> {
        room.with_shown(|s, i| self.go(s, i, seconds))
            .unwrap_or_default()
    }

    /// Says how somebody is built.
    pub fn build(&self, player: bool, id: u32, man: bool) {
        self.open().men.insert((player, id), man);
    }

    /// A shot has met somebody, from here to there as [`crate::foot::GunShot`] tells.
    pub fn shot(&self, player: bool, id: u32, start: Vector, end: Vector) {
        self.open()
            .core
            .shot(who(player, id), start.into(), end.into());
    }
}
