//! The player as a person (E-055): at the helm, or on foot in a ship or station.
//!
//! Everybody who flies a ship is one person. A person belongs to a *place*, the ship or station
//! they are in, and everything about them counts in its axes, see [`crate::inside`]: whoever stands
//! in a ship moves with it without anybody calculating that. Through a port that is docked one
//! walks from one place into the other, also onto the ships of other players.
//!
//! Everybody has a handgun and two hands to use it (E-064): one runs, jumps and ducks behind what
//! stands around, and whoever is hit too often wakes up at their own helm.
//!
//! **On their feet or adrift** (AP-60). What pulls at somebody says [`crate::weight`]. While the ship
//! pushes there is a floor to stand on like at home. Without weight the soles hold: everybody has
//! magnetic boots that switch themselves on where nothing else keeps one on the floor. They bear
//! [`BOOTS`] and can be switched off. Whoever they cannot hold, or who jumps, is *adrift*: they
//! float on until they reach a wall, pull themselves along whatever is in reach, push off, or use the
//! small gas jet of their suit, so that nobody ever hangs in the middle of a hall. On a floor that is
//! near enough the boots catch them again.
//!
//! **Simplifications**: whoever floats keeps their head towards the ceiling, only the body lies the way
//! they look; hands bear any motion up to [`HANDS`]; the computer's people never let go of the floor
//! and hold tight when the boots would not do ([`crate::folk::Doing::Brace`]).
//!
//! While nobody sits at the helm the ship's computer flies as if the player were away
//! ([`State::unattended`]). Nobody is ever stranded: if the ship one is on is lost or leaves the
//! world, one is back at one's own helm.

use crate::constants::{G0, PI};
use crate::folk::Doing;
use crate::gateway::{self, RING_GATE};
use crate::helm::WALKING;
use crate::inside::{BODY, DECKS, DOOR_OPENS, Joint, Plan, Shaft, ship, station};
use crate::pilot::{Attitude, Port, STEP, Station};
use crate::rail::{self, Trip};
use crate::sortie::{Phase, State};
use crate::station::spoke;
use crate::vec3::Vec3;
use crate::weight::Motion;

/// Speed with the stick at its end, m/s …
pub const RUN: f64 = 4.2;
/// … when one runs as fast as one can, only ahead, …
pub const SPRINT: f64 = 6.2;
/// … bent down, …
pub const DUCKED: f64 = 1.9;
/// … and with the gun before the eye.
pub const AIMED: f64 = 2.3;
/// How quickly the feet follow the wish, 1/s; in the air a tenth of that.
const GRIP: f64 = 9.0;
/// Speed of the lifts, m/s, and how they gain and lose it, m/s². Like a quick one in a high house:
/// anything more, and knees give way.
const LIFT: (f64, f64) = (3.5, 1.4);
/// Before their stop they come to rest the slower the nearer they are, 1/s.
const LEVEL: f64 = 3.0;
/// How long the doors of a cab take to close before it moves, and to open after it, s.
const CAB_DOORS: (f64, f64) = (1.1, 0.9);
/// The same for somebody on a ladder who weighs what they weigh at home or less, and the speed of those
/// who weigh nothing and only pull.
const CLIMB: (f64, f64, f64) = (1.3, 5.0, 2.0);
/// People farther away than this are not in sight, m.
const SIGHT: f64 = 60.0;
/// From this far one can take the seat at the helm, m: from where one stands after getting up, and
/// for somebody adrift from the seat itself.
pub const SEAT_REACH: (f64, f64) = (1.4, 2.2);

/// Speed of a jump, m/s.
const JUMP: f64 = 3.1;
/// How fast somebody leaves the floor who jumps where nothing pulls them back, m/s.
const LEAP: f64 = 1.8;
/// Below this much weight nobody is held down by it, m/s².
pub const HEAVY: f64 = 0.15 * G0;
/// What magnetic boots bear, up and to the side, m/s²: standing, and walking, when only one sole
/// holds at a time.
pub const BOOTS: (f64, f64) = (0.5 * G0, 0.25 * G0);
/// Friction of the soles for every bit of weight.
const FRICTION: f64 = 0.6;
/// With this they pull somebody down who has stepped off something, m/s².
const TUG: f64 = 3.0;
/// Speed on magnetic boots, m/s, and as fast as one can.
pub const STRIDE: (f64, f64) = (2.6, 3.4);
/// How fast one pulls oneself along, m/s, and as fast as one can.
pub const PULLED: (f64, f64) = (3.5, 5.5);
/// What hands on a handle bear, m/s²: enough to climb while the ship pushes with a g.
pub const HANDS: f64 = 1.6 * G0;
/// Whoever stands still in boots holds on with one hand; that bears so much more, m/s².
const GRASP: f64 = G0;
/// How quickly they bring one to the speed one wants, 1/s.
const HAUL: f64 = 4.0;
/// The gas jet of a suit, m/s², and how fast one gets with it, m/s.
pub const GAS: (f64, f64) = (0.8, 2.0);
/// Above this somebody who hits a wall is hurt, m/s, and this much more takes all of their health.
const BLOW: (f64, f64) = (5.0, 14.0);
/// Whoever is this near to the shaft while on the way up or down is on the ladder, m.
const AT_LADDER: f64 = 0.35;
/// Below this, m/s², nothing drags anybody anywhere: hatches are open, boots can catch.
const CALM: f64 = 0.5;
/// So long after letting go the boots do not catch, s.
const LET_GO: f64 = 0.8;
/// The boots of somebody whose middle is this near above a floor reach it, m.
const CATCH: f64 = 1.15;
/// Height of the middle of the body above the soles, m.
pub const MIDDLE: Vec3 = Vec3::new(0.0, 1.0, 0.0);
/// Height of somebody who stands and of somebody who has ducked, m.
pub const TALL: (f64, f64) = (1.8, 1.15);
/// Height of the eyes, the same way.
pub const EYES: (f64, f64) = (1.62, 0.98);
/// How long it takes to duck, s.
const DUCKING: f64 = 0.22;
/// People do not come closer to each other than this, middle to middle, m.
pub const APART: f64 = 2.0 * BODY + 0.1;

/// Rounds in a magazine.
pub const MAGAZINE: u32 = 12;
/// Time from shot to shot, and for a new magazine, s.
const GUN_PAUSE: f64 = 0.24;
/// See [`GUN_PAUSE`].
pub const GUN_LOAD: f64 = 1.6;
/// How far a shot may be off, one standard deviation, rad: before the eye, and from the hip.
const GUN_SPREAD: (f64, f64) = (0.003, 0.018);
/// What walking at [`RUN`] and what being in the air add to that.
const GUN_SHAKE: (f64, f64) = (0.02, 0.035);
/// What a shot takes of somebody's health: in the body, in the head.
const GUN_HARM: (f64, f64) = (0.36, 0.9);
/// Of a player the computer's people take only this share: they shoot first and never tire.
const MERCY: f64 = 0.5;
/// The head is this much of the height, m.
const HEAD: f64 = 0.27;
/// Radius of a person for a shot, m.
const GIRTH: f64 = 0.27;
/// Whoever was not hurt for this long gets better, s, by this share a second: the suit does it.
const MEND: (f64, f64) = (5.0, 0.2);
/// Highest and lowest one can look, rad.
const LOOK_UP: f64 = 1.35;
/// How long somebody is out, s, before they wake up at their own helm …
pub const OUT: f64 = 4.0;
/// … and on a ship of their own that somebody is about to take.
pub const OUT_AT_HOME: f64 = 12.0;

/// Where a person is.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Place {
    /// In the ship with this number.
    Ship(u32),
    /// In the parts of a station that do not turn.
    Station(Station),
    /// In the cylinder of Tidewater, which does, see [`crate::gateway`].
    Quarter,
    /// On the way to a ship to board it, in the pod or suit with this number, see
    /// [`crate::boarding`].
    Pod(u32),
}

