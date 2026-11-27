// Plausibility tests for the analytic ephemeris against independently known facts
// (orbit sizes, oppositions, Mars close approach). Precise comparison against
// JPL Horizons lives in test_golden.cpp.
#include <cmath>
#include <stdexcept>

#include "check.hpp"
#include "sim/constants.hpp"
#include "sim/ephemeris.hpp"
#include "sim/time.hpp"

using namespace sim;
using constants::au;
using constants::rad_to_deg;

namespace {

const AnalyticEphemeris kEph;

double et_of(int y, int m, int d) { return time::utc_to_et({y, m, d, 0, 0, 0.0}); }

double ecliptic_longitude_deg(Body b, double et) {
    const auto s = kEph.state_ecliptic(b, et);
    return std::atan2(s.r.y, s.r.x) * rad_to_deg;
}

double angle_diff_deg(double a, double b) {
    double d = std::fmod(a - b + 540.0, 360.0) - 180.0;
    return std::fabs(d);
}

}  // namespace

TEST_CASE("Kepler solver residual") {
    for (const double e : {0.0, 0.0167, 0.2056, 0.6, 0.9, 0.99}) {
        for (double m = -3.1; m < 3.1; m += 0.37) {
            const double ea = solve_kepler(m, e);
            CHECK_NEAR(ea - e * std::sin(ea), m, 1e-12);
        }
    }
}

TEST_CASE("frame rotation round trip and obliquity") {
    const Vec3 v{1.0, 2.0, 3.0};
    const Vec3 back = equatorial_to_ecliptic(ecliptic_to_equatorial(v));
    CHECK_NEAR(back.x, 1.0, 1e-15);
    CHECK_NEAR(back.y, 2.0, 1e-15);
    CHECK_NEAR(back.z, 3.0, 1e-15);
    // The ecliptic pole is tilted by 23.439 deg against the equatorial pole.
    const Vec3 pole = ecliptic_to_equatorial({0.0, 0.0, 1.0});
    CHECK_NEAR(std::acos(pole.z) * rad_to_deg, 23.4393, 1e-4);
}

TEST_CASE("orbit radii stay within perihelion/aphelion") {
    struct Range {
        Body b;
        double q, Q;  // au
    };
    // q = a (1 - e), Q = a (1 + e) from the J2000 elements, plus a small margin.
    const Range ranges[] = {
        {Body::Mercury, 0.306, 0.468}, {Body::Venus, 0.717, 0.729},
        {Body::EarthMoonBarycenter, 0.982, 1.018}, {Body::Mars, 1.380, 1.667},
        {Body::Jupiter, 4.94, 5.46}, {Body::Saturn, 9.00, 10.07},
        {Body::Uranus, 18.27, 20.11}, {Body::Neptune, 29.80, 30.33},
    };
    for (double et = et_of(2000, 1, 1); et < et_of(2050, 1, 1); et += 37.0 * 86400.0) {
        for (const auto& r : ranges) {
            const double dist = kEph.state(r.b, et).r.norm() / au;
            CHECK(dist > r.q && dist < r.Q);
        }
    }
}

TEST_CASE("Earth perihelion early January 2026") {
    // Earth perihelion 2026-01-03 at 0.98330 au. The table models the Earth-Moon
    // barycentre, which differs from Earth by ~4700 km (3e-5 au).
    CHECK_NEAR(kEph.state(Body::EarthMoonBarycenter, et_of(2026, 1, 3)).r.norm() / au, 0.9833, 0.0005);
}

TEST_CASE("oppositions: planet and Earth share heliocentric longitude") {
    struct Opposition {
        Body b;
        int y, m, d;
    };
    const Opposition events[] = {
        {Body::Mars, 2025, 1, 16},     // Mars opposition 2025-01-16
        {Body::Jupiter, 2026, 1, 10},  // Jupiter opposition 2026-01-10
        {Body::Saturn, 2025, 9, 21},   // Saturn opposition 2025-09-21
    };
    for (const auto& e : events) {
        const double et = et_of(e.y, e.m, e.d);
        const double diff = angle_diff_deg(ecliptic_longitude_deg(e.b, et),
                                           ecliptic_longitude_deg(Body::EarthMoonBarycenter, et));
        // Earth moves ~1 deg/day relative to the planet; date precision is +-1 day.
        CHECK(diff < 1.5);
    }
}

TEST_CASE("Mars close approach 2025-01-12 at about 0.642 au") {
    const double et = et_of(2025, 1, 12);
    const Vec3 d = kEph.state(Body::Mars, et).r - kEph.state(Body::EarthMoonBarycenter, et).r;
    CHECK_NEAR(d.norm() / au, 0.642, 0.005);
}

TEST_CASE("Earth-Mars light time spans 3 to 22 minutes (concept 4.7)") {
    double min_lt = 1e30, max_lt = 0.0;
    for (double et = et_of(2020, 1, 1); et < et_of(2040, 1, 1); et += 86400.0) {
        const Vec3 d = kEph.state(Body::Mars, et).r - kEph.state(Body::EarthMoonBarycenter, et).r;
        const double lt = d.norm() / constants::c / 60.0;
        min_lt = std::min(min_lt, lt);
        max_lt = std::max(max_lt, lt);
    }
    CHECK(min_lt > 2.9 && min_lt < 3.4);
    CHECK(max_lt > 21.5 && max_lt < 22.5);
}

TEST_CASE("velocity matches finite difference of position") {
    const double et = et_of(2026, 10, 13);
    const double h = 60.0;
    for (const Body b : {Body::Mercury, Body::EarthMoonBarycenter, Body::Mars, Body::Jupiter}) {
        const Vec3 fd = (kEph.state(b, et + h).r - kEph.state(b, et - h).r) / (2.0 * h);
        const Vec3 v = kEph.state(b, et).v;
        // Element rates (precession) are ignored in the analytic velocity: < 0.01 % error.
        CHECK((v - fd).norm() / fd.norm() < 1e-4);
    }
    // Earth's mean orbital speed is 29.78 km/s.
    CHECK_NEAR(kEph.state(Body::EarthMoonBarycenter, et).v.norm() / 1000.0, 29.78, 0.6);
}

TEST_CASE("time resolution: sub-millisecond steps move the planet smoothly") {
    // Regression: computing centuries via the Julian date quantised time to ~50 us.
    const double et = et_of(2026, 10, 13);
    const double dt = 1e-4;
    const auto s = kEph.state(Body::Mars, et);
    const double moved = (kEph.state(Body::Mars, et + dt).r - s.r).norm();
    CHECK_REL(moved, s.v.norm() * dt, 0.02);
}

TEST_CASE("Sun is the origin and validity span is enforced") {
    const auto s = kEph.state(Body::Sun, 0.0);
    CHECK(s.r == Vec3{});
    bool threw = false;
    try {
        (void)kEph.state(Body::Mars, et_of(2100, 1, 1));
    } catch (const std::out_of_range&) {
        threw = true;
    }
    CHECK(threw);
}

TEST_CASE("body names") {
    CHECK(body_from_name("Mars") == Body::Mars);
    CHECK(body_from_name("EARTH") == Body::EarthMoonBarycenter);
    CHECK(!body_from_name("pluto").has_value());
    CHECK(body_name(Body::Jupiter) == "jupiter");
}

RUN_TESTS()
