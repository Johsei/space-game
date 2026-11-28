//! Physical constants and unit conversions. All core interfaces use SI units.

/// Pi.
pub const PI: f64 = core::f64::consts::PI;
/// Degrees to radians.
pub const DEG_TO_RAD: f64 = PI / 180.0;
/// Radians to degrees.
pub const RAD_TO_DEG: f64 = 180.0 / PI;

/// Standard gravity (exact by definition), m/s².
pub const G0: f64 = 9.80665;

/// Speed of light in vacuum (exact), m/s.
pub const C: f64 = 299_792_458.0;

/// Astronomical unit (IAU 2012, exact), m.
pub const AU: f64 = 149_597_870_700.0;

/// Seconds per day.
pub const SECONDS_PER_DAY: f64 = 86_400.0;
/// Days per Julian century.
pub const DAYS_PER_JULIAN_CENTURY: f64 = 36_525.0;
/// Julian date of J2000.0 (TDB).
pub const JD_J2000: f64 = 2_451_545.0;

/// Obliquity of the ecliptic at J2000 (IAU 2006: 84381.406 arcsec), rad.
pub const OBLIQUITY_J2000: f64 = 84_381.406 / 3600.0 * DEG_TO_RAD;

/// Heliocentric gravitational parameter GM_sun (DE440: 1.32712440041279419e20), m³/s².
/// Written in the shortest form that gives the same `f64`.
pub const GM_SUN: f64 = 1.327_124_400_412_794_2e20;
