//! Flying by hand near a station (AP-11, E-027, E-029): undock, cross to another station and
//! dock, under real orbital mechanics. What the stations are is in [`crate::station`].
//!
//! **Frame.** Everything happens in the *station frame*: its origin is the centre of Highwatch
//! on its circular orbit, x points along the flight, y away from the Earth, z = x × y. The
//! frame turns with the orbit, so relative motion follows the Clohessy–Wiltshire equations
//! (linearised gravity, good to far below a metre over the few kilometres and minutes here).
//!
//! **Body axes of the ship.** x towards the nose, y up, z to the right.
//!
//! **Simplifications**, all on purpose: constant mass, equal moments of inertia about all axes
//! (no gyroscopic coupling), turning rates count relative to the slowly turning frame (0.065
//! degrees per second), contact pushes the ship but does not turn it, no gravity of the
//! stations.
//!
//! The state is a plain value and [`step`] a pure function with a fixed time step: the host
//! keeps the state, the core keeps nothing. The same inputs give the same flight everywhere.

use crate::body::Body;
use crate::class::{Ball, Class};
use crate::constants::PI;
pub use crate::station::{Port, Station};
use crate::station::{Solid, solids};
use crate::units::{Meters, MetersPerSecond, MetersPerSecondSquared, Radians, Seconds};
use crate::vec3::Vec3;

/// Length of one step in seconds.
pub const STEP: Seconds = Seconds(1.0 / 60.0);
/// Acceleration of the main engine.
pub const MAIN_ACCELERATION: MetersPerSecondSquared = MetersPerSecondSquared(8.0);
/// Acceleration of the thrusters along each axis.
pub const THRUSTER_ACCELERATION: MetersPerSecondSquared = MetersPerSecondSquared(0.8);
/// Angular acceleration of the thrusters about each axis, rad/s².
pub const TURN_ACCELERATION: f64 = 0.5;
/// Fastest turn the flight assist asks for, rad/s.
pub const TURN_RATE: f64 = 0.6;
/// Closer than this to a docking port the main engine is locked: its exhaust would hit the
/// station.
pub const ENGINE_LOCK: Meters = Meters(200.0);
/// Above this speed the flight assist keeps the course instead of stopping the ship.
pub const CRUISING: MetersPerSecond = MetersPerSecond(18.0);
/// Contact faster than this wrecks the ship.
pub const WRECK_SPEED: MetersPerSecond = MetersPerSecond(3.0);
/// So close to the outermost parts of a station the ship measures its distance to every part.
pub const SENSOR_RANGE: Meters = Meters(1_300.0);
/// Time to allow for turning round before braking, s: half a turn takes 6.5 s, the rest is for
/// the pilot.
const TURN_ROUND: f64 = 10.0;

/// Limits for docking.
pub mod limit {
    use super::{Meters, MetersPerSecond, PI, Radians};
    /// Closing speed.
    pub const SPEED: MetersPerSecond = MetersPerSecond(0.6);
    /// Sideways offset.
    pub const OFFSET: Meters = Meters(0.6);
    /// Angle between the axes.
    pub const ANGLE: Radians = Radians(8.0 * PI / 180.0);
}

/// Rotation as unit quaternion, from body to station frame.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Attitude {
    /// Scalar part.
    pub w: f64,
    /// Vector part.
    pub v: Vec3,
}

impl Attitude {
    /// Not turned at all.
    pub const IDENTITY: Self = Self {
        v: Vec3::ZERO,
        w: 1.0,
    };

    /// Turn by `angle` rad about the unit vector `axis`.
    #[must_use]
    pub fn about(axis: Vec3, angle: f64) -> Self {
        Self {
            w: libm::cos(angle / 2.0),
            v: axis * libm::sin(angle / 2.0),
        }
    }

    /// Nose along the unit vector `nose`, top towards +y as far as possible.
    #[must_use]
    pub fn facing(nose: Vec3) -> Self {
        let side = nose.cross(Vec3::new(0.0, 1.0, 0.0));
        // Straight up or down there is no "top towards +y"; any choice will do.
        let z = if side.norm() < 1e-6 {
            Vec3::new(0.0, 0.0, 1.0)
        } else {
            side / side.norm()
        };
        Self::with_axes(nose, z.cross(nose), z)
    }

