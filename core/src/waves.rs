//! Waves of attackers (E-063): what comes with which wave, from where, and what the crew mends in
//! between. Shared by the flight alone ([`Assault`]) and by the rooms ([`crate::arena`]).
//!
//! Drones open. From the second wave on real ships come, flown by [`crate::bots`] with the same
//! guns, missiles and rules as the player's. Every third wave brings one ship more; in between
//! the ships get bigger. All numbers are provisional.

use crate::bots::{self, Skill};
use crate::class::Class;
use crate::condition::Crew;
use crate::constants::PI;
use crate::pilot::{Attitude, STEP, Station};
use crate::rng::Rng;
use crate::sortie::{HARBOUR, Input, Phase, Start, State};
use crate::units::{Meters, Seconds};
use crate::vec3::Vec3;

/// Time between two waves.
pub const BREAK: Seconds = Seconds(15.0);
/// Time to load a guided missile or a decoy.
pub const RELOAD: Seconds = Seconds(12.0);
/// Most ships in a wave.
pub const MOST_SHIPS: usize = 6;
/// Ships arrive this far away: too far for guns, within reach of missiles.
pub const ARRIVAL: Meters = Meters(9_000.0);
/// Share of the hull the crew mends between two waves, and how many broken parts.
pub const MENDED: (f64, u32) = (0.5, 2);
/// Speed at which they come, m/s.
const COMING: f64 = 150.0;
/// Distance from one to the next, to the side and behind, m.
const FORMATION: f64 = 600.0;
/// See [`FORMATION`].
const DEPTH: f64 = 1_500.0;
/// A lost ship can be seen this long, s.
const WRECK: f64 = 10.0;
/// This far from the fight they turn back, m.
const LEASH: f64 = 25_000.0;
/// The team of the attackers in a flight alone; the player is in team 1.
const ENEMIES: u32 = 2;

/// What comes with a wave.
#[derive(Clone, Debug, PartialEq)]
pub struct Wave {
    /// The ships and how good their pilots are, the biggest first.
    pub ships: Vec<(Class, Skill)>,
    /// What is left of their hulls: raiders in patched-up ships at first, whole ones later.
    pub hull: f64,
    /// Missiles for each player, sent from far away by somebody who does not show up.
    pub missiles: u32,
    /// Drones for each player.
    pub drones: u32,
}

/// Wave `n`, from 1, for so many players.
#[must_use]
pub fn wave(n: u32, players: u32, skill: Skill) -> Wave {
    let level = match skill {
        Skill::Easy => 0,
        Skill::Medium => 1,
        Skill::Hard => 2,
    };
    if n < 2 {
        return Wave {
            ships: Vec::new(),
            hull: 1.0,
            missiles: 1 + level,
            drones: 2,
        };
    }
    // Three waves with as many ships, led by a Kestrel, a Heron and an Albatross.
    let (round, lead) = ((n - 2) / 3, ((n - 2) % 3) as usize);
    let count = (1 + round + players / 2).min(MOST_SHIPS as u32);
    let pilot = [Skill::Easy, Skill::Medium, Skill::Hard];
    let class = |k: u32| {
        if k == 0 {
            lead
        } else {
            // The more there are, the bigger the ones beside the leader, but never bigger.
            ((count.saturating_sub(1 + k) / 2) as usize).min(lead)
        }
    };
    // Two rounds later everybody has learnt something. Every other one flies worse.
    let good = |k: u32| (level / 2 + round / 2).saturating_sub(k % 2) as usize;
    Wave {
        ships: (0..count)
            .map(|k| (Class::ALL[class(k)], pilot[good(k).min(2)]))
            .collect(),
        hull: (0.3 + 0.12 * f64::from(level) + 0.1 * f64::from(round)).min(1.0),
        missiles: 0,
        drones: if lead == 0 && round > 0 {
            round.min(3)
        } else {
            0
        },
    }
}

fn unit(v: Vec3) -> Vec3 {
    v / v.norm().max(1e-9)
}

/// Lets the ships `new` (places in the lists) arrive at a fight round `(r, v)`: in formation from
/// one side, four and more from two sides, and never through a harbour.
pub(crate) fn arrive(world: &mut State, new: &[usize], (r, v): (Vec3, Vec3), n: u32, wave: &Wave) {
    let mut dice = Rng::new(u64::from(world.fight.steps), &[0x3A7E, u64::from(n)]);
    let sky = unit(r);
    let ahead = unit(v - sky * v.dot(sky));
    let side = ahead.cross(sky);
    let groups = if new.len() < 4 { 1 } else { 2 };
    let place = |k: usize, from: f64| {
        let (group, row) = ((k % groups) as f64, k / groups);
        let a = from + group * 1.9;
        let dir = ahead * libm::cos(a) + side * libm::sin(a) + sky * (0.12 - 0.24 * group);
        let dir = unit(dir);
        // The leader in front, the others behind it to its left and right.
        let step = row.div_ceil(2) as f64 * if row.is_multiple_of(2) { 1.0 } else { -1.0 };
        let off = sky.cross(dir) * (step * FORMATION) + dir * (row as f64 * DEPTH);
        (dir, r + dir * ARRIVAL.0 + off)
    };
    let clear = |from: f64| {
        (0..new.len()).all(|k| {
            let at = place(k, from).1;
            let far = |s: Station| (world.station(s).0 - at).norm();
            Station::ALL.into_iter().all(|s| far(s) > HARBOUR.0 * 1.8)
        })
    };
    let from = dice.range(0.0, 2.0 * PI);
    // Twelve directions to choose from; stations never close all of them.
    let from = (0..12)
        .map(|k| from + f64::from(k) * PI / 6.0)
        .find(|&a| clear(a))
        .unwrap_or(from);
    for (k, &i) in new.iter().enumerate() {
        let (dir, at) = place(k, from);
        let right = unit((-dir).cross(sky));
        let attitude = Attitude::with_axes(-dir, right.cross(-dir), right);
        world.appear(i, at, v - dir * COMING, attitude);
        world.fight.crafts[i].ship.hull = wave.hull;
    }
}

