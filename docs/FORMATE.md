# Datenformate

## SGEPH – Tschebyschow-Ephemeriden (Version 1)

Binärformat, **Little Endian**, alle Gleitkommazahlen IEEE-754 `float64`, alle Ganzzahlen `uint32`.

```
Header
  char[8]   magic       = "SGEPH\0\0\0"
  uint32    version     = 1
  uint32    body_count

Pro Körper (body_count Mal)
  uint32    body_id       (NAIF-ID, z. B. 4 = Mars-Baryzentrum, 399 = Erde)
  uint32    center_id     (NAIF-ID des Bezugszentrums, z. B. 10 = Sonne)
  uint32    degree        (Polynomgrad n, n+1 Koeffizienten je Achse)
  uint32    segment_count
  Pro Segment (segment_count Mal)
    float64 t0, t1        (TDB-Sekunden seit J2000, t0 < t1)
    float64 cx[n+1], cy[n+1], cz[n+1]   (Position in Metern)
```

- Segmente eines Körpers sind lückenlos und aufsteigend sortiert (`t1` eines Segments = `t0` des nächsten).
- Normierte Zeit im Segment: `τ = 2·(t − t0)/(t1 − t0) − 1`, Position `x(t) = Σ cx[k]·T_k(τ)`.
- Geschwindigkeit wird analytisch aus der Ableitung der Reihe berechnet.
- Bezugsrahmen: ICRF/J2000 äquatorial. Das Zentrum steht pro Körper im Header, damit Monde relativ zu ihrem Planeten gespeichert werden können.

Leser und Schreiber: `core/src/chebyshev.rs` (`sim::chebyshev::ChebyshevFile`). Erzeugung aus SPICE: `tools/build_ephemeris.py`.

## Golden-CSV (Horizons)

`tests/golden/horizons_planets.csv`, erzeugt mit `tools/fetch_horizons.py`:

```
naif_id,jd_tdb,x_km,y_km,z_km,vx_kms,vy_kms,vz_kms
```

Heliozentrisch (Sonnenmittelpunkt, `500@10`), ICRF-äquatorial, Einheiten km und km/s.

`tests/golden/horizons_moon.csv` (AP-12a), erzeugt mit `tools/fetch_horizons.py --moon`: gleiches Format, Zeile mit `naif_id` 301, aber **geozentrisch** (Erdmittelpunkt, `500@399`), ICRF-äquatorial, 2000–2050 im Abstand von 6 Tagen (3044 Zeilen).

`tests/golden/horizons_moons.csv` (AP-13b), erzeugt mit `tools/fetch_horizons.py --moons`: gleiches Format, sieben große Monde (501–504, 606, 703, 801), jeweils **relativ zum Mittelpunkt ihres Planeten**, 2021–2049 im Abstand von 157 Tagen (469 Zeilen).

`app/public/stars-8m.bin` (AP-13b, seit AP-42 alle 41.411 Sterne bis Helligkeit 8), erzeugt mit `tools/make_sky_assets.py`: 8 Bytes je Stern, little endian, hellste zuerst. Drei `int16` für den Einheitsvektor × 32767 (Ekliptik J2000), ein `uint8` für (Helligkeit in mag + 2) × 25, ein `uint8` für die Temperatur / 100 K.

`app/public/textures/milky-way-4k.webp` (AP-42, schärfer seit AP-71), dasselbe Werkzeug: 4096 × 2048, Ekliptik J2000, Länge −180° am linken Rand, Norden oben. Grau ist der Logarithmus der Sterne je Quadratgrad, Schwarz 1.500, Weiß 1,5 Millionen.

`app/public/textures/earth/r<Zeile>c<Spalte>.jpg` (`tools/make_earth_region.py`) und `clouds/r<Zeile>c<Spalte>.webp` (`tools/make_earth_clouds.py`): Kacheln von 15°, Zeile 0 ab 90° Nord, Spalte 0 ab 180° West, 64 Punkte je Grad. Bei den Wolken ist Grau der Anteil des Lichts, den sie zurückwerfen.

