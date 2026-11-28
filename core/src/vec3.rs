//! Three-component vectors and state vectors.

use core::ops::{Add, Div, Mul, Neg, Sub};

use crate::units::{Meters, MetersPerSecond};

/// Cartesian vector with `f64` components. The unit is given by the context
/// (positions in metres, velocities in m/s).
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Vec3 {
    /// x component.
    pub x: f64,
    /// y component.
    pub y: f64,
    /// z component.
    pub z: f64,
}

impl Vec3 {
    /// Zero vector.
    pub const ZERO: Self = Self::new(0.0, 0.0, 0.0);

    /// Constructor.
    #[must_use]
    pub const fn new(x: f64, y: f64, z: f64) -> Self {
        Self { x, y, z }
    }

    /// Dot product.
    #[must_use]
    pub fn dot(self, o: Self) -> f64 {
        self.x * o.x + self.y * o.y + self.z * o.z
    }

    /// Cross product.
    #[must_use]
    pub fn cross(self, o: Self) -> Self {
        Self::new(
            self.y * o.z - self.z * o.y,
            self.z * o.x - self.x * o.z,
            self.x * o.y - self.y * o.x,
        )
    }

    /// Euclidean norm. `sqrt` is correctly rounded by IEEE 754, so it is identical on all
    /// platforms and needs no libm.
    #[must_use]
    pub fn norm(self) -> f64 {
        self.dot(self).sqrt()
    }
}

impl Add for Vec3 {
    type Output = Self;
    fn add(self, o: Self) -> Self {
        Self::new(self.x + o.x, self.y + o.y, self.z + o.z)
    }
}

impl Sub for Vec3 {
    type Output = Self;
    fn sub(self, o: Self) -> Self {
        Self::new(self.x - o.x, self.y - o.y, self.z - o.z)
    }
}

impl Neg for Vec3 {
    type Output = Self;
    fn neg(self) -> Self {
        Self::new(-self.x, -self.y, -self.z)
    }
}

impl Mul<f64> for Vec3 {
    type Output = Self;
    fn mul(self, s: f64) -> Self {
        Self::new(self.x * s, self.y * s, self.z * s)
    }
}

impl Mul<Vec3> for f64 {
    type Output = Vec3;
    fn mul(self, v: Vec3) -> Vec3 {
        v * self
    }
}

impl Div<f64> for Vec3 {
    type Output = Self;
    fn div(self, s: f64) -> Self {
        Self::new(self.x / s, self.y / s, self.z / s)
    }
}

/// Position and velocity in SI units.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct StateVector {
    /// Position in metres.
    pub r: Vec3,
    /// Velocity in metres per second.
    pub v: Vec3,
}

impl StateVector {
    /// Distance between the positions of two states.
    #[must_use]
    pub fn distance_to(&self, other: &Self) -> Meters {
        Meters((other.r - self.r).norm())
    }

    /// Magnitude of the velocity difference of two states.
    #[must_use]
    pub fn relative_speed(&self, other: &Self) -> MetersPerSecond {
        MetersPerSecond((other.v - self.v).norm())
    }
}
