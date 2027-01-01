//! How bodies move (AP-88): what has to hold whatever they do.

use sim::constants::G0;
use sim::limbs::{
    ANKLE, Body, Build, CHEST, Cue, ELBOW, HAND, HEAD, HIP, HIPS, KNEE, POINTS, SHOULDER, TOES,
    Task, gait,
};
use sim::vec3::Vec3;

const DT: f64 = 1.0 / 60.0;
const MOON: f64 = 1.62;

fn still(g: f64) -> Cue {
    Cue {
        task: Task::Stand,
        r: Vec3::ZERO,
        v: Vec3::ZERO,
        heading: 0.0,
        pitch: 0.0,
        up: 0.0,
        low: 0.0,
        felt: Vec3::new(0.0, -g, 0.0),
        adrift: false,
    }
}

/// Goes on with the speed `want`, which feet reach as in `person`.
fn on(c: &mut Cue, b: &mut Body, want: Vec3) {
    c.v = c.v + (want - c.v) * (1.0 - libm::exp(-9.0 * DT));
    c.r = c.r + c.v * DT;
    b.step(DT, c, None, |_| false);
}

fn bones(build: Build) -> Vec<(usize, usize, f64)> {
    let mut all = vec![(HIPS, CHEST, build.trunk.0), (CHEST, HEAD, build.trunk.1)];
    for i in 0..2 {
        all.push((SHOULDER + i, ELBOW + i, build.arm.0));
        all.push((ELBOW + i, HAND + i, build.arm.1));
        all.push((HIP + i, KNEE + i, build.leg.0));
        all.push((KNEE + i, ANKLE + i, build.leg.1));
    }
    all
}

/// The most a bone is off its length, as a share of it.
fn stretched(b: &Body, build: Build) -> f64 {
    let p = b.points();
    let off = |&(i, k, long): &(usize, usize, f64)| ((p[i] - p[k]).norm() / long - 1.0).abs();
    bones(build).iter().map(off).fold(0.0, f64::max)
}

/// Steps a second, the longest slip of a foot on the floor in a picture, and the lowest and highest hips, after a start.
fn walk(speed: f64, g: f64) -> (f64, f64, f64, f64) {
    let mut c = still(g);
    let mut b = Body::new(Build::WOMAN, &c);
    for _ in 0..240 {
        on(&mut c, &mut b, Vec3::new(speed, 0.0, 0.0));
    }
    let (mut steps, mut slip, mut low, mut high) = (0, 0.0f64, 9.0f64, 0.0f64);
    let mut was = (b.points().to_owned(), b.grounded());
    let pictures = 1200;
    for _ in 0..pictures {
        on(&mut c, &mut b, Vec3::new(speed, 0.0, 0.0));
        let (p, down) = (*b.points(), b.grounded());
        for i in 0..2 {
            if down[i] && was.1[i] {
                let d = p[TOES + i] - was.0[TOES + i];
                slip = slip.max(libm::hypot(d.x, d.z));
            }
            steps += u32::from(down[i] && !was.1[i]);
        }
        assert!(
            stretched(&b, Build::WOMAN) < 0.01,
            "{}",
            stretched(&b, Build::WOMAN)
        );
        low = low.min(p[HIPS].y);
        high = high.max(p[HIPS].y);
        was = (p, down);
    }
    (
        f64::from(steps) / (f64::from(pictures) * DT),
        slip,
        low,
        high,
    )
}

#[test]
fn walking_is_like_people_walk() {
    // At 1.4 m/s people take about 110 to 120 steps a minute, and their hips go up and down by 2 to 6 cm.
    let (rate, slip, low, high) = walk(1.4, G0);
    assert!((1.7..2.1).contains(&rate), "{rate}");
    assert!((0.015..0.07).contains(&(high - low)), "{}", high - low);
    // A heel that has come down lets the foot roll on to its ball, no more.
    assert!(slip < 0.012, "{slip}");
}

#[test]
fn running_leaves_the_floor() {
    // Alexander, for people: double step 2.45 h (v²/gh)^0.3 = 2.45 · 0.92 · (4.2² / (9.81 · 0.92))^0.3 = 2.74 m, so
    // 2 · 4.2 / 2.74 steps a second.
    let (rate, ..) = walk(4.2, G0);
    assert!((rate - 3.07).abs() < 0.12, "{rate}");
    assert!(gait(4.2, G0, 0.92).1 < 0.5);
    assert!(gait(1.4, G0, 0.92).1 > 0.6);
}

#[test]
fn steps_on_the_moon_are_long_and_slow() {
    let (here, ..) = walk(1.4, G0);
    let (there, ..) = walk(1.4, MOON);
    // The same formula: (g / g')^0.3 = (9.81 / 1.62)^0.3 = 1.72 times as long.
    assert!((here / there - 1.72).abs() < 0.15, "{here} {there}");
    // And at this pace nobody walks there any more.
    assert!(gait(2.2, MOON, 0.92).1 < 0.5);
}

