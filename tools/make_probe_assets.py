#!/usr/bin/env python3
"""Earth maps of the 3D views, 4096 x 2048 (colour: see make_earth_region.py).

    python3 -I tools/make_probe_assets.py SOURCES app/public/textures

SOURCES holds earth-night.jpg from the npm package three-globe
(example/img, NASA, public domain) and earth_bump_roughness_clouds_4096.jpg from
github.com/mrdoob/three.js (examples/textures/planets, by Solar System Scope, CC BY 4.0).
Output: earth-lights-4k.jpg (city lights only, grey) and
earth-surface-4k.jpg (red: height, green: roughness, blue: clouds). Needs Pillow.
"""
import pathlib
import sys

from PIL import Image, ImageChops


def main(src: pathlib.Path, out: pathlib.Path) -> None:
    r, _, b = Image.open(src / "earth-night.jpg").convert("RGB").split()
    lights = ImageChops.subtract(r, b.point(lambda x: x * 0.45)).point(lambda x: min(255, max(0, x - 12) * 3))
    lights.save(out / "earth-lights-4k.jpg", quality=75, optimize=True)
    # The channels are independent, so no chroma subsampling.
    Image.open(src / "earth_bump_roughness_clouds_4096.jpg").convert("RGB").save(
        out / "earth-surface-4k.jpg", quality=76, optimize=True, subsampling=0)


if __name__ == "__main__":
    main(pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2]))
