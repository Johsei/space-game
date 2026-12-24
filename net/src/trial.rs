//! The docking task of the day as a list of inputs: whoever has the list can fly it again and
//! gets the same time to the step. So a time is never taken on trust.

use sim::pilot::STEP;
use sim::sortie::{Input, Phase};
use sim::trial::{LIMIT, allow, solved, task};

use crate::message::{read_input, rounded, write_input};
use crate::wire::{Reader, Writer};

/// Longest list, bytes. Five minutes with both sticks always in motion are about half of it.
pub const LONGEST: usize = 256 * 1024;
/// Bytes of one input.
const SIZE: usize = 18;
type Bytes = [u8; SIZE];

/// Writes down what a player does. Steps with the same input take no space.
#[derive(Clone, Debug)]
pub struct Tape {
    done: Writer,
    /// What comes next is written as the difference to this.
    before: Bytes,
    now: Bytes,
    times: u32,
    steps: u32,
}

impl Default for Tape {
    fn default() -> Self {
        let still = bytes(&Input::default());
        Self {
            done: Writer::default(),
            before: still,
            now: still,
            times: 0,
            steps: 0,
        }
    }
}

fn bytes(x: &Input) -> Bytes {
    let mut w = Writer::default();
    write_input(&mut w, x);
    let mut out = [0; SIZE];
    out.copy_from_slice(&w.0);
    out
}

/// Which pairs of bytes differ, and those pairs.
fn write_part(w: &mut Writer, before: &Bytes, now: &Bytes, times: u32) {
    let pairs = before.chunks(2).zip(now.chunks(2)).enumerate();
    let changed = pairs.filter(|(_, (a, b))| a != b);
    let mask = changed.clone().fold(0, |m, (i, _)| m | 1 << i);
    w.count(mask);
    for (_, (_, pair)) in changed {
        w.0.extend_from_slice(pair);
    }
    w.count(times);
}

impl Tape {
    /// Takes the input of one step and gives back what to calculate with: exactly this is on
    /// the tape.
    pub fn record(&mut self, input: Input) -> Input {
        let x = rounded(&allow(input));
        // Too long to count anyway
        if f64::from(self.steps) * STEP.0 > LIMIT.0 {
            return x;
        }
        let new = bytes(&x);
        if new != self.now {
            self.cut();
            self.now = new;
        }
        self.times += 1;
        self.steps += 1;
        x
    }

    fn cut(&mut self) {
        if self.times > 0 {
            write_part(&mut self.done, &self.before, &self.now, self.times);
            self.before = self.now;
            self.times = 0;
        }
    }

    /// Steps so far.
    #[must_use]
    pub fn steps(&self) -> u32 {
        self.steps
    }

    /// The whole list.
    #[must_use]
    pub fn finish(&self) -> Vec<u8> {
        let mut all = self.clone();
        all.cut();
        all.done.0
    }
}

/// Flies a tape again. The number of steps to the dock, `None` if it does not get there, goes
/// on afterwards, takes too long or makes no sense.
#[must_use]
pub fn replay(day: u32, tape: &[u8]) -> Option<u32> {
    if tape.len() > LONGEST {
        return None;
    }
    let most = (LIMIT.0 / STEP.0) as u32;
    let mut world = task(day);
    let mut r = Reader(tape);
    let mut now = bytes(&Input::default());
    let mut steps = 0_u32;
    while !r.0.is_empty() {
        let mask = r.count()?;
        if mask >> (SIZE / 2) != 0 {
            return None;
        }
        for i in 0..SIZE / 2 {
            if mask >> i & 1 == 1 {
                now[2 * i] = r.byte()?;
                now[2 * i + 1] = r.byte()?;
            }
        }
        let times = r.count()?;
        // Nobody can smuggle in what a player may not do.
        let input = allow(read_input(&mut Reader(&now))?);
        if times == 0 || times > most - steps {
            return None;
        }
        for _ in 0..times {
            if world.flights[0].phase != Phase::Free {
                return None;
            }
            world.step(&[input]);
            steps += 1;
        }
    }
    solved(day, &world).then_some(steps)
}
