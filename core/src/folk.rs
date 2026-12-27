//! The people of ships and stations who are nobody's player (E-064): what they do all day, how
//! they give way, and how they defend their ship.
//!
//! They exist where a player on foot could meet them, and on every ship that is boarded; who
//! comes back later meets others. By day they go from one thing that stands around to the next
//! ([`Plan::spots`]), do something there for a while, talk to each other, and step aside for
//! whoever comes their way. When boarders burn through the hull, a part of the crew holds the
//! bridge and the others go behind something from where they see the hole. Whoever sees an enemy
//! turns, aims and fires in bursts, ducks or steps aside in between, and looks for them where they
//! were seen last. Boarders of the own team follow the player who leads them.
//!
//! They walk, jump and shoot by the same rules as a player ([`Person`]); how well they aim is
//! their [`Skill`]. All numbers are provisional.

use crate::bots::Skill;
use crate::class::Class;
use crate::constants::PI;
use crate::inside::{Leg, Plan, Spot, What};
use crate::person::{APART, EYES, Person, Place, SPRINT, Who, Wish, wrapped};
use crate::pilot::STEP;
use crate::rng::Rng;
use crate::sortie::{Phase, State};
use crate::station::{Station, spoke};
use crate::vec3::Vec3;

/// Steps between two looks whether anybody has to be there.
const ROLL_CALL: u32 = 30;
/// Where no player is they are forgotten after this time, s.
const FORGET: f64 = 20.0;
/// Walking pace, m/s: the slowest and the fastest of them.
const PACE: (f64, f64) = (1.0, 1.45);
/// With the gun in the hand.
const HURRY: f64 = 3.4;
/// The next errand is not farther away than this, m.
const ERRAND: f64 = 45.0;
/// How long somebody stays with one thing, s.
const STAY: (f64, f64) = (7.0, 28.0);
/// They begin to give way at this distance, m.
const ROOM: f64 = 1.5;
/// Steps between two looks around of the same person.
const LOOK_BEAT: u32 = 6;
/// How far they see, m.
const EYESIGHT: f64 = 32.0;
/// Half the angle in which somebody without a suspicion notices an enemy, rad.
const FIELD: f64 = 1.3;
/// How fast they turn in a fight, rad/s.
const TURN: f64 = 5.5;
/// So near they hear somebody whom they do not see, and go and look, m.
const HEARING: f64 = 10.0;
/// How long they look at the place where an enemy has gone out of sight, s.
const WATCH: f64 = 2.5;
/// Whoever is this near when a piece of the hull comes in, m, needs so long to come round, s.
const BANG: (f64, f64) = (14.0, 1.8);
/// How far a companion stays behind who leads them, m.
const FOLLOW: f64 = 2.2;

/// The docks of Tidewater are kilometres long: so many people are there, all within the first distance
/// of a player, m. Whoever is left behind farther than the second one goes on somewhere ahead, out of
/// sight.
const DOCKERS: u32 = 18;
/// These places are too big for people everywhere.
const WIDE: [Place; 2] = [Place::Station(Station::Tidewater), Place::Quarter];
/// See [`DOCKERS`].
const AROUND: (f64, f64) = (105.0, 130.0);
/// Nobody sees them come and go from this far, m.
const UNSEEN: f64 = 62.0;

/// What somebody does; decides how they look.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Doing {
    /// Stands or walks.
    #[default]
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

impl Doing {
    /// All of them.
    pub const ALL: [Self; 11] = [
        Self::Stand,
        Self::Talk,
        Self::Work,
        Self::Drink,
        Self::Look,
        Self::Sit,
        Self::Guard,
        Self::Aim,
        Self::Yield,
        Self::Down,
        Self::Brace,
    ];
}

/// Why somebody is there.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Role {
    /// Belongs to the station.
    Local,
    /// Belongs to the ship.
    Crew,
    /// Has come along with the player of the ship with this number; 0: nobody leads them, they go
    /// for the bridge by themselves (E-065).
    Boarder(u32),
}

/// Somebody who is no player.
#[derive(Clone, Debug, PartialEq)]
pub struct Folk {
    /// Number, unique among them.
    pub id: u32,
    /// Their team; 0: nobody's.
    pub team: u32,
    /// Why they are there.
    pub role: Role,
    /// Where they are and how they stand.
    pub me: Person,
    /// What they do.
    pub doing: Doing,
    mind: Mind,
}

/// What somebody thinks of.
#[derive(Clone, Debug, PartialEq)]
struct Mind {
    skill: Skill,
    pace: f64,
    /// Where they want to be, where they look there, and what they do.
    goal: Vec3,
    looks: f64,
    task: Doing,
    /// Seconds left with that; it counts once they are there.
    stay: f64,
    /// The next stretch of the way, and seconds until they think about it again.
    next: Vec3,
    think: f64,
    /// Seconds without getting nearer.
    stuck: f64,
    /// Who they fight, how long they have seen them, or below zero, how long not any more.
    foe: Option<Who>,
    seen: f64,
    last: Vec3,
    /// Shots left of the burst, and seconds until the next thing in the fight.
    burst: u32,
    beat: f64,
    /// Ducks until the next burst.
    hide: bool,
    /// Steps aside, -1, 0 or 1.
    dodge: f64,
    /// Seconds until they have come round after a bang.
    dazed: f64,
    /// Their place when there is an alarm.
    post: Vec3,
    /// Goes after those who hide.
    hunts: bool,
}

