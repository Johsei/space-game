#!/usr/bin/env python3
"""Sharp map of Europe and the Mediterranean for the 3D views in low orbit (about 900 m per
pixel, eleven times finer than the global map) and real clouds for it.

    python3 -I tools/make_earth_region.py CACHE BLUE_MARBLE.jpg app/public/textures

The same for the whole Earth in tiles for the map (about 1.7 km per pixel, without clouds),
and from it the picture of the globe seen from afar, ../earth-day-4k.jpg:

    python3 -I tools/make_earth_region.py world CACHE BLUE_MARBLE.jpg app/public/textures/earth

Sources, all read over HTTPS:
* Land: ESA WorldCover Sentinel-2 RGBNIR composite 2021 (CC BY 4.0, bucket esa-worldcover-s2),
  only the small overviews of each tile of one degree.
* Sea: NASA Blue Marble (public domain, npm package three-globe), as in make_probe_assets.py.
* Clouds: NOAA GOES-16, band 2 with 500 m per pixel (public domain, bucket noaa-goes16), a noon over the South
  Pacific, mirrored to the northern hemisphere and laid over the region. Real cloud shapes, not
  the weather of the region.
Needs numpy, scipy, Pillow, rasterio and h5py. CACHE keeps the downloads between runs.
Output: earth-europe.jpg (colour) and earth-europe-clouds.jpg (grey, cover 0..1), both
equirectangular over REGION. The same numbers stand in app/src/probe3d/backdrop.ts.
"""
import concurrent.futures
import pathlib
import re
import sys
import urllib.parse
import urllib.request

import h5py
import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from scipy import ndimage

REGION = (-14.0, 24.0, 40.0, 57.0)  # west, south, east, north in degrees
SIZE = (6144, 4608)  # colour
CLOUDS = (6144, 4608)
S2 = "https://esa-worldcover-s2.s3.eu-central-1.amazonaws.com/rgbnir/2021"
GOES = "https://noaa-goes16.s3.amazonaws.com"
GOES_HOUR = "ABI-L2-CMIPF/2023/020/18/OR_ABI-L2-CMIPF-M6C02"
WORLD_TILE = 15  # degrees; the same number stands in app/src/scene3d/earth-tiles.ts
WORLD_PX = 64  # per degree
CLOUD_WEST = -126.5  # the cloud window starts here and is as wide as REGION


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


def land(cache: pathlib.Path) -> np.ndarray:
    w, s, e, n = REGION
    px = 120  # per tile of one degree, about as fine as the output
    lats = range(int(s), int(n))
    lons = range(int(w), int(e))
    out = np.zeros((4, len(lats) * px, len(lons) * px), np.float32)
    jobs = [(la, lo) for la in lats for lo in lons]
    with concurrent.futures.ThreadPoolExecutor(24) as pool:
        for (la, lo), t in zip(jobs, pool.map(lambda j: tile(cache, *j, px), jobs)):
            if t is not None:
                y = (lats[-1] - la) * px
                x = (lo - lons[0]) * px
                out[:, y:y + px, x:x + px] = t
    yy = (lats[-1] + 1 - np.linspace(n, s, SIZE[1])) * px - 0.5
    xx = (np.linspace(w, e, SIZE[0]) - lons[0]) * px - 0.5
    grid = np.meshgrid(yy, xx, indexing="ij")
    return np.stack([ndimage.map_coordinates(b, grid, order=1, mode="nearest") for b in out])


def marble(path: str) -> np.ndarray:
    w, s, e, n = REGION
    img = Image.open(path).convert("RGB")
    k = img.width / 360
    box = ((w + 180) * k, (90 - n) * k, (e + 180) * k, (90 - s) * k)
    return np.asarray(img.resize(SIZE, Image.BICUBIC, box=box), np.float32).transpose(2, 0, 1) / 255


def clouds(cache: pathlib.Path) -> np.ndarray:
    file = cache / (GOES_HOUR.replace("/", "_") + ".nc")
    if not file.exists():
        q = urllib.parse.urlencode({"list-type": 2, "max-keys": 1, "prefix": GOES_HOUR})
        with urllib.request.urlopen(f"{GOES}/?{q}", timeout=60) as r:
            key = re.search(r"<Key>([^<]+)</Key>", r.read().decode())[1]
        with urllib.request.urlopen(f"{GOES}/{key}", timeout=300) as r:
            file.write_bytes(r.read())
    with h5py.File(file) as f:
        x0, dx = f["x"].attrs["add_offset"][0], f["x"].attrs["scale_factor"][0]
        y0, dy = f["y"].attrs["add_offset"][0], f["y"].attrs["scale_factor"][0]
        p = f["goes_imager_projection"].attrs
        h = p["perspective_point_height"][0] + p["semi_major_axis"][0]
        a, b = p["semi_major_axis"][0], p["semi_minor_axis"][0]
        sat = np.radians(p["longitude_of_projection_origin"][0])
    w, s, e, n = REGION
    lat = np.radians(-np.linspace(n, s, CLOUDS[1]))[:, None]  # mirrored: poleward stays poleward
    lon = np.radians(np.linspace(CLOUD_WEST, CLOUD_WEST + e - w, CLOUDS[0]))[None, :]
    # GOES-R Product Definition and User's Guide, volume 3, 5.1.2.8.2
    gc = np.arctan(b * b / (a * a) * np.tan(lat))
    rc = b / np.sqrt(1 - (1 - b * b / (a * a)) * np.cos(gc) ** 2)
    sx = h - rc * np.cos(gc) * np.cos(lon - sat)
    sy = -rc * np.cos(gc) * np.sin(lon - sat)
    sz = rc * np.sin(gc)
    ay = np.arctan2(sz, sx)
    ax = np.arcsin(-sy / np.sqrt(sx**2 + sy**2 + sz**2))
    row, col = (ay - y0) / dy, (ax - x0) / dx
    top, left = int(row.min()) - 2, int(col.min()) - 2
    # Only the window: the whole disc would take gigabytes.
    with h5py.File(file) as f:
        band = f["CMI"]
        raw = band[top:int(row.max()) + 3, left:int(col.max()) + 3].astype(np.float32)
        raw[raw == band.attrs["_FillValue"][0]] = 0
        refl = raw * band.attrs["scale_factor"][0] + band.attrs["add_offset"][0]
    img = ndimage.map_coordinates(refl, [row - top, col - left], order=1)
    # Open sea reflects a few percent in band 2, thick cloud 70 % and more.
    return np.clip((img - 0.05) / 0.62, 0, 1) ** 0.85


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


def main(cache: pathlib.Path, blue: str, out: pathlib.Path) -> None:
    cache.mkdir(parents=True, exist_ok=True)
    save(blend(land(cache) / 10_000, marble(blue)), out / "earth-europe.jpg", 80)
    Image.fromarray((clouds(cache) * 255).astype(np.uint8)).save(
        out / "earth-europe-clouds.jpg", quality=78, optimize=True)


if __name__ == "__main__":
    if sys.argv[1] == "world":
        world(pathlib.Path(sys.argv[2]), sys.argv[3], pathlib.Path(sys.argv[4]))
    else:
        main(pathlib.Path(sys.argv[1]), sys.argv[2], pathlib.Path(sys.argv[3]))
