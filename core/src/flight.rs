//! Flight under gravity and thrust (AP-04): integrator, gravity fields and the shooting
//! method that makes a trajectory end where and how it was planned.
//!
//! * [`integrate`]: Dormand–Prince 5(4), adaptive, forwards or backwards in time.
//! * [`Field`]: gravitational acceleration at a place and time. [`RegionField`] is geocentric
//!   (Earth, Moon, Sun), [`SolarField`] heliocentric (Sun and planets).
//! * [`transfer`]: from one state to another in a fixed time with burn – coast – burn at one
//!   constant acceleration. Six unknowns (two directions, two burn times), six conditions
//!   (position and velocity at the end).
//!
//! Simplifications (deliberate): point masses (no J2, no relativity), bodies on rails, the
//! thrust acceleration is constant (throttled as the ship gets lighter), and the ship turns
//! instantly where the thrust direction changes.

use std::sync::Arc;

use crate::constants::{GM_EARTH, GM_MOON, GM_SUN};
use crate::ephemeris::{
    AnalyticEphemeris, Body, Ephemeris, EphemerisError, ecliptic_to_equatorial,
};
use crate::moon;
use crate::scene;
use crate::units::{Et, Meters, MetersPerSecond, MetersPerSecondSquared, Seconds};
use crate::vec3::{StateVector, Vec3};

/// Gravitational acceleration as a function of time and position.
pub trait Field {
    /// Acceleration in m/s² at `r` (m) at `et`, in the frame of the field.
    fn gravity(&self, et: Et, r: Vec3) -> Vec3;
}

/// Gravity of a point mass at `offset` from the ship.
fn attraction(gm: f64, offset: Vec3) -> Vec3 {
    let d2 = offset.dot(offset);
    offset * (gm / (d2 * d2.sqrt()))
}

/// A body's states at equidistant nodes, cubic Hermite in between.
#[derive(Clone, Debug)]
struct Track {
    start: f64,
    step: f64,
    nodes: Vec<StateVector>,
}

impl Track {
    fn build<E>(
        from: Et,
        to: Et,
        step: f64,
        state: impl Fn(Et) -> Result<StateVector, E>,
    ) -> Result<Self, E> {
        let count = ((to - from).0.max(0.0) / step).ceil() as usize + 2;
        let nodes = (0..count)
            .map(|i| state(from + Seconds(i as f64 * step)))
            .collect::<Result<_, _>>()?;
        Ok(Self {
            start: from.0,
            step,
            nodes,
        })
    }

    fn at(&self, et: Et) -> StateVector {
        let x = (et.0 - self.start) / self.step;
        let i = (x.floor().max(0.0) as usize).min(self.nodes.len() - 2);
        let (s, h) = (x - i as f64, self.step);
        let (a, b) = (&self.nodes[i], &self.nodes[i + 1]);
        let (s2, s3) = (s * s, s * s * s);
        StateVector {
            r: a.r * (2.0 * s3 - 3.0 * s2 + 1.0)
                + a.v * (h * (s3 - 2.0 * s2 + s))
                + b.r * (3.0 * s2 - 2.0 * s3)
                + b.v * (h * (s3 - s2)),
            v: (b.r - a.r) * (6.0 * (s - s2) / h)
                + a.v * (3.0 * s2 - 4.0 * s + 1.0)
                + b.v * (3.0 * s2 - 2.0 * s),
        }
    }
}

/// Gravity in the Earth region: geocentric, equatorial ICRF/J2000. The frame falls with the
/// Earth, so Moon and Sun act by the difference to their pull on the Earth.
///
/// Moon and Sun come from a table with one node per hour (interpolation error below 1 cm for
/// the Moon: h⁴/384 · n⁴ · r with n = 2.66e-6 rad/s).
#[derive(Clone, Debug)]
pub struct RegionField {
    moon: Track,
    sun: Track,
}

impl RegionField {
    /// Field for times from `from` to `to`.
    ///
    /// # Errors
    /// [`EphemerisError`] outside the validity of the analytic ephemeris (1800–2050).
    pub fn new(from: Et, to: Et) -> Result<Self, EphemerisError> {
        Ok(Self {
            moon: Track::build(from, to, 3_600.0, |t| {
                Ok::<_, EphemerisError>(moon::geocentric_state(t))
            })?,
            sun: Track::build(from, to, 3_600.0, |t| {
                scene::earth_state(t).map(|s| StateVector {
                    r: -ecliptic_to_equatorial(s.r),
                    v: -ecliptic_to_equatorial(s.v),
                })
            })?,
        })
    }

