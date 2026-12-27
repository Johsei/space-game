//! The helm: turns sticks, thrust lever and rules into turning, thrust and fuel burnt.
//!
//! **Two ways to steer** (E-035). *Assist*: the flight assist keeps burning until the ship moves
//! where the nose points, which feels like an aircraft. *Direct*: the lever sets the main
//! engine, small thrusters push along each axis, and nothing else happens. Both obey Newton: no
//! drag, no top speed.
//!
//! Between the two lie two half-automatic ways, both with the lever (E-038): with *Follow* it
//! sets the engine and the thrusters take away sideways speed, so the course turns after the
//! nose; with *Cruise* it sets the speed itself.
//!
//! Close to a station (E-039) speed is limited by the room ahead wherever the computer sets it,
//! see [`approach_speed`]. Slow and without the main engine the sticks then ask for a speed
//! instead of a push, whatever the steering: let go, and the ship stands still.
//!
//! **What is real.** Mass falls with the fuel, thrust stays, so a light ship accelerates
//! better. Bigger classes ([`crate::class`]) have weaker engines for their mass. Fuel follows the rocket equation for two engines: the fusion drive with an exhaust
//! speed of 2,000 km/s and thrusters that blow out heated water with 4.4 km/s. Both take from
//! the same tank. The factors in [`Rules`] multiply consumption; 1 is real.
//!
//! **What is not.** [`Jets::Agile`] turns the ship ten times as hard as crew and structure
//! would bear (over 10 g in the bow); [`Jets::Realistic`] is what a ship 66 m long could do.
//! Equal moments of inertia about all axes, no gyroscopic coupling, the plume leaves exactly
//! along the axis.

use crate::arsenal;
use crate::class::Class;
use crate::combat::{BOOST, CREEP, CRUISE, LEVEL_ENDS, MAIN, SPRINT};
use crate::combat::{Controls, SIDE, SIDE_WEAK, Ship, TURN_ACCELERATION, TURN_RATE, level};
use crate::constants::G0;
use crate::game::crew;
use crate::pilot::{Attitude, STEP};
use crate::units::{Kilograms, Meters, MetersPerSecond};
use crate::vec3::Vec3;

/// Exhaust speed of the small thrusters: water heated by the reactor.
pub const THRUSTER_EXHAUST: MetersPerSecond = MetersPerSecond(4_400.0);
/// Turning acceleration with [`Jets::Realistic`], rad/s²: about 1 g in the bow.
pub const REAL_TURN_ACCELERATION: f64 = 0.32;
/// Turning rate asked for at full stick with [`Jets::Realistic`], rad/s.
pub const REAL_TURN_RATE: f64 = 0.5;
/// Thrusters along each axis with [`Jets::Realistic`], m/s².
pub const REAL_SIDE: f64 = 2.5;
/// Without help from the computer the thrusters stop pushing at this rate, rad/s.
pub const MOST_RATE: f64 = 1.6;
/// Speed [`Steering::Cruise`] flies with the lever at full, m/s.
pub const CRUISE_MOST: MetersPerSecond = MetersPerSecond(400.0);
/// Closer to a station than this the sticks ask for speeds, see [`fine`] …
pub const FINE_ROOM: Meters = Meters(400.0);
/// … as long as the ship is slower than this.
pub const FINE_LIMIT: MetersPerSecond = MetersPerSecond(20.0);
/// Speed at full stick there, m/s.
pub const FINE_SPEED: MetersPerSecond = MetersPerSecond(12.0);
/// Share of the turning rate that is left there.
const FINE_TURN: f64 = 0.5;
/// What the crew bears for good, m/s²; the computer never asks for more on its own.
const BEARABLE: f64 = 3.6 * G0;
/// Below this speed [`stop`] leaves the rest to the thrusters, m/s: turning round would take
/// longer than they do.
pub const STOP_THRUSTERS: MetersPerSecond = MetersPerSecond(10.0);
/// Closer to a station than this [`stop`] keeps the exhaust of the main engine away from it, as
/// long as the thrusters can do it alone.
pub const STOP_ROOM: Meters = Meters(200.0);
/// Distance between the thruster blocks at bow and stern, as a share of the ship's length.
pub const JET_ARM: f64 = 60.0 / 66.0;

