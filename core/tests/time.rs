//! Time scale tests. Reference values from the definitions of TT/TAI/UTC and IERS Bulletin C.

mod common;

use common::assert_near;
use sim::time::*;
use sim::{Et, UnixTime};

#[test]
fn j2000_epoch_maps_to_et_about_0() {
    // J2000.0 = 2000-01-01T12:00:00 TT = 11:58:55.816 UTC (TAI-UTC = 32 s, TT-TAI = 32.184 s).
    // et differs from 0 only by TDB-TT at that instant (|value| < 1.7 ms).
    let et = utc_to_et(&UtcDateTime::new(2000, 1, 1, 11, 58, 55.816));
    assert_near(et.0, 0.0, 2e-3);
}

#[test]
fn leap_second_table() {
    assert_eq!(tai_minus_utc(UnixTime(0.0)), 10); // 1970
    assert_eq!(tai_minus_utc(UnixTime(1_483_228_799.0)), 36); // 2016-12-31T23:59:59
    assert_eq!(tai_minus_utc(UnixTime(1_483_228_800.0)), 37); // 2017-01-01T00:00:00
    assert_eq!(tai_minus_utc(UnixTime(1_792_000_000.0)), 37); // 2026
}

#[test]
fn leap_second_2016_12_31_adds_one_second_of_physical_time() {
    // 23:59:59 -> 23:59:60 -> 00:00:00: two SI seconds elapse across one second of Unix time.
    let before = utc_to_et(&UtcDateTime::new(2016, 12, 31, 23, 59, 59.0));
    let after = utc_to_et(&UtcDateTime::new(2017, 1, 1, 0, 0, 0.0));
    assert_near((after - before).0, 2.0, 1e-6);
}

#[test]
fn utc_et_utc_round_trip() {
    let input = UtcDateTime::new(2026, 10, 13, 19, 30, 12.25);
    let out = et_to_utc(utc_to_et(&input));
    assert_eq!((out.year, out.month, out.day), (2026, 10, 13));
    assert_eq!((out.hour, out.minute), (19, 30));
    assert_near(out.second, 12.25, 1e-5);
}

#[test]
fn tdb_minus_tt_stays_within_1_7_ms() {
    let mut et = -3e9;
    while et < 3e9 {
        assert!(tdb_minus_tt(Et(et)).0.abs() < 1.7e-3);
        et += 1e7;
    }
}

#[test]
fn iso_8601_parsing_and_formatting() {
    let a = parse_iso8601_utc("2026-10-14T19:30Z").expect("valid");
    assert!(a.hour == 19 && a.minute == 30 && a.second == 0.0);
    let b = parse_iso8601_utc("2026-10-14").expect("valid");
    assert_eq!(b.hour, 0);
    let c = parse_iso8601_utc("2026-10-14T19:30:05.5").expect("valid");
    assert_eq!(c.second, 5.5);
    assert!(parse_iso8601_utc("2026-13-01").is_none());
    assert!(parse_iso8601_utc("gestern").is_none());
    assert_eq!(
        format_iso8601_utc(&UtcDateTime::new(2026, 10, 14, 19, 30, 12.4)),
        "2026-10-14T19:30:12Z"
    );
    assert_eq!(
        format_iso8601_utc(&UtcDateTime::new(2026, 12, 31, 23, 59, 59.7)),
        "2027-01-01T00:00:00Z"
    );
}

#[test]
fn iso_8601_rejects_signs_exponents_and_nan() {
    // Additional to the C++ suite: the C++ parser accepted "-1" as hour and "nan" as second.
    assert!(parse_iso8601_utc("2026-10-14T-1:30").is_none());
    assert!(parse_iso8601_utc("2026-10-14T19:30:nan").is_none());
    assert!(parse_iso8601_utc("2026-10-14T19:30:1e1").is_none());
    assert!(parse_iso8601_utc("2026-10-14T19:30:").is_none());
    assert!(parse_iso8601_utc("2026-10-14 19:30:00z").is_some());
}

#[test]
fn julian_date_conversion() {
    assert_near(et_to_jd_tdb(Et(0.0)), 2_451_545.0, 0.0);
    assert_near(jd_tdb_to_et(2_451_546.0).0, 86_400.0, 1e-9);
}
