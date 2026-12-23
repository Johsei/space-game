//! One flight for everything near the Earth (E-035): from the station into any orbit, down into
//! the air, back to a port, and into a fight.
//!
//! **Frame.** Origin in the centre of the Earth, axes fixed against the stars. At the start x
//! points along the flight of Hochwacht, y away from the Earth, z = x × y. The station runs on
//! its circle in the plane z = 0; the [`crate::pilot`] station frame turns with it.
//!
//! **What moves the ship.** Gravity of a round Earth, thrust ([`crate::helm`]), air below 200 km.
//! Close to a port the player can hand the thrusters to the docking computer: then the ship is
//! flown by [`crate::pilot`] in the station frame until it is docked or handed back.
//!
//! **Simplifications**, all on purpose: no Moon, no flattening of the Earth, the air does not
//! turn with the ground, drag does not depend on the attitude and the crew does not feel it,
//! turning rates are not converted between the two frames (0.065 degrees per second).

use crate::combat::{self, Controls, Outcome};
use crate::constants::{GM_EARTH, PI, R_EARTH};
use crate::helm::{self, Around, Jets, Near, Rules};
use crate::pilot::{self, Attitude, STEP, Station};
use crate::region::HOCHWACHT_ALTITUDE;
use crate::units::{Kilograms, Meters, MetersPerSecond, Seconds};
use crate::vec3::Vec3;

/// Guided missiles on board after a visit to a station.
pub const TUBES: u32 = 6;
/// Above this there is no air worth calculating.
pub const AIR_TOP: Meters = Meters(200e3);
/// Below this height time runs at its own pace: here the ship starts to heat up.
pub const WARP_FLOOR: Meters = Meters(130e3);
/// An orbit whose lowest point is below this ends in the air: at 100 km the speed of an orbit
/// brings three quarters of the heat the hull bears, three kilometres lower all of it.
pub const BURN_HEIGHT: Meters = Meters(98e3);
/// Closer to a station than this there is no time-lapse.
pub const WARP_ROOM: Meters = Meters(3_000.0);
/// The docking computer takes over within this distance of the port …
pub const BERTH_RANGE: Meters = Meters(1_500.0);
/// … and below this speed.
pub const BERTH_SPEED: MetersPerSecond = MetersPerSecond(40.0);
/// The ship's own pilot finds a port from this far.
pub const AUTODOCK_RANGE: Meters = Meters(8_000.0);
/// Heat flow the hull can shed for as long as it lasts, W/m²: about 1,070 K at the bow
/// (Stefan–Boltzmann with emissivity 0.8).
pub const HEAT_LIMIT: f64 = 60e3;
/// Up to this speed the ship keeps itself from touching a station; above, it only warns.
pub const GUARD_SPEED: MetersPerSecond = MetersPerSecond(30.0);

/// Drag coefficient times cross-section, m².
const DRAG_AREA: f64 = 250.0;
/// Radius of the bluntest part that meets the air first, m.
const NOSE_RADIUS: f64 = 2.0;
/// Sutton–Graves constant for the Earth's air, kg^½/m.
const SUTTON_GRAVES: f64 = 1.7415e-4;
/// Share of the hull lost per second for every [`HEAT_LIMIT`] too much.
const BURN_RATE: f64 = 0.06;
/// Step of the time-lapse.
const COAST_STEP: Seconds = Seconds(1.0);
/// The station counts as reference within this distance.
const STATION_REFERENCE: f64 = 20_000.0;
/// Half the size of a station with a ship before it, m: from afar it is a ball.
const STATION_SIZE: f64 = 250.0;
/// How far the ship backs out after undocking, m.
const BACK_OUT: f64 = 55.0;

/// Air density by height: km, kg/m³ (US Standard Atmosphere 1976). In between, the logarithm
/// runs straight.
const AIR: [(f64, f64); 9] = [
    (0.0, 1.225),
    (20.0, 8.891e-2),
    (40.0, 3.996e-3),
    (60.0, 3.097e-4),
    (80.0, 1.846e-5),
    (100.0, 5.604e-7),
    (120.0, 2.222e-8),
    (150.0, 2.076e-9),
    (200.0, 2.541e-10),
];

/// Where the flight begins.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Start {
    /// Docked at Hochwacht.
    Docked,
    /// In front of Hochwacht's port, standing still.
    Approach,
    /// Fifteen kilometres ahead of the station, with an attack on its way.
    Raid,
}

