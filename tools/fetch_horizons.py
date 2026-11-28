#!/usr/bin/env python3
"""Fetch state vectors from JPL Horizons as golden test data.

Writes tests/golden/horizons_planets.csv (planet barycentres relative to the Sun) and
tests/golden/horizons_moon.csv (Moon relative to the Earth's centre, AP-12a).
Format: docs/FORMATE.md. Standard library only. Needs internet access to ssd.jpl.nasa.gov.

    python3 tools/fetch_horizons.py                   # both files, default spans
    python3 tools/fetch_horizons.py --only planets --start 2026-01-01 --stop 2027-01-01 --step "10 d"
    python3 tools/fetch_horizons.py --only moon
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
# Moon (301) relative to the Earth's body centre (500@399). Span: the game period with a
# margin; the step of 61 h is not a multiple of the month, so the samples cover all phases
# of the lunar orbit.
MOON_SPAN = ("2024-01-01", "2034-01-01", "61 h")


def fetch(naif_id: int, start: str, stop: str, step: str, center: str = "500@10") -> list[list[str]]:
    params = {
        "format": "json",
        "COMMAND": f"'{naif_id}'",
        "OBJ_DATA": "'NO'",
        "MAKE_EPHEM": "'YES'",
        "EPHEM_TYPE": "'VECTORS'",
        "CENTER": f"'{center}'",       # 500@10 Sun, 500@399 Earth body centre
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


def write(path: pathlib.Path, rows: list[list[str]], comment: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", encoding="utf-8") as f:
        f.write("naif_id,jd_tdb,x_km,y_km,z_km,vx_kms,vy_kms,vz_kms\n")
        f.write(f"# {comment}\n")
        for r in rows:
            f.write(",".join(r) + "\n")
    print(f"wrote {len(rows)} rows to {path}", file=sys.stderr)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--only", choices=["planets", "moon"], help="fetch only one file")
    parser.add_argument("--start", default="2000-01-01", help="planets only")
    parser.add_argument("--stop", default="2050-01-01", help="planets only")
    parser.add_argument("--step", default="73 d", help="planets only")
    parser.add_argument("--out", type=pathlib.Path, default=OUT, help="planets only")
    args = parser.parse_args()

    if args.only in (None, "planets"):
        rows: list[list[str]] = []
        for naif_id, name in BODIES.items():
            print(f"fetching {name} ...", file=sys.stderr)
            rows.extend(fetch(naif_id, args.start, args.stop, args.step))
        write(args.out, rows,
              f"JPL Horizons, center 500@10, ICRF, TDB, {args.start}..{args.stop} step {args.step}")

    if args.only in (None, "moon"):
        start, stop, step = MOON_SPAN
        print("fetching Moon relative to Earth ...", file=sys.stderr)
        rows = fetch(301, start, stop, step, center="500@399")
        write(OUT_MOON, rows, f"JPL Horizons, 301 center 500@399, ICRF, TDB, {start}..{stop} step {step}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