/// Who turns the sticks into thrust.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Steering {
    /// The ship follows its nose.
    Assist,
    /// The lever sets the engine and the ship keeps whatever speed it has.
    Direct,
    /// Like [`Steering::Direct`], but thrusters brake every speed across the nose. Speed along it
    /// stays.
    Follow,
    /// The lever sets a speed along the nose, see [`cruise_speed`]; the ship holds it.
    Cruise,
}

/// How strong the small thrusters are.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Jets {
    /// For the feel.
    Agile,
    /// What a ship of this size could do.
    Realistic,
}

/// With [`Rules::gentle`]: most the thrusters push, m/s², and most a turn pulls at the port, m/s².
pub const GENTLE: (f64, f64) = (0.2 * G0, 0.25 * G0);

/// Up to here somebody can get up from their seat and walk about, m/s²: more than that nobody carries
/// up and down ladders for long.
pub const WALKING: f64 = 1.5 * G0;

/// How the ship is flown; the player may change it at any time.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Rules {
    /// Who turns the sticks into thrust.
    pub steering: Steering,
    /// Strength of the thrusters.
    pub jets: Jets,
    /// Turning ends when the stick is let go. Otherwise the ship turns on until it is stopped.
    pub stop_turning: bool,
    /// The player rolls the ship. Otherwise the horizon stays level.
    pub manual_roll: bool,
    /// Close to a station the sticks ask for speeds, see [`fine`].
    pub fine: bool,
    /// Consumption of the main engine; 1 is real, 0 none.
    pub engine_burn: f64,
    /// Consumption of the thrusters; 1 is real, 0 none.
    pub jet_burn: f64,
    /// Somebody of the crew is on their feet: the ship's computer keeps the main engine to one g, or to
    /// [`WALKING`] where a hand has left the lever, so that the floors are floors, and thrusters and turns to what boots bear, see [`GENTLE`].
    pub gentle: bool,
}

impl Default for Rules {
    /// As in the first trial fight: assist, agile, no fuel burnt.
    fn default() -> Self {
        Self {
            steering: Steering::Assist,
            jets: Jets::Agile,
            stop_turning: true,
            manual_roll: false,
            fine: true,
            engine_burn: 0.0,
            jet_burn: 0.0,
            gentle: false,
        }
    }
}

impl Rules {
    /// What the ship's own pilot needs: it only knows the assist. Consumption stays.
    #[must_use]
    pub fn for_autopilot(self) -> Self {
        Self {
            engine_burn: self.engine_burn,
            jet_burn: self.jet_burn,
            ..Self::default()
        }
    }
}

/// Speed asked for by the lever with [`Steering::Cruise`]. Square, so that there is room for slow
/// flight near a station: a tenth of the way is 4 m/s.
#[must_use]
pub fn cruise_speed(throttle: f64) -> MetersPerSecond {
    let x = throttle.clamp(0.0, 1.0);
    MetersPerSecond(CRUISE_MOST.0 * x * x)
}

/// Fuel in a full tank.
pub const TANK: Kilograms = crew::REACTION_MASS_CAPACITY;

/// Mass of the ship with `fuel` on board.
#[must_use]
pub fn mass(fuel: Kilograms) -> Kilograms {
    Kilograms(crew::DRY_MASS.0 + fuel.0)
}

/// Change of velocity that `fuel` is good for in the main engine (rocket equation).
#[must_use]
pub fn reserve(fuel: Kilograms) -> MetersPerSecond {
    let empty = mass(Kilograms(0.0)).0;
    MetersPerSecond(crew::EXHAUST_VELOCITY.0 * libm::log(mass(fuel).0 / empty))
}

fn stick(x: f64) -> f64 {
    x.clamp(-1.0, 1.0)
}