/// The people of one place.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Crowd {
    /// Where.
    pub place: Place,
    /// Seconds since a player could meet them.
    pub idle: f64,
    /// Where boarders have come in, or are about to.
    pub alarm: Option<Vec3>,
    /// The ship has been taken: nobody fights any more.
    pub beaten: bool,
    /// Seconds since the last boarder was beaten.
    pub calm: f64,
}

impl Folk {
    /// Somebody as the host tells of them: only what one sees.
    #[must_use]
    pub fn told(id: u32, team: u32, role: Role, doing: Doing, me: Person) -> Self {
        let mut dice = Rng::new(0, &[]);
        let who = someone(id, team, role, me, Skill::Easy, &mut dice);
        Self { doing, ..who }
    }

    /// Whether they still do something.
    #[must_use]
    pub fn awake(&self) -> bool {
        !matches!(self.doing, Doing::Down | Doing::Yield)
    }
}

impl Skill {
    /// How far off a shot of somebody of the crew is, one standard deviation, rad.
    const fn hand(self) -> f64 {
        match self {
            Self::Easy => 0.1,
            Self::Medium => 0.07,
            Self::Hard => 0.045,
        }
    }

    /// Seconds from seeing somebody to the first shot, and between two bursts.
    const fn nerve(self) -> (f64, f64) {
        match self {
            Self::Easy => (1.2, 2.4),
            Self::Medium => (0.85, 1.7),
            Self::Hard => (0.55, 1.1),
        }
    }
}

/// How many people a ship of a class has on board besides its player, and how many of them hold
/// the bridge.
#[must_use]
pub const fn crew(class: Class) -> (u32, u32) {
    match class {
        Class::Kestrel => (3, 1),
        Class::Heron => (5, 2),
        Class::Albatross => (7, 2),
    }
}

fn flat(p: Vec3) -> f64 {
    (p.x * p.x + p.z * p.z).sqrt()
}

/// The direction of a way, rad as in [`spoke`].
fn along(d: Vec3) -> f64 {
    libm::atan2(-d.z, d.x)
}

const fn task(what: What) -> Doing {
    match what {
        What::Table | What::Counter => Doing::Drink,
        What::Bench => Doing::Sit,
        What::Crate | What::Console | What::Suits | What::Fixed => Doing::Work,
        What::Planter
        | What::Bunk
        | What::Globe
        | What::Tree
        | What::Spoke
        | What::House
        | What::Water
        | What::Cab
        | What::Capsule => Doing::Look,
    }
}

/// Somebody new at `at`.
fn someone(id: u32, team: u32, role: Role, me: Person, skill: Skill, dice: &mut Rng) -> Folk {
    Folk {
        id,
        team,
        role,
        doing: Doing::Stand,
        mind: Mind {
            skill,
            pace: dice.range(PACE.0, PACE.1),
            goal: me.r,
            looks: me.heading,
            task: Doing::Stand,
            stay: dice.range(0.0, STAY.0),
            next: me.r,
            think: 0.0,
            stuck: 0.0,
            foe: None,
            seen: 0.0,
            last: me.r,
            burst: 0,
            beat: 0.0,
            hide: false,
            dodge: 0.0,
            dazed: 0.0,
            post: me.r,
            hunts: dice.below(2) == 0,
        },
        me,
    }
}

/// Where somebody stands best to hold a room against boarders who come in at `hole`: some metres
/// away, with a view of it over something to duck behind. The best first, not two side by side.
fn posts(plan: &Plan, hole: Vec3) -> Vec<Vec3> {
    let chest = Vec3::new(0.0, 1.1, 0.0);
    let mut all: Vec<(f64, Vec3)> = Vec::new();
    let near = |p: Vec3| (p.y - hole.y).abs() < 1.5 && flat(p - hole) > 2.5;
    let mut rate = |p: Vec3| {
        let to = hole + chest - p;
        let clear = |high: f64| {
            let from = p + Vec3::new(0.0, high, 0.0);
            let way = hole + chest - from;
            plan.reach(from, way / way.norm(), way.norm(), |_| false) > way.norm() - 0.5
        };
        let far = flat(to);
        let mut cost = (far - 6.5).abs();
        if !clear(EYES.0) {
            cost += 9.0;
        } else if !clear(EYES.1 - 0.1) {
            // Something to duck behind
            cost -= 5.0;
        }
        all.push((cost, p));
    };
    for s in plan.spots().iter().filter(|s| near(s.at)) {
        rate(s.at);
    }
    for a in plan.areas.iter().filter(|a| near(a.mid())) {
        rate(a.nearest(a.mid(), false));
    }
    all.sort_by(|a, b| a.0.total_cmp(&b.0));
    let mut best: Vec<Vec3> = Vec::new();
    for (_, p) in all {
        if best.iter().all(|q| (*q - p).norm() > 1.3) {
            best.push(p);
        }
    }
    best
}

