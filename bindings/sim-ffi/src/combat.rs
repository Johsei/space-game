//! Bindings of the trial fight (AP-15). Translation only. A [`Combat`] never changes; advancing
//! it gives a new one.

use sim::arsenal::{Shot, layout};
use sim::combat::{self as core, Controls, Happening, Lock, Outcome, State};
use sim::condition::Gear;
use sim::helm::{self, Jets, Rules, Steering};
use sim::inside;
use sim::scenery::Thing;
use sim::wear::{self, Mark};

use crate::pilot::{Quaternion, Vector};
use crate::sortie::SortieStation;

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
    /// Come to rest with the main engine; sticks and lever win over it.
    pub stop: bool,
    /// Full thrust.
    pub boost: bool,
    /// Slow down.
    pub brake: bool,
    /// Keep the course while the nose turns.
    pub drift: bool,
    /// Drop a decoy; counts when pressed anew.
    pub decoy: bool,
    /// The point defence fires at `target`, else at what is nearest to the nose.
    pub fire: bool,
    /// The drone or ship chosen for that, 0 for none.
    pub target: u32,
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
            stop: c.stop,
            right: c.right,
            up: c.up,
            boost: c.boost,
            brake: c.brake,
            drift: c.drift,
            decoy: c.decoy,
            fire: c.fire,
            target: c.target,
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
            // Only the ship's computer flies like that.
            gentle: false,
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
    /// A ship was lost.
    ShipDown,
    /// Two ships ran into each other.
    Rammed,
    /// A missile has changed over to a decoy.
    Fooled,
    /// It has found the ship again.
    Found,
    /// A block of thrusters is out.
    JetOut,
    /// A main engine is out.
    EngineOut,
    /// A turret of the point defence is out.
    GunOut,
    /// A missile tube is out.
    TubeOut,
    /// A tank leaks.
    TankHit,
    /// Air escapes from the cabin.
    Breach,
    /// Somebody of the crew is hit.
    CrewHit,
    /// The core of the reactor was hit.
    ReactorHit,
    /// Nobody of the crew can act any more.
    CrewOut,
    /// A pod or suit is on its way to `to`.
    Boarding,
    /// It has taken hold of its hull.
    Latched,
    /// It is through.
    BrokenIn,
    /// Whoever was on the way to another ship or on board of it is back.
    TurnedBack,
    /// The ship `to` belongs to those who came with `by` now.
    Taken,
}

/// What the crew wears.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum CrewGear {
    /// Overalls.
    Plain,
    /// Pressure suit, helmet off.
    Suit,
    /// Suit and helmet, closed.
    Sealed,
}

impl From<CrewGear> for Gear {
    fn from(g: CrewGear) -> Self {
        match g {
            CrewGear::Plain => Self::Plain,
            CrewGear::Suit => Self::Suit,
            CrewGear::Sealed => Self::Sealed,
        }
    }
}

impl From<Gear> for CrewGear {
    fn from(g: Gear) -> Self {
        match g {
            Gear::Plain => Self::Plain,
            Gear::Suit => Self::Suit,
            Gear::Sealed => Self::Sealed,
        }
    }
}

/// How the crew is.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct CrewState {
    /// What they were told to wear.
    pub told: CrewGear,
    /// What they wear.
    pub gear: CrewGear,
    /// How far they are: 0 overalls, 1 suit on, 2 helmet closed.
    pub dressed: f64,
    /// Seconds the last dose still works; below zero: of its after-effects left.
    pub stim_s: f64,
    /// Doses left.
    pub doses: u32,
    /// A dose may be given now.
    pub can_dose: bool,
    /// Fainting for want of air, 0 to 1.
    pub faint: f64,
    /// How many are on duty, hurt, and out.
    pub seats: u32,
    /// Hurt, but still at work.
    pub hurt: u32,
    /// Out.
    pub out: u32,
    /// What they bear for as long as they like, g.
    pub bears_g: f64,
}

