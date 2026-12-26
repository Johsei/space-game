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
//! While nobody sits at the helm the ship's computer flies as if the player were away
//! ([`State::unattended`]). Nobody is ever stranded: if the ship one is on is lost or leaves the
//! world, one is back at one's own helm.

use crate::constants::PI;
use crate::folk::Doing;
use crate::inside::{BODY, DOOR_OPENS, Joint, Plan, ship, station, turned};
use crate::pilot::{Attitude, Port, STEP, Station};
use crate::sortie::{Phase, State};
use crate::station::spoke;
use crate::vec3::Vec3;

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
/// Speed of the lifts, m/s.
pub const LIFT: f64 = 3.0;
/// People farther away than this are not in sight, m.
const SIGHT: f64 = 60.0;
/// From this far one can take the seat at the helm, m.
pub const SEAT_REACH: f64 = 1.9;

/// Speed of a jump, m/s. Nobody weighs anything here: one lets go of the floor …
const JUMP: f64 = 3.1;
/// … and the soles pull one back, m/s². That makes 0.8 m and a second in the air.
const PULL: f64 = 6.0;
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
    /// Where the feet are, on the floor below them, m.
    pub r: Vec3,
    /// How they move, m/s.
    pub v: Vec3,
    /// Where they look, rad as in [`spoke`]: 0 to the nose, growing to the left.
    pub heading: f64,
    /// What the ports they have gone through have turned them by: added to [`Walk::facing`].
    pub turned: f64,
    /// At the helm of their own ship.
    pub seated: bool,
    /// On the lift, to this height.
    pub lift: Option<f64>,
    /// Where they look, up, rad.
    pub pitch: f64,
    /// How high the soles are above the floor, m …
    pub up: f64,
    /// … and how fast they rise, m/s.
    pub rise: f64,
    /// How far they have ducked, 0 to 1.
    pub low: f64,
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
    /// Bent down.
    pub duck: bool,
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
    /// Something at `p` there is at `turned(p, angle) + at` here.
    pub angle: f64,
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
    /// Everything about them, position and heading in the axes of the one who looks.
    pub person: Person,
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
            seated: false,
            lift: None,
            pitch: 0.0,
            up: 0.0,
            rise: 0.0,
            low: 0.0,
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
        let air = if self.up > 0.0 && self.rise != 0.0 {
            GUN_SHAKE.1
        } else {
            0.0
        };
        (rest + shake + air) * (1.0 - 0.3 * self.low)
    }

    /// How far along `dir` (length 1) from `from` a shot meets this person, and whether it is in
    /// the head: an upright cylinder.
    fn struck(&self, from: Vec3, dir: Vec3) -> Option<(f64, bool)> {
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

    /// One step on foot. `wish` is how they want to move, m/s, unset if nobody knows; `duck` and
    /// `jump` what else they want.
    pub(crate) fn go(
        &mut self,
        plan: &Plan,
        wish: Option<(Vec3, bool, bool)>,
        open: impl Fn(u8) -> bool,
    ) {
        if let Some(stop) = self.lift {
            let way = LIFT * STEP.0;
            let left = stop - self.r.y;
            self.v = Vec3::ZERO;
            if left.abs() <= way {
                self.r.y = stop;
                self.lift = None;
            } else {
                self.r.y += way.copysign(left);
            }
            return;
        }
        if let Some((wish, duck, jump)) = wish {
            let step = STEP.0 / DUCKING;
            self.low = if duck {
                self.low + step
            } else {
                self.low - step
            }
            .clamp(0.0, 1.0);
            let ground = self.up <= plan.top(self.r, self.up) && self.rise <= 0.0;
            let grip = if ground { GRIP } else { GRIP / 10.0 };
            self.v = self.v + (wish - self.v) * (grip * STEP.0);
            if jump && ground && self.low < 0.5 {
                self.rise = JUMP;
            }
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
            self.rise -= PULL * STEP.0;
            self.up += self.rise * STEP.0;
            let most = (plan.ceiling(self.r) - self.tall() - 0.05).max(ground);
            if self.up > most {
                (self.up, self.rise) = (most, self.rise.min(0.0));
            }
        }
        if self.up <= ground {
            (self.up, self.rise) = (ground, 0.0);
        }
    }

    /// Goes through a port that turns everything by `angle`.
    fn cross(&mut self, place: Place, r: Vec3, angle: f64) {
        self.place = place;
        self.r = r;
        self.v = turned(self.v, angle);
        self.heading = wrapped(self.heading + angle);
        self.turned = wrapped(self.turned + angle);
    }
}