/// Why the ship was lost.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Cause {
    /// Burnt up in the air.
    BurntUp,
    /// Hit the ground.
    Ground,
    /// Ran into a station.
    Crash,
    /// Shot down.
    Shot,
}

/// Where the ship is in its flight.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Phase {
    /// Fixed to a station.
    Docked(Station),
    /// Under way.
    Free,
    /// Lost.
    Lost(Cause),
}

/// What speed is measured against.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Reference {
    /// The station within 20 km, else the orbit.
    #[default]
    Auto,
    /// A circle at the ship's own height in the plane of the station's orbit.
    Orbit,
    /// The station and everything that turns round the Earth with it like a wheel.
    Station,
}

/// Where the computer holds the nose while the player leaves the stick alone.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Pointing {
    /// Nowhere.
    #[default]
    Free,
    /// Along the orbit: thrust raises the far side.
    Ahead,
    /// Against the orbit: thrust lowers the far side.
    Back,
    /// Away from the Earth.
    Out,
    /// Towards the Earth.
    In,
    /// Against the motion relative to the reference: thrust brakes.
    Against,
    /// At the port to dock at.
    Goal,
}

/// Collision avoidance.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Warning {
    /// Nothing in the way.
    None,
    /// The ship holds itself off a wall.
    Avoiding,
    /// On the way into a station and too fast to be held.
    Collision,
}

/// An attack the player can call.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Attack {
    /// Three missiles.
    Missiles,
    /// Two drones.
    Drones,
    /// Both in several waves.
    Raid,
}

impl Attack {
    fn waves(self) -> &'static [(f64, u32, u32)] {
        match self {
            Self::Missiles => &[(1.0, 3, 0)],
            Self::Drones => &[(1.0, 0, 2)],
            Self::Raid => &[(4.0, 2, 0), (18.0, 0, 2), (42.0, 3, 0), (60.0, 2, 2)],
        }
    }
}

/// What the player has switched on; may change with every step.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Orders {
    /// Hand the thrusters to the docking computer, see [`State::can_berth`].
    pub berth: bool,
    /// The ship's own pilot flies: fights when it must, else docks at the goal.
    pub autopilot: bool,
    /// The point defence may fire.
    pub defence: bool,
    /// What speed is measured against.
    pub reference: Reference,
    /// Where the nose is held.
    pub pointing: Pointing,
}

/// The whole flight at one moment.
#[derive(Clone, Debug, PartialEq)]
pub struct State {
    /// Time since the start; runs faster than the fight's in the time-lapse.
    pub time: Seconds,
    /// Where the ship is in its flight.
    pub phase: Phase,
    /// The port to dock at.
    pub goal: Station,
    /// The ship and everything hostile.
    pub fight: combat::State,
    /// The docking computer has the thrusters.
    pub berthing: bool,
    /// The sticks ask for speeds, see [`helm::fine`].
    pub fine: bool,
    /// Heat flow as a share of [`HEAT_LIMIT`].
    pub heat: f64,
    /// Collision avoidance.
    pub warning: Warning,
    /// Hardest contact with a station.
    pub bump: MetersPerSecond,
    /// A place that moves along with the reference: things that stand still against it stay
    /// where they are as seen from here. For pictures.
    pub origin: Vec3,
    /// Backing out of the port it has just left.
    pub leaving: Option<Station>,
}

/// Radius of the station's orbit.
#[must_use]
pub fn orbit_radius() -> Meters {
    Meters(R_EARTH + HOCHWACHT_ALTITUDE.0)
}

/// Density of the air at a height, kg/m³.
#[must_use]
pub fn air_density(height: Meters) -> f64 {
    let km = height.0.max(0.0) / 1000.0;
    AIR.windows(2).find(|w| km < w[1].0).map_or(0.0, |w| {
        let t = (km - w[0].0) / (w[1].0 - w[0].0);
        w[0].1 * libm::exp(t * libm::log(w[1].1 / w[0].1))
    })
}

fn gravity(r: Vec3) -> Vec3 {
    let d = r.norm();
    r * (-GM_EARTH / (d * d * d))
}

/// Turn from the station frame to the stars after `time`.
fn station_turn(time: Seconds) -> Attitude {
    let n = pilot::mean_motion();
    let turns = n * time.0 / (2.0 * PI);
    Attitude::about(
        Vec3::new(0.0, 0.0, 1.0),
        -(turns - turns.floor()) * 2.0 * PI,
    )
}

/// Turning rate of the station frame.
fn station_rate() -> Vec3 {
    Vec3::new(0.0, 0.0, -pilot::mean_motion())
}

