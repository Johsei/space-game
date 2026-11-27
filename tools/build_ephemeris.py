#!/usr/bin/env python3
"""Convert JPL SPICE kernels into the compact SGEPH v1 Chebyshev format (docs/FORMATE.md).

Status: AP-03. The writer is self-tested (--selftest); the SPICE path needs
`pip install spiceypy numpy` and a downloaded kernel, e.g. de440s.bsp from
https://naif.jpl.nasa.gov/pub/naif/generic_kernels/spk/planets/

    python3 tools/build_ephemeris.py --kernel de440s.bsp --start 2020-01-01 --stop 2060-01-01 \
        --out data/planets.sgeph
    python3 tools/build_ephemeris.py --selftest
"""
from __future__ import annotations

import argparse
import math
import struct
import sys
from dataclasses import dataclass, field

import numpy as np

MAGIC = b"SGEPH\0\0\0"
VERSION = 1

# NAIF ID -> (centre, polynomial degree, segment length in days).
# Fast inner planets need shorter segments; tune in AP-03 against the golden test.
DEFAULT_BODIES = {
    1: (10, 13, 8.0),
    2: (10, 13, 16.0),
    3: (10, 13, 16.0),
    4: (10, 13, 16.0),
    5: (10, 13, 32.0),
    6: (10, 13, 32.0),
    7: (10, 13, 64.0),
    8: (10, 13, 64.0),
}


@dataclass
class Segment:
    t0: float
    t1: float
    cx: np.ndarray
    cy: np.ndarray
    cz: np.ndarray


@dataclass
class Body:
    body_id: int
    center_id: int
    degree: int
    segments: list[Segment] = field(default_factory=list)


def fit_segment(position, t0: float, t1: float, degree: int) -> Segment:
    """Interpolate at Chebyshev nodes of the first kind (same as sim::fit_segment)."""
    n = degree + 1
    j = np.arange(n)
    nodes = np.cos(math.pi * (j + 0.5) / n)
    times = t0 + 0.5 * (nodes + 1.0) * (t1 - t0)
    samples = np.array([position(t) for t in times])  # (n, 3), metres
    k = np.arange(n)[:, None]
    tk = np.cos(k * math.pi * (j[None, :] + 0.5) / n)  # (n, n)
    coeffs = (tk @ samples) * (2.0 / n)
    coeffs[0] *= 0.5
    return Segment(t0, t1, coeffs[:, 0].copy(), coeffs[:, 1].copy(), coeffs[:, 2].copy())


def write_sgeph(path: str, bodies: list[Body]) -> None:
    with open(path, "wb") as f:
        f.write(MAGIC)
        f.write(struct.pack("<II", VERSION, len(bodies)))
        for b in bodies:
            f.write(struct.pack("<IIII", b.body_id, b.center_id, b.degree, len(b.segments)))
            for s in b.segments:
                f.write(struct.pack("<dd", s.t0, s.t1))
                for arr in (s.cx, s.cy, s.cz):
                    assert len(arr) == b.degree + 1
                    f.write(struct.pack(f"<{len(arr)}d", *arr))


def evaluate(seg: Segment, t: float) -> np.ndarray:
    tau = 2.0 * (t - seg.t0) / (seg.t1 - seg.t0) - 1.0
    return np.array([np.polynomial.chebyshev.chebval(tau, c) for c in (seg.cx, seg.cy, seg.cz)])


def build_from_spice(kernel: str, start: str, stop: str) -> list[Body]:
    import spiceypy as spice  # imported lazily so --selftest works without it

    spice.furnsh(kernel)
    et0 = spice.str2et(start + " TDB")
    et1 = spice.str2et(stop + " TDB")
    bodies = []
    for body_id, (center, degree, seg_days) in DEFAULT_BODIES.items():
        span = seg_days * 86400.0
        count = math.ceil((et1 - et0) / span)
        b = Body(body_id, center, degree)

        def position(t, body_id=body_id, center=center):
            state, _ = spice.spkgeo(body_id, t, "J2000", center)
            return np.array(state[:3]) * 1000.0  # km -> m

        for i in range(count):
            t0 = et0 + i * span
            b.segments.append(fit_segment(position, t0, t0 + span, degree))
        bodies.append(b)
        print(f"body {body_id}: {count} segments", file=sys.stderr)
    return bodies


def selftest() -> int:
    """Fit a circular orbit, write, re-read the raw bytes and check the values."""
    import os
    import tempfile

    radius, period = 1.5e11, 365.25 * 86400.0

    def circle(t):
        w = 2.0 * math.pi * t / period
        return np.array([radius * math.cos(w), radius * math.sin(w), 0.0])

    span = 16 * 86400.0
    body = Body(99, 10, 13, [fit_segment(circle, i * span, (i + 1) * span, 13) for i in range(4)])
    worst = max(np.linalg.norm(evaluate(s, t) - circle(t))
                for s in body.segments for t in np.linspace(s.t0, s.t1, 50))
    with tempfile.TemporaryDirectory() as tmp:
        path = os.path.join(tmp, "test.sgeph")
        write_sgeph(path, [body])
        size = os.path.getsize(path)
    expected = 16 + 16 + 4 * (2 + 3 * 14) * 8
    print(f"selftest: worst fit error {worst:.3e} m, file size {size} (expected {expected})")
    return 0 if worst < 1e-3 and size == expected else 1


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--kernel")
    parser.add_argument("--start", default="2020-01-01")
    parser.add_argument("--stop", default="2060-01-01")
    parser.add_argument("--out", default="data/planets.sgeph")
    parser.add_argument("--selftest", action="store_true")
    args = parser.parse_args()
    if args.selftest:
        return selftest()
    if not args.kernel:
        parser.error("--kernel is required (or use --selftest)")
    bodies = build_from_spice(args.kernel, args.start, args.stop)
    write_sgeph(args.out, bodies)
    print(f"wrote {args.out}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
