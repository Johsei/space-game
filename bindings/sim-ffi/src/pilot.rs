//! Bindings of flying by hand (AP-11). Translation only. The host keeps the state and passes it
//! back in; the core advances it by whole steps.

use sim::pilot::{self, Attitude, Pointing, State, Station, Status};
use sim::{Meters, MetersPerSecond, Vec3};

/// Plain vector; the unit is given by the field that carries it.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct Vector {
    /// x component.
    pub x: f64,
    /// y component.
    pub y: f64,
    /// z component.
    pub z: f64,
}

impl From<Vec3> for Vector {
    fn from(v: Vec3) -> Self {
        Self {
            x: v.x,
            y: v.y,
            z: v.z,
        }
    }
}

impl From<Vector> for Vec3 {
    fn from(v: Vector) -> Self {
        Self::new(v.x, v.y, v.z)
    }
}

/// Unit quaternion, body to station frame.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct Quaternion {
    /// x component.
    pub x: f64,
    /// y component.
    pub y: f64,
    /// z component.
    pub z: f64,
    /// Scalar part.
    pub w: f64,
}

/// The two stations of the flight.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum FlightStation {
    /// Hochwacht.
    Hochwacht,
    /// The freight depot.
    Depot,
}

impl From<Station> for FlightStation {
    fn from(s: Station) -> Self {
        match s {
            Station::Hochwacht => Self::Hochwacht,
            Station::Depot => Self::Depot,
        }
    }
}

impl From<FlightStation> for Station {
    fn from(s: FlightStation) -> Self {
        match s {
            FlightStation::Hochwacht => Self::Hochwacht,
            FlightStation::Depot => Self::Depot,
        }
    }
}

/// Whether the flight goes on.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum FlightStatus {
    /// Docked at the station that is not the target.
    Docked,
    /// Flying freely.
    Free,
    /// Hit something too fast.
    Wrecked,
}

/// Complete state of a flight, in the station frame (see `sim::pilot`).
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct FlightState {
    /// Steps since the start.
    pub steps: u32,
    /// Docked, free or wrecked.
    pub status: FlightStatus,
    /// Where the flight goes.
    pub target: FlightStation,
    /// Centre of the ship, m.
    pub position: Vector,
    /// Velocity, m/s.
    pub velocity: Vector,
    /// Attitude.
    pub attitude: Quaternion,
    /// Turning rate about the body axes, rad/s.
    pub rate: Vector,
    /// Velocity change spent so far.
    pub spent_m_per_s: f64,
    /// Hardest contact so far.
    pub bump_m_per_s: f64,
    /// The main engine burnt in the last step.
    pub burning: bool,
    /// Thrusters in the last step, -1 to 1: forward, up, right.
    pub push: Vector,
}

impl From<State> for FlightState {
    fn from(s: State) -> Self {
        Self {
            steps: s.steps,
            status: match s.status {
                Status::Docked(_) => FlightStatus::Docked,
                Status::Free => FlightStatus::Free,
                Status::Wrecked => FlightStatus::Wrecked,
            },
            target: s.target.into(),
            position: s.r.into(),
            velocity: s.v.into(),
            attitude: Quaternion {
                x: s.attitude.v.x,
                y: s.attitude.v.y,
                z: s.attitude.v.z,
                w: s.attitude.w,
            },
            rate: s.rate.into(),
            spent_m_per_s: s.spent.0,
            bump_m_per_s: s.bump.0,
            burning: s.burning,
            push: s.push.into(),
        }
    }
}

impl From<FlightState> for State {
    fn from(s: FlightState) -> Self {
        let target = Station::from(s.target);
        Self {
            steps: s.steps,
            status: match s.status {
                FlightStatus::Docked => Status::Docked(target.other()),
                FlightStatus::Free => Status::Free,
                FlightStatus::Wrecked => Status::Wrecked,
            },
            target,
            r: s.position.into(),
            v: s.velocity.into(),
            attitude: Attitude {
                w: s.attitude.w,
                v: Vec3::new(s.attitude.x, s.attitude.y, s.attitude.z),
            },
            rate: s.rate.into(),
            spent: MetersPerSecond(s.spent_m_per_s),
            bump: MetersPerSecond(s.bump_m_per_s),
            burning: s.burning,
            push: s.push.into(),
        }
    }
}

/// What the ship points its nose at.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum FlightPointing {
    /// Follows the stick.
    Free,
    /// The target's port.
    Target,
    /// Against the motion.
    Brake,
    /// Along the axis of the target's port.
    Dock,
}

/// Input, all sticks from -1 to 1.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct FlightControls {
    /// Forward, up, right.
    pub push: Vector,
    /// Roll right, yaw left, pitch up.
    pub turn: Vector,
    /// Main engine.
    pub main: bool,
    /// `push` asks for a velocity instead of a thrust.
    pub assist: bool,
    /// Where to point while `turn` is zero.
    pub pointing: FlightPointing,
    /// The autopilot flies; everything else is ignored.
    pub autopilot: bool,
}

impl From<FlightControls> for pilot::Controls {
    fn from(c: FlightControls) -> Self {
        Self {
            push: c.push.into(),
            turn: c.turn.into(),
            main: c.main,
            assist: c.assist,
            pointing: match c.pointing {
                FlightPointing::Free => Pointing::Free,
                FlightPointing::Target => Pointing::Target,
                FlightPointing::Brake => Pointing::Brake,
                FlightPointing::Dock => Pointing::Dock,
            },
        }
    }
}