fn unit(v: Vec3, else_: Vec3) -> Vec3 {
    let n = v.norm();
    if n > 1e-9 { v / n } else { else_ }
}

impl State {
    /// A new flight; the seed decides from where attacks come.
    #[must_use]
    pub fn new(seed: u32, start: Start) -> Self {
        let mut fight = combat::State::at_rest(seed);
        fight.duration = Seconds(f64::INFINITY);
        fight.bow_gun = false;
        fight.tubes = TUBES;
        fight.quiet();
        let mut s = Self {
            time: Seconds(0.0),
            phase: Phase::Free,
            goal: Station::Depot,
            fight,
            berthing: false,
            fine: false,
            heat: 0.0,
            warning: Warning::None,
            bump: MetersPerSecond::ZERO,
            origin: Vec3::ZERO,
            leaving: None,
        };
        let mut p = pilot::State::docked(Station::Hochwacht);
        match start {
            Start::Docked => s.phase = Phase::Docked(Station::Hochwacht),
            Start::Approach => {
                let port = Station::Hochwacht;
                p.status = pilot::Status::Free;
                p.r = port.port() + port.axis() * 450.0 + Vec3::new(0.0, 40.0, 25.0);
                s.goal = port;
            }
            Start::Raid => {
                p.status = pilot::Status::Free;
                p.r = Vec3::new(15_000.0, 0.0, 0.0);
                p.attitude = Attitude::facing(Vec3::new(1.0, 0.0, 0.0));
                s.call(Attack::Raid);
            }
        }
        s.take(&p);
        s.fight.around = s.around(Reference::Auto, Vec3::ZERO);
        s.origin = s.fight.ship.r;
        s
    }

    /// Position of a station's centre and its velocity.
    #[must_use]
    pub fn station(&self, station: Station) -> (Vec3, Vec3) {
        let turn = station_turn(self.time);
        let arm = station.centre() + Vec3::new(0.0, orbit_radius().0, 0.0);
        (turn.apply(arm), turn.apply(station_rate().cross(arm)))
    }

    /// Turn from the station frame to this one.
    #[must_use]
    pub fn station_attitude(&self) -> Attitude {
        station_turn(self.time)
    }

    /// Steps the ring has turned for, see [`pilot::ring_angle`].
    #[must_use]
    pub fn ring_steps(&self) -> u32 {
        // At most the whole range; a flight of two years.
        #[allow(clippy::cast_possible_truncation, clippy::cast_sign_loss)]
        let n = (self.time.0 / STEP.0).round().clamp(0.0, 4e9) as u32;
        n
    }

    /// The ship as the station sees it.
    #[must_use]
    pub fn local(&self) -> pilot::State {
        let back = station_turn(self.time).inverse();
        let ship = &self.fight.ship;
        let arm = back.apply(ship.r);
        pilot::State {
            steps: self.ring_steps(),
            status: match self.phase {
                Phase::Docked(at) => pilot::Status::Docked(at),
                Phase::Free => pilot::Status::Free,
                Phase::Lost(_) => pilot::Status::Wrecked,
            },
            target: self.goal,
            r: arm - Vec3::new(0.0, orbit_radius().0, 0.0),
            v: back.apply(ship.v) - station_rate().cross(arm),
            attitude: back.times(ship.attitude),
            rate: ship.rate,
            spent: ship.spent,
            bump: MetersPerSecond::ZERO,
            burning: false,
            push: Vec3::ZERO,
        }
    }

    /// Puts the ship where the station sees it.
    fn take(&mut self, p: &pilot::State) {
        let turn = station_turn(self.time);
        let arm = p.r + Vec3::new(0.0, orbit_radius().0, 0.0);
        let ship = &mut self.fight.ship;
        ship.r = turn.apply(arm);
        ship.v = turn.apply(p.v + station_rate().cross(arm));
        ship.attitude = turn.times(p.attitude);
        ship.rate = p.rate;
    }

    /// Height above the round Earth.
    #[must_use]
    pub fn height(&self) -> Meters {
        Meters(self.fight.ship.r.norm() - R_EARTH)
    }

    /// Distance of the ship from the nearer station.
    #[must_use]
    pub fn station_distance(&self) -> Meters {
        let r = self.fight.ship.r;
        let far = |s| (self.station(s).0 - r).norm();
        Meters(far(Station::Hochwacht).min(far(Station::Depot)))
    }

