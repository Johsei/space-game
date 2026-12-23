//! Bindings of the trial fight (AP-15). Translation only. A [`Combat`] never changes; advancing
//! it gives a new one.

use std::sync::Arc;

use sim::combat::{self as core, Controls, Happening, Lock, Outcome, State};
use sim::helm::{self, Jets, Rules, Steering};

use crate::pilot::{Quaternion, Vector};

/// Input, sticks from -1 to 1.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct CombatControls {
    /// Turn the nose to the right.
    pub yaw: f64,
    /// Turn the nose up.
    pub pitch: f64,
    /// Roll to the right.
    pub roll: f64,
    /// Side engines to the right.
    pub right: f64,
    /// Side engines up.
    pub up: f64,
    /// Small thrusters ahead.
    pub forward: f64,
    /// Lever of the main engine, 0 to 1.
    pub throttle: f64,
    /// Stop turning and moving.
    pub halt: bool,
    /// Full thrust.
    pub boost: bool,
    /// Slow down.
    pub brake: bool,
    /// Keep the course while the nose turns.
    pub drift: bool,
    /// Drop a decoy; counts when pressed anew.
    pub decoy: bool,
    /// Fire even without a target.
    pub fire: bool,
    /// Let the core's pilot fly instead.
    pub autopilot: bool,
}

impl From<CombatControls> for Controls {
    fn from(c: CombatControls) -> Self {
        Self {
            yaw: c.yaw,
            pitch: c.pitch,
            roll: c.roll,
            forward: c.forward,
            throttle: c.throttle,
            halt: c.halt,
            right: c.right,
            up: c.up,
            boost: c.boost,
            brake: c.brake,
            drift: c.drift,
            decoy: c.decoy,
            fire: c.fire,
        }
    }
}

/// Who turns the sticks into thrust.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum HelmMode {
    /// The ship follows its nose, without a lever.
    Assist,
    /// The lever sets the engine, the ship keeps whatever speed it has.
    Direct,
    /// The lever sets the engine, thrusters brake every speed across the nose.
    Follow,
    /// The lever sets the speed along the nose.
    Cruise,
}

/// Speed the lever asks for with [`HelmMode::Cruise`], m/s.
#[uniffi::export]
#[must_use]
pub fn cruise_speed(throttle: f64) -> f64 {
    sim::helm::cruise_speed(throttle).0
}

/// How the ship is flown.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct HelmRules {
    /// Who turns the sticks into thrust.
    pub mode: HelmMode,
    /// Thrusters as strong as a ship of this size could have.
    pub realistic_jets: bool,
    /// Turning ends when the stick is let go.
    pub stop_turning: bool,
    /// The player rolls; otherwise the horizon stays level.
    pub manual_roll: bool,
    /// Close to a station the sticks ask for speeds.
    pub fine: bool,
    /// Consumption of the main engine, 1 is real.
    pub engine_burn: f64,
    /// Consumption of the thrusters, 1 is real.
    pub jet_burn: f64,
}

impl From<HelmRules> for Rules {
    fn from(r: HelmRules) -> Self {
        Self {
            steering: match r.mode {
                HelmMode::Assist => Steering::Assist,
                HelmMode::Direct => Steering::Direct,
                HelmMode::Follow => Steering::Follow,
                HelmMode::Cruise => Steering::Cruise,
            },
            jets: if r.realistic_jets {
                Jets::Realistic
            } else {
                Jets::Agile
            },
            stop_turning: r.stop_turning,
            manual_roll: r.manual_roll,
            fine: r.fine,
            engine_burn: r.engine_burn.max(0.0),
            jet_burn: r.jet_burn.max(0.0),
        }
    }
}

/// How it stands.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum CombatOutcome {
    /// Still going on.
    Fighting,
    /// Held out.
    Survived,
    /// The ship is lost.
    Lost,
}

/// Something worth showing.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum CombatHappening {
    /// A wave of missiles is on its way.
    MissilesLaunched,
    /// Drones are coming.
    DronesComing,
    /// A missile hit the ship.
    MissileHit,
    /// A round hit the ship.
    RoundHit,
    /// A missile was shot down.
    MissileDown,
    /// A drone was destroyed.
    DroneDown,
    /// A missile followed a decoy.
    Decoyed,
    /// A missile flew past.
    Dodged,
    /// A round struck a drone.
    Struck,
}

/// A happening and its place.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct CombatEvent {
    /// What.
    pub what: CombatHappening,
    /// Where.
    pub at: Vector,
}

