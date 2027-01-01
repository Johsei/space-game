//! What host and clients tell each other.

use sim::arena::{Arena, MOST_BOTS, Mode, Order, Pilot, Setup};
use sim::arsenal::{MOUNTS, Shot};
use sim::boarding::Boat;
use sim::body::Body;
use sim::bots::Skill;
use sim::class::Class;
use sim::combat::{
    self, Craft, Decoy, Drone, Happening, Harmed, Kind, Lock, Missile, Outcome, Round, Ship,
};
use sim::condition::{Crew, Damage, Gear};
use sim::folk::{Doing, Folk, Role};
use sim::helm::{Around, Rules, Steering};
use sim::passage::Passage;
use sim::person::{Person, Place as Whereto, Shot as GunShot, Walk, Who, wrapped};
use sim::pilot::{Attitude, Port, Station};
use sim::rail::Trip;
use sim::scenery::{STATIONS, VESSELS};
use sim::sortie::{
    Cause, Clearance, Flight, Input, Mark, Parked, Phase, Pointing, Reference, State, Warning,
    Watch,
};
use sim::trade::jobs::JobId;
use sim::trade::supply::Ware;
use sim::trade::{Business, Deal};
use sim::wear::{self, COLD, Scar};
use sim::{Et, Kilograms, MetersPerSecond, MetersPerSecondSquared, Seconds, Vec3};

use crate::wire::{Reader, UNIT, Writer};

/// Longest name of a player, characters.
pub const NAME: usize = 16;
/// Longest secret of a player, bytes.
pub const KEY: usize = 40;
/// Most steps in one packet of input.
pub const MOST_STEPS: u32 = 60;

/// One step of a player.
#[derive(Clone, Debug, PartialEq)]
pub struct Step {
    /// Counts up from 1.
    pub number: u32,
    /// Sticks and switches.
    pub input: Input,
    /// Orders to carry out before the step.
    pub orders: Vec<Order>,
}

/// Who wants to come in.
#[derive(Clone, Debug, PartialEq)]
pub struct Hello {
    /// See [`crate::version`].
    pub version: u32,
    /// Only this player knows it; whoever has it gets the seat back.
    pub key: String,
    /// To show to the others.
    pub name: String,
    /// The ship to fly; in a universe only for the first time.
    pub class: Class,
    /// For the first player of a room.
    pub setup: Setup,
    /// Start a new universe if there is none yet. Otherwise a wrong code is told apart.
    pub found: bool,
    /// What the player looks like; the app knows what the number means.
    pub look: u8,
}

/// From a player.
#[derive(Clone, Debug, PartialEq)]
pub enum Ask {
    /// The first message on every connection.
    Hello(Hello),
    /// What the player did.
    Steps(Vec<Step>),
    /// Start all over; only from the captain.
    Restart(Setup),
    /// Business with a station; in a universe only. No step of the flight, and nothing the player
    /// foresees: the host decides and answers with [`Tell::Business`].
    Deal(Deal),
}

/// Why a player cannot come in or stay.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Refusal {
    /// The two sides were built from different sources.
    Version,
    /// All seats are taken.
    Full,
    /// The same player is here on another device.
    Elsewhere,
    /// There is no universe with this code.
    Unknown,
}

/// Somebody in the room.
#[derive(Clone, Debug, PartialEq)]
pub struct Entry {
    /// Number of the ship.
    pub id: u32,
    /// Name; empty for computer opponents.
    pub name: String,
    /// Who flies.
    pub pilot: Pilot,
    /// Ships shot down.
    pub ships: u32,
    /// Drones shot down.
    pub drones: u32,
    /// Ships lost.
    pub lost: u32,
    /// Ships taken.
    pub taken: u32,
    /// See [`Hello::look`].
    pub look: u8,
}

/// Somebody of the universe who is not there.
#[derive(Clone, Debug, PartialEq)]
pub struct Absent {
    /// Name.
    pub name: String,
    /// The kind of ship.
    pub class: Class,
    /// Where it is docked; `None` on its way or on an orbit.
    pub port: Option<Port>,
    /// When the player was last there.
    pub seen: Et,
}

/// Everybody in the room; sent when it changes.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Roster {
    /// Everybody.
    pub entries: Vec<Entry>,
    /// The ship whose player may start all over; 0 for none.
    pub captain: u32,
    /// What was chosen.
    pub setup: Setup,
    /// Most waves held out.
    pub best: u32,
    /// Who else belongs to the universe.
    pub away: Vec<Absent>,
}

/// Where something happened, so that it is in the right place a moment later.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Place {
    /// Next to a ship, m.
    Ship(u32, Vec3),
    /// In the station frame of a body, m.
    Station(Body, Vec3),
}

/// Something that happened.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct News {
    /// What.
    pub what: Happening,
    /// Where.
    pub at: Place,
    /// The ship it happened to, 0 for none.
    pub to: u32,
    /// The ship that did it, 0 for none.
    pub by: u32,
}

/// The world for one player.
#[derive(Clone, Debug, PartialEq)]
pub struct Snapshot {
    /// The last step of the player that is in it.
    pub done: u32,
    /// Steps of the player still waiting at the host.
    pub waiting: u32,
    /// How often a step was missing so far, modulo 256.
    pub missed: u8,
    /// The wave that is on, see [`Arena::wave`].
    pub wave: u32,
    /// Seconds to the next wave.
    pub pause: f64,
    /// Seconds until the player's lost ship is back.
    pub back: f64,
    /// The world, a [`combat::State::mirror`].
    pub world: State,
    /// What the own ship is on; the world lacks it, because its way takes a moment to calculate.
    pub passage: Option<Passage>,
    /// What happened since the last one.
    pub news: Vec<News>,
    /// Shots with handguns since then, near the player.
    pub shots: Vec<GunShot>,
}

/// From the host.
#[derive(Clone, Debug, PartialEq)]
pub enum Tell {
    /// The number of the player's ship. Steps count from 1 again.
    Welcome(u32),
    /// Good-bye.
    Refused(Refusal),
    /// Everybody in the room.
    Roster(Roster),
    /// The world.
    Snapshot(Box<Snapshot>),
    /// The player's own money and jobs, when they come in and whenever something changes.
    /// The bank is at every station; that news from there takes its time is left out (E-073).
    Business(Box<Business>),
    /// What one sees of hits on ships, whenever it changes: every scar knows where it is and since
    /// when.
    Wear(Scars),
}

/// The scars of the ships that were hit since the last time.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Scars {
    /// Forget everything from before.
    pub anew: bool,
    /// By the number of the ship, all scars of each.
    pub ships: Vec<(u32, Vec<Scar>)>,
}

/// A name fit to show: no control characters, no long ones.
#[must_use]
pub fn clean(name: &str) -> String {
    let good = name.chars().filter(|c| !c.is_control());
    let short: String = good.take(NAME).collect();
    let short = short.trim();
    if short.is_empty() { "Pilot" } else { short }.to_owned()
}