    /// Velocity that counts as standing still.
    #[must_use]
    pub fn reference(&self, by: Reference) -> Vec3 {
        let r = self.fight.ship.r;
        if self.by_station(by) {
            return station_rate().cross(r);
        }
        // Above the poles of the plane no direction is better than another.
        unit(station_rate().cross(r), Vec3::ZERO) * (GM_EARTH / r.norm()).sqrt()
    }

    /// Whether `by` means the station here and now.
    #[must_use]
    pub fn by_station(&self, by: Reference) -> bool {
        match by {
            Reference::Auto => self.station_distance().0 < STATION_REFERENCE,
            Reference::Orbit => false,
            Reference::Station => true,
        }
    }

    fn around(&self, by: Reference, drag: Vec3) -> Around {
        let ship = &self.fight.ship;
        // Gravity in the middle of the step's way.
        let r = ship.r + ship.v * (STEP.0 / 2.0);
        Around {
            pull: gravity(r) + drag,
            reference: self.reference(by),
            up: unit(ship.r, Vec3::new(0.0, 1.0, 0.0)),
            guard: None,
            near: None,
        }
    }

    /// Drag and heat; both are nothing above [`AIR_TOP`].
    fn air(&mut self) -> Vec3 {
        let rho = air_density(self.height());
        let ship = &mut self.fight.ship;
        let v = ship.v.norm();
        self.heat = SUTTON_GRAVES * (rho / NOSE_RADIUS).sqrt() * v * v * v / HEAT_LIMIT;
        if self.heat > 1.0 {
            ship.hull -= (self.heat - 1.0) * BURN_RATE * STEP.0;
        }
        ship.v * (-0.5 * rho * v * DRAG_AREA / helm::mass(ship.fuel).0)
    }

    /// Whether the docking computer can take over: near the port, slow, nobody attacks.
    #[must_use]
    pub fn can_berth(&self) -> bool {
        let p = self.local();
        self.phase == Phase::Free
            && !self.fight.threatened()
            && (p.port() - self.goal.port()).norm() < BERTH_RANGE.0
            && p.v.norm() < BERTH_SPEED.0
    }

    /// Whether the ship's own pilot has something to do: a fight or a port in reach.
    #[must_use]
    pub fn can_autopilot(&self) -> bool {
        let p = self.local();
        self.phase == Phase::Free
            && (self.fight.threatened()
                || ((p.port() - self.goal.port()).norm() < AUTODOCK_RANGE.0 && p.v.norm() < 80.0))
    }

    /// Whether time may run faster: nothing near, nobody attacks, no air.
    #[must_use]
    pub fn can_warp(&self) -> bool {
        self.phase == Phase::Free
            && !self.fight.threatened()
            && self.height().0 > WARP_FLOOR.0
            && self.station_distance().0 > WARP_ROOM.0
    }

    /// Opens the latches; the ship backs out by itself until the player takes over.
    pub fn undock(&mut self) {
        let Phase::Docked(at) = self.phase else {
            return;
        };
        let p = self.local().undock();
        self.phase = Phase::Free;
        self.goal = at.other();
        self.leaving = Some(at);
        self.take(&p);
    }

    /// Calls attackers, unless the ship is docked or lost.
    pub fn call(&mut self, attack: Attack) {
        if self.phase == Phase::Free {
            self.fight.attack(attack.waves());
        }
    }

    /// Sends a guided missile after a drone, see [`combat::State::can_launch`].
    pub fn launch(&mut self, target: u32) {
        if self.phase == Phase::Free {
            self.fight.launch(target);
        }
    }

    /// Whether the player has a hand on anything that moves or turns the ship.
    fn touched(c: &Controls) -> bool {
        c.halt
            || c.boost
            || [c.yaw, c.pitch, c.roll, c.right, c.up, c.forward, c.throttle]
                .iter()
                .any(|x| x.abs() > 0.05)
    }

