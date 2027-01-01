//! A fight of several players near the Earth (E-041, E-043): who takes part, who flies which
//! ship, what happens after a loss, and the waves of the common fight.
//!
//! The rules are the same for everybody and for the computer opponents. Nobody loses anything
//! outside of the room.
//!
//! The universe (E-049, [`Mode::Universe`]) is the one that never ends: there nobody fights, and
//! every ship comes and goes with its [`Record`].

use crate::bots::{Skill, duel};
use crate::civil;
use crate::class::Class;
use crate::condition::{Crew, Gear};
use crate::helm::{Jets, Rules, Steering};
use crate::pilot::{Port, STEP, Station};
use crate::sortie::{Input, Parked, Phase, Pointing, Start, State, Watch};
use crate::time::et_to_unix;
use crate::units::{Et, Seconds};
use crate::universe::{Record, Whereabouts};
use crate::vec3::Vec3;
use crate::waves::{self, MENDED};

/// Most players in one room.
pub const SEATS: usize = 8;
/// Most computer opponents in [`Mode::Everyone`].
pub const MOST_BOTS: u32 = 5;
/// How long a lost ship stays out.
pub const BACK_AFTER: Seconds = Seconds(10.0);
pub use crate::waves::{BREAK, RELOAD};
/// In the universe at least so many of Carillon's berths stay free of ships whose players are
/// away.
const OPEN_BERTHS: usize = 3;
/// After this time the civil traffic of the universe is the same again: a week.
const TIMETABLE: f64 = 7.0 * 86_400.0;
/// Most ships in a room; the server's time is counted for so many.
const MOST_SHIPS: usize = SEATS + MOST_BOTS as usize;
/// Teams of [`Mode::Together`].
const PLAYERS: u32 = 1;
const ENEMIES: u32 = 2;

/// Who fights whom.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Mode {
    /// Everyone against everyone.
    #[default]
    Everyone,
    /// All players together against wave after wave.
    Together,
    /// In the universe: nobody fights, and what happens to a ship stays.
    Universe,
}

/// What the creator of a room chooses.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct Setup {
    /// Who fights whom.
    pub mode: Mode,
    /// Computer opponents in [`Mode::Everyone`], at most [`MOST_BOTS`].
    pub bots: u32,
    /// How good they are, in both modes.
    pub skill: Skill,
}

/// Who flies a ship.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Pilot {
    /// A player.
    Player,
    /// The ship's own computer, while the connection to the player is lost: it only defends.
    Computer,
    /// A computer opponent.
    Bot(Skill),
}

/// Something a player orders once.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Order {
    /// Open the latches.
    Undock,
    /// Choose the station to dock at.
    AimFor(Station),
    /// Ask a station for a port and head for it.
    Ask(Station),
    /// Fly another kind of ship: at once when docked at Carillon, else with the next one.
    Board(Class),
    /// Send a guided missile after this drone or ship.
    Launch(u32),
    /// Fill up and mend the ship; in the universe only.
    Refit,
    /// Bring the ship to a station at the Earth or at the Moon, for testing.
    Travel(Station),
    /// Leave for a station of the other body: when to ignite and to arrive, and the acceleration,
    /// m/s². In the universe only, see [`crate::passage`].
    Depart(Station, (Et, Et), f64),
    /// Stay after all, before the engine has ignited.
    CallOff,
    /// Get up from the helm.
    GetUp,
    /// Take the helm again, standing beside it.
    SitDown,
    /// To the own helm from wherever one is.
    ToHelm,
    /// The lift under one's feet, `true` for up.
    Ride(bool),
    /// The cab of the lift around one, to its stop of this number from the lowest.
    RideTo(u8),
    /// Get into the capsule on rails beside them, to this stop, see [`crate::rail`].
    GetIn(u8),
    /// What the crew is to wear.
    Dress(Gear),
    /// Something for the crew to bear more g.
    Dose,
    /// Ready to fight, or no longer; in the universe only, see [`State::arm`].
    Arm(bool),
    /// Over to this ship and through its hull: in a pod with some of the crew, or alone in a suit.
    GoOver(u32, bool),
}