    /// Geocentric state of the Moon.
    #[must_use]
    pub fn moon(&self, et: Et) -> StateVector {
        self.moon.at(et)
    }
}

impl Field for RegionField {
    fn gravity(&self, et: Et, r: Vec3) -> Vec3 {
        let moon = self.moon.at(et).r;
        let sun = self.sun.at(et).r;
        attraction(GM_EARTH, -r)
            + (attraction(GM_MOON, moon - r) - attraction(GM_MOON, moon))
            + (attraction(GM_SUN, sun - r) - attraction(GM_SUN, sun))
    }
}

/// Gravitational parameters of the planet systems (JPL DE440), m³/s².
#[must_use]
pub const fn planet_gm(body: Body) -> f64 {
    match body {
        Body::Sun => GM_SUN,
        Body::Mercury => 2.203_186_855_1e13,
        Body::Venus => 3.248_585_92e14,
        Body::EarthMoonBarycenter => GM_EARTH + GM_MOON,
        Body::Mars => 4.282_837_581_6e13,
        Body::Jupiter => 1.267_127_641e17,
        Body::Saturn => 3.794_058_484_18e16,
        Body::Uranus => 5.794_556_4e15,
        Body::Neptune => 6.836_527_100_58e15,
    }
}

/// Gravity in the solar system: heliocentric, equatorial ICRF/J2000. Sun and eight planet
/// systems (Earth and Moon as one mass at their barycentre). The frame falls with the Sun.
#[derive(Clone, Debug)]
pub struct SolarField {
    planets: Vec<(f64, Track)>,
}

impl SolarField {
    /// Field for times from `from` to `to`.
    ///
    /// # Errors
    /// [`EphemerisError`] outside the validity of the analytic ephemeris (1800–2050).
    pub fn new(from: Et, to: Et) -> Result<Self, EphemerisError> {
        let eph = AnalyticEphemeris;
        Ok(Self {
            planets: Body::PLANETS
                .into_iter()
                .map(|b| {
                    Track::build(from, to, 21_600.0, |t| eph.state(b, t))
                        .map(|track| (planet_gm(b), track))
                })
                .collect::<Result<_, _>>()?,
        })
    }
}

impl Field for SolarField {
    fn gravity(&self, et: Et, r: Vec3) -> Vec3 {
        self.planets
            .iter()
            .fold(attraction(GM_SUN, -r), |sum, (gm, track)| {
                let p = track.at(et).r;
                sum + (attraction(*gm, p - r) - attraction(*gm, p))
            })
    }
}

/// One accepted integrator step: states and accelerations at both ends. In between the
/// position is the quintic Hermite polynomial through them.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Step {
    /// Start time.
    pub t0: Et,
    /// End time.
    pub t1: Et,
    /// State at the start.
    pub s0: StateVector,
    /// State at the end.
    pub s1: StateVector,
    /// Total acceleration at the start.
    pub a0: Vec3,
    /// Total acceleration at the end.
    pub a1: Vec3,
    /// Thrust acceleration at the start.
    pub thrust0: Vec3,
    /// Thrust acceleration at the end.
    pub thrust1: Vec3,
}

impl Step {
    /// State at `et` inside the step.
    #[must_use]
    pub fn at(&self, et: Et) -> StateVector {
        let h = (self.t1 - self.t0).0;
        let s = (et - self.t0).0 / h;
        let (p0, p1) = (self.s0.r, self.s1.r);
        let (v0, v1) = (self.s0.v * h, self.s1.v * h);
        let (a0, a1) = (self.a0 * (h * h), self.a1 * (h * h));
        // p(s) = p0 + v0 s + a0/2 s² + c3 s³ + c4 s⁴ + c5 s⁵ with p, p', p'' given at s = 1.
        let d = p1 - p0 - v0 - a0 * 0.5;
        let e = v1 - v0 - a0;
        let f = a1 - a0;
        let c3 = d * 10.0 - e * 4.0 + f * 0.5;
        let c4 = e * 7.0 - d * 15.0 - f;
        let c5 = d * 6.0 - e * 3.0 + f * 0.5;
        StateVector {
            r: p0 + (v0 + (a0 * 0.5 + (c3 + (c4 + c5 * s) * s) * s) * s) * s,
            v: (v0 + (a0 + (c3 * 3.0 + (c4 * 4.0 + c5 * (5.0 * s)) * s) * s) * s) / h,
        }
    }

