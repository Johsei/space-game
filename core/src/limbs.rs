//! How a body moves (AP-88, E-076). Nothing here is recorded: where somebody is and what they want comes from
//! [`crate::person`], and this works out what hips, trunk, arms and legs have to do for it.
//!
//! - **Feet** stay where they stand. A step is taken when the body is about to leave them behind, and it goes to where
//!   it catches the body again. How long and how quick steps are follows from speed, weight and the length of the legs
//!   (Alexander 1976: animals of all sizes move alike at the same Froude number), so that nobody walks on the Moon as
//!   they do at home.
//! - **Hips** ride on the legs like a weight on springs, over the leg that carries it.
//! - **The trunk** leans so that weight and push go through the feet: into a start, against a stop, into a bend.
//! - **Arms** hang from the shoulders and are held only loosely. They swing against the legs and come after everything.
//! - **Nobody at home:** whoever is out is only weights on bones. They fall as the place pulls.
//!
//! Only for the picture: nothing here acts back on [`crate::sortie::State`], and nobody else has to compute the same.
//! Simplified: limbs have no weight that would act back on the trunk, and bodies do not meet other bodies.

use crate::inside::{BODY, Plan};
use crate::person::{HEAVY, MIDDLE, Person};
use crate::station::spoke;
use crate::vec3::Vec3;
use core::f64::consts::{PI, TAU};

use crate::constants::G0;

/// The joints there are. Where there are two, the left one comes first.
pub const POINTS: usize = 17;
/// Middle of the hips.
pub const HIPS: usize = 0;
/// Between the shoulders.
pub const CHEST: usize = 1;
/// Middle of the head.
pub const HEAD: usize = 2;
/// Shoulders.
pub const SHOULDER: usize = 3;
/// Elbows.
pub const ELBOW: usize = 5;
/// Wrists.
pub const HAND: usize = 7;
/// Hip joints.
pub const HIP: usize = 9;
/// Knees.
pub const KNEE: usize = 11;
/// Ankles.
pub const ANKLE: usize = 13;
/// Balls of the feet.
pub const TOES: usize = 15;

/// Longest step of the calculation, s.
const TICK: f64 = 1.0 / 120.0;
/// Whoever is farther from where they should be than this has gone through a port or a rail, m.
const LOST: f64 = 1.5;
/// Half the distance between the feet of somebody who stands, and of somebody who runs, m.
const APART: (f64, f64) = (0.105, 0.045);
/// Half the width of the hips, m.
const HALF: f64 = 0.088;
/// From the ball of the foot back and up to the ankle, and on to the heel, m.
const FOOT: (f64, f64, f64) = (0.135, 0.1, 0.05);
/// Of the full length of a leg this much is used: knees are never quite straight.
const STRAIGHT: f64 = 0.988;
/// How far the hips sink of somebody who has ducked, m.
const SINK: f64 = 0.46;
/// How long somebody takes to their feet, s.
const RISE: f64 = 0.7;
/// Above this height of the soles somebody is in the air, m.
const OFF: f64 = 0.03;

/// Measures of a body, m.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Build {
    /// Height of the hips.
    pub hips: f64,
    /// Length of thigh and lower leg.
    pub leg: (f64, f64),
    /// From the hips to between the shoulders, and on to the middle of the head.
    pub trunk: (f64, f64),
    /// Half the width of the shoulders.
    pub shoulder: f64,
    /// Length of upper arm and forearm.
    pub arm: (f64, f64),
}

impl Build {
    /// Measures of the woman and the man in the picture (`app/public/people`).
    pub const WOMAN: Self = Self {
        hips: 0.92,
        leg: (0.425, 0.402),
        trunk: (0.45, 0.2),
        shoulder: 0.168,
        arm: (0.253, 0.24),
    };
    /// See [`Build::WOMAN`].
    pub const MAN: Self = Self {
        hips: 0.895,
        leg: (0.4, 0.397),
        trunk: (0.525, 0.2),
        shoulder: 0.207,
        arm: (0.286, 0.27),
    };
}

/// What a body has to do.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Task {
    /// On their feet, or in a jump.
    Stand,
    /// Nothing holds them.
    Float,
    /// Nobody is at home.
    Limp,
}

/// Where somebody is and what they want.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Cue {
    /// What they do.
    pub task: Task,
    /// Where their feet are, on the floor, m; afloat 1 m below the middle of the body.
    pub r: Vec3,
    /// How they move, m/s.
    pub v: Vec3,
    /// Where they look, rad.
    pub heading: f64,
    /// The same up, rad.
    pub pitch: f64,
    /// Height of the soles above the floor, m.
    pub up: f64,
    /// How far they have ducked, 0 to 1.
    pub low: f64,
    /// What pulls at them, m/s².
    pub felt: Vec3,
    /// There is no floor below them: then [`Cue::r`] is 1 m below their middle.
    pub adrift: bool,
}

impl Cue {
    /// What a person does who is not on a ladder or in a seat.
    #[must_use]
    pub fn of(me: &Person, felt: Vec3) -> Self {
        let task = if me.out > 0.0 || me.health <= 0.0 {
            Task::Limp
        } else if me.adrift {
            Task::Float
        } else {
            Task::Stand
        };
        Self {
            task,
            r: me.r,
            v: me.v,
            heading: me.heading,
            pitch: me.pitch,
            up: me.up,
            low: me.low,
            felt,
            adrift: me.adrift,
        }
    }

