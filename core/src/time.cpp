#include "sim/time.hpp"

#include <array>
#include <charconv>
#include <cmath>
#include <cstdio>

#include "sim/constants.hpp"

namespace sim::time {
namespace {

// Days since 1970-01-01 for a proleptic Gregorian date (Howard Hinnant's algorithm).
constexpr std::int64_t days_from_civil(std::int64_t y, unsigned m, unsigned d) {
    y -= m <= 2 ? 1 : 0;
    const std::int64_t era = (y >= 0 ? y : y - 399) / 400;
    const auto yoe = static_cast<unsigned>(y - era * 400);
    const unsigned doy = (153 * (m + (m > 2 ? -3 : 9)) + 2) / 5 + d - 1;
    const unsigned doe = yoe * 365 + yoe / 4 - yoe / 100 + doy;
    return era * 146097 + static_cast<std::int64_t>(doe) - 719468;
}

struct CivilDate {
    std::int64_t y;
    unsigned m;
    unsigned d;
};

constexpr CivilDate civil_from_days(std::int64_t z) {
    z += 719468;
    const std::int64_t era = (z >= 0 ? z : z - 146096) / 146097;
    const auto doe = static_cast<unsigned>(z - era * 146097);
    const unsigned yoe = (doe - doe / 1460 + doe / 36524 - doe / 146096) / 365;
    const std::int64_t y = static_cast<std::int64_t>(yoe) + era * 400;
    const unsigned doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    const unsigned mp = (5 * doy + 2) / 153;
    const unsigned d = doy - (153 * mp + 2) / 5 + 1;
    const unsigned m = mp < 10 ? mp + 3 : mp - 9;
    return {y + (m <= 2 ? 1 : 0), m, d};
}

struct LeapEntry {
    int year;
    unsigned month;
    int tai_minus_utc;
};

// IERS Bulletin C. Append new entries here when announced.
constexpr std::array<LeapEntry, 28> kLeapTable{{
    {1972, 1, 10}, {1972, 7, 11}, {1973, 1, 12}, {1974, 1, 13}, {1975, 1, 14},
    {1976, 1, 15}, {1977, 1, 16}, {1978, 1, 17}, {1979, 1, 18}, {1980, 1, 19},
    {1981, 7, 20}, {1982, 7, 21}, {1983, 7, 22}, {1985, 7, 23}, {1988, 1, 24},
    {1990, 1, 25}, {1991, 1, 26}, {1992, 7, 27}, {1993, 7, 28}, {1994, 7, 29},
    {1996, 1, 30}, {1997, 7, 31}, {1999, 1, 32}, {2006, 1, 33}, {2009, 1, 34},
    {2012, 7, 35}, {2015, 7, 36}, {2017, 1, 37},
}};

constexpr double kTtMinusTai = 32.184;

// Unix seconds of 2000-01-01T12:00:00 UTC.
constexpr double kUnixAtJ2000Noon = 946'728'000.0;

}  // namespace

int tai_minus_utc(double unix_seconds) {
    int value = 10;
    for (const auto& e : kLeapTable) {
        const double start = static_cast<double>(days_from_civil(e.year, e.month, 1)) *
                             constants::seconds_per_day;
        if (unix_seconds >= start) {
            value = e.tai_minus_utc;
        } else {
            break;
        }
    }
    return value;
}

double tdb_minus_tt(double et) {
    // Leading terms of the Fairhead & Bretagnon series (accuracy ~ 10 microseconds).
    const double days = et / constants::seconds_per_day;
    const double g = (357.53 + 0.98560028 * days) * constants::deg_to_rad;
    return 0.001657 * std::sin(g) + 0.000014 * std::sin(2.0 * g);
}

double unix_to_et(double unix_seconds) {
    const double tt = unix_seconds - kUnixAtJ2000Noon + tai_minus_utc(unix_seconds) + kTtMinusTai;
    return tt + tdb_minus_tt(tt);
}

double et_to_unix(double et) {
    // Invert TDB->TT (tdb_minus_tt varies slowly, two fixed iterations suffice).
    double tt = et;
    for (int i = 0; i < 2; ++i) {
        tt = et - tdb_minus_tt(tt);
    }
    // Invert TT->UTC. The leap-second offset is looked up from an estimate and refined once.
    double unix_seconds = tt + kUnixAtJ2000Noon - kTtMinusTai - 37.0;
    for (int i = 0; i < 2; ++i) {
        unix_seconds = tt + kUnixAtJ2000Noon - kTtMinusTai - tai_minus_utc(unix_seconds);
    }
    return unix_seconds;
}

double utc_to_et(const UtcDateTime& utc) {
    const double days = static_cast<double>(days_from_civil(
        utc.year, static_cast<unsigned>(utc.month), static_cast<unsigned>(utc.day)));
    const double unix_seconds = days * constants::seconds_per_day + utc.hour * 3600.0 +
                                utc.minute * 60.0 + utc.second;
    return unix_to_et(unix_seconds);
}

UtcDateTime et_to_utc(double et) {
    const double unix_seconds = et_to_unix(et);
    const double day_floor = std::floor(unix_seconds / constants::seconds_per_day);
    double sod = unix_seconds - day_floor * constants::seconds_per_day;
    const CivilDate date = civil_from_days(static_cast<std::int64_t>(day_floor));
    UtcDateTime out;
    out.year = static_cast<int>(date.y);
    out.month = static_cast<int>(date.m);
    out.day = static_cast<int>(date.d);
    out.hour = static_cast<int>(sod / 3600.0);
    sod -= out.hour * 3600.0;
    out.minute = static_cast<int>(sod / 60.0);
    out.second = sod - out.minute * 60.0;
    return out;
}

std::optional<UtcDateTime> parse_iso8601_utc(std::string_view text) {
    // Accepted: YYYY-MM-DD, YYYY-MM-DDTHH:MM, YYYY-MM-DDTHH:MM:SS(.fff), optional 'Z'.
    if (!text.empty() && (text.back() == 'Z' || text.back() == 'z')) {
        text.remove_suffix(1);
    }
    auto read_int = [&](std::size_t pos, std::size_t len, int& out) {
        if (pos + len > text.size()) return false;
        const char* first = text.data() + pos;
        const auto res = std::from_chars(first, first + len, out);
        return res.ec == std::errc{} && res.ptr == first + len;
    };
    UtcDateTime u;
    if (text.size() < 10 || text[4] != '-' || text[7] != '-') return std::nullopt;
    if (!read_int(0, 4, u.year) || !read_int(5, 2, u.month) || !read_int(8, 2, u.day)) {
        return std::nullopt;
    }
    if (text.size() > 10) {
        if ((text[10] != 'T' && text[10] != ' ') || text.size() < 16 || text[13] != ':') {
            return std::nullopt;
        }
        if (!read_int(11, 2, u.hour) || !read_int(14, 2, u.minute)) return std::nullopt;
        if (text.size() > 16) {
            if (text[16] != ':') return std::nullopt;
            const std::string_view sec = text.substr(17);
            double s = 0.0;
            const auto res = std::from_chars(sec.data(), sec.data() + sec.size(), s);
            if (res.ec != std::errc{} || res.ptr != sec.data() + sec.size()) return std::nullopt;
            u.second = s;
        }
    }
    if (u.month < 1 || u.month > 12 || u.day < 1 || u.day > 31 || u.hour > 23 || u.minute > 59 ||
        u.second < 0.0 || u.second >= 61.0) {
        return std::nullopt;
    }
    return u;
}

std::string format_iso8601_utc(const UtcDateTime& u) {
    // Round to the nearest second with carry into minutes, hours and days.
    std::int64_t total = days_from_civil(u.year, static_cast<unsigned>(u.month),
                                         static_cast<unsigned>(u.day)) * 86'400 +
                         u.hour * 3600 + u.minute * 60 +
                         static_cast<std::int64_t>(std::floor(u.second + 0.5));
    const std::int64_t days = total >= 0 ? total / 86'400 : (total - 86'399) / 86'400;
    total -= days * 86'400;
    const CivilDate d = civil_from_days(days);
    char buf[32];
    std::snprintf(buf, sizeof buf, "%04d-%02u-%02uT%02d:%02d:%02dZ", static_cast<int>(d.y), d.m, d.d,
                  static_cast<int>(total / 3600), static_cast<int>(total / 60 % 60),
                  static_cast<int>(total % 60));
    return buf;
}

}  // namespace sim::time