/// Who flies a ship and how it goes. In the order of the ships in the world.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Seat {
    /// The number of the ship.
    pub id: u32,
    /// Who flies it.
    pub pilot: Pilot,
    /// The kind of ship it gets the next time.
    pub class: Class,
    /// Seconds until a lost ship is back; 0 while it flies.
    pub back: f64,
    /// Ships lost.
    pub lost: u32,
    /// Was the ship of a player whom somebody took it from: when it is lost it does not come back.
    pub extra: bool,
}

/// A room full of ships.
#[derive(Clone, Debug, PartialEq)]
pub struct Arena {
    /// Where they fly.
    pub world: State,
    /// What was chosen.
    pub setup: Setup,
    /// Who flies them.
    pub seats: Vec<Seat>,
    /// The wave that is on or was last, from 1; 0 before the first.
    pub wave: u32,
    /// Most waves held out in one go.
    pub best: u32,
    /// Seconds until the next wave, while none is on.
    pub pause: f64,
    /// Ships started so far; spreads the starting places.
    started: u32,
}

/// The input as far as the room allows it: the same thrusters and consumption for everybody,
/// each player steers as they like.
#[must_use]
pub fn fair(mut x: Input) -> Input {
    x.rules.jets = Jets::Agile;
    x.rules.engine_burn = 1.0;
    x.rules.jet_burn = 0.1;
    x
}

/// Carries out an order for ship `i`.
pub fn obey(world: &mut State, i: usize, order: Order) {
    let at_helm = world.flights[i].person.seated;
    match order {
        // From the helm only
        Order::Undock
        | Order::Launch(_)
        | Order::AimFor(_)
        | Order::Ask(_)
        | Order::Dose
        | Order::Depart(..)
        | Order::CallOff
            if !at_helm => {}
        Order::Undock => world.undock(i),
        Order::AimFor(station) => world.aim_for(i, station),
        Order::Ask(station) => world.ask(i, station),
        Order::Board(class) => world.board(i, class),
        Order::Launch(target) => world.launch(i, target),
        Order::Refit if world.universe.is_some() => world.refit(i),
        Order::Refit => {}
        Order::Travel(station) if world.universe.is_some() => world.travel(i, station),
        Order::Depart(goal, times, push) => world.depart(i, goal, times, push),
        Order::CallOff => world.call_off(i),
        // In a room that would be a way out of a fight.
        Order::Travel(_) => {}
        Order::GetUp => world.get_up(i),
        Order::SitDown => world.sit_down(i),
        Order::ToHelm => world.to_helm(i),
        Order::Ride(up) => world.ride(i, up),
        Order::RideTo(n) => world.ride_to(i, n),
        Order::GetIn(to) => world.get_in(i, to),
        Order::Dress(gear) => world.dress(i, gear),
        Order::Dose => world.dose(i),
        Order::Arm(on) => world.arm(i, on),
        Order::GoOver(target, pod) => world.go_over(i, target, pod),
    }
}

/// The sticks of ship `i` when nobody holds them.
fn let_go(world: &State, i: usize) -> Input {
    let rules = Rules {
        steering: Steering::Direct,
        stop_turning: true,
        ..world.fight.crafts[i].rules
    };
    let mut x = Input {
        rules,
        ..Input::default()
    };
    x.orders.pointing = Pointing::Free;
    x
}

/// What the ship's computer does with ship `i` as long as its player is away.
#[must_use]
pub fn alone(world: &State, i: usize) -> Input {
    world.unattended(i, world.fight.crafts[i].rules)
}

impl Arena {
    /// An empty room.
    #[must_use]
    pub fn new(seed: u32, setup: Setup) -> Self {
        let mut a = Self {
            world: State::empty(seed),
            setup,
            seats: Vec::new(),
            wave: 0,
            best: 0,
            pause: BREAK.0,
            started: 0,
        };
        a.world.harbours = true;
        a.world.fight.reload = RELOAD;
        a.world.open(civil::opening(seed));
        a.restart(setup);
        a
    }

    /// The universe at a date, with nobody in it yet. The civil traffic follows the calendar.
    #[must_use]
    pub fn universe(seed: u32, now: Et) -> Self {
        let mode = Mode::Universe;
        let mut a = Self::new(
            seed,
            Setup {
                mode,
                ..Setup::default()
            },
        );
        a.world.universe = Some(now);
        a.world.date = now;
        // What is fired is gone until the next port.
        a.world.fight.reload = Seconds(f64::INFINITY);
        a.world
            .open(Seconds(libm::fmod(et_to_unix(now).0, TIMETABLE)));
        a
    }