/// Nothing hostile is left for team `mine`.
pub(crate) fn quiet(world: &State, mine: u32) -> bool {
    let f = &world.fight;
    f.drones.is_empty()
        && !f.expected()
        && !f.missiles.iter().any(|m| m.team != mine)
        && !f.crafts.iter().any(|c| c.team != mine && c.alive())
}

/// What a pilot of a wave does with ship `i`; `middle` is where the fight is.
pub(crate) fn attack(world: &State, i: usize, skill: Skill, middle: Vec3) -> (Input, Option<u32>) {
    bots::duel_near(world, i, skill, middle, LEASH)
}

/// The waves of a flight alone, beside its [`State`]: ship 0 is the player's.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Assault {
    /// How good the attackers are.
    pub skill: Skill,
    /// The wave that is on or was last, from 1; 0 before the first.
    pub wave: u32,
    /// Waves held out.
    pub held: u32,
    /// Seconds until the next wave, while none is on.
    pub pause: f64,
    /// Number of each attacker, how good it is, and seconds since it was lost.
    pub pilots: Vec<(u32, Skill, f64)>,
}

impl Assault {
    /// Waves that begin in `first`; from now on there is war near the Earth.
    #[must_use]
    pub fn begin(world: &mut State, skill: Skill, first: Seconds) -> Self {
        world.war = true;
        world.harbours = true;
        world.fight.reload = RELOAD;
        Self {
            skill,
            pause: first.0,
            ..Self::default()
        }
    }

    /// One step of everything; `input` is the player's.
    pub fn step(&mut self, world: &mut State, input: Input) {
        let own = &world.fight.crafts[0];
        let middle = if own.shelter {
            world.meeting()
        } else {
            own.ship.r
        };
        let mut inputs = vec![input];
        let mut shots = Vec::new();
        for i in 1..world.fight.crafts.len() {
            let id = world.fight.crafts[i].id;
            let pilot = self.pilots.iter().find(|p| p.0 == id);
            let (x, shot) = pilot.map_or_else(Default::default, |p| attack(world, i, p.1, middle));
            shots.extend(shot.map(|target| (i, target)));
            inputs.push(x);
        }
        for (i, target) in shots {
            world.launch(i, target);
        }
        world.step(&inputs);
        self.clear_wrecks(world);
        self.go_on(world);
    }

    /// Takes lost ships out after a while.
    fn clear_wrecks(&mut self, world: &mut State) {
        self.pilots.retain_mut(|p| {
            let alive = world
                .fight
                .index(p.0)
                .is_some_and(|i| world.fight.crafts[i].alive());
            if !alive {
                p.2 += STEP.0;
            }
            if p.2 >= WRECK {
                world.leave(p.0);
            }
            p.2 < WRECK
        });
    }

    fn go_on(&mut self, world: &mut State) {
        let own = &world.fight.crafts[0];
        if !own.alive() || matches!(world.flights[0].phase, Phase::Lost(_)) {
            return;
        }
        let (mine, me) = (own.team, own.id);
        if self.pause <= 0.0 {
            if quiet(world, mine) {
                self.held = self.wave;
                self.pause = BREAK.0;
                world.fight.crafts[0].mend(MENDED.0, MENDED.1);
            }
            return;
        }
        self.pause -= STEP.0;
        if self.pause > 0.0 {
            return;
        }
        if world.fight.crafts[0].shelter {
            // Nobody is attacked in a harbour: they wait outside.
            self.pause = STEP.0;
            return;
        }
        self.wave += 1;
        let next = wave(self.wave, 1, self.skill);
        world
            .fight
            .attack(me, &[(0.5, 0, next.drones), (5.0, next.missiles, 0)]);
        let first = world.fight.crafts.len();
        for &(class, skill) in &next.ships {
            let id = world.enter(ENEMIES, class, Start::Meeting(0));
            let i = world.fight.crafts.len() - 1;
            world.fight.crafts[i].ship.crew = Crew::ready(skill.gear());
            self.pilots.push((id, skill, 0.0));
        }
        let new: Vec<usize> = (first..world.fight.crafts.len()).collect();
        let ship = &world.fight.crafts[0].ship;
        let at = (ship.r, ship.v);
        arrive(world, &new, at, self.wave, &next);
    }
}