    /// Turn that brings the axes to `x`, `y` and `z`: a right-handed set of unit vectors.
    #[must_use]
    pub fn with_axes(x: Vec3, y: Vec3, z: Vec3) -> Self {
        // Rotation matrix with the columns x, y, z to a quaternion, by its largest component.
        let trace = x.x + y.y + z.z;
        let q = if trace > 0.0 {
            let s = 2.0 * (1.0 + trace).sqrt();
            Self {
                w: s / 4.0,
                v: Vec3::new(y.z - z.y, z.x - x.z, x.y - y.x) / s,
            }
        } else if x.x >= y.y && x.x >= z.z {
            let s = 2.0 * (1.0 + x.x - y.y - z.z).sqrt();
            Self {
                w: (y.z - z.y) / s,
                v: Vec3::new(s / 4.0, (y.x + x.y) / s, (z.x + x.z) / s),
            }
        } else if y.y >= z.z {
            let s = 2.0 * (1.0 + y.y - x.x - z.z).sqrt();
            Self {
                w: (z.x - x.z) / s,
                v: Vec3::new((y.x + x.y) / s, s / 4.0, (z.y + y.z) / s),
            }
        } else {
            let s = 2.0 * (1.0 + z.z - x.x - y.y).sqrt();
            Self {
                w: (x.y - y.x) / s,
                v: Vec3::new((z.x + x.z) / s, (z.y + y.z) / s, s / 4.0),
            }
        };
        q.normalized()
    }

    fn normalized(self) -> Self {
        let n = (self.w * self.w + self.v.dot(self.v)).sqrt();
        Self {
            w: self.w / n,
            v: self.v / n,
        }
    }

    /// The opposite turn.
    #[must_use]
    pub fn inverse(self) -> Self {
        Self {
            w: self.w,
            v: -self.v,
        }
    }

    /// First `o`, then `self`.
    #[must_use]
    pub fn times(self, o: Self) -> Self {
        Self {
            w: self.w * o.w - self.v.dot(o.v),
            v: self.w * o.v + o.w * self.v + self.v.cross(o.v),
        }
    }

    /// Vector from body to station frame.
    #[must_use]
    pub fn apply(self, p: Vec3) -> Vec3 {
        let t = 2.0 * self.v.cross(p);
        p + self.w * t + self.v.cross(t)
    }

    /// The nose in the station frame.
    #[must_use]
    pub fn nose(self) -> Vec3 {
        self.apply(Vec3::new(1.0, 0.0, 0.0))
    }

    /// Axis times angle (at most half a turn) of the rotation, in the body frame.
    pub(crate) fn vector(self) -> Vec3 {
        let q = if self.w < 0.0 {
            Self {
                w: -self.w,
                v: -self.v,
            }
        } else {
            self
        };
        let s = q.v.norm();
        if s < 1e-12 {
            return Vec3::ZERO;
        }
        q.v * (2.0 * libm::atan2(s, q.w) / s)
    }
}

/// What the flight assist points the nose at.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Pointing {
    /// Follows the stick; without input the ship stops turning.
    #[default]
    Free,
    /// Towards the target's docking port.
    Target,
    /// Against the motion. The main engine then burns only while it really brakes.
    Brake,
    /// Along the axis of the target's port, ready to dock.
    Dock,
    /// Along [`Controls::course`].
    Course,
}

/// Input for one step. Sticks and thrust run from -1 to 1 and are clamped.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Controls {
    /// Thrusters in body axes: forward, up, right.
    pub push: Vec3,
    /// Turn: roll right, yaw left, pitch up (right-handed about the body axes).
    pub turn: Vec3,
    /// Main engine on.
    pub main: bool,
    /// Flight assist. Slow or near the target, `push` asks for a velocity (as a share of [`pace`]) instead of a
    /// thrust, so letting go stops the ship relative to the stations. Fast (more than
    /// [`CRUISING`]) or under the main engine, the thrusters keep the course to the target
    /// instead: without them the orbit bends the path by a hundred metres in a minute.
    pub assist: bool,
    /// Where to point while `turn` is zero.
    pub pointing: Pointing,
    /// A direction in the station frame, for [`Pointing::Course`].
    pub course: Vec3,
}