const STEERING: [Steering; 4] = [
    Steering::Assist,
    Steering::Direct,
    Steering::Follow,
    Steering::Cruise,
];
const REFERENCES: [Reference; 3] = [Reference::Auto, Reference::Orbit, Reference::Station];
const POINTINGS: [Pointing; 7] = [
    Pointing::Free,
    Pointing::Ahead,
    Pointing::Back,
    Pointing::Out,
    Pointing::In,
    Pointing::Against,
    Pointing::Goal,
];
const WARNINGS: [Warning; 5] = [
    Warning::None,
    Warning::Avoiding,
    Warning::Approach,
    Warning::Brake,
    Warning::Collision,
];
/// Marks follow [`POINTINGS`] in the same byte: four stations, a ship, then the vessels.
const MARKED_STATION: u8 = 7;
const MARKED_SHIP: u8 = 11;
const MARKED_VESSEL: u8 = 12;
const SKILLS: [Skill; 3] = [Skill::Easy, Skill::Medium, Skill::Hard];
const MODES: [Mode; 3] = [Mode::Everyone, Mode::Together, Mode::Universe];
const REFUSALS: [Refusal; 4] = [
    Refusal::Version,
    Refusal::Full,
    Refusal::Elsewhere,
    Refusal::Unknown,
];
const PILOTS: [Pilot; 5] = [
    Pilot::Player,
    Pilot::Computer,
    Pilot::Bot(Skill::Easy),
    Pilot::Bot(Skill::Medium),
    Pilot::Bot(Skill::Hard),
];
const PHASES: [Phase; 6] = [
    Phase::Free,
    Phase::Lost(Cause::BurntUp),
    Phase::Lost(Cause::Ground),
    Phase::Lost(Cause::Crash),
    Phase::Lost(Cause::Shot),
    Phase::Lost(Cause::Crew),
];
const HAPPENINGS: [Happening; 27] = [
    Happening::MissilesLaunched,
    Happening::DronesComing,
    Happening::MissileHit,
    Happening::RoundHit,
    Happening::MissileDown,
    Happening::DroneDown,
    Happening::Decoyed,
    Happening::Dodged,
    Happening::Struck,
    Happening::ShipDown,
    Happening::Rammed,
    Happening::Fooled,
    Happening::Found,
    Happening::JetOut,
    Happening::EngineOut,
    Happening::GunOut,
    Happening::TubeOut,
    Happening::TankHit,
    Happening::Breach,
    Happening::CrewHit,
    Happening::ReactorHit,
    Happening::CrewOut,
    Happening::Boarding,
    Happening::Latched,
    Happening::BrokenIn,
    Happening::TurnedBack,
    Happening::Taken,
];

/// Place of `x` in its list, as a byte.
fn place<T: PartialEq>(list: &[T], x: &T) -> u8 {
    list.iter().position(|y| y == x).unwrap_or(0) as u8
}

fn pick<T: Copy>(list: &[T], n: u8) -> Option<T> {
    list.get(usize::from(n)).copied()
}

/// A port as a number below sixty.
fn write_port(p: Port) -> u8 {
    Port::all().position(|x| x == p).unwrap_or(0) as u8
}

fn read_port(n: u8) -> Option<Port> {
    Port::all().nth(usize::from(n))
}

/// A phase as a byte: those without a port first.
fn write_phase(p: Phase) -> u8 {
    match p {
        Phase::Docked(port) => PHASES.len() as u8 + write_port(port),
        // Nobody in a room loses the last ship that way: they get a new one.
        Phase::Lost(Cause::Taken) => write_phase(Phase::Lost(Cause::Crew)),
        _ => place(&PHASES, &p),
    }
}

fn read_phase(n: u8) -> Option<Phase> {
    match n.checked_sub(PHASES.len() as u8) {
        Some(port) => read_port(port).map(Phase::Docked),
        None => pick(&PHASES, n),
    }
}

fn bits(flags: &[bool]) -> u8 {
    let ones = flags.iter().enumerate().filter(|f| *f.1);
    ones.map(|(i, _)| 1 << i).sum()
}

fn write_setup(w: &mut Writer, s: Setup) {
    w.byte(place(&MODES, &s.mode));
    w.count(s.bots);
    w.byte(place(&SKILLS, &s.skill));
}

fn read_setup(r: &mut Reader) -> Option<Setup> {
    Some(Setup {
        mode: pick(&MODES, r.byte()?)?,
        bots: r.count()?.min(MOST_BOTS),
        skill: pick(&SKILLS, r.byte()?)?,
    })
}

fn write_station(w: &mut Writer, order: u8, s: Station) {
    w.byte(order);
    w.byte(place(&Station::ALL, &s));
}

fn write_order(w: &mut Writer, o: Order) {
    match o {
        Order::Undock => w.byte(0),
        Order::Launch(id) => {
            w.byte(1);
            w.count(id);
        }
        Order::AimFor(s) => write_station(w, 2, s),
        Order::Board(c) => w.byte(5 + place(&Class::ALL, &c)),
        Order::Refit => w.byte(8),
        Order::Travel(s) => write_station(w, 9, s),
        Order::GetUp => w.byte(10),
        Order::SitDown => w.byte(11),
        Order::ToHelm => w.byte(12),
        Order::Ride(up) => w.byte(13 + u8::from(up)),
        Order::Ask(s) => write_station(w, 15, s),
        Order::GetIn(to) => {
            w.byte(24);
            w.byte(to);
        }
        Order::Dress(g) => w.byte(18 + place(&Gear::ALL, &g)),
        Order::Dose => w.byte(21),
        Order::GoOver(id, pod) => {
            w.byte(22 + u8::from(pod));
            w.count(id);
        }
        Order::Depart(goal, (ignition, arrive), push) => {
            write_station(w, 25, goal);
            w.exact(ignition.0);
            w.exact(arrive.0);
            w.exact(push);
        }
        Order::CallOff => w.byte(26),
        Order::RideTo(n) => {
            w.byte(27);
            w.byte(n);
        }
        Order::Arm(on) => w.byte(28 + u8::from(on)),
    }
}

/// The numbers of a passage, bit for bit: everybody flies the same way.
fn write_passage(w: &mut Writer, p: &Passage) {
    w.byte(write_port(Port::first(p.goal)));
    w.byte(p.port.map_or(0, |p| 1 + write_port(p)));
    w.exact3(p.from);
    w.exact3(p.attitude.v);
    for x in [
        p.attitude.w,
        p.depart.0,
        p.ignition.0,
        p.arrive.0,
        p.acceleration.0,
        p.fuel.0,
    ] {
        w.exact(x);
    }
}

fn read_passage(r: &mut Reader) -> Option<Passage> {
    Some(Passage {
        goal: read_port(r.byte()?)?.station,
        port: match r.byte()? {
            0 => None,
            n => Some(read_port(n - 1)?),
        },
        from: r.exact3()?,
        attitude: {
            let v = r.exact3()?;
            Attitude { v, w: r.exact()? }
        },
        depart: Et(r.exact()?),
        ignition: Et(r.exact()?),
        arrive: Et(r.exact()?),
        acceleration: MetersPerSecondSquared(r.exact()?),
        fuel: Kilograms(r.exact()?),
    })
}

fn read_order(r: &mut Reader) -> Option<Order> {
    Some(match r.byte()? {
        0 => Order::Undock,
        1 => Order::Launch(r.count()?),
        2 => Order::AimFor(pick(&Station::ALL, r.byte()?)?),
        8 => Order::Refit,
        9 => Order::Travel(pick(&Station::ALL, r.byte()?)?),
        10 => Order::GetUp,
        11 => Order::SitDown,
        12 => Order::ToHelm,
        n @ 13..=14 => Order::Ride(n == 14),
        15 => Order::Ask(pick(&Station::ALL, r.byte()?)?),
        n @ 18..=20 => Order::Dress(pick(&Gear::ALL, n - 18)?),
        21 => Order::Dose,
        24 => Order::GetIn(r.byte()?),
        25 => Order::Depart(
            pick(&Station::ALL, r.byte()?)?,
            (Et(r.exact()?), Et(r.exact()?)),
            r.exact()?,
        ),
        26 => Order::CallOff,
        27 => Order::RideTo(r.byte()?),
        n @ 28..=29 => Order::Arm(n == 29),
        n @ 22..=23 => Order::GoOver(r.count()?, n == 23),
        n => Order::Board(pick(&Class::ALL, n.checked_sub(5)?)?),
    })
}

