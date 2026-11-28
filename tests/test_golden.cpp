// Golden test: analytic ephemeris vs. JPL Horizons vectors.
// Data: tests/golden/horizons_planets.csv, created by tools/fetch_horizons.py.
// Skipped (exit code 77) when the file is missing.
#include <cmath>
#include <cstdio>
#include <fstream>
#include <map>
#include <sstream>
#include <string>

#include "check.hpp"
#include "sim/constants.hpp"
#include "sim/ephemeris.hpp"
#include "sim/time.hpp"

#ifndef SIM_GOLDEN_DIR
#error "SIM_GOLDEN_DIR must be defined by the build"
#endif

using namespace sim;

TEST_CASE("analytic ephemeris within table-1 accuracy of Horizons") {
    const std::string path = std::string(SIM_GOLDEN_DIR) + "/horizons_planets.csv";
    std::ifstream in(path);
    if (!in) SKIP("no golden data; run tools/fetch_horizons.py");

    // Heliocentric direction error (deg) and relative radius error.
    // JPL quotes nominal errors for Table 1 (1800-2050) in heliocentric longitude, latitude
    // and distance (ssd.jpl.nasa.gov/planets/approx_pos.html): longitude 15" Mercury,
    // 20" Venus, 20" EM barycentre, 40" Mars, 400" Jupiter, 600" Saturn, 50" Uranus,
    // 10" Neptune. These are nominal, not hard bounds: against Horizons 2000-2050 (step 73 d)
    // the worst cases are Jupiter 0.143 deg = 516" (2046-2049, near the end of validity)
    // and Saturn 0.155 deg = 558" (2005-2008). An independent reimplementation from the
    // published elements reproduces these values, so they are inherent to Table 1.
    // Jupiter 0.15 deg and Saturn 0.17 deg (~ the 600" nominal) cover them; decided by the
    // project owner on 28.11.2026 (docs/STUFE-1.md, AP-02). In 2026-2031 Jupiter stays
    // below 0.05 deg and Saturn below 0.08 deg. Tolerances get tightened for
    // ChebyshevEphemeris in AP-03.
    const std::map<int, std::pair<double, double>> tolerance{
        {1, {0.02, 2e-4}}, {2, {0.02, 2e-4}}, {3, {0.02, 2e-4}}, {4, {0.03, 3e-4}},
        {5, {0.15, 1e-3}}, {6, {0.17, 2e-3}}, {7, {0.10, 1e-3}}, {8, {0.05, 1e-3}},
    };

    const AnalyticEphemeris eph;
    std::string line;
    std::getline(in, line);  // header
    int rows = 0;
    std::map<int, double> worst_angle;
    while (std::getline(in, line)) {
        if (line.empty() || line[0] == '#') continue;
        std::stringstream ss(line);
        std::string field;
        double v[8];
        for (double& x : v) {
            std::getline(ss, field, ',');
            x = std::stod(field);
        }
        const int id = static_cast<int>(v[0]);
        const auto tol = tolerance.find(id);
        if (tol == tolerance.end()) continue;
        const double et = time::jd_tdb_to_et(v[1]);
        const Vec3 ref{v[2] * 1e3, v[3] * 1e3, v[4] * 1e3};
        const Vec3 got = eph.state(static_cast<Body>(id), et).r;
        const double cos_angle = got.dot(ref) / (got.norm() * ref.norm());
        const double angle = std::acos(std::fmin(1.0, cos_angle)) * constants::rad_to_deg;
        const double radius = std::fabs(got.norm() - ref.norm()) / ref.norm();
        CHECK(angle < tol->second.first);
        CHECK(radius < tol->second.second);
        worst_angle[id] = std::fmax(worst_angle[id], angle);
        ++rows;
    }
    CHECK(rows > 0);
    for (const auto& [id, a] : worst_angle) {
        std::printf("  body %d: worst heliocentric direction error %.4f deg\n", id, a);
    }
}

RUN_TESTS()
