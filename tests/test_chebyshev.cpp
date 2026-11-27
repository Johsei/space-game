#include <cmath>
#include <stdexcept>
#include <vector>

#include "check.hpp"
#include "sim/chebyshev.hpp"
#include "sim/ephemeris.hpp"
#include "sim/time.hpp"

using namespace sim;

TEST_CASE("series value and derivative") {
    // x^2 = 0.5 T0 + 0.5 T2  -> value 0.09 and derivative 0.6 at x = 0.3
    const std::vector<double> c{0.5, 0.0, 0.5};
    const auto s = chebyshev_series(c, 0.3);
    CHECK_NEAR(s.value, 0.09, 1e-15);
    CHECK_NEAR(s.derivative, 0.6, 1e-15);
    // x^3 = 0.75 T1 + 0.25 T3 -> derivative 3 x^2
    const std::vector<double> c3{0.0, 0.75, 0.0, 0.25};
    const auto s3 = chebyshev_series(c3, -0.7);
    CHECK_NEAR(s3.value, -0.343, 1e-15);
    CHECK_NEAR(s3.derivative, 1.47, 1e-14);
}

TEST_CASE("fitted segment reproduces Mars over 32 days") {
    const AnalyticEphemeris eph;
    const double t0 = time::utc_to_et({2026, 10, 1, 0, 0, 0.0});
    const double t1 = t0 + 32.0 * 86400.0;
    const auto pos = [&](double t) { return eph.state(Body::Mars, t).r; };
    const ChebyshevSegment seg = fit_segment(pos, t0, t1, 12);
    for (double t = t0; t <= t1; t += 0.37 * 86400.0) {
        const StateVector fit = seg.evaluate(t);
        const StateVector ref = eph.state(Body::Mars, t);
        CHECK((fit.r - ref.r).norm() < 0.05);  // metres
        // Compare against the finite difference of the reference position: the analytic
        // velocity ignores the slow element rates, the fit derivative does not.
        const double h = 30.0;
        const Vec3 fd = (pos(t + h) - pos(t - h)) / (2.0 * h);
        CHECK((fit.v - fd).norm() < 1e-3);  // m/s
    }
}

TEST_CASE("SGEPH round trip") {
    ChebyshevFile file;
    ChebyshevBody body;
    body.body_id = 4;
    body.center_id = 10;
    body.degree = 2;
    body.segments.push_back({0.0, 10.0, {1, 2, 3}, {4, 5, 6}, {7, 8, 9}});
    body.segments.push_back({10.0, 20.0, {1, 2, 3}, {4, 5, 6}, {7, 8, 9}});
    file.bodies.push_back(body);

    const auto bytes = file.to_bytes();
    // header 16 + body header 16 + 2 segments * (2 + 3*3) doubles
    CHECK(bytes.size() == 16 + 16 + 2 * 11 * 8);
    const auto back = ChebyshevFile::from_bytes(bytes);
    CHECK(back.bodies.size() == 1);
    const auto* mars = back.find(4);
    CHECK(mars != nullptr);
    CHECK(mars->segments.size() == 2);
    CHECK(mars->segments[1].cz[2] == 9.0);
    CHECK(back.find(5) == nullptr);

    // Evaluation picks the right segment, including the boundaries.
    CHECK_NEAR(mars->evaluate(0.0).r.x, 1 - 2 + 3, 1e-12);   // tau = -1
    CHECK_NEAR(mars->evaluate(20.0).r.x, 1 + 2 + 3, 1e-12);  // tau = +1
}

TEST_CASE("SGEPH rejects malformed data") {
    auto expect_throw = [](std::vector<std::uint8_t> bytes) {
        bool threw = false;
        try {
            (void)ChebyshevFile::from_bytes(bytes);
        } catch (const std::runtime_error&) {
            threw = true;
        }
        CHECK(threw);
    };
    ChebyshevFile file;
    ChebyshevBody body;
    body.degree = 0;
    body.segments.push_back({0.0, 10.0, {1}, {1}, {1}});
    body.segments.push_back({11.0, 20.0, {1}, {1}, {1}});  // gap -> not contiguous
    file.bodies.push_back(body);
    expect_throw(file.to_bytes());

    file.bodies[0].segments.pop_back();
    auto good = file.to_bytes();
    auto bad_magic = good;
    bad_magic[0] = 'X';
    expect_throw(bad_magic);
    auto truncated = good;
    truncated.pop_back();
    expect_throw(truncated);
    auto trailing = good;
    trailing.push_back(0);
    expect_throw(trailing);
}

RUN_TESTS()