/// What the ship flies through and is measured against.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Around {
    /// Acceleration by gravity and air, m/s²; the crew does not feel it.
    pub pull: Vec3,
    /// Velocity that counts as standing still, m/s.
    pub reference: Vec3,
    /// Away from the ground, length 1: where a level horizon has its top.
    pub up: Vec3,
    /// Collision avoidance: the way out, length 1, and how hard to push there, m/s². Thrust
    /// against it is cut.
    pub guard: Option<(Vec3, f64)>,
    /// The next station, if it matters: nobody has time for it under fire.
    pub near: Option<Near>,
    /// The port that expects the ship, once it is in its guide beam.
    pub beam: Option<Beam>,
}

impl Default for Around {
    /// A frame that falls with the ship, y away from the Earth.
    fn default() -> Self {
        Self {
            pull: Vec3::ZERO,
            reference: Vec3::ZERO,
            up: Vec3::new(0.0, 1.0, 0.0),
            guard: None,
            near: None,
            beam: None,
        }
    }
}

/// The guide beam of a port that expects the ship.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Beam {
    /// The way in, length 1.
    pub way: Vec3,
    /// From the ship's port to the axis of the station's, m.
    pub aside: Vec3,
    /// Way to go along the axis.
    pub ahead: Meters,
}

/// Farther off the axis than this the ship waits before the port, m …
const BEAM_WIDTH: f64 = 0.9;
/// … at this distance, m.
const BEAM_WAIT: f64 = 3.5;

/// The station next to the ship.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Near {
    /// Room between hull and station.
    pub gap: Meters,
    /// Direction away from it, length 1.
    pub out: Vec3,
}

/// How fast the ship may come closer with `gap` to go: a tenth of the way per second, and never
/// more than sixty percent of the thrusters can stop.
#[must_use]
pub fn approach_speed(gap: Meters, class: Class, rules: &Rules) -> MetersPerSecond {
    let gap = gap.0.max(0.0);
    MetersPerSecond((gap / 10.0).min((1.2 * side_most(class, rules) * gap).sqrt()) + 0.5)
}

/// Whether the sticks ask for speeds now: slow, close to a station, main engine off.
#[must_use]
pub fn fine(s: &Ship, c: &Controls, rules: &Rules, around: &Around) -> bool {
    let engine = rules.steering != Steering::Assist && (c.boost || c.throttle > 0.02);
    rules.fine
        && !engine
        && !c.stop
        && around.near.is_some_and(|n| n.gap.0 < FINE_ROOM.0)
        && (s.v - around.reference).norm() < FINE_LIMIT.0
}

/// Most speed along `way` (length 1) that still leaves room to stop before the station.
fn allowed(way: Vec3, class: Class, rules: &Rules, around: &Around) -> f64 {
    match around.near {
        Some(n) if rules.fine && -way.dot(n.out) > 0.05 => {
            approach_speed(n.gap, class, rules).0 / -way.dot(n.out)
        }
        _ => f64::INFINITY,
    }
}

/// How far yaw and pitch have to be pushed so that the nose goes to `way` (length 1) and stays
/// there, with [`Rules::stop_turning`]. As fast as the thrusters can still stop in time.
#[must_use]
pub fn aim(s: &Ship, rules: &Rules, sky: Vec3, way: Vec3) -> (f64, f64) {
    let (most, pace) = turning_now(s, rules);
    let nose = s.attitude.nose();
    let axis = nose.cross(way);
    let angle = libm::atan2(axis.norm(), nose.dot(way));
    if angle < 1e-6 {
        return (0.0, 0.0);
    }
    let (up, right) = if rules.manual_roll {
        (
            s.attitude.apply(Vec3::new(0.0, 1.0, 0.0)),
            s.attitude.apply(Vec3::new(0.0, 0.0, 1.0)),
        )
    } else {
        level(s.attitude, sky)
    };
    let rate = (most * angle).sqrt().min(pace).min(2.0 * angle);
    let n = axis.norm();
    // Exactly the wrong way round every way is as good.
    let turn = if n > 1e-9 { axis / n } else { up } * (rate / pace);
    (-turn.dot(up), turn.dot(right))
}