impl State {
    /// One step for all who are no players.
    pub(crate) fn live(&mut self) {
        if self.fight.mirror {
            for k in 0..self.folk.len() {
                let mut f = self.folk[k].clone();
                if let Some(plan) = self.plan(f.me.place) {
                    f.me.go(plan, None, &self.motion_of(f.me.place), |_| false);
                }
                self.folk[k] = f;
            }
            return;
        }
        if self.fight.steps.is_multiple_of(ROLL_CALL) {
            self.roll_call();
        }
        for k in 0..self.folk.len() {
            self.act(k);
        }
        for k in 0..self.folk.len() {
            self.step_aside(k);
        }
    }

    /// Whoever a player could meet has to be there; the others may go.
    fn roll_call(&mut self) {
        let mut wanted: Vec<Place> = self.boats.iter().map(|b| Place::Ship(b.on)).collect();
        for i in 0..self.flights.len() {
            let lost = matches!(self.flights[i].phase, Phase::Lost(_));
            if !self.flights[i].person.seated && !lost && !self.flights[i].bot {
                wanted.extend(self.neighbours_of(i).iter().map(|n| n.place));
            }
        }
        for &place in &wanted {
            if !matches!(place, Place::Pod(_)) && !self.crowds.iter().any(|c| c.place == place) {
                self.gather(place);
            }
        }
        let mut gone = Vec::new();
        for c in &mut self.crowds {
            c.idle = if wanted.contains(&c.place) {
                0.0
            } else {
                c.idle + f64::from(ROLL_CALL) * STEP.0
            };
            // Whoever has fought for a ship is still there later, on their feet or not.
            if c.idle > FORGET && c.alarm.is_none() {
                gone.push(c.place);
            }
        }
        self.follow_players();
        self.crowds.retain(|c| !gone.contains(&c.place));
        self.folk.retain(|f| !gone.contains(&f.me.place));
        // Companions go where the one goes who leads them.
        let leaders: Vec<(u32, Place)> = (self.fight.crafts.iter().zip(&self.flights))
            .map(|(c, f)| (c.id, f.person.place))
            .collect();
        self.folk.retain(|f| match f.role {
            Role::Boarder(id) => id == 0 || leaders.contains(&(id, f.me.place)),
            _ => true,
        });
    }

    /// Where players are in one half of Tidewater, or will be when they get out of their capsule.
    fn visitors(&self, place: Place) -> Vec<(Vec3, Vec3)> {
        let all = self.flights.iter().filter(|f| !f.person.seated && !f.bot);
        let there = |p: &Person| {
            let far = Vec3::new(1e9, 0.0, 0.0);
            let now = if p.place == place { p.r } else { far };
            let to = p.trip.and_then(|t| crate::rail::stop(p.place, t.to));
            let to = to.filter(|s| s.place == place).map(|s| s.foot);
            let goal = to.or((p.trip.is_none() && p.place == place).then_some(p.r));
            goal.map(|g| (now, g))
        };
        all.filter_map(|f| there(&f.person)).collect()
    }

    /// Spots where nobody sees somebody appear, near a player or where one gets out soon.
    fn ahead(&self, place: Place, plan: &Plan, unseen: bool) -> Vec<Spot> {
        let players = self.visitors(place);
        let far = |s: &Spot, p: Vec3| plan.gap(s.at, p).norm();
        let mut all: Vec<Spot> = Vec::new();
        for &(_, to) in &players {
            all.extend(plan.spots_around(to, AROUND.0));
        }
        all.retain(|s| !unseen || players.iter().all(|&(now, _)| far(s, now) > UNSEEN));
        all
    }

    /// The people of the docks and of the country stay where the players are.
    fn follow_players(&mut self) {
        for place in WIDE {
            self.follow_in(place);
        }
    }

    fn follow_in(&mut self, place: Place) {
        let players = self.visitors(place);
        let Some(plan) = self.plan(place) else {
            return;
        };
        let left = |f: &Folk| {
            let far = |p: Vec3| plan.gap(f.me.r, p).norm() > AROUND.1;
            f.me.place == place && players.iter().all(|&(now, to)| far(now) && far(to))
        };
        let lost: Vec<usize> = (0..self.folk.len())
            .filter(|&k| left(&self.folk[k]))
            .collect();
        if lost.is_empty() || players.is_empty() {
            return;
        }
        let spots = self.ahead(place, plan, true);
        if spots.is_empty() {
            return;
        }
        for k in lost {
            #[allow(clippy::cast_possible_truncation)] // A few hundred
            let s = spots[self.dice.below(spots.len() as u32) as usize];
            let taken = |f: &Folk| f.me.place == place && (f.me.r - s.at).norm() < 1.2;
            if self.folk.iter().any(taken) {
                continue;
            }
            let f = &mut self.folk[k];
            f.me = Person::standing(place, s.at, s.looks);
            (f.mind.goal, f.mind.next, f.mind.looks) = (s.at, s.at, s.looks);
            (f.doing, f.mind.task) = (task(s.what), task(s.what));
        }
    }

    /// Adds somebody.
    pub(crate) fn add_folk(&mut self, team: u32, role: Role, me: Person) -> usize {
        self.next_folk += 1;
        let who = someone(self.next_folk, team, role, me, self.guards, &mut self.dice);
        self.folk.push(who);
        self.folk.len() - 1
    }