/// Whether the flight goes on.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Status {
    /// Fixed to a station.
    Docked(Port),
    /// Flying freely.
    Free,
    /// Hit something too fast. The flight is over.
    Wrecked,
}

/// What a station frame is like at a moment, see [`crate::body`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Site {
    /// Whose stations it is about.
    pub body: Body,
    /// Away from the body, length 1.
    pub up: Vec3,
    /// Direction to the Sun; matters only at Tidewater, whose solar fields follow it.
    pub sun: Vec3,
}

impl Site {
    /// At the three stations near the Earth, where nothing depends on the Sun.
    pub const EARTH: Self = Self {
        body: Body::Earth,
        up: Vec3::new(0.0, 1.0, 0.0),
        sun: Vec3::new(1.0, 0.0, 0.0),
    };

    /// The same at a body whose stations stand still in the picture, for tests and for ships that
    /// are only drawn.
    #[must_use]
    pub const fn of(body: Body) -> Self {
        Self {
            body,
            ..Self::EARTH
        }
    }

    /// Every port here.
    pub fn ports(&self) -> impl Iterator<Item = Port> + use<> {
        self.body.stations().iter().flat_map(|s| s.ports())
    }
}

/// Complete state of a flight.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct State {
    /// What kind of ship it is.
    pub class: Class,
    /// Steps since the start.
    pub steps: u32,
    /// Docked, free or wrecked.
    pub status: Status,
    /// Where the flight goes.
    pub target: Port,
    /// Centre of the ship, m.
    pub r: Vec3,
    /// Velocity in the station frame, m/s.
    pub v: Vec3,
    /// Attitude.
    pub attitude: Attitude,
    /// Turning rate about the body axes, rad/s.
    pub rate: Vec3,
    /// Velocity change spent so far, m/s: what the flight cost in reaction mass.
    pub spent: MetersPerSecond,
    /// Hardest contact so far.
    pub bump: MetersPerSecond,
    /// The main engine burnt in the last step.
    pub burning: bool,
    /// Thrusters in the last step, as in [`Controls::push`].
    pub push: Vec3,
    /// What the station frame is like here and now.
    pub site: Site,
    /// Somebody on board is on their feet: the ship turns no harder than boots bear, see
    /// [`crate::helm::GENTLE`].
    pub soft: bool,
}

impl State {
    /// Docked, on the way to the next station.
    #[must_use]
    pub fn docked(class: Class, port: Port) -> Self {
        Self {
            class,
            steps: 0,
            status: Status::Docked(port),
            target: Port::first(port.station.next()),
            r: port.place() + port.axis() * class.port(),
            v: Vec3::ZERO,
            attitude: Attitude::facing(-port.axis()),
            rate: Vec3::ZERO,
            spent: MetersPerSecond::ZERO,
            bump: MetersPerSecond::ZERO,
            burning: false,
            push: Vec3::ZERO,
            site: Site::of(port.station.body()),
            soft: false,
        }
    }

    /// Turning acceleration of the thrusters, rad/s², and the fastest turn, rad/s.
    fn turning(&self) -> (f64, f64) {
        if !self.soft {
            return (TURN_ACCELERATION, TURN_RATE);
        }
        let most = crate::helm::soft_turn(self.class);
        (TURN_ACCELERATION.min(most.0), TURN_RATE.min(most.1))
    }

    /// Opens the latches; springs push the ship off gently. Does nothing in free flight.
    #[must_use]
    pub fn undock(mut self) -> Self {
        if let Status::Docked(port) = self.status {
            self.status = Status::Free;
            self.v = port.axis() * 0.25;
            self.r = self.r + port.axis() * 0.3;
        }
        self
    }

    /// The ship's docking port in the station frame.
    #[must_use]
    pub fn port(&self) -> Vec3 {
        self.r + self.attitude.nose() * self.class.port()
    }

    /// Whether the main engine may burn here.
    #[must_use]
    pub fn engine_free(&self) -> bool {
        let lock = ENGINE_LOCK.0 + self.class.port() - Class::Kestrel.port();
        let mut ports = self.site.ports();
        ports.all(|p| (self.r - p.place()).norm() > lock)
    }
}