    /// Thrust acceleration at `et` inside the step (linear between the ends).
    #[must_use]
    pub fn thrust(&self, et: Et) -> Vec3 {
        let s = (et - self.t0).0 / (self.t1 - self.t0).0;
        self.thrust0 + (self.thrust1 - self.thrust0) * s
    }
}

/// Hard limit of integrator steps per call.
const MAX_STEPS: usize = 20_000;

/// Error scale per step: 1 cm + 1e-11 of the distance.
const POSITION_TOLERANCE: (f64, f64) = (1e-2, 1e-11);
/// Error scale per step: 0.01 mm/s + 1e-11 of the speed.
const VELOCITY_TOLERANCE: (f64, f64) = (1e-5, 1e-11);

/// Dormand–Prince coefficients (Dormand & Prince 1980), nodes and matrix by rows.
const C: [f64; 7] = [0.0, 0.2, 0.3, 0.8, 8.0 / 9.0, 1.0, 1.0];
const A: [[f64; 6]; 7] = [
    [0.0; 6],
    [0.2, 0.0, 0.0, 0.0, 0.0, 0.0],
    [3.0 / 40.0, 9.0 / 40.0, 0.0, 0.0, 0.0, 0.0],
    [44.0 / 45.0, -56.0 / 15.0, 32.0 / 9.0, 0.0, 0.0, 0.0],
    [
        19_372.0 / 6_561.0,
        -25_360.0 / 2_187.0,
        64_448.0 / 6_561.0,
        -212.0 / 729.0,
        0.0,
        0.0,
    ],
    [
        9_017.0 / 3_168.0,
        -355.0 / 33.0,
        46_732.0 / 5_247.0,
        49.0 / 176.0,
        -5_103.0 / 18_656.0,
        0.0,
    ],
    [
        35.0 / 384.0,
        0.0,
        500.0 / 1_113.0,
        125.0 / 192.0,
        -2_187.0 / 6_784.0,
        11.0 / 84.0,
    ],
];
/// Difference of the fifth- and fourth-order weights.
const E: [f64; 7] = [
    71.0 / 57_600.0,
    0.0,
    -71.0 / 16_695.0,
    71.0 / 1_920.0,
    -17_253.0 / 339_200.0,
    22.0 / 525.0,
    -1.0 / 40.0,
];

/// Integrate the equations of motion from `s` at `t0` to `t1` (also backwards) with gravity
/// from `field` and the thrust acceleration `thrust(t, state)`. `on_step` sees every accepted
/// step and returns `false` to stop there. Returns the last time and state.
///
/// Dormand–Prince 5(4) with local error control; at most 20 000 steps, after which it
/// stops early (the caller sees it from the returned time).
pub fn integrate(
    field: &impl Field,
    thrust: impl Fn(Et, &StateVector) -> Vec3,
    s: StateVector,
    t0: Et,
    t1: Et,
    mut on_step: impl FnMut(&Step) -> bool,
) -> (Et, StateVector) {
    let total = (t1 - t0).0;
    if total == 0.0 {
        return (t0, s);
    }
    let sign = if total > 0.0 { 1.0 } else { -1.0 };
    let accel = |t: Et, s: &StateVector| field.gravity(t, s.r) + thrust(t, s);
    let (mut t, mut s) = (t0, s);
    let mut h = sign * total.abs().min(30.0);
    let mut k0 = accel(t, &s);
    for _ in 0..MAX_STEPS {
        let last = (t1 - t).0 * sign <= h * sign * (1.0 + 1e-9);
        if last {
            h = (t1 - t).0;
        }
        // Stage derivatives: velocity and acceleration.
        let mut kr = [s.v; 7];
        let mut kv = [k0; 7];
        let mut end = s;
        for i in 1..7 {
            let (mut dr, mut dv) = (Vec3::ZERO, Vec3::ZERO);
            for j in 0..i {
                dr = dr + kr[j] * A[i][j];
                dv = dv + kv[j] * A[i][j];
            }
            end = StateVector {
                r: s.r + dr * h,
                v: s.v + dv * h,
            };
            kr[i] = end.v;
            kv[i] = accel(t + Seconds(C[i] * h), &end);
        }
        let (mut er, mut ev) = (Vec3::ZERO, Vec3::ZERO);
        for i in 0..7 {
            er = er + kr[i] * E[i];
            ev = ev + kv[i] * E[i];
        }
        let sr = POSITION_TOLERANCE.0 + POSITION_TOLERANCE.1 * end.r.norm();
        let sv = VELOCITY_TOLERANCE.0 + VELOCITY_TOLERANCE.1 * end.v.norm();
        let err = ((er * h).norm() / sr).max((ev * h).norm() / sv);
        if err <= 1.0 {
            let next = if last { t1 } else { t + Seconds(h) };
            let step = Step {
                t0: t,
                t1: next,
                s0: s,
                s1: end,
                a0: k0,
                a1: kv[6],
                thrust0: thrust(t, &s),
                thrust1: thrust(next, &end),
            };
            t = next;
            s = end;
            k0 = kv[6]; // first same as last
            if !on_step(&step) || last {
                break;
            }
        }
        let factor = if err > 0.0 {
            0.9 * libm::pow(err, -0.2)
        } else {
            5.0
        };
        h *= factor.clamp(0.2, 5.0);
    }
    (t, s)
}