/// The handgun everybody has.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Gun {
    /// In the hand.
    pub out: bool,
    /// Before the eye.
    pub aimed: bool,
    /// Left in the magazine.
    pub rounds: u32,
    /// Seconds until it can fire again.
    pub wait: f64,
    /// Seconds until the new magazine is in; 0 while nobody changes it.
    pub loading: f64,
}

impl Gun {
    /// Full, and put away.
    pub const FULL: Self = Self {
        out: false,
        aimed: false,
        rounds: MAGAZINE,
        wait: 0.0,
        loading: 0.0,
    };

    /// One step; `fire` and `load` are what the hand wants. Answers whether a shot goes off.
    pub(crate) fn pass(&mut self, fire: bool, load: bool) -> bool {
        self.wait = (self.wait - STEP.0).max(0.0);
        if self.loading > 0.0 {
            self.loading -= STEP.0;
            if self.loading <= 0.0 {
                self.loading = 0.0;
                self.rounds = MAGAZINE;
            }
            return false;
        }
        if self.rounds == 0 || (load && self.rounds < MAGAZINE) {
            self.loading = GUN_LOAD;
            return false;
        }
        let shot = fire && self.out && self.wait <= 0.0;
        if shot {
            self.rounds -= 1;
            self.wait = GUN_PAUSE;
        }
        shot
    }
}

/// A person. All in the axes of the place.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Person {
    /// The ship or station they are in.
    pub place: Place,
    /// Where the feet are, on the floor below them, m; of somebody adrift [`MIDDLE`] below the middle
    /// of the body.
    pub r: Vec3,
    /// How they move, m/s.
    pub v: Vec3,
    /// Where they look, rad as in [`spoke`]: 0 to the nose, growing to the left.
    pub heading: f64,
    /// What the ports they have gone through have turned them by: added to [`Walk::facing`] …
    pub turned: f64,
    /// … and to [`Walk::pitch`].
    pub tipped: f64,
    /// At the helm of their own ship.
    pub seated: bool,
    /// On the lift or the ladder, to this height; which of them, says where they are.
    pub lift: Option<f64>,
    /// How far the doors of the cab they ride in are closed, 0 to 1. It moves only once they are.
    pub shut: f64,
    /// In a cabin of the [`crate::rail`]. Then `r` is on the floor of it.
    pub trip: Option<Trip>,
    /// Where they look, up, rad.
    pub pitch: f64,
    /// How high the soles are above the floor, m …
    pub up: f64,
    /// … and how fast they rise, m/s.
    pub rise: f64,
    /// How far they have ducked, 0 to 1.
    pub low: f64,
    /// Nothing holds them: they float or fall.
    pub adrift: bool,
    /// Seconds since they have let go of the floor.
    pub since: f64,
    /// Their magnetic boots are switched off.
    pub loose: bool,
    /// 1 to 0.
    pub health: f64,
    /// Seconds since they were hurt last.
    pub calm: f64,
    /// Seconds until they wake up; 0 while they are awake.
    pub out: f64,
    /// What they shoot with.
    pub gun: Gun,
}

/// What somebody on foot wants.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
#[allow(clippy::struct_excessive_bools)] // Keys
pub struct Walk {
    /// Forwards, -1..1 of [`RUN`].
    pub ahead: f64,
    /// To the right.
    pub aside: f64,
    /// Where they look, rad, as if no port had ever turned them.
    pub facing: f64,
    /// Where they look, up, rad.
    pub pitch: f64,
    /// As fast as they can.
    pub sprint: bool,
    /// Off the floor.
    pub jump: bool,
    /// Bent down; adrift: hold on to whatever is in reach.
    pub duck: bool,
    /// The magnetic boots are switched off.
    pub loose: bool,
    /// The gun is in the hand; only where one may use it, see [`State::may_shoot`].
    pub armed: bool,
    /// The gun is before the eye.
    pub aim: bool,
    /// Pull the trigger, again and again.
    pub fire: bool,
    /// A new magazine.
    pub load: bool,
}

/// Somebody, by number.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Who {
    /// The player of the ship with this number.
    Player(u32),
    /// Somebody of [`State::folk`].
    Folk(u32),
}

/// A shot with a handgun.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Shot {
    /// Where it was fired.
    pub place: Place,
    /// From here, in the axes of the place …
    pub from: Vec3,
    /// … to here.
    pub to: Vec3,
    /// Who fired.
    pub by: Who,
    /// Who was hit, if anybody.
    pub hit: Option<Who>,
    /// In the head.
    pub head: bool,
    /// They will not get up so soon.
    pub down: bool,
}

/// A place next to a person's, see [`State::neighbours_of`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Neighbour {
    /// Which one.
    pub place: Place,
    /// Something at `p` there is at `turn.apply(p) + at` here.
    pub turn: Attitude,
    /// Its origin.
    pub at: Vec3,
}

/// Somebody in sight, see [`State::people_near`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Someone {
    /// Who.
    pub who: Who,
    /// Their team; 0 for the people of a station.
    pub team: u32,
    /// What they do.
    pub doing: Doing,
    /// Everything about them; position and speed in the axes of the one who looks, …
    pub person: Person,
    /// … heading and pitch in those of their own place, which lies like this here.
    pub turn: Attitude,
    /// On a ladder, and whether up.
    pub climbs: Option<bool>,
}

/// An angle between -π and π.
#[must_use]
pub fn wrapped(a: f64) -> f64 {
    a - 2.0 * PI * ((a + PI) / (2.0 * PI)).floor()
}

/// The nearer one of two hits.
fn nearer(
    best: Option<(f64, bool, Who)>,
    hit: Option<(f64, bool)>,
    who: Who,
) -> Option<(f64, bool, Who)> {
    match hit {
        Some((far, head)) if best.is_none_or(|b| far < b.0) => Some((far, head, who)),
        _ => best,
    }
}

impl Person {
    /// At the helm of the ship with this number.
    #[must_use]
    pub const fn at_helm(ship: u32) -> Self {
        Self {
            seated: true,
            ..Self::standing(Place::Ship(ship), Vec3::ZERO, 0.0)
        }
    }

    /// On their feet somewhere, in good health.
    #[must_use]
    pub const fn standing(place: Place, r: Vec3, heading: f64) -> Self {
        Self {
            place,
            r,
            v: Vec3::ZERO,
            heading,
            turned: 0.0,
            tipped: 0.0,
            seated: false,
            lift: None,
            shut: 0.0,
            trip: None,
            pitch: 0.0,
            up: 0.0,
            rise: 0.0,
            low: 0.0,
            adrift: false,
            since: 0.0,
            loose: false,
            health: 1.0,
            calm: 0.0,
            out: 0.0,
            gun: Gun::FULL,
        }
    }

    /// From the soles to the top of the head, m.
    #[must_use]
    pub fn tall(&self) -> f64 {
        if self.seated {
            1.35
        } else {
            TALL.0 + (TALL.1 - TALL.0) * self.low
        }
    }

    /// Where the eyes are.
    #[must_use]
    pub fn eyes(&self) -> Vec3 {
        let high = EYES.0 + (EYES.1 - EYES.0) * self.low;
        if self.trip.is_some() {
            return self.r + MIDDLE + Vec3::new(0.0, 0.12, 0.0);
        }
        if self.adrift {
            // The head goes ahead; nobody floats with it in the ceiling.
            return self.r + MIDDLE + self.sight() * 0.2;
        }
        self.r + Vec3::new(0.0, self.up + high, 0.0)
    }

