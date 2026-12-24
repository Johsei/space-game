//! Flying by hand near a station (AP-11, E-027, E-029): undock, cross to a second station and
//! dock, under real orbital mechanics.
//!
//! **Frame.** Everything happens in the *station frame*: its origin is the centre of Hochwacht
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

use crate::constants::{GM_EARTH, PI, R_EARTH};
use crate::region::HOCHWACHT_ALTITUDE;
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
/// Distance of the depot behind Hochwacht on the same orbit.
pub const DEPOT_DISTANCE: Meters = Meters(3_000.0);
/// Distance of the ship's docking port from its centre.
pub const SHIP_PORT: Meters = Meters(28.2);
/// From here on the ship measures its distance to every part of a station.
pub const SENSOR_RANGE: Meters = Meters(1_500.0);
/// Radius of Hochwacht's habitat ring.
pub const RING_RADIUS: Meters = Meters(170.0);
/// Turning rate of the ring, rad/s: half of Earth's weight on its floor, 1.6 turns a minute.
pub const RING_RATE: f64 = 0.17;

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
        let (x, y) = (nose, z.cross(nose));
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
    fn vector(self) -> Vec3 {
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

/// The two stations of the flight.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Station {
    /// Hochwacht with its turning ring, at the origin.
    Hochwacht,
    /// The freight depot behind it on the same orbit.
    Depot,
}

impl Station {
    /// Centre in the station frame.
    #[must_use]
    pub const fn centre(self) -> Vec3 {
        match self {
            Self::Hochwacht => Vec3::ZERO,
            Self::Depot => Vec3::new(-DEPOT_DISTANCE.0, 0.0, 0.0),
        }
    }

    /// Direction in which the docking port looks. The two ports face each other.
    #[must_use]
    pub const fn axis(self) -> Vec3 {
        match self {
            Self::Hochwacht => Vec3::new(-1.0, 0.0, 0.0),
            Self::Depot => Vec3::new(1.0, 0.0, 0.0),
        }
    }

    /// Distance of the port from the centre.
    #[must_use]
    pub const fn port_distance(self) -> Meters {
        match self {
            Self::Hochwacht => Meters(114.6),
            Self::Depot => Meters(36.6),
        }
    }

    /// Centre of the docking port.
    #[must_use]
    pub fn port(self) -> Vec3 {
        self.centre() + self.axis() * self.port_distance().0
    }

    /// The other one.
    #[must_use]
    pub const fn other(self) -> Self {
        match self {
            Self::Hochwacht => Self::Depot,
            Self::Depot => Self::Hochwacht,
        }
    }

    /// Point in the station's own axes: y towards the port, z as in the station frame.
    fn local(self, p: Vec3) -> Vec3 {
        let d = p - self.centre();
        let s = self.axis().x;
        Vec3::new(-s * d.y, s * d.x, d.z)
    }

    /// Direction from the station's own axes back to the station frame.
    fn global(self, d: Vec3) -> Vec3 {
        let s = self.axis().x;
        Vec3::new(s * d.y, -s * d.x, d.z)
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
}

/// Whether the flight goes on.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Status {
    /// Fixed to a station.
    Docked(Station),
    /// Flying freely.
    Free,
    /// Hit something too fast. The flight is over.
    Wrecked,
}

/// Complete state of a flight.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct State {
    /// Steps since the start.
    pub steps: u32,
    /// Docked, free or wrecked.
    pub status: Status,
    /// Where the flight goes.
    pub target: Station,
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
}

impl State {
    /// Docked at `station`, the other one is the target.
    #[must_use]
    pub fn docked(station: Station) -> Self {
        Self {
            steps: 0,
            status: Status::Docked(station),
            target: station.other(),
            r: station.port() + station.axis() * SHIP_PORT.0,
            v: Vec3::ZERO,
            attitude: Attitude::facing(-station.axis()),
            rate: Vec3::ZERO,
            spent: MetersPerSecond::ZERO,
            bump: MetersPerSecond::ZERO,
            burning: false,
            push: Vec3::ZERO,
        }
    }

    /// Opens the latches; springs push the ship off gently. Does nothing in free flight.
    #[must_use]
    pub fn undock(mut self) -> Self {
        if let Status::Docked(station) = self.status {
            self.status = Status::Free;
            self.target = station.other();
            self.v = station.axis() * 0.25;
            self.r = self.r + station.axis() * 0.3;
        }
        self
    }