    /// What holds them on the floor, m/s²: their weight, or their boots.
    fn weight(&self) -> f64 {
        let down = -self.felt.y;
        if down < HEAVY { 0.5 * G0 } else { down }
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
struct Foot {
    /// The ball of the foot against the root, which moves on: see [`Body::root`]. `y` is the height above the floor.
    at: Vec3,
    yaw: f64,
    /// Heel up, rad; below zero the toes are up.
    pitch: f64,
    /// Where a step began, if it is on one, and how its pitch was.
    from: Option<(Vec3, f64, f64)>,
    /// How near the end of it is, 0 to 1.
    land: f64,
    /// Share of the weight it carries.
    load: f64,
}

/// Something that is drawn to where it belongs and swings past it.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
struct Spring {
    x: f64,
    v: f64,
}

impl Spring {
    /// `quick`, 1/s; `damp` 1: it does not swing.
    fn to(&mut self, goal: f64, quick: f64, damp: f64, dt: f64) {
        self.v += (quick * quick * (goal - self.x) - 2.0 * damp * quick * self.v) * dt;
        self.x += self.v * dt;
    }
}

/// A body in motion.
#[derive(Clone, Debug, PartialEq)]
pub struct Body {
    build: Build,
    cue: Cue,
    /// The place on the floor the body stands over, and how it moves.
    root: Vec3,
    vel: Vec3,
    /// How that changes, smoothed, m/s².
    acc: Vec3,
    /// Where the hips point, and where the face.
    hips: Spring,
    face: f64,
    /// Where in a double step they are, 0 to 1, and whether they take any.
    phase: f64,
    walks: bool,
    feet: [Foot; 2],
    /// Height of the hips above the floor; what the legs are used to carry, m/s².
    high: Spring,
    used: f64,
    /// Hips over the one leg or the other, to the left, m, and how far they drop on the left, rad.
    sway: Spring,
    list: Spring,
    /// Lean of the trunk: along x and z, as shares of its length.
    lean: (Spring, Spring),
    /// Turn of the chest against the hips.
    twist: Spring,
    /// How they lie afloat: heading, tipped backwards, rolled.
    lies: [Spring; 3],
    /// How firmly the muscles hold, 0 to 1.
    tone: f64,
    /// Where the hands stop the body before a wall, and for how long still, s.
    wall: Option<(Vec3, f64)>,
    at: [Vec3; POINTS],
    v: [Vec3; POINTS],
    clock: f64,
    /// How they lay or floated before they got to their feet, against the root, and how far they have come since, 0 to 1.
    rises: Option<([Vec3; POINTS], f64)>,
    shown: [Vec3; POINTS],
    steps: u32,
}

fn flat(v: Vec3) -> Vec3 {
    Vec3::new(v.x, 0.0, v.z)
}

/// To the left of a direction along the floor.
fn left(v: Vec3) -> Vec3 {
    Vec3::new(v.z, 0.0, -v.x)
}

fn unit(v: Vec3) -> Vec3 {
    v / v.norm().max(1e-9)
}

fn most(v: Vec3, limit: f64) -> Vec3 {
    let n = v.norm();
    if n > limit { v * (limit / n) } else { v }
}

fn wrapped(a: f64) -> f64 {
    crate::person::wrapped(a)
}

fn smooth(x: f64) -> f64 {
    let x = x.clamp(0.0, 1.0);
    x * x * (3.0 - 2.0 * x)
}

/// A turn of `v` by `angle` about the unit vector `axis`.
fn about(axis: Vec3, angle: f64, v: Vec3) -> Vec3 {
    let (s, c) = (libm::sin(angle), libm::cos(angle));
    v * c + axis.cross(v) * s + axis * (axis.dot(v) * (1.0 - c))
}

/// The joint between two bones of lengths `a` and `b` from `from` to `to`, which bends to where `way` points.
fn bend(from: Vec3, to: Vec3, a: f64, b: f64, way: Vec3) -> Vec3 {
    let line = to - from;
    let d = line.norm().clamp((a - b).abs() + 1e-3, a + b);
    let dir = unit(line);
    let along = (a * a - b * b + d * d) / (2.0 * d);
    let out = unit(way - dir * way.dot(dir));
    from + dir * along + out * (a * a - along * along).max(0.0).sqrt()
}

/// How somebody gets on at a speed: the time of a double step, s, and the share of it a foot is on the floor.
#[must_use]
pub fn gait(speed: f64, weight: f64, leg: f64) -> (f64, f64) {
    let froude = speed * speed / (weight * leg);
    // Alexander (1976): double step = 2.3 h (v²/gh)^0.3, for everything that has legs; people take slightly longer ones.
    let long = 2.45 * leg * libm::pow(froude.max(1e-4), 0.3);
    let lasts = (long / speed.max(1e-3)).clamp(0.5, 1.9);
    // Above a half there are moments with no foot on the floor: they run.
    let share = 0.35 + 0.29 / (1.0 + libm::pow(froude / 0.62, 2.2));
    // No leg reaches farther than this while its foot stands.
    let share = share.min(leg / (speed.max(1e-3) * lasts));
    (lasts, share)
}

/// The ankle from the ball of a foot with its heel up by `pitch`: forwards and up.
fn ankle_of(pitch: f64) -> (f64, f64) {
    let (back, up, heel) = FOOT;
    let (s, c) = (libm::sin(pitch), libm::cos(pitch));
    if pitch >= 0.0 {
        (up * s - back * c, back * s + up * c)
    } else {
        // About the heel; the toes come up.
        let to_ankle = (heel * c + up * s, up * c - heel * s);
        (to_ankle.0 - back - heel, to_ankle.1)
    }
}

impl Body {
    /// Somebody at rest as `cue` says.
    #[must_use]
    pub fn new(build: Build, cue: &Cue) -> Self {
        let foot = Foot {
            at: Vec3::ZERO,
            yaw: cue.heading,
            pitch: 0.0,
            from: None,
            land: 0.0,
            load: 0.5,
        };
        let mut b = Self {
            build,
            cue: *cue,
            root: cue.r,
            vel: cue.v,
            acc: Vec3::ZERO,
            hips: Spring {
                x: cue.heading,
                v: 0.0,
            },
            face: cue.heading,
            phase: 0.0,
            walks: false,
            feet: [foot; 2],
            high: Spring {
                x: build.hips - 0.012 + cue.up,
                v: 0.0,
            },
            used: cue.weight(),
            sway: Spring::default(),
            list: Spring::default(),
            lean: Default::default(),
            twist: Spring::default(),
            lies: [
                Spring {
                    x: cue.heading,
                    v: 0.0,
                },
                Spring::default(),
                Spring::default(),
            ],
            tone: 1.0,
            wall: None,
            at: [Vec3::ZERO; POINTS],
            v: [Vec3::ZERO; POINTS],
            // Nobody shifts their weight at the same moment as somebody else.
            clock: 7.0 * (cue.r.x + 1.7 * cue.r.z).abs(),
            rises: None,
            shown: [Vec3::ZERO; POINTS],
            steps: 0,
        };
        b.place_feet();
        match cue.task {
            Task::Float => b.at = b.afloat(),
            _ => b.stand(0.0),
        }
        b.shown = b.at;
        b
    }

    fn place_feet(&mut self) {
        for i in 0..2 {
            self.feet[i] = Foot {
                at: self.beside(i, self.hips.x, APART.0),
                yaw: self.hips.x,
                pitch: 0.0,
                from: None,
                land: 0.0,
                load: 0.5,
            };
        }
    }

    /// Where foot `i` belongs when nothing moves, against the root.
    fn beside(&self, i: usize, yaw: f64, half: f64) -> Vec3 {
        let side = if i == 0 { half } else { -half };
        left(spoke(yaw)) * side + spoke(yaw) * 0.06
    }

    /// The joints, in the order of the numbers above, m, in the axes of the place.
    #[must_use]
    pub const fn points(&self) -> &[Vec3; POINTS] {
        &self.shown
    }

    /// Somebody else's measures.
    pub const fn measure(&mut self, build: Build) {
        self.build = build;
    }

    /// Where the face looks; it follows [`Cue::heading`] a little later.
    #[must_use]
    pub const fn face(&self) -> f64 {
        self.face
    }

    /// How often a foot has come down so far.
    #[must_use]
    pub const fn steps(&self) -> u32 {
        self.steps
    }

    /// Whether both feet, one, or none are on the floor, by foot.
    #[must_use]
    pub fn grounded(&self) -> [bool; 2] {
        let holds = self.cue.task == Task::Stand && self.cue.up <= OFF;
        [0, 1].map(|i| holds && self.feet[i].from.is_none())
    }

    /// The hands are at a wall.
    #[must_use]
    pub const fn at_wall(&self) -> bool {
        self.wall.is_some()
    }

    /// Something hits them at the height `high` over their feet, m, and takes them along by `by`, m/s: a shot, a push.
    pub fn hit(&mut self, high: f64, by: Vec3) {
        let along = flat(by);
        self.vel = self.vel + along * 0.35;
        // Above the hips the trunk gives way, below them the legs go from under it.
        let lever = ((high - self.build.hips) / self.build.trunk.0).clamp(-1.0, 1.4);
        self.lean.0.v += 5.5 * lever * along.x;
        self.lean.1.v += 5.5 * lever * along.z;
        self.twist.v += 6.0 * left(spoke(self.face)).dot(along).signum() * along.norm().min(1.5);
        self.high.v -= 0.5 * along.norm();
        self.tone = self.tone.min(0.3);
        for (p, v) in self.at.iter().zip(&mut self.v) {
            let near = 1.0 - ((p.y - self.root.y - high).abs() / 0.5).min(1.0);
            *v = *v + by * near;
        }
    }

    /// Goes on by `dt`, s. `shut` says which doors are closed.
    pub fn step(&mut self, dt: f64, cue: &Cue, plan: Option<&Plan>, shut: impl Fn(Vec3) -> bool) {
        if dt <= 0.0 {
            return;
        }
        let gap = cue.r - self.root;
        if gap.norm() > LOST {
            self.root = self.root + gap;
            self.vel = cue.v;
            for p in &mut self.at {
                *p = *p + gap;
            }
        }
        if cue.task != self.cue.task {
            self.turn_to(cue);
        }
        // A floor that starts to move, as that of a lift, pulls as well.
        let lifts = if cue.task == Task::Stand && cue.up <= OFF && self.cue.up <= OFF {
            ((cue.v.y - self.cue.v.y) / dt).clamp(-20.0, 20.0)
        } else {
            0.0
        };
        self.cue = *cue;
        if cue.task == Task::Stand {
            self.look_ahead(dt, plan);
        }
        let n = libm::ceil(dt / TICK).min(12.0);
        for _ in 0..n as u32 {
            let dt = dt / n;
            self.clock += dt;
            self.tone += (1.0 - self.tone) * (1.0 - libm::exp(-2.6 * dt));
            match cue.task {
                Task::Stand => self.go(dt, lifts),
                Task::Float => self.float(dt),
                Task::Limp => self.fall(dt),
            }
        }
        if cue.task == Task::Limp {
            self.keep_inside(plan, shut);
        }
        self.shown = self.at;
        if let Some((from, gone)) = self.rises {
            let gone = gone + dt / RISE;
            self.rises = (gone < 1.0 && cue.task == Task::Stand).then_some((from, gone));
            let e = smooth(gone);
            for (p, q) in self.shown.iter_mut().zip(from) {
                *p = (self.root + q) * (1.0 - e) + *p * e;
            }
        }
    }

    /// From one way of moving to another: what moves goes on moving.
    fn turn_to(&mut self, cue: &Cue) {
        match cue.task {
            Task::Limp => {}
            Task::Float => {
                let up = unit(self.at[CHEST] - self.at[HIPS]);
                let ahead = spoke(self.face);
                self.lies = [
                    Spring {
                        x: self.face,
                        v: 0.0,
                    },
                    Spring {
                        x: libm::atan2(-up.dot(ahead), up.y),
                        v: 0.0,
                    },
                    Spring {
                        x: up.dot(left(ahead)).clamp(-0.5, 0.5),
                        v: 0.0,
                    },
                ];
            }
            Task::Stand => {
                self.root = flat(self.at[HIPS]) + Vec3::new(0.0, cue.r.y, 0.0);
                if (self.root - cue.r).norm() > 0.5 {
                    self.root = cue.r;
                }
                self.vel = flat(cue.v);
                self.rises = Some((self.shown.map(|p| p - self.root), 0.0));
                self.hips = Spring {
                    x: self.face,
                    v: 0.0,
                };
                self.high = Spring {
                    x: (self.at[HIPS].y - cue.r.y).clamp(0.45, self.build.hips + 0.3),
                    v: self.v[HIPS].y.clamp(-4.0, 4.0),
                };
                self.used = cue.weight();
                self.walks = false;
                self.sway = Spring::default();
                self.list = Spring::default();
                self.twist = Spring::default();
                self.place_feet();
            }
        }
    }

    /// Hands up before one runs into a wall, and after it.
    fn look_ahead(&mut self, dt: f64, plan: Option<&Plan>) {
        if let Some((at, left)) = self.wall {
            let far = flat(at - self.root);
            let goes = self.cue.v.dot(unit(far));
            let left = if goes > 0.5 {
                left.max(0.35)
            } else {
                left - dt
            };
            self.wall = (left > 0.0 && far.norm() < 0.95).then_some((at, left));
            return;
        }
        let pace = flat(self.vel);
        let fast = pace.norm();
        let Some(plan) = plan.filter(|_| fast > 1.6 && self.cue.up <= OFF) else {
            return;
        };
        // Arms need a third of a second to come up.
        let far = 0.45 + 0.3 * fast;
        let from = self.root + Vec3::new(0.0, self.build.hips + 0.35 - 0.5 * self.cue.low, 0.0);
        let way = pace / fast;
        // Doors open by themselves.
        let gap = plan.reach(from, way, far, |_| false);
        // Under the edge of a low hatch one ducks.
        let low = Vec3::new(from.x, self.root.y + 0.7, from.z);
        let blocked = gap < far && plan.reach(low, way, far, |_| false) < far;
        // Whoever turns away in time needs no hands.
        let wants = flat(self.cue.v);
        if blocked && wants.dot(way) > 0.6 * fast {
            self.wall = Some((from + way * (gap - 0.06), 0.35));
        }
    }

    /// One tick on their feet.
    fn go(&mut self, dt: f64, lifts: f64) {
        let cue = self.cue;
        let weight = (cue.weight() + lifts).max(0.3);
        // The body follows where the person is; at a steady pace it is there.
        // Whoever has just been hit does not know where that is for a moment.
        let wits = 0.12 + 0.88 * self.tone * self.tone;
        let pull = (cue.r - self.root) * (110.0 * wits) + (cue.v - self.vel) * (21.0 * wits.sqrt());
        let was = self.vel;
        self.vel = self.vel + most(pull, 45.0) * dt;
        self.root = self.root + self.vel * dt;
        for f in &mut self.feet {
            // What is on the floor stays there, and so does the place a step began at.
            let by = flat(self.vel) * dt;
            match &mut f.from {
                Some((from, _, _)) => *from = *from - by,
                None => f.at = f.at - by,
            }
        }
        let change = flat(self.vel - was) / dt;
        self.acc = self.acc + (change - self.acc) * (1.0 - libm::exp(-12.0 * dt));
        self.turn(dt);
        if cue.up > OFF {
            self.leap(dt);
        } else {
            self.tread(dt, weight);
        }
        self.carry(dt, weight);
        self.stand(dt);
    }

    /// Heading of face and hips. Whoever goes sideways or backwards turns their hips along.
    fn turn(&mut self, dt: f64) {
        self.face += wrapped(self.cue.heading - self.face) * (1.0 - libm::exp(-16.0 * dt));
        let fast = flat(self.vel).norm();
        let mut off = 0.0;
        if fast > 0.3 {
            let way = wrapped(libm::atan2(-self.vel.z, self.vel.x) - self.face);
            // Backwards they stay square, sideways they turn to where they go.
            let back = way.abs() > 0.58 * PI;
            let way = if back { wrapped(way + PI) } else { way };
            off = (0.7 * way).clamp(-0.85, 0.85) * smooth((fast - 0.3) / 1.2);
        }
        let goal = self.hips.x + wrapped(self.face + off - self.hips.x);
        // Somebody who only looks around keeps their feet where they are.
        let goal = if self.walks || fast > 0.1 {
            goal
        } else {
            let d = goal - self.hips.x;
            self.hips.x + (d - d.clamp(-0.35, 0.35))
        };
        self.hips.to(goal, 8.5, 1.0, dt);
    }

    /// The legs in the air: a little drawn up, and ahead before they touch the floor again.
    fn leap(&mut self, dt: f64) {
        self.walks = false;
        let ahead = spoke(self.hips.x);
        for i in 0..2 {
            let side = self.beside(i, self.hips.x, APART.0);
            let split = if i == 0 { 0.16 } else { -0.2 };
            let fast = flat(self.vel).dot(ahead).clamp(-3.0, 3.0) / 3.0;
            let goal = side
                + ahead * (split * fast.abs() + 0.05)
                + Vec3::new(0.0, self.cue.up + 0.07, 0.0);
            let f = &mut self.feet[i];
            f.from.get_or_insert((f.at, f.yaw, f.pitch));
            f.at = f.at + (goal - f.at) * (1.0 - libm::exp(-11.0 * dt));
            f.at.y = f.at.y.max(self.cue.up);
            f.yaw += wrapped(self.hips.x - f.yaw) * (1.0 - libm::exp(-10.0 * dt));
            f.pitch += (0.5 - f.pitch) * (1.0 - libm::exp(-9.0 * dt));
            f.load = 0.0;
        }
    }

    /// Steps.
    fn tread(&mut self, dt: f64, weight: f64) {
        let speed = flat(self.vel);
        let fast = speed.norm();
        let leg = self.build.hips;
        let froude = fast * fast / (weight * leg);
        let ahead = spoke(self.hips.x);
        let aside = left(ahead);
        // Nobody steps as far to the side as ahead.
        let across = if fast > 0.05 {
            (speed.dot(aside) / fast).abs()
        } else {
            0.0
        };
        let (lasts, share) = gait(fast.max(0.55), weight, leg);
        let lasts = lasts * (1.0 - 0.35 * across) * (1.0 - 0.2 * self.cue.low);
        let sideways = flat(self.cue.felt).norm() / weight;
        let half = APART.0 + (APART.1 - APART.0) * froude.min(1.0) + (0.12 * sideways).min(0.12);

        // After a jump both feet come down where they are.
        if self.feet.iter().all(|f| f.from.is_some()) && !self.walks {
            self.steps += 1;
            for f in &mut self.feet {
                f.from = None;
                f.at.y = 0.0;
                f.pitch = 0.0;
            }
        }
        // How far each foot is from where it should be.
        let off = [0, 1].map(|i| {
            let f = &self.feet[i];
            let turned = wrapped(self.hips.x - f.yaw).abs();
            flat(f.at - self.beside(i, self.hips.x, half)).norm() + 0.3 * turned
        });
        if !self.walks && (fast > 0.14 || off[0].max(off[1]) > 0.17) {
            self.walks = true;
            // The one on the side they go to, or the one that is farthest off.
            let side = speed.dot(aside);
            let first = if fast > 0.14 && side.abs() > 0.5 * fast {
                usize::from(side < 0.0)
            } else if fast > 0.14 {
                usize::from(self.feet[1].at.dot(speed) < self.feet[0].at.dot(speed))
            } else {
                usize::from(off[1] > off[0])
            };
            self.phase = if first == 0 { share } else { share + 0.5 };
        }
        if self.walks {
            self.phase = libm::fmod(self.phase + dt / lasts, 1.0);
        }
        // What is ahead of them if they have been pushed: there they have to catch themselves.
        let pushed = flat(self.vel - self.cue.v) * (0.35 * (leg / weight).sqrt());
        let clear = 0.055 + 0.07 * froude.min(1.2);
        let yaw = self.hips.x;
        let mut swings = false;
        let stood = self.feet.iter().any(|f| f.from.is_none());
        for i in 0..2 {
            let at = libm::fmod(self.phase + 0.5 * i as f64, 1.0);
            let rest = self.beside(i, yaw, half);
            let mut f = self.feet[i];
            let begins = self.walks && f.from.is_none() && at >= share && off[i] > 0.05;
            if begins {
                f.from = Some((f.at, f.yaw, f.pitch));
            }
            if let Some((from, was, tipped)) = f.from {
                let gone = if at >= share {
                    ((at - share) / (1.0 - share)).min(1.0)
                } else {
                    1.0
                };
                // Where the body will be when the foot comes down, and ahead of that. It is left behind farther than it
                // lands ahead: a heel that comes up makes the leg longer.
                let goal = rest + speed * (0.4 * share * lasts) + pushed;
                let left = (1.0 - gone) * (1.0 - share) * lasts;
                let goal = flat(most(goal, 0.72)) + speed * left;
                let e = gone * gone * gone * (10.0 - 15.0 * gone + 6.0 * gone * gone);
                f.at = flat(from) + (goal - flat(from)) * e;
                // Early and high when they run: the heel comes up behind.
                let bump = libm::sin(PI * libm::pow(gone, 0.8));
                f.at.y = clear * bump;
                f.land = (2.0 * gone - 1.0).max(0.0);
                f.yaw = was + wrapped(yaw - was) * e;
                let land = if froude > 0.8 {
                    -0.06
                } else {
                    -0.3 * (fast / 1.2).min(1.0) * (1.0 - across)
                };
                let fold = 0.55 * (froude.min(1.5)) * libm::sin(PI * gone);
                f.pitch = tipped + (land - tipped) * smooth(gone / 0.8) + fold * (1.0 - across);
                if gone >= 1.0 {
                    f.at = goal;
                    f.from = None;
                    self.steps += 1;
                }
                swings |= f.from.is_some();
            } else if f.pitch < 0.0 {
                f.pitch = (f.pitch + 7.0 * dt).min(0.0);
            }
            self.feet[i] = f;
        }
        if stood && self.feet.iter().all(|f| f.from.is_some()) {
            // The last foot pushes off hard enough that the other one is there in time.
            self.high.v = self.high.v.max(0.5 * weight * (0.5 - share) * lasts);
        }
        if self.walks && !swings && fast < 0.1 && off[0].max(off[1]) < 0.12 {
            self.walks = false;
        }
    }

    /// Height, sway and lean of the hips and the trunk.
    fn carry(&mut self, dt: f64, weight: f64) {
        let cue = self.cue;
        let froude = flat(self.vel).dot(self.vel) / (weight * self.build.hips);
        let runs = smooth((froude - 0.4) / 0.9);
        let down = [0, 1].map(|i| cue.up <= OFF && self.feet[i].from.is_none());
        // Who carries: the foot that is under the body, more and more.
        let ahead = spoke(self.hips.x);
        let aside = left(ahead);
        let rest = if self.walks {
            0.5
        } else {
            // Whoever stands rests on one leg for a while, then on the other.
            let t = self.clock;
            let wave = libm::sin(TAU * t / 23.0) + 0.6 * libm::sin(TAU * t / 9.7 + 1.0);
            0.5 + 0.36 * (3.0 * wave).clamp(-1.0, 1.0) * (1.0 - cue.low)
        };
        let goal = match down {
            [true, true] => [rest, 1.0 - rest],
            [true, false] => [1.0, 0.0],
            [false, true] => [0.0, 1.0],
            [false, false] => [0.0, 0.0],
        };
        let soft = if self.walks { 16.0 } else { 2.2 };
        for (f, goal) in self.feet.iter_mut().zip(goal) {
            f.load += (goal - f.load) * (1.0 - libm::exp(-soft * dt));
        }
        let over: f64 = self.feet.iter().map(|f| f.load * f.at.dot(aside)).sum();
        self.sway.to(0.42 * (1.0 - 0.6 * runs) * over, 9.0, 0.8, dt);
        let tips = 0.5 * (self.feet[1].load - self.feet[0].load);
        self.list.to(0.15 * tips, 11.0, 0.8, dt);

        // The height the legs allow: over a foot that stands they are a pole that the hips go over.
        self.used += (weight - self.used) * (1.0 - libm::exp(-1.5 * dt));
        let easy = self.build.hips - 0.012 - 0.022 * runs - SINK * cue.low;
        let long = STRAIGHT * (self.build.leg.0 + self.build.leg.1);
        let mut goal = easy;
        for f in self.feet {
            // One that is about to come down counts as well.
            let soon = match f.from {
                None => 1.0,
                Some(_) => smooth(f.land),
            };
            if soon <= 0.0 {
                continue;
            }
            let (fwd, up) = ankle_of(f.pitch.min(0.0));
            let far = f.at + spoke(f.yaw) * fwd;
            // The one behind lifts its heel.
            let give = if f.at.dot(self.vel) < 0.0 {
                0.075
            } else {
                0.012
            };
            let d = (flat(far).norm() - 0.05).max(0.0);
            let high = (long * long - d * d).max(0.16).sqrt() + up + give;
            goal = goal.min(easy + (high - easy).min(0.0) * soon);
        }
        if cue.up > OFF {
            // In the air the height is that of the soles.
            let goal = cue.up + easy - 0.03;
            self.high.v = ((goal - self.high.x) / 0.05).clamp(-9.0, 9.0);
            self.high.x += self.high.v * dt;
        } else if down[0] || down[1] {
            let stiff = 15.0 + 7.0 * runs;
            self.high.v -= (weight - self.used) * dt;
            self.high.to(goal, stiff, 0.62, dt);
            self.high.x = self.high.x.max(0.3);
        } else {
            self.high.v -= weight * dt;
            self.high.x += self.high.v * dt;
        }

        // Weight and push together go through the feet.
        let push = if self.wall.is_some() {
            // The wall pushes, not the feet: the trunk goes on.
            self.acc * -0.35
        } else {
            self.acc
        };
        let lean = most((push - flat(cue.felt)) / weight * 0.55, 0.42);
        let fast = flat(self.vel);
        let bow = 0.62 * cue.low + 0.02;
        let goal = lean + fast * 0.022 + spoke(self.face) * bow;
        self.lean.0.to(goal.x, 9.5, 0.55, dt);
        self.lean.1.to(goal.z, 9.5, 0.55, dt);

        // The chest turns against the hips, and both against the legs.
        let apart = (self.feet[0].at - self.feet[1].at)
            .dot(ahead)
            .clamp(-0.9, 0.9);
        let looks = wrapped(self.face - self.hips.x).clamp(-1.0, 1.0);
        self.twist.to(0.9 * looks + 0.3 * apart, 10.0, 0.6, dt);
    }

    /// How far the left foot is ahead of the right one, rad for the hips.
    fn hips_turned(&self) -> f64 {
        let apart = (self.feet[0].at - self.feet[1].at).dot(spoke(self.hips.x));
        // The left hip goes ahead with its foot: a turn to the right.
        -0.19 * apart.clamp(-0.8, 0.8)
    }

    /// All joints of somebody on their feet. Without `dt` the arms hang as they should.
    fn stand(&mut self, dt: f64) {
        let b = self.build;
        let floor = self.root;
        let fast = flat(self.vel);
        let yaw = self.hips.x + self.hips_turned();
        let (ahead, aside) = (spoke(yaw), left(spoke(yaw)));
        let lean = Vec3::new(self.lean.0.x, 0.0, self.lean.1.x);
        // Bent down the hips go back, or they would fall over.
        let back = ahead * (-0.17 * self.cue.low);
        let hips = floor
            + aside * self.sway.x
            + most(lean, 0.3) * 0.16
            + back
            + Vec3::new(0.0, self.high.x, 0.0);
        let mut at = self.at;
        at[HIPS] = hips;
        for i in 0..2 {
            let side = if i == 0 { 1.0 } else { -1.0 };
            let (s, c) = (libm::sin(self.list.x), libm::cos(self.list.x));
            at[HIP + i] = hips + aside * (side * HALF * c) + Vec3::new(0.0, -side * HALF * s, 0.0);
            self.leg(i, floor, &mut at);
        }
        let up = unit(lean + Vec3::new(0.0, 1.0, 0.0));
        let chest = hips + up * b.trunk.0;
        at[CHEST] = chest;
        // The head stays more upright than what it is on.
        let neck = unit(lean * 0.35 + spoke(self.face) * 0.12 + Vec3::new(0.0, 1.0, 0.0));
        at[HEAD] = chest + neck * b.trunk.1;
        let turned = self.hips.x + self.twist.x;
        let ahead = spoke(turned);
        let across = unit(left(ahead) - up * left(ahead).dot(up));
        let front = across.cross(up);
        // Shoulders tilt against the hips.
        let tilt = -0.45 * self.list.x;
        let froude = fast.dot(fast) / (self.cue.weight() * b.hips);
        let runs = smooth((froude - 0.45) / 0.9);
        let apart = (self.feet[1].at - self.feet[0].at).dot(ahead);
        for i in 0..2 {
            let side = if i == 0 { 1.0 } else { -1.0 };
            let shoulder = chest + across * (side * b.shoulder) - up * (side * tilt * b.shoulder);
            at[SHOULDER + i] = shoulder;
            // With the foot of the other side.
            let swing = (side * apart * (0.62 + 0.35 * runs)).clamp(-0.75, 0.85);
            let high = 0.06 + swing + 0.1 * self.cue.low;
            let fold = 0.24 + 0.35 * swing.max(0.0) + 1.15 * runs + 0.5 * self.cue.low;
            let hangs = |angle: f64, out: f64| {
                let (s, c) = (libm::sin(angle), libm::cos(angle));
                unit(front * s - up * c + across * (side * out))
            };
            let elbow = shoulder + hangs(high - 0.12 * runs, 0.16 + 0.08 * runs) * b.arm.0;
            let hand = elbow + hangs(high + fold, 0.05 - 0.28 * runs) * b.arm.1;
            let (mut elbow, mut hand) = (elbow, hand);
            let mut firm = 1.0;
            if let Some((wall, _)) = self.wall {
                let way = unit(flat(wall - floor));
                let goal = wall + left(way) * (side * 0.2) + Vec3::new(0.0, 0.1, 0.0);
                let reach = most(goal - shoulder, 0.985 * (b.arm.0 + b.arm.1));
                hand = shoulder + reach;
                elbow = bend(shoulder, hand, b.arm.0, b.arm.1, across * side - up * 0.8);
                firm = 2.2;
            }
            if dt > 0.0 {
                self.arm(
                    i,
                    [shoulder, elbow, hand],
                    firm * (1.0 + 0.5 * runs),
                    dt,
                    &mut at,
                );
            } else {
                at[ELBOW + i] = elbow;
                at[HAND + i] = hand;
            }
        }
        if dt > 0.0 {
            for k in (0..POINTS).filter(|k| !(ELBOW..HIP).contains(k)) {
                self.v[k] = (at[k] - self.at[k]) / dt;
            }
        }
        self.at = at;
    }

    /// An arm that hangs from a shoulder which moves: muscles draw it to where it should be, the rest does its weight.
    fn arm(
        &mut self,
        i: usize,
        [shoulder, elbow, hand]: [Vec3; 3],
        firm: f64,
        dt: f64,
        at: &mut [Vec3; POINTS],
    ) {
        let quick = 11.0 * firm * (0.25 + 0.75 * self.tone);
        // What is used to its weight holds against it; only the change pulls.
        let more = Vec3::new(0.0, self.used - self.cue.weight(), 0.0) + flat(self.cue.felt) * 0.15;
        let along = flat(self.vel) + Vec3::new(0.0, self.vel.y, 0.0);
        for (k, goal) in [(ELBOW + i, elbow), (HAND + i, hand)] {
            let pull = (goal - self.at[k]) * (quick * quick) + (along - self.v[k]) * (1.1 * quick);
            self.v[k] = self.v[k] + (most(pull, 260.0) + more) * dt;
            at[k] = self.at[k] + self.v[k] * dt;
        }
        let (a, b) = self.build.arm;
        at[ELBOW + i] = shoulder + unit(at[ELBOW + i] - shoulder) * a;
        at[HAND + i] = at[ELBOW + i] + unit(at[HAND + i] - at[ELBOW + i]) * b;
        // Beside the body, not in it.
        let middle = (at[HIPS] + at[CHEST]) * 0.5;
        let axis = unit(at[CHEST] - at[HIPS]);
        for (from, k, long) in [(shoulder, ELBOW + i, a), (at[ELBOW + i], HAND + i, b)] {
            let out = at[k] - middle;
            let out = out - axis * out.dot(axis);
            let gap = 0.17 - out.norm();
            if gap > 0.0 {
                let to = at[k] + unit(out) * gap;
                at[k] = from + unit(to - from) * long;
            }
        }
        at[HAND + i] = at[ELBOW + i] + unit(at[HAND + i] - at[ELBOW + i]) * b;
        for k in [ELBOW + i, HAND + i] {
            self.v[k] = (at[k] - self.at[k]) / dt;
        }
    }

    /// Ankle, ball and knee of leg `i`. A heel comes up when the leg would be too short.
    fn leg(&mut self, i: usize, floor: Vec3, at: &mut [Vec3; POINTS]) {
        let (a, b) = self.build.leg;
        let f = self.feet[i];
        let way = spoke(f.yaw);
        let ball = floor + f.at;
        let ankle = |pitch: f64| {
            let (fwd, up) = ankle_of(pitch);
            ball + way * fwd + Vec3::new(0.0, up, 0.0)
        };
        let hip = at[HIP + i];
        let long = STRAIGHT * (a + b);
        let mut pitch = f.pitch;
        // Only behind the body: a foot that is set down ahead comes down with its heel.
        let behind = (ball - hip).dot(way) < 0.02;
        if behind && (ankle(pitch) - hip).norm() > long {
            let (mut low, mut high) = (pitch, 1.15);
            for _ in 0..9 {
                let mid = 0.5 * (low + high);
                if (ankle(mid) - hip).norm() > long {
                    low = mid;
                } else {
                    high = mid;
                }
            }
            pitch = high;
        }
        if f.from.is_none() {
            // Down again not faster than a foot rolls.
            self.feet[i].pitch = if pitch >= f.pitch || f.pitch < 0.0 {
                pitch
            } else {
                pitch.max(f.pitch - 0.12)
            };
            pitch = self.feet[i].pitch;
        }
        let mut to = ankle(pitch);
        let line = to - hip;
        if line.norm() > a + b - 1e-4 {
            to = hip + unit(line) * (a + b - 1e-4);
        }
        at[ANKLE + i] = to;
        let back = FOOT.0 + FOOT.2;
        at[TOES + i] = if pitch < 0.0 {
            ball + way * (back * (libm::cos(pitch) - 1.0))
                + Vec3::new(0.0, -back * libm::sin(pitch), 0.0)
        } else {
            ball
        };
        let side = if i == 0 { 1.0 } else { -1.0 };
        let knee =
            unit(way + spoke(self.hips.x)) + left(way) * (side * (0.12 + 0.35 * self.cue.low));
        at[KNEE + i] = bend(hip, to, a, b, knee);
    }

    /// The rest pose of somebody whom nothing pulls at, as they were found on Skylab: knees and hips half bent, the
    /// arms before the chest.
    fn afloat(&self) -> [Vec3; POINTS] {
        let b = self.build;
        let [yaw, tip, roll] = self.lies.map(|s| s.x);
        let face = spoke(yaw);
        let side = left(face);
        // Axes of the trunk
        let up = about(side, -tip, Vec3::new(0.0, 1.0, 0.0));
        let up = about(face, -roll, up);
        let ahead = unit(face - up * face.dot(up));
        let side = up.cross(ahead);
        let middle = self.root + MIDDLE + self.sink();
        let mut at = [middle; POINTS];
        let to = |x: f64, y: f64, z: f64| side * x + up * y + ahead * z;
        at[HIPS] = middle + to(0.0, -0.06, -0.06);
        at[CHEST] = at[HIPS] + unit(to(0.0, 1.0, 0.1)) * b.trunk.0;
        at[HEAD] = at[CHEST] + unit(to(0.0, 1.0, 0.28)) * b.trunk.1;
        for i in 0..2 {
            let k = if i == 0 { 1.0 } else { -1.0 };
            // Nobody keeps still: slow and small, each limb in its own time.
            let t = self.clock + 3.1 * i as f64;
            let w = |every: f64| libm::sin(TAU * t / every);
            at[SHOULDER + i] = at[CHEST] + side * (k * b.shoulder);
            at[ELBOW + i] = at[SHOULDER + i]
                + unit(to(k * (0.52 + 0.06 * w(5.3)), -0.72, 0.5 + 0.08 * w(4.1))) * b.arm.0;
            at[HAND + i] = at[ELBOW + i] + unit(to(-k * 0.18, 0.28 + 0.1 * w(6.7), 0.9)) * b.arm.1;
            at[HIP + i] = at[HIPS] + side * (k * HALF);
            let bent = 0.62 + 0.08 * w(7.9);
            at[KNEE + i] =
                at[HIP + i] + unit(to(k * 0.16, -libm::cos(bent), libm::sin(bent))) * b.leg.0;
            let fold = bent - 0.95 + 0.1 * w(6.1);
            at[ANKLE + i] =
                at[KNEE + i] + unit(to(k * 0.02, -libm::cos(fold), libm::sin(fold))) * b.leg.1;
            at[TOES + i] = at[ANKLE + i] + unit(to(k * 0.1, -0.8, 0.6)) * 0.168;
        }
        at
    }

    /// Height of the soles of somebody who has just lost the floor.
    fn sink(&self) -> Vec3 {
        Vec3::new(0.0, self.cue.up, 0.0)
    }

    /// One tick afloat: muscles draw every part loosely to the rest pose, so a push goes through the limbs.
    fn float(&mut self, dt: f64) {
        let cue = self.cue;
        let pull = (cue.r - self.root) * 90.0 + (cue.v - self.vel) * 19.0;
        self.vel = self.vel + most(pull, 40.0) * dt;
        self.root = self.root + self.vel * dt;
        self.face += wrapped(cue.heading - self.face) * (1.0 - libm::exp(-9.0 * dt));
        // A body has to be turned as a whole, and comes after the eyes. Whoever gets on goes head first.
        let ahead = self.vel.dot(spoke(self.face));
        let goal = self.lies[0].x + wrapped(self.face - self.lies[0].x);
        let turning = self.lies[0].v;
        self.lies[0].to(goal, 4.2, 0.9, dt);
        self.lies[1].to(
            0.75 * cue.pitch - 0.3 * ahead.clamp(-1.0, 2.0),
            3.2,
            0.8,
            dt,
        );
        let sideways = self.vel.dot(left(spoke(self.face))).clamp(-1.5, 1.5);
        self.lies[2].to(
            0.12 * sideways + 0.12 * turning.clamp(-2.0, 2.0),
            3.0,
            0.7,
            dt,
        );
        let goal = self.afloat();
        for k in 0..POINTS {
            // The trunk is moved, the limbs follow it.
            let quick = match k {
                HIPS | CHEST => 16.0,
                HEAD | SHOULDER | 4 | HIP | 10 => 13.0,
                ELBOW | 6 | KNEE | 12 => 7.0,
                _ => 5.5,
            } * (0.3 + 0.7 * self.tone);
            let pull =
                (goal[k] - self.at[k]) * (quick * quick) + (self.vel - self.v[k]) * (1.2 * quick);
            self.v[k] = self.v[k] + most(pull, 220.0) * dt;
        }
        self.move_all(dt, 3);
    }

    /// One tick of somebody who is out.
    fn fall(&mut self, dt: f64) {
        for v in &mut self.v {
            *v = (*v + self.cue.felt * dt) * (1.0 - 0.25 * dt);
        }
        // Somebody drags them, or they drift through the room: then all of them comes along.
        let middle = self.cue.r + if self.cue.adrift { MIDDLE } else { Vec3::ZERO };
        let gap = middle - self.at[HIPS];
        let gap = if self.cue.adrift { gap } else { flat(gap) };
        let far = gap.norm();
        if far > 0.5 {
            let pull = gap * ((far - 0.5) * 30.0 / far) + (self.cue.v - self.v[HIPS]) * 3.0;
            for v in &mut self.v {
                *v = *v + pull * dt;
            }
        }
        self.move_all(dt, 8);
        self.root = Vec3::new(self.at[HIPS].x, self.cue.r.y, self.at[HIPS].z);
        self.vel = Vec3::ZERO;
    }

    /// Moves every joint, then lets the bones have their way.
    fn move_all(&mut self, dt: f64, rounds: u32) {
        let was = self.at;
        for (p, v) in self.at.iter_mut().zip(&self.v) {
            *p = *p + most(*v, 12.0) * dt;
        }
        let limp = self.cue.task == Task::Limp;
        for _ in 0..rounds {
            self.bones();
            if limp {
                self.limits();
                if !self.cue.adrift {
                    self.on_floor(&was);
                }
            }
        }
        for k in 0..POINTS {
            self.v[k] = (self.at[k] - was[k]) / dt;
        }
    }

    /// Holds two joints between `near` and `far` of each other. `share`: how much of it the first one does.
    fn hold(&mut self, i: usize, k: usize, near: f64, far: f64, share: f64) {
        let line = self.at[k] - self.at[i];
        let d = line.norm().max(1e-6);
        let by = d - d.clamp(near, far);
        let move_by = line * (by / d);
        self.at[i] = self.at[i] + move_by * share;
        self.at[k] = self.at[k] - move_by * (1.0 - share);
    }

    fn bones(&mut self) {
        let b = self.build;
        let rod = |s: &mut Self, i: usize, k: usize, long: f64, share: f64| {
            s.hold(i, k, long, long, share)
        };
        rod(self, HIPS, CHEST, b.trunk.0, 0.5);
        rod(self, HIP, HIP + 1, 2.0 * HALF, 0.5);
        rod(self, SHOULDER, SHOULDER + 1, 2.0 * b.shoulder, 0.5);
        let slant = (b.trunk.0 * b.trunk.0 + b.shoulder * b.shoulder).sqrt();
        let other = (b.trunk.0 * b.trunk.0 + HALF * HALF).sqrt();
        for i in 0..2 {
            rod(self, HIPS, HIP + i, HALF, 0.5);
            rod(self, CHEST, SHOULDER + i, b.shoulder, 0.5);
            self.hold(HIPS, SHOULDER + i, 0.93 * slant, 1.04 * slant, 0.5);
            self.hold(CHEST, HIP + i, 0.95 * other, 1.03 * other, 0.5);
        }
        rod(self, CHEST, HEAD, b.trunk.1, 0.25);
        for i in 0..2 {
            // What hangs on something moves more than what it hangs on.
            rod(self, SHOULDER + i, ELBOW + i, b.arm.0, 0.3);
            rod(self, ELBOW + i, HAND + i, b.arm.1, 0.35);
            rod(self, HIP + i, KNEE + i, b.leg.0, 0.3);
            rod(self, KNEE + i, ANKLE + i, b.leg.1, 0.4);
            rod(self, ANKLE + i, TOES + i, 0.168, 0.3);
        }
    }

    /// What joints allow.
    fn limits(&mut self) {
        let b = self.build;
        let long = b.leg.0 + b.leg.1;
        let up = unit(self.at[CHEST] - self.at[HIPS]);
        let side = unit(self.at[HIP] - self.at[HIP + 1]);
        let ahead = side.cross(up);
        self.hold(HIPS, HEAD, 0.93 * (b.trunk.0 + b.trunk.1), 9.0, 0.3);
        self.hold(KNEE, KNEE + 1, 0.15, 0.95, 0.5);
        self.hold(ANKLE, ANKLE + 1, 0.12, 1.3, 0.5);
        for i in 0..2 {
            self.hold(HIP + i, ANKLE + i, 0.42 * long, long, 0.3);
            self.hold(CHEST, KNEE + i, 0.5 * b.trunk.0 + 0.2, 9.0, 0.4);
            self.hold(SHOULDER + i, HAND + i, 0.35 * (b.arm.0 + b.arm.1), 9.0, 0.3);
            self.hold(KNEE + i, TOES + i, 0.9 * b.leg.1, b.leg.1 + 0.13, 0.3);
            self.hold(HIPS, HAND + i, 0.2, 9.0, 0.2);
            self.hold(CHEST, ELBOW + i, 0.24, 9.0, 0.3);
            // A knee bends only forwards, an elbow only backwards.
            for (top, mid, end, way) in [
                (HIP + i, KNEE + i, ANKLE + i, ahead),
                (SHOULDER + i, ELBOW + i, HAND + i, -ahead),
            ] {
                let line = (self.at[top] + self.at[end]) * 0.5;
                let bent = (self.at[mid] - line).dot(way);
                if bent < 0.01 {
                    self.at[mid] = self.at[mid] + way * ((0.01 - bent) * 0.6);
                    self.at[end] = self.at[end] - way * ((0.01 - bent) * 0.3);
                }
            }
        }
    }

    /// Nothing goes through the floor, and what lies on it does not slide for long.
    fn on_floor(&mut self, was: &[Vec3; POINTS]) {
        const THICK: [f64; POINTS] = [
            0.12, 0.13, 0.1, 0.1, 0.1, 0.05, 0.05, 0.035, 0.035, 0.1, 0.1, 0.06, 0.06, 0.05, 0.05,
            0.03, 0.03,
        ];
        let floor = self.cue.r.y;
        for k in 0..POINTS {
            let deep = floor + THICK[k] - self.at[k].y;
            if deep > 0.0 {
                self.at[k].y += deep;
                let slid = flat(self.at[k] - was[k]);
                self.at[k] = self.at[k] - slid * 0.5;
            }
        }
    }

    /// Whoever falls against a wall slides down on it.
    fn keep_inside(&mut self, plan: Option<&Plan>, shut: impl Fn(Vec3) -> bool) {
        let Some(plan) = plan else { return };
        let fast = self.v.iter().map(|v| v.norm()).fold(0.0, f64::max);
        if fast < 0.05 {
            return;
        }
        let from = self.cue.r + Vec3::new(0.0, 0.3, 0.0);
        for k in [
            HEAD,
            CHEST,
            HAND,
            HAND + 1,
            KNEE,
            KNEE + 1,
            ANKLE,
            ANKLE + 1,
            HIPS,
        ] {
            let high = self.at[k].y.max(from.y) - from.y;
            let from = from + Vec3::new(0.0, high, 0.0);
            let out = flat(self.at[k] - from);
            let far = out.norm();
            if far < BODY {
                continue;
            }
            let way = out / far;
            let free = plan.reach(from, way, far + 0.12, &shut);
            if free < far + 0.1 {
                let by = way * (far + 0.1 - free);
                self.at[k] = self.at[k] - by;
                let into = self.v[k].dot(way).max(0.0);
                self.v[k] = self.v[k] - way * into;
            }
        }
    }
}
