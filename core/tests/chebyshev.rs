//! Chebyshev series, segment fit and SGEPH (de)serialisation.

mod common;

use common::assert_near;
use sim::chebyshev::{
    ChebyshevBody, ChebyshevFile, ChebyshevSegment, SgephError, chebyshev_series, fit_segment,
};
use sim::time::{UtcDateTime, utc_to_et};
use sim::{AnalyticEphemeris, Body, Ephemeris, Et, Seconds};

#[test]
fn series_value_and_derivative() {
    // x^2 = 0.5 T0 + 0.5 T2  -> value 0.09 and derivative 0.6 at x = 0.3
    let s = chebyshev_series(&[0.5, 0.0, 0.5], 0.3);
    assert_near(s.value, 0.09, 1e-15);
    assert_near(s.derivative, 0.6, 1e-15);
    // x^3 = 0.75 T1 + 0.25 T3 -> derivative 3 x^2
    let s3 = chebyshev_series(&[0.0, 0.75, 0.0, 0.25], -0.7);
    assert_near(s3.value, -0.343, 1e-15);
    assert_near(s3.derivative, 1.47, 1e-14);
}

#[test]
fn fitted_segment_reproduces_mars_over_32_days() {
    let eph = AnalyticEphemeris;
    let t0 = utc_to_et(&UtcDateTime::date(2026, 10, 1));
    let t1 = t0 + Seconds(32.0 * 86_400.0);
    let pos = |t: Et| eph.state(Body::Mars, t).expect("valid").r;
    let seg = fit_segment(pos, t0, t1, 12);
    let mut t = t0;
    while t <= t1 {
        let fit = seg.evaluate(t);
        let reference = eph.state(Body::Mars, t).expect("valid");
        assert!((fit.r - reference.r).norm() < 0.05); // metres
        // Compare against the finite difference of the reference position: the analytic
        // velocity ignores the slow element rates, the fit derivative does not.
        let h = Seconds(30.0);
        let fd = (pos(t + h) - pos(t - h)) / (2.0 * h.0);
        assert!((fit.v - fd).norm() < 1e-3); // m/s
        t = t + Seconds(0.37 * 86_400.0);
    }
}

fn segment(t0: f64, t1: f64, c: [f64; 3]) -> ChebyshevSegment {
    ChebyshevSegment {
        t0: Et(t0),
        t1: Et(t1),
        cx: c.to_vec(),
        cy: c.to_vec(),
        cz: c.to_vec(),
    }
}

#[test]
fn sgeph_round_trip() {
    let mut s1 = segment(0.0, 10.0, [1.0, 2.0, 3.0]);
    s1.cy = vec![4.0, 5.0, 6.0];
    s1.cz = vec![7.0, 8.0, 9.0];
    let mut s2 = s1.clone();
    (s2.t0, s2.t1) = (Et(10.0), Et(20.0));
    let file = ChebyshevFile {
        bodies: vec![ChebyshevBody {
            body_id: 4,
            center_id: 10,
            degree: 2,
            segments: vec![s1, s2],
        }],
    };

    let bytes = file.to_bytes().expect("consistent");
    // header 16 + body header 16 + 2 segments * (2 + 3*3) doubles
    assert_eq!(bytes.len(), 16 + 16 + 2 * 11 * 8);
    let back = ChebyshevFile::from_bytes(&bytes).expect("valid");
    assert_eq!(back, file);
    let mars = back.find(4).expect("present");
    assert_eq!(mars.segments.len(), 2);
    assert_eq!(mars.segments[1].cz[2], 9.0);
    assert!(back.find(5).is_none());

    // Evaluation picks the right segment, including the boundaries.
    assert_near(
        mars.evaluate(Et(0.0)).expect("inside").r.x,
        1.0 - 2.0 + 3.0,
        1e-12,
    ); // tau = -1
    assert_near(
        mars.evaluate(Et(20.0)).expect("inside").r.x,
        1.0 + 2.0 + 3.0,
        1e-12,
    ); // tau = +1
    assert!(mars.evaluate(Et(20.5)).is_err());
}

#[test]
fn sgeph_rejects_malformed_data() {
    let mut file = ChebyshevFile {
        bodies: vec![ChebyshevBody {
            degree: 0,
            segments: vec![segment_deg0(0.0, 10.0), segment_deg0(11.0, 20.0)], // gap
            ..ChebyshevBody::default()
        }],
    };
    assert!(matches!(
        ChebyshevFile::from_bytes(&file.to_bytes().expect("consistent")),
        Err(SgephError::NotContiguous)
    ));

    file.bodies[0].segments.pop();
    let good = file.to_bytes().expect("consistent");
    assert!(ChebyshevFile::from_bytes(&good).is_ok());

    let mut bad_magic = good.clone();
    bad_magic[0] = b'X';
    assert!(matches!(
        ChebyshevFile::from_bytes(&bad_magic),
        Err(SgephError::BadMagic)
    ));

    let truncated = &good[..good.len() - 1];
    assert!(matches!(
        ChebyshevFile::from_bytes(truncated),
        Err(SgephError::UnexpectedEnd)
    ));

    let mut trailing = good.clone();
    trailing.push(0);
    assert!(matches!(
        ChebyshevFile::from_bytes(&trailing),
        Err(SgephError::TrailingData)
    ));

    // Additional to the C++ suite: inconsistent coefficient count is caught when writing.
    file.bodies[0].degree = 3;
    assert!(matches!(file.to_bytes(), Err(SgephError::CoefficientCount)));
}

fn segment_deg0(t0: f64, t1: f64) -> ChebyshevSegment {
    ChebyshevSegment {
        t0: Et(t0),
        t1: Et(t1),
        cx: vec![1.0],
        cy: vec![1.0],
        cz: vec![1.0],
    }
}

#[test]
fn sgeph_file_round_trip_through_an_explicit_path() {
    let file = ChebyshevFile {
        bodies: vec![ChebyshevBody {
            segments: vec![segment_deg0(0.0, 1.0)],
            ..Default::default()
        }],
    };
    let path = std::env::temp_dir().join(format!("sgeph-test-{}.sgeph", std::process::id()));
    file.write(&path).expect("writable");
    let back = ChebyshevFile::read(&path).expect("readable");
    std::fs::remove_file(&path).expect("removable");
    assert_eq!(back, file);
}