pub(crate) fn write_input(w: &mut Writer, x: &Input) {
    let c = &x.controls;
    for a in [c.yaw, c.pitch, c.roll, c.right, c.up, c.forward, c.throttle] {
        w.short(a, UNIT);
    }
    w.byte(bits(&[
        c.halt,
        c.boost,
        c.brake,
        c.drift,
        c.decoy,
        c.fire,
        c.stop,
        // Which one stands in [`write_deed`].
        c.target != 0,
    ]));
    let r = &x.rules;
    w.byte(place(&STEERING, &r.steering) << 3 | bits(&[r.stop_turning, r.manual_roll, r.fine]));
    let o = &x.orders;
    w.byte(bits(&[o.berth, o.autopilot, o.defence]) | place(&REFERENCES, &o.reference) << 3);
    w.byte(match o.pointing {
        Pointing::Mark(Mark::Station(s)) => MARKED_STATION + place(&Station::ALL, &s),
        // Which one stands in [`write_deed`].
        Pointing::Mark(Mark::Ship(_)) => MARKED_SHIP,
        Pointing::Mark(Mark::Vessel(n)) => n.saturating_add(MARKED_VESSEL),
        other => place(&POINTINGS, &other),
    });
}

pub(crate) fn read_input(r: &mut Reader) -> Option<Input> {
    let mut x = Input::default();
    let c = &mut x.controls;
    for a in [
        &mut c.yaw,
        &mut c.pitch,
        &mut c.roll,
        &mut c.right,
        &mut c.up,
        &mut c.forward,
        &mut c.throttle,
    ] {
        *a = r.short(UNIT)?.clamp(-1.0, 1.0);
    }
    c.throttle = c.throttle.max(0.0);
    let f = r.byte()?;
    for (i, a) in [
        &mut c.halt,
        &mut c.boost,
        &mut c.brake,
        &mut c.drift,
        &mut c.decoy,
        &mut c.fire,
        &mut c.stop,
    ]
    .into_iter()
    .enumerate()
    {
        *a = f >> i & 1 == 1;
    }
    c.target = u32::from(f >> 7);
    let f = r.byte()?;
    x.rules = Rules {
        steering: pick(&STEERING, f >> 3)?,
        stop_turning: f & 1 != 0,
        manual_roll: f & 2 != 0,
        fine: f & 4 != 0,
        ..Rules::default()
    };
    let f = r.byte()?;
    x.orders.berth = f & 1 != 0;
    x.orders.autopilot = f & 2 != 0;
    x.orders.defence = f & 4 != 0;
    x.orders.reference = pick(&REFERENCES, f >> 3)?;
    x.orders.pointing = match r.byte()? {
        n @ MARKED_STATION..MARKED_SHIP => {
            Pointing::Mark(Mark::Station(pick(&Station::ALL, n - MARKED_STATION)?))
        }
        MARKED_SHIP => Pointing::Mark(Mark::Ship(0)),
        n @ MARKED_VESSEL.. => Pointing::Mark(Mark::Vessel(n - MARKED_VESSEL)),
        n => pick(&POINTINGS, n)?,
    };
    Some(x)
}

/// What is done on foot; not part of [`write_input`], whose length the records of the trial rely on.
fn write_walk(w: &mut Writer, x: &Walk) {
    let any = *x != Walk::default();
    w.byte(u8::from(any));
    if any {
        w.short(x.ahead, UNIT);
        w.short(x.aside, UNIT);
        w.short(wrapped(x.facing), TURN);
        w.short(x.pitch, TURN);
        w.byte(bits(&[
            x.sprint, x.jump, x.duck, x.armed, x.aim, x.fire, x.load, x.loose,
        ]));
    }
}

fn read_walk(r: &mut Reader) -> Option<Walk> {
    if r.byte()? == 0 {
        return Some(Walk::default());
    }
    let (ahead, aside) = (r.short(UNIT)?, r.short(UNIT)?);
    let (facing, pitch) = (r.short(TURN)?, r.short(TURN)?);
    let b = r.byte()?;
    Some(Walk {
        ahead: ahead.clamp(-1.0, 1.0),
        aside: aside.clamp(-1.0, 1.0),
        facing,
        pitch,
        sprint: b & 1 != 0,
        jump: b & 2 != 0,
        duck: b & 4 != 0,
        armed: b & 8 != 0,
        aim: b & 16 != 0,
        fire: b & 32 != 0,
        load: b & 64 != 0,
        loose: b & 128 != 0,
    })
}

/// Everything a player does in a step.
fn write_deed(w: &mut Writer, x: &Input) {
    write_input(w, x);
    write_walk(w, &x.walk);
    if let Pointing::Mark(Mark::Ship(id)) = x.orders.pointing {
        w.count(id);
    }
    if x.controls.target != 0 {
        w.count(x.controls.target);
    }
}

fn read_deed(r: &mut Reader) -> Option<Input> {
    let mut input = read_input(r)?;
    let walk = read_walk(r)?;
    if let Pointing::Mark(Mark::Ship(id)) = &mut input.orders.pointing {
        *id = r.count()?;
    }
    if input.controls.target != 0 {
        input.controls.target = r.count()?;
    }
    Some(Input { walk, ..input })
}

/// An input as the host will read it: both sides have to calculate with the same numbers.
#[must_use]
pub fn rounded(x: &Input) -> Input {
    let mut w = Writer::default();
    write_deed(&mut w, x);
    read_deed(&mut Reader(&w.0)).unwrap_or_default()
}

impl Ask {
    /// As bytes.
    #[must_use]
    pub fn encode(&self) -> Vec<u8> {
        let mut w = Writer::default();
        match self {
            Self::Hello(h) => {
                w.byte(0);
                w.count(h.version);
                w.text(&h.key);
                w.text(&h.name);
                w.byte(place(&Class::ALL, &h.class));
                write_setup(&mut w, h.setup);
                w.byte(u8::from(h.found));
                w.byte(h.look);
            }
            Self::Steps(steps) => {
                w.byte(1);
                w.count(steps.first().map_or(0, |s| s.number));
                w.count(steps.len() as u32);
                for s in steps {
                    write_deed(&mut w, &s.input);
                    w.count(s.orders.len() as u32);
                    for &o in &s.orders {
                        write_order(&mut w, o);
                    }
                }
            }
            Self::Restart(setup) => {
                w.byte(2);
                write_setup(&mut w, *setup);
            }
            Self::Deal(deal) => {
                w.byte(3);
                match deal {
                    Deal::Take(id) => {
                        w.byte(0);
                        w.count(id.0);
                    }
                    Deal::Drop(id) => {
                        w.byte(1);
                        w.count(id.0);
                    }
                    Deal::Buy(ware) => {
                        w.byte(2);
                        w.byte(place(&Ware::ALL, ware));
                    }
                }
            }
        }
        w.0
    }

    /// From bytes; `None` for anything that is no message.
    #[must_use]
    pub fn decode(bytes: &[u8]) -> Option<Self> {
        let r = &mut Reader(bytes);
        Some(match r.byte()? {
            0 => Self::Hello(Hello {
                version: r.count()?,
                key: r.text().filter(|k| (8..=KEY).contains(&k.len()))?,
                name: clean(&r.text()?),
                class: pick(&Class::ALL, r.byte()?)?,
                setup: read_setup(r)?,
                found: r.byte()? != 0,
                look: r.byte()?,
            }),
            1 => {
                let first = r.count()?;
                let n = r.count().filter(|&n| n <= MOST_STEPS)?;
                let mut steps = Vec::new();
                for i in 0..n {
                    let input = read_deed(r)?;
                    let orders = r.count().filter(|&n| n <= 16)?;
                    steps.push(Step {
                        number: first.checked_add(i)?,
                        input,
                        orders: (0..orders).map(|_| read_order(r)).collect::<Option<_>>()?,
                    });
                }
                Self::Steps(steps)
            }
            2 => Self::Restart(read_setup(r)?),
            3 => Self::Deal(match r.byte()? {
                0 => Deal::Take(JobId(r.count()?)),
                1 => Deal::Drop(JobId(r.count()?)),
                2 => Deal::Buy(pick(&Ware::ALL, r.byte()?)?),
                _ => return None,
            }),
            _ => return None,
        })
    }
}