/// Something that flies.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct CombatBody {
    /// Number, unique in the fight; 0 for rounds.
    pub id: u32,
    /// Position, m.
    pub position: Vector,
    /// Velocity, m/s.
    pub velocity: Vector,
    /// Where it points.
    pub nose: Vector,
    /// Missile: still follows the ship. Round: the player's own.
    pub flag: bool,
    /// Missile: its engine burns.
    pub burning: bool,
    /// Armour left, 1 to 0.
    pub armour: f64,
    /// Missiles that come closer: seconds until they are here.
    pub time_to_go_s: Option<f64>,
}

/// The fight at one moment.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct CombatView {
    /// Seconds since the start.
    pub time_s: f64,
    /// How long to hold out, s.
    pub duration_s: f64,
    /// How it stands.
    pub outcome: CombatOutcome,
    /// Position of the ship, m; y points away from the Earth.
    pub position: Vector,
    /// Velocity, m/s.
    pub velocity: Vector,
    /// Attitude (body x nose, y up, z right).
    pub attitude: Quaternion,
    /// Up as the player sees it: what the sticks refer to.
    pub up: Vector,
    /// Turning rate about the body axes, rad/s.
    pub rate: Vector,
    /// Thrust in body axes, m/s².
    pub thrust: Vector,
    /// Share of the main engine in it, m/s².
    pub engine_m_per_s2: f64,
    /// Hull left, 1 to 0.
    pub hull: f64,
    /// Heat of the point defence, 0 to 1.
    pub heat: f64,
    /// It is cooling down.
    pub overheated: bool,
    /// What the crew has had to bear, 0 to 1.
    pub strain: f64,
    /// No full thrust until the crew has recovered.
    pub exhausted: bool,
    /// Decoys left.
    pub decoys_left: u32,
    /// Velocity change spent, m/s.
    pub spent_m_per_s: f64,
    /// Fuel left, kg.
    pub fuel_kg: f64,
    /// Fuel left, share of a full tank.
    pub fuel: f64,
    /// Velocity that counts as standing still, m/s.
    pub reference: Vector,
    /// Speed against it, m/s.
    pub speed_m_per_s: f64,
    /// Way from the plane of the ecliptic to its north, in the frame of the fight.
    pub ecliptic_north: Vector,
    /// Missiles.
    pub missiles: Vec<CombatBody>,
    /// Drones.
    pub drones: Vec<CombatBody>,
    /// Rounds.
    pub rounds: Vec<CombatBody>,
    /// Burning decoys.
    pub decoys: Vec<CombatBody>,
    /// The ship's own guided missiles.
    pub own: Vec<CombatBody>,
    /// Guided missiles left.
    pub tubes_left: u32,
    /// What the point defence fires at.
    pub defending: Option<Vector>,
    /// Direction the bow gun needs for its best target.
    pub aim: Option<Vector>,
    /// The gun can swing there and fires.
    pub aim_ready: bool,
    /// What happened since the previous state.
    pub events: Vec<CombatEvent>,
    /// Missiles shot down.
    pub missiles_down: u32,
    /// Missiles flown past or led astray.
    pub missiles_dodged: u32,
    /// Missiles that hit.
    pub missiles_hit: u32,
    /// Drones destroyed.
    pub drones_down: u32,
}

/// Fixed numbers of the fight.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct CombatScene {
    /// Length of a step, s.
    pub step_s: f64,
    /// How long to hold out, s.
    pub duration_s: f64,
    /// Decoys at the start.
    pub decoys: u32,
    /// Reach of the point defence, m.
    pub defence_range_m: f64,
    /// Behind the ship the point defence is blind: half the angle of that cone, rad.
    pub blind_angle_rad: f64,
}

/// Fixed numbers of the fight.
#[uniffi::export]
#[must_use]
pub fn combat_scene() -> CombatScene {
    CombatScene {
        step_s: sim::pilot::STEP.0,
        duration_s: core::DURATION.0,
        decoys: core::DECOYS,
        defence_range_m: core::DEFENCE_RANGE,
        blind_angle_rad: core::BLIND_ANGLE,
    }
}

/// A fight at one moment.
#[derive(uniffi::Object)]
pub struct Combat {
    state: State,
    events: Vec<CombatEvent>,
}

impl Combat {
    pub(crate) fn of(state: State) -> Arc<Self> {
        Arc::new(Self {
            state,
            events: Vec::new(),
        })
    }
}

#[uniffi::export]
impl Combat {
    /// A new fight; the seed decides from where the attacks come. Under way, or standing
    /// still against the orbit.
    #[uniffi::constructor]
    #[must_use]
    pub fn start(seed: u32, moving: bool) -> Arc<Self> {
        Self::of(if moving {
            State::new(seed)
        } else {
            State::at_rest(seed)
        })
    }