/// Position relative to a docking port, as an instrument would show it.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Approach {
    /// Between the two ports.
    pub distance: Meters,
    /// Along the axis of the port; negative behind it.
    pub ahead: Meters,
    /// Sideways offset of the station's port as seen from the ship: to the right.
    pub right: Meters,
    /// The same upwards.
    pub up: Meters,
    /// Speed at which the distance shrinks.
    pub closing: MetersPerSecond,
    /// Speed relative to the stations.
    pub speed: MetersPerSecond,
    /// Angle between nose and port axis.
    pub angle: Radians,
}

impl Approach {
    /// Offset from the axis.
    #[must_use]
    pub fn offset(&self) -> Meters {
        Meters((self.right.0 * self.right.0 + self.up.0 * self.up.0).sqrt())
    }
}

/// Reads the instruments for `port`.
#[must_use]
pub fn approach(s: &State, port: Port) -> Approach {
    let axis = port.axis();
    let to = port.place() - s.port();
    let distance = to.norm();
    let ahead = -to.dot(axis);
    let side = to + axis * ahead;
    let body = s.attitude.inverse().apply(side);
    let closing = if distance > 1e-6 {
        s.v.dot(to) / distance
    } else {
        -s.v.dot(axis)
    };
    let cos = (-s.attitude.nose().dot(axis)).clamp(-1.0, 1.0);
    Approach {
        distance: Meters(distance),
        ahead: Meters(ahead),
        right: Meters(body.z),
        up: Meters(body.y),
        closing: MetersPerSecond(closing),
        speed: MetersPerSecond(s.v.norm()),
        angle: Radians(libm::acos(cos)),
    }
}

/// Mean motion of the stations' orbit, rad/s.
#[must_use]
pub fn mean_motion() -> f64 {
    Body::Earth.mean_motion()
}

/// Acceleration of something that falls freely, in the station frame. Near the Earth, where the
/// frame turns with the orbit, that is Clohessy–Wiltshire: gravity gradient and Coriolis
/// acceleration. At the Moon it does not turn, and only the gradient is left.
fn tide(site: &Site, r: Vec3, v: Vec3) -> Vec3 {
    let n = site.body.mean_motion();
    match site.body {
        Body::Earth => Vec3::new(
            -2.0 * n * v.y,
            3.0 * n * n * r.y + 2.0 * n * v.x,
            -n * n * r.z,
        ),
        Body::Moon => (site.up * (3.0 * r.dot(site.up)) - r) * (n * n),
    }
}

/// One step of [`STEP`] seconds.
#[must_use]
pub fn step(s: &State, c: &Controls) -> State {
    let mut out = *s;
    if s.status != Status::Free {
        out.steps = s.steps.saturating_add(1);
        out.burning = false;
        out.push = Vec3::ZERO;
        return out;
    }
    let dt = STEP.0;
    out.steps = s.steps.saturating_add(1);

    // Turning: the assist asks for a rate, the thrusters follow as fast as they can.
    let wanted = wanted_rate(s, c);
    let most = s.turning().0 * dt;
    out.rate = map2(wanted, s.rate, |w, r| r + (w - r).clamp(-most, most));
    let speed = out.rate.norm();
    if speed > 0.0 {
        out.attitude = s
            .attitude
            .times(Attitude::about(out.rate / speed, speed * dt))
            .normalized();
    }

    // Pushing
    out.push = map2(c.push, Vec3::ZERO, |p, _| p.clamp(-1.0, 1.0));
    out.burning = c.main && s.engine_free() && (c.pointing != Pointing::Brake || braking(s));
    if c.assist {
        out.push = assisted(s, c, out.push, out.burning);
    }
    let mut thrust = out.push * THRUSTER_ACCELERATION.0;
    if out.burning {
        thrust.x += MAIN_ACCELERATION.0;
    }
    out.spent = MetersPerSecond(s.spent.0 + thrust.norm() * dt);
    let force = out.attitude.apply(thrust);

    // Runge–Kutta of fourth order with constant thrust during the step.
    let f = |r: Vec3, v: Vec3| (v, tide(&s.site, r, v) + force);
    let (r1, v1) = f(s.r, s.v);
    let (r2, v2) = f(s.r + r1 * (dt / 2.0), s.v + v1 * (dt / 2.0));
    let (r3, v3) = f(s.r + r2 * (dt / 2.0), s.v + v2 * (dt / 2.0));
    let (r4, v4) = f(s.r + r3 * dt, s.v + v3 * dt);
    out.r = s.r + (r1 + 2.0 * r2 + 2.0 * r3 + r4) * (dt / 6.0);
    out.v = s.v + (v1 + 2.0 * v2 + 2.0 * v3 + v4) * (dt / 6.0);

    if !latch(&mut out) {
        collide(&mut out);
    }
    out
}