/// Steps for lengths, m; speeds, m/s; accelerations, m/s²; turning rates, rad/s,
/// and how fast those change, rad/s².
const LENGTH: f64 = 0.01;
/// Farther away than this a ship is a dot, and its place gets the coarse step: it may be on its way between the
/// bodies.
const DOT: f64 = 10_000e3;
const FAR_LENGTH: f64 = 1.0;
const SPEED: f64 = 0.001;
const PUSH: f64 = 0.01;
const TURN: f64 = 0.000_1;
const SPIN: f64 = 0.001;
/// Step for times, s.
const TIME: f64 = 0.002;
/// Step for what a missile can still do, m/s.
const FUEL: f64 = 0.1;
const KINDS: [Kind; 4] = [Kind::Seeker, Kind::Hunter, Kind::Pod, Kind::Suit];

/// Place and velocity against the player's ship.
fn write_motion(w: &mut Writer, from: (Vec3, Vec3), r: Vec3, v: Vec3) {
    write_motion_by(w, LENGTH, from, r, v);
}

fn write_motion_by(w: &mut Writer, step: f64, from: (Vec3, Vec3), r: Vec3, v: Vec3) {
    w.long3(r - from.0, step);
    w.long3(v - from.1, SPEED);
}

fn read_motion(r: &mut Reader, from: (Vec3, Vec3)) -> Option<(Vec3, Vec3)> {
    read_motion_by(r, LENGTH, from)
}

fn read_motion_by(r: &mut Reader, step: f64, from: (Vec3, Vec3)) -> Option<(Vec3, Vec3)> {
    Some((from.0 + r.long3(step)?, from.1 + r.long3(SPEED)?))
}

fn write_place(w: &mut Writer, x: Whereto) {
    match x {
        Whereto::Station(s) => w.byte(place(&Station::ALL, &s)),
        Whereto::Ship(id) => {
            w.byte(Station::ALL.len() as u8);
            w.count(id);
        }
        Whereto::Pod(id) => {
            w.byte(Station::ALL.len() as u8 + 1);
            w.count(id);
        }
        Whereto::Quarter => w.byte(Station::ALL.len() as u8 + 2),
    }
}

fn read_place(r: &mut Reader) -> Option<Whereto> {
    let n = r.byte()?;
    if usize::from(n) == Station::ALL.len() {
        return r.count().map(Whereto::Ship);
    }
    if usize::from(n) == Station::ALL.len() + 1 {
        return r.count().map(Whereto::Pod);
    }
    if usize::from(n) == Station::ALL.len() + 2 {
        return Some(Whereto::Quarter);
    }
    pick(&Station::ALL, n).map(Whereto::Station)
}

/// Whether a place has a rail or is longer than two bytes can tell.
const fn wide(place: Whereto) -> bool {
    sim::rail::stops(place) > 0
}

/// Of somebody who is on no trip.
const NOBODY: u8 = 255;

/// A person, `exact` for their own ears: at the helm and in good health that is one byte.
fn write_person(w: &mut Writer, p: &Person, exact: bool) {
    let hurt = p.health < 1.0 || p.calm != 0.0;
    let g = &p.gun;
    w.byte(bits(&[
        !p.seated,
        p.lift.is_some(),
        hurt,
        p.out > 0.0,
        g.out,
        g.aimed,
        g.loading > 0.0,
        p.adrift,
    ]));
    if hurt && exact {
        w.exact(p.health);
        w.exact(p.calm);
    } else if hurt {
        w.short(p.health, UNIT);
    }
    if p.seated {
        return;
    }
    write_place(w, p.place);
    if exact {
        w.exact3(p.r);
        w.exact3(p.v);
        for x in [
            p.heading,
            p.turned,
            p.tipped,
            p.since,
            p.lift.unwrap_or(0.0),
            p.shut,
            p.pitch,
            p.up,
            p.rise,
            p.low,
            p.out,
            g.wait,
            g.loading,
        ] {
            w.exact(x);
        }
        w.count(g.rounds);
        w.byte(bits(&[p.loose, p.trip.is_some()]));
        if let Some(t) = p.trip {
            w.byte(t.from);
            w.byte(t.to);
            w.exact(t.gone);
        }
    } else {
        // In the others the longest way from the middle is less than 327 m.
        if wide(p.place) {
            w.byte(p.trip.map_or(NOBODY, |t| t.to));
            w.long3(p.r, LENGTH);
        } else {
            w.short3(p.r, LENGTH);
        }
        w.short3(p.v, SPEED);
        w.short(p.heading, TURN);
        w.short(p.pitch, TURN);
        w.short(p.up, SPEED);
        w.short(p.rise, SPEED);
        w.byte((p.low * 255.0) as u8);
        if let Some(y) = p.lift {
            w.short(y, LENGTH);
            w.byte((p.shut * 255.0) as u8);
        }
    }
}

fn read_person(rd: &mut Reader, ship: u32, exact: bool) -> Option<Person> {
    let b = rd.byte()?;
    let mut p = Person::at_helm(ship);
    if b & 4 != 0 {
        (p.health, p.calm) = if exact {
            (rd.exact()?, rd.exact()?)
        } else {
            (rd.short(UNIT)?, 0.0)
        };
    }
    if b & 1 == 0 {
        return Some(p);
    }
    (p.seated, p.adrift) = (false, b & 128 != 0);
    p.place = read_place(rd)?;
    (p.gun.out, p.gun.aimed) = (b & 16 != 0, b & 32 != 0);
    let mut lift = 0.0;
    if exact {
        (p.r, p.v) = (rd.exact3()?, rd.exact3()?);
        for x in [
            &mut p.heading,
            &mut p.turned,
            &mut p.tipped,
            &mut p.since,
            &mut lift,
            &mut p.shut,
            &mut p.pitch,
            &mut p.up,
            &mut p.rise,
            &mut p.low,
            &mut p.out,
            &mut p.gun.wait,
            &mut p.gun.loading,
        ] {
            *x = rd.exact()?;
        }
        p.gun.rounds = rd.count()?;
        let b = rd.byte()?;
        p.loose = b & 1 != 0;
        if b & 2 != 0 {
            p.trip = Some(Trip {
                from: rd.byte()?,
                to: rd.byte()?,
                gone: rd.exact()?,
            });
        }
    } else {
        if wide(p.place) {
            // Only that they are on a trip, not since when.
            let to = rd.byte()?;
            p.trip = (to != NOBODY).then_some(Trip {
                from: to,
                to,
                gone: 0.0,
            });
            p.r = rd.long3(LENGTH)?;
        } else {
            p.r = rd.short3(LENGTH)?;
        }
        p.v = rd.short3(SPEED)?;
        (p.heading, p.pitch) = (rd.short(TURN)?, rd.short(TURN)?);
        (p.up, p.rise) = (rd.short(SPEED)?, rd.short(SPEED)?);
        p.low = f64::from(rd.byte()?) / 255.0;
        if b & 2 != 0 {
            lift = rd.short(LENGTH)?;
            p.shut = f64::from(rd.byte()?) / 255.0;
        }
        // Only that, not for how long.
        p.out = if b & 8 != 0 { 1.0 } else { 0.0 };
        p.gun.loading = if b & 64 != 0 { 1.0 } else { 0.0 };
    }
    p.lift = (b & 2 != 0).then_some(lift);
    Some(p)
}

