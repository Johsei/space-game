//! Vectors and attitudes at the interface. Translation only.

use sim::Vec3;

/// Plain vector; the unit is given by the field that carries it.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct Vector {
    /// x component.
    pub x: f64,
    /// y component.
    pub y: f64,
    /// z component.
    pub z: f64,
}

impl From<Vec3> for Vector {
    fn from(v: Vec3) -> Self {
        Self {
            x: v.x,
            y: v.y,
            z: v.z,
        }
    }
}

impl From<Vector> for Vec3 {
    fn from(v: Vector) -> Self {
        Self::new(v.x, v.y, v.z)
    }
}

/// Unit quaternion, body to station frame.
#[derive(Clone, Copy, Debug, PartialEq, uniffi::Record)]
pub struct Quaternion {
    /// x component.
    pub x: f64,
    /// y component.
    pub y: f64,
    /// z component.
    pub z: f64,
    /// Scalar part.
    pub w: f64,
}