    /// Brings a player's ship into the universe as it was kept; answers its number.
    pub fn bring(&mut self, record: &Record) -> u32 {
        let id = self.enter(Pilot::Player, record.class);
        let i = self.seats.len() - 1;
        self.world.resume(i, record);
        self.seats[i].lost = record.lost;
        id
    }

    /// Shows the ships of players who are away in their berths at Carillon, the first ones as
    /// long as there is room, and answers where each of them lies: for everybody who is there and
    /// for whoever comes next a berth stays free, and at least [`OPEN_BERTHS`]. The others are in
    /// the hangar, out of sight. So are those at stations with a single port, which would be
    /// blocked for everybody else.
    pub fn park(&mut self, away: &[Record]) -> Vec<Option<Port>> {
        self.world.parked.clear();
        let taken = (self.seats.len() + 1).max(OPEN_BERTHS);
        let mut room = usize::from(Station::Carillon.berths()).saturating_sub(taken);
        let mut lie = |r: &Record| {
            let Whereabouts::Docked(port) = r.place else {
                return None;
            };
            if room == 0 || port.station != Station::Carillon {
                return None;
            }
            let port = self.world.free_port(usize::MAX, port)?;
            self.world.parked.push(Parked {
                class: r.class,
                port,
                own: false,
            });
            room -= 1;
            Some(port)
        };
        away.iter().map(&mut lie).collect()
    }

    /// The state of a ship of the universe, to keep.
    #[must_use]
    pub fn record(&self, id: u32) -> Option<Record> {
        let i = self.index(id)?;
        let lost = self.seats[i].lost;
        self.world.record(i).map(|r| Record { lost, ..r })
    }

    /// Starts all over with the same players.
    pub fn restart(&mut self, setup: Setup) {
        self.setup = Setup {
            bots: setup.bots.min(MOST_BOTS),
            ..setup
        };
        for s in self.seats.clone() {
            if matches!(s.pilot, Pilot::Bot(_)) {
                self.leave(s.id);
            }
        }
        self.clear();
        self.world.guards = self.setup.skill;
        (self.wave, self.best, self.pause) = (0, 0, BREAK.0);
        for i in 0..self.seats.len() {
            self.world.fight.crafts[i].team = self.team(self.seats[i].id);
            self.world.fight.crafts[i].tally = Default::default();
            self.seats[i].lost = 0;
            self.start(i);
        }
        if self.setup.mode == Mode::Everyone {
            for _ in 0..self.setup.bots {
                self.enter(Pilot::Bot(self.setup.skill), self.some_class());
            }
        }
    }

    /// Takes away everything that flies without a pilot.
    fn clear(&mut self) {
        let f = &mut self.world.fight;
        f.missiles.clear();
        f.drones.clear();
        f.rounds.clear();
        f.decoys.clear();
        f.call_off();
        self.world.boats.clear();
        self.world.folk.clear();
        self.world.crowds.clear();
    }

    fn team(&self, id: u32) -> u32 {
        match self.setup.mode {
            Mode::Everyone => id,
            Mode::Together | Mode::Universe => PLAYERS,
        }
    }

    /// Adds a ship; answers its number. A player's lies at Carillon's docks until they cast off.
    pub fn enter(&mut self, pilot: Pilot, class: Class) -> u32 {
        let berth = Start::Docked(self.world.guest_berth());
        let id = self.world.enter(0, class, berth);
        let bot = matches!(pilot, Pilot::Bot(_));
        let i = self.seats.len();
        self.seats.push(Seat {
            id,
            pilot,
            class,
            back: 0.0,
            lost: 0,
            extra: false,
        });
        self.world.fight.crafts[i].team = if bot && self.setup.mode == Mode::Together {
            ENEMIES
        } else {
            self.team(id)
        };
        self.world.flights[i].bot = bot;
        if bot {
            self.start(i);
        }
        id
    }