/// Thrusters under flight assist, see [`Controls::assist`].
fn assisted(s: &State, c: &Controls, push: Vec3, burning: bool) -> Vec3 {
    let to_body = s.attitude.inverse();
    let pull = tide(&s.site, s.r, s.v);
    let full = THRUSTER_ACCELERATION.0;
    let near = (s.target.place() - s.port()).norm() <= ENGINE_LOCK.0;
    if !burning && (near || s.v.norm() <= CRUISING.0) {
        let drift = to_body.apply(s.v / STEP.0 + pull);
        let pace = pace(s).0 / STEP.0;
        return map2(push, drift, |p, d| ((p * pace - d) / full).clamp(-1.0, 1.0));
    }
    if burning && matches!(c.pointing, Pointing::Free | Pointing::Dock) {
        return push;
    }
    let to = s.target.place() - s.r;
    let to = to / to.norm();
    // Only what leads off the straight line to the target; the speed along it stays.
    let off = s.v * 0.5 + pull;
    let fix = to_body.apply(off - to * off.dot(to)) / full;
    map2(push, fix, |p, f| (p - f).clamp(-1.0, 1.0))
}

/// Whether the main engine would brake now: nose within three degrees against a motion of more
/// than a walk.
fn braking(s: &State) -> bool {
    let speed = s.v.norm();
    speed > 1.0 && s.attitude.nose().dot(s.v) < -0.9986 * speed
}

/// Speed the flight assist allows: the closer to the target's port, the slower. At the port it
/// is within the limit for docking.
#[must_use]
pub fn pace(s: &State) -> MetersPerSecond {
    let distance = (s.target.place() - s.port()).norm();
    MetersPerSecond((0.03 * distance).clamp(0.35, 15.0))
}

/// Turning rate the assist aims at, in body axes.
fn wanted_rate(s: &State, c: &Controls) -> Vec3 {
    let stick = map2(c.turn, Vec3::ZERO, |t, _| t.clamp(-1.0, 1.0));
    let (most, pace) = s.turning();
    if stick != Vec3::ZERO {
        return stick * pace;
    }
    let nose = match c.pointing {
        Pointing::Free => return Vec3::ZERO,
        Pointing::Target => s.target.place() - s.r,
        // Below walking pace the direction of motion means nothing.
        Pointing::Brake if s.v.norm() < 0.3 => return Vec3::ZERO,
        Pointing::Brake => -s.v,
        Pointing::Dock => -s.target.axis(),
        Pointing::Course if c.course == Vec3::ZERO => return Vec3::ZERO,
        Pointing::Course => c.course,
    };
    let goal = Attitude::facing(nose / nose.norm());
    let error = s.attitude.inverse().times(goal).vector();
    let angle = error.norm();
    if angle < 1e-9 {
        return Vec3::ZERO;
    }
    // As fast as the thrusters can still stop in time, with a margin.
    let rate = (2.0 * 0.6 * most * angle).sqrt().min(pace).min(1.5 * angle);
    error * (rate / angle)
}

fn map2(a: Vec3, b: Vec3, f: impl Fn(f64, f64) -> f64) -> Vec3 {
    Vec3::new(f(a.x, b.x), f(a.y, b.y), f(a.z, b.z))
}

/// Closes the latches when a port is reached within the limits.
pub(crate) fn latch(s: &mut State) -> bool {
    for port in s.site.ports() {
        let a = approach(s, port);
        let closing = -s.v.dot(port.axis());
        if a.ahead.0.abs() <= 0.12
            && a.offset().0 <= limit::OFFSET.0
            && a.angle.0 <= limit::ANGLE.0
            && s.v.norm() <= limit::SPEED.0
            && closing > 0.0
        {
            let mut docked = State::docked(s.class, port);
            docked.steps = s.steps;
            docked.spent = s.spent;
            docked.bump = s.bump;
            docked.site = s.site;
            *s = docked;
            return true;
        }
    }
    false
}

