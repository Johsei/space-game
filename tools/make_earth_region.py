#!/usr/bin/env python3
"""Sharp map of the whole Earth in tiles, about 1.7 km per pixel, without clouds (those: make_earth_clouds.py),
and from it the picture of the globe seen from afar, ../earth-day-4k.jpg.

    python3 -I tools/make_earth_region.py CACHE BLUE_MARBLE.jpg app/public/textures/earth

Sources, all read over HTTPS:
* Land: ESA WorldCover Sentinel-2 RGBNIR composite 2021 (CC BY 4.0, bucket esa-worldcover-s2),
  only the small overviews of each tile of one degree.
* Sea: NASA Blue Marble (public domain, npm package three-globe), as in make_probe_assets.py.
Needs numpy, scipy, Pillow and rasterio. CACHE keeps the downloads between runs.
"""
import concurrent.futures
import pathlib
import re
import sys
import urllib.parse
import urllib.request

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from scipy import ndimage

S2 = "https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021"
WORLD_TILE = 15  # degrees; the same number stands in app/src/scene3d/earth-tiles.ts
WORLD_PX = 64  # per degree


def tile(cache: pathlib.Path, lat: int, lon: int, n: int) -> np.ndarray | None:
    name = f"{'N' if lat >= 0 else 'S'}{abs(lat):02d}{'E' if lon >= 0 else 'W'}{abs(lon):03d}"
    file = cache / f"{name}_{n}.npy"
    if file.exists():
        data = np.load(file)
        return data if data.size else None
    url = f"/vsicurl/{S2}/{name[:3]}/ESA_WorldCover_10m_2021_v200_{name}_S2RGBNIR.tif"
    try:
        with rasterio.open(url) as f:
            data = f.read(out_shape=(4, n, n), resampling=Resampling.average).astype(np.float32)
    except rasterio.errors.RasterioIOError as e:
        if "404" not in str(e):
            raise
        data = np.zeros(0, np.float32)
    np.save(file, data)
    return data if data.size else None


def on_land() -> set[tuple[int, int]]:
    """South-west corners of all tiles that exist; asking for each of the sea's takes long."""
    host = S2.split("/rgbnir")[0]
    found, token = set(), None
    while True:
        q = {"list-type": 2, "prefix": "rgbnir/2021/"} | ({"continuation-token": token} if token else {})
        with urllib.request.urlopen(f"{host}/?{urllib.parse.urlencode(q)}", timeout=60) as r:
            page = r.read().decode()
        for ns, la, ew, lo in re.findall(r"_([NS])(\d\d)([EW])(\d\d\d)_S2RGBNIR\.tif</Key>", page):
            found.add((int(la) * (1 if ns == "N" else -1), int(lo) * (1 if ew == "E" else -1)))
        more = re.search(r"<NextContinuationToken>([^<]+)<", page)
        if not more:
            return found
        token = more[1]


def blend(s2: np.ndarray, sea: np.ndarray) -> np.ndarray:
    """Land from Sentinel-2, open water from the Blue Marble; bands first, 0..1."""
    r, g, b, nir = s2
    # Tiles end in open water along steps; stay a little inside.
    valid = ndimage.minimum_filter((b > 0).astype(np.float32), 9)
    valid = ndimage.gaussian_filter(valid, 2.5)
    # Water is dark in the near infrared and there darker than in green.
    wet = np.clip((0.075 - nir) / 0.03, 0, 1) * (nir < g * 1.15)
    ground = np.clip(np.stack([r, g, b]) * 1.9, 0, 1) ** (1 / 2.0)
    grey = ground.mean(0)
    ground = np.clip(grey + (ground - grey) * 1.25, 0, 1)
    # Shallow water keeps a little of its own colour.
    water = np.maximum(sea * np.array([0.8, 0.95, 1.0])[:, None, None], 0)
    shallow = np.clip(np.stack([r * 0.6, g, b]) * 2.2, 0, 1) ** (1 / 1.8)
    water = water * 0.7 + shallow * 0.3 * valid + water * 0.3 * (1 - valid)
    k = valid * (1 - wet)
    return np.clip(ground * k + water * 0.72 * (1 - k), 0, 1)


def save(img: np.ndarray, file: pathlib.Path, quality: int) -> None:
    Image.fromarray((img.transpose(1, 2, 0) * 255).astype(np.uint8)).save(
        file, quality=quality, optimize=True, progressive=True)


def world(cache: pathlib.Path, blue: str, out: pathlib.Path) -> None:
    """The whole Earth in tiles of WORLD_TILE degrees, r<row>c<column>.jpg from 90 N 180 W."""
    out.mkdir(parents=True, exist_ok=True)
    cache.mkdir(parents=True, exist_ok=True)
    img = Image.open(blue).convert("RGB")
    k = img.width / 360
    px, size, pad = WORLD_PX, WORLD_TILE, 1
    there = on_land()
    print(len(there), "tiles of land", flush=True)
    small: list[np.ndarray] = []
    for row in range(180 // size):
        north = 90 - row * size
        lats = range(north - size - pad, north + pad)
        band = np.zeros((4, (size + 2 * pad) * px, 360 * px), np.float32)
        jobs = [(la, lo) for la in lats for lo in range(-180, 180) if (la, lo) in there]
        with concurrent.futures.ThreadPoolExecutor(96) as pool:
            for (la, lo), t in zip(jobs, pool.map(lambda j: tile(cache, *j, px), jobs)):
                if t is not None:
                    y, x = (north + pad - 1 - la) * px, (lo + 180) * px
                    band[:, y:y + px, x:x + px] = t
        ys = np.clip((90 - (north + pad) + (np.arange(band.shape[1]) + 0.5) / px) * k - 0.5, 0, img.height - 1)
        top, low = int(ys[0]), min(int(ys[-1]) + 2, img.height)
        part = np.asarray(img.crop((0, top, img.width, low)), np.float32) / 255
        xs = (np.arange(band.shape[2]) + 0.5) / px * k - 0.5
        grid = np.meshgrid(ys - top, xs, indexing="ij")
        sea = np.stack([ndimage.map_coordinates(part[..., c], grid, order=1, mode="nearest") for c in range(3)])
        done = blend(band / 10_000, sea)
        # Ice shields without Sentinel-2 images: as they are in the Blue Marble.
        bare = 1 - ndimage.gaussian_filter((band[2] > 0).astype(np.float32), 2.5)
        ice = np.clip((sea.min(0) - 0.45) / 0.2, 0, 1) * bare
        done = done * (1 - ice) + sea * ice
        # Haze turns forests bluish; take it back where green prevails.
        done[2] *= 1 - np.clip((done[1] - done[0]) / (done[1] + 0.01), 0, 0.5) * (1 - bare)
        done = done[:, pad * px:-pad * px]
        small.append(done.reshape(3, size * px // 5, 5, -1, 5).mean((2, 4)))
        for col in range(360 // size):
            x = col * size * px
            save(done[:, :, x:x + size * px], out / f"r{row}c{col}.jpg", 76)
        print("row", row, flush=True)
    globe = Image.fromarray((np.concatenate(small, 1).transpose(1, 2, 0) * 255).astype(np.uint8))
    globe.resize((4096, 2048), Image.LANCZOS).save(
        out.parent / "earth-day-4k.jpg", quality=84, optimize=True, progressive=True)


if __name__ == "__main__":
    world(pathlib.Path(sys.argv[1]), sys.argv[2], pathlib.Path(sys.argv[3]))