    /// The people of a place are there from now on, each at something to do.
    pub(crate) fn gather(&mut self, place: Place) {
        let Some(plan) = self.plan(place) else {
            return;
        };
        self.crowds.push(Crowd {
            place,
            idle: 0.0,
            alarm: None,
            beaten: false,
            calm: 0.0,
        });
        let (count, bridge, team, role) = match place {
            Place::Station(Station::Carillon) => (14, 0, 0, Role::Local),
            Place::Station(Station::Highwatch) => (9, 0, 0, Role::Local),
            Place::Station(Station::Longshore) => (4, 0, 0, Role::Local),
            Place::Ship(id) => {
                let Some(i) = self.fight.index(id) else {
                    return;
                };
                let c = &self.fight.crafts[i];
                let (all, bridge) = crew(c.ship.class);
                // Whoever gets up on their own bridge has just seen who is there.
                let own = !self.flights[i].bot && self.flights[i].person.place == place;
                (all, if own { 0 } else { bridge }, c.team, Role::Crew)
            }
            Place::Station(Station::Tidewater) => (DOCKERS, 0, 0, Role::Local),
            Place::Quarter => (26, 0, 0, Role::Local),
            Place::Pod(_) => return,
        };
        let spots = if WIDE.contains(&place) {
            self.ahead(place, plan, false)
        } else {
            plan.spots()
        };
        // A small cockpit has room for nobody but whoever gets out of its seat.
        let on_bridge = |s: &Spot| plan.on_bridge(s.at);
        let bridge = if spots.iter().any(on_bridge) {
            bridge
        } else {
            0
        };
        for k in 0..count {
            let deck: Vec<&Spot> = spots
                .iter()
                .filter(|s| on_bridge(s) == (k < bridge))
                .collect();
            // The first of six that has nobody beside it yet.
            let mut at = plan.helm.map(|h| (h.beside, 0.0, Doing::Stand));
            for _ in 0..6 {
                if deck.is_empty() {
                    break;
                }
                #[allow(clippy::cast_possible_truncation)] // A few hundred
                let s = deck[self.dice.below(deck.len() as u32) as usize];
                let here = |f: &Folk| f.me.place == place && (f.me.r - s.at).norm() < 1.2;
                if !self.folk.iter().any(here) {
                    at = Some((s.at, s.looks, task(s.what)));
                    break;
                }
            }
            let Some((r, looks, doing)) = at else {
                continue;
            };
            let n = self.add_folk(team, role, Person::standing(place, r, looks));
            let stay = self.dice.range(0.0, STAY.1);
            let f = &mut self.folk[n];
            (f.doing, f.mind.task, f.mind.stay) = (doing, doing, stay);
        }
    }

    /// Boarders are about to come in at `hole` of ship `id`: everybody to their posts.
    pub(crate) fn raise_alarm(&mut self, id: u32, hole: Vec3) {
        let place = Place::Ship(id);
        if !self.crowds.iter().any(|c| c.place == place) {
            self.gather(place);
        }
        let Some(plan) = self.plan(place) else {
            return;
        };
        let class = self
            .fight
            .index(id)
            .map(|i| self.fight.crafts[i].ship.class);
        let bridge = class.map_or(1, |c| crew(c).1);
        let Some(crowd) = self.crowds.iter_mut().find(|c| c.place == place) else {
            return;
        };
        if crowd.beaten {
            return;
        }
        crowd.alarm = Some(hole);
        let mut free = posts(plan, hole).into_iter();
        let mut kept = 0;
        for f in &mut self.folk {
            if f.me.place != place || f.role != Role::Crew || !f.awake() {
                continue;
            }
            let there = plan.on_bridge(f.me.r);
            if there && kept < bridge {
                kept += 1;
                f.mind.post = f.me.r;
                f.mind.hunts = false;
            } else {
                f.mind.post = free.next().unwrap_or(f.me.r);
            }
            f.mind.think = 0.0;
        }
    }

    /// A piece of the hull of ship `id` comes in at `hole`.
    pub(crate) fn daze(&mut self, id: u32, hole: Vec3) {
        for f in &mut self.folk {
            let near = (f.me.r - hole).norm() < BANG.0;
            if f.me.place == Place::Ship(id) && f.role == Role::Crew && near {
                f.mind.dazed = BANG.1;
            }
        }
    }

    /// Everybody of the crew of ship `id` who is still on their feet gives up.
    pub(crate) fn give_up(&mut self, id: u32) {
        let place = Place::Ship(id);
        for c in self.crowds.iter_mut().filter(|c| c.place == place) {
            c.beaten = true;
        }
        for f in &mut self.folk {
            if f.me.place == place && f.role == Role::Crew && f.awake() {
                f.doing = Doing::Yield;
                f.me.v = Vec3::ZERO;
                f.me.low = 0.0;
                f.me.gun.out = false;
            }
        }
    }

    /// The fight for ship `id` of `team` is over: whoever has come to take it is led away, and its
    /// own people are on their feet again.
    pub(crate) fn recover(&mut self, id: u32, team: u32) {
        let here = Place::Ship(id);
        self.folk.retain(|f| f.me.place != here || f.team == team);
        for f in self.folk.iter_mut().filter(|f| f.me.place == here) {
            if f.role == Role::Crew {
                (f.me.health, f.me.gun.out) = (1.0, false);
                f.mind.task = Doing::Stand;
                f.doing = Doing::Stand;
                (f.mind.stay, f.mind.think) = (0.0, 0.0);
                (f.mind.foe, f.mind.seen) = (None, 0.0);
            }
        }
    }