/// Everybody who is no player in the places next to that of the player of ship `me`, the holes in
/// all hulls, and the shots there.
fn write_folk(w: &mut Writer, s: &State, me: usize, shots: &[GunShot]) {
    let near: Vec<Whereto> = s.neighbours_of(me).iter().map(|n| n.place).collect();
    // At the helm nobody sees them, unless they come to take it.
    let idle = s.flights[me].person.seated && s.fight.crafts[me].boarded == 0;
    let near = if idle { &[] } else { near.as_slice() };
    let folk = || s.folk.iter().filter(|f| near.contains(&f.me.place));
    w.count(folk().count() as u32);
    for f in folk() {
        w.count(f.id);
        w.count(f.team);
        let (role, by) = match f.role {
            Role::Local => (0, 0),
            Role::Crew => (1, 0),
            Role::Boarder(by) => (2, by),
        };
        w.byte(place(&Doing::ALL, &f.doing) | role << 4);
        if role == 2 {
            w.count(by);
        }
        write_person(w, &f.me, false);
    }
    w.count(s.boats.len() as u32);
    for b in &s.boats {
        for n in [b.id, b.by, b.team, b.on] {
            w.count(n);
        }
        w.byte(b.hole | u8::from(b.pod) << 7);
        w.short(b.left, TIME);
        w.short3(b.gap, LENGTH);
    }
    let shots = || shots.iter().filter(|x| near.contains(&x.place));
    w.count(shots().count() as u32);
    for x in shots() {
        write_place(w, x.place);
        w.short3(x.from, LENGTH);
        w.short3(x.to, LENGTH);
        w.byte(bits(&[
            matches!(x.by, Who::Folk(_)),
            x.hit.is_some(),
            matches!(x.hit, Some(Who::Folk(_))),
            x.head,
            x.down,
        ]));
        for who in [Some(x.by), x.hit].into_iter().flatten() {
            let (Who::Player(id) | Who::Folk(id)) = who;
            w.count(id);
        }
    }
}

fn read_folk(rd: &mut Reader, s: &mut State) -> Option<Vec<GunShot>> {
    for _ in 0..rd.count()? {
        let (id, team, b) = (rd.count()?, rd.count()?, rd.byte()?);
        let role = match b >> 4 {
            0 => Role::Local,
            1 => Role::Crew,
            _ => Role::Boarder(rd.count()?),
        };
        let doing = pick(&Doing::ALL, b & 15)?;
        let me = read_person(rd, 0, false)?;
        s.folk.push(Folk::told(id, team, role, doing, me));
    }
    for _ in 0..rd.count()? {
        let (id, by, team) = (rd.count()?, rd.count()?, rd.count()?);
        let (on, b) = (rd.count()?, rd.byte()?);
        s.boats.push(Boat {
            id,
            by,
            team,
            on,
            hole: b & 127,
            pod: b & 128 != 0,
            left: rd.short(TIME)?,
            gap: rd.short3(LENGTH)?,
        });
    }
    let mut shots = Vec::new();
    for _ in 0..rd.count()? {
        let place = read_place(rd)?;
        let (from, to) = (rd.short3(LENGTH)?, rd.short3(LENGTH)?);
        let b = rd.byte()?;
        let who = |folk: bool, id| {
            if folk { Who::Folk(id) } else { Who::Player(id) }
        };
        shots.push(GunShot {
            place,
            from,
            to,
            by: who(b & 1 != 0, rd.count()?),
            hit: if b & 2 != 0 {
                Some(who(b & 4 != 0, rd.count()?))
            } else {
                None
            },
            head: b & 8 != 0,
            down: b & 16 != 0,
        });
    }
    Some(shots)
}

/// How exact the places of scars are, m: on a ship two centimetres, on a station, up to three
/// kilometres from its middle, a hand's breadth.
const fn fine(id: u32) -> f64 {
    if id < STATIONS { 0.02 } else { 0.1 }
}

/// A scar in 16 bytes.
fn write_scar(w: &mut Writer, s: &Scar, step: f64) {
    w.byte(place(&wear::Mark::ALL, &s.mark));
    w.short3(s.at, step);
    w.short3(s.way, UNIT);
    w.count((s.size * 100.0).round() as u32);
    w.count(((s.since - COLD).max(0.0) * 10.0) as u32);
}

fn read_scar(r: &mut Reader, step: f64) -> Option<Scar> {
    Some(Scar {
        mark: pick(&wear::Mark::ALL, r.byte()?)?,
        at: r.short3(step)?,
        way: r.short3(UNIT)?,
        size: f64::from(r.count()?) / 100.0,
        since: f64::from(r.count()?) / 10.0 + COLD,
    })
}

/// The player's own ship, bit for bit: only so the prediction comes out the same.
fn write_own(w: &mut Writer, c: &Craft, f: &Flight) {
    let s = &c.ship;
    w.count(c.id);
    w.count(c.team);
    for v in [
        s.r,
        s.v,
        s.rate,
        s.spin,
        s.thrust,
        c.around.reference,
        c.around.up,
    ] {
        w.exact3(v);
    }
    w.exact3(s.attitude.v);
    w.exact3(f.origin);
    for x in [
        s.attitude.w,
        s.hull,
        s.heat,
        s.strain,
        s.engine,
        s.spent.0,
        s.fuel.0,
        c.loading.0,
        c.loading.1,
        f.heat,
        f.bump.0,
        s.crew.dressed,
        s.crew.stim,
        s.crew.faint,
        s.damage.holes,
        s.damage.air,
        s.damage.leak,
    ] {
        w.exact(x);
    }
    w.count(s.decoys);
    w.count(c.tubes);
    w.count(c.stock);
    w.count(s.damage.launchers.into());
    w.count(s.crew.doses);
    for b in [place(&Gear::ALL, &s.crew.told), s.crew.hurt, s.crew.out] {
        w.byte(b);
    }
    write_outside(w, c);
    w.byte(bits(&[
        s.overheated,
        s.exhausted,
        c.defence,
        c.shelter,
        c.decoy_held,
        f.berthing,
        f.fine,
        c.armed,
    ]));
    w.byte(write_phase(f.phase));
    w.byte(place(&Class::ALL, &s.class));
    w.byte(write_port(f.goal));
    w.byte(f.leaving.map_or(0, |p| 1 + write_port(p)));
    w.byte(place(&WARNINGS, &f.warning));
    let (watch, lever) = match f.watch {
        Watch::Alone => (0, 0.0),
        Watch::Coast => (1, 0.0),
        Watch::Burn(lever) => (2, lever),
        Watch::Stop => (3, 0.0),
    };
    w.byte(watch);
    w.exact(lever);
    let (clearance, left) = match f.clearance {
        Clearance::None => (0, 0.0),
        Clearance::Asked(left) => (1, left.0),
        Clearance::Granted => (2, f.grip.map_or(0.0, |left| left.0)),
        Clearance::Full => (3, 0.0),
    };
    w.byte(clearance | u8::from(f.grip.is_some()) << 2);
    w.exact(left);
    let t = &c.tally;
    for n in [
        t.missiles_down,
        t.missiles_dodged,
        t.missiles_hit,
        t.drones_down,
        t.ships_down,
        c.struck_by,
    ] {
        w.count(n);
    }
    w.count(t.ships_taken);
    w.count(c.boarded);
    // Most of the time nobody takes anything.
    w.byte(bits(&[c.prize, f.holding > 0.0, f.losing > 0.0]));
    w.exact(f.hangar);
    for x in [f.holding, f.losing] {
        if x > 0.0 {
            w.exact(x);
        }
    }
    write_person(w, &f.person, true);
}

