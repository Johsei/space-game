// Planner tests. Expected values are derived by hand from the closed-form
// formulas in docs/KONZEPT.md (sections 4.2-4.4); they reproduce the concept tables.
#include "check.hpp"
#include "sim/constants.hpp"
#include "sim/planner.hpp"

using namespace sim;
using constants::g0;

namespace {
constexpr double kHour = 3600.0;
constexpr double kDay = 86'400.0;
constexpr double kKm = 1000.0;
constexpr double kMarsNear = 78e9;    // m
constexpr double kVe = 2'000e3;       // m/s, starting value from the concept
}  // namespace

// Concept 4.3: t = 2 sqrt(d / a). Tolerance = rounding used in the concept table.
TEST_CASE("brachistochrone reproduces concept table 4.3") {
    struct Row {
        double d, g, expected, unit, tol;
    };
    const Row rows[] = {
        {384'000e3, 0.3, 6.4, kHour, 0.06}, {384'000e3, 1.0, 3.5, kHour, 0.05},
        {384'000e3, 3.0, 2.0, kHour, 0.05}, {1.5e9, 0.3, 13.0, kHour, 0.5},
        {1.5e9, 1.0, 7.0, kHour, 0.2},      {1.5e9, 3.0, 4.0, kHour, 0.05},
        {78e9, 0.3, 3.8, kDay, 0.05},       {78e9, 1.0, 2.1, kDay, 0.05},
        {78e9, 3.0, 1.2, kDay, 0.05},       {380e9, 0.3, 8.3, kDay, 0.05},
        {380e9, 1.0, 4.6, kDay, 0.05},      {380e9, 3.0, 2.6, kDay, 0.05},
        {250e9, 0.3, 6.7, kDay, 0.05},      {250e9, 1.0, 3.7, kDay, 0.05},
        {250e9, 3.0, 2.1, kDay, 0.05},      {630e9, 1.0, 5.9, kDay, 0.05},
        {630e9, 3.0, 3.4, kDay, 0.05},      {1.2e12, 1.0, 8.1, kDay, 0.05},
        {1.2e12, 3.0, 4.7, kDay, 0.05},
    };
    for (const auto& r : rows) {
        const auto p = planner::brachistochrone(r.d, r.g * g0);
        CHECK_NEAR(p.duration_s / r.unit, r.expected, r.tol);
        CHECK_NEAR(p.coast_time_s, 0.0, 0.0);
    }
}

TEST_CASE("peak speed Earth-Mars near at 1 g is about 875 km/s") {
    // v = a * sqrt(d/a) = sqrt(a d) = sqrt(9.80665 * 78e9) = 874.6 km/s
    const auto p = planner::brachistochrone(kMarsNear, g0);
    CHECK_NEAR(p.peak_speed / kKm, 874.6, 0.5);
    CHECK_NEAR(p.delta_v, 2.0 * p.peak_speed, 1e-6);
}

TEST_CASE("Mars in 20 h needs about 6 g") {
    // a_min = 4 d / T^2 = 4 * 78e9 / 72000^2 = 60.19 m/s^2 = 6.14 g
    const auto r = planner::plan_fixed_arrival(kMarsNear, 20 * kHour, 3.0 * g0);
    CHECK(!r.feasible);
    CHECK_NEAR(r.min_acceleration / g0, 6.14, 0.01);
    CHECK(!r.reason.empty());
}

// Concept 4.4: Earth -> Mars (near), arrival in exactly 3 days, v_e = 2000 km/s.
TEST_CASE("travel triangle reproduces concept table 4.4") {
    const double T = 3 * kDay;
    // Brachistochrone limit: a_min = 4 * 78e9 / 259200^2 = 4.644 m/s^2 = 0.4735 g,
    // delta_v = a_min * T = 1203.7 km/s, mass ratio exp(1.2037/2) = 1.824.
    const double a_min = 4.0 * kMarsNear / (T * T);
    const auto brach = planner::profile_for_acceleration(kMarsNear, T, a_min, kVe);
    CHECK(brach.feasible);
    CHECK_NEAR(brach.profile.acceleration / g0, 0.47, 0.005);
    CHECK_NEAR(brach.profile.burn_time_s / kHour, 36.0, 0.01);
    CHECK_NEAR(brach.profile.delta_v / kKm, 1203.7, 0.5);
    CHECK_NEAR(brach.profile.mass_ratio, 1.82, 0.01);
    CHECK_NEAR(brach.profile.coast_time_s, 0.0, 1.0);

    // 1 g: t_b = (T - sqrt(T^2 - 4d/a)) / 2 = 35567 s = 9.88 h, delta_v = 697.6 km/s, MR 1.417
    const auto one_g = planner::plan_fixed_arrival(kMarsNear, T, g0, kVe);
    CHECK(one_g.feasible);
    CHECK_NEAR(one_g.profile.burn_time_s / kHour, 9.9, 0.05);
    CHECK_NEAR(one_g.profile.delta_v / kKm, 697.6, 0.5);
    CHECK_NEAR(one_g.profile.mass_ratio, 1.42, 0.005);
    CHECK_NEAR(one_g.profile.coast_time_s, T - 2 * one_g.profile.burn_time_s, 1e-6);

    // 3 g: t_b = 10667 s = 2.96 h, delta_v = 627.6 km/s, MR 1.369
    const auto three_g = planner::plan_fixed_arrival(kMarsNear, T, 3.0 * g0, kVe);
    CHECK(three_g.feasible);
    CHECK_NEAR(three_g.profile.burn_time_s / kHour, 3.0, 0.05);
    CHECK_NEAR(three_g.profile.delta_v / kKm, 627.6, 0.5);
    CHECK_NEAR(three_g.profile.mass_ratio, 1.37, 0.005);

    // Ordering of the triangle: harder burns save propellant, cost g-hours per g.
    CHECK(three_g.profile.delta_v < one_g.profile.delta_v);
    CHECK(one_g.profile.delta_v < brach.profile.delta_v);
}

TEST_CASE("profile covers the requested distance") {
    // Integrate the piecewise-constant profile analytically:
    // d = 2 * (a t_b^2 / 2) + a t_b * t_coast
    for (const double g : {0.5, 1.0, 2.0, 5.0}) {
        const auto r = planner::plan_fixed_arrival(kMarsNear, 3 * kDay, g * g0);
        CHECK(r.feasible);
        const auto& p = r.profile;
        const double d = p.acceleration * p.burn_time_s * p.burn_time_s + p.peak_speed * p.coast_time_s;
        CHECK_REL(d, kMarsNear, 1e-9);
    }
}

TEST_CASE("delta-v decreases monotonically with acceleration") {
    double previous = 1e300;
    for (double g = 0.48; g < 10.0; g += 0.1) {
        const auto r = planner::plan_fixed_arrival(kMarsNear, 3 * kDay, g * g0);
        CHECK(r.feasible);
        CHECK(r.profile.delta_v < previous);
        previous = r.profile.delta_v;
    }
}

TEST_CASE("rocket equation round trip and drive power from concept 4.2") {
    CHECK_NEAR(planner::delta_v_from_mass_ratio(planner::mass_ratio(700e3, kVe), kVe), 700e3, 1e-6);
    CHECK_NEAR(planner::mass_ratio(0.0, kVe), 1.0, 0.0);
    // Jet power P = F v_e / 2 for 100 t at 1 g with v_e = 2500 km/s: 1.226e12 W
    const double power = 100e3 * g0 * 2'500e3 / 2.0;
    CHECK_NEAR(power / 1e12, 1.2, 0.05);
}

TEST_CASE("reachable distance is the inverse of the fixed-arrival planner") {
    const double T = 3 * kDay;
    const auto r = planner::plan_fixed_arrival(kMarsNear, T, g0, kVe);
    CHECK_REL(planner::reachable_distance(T, g0, r.profile.delta_v), kMarsNear, 1e-9);
    // Unlimited budget -> brachistochrone distance a T^2 / 4.
    CHECK_REL(planner::reachable_distance(T, g0, 1e12), g0 * T * T / 4.0, 1e-12);
    CHECK_NEAR(planner::reachable_distance(T, g0, 0.0), 0.0, 0.0);
}

TEST_CASE("invalid input is rejected with a reason") {
    const auto r = planner::plan_fixed_arrival(-1.0, kDay, g0);
    CHECK(!r.feasible);
    CHECK(!r.reason.empty());
}

RUN_TESTS()