## Menschen (AP-34)

`app/public/people/`, erzeugt mit `tools/make_people.py`, gelesen von `app/src/probe3d/people/pack.ts`. Die Namen tragen eine Prüfsumme, welche gilt, steht in `probe3d/people/files.ts` (auch erzeugt). Achsen wie three.js: y oben, Blick nach +z, Meter.

`*.bin` ist mit gzip gepackt: `uint32` Länge des Kopfes, Kopf als JSON (mit Leerzeichen auf 4 Bytes gefüllt), dann die Zahlenfelder, little endian. Im Kopf steht jedes Feld als `{ "type", "at", "n" }`: Zahlentyp, Anfang in Bytes, Anzahl.

| Datei | Kopf |
|---|---|
| `body-f`, `body-m` | Skelett in Ruhe: `names`, `parents`, `at` (m), `turn` (Quaternion x, y, z, w), je gegen den Elternknochen, Eltern zuerst. Dazu `body`, die Uniform |
| `head-<Kürzel>` | `head` und, wenn vorhanden, `hair` |
| `moves-f`, `moves-m` | `moves`: je Bewegung `poses`, `rate` (1/s), `turn`, `fixed`, `move` (Nummern der Knochen) und `turns`, `still`, `shifts` |

- **Flächen:** `place` als `uint16` zwischen `low` und `low + size`, `normal` als `int8` × 127, `uv` als `uint16` × 65535, vier Knochen je Punkt (`bones`, `weights` mit Summe 255), `ao` als `uint8` (255 = liegt offen), `index` als `uint16`
- **Bewegungen:** Drehungen als `int16` × 32767, Verschiebungen als `int16` in 0,1 mm. Jede Haltung steht als Differenz zur vorigen, das packt besser

Bilder: `*-colour.webp` (Farbe), `*-relief.jpg` (Normalen in Rot und Grün, Rauheit in Blau), `*-zones.jpg` (Uniform in Rot, Streifen in Grün, Haut in Blau), `*-hair.webp` (Strähnen mit Deckung).

## Spielstand (AP-12c)

Die App speichert nur das Protokoll, nie den Zustand (Konzept 8.7). Der Kern rechnet den Zustand bei jedem Öffnen nach (`sim::game::replay`, in der App über `GameSession`). Ablage im Browser unter dem Schlüssel `spacegame.save.v3` in `localStorage`, als JSON:

```json
{
  "version": 3,
  "rules": 3,
  "setup": { "seed": 1234567, "shipName": "Kestrel", "startEt": 851202222.2, "home": "hochwacht" },
  "entries": [
    { "atEt": 851202282.2, "command": { "type": "accept", "contract": 2 } },
    { "atEt": 851202282.2, "command": { "type": "depart", "destination": "selene", "offer": "gentle" } },
    { "atEt": 851230000.0, "command": { "type": "decide", "event": 1, "option": 0 } }
  ],
  "reportSeenEt": 851230000.0,
  "port": { "place": "selene", "credits": 9838 }
}
```

- `seed`: 32 Bit, beim neuen Spiel zufällig gewählt. Alle Zufallsströme des Spiels hängen daran (SplitMix64, `sim::rng`).
- `startEt`, `atEt`: TDB-Sekunden seit J2000. Einträge sind zeitlich geordnet.
- Orte: `hochwacht`, `ankerring`, `waage`, `selene`. Angebote: `fast`, `economical`, `gentle`.
- `rules`: Regelversion des Kerns (`sim::game::RULES_VERSION`), mit der das Protokoll entstand. Weicht sie ab, entfernt die App beim Laden die `decide`-Einträge (E-025). Die Versionen 1 und 2 liest sie als Regeln 1 und 2.
- `port`: Hafen und Guthaben nach der laufenden Reise. Von hier geht es weiter, wenn das Protokoll nach einem Update gar nicht mehr passt. Dann steht das Guthaben in `setup.credits`.
- Befehl `orders`: Dauerbefehle mit `systems`, `find`, `radio`, `people`, `contact` (Nummer aus `Reaction`), `reserveKg`, `budget`.
- Die Sicherung in den Einstellungen ist genau dieser Text.
- `reportSeenEt`: bis hier hat der Spieler das Logbuch gelesen (Morgenbericht). Reine App-Angabe, der Kern kennt sie nicht.
- Ein Eintrag, den der Kern ablehnt, macht den Spielstand ungültig. Die App zeigt das an und bietet ein neues Spiel an. Neue Befehle prüft der Kern, bevor sie gespeichert werden.

