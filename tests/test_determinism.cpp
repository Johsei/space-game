// Same inputs -> bit-identical outputs within one build. Cross-platform determinism
// is handled by authoritative state sync (see CLAUDE.md), not tested here.
#include <cstring>
#include <vector>

#include "check.hpp"
#include "sim/chebyshev.hpp"
#include "sim/constants.hpp"
#include "sim/ephemeris.hpp"
#include "sim/planner.hpp"
#include "sim/time.hpp"

using namespace sim;

namespace {

std::vector<double> scenario() {
    std::vector<double> out;
    const AnalyticEphemeris eph;
    const double start = time::utc_to_et({2026, 10, 13, 19, 30, 0.0});
    for (int i = 0; i < 200; ++i) {
        const double et = start + i * 3'600.0 * 7.3;
        for (const Body b : {Body::EarthMoonBarycenter, Body::Mars, Body::Jupiter}) {
            const auto s = eph.state(b, et);
            out.insert(out.end(), {s.r.x, s.r.y, s.r.z, s.v.x, s.v.y, s.v.z});
        }
        const double d = (eph.state(Body::Mars, et + 3 * 86400.0).r -
                          eph.state(Body::EarthMoonBarycenter, et).r)
                             .norm();
        const auto r = planner::plan_fixed_arrival(d, 3 * 86400.0, constants::g0 * (1.0 + i % 3),
                                                   2'000e3);
        out.insert(out.end(), {r.profile.delta_v, r.profile.burn_time_s, r.profile.mass_ratio});
    }
    const auto seg = fit_segment([&](double t) { return eph.state(Body::Mars, t).r; }, start,
                                 start + 32 * 86400.0, 12);
    out.insert(out.end(), seg.cx.begin(), seg.cx.end());
    return out;
}

}  // namespace

TEST_CASE("repeated scenario is bit-identical") {
    const auto a = scenario();
    const auto b = scenario();
    CHECK(a.size() == b.size());
    CHECK(std::memcmp(a.data(), b.data(), a.size() * sizeof(double)) == 0);
}

RUN_TESTS()