fn empty_flight(id: u32, phase: Phase) -> Flight {
    Flight {
        phase,
        goal: Port::LONGSHORE,
        clearance: Clearance::None,
        grip: None,
        berthing: false,
        fine: false,
        heat: 0.0,
        warning: Warning::None,
        bump: MetersPerSecond::ZERO,
        origin: Vec3::ZERO,
        leaving: None,
        person: Person::at_helm(id),
        watch: Watch::Alone,
        bot: false,
        hangar: 0.0,
        holding: 0.0,
        losing: 0.0,
        passage: None,
    }
}

fn craft(id: u32, team: u32, r: Vec3, v: Vec3, attitude: Attitude, phase: Phase) -> Craft {
    let outcome = if matches!(phase, Phase::Lost(_)) {
        Outcome::Lost
    } else {
        Outcome::Fighting
    };
    Craft {
        id,
        team,
        ship: Ship {
            class: Class::Kestrel,
            r,
            v,
            attitude,
            rate: Vec3::ZERO,
            spin: Vec3::ZERO,
            hull: 1.0,
            heat: 0.0,
            overheated: false,
            strain: 0.0,
            exhausted: false,
            decoys: 0,
            engine: 0.0,
            thrust: Vec3::ZERO,
            spent: MetersPerSecond::ZERO,
            fuel: Kilograms(0.0),
            crew: Crew::default(),
            damage: Damage::default(),
        },
        outcome,
        rules: Rules::default(),
        around: Around::default(),
        defence: true,
        by_hand: false,
        target: 0,
        mounts: [Vec3::ZERO; MOUNTS],
        firing: [0; MOUNTS],
        tubes: 0,
        stock: 0,
        tally: combat::Tally::default(),
        shelter: false,
        armed: false,
        struck_by: 0,
        was: (r, v),
        decoy_held: false,
        loading: (0.0, 0.0),
        boarded: 0,
        prize: false,
    }
}

/// What everybody sees of a ship's state: what is broken on the outside, what its turrets fire at,
/// and whether it loses air.
fn write_outside(w: &mut Writer, c: &Craft) {
    let d = &c.ship.damage;
    w.byte(d.jets);
    w.byte(d.engines | u8::from(d.holes > 0.0 && d.air > 0.02) << 3 | u8::from(d.leak > 0.0) << 4);
    w.byte(d.mounts);
    w.byte(bits(&c.firing.map(|t| t != 0)));
    for t in c.firing.iter().filter(|t| **t != 0) {
        // One more, so that AHEAD becomes the shortest there is.
        w.count(t.wrapping_add(1));
    }
}

fn read_outside(rd: &mut Reader, c: &mut Craft) -> Option<()> {
    let d = &mut c.ship.damage;
    d.jets = rd.byte()?;
    let b = rd.byte()?;
    d.engines = b & 7;
    if b & 8 != 0 && d.holes == 0.0 {
        d.holes = 1e-3;
    }
    if b & 16 != 0 && d.leak == 0.0 {
        d.leak = 1.0;
    }
    d.mounts = rd.byte()?;
    let firing = rd.byte()?;
    for (n, t) in c.firing.iter_mut().enumerate() {
        if firing >> n & 1 == 1 {
            *t = rd.count()?.wrapping_sub(1);
        }
    }
    Some(())
}

fn read_own(rd: &mut Reader) -> Option<(Craft, Flight)> {
    let (id, team) = (rd.count()?, rd.count()?);
    let (r, v, rate) = (rd.exact3()?, rd.exact3()?, rd.exact3()?);
    let (spin, thrust) = (rd.exact3()?, rd.exact3()?);
    let (reference, up) = (rd.exact3()?, rd.exact3()?);
    let (turned, origin) = (rd.exact3()?, rd.exact3()?);
    let attitude = Attitude {
        v: turned,
        w: rd.exact()?,
    };
    let mut c = craft(id, team, r, v, attitude, Phase::Free);
    let mut f = empty_flight(id, Phase::Free);
    let s = &mut c.ship;
    (s.rate, s.spin, s.thrust) = (rate, spin, thrust);
    (c.around.reference, c.around.up) = (reference, up);
    f.origin = origin;
    for x in [
        &mut s.hull,
        &mut s.heat,
        &mut s.strain,
        &mut s.engine,
        &mut s.spent.0,
        &mut s.fuel.0,
        &mut c.loading.0,
        &mut c.loading.1,
        &mut f.heat,
        &mut f.bump.0,
        &mut s.crew.dressed,
        &mut s.crew.stim,
        &mut s.crew.faint,
        &mut s.damage.holes,
        &mut s.damage.air,
        &mut s.damage.leak,
    ] {
        *x = rd.exact()?;
    }
    s.decoys = rd.count()?;
    c.tubes = rd.count()?;
    c.stock = rd.count()?;
    c.ship.damage.launchers = rd.count()?.try_into().ok()?;
    let s = &mut c.ship;
    s.crew.doses = rd.count()?;
    s.crew.told = pick(&Gear::ALL, rd.byte()?)?;
    s.crew.hurt = rd.byte()?;
    s.crew.out = rd.byte()?;
    read_outside(rd, &mut c)?;
    let s = &mut c.ship;
    let b = rd.byte()?;
    s.overheated = b & 1 != 0;
    s.exhausted = b & 2 != 0;
    c.defence = b & 4 != 0;
    c.shelter = b & 8 != 0;
    c.decoy_held = b & 16 != 0;
    f.berthing = b & 32 != 0;
    f.fine = b & 64 != 0;
    c.armed = b & 128 != 0;
    f.phase = read_phase(rd.byte()?)?;
    s.class = pick(&Class::ALL, rd.byte()?)?;
    if matches!(f.phase, Phase::Lost(_)) {
        c.outcome = Outcome::Lost;
    }
    f.goal = read_port(rd.byte()?)?;
    f.leaving = match rd.byte()? {
        0 => None,
        n => Some(read_port(n - 1)?),
    };
    f.warning = pick(&WARNINGS, rd.byte()?)?;
    let (watch, lever) = (rd.byte()?, rd.exact()?);
    f.watch = match watch {
        0 => Watch::Alone,
        1 => Watch::Coast,
        2 => Watch::Burn(lever),
        _ => Watch::Stop,
    };
    let b = rd.byte()?;
    let left = Seconds(rd.exact()?);
    f.clearance = match b & 3 {
        0 => Clearance::None,
        1 => Clearance::Asked(left),
        2 => Clearance::Granted,
        _ => Clearance::Full,
    };
    f.grip = (b & 4 != 0).then_some(left);
    let t = &mut c.tally;
    for n in [
        &mut t.missiles_down,
        &mut t.missiles_dodged,
        &mut t.missiles_hit,
        &mut t.drones_down,
        &mut t.ships_down,
        &mut c.struck_by,
    ] {
        *n = rd.count()?;
    }
    c.tally.ships_taken = rd.count()?;
    c.boarded = rd.count()?;
    let b = rd.byte()?;
    c.prize = b & 1 != 0;
    f.hangar = rd.exact()?;
    for (bit, x) in [(2, &mut f.holding), (4, &mut f.losing)] {
        if b & bit != 0 {
            *x = rd.exact()?;
        }
    }
    f.person = read_person(rd, id, true)?;
    Some((c, f))
}

/// From the middle of the body at `r` to that of the other one.
fn across(r: Vec3) -> Vec3 {
    let here = Body::at(r);
    let there = Body::ALL.into_iter().find(|b| *b != here);
    there.map_or(Vec3::ZERO, |b| b.centre() - here.centre())
}

