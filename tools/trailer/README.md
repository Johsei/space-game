# Trailer

Die Skripte hinter dem Konzept-Trailer (englisch, rund 100 Sekunden, 2,39:1, 24 Bilder je Sekunde). Sie laufen weder in der CI noch im Spiel und rühren beides nicht an. Gerendert wird mit Blender als Python-Paket auf der CPU, der Ton entsteht ganz aus Formeln.

**Konzept-Trailer heißt:** Er zeigt, wie das Spiel werden soll. Landen auf Planeten und Asteroiden, eigene Basen und Gefechte mit über hundert Schiffen gibt es noch nicht. „Light Minutes“ ist ein vorläufiger englischer Titel (🧑).

| Datei | Inhalt |
|---|---|
| `export.mjs`, `bridge-dump.patch` | Modelle, Oberflächen und Brücke aus dem Spiel holen (der Patch gehört auf eine Kopie von `tools/dev/flight.mjs`) |
| `tiles.py`, `screens.py` | Erdtextur zusammensetzen, Bordanzeigen auf Englisch malen |
| `lib.py`, `kit.py` | Himmel, Planeten, Lufthüllen, Kamera; Flammen, Funken, Geschosse, Explosionen |
| `people.py`, `bridge.py` | Menschen mit ihren Bewegungen, Brücke mit Hologramm |
| `cheese.py`, `cruiser2.py` | Großes Schiff, das durchlöchert wird |
| `shots.py`, `shots2.py`, `shots3.py` | Die Einstellungen; `shots3.py` kennt alle |
| `system.py` | Zoom über das Sonnensystem bis zum Titel. Planeten stehen wie am 2. Januar 2027, Reisezeiten kommen aus dem Sim-Kern (`simplan`, 1 g) |
| `cutlist.py`, `cut.py`, `sound.py`, `post.py` | Reihenfolge und Texte, Schnitt, Ton, Farbe |

Ablauf: Python-Umgebung mit `bpy`, `numpy`, `scipy`, `pillow`; `TRAILER` zeigt auf ein Arbeitsverzeichnis mit `assets/`. Dann je Einstellung

```bash
python shots3.py descent --w 1280 --spp 10 --step 1 --out fin --sky 8192
```

(vorhandene Bilder werden übersprungen), danach `system.py`, `sound.py` und `cut.py`. Auf vier Kernen dauert ein Bild 10 bis 20 Sekunden, der ganze Film eine Nacht.

Texturen: siehe `app/public/textures/CREDITS.md`. Bei einer Veröffentlichung des Trailers gehören die dort genannten Quellen dazu.
