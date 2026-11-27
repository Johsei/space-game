#include <array>
#include <cctype>
#include <string>
#include <utility>

#include "sim/ephemeris.hpp"

namespace sim {
namespace {

constexpr std::array<std::pair<Body, std::string_view>, 9> kNames{{
    {Body::Sun, "sun"},
    {Body::Mercury, "mercury"},
    {Body::Venus, "venus"},
    {Body::EarthMoonBarycenter, "earth"},
    {Body::Mars, "mars"},
    {Body::Jupiter, "jupiter"},
    {Body::Saturn, "saturn"},
    {Body::Uranus, "uranus"},
    {Body::Neptune, "neptune"},
}};

}  // namespace

std::optional<Body> body_from_name(std::string_view name) {
    std::string lower(name);
    for (char& ch : lower) ch = static_cast<char>(std::tolower(static_cast<unsigned char>(ch)));
    for (const auto& [body, n] : kNames) {
        if (lower == n) return body;
    }
    return std::nullopt;
}

std::string_view body_name(Body b) {
    for (const auto& [body, n] : kNames) {
        if (body == b) return n;
    }
    return "unknown";
}

}  // namespace sim