    /// Where they look, length 1.
    #[must_use]
    pub fn sight(&self) -> Vec3 {
        spoke(self.heading) * libm::cos(self.pitch) + Vec3::new(0.0, libm::sin(self.pitch), 0.0)
    }

    /// How far a shot of theirs may be off now, rad.
    #[must_use]
    pub fn spread(&self) -> f64 {
        let rest = if self.gun.aimed {
            GUN_SPREAD.0
        } else {
            GUN_SPREAD.1
        };
        let shake = GUN_SHAKE.0 * self.v.norm() / RUN * if self.gun.aimed { 0.5 } else { 1.0 };
        let air = if self.adrift || (self.up > 0.0 && self.rise != 0.0) {
            GUN_SHAKE.1
        } else {
            0.0
        };
        (rest + shake + air) * (1.0 - 0.3 * self.low)
    }

    /// How far along `dir` (length 1) from `from` a shot meets this person, and whether it is in
    /// the head: an upright cylinder.
    fn struck(&self, from: Vec3, dir: Vec3) -> Option<(f64, bool)> {
        if self.adrift {
            // Curled up: a ball.
            let to = self.r + MIDDLE - from;
            let along = to.dot(dir);
            let past = to.dot(to) - along * along;
            let size = 1.4 * GIRTH;
            let hit = along > size && past < size * size;
            return hit.then(|| (along - (size * size - past).sqrt(), false));
        }
        let to = self.r - from;
        let flat = (dir.x * dir.x + dir.z * dir.z).max(1e-9);
        let near = (to.x * dir.x + to.z * dir.z) / flat;
        let (dx, dz) = (to.x - dir.x * near, to.z - dir.z * near);
        let past = dx * dx + dz * dz;
        if past > GIRTH * GIRTH {
            return None;
        }
        let far = near - ((GIRTH * GIRTH - past) / flat).sqrt();
        let y = -to.y + dir.y * far - self.up;
        let tall = self.tall();
        (far > 0.0 && y > 0.0 && y < tall).then_some((far, y > tall - HEAD))
    }

    /// Hurt by this much; answers whether that was too much.
    pub(crate) fn hurt(&mut self, harm: f64) -> bool {
        self.health = (self.health - harm).max(0.0);
        self.calm = 0.0;
        self.health <= 0.0
    }

    /// What pulls at them, m/s².
    pub(crate) fn felt(&self, motion: &Motion) -> Vec3 {
        motion.felt(self.r + MIDDLE, self.v)
    }

    /// Whether somebody of the computer's people can use their hands for something else than to hold
    /// on.
    pub(crate) fn steady(&self, motion: &Motion) -> bool {
        self.holds(self.felt(motion))
    }

    /// Whether weight and boots keep somebody on the floor whom `felt` pulls at.
    fn holds(&self, felt: Vec3) -> bool {
        let down = -felt.y;
        let side = (felt.x * felt.x + felt.z * felt.z).sqrt();
        let boots = match (self.loose, self.v.norm() > 0.3) {
            (true, _) => 0.0,
            (false, true) => BOOTS.1,
            (false, false) => BOOTS.0,
        };
        let kept = if self.loose {
            down > 0.03 * G0
        } else {
            down > -boots
        };
        kept && side <= boots + FRICTION * down.max(0.0)
    }

    /// One step. `wish`: what they want, unset if nobody knows. `motion` is that of the place.
    /// Answers how much it hurts.
    pub(crate) fn go(
        &mut self,
        plan: &Plan,
        wish: Option<&Wish>,
        motion: &Motion,
        open: impl Fn(u8) -> bool,
    ) -> f64 {
        if let Some(stop) = self.lift {
            self.rise_to(stop, plan, motion);
            return 0.0;
        }
        if self.adrift {
            return self.drift(plan, wish, motion, open);
        }
        let felt = self.felt(motion);
        let ground = self.up <= plan.top(self.r, self.up) && self.rise <= 0.0;
        if let Some(w) = wish {
            let step = STEP.0 / DUCKING;
            // More than three g press anybody to their knees.
            let duck = w.duck || -felt.y > 3.0 * G0;
            self.low = if duck {
                self.low + step
            } else {
                self.low - step
            }
            .clamp(0.0, 1.0);
            // Who stands still has a hand on something.
            let still = !self.loose && w.way.norm() < 0.05 && felt.norm() < BOOTS.0 + GRASP;
            let held = w.braced || still || self.holds(felt);
            let leaps = w.jump && ground && self.low < 0.5;
            if (ground && !held) || (leaps && -felt.y < HEAVY) {
                let away = if leaps { LEAP } else { 0.15 };
                self.v.y = self.rise + away;
                (self.up, self.rise) = (0.0, 0.0);
                (self.adrift, self.since) = (true, 0.0);
                return self.drift(plan, wish, motion, open);
            }
            let way = if w.braced && !self.holds(felt) {
                Vec3::ZERO
            } else {
                w.way
            };
            let grip = if ground { GRIP } else { GRIP / 10.0 };
            self.v = self.v + (way - self.v) * (grip * STEP.0);
            self.v.y = 0.0;
            if leaps {
                self.rise = JUMP;
            }
        }
        if !ground {
            self.v = self.v + Vec3::new(felt.x, 0.0, felt.z) * STEP.0;
        }
        let to = self.r + self.v * STEP.0;
        let got = plan.stand_over(to, self.up, open);
        if (got - to).norm() > 1e-6 {
            // Along a wall only what is left of the motion counts.
            let real = Vec3::new(got.x - self.r.x, 0.0, got.z - self.r.z) / STEP.0;
            let most = self.v.norm().max(RUN);
            self.v = real / (real.norm() / most).max(1.0);
        }
        self.r = got;
        let ground = plan.top(self.r, self.up);
        if self.up > ground || self.rise > 0.0 {
            let tug = if self.loose { 0.0 } else { TUG };
            self.rise -= (tug - felt.y).max(CALM) * STEP.0;
            self.up += self.rise * STEP.0;
            let most = (plan.ceiling(self.r) - self.tall() - 0.05).max(ground);
            if self.up > most {
                (self.up, self.rise) = (most, self.rise.min(0.0));
            }
        }
        if self.up <= ground {
            (self.up, self.rise) = (ground, 0.0);
        }
        0.0
    }

    /// Whether they are on the ladder of their place, or stand where one takes hold of it.
    #[must_use]
    pub fn at_ladder(&self, plan: &Plan) -> bool {
        plan.in_shaft(self.r, AT_LADDER)
    }

    /// Whether they climb, and then whether up.
    #[must_use]
    pub fn climbs(&self, plan: &Plan) -> Option<bool> {
        let to = self.lift.filter(|_| self.at_ladder(plan))?;
        Some(to > self.r.y)
    }