/// Whether a hand is on sticks or lever.
#[must_use]
pub fn steered(c: &Controls) -> bool {
    c.boost
        || [c.yaw, c.pitch, c.roll, c.right, c.up, c.forward, c.throttle]
            .iter()
            .any(|x| x.abs() > 0.05)
}

/// Coming to rest by itself ([`Controls::stop`]): the ship turns its nose against its motion,
/// burns the main engine as hard as the crew can bear, and leaves the last metres per second to
/// the thrusters. Close to a station the thrusters do it alone if they can, because the exhaust
/// would hit it. While the ship turns, nothing pushes. Answers what a pilot would do now, with
/// the rules that needs.
#[must_use]
pub fn stop(s: &Ship, rules: &Rules, around: &Around) -> (Controls, Rules) {
    let rules = Rules {
        steering: Steering::Direct,
        stop_turning: true,
        fine: false,
        ..*rules
    };
    let gone = around.reference - s.v;
    let speed = gone.norm();
    let room = around.near.is_some_and(|n| {
        let closing = gone.dot(n.out).max(0.0);
        n.gap.0 < STOP_ROOM.0 && closing * closing < 1.5 * side_power(s, &rules) * n.gap.0
    });
    // Without a main engine it takes long, but it works.
    let engineless = s.damage.engine(s.class) <= 0.0;
    if room || engineless || speed <= STOP_THRUSTERS.0 {
        let c = Controls {
            halt: true,
            ..Controls::default()
        };
        return (c, rules);
    }
    let way = gone / speed;
    let (yaw, pitch) = aim(s, &rules, around.up, way);
    // Three degrees off cost a thousandth of the thrust; the direction is corrected on the way.
    let throttle = if s.attitude.nose().dot(way) > 0.9986 {
        own_push(s, &rules) / full(s).max(1e-3) * mass(s.fuel).0 / mass(TANK).0
    } else {
        0.0
    };
    let c = Controls {
        yaw,
        pitch,
        throttle,
        ..Controls::default()
    };
    (c, rules)
}

/// The way the ship needs to lose `speed` with three quarters of its thrusters, and three metres
/// to spare.
#[must_use]
pub fn holding(class: Class, rules: &Rules, speed: MetersPerSecond) -> Meters {
    let u = speed.0.max(0.0);
    Meters(u * u / (1.5 * side_least(class, rules)) + 0.3 * u + 3.0)
}

/// The way [`stop`] needs for a ship that moves with `v`: turning its nose against that, main
/// engine, thrusters. Not counted is what the turning rate it has already helps or hinders.
#[must_use]
pub fn braking(s: &Ship, rules: &Rules, v: Vec3) -> Meters {
    let u = v.norm();
    if u <= STOP_THRUSTERS.0 {
        return holding(s.class, rules, MetersPerSecond(u));
    }
    let off = libm::acos((-s.attitude.nose().dot(v) / u).clamp(-1.0, 1.0));
    let (most, pace) = turning_now(s, rules);
    // Speeding up, turning on, slowing down at half the thrusters' power, then until it is still.
    let turn = if off > 0.05 {
        off / pace + 1.5 * pace / most + 1.0
    } else {
        0.0
    };
    // The largest ship cannot do as much as its crew would bear.
    let engine = own_push(s, rules).min(full(s).max(1.0) * mass(TANK).0 / mass(s.fuel).0);
    let last = holding(s.class, rules, STOP_THRUSTERS).0;
    Meters(u * turn + u * u / (2.0 * engine) + last)
}

/// Where the lever would stand if a hand made the main engine push as it does now, 0 to 1: so it
/// can move along while the ship brakes or docks by itself, and a hand takes over what it finds.
#[must_use]
pub fn lever(s: &Ship) -> f64 {
    let most = full(s).max(1e-3) * mass(TANK).0 / mass(s.fuel).0;
    (s.engine / most).clamp(0.0, 1.0)
}