/// A flown path: contiguous [`Step`]s, forwards in time. Cheap to clone.
#[derive(Clone, PartialEq)]
pub struct Path {
    steps: Arc<[Step]>,
}

/// Short: a path has some hundred steps.
impl core::fmt::Debug for Path {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        write!(f, "Path({} steps)", self.steps.len())
    }
}

impl Path {
    /// From contiguous steps (at least one).
    #[must_use]
    pub fn new(steps: Vec<Step>) -> Self {
        Self {
            steps: steps.into(),
        }
    }

    /// The steps.
    #[must_use]
    pub fn steps(&self) -> &[Step] {
        &self.steps
    }

    fn step_at(&self, et: Et) -> &Step {
        let i = self.steps.partition_point(|s| s.t1 <= et);
        &self.steps[i.min(self.steps.len() - 1)]
    }

    /// State at `et`, held at the ends outside the path.
    #[must_use]
    pub fn at(&self, et: Et) -> StateVector {
        let s = self.step_at(et);
        s.at(Et(et.0.clamp(s.t0.0, s.t1.0)))
    }

    /// Thrust acceleration at `et`.
    #[must_use]
    pub fn thrust(&self, et: Et) -> Vec3 {
        let s = self.step_at(et);
        s.thrust(Et(et.0.clamp(s.t0.0, s.t1.0)))
    }

    /// Length along the path up to `et` (chords of the steps).
    #[must_use]
    pub fn length_until(&self, et: Et) -> Meters {
        let mut sum = 0.0;
        for s in self.steps.iter() {
            if s.t1 <= et {
                sum += (s.s1.r - s.s0.r).norm();
            } else {
                if s.t0 < et {
                    sum += (s.at(et).r - s.s0.r).norm();
                }
                break;
            }
        }
        Meters(sum)
    }

    /// Highest speed at the ends of the steps.
    #[must_use]
    pub fn peak_speed(&self) -> MetersPerSecond {
        MetersPerSecond(self.steps.iter().map(|s| s.s1.v.norm()).fold(0.0, f64::max))
    }
}

/// Two burns at one acceleration with a coast in between.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Burns {
    /// Thrust acceleration vector of the first burn.
    pub first: Vec3,
    /// Its duration.
    pub first_time: Seconds,
    /// Thrust acceleration vector of the second burn.
    pub second: Vec3,
    /// Its duration.
    pub second_time: Seconds,
}

