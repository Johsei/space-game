#include "check.hpp"
#include "sim/time.hpp"

using namespace sim::time;

TEST_CASE("J2000.0 epoch maps to et ~ 0") {
    // J2000.0 = 2000-01-01T12:00:00 TT = 11:58:55.816 UTC (TAI-UTC = 32 s, TT-TAI = 32.184 s).
    // et differs from 0 only by TDB-TT at that instant (|value| < 1.7 ms).
    const double et = utc_to_et({2000, 1, 1, 11, 58, 55.816});
    CHECK_NEAR(et, 0.0, 2e-3);
}

TEST_CASE("leap second table") {
    CHECK(tai_minus_utc(0.0) == 10);                     // 1970
    CHECK(tai_minus_utc(1'483'228'799.0) == 36);         // 2016-12-31T23:59:59
    CHECK(tai_minus_utc(1'483'228'800.0) == 37);         // 2017-01-01T00:00:00
    CHECK(tai_minus_utc(1'792'000'000.0) == 37);         // 2026
}

TEST_CASE("leap second 2016-12-31 adds one second of physical time") {
    // 23:59:59 -> 23:59:60 -> 00:00:00: two SI seconds elapse across one second of Unix time.
    const double before = utc_to_et({2016, 12, 31, 23, 59, 59.0});
    const double after = utc_to_et({2017, 1, 1, 0, 0, 0.0});
    CHECK_NEAR(after - before, 2.0, 1e-6);
}

TEST_CASE("UTC -> et -> UTC round trip") {
    const UtcDateTime in{2026, 10, 13, 19, 30, 12.25};
    const UtcDateTime out = et_to_utc(utc_to_et(in));
    CHECK(out.year == 2026 && out.month == 10 && out.day == 13);
    CHECK(out.hour == 19 && out.minute == 30);
    CHECK_NEAR(out.second, 12.25, 1e-5);
}

TEST_CASE("TDB - TT stays within 1.7 ms") {
    for (double et = -3e9; et < 3e9; et += 1e7) {
        CHECK(std::fabs(tdb_minus_tt(et)) < 1.7e-3);
    }
}

TEST_CASE("ISO 8601 parsing and formatting") {
    const auto a = parse_iso8601_utc("2026-10-14T19:30Z");
    CHECK(a.has_value());
    CHECK(a->hour == 19 && a->minute == 30 && a->second == 0.0);
    const auto b = parse_iso8601_utc("2026-10-14");
    CHECK(b.has_value() && b->hour == 0);
    const auto c = parse_iso8601_utc("2026-10-14T19:30:05.5");
    CHECK(c.has_value() && c->second == 5.5);
    CHECK(!parse_iso8601_utc("2026-13-01").has_value());
    CHECK(!parse_iso8601_utc("gestern").has_value());
    CHECK(format_iso8601_utc({2026, 10, 14, 19, 30, 12.4}) == "2026-10-14T19:30:12Z");
    CHECK(format_iso8601_utc({2026, 12, 31, 23, 59, 59.7}) == "2027-01-01T00:00:00Z");
}

TEST_CASE("Julian date conversion") {
    CHECK_NEAR(et_to_jd_tdb(0.0), 2'451'545.0, 0.0);
    CHECK_NEAR(jd_tdb_to_et(2'451'546.0), 86'400.0, 1e-9);
}

RUN_TESTS()