/// Turns, pushes and moves the ship for one step of [`STEP`].
pub fn fly(s: &mut Ship, c: &Controls, rules: &Rules, around: &Around) {
    if c.stop && !steered(c) {
        let (c, rules) = stop(s, rules, around);
        return fly(s, &c, &rules, around);
    }
    let dt = STEP.0;
    let full = mass(TANK).0;
    let light = full / mass(s.fuel).0;
    let dry = s.fuel.0 <= 0.0;
    let fine = fine(s, c, rules, around);
    let turning = turn(s, c, rules, around.up, if dry { 0.0 } else { light }, fine);

    let (engine, jets) = match rules.steering {
        _ if fine => (Vec3::ZERO, manoeuvre(s, c, rules, around)),
        Steering::Assist => assist(s, c, rules, around),
        Steering::Direct | Steering::Follow | Steering::Cruise => direct(s, c, rules, around),
    };
    let (engine, jets) = match around.guard {
        Some((out, push)) => (
            // Past the wall is not good enough: something else may stand there.
            if engine.dot(out) < 0.3 * engine.norm() {
                Vec3::ZERO
            } else {
                engine
            },
            jets - out * jets.dot(out).min(0.0) + out * push.min(side_full(s, rules)),
        ),
        None => (engine, jets),
    };
    let (engine, jets) = if dry {
        (Vec3::ZERO, Vec3::ZERO)
    } else {
        (engine * light, jets * light)
    };
    // Only a hand on stick or lever may ask more of the crew than it can bear.
    let hand = c.boost || stick(c.up) != 0.0 || stick(c.right) != 0.0;
    let own = matches!(rules.steering, Steering::Assist | Steering::Cruise) && !hand;
    let much = (engine + jets).norm() / bearable(s);
    let engine = if rules.gentle && engine.norm() > WALKING {
        engine * (WALKING / engine.norm())
    } else {
        engine
    };
    let (engine, jets) = if own && much > 1.0 {
        (engine / much, jets / much)
    } else {
        (engine, jets)
    };
    let thrust = engine + jets;
    // Constant acceleration during the step: exact for the thrust, second order for gravity.
    let before = s.v;
    s.v = s.v + (thrust + around.pull) * dt;
    s.r = s.r + (before + s.v) * (dt / 2.0);
    s.spent = MetersPerSecond(s.spent.0 + thrust.norm() * dt);
    s.thrust = s.attitude.inverse().apply(thrust);
    s.engine = engine.norm();

    // Force over exhaust speed is mass per second.
    let m = mass(s.fuel).0;
    let couple = m * s.class.length() / 12.0 * turning / JET_ARM * 2.0;
    let burnt = rules.engine_burn * m * engine.norm() / crew::EXHAUST_VELOCITY.0
        + rules.jet_burn * (m * jets.norm() + couple) / THRUSTER_EXHAUST.0;
    s.fuel = Kilograms((s.fuel.0 - burnt * dt).max(0.0));

    // The crew bears three g for as long as a fight lasts; what is above adds up.
    let g = thrust.norm() / G0;
    let more = bears(s);
    s.strain = if g > 3.7 + more {
        s.strain + (g - (3.0 + more)) * 0.055 * dt
    } else {
        s.strain - 0.09 * dt
    }
    .clamp(0.0, 1.0);
    if s.strain >= 1.0 {
        s.exhausted = true;
    } else if s.strain < 0.5 {
        s.exhausted = false;
    }
}

/// How much more than usual the crew bears now, g, see [`crate::condition::Crew::bears`].
fn bears(s: &Ship) -> f64 {
    s.crew.bears(arsenal::layout(s.class).crew)
}

/// What the computer asks of the crew on its own, m/s².
#[must_use]
pub fn bearable(s: &Ship) -> f64 {
    BEARABLE + bears(s) * G0
}

/// How hard the computer brakes with the main engine, m/s².
fn own_push(s: &Ship, rules: &Rules) -> f64 {
    if rules.gentle { G0 } else { bearable(s) }
}

/// Full thrust of the main engine now, m/s², for a full tank: what is left of it, and more than
/// usual if the crew has taken something.
#[must_use]
pub fn full(s: &Ship) -> f64 {
    s.class.thrust().0 * BOOST * s.crew.vigour() * s.damage.engine(s.class)
}

