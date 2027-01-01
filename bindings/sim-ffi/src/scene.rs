//! Bindings of the 3D view's display model (AP-13, `sim::scene`).
//!
//! Translation only (architecture rule 1). Frame: heliocentric, ecliptic of J2000, metres.

use sim::scene::{self, SceneBody as CoreSceneBody};
use sim::{Et, Vec3};

use crate::{CoreError, ephemeris_error};

/// Bodies of the 3D view.
#[derive(Clone, Copy, Debug, PartialEq, Eq, uniffi::Enum)]
pub enum SceneBody {
    /// The Sun.
    Sun,
    /// Mercury.
    Mercury,
    /// Venus.
    Venus,
    /// The Earth itself (not the Earth–Moon barycentre).
    Earth,
    /// The Moon.
    Moon,
    /// Mars.
    Mars,
    /// Jupiter.
    Jupiter,
    /// Saturn.
    Saturn,
    /// Uranus.
    Uranus,
    /// Neptune.
    Neptune,
    /// Io.
    Io,
    /// Europa.
    Europa,
    /// Ganymede.
    Ganymede,
    /// Callisto.
    Callisto,
    /// Titan.
    Titan,
    /// Titania.
    Titania,
    /// Triton.
    Triton,
}

impl From<SceneBody> for CoreSceneBody {
    fn from(b: SceneBody) -> Self {
        match b {
            SceneBody::Sun => Self::Sun,
            SceneBody::Mercury => Self::Mercury,
            SceneBody::Venus => Self::Venus,
            SceneBody::Earth => Self::Earth,
            SceneBody::Moon => Self::Moon,
            SceneBody::Mars => Self::Mars,
            SceneBody::Jupiter => Self::Jupiter,
            SceneBody::Saturn => Self::Saturn,
            SceneBody::Uranus => Self::Uranus,
            SceneBody::Neptune => Self::Neptune,
            SceneBody::Io => Self::Io,
            SceneBody::Europa => Self::Europa,
            SceneBody::Ganymede => Self::Ganymede,
            SceneBody::Callisto => Self::Callisto,
            SceneBody::Titan => Self::Titan,
            SceneBody::Titania => Self::Titania,
            SceneBody::Triton => Self::Triton,
        }
    }
}

impl From<CoreSceneBody> for SceneBody {
    fn from(b: CoreSceneBody) -> Self {
        match b {
            CoreSceneBody::Sun => Self::Sun,
            CoreSceneBody::Mercury => Self::Mercury,
            CoreSceneBody::Venus => Self::Venus,
            CoreSceneBody::Earth => Self::Earth,
            CoreSceneBody::Moon => Self::Moon,
            CoreSceneBody::Mars => Self::Mars,
            CoreSceneBody::Jupiter => Self::Jupiter,
            CoreSceneBody::Saturn => Self::Saturn,
            CoreSceneBody::Uranus => Self::Uranus,
            CoreSceneBody::Neptune => Self::Neptune,
            CoreSceneBody::Io => Self::Io,
            CoreSceneBody::Europa => Self::Europa,
            CoreSceneBody::Ganymede => Self::Ganymede,
            CoreSceneBody::Callisto => Self::Callisto,
            CoreSceneBody::Titan => Self::Titan,
            CoreSceneBody::Titania => Self::Titania,
            CoreSceneBody::Triton => Self::Triton,
        }
    }
}

/// A point in the scene frame, m (game functions use it for vectors of the region frame).
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct Point3 {
    /// x in m (towards the vernal equinox of J2000).
    pub x_m: f64,
    /// y in m.
    pub y_m: f64,
    /// z in m (ecliptic north).
    pub z_m: f64,
}

impl From<Vec3> for Point3 {
    fn from(v: Vec3) -> Self {
        Self {
            x_m: v.x,
            y_m: v.y,
            z_m: v.z,
        }
    }
}

fn point(v: Vec3) -> Point3 {
    Point3 {
        x_m: v.x,
        y_m: v.y,
        z_m: v.z,
    }
}

/// A body as the 3D view draws it at one moment.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct SceneBodyView {
    /// Which body.
    pub body: SceneBody,
    /// Position (scene frame), m.
    pub position: Point3,
    /// Equatorial radius, m.
    pub equatorial_radius_m: f64,
    /// Polar radius, m.
    pub polar_radius_m: f64,
    /// North pole, unit vector (scene frame).
    pub pole: Point3,
    /// Prime meridian, unit vector (scene frame).
    pub prime_meridian: Point3,
}