    /// The ship's docking port in the station frame.
    #[must_use]
    pub fn port(&self) -> Vec3 {
        self.r + self.attitude.nose() * SHIP_PORT.0
    }

    /// Whether the main engine may burn here.
    #[must_use]
    pub fn engine_free(&self) -> bool {
        [Station::Hochwacht, Station::Depot]
            .iter()
            .all(|s| (self.r - s.port()).norm() > ENGINE_LOCK.0)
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

/// Reads the instruments for `station`.
#[must_use]
pub fn approach(s: &State, station: Station) -> Approach {
    let axis = station.axis();
    let to = station.port() - s.port();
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

/// Mean motion of Hochwacht's orbit, rad/s.
#[must_use]
pub fn mean_motion() -> f64 {
    let a = R_EARTH + HOCHWACHT_ALTITUDE.0;
    (GM_EARTH / (a * a * a)).sqrt()
}

/// Angle of Hochwacht's ring after `steps`.
#[must_use]
pub fn ring_angle(steps: u32) -> Radians {
    let turn = RING_RATE * f64::from(steps) * STEP.0 / (2.0 * PI);
    Radians((turn - turn.floor()) * 2.0 * PI)
}

/// Clohessy–Wiltshire: gravity gradient and Coriolis acceleration in the station frame.
fn tide(r: Vec3, v: Vec3, n: f64) -> Vec3 {
    Vec3::new(
        -2.0 * n * v.y,
        3.0 * n * n * r.y + 2.0 * n * v.x,
        -n * n * r.z,
    )
}

/// Where a flight goes with all engines off.
#[derive(Clone, Debug, PartialEq)]
pub struct Coast {
    /// Centre of the ship at equal intervals, m, starting now.
    pub path: Vec<Vec3>,
    /// State at the end: [`Status::Free`] unless the way ends at a station.
    pub end: Status,
    /// Whether the ship touches a station on the way without docking.
    pub touches: bool,
}

/// Follows the ship for `points` times `every` with all engines off. Ends early at a station.
#[must_use]
pub fn coast(s: &State, every: Seconds, points: u32) -> Coast {
    let off = Controls {
        assist: false,
        ..Controls::default()
    };
    // At least one step; the rest is cut off, not negative.
    #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
    let steps = (every.0 / STEP.0).round().clamp(1.0, 36_000.0) as u32;
    let mut out = Coast {
        path: vec![s.r],
        end: s.status,
        touches: false,
    };
    let mut now = State {
        bump: MetersPerSecond::ZERO,
        ..*s
    };
    for _ in 0..points {
        for _ in 0..steps {
            if now.status != Status::Free || now.bump.0 > 0.0 {
                break;
            }
            now = step(&now, &off);
        }
        out.path.push(now.r);
        out.end = now.status;
        out.touches = now.bump.0 > 0.0 && !matches!(now.status, Status::Docked(_));
        if now.status != Status::Free || out.touches {
            break;
        }
    }
    out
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
    let n = mean_motion();
    out.steps = s.steps.saturating_add(1);

    // Turning: the assist asks for a rate, the thrusters follow as fast as they can.
    let wanted = wanted_rate(s, c);
    let most = TURN_ACCELERATION * dt;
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
    let f = |r: Vec3, v: Vec3| (v, tide(r, v, n) + force);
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
    let pull = tide(s.r, s.v, mean_motion());
    let full = THRUSTER_ACCELERATION.0;
    let near = (s.target.port() - s.port()).norm() <= ENGINE_LOCK.0;
    if !burning && (near || s.v.norm() <= CRUISING.0) {
        let drift = to_body.apply(s.v / STEP.0 + pull);
        let pace = pace(s).0 / STEP.0;
        return map2(push, drift, |p, d| ((p * pace - d) / full).clamp(-1.0, 1.0));
    }
    if burning && matches!(c.pointing, Pointing::Free | Pointing::Dock) {
        return push;
    }
    let to = s.target.port() - s.r;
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
    let distance = (s.target.port() - s.port()).norm();
    MetersPerSecond((0.03 * distance).clamp(0.35, 15.0))
}

/// What a pilot should do next.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Advice {
    /// Docked: open the latches.
    Undock,
    /// Too near to the station just left for the main engine: move away.
    BackOut,
    /// Point at the target and use the main engine.
    Burn,
    /// Fast enough: let it drift.
    Coast,
    /// Turn round and brake with the main engine now.
    Brake,
    /// Near the target but too fast: slow down.
    SlowDown,
    /// Line up with the port and close in.
    Dock,
}

/// Advice for the state, `None` for a wreck.
#[must_use]
pub fn advice(s: &State) -> Option<Advice> {
    match s.status {
        Status::Wrecked => return None,
        Status::Docked(_) => return Some(Advice::Undock),
        Status::Free => {}
    }
    let a = approach(s, s.target);
    let room = |v: f64| ENGINE_LOCK.0 + v * TURN_ROUND + v * v / (2.0 * MAIN_ACCELERATION.0);
    let backwards = s.attitude.nose().dot(s.v) < 0.0;
    // A burn once begun goes on a little past its threshold, or the advice would flicker.
    let enough = if s.burning && !backwards {
        1.5 * GOOD_SPEED
    } else {
        GOOD_SPEED
    };
    Some(if a.distance.0 <= ENGINE_LOCK.0 {
        if a.speed.0 > 1.5 * pace(s).0 + 0.2 {
            Advice::SlowDown
        } else {
            Advice::Dock
        }
    } else if (s.r - s.target.other().port()).norm() <= ENGINE_LOCK.0 {
        Advice::BackOut
    } else if a.closing.0 > SLOW_ENOUGH
        && (a.distance.0 < room(a.closing.0) || (s.burning && backwards))
    {
        Advice::Brake
    } else if a.closing.0 >= enough {
        Advice::Coast
    } else if a.distance.0 > room(GOOD_SPEED) {
        Advice::Burn
    } else {
        Advice::Dock
    })
}

/// Turning rate the assist aims at, in body axes.
fn wanted_rate(s: &State, c: &Controls) -> Vec3 {
    let stick = map2(c.turn, Vec3::ZERO, |t, _| t.clamp(-1.0, 1.0));
    if stick != Vec3::ZERO {
        return stick * TURN_RATE;
    }
    let nose = match c.pointing {
        Pointing::Free => return Vec3::ZERO,
        Pointing::Target => s.target.port() - s.r,
        // Below walking pace the direction of motion means nothing.
        Pointing::Brake if s.v.norm() < 0.3 => return Vec3::ZERO,
        Pointing::Brake => -s.v,
        Pointing::Dock => -s.target.axis(),
    };
    let goal = Attitude::facing(nose / nose.norm());
    let error = s.attitude.inverse().times(goal).vector();
    let angle = error.norm();
    if angle < 1e-9 {
        return Vec3::ZERO;
    }
    // As fast as the thrusters can still stop in time, with a margin.
    let rate = (2.0 * 0.6 * TURN_ACCELERATION * angle)
        .sqrt()
        .min(TURN_RATE)
        .min(1.5 * angle);
    error * (rate / angle)
}

fn map2(a: Vec3, b: Vec3, f: impl Fn(f64, f64) -> f64) -> Vec3 {
    Vec3::new(f(a.x, b.x), f(a.y, b.y), f(a.z, b.z))
}

/// Closes the latches when a port is reached within the limits.
pub(crate) fn latch(s: &mut State) -> bool {
    for station in [Station::Hochwacht, Station::Depot] {
        let a = approach(s, station);
        let closing = -s.v.dot(station.axis());
        if a.ahead.0.abs() <= 0.12
            && a.offset().0 <= limit::OFFSET.0
            && a.angle.0 <= limit::ANGLE.0
            && s.v.norm() <= limit::SPEED.0
            && closing > 0.0
        {
            let mut docked = State::docked(station);
            docked.steps = s.steps;
            docked.spent = s.spent;
            docked.bump = s.bump;
            *s = docked;
            return true;
        }
    }
    false
}

/// Simple solids the stations are made of for collisions, in the station's own axes.
enum Solid {
    /// All points within `radius` of the segment.
    Capsule { a: Vec3, b: Vec3, radius: f64 },
    /// Ring about the y axis.
    Ring { radius: f64, tube: f64, y: f64 },
    /// Upright cylinder about the y axis with flat ends.
    Drum { from: f64, to: f64, radius: f64 },
    /// Box with half its size.
    Slab { centre: Vec3, half: Vec3 },
}

impl Solid {
    /// Nearest point of the core line (or of the box) to `p` and the radius around it.
    fn nearest(&self, p: Vec3) -> (Vec3, f64) {
        match *self {
            Self::Capsule { a, b, radius } => {
                let d = b - a;
                let t = ((p - a).dot(d) / d.dot(d)).clamp(0.0, 1.0);
                (a + d * t, radius)
            }
            Self::Ring { radius, tube, y } => {
                let flat = (p.x * p.x + p.z * p.z).sqrt().max(1e-9);
                (Vec3::new(p.x * radius / flat, y, p.z * radius / flat), tube)
            }
            Self::Drum { from, to, radius } => {
                let flat = (p.x * p.x + p.z * p.z).sqrt();
                let k = if flat > radius { radius / flat } else { 1.0 };
                (Vec3::new(p.x * k, p.y.clamp(from, to), p.z * k), 0.0)
            }
            Self::Slab { centre, half } => (
                Vec3::new(
                    p.x.clamp(centre.x - half.x, centre.x + half.x),
                    p.y.clamp(centre.y - half.y, centre.y + half.y),
                    p.z.clamp(centre.z - half.z, centre.z + half.z),
                ),
                0.0,
            ),
        }
    }
}

/// Outline of a station; the sizes follow the models in `app/src/probe3d/models.ts`.
fn solids(station: Station, steps: u32) -> Vec<Solid> {
    let along = |from: f64, to: f64, radius: f64| Solid::Capsule {
        a: Vec3::new(0.0, from + radius, 0.0),
        b: Vec3::new(0.0, to - radius, 0.0),
        radius,
    };
    match station {
        Station::Hochwacht => {
            let port = station.port_distance().0;
            let drum = |from: f64, to: f64, radius: f64| Solid::Drum { from, to, radius };
            let mut all = vec![
                // Docking neck, out of the open hangar
                along(port - 12.6, port - 0.1, 1.6),
                along(port - 28.6, port - 2.6, 6.0),
                drum(48.0, 90.0, 31.0),
                // Command deck
                drum(22.0, 48.0, 30.0),
                drum(28.0, 40.0, 50.0),
                // Hub, spine with tanks, reactor
                drum(-14.0, 22.0, 23.0),
                drum(-64.0, -14.0, 28.0),
                drum(-192.0, -64.0, 10.0),
                drum(-190.0, -150.0, 20.0),
                // The habitat's section is a rounded oblong.
                Solid::Ring {
                    radius: RING_RADIUS.0,
                    tube: 8.0,
                    y: 7.0,
                },
                Solid::Ring {
                    radius: RING_RADIUS.0,
                    tube: 8.0,
                    y: 0.0,
                },
                Solid::Ring {
                    radius: RING_RADIUS.0,
                    tube: 8.0,
                    y: -7.0,
                },
            ];
            // Radiators
            for side in [-1.0, 1.0] {
                all.push(Solid::Slab {
                    centre: Vec3::new(side * 62.0, -107.0, 0.0),
                    half: Vec3::new(50.0, 37.0, 0.6),
                });
                all.push(Solid::Slab {
                    centre: Vec3::new(0.0, -107.0, side * 62.0),
                    half: Vec3::new(0.6, 37.0, 50.0),
                });
            }
            // Spokes, turning with the ring
            let turned = ring_angle(steps).0;
            for i in 0..4 {
                let a = turned + f64::from(i) * PI / 2.0;
                let d = Vec3::new(libm::sin(a), 0.0, libm::cos(a));
                all.push(Solid::Capsule {
                    a: d * 20.0,
                    b: d * (RING_RADIUS.0 - 6.0),
                    radius: 6.2,
                });
            }
            all
        }
        Station::Depot => {
            let mut all = vec![along(24.0, 36.5, 1.6), along(-46.0, 34.0, 4.6)];
            for (x, z) in [(1.0, 1.0), (1.0, -1.0), (-1.0, 1.0), (-1.0, -1.0)] {
                all.push(Solid::Capsule {
                    a: Vec3::new(9.5 * x, -22.0, 9.5 * z),
                    b: Vec3::new(9.5 * x, 6.0, 9.5 * z),
                    radius: 7.2,
                });
            }
            for side in [-1.0, 1.0] {
                all.push(Solid::Slab {
                    centre: Vec3::new(side * 34.0, -38.0, 0.0),
                    half: Vec3::new(24.0, 0.3, 6.5),
                });
            }
            all
        }
    }
}

/// Spheres that stand for the ship: position in body axes and radius.
const HULL: [(Vec3, f64); 9] = [
    (Vec3::new(26.95, 0.0, 0.0), 1.2),
    (Vec3::new(22.6, 0.0, 0.0), 3.3),
    (Vec3::new(16.8, 0.0, 0.0), 4.3),
    (Vec3::new(6.5, 0.0, 0.0), 7.2),
    (Vec3::new(-5.2, 0.0, 0.0), 7.4),
    (Vec3::new(-24.0, 0.0, 0.0), 5.7),
    (Vec3::new(-31.0, 0.0, 0.0), 3.8),
    // Tips of the radiators, above and below
    (Vec3::new(-16.4, 15.0, 0.0), 4.0),
    (Vec3::new(-16.4, -15.0, 0.0), 4.0),
];

/// Room between the ship and the nearest part of a station: how much, and the direction away
/// from it, length 1. `None` further than [`SENSOR_RANGE`] from both stations.
#[must_use]
pub fn clearance(s: &State) -> Option<(Meters, Vec3)> {
    let mut best: Option<(f64, Vec3)> = None;
    for station in [Station::Hochwacht, Station::Depot] {
        if (s.r - station.centre()).norm() > SENSOR_RANGE.0 {
            continue;
        }
        for solid in solids(station, s.steps) {
            for (at, radius) in HULL {
                let p = station.local(s.r + s.attitude.apply(at));
                let (q, around) = solid.nearest(p);
                let away = p - q;
                let long = away.norm();
                let gap = long - radius - around;
                if best.is_none_or(|(b, _)| gap < b) {
                    let out = if long > 1e-9 {
                        away / long
                    } else {
                        Vec3::new(0.0, 1.0, 0.0)
                    };
                    best = Some((gap, station.global(out)));
                }
            }
        }
    }
    best.map(|(gap, out)| (Meters(gap), out))
}

/// Pushes the ship out of anything it touches; too fast, and it is wrecked.
pub(crate) fn collide(s: &mut State) {
    for station in [Station::Hochwacht, Station::Depot] {
        if (s.r - station.centre()).norm() > 280.0 {
            continue;
        }
        for solid in solids(station, s.steps) {
            for (at, radius) in HULL {
                let p = station.local(s.r + s.attitude.apply(at));
                let (q, around) = solid.nearest(p);
                let away = p - q;
                let gap = away.norm();
                let deep = radius + around - gap;
                if deep <= 0.0 {
                    continue;
                }
                let normal = station.global(if gap > 1e-9 {
                    away / gap
                } else {
                    Vec3::new(0.0, 1.0, 0.0)
                });
                s.r = s.r + normal * deep;
                let hit = -s.v.dot(normal);
                if hit <= 0.0 {
                    continue;
                }
                s.bump = MetersPerSecond(s.bump.0.max(hit));
                if hit > WRECK_SPEED.0 {
                    s.status = Status::Wrecked;
                    s.v = Vec3::ZERO;
                    s.rate = Vec3::ZERO;
                    return;
                }
                // Mostly inelastic: a tenth of the speed comes back.
                s.v = s.v + normal * (1.1 * hit);
            }
        }
    }
}

/// Speed from which crossing by hand is fast enough.
const GOOD_SPEED: f64 = 30.0;
/// Speed at which the autopilot crosses.
const CRUISE: f64 = 60.0;
/// Speed below which the advice no longer asks for the main engine to brake.
const SLOW_ENOUGH: f64 = 9.0;
/// Fastest the autopilot goes on thrusters alone.
const GLIDE: f64 = 30.0;
/// Radius around a station's axis that is clear of ring and radiators with the whole ship.
const CLEAR: f64 = 270.0;
/// The autopilot turns in towards the axis only this far before a port.
const GATE: f64 = 40.0;

/// Speed for a distance to go, so that half the thrusters' power is enough to stop.
fn easy(distance: f64, most: f64) -> f64 {
    (0.08 * distance)
        .min(libm::sqrt(THRUSTER_ACCELERATION.0 * distance.max(0.0)))
        .min(most)
}

/// The way out from beside or behind a station: first away from its axis, then along it until
/// the ship is before the port. Nothing if it is there already.
fn round_the_station(s: &State, station: Station) -> Option<Vec3> {
    let axis = station.axis();
    let behind = s.port() - station.port();
    let before = behind.dot(axis);
    let side = behind - axis * before;
    let off = side.norm();
    // Next to the port itself it is enough to back out a little.
    if before > GATE - 5.0 || (before > -25.0 && off < 60.0) {
        return None;
    }
    let out = if off > 1.0 {
        side / off
    } else {
        Vec3::new(0.0, 0.0, 1.0)
    };
    // Far behind there is time to get clear on the way.
    let far = before < -(CLEAR + 400.0);
    let wall = CLEAR + 30.0;
    let away = out * (easy(wall - off, GLIDE).max(0.0) - easy(off - wall, GLIDE).max(0.0));
    let along = axis * easy(GATE - before, GLIDE).max(1.5);
    Some(if off > CLEAR || far {
        away + along
    } else {
        away
    })
}

/// The autopilot: controls that bring the ship from anywhere around the stations to the
/// target's port and dock it. A pure function of the state, so it can take over at any time.
#[must_use]
pub fn autopilot(s: &State) -> Controls {
    let port = s.target.port();
    let axis = s.target.axis();
    let nose = s.port() - port;
    let ahead = nose.dot(axis);
    let side = nose - axis * ahead;
    let off = side.norm();
    let mut c = Controls::default();

    // First straight back out of the port just left.
    let left = s.target.other();
    let behind = s.port() - left.port();
    let out = behind.dot(left.axis());
    if out < 60.0 && (behind - left.axis() * out).norm() < 60.0 && out > -25.0 {
        steer(&mut c, s, left.axis() * (0.6 + 0.1 * out.max(0.0)).min(6.0));
        return c;
    }

    let speed = -s.v.dot(axis);
    let round = round_the_station(s, s.target).or_else(|| round_the_station(s, left));
    // Room for turning round and braking from cruise, before the engine lock.
    let zone = ENGINE_LOCK.0 + CRUISE * TURN_ROUND + CRUISE * CRUISE / (2.0 * MAIN_ACCELERATION.0);
    if round.is_none() && ahead > zone + 200.0 && speed < CRUISE {
        c.pointing = Pointing::Target;
        let to = port - s.r;
        c.main = s.attitude.nose().dot(to / to.norm()) > 0.999;
        if !s.engine_free() || !c.main {
            steer(&mut c, s, -axis * 8.0 - side * 0.02);
        }
        return c;
    }

    // Final approach along the axis: first get in line, then close in, slower and slower.
    let wanted = round.unwrap_or_else(|| {
        let gate = if off > 1.0 + 0.05 * ahead { GATE } else { 0.0 };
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
        aside - axis * along
    });
    // Much too fast: the main engine brakes, but only where its exhaust hurts nobody.
    let wrong_way = s.v.dot(wanted) < 0.0 && s.v.norm() > 15.0;
    let much = wrong_way || s.v.norm() > wanted.norm() + 6.0;
    if much && ahead > ENGINE_LOCK.0 && s.engine_free() {
        let on_the_way = speed > 0.9 * s.v.norm() && ahead > zone;
        c.pointing = Pointing::Brake;
        c.main = !on_the_way && s.attitude.nose().dot(s.v / s.v.norm()) < -0.999;
        return c;
    }
    c.pointing = Pointing::Dock;
    steer(&mut c, s, wanted);
    c
}

/// Sets the thrusters so that the velocity becomes `wanted`.
fn steer(c: &mut Controls, s: &State, wanted: Vec3) {
    let missing = (wanted - s.v) * 1.5 - tide(s.r, s.v, mean_motion());
    let body = s.attitude.inverse().apply(missing) / THRUSTER_ACCELERATION.0;
    c.push = map2(body, Vec3::ZERO, |p, _| p.clamp(-1.0, 1.0));
}
