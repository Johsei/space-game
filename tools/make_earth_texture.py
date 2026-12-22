#!/usr/bin/env python3
"""Land mask of the Earth for the 3D view (AP-13).

Rasterises the Natural Earth land polygons (public domain, https://www.naturalearthdata.com,
file ne_50m_land.geojson from github.com/nvkelso/natural-earth-vector) into an
equirectangular grey image: white = land, black = sea. Longitude -180° at the left edge,
latitude +90° at the top. The app's shader colours land, sea and ice from it.

    curl -sfLO https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_50m_land.geojson
    python3 tools/make_earth_texture.py ne_50m_land.geojson app/public/textures/earth-land.png

Needs Pillow.
"""

import json
import sys

from PIL import Image, ImageDraw, ImageFilter

WIDTH, HEIGHT = 2048, 1024
OVERSAMPLE = 2


def to_px(lon: float, lat: float) -> tuple[float, float]:
    w, h = WIDTH * OVERSAMPLE, HEIGHT * OVERSAMPLE
    return ((lon + 180.0) / 360.0 * w, (90.0 - lat) / 180.0 * h)


def main(src: str, dst: str) -> None:
    with open(src, encoding="utf-8") as f:
        data = json.load(f)
    img = Image.new("L", (WIDTH * OVERSAMPLE, HEIGHT * OVERSAMPLE), 0)
    draw = ImageDraw.Draw(img)
    for feature in data["features"]:
        geom = feature["geometry"]
        polygons = geom["coordinates"] if geom["type"] == "MultiPolygon" else [geom["coordinates"]]
        for rings in polygons:
            for i, ring in enumerate(rings):
                pts = [to_px(lon, lat) for lon, lat in ring]
                if len(pts) >= 3:
                    draw.polygon(pts, fill=255 if i == 0 else 0)
    img = img.filter(ImageFilter.GaussianBlur(OVERSAMPLE * 0.6))
    img = img.resize((WIDTH, HEIGHT), Image.LANCZOS)
    img.save(dst, optimize=True)
    print(f"{dst}: {WIDTH}x{HEIGHT}")


if __name__ == "__main__":
    main(sys.argv[1], sys.argv[2])