/// Turning acceleration, rad/s², and rate, rad/s, that pull at nobody on board harder than
/// [`GENTLE`]. At the port that is most: half of it by speeding up, half by going round.
#[must_use]
pub fn soft_turn(class: Class) -> (f64, f64) {
    let share = GENTLE.1 / 2.0 / class.port();
    (share, share.sqrt())
}

/// [`turning`] of the ship as it is now.
#[must_use]
pub fn turning_now(s: &Ship, rules: &Rules) -> (f64, f64) {
    let (most, pace) = turning(s.class, rules);
    let left = s.damage.jets(s.class).1;
    let (most, pace) = (
        most * s.crew.swing() * left,
        pace * s.crew.swing() * left.sqrt(),
    );
    if rules.gentle {
        let soft = soft_turn(s.class);
        (most.min(soft.0), pace.min(soft.1))
    } else {
        (most, pace)
    }
}

/// Turning acceleration of a full tank, rad/s², and the rate asked for at full stick, rad/s.
#[must_use]
pub fn turning(class: Class, rules: &Rules) -> (f64, f64) {
    let (most, pace) = match rules.jets {
        Jets::Agile => (TURN_ACCELERATION, TURN_RATE),
        Jets::Realistic => (REAL_TURN_ACCELERATION, REAL_TURN_RATE),
    };
    let share = class.turning();
    (most * share.0, pace * share.1)
}

/// Turns the ship; answers the turning acceleration the thrusters gave, rad/s².
fn turn(s: &mut Ship, c: &Controls, rules: &Rules, sky: Vec3, light: f64, fine: bool) -> f64 {
    let dt = STEP.0;
    let (yaw, pitch, roll) = (stick(c.yaw), stick(c.pitch), stick(c.roll));
    let (most, pace) = turning_now(s, rules);
    let most = most * light;
    let pace = if fine { pace * FINE_TURN } else { pace };
    let y_axis = Vec3::new(0.0, 1.0, 0.0);
    // The sticks refer to the ship itself or, with a level horizon, to what the player sees.
    let (up, right) = if rules.manual_roll {
        (
            s.attitude.apply(y_axis),
            s.attitude.apply(Vec3::new(0.0, 0.0, 1.0)),
        )
    } else {
        level(s.attitude, sky)
    };
    let back = s.attitude.inverse();
    let mut wanted = back.apply(up * (-yaw * pace) + right * (pitch * pace));
    let slow = pace / TURN_RATE;
    wanted.x = if rules.manual_roll {
        roll * pace
    } else {
        // Whoever yaws does not want to roll. With the nose above or below the horizon the ship
        // turns about its nose just as much as keeps the horizon level all the while; near the
        // zenith and the nadir, where there is no horizon to speak of, less and less of that.
        let own_up = s.attitude.apply(y_axis);
        let bank = libm::atan2(own_up.dot(right), own_up.dot(up));
        let (height, steep) = (sky.dot(up), sky.dot(s.attitude.nose()));
        let along = if height.abs() < LEVEL_ENDS {
            0.0
        } else {
            s.attitude.apply(s.rate).dot(up) * steep / height
        };
        let share = ((height.abs() - LEVEL_ENDS) / LEVEL_ENDS).clamp(0.0, 1.0);
        ((along - bank * 3.0 * slow) * share).clamp(-1.6 * slow, 1.6 * slow)
    };
    let step = most * dt;
    let follow = |w: f64, r: f64| r + (w - r).clamp(-step, step);
    let push = |w: f64, r: f64| r + w / pace * step;
    let before = s.rate;
    let stopping = rules.stop_turning || c.halt;
    let pick = |w: f64, r: f64| if stopping { follow(w, r) } else { push(w, r) };
    s.rate = Vec3::new(
        // Without manual roll the ship keeps the horizon level on its own.
        if rules.manual_roll {
            pick(wanted.x, s.rate.x)
        } else {
            follow(wanted.x, s.rate.x)
        },
        pick(wanted.y, s.rate.y),
        pick(wanted.z, s.rate.z),
    );
    if !stopping && s.rate.norm() > MOST_RATE && s.rate.norm() > before.norm() {
        s.rate = before;
    }
    let speed = s.rate.norm();
    if speed > 1e-12 {
        s.attitude = s
            .attitude
            .times(Attitude::about(s.rate / speed, speed * dt));
        let n = (s.attitude.w * s.attitude.w + s.attitude.v.dot(s.attitude.v)).sqrt();
        s.attitude.w /= n;
        s.attitude.v = s.attitude.v / n;
    }
    (s.rate - before).norm() / dt
}