    /// The fight `steps` steps later, with the same input all the while.
    #[must_use]
    pub fn advance(&self, controls: CombatControls, rules: HelmRules, steps: u32) -> Arc<Self> {
        let mut state = self.state.clone();
        let rules = Rules::from(rules);
        state.rules = if controls.autopilot {
            rules.for_autopilot()
        } else {
            rules
        };
        let mut events = Vec::new();
        for _ in 0..steps {
            let c = if controls.autopilot {
                core::instinct(&state)
            } else {
                controls.into()
            };
            state.step(&c);
            events.extend(events_of(&state));
        }
        Arc::new(Self { state, events })
    }

    /// Everything there is to show.
    #[must_use]
    pub fn view(&self) -> CombatView {
        view(&self.state, self.events.clone())
    }
}

/// Everything there is to show of a fight.
pub(crate) fn view(s: &State, events: Vec<CombatEvent>) -> CombatView {
    let ship = &s.ship;
    let aim = s.aim().filter(|_| s.bow_gun);
    let plain = |id, r: sim::Vec3, v: sim::Vec3| CombatBody {
        id,
        position: r.into(),
        velocity: v.into(),
        nose: v.into(),
        flag: false,
        burning: false,
        armour: 1.0,
        time_to_go_s: None,
    };
    CombatView {
        time_s: s.time().0,
        duration_s: s.duration.0,
        outcome: match s.outcome {
            Outcome::Fighting => CombatOutcome::Fighting,
            Outcome::Survived => CombatOutcome::Survived,
            Outcome::Lost => CombatOutcome::Lost,
        },
        position: ship.r.into(),
        velocity: ship.v.into(),
        attitude: Quaternion {
            x: ship.attitude.v.x,
            y: ship.attitude.v.y,
            z: ship.attitude.v.z,
            w: ship.attitude.w,
        },
        up: if s.rules.manual_roll {
            ship.attitude.apply(sim::Vec3::new(0.0, 1.0, 0.0)).into()
        } else {
            core::level(ship.attitude, s.around.up).0.into()
        },
        rate: ship.rate.into(),
        thrust: ship.thrust.into(),
        engine_m_per_s2: ship.engine,
        hull: ship.hull,
        heat: ship.heat,
        overheated: ship.overheated,
        strain: ship.strain,
        exhausted: ship.exhausted,
        decoys_left: ship.decoys,
        spent_m_per_s: ship.spent.0,
        fuel_kg: ship.fuel.0,
        fuel: ship.fuel.0 / helm::TANK.0,
        speed_m_per_s: (ship.v - s.around.reference).norm(),
        reference: s.around.reference.into(),
        ecliptic_north: core::ecliptic_north().into(),
        missiles: s
            .missiles
            .iter()
            .map(|m| CombatBody {
                flag: m.lock == Lock::Ship,
                burning: m.burning(),
                armour: m.armour,
                time_to_go_s: core::time_to_go(m.r - ship.r, m.v - ship.v),
                ..plain(m.id, m.r, m.v)
            })
            .collect(),
        drones: s
            .drones
            .iter()
            .map(|d| CombatBody {
                nose: d.nose.into(),
                armour: d.armour,
                ..plain(d.id, d.r, d.v)
            })
            .collect(),
        rounds: s
            .rounds
            .iter()
            .map(|r| CombatBody {
                flag: r.own,
                ..plain(0, r.r, r.v)
            })
            .collect(),
        decoys: s.decoys.iter().map(|d| plain(d.id, d.r, d.v)).collect(),
        own: s
            .own
            .iter()
            .map(|m| CombatBody {
                burning: m.burning(),
                ..plain(m.id, m.r, m.v)
            })
            .collect(),
        tubes_left: s.tubes,
        defending: s.defending.map(Into::into),
        aim: aim.map(|a| a.0.into()),
        aim_ready: aim.is_some_and(|a| a.1),
        events,
        missiles_down: s.tally.missiles_down,
        missiles_dodged: s.tally.missiles_dodged,
        missiles_hit: s.tally.missiles_hit,
        drones_down: s.tally.drones_down,
    }
}

/// What happened in the last step.
pub(crate) fn events_of(s: &State) -> impl Iterator<Item = CombatEvent> + '_ {
    s.happenings.iter().map(|&(h, at)| CombatEvent {
        what: happening(h),
        at: at.into(),
    })
}

fn happening(h: Happening) -> CombatHappening {
    match h {
        Happening::MissilesLaunched => CombatHappening::MissilesLaunched,
        Happening::DronesComing => CombatHappening::DronesComing,
        Happening::MissileHit => CombatHappening::MissileHit,
        Happening::RoundHit => CombatHappening::RoundHit,
        Happening::MissileDown => CombatHappening::MissileDown,
        Happening::DroneDown => CombatHappening::DroneDown,
        Happening::Decoyed => CombatHappening::Decoyed,
        Happening::Dodged => CombatHappening::Dodged,
        Happening::Struck => CombatHappening::Struck,
    }
}