/// How long the ship reaches from its middle, m.
fn reach(class: Class) -> f64 {
    class.length() / 2.0 + 15.0
}

/// Room between the ship and the nearest part of a station: how much, and the direction away
/// from it, length 1. `None` further than [`SENSOR_RANGE`] from all of them.
#[must_use]
pub fn clearance(s: &State) -> Option<(Meters, Vec3)> {
    let mut best: Option<(f64, Vec3)> = None;
    for &station in s.site.body.stations() {
        if (s.r - station.centre()).norm() > SENSOR_RANGE.0 + station.size() {
            continue;
        }
        let walls = solids(station, s.steps, s.site.sun);
        let hull = s.class.hull().iter();
        let hull: Vec<Ball> = hull.map(|b| (s.r + s.attitude.apply(b.0), b.1)).collect();
        let room = station.nearest(&walls, (s.r, reach(s.class)), &hull);
        if best.is_none_or(|b| room.0 < b.0) {
            best = Some(room);
        }
    }
    best.map(|(gap, out)| (Meters(gap), out))
}

/// Pushes the ship out of anything it touches; too fast, and it is wrecked.
pub(crate) fn collide(s: &mut State) {
    for &station in s.site.body.stations() {
        let near = station.size() + reach(s.class);
        if (s.r - station.centre()).norm() > near {
            continue;
        }
        // Only what the ship can reach at all.
        let mut walls: Vec<Solid> = solids(station, s.steps, s.site.sun);
        station.keep_near(&mut walls, (s.r, reach(s.class)));
        for &(at, radius) in s.class.hull() {
            let (gap, out) = station.room(&walls, (s.r + s.attitude.apply(at), radius));
            if gap < 0.0 && shove(s, -gap, out, Vec3::ZERO) > WRECK_SPEED.0 {
                s.status = Status::Wrecked;
                s.v = Vec3::ZERO;
                s.rate = Vec3::ZERO;
                return;
            }
        }
    }
}

/// Moves the ship `deep` along `out`, away from something that moves with `v`, and takes away
/// the speed towards it. Answers that speed, m/s.
pub(crate) fn shove(s: &mut State, deep: f64, out: Vec3, v: Vec3) -> f64 {
    s.r = s.r + out * deep;
    let hit = -(s.v - v).dot(out);
    if hit > 0.0 {
        s.bump = MetersPerSecond(s.bump.0.max(hit));
        // Mostly inelastic: a tenth of the speed comes back.
        s.v = s.v + out * (1.1 * hit);
    }
    hit
}

/// Speed at which the autopilot crosses.
const CRUISE: f64 = 60.0;
/// Fastest the autopilot goes on thrusters alone.
const GLIDE: f64 = 30.0;
/// Fastest close round a station.
const BEND: f64 = 20.0;
/// The autopilot turns in towards the axis only this far before a port.
const GATE: f64 = 40.0;
/// Between Tidewater's tubes ships move sideways so far before the ports, m: two of the biggest
/// tail to tail have 40 m between them.
const SIDEWAYS: f64 = 14.0;

/// Speed for a distance to go, so that half the thrusters' power is enough to stop.
fn easy(distance: f64, most: f64) -> f64 {
    (0.08 * distance)
        .min(libm::sqrt(THRUSTER_ACCELERATION.0 * distance.max(0.0)))
        .min(most)
}

/// Where the autopilot keeps out unless it is before a port: distance from the middle, for
/// Carillon from its axis. The docks there reach out to 390 m with an Albatross in them.
fn keep_out(station: Station, class: Class) -> f64 {
    let more = class.length() / 2.0;
    more + match station {
        Station::Carillon => 480.0,
        // The solar fields reach out farthest.
        Station::Tidewater => 620.0,
        Station::Highwatch => 270.0,
        Station::Longshore => 120.0,
    }
}

