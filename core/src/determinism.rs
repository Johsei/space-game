//! Reference scenario for the cross-platform determinism check.
//!
//! Ephemeris states, planner results and a Chebyshev fit over fixed inputs. Its fingerprint
//! must be the same on every platform the core runs on: native (`core/tests/determinism.rs`
//! on Linux, macOS, Windows), wasm32 in Node (`bindings/sim-ffi`, AP-06a) and later iOS
//! (AP-06b). This is not a physics reference: it only detects that a platform computes
//! different bits. The first part is the scenario of the former C++ `test_determinism.cpp`;
//! AP-12 added the Moon, the places of the Earth region, a voyage and a replayed game.

use crate::chebyshev::fit_segment;
use crate::ephemeris::{AnalyticEphemeris, Body, Ephemeris};
use crate::game::crew::START_CREDITS;
use crate::game::offers::OfferKind;
use crate::game::orders::{Reaction, StandingOrders};
use crate::game::{Command, Entry, NewGame, replay};
use crate::moon;
use crate::planner::plan_fixed_arrival;
use crate::region::Place;
use crate::time::{UtcDateTime, utc_to_et};
use crate::traffic::Traffic;
use crate::units::{MetersPerSecond, MetersPerSecondSquared, Seconds};
use crate::voyage::{VoyageSpec, plan_voyage};

/// Fingerprint of [`scenario`] on the reference platform (x86_64 Linux, AP-00b, extended in
/// AP-12, voyages under gravity since AP-04, events from files and traffic since AP-09).
/// Changes together with [`crate::game::RULES_VERSION`], a test holds the pair.
///
/// Must be updated deliberately whenever the scenario, the algorithms or the `libm` version
/// change.
pub const REFERENCE_FINGERPRINT: u64 = 10_271_302_551_475_694_713;

/// Number of values [`scenario`] returns.
pub const SCENARIO_LEN: usize = 200 * (3 * 6 + 3) + 13 + REGION_LEN;

/// Values of the AP-12 part: 50 Moon states, 4 places × 10 states, 20 ship fixes, 3 legs ×
/// (6 samples × 8 values + up to 3 contract pays, padded to 52), 2 halves of the hash over the event files, 9 ships × 6.
const REGION_LEN: usize = 50 * 6 + 4 * 10 * 6 + 20 * 6 + 3 * 52 + 2 + 9 * 6;

/// All outputs of the scenario as one vector of numbers.
///
/// # Panics
/// Never: all times lie inside the validity span of the analytic ephemeris (2026-2027).
#[must_use]
pub fn scenario() -> Vec<f64> {
    let mut out = Vec::with_capacity(SCENARIO_LEN);
    let eph = AnalyticEphemeris;
    let start = utc_to_et(&UtcDateTime::new(2026, 10, 13, 19, 30, 0.0));
    for i in 0..200 {
        let et = start + Seconds(f64::from(i) * 3_600.0 * 7.3);
        for b in [Body::EarthMoonBarycenter, Body::Mars, Body::Jupiter] {
            let s = eph.state(b, et).expect("inside 1800-2050");
            out.extend([s.r.x, s.r.y, s.r.z, s.v.x, s.v.y, s.v.z]);
        }
        let mars = eph
            .state(Body::Mars, et + Seconds(3.0 * 86_400.0))
            .expect("valid");
        let earth = eph.state(Body::EarthMoonBarycenter, et).expect("valid");
        let d = earth.distance_to(&mars);
        let a = MetersPerSecondSquared(crate::constants::G0 * (1.0 + f64::from(i % 3)));
        // Infeasible plans contribute the default profile (zeros, mass ratio 1), as in C++.
        let p = plan_fixed_arrival(
            d,
            Seconds(3.0 * 86_400.0),
            a,
            Some(MetersPerSecond(2_000e3)),
        )
        .unwrap_or_default();
        out.extend([p.delta_v.0, p.burn_time.0, p.mass_ratio]);
    }
    let seg = fit_segment(
        |t| eph.state(Body::Mars, t).expect("valid").r,
        start,
        start + Seconds(32.0 * 86_400.0),
        12,
    );
    out.extend(&seg.cx);
    region_scenario(start, &mut out);
    out
}

