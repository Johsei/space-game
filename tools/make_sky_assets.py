#!/usr/bin/env python3
"""Planet textures and star catalogue of the 3D view (AP-13b).

    python3 -I tools/make_sky_assets.py SOURCES app/public

SOURCES is a directory with the original files, see IMAGES for names and origins (licences
and credits: app/public/textures/CREDITS.md) and bsc5-short.json from
github.com/brettonw/YaleBrightStarCatalog (Yale Bright Star Catalogue 5, MIT).
Output: textures/*.jpg (equirectangular, longitude -180 deg at the left edge, north up) and
stars.bin. Needs Pillow.

stars.bin: 8 bytes per star, brightest first, little endian: int16 x, y, z (unit vector
* 32767, ecliptic of J2000), uint8 (visual magnitude + 2) * 25, uint8 temperature / 100 K.
"""
import json
import math
import pathlib
import re
import struct
import sys

from PIL import Image, ImageChops

Image.MAX_IMAGE_PIXELS = None
# output: (source file, width)
IMAGES = {
    "earth-day": ("earth-blue-marble.jpg", 2048),     # npm three-globe, example/img
    "mercury": ("mercurymap.jpg", 1024),              # github.com/qt/qt3d, planets-qml/images
    "mars": ("marsmap2k.jpg", 1536),                  # "
    "moon": ("moonmap2k.jpg", 1536),                  # "
    "saturn": ("saturnmap.jpg", 512),                 # "
    "uranus": ("uranusmap.jpg", 512),                 # "
    "jupiter": ("textures_hires_jupiter.jpg", 2048),  # github.com/CelestiaProject/CelestiaContent
    "neptune": ("textures_medres_neptune.jpg", 1024),  # "
    "io": ("textures_hires_io.png", 1024),            # "
    "ganymede": ("textures_hires_ganymede.jpg", 1024),  # "
    "triton": ("textures_hires_triton.jpg", 1024),    # "
}
OBLIQUITY = math.radians(84381.448 / 3600)  # IAU 1976, as in sim::ephemeris


def textures(src: pathlib.Path, out: pathlib.Path) -> None:
    for name, (file, width) in IMAGES.items():
        img = Image.open(src / file).convert("RGB").resize((width, width // 2), Image.LANCZOS)
        img.save(out / f"{name}.jpg", quality=80, optimize=True, progressive=True)
    # City lights: warm parts of the night image, without its blue base.
    night = Image.open(src / "earth-night.jpg").convert("RGB").resize((2048, 1024), Image.LANCZOS)
    r, _, b = night.split()
    lights = ImageChops.subtract(r, b.point(lambda x: x * 0.45)).point(lambda x: min(255, max(0, x - 12) * 3))
    lights.save(out / "earth-night.jpg", quality=75, optimize=True)


def stars(src: pathlib.Path, out: pathlib.Path) -> None:
    rows = []
    for s in json.loads((src / "bsc5-short.json").read_text(encoding="utf-8")):
        if "RA" not in s or "V" not in s:
            continue
        h, m, sec = (float(x) for x in re.findall(r"[\d.]+", s["RA"]))
        d, dm, ds = (float(x) for x in re.findall(r"[\d.]+", s["Dec"]))
        ra = math.radians(15 * (h + m / 60 + sec / 3600))
        dec = math.radians(d + dm / 60 + ds / 3600) * (-1 if s["Dec"].startswith("-") else 1)
        x, y, z = math.cos(dec) * math.cos(ra), math.cos(dec) * math.sin(ra), math.sin(dec)
        c, e = math.cos(OBLIQUITY), math.sin(OBLIQUITY)
        rows.append((float(s["V"]), x, c * y + e * z, -e * y + c * z, float(s.get("K", 6000))))
    rows.sort()
    with out.open("wb") as f:
        for v, x, y, z, k in rows:
            f.write(struct.pack("<hhhBB", *(round(q * 32767) for q in (x, y, z)),
                                min(255, max(0, round((v + 2) * 25))), min(255, round(k / 100))))
    print(f"{len(rows)} stars")


if __name__ == "__main__":
    source, public = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    textures(source, public / "textures")
    stars(source, public / "stars.bin")
