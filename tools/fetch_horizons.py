#!/usr/bin/env python3
"""Fetch heliocentric state vectors from JPL Horizons as golden test data.

Writes tests/golden/horizons_planets.csv (format: docs/FORMATE.md) and, with --moon,
tests/golden/horizons_moon.csv (Moon relative to the Earth's centre, AP-12a), with --moons
tests/golden/horizons_moons.csv (large moons relative to their planet, AP-13b).
Standard library only. Needs internet access to ssd.jpl.nasa.gov.

    python3 tools/fetch_horizons.py                   # default span 2000-2050
    python3 tools/fetch_horizons.py --start 2026-01-01 --stop 2027-01-01 --step "10 d"
    python3 tools/fetch_horizons.py --moon            # Moon, geocentric, 2000-2050 step 6 d
    python3 tools/fetch_horizons.py --moons           # moons of the giants, 2021-2049 step 157 d
"""
from __future__ import annotations

import argparse
import json
import pathlib
import sys
import urllib.parse
import urllib.request

API = "https://ssd.jpl.nasa.gov/api/horizons.api"
# NAIF IDs of the planetary system barycentres (match sim::Body).
BODIES = {1: "Mercury", 2: "Venus", 3: "Earth-Moon barycenter", 4: "Mars", 5: "Jupiter",
          6: "Saturn", 7: "Uranus", 8: "Neptune"}
GOLDEN = pathlib.Path(__file__).resolve().parent.parent / "tests" / "golden"
OUT = GOLDEN / "horizons_planets.csv"
OUT_MOON = GOLDEN / "horizons_moon.csv"
OUT_MOONS = GOLDEN / "horizons_moons.csv"
# Large moons of the giant planets and the centre of their planet.
MOONS = {501: "500@599", 502: "500@599", 503: "500@599", 504: "500@599", 606: "500@699",
         703: "500@799", 801: "500@899"}
MOON, EARTH_CENTRE = 301, "500@399"
SUN_CENTRE = "500@10"


def fetch(naif_id: int, start: str, stop: str, step: str, center: str = SUN_CENTRE) -> list[list[str]]:
    params = {
        "format": "json",
        "COMMAND": f"'{naif_id}'",
        "OBJ_DATA": "'NO'",
        "MAKE_EPHEM": "'YES'",
        "EPHEM_TYPE": "'VECTORS'",
        "CENTER": f"'{center}'",       # body centre: Sun (500@10) or Earth (500@399)
        "REF_PLANE": "'FRAME'",        # ICRF equatorial
        "REF_SYSTEM": "'ICRF'",
        "VEC_TABLE": "'2'",            # position + velocity
        "VEC_CORR": "'NONE'",          # geometric states, no light-time correction
        "OUT_UNITS": "'KM-S'",
        "CSV_FORMAT": "'YES'",
        "TIME_TYPE": "'TDB'",
        "START_TIME": f"'{start}'",
        "STOP_TIME": f"'{stop}'",
        "STEP_SIZE": f"'{step}'",
    }
    url = API + "?" + urllib.parse.urlencode(params)
    with urllib.request.urlopen(url, timeout=60) as resp:
        payload = json.load(resp)
    text = payload.get("result", "")
    if "$$SOE" not in text:
        raise RuntimeError(f"Horizons returned no ephemeris for {naif_id}:\n{text[:2000]}")
    block = text.split("$$SOE", 1)[1].split("$$EOE", 1)[0]
    rows = []
    for line in block.strip().splitlines():
        cols = [c.strip() for c in line.split(",")]
        # JDTDB, Calendar Date, X, Y, Z, VX, VY, VZ, (trailing empty)
        rows.append([str(naif_id), cols[0], *cols[2:8]])
    return rows


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--start", default=None, help="default 2000-01-01, with --moons 2021-03-05")
    parser.add_argument("--stop", default=None, help="default 2050-01-01, with --moons 2049-12-01")
    parser.add_argument("--step", default=None, help='default "73 d", with --moon "6 d"')
    parser.add_argument("--out", type=pathlib.Path, default=None)
    parser.add_argument("--moon", action="store_true",
                        help="fetch the Moon relative to the Earth's centre instead of the planets")
    parser.add_argument("--moons", action="store_true",
                        help="fetch the large moons of the giant planets, each from its planet")
    args = parser.parse_args()
    args.start = args.start or ("2021-03-05" if args.moons else "2000-01-01")
    args.stop = args.stop or ("2049-12-01" if args.moons else "2050-01-01")

    rows: list[list[str]] = []
    if args.moon:
        step, out, center = args.step or "6 d", args.out or OUT_MOON, EARTH_CENTRE
        print("fetching Moon (geocentric) ...", file=sys.stderr)
        rows.extend(fetch(MOON, args.start, args.stop, step, center))
    elif args.moons:
        step, out, center = args.step or "157 d", args.out or OUT_MOONS, "of the planet"
        for naif_id, planet in MOONS.items():
            print(f"fetching {naif_id} ...", file=sys.stderr)
            rows.extend(fetch(naif_id, args.start, args.stop, step, planet))
    else:
        step, out, center = args.step or "73 d", args.out or OUT, SUN_CENTRE
        for naif_id, name in BODIES.items():
            print(f"fetching {name} ...", file=sys.stderr)
            rows.extend(fetch(naif_id, args.start, args.stop, step))
    args.step, args.out = step, out

    args.out.parent.mkdir(parents=True, exist_ok=True)
    with args.out.open("w", encoding="utf-8") as f:
        f.write("naif_id,jd_tdb,x_km,y_km,z_km,vx_kms,vy_kms,vz_kms\n")
        f.write(f"# JPL Horizons, center {center}, ICRF, TDB, {args.start}..{args.stop} step {args.step}\n")
        for r in rows:
            f.write(",".join(r) + "\n")
    print(f"wrote {len(rows)} rows to {args.out}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
