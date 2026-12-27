#!/usr/bin/env python3
"""Planet textures and star catalogue of the 3D view (AP-13b).

    python3 -I tools/make_sky_assets.py SOURCES app/public

SOURCES is a directory with the original files, see IMAGES for names and origins (licences
and credits: app/public/textures/CREDITS.md), stars.8.json from github.com/ofrohn/d3-celestial (XHIP, all
stars down to magnitude 8, BSD-3) and point_map.fits from the bucket stpubdata, gaia/gaia_dr3/public/hats/gaia
(ESA/Gaia/DPAC: how many of its 1.8 billion stars stand in each of 786432 equal pieces of the sky).
Output: textures/*.jpg (equirectangular, longitude -180 deg at the left edge, north up), stars-8m.bin and
textures/milky-way-4k.webp. Needs Pillow and numpy.

milky-way-4k.webp: ecliptic of J2000, longitude -180 deg at the left edge, north up; grey is the logarithm of the
number of stars, black 1.5 thousand and white 1.5 million per square degree.

stars-8m.bin: 8 bytes per star, brightest first, little endian: int16 x, y, z (unit vector
* 32767, ecliptic of J2000), uint8 (visual magnitude + 2) * 25, uint8 temperature / 100 K.
"""
import json
import math
import pathlib
import struct
import sys

import numpy as np
from PIL import Image, ImageFilter

Image.MAX_IMAGE_PIXELS = None
# output: (source file, width)
IMAGES = {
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


FITS_HEAD = 5760  # two empty headers of 2880 bytes before the table


def ecliptic(x, y, z):
    c, e = math.cos(OBLIQUITY), math.sin(OBLIQUITY)
    return x, c * y + e * z, -e * y + c * z


def temperature(bv: float) -> float:
    """Ballesteros 2012, K."""
    return 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62))


def stars(src: pathlib.Path, out: pathlib.Path) -> None:
    rows = []
    for s in json.loads((src / "stars.8.json").read_text(encoding="utf-8"))["features"]:
        ra, dec = (math.radians(x) for x in s["geometry"]["coordinates"])
        at = ecliptic(math.cos(dec) * math.cos(ra), math.cos(dec) * math.sin(ra), math.sin(dec))
        bv = float(s["properties"]["bv"] or 0.6)
        rows.append((float(s["properties"]["mag"]), *at, temperature(min(max(bv, -0.35), 2))))
    rows.sort()
    with out.open("wb") as f:
        for v, x, y, z, k in rows:
            f.write(struct.pack("<hhhBB", *(round(q * 32767) for q in (x, y, z)),
                                min(255, max(0, round((v + 2) * 25))), min(255, round(k / 100))))
    print(f"{len(rows)} stars")


def spread(x: np.ndarray) -> np.ndarray:
    """Bits of x at the even places."""
    out = np.zeros_like(x)
    for i in range(16):
        out |= (x >> i & 1) << 2 * i
    return out


def nested(order: int, z: np.ndarray, phi: np.ndarray) -> np.ndarray:
    """Number of the HEALPix piece (nested) at height z and angle phi (Gorski et al. 2005)."""
    n = 1 << order
    za, tt = np.abs(z), np.mod(phi, 2 * np.pi) / (np.pi / 2)
    # Belt around the equator
    up, down = n * (0.5 + tt) - n * z * 0.75, n * (0.5 + tt) + n * z * 0.75
    jp, jm = up.astype(np.int64), down.astype(np.int64)
    fp, fm = jp >> order, jm >> order
    face = np.where(fp == fm, (fp & 3) | 4, np.where(fp < fm, fp & 3, (fm & 3) + 8))
    x, y = jm & (n - 1), n - 1 - (jp & (n - 1))
    # Caps
    quarter = np.minimum(tt.astype(np.int64), 3)
    t = n * np.sqrt(3 * (1 - za))
    a = np.minimum((t * (tt - quarter)).astype(np.int64), n - 1)
    b = np.minimum((t * (1 - (tt - quarter))).astype(np.int64), n - 1)
    cap, north = za > 2 / 3, z > 0
    face = np.where(cap, np.where(north, quarter, quarter + 8), face)
    x = np.where(cap, np.where(north, n - 1 - b, a), x)
    y = np.where(cap, np.where(north, n - 1 - a, b), y)
    return (face << 2 * order) + spread(x) + (spread(y) << 1)


def milky_way(src: pathlib.Path, out: pathlib.Path) -> None:
    raw = (src / "point_map.fits").read_bytes()
    count = np.frombuffer(raw[-(len(raw) - FITS_HEAD):], ">i8", 12 * 4 ** 8).astype(np.float64)
    w, h = 8192, 4096
    lon = ((np.arange(w) + 0.5) / w * 2 - 1) * np.pi
    lat = (0.5 - (np.arange(h) + 0.5) / h)[:, None] * np.pi
    x, y, z = np.cos(lat) * np.cos(lon), np.cos(lat) * np.sin(lon), np.broadcast_to(np.sin(lat), (h, w))
    c, e = math.cos(OBLIQUITY), math.sin(OBLIQUITY)
    y, z = c * y - e * z, e * y + c * z  # back to the equator, which the pieces go by
    per = count[nested(8, z, np.arctan2(y, x))] / (41252.96 / count.size)
    grey = np.log(np.maximum(per, 1) / 1500) / math.log(1_500_000 / 1500)
    # Two fields in Auriga that the catalogue goes much deeper in: bright patches with straight edges.
    box = grey[1307:1507, 5773:6013]
    deep = box > 0.565
    box[deep] -= np.median(box[deep]) - np.median(box[~deep])
    img = Image.fromarray((np.clip(grey, 0, 1) * 255).astype(np.uint8))
    img.filter(ImageFilter.GaussianBlur(3.2)).resize((4096, 2048), Image.LANCZOS).save(out, quality=93, method=6)


if __name__ == "__main__":
    source, public = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
    textures(source, public / "textures")
    stars(source, public / "stars-8m.bin")
    milky_way(source, public / "textures/milky-way-4k.webp")
