# Konzept: Landen auf Planeten

**Stand:** 23.12.2026. **Status:** Vorschlag, noch nichts entschieden. Jojos Wunsch vom 22.12.2026: das Schiff auf einen Planeten lenken, durch die Atmosphäre fallen, landen und eine echte Oberfläche sehen, und das auf dem Handy.

## Kurzfassung

- **Es geht.** Ein Probebild mit echten Marsdaten und unserem Schiff steht unten. 4,5 × 4,5 km Gelände brauchen rund 4,5 MB.
- **Empfehlung:** kein ganzer Planet, sondern **ausgesuchte, echte Landeplätze**, zu denen man einen **durchgehenden Flug von Hand** macht: Glut, Sinkflug, Landung. Erster Ort: **Mars**.
- **Landen sollte ein eigenes kleines Landeschiff,** nicht der Frachter. Der Hauptantrieb wäre am Boden eine Katastrophe (siehe unten).
- **Nächster Schritt, falls du magst:** eine Landeprobe auf dem Mars als Übung neben dem Spielstand, so wie die Gefechtsprobe.

## Wie es sich anfühlen soll

So könnte eine Marslandung ablaufen. Die Dauer der einzelnen Teile ist ein Vorschlag:

1. **Ablegen** (30 s): Du löst dich vom Frachter. Unter dir der ganze Mars.
2. **Eintritt** (2 min): Die Luft beginnt zu glühen. Auf dem Hologramm liegt ein Korridor. Zu steil heißt zu viel g, zu flach heißt am Ziel vorbei. Du rollst das Schiff nach links und rechts und lenkst so den Auftrieb. Der Funk reißt ab.
3. **Sinkflug** (1–2 min): Die Glut erlischt, Klippen und Krater werden scharf. Du suchst den Landeplatz.
4. **Landung** (1–2 min): Triebwerk an, Tempo raus, Staub wirbelt auf. Aufsetzen im Zielkreis.
5. **Am Boden:** Stille. Du drehst die Kamera um dein Schiff. Später gibt es hier Fracht, Leute und Funde.

Der Bordcomputer kann immer übernehmen und sicher landen oder in die Umlaufbahn zurückkehren (Regel 5).