/// What is broken. Every bit that is set is a part that is out.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct DamageView {
    /// Blocks of thrusters, in the order of [`crate::sortie::ShipFacts::jets`].
    pub jets: u32,
    /// Main engines.
    pub engines: u32,
    /// Turrets.
    pub guns: u32,
    /// Missile tubes.
    pub tubes: u32,
    /// What the main engines still give, 0 to 1.
    pub engine: f64,
    /// What the thrusters still give for turning, 0 to 1.
    pub turning: f64,
    /// The cabin has holes.
    pub breached: bool,
    /// Air in the cabin, share of the usual pressure.
    pub air: f64,
    /// A tank loses fuel.
    pub leaking: bool,
    /// Share of the thrust that the frames still bear.
    pub frames: f64,
}

/// What kind of scar a hit has left, see [`sim::wear::Mark`].
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum ScarMark {
    /// A round was stopped by the plate.
    Pock,
    /// Something went through.
    Hole,
    /// A warhead has torn the hull open.
    Crater,
    /// The hull has run into something.
    Dent,
    /// Hot gas has eaten at it.
    Burn,
}

/// A scar on a hull.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct ScarView {
    /// What kind.
    pub mark: ScarMark,
    /// Where, in body axes, m.
    pub at: Vector,
    /// Which way went what made it, length 1.
    pub way: Vector,
    /// Radius, m.
    pub size: f64,
    /// Since the last hit, s.
    pub age_s: f64,
    /// Where it opens into a room, if it does.
    pub inside: Option<GashView>,
}

/// Where a shot came into a room, in the axes of the ship's plan.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct GashView {
    /// On the wall, the floor or the ceiling.
    pub at: Vector,
    /// Square to it, out of the room, length 1.
    pub out: Vector,
    /// From there to the outside of the hull, m.
    pub deep: f64,
}

/// A ship, a part of a station or a civil vessel with scars.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Record)]
pub struct WearView {
    /// Its number.
    pub id: u32,
    /// The station it is a part of …
    pub station: Option<SortieStation>,
    /// … and which one that turns as a whole: 0 stands still, then from top to bottom.
    pub part: u32,
    /// The number of the civil vessel, [`crate::sortie::SortieVessel::number`].
    pub vessel: Option<u32>,
    /// Another one whenever the scars have changed.
    pub version: u32,
}

pub(crate) fn scars(s: &State, id: u32) -> Vec<ScarView> {
    let now = s.time().0;
    let class = s.index(id).map(|i| s.crafts[i].ship.class);
    let all = s.wear.of(id).iter();
    all.map(|x| ScarView {
        inside: class
            .and_then(|c| x.gash(inside::ship(c)))
            .map(|g| GashView {
                at: g.at.into(),
                out: g.out.into(),
                deep: g.deep,
            }),
        mark: match x.mark {
            Mark::Pock => ScarMark::Pock,
            Mark::Hole => ScarMark::Hole,
            Mark::Crater => ScarMark::Crater,
            Mark::Dent => ScarMark::Dent,
            Mark::Burn => ScarMark::Burn,
        },
        at: x.at.into(),
        way: x.way.into(),
        size: x.size,
        age_s: (now - x.since).max(0.0),
    })
    .collect()
}

/// A turret of the point defence.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct GunView {
    /// Where it points, in body axes.
    pub way: Vector,
    /// It fires.
    pub firing: bool,
}

/// What the point defence would fire at by hand.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct AimView {
    /// Number of the target.
    pub id: u32,
    /// Where to shoot, so that rounds and target meet.
    pub way: Vector,
    /// Near enough to the nose: the guns would fire at it.
    pub ready: bool,
    /// Share of the rounds that would hit.
    pub chance: f64,
    /// How far away it is, m.
    pub distance_m: f64,
}

pub(crate) fn damage(ship: &core::Ship) -> DamageView {
    let d = &ship.damage;
    DamageView {
        jets: d.jets.into(),
        engines: d.engines.into(),
        guns: d.mounts.into(),
        tubes: d.launchers.into(),
        engine: d.engine(ship.class),
        turning: d.jets(ship.class).1,
        breached: d.holes > 0.0,
        air: d.air,
        leaking: d.leak > 0.0,
        frames: wear::frames(ship.hull),
    }
}