impl State {
    /// The plan of a place; `None` if the ship is not there.
    #[must_use]
    pub fn plan(&self, place: Place) -> Option<&'static Plan> {
        match place {
            Place::Station(s) => Some(station(s)),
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
                i.is_some_and(|i| matches!(self.flights[i].phase, Phase::Docked(_)))
            }
            Place::Station(station) => self.docked_at(Port { station, berth: n }).is_some(),
            Place::Pod(_) => false,
        }
    }

    /// Player `i` gets up from the helm.
    pub fn get_up(&mut self, i: usize) {
        let id = self.fight.crafts[i].id;
        let helm = ship(self.fight.crafts[i].ship.class).helm;
        let lost = matches!(self.flights[i].phase, Phase::Lost(_));
        if let Some(helm) = helm.filter(|_| self.flights[i].person.seated && !lost) {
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
        let near = me.seated || (me.lift.is_none() && (helm.at - me.r).norm() < SEAT_REACH);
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

    /// The lift under player `i` starts, if there is one with a stop that way.
    pub fn ride(&mut self, i: usize, up: bool) {
        let me = self.flights[i].person;
        if me.seated || me.lift.is_some() || me.out > 0.0 || me.up > 0.0 {
            return;
        }
        let stop = self.plan(me.place).and_then(|p| p.stop(me.r, up));
        self.flights[i].person.lift = stop;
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
            }
            self.flights[i].person = me;
            return;
        };
        let mut shot = false;
        let wish = walk.map(|w| {
            me.heading = wrapped(w.facing + me.turned);
            me.pitch = w.pitch.clamp(-LOOK_UP, LOOK_UP);
            let armed = w.armed && self.may_shoot(i) && me.lift.is_none();
            // Nobody shoots while they run for their life.
            let sprint = w.sprint && w.ahead > 0.5 && !w.duck && !w.aim && !w.fire;
            if me.gun.out != armed {
                me.gun.out = armed;
                me.gun.wait = me.gun.wait.max(0.35);
            }
            me.gun.aimed = armed && w.aim && me.gun.loading <= 0.0;
            shot = me.gun.pass(w.fire && !sprint, w.load);
            let most = if w.duck || me.low > 0.5 {
                DUCKED
            } else if me.gun.aimed {
                AIMED
            } else if sprint {
                SPRINT
            } else {
                RUN
            };
            let ahead = spoke(me.heading);
            let right = Vec3::new(-ahead.z, 0.0, ahead.x);
            let wish = ahead * w.ahead + right * w.aside;
            (wish / wish.norm().max(1.0) * most, w.duck, w.jump)
        });
        let place = me.place;
        me.go(plan, wish, |n| self.passable(place, n));
        if me.lift.is_none() {
            self.make_room(i, &mut me, plan);
        }
        let (n, near) = plan.fold(me.r);
        if near.x > plan.port {
            self.pass(&mut me, n);
        }
        self.flights[i].person = me;
        if shot && !self.fight.mirror {
            let team = self.fight.crafts[i].team;
            self.shoot(Who::Player(own), team, &me, me.spread());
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
            if p.place != me.place || p.seated || p.lift.is_some() || p.health <= 0.0 {
                continue;
            }
            let off = Vec3::new(to.x - p.r.x, 0.0, to.z - p.r.z);
            let gap = off.norm();
            let over = (to.y + me.up - p.r.y - p.up).abs() > 1.2;
            if gap < APART && gap > 1e-6 && !over {
                to = to + off * ((APART / gap - 1.0) * share);
            }
        }
        if to != me.r {
            let place = me.place;
            me.r = plan.stand_over(to, me.up, |n| self.passable(place, n));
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

    /// Over the sill of a port.
    fn pass(&self, me: &mut Person, n: u8) {
        match me.place {
            Place::Ship(id) => {
                let joint = self.fight.index(id).and_then(|k| self.joint(k));
                if let Some((port, j)) = joint {
                    me.cross(Place::Station(port.station), j.out(me.r), j.angle);
                }
            }
            Place::Station(station) => {
                let port = Port { station, berth: n };
                if let Some(k) = self.docked_at(port)
                    && let Some((_, j)) = self.joint(k)
                {
                    let id = self.fight.crafts[k].id;
                    me.cross(Place::Ship(id), j.back(me.r), -j.angle);
                }
            }
            Place::Pod(_) => {}
        }
    }

    /// The places one can walk to from where player `i` is, the own one first.
    #[must_use]
    pub fn neighbours_of(&self, i: usize) -> Vec<Neighbour> {
        let place = self.flights[i].person.place;
        let mut all = vec![Neighbour {
            place,
            angle: 0.0,
            at: Vec3::ZERO,
        }];
        // Everything by way of the hall
        let (hall, back) = match place {
            Place::Pod(_) => return all,
            Place::Station(s) => (s, None),
            Place::Ship(id) => {
                let joint = self.fight.index(id).and_then(|k| self.joint(k));
                let Some((port, j)) = joint else {
                    return all;
                };
                all.push(Neighbour {
                    place: Place::Station(port.station),
                    angle: -j.angle,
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
                angle: j.angle - back.map_or(0.0, |b| b.angle),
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
        let mut all = Vec::new();
        for n in self.neighbours_of(i) {
            let see = |who, team, doing, p: Person| {
                let person = Person {
                    r: turned(p.r, n.angle) + n.at,
                    v: turned(p.v, n.angle),
                    heading: wrapped(p.heading + n.angle),
                    ..p
                };
                Someone {
                    who,
                    team,
                    doing,
                    person,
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
                Some((ship.r, ship.attitude))
            }
            Place::Pod(id) => self.pod_axes(id),
            Place::Station(s) => {
                let (at, angle) = s.hall();
                let turn = Attitude::about(Vec3::new(0.0, 1.0, 0.0), angle);
                Some((
                    self.by_wheel(at, Vec3::ZERO).0,
                    self.station_attitude().times(turn),
                ))
            }
        }
    }
}