    /// One step in a lift, or on the rungs of the ladder.
    fn rise_to(&mut self, stop: f64, plan: &Plan, motion: &Motion) {
        let dt = STEP.0;
        let mut side = Vec3::ZERO;
        let climbs = self.at_ladder(plan);
        let left = stop - self.r.y;
        if plan.tower && !climbs {
            let there = left.abs() < 1e-9;
            self.shut = if there {
                self.shut - dt / CAB_DOORS.1
            } else {
                self.shut + dt / CAB_DOORS.0
            }
            .clamp(0.0, 1.0);
            self.low = (self.low - dt / DUCKING).max(0.0);
            if there || self.shut < 1.0 {
                self.v = Vec3::ZERO;
                if there && self.shut <= 0.0 {
                    self.lift = None;
                }
                return;
            }
        }
        let (mut most, gains) = if climbs {
            let weight = self.felt(motion).norm();
            if let Some(to) = plan.rungs() {
                let to = Vec3::new(to.x - self.r.x, 0.0, to.z - self.r.z);
                side = to * (1.0 / dt).min(1.2 / to.norm().max(1e-9));
            }
            // More than hands can bear, and they only hold on.
            let share = ((HANDS - weight) / (HANDS - G0)).clamp(0.0, 1.0);
            let most = if weight < HEAVY { CLIMB.2 } else { CLIMB.0 };
            (most * share, CLIMB.1)
        } else {
            // Softly at first and at last
            let soft = (0.15 + self.v.y.abs() / 0.7).min(1.0);
            (LIFT.0.min(LEVEL * left.abs()), LIFT.1 * soft)
        };
        if side.norm() > 0.5 {
            // First they take hold of it.
            most = 0.0;
        }
        let brake = if climbs { CLIMB.1 } else { LIFT.1 };
        let most = most.min((2.0 * brake * left.abs()).sqrt()).copysign(left);
        let by = most - self.v.y;
        let gains = if by * self.v.y < 0.0 {
            1.5 * brake
        } else {
            gains
        };
        let speed = self.v.y + by.clamp(-gains * dt, gains * dt);
        self.low = (self.low - dt / DUCKING).max(0.0);
        self.v = Vec3::new(side.x, speed, side.z);
        self.r = self.r + self.v * dt;
        if (stop - self.r.y).abs() < 0.004 || (stop - self.r.y) * left < 0.0 {
            self.r.y = stop;
            self.v = Vec3::ZERO;
            if climbs || !plan.tower {
                self.lift = None;
            }
        }
    }

    /// One step of somebody whom nothing holds.
    fn drift(
        &mut self,
        plan: &Plan,
        wish: Option<&Wish>,
        motion: &Motion,
        open: impl Fn(u8) -> bool,
    ) -> f64 {
        let dt = STEP.0;
        let at = self.r + MIDDLE;
        let felt = motion.felt(at, self.v);
        let calm = felt.norm() < CALM;
        self.v = self.v + felt * dt;
        self.since += dt;
        self.low = (self.low + dt / DUCKING / 2.0).min(1.0);
        let shaft = plan.in_shaft(at, 0.0);
        let below = plan.floor_below(at);
        let mut idle = false;
        if let Some(w) = wish {
            let reach = plan.in_reach(at);
            let wants = w.way.norm();
            // On a ladder nobody lets go while something pulls at them.
            let hold = w.duck || (shaft && !calm);
            idle = wants < 0.05 && !hold;
            if reach && !idle {
                let more = (w.way - self.v) * (HAUL * dt) - felt * dt;
                let most = HANDS * dt;
                self.v = self.v + more * (most / more.norm().max(most));
            } else if wants > 0.05 {
                let to = w.way / wants;
                if self.v.dot(to) < GAS.1 {
                    self.v = self.v + to * (GAS.0 * (wants / PULLED.0).min(1.0) * dt);
                }
            } else if calm && !self.loose && self.since > LET_GO && (below.is_some() || shaft) {
                // Whoever wants nothing gets their feet back on the floor.
                let more = (Vec3::new(0.0, -1.2, 0.0) - self.v) * (2.0 * dt);
                self.v = self.v + more;
            }
            if w.jump && reach && self.since > LET_GO {
                self.v = self.v + self.sight() * LEAP;
                self.since = 0.0;
            }
        }
        let to = at + self.v * dt;
        let got = plan.float(to, &open, calm);
        let mut harm = 0.0;
        if (got - to).norm() > 1e-6 {
            // Only the speed into the wall is lost, and a little of it comes back.
            let out = (got - to) / (got - to).norm();
            let into = -self.v.dot(out);
            harm = ((into - BLOW.0) / BLOW.1).max(0.0);
            self.v = self.v + out * (into.max(0.0) * 1.15);
            if !calm {
                // Pressed against a wall nobody slides on for long.
                self.v = self.v * (1.0 - 4.0 * dt);
            }
        }
        self.r = got - MIDDLE;
        if let Some(d) = below.map(|d| d + got.y - at.y).filter(|d| *d > 0.0) {
            let climbs = wish.is_some_and(|w| w.way.norm() > 0.05 && (shaft || w.way.y > 1.5));
            let caught = if calm {
                let slow = self.v.norm() < STRIDE.1 + 0.5;
                !self.loose && !climbs && slow && d < CATCH && self.since > LET_GO
            } else {
                d < MIDDLE.y && self.v.y < 0.5 && self.holds(felt)
            };
            let wants = wish.is_some_and(|w| !w.jump && (idle || !w.duck));
            let feet = Vec3::new(got.x, got.y - d, got.z);
            let stands = plan.stand(feet, &open);
            if caught && wants && (stands - feet).norm() < 0.4 {
                self.r = stands;
                (self.up, self.rise) = ((d - MIDDLE.y).max(0.0), self.v.y.min(0.0));
                self.low = ((MIDDLE.y - d) / (EYES.0 - EYES.1)).clamp(0.0, 1.0);
                self.v.y = 0.0;
                self.adrift = false;
            }
        }
        harm
    }

    /// Goes over into another place that lies turned by `turn`, without looking elsewhere: the way out
    /// of a port for somebody adrift.
    fn cross(&mut self, place: Place, r: Vec3, turn: Attitude) {
        let sight = turn.apply(self.sight());
        let flat = (sight.x * sight.x + sight.z * sight.z).sqrt();
        // Straight up or down the top of the picture says where ahead is.
        let up = turn.apply(
            Vec3::new(0.0, libm::cos(self.pitch), 0.0)
                - spoke(self.heading) * libm::sin(self.pitch),
        );
        let ahead = if flat > 0.05 {
            sight
        } else {
            -up * sight.y.signum()
        };
        self.v = turn.apply(self.v);
        self.look(libm::atan2(-ahead.z, ahead.x), libm::atan2(sight.y, flat));
        (self.place, self.r) = (place, r);
    }

    /// From now on what they looked at straight ahead is there.
    fn look(&mut self, heading: f64, pitch: f64) {
        self.turned = wrapped(self.turned + heading - self.heading);
        self.tipped += pitch - self.pitch;
        (self.heading, self.pitch) = (wrapped(heading), pitch);
    }
}

/// How fast somebody gets on on their feet, m/s: with their weight, or on their boots.
fn stride(weight: f64, sprint: bool) -> f64 {
    if weight < HEAVY {
        return if sprint { STRIDE.1 } else { STRIDE.0 };
    }
    let g = weight / G0;
    let share = if g > 1.2 {
        1.0 / (1.0 + 1.2 * (g - 1.2))
    } else {
        1.0
    };
    share * if sprint { SPRINT } else { RUN }
}

/// What somebody wants to do with their body in a step.
#[derive(Clone, Copy, Debug, Default)]
pub(crate) struct Wish {
    /// How they want to move, m/s; adrift in all directions.
    pub way: Vec3,
    /// Bend down; adrift: hold on.
    pub duck: bool,
    /// Off the floor or the wall.
    pub jump: bool,
    /// They never let go of the floor, but stand still if it takes both hands.
    pub braced: bool,
}