/// Burns from `from` to `to` in `time` at `acceleration` without gravity, `None` if the time
/// does not suffice.
///
/// With the velocity changes p1 = a1 t1 and p2 = a2 t2:
/// p1 + p2 = Δv and p1 (T − t1/2) + p2 t2/2 = Δr − v0 T, so
/// p1 = (Δr − v0 T − Δv t2/2) / (T − (t1 + t2)/2). The burn times solve |p1| = a t1 and
/// |p2| = a t2: Newton from zero climbs to the smallest solution, at most 40 steps.
#[must_use]
pub fn free_space_burns(
    from: &StateVector,
    to: &StateVector,
    time: Seconds,
    acceleration: MetersPerSecondSquared,
) -> Option<Burns> {
    let (t, a) = (time.0, acceleration.0);
    let dv = to.v - from.v;
    let d = to.r - from.r - from.v * t;
    let split = |t1: f64, t2: f64| {
        let w = t - 0.5 * (t1 + t2);
        let p1 = (d - dv * (0.5 * t2)) / w;
        (p1, dv - p1, w)
    };
    let (mut t1, mut t2) = (0.0, 0.0);
    for _ in 0..40 {
        let (p1, p2, w) = split(t1, t2);
        let (n1, n2) = (p1.norm(), p2.norm());
        let (f1, f2) = (n1 / a - t1, n2 / a - t2);
        if f1.abs().max(f2.abs()) < 1e-9 * t {
            if n1 == 0.0 || n2 == 0.0 {
                return None;
            }
            return Some(Burns {
                first: p1 * (a / n1),
                first_time: Seconds(t1),
                second: p2 * (a / n2),
                second_time: Seconds(t2),
            });
        }
        // dp1/dt1 = p1/(2w), dp1/dt2 = (p1 − Δv)/(2w) = −p2/(2w), dp2 = −dp1.
        let (u1, u2) = (p1 / n1.max(1e-300), p2 / n2.max(1e-300));
        let k = 0.5 / (w * a);
        let (j11, j12) = (u1.dot(p1) * k - 1.0, -u1.dot(p2) * k);
        let (j21, j22) = (-u2.dot(p1) * k, u2.dot(p2) * k - 1.0);
        let det = j11 * j22 - j12 * j21;
        if det <= 0.0 {
            return None; // past the smallest solution: too little time
        }
        t1 = (t1 + (j12 * f2 - j22 * f1) / det).max(0.0);
        t2 = (t2 + (j21 * f1 - j11 * f2) / det).max(0.0);
        if t1 + t2 > t {
            return None;
        }
    }
    None
}

/// Position error a [`transfer`] may leave at its end.
pub const TRANSFER_POSITION_TOLERANCE: Meters = Meters(1.0);
/// Velocity error a [`transfer`] may leave at its end.
pub const TRANSFER_VELOCITY_TOLERANCE: MetersPerSecond = MetersPerSecond(1e-3);

/// A solved [`transfer`].
#[derive(Clone, Debug, PartialEq)]
pub struct Transfer {
    /// The burns.
    pub burns: Burns,
    /// The integrated steps.
    pub steps: Vec<Step>,
}

type Six = [f64; 6];

/// Fly burn – coast – burn from `from` at `depart` until `arrive`.
fn fly(
    field: &impl Field,
    from: &StateVector,
    depart: Et,
    arrive: Et,
    b: &Burns,
    mut on_step: impl FnMut(&Step),
) -> StateVector {
    let cut = depart + b.first_time;
    let light = arrive - b.second_time;
    let mut record = |s: &Step| {
        on_step(s);
        true
    };
    let (_, s) = integrate(field, |_, _| b.first, *from, depart, cut, &mut record);
    let (_, s) = integrate(field, |_, _| Vec3::ZERO, s, cut, light, &mut record);
    integrate(field, |_, _| b.second, s, light, arrive, &mut record).1
}

/// Solve J x = b by Gaussian elimination with partial pivoting.
fn solve6(mut j: [Six; 6], mut b: Six) -> Option<Six> {
    for c in 0..6 {
        let p = (c..6).max_by(|&x, &y| j[x][c].abs().total_cmp(&j[y][c].abs()))?;
        if j[p][c].abs() < 1e-12 {
            return None;
        }
        j.swap(c, p);
        b.swap(c, p);
        for r in c + 1..6 {
            let f = j[r][c] / j[c][c];
            let pivot = j[c];
            for (x, y) in j[r].iter_mut().zip(pivot).skip(c) {
                *x -= f * y;
            }
            b[r] -= f * b[c];
        }
    }
    for c in (0..6).rev() {
        for k in c + 1..6 {
            b[c] -= j[c][k] * b[k];
        }
        b[c] /= j[c][c];
    }
    Some(b)
}

