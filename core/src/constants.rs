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

/// Geocentric gravitational parameter GM_earth (IERS 2010 / EGM2008: 3.986004418e14), m³/s².
pub const GM_EARTH: f64 = 3.986_004_418e14;

/// Selenocentric gravitational parameter GM_moon (DE440: 4902.800118 km³/s²), m³/s².
pub const GM_MOON: f64 = 4.902_800_118e12;

/// Earth/Moon mass ratio (DE440 EMRAT).
pub const EARTH_MOON_MASS_RATIO: f64 = 81.300_568_221_497_2;

/// Equatorial radius of the Earth (WGS 84), m.
pub const EARTH_RADIUS: f64 = 6_378_137.0;

/// Mean radius of the Moon (IAU), m.
pub const MOON_RADIUS: f64 = 1_737_400.0;

/// Rotations of the Earth Rotation Angle per UT1 day (IERS 2010: 1.00273781191135448),
/// written in the shortest form that gives the same `f64`.
pub const EARTH_ROTATIONS_PER_DAY: f64 = 1.002_737_811_911_354_6;

/// Rotation rate of the Earth Rotation Angle, rad/s.
pub const EARTH_ROTATION_RATE: f64 = 2.0 * PI * EARTH_ROTATIONS_PER_DAY / SECONDS_PER_DAY;