impl State {
    /// The plan of a place; `None` if the ship is not there.
    #[must_use]
    pub fn plan(&self, place: Place) -> Option<&'static Plan> {
        match place {
            Place::Station(s) => Some(station(s)),
            Place::Quarter => Some(&gateway::QUARTER),
            Place::Ship(id) => {
                let i = self.fight.index(id)?;
                Some(ship(self.fight.crafts[i].ship.class))
            }
            Place::Pod(_) => None,
        }
    }

    /// The ship with a player that is docked here.
    fn docked_at(&self, port: Port) -> Option<usize> {
        let here = |f: &crate::sortie::Flight| f.phase == Phase::Docked(port);
        self.flights.iter().position(here)
    }

    /// How ship `i` lies against its station, if it is docked.
    fn joint(&self, i: usize) -> Option<(Port, Joint)> {
        let Phase::Docked(port) = self.flights[i].phase else {
            return None;
        };
        let class = self.fight.crafts[i].ship.class;
        Some((port, Joint::new(class, port.station, port.berth)))
    }

    /// Whether the port of way `n` of a place leads anywhere.
    fn passable(&self, place: Place, n: u8) -> bool {
        match place {
            Place::Ship(id) => {
                let i = self.fight.index(id);
                i.is_some_and(|i| self.joint(i).is_some())
            }
            Place::Station(Station::Tidewater) if n == RING_GATE => true,
            Place::Station(station) => self.docked_at(Port { station, berth: n }).is_some(),
            Place::Quarter => true,
            Place::Pod(_) => false,
        }
    }

    /// How the walls of a place move.
    #[must_use]
    pub fn motion_of(&self, place: Place) -> Motion {
        let id = match place {
            Place::Ship(id) => id,
            Place::Quarter => return gateway::quarter_motion(),
            _ => return Motion::STILL,
        };
        let Some(i) = self.fight.index(id) else {
            return Motion::STILL;
        };
        if !matches!(self.flights[i].phase, Phase::Free) {
            return Motion::STILL;
        }
        let ship = &self.fight.crafts[i].ship;
        let own = DECKS.inverse();
        Motion {
            push: own.apply(ship.thrust),
            rate: own.apply(ship.rate),
            spin: own.apply(ship.spin),
            ..Motion::STILL
        }
    }

    /// What pulls at player `i`, m/s², in the axes of the place they are in: to where a floor would
    /// be if there was one.
    #[must_use]
    pub fn felt_by(&self, i: usize) -> Vec3 {
        let me = self.whereabouts(i);
        let v = if me.seated { Vec3::ZERO } else { me.v };
        self.motion_of(me.place).felt(me.r + MIDDLE, v)
    }

    /// Whether player `i` could get up from the helm: not while the ship pushes harder than
    /// [`WALKING`].
    #[must_use]
    pub fn can_get_up(&self, i: usize) -> bool {
        let lost = matches!(self.flights[i].phase, Phase::Lost(_));
        self.flights[i].person.seated && !lost && self.felt_by(i).norm() <= WALKING * 1.02
    }

    /// Player `i` gets up from the helm.
    pub fn get_up(&mut self, i: usize) {
        if self.can_get_up(i) {
            self.leave_seat(i);
        }
    }

    /// Player `i` is out of their seat, whatever pulls at them.
    pub(crate) fn leave_seat(&mut self, i: usize) {
        let id = self.fight.crafts[i].id;
        let helm = ship(self.fight.crafts[i].ship.class).helm;
        if let Some(helm) = helm {
            self.flights[i].person = Person {
                health: self.flights[i].person.health,
                ..Person::standing(Place::Ship(id), helm.beside, 0.0)
            };
        }
    }

    /// Whether player `i` stands beside the helm of their own ship, or of one they have taken.
    #[must_use]
    pub fn can_sit(&self, i: usize) -> bool {
        let me = &self.flights[i].person;
        let craft = &self.fight.crafts[i];
        let mine = |k: usize| {
            let c = &self.fight.crafts[k];
            k == i || (c.prize && c.team == craft.team && c.alive())
        };
        self.beside_helm(i).is_some_and(mine) && me.out <= 0.0 && !me.seated
    }

    /// The ship at whose helm player `i` is, seated or standing beside it.
    #[must_use]
    pub fn beside_helm(&self, i: usize) -> Option<usize> {
        let me = &self.flights[i].person;
        let Place::Ship(id) = me.place else {
            return None;
        };
        let k = self.fight.index(id)?;
        let helm = ship(self.fight.crafts[k].ship.class).helm?;
        let near = me.seated
            || (me.adrift && (helm.at - me.r - MIDDLE).norm() < SEAT_REACH.1)
            || (me.lift.is_none() && (helm.beside - me.r).norm() < SEAT_REACH.0);
        near.then_some(k)
    }

    /// Player `i` takes the helm they stand beside. If it is that of a ship they have taken, it
    /// is theirs from now on, see [`State::change_ships`].
    pub fn sit_down(&mut self, i: usize) {
        let Some(k) = self.beside_helm(i).filter(|_| self.can_sit(i)) else {
            return;
        };
        if k != i {
            if self.fight.mirror {
                // The host does it; until then one stands there.
                return;
            }
            self.change_ships(i, k);
        }
        self.to_helm(i);
    }

    /// Player `i` is at the helm of their own ship, wherever they were.
    pub fn to_helm(&mut self, i: usize) {
        let old = self.flights[i].person;
        let health = if old.out > 0.0 { 1.0 } else { old.health };
        self.flights[i].person = Person {
            health,
            calm: old.calm,
            ..Person::at_helm(self.fight.crafts[i].id)
        };
    }

    /// Whether player `i` may use a gun where they are: only on ships, and nobody fights in the
    /// universe (E-049).
    #[must_use]
    pub fn may_shoot(&self, i: usize) -> bool {
        let me = &self.flights[i].person;
        let Place::Ship(id) = me.place else {
            return false;
        };
        // In a harbour neither.
        let out = |k: usize| !self.fight.crafts[k].shelter;
        self.universe.is_none() && !me.seated && self.fight.index(id).is_some_and(out)
    }

    /// Everybody on board of ship `id` is back at their own helm.
    pub(crate) fn clear_out(&mut self, id: u32) {
        for i in 0..self.flights.len() {
            if self.flights[i].person.place == Place::Ship(id) {
                self.to_helm(i);
            }
        }
        self.folk.retain(|f| f.me.place != Place::Ship(id));
        self.crowds.retain(|c| c.place != Place::Ship(id));
        self.boats.retain(|b| b.on != id);
    }

    /// Player `i` climbs the ladder they stand at to the next deck, or their lift starts, if there is a
    /// stop that way. Asked again on the way they go on to the one after that, or turn back.
    pub fn ride(&mut self, i: usize, up: bool) {
        let me = self.flights[i].person;
        if me.seated || me.adrift || me.trip.is_some() || me.out > 0.0 || me.up > 0.0 {
            return;
        }
        if let Some(next) = self.next_stop(&me, up) {
            self.flights[i].person.lift = Some(next);
        }
    }

    /// The cab player `i` stands in brings them to the deck at its stop `n`, counted from the lowest.
    /// Asked again on the way it goes there instead.
    pub fn ride_to(&mut self, i: usize, n: u8) {
        let me = self.flights[i].person;
        let free = !me.seated && !me.adrift && me.trip.is_none() && me.out <= 0.0 && me.up <= 0.0;
        let Some(cab) = self.cab_of(&me).filter(|_| free) else {
            return;
        };
        if let Some(&y) = cab.stops.get(usize::from(n))
            && (me.lift.is_some() || (y - me.r.y).abs() > 0.1)
        {
            self.flights[i].person.lift = Some(y);
        }
    }

    /// The lift of a ship in whose cab somebody is.
    #[must_use]
    pub fn cab_of(&self, me: &Person) -> Option<&'static Shaft> {
        let plan = self.plan(me.place).filter(|p| p.tower)?;
        let cab = plan.lift.as_ref()?;
        (!me.seated && cab.holds(me.r, 0.0) && !me.at_ladder(plan)).then_some(cab)
    }

    /// Where the lift or the ladder brings somebody, if there is a stop that way. On a docked ship the
    /// ladder goes on from the highest deck to the port.
    #[must_use]
    pub fn next_stop(&self, me: &Person, up: bool) -> Option<f64> {
        let plan = self.plan(me.place)?;
        let mut me = *me;
        if let Some(y) = me.lift {
            // Farther the same way, or back to the deck just left, however near it still is.
            let back = if up { -0.2 } else { 0.2 };
            me.r.y = if (y > me.r.y) == up || (y - me.r.y).abs() < 1e-9 {
                y
            } else {
                me.r.y + back
            };
        }
        let out =
            up && me.r.y < plan.port - 0.1 && me.at_ladder(plan) && self.passable(me.place, 0);
        plan.stop(me.r, up).or(out.then_some(plan.port))
    }

    /// Player `i` gets into the cabin beside them and is brought to stop `to`, see [`crate::rail`].
    pub fn get_in(&mut self, i: usize, to: u8) {
        let me = self.flights[i].person;
        let free = !me.seated && me.lift.is_none() && me.trip.is_none() && me.out <= 0.0;
        let Some(from) = rail::stop_at(me.place, me.r).filter(|_| free) else {
            return;
        };
        if rail::leads(me.place, from, to) {
            let me = &mut self.flights[i].person;
            let trip = Trip {
                from,
                to,
                gone: 0.0,
            };
            me.look(rail::sets_off(me.place, from, to), 0.0);
            (me.trip, me.adrift, me.low) = (Some(trip), false, 0.0);
            (me.up, me.rise) = (0.0, 0.0);
            self.carry(i);
        }
    }

    /// One step in a cabin for player `i`.
    fn carry(&mut self, i: usize) {
        let mut me = self.flights[i].person;
        let Some(mut trip) = me.trip else {
            return;
        };
        trip.gone += STEP.0;
        if let Some(seat) = rail::seat(me.place, &trip) {
            let r = seat.at - Vec3::new(0.0, rail::MIDDLE, 0.0);
            // Within the cabin nothing changes where the cylinder begins, but the names of the axes.
            let turns = rail::renamed(me.place, seat.place, seat.bends);
            me.turned = wrapped(me.turned + turns);
            me.heading = wrapped(me.heading + turns);
            (me.place, me.r, me.v, me.trip) = (seat.place, r, seat.v, Some(trip));
        } else if let Some(stop) = rail::stop(me.place, trip.to) {
            (me.place, me.r, me.v, me.trip) = (stop.place, stop.foot, Vec3::ZERO, None);
        }
        self.flights[i].person = me;
    }

    /// The other side of Tidewater's ring from one of them.
    fn quarter_seen(&self, from: Place) -> Option<Neighbour> {
        let angle = crate::station::cylinder_angle(self.ring_steps());
        let (at, turn) = gateway::quarter_from_docks(angle);
        match from {
            Place::Station(Station::Tidewater) => Some(Neighbour {
                place: Place::Quarter,
                turn,
                at,
            }),
            Place::Quarter => Some(Neighbour {
                place: Place::Station(Station::Tidewater),
                turn: turn.inverse(),
                at: -turn.inverse().apply(at),
            }),
            _ => None,
        }
    }

    /// One step on foot for player `i`; without `walk` they go on as before.
    pub(crate) fn tread(&mut self, i: usize, walk: Option<&Walk>) {
        let mut me = self.flights[i].person;
        let own = self.fight.crafts[i].id;
        if let Place::Ship(id) = me.place
            && id != own
        {
            let there = self.fight.index(id);
            let lost = |k: usize| matches!(self.flights[k].phase, Phase::Lost(_));
            if there.is_none_or(lost) {
                self.to_helm(i);
                return;
            }
        }
        if me.health < 1.0 && me.out <= 0.0 {
            me.calm += STEP.0;
            if me.calm > MEND.0 {
                me.health = (me.health + MEND.1 * STEP.0).min(1.0);
            }
        }
        if me.out > 0.0 {
            me.out -= STEP.0;
            if me.out <= 0.0 {
                self.to_helm(i);
                let me = &mut self.flights[i].person;
                (me.health, me.calm) = (1.0, 0.0);
                return;
            }
        }
        let plan = self.plan(me.place).filter(|_| !me.seated);
        let (Some(plan), true) = (plan, me.out <= 0.0) else {
            if let Some(w) = walk.filter(|_| !me.seated) {
                // On the way to another ship one can still look around.
                (me.heading, me.pitch) = (wrapped(w.facing), w.pitch.clamp(-LOOK_UP, LOOK_UP));
                (me.turned, me.tipped) = (0.0, 0.0);
            }
            self.flights[i].person = me;
            return;
        };
        if me.trip.is_some() {
            if let Some(w) = walk {
                me.heading = wrapped(w.facing + me.turned);
                me.pitch = (w.pitch + me.tipped).clamp(-LOOK_UP, LOOK_UP);
                me.gun.out = false;
            }
            self.flights[i].person = me;
            self.carry(i);
            return;
        }
        let mut shot = false;
        let motion = self.motion_of(me.place);
        let weight = -me.felt(&motion).y;
        let wish = walk.map(|w| {
            let most = if me.adrift { 1.5 } else { LOOK_UP };
            me.heading = wrapped(w.facing + me.turned);
            me.pitch = (w.pitch + me.tipped).clamp(-most, most);
            me.loose = w.loose;
            let armed = w.armed && self.may_shoot(i) && me.lift.is_none();
            // Nobody shoots while they run for their life.
            let sprint = w.sprint && w.ahead > 0.5 && !w.duck && !w.aim && !w.fire;
            if me.gun.out != armed {
                me.gun.out = armed;
                me.gun.wait = me.gun.wait.max(0.35);
            }
            me.gun.aimed = armed && w.aim && me.gun.loading <= 0.0;
            shot = me.gun.pass(w.fire && !sprint, w.load);
            let ahead = spoke(me.heading);
            let right = Vec3::new(-ahead.z, 0.0, ahead.x);
            let (ahead, most) = if me.adrift {
                (me.sight(), if sprint { PULLED.1 } else { PULLED.0 })
            } else {
                let most = stride(weight, sprint);
                let most = if w.duck || me.low > 0.5 {
                    DUCKED.min(most)
                } else if me.gun.aimed {
                    AIMED.min(most)
                } else {
                    most
                };
                (ahead, most)
            };
            let way = ahead * w.ahead + right * w.aside;
            Wish {
                way: way / way.norm().max(1.0) * most,
                duck: w.duck,
                jump: w.jump,
                braced: false,
            }
        });
        let place = me.place;
        if let (Some(up), Some(w)) = (me.climbs(plan), walk)
            && w.ahead.abs() > 0.5
            && up != (w.ahead > 0.0)
            && (up || me.lift != plan.ladder.and_then(|l| l.stops.last().copied()))
        {
            // On the ladder the stick means up and down. Whoever has just come in through the port
            // still holds it forwards, and does not want to go back out.
            me.lift = self.next_stop(&me, w.ahead > 0.0).or(me.lift);
        }
        let blow = me.go(plan, wish.as_ref(), &motion, |n| self.passable(place, n));
        if me.lift.is_none() {
            self.make_room(i, &mut me, plan);
        }
        self.pass(&mut me, plan);
        me.r = self.plan(me.place).map_or(me.r, |p| p.once(me.r));
        self.flights[i].person = me;
        if shot && !self.fight.mirror {
            let team = self.fight.crafts[i].team;
            self.shoot(Who::Player(own), team, &me, me.spread());
        }
        if blow > 0.0 && !self.fight.mirror && self.flights[i].person.hurt(blow) {
            self.knock_out(i);
        }
    }

    /// Nobody walks through anybody else: player `i` is held back by whoever is in the way. Those
    /// who belong to the place give way, too, see [`crate::folk`].
    fn make_room(&self, i: usize, me: &mut Person, plan: &Plan) {
        let players = self.flights.iter().enumerate().filter(|&(k, _)| k != i);
        let players = players.map(|(_, f)| (f.person, 1.0));
        let folk = self.folk.iter().map(|f| {
            let still = f.doing == Doing::Sit;
            (f.me, if still { 1.0 } else { 0.5 })
        });
        let mut to = me.r;
        for (p, share) in players.chain(folk) {
            let rides = p.lift.is_some() || p.trip.is_some();
            if p.place != me.place || p.seated || rides || p.health <= 0.0 {
                continue;
            }
            let off = plan.gap(p.r, Vec3::new(to.x, p.r.y, to.z));
            let gap = off.norm();
            let over = (to.y + me.up - p.r.y - p.up).abs() > 1.2;
            if gap < APART && gap > 1e-6 && !over {
                to = to + off * ((APART / gap - 1.0) * share);
            }
        }
        if to != me.r {
            let place = me.place;
            let open = |n| self.passable(place, n);
            me.r = if me.adrift {
                plan.float(to + MIDDLE, open, true) - MIDDLE
            } else {
                plan.stand_over(to, me.up, open)
            };
        }
    }

    /// Whether a door of a place is closed, by the middle of its floor: nobody is near it.
    pub(crate) fn shut(&self, place: Place) -> impl Fn(Vec3) -> bool {
        let players = self.flights.iter().map(|f| f.person);
        let folk = self.folk.iter().map(|f| f.me);
        let there: Vec<Vec3> = players
            .chain(folk)
            .filter(|p| p.place == place && !p.seated)
            .map(|p| p.r)
            .collect();
        move |door| {
            !there
                .iter()
                .any(|r| (r.y - door.y).abs() < 1.0 && (*r - door).norm() < DOOR_OPENS)
        }
    }

    /// A shot of somebody who stands and looks as `me` does. Friends are not hit (a
    /// simplification: nobody wants to be shot in the back by the computer), and a round is there
    /// at once: the longest way takes a tenth of a second.
    pub(crate) fn shoot(&mut self, by: Who, team: u32, me: &Person, spread: f64) {
        let Some(plan) = self.plan(me.place) else {
            return;
        };
        let from = me.eyes();
        let mut off = || self.dice.gauss() * spread;
        let dir = me.sight() + Vec3::new(off(), off(), off());
        let dir = dir / dir.norm();
        let wall = plan.reach(from, dir, SIGHT, self.shut(me.place));
        let mut best: Option<(f64, bool, Who)> = None;
        for i in 0..self.flights.len() {
            let (p, c) = (self.whereabouts(i), &self.fight.crafts[i]);
            let there = p.place == me.place && p.out <= 0.0 && p.lift.is_none();
            if there && c.team != team && !self.flights[i].bot {
                let hit = p.struck(from, dir);
                best = nearer(best, hit, Who::Player(c.id));
            }
        }
        for f in &self.folk {
            if f.me.place == me.place && f.team != team && f.awake() {
                best = nearer(best, f.me.struck(from, dir), Who::Folk(f.id));
            }
        }
        let best = best.filter(|b| b.0 < wall);
        let far = best.map_or(wall, |b| b.0);
        let mut shot = Shot {
            place: me.place,
            from: from - Vec3::new(0.0, 0.12, 0.0),
            to: from + dir * far,
            by,
            hit: best.map(|b| b.2),
            head: best.is_some_and(|b| b.1),
            down: false,
        };
        let harm = if shot.head { GUN_HARM.1 } else { GUN_HARM.0 };
        match shot.hit {
            Some(Who::Player(id)) => {
                if let Some(i) = self.fight.index(id) {
                    let folk = matches!(by, Who::Folk(_));
                    let harm = if folk { harm * MERCY } else { harm };
                    shot.down = self.flights[i].person.hurt(harm);
                    if shot.down {
                        self.knock_out(i);
                    }
                }
            }
            Some(Who::Folk(id)) => shot.down = self.hit_folk(id, harm, me.r),
            None => {}
        }
        self.shots.push(shot);
    }

    /// Player `i` falls. After a while they are at their own helm again: nobody is lost.
    fn knock_out(&mut self, i: usize) {
        let mut me = self.whereabouts(i);
        let id = self.fight.crafts[i].id;
        let helm = ship(self.fight.crafts[i].ship.class).helm;
        if let Some(helm) = helm.filter(|_| me.seated) {
            me.r = helm.beside;
        }
        let taken = me.place == Place::Ship(id) && self.crafts_boarded(i);
        me = Person {
            seated: false,
            v: Vec3::ZERO,
            out: if taken { OUT_AT_HOME } else { OUT },
            gun: Gun::FULL,
            ..me
        };
        self.flights[i].person = me;
    }

    /// Over the sill of a port, for whoever has just come to it. The decks of a ship lie across those of
    /// a station: who comes on their feet climbs on along the ladder, who floats just floats on.
    fn pass(&self, me: &mut Person, plan: &Plan) {
        match me.place {
            Place::Ship(id) => {
                let out = me.r.y + MIDDLE.y >= plan.port;
                let joint = self.fight.index(id).and_then(|k| self.joint(k));
                let Some((port, j)) = joint.filter(|_| out) else {
                    return;
                };
                let to = Place::Station(port.station);
                if me.adrift {
                    me.cross(to, j.out(me.r + MIDDLE) - MIDDLE, j.turn);
                } else {
                    let (r, way) = station(port.station).entrance(port.berth);
                    (me.place, me.r, me.v, me.lift) = (to, r, Vec3::ZERO, None);
                    me.look(libm::atan2(-way.z, way.x), 0.0);
                }
            }
            Place::Station(Station::Tidewater) | Place::Quarter
                if plan.left_by(me.r) == Some(self.ring_gate(me.place)) =>
            {
                // The boots of nobody hold on to a floor that turns away under them.
                if let Some(n) = self.quarter_seen(me.place) {
                    let turn = n.turn.inverse();
                    let r = turn.apply(me.r + MIDDLE - n.at) - MIDDLE;
                    me.cross(n.place, r, turn);
                    if !me.adrift {
                        (me.adrift, me.since) = (true, 0.0);
                        (me.up, me.rise) = (0.0, 0.0);
                    }
                }
            }
            Place::Station(station) => {
                let Some(berth) = plan.left_by(me.r) else {
                    return;
                };
                let port = Port { station, berth };
                if let Some(k) = self.docked_at(port)
                    && let Some((_, j)) = self.joint(k)
                {
                    let to = Place::Ship(self.fight.crafts[k].id);
                    if me.adrift {
                        let r = j.back(me.r + MIDDLE) - MIDDLE;
                        me.cross(to, r, j.turn.inverse());
                    } else {
                        let ship = ship(self.fight.crafts[k].ship.class);
                        let r = Vec3::new(0.0, ship.port - MIDDLE.y - 0.1, 0.0);
                        (me.place, me.r, me.v) = (to, r, Vec3::ZERO);
                        (me.up, me.rise) = (0.0, 0.0);
                        me.lift = ship.ladder.and_then(|l| l.stops.last().copied());
                        me.look(PI, 0.0);
                    }
                }
            }
            Place::Quarter | Place::Pod(_) => {}
        }
    }

    /// The number of the ring among the gates of a side of it.
    const fn ring_gate(&self, place: Place) -> u8 {
        match place {
            Place::Quarter => 0,
            _ => RING_GATE,
        }
    }

    /// The places one can walk to from where player `i` is, the own one first.
    #[must_use]
    pub fn neighbours_of(&self, i: usize) -> Vec<Neighbour> {
        let place = self.flights[i].person.place;
        let mut all = vec![Neighbour {
            place,
            turn: Attitude::IDENTITY,
            at: Vec3::ZERO,
        }];
        // The ring turns before the eyes of whoever comes near it.
        let at = self.flights[i].person.r;
        let near = match place {
            Place::Quarter => at.x < gateway::NEAR_RING.1,
            _ => at.z < gateway::NEAR_RING.0,
        };
        all.extend(self.quarter_seen(place).filter(|_| near));
        // Everything by way of the hall
        let (hall, back) = match place {
            Place::Pod(_) | Place::Quarter => return all,
            Place::Station(s) => (s, None),
            Place::Ship(id) => {
                let joint = self.fight.index(id).and_then(|k| self.joint(k));
                let Some((port, j)) = joint else {
                    return all;
                };
                all.push(Neighbour {
                    place: Place::Station(port.station),
                    turn: j.turn.inverse(),
                    at: j.back(Vec3::ZERO),
                });
                (port.station, Some(j))
            }
        };
        for k in 0..self.flights.len() {
            let there = Place::Ship(self.fight.crafts[k].id);
            let Some((port, j)) = self.joint(k).filter(|_| there != place) else {
                continue;
            };
            if port.station != hall {
                continue;
            }
            let at = j.out(Vec3::ZERO);
            all.push(Neighbour {
                place: there,
                turn: back.map_or(j.turn, |b| b.turn.inverse().times(j.turn)),
                at: back.map_or(at, |b| b.back(at)),
            });
        }
        all
    }

    /// Where player `i` is: whoever sits is at the helm.
    #[must_use]
    pub fn whereabouts(&self, i: usize) -> Person {
        let me = self.flights[i].person;
        let helm = ship(self.fight.crafts[i].ship.class).helm;
        let r = helm.filter(|_| me.seated).map_or(me.r, |h| h.at);
        Person { r, ..me }
    }

    /// Everybody else whom player `i` could meet from where they are.
    #[must_use]
    pub fn people_near(&self, i: usize) -> Vec<Someone> {
        let me = self.whereabouts(i);
        let plan = self.plan(me.place);
        let mut all = Vec::new();
        for n in self.neighbours_of(i) {
            let there = self.plan(n.place);
            let see = |who, team, doing, p: Person| {
                // Around the country the shorter way counts.
                let r = if n.place == me.place {
                    me.r + plan.map_or(p.r - me.r, |x| x.gap(me.r, p.r))
                } else {
                    n.turn.apply(p.r) + n.at
                };
                let person = Person {
                    r,
                    v: n.turn.apply(p.v),
                    ..p
                };
                Someone {
                    who,
                    team,
                    doing,
                    person,
                    turn: n.turn,
                    climbs: there.and_then(|x| p.climbs(x)),
                }
            };
            let folk = self.folk.iter().filter(|f| f.me.place == n.place);
            all.extend(folk.map(|f| see(Who::Folk(f.id), f.team, f.doing, f.me)));
            for k in (0..self.flights.len()).filter(|&k| k != i) {
                let p = self.whereabouts(k);
                let lost = matches!(self.flights[k].phase, Phase::Lost(_));
                if p.place == n.place && !lost && !self.flights[k].bot {
                    let c = &self.fight.crafts[k];
                    let doing = if p.out > 0.0 {
                        Doing::Down
                    } else if p.gun.out {
                        Doing::Aim
                    } else {
                        Doing::Stand
                    };
                    all.push(see(Who::Player(c.id), c.team, doing, p));
                }
            }
        }
        all.retain(|x| (x.person.r - me.r).norm() < SIGHT);
        all
    }

    /// Where the axes of a place are now: its origin and their attitude.
    #[must_use]
    pub fn axes_of(&self, place: Place) -> Option<(Vec3, Attitude)> {
        match place {
            Place::Ship(id) => {
                let ship = &self.fight.crafts[self.fight.index(id)?].ship;
                Some((ship.r, ship.attitude.times(DECKS)))
            }
            Place::Pod(id) => self.pod_axes(id),
            Place::Quarter => {
                let body = Station::Tidewater.body();
                let angle = crate::station::cylinder_angle(self.ring_steps());
                let (at, turn) = gateway::quarter_axes(angle);
                Some((
                    self.by_wheel(body, at, Vec3::ZERO).0,
                    self.station_attitude(body).times(turn),
                ))
            }
            Place::Station(s) => {
                let (at, turn) = s.hall();
                Some((
                    self.by_wheel(s.body(), at, Vec3::ZERO).0,
                    self.station_attitude(s.body()).times(turn),
                ))
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::class::Class;

    /// Somebody on the mess deck of a Kestrel, for some steps under a steady push of the ship.
    fn under(mut me: Person, push: Vec3, wish: &Wish, steps: u32) -> (Person, f64) {
        let motion = Motion {
            push,
            ..Motion::STILL
        };
        let mut harm = 0.0;
        for _ in 0..steps {
            harm += me.go(ship(Class::Kestrel), Some(wish), &motion, |_| false);
        }
        (me, harm)
    }

    fn cook() -> Person {
        Person::standing(Place::Ship(1), Vec3::new(1.0, 20.3, 0.0), 0.0)
    }

    #[test]
    fn thrust_makes_a_floor_and_hard_pushes_tear_everybody_off() {
        let still = Wish::default();
        let ahead = |g: f64| Vec3::new(0.0, g * G0, 0.0);
        let aside = |g: f64| Vec3::new(0.0, 0.0, g * G0);
        // Half a g along the ship: one stands without boots.
        let loose = Person {
            loose: true,
            ..cook()
        };
        let me = under(loose, ahead(0.5), &still, 120).0;
        assert!(!me.adrift && (me.r - loose.r).norm() < 1e-9, "{me:?}");
        // Without any push one floats off without them, …
        assert!(under(loose, Vec3::ZERO, &still, 60).0.adrift);
        // … with them not, nor if the ship is pushed aside a little.
        assert!(!under(cook(), Vec3::ZERO, &still, 60).0.adrift);
        // A hand on something bears another g, but whoever walks has none to spare and only one sole
        // on the floor: 0.25 + 0.6 · 0.5 = 0.55 g with half a g of weight.
        assert!(!under(cook(), aside(1.4), &still, 60).0.adrift);
        let walk = Wish {
            way: Vec3::new(1.0, 0.0, 0.0),
            ..Wish::default()
        };
        let both = |z: f64| ahead(0.5) + aside(z);
        assert!(!under(cook(), both(0.53), &walk, 30).0.adrift);
        assert!(under(cook(), both(0.57), &walk, 30).0.adrift);
        // 2 g aside throw one against the wall, 1.9 m away: that takes sqrt(2 · 1.9 / 19.6) = 0.44 s
        // and ends with 8.6 m/s, which hurts.
        let (me, harm) = under(cook(), aside(2.0), &still, 24);
        assert!(me.r.z > -1.9 && harm == 0.0, "{me:?}");
        let (me, harm) = under(cook(), aside(2.0), &still, 40);
        assert!((me.r.z + 1.9).abs() < 0.05, "{me:?}");
        assert!((harm - (8.6 - 5.0) / 14.0).abs() < 0.08, "{harm}");
        // As soon as the main engine alone pushes they are on their feet again.
        assert!(!under(me, ahead(1.0), &still, 120).0.adrift);
    }

    #[test]
    fn hands_climb_against_a_g_but_not_against_two() {
        let shaft = Person {
            adrift: true,
            since: 9.0,
            pitch: 1.4,
            ..Person::standing(Place::Ship(1), Vec3::new(0.2, 24.0, 0.0), 0.0)
        };
        let up = Wish {
            way: Vec3::new(0.0, 2.0, 0.0),
            ..Wish::default()
        };
        let high = |g: f64| under(shaft, Vec3::new(0.0, g * G0, 0.0), &up, 60).0.r.y;
        assert!(high(1.0) > 24.3, "{}", high(1.0));
        assert!(high(2.0) < 24.0, "{}", high(2.0));
    }
}
