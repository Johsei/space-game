#pragma once

// Physical constants and unit conversions. All core interfaces use SI units.
namespace sim::constants {

inline constexpr double pi = 3.141592653589793238462643383279502884;
inline constexpr double deg_to_rad = pi / 180.0;
inline constexpr double rad_to_deg = 180.0 / pi;

// Standard gravity (exact by definition), m/s^2.
inline constexpr double g0 = 9.80665;

// Speed of light in vacuum (exact), m/s.
inline constexpr double c = 299'792'458.0;

// Astronomical unit (IAU 2012, exact), m.
inline constexpr double au = 149'597'870'700.0;

// Time.
inline constexpr double seconds_per_day = 86'400.0;
inline constexpr double days_per_julian_century = 36'525.0;
inline constexpr double jd_j2000 = 2'451'545.0;  // JD of J2000.0 (TDB)

// Obliquity of the ecliptic at J2000 (IAU 2006: 84381.406 arcsec), rad.
inline constexpr double obliquity_j2000 = 84'381.406 / 3600.0 * deg_to_rad;

// Heliocentric gravitational parameter GM_sun (DE440), m^3/s^2.
inline constexpr double gm_sun = 1.32712440041279419e20;

}  // namespace sim::constants