    /// A new ship: players start in the shelter of the station, in the universe at its docks,
    /// computer opponents where the fight is.
    fn start(&mut self, i: usize) {
        self.started += 1;
        let start = match self.seats[i].pilot {
            Pilot::Bot(_) => Start::Meeting(self.started),
            _ if self.setup.mode == Mode::Universe => Start::Docked(self.world.guest_berth()),
            _ => Start::Harbour(self.started),
        };
        self.world.fight.crafts[i].ship.class = self.seats[i].class;
        self.world.begin(i, start);
        self.seats[i].back = 0.0;
        if let Pilot::Bot(skill) = self.seats[i].pilot {
            self.world.fight.crafts[i].ship.crew = Crew::ready(skill.gear());
        }
    }

    /// Computer opponents fly all kinds in turn.
    fn some_class(&self) -> Class {
        Class::ALL[self.started as usize % 3]
    }

    /// Takes a ship out.
    pub fn leave(&mut self, id: u32) {
        self.world.leave(id);
        self.seats.retain(|s| s.id != id);
    }

    /// Place of a ship in the lists.
    #[must_use]
    pub fn index(&self, id: u32) -> Option<usize> {
        self.seats.iter().position(|s| s.id == id)
    }

    /// Hands a ship to somebody else.
    pub fn hand_over(&mut self, id: u32, pilot: Pilot) {
        if let Some(i) = self.index(id) {
            self.seats[i].pilot = pilot;
            if pilot != Pilot::Player {
                self.world.disarm(i);
            }
        }
    }

    /// Carries out the order of a player.
    pub fn obey(&mut self, id: u32, order: Order) {
        if let Some(i) = self.index(id) {
            if let Order::Board(class) = order {
                self.seats[i].class = class;
            }
            obey(&mut self.world, i, order);
            if self.setup.mode == Mode::Universe {
                // There it is the same ship until the change at Carillon.
                self.seats[i].class = self.world.fight.crafts[i].ship.class;
            }
        }
    }

    /// One step. A player without an input lets go of everything.
    pub fn step(&mut self, given: &[(u32, Input)]) {
        let mut inputs = Vec::with_capacity(self.seats.len());
        let middle = self.middle().0;
        let mut shots = Vec::new();
        let mut pods = Vec::new();
        for (i, s) in self.seats.iter().enumerate() {
            inputs.push(match s.pilot {
                Pilot::Player => {
                    let own = given.iter().find(|g| g.0 == s.id);
                    fair(own.map_or_else(|| let_go(&self.world, i), |g| g.1))
                }
                Pilot::Computer => {
                    self.world.flights[i].watch = Watch::Alone;
                    fair(alone(&self.world, i))
                }
                Pilot::Bot(skill) => {
                    let (x, shot) = if self.setup.mode == Mode::Together {
                        waves::attack(&self.world, i, skill, middle)
                    } else {
                        duel(&self.world, i, skill)
                    };
                    shots.extend(shot.map(|target| (i, target)));
                    // Never on board of somebody whose phone is off.
                    let there = |id: &u32| {
                        let mut all = self.seats.iter();
                        all.any(|s| s.id == *id && s.pilot == Pilot::Player)
                    };
                    let to = self.world.wants_to_board(i, skill).filter(there);
                    pods.extend(to.map(|to| (i, to)));
                    x
                }
            });
        }
        for (i, target) in shots {
            self.world.launch(i, target);
        }
        for (i, target) in pods {
            self.world.go_over(i, target, true);
        }
        self.world.step(&inputs);
        self.hand_out();
        self.come_back();
        if self.setup.mode == Mode::Together {
            self.waves();
        }
    }

    /// Whose ship was taken gets a new one; the old one fights on for the others, flown by its
    /// computer.
    fn hand_out(&mut self) {
        for i in 0..self.seats.len() {
            let s = self.seats[i];
            if !self.world.fight.crafts[i].prize || matches!(s.pilot, Pilot::Bot(_)) {
                continue;
            }
            // In a full room it is gone, and whoever took it is back on their own ship.
            if self.seats.len() < MOST_SHIPS {
                let id = self.world.split_off(i);
                self.seats.push(Seat {
                    id,
                    pilot: Pilot::Bot(self.setup.skill),
                    class: self.world.fight.crafts[i].ship.class,
                    back: 0.0,
                    lost: 0,
                    extra: true,
                });
            }
            self.seats[i].lost += 1;
            self.world.fight.crafts[i].team = self.team(s.id);
            self.start(i);
        }
    }