    /// One step of [`STEP`].
    pub fn step(&mut self, c: &Controls, rules: &Rules, orders: &Orders) {
        self.fight.happenings.clear();
        self.warning = Warning::None;
        self.berthing = false;
        self.fine = false;
        if !matches!(self.phase, Phase::Lost(_)) {
            self.origin = self.origin + self.fight.around.reference * STEP.0;
        }
        match self.phase {
            Phase::Lost(_) => return,
            Phase::Docked(at) => {
                self.time.0 += STEP.0;
                let mut p = pilot::State::docked(at);
                p.steps = self.ring_steps();
                self.take(&p);
                self.fight.around = self.around(orders.reference, Vec3::ZERO);
                self.heat = 0.0;
                self.fight.ship.thrust = Vec3::ZERO;
                self.fight.ship.engine = 0.0;
                return;
            }
            Phase::Free => {}
        }
        self.fight.defence = orders.defence;
        self.fight.rules = *rules;
        // Turning alone does not stop the ship from backing out, and has to wait until its bow is
        // through the door.
        let push = Controls {
            yaw: 0.0,
            pitch: 0.0,
            roll: 0.0,
            ..*c
        };
        if Self::touched(&push) {
            self.leaving = None;
        }
        let threatened = self.fight.threatened();
        if self.leaving.is_some() && !threatened {
            let p = self.local();
            let out = (p.port() - self.goal.other().port()).norm() > BACK_OUT;
            // The fine control backs the ship out quickly and holds it there.
            self.fight.rules.steering = helm::Steering::Direct;
            self.fight.rules.fine = true;
            let back = Controls {
                forward: if out { 0.0 } else { -1.0 },
                ..Controls::default()
            };
            self.free_step(&back, orders);
            if out && p.v.norm() < 0.05 {
                self.leaving = None;
            }
        } else if orders.berth && self.can_berth() {
            self.dock_step(c, orders.autopilot, rules);
        } else if orders.autopilot && !threatened && self.can_autopilot() {
            self.dock_step(c, true, rules);
        } else if orders.autopilot && threatened {
            self.fight.rules = rules.for_autopilot();
            let c = combat::instinct(&self.fight);
            // One guided missile for every drone.
            let next = self.fight.drones.iter().map(|d| d.id).find(|&id| {
                self.fight.own.iter().all(|m| m.target != id) && self.fight.can_launch(id)
            });
            if let Some(id) = next {
                self.fight.launch(id);
            }
            self.free_step(&c, orders);
        } else {
            self.free_step(c, orders);
        }
        self.finish();
    }

    /// The docking computer has the thrusters: the stick asks for a speed, the nose lines up.
    fn dock_step(&mut self, c: &Controls, alone: bool, rules: &Rules) {
        self.berthing = true;
        let mut p = self.local();
        let was = p.spent;
        let docking = if alone {
            pilot::autopilot(&p)
        } else {
            pilot::Controls {
                push: Vec3::new(c.forward, c.up, c.right),
                turn: Vec3::new(c.roll, -c.yaw, c.pitch),
                main: false,
                assist: true,
                pointing: pilot::Pointing::Dock,
            }
        };
        p = pilot::step(&p, &docking);
        self.time.0 += STEP.0;
        // Things in flight go on their way; what the ship does comes from the station frame.
        let (r, v) = (self.fight.ship.r, self.fight.ship.v);
        self.fight.shift(-r, -v);
        self.fight.others(&Controls {
            decoy: c.decoy,
            ..Controls::default()
        });
        self.fight.shift(r + v * STEP.0, v);
        self.take(&p);
        let ship = &mut self.fight.ship;
        let engine = if p.burning {
            pilot::MAIN_ACCELERATION.0
        } else {
            0.0
        };
        ship.engine = engine;
        ship.thrust = p.push * pilot::THRUSTER_ACCELERATION.0 + Vec3::new(engine, 0.0, 0.0);
        let m = helm::mass(ship.fuel).0;
        let jets = (p.spent.0 - was.0 - engine * STEP.0).max(0.0);
        let burnt = rules.jet_burn * m * jets / helm::THRUSTER_EXHAUST.0
            + rules.engine_burn * m * engine * STEP.0 / crate::game::crew::EXHAUST_VELOCITY.0;
        ship.fuel = Kilograms((ship.fuel.0 - burnt).max(0.0));
        ship.spent = p.spent;
        ship.strain = (ship.strain - 0.09 * STEP.0).max(0.0);
        self.fight.around = self.around(Reference::Station, Vec3::ZERO);
        self.heat = 0.0;
        self.settle(&p);
    }

    /// Lever and thrusters under gravity.
    fn free_step(&mut self, c: &Controls, orders: &Orders) {
        let drag = self.air();
        let c = &self.hold(c, orders);
        let mut around = self.around(orders.reference, drag);
        let near = self.station_distance().0 < pilot::SENSOR_RANGE.0;
        let room = if near {
            pilot::clearance(&self.local())
        } else {
            None
        };
        if let Some((gap, out)) = room {
            around.guard = self.watch(c, gap, out);
        }
        if !self.fight.threatened() && self.by_station(orders.reference) {
            around.near = Some(self.next_to(room));
        }
        self.fine = helm::fine(&self.fight.ship, c, &self.fight.rules, &around);
        self.fight.around = around;
        let (r, v) = (self.fight.ship.r, self.fight.ship.v);
        self.fight.shift(-r, -v);
        let (rules, around) = (self.fight.rules, self.fight.around);
        helm::fly(&mut self.fight.ship, c, &rules, &around);
        self.fight.others(c);
        self.fight.shift(r + v * STEP.0, v);
        self.time.0 += STEP.0;
        // Speed and what it is measured against belong to the same moment.
        self.fight.around.reference = self.reference(orders.reference);
        if near {
            let mut p = self.local();
            if !pilot::latch(&mut p) {
                pilot::collide(&mut p);
            }
            if p.status != pilot::Status::Free || p.bump.0 > 0.0 {
                self.take(&p);
                self.settle(&p);
            }
        }
    }