    /// Somebody is hit from somebody at `from`; answers whether they fall.
    pub(crate) fn hit_folk(&mut self, id: u32, harm: f64, from: Vec3) -> bool {
        let Some(f) = self.folk.iter_mut().find(|f| f.id == id) else {
            return false;
        };
        let down = f.me.hurt(harm);
        // Now they know where to look.
        f.mind.last = from;
        if f.mind.foe.is_none() {
            f.mind.seen = -0.1;
        }
        if down {
            f.doing = Doing::Down;
            f.me.v = Vec3::ZERO;
            f.me.gun = crate::person::Gun::FULL;
        }
        down
    }

    /// Whether anybody of the crew of a ship still holds its bridge.
    #[must_use]
    pub fn bridge_held(&self, id: u32, team: u32) -> bool {
        let place = Place::Ship(id);
        let Some(plan) = self.plan(place) else {
            return true;
        };
        let there = |r: Vec3| plan.on_bridge(r);
        let folk = (self.folk.iter())
            .any(|f| f.me.place == place && f.team != team && f.awake() && there(f.me.r));
        let players = (0..self.flights.len()).any(|i| {
            let p = self.whereabouts(i);
            self.fight.crafts[i].team != team
                && p.place == place
                && p.out <= 0.0
                && !self.flights[i].bot
                && there(p.r)
        });
        folk || players
    }

    /// Everybody in a place besides folk `k`: position, speed, and whether it is a player.
    fn others(&self, k: usize) -> Vec<(Vec3, Vec3, bool)> {
        let place = self.folk[k].me.place;
        let players = self.flights.iter().map(|f| (&f.person, true));
        let folk = self.folk.iter().enumerate().filter(|(j, _)| *j != k);
        players
            .filter(|(p, _)| p.out <= 0.0 && !p.seated)
            .chain(
                folk.filter(|(_, f)| f.doing != Doing::Down)
                    .map(|(_, f)| (&f.me, false)),
            )
            .filter(|(p, _)| p.place == place && p.lift.is_none() && p.trip.is_none())
            .map(|(p, player)| (p.r, p.v, player))
            .collect()
    }

    /// One step of folk `k`.
    fn act(&mut self, k: usize) {
        let mut f = self.folk[k].clone();
        if !f.awake() {
            return;
        }
        let Some(plan) = self.plan(f.me.place) else {
            return;
        };
        let crowd = self.crowds.iter().find(|c| c.place == f.me.place).copied();
        let alarm = crowd.and_then(|c| c.alarm);
        let fights = match f.role {
            Role::Local => false,
            Role::Crew => alarm.is_some(),
            Role::Boarder(_) => crowd.is_none_or(|c| !c.beaten),
        };
        // How they want to move, m/s, and the way they look.
        let motion = self.motion_of(f.me.place);
        let mut wish;
        let (mut shot, mut duck) = (false, false);
        if f.mind.dazed > 0.0 {
            f.mind.dazed -= STEP.0;
            let low = Wish {
                duck: true,
                braced: true,
                ..Wish::default()
            };
            f.me.go(plan, Some(&low), &motion, |_| false);
            self.folk[k] = f;
            return;
        }
        if f.team != 0 && f.role != Role::Local {
            self.look_out(&mut f, plan, alarm.is_some());
        }
        f.me.gun.out = fights || f.mind.foe.is_some();
        if f.mind.foe.is_some() {
            (wish, duck, shot) = self.combat(&mut f, plan);
        } else {
            f.me.pitch *= 0.9;
            f.me.gun.pass(false, f.me.gun.rounds < 5);
            if fights {
                self.stand_guard(&mut f, alarm);
                wish = self.walk_on(&mut f, plan, HURRY);
                f.doing = Doing::Guard;
            } else {
                wish = self.routine(&mut f, plan);
            }
        }
        if f.me.lift.is_none() && !f.me.steady(&motion) {
            // Nobody walks or aims while the ship throws them about.
            f.doing = Doing::Brace;
            (wish, duck, shot) = (Vec3::ZERO, true, false);
        }
        if wish == Vec3::ZERO && f.me.lift.is_none() {
            f.me.v = f.me.v * 0.8;
        }
        if f.doing != Doing::Sit && f.me.lift.is_none() {
            wish = wish + self.let_pass(k, &f, wish);
        }
        let most = wish.norm().max(1e-9);
        let wish = Wish {
            way: wish * (SPRINT.min(most) / most),
            duck,
            jump: false,
            braced: true,
        };
        f.me.go(plan, Some(&wish), &motion, |_| false);
        if shot {
            let led = matches!(f.role, Role::Boarder(id) if id != 0);
            let spread = f.mind.skill.hand() * if led { 0.7 } else { 1.0 };
            self.shoot(Who::Folk(f.id), f.team, &f.me, spread);
        }
        self.folk[k] = f;
    }