pub(crate) fn guns(s: &State, i: usize) -> Vec<GunView> {
    s.turrets(i)
        .map(|(way, firing)| GunView {
            way: way.into(),
            firing,
        })
        .collect()
}

fn crew(ship: &core::Ship) -> CrewState {
    let c = &ship.crew;
    CrewState {
        told: c.told.into(),
        gear: c.gear().into(),
        dressed: c.dressed,
        stim_s: c.stim,
        doses: c.doses,
        can_dose: c.can_dose(),
        faint: c.faint,
        seats: layout(ship.class).crew,
        hurt: (c.hurt & !c.out).count_ones(),
        out: c.out.count_ones(),
        bears_g: helm::bearable(ship) / sim::constants::G0,
    }
}

/// A happening and its place.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct CombatEvent {
    /// What.
    pub what: CombatHappening,
    /// Where.
    pub at: Vector,
    /// The ship it happened to, 0 for none.
    pub to: u32,
    /// The ship that did it, 0 for none.
    pub by: u32,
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
    /// Missile: still follows this ship. Round: from the player's side.
    pub flag: bool,
    /// Missile: its engine burns.
    pub burning: bool,
    /// Armour left, 1 to 0.
    pub armour: f64,
    /// Missile: what its engine gives, share of the most.
    pub push: f64,
    /// Missile: fuel left, share of a full tank.
    pub fuel: f64,
    /// Missile: seconds since it left the tube.
    pub age_s: f64,
    /// Missile: the ship that sent it. Round: the same.
    pub by: u32,
    /// Missile: none at all, but a pod with people in it,
    pub pod: bool,
    /// or somebody in a suit.
    pub suit: bool,
    /// Round: a shell of a big gun. Everything else is small: rounds of a point defence, of which
    /// there are many, splinters, debris.
    pub shell: bool,
    /// Missiles after this ship that come closer: seconds until they are here.
    pub time_to_go_s: Option<f64>,
    /// How it moves against the own ship; only of drones and of missiles that are not its own.
    pub passing: Option<Passing>,
}

/// What there is to fear from something in sight.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum Danger {
    /// It passes by, or there is time.
    Clear,
    /// On the way into it: now is the time to brake.
    Brake,
    /// It is too late to stop before it; only moving aside helps.
    Late,
}

/// How something in sight moves against the own ship, as long as both go straight on.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct Passing {
    /// How far away it is, m.
    pub distance_m: f64,
    /// Speed at which the distance shrinks, m/s; negative when it grows.
    pub closing_m_per_s: f64,
    /// How close it is going to come, m; the distance now if it is moving away.
    pub nearest_m: f64,
    /// Time until then, s; unset if that is behind or too far ahead to tell.
    pub time_s: Option<f64>,
    /// Whether that is dangerous; not told of drones and missiles.
    pub danger: Danger,
}

impl From<(sim::sight::Passing, sim::sight::Danger)> for Passing {
    fn from((p, danger): (sim::sight::Passing, sim::sight::Danger)) -> Self {
        Self {
            distance_m: p.distance.0,
            closing_m_per_s: p.closing.0,
            nearest_m: p.nearest.0,
            time_s: p.time.map(|t| t.0),
            danger: match danger {
                sim::sight::Danger::None => Danger::Clear,
                sim::sight::Danger::Brake => Danger::Brake,
                sim::sight::Danger::Late => Danger::Late,
            },
        }
    }
}

/// Of a place and a velocity, both against the own ship.
pub(crate) fn passing(r: sim::Vec3, v: sim::Vec3) -> Passing {
    (sim::sight::passing(r, v), sim::sight::Danger::None).into()
}

