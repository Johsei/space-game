#pragma once

#include <string>
#include <vector>

// Travel planner, 1D straight-line model.
//
// Simplifications (deliberate for AP-01, replaced by the integrator in AP-04):
//   - straight line from rest to rest, no gravity, no orbital velocity matching
//   - constant thrust acceleration during burns (mass loss ignored for the
//     acceleration profile; it is accounted for in the mass ratio only)
//
// Profiles for a fixed arrival time T over distance d:
//   Burn - coast - burn with acceleration a and burn time t_b per burn:
//       d = a * t_b * (T - t_b)  ->  t_b = (T - sqrt(T^2 - 4 d / a)) / 2
//       delta_v = 2 * a * t_b,  peak speed = a * t_b
//   Feasible only if a >= a_min = 4 d / T^2. At a = a_min the coast phase vanishes
//   (brachistochrone: t_b = T / 2, delta_v = a_min * T).
//
// Key property: for fixed d and T, delta_v decreases monotonically with a.
// The propellant-optimal profile within a g limit is therefore always
// "burn at the limit, coast in between". The real trade-off is propellant
// versus g-load on the crew.
namespace sim::planner {

struct Profile {
    double distance_m = 0.0;
    double duration_s = 0.0;       // departure to arrival
    double acceleration = 0.0;     // m/s^2 during burns
    double burn_time_s = 0.0;      // per burn (acceleration and deceleration burn are equal)
    double coast_time_s = 0.0;     // zero-g coast between the burns
    double delta_v = 0.0;          // m/s, total
    double peak_speed = 0.0;       // m/s
    double mass_ratio = 1.0;       // m_start / m_end (Tsiolkovsky), 1 if exhaust velocity unknown
    double propellant_fraction = 0.0;  // propellant mass / start mass
    double g_hours = 0.0;          // acceleration in g times total burn time in hours (crew load proxy)
};

struct Result {
    bool feasible = false;
    Profile profile;
    std::string reason;            // filled when not feasible
    double min_acceleration = 0.0; // a_min = 4 d / T^2 needed for the requested arrival
};

// Fastest trip at constant acceleration (accelerate to midpoint, flip, decelerate).
[[nodiscard]] Profile brachistochrone(double distance_m, double acceleration,
                                      double exhaust_velocity = 0.0);

// Arrive after exactly `duration_s`, never exceeding `max_acceleration`.
// Returns the propellant-optimal profile (burn at max_acceleration, coast in between).
[[nodiscard]] Result plan_fixed_arrival(double distance_m, double duration_s,
                                        double max_acceleration, double exhaust_velocity = 0.0);

// Profile for a fixed arrival using exactly `acceleration` during the burns.
[[nodiscard]] Result profile_for_acceleration(double distance_m, double duration_s,
                                              double acceleration, double exhaust_velocity = 0.0);

// Tsiolkovsky.
[[nodiscard]] double mass_ratio(double delta_v, double exhaust_velocity);
[[nodiscard]] double delta_v_from_mass_ratio(double mass_ratio, double exhaust_velocity);

// Maximum straight-line distance reachable in `duration_s` with acceleration `a`
// and a delta-v budget. Basis for the reachability map (isochrones).
[[nodiscard]] double reachable_distance(double duration_s, double acceleration,
                                        double delta_v_budget);

// Travel-triangle table: the same trip at several accelerations.
[[nodiscard]] std::vector<Result> compare_accelerations(double distance_m, double duration_s,
                                                        const std::vector<double>& accelerations,
                                                        double exhaust_velocity = 0.0);

}  // namespace sim::planner