#[test]
fn whoever_stands_keeps_their_feet_still_until_pushed() {
    let mut c = still(G0);
    let mut b = Body::new(Build::MAN, &c);
    let feet = |b: &Body| [b.points()[TOES], b.points()[TOES + 1]];
    let was = feet(&b);
    for _ in 0..1800 {
        on(&mut c, &mut b, Vec3::ZERO);
    }
    assert!(
        feet(&b)
            .iter()
            .zip(was)
            .all(|(a, b)| (*a - b).norm() < 1e-6)
    );
    // A round in the chest: they give way, have to take a step, and stand again where they were.
    b.hit(1.3, Vec3::new(3.0, 0.0, 0.5));
    let (mut lean, mut lifted) = (0.0f64, false);
    for _ in 0..240 {
        on(&mut c, &mut b, Vec3::ZERO);
        lean = lean.max(b.points()[CHEST].x - b.points()[HIPS].x);
        lifted |= b.grounded() != [true, true];
    }
    assert!(lean > 0.1 && lifted, "{lean} {lifted}");
    let [l, r] = feet(&b);
    let middle = (l + r) * 0.5;
    assert!(libm::hypot(middle.x, middle.z) < 0.2, "{middle:?}");
    assert!(b.points()[HEAD].y > 1.5);
}

#[test]
fn a_start_leans_ahead_and_a_stop_back() {
    let mut c = still(G0);
    let mut b = Body::new(Build::MAN, &c);
    let lean = |b: &Body| b.points()[CHEST].x - b.points()[HIPS].x;
    let steady = lean(&b);
    let mut most = (f64::MIN, f64::MAX);
    for n in 0..240 {
        on(
            &mut c,
            &mut b,
            Vec3::new(if n < 120 { 4.2 } else { 0.0 }, 0.0, 0.0),
        );
        if n < 60 {
            most.0 = most.0.max(lean(&b));
        } else if n > 120 {
            most.1 = most.1.min(lean(&b));
        }
    }
    assert!(most.0 > steady + 0.1 && most.1 < steady - 0.05, "{most:?}");
}

#[test]
fn whoever_is_out_falls_and_lies_on_the_floor() {
    for (g, by) in [
        (G0, Vec3::new(-2.0, 0.0, 0.4)),
        (MOON, Vec3::new(1.0, 0.0, 0.0)),
    ] {
        let mut c = still(g);
        let mut b = Body::new(Build::WOMAN, &c);
        b.hit(1.3, by);
        c.task = Task::Limp;
        let mut down = 0.0;
        for n in 0..480 {
            b.step(DT, &c, None, |_| false);
            if b.points()[HEAD].y > 0.4 {
                down = f64::from(n) * DT;
            }
            assert!(b.points().iter().all(|p| p.y > -0.02));
        }
        // Nothing falls faster than a stone from as high: √(2 · 1.3 m / g). And nobody floats down either.
        let stone = (2.0 * 1.3 / g).sqrt();
        assert!((0.7 * stone..3.5 * stone).contains(&down), "{down} {stone}");
        assert!(
            stretched(&b, Build::WOMAN) < 0.06,
            "{}",
            stretched(&b, Build::WOMAN)
        );
        let highest = b.points().iter().map(|p| p.y).fold(0.0, f64::max);
        assert!(highest < 0.55, "{highest}");
        // And they come to rest.
        let was = *b.points();
        b.step(DT, &c, None, |_| false);
        let moves = (0..POINTS).map(|k| (b.points()[k] - was[k]).norm() / DT);
        assert!(moves.fold(0.0, f64::max) < 0.05);
    }
}

#[test]
fn nothing_breaks_whatever_happens() {
    // A fixed sequence of wild wishes; the same twice.
    let run = || {
        let mut seed = 7u64;
        let mut dice = || {
            seed = seed
                .wrapping_mul(6_364_136_223_846_793_005)
                .wrapping_add(1_442_695_040_888_963_407);
            (seed >> 33) as f64 / (1u64 << 31) as f64
        };
        let mut c = still(G0);
        let mut b = Body::new(Build::MAN, &c);
        for _ in 0..400 {
            c.task = [Task::Stand, Task::Stand, Task::Float, Task::Limp][(4.0 * dice()) as usize];
            c.heading = 7.0 * dice();
            c.low = dice();
            c.up = if dice() > 0.8 { dice() } else { 0.0 };
            c.felt = Vec3::new(6.0 * dice() - 3.0, -12.0 * dice(), 6.0 * dice() - 3.0);
            let want = Vec3::new(12.0 * dice() - 6.0, 0.0, 12.0 * dice() - 6.0);
            if dice() > 0.7 {
                b.hit(2.0 * dice(), want);
            }
            let mut since = 0.0;
            for _ in 0..(90.0 * dice()) as u32 {
                on(&mut c, &mut b, want);
                let off = b
                    .points()
                    .iter()
                    .map(|p| (*p - c.r).norm())
                    .fold(0.0, f64::max);
                assert!(off < 5.0, "{off} {c:?}");
                let rises = b.grounded() != [true, true] || since < 0.8;
                since += DT;
                if c.task == Task::Stand && !rises {
                    assert!(
                        stretched(&b, Build::MAN) < 0.02,
                        "{}",
                        stretched(&b, Build::MAN)
                    );
                }
            }
        }
        *b.points()
    };
    assert_eq!(run(), run());
}
