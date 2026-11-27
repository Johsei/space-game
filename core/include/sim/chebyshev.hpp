#pragma once

#include <cstdint>
#include <functional>
#include <span>
#include <string>
#include <vector>

#include "sim/vec3.hpp"

// Chebyshev ephemeris segments and the SGEPH v1 file format (see docs/FORMATE.md).
namespace sim {

struct ChebyshevSegment {
    double t0 = 0.0;
    double t1 = 0.0;
    std::vector<double> cx, cy, cz;  // degree + 1 coefficients each, metres

    [[nodiscard]] StateVector evaluate(double t) const;
};

// Evaluate a Chebyshev series and its derivative with respect to tau at tau in [-1, 1].
struct SeriesValue {
    double value;
    double derivative;
};
[[nodiscard]] SeriesValue chebyshev_series(std::span<const double> coeffs, double tau);

// Interpolate position(t) on [t0, t1] at the Chebyshev nodes of the first kind.
// Used by tests and to build caches from other ephemeris sources.
[[nodiscard]] ChebyshevSegment fit_segment(const std::function<Vec3(double)>& position, double t0,
                                           double t1, std::uint32_t degree);

struct ChebyshevBody {
    std::uint32_t body_id = 0;
    std::uint32_t center_id = 10;
    std::uint32_t degree = 0;
    std::vector<ChebyshevSegment> segments;  // contiguous, sorted by t0

    // Throws std::out_of_range if t is outside [segments.front().t0, segments.back().t1].
    [[nodiscard]] StateVector evaluate(double t) const;
};

struct ChebyshevFile {
    std::vector<ChebyshevBody> bodies;

    [[nodiscard]] const ChebyshevBody* find(std::uint32_t body_id) const;

    // Binary (de)serialisation. Throw std::runtime_error on malformed input.
    [[nodiscard]] static ChebyshevFile read(const std::string& path);
    [[nodiscard]] static ChebyshevFile from_bytes(std::span<const std::uint8_t> bytes);
    [[nodiscard]] std::vector<std::uint8_t> to_bytes() const;
    void write(const std::string& path) const;
};

}  // namespace sim
