//! Determinism.
//!
//! 1. Same inputs give bit-identical outputs within one build (as in the C++ suite).
//! 2. New with the Rust core: the same scenario gives the same bits on every platform. The
//!    fingerprint below was computed on x86_64 Linux and checked on wasm32 (Node) when the
//!    core was ported (AP-00b). CI runs it on Linux, macOS (aarch64) and Windows. This is not
//!    a physics reference: it only detects that a platform computes different bits. It must be
//!    updated deliberately whenever the scenario, the algorithms or the libm version change.

mod common;

use common::scenario::{fingerprint, scenario};

#[test]
fn repeated_scenario_is_bit_identical() {
    let a = scenario();
    let b = scenario();
    assert_eq!(a.len(), b.len());
    assert!(a.iter().zip(&b).all(|(x, y)| x.to_bits() == y.to_bits()));
}

/// Fingerprint of `scenario()` on the reference platform.
const EXPECTED_FINGERPRINT: u64 = 16_745_672_089_484_082_538;

#[test]
fn scenario_is_bit_identical_across_platforms() {
    let values = scenario();
    assert_eq!(values.len(), 200 * (3 * 6 + 3) + 13);
    assert_eq!(
        fingerprint(&values),
        EXPECTED_FINGERPRINT,
        "this platform computes different bits than the reference (x86_64 Linux)"
    );
}
