//! Golden test: Moon (Meeus 47) vs. JPL Horizons, Moon relative to the Earth's centre.
//!
//! Data: tests/golden/horizons_moon.csv (repo root), created by tools/fetch_horizons.py.
//! Skipped without the file unless `SIM_REQUIRE_GOLDEN` is set (as in CI).

use std::path::PathBuf;

use sim::Vec3;
use sim::constants::{PI, RAD_TO_DEG};
use sim::ephemeris::equatorial_to_ecliptic;
use sim::moon::moon_state;
use sim::time::jd_tdb_to_et;

fn golden_path() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../tests/golden/horizons_moon.csv")
}

/// Tolerances, from Meeus' stated accuracy of the series ("about 10\" in longitude and 4\" in
/// latitude", Astronomical Algorithms, ch. 47) with a margin of 20-25 %:
/// * longitude 12", latitude 5" (measured 2024-2034: 10.9" and 4.5", rms 3.0" and 1.0").
/// * distance 20 km: Meeus quotes no distance accuracy. The same relative accuracy as in
///   longitude, 10" = 4.8e-5 rad, at the apogee (405 500 km) gives 19.7 km (measured 10.1 km).
/// * velocity 0.3 m/s: not from Meeus (the velocity is a numerical derivative); measured
///   0.14 m/s, i.e. 1.4e-4 of the orbital speed. Guards against gross errors.
///
/// No single period dominates the residuals (largest fitted sine ~1 km, ~0.9"), as expected
/// from many small omitted terms; a typo in the tables would show up as one strong period.
const TOL_LONGITUDE_ARCSEC: f64 = 12.0;
const TOL_LATITUDE_ARCSEC: f64 = 5.0;
const TOL_DISTANCE_M: f64 = 20_000.0;
const TOL_VELOCITY_M_PER_S: f64 = 0.3;

/// Longitude, latitude (rad) and distance in the ecliptic frame of J2000.
fn spherical(v: Vec3) -> (f64, f64, f64) {
    let e = equatorial_to_ecliptic(v);
    let r = e.norm();
    (libm::atan2(e.y, e.x), libm::asin(e.z / r), r)
}

#[test]
fn moon_within_meeus_accuracy_of_horizons() {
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
    let arcsec = RAD_TO_DEG * 3600.0;
    let mut worst = [0.0_f64; 4];
    let mut rows = 0;
    let mut failures = Vec::new();
    for line in text.lines().skip(1) {
        if line.is_empty() || line.starts_with('#') {
            continue;
        }
        let v: Vec<f64> = line
            .split(',')
            .take(8)
            .map(|f| f.trim().parse().expect("number in golden CSV"))
            .collect();
        assert_eq!(v[0], 301.0, "golden file holds the Moon only");
        let et = jd_tdb_to_et(v[1]);
        let r_ref = Vec3::new(v[2] * 1e3, v[3] * 1e3, v[4] * 1e3);
        let v_ref = Vec3::new(v[5] * 1e3, v[6] * 1e3, v[7] * 1e3);
        let s = moon_state(et);
        let (l_ref, b_ref, d_ref) = spherical(r_ref);
        let (l, b, d) = spherical(s.r);
        let mut dl = libm::fmod(l - l_ref + 3.0 * PI, 2.0 * PI) - PI;
        dl *= libm::cos(b_ref);
        let errors = [
            dl.abs() * arcsec,
            (b - b_ref).abs() * arcsec,
            (d - d_ref).abs(),
            (s.v - v_ref).norm(),
        ];
        for (w, e) in worst.iter_mut().zip(errors) {
            *w = w.max(e);
        }
        if errors[0] > TOL_LONGITUDE_ARCSEC
            || errors[1] > TOL_LATITUDE_ARCSEC
            || errors[2] > TOL_DISTANCE_M
            || errors[3] > TOL_VELOCITY_M_PER_S
        {
            failures.push(format!("JD {}: {errors:?}", v[1]));
        }
        rows += 1;
    }
    eprintln!(
        "moon vs Horizons, {rows} rows: worst {:.2}\" longitude, {:.2}\" latitude, \
         {:.2} km distance, {:.3} m/s velocity",
        worst[0],
        worst[1],
        worst[2] / 1e3,
        worst[3]
    );
    assert!(rows > 1000, "too few golden rows: {rows}");
    assert!(
        failures.is_empty(),
        "{} rows outside tolerance:\n{}",
        failures.len(),
        failures.join("\n")
    );
}
