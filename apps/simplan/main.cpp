// simplan - try the travel planner against today's real planet positions.
//
//   simplan --from earth --to mars --arrive 2026-10-16T19:30Z --max-g 1
//   simplan --from earth --to mars --arrive-in-h 72 --max-g 3 --ve 2000
//
// Model (AP-01/02): straight line from the origin's position at departure to the
// target's position at arrival, no gravity, no orbital velocity matching.
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <string>
#include <string_view>
#include <vector>

#include "sim/constants.hpp"
#include "sim/ephemeris.hpp"
#include "sim/planner.hpp"
#include "sim/time.hpp"

using namespace sim;

namespace {

void usage() {
    std::puts(
        "simplan --from <body> --to <body> (--arrive <ISO-UTC> | --arrive-in-h <hours>)\n"
        "        [--depart <ISO-UTC>] [--max-g <g>] [--ve <km/s>]\n"
        "bodies: mercury venus earth mars jupiter saturn uranus neptune");
}

std::string fmt_duration(double s) {
    char buf[64];
    if (s >= 86400.0) {
        std::snprintf(buf, sizeof buf, "%.2f d", s / 86400.0);
    } else {
        std::snprintf(buf, sizeof buf, "%.2f h", s / 3600.0);
    }
    return buf;
}

void print_profile_row(const char* label, const planner::Result& r) {
    if (!r.feasible) {
        std::printf("  %-22s nicht erreichbar\n", label);
        return;
    }
    const auto& p = r.profile;
    std::printf("  %-22s %6.2f g  Brennen 2x %-9s Gleiten %-9s dv %7.0f km/s  MR %.2f  RM %4.1f %%\n",
                label, p.acceleration / constants::g0, fmt_duration(p.burn_time_s).c_str(),
                fmt_duration(p.coast_time_s).c_str(), p.delta_v / 1000.0, p.mass_ratio,
                100.0 * p.propellant_fraction);
}

}  // namespace

int main(int argc, char** argv) {
    std::string from = "earth", to = "mars", depart_iso, arrive_iso;
    double arrive_in_h = -1.0, max_g = 1.0, ve_kms = 2000.0;

    for (int i = 1; i < argc; ++i) {
        const std::string_view arg = argv[i];
        auto next = [&]() -> const char* {
            if (i + 1 >= argc) {
                usage();
                std::exit(2);
            }
            return argv[++i];
        };
        if (arg == "--from") from = next();
        else if (arg == "--to") to = next();
        else if (arg == "--depart") depart_iso = next();
        else if (arg == "--arrive") arrive_iso = next();
        else if (arg == "--arrive-in-h") arrive_in_h = std::atof(next());
        else if (arg == "--max-g") max_g = std::atof(next());
        else if (arg == "--ve") ve_kms = std::atof(next());
        else {
            usage();
            return arg == "--help" || arg == "-h" ? 0 : 2;
        }
    }

    const auto origin = body_from_name(from);
    const auto target = body_from_name(to);
    if (!origin || !target || *origin == *target) {
        std::fprintf(stderr, "Unbekannter oder gleicher Start/Ziel-Körper.\n");
        usage();
        return 2;
    }

    double et_depart = 0.0;
    if (depart_iso.empty()) {
        const auto now = std::chrono::system_clock::now();
        const double unix_now =
            std::chrono::duration<double>(now.time_since_epoch()).count();
        et_depart = time::unix_to_et(unix_now);
    } else {
        const auto d = time::parse_iso8601_utc(depart_iso);
        if (!d) {
            std::fprintf(stderr, "Ungültige Abflugzeit: %s\n", depart_iso.c_str());
            return 2;
        }
        et_depart = time::utc_to_et(*d);
    }

    double et_arrive = 0.0;
    if (!arrive_iso.empty()) {
        const auto a = time::parse_iso8601_utc(arrive_iso);
        if (!a) {
            std::fprintf(stderr, "Ungültige Ankunftszeit: %s\n", arrive_iso.c_str());
            return 2;
        }
        et_arrive = time::utc_to_et(*a);
    } else if (arrive_in_h > 0.0) {
        et_arrive = et_depart + arrive_in_h * 3600.0;
    } else {
        std::fprintf(stderr, "Ankunftszeit fehlt (--arrive oder --arrive-in-h).\n");
        usage();
        return 2;
    }
    const double duration = et_arrive - et_depart;
    if (duration <= 0.0) {
        std::fprintf(stderr, "Ankunft liegt vor dem Abflug.\n");
        return 2;
    }

    const AnalyticEphemeris eph;
    StateVector s_origin, s_target_arrival, s_target_now;
    try {
        s_origin = eph.state(*origin, et_depart);
        s_target_arrival = eph.state(*target, et_arrive);
        s_target_now = eph.state(*target, et_depart);
    } catch (const std::exception& e) {
        std::fprintf(stderr, "Ephemeride: %s\n", e.what());
        return 1;
    }

    const double distance = (s_target_arrival.r - s_origin.r).norm();
    const double distance_now = (s_target_now.r - s_origin.r).norm();
    const double ve = ve_kms * 1000.0;
    const double light_minutes = distance_now / constants::c / 60.0;
    const double dv_orbital = (s_target_arrival.v - s_origin.v).norm();

    std::printf("Reise %s -> %s\n", std::string(body_name(*origin)).c_str(),
                std::string(body_name(*target)).c_str());
    std::printf("  Abflug   %s\n", time::format_iso8601_utc(time::et_to_utc(et_depart)).c_str());
    std::printf("  Ankunft  %s  (Dauer %s)\n",
                time::format_iso8601_utc(time::et_to_utc(et_arrive)).c_str(),
                fmt_duration(duration).c_str());
    std::printf("  Strecke zum zukünftigen Zielort: %.1f Mio. km (heute %.1f Mio. km)\n",
                distance / 1e9, distance_now / 1e9);
    std::printf("  Lichtlaufzeit heute: %.1f min\n", light_minutes);
    std::printf("  Bahngeschwindigkeits-Differenz (noch nicht im Profil): %.1f km/s\n\n",
                dv_orbital / 1000.0);

    const auto best = planner::plan_fixed_arrival(distance, duration, max_g * constants::g0, ve);
    if (!best.feasible) {
        std::printf("Nicht machbar: %s\n", best.reason.c_str());
        std::printf("Schnellste Ankunft bei %.2f g: %s\n", max_g,
                    fmt_duration(planner::brachistochrone(distance, max_g * constants::g0).duration_s)
                        .c_str());
        return 0;
    }

    std::printf("Treibstoffärmstes Profil bis %.2f g (v_e = %.0f km/s):\n", max_g, ve_kms);
    print_profile_row("empfohlen", best);
    std::printf("  Spitzengeschwindigkeit %.0f km/s, g-Stunden %.1f\n\n",
                best.profile.peak_speed / 1000.0, best.profile.g_hours);

    std::printf("Reisedreieck (gleiche Ankunft, andere Beschleunigung):\n");
    const double a_min = best.min_acceleration;
    print_profile_row("Dauerbeschleunigung",
                      planner::profile_for_acceleration(distance, duration, a_min, ve));
    for (const double g : {0.5, 1.0, 2.0, 3.0}) {
        if (g * constants::g0 <= a_min) continue;
        char label[32];
        std::snprintf(label, sizeof label, "Brennen/Gleiten %.1f g", g);
        print_profile_row(label, planner::profile_for_acceleration(distance, duration,
                                                                   g * constants::g0, ve));
    }
    return 0;
}