    /// Goes on with what they do by day; answers how they want to move.
    fn routine(&mut self, f: &mut Folk, plan: &Plan) -> Vec3 {
        let there = flat(f.me.r - f.mind.goal) < 0.22 && (f.me.r.y - f.mind.goal.y).abs() < 0.5;
        if !there {
            if f.doing != Doing::Stand && flat(f.me.r - f.mind.goal) < 1.3 {
                // Only stepped aside for a moment.
                f.doing = Doing::Stand;
            }
            f.doing = Doing::Stand;
            return self.walk_on(f, plan, f.mind.pace);
        }
        f.mind.stuck = 0.0;
        f.me.heading = towards(f.me.heading, f.mind.looks, 3.0);
        let turned = wrapped(f.mind.looks - f.me.heading).abs() < 0.3;
        f.doing = if turned { f.mind.task } else { Doing::Stand };
        f.mind.stay -= STEP.0;
        if f.mind.stay <= 0.0 {
            self.next_errand(f, plan);
        }
        Vec3::ZERO
    }

    /// Something new to do.
    fn next_errand(&mut self, f: &mut Folk, plan: &Plan) {
        f.mind.stay = self.dice.range(STAY.0, STAY.1);
        f.mind.think = 0.0;
        f.mind.stuck = 0.0;
        let place = f.me.place;
        let near = |r: Vec3| (r - f.me.r).norm() < ERRAND;
        // Now and then a chat with somebody who has the time.
        let idle: Vec<usize> = (self.folk.iter().enumerate())
            .filter(|(_, o)| o.id != f.id && o.me.place == place && near(o.me.r))
            .filter(|(_, o)| o.awake() && o.me.v.norm() < 0.1 && o.doing != Doing::Talk)
            .filter(|(_, o)| (o.me.r - f.me.r).norm() < 18.0)
            .map(|(j, _)| j)
            .collect();
        if !idle.is_empty() && self.dice.next_f64() < 0.35 {
            #[allow(clippy::cast_possible_truncation)] // A dozen
            let j = idle[self.dice.below(idle.len() as u32) as usize];
            let r = self.folk[j].me.r;
            let back = r + spoke(self.folk[j].me.heading + PI) * 1.0;
            let from = (f.me.r - r) / flat(f.me.r - r).max(0.1);
            let at = [r + from, back].into_iter().find(|&p| plan.free(p));
            if let Some(at) = at {
                f.mind.goal = at;
                f.mind.looks = along(r - at);
                f.mind.task = Doing::Talk;
                let o = &mut self.folk[j];
                if o.doing != Doing::Sit {
                    o.mind.looks = along(at - r);
                    o.mind.task = Doing::Talk;
                    o.mind.stay = f.mind.stay + 6.0;
                }
                return;
            }
        }
        let taken = |s: &Spot| {
            let here = |o: &Folk| o.id != f.id && (o.mind.goal - s.at).norm() < 1.0;
            self.folk.iter().any(|o| o.me.place == place && here(o))
        };
        let spots: Vec<Spot> = plan
            .spots_around(f.me.r, ERRAND)
            .into_iter()
            .filter(|s| near(s.at) && flat(s.at - f.me.r) > 1.5 && !taken(s))
            .collect();
        if spots.is_empty() {
            return;
        }
        #[allow(clippy::cast_possible_truncation)] // A few hundred
        let s = spots[self.dice.below(spots.len() as u32) as usize];
        (f.mind.goal, f.mind.looks, f.mind.task) = (s.at, s.looks, task(s.what));
    }

    /// The next stretch of the way to their goal at this pace, m/s; answers how they want to move.
    fn walk_on(&mut self, f: &mut Folk, plan: &Plan, pace: f64) -> Vec3 {
        if f.me.lift.is_some() {
            return Vec3::ZERO;
        }
        let to = f.mind.goal - f.me.r;
        if flat(to) < 0.2 && to.y.abs() < 0.5 {
            return Vec3::ZERO;
        }
        f.mind.think -= STEP.0;
        if f.mind.think <= 0.0 || flat(f.mind.next - f.me.r) < 0.2 {
            f.mind.think = 0.7;
            match plan.way(f.me.r, f.mind.goal) {
                Some(Leg::Walk(p)) => f.mind.next = p,
                Some(Leg::Ride(up)) => {
                    f.me.lift = plan.stop(f.me.r, up);
                    f.mind.next = f.me.r;
                    f.mind.think = 0.0;
                    return Vec3::ZERO;
                }
                None => {
                    // No way there: something else.
                    f.mind.goal = f.me.r;
                    f.mind.post = f.me.r;
                    return Vec3::ZERO;
                }
            }
        }
        // Whoever does not get on thinks of something else.
        let slow = f.me.v.norm() < pace * 0.25;
        f.mind.stuck = if slow { f.mind.stuck + STEP.0 } else { 0.0 };
        if f.mind.stuck > 4.0 && f.role != Role::Local && f.me.gun.out {
            f.mind.stuck = 0.0;
        } else if f.mind.stuck > 4.0 {
            self.next_errand(f, plan);
            return Vec3::ZERO;
        }
        let way = f.mind.next - f.me.r;
        let far = flat(way);
        let looks = along(way);
        f.me.heading = towards(f.me.heading, looks, if pace > 2.0 { 7.0 } else { 3.5 });
        // Nobody walks sideways: first they turn.
        let ready = libm::cos(wrapped(looks - f.me.heading)).max(0.0);
        let last = flat(f.mind.goal - f.me.r);
        let pace = pace * ready * (last / 0.5).clamp(0.25, 1.0);
        Vec3::new(way.x, 0.0, way.z) / far.max(1e-6) * pace
    }