/// Thrust along each axis, m/s².
fn side_most(class: Class, rules: &Rules) -> f64 {
    class.thrust().1
        * match rules.jets {
            Jets::Realistic => REAL_SIDE,
            Jets::Agile => SIDE,
        }
}

/// What is left of it when the crew is worn out, m/s².
#[must_use]
pub fn side_least(class: Class, rules: &Rules) -> f64 {
    class.thrust().1
        * match rules.jets {
            Jets::Agile => SIDE_WEAK,
            Jets::Realistic => REAL_SIDE,
        }
}

/// Thrust along each axis with what is left of the thrusters, m/s².
fn side_full(s: &Ship, rules: &Rules) -> f64 {
    let full = side_most(s.class, rules) * s.crew.vigour() * s.damage.jets(s.class).0;
    if rules.gentle {
        full.min(GENTLE.0)
    } else {
        full
    }
}

fn side_power(s: &Ship, rules: &Rules) -> f64 {
    if s.exhausted && !rules.gentle {
        side_least(s.class, rules) * s.damage.jets(s.class).0
    } else {
        side_full(s, rules)
    }
}

/// Close to a station: each axis has the speed its stick asks for, zero when let go.
fn manoeuvre(s: &Ship, c: &Controls, rules: &Rules, around: &Around) -> Vec3 {
    let side = side_power(s, rules);
    let nose = s.attitude.nose();
    let (up, right) = if rules.manual_roll {
        (
            s.attitude.apply(Vec3::new(0.0, 1.0, 0.0)),
            s.attitude.apply(Vec3::new(0.0, 0.0, 1.0)),
        )
    } else {
        level(s.attitude, around.up)
    };
    // The assist has no lever: its full thrust and brake are ahead and back here. Ahead may get
    // faster, or it would never leave.
    let assist = rules.steering == Steering::Assist;
    let ahead = if assist && c.boost {
        1.0
    } else if assist && c.brake {
        -1.0
    } else {
        stick(c.forward)
    };
    let fast = if assist && ahead > 0.0 {
        CRUISE
    } else {
        FINE_SPEED.0
    };
    let along = around.beam.map_or(nose, |b| b.way);
    let mut speed = ahead * fast.min(allowed(along * ahead.signum(), s.class, rules, around));
    let mut centre = Vec3::ZERO;
    if let Some(b) = around.beam {
        // Hands off the sideways stick, the beam brings the ship to the axis; and nobody gets
        // stuck beside the port.
        let off = b.aside.norm();
        if stick(c.up) == 0.0 && stick(c.right) == 0.0 {
            centre = b.aside * (0.5 / off.max(1.0));
        }
        if off > BEAM_WIDTH {
            speed = speed.min((b.ahead.0 - BEAM_WAIT) * 0.5);
        }
    }
    let mut goal = along * speed + centre;
    if c.halt {
        goal = Vec3::ZERO;
    } else {
        for (axis, x) in [(up, stick(c.up)), (right, stick(c.right))] {
            let most = FINE_SPEED
                .0
                .min(allowed(axis * x.signum(), s.class, rules, around));
            goal = goal + axis * (x * most);
        }
    }
    let ask = (goal - (s.v - around.reference)) / 0.4;
    let n = ask.norm();
    if n > side { ask * (side / n) } else { ask }
}