/// Where the approach begins: the place of the ship's middle, clear of [`keep_out`]. Between
/// Tidewater's tubes ships come in sideways, a few metres before the port.
fn door(s: &State) -> Vec3 {
    let (port, axis) = (s.target, s.target.axis());
    let before = |far: f64| port.place() + axis * (far + s.class.port());
    match port.station {
        Station::Carillon => before(370.0),
        Station::Highwatch | Station::Longshore => before(260.0),
        Station::Tidewater => {
            let clear = keep_out(port.station, s.class) + 60.0;
            before(SIDEWAYS) + Vec3::new(0.0, 0.0, beside(s.r) * clear)
        }
    }
}

/// Tidewater's docks are open to both sides: 1 for the one towards +z, −1 for the other.
fn beside(r: Vec3) -> f64 {
    if r.z < 0.0 { -1.0 } else { 1.0 }
}

/// From the middle of a station to `p`, as far as [`keep_out`] counts it.
fn off_centre(station: Station, p: Vec3) -> Vec3 {
    let d = p - station.centre();
    if station.upright() {
        Vec3::new(d.x, 0.0, d.z)
    } else {
        d
    }
}

/// The way to `goal` round the stations: the velocity to have now, m/s.
fn crossing(s: &State, goal: Vec3) -> Vec3 {
    let whole = goal - s.r;
    let far = whole.norm().max(1e-9);
    // The first station in the way, where the straight line comes nearest to it.
    let mut first: Option<(f64, Station, Vec3)> = None;
    let mut most = CRUISE;
    for &station in s.site.body.stations() {
        let from = off_centre(station, s.r);
        let line = off_centre(station, goal) - from;
        let room = keep_out(station, s.class);
        let out = from.norm();
        // Within reach of one the ship may have to turn sharply.
        if out < room + 250.0 {
            most = most.min(BEND + (out - room - 50.0).max(0.0) * 0.2);
        }
        let t = (-from.dot(line) / line.dot(line).max(1e-9)).clamp(0.0, 1.0);
        let near = from + line * t;
        let inside = out < room - 40.0;
        if (inside || near.norm() < room - 10.0 && t > 0.0) && first.is_none_or(|f| t < f.0) {
            first = Some((t, station, near));
        }
    }
    let Some((_, station, near)) = first else {
        // Slow enough to stop with the main engine after turning round.
        let brake = MAIN_ACCELERATION.0 / 2.0;
        let late = brake * TURN_ROUND;
        let speed = (late * late + 2.0 * brake * far).sqrt() - late;
        return whole / far * speed.max(easy(far, GLIDE)).min(most);
    };
    let from = off_centre(station, s.r);
    let room = keep_out(station, s.class);
    let out = from.norm();
    let away = if out > 1.0 {
        from / out
    } else {
        Vec3::new(0.0, 0.0, 1.0)
    };
    if out < room - 40.0 {
        // Too near to turn aside: straight out first, at the same height. Between the tubes only
        // to the side, along x lie other ships.
        let away = if station == Station::Tidewater {
            Vec3::new(0.0, 0.0, beside(s.r))
        } else {
            away
        };
        return away * easy(room - out + 40.0, BEND).max(2.0);
    }
    // Past it on the nearer side, just outside.
    let aside = if near.norm() > 1.0 {
        near / near.norm()
    } else {
        let across = whole.cross(Vec3::new(0.0, 1.0, 0.0));
        if across.norm() > 1.0 {
            across / across.norm()
        } else {
            Vec3::new(0.0, 0.0, 1.0)
        }
    };
    let way = near + aside * (room + 60.0 - near.norm()) - from;
    // The height goes along with the rest of the way.
    let way = if station.upright() {
        way + Vec3::new(0.0, whole.y * (way.norm() / far).min(1.0), 0.0)
    } else {
        way
    };
    let way = way / way.norm().max(1e-9);
    // Close to it only along the edge, not through it.
    let inward = way.dot(away).min(0.0) * ((room + 100.0 - out) / 100.0).clamp(0.0, 1.0);
    let edge = away * ((room + 20.0 - out) / 60.0).clamp(0.0, 1.0);
    let way = way - away * inward + edge;
    way / way.norm().max(1e-9) * most
}