/// AP-12: Moon, places, a voyage and a game with an event, all from `start`.
fn region_scenario(start: crate::units::Et, out: &mut Vec<f64>) {
    let push = |out: &mut Vec<f64>, s: crate::vec3::StateVector| {
        out.extend([s.r.x, s.r.y, s.r.z, s.v.x, s.v.y, s.v.z]);
    };
    for i in 0..50 {
        push(
            out,
            moon::geocentric_state(start + Seconds(f64::from(i) * 3_600.0 * 13.7)),
        );
    }
    for place in Place::ALL {
        for i in 0..10 {
            push(out, place.state(start + Seconds(f64::from(i) * 977.0)));
        }
    }
    let v = plan_voyage(
        Place::Hochwacht,
        Place::Selene,
        start,
        VoyageSpec::Fastest {
            acceleration: MetersPerSecondSquared(crate::constants::G0 * 0.1),
        },
        Some(MetersPerSecond(2_000e3)),
    )
    .expect("feasible");
    for i in 0..20 {
        push(
            out,
            v.fix(start + v.profile.duration * (f64::from(i) / 19.0))
                .state,
        );
    }
    let g = NewGame {
        seed: 20_270_220,
        ship_name: String::from("Determinism"),
        start,
        home: Place::Ankerring,
        credits: START_CREDITS,
    };
    let mut entries = Vec::new();
    let mut state = replay(&g, &entries, start).expect("empty log");
    for leg in 0..3 {
        let c = state.board[0].clone();
        let at = state.now + Seconds(60.0);
        if leg == 1 {
            entries.push(Entry {
                at,
                command: Command::SetOrders {
                    orders: StandingOrders {
                        reactions: [Reaction::Bold; 5],
                        ..StandingOrders::default()
                    },
                },
            });
        }
        entries.push(Entry {
            at,
            command: Command::Accept { contract: c.id },
        });
        let offer = [OfferKind::Fast, OfferKind::Economical, OfferKind::Gentle][leg];
        entries.push(Entry {
            at,
            command: Command::Depart {
                destination: c.destination,
                offer,
            },
        });
        let underway = replay(&g, &entries, at).unwrap_or_else(|_| {
            // Infeasible offer for this job: fall back to the gentle one.
            entries.pop();
            entries.push(Entry {
                at,
                command: Command::Depart {
                    destination: c.destination,
                    offer: OfferKind::Gentle,
                },
            });
            replay(&g, &entries, at).expect("gentle is feasible")
        });
        let arrive = underway.arrival().expect("underway");
        let mut values = Vec::with_capacity(52);
        for k in 0..6 {
            let s = replay(&g, &entries, at + (arrive - at) * (f64::from(k) / 5.0)).expect("valid");
            let f = s.fix().state;
            values.extend([f.r.x, f.r.y, f.r.z, s.credits, s.ship.reaction_mass.0]);
            values.extend(s.crew.iter().map(|c| c.strain));
        }
        state = replay(&g, &entries, arrive + Seconds(1.0)).expect("valid");
        values.extend(state.board.iter().map(|c| c.pay));
        values.resize(52, 0.0);
        out.extend(values);
    }
    // Numbers of the event files: a change of content is a change of the rules.
    let mut content = Vec::new();
    for e in &state.catalogue.events {
        content.extend([e.window.0, e.default as f64, e.bold as f64]);
        for o in &e.options {
            let t = o.total();
            content.extend([t.credits.0, t.credits.1, t.reaction_mass.0, o.delay.0]);
            content.extend(t.strain);
            content.extend(o.outcomes.iter().map(|x| f64::from(x.weight)));
        }
    }
    let hash = fingerprint(&content);
    out.extend([(hash >> 32) as f64, (hash & 0xffff_ffff) as f64]);
    // A silent ship is not always seen: pad to all nine.
    let len = out.len() + 9 * 6;
    let home = Place::Hochwacht.state(start).r;
    for c in Traffic::around(1, start).seen_from(home, start) {
        push(out, c.state);
    }
    out.resize(len, 0.0);
}

/// FNV-1a 64 over the bit patterns of all numbers: one value that changes if any bit does.
#[must_use]
pub fn fingerprint(values: &[f64]) -> u64 {
    values
        .iter()
        .flat_map(|v| v.to_bits().to_le_bytes())
        .fold(0xcbf2_9ce4_8422_2325_u64, |h, byte| {
            (h ^ u64::from(byte)).wrapping_mul(0x0000_0100_0000_01b3)
        })
}

/// Fingerprint of [`scenario`] on this platform. Compare with [`REFERENCE_FINGERPRINT`].
#[must_use]
pub fn scenario_fingerprint() -> u64 {
    fingerprint(&scenario())
}
