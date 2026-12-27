"""Relief for the Moon as one sees it from its orbit (AP-62): slopes and small differences in
brightness that go with app/public/textures/moon.jpg, which is too coarse and too flat for that.

The big shapes come from that map; the craters are invented, spread by the size distribution of
real ones (cumulative number ~ r^-2) and denser in the bright highlands than in the dark maria.

    python3 tools/make_moon_assets.py    # writes moon-relief.jpg and earth-far.jpg to app/public/textures

Red and green: slope towards the east and the north, 0.5 = level; blue: brightness, 0.5 = as it is.

The second picture is the Earth as small as it stands in the sky of the Moon, with its clouds.
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

W, H = 3072, 1536
RADIUS_KM = 1737.4
OUT = Path(__file__).parent.parent / "app/public/textures"
STEEPEST = 0.55


def main() -> None:
    rng = np.random.default_rng(1969)
    image = Image.open(OUT / "moon.jpg").convert("L").resize((W, H), Image.BICUBIC)
    bright = np.asarray(image, dtype=np.float32) / 255
    wide = np.asarray(image.filter(ImageFilter.GaussianBlur(24)), dtype=np.float32) / 255
    mid = np.median(wide)
    lat = (0.5 - (np.arange(H) + 0.5) / H) * np.pi
    lon = ((np.arange(W) + 0.5) / W - 0.5) * 2 * np.pi
    height = np.zeros((H, W), dtype=np.float32)
    shade = np.zeros((H, W), dtype=np.float32)

    small, big = 5.0, 90.0
    count = 52_000
    u = rng.random(count)
    # Inverse of the cumulative distribution r^-2 between the two sizes.
    radius = 1 / np.sqrt(1 / small**2 - u * (1 / small**2 - 1 / big**2))
    # The old big ones first: younger ones lie over them.
    order = np.argsort(-radius + rng.normal(0, 4, count))
    where_lat = np.arcsin(rng.uniform(-1, 1, count))
    where_lon = rng.uniform(-np.pi, np.pi, count)
    for i in order:
        r, a, o = radius[i], where_lat[i], where_lon[i]
        row = min(H - 1, int((0.5 - a / np.pi) * H))
        col = min(W - 1, int((o / (2 * np.pi) + 0.5) * W))
        if rng.random() > np.clip(0.12 + 2.6 * (wide[row, col] - mid + 0.12), 0.1, 1):
            continue
        reach = 2.4 * r / RADIUS_KM
        rows = np.arange(max(0, int((0.5 - (a + reach) / np.pi) * H)), min(H, int((0.5 - (a - reach) / np.pi) * H) + 2))
        across = min(np.pi, reach / max(0.02, np.cos(a)))
        half = int(across / (2 * np.pi) * W) + 1
        cols = np.arange(col - half, col + half + 1) % W if 2 * half < W else np.arange(W)
        x = (lon[cols] - o + np.pi) % (2 * np.pi) - np.pi
        y = lat[rows]
        hav = np.sin((y - a) / 2)[:, None] ** 2 + np.cos(a) * np.cos(y)[:, None] * np.sin(x / 2)[None, :] ** 2
        d = 2 * np.arcsin(np.sqrt(np.clip(hav, 0, 1))) * RADIUS_KM / r
        old = rng.random()
        deep = r * (0.2 if r < 9 else 0.2 * (9 / r) ** 0.55) * (1 - 0.65 * old)
        bowl = np.where(d < 1, np.clip(d**2 * 1.25 - 1.05, -0.8, 0.2), 0.2 * np.exp(-((d - 1) / 0.32)))
        if r > 22:  # a mountain in the middle
            bowl += 0.28 * np.exp(-((d / 0.13) ** 2))
        fade = np.clip((2.3 - d) / 0.8, 0, 1)
        at = np.ix_(rows, cols)
        # A new crater wipes out part of what was there.
        height[at] = height[at] * (1 - 0.6 * np.clip(1.15 - d, 0, 1)) + bowl * fade * deep
        if old < 0.12:
            shade[at] += 0.24 * np.clip(1.6 - d, 0, 1) * (1 - old / 0.12)
    # What the map itself shows, as gentle ground: bright is high.
    height += 1.1 * (bright - wide)
    fine = np.asarray(Image.fromarray((rng.random((H, W)) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.1)), dtype=np.float32) / 255
    height += 0.5 * (fine - 0.5)

    per_row = np.pi / H * RADIUS_KM
    per_col = per_row * np.clip(np.cos(lat), 0.04, 1)[:, None]
    east = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * per_col)
    north = np.zeros_like(height)
    north[1:-1] = (height[:-2] - height[2:]) / (2 * per_row)
    pack = lambda x: np.clip(0.5 + 0.5 * x / STEEPEST, 0, 1)
    rgb = np.stack([pack(east), pack(north), np.clip(0.5 + shade + 0.12 * (fine - 0.5), 0, 1)], axis=-1)
    Image.fromarray((rgb * 255).round().astype(np.uint8)).save(OUT / "moon-relief.jpg", quality=84, subsampling=0, optimize=True)


def far_earth() -> None:
    small = lambda name: np.asarray(Image.open(OUT / name).convert("RGB").resize((512, 256), Image.LANCZOS), dtype=np.float32) / 255
    clouds = small("earth-clouds-4k.jpg")[..., :1]
    air = np.array([0.32, 0.48, 0.78], dtype=np.float32)
    ground = small("earth-day-4k.jpg") * 0.82 + air * 0.18
    rgb = ground + (0.93 - ground) * np.clip(clouds * 1.15, 0, 1)
    Image.fromarray((np.clip(rgb, 0, 1) * 255).round().astype(np.uint8)).save(OUT / "earth-far.jpg", quality=86, optimize=True)


if __name__ == "__main__":
    main()
    far_earth()