    /// Where somebody stands who waits for a fight.
    fn stand_guard(&mut self, f: &mut Folk, alarm: Option<Vec3>) {
        let mut looks = alarm.map_or(f.me.heading, |a| along(a - f.me.r));
        if let Role::Boarder(id) = f.role
            && let Some(i) = self.fight.index(id)
        {
            // Behind who leads them, each at another side.
            let lead = self.flights[i].person;
            let far = (lead.r - f.me.r).norm();
            looks = lead.heading;
            if (f.mind.goal - lead.r).norm() > FOLLOW * 1.6 && far > FOLLOW {
                let side = f64::from(f.id % 3) - 1.0;
                let at = lead.r - spoke(lead.heading + side * 0.6) * FOLLOW;
                let plan = self.plan(f.me.place);
                f.mind.goal = plan.map_or(lead.r, |p| p.stand(at, |_| false));
            }
            if far > 7.0 {
                f.mind.pace = HURRY * 1.4;
            }
        } else {
            if f.role == Role::Boarder(0)
                && let Some(helm) = self.plan(f.me.place).and_then(|p| p.helm)
            {
                f.mind.post = helm.beside;
            }
            if (f.mind.goal - f.mind.post).norm() > 1.0 {
                f.mind.goal = f.mind.post;
                f.mind.think = 0.0;
            }
        }
        if flat(f.mind.goal - f.me.r) < 0.3 {
            f.me.heading = towards(f.me.heading, looks, 3.0);
        }
    }

    /// Who could be fought by somebody of a team in a place: who, where, how high, how they move.
    fn foes(&self, f: &Folk) -> Vec<(Who, Person)> {
        let mut all = Vec::new();
        for i in 0..self.flights.len() {
            let p = self.whereabouts(i);
            let c = &self.fight.crafts[i];
            if p.place == f.me.place && c.team != f.team && p.out <= 0.0 && !self.flights[i].bot {
                all.push((Who::Player(c.id), p));
            }
        }
        let folk = self
            .folk
            .iter()
            .filter(|o| o.me.place == f.me.place && o.team != f.team && o.team != 0 && o.awake());
        all.extend(folk.map(|o| (Who::Folk(o.id), o.me)));
        all
    }

    /// Looks around for enemies.
    fn look_out(&mut self, f: &mut Folk, plan: &Plan, alarm: bool) {
        let dt = f64::from(LOOK_BEAT) * STEP.0;
        if !(self.fight.steps + f.id).is_multiple_of(LOOK_BEAT) || f.me.lift.is_some() {
            return;
        }
        let eyes = f.me.r + Vec3::new(0.0, EYES.0, 0.0);
        let wary = alarm || f.mind.seen != 0.0;
        let shut = self.shut(f.me.place);
        let sees = |p: &Person| {
            let to = p.r - f.me.r;
            let far = to.norm();
            if far > EYESIGHT || to.y.abs() > 6.0 {
                return None;
            }
            let ahead = wrapped(along(to) - f.me.heading).abs();
            if ahead > if wary { 2.0 } else { FIELD } && far > 2.5 {
                return None;
            }
            // The head or the middle of the body
            let clear = |high: f64| {
                let way = p.r + Vec3::new(0.0, p.up + high, 0.0) - eyes;
                plan.reach(eyes, way / way.norm(), way.norm(), &shut) > way.norm() - 0.3
            };
            (clear(p.tall() - 0.15) || clear(p.tall() * 0.6)).then_some(far)
        };
        let all = self.foes(f);
        let mut shout = None;
        // Whom they fight already seems nearer.
        let near = |who: Who, far: f64| {
            if f.mind.foe == Some(who) {
                far - 3.0
            } else {
                far
            }
        };
        let next = (all.iter())
            .filter_map(|(who, p)| sees(p).map(|far| (near(*who, far), *who, p.r)))
            .min_by(|a, b| a.0.total_cmp(&b.0));
        if let Some((_, who, r)) = next {
            if f.mind.foe != Some(who) {
                f.mind.seen = f.mind.seen.max(0.0);
                f.mind.burst = 2;
            }
            f.mind.foe = Some(who);
            f.mind.seen = f.mind.seen.max(0.0) + dt;
            f.mind.last = r;
            if f.role == Role::Crew && !alarm {
                shout = Some(r);
            }
        } else if f.mind.foe.is_some() || f.mind.seen < 0.0 {
            f.mind.seen = f.mind.seen.min(0.0) - dt;
            if f.mind.seen < -WATCH {
                (f.mind.foe, f.mind.seen) = (None, 0.0);
                if f.mind.hunts && f.role == Role::Crew {
                    f.mind.post = f.mind.last;
                    f.mind.think = 0.0;
                }
            }
        } else if alarm && f.role == Role::Crew {
            let far = |r: Vec3| (r - f.me.r).norm();
            let steps = all.iter().filter(|(_, p)| far(p.r) < HEARING);
            let near = steps.min_by(|a, b| far(a.1.r).total_cmp(&far(b.1.r)));
            if let Some((_, p)) = near {
                f.mind.post = p.r;
            }
        }
        drop(shut);
        if let (Some(r), Place::Ship(id)) = (shout, f.me.place) {
            self.raise_alarm(id, r);
        }
    }

