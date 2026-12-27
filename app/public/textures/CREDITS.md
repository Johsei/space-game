# Bildnachweis der Texturen

Erzeugt mit `tools/make_sky_assets.py` (verkleinert, neu komprimiert).

| Datei | Quelle | Lizenz |
|---|---|---|
| `earth-lights-4k.jpg` (`tools/make_probe_assets.py`) | NASA Visible Earth: Earth at Night, bezogen über das npm-Paket `three-globe` | gemeinfrei (NASA) |
| `earth-surface-4k.jpg` (Höhe, Rauheit und Wolken) | Solar System Scope, bezogen über github.com/mrdoob/three.js, neu komprimiert | CC BY 4.0 |
| `earth-day-4k.jpg`, `earth/*.jpg` (`tools/make_earth_region.py`) | Land: © ESA WorldCover project 2021, enthält veränderte Copernicus-Sentinel-Daten (2021), verarbeitet vom ESA-WorldCover-Konsortium; Meer und Eisschilde: NASA Visible Earth, Blue Marble Next Generation (gemeinfrei), über `three-globe`. Farben angepasst, verkleinert | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `clouds/*.webp`, `earth-clouds-4k.jpg` (`tools/make_earth_clouds.py`) | NOAA-20 VIIRS, optische Dicke der Wolken (JPSS Risk Reduction), 01.10.2026 | gemeinfrei (NOAA) |
| `mercury.jpg`, `mars.jpg`, `moon.jpg`, `saturn.jpg`, `uranus.jpg` | Solar System Scope, www.solarsystemscope.com/textures, bezogen über github.com/qt/qt3d | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `moon-relief.jpg` (`tools/make_moon_assets.py`) | selbst gerechnet: Neigungen aus `moon.jpg`, dazu erfundene Krater in der Größenverteilung der echten | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) wie `moon.jpg` |
| `earth-far.jpg` (`tools/make_moon_assets.py`) | aus `earth-day-4k.jpg` und `earth-clouds-4k.jpg` verkleinert | CC BY 4.0, siehe dort |
| `jupiter.jpg` | Askaniy Anpilogov, Björn Jónsson, NASA/JPL-Caltech/SSI/SwRI/MSSS/ASI/INAF/JIRAM, aus CelestiaContent | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| `ganymede.jpg` | Askaniy Anpilogov, NASA/JPL-Caltech/ASI/USGS, Björn Jónsson, SwRI/MSSS/Brian Swift, aus CelestiaContent | CC BY 3.0 |
| `triton.jpg` | Askaniy Anpilogov, NASA/JPL-Caltech/ASI/USGS, aus CelestiaContent | CC BY 3.0 |
| `io.jpg` | ItzImcool, AstroChara, NASA/JPL-Caltech/ASI/USGS, SwRI/MSSS/Gerald Eichstädt/Jason Perry/John Rogers, aus CelestiaContent | CC BY 4.0 |
| `neptune.jpg` | ItzImcool, NASA/JPL, aus CelestiaContent | CC BY 4.0 |
| `earth-land.png` | Natural Earth, `tools/make_earth_texture.py` | gemeinfrei |
| `../people/*` (`tools/make_people.py`) | Menschen: [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), © 2020 Microsoft. Uniform umgefärbt, Köpfe und Bewegungen neu gepackt | MIT, Text in `../people/LICENSE.txt` |
| `../fonts/b612-*.woff2` | Schrift B612, © 2012 The B612 Project Authors (Airbus, ENAC, Université de Toulouse), über das npm-Paket `@fontsource/b612` | SIL Open Font License 1.1, Text in `../fonts/OFL.txt` |
| `../stars-8m.bin` | [d3-celestial](https://github.com/ofrohn/d3-celestial), © 2015 Olaf Frohn, nach dem Katalog XHIP (Anderson, Francis 2012) | BSD-3-Clause, Text in `LICENSE-d3-celestial.txt` |
| `milky-way-4k.webp` | ESA/Gaia/DPAC, Gaia DR3: Zahl der Sterne je Himmelsstück, selbst gezeichnet | frei nutzbar mit Nennung: ESA/Gaia/DPAC |

Venus, Europa, Kallisto, Titan und Titania zeichnet die App ohne Bild (`src/scene3d/shaders.ts`).
