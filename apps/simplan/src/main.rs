//! simplan - try the travel planner against today's real planet positions.
//!
//! ```text
//! simplan --from earth --to mars --arrive 2026-10-16T19:30Z --max-g 1
//! simplan --from earth --to mars --arrive-in-h 72 --max-g 3 --ve 2000
//! ```
//!
//! Model (AP-01/02, see `sim::trip`): straight line from the origin's position at departure
//! to the target's position at arrival, no gravity, no orbital velocity matching.
//!
//! This is an edge of the system: unit conversions (km, h, g) and UTC happen only here.

use std::process::ExitCode;
use std::time::{SystemTime, UNIX_EPOCH};

use sim::planner::{Infeasible, Profile};
use sim::time;
use sim::trip::{self, TripError, TripRequest};
use sim::{
    AnalyticEphemeris, Body, Et, MetersPerSecond, MetersPerSecondSquared, Seconds, UnixTime,
    constants,
};

const USAGE: &str = "simplan --from <body> --to <body> (--arrive <ISO-UTC> | --arrive-in-h <hours>)
        [--depart <ISO-UTC>] [--max-g <g>] [--ve <km/s>]
bodies: mercury venus earth mars jupiter saturn uranus neptune";

fn usage() {
    println!("{USAGE}");
}

fn fmt_duration(s: Seconds) -> String {
    if s.0 >= constants::SECONDS_PER_DAY {
        format!("{:.2} d", s.as_days())
    } else {
        format!("{:.2} h", s.as_hours())
    }
}

fn print_profile_row(label: &str, r: &Result<Profile, Infeasible>) {
    let Ok(p) = r else {
        println!("  {label:<22} nicht erreichbar");
        return;
    };
    println!(
        "  {label:<22} {:6.2} g  Brennen 2x {:<9} Gleiten {:<9} dv {:7.0} km/s  MR {:.2}  RM {:4.1} %",
        p.acceleration.as_g(),
        fmt_duration(p.burn_time),
        fmt_duration(p.coast_time),
        p.delta_v.as_km_per_s(),
        p.mass_ratio,
        100.0 * p.propellant_fraction
    );
}

struct Args {
    from: String,
    to: String,
    depart: Option<String>,
    arrive: Option<String>,
    arrive_in_h: Option<f64>,
    max_g: f64,
    ve_kms: f64,
}

/// Parse the command line. `Err` carries the exit code (0 for --help, 2 for usage errors).
fn parse_args(argv: &[String]) -> Result<Args, ExitCode> {
    let mut a = Args {
        from: "earth".into(),
        to: "mars".into(),
        depart: None,
        arrive: None,
        arrive_in_h: None,
        max_g: 1.0,
        ve_kms: 2000.0,
    };
    let mut it = argv.iter();
    while let Some(arg) = it.next() {
        let arg = arg.as_str();
        let mut value = || {
            it.next().cloned().ok_or_else(|| {
                usage();
                ExitCode::from(2)
            })
        };
        let mut number = |name: &str| -> Result<f64, ExitCode> {
            let text = value()?;
            text.trim().parse().map_err(|_| {
                eprintln!("Ungültige Zahl für {name}: {text}");
                usage();
                ExitCode::from(2)
            })
        };
        match arg {
            "--from" => a.from = value()?,
            "--to" => a.to = value()?,
            "--depart" => a.depart = Some(value()?),
            "--arrive" => a.arrive = Some(value()?),
            "--arrive-in-h" => a.arrive_in_h = Some(number(arg)?),
            "--max-g" => a.max_g = number(arg)?,
            "--ve" => a.ve_kms = number(arg)?,
            _ => {
                usage();
                return Err(if arg == "--help" || arg == "-h" {
                    ExitCode::SUCCESS
                } else {
                    ExitCode::from(2)
                });
            }
        }
    }
    Ok(a)
}

fn parse_time(text: &str, what: &str) -> Result<Et, ExitCode> {
    time::parse_iso8601_utc(text)
        .map(|t| time::utc_to_et(&t))
        .ok_or_else(|| {
            eprintln!("Ungültige {what}: {text}");
            ExitCode::from(2)
        })
}