/// The fight at one moment.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct CombatView {
    /// Number of the ship this is seen from: `to` and `by` of the events.
    pub id: u32,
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
    /// Where the lever would stand for that, 0 to 1.
    pub lever: f64,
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
    /// Missiles of the other side.
    pub missiles: Vec<CombatBody>,
    /// Drones.
    pub drones: Vec<CombatBody>,
    /// Rounds.
    pub rounds: Vec<CombatBody>,
    /// Burning decoys.
    pub decoys: Vec<CombatBody>,
    /// Guided missiles of the player's side.
    pub own: Vec<CombatBody>,
    /// Guided missiles in the tubes.
    pub tubes_left: u32,
    /// How far the next one is loaded, 0 to 1; unset while none is.
    pub tube_loading: Option<f64>,
    /// Guided missiles left besides those in the tubes.
    pub stock: u32,
    /// The turrets of the point defence.
    pub guns: Vec<GunView>,
    /// What they would fire at by hand; nothing if there is nobody to fire at.
    pub aim: Option<AimView>,
    /// The crew.
    pub crew: CrewState,
    /// What is broken.
    pub damage: DamageView,
    /// Ships that have scars, the own one among them.
    pub worn: Vec<WearView>,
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
    /// Ships destroyed.
    pub ships_down: u32,
    /// Ships taken.
    pub ships_taken: u32,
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
    /// Behind a burning engine the point defence is blind: half the angle of that cone, rad.
    pub blind_angle_rad: f64,
    /// Muzzle velocity of the point defence, m/s, and how far its rounds spread, rad.
    pub gun_speed_m_per_s: f64,
    /// See above.
    pub gun_spread_rad: f64,
    /// To get into a suit takes this long, s, and works only below this load, g.
    pub suit_time_s: f64,
    /// See above.
    pub suit_load_g: f64,
    /// A dose works this long, s.
    pub stim_time_s: f64,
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
        blind_angle_rad: sim::arsenal::BLIND_ANGLE,
        gun_speed_m_per_s: sim::arsenal::GUN_SPEED,
        gun_spread_rad: sim::arsenal::GUN_SPREAD,
        suit_time_s: sim::condition::SUIT_TIME,
        suit_load_g: sim::condition::SUIT_LOAD,
        stim_time_s: sim::condition::STIM_TIME,
    }
}