    /// Direction of a [`Pointing`], if it has one now.
    fn direction(&self, orders: &Orders) -> Option<Vec3> {
        let ship = &self.fight.ship;
        let way = match orders.pointing {
            Pointing::Free => return None,
            Pointing::Ahead => ship.v,
            Pointing::Back => -ship.v,
            Pointing::Out => ship.r,
            Pointing::In => -ship.r,
            Pointing::Against => self.reference(orders.reference) - ship.v,
            Pointing::Goal => {
                let port = self.goal.port() + Vec3::new(0.0, orbit_radius().0, 0.0);
                station_turn(self.time).apply(port) - ship.r
            }
        };
        // Below walking pace the direction of motion means nothing.
        let n = way.norm();
        (n > 0.5).then(|| way / n)
    }

    /// Adds what the sticks need to do so that the nose goes where `orders` wants it.
    fn hold(&mut self, c: &Controls, orders: &Orders) -> Controls {
        let mut out = *c;
        if c.yaw.abs() > 0.02 || c.pitch.abs() > 0.02 || c.halt {
            return out;
        }
        let Some(way) = self.direction(orders) else {
            return out;
        };
        let rules = &mut self.fight.rules;
        rules.stop_turning = true;
        let (most, pace) = helm::turning(rules);
        let ship = &self.fight.ship;
        let nose = ship.attitude.nose();
        let axis = nose.cross(way);
        let angle = libm::atan2(axis.norm(), nose.dot(way));
        if angle < 1e-6 {
            return out;
        }
        let (up, right) = if rules.manual_roll {
            (
                ship.attitude.apply(Vec3::new(0.0, 1.0, 0.0)),
                ship.attitude.apply(Vec3::new(0.0, 0.0, 1.0)),
            )
        } else {
            combat::level(ship.attitude, self.fight.around.up)
        };
        // As fast as the thrusters can still stop in time, with a margin.
        let rate = (2.0 * 0.5 * most * angle).sqrt().min(pace).min(2.0 * angle);
        let turn = unit(axis, up) * (rate / pace);
        out.yaw = -turn.dot(up);
        out.pitch = turn.dot(right);
        out
    }

    /// The nearer station for the helm: its walls if the sensors see them, else its middle.
    fn next_to(&self, room: Option<(Meters, Vec3)>) -> Near {
        if let Some((gap, out)) = room {
            return Near {
                gap,
                out: station_turn(self.time).apply(out),
            };
        }
        let r = self.fight.ship.r;
        let [a, b] = [Station::Hochwacht, Station::Depot].map(|s| r - self.station(s).0);
        let way = if a.norm() < b.norm() { a } else { b };
        Near {
            gap: Meters((way.norm() - STATION_SIZE).max(0.0)),
            out: unit(way, Vec3::new(0.0, 1.0, 0.0)),
        }
    }

    /// Looks for walls in the way. Slow, the thrusters hold the ship off; fast, only a warning
    /// is left. The last metres to a port are free.
    fn watch(&mut self, c: &Controls, Meters(gap): Meters, out: Vec3) -> Option<(Vec3, f64)> {
        let p = self.local();
        let u = -p.v.dot(out);
        let strong = match self.fight.rules.jets {
            Jets::Agile => combat::SIDE_WEAK,
            Jets::Realistic => helm::REAL_SIDE,
        };
        if u > GUARD_SPEED.0 {
            if gap / u < 12.0 {
                self.warning = Warning::Collision;
            }
            return None;
        }
        let docking = [Station::Hochwacht, Station::Depot].iter().any(|&s| {
            let a = pilot::approach(&p, s);
            a.ahead.0 < 40.0 && a.offset().0 < 3.0 && a.angle.0 < 0.3
        });
        if docking && u < 1.5 {
            return None;
        }
        // Room to stop with three quarters of the thrusters, and three metres to spare.
        let room = u.max(0.0) * u.max(0.0) / (1.5 * strong) + 0.3 * u.max(0.0) + 3.0;
        if gap > room {
            return None;
        }
        // A ship at rest in the shadow of a wall is not worth a warning unless it is pushed there.
        if u > 0.1 || Self::touched(c) {
            self.warning = Warning::Avoiding;
        }
        let push = (u.max(0.0) / 0.3 + (3.0 - gap).clamp(0.0, 1.0) * 0.5).min(strong);
        let turn = station_turn(self.time);
        Some((turn.apply(out), push))
    }