/// The ship follows its nose. Main engine and thrusters, m/s².
fn assist(s: &Ship, c: &Controls, rules: &Rules, around: &Around) -> (Vec3, Vec3) {
    // The player's up and right count, not the leaning ship's.
    let (up, right) = level(s.attitude, around.up);
    let v = s.v - around.reference;
    let nose = s.attitude.nose();
    let boost = c.boost && !s.exhausted;
    let side = side_power(s, rules);
    let power = s.class.thrust().0 * s.damage.engine(s.class);
    let mut thrust = Vec3::ZERO;
    let mut jets = Vec3::ZERO;
    let along = v.dot(nose);
    if c.drift {
        if boost {
            thrust = nose * (BOOST * power * s.crew.vigour());
        }
    } else {
        let goal = if boost {
            SPRINT
        } else if c.brake {
            CREEP
        } else {
            CRUISE
        }
        .min(allowed(nose, s.class, rules, around));
        let engine = power * if boost { BOOST * s.crew.vigour() } else { MAIN };
        let ask = ((goal - along) / 0.4).clamp(-side_full(s, rules), engine);
        // Only the thrusters can push back.
        if ask > 0.0 {
            thrust = nose * ask;
        } else {
            jets = nose * ask;
        }
    }
    for (axis, x) in [(up, stick(c.up)), (right, stick(c.right))] {
        let a = if x.abs() > 0.05 {
            x * side
        } else if c.drift {
            0.0
        } else {
            (-v.dot(axis) / 0.4).clamp(-side, side)
        };
        jets = jets + axis * a;
    }
    (thrust, jets)
}

/// The lever sets engine or speed, the sticks set the thrusters. Main engine and thrusters, m/s².
fn direct(s: &Ship, c: &Controls, rules: &Rules, around: &Around) -> (Vec3, Vec3) {
    let side = side_power(s, rules);
    let nose = s.attitude.nose();
    let left = s.damage.engine(s.class);
    let power = s.class.thrust().0 * left;
    let vigour = s.crew.vigour();
    let most = power * if s.exhausted { MAIN } else { BOOST * vigour };
    let lever = if c.boost {
        1.0
    } else {
        c.throttle.clamp(0.0, 1.0)
    };
    let mut engine = nose * (lever * power * BOOST * vigour).min(most);
    let ask = if c.halt {
        // Stand still against the local reference.
        let v = (s.v - around.reference) * (-1.0 / 0.4);
        let n = v.norm();
        return (Vec3::ZERO, if n > side { v * (side / n) } else { v });
    } else {
        let (up, right) = if rules.manual_roll {
            (
                s.attitude.apply(Vec3::new(0.0, 1.0, 0.0)),
                s.attitude.apply(Vec3::new(0.0, 0.0, 1.0)),
            )
        } else {
            level(s.attitude, around.up)
        };
        let push = nose * stick(c.forward) + up * stick(c.up) + right * stick(c.right);
        if rules.steering == Steering::Direct {
            push * side
        } else {
            let v = s.v - around.reference;
            let mut jets = nose * (stick(c.forward) * side);
            // An axis nobody pushes along comes to rest.
            for (axis, x) in [(up, stick(c.up)), (right, stick(c.right))] {
                let a = if x.abs() > 0.05 {
                    x * side
                } else {
                    (-v.dot(axis) / 0.4).clamp(-side, side)
                };
                jets = jets + axis * a;
            }
            if rules.steering == Steering::Cruise && !c.boost && c.forward.abs() <= 0.05 {
                let goal = cruise_speed(c.throttle)
                    .0
                    .min(allowed(nose, s.class, rules, around));
                let a = ((goal - v.dot(nose)) / 0.4).clamp(-side, MAIN * power);
                // Fine work is for the thrusters, and only they can push back.
                if a > side.min(3.0) {
                    engine = nose * a;
                } else {
                    engine = Vec3::ZERO;
                    jets = jets + nose * a;
                }
            } else if rules.steering == Steering::Cruise && !c.boost {
                engine = Vec3::ZERO;
            }
            jets
        }
    };
    (engine, ask)
}
