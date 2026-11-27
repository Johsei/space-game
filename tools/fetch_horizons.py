#!/usr/bin/env python3
"""Fetch heliocentric state vectors from JPL Horizons as golden test data.

Writes tests/golden/horizons_planets.csv (format: docs/FORMATE.md).
Standard library only. Needs internet access to ssd.jpl.nasa.gov.

    python3 tools/fetch_horizons.py                   # default span 2000-2050
    python3 tools/fetch_horizons.py --start 2026-01-01 --stop 2027-01-01 --step "10 d"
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
OUT = pathlib.Path(__file__).resolve().parent.parent / "tests" / "golden" / "horizons_planets.csv"


def fetch(naif_id: int, start: str, stop: str, step: str) -> list[list[str]]:
    params = {
        "format": "json",
        "COMMAND": f"'{naif_id}'",
        "OBJ_DATA": "'NO'",
        "MAKE_EPHEM": "'YES'",
        "EPHEM_TYPE": "'VECTORS'",
        "CENTER": "'500@10'",          # Sun body centre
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
    parser.add_argument("--start", default="2000-01-01")
    parser.add_argument("--stop", default="2050-01-01")
    parser.add_argument("--step", default="73 d")
    parser.add_argument("--out", type=pathlib.Path, default=OUT)
    args = parser.parse_args()

    rows: list[list[str]] = []
    for naif_id, name in BODIES.items():
        print(f"fetching {name} ...", file=sys.stderr)
        rows.extend(fetch(naif_id, args.start, args.stop, args.step))

    args.out.parent.mkdir(parents=True, exist_ok=True)
    with args.out.open("w", encoding="utf-8") as f:
        f.write("naif_id,jd_tdb,x_km,y_km,z_km,vx_kms,vy_kms,vz_kms\n")
        f.write(f"# JPL Horizons, center 500@10, ICRF, TDB, {args.start}..{args.stop} step {args.step}\n")
        for r in rows:
            f.write(",".join(r) + "\n")
    print(f"wrote {len(rows)} rows to {args.out}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
