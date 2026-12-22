# Bildnachweis der Texturen

Erzeugt mit `tools/make_sky_assets.py` (verkleinert, neu komprimiert).

| Datei | Quelle | Lizenz |
|---|---|---|
| `earth-day.jpg`, `earth-night.jpg` | NASA Visible Earth: Blue Marble Next Generation und Earth at Night, bezogen über das npm-Paket `three-globe` | gemeinfrei (NASA) |
| `earth-day-4k.jpg`, `earth-lights-4k.jpg` (Grafikprobe, `tools/make_probe_assets.py`) | wie oben, 4096 × 2048 | gemeinfrei (NASA) |
| `earth-surface-4k.jpg` (Höhe, Rauheit und Wolken; Grafikprobe) | Solar System Scope, bezogen über github.com/mrdoob/three.js, neu komprimiert | CC BY 4.0 |
| `earth-europe.jpg` (Flugmodus, `tools/make_earth_region.py`) | Land: © ESA WorldCover project 2021, enthält veränderte Copernicus-Sentinel-Daten (2021), verarbeitet vom ESA-WorldCover-Konsortium; Meer: NASA Blue Marble wie oben. Farben angepasst, verkleinert | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `earth-europe-clouds.jpg` | NOAA GOES-16, Kanal 2, 20.01.2023, gespiegelt über die Region gelegt | gemeinfrei (NOAA) |
| `mercury.jpg`, `mars.jpg`, `moon.jpg`, `saturn.jpg`, `uranus.jpg` | Solar System Scope, www.solarsystemscope.com/textures, bezogen über github.com/qt/qt3d | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `jupiter.jpg` | Askaniy Anpilogov, Björn Jónsson, NASA/JPL-Caltech/SSI/SwRI/MSSS/ASI/INAF/JIRAM, aus CelestiaContent | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| `ganymede.jpg` | Askaniy Anpilogov, NASA/JPL-Caltech/ASI/USGS, Björn Jónsson, SwRI/MSSS/Brian Swift, aus CelestiaContent | CC BY 3.0 |
| `triton.jpg` | Askaniy Anpilogov, NASA/JPL-Caltech/ASI/USGS, aus CelestiaContent | CC BY 3.0 |
| `io.jpg` | ItzImcool, AstroChara, NASA/JPL-Caltech/ASI/USGS, SwRI/MSSS/Gerald Eichstädt/Jason Perry/John Rogers, aus CelestiaContent | CC BY 4.0 |
| `neptune.jpg` | ItzImcool, NASA/JPL, aus CelestiaContent | CC BY 4.0 |
| `earth-land.png` | Natural Earth, `tools/make_earth_texture.py` | gemeinfrei |
| `../stars.bin` | Yale Bright Star Catalogue, 5. Auflage, über github.com/brettonw/YaleBrightStarCatalog | MIT |

Venus, Europa, Kallisto, Titan und Titania zeichnet die App ohne Bild (`src/scene3d/shaders.ts`).