    /// Lost ships start again after a while.
    fn come_back(&mut self) {
        let mut gone = Vec::new();
        for i in 0..self.seats.len() {
            if !matches!(self.world.flights[i].phase, Phase::Lost(_)) {
                continue;
            }
            let bot = matches!(self.seats[i].pilot, Pilot::Bot(_));
            let over = self.seats[i].extra || (bot && self.setup.mode == Mode::Together);
            let s = &mut self.seats[i];
            if s.back <= 0.0 {
                s.lost += 1;
                s.back = BACK_AFTER.0;
            }
            s.back -= STEP.0;
            if s.back <= 0.0 {
                if over {
                    gone.push(s.id);
                } else {
                    // Whoever had taken it does not have it any more.
                    self.world.fight.crafts[i].team = self.team(self.seats[i].id);
                    self.start(i);
                }
            }
        }
        for id in gone {
            self.leave(id);
        }
    }

    /// Where the players fight and how that moves: the middle of those who are out, or else the
    /// meeting place.
    fn middle(&self) -> (Vec3, Vec3) {
        let mut sum = (Vec3::ZERO, Vec3::ZERO);
        let mut n = 0.0;
        for c in &self.world.fight.crafts {
            if c.team == PLAYERS && c.alive() && !c.shelter {
                sum = (sum.0 + c.ship.r, sum.1 + c.ship.v);
                n += 1.0;
            }
        }
        if n > 0.0 {
            (sum.0 / n, sum.1 / n)
        } else {
            (self.world.meeting(), Vec3::ZERO)
        }
    }

    fn players(&self) -> impl Iterator<Item = &Seat> {
        let bot = |s: &&Seat| !matches!(s.pilot, Pilot::Bot(_));
        self.seats.iter().filter(bot)
    }

    /// Sends the next wave, or starts all over once nobody is left.
    fn waves(&mut self) {
        if self.players().next().is_none() {
            return;
        }
        if self.pause <= 0.0 {
            if self.players().all(|s| s.back > 0.0) {
                // All lost at once.
                self.best = self.best.max(self.wave - 1);
                self.wave = 0;
                self.pause = BACK_AFTER.0 + BREAK.0;
                self.clear();
                let enemies: Vec<u32> = self
                    .seats
                    .iter()
                    .filter(|s| matches!(s.pilot, Pilot::Bot(_)))
                    .map(|s| s.id)
                    .collect();
                for id in enemies {
                    self.leave(id);
                }
            } else if waves::quiet(&self.world, PLAYERS) {
                self.best = self.best.max(self.wave);
                self.pause = BREAK.0;
                for c in &mut self.world.fight.crafts {
                    if c.team == PLAYERS && c.alive() {
                        c.mend(MENDED.0, MENDED.1);
                    }
                }
                for id in self.world.spare_prizes(PLAYERS, waves::MOST_PRIZES) {
                    self.leave(id);
                }
            }
            return;
        }
        self.pause -= STEP.0;
        // Nobody is attacked at the dock: it starts once somebody is out and about.
        let targets: Vec<u32> = (self.world.fight.crafts.iter())
            .filter(|c| c.team == PLAYERS && c.alive() && !c.shelter && !c.prize)
            .map(|c| c.id)
            .collect();
        if self.pause > 0.0 {
            return;
        }
        if targets.is_empty() {
            self.pause = STEP.0;
            return;
        }
        self.wave += 1;
        let players = u32::try_from(targets.len()).unwrap_or(1);
        let next = waves::wave(self.wave, players, self.setup.skill);
        for &id in &targets {
            self.world
                .fight
                .attack(id, &[(0.5, 0, next.drones), (5.0, next.missiles, 0)]);
        }
        let at = self.middle();
        let first = self.seats.len();
        for &(class, skill) in next.ships.iter().take(MOST_SHIPS.saturating_sub(first)) {
            self.enter(Pilot::Bot(skill), class);
        }
        let new: Vec<usize> = (first..self.seats.len()).collect();
        waves::arrive(&mut self.world, &new, at, self.wave, &next);
    }
}
