//! Determinism.
//!
//! 1. Same inputs give bit-identical outputs within one build (as in the C++ suite).
//! 2. The same scenario gives the same bits on every platform. The reference fingerprint
//!    (`sim::determinism::REFERENCE_FINGERPRINT`) was computed on x86_64 Linux when the core
//!    was ported (AP-00b) and recomputed when AP-12 extended the scenario. CI checks it natively on Linux, macOS (aarch64) and Windows, and
//!    on wasm32 in Node through the bindings (AP-06a, `bindings/sim-ffi/tests/node`).

use sim::determinism::{REFERENCE_FINGERPRINT, SCENARIO_LEN, fingerprint, scenario};

#[test]
fn repeated_scenario_is_bit_identical() {
    let a = scenario();
    let b = scenario();
    assert_eq!(a.len(), b.len());
    assert!(a.iter().zip(&b).all(|(x, y)| x.to_bits() == y.to_bits()));
}

#[test]
fn scenario_is_bit_identical_across_platforms() {
    let values = scenario();
    assert_eq!(values.len(), SCENARIO_LEN);
    assert_eq!(
        fingerprint(&values),
        REFERENCE_FINGERPRINT,
        "this platform computes different bits than the reference (x86_64 Linux)"
    );
}
