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

**Zweite Fassung (in Arbeit, Ordner `v2/`):**

| Datei | Inhalt |
|---|---|
| `v2/relief.py`, `v2/steel.py` | Oberflächen: Reliefs für Schutzplatten, Gerüst und Tankwand, daraus Fugen, Schmutz und Abrieb; Werkzeug zum Bauen kantiger Rümpfe |
| `v2/gunboat.py`, `v2/warship.py` | Kanonenboot und großes Schiff |
| `v2/fx.py` | Raketenausstoß und Staub als echte Volumen |
| `v2/arms.py`, `v2/fleet.py`, `v2/war.py` | Türme, Raketen mit Ausstoß, Einschläge, Feuerleitung: Jede Garbe hat ein Ziel, jedes Geschoss endet an der Hülle, die es trifft |
| `v2/shots4.py`, `v2/siege.py`, `v2/inside.py` | Drehung und Flotten, großes Schiff unter Beschuss außen und innen |
| `v2/mars4.py` | Kanonenboot: Eintritt, Sinkflug, Rampe |
| `v2/table.py`, `v2/home.py` | Route am Hologrammtisch; Zimmer bei Nacht mit Handy und PC |
| `v2/orch.py`, `v2/music.py`, `v2/music2.py` | Orchester aus Aufnahmen echter Instrumente, Hörprobe, Musik des ganzen Films |
| `v2/cutlist3.py`, `v2/sound3.py`, `v2/cut3.py` | Reihenfolge und Texte, Geräusche und Mischung, Schnitt |
| `v2/worker.sh`, `v2/shot.sh`, `v2/sheet.py`, `v2/contact.py` | Warteschlange zum Rechnen, Testbilder, Übersichten |
| `v2/night_map.py`, `v2/opening.py` | Lichter Europas bei Nacht mit 500 m je Bildpunkt, Eröffnung: Flug nach Osten in den Sonnenaufgang |
| `v2/scenes.py`, `v2/look_ship.py`, `v2/look_gb.py` | Standbilder |

Die Melodie: drei Töne steigen auf und warten (D, E, A), die Antwort kommt später und von weit her. Sie trägt alles, vom einzelnen Cello am Anfang über Hörner im Gefecht und Klavier im Schlafzimmer bis zum vollen Orchester. Geschnitten wird meist auf einen Schlag, zwölf Bilder lang.

Wie die Schiffe gebaut sind: innen ein dunkles tragendes Gerüst, außen helle Schutzplatten mit Abstand. Technik liegt nur dort offen, wo die Platten enden. Jede Leitung führt irgendwohin, jedes Anbauteil hat eine Aufgabe. Hell ist Schild, dunkel Gerüst, blank Tank, Gelb zum Festhalten, Rot Gefahr. Weiß, weil eine weiße Schicht Wärme abstrahlt und wenig Sonne aufnimmt.

Instrumente: [VSCO 2 Community Edition](https://github.com/sgossner/VSCO-2-CE) (CC0 1.0), nicht im Repo; `VSCO` zeigt auf den Ordner.

Nachtlichter: [World Bank – Light Every Night](https://registry.opendata.aws/wb-light-every-night/) (VIIRS von NOAA und Earth Observation Group, CC BY 4.0). Bei einer Veröffentlichung des Trailers nennen.

Ablauf: Python-Umgebung mit `bpy`, `numpy`, `scipy`, `pillow`; `TRAILER` zeigt auf ein Arbeitsverzeichnis mit `assets/`. Dann je Einstellung

```bash
python shots3.py descent --w 1280 --spp 10 --step 1 --out fin --sky 8192
```

(vorhandene Bilder werden übersprungen), danach `system.py`, `sound.py` und `cut.py`. Auf vier Kernen dauert ein Bild 15 bis 65 Sekunden, der ganze Film eine Nacht.

Texturen: siehe `app/public/textures/CREDITS.md`. Bei einer Veröffentlichung des Trailers gehören die dort genannten Quellen dazu.