    /// Takes over what the station frame says about contact and latches.
    fn settle(&mut self, p: &pilot::State) {
        self.bump = MetersPerSecond(self.bump.0.max(p.bump.0));
        match p.status {
            pilot::Status::Free => {}
            pilot::Status::Docked(at) => {
                self.phase = Phase::Docked(at);
                self.goal = at.other();
                self.leaving = None;
                self.supply();
            }
            pilot::Status::Wrecked => self.lose(Cause::Crash),
        }
    }

    /// The station fills up everything and mends the hull.
    fn supply(&mut self) {
        let ship = &mut self.fight.ship;
        ship.fuel = helm::TANK;
        ship.hull = 1.0;
        ship.heat = 0.0;
        ship.overheated = false;
        ship.strain = 0.0;
        ship.exhausted = false;
        ship.decoys = combat::DECOYS;
        self.fight.tubes = TUBES;
    }

    fn lose(&mut self, cause: Cause) {
        self.fight.ship.hull = 0.0;
        self.fight.outcome = Outcome::Lost;
        self.phase = Phase::Lost(cause);
    }

    fn finish(&mut self) {
        if let Phase::Lost(_) = self.phase {
            return;
        }
        if self.height().0 <= 0.0 {
            self.lose(Cause::Ground);
        } else if self.fight.ship.hull <= 0.0 {
            self.lose(if self.heat > 1.0 {
                Cause::BurntUp
            } else {
                Cause::Shot
            });
        }
    }

    /// Lets `time` pass with all engines off. Stops early where time-lapse is not allowed;
    /// answers how much has passed.
    pub fn coast(&mut self, time: Seconds) -> Seconds {
        let mut done = 0.0;
        let off = self.fight.ship.r - self.origin;
        self.fight.happenings.clear();
        while done < time.0 && self.can_warp() {
            let dt = COAST_STEP.0.min(time.0 - done);
            let ship = &mut self.fight.ship;
            (ship.r, ship.v) = kepler_step(ship.r, ship.v, dt);
            ship.rate = Vec3::ZERO;
            ship.thrust = Vec3::ZERO;
            ship.engine = 0.0;
            ship.strain = (ship.strain - 0.09 * dt).max(0.0);
            self.time.0 += dt;
            done += dt;
        }
        self.origin = self.fight.ship.r - off;
        self.heat = 0.0;
        self.warning = Warning::None;
        self.fight.around = self.around(Reference::Auto, Vec3::ZERO);
        Seconds(done)
    }

    /// The fight as seen from [`State::origin`]: speeds are those against the reference.
    #[must_use]
    pub fn seen(&self) -> combat::State {
        let mut f = self.fight.clone();
        f.shift(-self.origin, -f.around.reference);
        f
    }

    /// The orbit the ship is on, engines off and without air.
    #[must_use]
    pub fn orbit(&self, points: u32) -> Orbit {
        Orbit::of(self.fight.ship.r, self.fight.ship.v, points)
    }
}

/// Runge–Kutta of fourth order under gravity alone.
fn kepler_step(r: Vec3, v: Vec3, dt: f64) -> (Vec3, Vec3) {
    let (r1, v1) = (v, gravity(r));
    let (r2, v2) = (v + v1 * (dt / 2.0), gravity(r + r1 * (dt / 2.0)));
    let (r3, v3) = (v + v2 * (dt / 2.0), gravity(r + r2 * (dt / 2.0)));
    let (r4, v4) = (v + v3 * dt, gravity(r + r3 * dt));
    (
        r + (r1 + 2.0 * r2 + 2.0 * r3 + r4) * (dt / 6.0),
        v + (v1 + 2.0 * v2 + 2.0 * v3 + v4) * (dt / 6.0),
    )
}