fn run(argv: &[String]) -> Result<(), ExitCode> {
    let args = parse_args(argv)?;

    let (Some(origin), Some(target)) = (Body::from_name(&args.from), Body::from_name(&args.to))
    else {
        eprintln!("Unbekannter oder gleicher Start/Ziel-Körper.");
        usage();
        return Err(ExitCode::from(2));
    };
    if origin == target {
        eprintln!("Unbekannter oder gleicher Start/Ziel-Körper.");
        usage();
        return Err(ExitCode::from(2));
    }

    let et_depart = match &args.depart {
        Some(text) => parse_time(text, "Abflugzeit")?,
        None => {
            let unix_now = SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .map_or(0.0, |d| d.as_secs_f64());
            time::unix_to_et(UnixTime(unix_now))
        }
    };

    let et_arrive = if let Some(text) = &args.arrive {
        parse_time(text, "Ankunftszeit")?
    } else if let Some(h) = args.arrive_in_h.filter(|&h| h > 0.0) {
        et_depart + Seconds::from_hours(h)
    } else {
        eprintln!("Ankunftszeit fehlt (--arrive oder --arrive-in-h).");
        usage();
        return Err(ExitCode::from(2));
    };
    let request = TripRequest {
        origin,
        target,
        depart: et_depart,
        arrive: et_arrive,
        max_acceleration: MetersPerSecondSquared::from_g(args.max_g),
        exhaust_velocity: Some(MetersPerSecond::from_km_per_s(args.ve_kms)),
    };
    let plan = match trip::plan_trip(&AnalyticEphemeris, request) {
        Ok(plan) => plan,
        Err(TripError::ArrivalNotAfterDeparture) => {
            eprintln!("Ankunft liegt vor dem Abflug.");
            return Err(ExitCode::from(2));
        }
        Err(TripError::SameBody) => unreachable!("checked above"),
        Err(TripError::Ephemeris(e)) => {
            eprintln!("Ephemeride: {e}");
            return Err(ExitCode::from(1));
        }
    };

    println!("Reise {} -> {}", origin.name(), target.name());
    println!(
        "  Abflug   {}",
        time::format_iso8601_utc(&time::et_to_utc(et_depart))
    );
    println!(
        "  Ankunft  {}  (Dauer {})",
        time::format_iso8601_utc(&time::et_to_utc(et_arrive)),
        fmt_duration(plan.duration)
    );
    println!(
        "  Strecke zum zukünftigen Zielort: {:.1} Mio. km (heute {:.1} Mio. km)",
        plan.distance.0 / 1e9,
        plan.distance_now.0 / 1e9
    );
    println!(
        "  Lichtlaufzeit heute: {:.1} min",
        plan.light_time_now.0 / 60.0
    );
    println!(
        "  Bahngeschwindigkeits-Differenz (noch nicht im Profil): {:.1} km/s\n",
        plan.orbital_speed_difference.as_km_per_s()
    );

    let best = match plan.recommended {
        Ok(best) => best,
        Err(reason) => {
            println!("Nicht machbar: {reason}");
            println!(
                "Schnellste Ankunft bei {:.2} g: {}",
                args.max_g,
                fmt_duration(plan.fastest_duration)
            );
            return Ok(());
        }
    };

    println!(
        "Treibstoffärmstes Profil bis {:.2} g (v_e = {:.0} km/s):",
        args.max_g, args.ve_kms
    );
    print_profile_row("empfohlen", &Ok(best));
    println!(
        "  Spitzengeschwindigkeit {:.0} km/s, g-Stunden {:.1}\n",
        best.peak_speed.as_km_per_s(),
        best.g_hours
    );

    println!("Reisedreieck (gleiche Ankunft, andere Beschleunigung):");
    for row in &plan.triangle {
        let label = if row.continuous {
            "Dauerbeschleunigung".to_owned()
        } else {
            format!("Brennen/Gleiten {:.1} g", row.acceleration.as_g())
        };
        print_profile_row(&label, &row.profile);
    }
    Ok(())
}

fn main() -> ExitCode {
    let argv: Vec<String> = std::env::args().skip(1).collect();
    match run(&argv) {
        Ok(()) => ExitCode::SUCCESS,
        Err(code) => code,
    }
}