/// Whether the ship is before its port, with nothing but open space between.
fn at_the_door(s: &State, ahead: f64, off: f64) -> bool {
    match s.target.station {
        // Other ships lie to the right and left.
        Station::Carillon => ahead > -5.0 && ahead < 450.0 && off < 30.0 + 0.1 * ahead,
        Station::Tidewater => {
            let nose = s.port() - s.target.place();
            let lined = nose.x.abs() < 25.0 && (s.attitude.nose() + s.target.axis()).norm() < 0.1;
            let far = keep_out(s.target.station, s.class) + 150.0;
            let inside = nose.x.abs() < 25.0 && nose.z.abs() < 200.0;
            ahead > -5.0 && ahead < 60.0 && off < far && (lined || inside)
        }
        _ => ahead < 500.0 && (ahead > GATE - 5.0 && off < 450.0 || ahead > -25.0 && off < 60.0),
    }
}

/// The autopilot: controls that bring the ship from anywhere around the stations to the
/// target's port and dock it. A pure function of the state, so it can take over at any time.
#[must_use]
pub fn autopilot(s: &State) -> Controls {
    let port = s.target.place();
    let axis = s.target.axis();
    let nose = s.port() - port;
    let ahead = nose.dot(axis);
    let side = nose - axis * ahead;
    let off = side.norm();
    let mut c = Controls::default();

    // First straight back out of the port just left.
    for left in s.site.ports().filter(|&p| p != s.target) {
        let behind = s.port() - left.place();
        let out = behind.dot(left.axis());
        let far = if left.station == Station::Tidewater {
            SIDEWAYS
        } else {
            60.0
        };
        if out < far && out > -25.0 && (behind - left.axis() * out).norm() < 60.0 {
            steer(&mut c, s, left.axis() * (0.6 + 0.1 * out.max(0.0)).min(6.0));
            return c;
        }
    }

    if !at_the_door(s, ahead, off) {
        let wanted = crossing(s, door(s));
        let missing = wanted - s.v;
        // The thrusters do little things, the main engine great ones. Nobody turns round
        // for the last bit of a burn.
        let lined = s.attitude.nose().dot(missing) > 0.99 * missing.norm();
        if missing.norm() > if lined { 1.0 } else { 12.0 } && s.engine_free() {
            c.pointing = Pointing::Course;
            c.course = missing;
            c.main = lined;
            if !lined {
                steer(&mut c, s, wanted);
            }
        } else {
            c.pointing = if s.v.norm() > CRUISING.0 {
                Pointing::Target
            } else {
                Pointing::Dock
            };
            steer(&mut c, s, wanted);
        }
        return c;
    }

    // Final approach along the axis: first get in line, then close in, slower and slower.
    let before = if s.target.station == Station::Tidewater {
        SIDEWAYS
    } else {
        GATE
    };
    let gate = if off > 1.0 + 0.05 * ahead {
        before
    } else {
        0.0
    };
    let gap = ahead - gate;
    let along = if gate > 0.0 {
        easy(gap, GLIDE).max(-1.5)
    } else {
        (0.05 * gap + 0.12).clamp(0.12, GLIDE.min(easy(gap, GLIDE).max(0.12)))
    };
    let aside = if off > 1e-6 {
        side / off * -easy(off, GLIDE)
    } else {
        Vec3::ZERO
    };
    let wanted = aside - axis * along;
    // Much too fast: the main engine brakes, but only where its exhaust hurts nobody.
    let wrong_way = s.v.dot(wanted) < 0.0 && s.v.norm() > 15.0;
    let much = wrong_way || s.v.norm() > wanted.norm() + 6.0;
    if much && ahead > ENGINE_LOCK.0 && s.engine_free() {
        c.pointing = Pointing::Brake;
        c.main = s.attitude.nose().dot(s.v / s.v.norm()) < -0.999;
        return c;
    }
    c.pointing = Pointing::Dock;
    steer(&mut c, s, wanted);
    c
}

/// Sets the thrusters so that the velocity becomes `wanted`.
fn steer(c: &mut Controls, s: &State, wanted: Vec3) {
    let missing = (wanted - s.v) * 1.5 - tide(&s.site, s.r, s.v);
    let body = s.attitude.inverse().apply(missing) / THRUSTER_ACCELERATION.0;
    c.push = map2(body, Vec3::ZERO, |p, _| p.clamp(-1.0, 1.0));
}