/// All bodies of the view at `et`.
///
/// # Errors
/// [`CoreError::Ephemeris`] outside 1800-2050.
#[uniffi::export]
pub fn scene_bodies(et: f64) -> Result<Vec<SceneBodyView>, CoreError> {
    CoreSceneBody::ALL
        .iter()
        .map(|&b| {
            let f = b.figure();
            let o = scene::orientation(b, Et(et));
            Ok(SceneBodyView {
                body: b.into(),
                position: point(scene::position(b, Et(et)).map_err(ephemeris_error)?),
                equatorial_radius_m: f.equatorial_radius.0,
                polar_radius_m: f.polar_radius.0,
                pole: point(o.pole),
                prime_meridian: point(o.prime_meridian),
            })
        })
        .collect()
}

/// Orbit line of a body, closed polyline with `samples` + 1 points. The lines of
/// moons are relative to their planet (add its position), all others are heliocentric.
///
/// # Errors
/// [`CoreError::Ephemeris`] if the ephemeris has no data.
#[uniffi::export]
pub fn scene_orbit(body: SceneBody, et: f64, samples: u32) -> Result<Vec<Point3>, CoreError> {
    scene::orbit(body.into(), Et(et), samples as usize)
        .map(|v| v.into_iter().map(point).collect())
        .map_err(ephemeris_error)
}

/// A position of the Earth region (geocentric, equatorial) in the scene frame.
///
/// # Errors
/// [`CoreError::Ephemeris`] outside 1800-2050.
#[uniffi::export]
pub fn scene_from_region(local: Point3, et: f64) -> Result<Point3, CoreError> {
    scene::from_region(Vec3::new(local.x_m, local.y_m, local.z_m), Et(et))
        .map(point)
        .map_err(ephemeris_error)
}

/// What a list of bodies tells of one; never changes.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct BodyFacts {
    /// Which body.
    pub body: SceneBody,
    /// Equatorial radius, m.
    pub radius_m: f64,
    /// Gravity at the equator, m/s².
    pub gravity_m_per_s2: f64,
    /// Time of one turn against the stars, s; negative: backwards.
    pub turn_s: f64,
    /// Time of one orbit, s; unset for the Sun.
    pub orbit_s: Option<f64>,
}

/// All bodies of the view.
#[uniffi::export]
#[must_use]
pub fn body_facts() -> Vec<BodyFacts> {
    CoreSceneBody::ALL
        .iter()
        .map(|&b| {
            let f = scene::facts(b);
            BodyFacts {
                body: b.into(),
                radius_m: b.figure().equatorial_radius.0,
                gravity_m_per_s2: f.gravity,
                turn_s: f.turn.0,
                orbit_s: f.orbit.map(|t| t.0),
            }
        })
        .collect()
}

/// How far a body is.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct BodyWay {
    /// Which body.
    pub body: SceneBody,
    /// To its surface, m.
    pub distance_m: f64,
    /// How long light needs for it, s.
    pub light_s: f64,
}

/// How far all bodies are from a place of the scene.
///
/// # Errors
/// [`CoreError::Ephemeris`] outside 1800-2050.
#[uniffi::export]
pub fn body_ways(from: Point3, et: f64) -> Result<Vec<BodyWay>, CoreError> {
    let ways =
        scene::ways(Vec3::new(from.x_m, from.y_m, from.z_m), Et(et)).map_err(ephemeris_error)?;
    Ok(ways
        .into_iter()
        .map(|(body, far, light)| BodyWay {
            body: body.into(),
            distance_m: far.0,
            light_s: light.0,
        })
        .collect())
}

/// Saturn's rings for drawing, radii in m.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct SaturnRings {
    /// Inner edge of the C ring.
    pub inner_m: f64,
    /// Outer edge of the A ring.
    pub outer_m: f64,
    /// Inner edge of the Cassini division.
    pub cassini_inner_m: f64,
    /// Outer edge of the Cassini division.
    pub cassini_outer_m: f64,
}

/// Saturn's ring radii.
#[uniffi::export]
#[must_use]
pub fn saturn_rings() -> SaturnRings {
    SaturnRings {
        inner_m: scene::SATURN_RING_INNER.0,
        outer_m: scene::SATURN_RING_OUTER.0,
        cassini_inner_m: scene::SATURN_CASSINI_DIVISION.0.0,
        cassini_outer_m: scene::SATURN_CASSINI_DIVISION.1.0,
    }
}
