//! Seeded pseudo-random numbers (SplitMix64, Steele, Lea, Flood 2014).
//!
//! The core never uses unseeded randomness (CLAUDE.md). Every generator is created from an
//! explicit seed and a tag that names its purpose, so independent streams (contract board,
//! events, ...) do not shift each other when one of them draws more numbers.

/// SplitMix64 generator. Small, fast, passes BigCrush, identical on every platform.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct Rng {
    state: u64,
}

/// One SplitMix64 output step on `z`.
const fn mix(mut z: u64) -> u64 {
    z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    z ^ (z >> 31)
}

const fn share(bits: u64) -> f64 {
    (bits >> 11) as f64 * (1.0 / (1_u64 << 53) as f64)
}

/// The next state of a generator and its number in [0, 1), for what is made up when the core is compiled.
pub(crate) const fn toss(state: u64) -> (u64, f64) {
    let next = state.wrapping_add(GAMMA);
    (next, share(mix(next)))
}

const GAMMA: u64 = 0x9e37_79b9_7f4a_7c15;

impl Rng {
    /// Generator for `seed` and a sequence of tags (purpose, index, ...).
    #[must_use]
    pub fn new(seed: u64, tags: &[u64]) -> Self {
        let state = tags.iter().fold(mix(seed.wrapping_add(GAMMA)), |s, &t| {
            mix(s ^ mix(t.wrapping_add(GAMMA)))
        });
        Self { state }
    }

    /// Next 64 random bits.
    pub fn next_u64(&mut self) -> u64 {
        self.state = self.state.wrapping_add(GAMMA);
        mix(self.state)
    }

    /// Uniform in [0, 1) with 53 bits.
    pub fn next_f64(&mut self) -> f64 {
        share(self.next_u64())
    }

    /// Uniform in [lo, hi).
    pub fn range(&mut self, lo: f64, hi: f64) -> f64 {
        lo + (hi - lo) * self.next_f64()
    }

    /// A bell curve round 0 of width 1 (Box and Muller).
    pub fn gauss(&mut self) -> f64 {
        let u = 1.0 - self.next_f64();
        let turn = self.range(0.0, 2.0 * crate::constants::PI);
        (-2.0 * libm::log(u)).sqrt() * libm::cos(turn)
    }

    /// Uniform integer in [0, n), n > 0 (Lemire's multiply-shift; bias < 2⁻³² for small n).
    pub fn below(&mut self, n: u32) -> u32 {
        (((self.next_u64() >> 32) * u64::from(n)) >> 32) as u32
    }
}
