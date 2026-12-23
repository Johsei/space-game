//! Golden test: analytic ephemeris vs. JPL Horizons vectors.
//!
//! Data: tests/golden/horizons_planets.csv (repo root), created by tools/fetch_horizons.py.
//! Without the file the test is skipped (passes with a notice), unless the environment
//! variable `SIM_REQUIRE_GOLDEN` is set, as in CI: then a missing file is a failure.

use std::collections::BTreeMap;
use std::path::PathBuf;

use sim::constants::RAD_TO_DEG;
use sim::time::jd_tdb_to_et;
use sim::{AnalyticEphemeris, Body, Ephemeris, Vec3};

fn golden_path() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../tests/golden/horizons_planets.csv")
}

#[test]
fn analytic_ephemeris_within_table_1_accuracy_of_horizons() {
    let path = golden_path();
    let Ok(text) = std::fs::read_to_string(&path) else {
        assert!(
            std::env::var_os("SIM_REQUIRE_GOLDEN").is_none(),
            "golden data missing: {}",
            path.display()
        );
        eprintln!("[SKIP] no golden data; run tools/fetch_horizons.py");
        return;
    };

    // Heliocentric direction error (deg) and relative radius error.
    // JPL quotes nominal errors for Table 1 (1800-2050) in heliocentric longitude, latitude
    // and distance (ssd.jpl.nasa.gov/planets/approx_pos.html): longitude 15" Mercury,
    // 20" Venus, 20" EM barycentre, 40" Mars, 400" Jupiter, 600" Saturn, 50" Uranus,
    // 10" Neptune. These are nominal, not hard bounds: against Horizons 2000-2050 (step 73 d)
    // the worst cases are Jupiter 0.143 deg = 516" (2046-2049, near the end of validity)
    // and Saturn 0.155 deg = 558" (2005-2008). An independent reimplementation from the
    // published elements reproduces these values, so they are inherent to Table 1.
    // Jupiter 0.15 deg and Saturn 0.17 deg (~ the 600" nominal) cover them; decided by the
    // project owner on 28.11.2026 (docs/archiv/ARBEITSPAKETE.md, AP-02). In 2026-2031 Jupiter stays
    // below 0.05 deg and Saturn below 0.08 deg. Tolerances get tightened for
    // ChebyshevEphemeris in AP-03.
    let tolerance: BTreeMap<i32, (f64, f64)> = BTreeMap::from([
        (1, (0.02, 2e-4)),
        (2, (0.02, 2e-4)),
        (3, (0.02, 2e-4)),
        (4, (0.03, 3e-4)),
        (5, (0.15, 1e-3)),
        (6, (0.17, 2e-3)),
        (7, (0.10, 1e-3)),
        (8, (0.05, 1e-3)),
    ]);

    let eph = AnalyticEphemeris;
    let mut rows = 0;
    let mut failures = Vec::new();
    let mut worst_angle: BTreeMap<i32, f64> = BTreeMap::new();
    for line in text.lines().skip(1) {
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let v: Vec<f64> = line
            .split(',')
            .take(8)
            .map(|f| f.trim().parse().expect("number in golden CSV"))
            .collect();
        let id = v[0] as i32;
        let Some(&(tol_angle, tol_radius)) = tolerance.get(&id) else {
            continue;
        };
        let body = Body::from_naif_id(id).expect("planet");
        let et = jd_tdb_to_et(v[1]);
        let reference = Vec3::new(v[2] * 1e3, v[3] * 1e3, v[4] * 1e3);
        let got = eph.state(body, et).expect("inside 1800-2050").r;
        let cos_angle = got.dot(reference) / (got.norm() * reference.norm());
        let angle = libm::acos(cos_angle.min(1.0)) * RAD_TO_DEG;
        let radius = (got.norm() - reference.norm()).abs() / reference.norm();
        if !(angle < tol_angle && radius < tol_radius) {
            failures.push(format!(
                "body {id} JD {}: {angle:.4} deg, radius {radius:.2e}",
                v[1]
            ));
        }
        let w = worst_angle.entry(id).or_insert(0.0);
        *w = w.max(angle);
        rows += 1;
    }
    for (id, a) in &worst_angle {
        println!("  body {id}: worst heliocentric direction error {a:.4} deg");
    }
    assert!(rows > 0, "no rows in {}", path.display());
    assert!(
        failures.is_empty(),
        "{} failure(s):\n{}",
        failures.len(),
        failures.join("\n")
    );
}
