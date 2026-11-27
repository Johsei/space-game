#pragma once

#include <optional>
#include <string_view>

#include "sim/vec3.hpp"

// Ephemerides: positions of solar-system bodies "on rails".
//
// Frame:  heliocentric (Sun centre), equatorial ICRF/J2000.
// Units:  metres, metres per second.
// Time:   et = TDB seconds since J2000.
namespace sim {

// NAIF IDs. Barycentres (1..9) for planets with moons.
enum class Body : int {
    Sun = 10,
    Mercury = 1,
    Venus = 2,
    EarthMoonBarycenter = 3,
    Mars = 4,
    Jupiter = 5,
    Saturn = 6,
    Uranus = 7,
    Neptune = 8,
};

[[nodiscard]] constexpr int naif_id(Body b) { return static_cast<int>(b); }
[[nodiscard]] std::optional<Body> body_from_name(std::string_view name);
[[nodiscard]] std::string_view body_name(Body b);

class Ephemeris {
public:
    virtual ~Ephemeris() = default;

    // Heliocentric state of `body` at `et`. Throws std::out_of_range outside the valid span.
    [[nodiscard]] virtual StateVector state(Body body, double et) const = 0;

    [[nodiscard]] virtual double valid_from() const = 0;
    [[nodiscard]] virtual double valid_until() const = 0;
};

// JPL "Approximate Positions of the Planets", Table 1 (E. M. Standish).
// Keplerian elements with linear rates, valid 1800 AD - 2050 AD.
// Accuracy: arcseconds to a few arcminutes. Good enough for maps and planning,
// replaced by ChebyshevEphemeris (SPICE-derived) in AP-03. No moons.
class AnalyticEphemeris final : public Ephemeris {
public:
    [[nodiscard]] StateVector state(Body body, double et) const override;
    [[nodiscard]] double valid_from() const override;
    [[nodiscard]] double valid_until() const override;

    // Heliocentric ecliptic-of-J2000 state (the elements' native frame). Exposed for tests.
    [[nodiscard]] StateVector state_ecliptic(Body body, double et) const;
};

// Rotation ecliptic-of-J2000 -> equatorial ICRF.
[[nodiscard]] Vec3 ecliptic_to_equatorial(const Vec3& v);
[[nodiscard]] Vec3 equatorial_to_ecliptic(const Vec3& v);

// Solve Kepler's equation M = E - e sin E for E (radians). Fixed iteration cap for determinism.
[[nodiscard]] double solve_kepler(double mean_anomaly, double eccentricity);

}  // namespace sim
