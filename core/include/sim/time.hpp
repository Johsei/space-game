#pragma once

#include <cstdint>
#include <optional>
#include <string>
#include <string_view>

// Time scales.
//
// The core uses one internal time: `et`, seconds since J2000.0 in TDB
// (Barycentric Dynamical Time), the time scale of the JPL ephemerides.
// UTC only appears at the edges (UI, CLI, server clock).
//
//   TT  = TAI + 32.184 s
//   TAI = UTC + (leap seconds)
//   TDB = TT + ~1.66 ms * sin(g) (periodic, Fairhead/Bretagnon leading terms)
namespace sim::time {

struct UtcDateTime {
    int year = 2000;
    int month = 1;   // 1..12
    int day = 1;     // 1..31
    int hour = 0;
    int minute = 0;
    double second = 0.0;
};

// TAI - UTC in seconds for a UTC instant given as Unix seconds.
// Valid from 1972-01-01. Before that the function returns 10.
[[nodiscard]] int tai_minus_utc(double unix_seconds);

// Unix seconds (UTC, POSIX, leap seconds not counted) <-> et (TDB s since J2000).
[[nodiscard]] double unix_to_et(double unix_seconds);
[[nodiscard]] double et_to_unix(double et);

[[nodiscard]] double utc_to_et(const UtcDateTime& utc);
[[nodiscard]] UtcDateTime et_to_utc(double et);

// TDB - TT in seconds (periodic term, |value| < 1.7 ms).
[[nodiscard]] double tdb_minus_tt(double et);

// Julian date in TDB for a given et.
[[nodiscard]] constexpr double et_to_jd_tdb(double et) { return 2'451'545.0 + et / 86'400.0; }
[[nodiscard]] constexpr double jd_tdb_to_et(double jd) { return (jd - 2'451'545.0) * 86'400.0; }

// ISO 8601: "2026-10-13T19:30:00Z" (seconds optional, trailing 'Z' optional, always UTC).
[[nodiscard]] std::optional<UtcDateTime> parse_iso8601_utc(std::string_view text);
[[nodiscard]] std::string format_iso8601_utc(const UtcDateTime& utc);

}  // namespace sim::time
