//! Physical quantities as newtypes.
//!
//! Every public interface of the core takes and returns these types, so a distance cannot be
//! passed where a duration is expected. Inside the functions the plain `f64` value in SI units
//! is used (`.0` or [`Meters::value`]). Conversions to km, hours or g exist only as explicitly
//! named helpers for the edges (CLI, UI).

use core::ops::{Add, AddAssign, Div, Mul, Neg, Sub, SubAssign};

use crate::constants;

macro_rules! scalar_unit {
    ($(#[$meta:meta])* $name:ident) => {
        $(#[$meta])*
        #[derive(Clone, Copy, Debug, Default, PartialEq, PartialOrd)]
        pub struct $name(pub f64);

        impl $name {
            /// Zero.
            pub const ZERO: Self = Self(0.0);

            /// Raw value in SI units.
            #[must_use]
            pub const fn value(self) -> f64 {
                self.0
            }

            /// Absolute value.
            #[must_use]
            pub const fn abs(self) -> Self {
                Self(self.0.abs())
            }
        }

        impl Add for $name {
            type Output = Self;
            fn add(self, rhs: Self) -> Self {
                Self(self.0 + rhs.0)
            }
        }

        impl Sub for $name {
            type Output = Self;
            fn sub(self, rhs: Self) -> Self {
                Self(self.0 - rhs.0)
            }
        }

        impl AddAssign for $name {
            fn add_assign(&mut self, rhs: Self) {
                self.0 += rhs.0;
            }
        }

        impl SubAssign for $name {
            fn sub_assign(&mut self, rhs: Self) {
                self.0 -= rhs.0;
            }
        }

        impl Neg for $name {
            type Output = Self;
            fn neg(self) -> Self {
                Self(-self.0)
            }
        }

        impl Mul<f64> for $name {
            type Output = Self;
            fn mul(self, rhs: f64) -> Self {
                Self(self.0 * rhs)
            }
        }

        impl Mul<$name> for f64 {
            type Output = $name;
            fn mul(self, rhs: $name) -> $name {
                $name(self * rhs.0)
            }
        }

        impl Div<f64> for $name {
            type Output = Self;
            fn div(self, rhs: f64) -> Self {
                Self(self.0 / rhs)
            }
        }

        /// Ratio of two quantities of the same kind (dimensionless).
        impl Div for $name {
            type Output = f64;
            fn div(self, rhs: Self) -> f64 {
                self.0 / rhs.0
            }
        }
    };
}

scalar_unit!(
    /// Length in metres.
    Meters
);
scalar_unit!(
    /// Duration in seconds (SI seconds, no time scale attached).
    Seconds
);
scalar_unit!(
    /// Speed in metres per second.
    MetersPerSecond
);
scalar_unit!(
    /// Acceleration in metres per second squared.
    MetersPerSecondSquared
);
scalar_unit!(
    /// Plane angle in radians.
    Radians
);
scalar_unit!(
    /// Mass in kilograms.
    Kilograms
);

impl Kilograms {
    /// Edge conversion from tonnes.
    #[must_use]
    pub const fn from_tonnes(t: f64) -> Self {
        Self(t * 1000.0)
    }

    /// Edge conversion to tonnes.
    #[must_use]
    pub const fn as_tonnes(self) -> f64 {
        self.0 / 1000.0
    }
}

impl Meters {
    /// Edge conversion from kilometres.
    #[must_use]
    pub const fn from_km(km: f64) -> Self {
        Self(km * 1000.0)
    }

    /// Edge conversion to kilometres.
    #[must_use]
    pub const fn as_km(self) -> f64 {
        self.0 / 1000.0
    }
}

impl Seconds {
    /// Edge conversion from hours.
    #[must_use]
    pub const fn from_hours(h: f64) -> Self {
        Self(h * 3600.0)
    }

    /// Edge conversion from days of 86 400 s.
    #[must_use]
    pub const fn from_days(d: f64) -> Self {
        Self(d * constants::SECONDS_PER_DAY)
    }

    /// Edge conversion to hours.
    #[must_use]
    pub const fn as_hours(self) -> f64 {
        self.0 / 3600.0
    }

    /// Edge conversion to days of 86 400 s.
    #[must_use]
    pub const fn as_days(self) -> f64 {
        self.0 / constants::SECONDS_PER_DAY
    }
}

impl MetersPerSecond {
    /// Edge conversion from km/s.
    #[must_use]
    pub const fn from_km_per_s(v: f64) -> Self {
        Self(v * 1000.0)
    }

    /// Edge conversion to km/s.
    #[must_use]
    pub const fn as_km_per_s(self) -> f64 {
        self.0 / 1000.0
    }
}

impl MetersPerSecondSquared {
    /// Edge conversion from multiples of standard gravity.
    #[must_use]
    pub const fn from_g(g: f64) -> Self {
        Self(g * constants::G0)
    }

    /// Edge conversion to multiples of standard gravity.
    #[must_use]
    pub const fn as_g(self) -> f64 {
        self.0 / constants::G0
    }
}

impl Radians {
    /// Edge conversion from degrees.
    #[must_use]
    pub const fn from_degrees(deg: f64) -> Self {
        Self(deg * constants::DEG_TO_RAD)
    }

    /// Edge conversion to degrees.
    #[must_use]
    pub const fn as_degrees(self) -> f64 {
        self.0 * constants::RAD_TO_DEG
    }
}

/// Acceleration times duration gives speed.
impl Mul<Seconds> for MetersPerSecondSquared {
    type Output = MetersPerSecond;
    fn mul(self, rhs: Seconds) -> MetersPerSecond {
        MetersPerSecond(self.0 * rhs.0)
    }
}

/// Speed times duration gives length.
impl Mul<Seconds> for MetersPerSecond {
    type Output = Meters;
    fn mul(self, rhs: Seconds) -> Meters {
        Meters(self.0 * rhs.0)
    }
}

/// Speed divided by duration gives acceleration.
impl Div<Seconds> for MetersPerSecond {
    type Output = MetersPerSecondSquared;
    fn div(self, rhs: Seconds) -> MetersPerSecondSquared {
        MetersPerSecondSquared(self.0 / rhs.0)
    }
}

/// Length divided by duration gives speed.
impl Div<Seconds> for Meters {
    type Output = MetersPerSecond;
    fn div(self, rhs: Seconds) -> MetersPerSecond {
        MetersPerSecond(self.0 / rhs.0)
    }
}

/// A point in time: TDB seconds since J2000.0 (`et`), the only internal time of the core.
#[derive(Clone, Copy, Debug, Default, PartialEq, PartialOrd)]
pub struct Et(pub f64);

impl Et {
    /// J2000.0 itself.
    pub const J2000: Self = Self(0.0);

    /// Raw value: TDB seconds since J2000.0.
    #[must_use]
    pub const fn value(self) -> f64 {
        self.0
    }
}

impl Add<Seconds> for Et {
    type Output = Self;
    fn add(self, rhs: Seconds) -> Self {
        Self(self.0 + rhs.0)
    }
}

impl Sub<Seconds> for Et {
    type Output = Self;
    fn sub(self, rhs: Seconds) -> Self {
        Self(self.0 - rhs.0)
    }
}

impl Sub for Et {
    type Output = Seconds;
    fn sub(self, rhs: Self) -> Seconds {
        Seconds(self.0 - rhs.0)
    }
}

/// A point in time as POSIX/Unix seconds (UTC, leap seconds not counted). Edge type only.
#[derive(Clone, Copy, Debug, Default, PartialEq, PartialOrd)]
pub struct UnixTime(pub f64);

impl UnixTime {
    /// Raw value: seconds since 1970-01-01T00:00:00 UTC without leap seconds.
    #[must_use]
    pub const fn value(self) -> f64 {
        self.0
    }
}
