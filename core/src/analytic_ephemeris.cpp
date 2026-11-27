#include <array>
#include <cmath>
#include <stdexcept>

#include "sim/constants.hpp"
#include "sim/ephemeris.hpp"
#include "sim/time.hpp"

namespace sim {
namespace {

using constants::deg_to_rad;

// Elements at J2000 and rates per Julian century, from
// https://ssd.jpl.nasa.gov/planets/approx_pos.html (Table 1, 1800 AD - 2050 AD).
// a [au], e [-], I [deg], L mean longitude [deg], varpi longitude of perihelion [deg],
// Omega longitude of ascending node [deg].
struct Elements {
    double a, a_dot;
    double e, e_dot;
    double i, i_dot;
    double l, l_dot;
    double varpi, varpi_dot;
    double node, node_dot;
};

constexpr std::array<Elements, 8> kTable1{{
    // Mercury
    {0.38709927, 0.00000037, 0.20563593, 0.00001906, 7.00497902, -0.00594749,
     252.25032350, 149472.67411175, 77.45779628, 0.16047689, 48.33076593, -0.12534081},
    // Venus
    {0.72333566, 0.00000390, 0.00677672, -0.00004107, 3.39467605, -0.00078890,
     181.97909950, 58517.81538729, 131.60246718, 0.00268329, 76.67984255, -0.27769418},
    // Earth-Moon barycentre
    {1.00000261, 0.00000562, 0.01671123, -0.00004392, -0.00001531, -0.01294668,
     100.46457166, 35999.37244981, 102.93768193, 0.32327364, 0.0, 0.0},
    // Mars
    {1.52371034, 0.00001847, 0.09339410, 0.00007882, 1.84969142, -0.00813131,
     -4.55343205, 19140.30268499, -23.94362959, 0.44441088, 49.55953891, -0.29257343},
    // Jupiter
    {5.20288700, -0.00011607, 0.04838624, -0.00013253, 1.30439695, -0.00183714,
     34.39644051, 3034.74612775, 14.72847983, 0.21252668, 100.47390909, 0.20469106},
    // Saturn
    {9.53667594, -0.00125060, 0.05386179, -0.00050991, 2.48599187, 0.00193609,
     49.95424423, 1222.49362201, 92.59887831, -0.41897216, 113.66242448, -0.28867794},
    // Uranus
    {19.18916464, -0.00196176, 0.04725744, -0.00004397, 0.77263783, -0.00242939,
     313.23810451, 428.48202785, 170.95427630, 0.40805281, 74.01692503, 0.04240589},
    // Neptune
    {30.06992276, 0.00026291, 0.00859048, 0.00005105, 1.77004347, 0.00035372,
     -55.12002969, 218.45945325, 44.96476227, -0.32241464, 131.78422574, -0.00508664},
}};

// 1800-01-01 and 2050-12-31 (TDB, rounded to the day; table validity is approximate anyway).
constexpr double kValidFrom = time::jd_tdb_to_et(2'378'496.5);
constexpr double kValidUntil = time::jd_tdb_to_et(2'470'171.5);

double wrap_pi(double x) {
    x = std::fmod(x + constants::pi, 2.0 * constants::pi);
    if (x < 0.0) x += 2.0 * constants::pi;
    return x - constants::pi;
}

}  // namespace

double solve_kepler(double mean_anomaly, double eccentricity) {
    const double m = wrap_pi(mean_anomaly);
    double e_anom = eccentricity < 0.8 ? m : constants::pi * (m < 0.0 ? -1.0 : 1.0);
    for (int iter = 0; iter < 30; ++iter) {
        const double f = e_anom - eccentricity * std::sin(e_anom) - m;
        const double fp = 1.0 - eccentricity * std::cos(e_anom);
        const double step = f / fp;
        e_anom -= step;
        if (std::fabs(step) < 1e-15) break;
    }
    return e_anom;
}

Vec3 ecliptic_to_equatorial(const Vec3& v) {
    const double c = std::cos(constants::obliquity_j2000);
    const double s = std::sin(constants::obliquity_j2000);
    return {v.x, c * v.y - s * v.z, s * v.y + c * v.z};
}

Vec3 equatorial_to_ecliptic(const Vec3& v) {
    const double c = std::cos(constants::obliquity_j2000);
    const double s = std::sin(constants::obliquity_j2000);
    return {v.x, c * v.y + s * v.z, -s * v.y + c * v.z};
}

StateVector AnalyticEphemeris::state_ecliptic(Body body, double et) const {
    if (body == Body::Sun) return {};
    if (et < kValidFrom || et > kValidUntil) {
        throw std::out_of_range("AnalyticEphemeris: et outside 1800-2050");
    }
    const int idx = naif_id(body) - 1;
    if (idx < 0 || idx >= static_cast<int>(kTable1.size())) {
        throw std::out_of_range("AnalyticEphemeris: body not supported");
    }
    const Elements& el = kTable1[static_cast<std::size_t>(idx)];
    // Centuries since J2000 directly from et. Going through the Julian date
    // (~2.46e6 days) would quantise time to ~50 microseconds, i.e. ~1 m of Mars motion.
    const double cy = et / (constants::days_per_julian_century * constants::seconds_per_day);

    const double a = (el.a + el.a_dot * cy) * constants::au;
    const double e = el.e + el.e_dot * cy;
    const double inc = (el.i + el.i_dot * cy) * deg_to_rad;
    const double l = (el.l + el.l_dot * cy) * deg_to_rad;
    const double varpi = (el.varpi + el.varpi_dot * cy) * deg_to_rad;
    const double node = (el.node + el.node_dot * cy) * deg_to_rad;
    const double omega = varpi - node;  // argument of perihelion
    const double mean_anomaly = l - varpi;

    const double ecc_anom = solve_kepler(mean_anomaly, e);
    const double cos_e = std::cos(ecc_anom);
    const double sin_e = std::sin(ecc_anom);
    const double sqrt_1me2 = std::sqrt(1.0 - e * e);

    // Mean motion from the tabulated mean-longitude rate (rad/s).
    const double n = el.l_dot * deg_to_rad /
                     (constants::days_per_julian_century * constants::seconds_per_day);
    const double e_dot = n / (1.0 - e * cos_e);

    // Orbital plane: x towards perihelion.
    const double xp = a * (cos_e - e);
    const double yp = a * sqrt_1me2 * sin_e;
    const double vxp = -a * sin_e * e_dot;
    const double vyp = a * sqrt_1me2 * cos_e * e_dot;

    const double co = std::cos(omega), so = std::sin(omega);
    const double cn = std::cos(node), sn = std::sin(node);
    const double ci = std::cos(inc), si = std::sin(inc);

    auto rotate = [&](double x, double y) {
        return Vec3{(co * cn - so * sn * ci) * x + (-so * cn - co * sn * ci) * y,
                    (co * sn + so * cn * ci) * x + (-so * sn + co * cn * ci) * y,
                    (so * si) * x + (co * si) * y};
    };
    return {rotate(xp, yp), rotate(vxp, vyp)};
}

StateVector AnalyticEphemeris::state(Body body, double et) const {
    const StateVector ecl = state_ecliptic(body, et);
    return {ecliptic_to_equatorial(ecl.r), ecliptic_to_equatorial(ecl.v)};
}

double AnalyticEphemeris::valid_from() const { return kValidFrom; }
double AnalyticEphemeris::valid_until() const { return kValidUntil; }

}  // namespace sim