/// Shooting: find the burns that lead from `from` at `depart` to `to` at `arrive` under
/// gravity, both at `acceleration`, with at least `min_coast` between them. `None` if there is
/// no solution or the iteration does not find it.
///
/// The unknown is the "aim": the end state at which the burns would lead without gravity
/// ([`free_space_burns`]). Without gravity aim and result are equal, so Broyden's method
/// starts with the unit matrix as Jacobian and needs one integration per iteration. If it
/// stalls, Newton with a Jacobian by differences takes over. Fixed iteration caps.
#[must_use]
pub fn transfer(
    field: &impl Field,
    from: &StateVector,
    depart: Et,
    to: &StateVector,
    arrive: Et,
    acceleration: MetersPerSecondSquared,
    min_coast: Seconds,
) -> Option<Transfer> {
    let time = arrive - depart;
    if time.0 <= min_coast.0 {
        return None;
    }
    // Positions count as velocities over the flight time, so all six numbers are m/s.
    let pack = |s: &StateVector| -> Six {
        let r = (s.r - to.r) / time.0;
        let v = s.v - to.v;
        [r.x, r.y, r.z, v.x, v.y, v.z]
    };
    let unpack = |x: &Six| StateVector {
        r: to.r + Vec3::new(x[0], x[1], x[2]) * time.0,
        v: to.v + Vec3::new(x[3], x[4], x[5]),
    };
    let burns = |x: &Six| free_space_burns(from, &unpack(x), time, acceleration);
    let miss = |b: &Burns| pack(&fly(field, from, depart, arrive, b, |_| {}));
    let done = |g: &Six| {
        let s = unpack(g);
        s.distance_to(to).0 < TRANSFER_POSITION_TOLERANCE.0
            && s.relative_speed(to).0 < TRANSFER_VELOCITY_TOLERANCE.0
    };
    let size = |g: &Six| g.iter().map(|x| x * x).sum::<f64>().sqrt();
    let finish = |b: Burns| {
        (time.0 - b.first_time.0 - b.second_time.0 >= min_coast.0).then(|| {
            let mut steps = Vec::new();
            fly(field, from, depart, arrive, &b, |s| steps.push(*s));
            Transfer { burns: b, steps }
        })
    };

    let mut x: Six = [0.0; 6];
    let mut b = burns(&x)?;
    let mut g = miss(&b);
    let mut best = (size(&g), x, g);
    // Broyden with the inverse Jacobian (Sherman–Morrison).
    let mut inv = [[0.0; 6]; 6];
    for (i, row) in inv.iter_mut().enumerate() {
        row[i] = 1.0;
    }
    for _ in 0..16 {
        if done(&g) {
            return finish(b);
        }
        let step: Six = core::array::from_fn(|i| -(0..6).map(|k| inv[i][k] * g[k]).sum::<f64>());
        // Half steps while the aim cannot be flown.
        let mut scale = 1.0;
        let next = loop {
            let y: Six = core::array::from_fn(|i| x[i] + scale * step[i]);
            if let Some(b) = burns(&y) {
                break Some((y, b));
            }
            scale *= 0.5;
            if scale < 0.1 {
                break None;
            }
        };
        let Some((y, nb)) = next else { break };
        let ng = miss(&nb);
        let dx: Six = core::array::from_fn(|i| y[i] - x[i]);
        let dg: Six = core::array::from_fn(|i| ng[i] - g[i]);
        let hdg: Six = core::array::from_fn(|i| (0..6).map(|k| inv[i][k] * dg[k]).sum());
        let dxh: Six = core::array::from_fn(|k| (0..6).map(|i| dx[i] * inv[i][k]).sum());
        let denominator: f64 = (0..6).map(|i| dx[i] * hdg[i]).sum();
        if denominator.abs() < 1e-300 {
            break;
        }
        for i in 0..6 {
            for k in 0..6 {
                inv[i][k] += (dx[i] - hdg[i]) * dxh[k] / denominator;
            }
        }
        (x, b, g) = (y, nb, ng);
        if size(&g) < best.0 {
            best = (size(&g), x, g);
        }
    }
    // Newton from the best aim so far.
    (_, x, g) = best;
    b = burns(&x)?;
    for _ in 0..10 {
        if done(&g) {
            return finish(b);
        }
        let mut j = [[0.0; 6]; 6];
        for k in 0..6 {
            let mut y = x;
            y[k] += 0.1;
            let column = miss(&burns(&y)?);
            for i in 0..6 {
                j[i][k] = (column[i] - g[i]) / 0.1;
            }
        }
        let step = solve6(j, g)?;
        let mut scale = 1.0;
        loop {
            let y: Six = core::array::from_fn(|i| x[i] - scale * step[i]);
            if let Some(nb) = burns(&y) {
                let ng = miss(&nb);
                if size(&ng) < size(&g) {
                    (x, b, g) = (y, nb, ng);
                    break;
                }
            }
            scale *= 0.5;
            if scale < 0.05 {
                return None;
            }
        }
    }
    done(&g).then(|| finish(b)).flatten()
}
