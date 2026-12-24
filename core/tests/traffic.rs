//! Other ships in the region (AP-09).

mod common;

use common::{assert_near, et_utc};
use sim::region::Place;
use sim::traffic::Traffic;
use sim::{Et, Seconds};

fn at(h: f64) -> Et {
    et_utc(2027, 2, 19, 0, 0, 0.0) + Seconds::from_hours(h)
}

/// Every contact is where the ship was one light time ago; transponders name all but one
/// ship, and that one shows up only while it burns.
#[test]
fn contacts_are_as_old_as_the_light() {
    let mut silent = 0;
    let mut under_way = 0;
    for i in 0..12 {
        let et = at(3.0 * f64::from(i));
        let here = Place::Highwatch.state(et).r;
        let t = Traffic::around(7, et);
        assert!(t.covers(et) && t.covers(et + Seconds(7_000.0)) && !t.covers(et - Seconds(1.0)));
        let seen = t.seen_from(here, et);
        assert!((8..=9).contains(&seen.len()));
        for c in &seen {
            let d = (c.state.r - here).norm();
            // c = 299,792.458 km/s; nothing in the region is farther than 1.4 s.
            assert_near(c.age.0, d / 299_792_458.0, 1e-6);
            assert!(c.age.0 < 1.5);
            if c.name.is_none() {
                assert!(c.burning && c.class.is_none() && c.destination.is_none());
                silent += 1;
            }
            match c.docked {
                Some(p) => {
                    let place = p.state(et - c.age).r;
                    assert!((place - c.state.r).norm() < 10.0, "docked at {p:?}");
                }
                None => under_way += 1,
            }
        }
    }
    assert!(silent > 0, "the silent ship burns at some time");
    assert!(under_way > 12, "{under_way}");
}

/// Ships move continuously across the border of two planned spans.
#[test]
fn traffic_is_seamless() {
    let et = at(5.0);
    let (a, b) = (
        Traffic::around(7, et),
        Traffic::around(7, et + Seconds(3_600.0)),
    );
    let t = et + Seconds(5_000.0);
    let here = Place::Fulcrum.state(t).r;
    assert_eq!(a.seen_from(here, t), b.seen_from(here, t));
}