    /// Fights: answers how they want to move, whether they duck, and whether they shoot.
    fn combat(&mut self, f: &mut Folk, plan: &Plan) -> (Vec3, bool, bool) {
        let target = self
            .foes(f)
            .into_iter()
            .find(|(w, _)| Some(*w) == f.mind.foe);
        let Some((_, p)) = target else {
            (f.mind.foe, f.mind.seen) = (None, 0.0);
            return (Vec3::ZERO, false, false);
        };
        f.doing = Doing::Aim;
        let seen = f.mind.seen > 0.0;
        let at = if seen { p.r } else { f.mind.last };
        let to = at - f.me.r;
        let far = flat(to).max(0.3);
        let aim = along(to);
        f.me.heading = towards(f.me.heading, aim, TURN);
        let high = if seen { p.up + p.tall() * 0.7 } else { 1.2 };
        let eyes = f.me.eyes().y - f.me.r.y;
        f.me.pitch = libm::atan2(to.y + high - eyes, far);
        let (react, pause) = f.mind.skill.nerve();
        f.mind.beat -= STEP.0;
        let loading = f.me.gun.loading > 0.0;
        let on = wrapped(aim - f.me.heading).abs() < 0.12;
        let ready = seen && f.mind.seen > react && on && f.mind.burst > 0 && f.me.low < 0.4;
        let pull = ready && f.mind.beat <= 0.0;
        let shot = f.me.gun.pass(pull, false);
        if shot {
            f.mind.burst -= 1;
            f.mind.beat = self.dice.range(0.26, 0.42);
        }
        if f.mind.burst == 0 {
            f.mind.burst = 2 + self.dice.below(2);
            f.mind.beat = pause * self.dice.range(0.7, 1.4);
            f.mind.hide = self.dice.next_f64() < 0.5;
            f.mind.dodge = f64::from(self.dice.below(3)) - 1.0;
        }
        let waits = f.mind.beat > 0.35;
        let duck = loading || (f.mind.hide && waits);
        let ahead = to / far;
        let side = Vec3::new(-ahead.z, 0.0, ahead.x);
        let mut wish = if waits && !duck {
            side * (f.mind.dodge * 1.6)
        } else {
            Vec3::ZERO
        };
        if far < 2.2 {
            wish = wish - Vec3::new(ahead.x, 0.0, ahead.z) * 1.6;
        } else if far > 14.0 && f.mind.hunts && !duck {
            f.mind.goal = at;
            let heading = f.me.heading;
            wish = self.walk_on(f, plan, 2.0);
            f.me.heading = heading;
        }
        (wish, duck, shot)
    }

    /// How folk `k`, who wants to move with `wish`, gets out of the way of others.
    fn let_pass(&self, k: usize, f: &Folk, wish: Vec3) -> Vec3 {
        let mut more = Vec3::ZERO;
        let pace = wish.norm();
        for (r, v, player) in self.others(k) {
            let to = Vec3::new(r.x - f.me.r.x, 0.0, r.z - f.me.r.z);
            let far = to.norm();
            if far > ROOM || far < 1e-6 || (r.y - f.me.r.y).abs() > 1.2 {
                continue;
            }
            let near = (ROOM - far) / (ROOM - APART);
            let dir = to / far;
            if pace > 0.1 && wish.dot(dir) > 0.2 * pace {
                // Past them on the side where there is more room, else on the right.
                let right = Vec3::new(-dir.z, 0.0, dir.x);
                let s = if wish.dot(right) < -0.12 * pace {
                    -1.0
                } else {
                    1.0
                };
                more = more + right * (s * near.min(1.0) * pace.max(0.8)) - wish * (0.4 * near);
            } else if player && (far < 0.95 || v.dot(dir) < -0.6) {
                // Somebody wants to pass, or stands very close.
                let aside = Vec3::new(-dir.z, 0.0, dir.x);
                let s = if v.dot(aside) > 0.0 { -1.0 } else { 1.0 };
                more = more + aside * (s * 1.3 * near) - dir * (1.1 * near);
            }
        }
        more
    }

    /// Folk `k` gets out of whoever it stands in.
    fn step_aside(&mut self, k: usize) {
        let me = self.folk[k].me;
        if !self.folk[k].awake() || me.lift.is_some() || self.folk[k].doing == Doing::Sit {
            return;
        }
        let mut to = me.r;
        for (r, _, player) in self.others(k) {
            let off = Vec3::new(to.x - r.x, 0.0, to.z - r.z);
            let gap = off.norm();
            if gap < APART && gap > 1e-6 && (r.y - to.y).abs() < 1.2 {
                let share = if player { 1.0 } else { 0.5 };
                to = to + off * ((APART / gap - 1.0) * share);
            }
        }
        if to != me.r
            && let Some(plan) = self.plan(me.place)
        {
            self.folk[k].me.r = plan.stand(to, |_| false);
        }
    }
}

/// From one heading towards another, at most this fast, rad/s.
fn towards(from: f64, to: f64, rate: f64) -> f64 {
    let way = wrapped(to - from);
    wrapped(from + way.clamp(-rate * STEP.0, rate * STEP.0))
}