**Zum Vergleich:** Star Citizen begann damit ähnlich klein. In einer frühen Vorführung waren der Eintritt in die Atmosphäre und das Aufsetzen noch [kurze Zwischensequenzen](https://www.pcgamer.com/star-citizen-30s-planetary-landing-blows-no-mans-sky-away/). Gelandet wird dort bis heute an festen Orten mit [Landeerlaubnis über Funk](https://support.robertsspaceindustries.com/hc/en-us/articles/360020925254). Ein solches Gespräch passt gut zu uns.

## Was die Physik sagt

Gerechnet mit `tools/entry_study.py`: Punktmasse, runder Planet ohne Drehung, vereinfachte Luft, kein Triebwerk. Die Rechnung trifft eine bekannte Formel für den steilen Fall auf 4 %. Das reicht für ein Konzept, nicht für das Spiel.

| Ort | Start | Höchste Last | Glut | Ganzer Eintritt | Tempo am Ende ohne Triebwerk |
|---|---|---|---|---|---|
| Erde, ohne Auftrieb | 7,8 km/s | **8,4 g** | 6 min | 8 min | gebremst in 5 km Höhe |
| Erde, etwas Auftrieb | 7,8 km/s | 2,6 g | 11 min | 13 min | gebremst in 6 km Höhe |
| Erde, viel Auftrieb (Flügel) | 7,8 km/s | 1,3 g | 25 min | 29 min | gebremst in 10 km Höhe |
| Mars, schweres Schiff | 3,5 km/s | 0,8 g | 10 min | 16 min | **1,2 km/s am Boden** |
| Mars, leichtes Schiff | 3,5 km/s | 0,8 g | 5 min | 16 min | **0,5 km/s am Boden** |
| Titan | 1,6 km/s | 0,5 g | keine | 46 min bis 27 km Höhe | sinkt langsam weiter |

Was daraus folgt:

- **Auftrieb macht die Handarbeit.** Er entscheidet zwischen 8 g und 3 g. Damit gibt es etwas zu steuern, das echt ist.
- **Auf dem Mars reicht die Luft nicht.** Man muss die letzten Kilometer auf dem Triebwerk landen. NASA-Fachleute nennen das für schwere Lasten den [einzig gangbaren Weg](https://ntrs.nasa.gov/api/citations/20220008299/downloads/FAR_fullpaper_Korzun_vFINAL.pdf). Für das Spiel ist das ideal: erst Glut, dann Raketenlandung.
- **Echte Eintritte dauern lange.** 10 bis 30 Minuten sind am Handy zu lang. Eine Übung kann später im Eintritt beginnen oder schneller laufen. Im echten Spielstand gilt aber „kein Zeitraffer“, dort könnte der Bordcomputer den Anfang fliegen.
- **Der Frachter darf nicht landen.** Sein Strahl hat bei 2.000 km/s Ausströmtempo rund 10 Gigawatt je Tonne Schiff und g, etwa so viel wie zehn große Kraftwerke für jede Tonne. Er würde den Landeplatz verdampfen. Ein Landeschiff braucht einen schwachen, eigenen Antrieb.
- **Wieder hochkommen:** vom Mars mit rund 4,1 km/s. Mit einem Triebwerk, das Wasserstoff im Reaktor erhitzt, wiegt das Schiff beim Start 1,6-mal so viel wie leer. Von der Erde aus wäre es 2,8-mal so viel, mit chemischem Treibstoff 8,5-mal.

## Probebild mit echten Daten

![Unser Schiff über und auf dem Mars, gerendert aus echten Höhendaten](bilder/landestudie-mars.jpg)

*Links: 900 m über dem Boden. Mitte: gelandet, nur echte Daten. Rechts: gelandet, dazu erfundene feine Struktur.*

- **Gelände:** eine echte Stelle auf dem Mars, vermessen von der Sonde MRO (Kamera HiRISE, Modell `DTEEC_018788_1755_018287_1755_A01`). Laut den mitgelieferten Angaben ist es gemeinfrei (CC0).
- **Technik:** three.js mit WebGPU, unser vorhandenes Schiffsmodell, Himmel und Dunst einfach gehalten. Die Farbe ist eingefärbt, denn das Original ist schwarz-weiß.
- **Daten:** Höhen alle 4,4 m (1,5 MB) und Bild mit 1,1 m je Bildpunkt (3,0 MB). Das Original hat 1 m und 25 cm.
- **Was man lernt:** Aus der Luft reichen die echten Daten. Am Boden wirken sie weich. Dort braucht es erfundene Steine und Sandrippel, sonst sieht es nach Knete aus.
- **Nicht gemessen:** die Bildrate auf dem iPhone. Das wäre die erste Frage der Landeprobe.
- **Nur zur Schau:** Der Frachter auf Beinen dient dem Größenvergleich, vorgeschlagen ist ein kleineres Landeschiff.

## Wie weit gehen wir? Vier Wege

| | A: Kamerafahrt | B: Echte Landeplätze (Empfehlung) | C: Überall landen | D: Fertige 3D-Erde |
|---|---|---|---|---|
| **Idee** | Der Bordcomputer landet, du schaust zu | Du fliegst selbst, Ziel sind ausgesuchte Orte | Ganzer Planet, jeder Punkt | Googles 3D-Städte |
| **Steuern** | nein | ja, durchgehend | ja, durchgehend | ja |
| **Aussehen** | gut | sehr gut, von Hand ausgesucht | von Ort zu Ort sehr verschieden | Städte beeindruckend, nur Erde |
| **Daten je Ort** | wenige MB | grob 15–25 MB (Schätzung) | laufendes Nachladen von einem Server | laufend von Google |
| **Aufwand** | klein | mittel | sehr groß | mittel |
| **Haken** | kein Spiel | außerhalb der Orte ist es unscharf | Server, Speicher, viele Fehlerquellen | **geht nicht:** für Konten im Europäischen Wirtschaftsraum [gesperrt](https://developers.google.com/maps/comms/eea/map-tiles) |

**Warum B?** Beim Anflug merkt man den Unterschied zu C kaum: Der ganze Planet ist da, nur eben grob, und zum Ziel hin wird er immer feiner. Orte von Hand auszusuchen passt außerdem zu Aufträgen und Geschichten. C bleibt möglich, denn die Bausteine sind dieselben.

## Wie B auf dem Handy laufen kann

Drei Karten liegen ineinander, wie Lupen:

1. **Der ganze Planet:** die Kugel, die es in der App schon gibt.
2. **Die Gegend, rund 200 km:** grobe Höhen und Bilder. Für den Mars aus Aufnahmen der Kamera CTX, für den Mond aus dem Höhenmodell [SLDEM2015 mit 60 m](https://pgda.gsfc.nasa.gov/products/92) oder den [japanischen Kaguya-Daten](https://registry.opendata.aws/jaxa-usgs-nasa-kaguya-tc-dtms/).
3. **Der Landeplatz, rund 5 km:** die feinen Daten von oben. Für den Mond gibt es [Modelle mit 2 m](https://data.lroc.im-ldi.com/lroc/view_rdr_product/NAC_DTM_APOLLO17_2M), auch für die Landestelle von Apollo 17.

Dazu kommt:

- **Luft und Himmel:** Es gibt ein bewährtes Verfahren vom Boden bis ins All, das schon für ein [iPhone 6s](https://diglib.eg.org/handle/10.1111/cgf14050) gedacht war. Für three.js gibt es eine freie [Bibliothek](https://github.com/takram-design-engineering/three-geospatial) (MIT), deren Atmosphäre auch mit WebGPU läuft. Dieser Teil ist dort noch in Arbeit.
- **Wolken zum Durchfliegen sind teuer.** Dieselbe Bibliothek misst auf einem iPhone 13 nur [36–53 Bilder je Sekunde](https://github.com/takram-design-engineering/three-geospatial/tree/main/packages/clouds) auf niedrigster Stufe. Der Mars braucht kaum Wolken, die Erde schon. Auch das spricht für den Mars zuerst.
- **Glut:** eine leuchtende Hülle um das Schiff, Funken, Wackeln, Ton. Das ist günstig und macht viel her.
- **Boden:** Steine und Sandrippel nur nahe der Kamera, immer gleich verteilt.
- **Speicher:** Browser auf dem iPhone brechen bei zu viel Speicher ab. Ein Entwickler berichtet von [rund 2 GB als Grenze](https://developer.apple.com/forums/thread/822200), offiziell ist das nicht. Wir laden deshalb immer nur einen Landeplatz.
- **Rechnen:** Die Landung lebt wie alles im Sim-Kern (Luft, Hitze, Auftrieb, Boden). Neu ist, dass der Kern das Gelände kennen muss, damit er weiß, wo der Boden ist.

## Welcher Ort zuerst?

| Ort | Dafür | Dagegen |
|---|---|---|
| **Mars (Empfehlung)** | Glut und Raketenlandung, tolle Landschaft, sehr gute Daten, fast keine Wolken | liegt noch nicht im Spielgebiet, wäre zuerst nur eine Übung |
| **Mond** | liegt schon im Spielgebiet, am einfachsten, 2-m-Daten, passt sofort zu Aufträgen | keine Luft, also keine Glut |
| **Erde** | Ausgangspunkt der Geschichte, stärkster Eintritt | Wolken teuer, Städte und Bäume kaum gut darstellbar. Ausweg: Landung auf einer Plattform im Meer |
| **Titan** | dichte Luft, wenig Schwerkraft, man könnte dort richtig fliegen | wenig scharfe Daten, viel müsste erfunden werden |
| **Venus** | — | am Boden überlebt nichts lange, höchstens eine Station in den Wolken |

## Wie es in Etappen gehen könnte

1. **Landeprobe Mars.** Eine Übung neben dem Spielstand, ein Ort: späte Phase des Eintritts, Sinkflug, Landung. Danach entscheidest du, ob es Spaß macht.
2. **Mond im echten Spiel.** Aufträge zur Oberfläche. Das wäre die Landung auf einem Himmelskörper ohne Luft, die im Konzept ohnehin als erster Kandidat zum Vorziehen steht.
3. **Mehr Orte** und der Eintritt von ganz oben.
4. **Erde** mit Plattform im Meer und Wolken.
5. **Aussteigen und herumlaufen?** Das ist noch einmal ein eigenes Spiel und bleibt vorerst draußen.

## Entscheidungen für Jojo

1. **Weg:** B (echte Landeplätze) wie empfohlen, oder A oder C?
2. **Erster Ort:** Mars (mit Glut) oder Mond (sofort im Spiel nutzbar)?
3. **Was landet?** Ein eigenes Landeschiff (Empfehlung), oder nehmen wir uns die Freiheit, den Frachter zu landen?
4. **Bruchlandung:** In der Übung fängt man einfach neu an. Was passiert später im echten Spiel? Vorschlag: Der Bordcomputer greift ein, bevor es tödlich wird, und es kostet eine Reparatur.
5. **Konzept ändern?** Bisher sind Planeten mit Luft dort ausgeklammert. Bei einem Ja ändere ich das.

## Was noch unsicher ist

- Die Bildrate auf echten Handys ist nicht gemessen.
- Die 15–25 MB je Ort sind hochgerechnet, nicht gebaut.
- Die Lizenz der CTX-Karte des ganzen Mars habe ich nicht prüfen können. Die Seite war von hier aus gesperrt.
- Die Werte für Luft und Schwerkraft sind gerundete Lehrbuchwerte. Im Spiel brauchen sie Quellen und Tests.