fn write_other(w: &mut Writer, from: (Vec3, Vec3), c: &Craft, f: &Flight) {
    let s = &c.ship;
    w.count(c.id);
    w.count(c.team);
    // From the middle of its own body, else the way to the Moon would not fit in.
    let far = Body::at(s.r) != Body::at(from.0);
    let shift = if far { across(from.0) } else { Vec3::ZERO };
    let at = s.r - shift;
    let dot = (at - from.0).norm() > DOT;
    let class = place(&Class::ALL, &s.class) << 2;
    w.byte(bits(&[c.shelter, far]) | class | bits(&[dot, c.armed]) << 4);
    write_motion_by(w, if dot { FAR_LENGTH } else { LENGTH }, from, at, s.v);
    w.attitude(s.attitude);
    w.short3(s.rate, TURN);
    w.short3(s.thrust, PUSH);
    w.short(s.engine, PUSH);
    w.short(s.hull, UNIT);
    w.byte(write_phase(f.phase));
    write_outside(w, c);
    // Only whoever is thrown about on board has to know.
    let spins = c.boarded > 0 && s.spin != Vec3::ZERO;
    w.byte(bits(&[c.prize, f.bot, spins]));
    if spins {
        w.short3(s.spin, SPIN);
    }
    write_person(w, &f.person, false);
}

fn read_other(rd: &mut Reader, from: (Vec3, Vec3)) -> Option<(Craft, Flight)> {
    let (id, team) = (rd.count()?, rd.count()?);
    let b = rd.byte()?;
    let step = if b & 16 != 0 { FAR_LENGTH } else { LENGTH };
    let (r, v) = read_motion_by(rd, step, from)?;
    let r = if b & 2 != 0 { r + across(from.0) } else { r };
    let attitude = rd.attitude()?;
    let (rate, thrust) = (rd.short3(TURN)?, rd.short3(PUSH)?);
    let (engine, hull) = (rd.short(PUSH)?, rd.short(UNIT)?);
    let phase = read_phase(rd.byte()?)?;
    let mut c = craft(id, team, r, v, attitude, phase);
    let s = &mut c.ship;
    (s.rate, s.thrust, s.engine, s.hull) = (rate, thrust, engine, hull);
    s.class = pick(&Class::ALL, b >> 2 & 3)?;
    c.shelter = b & 1 != 0;
    c.armed = b & 32 != 0;
    read_outside(rd, &mut c)?;
    let b = rd.byte()?;
    c.prize = b & 1 != 0;
    if b & 4 != 0 {
        c.ship.spin = rd.short3(SPIN)?;
    }
    let person = read_person(rd, id, false)?;
    Some((
        c,
        Flight {
            person,
            bot: b & 2 != 0,
            ..empty_flight(id, phase)
        },
    ))
}

fn write_things(w: &mut Writer, from: (Vec3, Vec3), f: &combat::State) {
    w.count(f.missiles.len() as u32);
    for m in &f.missiles {
        for n in [m.id, m.by, m.team, m.after] {
            w.count(n);
        }
        write_motion(w, from, m.r, m.v);
        w.short3(m.nose, UNIT);
        w.short(m.age, TIME);
        w.short(m.push, PUSH);
        w.short(m.fuel, FUEL);
        let (lock, id) = match m.lock {
            Lock::Ship(id) => (0, id),
            Lock::Drone(id) => (1, id),
            Lock::Decoy(id) => (2, id),
            Lock::Lost => (3, 0),
        };
        w.byte(lock | place(&KINDS, &m.kind) << 4);
        w.count(id);
    }
    w.count(f.drones.len() as u32);
    for d in &f.drones {
        w.count(d.id);
        w.count(d.after);
        write_motion(w, from, d.r, d.v);
        w.short3(d.nose, UNIT);
        w.short(d.armour, UNIT);
    }
    // The phones draw the stream of a point defence themselves; what single shells do counts.
    let shells = || f.rounds.iter().filter(|p| p.shot == Shot::Shell);
    w.count(shells().count() as u32);
    for p in shells() {
        w.count(p.by);
        w.count(p.team);
        write_motion(w, from, p.r, p.v);
        w.short(p.left, TIME);
    }
    w.count(f.harmed.len() as u32);
    for h in &f.harmed {
        w.count(h.id - VESSELS);
        w.short(h.hull, UNIT);
    }
    w.count(f.decoys.len() as u32);
    for d in &f.decoys {
        w.count(d.id);
        w.count(d.by);
        write_motion(w, from, d.r, d.v);
        w.short(d.left, TIME);
    }
}

fn read_things(rd: &mut Reader, from: (Vec3, Vec3), f: &mut combat::State) -> Option<()> {
    for _ in 0..rd.count()? {
        let (id, by, team, after) = (rd.count()?, rd.count()?, rd.count()?, rd.count()?);
        let (r, v) = read_motion(rd, from)?;
        let nose = rd.short3(UNIT)?;
        let (age, push, fuel) = (rd.short(TIME)?, rd.short(PUSH)?, rd.short(FUEL)?);
        let (b, target) = (rd.byte()?, rd.count()?);
        f.missiles.push(Missile {
            id,
            by,
            team,
            kind: pick(&KINDS, b >> 4)?,
            r,
            v,
            nose,
            push,
            fuel,
            age,
            after,
            lock: match b & 15 {
                0 => Lock::Ship(target),
                1 => Lock::Drone(target),
                2 => Lock::Decoy(target),
                _ => Lock::Lost,
            },
        });
    }
    for _ in 0..rd.count()? {
        let (id, after) = (rd.count()?, rd.count()?);
        let (r, v) = read_motion(rd, from)?;
        f.drones.push(Drone {
            id,
            after,
            r,
            v,
            nose: rd.short3(UNIT)?,
            armour: rd.short(UNIT)?,
            away: 0.0,
            aside: Vec3::ZERO,
            gun: 0.0,
            was: (r, v),
        });
    }
    for _ in 0..rd.count()? {
        let (by, team) = (rd.count()?, rd.count()?);
        let (r, v) = read_motion(rd, from)?;
        f.rounds.push(Round {
            by,
            team,
            shot: Shot::Shell,
            many: 1,
            grow: 0.0,
            age: 0.0,
            r,
            v,
            left: rd.short(TIME)?,
            clear: 0.0,
        });
    }
    for _ in 0..rd.count()? {
        f.harmed.push(Harmed {
            id: VESSELS.checked_add(rd.count()?)?,
            hull: rd.short(UNIT)?,
            since: f.time(),
        });
    }
    for _ in 0..rd.count()? {
        let (id, by) = (rd.count()?, rd.count()?);
        let (r, v) = read_motion(rd, from)?;
        f.decoys.push(Decoy {
            id,
            by,
            r,
            v,
            left: rd.short(TIME)?,
            was: (r, v),
        });
    }
    Some(())
}

/// What a player's packet says about their own steps.
#[derive(Clone, Copy, Debug, Default)]
pub struct Progress {
    /// See [`Snapshot::done`].
    pub done: u32,
    /// See [`Snapshot::waiting`].
    pub waiting: u32,
    /// See [`Snapshot::missed`].
    pub missed: u8,
}

/// Whether the player of ship `me` gets to know about ship `i`. Everybody sees everybody for
/// now; here the sensors of the game come in.
fn seen(_arena: &Arena, _me: usize, _i: usize) -> bool {
    true
}