## Schiff im Universum (AP-35)

Je Spieler eines Universums ein Text aus Zeilen `Name Werte`, geschrieben und gelesen von `net::book::Member`. Er liegt im Durable Object unter `ship <id>` und als letzter bekannter Stand im Browser (`spacegame.universe.v1`).

| Zeile | Inhalt |
|---|---|
| `id` | Prüfsumme des Schlüssels: SHA-256 von `ship <Schlüssel>`, die ersten 16 Byte als Hex |
| `name` | wie ihn die anderen sehen |
| `seen` | zuletzt an Bord, TDB-Sekunden seit J2000 |
| `class` | `Kestrel`, `Heron` oder `Albatross` |
| `fuel` | Treibstoff, kg |
| `hull` | Hülle, 0 bis 1 |
| `scar` | eine Spur an der Hülle (E-078): Art (`Pock`, `Hole`, `Crater`, `Dent`, `Burn`), Ort (m) und Richtung in Schiffsachsen (Bug, oben, rechts), Radius (m). Höchstens 24 |
| `missiles`, `decoys` | Lenkwaffen und Köder an Bord |
| `lost` | wie oft der Spieler ein Schiff verloren hat |
| `at` | Zeitpunkt, für den der Ort gilt, TDB-Sekunden seit J2000 |
| `docked` | Station und Liegeplatz, wenn angedockt |
| `place`, `speed`, `attitude`, `goal` | sonst: Ort (m), Geschwindigkeit (m/s) und Lage (Quaternion) im Stationsrahmen (`sim::pilot`), dazu das Ziel |
| `passage` | auf Reise (AP-36a): Zielstation. Dazu `place` und `attitude` beim Start im Stationsrahmen, `depart`, `ignite` und `arrive` (TDB-Sekunden seit J2000), `push` (m/s²), `tank` (kg beim Start) und `from` mit Station und Liegeplatz, wenn das Schiff dort lag |
| `bank`, `balance` | Bank und Kontostand, Cr. Ab hier nur für den Besitzer (E-077) |
| `entry` | eine Buchung: Zeitpunkt, Betrag, dann `opening`, `bought` mit Ware und Station, oder `job`/`late` mit Start, Ziel und Ladung. Höchstens 40, die neueste zuerst |
| `task` | ein Auftrag: Nummer, erledigte Etappen, Frist (TDB-Sekunden seit J2000), Zeit (s), Lohn, Auftraggeber, Start, Ladung, dann die Etappen (`dock` oder `pass` mit Station) |
| `taken` | Nummern der Angebote, die schon angenommen wurden und noch am Brett hängen |

`GET /universe/<Code>` antwortet mit `{ "ships": [Text, …], "there": [id, …] }`; `there` sind die, die gerade an Bord sind. Texte, die der Kern nicht versteht, lässt er weg. Konto und Aufträge stehen nur beim eigenen Schiff, und nur mit `Authorization: Bearer <Schlüssel>`.

## Ereignisse (AP-09)

Eine Datei je Ereignis in `content/events/*.toml`. Das Schema steht in `content/events/README.md`, geprüft wird es mit `cargo run -p lab -- lint`.
