#include "sim/planner.hpp"

#include <cmath>
#include <cstdio>

#include "sim/constants.hpp"

namespace sim::planner {
namespace {

void fill_propellant(Profile& p, double exhaust_velocity) {
    if (exhaust_velocity > 0.0) {
        p.mass_ratio = mass_ratio(p.delta_v, exhaust_velocity);
        p.propellant_fraction = 1.0 - 1.0 / p.mass_ratio;
    }
    p.g_hours = (p.acceleration / constants::g0) * (2.0 * p.burn_time_s) / 3600.0;
}

// Relative tolerance for treating a == a_min as the brachistochrone limit.
constexpr double kBrachistochroneTolerance = 1e-12;

}  // namespace

double mass_ratio(double delta_v, double exhaust_velocity) {
    return std::exp(delta_v / exhaust_velocity);
}

double delta_v_from_mass_ratio(double ratio, double exhaust_velocity) {
    return exhaust_velocity * std::log(ratio);
}

Profile brachistochrone(double distance_m, double acceleration, double exhaust_velocity) {
    Profile p;
    p.distance_m = distance_m;
    p.acceleration = acceleration;
    p.burn_time_s = std::sqrt(distance_m / acceleration);  // t/2 = sqrt(d/a)
    p.duration_s = 2.0 * p.burn_time_s;
    p.coast_time_s = 0.0;
    p.peak_speed = acceleration * p.burn_time_s;
    p.delta_v = 2.0 * p.peak_speed;
    fill_propellant(p, exhaust_velocity);
    return p;
}

Result profile_for_acceleration(double distance_m, double duration_s, double acceleration,
                                double exhaust_velocity) {
    Result r;
    r.min_acceleration = 4.0 * distance_m / (duration_s * duration_s);
    if (distance_m <= 0.0 || duration_s <= 0.0 || acceleration <= 0.0) {
        r.reason = "distance, duration and acceleration must be positive";
        return r;
    }
    if (acceleration < r.min_acceleration * (1.0 - kBrachistochroneTolerance)) {
        char buf[160];
        std::snprintf(buf, sizeof buf,
                      "arrival too early: needs at least %.3f g, limit is %.3f g",
                      r.min_acceleration / constants::g0, acceleration / constants::g0);
        r.reason = buf;
        return r;
    }

    Profile p;
    p.distance_m = distance_m;
    p.duration_s = duration_s;
    p.acceleration = acceleration;
    const double disc = duration_s * duration_s - 4.0 * distance_m / acceleration;
    // disc can be slightly negative from rounding at the brachistochrone limit.
    p.burn_time_s = 0.5 * (duration_s - std::sqrt(disc > 0.0 ? disc : 0.0));
    p.coast_time_s = duration_s - 2.0 * p.burn_time_s;
    p.peak_speed = acceleration * p.burn_time_s;
    p.delta_v = 2.0 * p.peak_speed;
    fill_propellant(p, exhaust_velocity);

    r.feasible = true;
    r.profile = p;
    return r;
}

Result plan_fixed_arrival(double distance_m, double duration_s, double max_acceleration,
                          double exhaust_velocity) {
    // delta_v(a) is monotonically decreasing in a, so the limit is the optimum.
    return profile_for_acceleration(distance_m, duration_s, max_acceleration, exhaust_velocity);
}

double reachable_distance(double duration_s, double acceleration, double delta_v_budget) {
    if (duration_s <= 0.0 || acceleration <= 0.0 || delta_v_budget <= 0.0) return 0.0;
    const double brachistochrone_dv = acceleration * duration_s;
    if (delta_v_budget >= brachistochrone_dv) {
        return acceleration * duration_s * duration_s / 4.0;
    }
    const double t_b = delta_v_budget / (2.0 * acceleration);
    return acceleration * t_b * (duration_s - t_b);
}

std::vector<Result> compare_accelerations(double distance_m, double duration_s,
                                          const std::vector<double>& accelerations,
                                          double exhaust_velocity) {
    std::vector<Result> out;
    out.reserve(accelerations.size());
    for (const double a : accelerations) {
        out.push_back(profile_for_acceleration(distance_m, duration_s, a, exhaust_velocity));
    }
    return out;
}

}  // namespace sim::planner