/// A path round the Earth.
#[derive(Clone, Debug, PartialEq)]
pub struct Orbit {
    /// Height of the lowest point; negative when the path ends on the ground.
    pub low: Meters,
    /// Height of the highest point, `None` when the ship leaves the Earth.
    pub high: Option<Meters>,
    /// Time once round.
    pub period: Option<Seconds>,
    /// Time to the lowest point; negative when an escaping ship is past it.
    pub to_low: Seconds,
    /// Time to the highest point.
    pub to_high: Option<Seconds>,
    /// 0 for a circle, from 1 on the ship escapes.
    pub eccentricity: f64,
    /// Lowest point.
    pub low_at: Vec3,
    /// Highest point.
    pub high_at: Option<Vec3>,
    /// The path, from the ship once round, or far out.
    pub points: Vec<Vec3>,
}

impl Orbit {
    /// The path through a place with a velocity, as `points` + 1 places.
    #[must_use]
    pub fn of(r: Vec3, v: Vec3, points: u32) -> Self {
        let mu = GM_EARTH;
        let d = r.norm();
        let h = r.cross(v);
        let e_vec = v.cross(h) / mu - r / d;
        // By energy, so that a fall straight down does not count as an escape.
        let shape = 2.0 / d - v.dot(v) / mu;
        let bound = shape > 0.0;
        let e = if bound {
            e_vec.norm().min(1.0 - 1e-9)
        } else {
            e_vec.norm().max(1.0)
        };
        // Semi-latus rectum; straight up or down it is nothing, a metre keeps the formulas going.
        let p = (h.dot(h) / mu).max(1.0);
        // On a circle the ship itself counts as the lowest point.
        let ahead = if e > 1e-9 { e_vec / e } else { r / d };
        let normal = unit(h, Vec3::new(0.0, 0.0, -1.0));
        let side = normal.cross(ahead);
        let at = |nu: f64| {
            let (s, c) = (libm::sin(nu), libm::cos(nu));
            (ahead * c + side * s) * (p / (1.0 + e * c))
        };
        let nu = libm::atan2(r.dot(side), r.dot(ahead));
        let low = p / (1.0 + e);
        let n = points.max(1);
        if bound {
            let a = 1.0 / shape;
            let mean = (mu / (a * a * a)).sqrt();
            let period = 2.0 * PI / mean;
            // Mean anomaly of the ship
            let ecc = 2.0
                * libm::atan2(
                    (1.0 - e).sqrt() * libm::sin(nu / 2.0),
                    (1.0 + e).sqrt() * libm::cos(nu / 2.0),
                );
            let now = ecc - e * libm::sin(ecc);
            let to_low = if now > 0.0 { 2.0 * PI - now } else { -now } / mean;
            let to_high = (PI - now) / mean;
            // Even steps of the eccentric anomaly keep the far end smooth.
            let b = a * (1.0 - e * e).sqrt();
            let path = (0..=n)
                .map(|i| {
                    let x = ecc + 2.0 * PI * f64::from(i) / f64::from(n);
                    ahead * (a * (libm::cos(x) - e)) + side * (b * libm::sin(x))
                })
                .collect();
            return Self {
                low: Meters(low - R_EARTH),
                high: Some(Meters(a * (1.0 + e) - R_EARTH)),
                period: Some(Seconds(period)),
                to_low: Seconds(to_low),
                to_high: Some(Seconds(to_high)),
                eccentricity: e,
                low_at: ahead * low,
                high_at: Some(ahead * (-a * (1.0 + e))),
                points: path,
            };
        }
        // Escape: time from the lowest point by Barker's (e = 1) or Kepler's hyperbolic equation.
        let half = libm::tan(nu / 2.0);
        let since = if e - 1.0 < 1e-6 {
            0.5 * (p * p * p / mu).sqrt() * (half + half * half * half / 3.0)
        } else {
            let a = p / (e * e - 1.0);
            let x = 2.0
                * libm::atanh((((e - 1.0) / (e + 1.0)).sqrt() * half).clamp(-0.999_999, 0.999_999));
            (e * libm::sinh(x) - x) / (mu / (a * a * a)).sqrt()
        };
        // Out to 60 Earth radii, about as far as the Moon.
        let far = 60.0 * R_EARTH;
        let end = libm::acos(((p / far - 1.0) / e).clamp(-1.0, 1.0)).max(nu);
        Self {
            low: Meters(low - R_EARTH),
            high: None,
            period: None,
            to_low: Seconds(-since),
            to_high: None,
            eccentricity: e,
            low_at: ahead * low,
            high_at: None,
            points: (0..=n)
                .map(|i| at(nu + (end - nu) * f64::from(i) / f64::from(n)))
                .collect(),
        }
    }
}
