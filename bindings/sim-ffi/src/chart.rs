//! Bindings of the region's chart and of the orbits of its places. Translation only.

use sim::ephemeris::equatorial_to_ecliptic;
use sim::region::{Centre, Place as CorePlace, height};
use sim::{Et, Vec3, chart};

use crate::game::Place;
use crate::scene::Point3;

/// A point on the chart: the Earth at (0, 0), the Moon at (0, 1), y up.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct ChartPoint {
    /// To the right.
    pub x: f64,
    /// Towards the Moon.
    pub y: f64,
}

impl From<chart::ChartPoint> for ChartPoint {
    fn from(p: chart::ChartPoint) -> Self {
        Self { x: p.x, y: p.y }
    }
}

/// Place a position (geocentric, equatorial, m) at `et` on the chart.
#[uniffi::export]
#[must_use]
pub fn chart_point(position: Point3, et: f64) -> ChartPoint {
    chart::point(Vec3::new(position.x_m, position.y_m, position.z_m), Et(et)).into()
}

/// Orbit of a place around its body.
#[derive(Clone, Debug, PartialEq, uniffi::Record)]
pub struct PlaceOrbitView {
    /// Around the Moon instead of the Earth.
    pub around_moon: bool,
    /// Time of one turn in seconds.
    pub period_s: f64,
    /// Speed relative to that body in m/s.
    pub speed_m_per_s: f64,
    /// Closed line relative to that body in the ecliptic of J2000, m.
    pub points: Vec<Point3>,
}

/// Orbit line of a place at `et`, `None` for Fulcrum (it circles neither body).
#[uniffi::export]
#[must_use]
pub fn place_orbit(place: Place, et: f64, samples: u32) -> Option<PlaceOrbitView> {
    let o = CorePlace::from(place).orbit(Et(et), samples as usize)?;
    Some(PlaceOrbitView {
        around_moon: o.around == Centre::Moon,
        period_s: o.period.0,
        speed_m_per_s: o.speed.0,
        points: o
            .points
            .into_iter()
            .map(|p| equatorial_to_ecliptic(p).into())
            .collect(),
    })
}

/// Height above the body a position belongs to.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct HeightView {
    /// Above the Moon instead of the Earth.
    pub over_moon: bool,
    /// Height in m.
    pub height_m: f64,
}

/// Height of a position (geocentric, equatorial, m) at `et`.
#[uniffi::export]
#[must_use]
pub fn height_of(position: Point3, et: f64) -> HeightView {
    let (over, h) = height(Vec3::new(position.x_m, position.y_m, position.z_m), Et(et));
    HeightView {
        over_moon: over == Centre::Moon,
        height_m: h.0,
    }
}