/// The world for the player of ship `me`, as bytes.
#[must_use]
pub fn snapshot(a: &Arena, me: usize, p: Progress, heard: (&[News], &[GunShot])) -> Vec<u8> {
    let (news, shots) = heard;
    let s = &a.world;
    let mut w = Writer::default();
    w.byte(3);
    w.count(p.done);
    w.count(p.waiting);
    w.byte(p.missed);
    w.count(a.wave);
    w.short(a.pause, PUSH);
    w.short(a.seats[me].back, PUSH);
    w.count(s.fight.steps);
    w.exact(s.time.0);
    w.exact(s.traffic.map_or(f64::NAN, |t| t.0));
    w.byte(u8::from(s.universe.is_some()));
    if let Some(began) = s.universe {
        w.exact(began.0);
    }
    w.count(s.parked.len() as u32);
    for p in &s.parked {
        w.byte(write_port(p.port) | place(&Class::ALL, &p.class) << 4);
    }
    let own = &s.fight.crafts[me];
    w.byte(u8::from(s.fight.expected()));
    write_own(&mut w, own, &s.flights[me]);
    let passage = s.flights[me].passage.as_ref();
    w.byte(u8::from(passage.is_some()));
    if let Some(course) = passage {
        write_passage(&mut w, &course.passage);
    }
    let from = (own.ship.r, own.ship.v);
    let others = || (0..a.seats.len()).filter(|&i| i != me && seen(a, me, i));
    w.count(others().count() as u32);
    for i in others() {
        write_other(&mut w, from, &s.fight.crafts[i], &s.flights[i]);
    }
    write_things(&mut w, from, &s.fight);
    write_folk(&mut w, s, me, shots);
    w.count(news.len() as u32);
    for n in news {
        w.byte(place(&HAPPENINGS, &n.what) | u8::from(matches!(n.at, Place::Ship(..))) << 7);
        w.count(n.to);
        w.count(n.by);
        match n.at {
            Place::Ship(id, r) => {
                w.count(id);
                w.long3(r, LENGTH);
            }
            Place::Station(body, r) => {
                w.byte(place(&Body::ALL, &body));
                w.long3(r, LENGTH);
            }
        }
    }
    w.0
}

fn read_snapshot(rd: &mut Reader) -> Option<Snapshot> {
    let (done, waiting, missed) = (rd.count()?, rd.count()?, rd.byte()?);
    let (wave, pause, back) = (rd.count()?, rd.short(PUSH)?, rd.short(PUSH)?);
    let mut world = State::empty(0);
    world.fight.steps = rd.count()?;
    world.time = Seconds(rd.exact()?);
    let traffic = rd.exact()?;
    if !traffic.is_nan() {
        world.open(Seconds(traffic));
    }
    world.harbours = true;
    world.fight.mirror = true;
    world.fight.reload = sim::arena::RELOAD;
    if rd.byte()? != 0 {
        let began = Et(rd.exact()?);
        world.universe = Some(began);
        world.date = began;
        world.fight.reload = Seconds(f64::INFINITY);
    }
    for _ in 0..rd.count()? {
        let b = rd.byte()?;
        world.parked.push(Parked {
            class: pick(&Class::ALL, b >> 4)?,
            port: read_port(b & 15)?,
            own: false,
        });
    }
    let expected = rd.byte()? != 0;
    let (own, flight) = read_own(rd)?;
    let passage = match rd.byte()? {
        0 => None,
        _ => Some(read_passage(rd)?),
    };
    world.own = own.id;
    if expected {
        world.fight.expect(own.id);
    }
    let from = (own.ship.r, own.ship.v);
    world.fight.crafts.push(own);
    world.flights.push(flight);
    for _ in 0..rd.count()? {
        let (c, f) = read_other(rd, from)?;
        world.fight.crafts.push(c);
        world.flights.push(f);
    }
    read_things(rd, from, &mut world.fight)?;
    let shots = read_folk(rd, &mut world)?;
    let mut news = Vec::new();
    for _ in 0..rd.count()? {
        let b = rd.byte()?;
        let (to, by) = (rd.count()?, rd.count()?);
        news.push(News {
            what: pick(&HAPPENINGS, b & 127)?,
            at: if b & 128 == 0 {
                Place::Station(pick(&Body::ALL, rd.byte()?)?, rd.long3(LENGTH)?)
            } else {
                Place::Ship(rd.count()?, rd.long3(LENGTH)?)
            },
            to,
            by,
        });
    }
    Some(Snapshot {
        done,
        waiting,
        missed,
        wave,
        pause,
        back,
        world,
        passage,
        news,
        shots,
    })
}

impl Tell {
    /// As bytes; a snapshot comes from [`snapshot`].
    #[must_use]
    pub fn encode(&self) -> Vec<u8> {
        let mut w = Writer::default();
        match self {
            Self::Welcome(id) => {
                w.byte(0);
                w.count(*id);
            }
            Self::Refused(why) => {
                w.byte(1);
                w.byte(place(&REFUSALS, why));
            }
            Self::Roster(x) => {
                w.byte(2);
                w.count(x.captain);
                write_setup(&mut w, x.setup);
                w.count(x.best);
                w.count(x.entries.len() as u32);
                for e in &x.entries {
                    w.count(e.id);
                    w.text(&e.name);
                    w.byte(place(&PILOTS, &e.pilot));
                    w.count(e.ships);
                    w.count(e.drones);
                    w.count(e.lost);
                    w.count(e.taken);
                    w.byte(e.look);
                }
                w.count(x.away.len() as u32);
                for a in &x.away {
                    w.text(&a.name);
                    w.byte(place(&Class::ALL, &a.class));
                    w.byte(a.port.map_or(0, |p| 1 + write_port(p)));
                    w.exact(a.seen.0);
                }
            }
            Self::Snapshot(_) => {}
            Self::Business(b) => {
                w.byte(4);
                w.page(&crate::ledger::write(b));
            }
            Self::Wear(x) => {
                w.byte(5);
                w.byte(x.anew.into());
                w.count(x.ships.len() as u32);
                for (id, scars) in &x.ships {
                    w.count(*id);
                    w.count(scars.len() as u32);
                    scars.iter().for_each(|s| write_scar(&mut w, s, fine(*id)));
                }
            }
        }
        w.0
    }

    /// From bytes; `None` for anything that is no message.
    #[must_use]
    pub fn decode(bytes: &[u8]) -> Option<Self> {
        let r = &mut Reader(bytes);
        Some(match r.byte()? {
            0 => Self::Welcome(r.count()?),
            1 => Self::Refused(pick(&REFUSALS, r.byte()?)?),
            2 => {
                let (captain, setup, best) = (r.count()?, read_setup(r)?, r.count()?);
                let mut entries = Vec::new();
                for _ in 0..r.count()? {
                    entries.push(Entry {
                        id: r.count()?,
                        name: r.text()?,
                        pilot: pick(&PILOTS, r.byte()?)?,
                        ships: r.count()?,
                        drones: r.count()?,
                        lost: r.count()?,
                        taken: r.count()?,
                        look: r.byte()?,
                    });
                }
                let mut away = Vec::new();
                for _ in 0..r.count()? {
                    away.push(Absent {
                        name: r.text()?,
                        class: pick(&Class::ALL, r.byte()?)?,
                        port: match r.byte()? {
                            0 => None,
                            n => Some(read_port(n - 1)?),
                        },
                        seen: Et(r.exact()?),
                    });
                }
                Self::Roster(Roster {
                    entries,
                    captain,
                    setup,
                    best,
                    away,
                })
            }
            3 => Self::Snapshot(Box::new(read_snapshot(r)?)),
            4 => Self::Business(Box::new(crate::ledger::read(&r.page()?, Et(0.0)))),
            5 => {
                let anew = r.byte()? != 0;
                let mut ships = Vec::new();
                for _ in 0..r.count()? {
                    let (id, many) = (r.count()?, r.count()?);
                    let scars: Option<Vec<Scar>> =
                        (0..many).map(|_| read_scar(r, fine(id))).collect();
                    ships.push((id, scars?));
                }
                Self::Wear(Scars { anew, ships })
            }
            _ => return None,
        })
    }
}