/// What a pilot should do next, see `sim::pilot::Advice`.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum FlightAdvice {
    /// Open the latches.
    Undock,
    /// Move away from the station just left.
    BackOut,
    /// Point at the target and use the main engine.
    Burn,
    /// Let it drift.
    Coast,
    /// Turn round and brake.
    Brake,
    /// Too fast near the target.
    SlowDown,
    /// Line up and close in.
    Dock,
}

/// Instruments, relative to the target's docking port.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct FlightInstruments {
    /// Between the two ports.
    pub distance_m: f64,
    /// Along the port's axis; negative behind it.
    pub ahead_m: f64,
    /// The station's port as seen from the ship: to the right of its axis.
    pub right_m: f64,
    /// The same upwards.
    pub up_m: f64,
    /// Speed at which the distance shrinks.
    pub closing_m_per_s: f64,
    /// Speed relative to the stations.
    pub speed_m_per_s: f64,
    /// Angle between nose and port axis.
    pub angle_rad: f64,
    /// The main engine may burn here.
    pub engine_free: bool,
    /// Speed, offset and angle are within the limits for docking.
    pub speed_ok: bool,
    /// See `speed_ok`.
    pub offset_ok: bool,
    /// See `speed_ok`.
    pub angle_ok: bool,
    /// Next thing to do, `None` for a wreck.
    pub advice: Option<FlightAdvice>,
}

/// Numbers that hosts need to draw the scene.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct FlightScene {
    /// Length of a step in seconds.
    pub step_s: f64,
    /// Centre of the depot in the station frame; Hochwacht is at the origin.
    pub depot: Vector,
    /// Distance of the ship's docking port from its centre.
    pub ship_port_m: f64,
    /// Orbital turning rate of the frame, rad/s: ground, Sun and stars turn by it about +z.
    pub orbit_rate: f64,
    /// Turning rate of Hochwacht's ring, rad/s.
    pub ring_rate: f64,
}

/// Fixed numbers of the scene.
#[uniffi::export]
#[must_use]
pub fn flight_scene() -> FlightScene {
    FlightScene {
        step_s: pilot::STEP.0,
        depot: Station::Depot.centre().into(),
        ship_port_m: pilot::SHIP_PORT.0,
        orbit_rate: pilot::mean_motion(),
        ring_rate: pilot::RING_RATE,
    }
}

/// Docked at `station`, ready to leave for the other one.
#[uniffi::export]
#[must_use]
pub fn flight_docked(station: FlightStation) -> FlightState {
    State::docked(station.into()).into()
}

/// Opens the latches.
#[uniffi::export]
#[must_use]
pub fn flight_undock(state: FlightState) -> FlightState {
    State::from(state).undock().into()
}

/// Advances the flight by `steps` with constant input.
#[uniffi::export]
#[must_use]
pub fn flight_advance(state: FlightState, controls: FlightControls, steps: u32) -> FlightState {
    let by_hand = controls.into();
    let mut s = State::from(state);
    for _ in 0..steps {
        let c = if controls.autopilot {
            pilot::autopilot(&s)
        } else {
            by_hand
        };
        s = pilot::step(&s, &c);
    }
    s.into()
}

/// Where the flight goes with all engines off.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct FlightCoast {
    /// Centre of the ship at equal intervals, m, starting now.
    pub path: Vec<Vector>,
    /// The way ends at a station.
    pub ends: bool,
    /// It ends with a knock and not in the latches.
    pub touches: bool,
}

/// Follows the ship for `points` times `every_s` with all engines off.
#[uniffi::export]
#[must_use]
pub fn flight_coast(state: FlightState, every_s: f64, points: u32) -> FlightCoast {
    let c = pilot::coast(&State::from(state), sim::units::Seconds(every_s), points);
    FlightCoast {
        path: c.path.into_iter().map(Into::into).collect(),
        ends: c.touches || c.end != Status::Free,
        touches: c.touches || c.end == Status::Wrecked,
    }
}

/// Reads the instruments.
#[uniffi::export]
#[must_use]
pub fn flight_instruments(state: FlightState) -> FlightInstruments {
    use pilot::Advice;
    let s = State::from(state);
    let a = pilot::approach(&s, s.target);
    let Meters(offset) = a.offset();
    FlightInstruments {
        distance_m: a.distance.0,
        ahead_m: a.ahead.0,
        right_m: a.right.0,
        up_m: a.up.0,
        closing_m_per_s: a.closing.0,
        speed_m_per_s: a.speed.0,
        angle_rad: a.angle.0,
        engine_free: s.engine_free(),
        speed_ok: a.speed <= pilot::limit::SPEED,
        offset_ok: offset <= pilot::limit::OFFSET.0,
        angle_ok: a.angle <= pilot::limit::ANGLE,
        advice: pilot::advice(&s).map(|x| match x {
            Advice::Undock => FlightAdvice::Undock,
            Advice::BackOut => FlightAdvice::BackOut,
            Advice::Burn => FlightAdvice::Burn,
            Advice::Coast => FlightAdvice::Coast,
            Advice::Brake => FlightAdvice::Brake,
            Advice::SlowDown => FlightAdvice::SlowDown,
            Advice::Dock => FlightAdvice::Dock,
        }),
    }
}
