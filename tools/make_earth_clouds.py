#!/usr/bin/env python3
"""Real clouds of one day for the whole Earth, about 1.7 km per pixel, on the same tiles as the ground
(make_earth_region.py world).

    python3 -I tools/make_earth_clouds.py CACHE app/public/textures

Source, read over HTTPS: NOAA-20 VIIRS, JPSS Risk Reduction cloud optical depth (DCOMP), 750 m, all passes of DAY
(public domain, bucket noaa-nesdis-n20-pds). NOAA keeps only the last months there; take a day near an equinox,
so that both poles have light. About 48 GB are read and thrown away again; CACHE keeps the sums.

What is stored is how much light a cloud of that depth throws back (two streams, asymmetry 0.85), which is also
how well it hides what is below: 0..1. Where the swaths of two passes overlap, the one closer to its middle wins: the passes are 100 minutes apart.
Output: clouds/r<row>c<column>.webp (tiles of 15 degrees from 90 N 180 W) and earth-clouds-4k.jpg.
Needs numpy, scipy, Pillow and h5py.
"""
import concurrent.futures
import io
import pathlib
import re
import sys
import urllib.parse
import urllib.request

import h5py
import numpy as np
from PIL import Image
from scipy import ndimage

BUCKET = "https://noaa-nesdis-n20-pds.s3.amazonaws.com"
DAY = "2026/10/01"
POLES = 69.0  # degrees; beyond, the Sun was too low for the sensor
TILE = 15  # degrees, as in app/src/probe3d/tiles.ts
PX = 64  # per degree
W, H = 360 * PX, 180 * PX


def granules() -> list[str]:
    keys, token = [], None
    while True:
        q = {"list-type": 2, "prefix": f"VIIRS-JRR-CloudDCOMP/{DAY}/"} | ({"continuation-token": token} if token else {})
        with urllib.request.urlopen(f"{BUCKET}/?{urllib.parse.urlencode(q)}", timeout=60) as r:
            page = r.read().decode()
        keys += re.findall(r"<Key>([^<]+\.nc)</Key>", page)
        more = re.search(r"<NextContinuationToken>([^<]+)<", page)
        if not more:
            return keys
        token = more[1]


def one(key: str) -> tuple[np.ndarray, np.ndarray, np.ndarray] | None:
    """Cells it covers, weights, weighted brightness."""
    for attempt in range(4):
        try:
            with urllib.request.urlopen(f"{BUCKET}/{key}", timeout=120) as r:
                raw = io.BytesIO(r.read())
            break
        except OSError:
            if attempt == 3:
                print("missing", key, flush=True)
                return None
    with h5py.File(raw) as f:
        if f["DayTimePixPct"][()] < 5:
            return None
        depth, flag = f["CloudMicroVisOD"][:], f["EQualityFlag"][:]
        lat, lon = f["Latitude"][:], f["Longitude"][:]
    across = np.linspace(-1, 1, depth.shape[1])[None, :]
    weight = np.broadcast_to((1 - 0.97 * np.abs(across)) ** 6, depth.shape)
    there = (lat >= -90) & (depth >= 0) & (depth < 1000)
    del flag
    tau = np.clip(depth[there], 0, 160)
    bright = 0.15 * tau / (2 + 0.15 * tau)
    row = np.clip(((90 - lat[there]) * PX).astype(np.int64), 0, H - 1)
    col = ((lon[there] + 180) * PX).astype(np.int64) % W
    cell, back = np.unique(row * W + col, return_inverse=True)
    w = weight[there]
    return cell, np.bincount(back, w).astype(np.float32), np.bincount(back, w * bright).astype(np.float32)


def total(cache: pathlib.Path) -> np.ndarray:
    file = cache / "clouds.npy"
    if file.exists():
        return np.load(file)
    weight, light = np.zeros(W * H, np.float32), np.zeros(W * H, np.float32)
    keys = granules()
    with concurrent.futures.ProcessPoolExecutor(8) as pool:
        for n, part in enumerate(pool.map(one, keys)):
            if part:
                np.add.at(weight, part[0], part[1])
                np.add.at(light, part[0], part[2])
            if n % 50 == 0:
                print(n, "of", len(keys), flush=True)
    done = np.stack([weight, light]).reshape(2, H, W)
    np.save(file, done)
    return done


def main(cache: pathlib.Path, out: pathlib.Path) -> None:
    weight, light = total(cache)
    seen = weight > 0
    img = np.where(seen, light / np.maximum(weight, 1e-9), 0)
    # Cells between two points of the sensor, more of them towards the poles: from their neighbours.
    for size in (3, 5, 9, 21, 61, 181):
        if seen.all():
            break
        near = ndimage.uniform_filter(seen.astype(np.float32), size, mode=("nearest", "wrap"))
        mean = ndimage.uniform_filter(np.where(seen, img, 0), size, mode=("nearest", "wrap")) / np.maximum(near, 1e-6)
        fill = ~seen & (near > 1e-4)
        img[fill] = mean[fill]
        seen |= fill
    # The poles take the weather of the latitudes before them, mirrored and shifted by a quarter turn.
    lat = 90 - (np.arange(H) + 0.5) / PX
    other = np.sign(lat) * (2 * POLES - np.abs(lat))
    k = np.clip((np.abs(lat) - POLES + 2) / 2, 0, 1)
    for y in np.nonzero(k > 0)[0]:
        img[y] = img[y] * (1 - k[y]) + np.roll(img[int((90 - other[y]) * PX)].copy(), W // 4) * k[y]
    grey = (np.clip(img, 0, 1) * 255).astype(np.uint8)
    (out / "clouds").mkdir(parents=True, exist_ok=True)
    side = TILE * PX

    def tile(rc: tuple[int, int]) -> None:
        r, c = rc
        Image.fromarray(grey[r * side:(r + 1) * side, c * side:(c + 1) * side]).save(
            out / "clouds" / f"r{r}c{c}.webp", quality=52, method=6)

    with concurrent.futures.ThreadPoolExecutor(4) as pool:
        list(pool.map(tile, [(r, c) for r in range(180 // TILE) for c in range(360 // TILE)]))
    Image.fromarray(grey).resize((4096, 2048), Image.BOX).save(out / "earth-clouds-4k.jpg", quality=80, optimize=True)


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]))
