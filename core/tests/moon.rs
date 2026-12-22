//! Moon after Meeus ch. 47 (AP-12a): book example and golden test against JPL Horizons.
//!
//! Golden data: tests/golden/horizons_moon.csv (Moon relative to the Earth's centre, ICRF,
//! TDB, 2000-2050, step 6 d), created by `tools/fetch_horizons.py --moon`. Skipped without
//! the file unless `SIM_REQUIRE_GOLDEN` is set (as in CI).

mod common;

use std::path::PathBuf;

use common::assert_near;
use sim::constants::RAD_TO_DEG;
use sim::moon;
use sim::time::jd_tdb_to_et;
use sim::{Et, Vec3};

/// Meeus example 47.a: 1992 April 12, 0h TD (JDE 2448724.5).
/// Book results: λ = 133.162655°, β = −3.229126°, Δ = 368409.7 km.
#[test]
fn meeus_example_47a() {
    let m = moon::ecliptic_of_date(jd_tdb_to_et(2_448_724.5));
    assert_near(m.longitude.0 * RAD_TO_DEG, 133.162_655, 2e-6);
    assert_near(m.latitude.0 * RAD_TO_DEG, -3.229_126, 2e-6);
    assert_near(m.distance / 1e3, 368_409.7, 0.1);
}

/// At J2000 the precession rotation is the identity.
#[test]
fn precession_is_identity_at_j2000() {
    let v = Vec3::new(1.0, 2.0, 3.0);
    let w = moon::ecliptic_of_date_to_j2000(v, Et(0.0));
    assert_near(w.x, 1.0, 1e-15);
    assert_near(w.y, 2.0, 1e-15);
    assert_near(w.z, 3.0, 1e-15);
}

/// One century after J2000 the equinox has moved by the general precession in longitude
/// p = 5029.0966" + 1.11113" ≈ 1.397° (Meeus eq. 21.5): a point at longitude 0 of date lies
/// at about −1.397° + (small node term) in J2000 coordinates.
#[test]
fn precession_moves_longitude_by_about_1_4_deg_per_century() {
    let et = Et(36_525.0 * 86_400.0);
    let w = moon::ecliptic_of_date_to_j2000(Vec3::new(1.0, 0.0, 0.0), et);
    let lon = libm::atan2(w.y, w.x) * RAD_TO_DEG;
    // Expected from eq. 21.5 inverted: the change of longitude is −p plus a term of order
    // η·sin(Π) ≈ 47" · 0.09 rad ≈ 0.001° -> within 0.01° of −1.397°.
    assert_near(lon, -1.397, 0.01);
}

#[test]
fn velocity_is_about_one_km_per_s() {
    // Mean orbital speed of the Moon: 2π · 384400 km / 27.32 d ≈ 1.023 km/s (±6 % from
    // the eccentricity 0.055).
    let s = moon::geocentric_state(Et(800_000_000.0));
    assert!((0.95e3..1.1e3).contains(&s.v.norm()), "{}", s.v.norm());
}

fn golden_path() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../tests/golden/horizons_moon.csv")
}

/// Tolerances: Jojo agreed on 22.12.2026 to about 30" and 50 km, to be tightened after the
/// first comparison. 2000-2050 against Horizons (3044 rows) the worst cases are 14.3"
/// direction, 11.3 km distance and 0.14 m/s velocity, consistent with Meeus' ~10" in
/// longitude and ~4" in latitude (10" at 384,000 km ≈ 19 km). The limits keep about 40 %
/// margin above these values.
#[test]
fn moon_matches_horizons() {
    let path = golden_path();
    let Ok(text) = std::fs::read_to_string(&path) else {
        assert!(
            std::env::var_os("SIM_REQUIRE_GOLDEN").is_none(),
            "golden data missing: {}",
            path.display()
        );
        eprintln!("[SKIP] no golden data; run tools/fetch_horizons.py --moon");
        return;
    };
    const TOL_DIRECTION_ARCSEC: f64 = 20.0;
    const TOL_DISTANCE_KM: f64 = 15.0;
    const TOL_SPEED_M_PER_S: f64 = 0.3;

    let (mut worst_dir, mut worst_dist, mut worst_v) = (0.0_f64, 0.0_f64, 0.0_f64);
    let mut rows = 0;
    for line in text.lines().skip(1) {
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let v: Vec<f64> = line
            .split(',')
            .take(8)
            .map(|f| f.trim().parse().expect("number in golden CSV"))
            .collect();
        let et = jd_tdb_to_et(v[1]);
        let r_ref = Vec3::new(v[2], v[3], v[4]) * 1e3;
        let v_ref = Vec3::new(v[5], v[6], v[7]) * 1e3;
        let s = moon::geocentric_state(et);
        let cos = s.r.dot(r_ref) / (s.r.norm() * r_ref.norm());
        let dir = libm::acos(cos.min(1.0)) * RAD_TO_DEG * 3600.0;
        let dist = (s.r.norm() - r_ref.norm()).abs() / 1e3;
        let dv = (s.v - v_ref).norm();
        worst_dir = worst_dir.max(dir);
        worst_dist = worst_dist.max(dist);
        worst_v = worst_v.max(dv);
        rows += 1;
    }
    println!(
        "  Moon vs Horizons ({rows} rows): worst direction {worst_dir:.2}\", distance \
         {worst_dist:.2} km, velocity {worst_v:.3} m/s"
    );
    assert!(rows > 3000, "too few rows: {rows}");
    assert!(worst_dir < TOL_DIRECTION_ARCSEC, "direction {worst_dir}\"");
    assert!(worst_dist < TOL_DISTANCE_KM, "distance {worst_dist} km");
    assert!(worst_v < TOL_SPEED_M_PER_S, "velocity {worst_v} m/s");
}