/// Everything there is to show of a fight for ship `i`.
pub(crate) fn view(s: &State, i: usize, events: Vec<CombatEvent>) -> CombatView {
    let craft = &s.crafts[i];
    let ship = &craft.ship;
    let plain = |id, r: sim::Vec3, v: sim::Vec3| CombatBody {
        id,
        position: r.into(),
        velocity: v.into(),
        nose: v.into(),
        flag: false,
        burning: false,
        armour: 1.0,
        push: 0.0,
        fuel: 0.0,
        age_s: 0.0,
        by: 0,
        pod: false,
        suit: false,
        shell: false,
        time_to_go_s: None,
        passing: None,
    };
    let missile = |m: &core::Missile| CombatBody {
        nose: m.nose.into(),
        burning: m.burning(),
        push: m.push / m.kind.make().burn,
        fuel: m.fuel / m.kind.make().fuel,
        age_s: m.age,
        by: m.by,
        pod: m.kind == core::Kind::Pod,
        suit: m.kind == core::Kind::Suit,
        ..plain(m.id, m.r, m.v)
    };
    let past = |r: sim::Vec3, v: sim::Vec3| Some(passing(r - ship.r, v - ship.v));
    CombatView {
        id: craft.id,
        time_s: s.time().0,
        duration_s: s.duration.0,
        outcome: match craft.outcome {
            Outcome::Fighting => CombatOutcome::Fighting,
            Outcome::Survived => CombatOutcome::Survived,
            Outcome::Lost => CombatOutcome::Lost,
        },
        position: ship.r.into(),
        velocity: ship.v.into(),
        attitude: ship.attitude.into(),
        up: if craft.rules.manual_roll {
            ship.attitude.apply(sim::Vec3::new(0.0, 1.0, 0.0)).into()
        } else {
            core::level(ship.attitude, craft.around.up).0.into()
        },
        rate: ship.rate.into(),
        thrust: ship.thrust.into(),
        engine_m_per_s2: ship.engine,
        lever: helm::lever(ship),
        hull: ship.hull,
        heat: ship.heat,
        overheated: ship.overheated,
        strain: ship.strain,
        exhausted: ship.exhausted,
        decoys_left: ship.decoys,
        spent_m_per_s: ship.spent.0,
        fuel_kg: ship.fuel.0,
        fuel: ship.fuel.0 / helm::TANK.0,
        speed_m_per_s: (ship.v - craft.around.reference).norm(),
        reference: craft.around.reference.into(),
        ecliptic_north: core::ecliptic_north().into(),
        missiles: s
            .missiles
            .iter()
            .filter(|m| m.team != craft.team)
            .map(|m| CombatBody {
                flag: m.lock == Lock::Ship(craft.id),
                time_to_go_s: core::time_to_go(m.r - ship.r, m.v - ship.v)
                    .filter(|_| m.after == craft.id),
                passing: past(m.r, m.v),
                ..missile(m)
            })
            .collect(),
        drones: s
            .drones
            .iter()
            .map(|d| CombatBody {
                nose: d.nose.into(),
                armour: d.armour,
                passing: past(d.r, d.v),
                ..plain(d.id, d.r, d.v)
            })
            .collect(),
        rounds: s
            .rounds
            .iter()
            .map(|r| CombatBody {
                flag: r.team == craft.team,
                by: r.by,
                shell: r.shot == Shot::Shell,
                ..plain(0, r.r, r.v)
            })
            .collect(),
        decoys: s.decoys.iter().map(|d| plain(d.id, d.r, d.v)).collect(),
        own: s
            .missiles
            .iter()
            .filter(|m| m.team == craft.team)
            .map(missile)
            .collect(),
        tubes_left: craft.tubes,
        tube_loading: craft.tube_loading(),
        stock: craft.stock,
        guns: guns(s, i),
        aim: s.aim(i).filter(|_| !craft.shelter).map(|a| AimView {
            id: a.id,
            way: a.dir.into(),
            ready: a.ready,
            chance: a.chance,
            distance_m: (a.r - ship.r).norm(),
        }),
        crew: crew(ship),
        damage: damage(ship),
        worn: s
            .wear
            .all
            .iter()
            .map(|t| {
                let (station, part, vessel) = match Thing::of(t.of) {
                    Some(Thing::Station(s, part)) => (Some(s.into()), u32::from(part), None),
                    Some(Thing::Vessel(n)) => (None, 0, Some(u32::from(n))),
                    None => (None, 0, None),
                };
                WearView {
                    id: t.of,
                    station,
                    part,
                    vessel,
                    version: t.version,
                }
            })
            .collect(),
        events,
        missiles_down: craft.tally.missiles_down,
        missiles_dodged: craft.tally.missiles_dodged,
        missiles_hit: craft.tally.missiles_hit,
        drones_down: craft.tally.drones_down,
        ships_down: craft.tally.ships_down,
        ships_taken: craft.tally.ships_taken,
    }
}

/// What happened in the last step.
pub(crate) fn events_of(s: &State) -> impl Iterator<Item = CombatEvent> + '_ {
    s.happenings.iter().map(|e| CombatEvent {
        what: happening(e.what),
        at: e.at.into(),
        to: e.to,
        by: e.by,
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
        Happening::ShipDown => CombatHappening::ShipDown,
        Happening::Rammed => CombatHappening::Rammed,
        Happening::Fooled => CombatHappening::Fooled,
        Happening::Found => CombatHappening::Found,
        Happening::JetOut => CombatHappening::JetOut,
        Happening::EngineOut => CombatHappening::EngineOut,
        Happening::GunOut => CombatHappening::GunOut,
        Happening::TubeOut => CombatHappening::TubeOut,
        Happening::TankHit => CombatHappening::TankHit,
        Happening::Breach => CombatHappening::Breach,
        Happening::CrewHit => CombatHappening::CrewHit,
        Happening::ReactorHit => CombatHappening::ReactorHit,
        Happening::CrewOut => CombatHappening::CrewOut,
        Happening::Boarding => CombatHappening::Boarding,
        Happening::Latched => CombatHappening::Latched,
        Happening::BrokenIn => CombatHappening::BrokenIn,
        Happening::TurnedBack => CombatHappening::TurnedBack,
        Happening::Taken => CombatHappening::Taken,
    }
}
