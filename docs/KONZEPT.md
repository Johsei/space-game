# Weltraumspiel – Zentrales Konzeptdokument (v2)

*Stand: 14.11.2026 · Version 2, vollständige Überarbeitung von Vision, Spieldesign, Tech-Stack, Entwicklungsweise und Roadmap · Arbeitstitel *Lichtminuten* (§13) · Zahlen in 4.3/4.4 durch Tests im Sim-Kern abgesichert, Himmelsdaten in 4.8 und 10 am 14.11.2026 nachgerechnet · Technikstand recherchiert im November 2026 · Entscheidungen 1–6 aus §13 am 27.11.2026 bestätigt, 7 am 28.11.2026, 8–11 am 22.12.2026*

Dieses Dokument ist die Single Source of Truth für Vision, Designregeln, Physik, Architektur und Roadmap. Es dient gleichzeitig als Grundlage für die `CLAUDE.md` des Repositories. Die Abschnittsnummern sind gegenüber v1 unverändert, damit Verweise aus den anderen Docs gültig bleiben.

> **Bestätigungsstatus (22.12.2026).** Jojo hat die sechs Entscheidungen aus §13 am 27.11.2026 bestätigt: Sim-Kern in Rust (E-008), Setting „Parallele Gegenwart“, Start-Revier Erde–Mond, Companion mit Expo (E-010), AP-00 und Andockprobe in Stufe 1, Regisseur mit Spielfenstern (E-014). Am 22.12.2026 folgten die Designregeln 9–12, E-009 und E-011 bis E-013. Vorschlag bleiben die Punkte unter „Vorschläge“ und „Später“ in §13 und alles, was noch mit 🧑 markiert ist. Code-Sessions arbeiten nach dem beschlossenen Stand (`CLAUDE.md`, Entscheidungslog).

---

## 1. Vision

> **Ein zweites Leben im echten Sonnensystem, in Echtzeit, heute. Du bist Kapitän eines Schiffs, das weiterfliegt, während du arbeitest und schläfst. Du fliegst es am PC von Hand, führst es unterwegs vom Handy aus und überlebst durch das knappste Gut im All: Information, die nie schneller ist als das Licht.**

**Elevator Pitch:** Hard-Sci-Fi-Raumschiffsimulation mit Fackelantrieb. Ein Flug zum Mars dauert real zwei bis vier Tage. Der Mars steht im Spiel dort, wo er heute Nacht am Himmel steht. Dein Schiff reist offline weiter, und ein Bordcomputer auf dem Handy hält dich mit ihm verbunden. Spannung entsteht nicht durch Reflexe, sondern durch Planung, Wissen und Geduld: ein U-Boot-Thriller in Zeitlupe.

### 1.1 Die Gesamtvision: ein Tag im April 2029

*Freitag, 13. April 2029.* 06:40, der Wecker. Auf dem Sperrbildschirm steht: „Wende in 2 h 10 · 0,8 g · Crew wohlauf“. Beim Kaffee läuft der Morgenbericht, 70 Sekunden, gesprochen von deiner Ersten Offizierin: In der Nacht hat ein Schiff ohne Transponder zum zweiten Mal den Kurs an deinen angepasst, Abfangzeit 14 Stunden. Du lässt eine Sonde aussetzen und fährst zur Arbeit. Mittags meldet die Sonde per Laser: Antriebssignatur eines Schleppers, kein Kriegsschiff. Du schickst der Händlerin auf dem Mars eine Sprachnachricht. Gut fünf Minuten Lichtlaufzeit pro Richtung, ihre Antwort kommt nach deinem Meeting. Auf der Heimfahrt entscheidest du: Transponder aus, im Gleitflug kalt bleiben und die Bremsphase dafür später und härter fliegen. Der Verfolger verliert die Spur, die Crew flucht über 2 g. Um 23:45 Uhr stehst du auf dem Balkon und hältst das Handy in den Himmel. Der Lichtpunkt dort ist Apophis, der in diesem Moment wirklich in 32.000 km Höhe an der Erde vorbeizieht. Daneben blendet die App dein Schiff ein, das mit Logenplatz im Warteorbit liegt. Dann setzt du dich an den PC, legst die Hände an die Steuerdüsen und dockst an.

Das ist das Ziel: ein Spiel, das in den Alltag passt, statt ihn zu verdrängen, und das den echten Himmel zur Spielwelt macht. Das fertige Bild hat fünf Schichten:

1. **Ein Ort.** Das echte Sonnensystem im Maßstab 1:1, mit echten Ephemeriden, echten Kleinkörpern, echtem Sternhimmel und echtem Weltraumwetter. Das Datum im Spiel ist das Datum auf deinem Handy.
2. **Ein Zuhause.** Ein Schiff mit Cockpit, Brücke, Crew, Geschichte und Narben. Es gehört dir, und es lebt weiter, wenn du nicht hinsiehst.
3. **Ein Handwerk.** Reisen planen, von Hand andocken, landen, Sensoren führen, still werden, gefunden werden. Meisterschaft statt Levelbalken.
4. **Ein Rhythmus.** Zehn Sekunden auf der Uhr, fünf Minuten am Handy, neunzig Minuten am PC, Bögen über Tage. Jede Ebene ist für sich lohnend.
5. **Ein geteilter Himmel.** Zuerst Freunde als Echos auf der Karte, am Ende eine gemeinsame Welt mit Konvois, Spielerstationen und Funk mit echter Lichtlaufzeit.

### 1.2 Alleinstellungsmerkmal

Hard-Sci-Fi-Sims gibt es mehrere. Neu ist die Kombination aus

1. Reisen in Echtzeit über Stunden bis Tage,
2. einem persistenten Schiff, das offline weiterfliegt,
3. einem KI-Bordcomputer auf dem Smartphone,
4. echten Ephemeriden und echten Himmelsereignissen als Spielinhalt,
5. Spannung aus Information und Lichtlaufzeit statt aus Reflexen.

### 1.3 Zentrales Erfolgskriterium (an jedem Feature messen)

1. Macht das Fliegen am PC Spaß?
2. Schauen Spieler am nächsten Tag *freiwillig* nach ihrem Schiff?
3. Verbessert eine Entscheidung am Handy die nächste PC-Sitzung?
4. **Neu:** Erzählt jemand am nächsten Tag ungefragt, was auf seiner Reise passiert ist?

### 1.4 Was die Überprüfung von v1 ergeben hat

Abgeschlossen, siehe [`archiv/KONZEPT-ENTSCHIEDEN.md`](archiv/KONZEPT-ENTSCHIEDEN.md).

---

## 2. Das Spielerlebnis

### 2.1 Drei Versprechen und sechs Säulen

Die drei Versprechen beschreiben, was der Spieler fühlt. Die sechs Säulen aus v1 bleiben als Systemsicht darunter bestehen.

| Versprechen | Bedeutung | Säulen |
|---|---|---|
| **„Ich bin wirklich dort.“** | Echtes System, echter Himmel, echtes Datum, echte Physik, ein Cockpit, in dem man sitzt | 1 Das echte Sonnensystem, jetzt · 3 Reisen ist Planung |
| **„Mein Schiff lebt, auch wenn ich nicht hinsehe.“** | Persistenz, Crew, Logbuch, Morgenbericht, Companion | 2 Dein Schiff, dein Zuhause · 5 Ein zweites Leben |
| **„Wissen ist die Waffe.“** | Lichtlaufzeit, Sensoren, Stille, Täuschung | 4 Information ist Licht · 6 Eine lebendige Welt |

| # | Säule | Kern |
|---|---|---|
| 1 | **Das echte Sonnensystem, jetzt** | 1:1-Echtzeit, JPL-Ephemeriden, echte Asteroiden, echtes Weltraumwetter, echte Himmelsereignisse |
| 2 | **Dein Schiff, dein Zuhause** | Cockpit, Brücke, Innenraum, Crew, Verschleiß, Logbuch, Geschichte |
| 3 | **Reisen ist Planung** | Ankunftszeit vs. Treibstoff vs. Crew-Gesundheit |
| 4 | **Information ist Licht** | Lichtlaufzeit, Sensoren, Transponder, Sonden, Täuschung |
| 5 | **Ein zweites Leben** | Companion-App, Standing Orders, asynchrones Spielen, Morgenbericht |
| 6 | **Eine lebendige Welt** | Wirtschaft, Fraktionen, NPC-Verkehr, Echos von Freunden, später Mitspieler |

Säule 4 verbindet die anderen: Sie macht aus Reisezeit Spannung und gibt der Companion-App Tiefe.

### 2.2 Vier Zeitskalen

Das Spiel wird für vier Arten von Aufmerksamkeit entworfen. Jedes Feature gehört zu mindestens einer.

| Skala | Dauer | Ort | Beispiele |
|---|---|---|---|
| **Blick** | 10 Sekunden | Sperrbildschirm, Widget, Uhr, Live Activity | „ETA Ceres 1 d 7 h · 0,94 g“, Countdown zur Wende, ein neuer Kontakt |
| **Moment** | 2–5 Minuten | Handy | Morgenbericht, eine Abwägung treffen, Funkspruch beantworten, Scan beauftragen, Ankunft feinjustieren |
| **Sitzung** | 45–120 Minuten | PC | Andocken, Hafen, Lokalverkehr im Revier, Brücke, Abflug |
| **Bogen** | Tage bis Wochen | alle | Eine Passage, eine Verfolgung, ein Auftrag, eine Karriere |

### 2.3 Vier Motoren (Bindung ohne Dark Patterns)

| Motor | Wie er entsteht |
|---|---|
| **Vorfreude** | Der Spieler setzt seine Termine selbst: Ankunft morgen 19:30. Das Spiel hält sie. |
| **Neugier** | Unscharfe Kontakte, alte Daten, verzögerte Antworten. Es gibt immer etwas, das man noch nicht weiß. |
| **Bindung** | Ein Schiff mit Geschichte, eine Crew mit Gedächtnis, ein Logbuch, das sich füllt. |
| **Meisterschaft** | Planen, Andocken, Sensoren führen. Der Spieler wird besser, nicht nur sein Schiff. |

Was ausdrücklich nicht eingesetzt wird: Verlustangst, tägliche Login-Belohnungen, Energie-Timer, künstliche Verknappung, Kauf von Zeit.

### 2.4 Reviere und Passagen

Handarbeit am PC zählt an den Enden einer Reise. Deshalb braucht jede Region viele nahe Enden.

- **Revier:** ein Knoten mit 8–15 Zielen im Abstand von Minuten bis wenigen Stunden: Stationen, Werften, Depots, Wracks, Oberflächenbasen, Relais. Ein Abend am PC besteht aus mehreren Flügen von Hand.
- **Passage:** die Strecke zwischen Revieren. Sie dauert Stunden bis Tage, gehört dem Handy und dem Regisseur.

Größenordnungen für Sprünge im Revier (Brachistochrone ohne Gravitation, nachgerechnet am 14.11.2026):

| Strecke | Beschleunigung | Dauer |
|---|---|---|
| 100 km | 0,05 g | 15 min |
| 1.000 km | 0,1 g | 34 min |
| 10.000 km | 0,3 g | 61 min |
| 10.000 km | 1 g | 34 min |
| 50.000 km | 0,3 g | 2,3 h |
| Erde → Mond | 1 g | 3,5 h |

In Planetennähe ist die Gravitation so groß wie der Schub. Dort rechnet der Integrator, die Tabelle zeigt nur die Größenordnung.

**Start-Revier: Erde–Mond** (beschlossen am 27.11.2026). Abgewogen wurde:

| Option | Dafür | Dagegen |
|---|---|---|
| **Erde–Mond** | Die Erde im Fenster. Sprünge von Minuten bis 6 h. Der Mond steht am echten Himmel: „Schau hoch, da ist dein Schiff.“ Mars als erste Passage. Monddaten liegen ab AP-03 vor. | Weniger exotisch |
| **Jupitersystem** | Vier große Monde als natürliches Handelsnetz, 4–13 h von Mond zu Mond, spektakuläre Kulisse | 33–53 min Lichtlaufzeit zur Erde, Einstieg schwerer zu erklären. Besser als zweites Revier. |

### 2.5 Welt und Setting

**Beschlossen am 27.11.2026: „Parallele Gegenwart“.** Der Fackelantrieb wurde in den 1970er-Jahren erfunden. Seitdem breitet sich die Menschheit im Sonnensystem aus. Das Spiel spielt heute, am echten Datum.

- Der Widerspruch zwischen Spieljahr und Astronomie verschwindet. Der 14. November 2026 im Spiel ist der 14. November 2026.
- Echte Himmelsereignisse sind Ereignisse der Spielwelt (4.8). Der AR-Himmel zeigt, wo das Schiff *jetzt* ist, ohne Fußnote.
- Fünfzig Jahre reichen für eine **Frontier**, nicht für Megastädte: einige Dutzend Stationen und Außenposten, jede von Hand gestaltet und bedeutsam. Das passt zum Umfang eines Solo-Projekts.
- Der Bordcomputer ist ein Sprachmodell mit Werkzeugen. Das ist im Jahr 2026 schlicht wahr.
- Die Erde bleibt Heimat mit acht Milliarden Menschen. Briefe von zu Hause haben Gewicht.
- Reale Politik und reale Staaten bleiben im Hintergrund. Die Akteure im All sind eigene Erfindungen.

Verworfene Alternative: ferne Zukunft mit Etikett (z. B. 2390) wie in v1. Vorteil: mehr gestalterische Freiheit, größere Welt. Nachteil: der genannte Widerspruch, und die Welt müsste viel dichter bevölkert sein.

**Akteure (Skizze, Namen vorläufig):**

| Akteur | Rolle |
|---|---|
| **Die Charta** | Gemeinsame Raumfahrtbehörde: Transponderpflicht, Patrouillen, Radarnetz, Lizenzen |
| **Hanse der Freihäfen** | Bund unabhängiger Stationen: Handel, Docks, Kredit, eigene Regeln |
| **Werften und Konsortien** | Bauen Schiffe, betreiben Minen, vergeben die großen Aufträge |
| **Freifahrer** | Unabhängige Kapitäne. Das ist der Spieler. |
| **Die Stillen** | Wer ohne Transponder fliegt: Piraten, Schmuggler, Aussteiger, Spione |

**Fackel** und **Fackelschiff** sind die Begriffe für Antrieb und Schiffe. Keine Begriffe aus *The Expanse*.

---

## 3. Unverhandelbare Designregeln

1. **Offline sein wird nie bestraft.** Der Bordcomputer handelt nach Standing Orders. Ohne Eingriff endet jede Reise sicher (Haltepunkt oder Warteorbit).
2. **Entscheidungsfenster dauern Stunden, nicht Minuten.** Echte Notfälle mit kurzer Frist sind selten und haben eine vernünftige Default-Reaktion.
3. **Ereignisse sind echte Abwägungen**, keine Klick-Pflichten („tippe jetzt, sonst verlierst du dein Schiff“ ist verboten).
4. **Keine Dark Patterns:** kein FOMO-Spam, Ruhezeiten respektieren, Benachrichtigungen fein konfigurierbar.
5. **Am PC gibt es immer etwas zu tun**, auch mitten in einer Reise.
6. **Eine einzige bewusste Magie:** der Fusionsantrieb. Alles andere folgt echter Physik.
7. **Das LLM ist nie autoritativ.** Es erklärt und bedient die Simulation über validierte Funktionen. Bahnen berechnet der Simulationskern.
8. **Jedes System entsteht zuerst im Sim-Kern** (testbare Logik ohne Grafik), danach wird es visualisiert.

Neu in v2, bestätigt am 22.12.2026:

9. **Zeit wird nie verkauft.** Kein Überspringen, kein Beschleunigen, keine Booster gegen Geld. Zeit ist der Kern des Spiels.
10. **Jede Begegnung hat zwei Auflösungen.** Von Hand am PC oder delegiert an den Bordcomputer, mit derselben Physik im Kern. Handarbeit kann ein besseres Ergebnis bringen, ist aber nie Pflicht.
11. **Der Regisseur verändert Absichten, nie Physik.** Er wählt, wann und was NPCs wollen. Was danach geschieht, rechnet der Kern.
12. **Designregeln sind Tests.** Was sich prüfen lässt (Fristen, sichere Defaults, Zahl echter Optionen, Benachrichtigungslast), wird automatisch geprüft (§9).

Neu am 31.12.2026 (E-072):

13. **Im All ist es still.** Der Spieler ist immer die Figur an Bord und hört, was sie dort hört, wo sie ist, auch in der Außenansicht. Durchs Vakuum dringt nichts (8.10).

---

## 4. Physik und Spielregeln

### 4.1 Zeitmodell

- **Spielzeit = Echtzeit (UTC), 1:1.** Planetenpositionen entsprechen dem heutigen Datum.
- Kein Zeitraffer in der persistenten Welt. Fertigkeiten übt man im **Simulator** an Bord (6.4), der zeitunabhängig ist.
- Mit dem Setting „Parallele Gegenwart“ (2.5) ist das Spieldatum das echte Datum.

### 4.2 Antrieb (die eine Magie)

- Fusionsantrieb mit sehr hoher Ausströmgeschwindigkeit *v_e*.
- Größenordnung zur Einordnung: Ein 100-t-Schiff bei 1 g mit *v_e* ≈ 2.500 km/s hätte eine Strahlleistung von rund **1,2 TW** (P = F·v_e/2). Abwärme rechnet das Spiel heute noch nicht, siehe unten.
- **Balancing-Hebel:** *v_e* ist frei wählbar. Ziel: Reaktionsmasse spielt spürbar eine Rolle, verhindert aber keine normale Reise. Startwert zum Testen: **v_e ≈ 2.000 km/s**.
- Raketengleichung gilt: Massenverhältnis = exp(Δv / v_e). Fracht ändert die Masse und damit Beschleunigung und Verbrauch.

**Antrieb und Wärme: Ausgangspunkt für AP-76 (E-073, E-074), Überschlag, noch nicht im Spiel 🧑**

Unser Schiff (720 t mit vollem Tank, v_e = 2.000 km/s) braucht für 1 g rund **7 TW** Strahlleistung, für 5,1 g rund 36 TW. Dabei verlassen 3,5 kg Masse je Sekunde das Schiff.

- **Fusion (beschlossen, E-074)** von Deuterium und Helium-3, je nach Klasse mit einer Spur Antimaterie zum Zünden. Für 1 g reichen etwa 20 g Brennstoff je Sekunde, der Rest ist erhitzte Reaktionsmasse. Reine Antimaterie bräuchte für einen vollen Tank nur 1,3 kg, die aber bei einem Treffer mit rund 57 Megatonnen TNT hochgingen. Radiatoren bräuchten wir trotzdem.
- **Die Magie bekommt eine Zahl.** Wie viel der Leistung bleibt als Wärme im Schiff? Bei bekannten Entwürfen wären es eher Prozente, das wäre nicht zu kühlen. Unsere eine Annahme: Magnetfelder halten fast alles vom Schiff fern, übrig bleibt etwa **ein Zehntausendstel**, bei 1 g also 0,7 GW. Alles danach ist echte Physik.
- **Radiatoren** strahlen mit der vierten Potenz der Temperatur. Für 0,7 GW braucht es (beide Seiten, Emissionsgrad 0,9):

| Temperatur | Fläche | Aussehen |
|---|---|---|
| 1.000 K | 6.900 m² | dunkelrot |
| 1.500 K | 1.400 m² | orange |
| 2.000 K | 430 m² | gelblich hell |
| 2.500 K | 180 m² | fast weiß |

- **Wärmespeicher:** 10 t flüssiges Lithium nehmen bei 1.000 K Erwärmung rund 42 GJ auf. Sind die Radiatoren auf 1 g ausgelegt, reicht das bei 5,1 g für etwa 15 s, ähnlich lang wie die Crew den Vollschub aushält (rund neun Sekunden). Bei 1 MW im Schleichgang reicht derselbe Speicher knapp zwölf Stunden.
- **Jede Klasse hat ihren Antrieb.** Ein Fusionsreaktor geht bei einem Treffer aus, er explodiert nicht. Antimaterie explodiert. Im All gibt es dabei keine Druckwelle, sondern einen Strahlungsblitz und Trümmer. Vorschlag 🧑:

| Klasse | Antrieb | Radiatoren und Speicher | Treffer in den Reaktor |
|---|---|---|---|
| *Kestrel* | reine Fusion | klein und heiß, großer Speicher für ihre Größe | Antrieb aus, kurzer Blitz, das Schiff treibt |
| *Heron* | Fusion, mit 0,1 g Antimaterie gezündet | mittel | 4 Kilotonnen, gefährlich bis etwa 2 km |
| *Albatross* | Fusion, mit 2 g Antimaterie gezündet | groß, mehrfach vorhanden | 86 Kilotonnen, gefährlich bis etwa 10 km |
| Frachter, Fähren | reine Fusion, schwach und sparsam | sehr groß und kühl, leicht zu sehen | Antrieb aus |
| künftige große Kriegsschiffe | mehr Antimaterie | geschützt oder einklappbar | Dutzende Kilometer in Gefahr |

  „Gefährlich“ heißt hier rund 0,3 MJ/m² aus dem Blitz. Die Antimaterie sitzt tief im Schiff und ist klein, so ein Treffer bleibt selten. Ein aufgegebenes Schiff kann sie abwerfen.
- **Was daraus im Spiel wird:** Langer Schub verlangt ausgefahrene, glühende Radiatoren. Sie sind verletzlich und weithin zu sehen. Einklappen macht dunkel, füllt aber den Speicher: Tarnung bekommt eine Uhr. Nach dem Brennen glüht das Schiff noch nach. Frachter tragen große, Kriegsschiffe kleine heiße Radiatoren und große Speicher.
- **Der Strahl als Gefahr (AP-82):** Bei 1 g und 10° halbem Öffnungswinkel trifft in 10 km Abstand noch das Fünfhundertfache des Sonnenlichts auf, erst nach rund 230 km ist es so viel wie die Sonne. In Stationsnähe wäre das Haupttriebwerk so nicht erlaubt. Mögliche Lösung: ein Hafengang mit viel mehr Masse und viel langsamerem Strahl. Bei 20 km/s braucht derselbe Schub nur ein Hundertstel der Leistung, kostet aber das Hundertfache an Masse.

### 4.3 Reisezeiten (Brachistochrone)

Formel: *t = 2·√(d/a)* (Hälfte beschleunigen, Wende, Hälfte bremsen; Gravitation vernachlässigt). Die Tabelle ist die Faustregel für Entwürfe. Das Spiel fliegt seit AP-04 unter echter Schwerkraft.

| Strecke | Distanz | 0,3 g | 1 g | 3 g |
|---|---|---|---|---|
| Erde → Mond | 384.000 km | 6,4 h | 3,5 h | 2 h |
| Io → Kallisto | ~1,5 Mio. km | ~13 h | ~7 h | ~4 h |
| Erde → Mars (nah) | ~78 Mio. km | 3,8 d | 2,1 d | 1,2 d |
| Erde → Mars (fern) | ~380 Mio. km | 8,3 d | 4,6 d | 2,6 d |
| Erde → Ceres | ~250 Mio. km | 6,7 d | 3,7 d | 2,1 d |
| Erde → Jupiter (nah) | ~630 Mio. km | – | 5,9 d | 3,4 d |
| Erde → Saturn (nah) | ~1,2 Mrd. km | – | 8,1 d | 4,7 d |

Spitzengeschwindigkeit Erde → Mars (nah) bei 1 g: ~875 km/s.

**Echte Distanzen schwanken stark:** Die Mars-Nahbegegnungen der nächsten Jahre liegen zwischen ~57 Mio. km (Sept. 2035) und ~101 Mio. km (Feb. 2027), mit dem Sim-Kern berechnet. Im Oktober 2026 war der Mars ~235 Mio. km entfernt, am 14.11.2026 sind es ~197 Mio. km. Die 78 Mio. km der Tabelle sind ein mittlerer Nahwert. Genau diese Schwankung macht die echten Ephemeriden spielerisch interessant: Dieselbe Route dauert je nach Jahreszeit doppelt so lang.

**Konsequenz:** Reisen über Nacht (~20 h) sind regional (Erde–Mond-System, Jupitermonde, Nachbarasteroiden). Mars in 20 h würde ~6 g erfordern. Interplanetar dauert es mehrere Tage, das äußere System erfordert 2–3 g.

**Unter Schwerkraft (AP-04):** Der Kern integriert jede Reise im Feld von Erde, Mond und Sonne (zwischen Planeten: Sonne und alle Planeten). Das Schiff wartet nach dem Ablegen auf das Zündfenster, steigt tangential aus der Bahn, brennt, gleitet, wendet und bremst in die Bahn des Ziels. Die Bahngeschwindigkeiten gehören zum Δv. Beispiel 19.02.2027, 19:30 UTC:

| Reise | 0,15 g | 0,6 g |
|---|---|---|
| Highwatch → Selene | 10,2 h, 41 km/s | 5,2 h, 92 km/s |
| Highwatch → Fulcrum | 8,7 h, 39 km/s | 4,8 h, 90 km/s |
| Highwatch → Moorings | 5,3 h, 17 km/s | 2,7 h, 40 km/s |
| Fulcrum → Selene | 4,3 h, 17 km/s | 2,0 h, 23 km/s |

Erde → Mars in 72 h bei 1 g kostet unter Schwerkraft 981 km/s statt 968 km/s auf gerader Strecke. Zwischen den Planeten zählt der Schub, in Erdnähe die Bahn.

### 4.4 Das Reisedreieck: Schnell – Sparsam – Schonend (wähle zwei)

Bei fester Ankunftszeit *T* sind Brennen-Gleiten-Brennen-Profile treibstoffsparender als Dauerbeschleunigung, belasten die Crew aber stärker.

Formeln: Distanz *d = a·t_b·(T − t_b)*, daraus *t_b = [T − √(T² − 4d/a)] / 2*, Δv = 2·a·t_b.

**Beispiel Erde → Mars (nah, ~78 Mio. km), Ankunft in genau 3 Tagen:**

| Profil | Max. Beschleunigung | Brenndauer je Phase | Δv | Massenverhältnis (v_e = 2.000 km/s) |
|---|---|---|---|---|
| Dauerbeschleunigung (Brachistochrone) | 0,47 g | 36 h | ~1.200 km/s | ~1,82 |
| Brennen–Gleiten–Brennen | 1 g | ~9,9 h | ~700 km/s | ~1,42 |
| Brennen–Gleiten–Brennen | 3 g | ~3 h | ~630 km/s | ~1,37 |

Beim Gleitflug ist die Crew schwerelos. Auch das ist ein Spielzustand.

**Im Spiel (AP-12b):** Der Bordcomputer bietet für jeden Auftrag drei Reisen an. *Schnell:* früheste Ankunft mit der Höchstgrenze der Crew. *Sparsam:* kurz und hart brennen, lange gleiten, mindestens eine Stunde vor der Frist da. *Schonend:* früheste Ankunft mit der niedrigsten Komfortgrenze, ohne Belastung. Startwerte (vorläufig): Schiff 600 t trocken, 120 t Tank, v_e = 2.000 km/s, Reaktionsmasse 100 Cr/t, Startguthaben 5.000 Cr. Lohn: (1.500 Cr + 12 Cr/t + 6 Cr je 1.000 km) × (0,8 + 0,9 / Fristfaktor), Passagiere × 1,3, verspätet die Hälfte. Der Fristfaktor (1,3–3) ist das Verhältnis von Frist zur schonenden Reisedauer, gerechnet ohne Schwerkraft plus 3 h für Zündfenster, Auf- und Abstieg.

### 4.5 Crew-Gesundheit unter Beschleunigung

- Belastbare reale Daten über mehrere Tage bei 2–3 g gibt es kaum (Zentrifugenstudien laufen über Minuten bis Stunden). Hier besteht **Designfreiheit**.
- Modell: kumulative Belastung, Erholung bei ≤1 g, Druckliegen, Medikamente gegen Nebenwirkungen, Krankenstation.
- Crew-Mitglieder aus Niedrigschwerkraft-Habitaten vertragen weniger.
- Visuell: Tunnelblick, Grey-out, Bewegungseinschränkung im Innenraum.
- **Stand v0 (AP-12, vorläufige Zahlen im Code als benannte Konstanten):** Jede Person hat eine Komfortgrenze und eine Höchstgrenze in g. Über der Komfortgrenze sammelt sich Belastung in g-Stunden, (a − a_Komfort)·t. Erholung 0,25 je Stunde, auch beim Schub unter der Komfortgrenze. Stufen: wohlauf (unter 0,5), angestrengt (bis 2), erschöpft. Noch ohne Verletzungen und Medikamente. Startcrew: Pilotin 0,5 g / 1,5 g, Ingenieur 0,3 g / 1,0 g, Bordärztin aus einem Mondhabitat 0,15 g / 0,6 g. Die Höchstgrenze des Schwächsten begrenzt das Schiff.

### 4.6 Schub ist Schwerkraft

- Schiffe sind als Turm gebaut, Decks stehen senkrecht zur Schubachse.
- Beschleunigung → Laufen auf dem Boden. Gleitflug → Schwerelosigkeit, Magnetstiefel.
- **Wendemanöver (Flip)** als Erlebnismoment, auf Wunsch per Benachrichtigung angekündigt. Seit AP-12 hat jede Reise mindestens 10 Minuten Gleitflug für die Wende. Die schnellste Reise dauert damit *T = √(t_W² + 4d/a)* mit t_W = 600 s, bei langen Reisen kaum mehr als 2·√(d/a).
- Rotierende Stationen mit Coriolis-Effekt beim Andocken und Laufen.
- **Stand heute (AP-59 bis AP-61, AP-67, E-066, E-069):** An jedem Ort an Bord gilt die Beschleunigung aus Schub, Drehung des Schiffs und, wo sich etwas dreht, Rotation mit Corioliskraft. Magnetschuhe halten stehend bis 0,5 g, gehend bis 0,25 g seitlich. Wer in ihnen still steht, hält sich zusätzlich mit einer Hand fest und verträgt 1 g mehr. Ohne Schuhe und ohne Schub schwebt man, zieht sich an Griffen entlang und stößt sich ab. Die Decks liegen quer zum Schub, ein Schacht mit Leiter verbindet sie bis zur Schleuse im Bug. *Heron* und *Albatross* haben daneben einen Aufzug. Geklettert wird mit 1,3 m/s bis 1 g, darüber langsamer, bei 1,6 g gar nicht mehr. *Vereinfacht:* Lose Gegenstände fliegen nicht, der Schacht ist immer dicht, die Kabine wartet auf jedem Deck, die drehenden Ringe der alten Stationen sind nicht begehbar.

### 4.7 Lichtlaufzeit

| Strecke | Einweg |
|---|---|
| Erde – Mars | 3–22 min |
| Erde – Jupiter | 33–53 min |
| Erde – Saturn | 68–84 min |

Am 14.11.2026 konkret: Mars 11 min, Jupiter 44 min, Saturn 72 min.

- **Handy = Bedienoberfläche deines Charakters an Bord.** Lokale Schiffsbefehle wirken sofort, Nachrichten von anderen Orten unterliegen der Lichtlaufzeit.
- Marktpreise, Nachrichten und Sensordaten sind immer „alt“. Zeitstempel und Vertrauen werden spielrelevant.
- Antworten von Kontakten werden mit wachsender Entfernung spürbar langsamer.

**Funk mit Lichtgeschwindigkeit, auf Server und Handy (E-073, AP-81, noch nicht umgesetzt)**

Heute rechnet der Kern Laufzeiten für fremde Schiffe der Frachtfahrt und für Ereignisse. Im geflogenen Universum kommt alles sofort an. So soll es werden:

- **Regel:** Jede Information hat Ort und Zeit ihrer Entstehung. Sie kommt an, wenn das Licht den Empfänger erreicht, und der bewegt sich inzwischen weiter. Das gilt für Funk, Sensoren, Transponder, Sonden und Preise gleichermaßen.
- **Der Kern rechnet die Ankunft** aus den Bahnen beider Seiten. Server und Handy benutzen dieselbe Funktion.
- **Der Server ist das Licht.** Er kennt die Gegenwart aller und gibt jedem Schiff nur, was dort schon angekommen ist. Was unterwegs ist, wartet bei ihm in einem Postausgang mit Fälligkeit, auch wenn der Empfänger offline ist. Ein Handy bekommt nie etwas aus der Zukunft, sonst ließe es sich dort auslesen.
- **Das Handy zeigt das Alter:** „vor 1,3 s“, „Antwort frühestens in 22 min“. Andere Schiffe stehen dort, wo man sie zuletzt gesehen hat, dazu die Schätzung, wo sie jetzt sind.
- **Abschattung:** Hinter Erde, Mond und Sonne kommt nichts an, außer über Relais (5.4).
- **Nah merkt man nichts:** 1.000 km sind 3 ms. Gemeinsam fliegen und kämpfen bleibt direkt, die Regel gilt trotzdem überall ohne Sonderfall. Zum Mond sind es 1,3 s.
- **Ausnahme:** Befehle an das eigene Schiff wirken sofort (Handy = eigene Figur an Bord). Was Freunde außerhalb des Spiels bereden, können und wollen wir nicht verhindern.
- **Offen 🧑:** Sieht man in der Freundesliste, wer gerade online ist, oder nur das letzte Lebenszeichen des Schiffs? Sprachnachrichten oder nur Text?

### 4.8 Der Himmel ist der Kalender (neu)

Weil Spielzeit und Astronomie echt sind, liefert die Natur den Veranstaltungskalender. Diese Ereignisse kosten keine Inhaltsproduktion, sie müssen nur sichtbar und spielbar gemacht werden.

| Datum | Ereignis | Im Spiel |
|---|---|---|
| 11.02.2027 | Jupiter-Opposition (~652 Mio. km) | Kürzeste Passage zum Jupiter des Jahres |
| 20.02.2027 | Mars-Opposition (~101 Mio. km) | Mars in 2,35 d bei 1 g. Startfenster für die erste Marsfahrt der Testcrew. |
| 02.08.2027 | Totale Sonnenfinsternis über Spanien und Nordafrika | Der Mondschatten wandert über die Erde, vom Cockpit aus sichtbar |
| 18.10.2027 | Saturn-Opposition | Fenster für Expeditionen ins äußere System |
| 13.03.2028 | Jupiter-Opposition | |
| 25.03.2029 | Mars-Opposition (~97 Mio. km) | |
| 12.04.2029 | Jupiter-Opposition | |
| **13.04.2029, 21:45 UTC** | **Apophis** zieht ~32.000 km über der Erdoberfläche vorbei, von Europa aus mit bloßem Auge sichtbar | Das Live-Ereignis. Zielmarke für die Roadmap (§10). |

Oppositionsdaten mit einfachen Ephemeriden nachgerechnet (±1 Tag), Distanzen gerundet.

Dazu kommen laufend:

- **Weltraumwetter aus echten Daten.** Ein Flare kommt mit Lichtgeschwindigkeit an, der Protonensturm Stunden später, der Massenauswurf nach ein bis drei Tagen. Die Physik liefert das Entscheidungsfenster in Stunden gleich mit. NASA DONKI führt Flares und Massenauswürfe mit Richtung und Geschwindigkeit, teils mit vorhergesagter Ankunft am Mars. NOAA SWPC bleibt die offizielle Quelle für die Erdumgebung.
- **Konjunktionen.** Steht ein Planet hinter der Sonne, reißt die Funkverbindung ab. Das ist echte Missionspraxis und im Spiel eine angekündigte Funkstille.
- **Echte Kleinkörper** aus der JPL Small-Body Database als Ziele. Der erste Spieler an einem Asteroiden wird im gemeinsamen Vermessungsregister eingetragen.
- **Dein Himmel.** Auf Wunsch (Standort freigegeben) meldet die App: „Jupiter steht heute Abend im Südosten. Dein Schiff ist gleich daneben.“

### 4.9 Was noch nicht echt ist (Stand 31.12.2026)

Der Maßstab ist Designregel 6: Magie ist nur der Antrieb. Hier steht, wo das Spiel davon abweicht und was damit geschieht. Beschlossen ist die Richtung (E-073), Zeilen mit 🧑 sind Vorschläge.

| Heute | In echt | Was wir tun |
|---|---|---|
| Abwärme zählt nur bei den PDCs, Radiatoren sind Zierde | Wärme ist die härteste Grenze echter Raumschiffe | Konzept AP-76, dann AP-77 |
| Anzüge im Gefecht sind ein Befehl, die Crew sitzt für Treffer in einem Raum, beim Entern im Anzug entweicht keine Luft | alle im Anzug, Räume verlieren einzeln Druck | AP-80 |
| Funk im Flug kommt sofort an | Lichtlaufzeit, zum Mond 1,3 s | AP-81, nicht jetzt |
| Unterwegs zum Mond steuert nur der Bordcomputer, ausgewichen wird nicht | man könnte eingreifen | später 🧑 (E-075). Die Schnellreise bleibt nur zum Testen |
| Trifft es den Reaktor, explodieren alle Klassen gleich, und der Knall schadet niemandem | je nach Antrieb, vom Ausgehen bis zum Blitz über Kilometer | AP-77, neue Klassen AP-83 |
| Der Strahl des Triebwerks schadet niemandem | eine Waffe, Abstand an Stationen ist Pflicht | später, AP-82 |
| Kleine Düsen drehen mit über 10 g am Bug und verbrauchen ein Zehntel | ein Zehntel davon, volle Kosten. „Realistisch“ ist einstellbar | bleibt, macht Spaß. Später überdenken |
| In der Schleichfahrt sieht man ein Schiff mit Vollschub aus 20 km | über Millionen Kilometer (5.1) | Übung im Kleinen, 🧑 mit AP-76 neu bewerten |
| Der zivile Verkehr folgt dem Fahrplan und weicht nicht aus | er weicht aus und hat Vorfahrtsregeln | später 🧑 |
| Lose Gegenstände fliegen bei Schub nicht | sie fliegen | später 🧑 |
| Sicht und Tarnung kennen Sonne, Erde und Verdeckung nicht | sie entscheiden mit | später, mit „Die Jagd“ (6.5) 🧑 |
| Drohnen und Angreifer erscheinen plötzlich in 9 km | man sieht sie Stunden vorher | nur im Simulator, dort lassen 🧑 |
| Milchstraße so hell wie auf lang belichteten Fotos | fürs Auge viel blasser, neben der Sonne unsichtbar | Bild: lassen 🧑 |

---

## 5. Information ist Licht: Sensorik, Transponder, Sonden

### 5.1 Erkennungsstufen

| Methode | Reichweite | Haken |
|---|---|---|
| **Transponder** (kooperativ) | Systemweit, lichtverzögert | Nur wenn eingeschaltet. Abschalten ist verdächtig oder illegal, Fälschen möglich. |
| **Brennender Antrieb** (passiv, optisch/IR) | Über AE-Distanzen | ~1 TW Strahlleistung ≈ Stern der Größenklasse ~10 in 1 AE Entfernung (Überschlag, isotrop). **Ein Brennmanöver lässt sich nicht verstecken.** |
| **Kalt gleitendes Schiff** (passiv, IR) | Kurz | Nur Wärmestrahlung des Rumpfs |
| **Aktives Radar** | Station: Größenordnung Mio. km, Schiff: ~10⁴–10⁵ km (zu balancieren) | Teuer und verräterisch (siehe 5.2) |

### 5.2 Radar-Modell

- **Suchradar-Gleichung (vereinfacht):** R⁴ ∝ P_avg · A_e · t_scan · σ / Ω
  - P_avg = mittlere Leistung, A_e = Antennenfläche, t_scan = Scanzeit, σ = Radarquerschnitt des Ziels, Ω = abgesuchter Raumwinkel.
  - Doppelte Reichweite kostet 16-fache Leistung. Halber Suchbereich bringt nur ~19 % mehr Reichweite.
- **Strahlbreite:** schmal = hoher Gewinn, große Reichweite, viele Strahlpositionen (langsam). Breit = schnell, kurze Reichweite.
- **Laufzeit:** Jeder Strahlschritt dauert mindestens die Echo-Laufzeit (10 Lichtsekunden Distanz → ≥20 s).
- **Radar verrät dich:** Dein Signal kommt beim Ziel mit 1/R² an, dein Echo bei dir mit 1/R⁴. Das Ziel bemerkt dich lange, bevor du es siehst.
- **Schiffsradar:** futuristisches Phased Array, Scans programmierbar (Sektor, Strahlbreite, Verweildauer, Muster, unauffällige Modi).
- **Radarstationen:** im System verteilt und gegen Bezahlung beauftragbar. Ergebnisse kommen mit Lichtlaufzeit. Beispiel: „Scanne den Sektor vor mir, bevor ich in den Gleitflug gehe.“

### 5.3 Kontakte und Tracking

- Kontakte sind **Spuren mit Unsicherheitsellipsen** (Kalman-Filter, Kovarianz wächst mit dem Alter der Spur).
- Alte Spuren werden unscharf und müssen neu erfasst werden.
- **Antriebssignaturen:** Das Spektrum der Antriebsflamme verrät Antriebstyp und Schiffsklasse. Identifikation ist auch dann möglich, wenn der Transponder lügt.

### 5.4 Emissionskontrolle (EMCON)

- Schiffsmodus mit Stufen von „alles an“ bis „vollkommen still“: Transponder, Funk, Radar, Kühlung.
- Teil der Standing Orders.
- **Laser- vs. Funkkommunikation:** Laser ist abhörsicher und unauffällig, braucht aber Sichtlinie und genaues Zielen. Funk ist einfach, aber hörbar.
- **Sichtlinie und Abschattung:** Hinter Planeten und Monden gibt es weder Sensoren noch Funk. Dort kann man sich verstecken.

### 5.5 Sonden

- Start mit Impuls, danach **kalter, unsichtbarer Gleitflug**. Ideale passive Vorposten.
- **Regelbasierte Autonomie**, erzwungen durch die Lichtlaufzeit. Dasselbe Regelsystem wie die Standing Orders.
  - Beispiel: „Wenn ein Brennen im Sektor erkannt wird → Radar-Burst → Bericht per Laser ans Schiff → abschalten.“
- **Melden kostet Tarnung:** Funk verrät die Sonde. Laser ist unauffällig, erfordert aber, dass die Sonde deine Position kennt.
- Einsätze: Vorhut und Aufklärung, Asteroiden-Prospektion an echten Objekten, Kommunikationsrelais, Täuschkörper.

### 5.6 Emergente Piratendynamik

1. Piraten lauern **kalt und ohne Transponder** an Routen.
2. Opfer brennen und sind weithin sichtbar.
3. Zum Abfangen muss der Pirat selbst brennen und wird **ab diesem Moment sichtbar**.
4. Abfangen dauert Stunden. Das ergibt eine Verfolgung mit Benachrichtigung („Kontakt hat Kurs angepasst, Abfangzeit 31 h“).
5. Gegenmittel: Radarstationen beauftragen, Sonden vorausschicken, Konvoi, Eskorte, Kurswahl.

Ausgearbeitet als Signaturerlebnis in 6.5.

### 5.7 Weitere Informationsmechaniken

- **Täuschkörper und gefälschte Transponder** (Fahndungsrisiko).
- **Daten als Handelsware:** Spuren, Scans und Sondendaten verkaufen. Kopfgelder auf Schiffe ohne Transponder.
- **Rettung mit echter Physik:** Havarierte Schiffe treiben auf berechenbaren Bahnen. Position vorhersagen, mit Radar oder Wärmesignatur finden.
- **Weltraumwetter:** Echte Sonnenstürme verrauschen Radar und Funk und zwingen die Crew in den Schutzraum (Datenquellen in 4.8).

### 5.8 Kampf ist Geometrie (neu, ab Stufe 3)

Ein Gefecht hat zwei Teile (E-031):

1. **Lagebild:** Es beginnt über tausende Kilometer. Lenkflugkörper sind Minuten bis Stunden unterwegs, wer zuerst sieht und später gesehen wird, ist im Vorteil. Kurse, Ausweichmuster und Feuerfreigabe gibt der Spieler als Plan vor, auch am Handy (Designregel 10).
2. **Die entscheidenden Minuten von Hand:** Kommen Lenkwaffen oder Drohnen nahe, kann der Spieler selbst fliegen. Das Schiff schaltet auf Gefechtsleistung: viel mehr Schub und schnelles Drehen, bezahlt mit Reaktionsmasse und der Belastung der Crew. Die Nahabwehr schießt selbst auf Raketen und Drohnen, auf Schiffe richtet sie der Spieler: Er wählt einen Feind, und die Türme zielen auf ihn, in jede Richtung und auf jede Entfernung. Wer nicht da ist oder nicht will, wird vom Bordcomputer nach Dauerbefehl vertreten.

Auf Reisen kommen nah heran nur Lenkwaffen und unbemannte Drohnen. Schiff gegen Schiff gibt es im Simulator, gegen Freunde und gegen Wellen (siehe unten). Aus Teil 1 gibt es das Sehen und Gesehenwerden als Übung „Schleichfahrt“, selbst geflogen und im Kleinen (siehe unten). Das große Lagebild mit Befehlen auf einer Karte (AP-18) ist damit abgelöst. Teil 2 gibt es im freien Flug (AP-21, E-036), vorläufige Startwerte mit dem Assistenten: 2,5 g Dauerschub, 5,1 g Vollschub für rund neun Sekunden, dann braucht die Crew eine Pause.

**Steuerung (E-035):** Geflogen wird nach Newton: Ein Schubhebel stellt das Haupttriebwerk, kleine Düsen schieben in alle Richtungen, das Tempo bleibt. „Stopp“ dreht das Schiff gegen die Fahrt und bringt es mit 3,6 g zum Stehen. Der Hebel fährt dabei mit und glüht, je stärker das Triebwerk brennt, und wer ihn anfasst, übernimmt (E-053, Aussehen: `GESTALTUNG.md`). Wie streng echt es sein soll (Drehung ohne Hilfe, schwache Düsen, echter Verbrauch), stellt der Spieler ein. Zwischen reinem Newton und einem Assistenten, bei dem das Schiff der Nase nach fliegt, gibt es zwei halbautomatische Arten (E-038): Der Kurs folgt der Nase, oder der Hebel stellt das Tempo. An Stationen gilt die Feinsteuerung (E-039): Näher als 400 Meter und langsamer als 20 m/s stellen die Sticks das Tempo, und Loslassen heißt stehen bleiben.

**Schleichfahrt (E-061):** 24 km bis in den Hafen von Carillon (2,5 km Umkreis, dort unter 100 m/s), an Jägern vorbei. Wer gesehen wird, entscheidet das eigene Licht. Vorläufige Startwerte 🧑:
- Eine Kestrel ist zu sehen aus 2,5 km, wenn sie treibt, aus 9 km, wenn die kleinen Düsen voll arbeiten, und aus 20 km bei Vollschub. Halbe Sichtweite heißt ein Viertel Schub. Von vorn verdeckt der eigene Rumpf 85 % des Lichts, größere Schiffe sieht man von weiter weg.
- Ein Jäger braucht 3 bis 10 Sekunden, um sicher zu sein. Vorher wird er neugierig und fliegt dorthin, wo das Schiff ohne Kurswechsel wäre. Verliert er es, vergisst er es nach 14 Sekunden und sucht noch 50.
- Ein Köder lenkt Jäger bis 9 km ab. Raketen hat das eigene Schiff hier nicht.
- Zwei, drei oder vier Jäger, die unterschiedlich gut schießen.

**Waffen und Treffer (E-060):** Was trifft, folgt aus Bahnen, Winkeln und Größen. Vorläufige Startwerte 🧑:

- *Raketen* kommen aus echten Rohren (Kestrel 6, Heron 8, Albatross 10), ein Lader füllt sie einzeln aus dem Vorrat nach (18, 32, 60 Raketen; alle 10, 10, 18 s; E-065). Sie fliegen (24 m/s Ausstoß, Zündung nach 0,6 s, 12 g, Treibstoff für 1.900 m/s) und verfehlen nur, wenn ihnen Treibstoff oder Sicht fehlt.
- *Köder* wirken, wenn das Schiff kalt und noch weit weg ist. Ob der Suchkopf wechselt, hängt von Hitze, Winkel und Größe ab.
- *PDCs* sind die Hauptabwehr: 4, 6 oder 8 Türme, je 25 Schuss pro Sekunde mit 1.400 m/s. Die Schüsse streuen als Glockenkurve, die Trefferchance fällt mit dem Quadrat der Entfernung. Grenze ist die Hitze.
- *Schäden* treffen, was auf dem Weg des Geschosses liegt: Düsen, Triebwerk, Türme, Rohre, Tank, Kabine, Crew, sehr selten den Reaktorkern.
- *Crew:* Anzüge (15 s, nur unter 1,6 g) und Helme (3 s) retten sie bei Druckverlust, ohne Helm bleiben im Vakuum 12 s. Ein Stim-Cocktail (zwei Dosen, 75 s) bringt 1,7 g mehr auf Dauer, 35 % mehr Schub und 25 % schnelleres Drehen, danach eine Minute Schwäche.

**Löcher, wo es trifft (E-078, umgesetzt mit AP-78, AP-79 und AP-91):** Jeder Treffer hinterlässt eine bleibende Spur, genau dort, wo er saß:
- *Eine Liste je Schiff:* Ort, Richtung, Größe, Zeit und Art (Kerbe, Durchschuss, Krater, Delle, Brandfleck). Höchstens 24 je Schiff, für alle Spieler gleich. Was sich berührt, wächst zusammen, bis höchstens 4,5 m.
- *Größe:* Sie hängt am Geschoss, von 0,12 m für ein kleines Geschoss bis 1,6 m für die Explosion einer Rakete. Wo die Hülle offen ist, hält sie nichts mehr auf.
- *Folgen:* Unter der halben Hülle trägt das Gerippe weniger Schub, am Ende noch 40 %. Kabine und Tank lecken aus dem nächsten Loch.
- *Im Bild:* ausgefranste Ränder, die glühen und abkühlen, verbogene Bleche, Ruß, blankes Metall, dahinter Spanten und Leitungen. Heile Schiffe kosten dabei nichts.
- *Reparieren* schließt die größten Spuren zuerst. Im Universum bleiben sie bis dahin.
- *Von innen:* Liegt hinter der Hülle ein Raum, klafft dort dasselbe Loch in der Wand: verbogenes Blech, abgerissene Kabel, dahinter die Sterne. Solange es frisch ist, glüht der Rand, und die Luft zieht hinaus. Ein Geschoss kommt bis zu 10 m weit durch, eine Explosion reißt nur auf, was nah an der Hülle liegt.

**Schüsse treffen alles (E-079, umgesetzt mit AP-79) 🧑:** Stationen, geparkte und zivile Schiffe und die eigene Seite sind im Weg wie jeder andere.
- *Deckung:* Hinter einer Station ist man sicher.
- *Türme* halten das Feuer, solange jemand in der Linie steht, den es nicht treffen soll. Wer von Hand zielt, muss selbst aufpassen.
- *Spuren* bekommen Stationen und zivile Schiffe wie jedes Schiff, auch auf drehenden Teilen. Ihre Besatzung flickt sie in 20 Minuten. Stationen gehen nicht kaputt.

**Waffen gehen immer (E-080, umgesetzt mit AP-93) 🧑:**
- *Raketen* starten, solange ein Rohr geladen ist, PDCs feuern, solange sie nicht überhitzt sind. Ohne Ziel geht es geradeaus. Gelenkt fliegen Raketen auf Ziele bis 12 km Abstand.
- *Schutz* gibt nur das Anlegen. Wer ablegt, behält ihn bis 2,5 km Abstand oder bis zum eigenen ersten Schuss.
- *Zivile Schiffe* lassen sich zerstören, wenn man sie antippt. Nach 20 Minuten kommt Ersatz, sobald niemand in 4 km Umkreis ist.
- *Im Universum* schaltet man den Gefechtsmodus im Menü. Nur wer ihn an hat, kann schießen und getroffen werden, und nur von anderen, die ihn auch an haben und gezielt anvisieren. Wer die Verbindung verliert, ist sofort geschützt.

**Gefechtsbereit (E-073, AP-80, noch nicht umgesetzt):** Im Gefecht tragen alle Anzug und Helm. Löcher sind dann kein Todesurteil, sondern Alltag. Vorschlag 🧑: Der Bordcomputer pumpt vor dem Kampf die Luft aus den Räumen in Tanks. Dann reißt kein Loch jemanden mit, nichts brennt, und an Bord wird es still (E-072). Beim Entern dichtet die Kapsel an der Hülle ab, bevor sie schneidet. Der einzelne Enteranzug kann das nicht, dort entweicht Luft.

**Wellen (E-063):** Im Simulator kommen Angreifer in Wellen, allein und in Räumen nach denselben Regeln. Vorläufige Startwerte 🧑:

- Welle 1 sind Drohnen und Lenkwaffen, ab Welle 2 kommen Schiffe, alle drei Wellen eines mehr, höchstens sechs. Sie starten 9 km entfernt.
- Die Schiffe arbeiten zusammen: Raketen kommen gleichzeitig an, sie nähern sich von mehreren Seiten, große bleiben zurück, angeschlagene gehen in Deckung.
- Drohnen wehren Lenkwaffen ab 450 m mit einem leichten Turm ab.
- In den 15 s Pause flickt die Crew die halbe Hülle und lädt nach.

**Um die Erde (E-036):** Der freie Flug beginnt an Carillon in 400 km Höhe auf einer echten Umlaufbahn. Bremsen senkt die andere Seite der Bahn, Schub in Flugrichtung hebt sie. Rund 90 m/s Bremsen reichen, um die Luft zu berühren, unter etwa 98 km verglüht das Schiff. Langsam an Wände treibende Schiffe fängt der Kollisionsschutz ab.

**Andocken (E-057):** Wer an eine Station will, fragt an (bis 20 km). Nach 2,5 s kommt die Freigabe mit einem Platz oder „voll“. In den letzten 60 m führt ein Leitstrahl, ab 2,5 m greifen Klammern: bis 1,2 m daneben, 15° schief und 1,2 m/s schnell. Ohne Freigabe hält der Kollisionsschutz vor dem Port. Vereinfacht: Funk braucht keine Laufzeit, Leitstrahl und Klammern wirken als sanfte Führung statt als Kräfte an der Station.

**Drei Stationen (E-048):** Carillon ist die Hauptstation: 1,3 km hoch, rund 800 m breit, bewohnte Ebenen drehen sich gegenläufig, am ruhenden Fuß liegen acht Arme zum Andocken. Highwatch liegt 5 km davor auf derselben Bahn, Longshore 8 km. Das Gefecht mit anderen beginnt 15 km entfernt, wer gerade abgelegt hat, ist bis 2,5 km Abstand geschützt (E-080).

**Drei Schiffe (E-048):** An Carillon wählt der Spieler, welches er fliegt. Vorläufige Startwerte 🧑:

| Schiff | Länge | Vollschub | Drehen | Hält aus |
|---|---|---|---|---|
| Kestrel | 66 m | 5,1 g | 63°/s | 2 Lenkwaffen |
| Heron | 140 m | 4,3 g | 47°/s | 3 Lenkwaffen |
| Albatross | 214 m | 3,3 g | 32°/s | 3 Lenkwaffen, mehr Reserve |

Köder sind bei allen gleich, PDCs haben sie vier, sechs und acht, Raketenrohre sechs, acht und zehn. Einstieg und Aufgabe des Tages fliegen alle mit der Kestrel.

**Drei Brücken (E-050):** Von außen oder von der Brücke aus fliegen, umschalten geht jederzeit. Die Kestrel hat ein enges Cockpit für einen, die Heron einen Gefechtsstand mit vier Leuten, die Albatross eine Brücke auf zwei Ebenen mit acht. Vor den Fenstern ist zu sehen, was wirklich draußen ist, und alle Anzeigen kommen aus demselben Stand wie das Bild von außen.

**Universum und Simulator (E-049, E-051):** Das eigene Schiff gibt es genau einmal, in einem Universum, das nie endet und in das man mit einem Code kommt. Klasse, Tank, Hülle, Munition und Ort bleiben, wie sie sind. Tag und Nacht, Sterne und der Boden darunter stehen dort, wie sie jetzt gerade stehen. Wer geht, dessen Schiff wartet zwei Minuten an Ort und Stelle. Danach hat der Bordcomputer es angelegt, wenn eine Station näher als 20 km ist, auf einer sicheren Bahn zieht es allein weiter, und sonst wartet es an Carillon. Mitspieler können einander nur treffen, wenn beide den Gefechtsmodus eingeschaltet haben (E-080). Gefechte gegen Wellen, Übungen und die Aufgabe des Tages finden im Simulator statt und ändern am Schiff nichts. Solange getestet wird, lassen sich Tank, Hülle und Ort zurücksetzen, und ein verlorenes Schiff kommt nach zehn Sekunden wieder.

**Ziviler Verkehr (E-048):** Zwölf Schiffe fahren nach festem Fahrplan zwischen den Stationen: Fähren, Containerfrachter, Tanker, Schlepper, ein Großfrachter von weit her, zwei Arbeitskapseln und eine Patrouille. Der Fahrplan folgt allein aus der Zeit, deshalb sehen in einem Raum alle dasselbe. Vereinfachung: Sie weichen niemandem aus, und Schüsse gehen durch sie hindurch.

---

## 6. Spielablauf

### 6.1 Kern-Loop einer Reise

1. **Abends am PC:** Auftrag wählen, Fracht laden, **Ankunftszeit festlegen** und den Preis wählen (Treibstoff vs. g-Belastung).
2. Selbst ablegen, erstes Manöver fliegen, an den Autopiloten übergeben.
3. **Standing Orders** setzen: Reserven, erlaubte Umwege, Reparaturbudget, EMCON-Stufe, Weckkriterien.
4. **Unterwegs per Handy (optional):** Morgenbericht, Ereignisse, Nachrichten, Kurskorrekturen, Sensor-Lagebild, Sonden.
5. **Kurz vor Ankunft:** Ankunft am Handy feinjustieren (Haltepunkt mit angeglichener Geschwindigkeit oder Warteorbit). Ohne Eingriff macht die KI das automatisch.
6. **Nächste PC-Sitzung:** Rendezvous und Andocken von Hand.

### 6.2 Reiseplaner

- **Ankunftszeit als primäre Eingabe** („Ankunft morgen 19:30“). Der Planer berechnet das treibstoffärmste Profil innerhalb des g-Limits.
- Schieberegler mit Live-Anzeige von Treibstoff, g-Belastung und Crew-Risiko.
- **Erreichbarkeitskarte:** „Was erreiche ich bis morgen Abend mit ≤1 g und 40 % Reaktionsmasse?“ Isochrone über dem echten, aktuellen Sonnensystem.
- **Per Sprache:** „Computer, Kurs zum Mond, Ankunft morgen halb acht“ erzeugt denselben Plan mit Vorschau (7.2).

### 6.3 Das zweite Leben

- **Standing Orders und Autonomiestufen** als Herzstück gegen Benachrichtigungsfrust.
- **Der Morgenbericht** (neu): Zur Weckzeit des Spielers fasst der Bordcomputer die Nacht in 60–90 Sekunden zusammen, als Text und auf Wunsch gesprochen: Position (mit Bezug zum echten Himmel), was geschah, was entschieden wurde, was bis wann offen ist, ein Satz zur Crew. Er entsteht aus dem Ereignisprotokoll des Kerns per Vorlage. Ein Sprachmodell formuliert ihn nur schöner. Er ist das tägliche Ritual und der wichtigste Hebel für Erfolgskriterium 2. *Stand v0 (AP-12d):* Text ohne Sprachmodell aus dem Logbuch des Kerns. Er erscheint beim Öffnen der App, sobald seit dem letzten Lesen etwas geschehen ist.
- **Ereignisse (AP-09):** zehn Stück als Dateien in `content/events/`, je angefangene 7 Stunden Reise eines, keines unter 3 Stunden, höchstens vier. Das Fenster ist Stunden lang und endet spätestens mit dem Reiseabschnitt. Ohne Antwort gilt der sichere Standard. Die App zeigt vorher, was eine Antwort kosten oder bringen kann, und ob der Ausgang offen ist. Keine Option ändert die Bahn.
- **Dauerbefehle v1 (AP-05):** je Kategorie (Schiff und Technik, Funde, Funk, Menschen, fremde Schiffe) „Fragen“, „Sicher“ oder „Zugreifen“, mit Höchstbetrag (anfangs 1.000 Cr) und Reserve an Reaktionsmasse (anfangs 20 t).
- **Crew als Mitbewohner:** Wachschichten, Launen, Beziehungen, Chat in der Mittagspause, mit Gedächtnis.
- **Wiederkehrende Kontakte:** Mechaniker, Händlerin und andere Kapitäne erinnern sich an frühere Begegnungen.
- **Briefe von zu Hause** mit wachsender Verzögerung.
- **KI-Logbuch und Reisebericht** am Ende jeder Reise (teilbar, mit Karte und Schlüsselszenen).
- **Schiff mit Geschichte:** sichtbare Reparaturen, persönliche Gegenstände, Kabine.
- **Bordtag** optional synchron zur Zeitzone des Spielers.
- **Fracht mit Konsequenzen:** Masse verändert Verbrauch und Beschleunigung. Dringende Ersatzteile rechtfertigen andere Reisen als Massengut.
- **Reaktionsmasse-Ökonomie:** Wasser ist Treibstoff, Eismonde und Eisasteroiden sind strategisch wertvoll.

### 6.4 Am PC: Aufbau einer Sitzung

Eine typische Sitzung von 90 Minuten im Revier:

| Phase | Dauer | Inhalt |
|---|---|---|
| **Ankunft** | 10–20 min | Rendezvous, Annäherung, Andocken von Hand: Steuerdüsen, Relativbewegung, Rotation angleichen, Anflugkorridor |
| **Hafen** | 15–30 min | Aufträge, Handel, Umbau, Reparatur, Kontakte, Crew |
| **Lokalverkehr** | 20–40 min | Ein bis zwei kurze Flüge von Hand: Schleppen, Liefern, Bergen, Inspizieren, später Landen |
| **Brücke** | 10–15 min | Lagebild lesen, Scans programmieren, Sonden aussetzen, EMCON festlegen |
| **Abflug** | 10 min | Planen, Ablegen, Brennstart, Übergabe an den Autopiloten |

Während einer Passage am PC:

- **Brücke:** Sensorarbeit, Sondenplanung, Funk, Crew-Gespräche. Die Brücke ist die Leitstelle eines U-Boots, nicht nur ein Pilotensitz.
- **Simulator an Bord:** zeitunabhängige Flugaufgaben. Er ist Tutorial, Übungsplatz und Wettbewerb zugleich: tägliche Andock-Aufgabe mit Bestenliste unter Freunden, nachgestellte Zwischenfälle, Training für Manöver, die auf der echten Reise selten sind. Er hält Designregel 5 ein, ohne die 1:1-Zeit zu brechen.
- **Wartung und EVA** nur als Ereignis mit Bedeutung, nie als tägliche Pflicht.

**Darstellung:** Die Schönheit kommt aus echten Daten und echtem Licht (8.10). Jedes Schiff mit eigener Brücke, wenige handgestaltete Stationen.

**Zu Fuß (E-055):** Körper bewegen sich nach berechneter Physik, nicht nach Aufnahmen (E-076). Man kann aufstehen, durch das Schiff und die Schleuse in die Station gehen, dort anderen Spielern begegnen und sie auf ihrem Schiff besuchen. Besatzungen und Stationsleute gehen dort ihrem Tag nach. Perspektive: Räume mit Gewicht in den drehenden Ringen, eine Crew, die sich im Schiff bewegt. **Tidewater (AP-64):** Kapseln fahren in einem Tunnel unter dem Boden von den Docks in den Wohnzylinder, höchstens 78 s (E-070). Dort liegt auf der ganzen Innenwand ein Land mit Dörfern, Wäldern und Seen, das man auch einmal rundherum ablaufen kann, mit Tag und Nacht (E-068). Unter dem Park an der mittleren Speiche sind drei Wohnebenen. Kapseln gibt es auch in den Armen von Carillon.

**Entern (E-064):** Mit Enterkapsel oder Enteranzug zu einem feindlichen Schiff, durch die Hülle brennen, die Brücke nehmen und das Schiff behalten. Drinnen kämpft man zu Fuß mit einer Handfeuerwaffe gegen die Besatzung oder andere Spieler. Wer fällt, ist gleich wieder am eigenen Steuer. Computergegner entern hin und wieder auch den Spieler, ihre Kapseln sind Ziele für die PDCs (E-065). Nicht im Universum, dort tun Spieler einander nichts.

### 6.5 Das Signaturerlebnis: Die Jagd

Ein Bogen über 20–40 Stunden, der zeigt, was nur dieses Spiel kann.

1. **Verdacht.** Ein Kontakt ohne Transponder, alt und unscharf. Vielleicht ein Sensorfehler.
2. **Gewissheit.** Er brennt. Seine Flamme ist nicht zu verstecken, und die Geometrie ist eindeutig: Abfangkurs, noch 31 Stunden.
3. **Optionen**, jede mit Preis:
   - *Schneller werden:* mehr g, mehr Reaktionsmasse, die Crew leidet.
   - *Still werden:* Antrieb und Transponder aus, kalt gleiten. Er verliert die Spur, du verlierst Zeit.
   - *Wissen kaufen:* eine Radarstation beauftragen, eine Sonde aussetzen. Antwort mit Lichtlaufzeit.
   - *Täuschen:* Täuschkörper, falscher Transponder.
   - *Reden:* Funk mit Verzögerung. Zoll zahlen, verhandeln, drohen.
   - *Hilfe rufen:* Patrouille der Charta, ein Freund in der Nähe, ein Konvoi.
4. **Zuspitzung.** Die Abfangzeit schrumpft oder wächst mit jeder Entscheidung. Der Spieler sieht sie bei jedem Blick aufs Handy.
5. **Auflösung.** Entkommen, entdeckt werden, zahlen, kämpfen (ab Stufe 3) oder gerettet werden. Am PC als Höhepunkt, wenn der Spieler es will (6.6), sonst nach Standing Orders mit sicherem Ausgang.

„Die Jagd“ ist das erste vollständige Szenario nach dem Spaß-Test und das Material für den ersten Trailer.

### 6.6 Regisseur und Spielfenster

*Beschlossen am 27.11.2026: abschaltbar, Umsetzung ab Stufe 2 (M2). Der Kern sieht dafür das Modul `director` vor.*

- Der Spieler trägt freiwillig ein, wann er am PC sitzt (z. B. Di und Do ab 20 Uhr) und wann Ruhe ist.
- Der **Regisseur** ist ein deterministisches, geseedetes Modul im Kern. Er entscheidet, *wann* NPCs handeln und *was* sie wollen, sodass Höhepunkte in Spielfenster fallen und Entscheidungsfenster in die Wachzeit.
- Er verändert nie die Physik (Designregel 11). Ein Verfolger, der um 20:40 abfangen soll, muss dafür rechtzeitig und sichtbar brennen.
- Jede Reise hat ein **Dramaturgie-Budget**: höchstens so viele Ereignisse, wie der Spieler eingestellt hat, mit Ruhephasen dazwischen.
- Am Handy kann der Spieler jeden Höhepunkt delegieren („Bordcomputer, regel das“) oder für sich reservieren („Ich übernehme um 20:30 am PC“).
- Ohne eingetragene Fenster verhält sich das Spiel wie in v1.

Abzuwägen: Manche Spieler empfinden einen Regisseur als Eingriff in die Simulation. Deshalb ist er abschaltbar („reine Simulation“).

### 6.7 Berufe und Fortschritt

Berufe sind keine Klassen, sondern Arten, Geld zu verdienen. Jeder betont eine andere Ecke des Reisedreiecks oder der Informationssäule.

| Beruf | Kern |
|---|---|
| **Frachter** | Masse, Sparsamkeit, Termintreue |
| **Kurier** | Hohe g, Crew-Gesundheit als Einsatz |
| **Prospektor** | Echte Kleinkörper vermessen, Erstvermessung, Wasser finden |
| **Berger und Retter** | Bahnen vorhersagen, Wracks und Havaristen finden, Präzisionsflug |
| **Aufklärer und Datenhändler** | Sonden, Scans, Spuren verkaufen |
| **Eskorte und Kopfgeldjäger** | Stille brechen, Verfolgen (ab Stufe 3) |
| **Schmuggler** | EMCON, falsche Transponder, Risiko |

Fortschritt ohne Levelbalken:

- **Schiff:** Antrieb, Tanks, Sensoren, Sonden, Druckliegen. Jedes Teil verändert echte Zahlen im Kern.
- **Wissen:** eigene Karten, Sondennetz, Kontakte, gekaufte Daten.
- **Ruf und Lizenzen:** bei Charta, Hanse und Konsortien. Lizenzen öffnen Reviere und Auftragsarten.
- **Crew:** Menschen mit Fähigkeiten und Grenzen.
- **Können:** Der Spieler dockt nach hundert Anflügen besser an. Der Simulator macht das sichtbar.

### 6.8 Scheitern: Havarie statt Game Over

- Ein havariertes Schiff treibt auf einer berechenbaren Bahn. Das ist ein Spielzustand, kein Ende.
- Rettung durch Dienste der Hanse (kostet Geld und Ruf), durch die Charta oder durch Freunde. Rettung dauert echte Stunden bis Tage und wird zur eigenen Geschichte.
- Versicherung und Schulden als Konsequenz, nie der Verlust des Spielstands.
- Optionaler Ironman-Modus für alle, die es härter wollen.

### 6.9 Die soziale Ebene: Echos

Geteilte Welt in Stufen. Das Fundament für Begegnungen in Echtzeit wurde mit einem Test bewusst vorgezogen (E-041), als Nächstes folgt ein gemeinsames Universum um die Erde, in dem jedes Schiff genau einmal existiert (E-049). Spieler können einander dort nur treffen, wenn beide das wollen (E-080), sonst gibt es Gefechtsräume im Simulator:

| Stufe | Inhalt | Wann |
|---|---|---|
| **Echos** | Schiffe von Freunden auf der Karte, Nachrichten und Postkarten mit echter Lichtlaufzeit, Bestenlisten im Simulator, geteilte Reiseberichte | Stufe 2 |
| **Gemeinsames Register** | Erstvermessungen, Markt, Datenhandel, Rettungsaufträge zwischen Spielern | Stufe 3 |
| **Geteilter Himmel** | Begegnungen in Echtzeit, Konvois, Spielerstationen, Sensornetze, Fraktionen | Stufe 4 |

Eine **Postkarte mit Lichtlaufzeit** geht auch an Nichtspieler: ein Link, der sich erst öffnet, wenn das Licht angekommen wäre.

---

## 7. Companion-App und KI-Bordcomputer

### 7.1 Funktionen

- Schiffsstatus, 2D-/3D-Karte, Reiseplaner, Kurskorrekturen, Ankunft feinjustieren
- **3D-Ansicht des Sonnensystems** (seit AP-13, Web): echte Positionen von Sonne, Planeten, Mond und sieben großen Monden der Riesenplaneten in Echtzeit, seit AP-13b mit Bildkarten echter Aufnahmen und dem echten Sternhimmel. Das eigene Schiff steht im Fokus, der Zoom reicht vom 60 m langen Rumpf bis zur Neptunbahn. Die Sonne beleuchtet alle Körper. Die Erde hat echte Kontinente und Tag und Nacht nach der echten Uhrzeit, Saturn seine Ringe in der echten Neigung. Bewusst schlicht: Die Oberflächen der übrigen Körper sind prozedural, soweit es keine frei nutzbaren Bilder gibt.
- **Karte im Flug (AP-37, E-052):** dieselbe 3D-Karte, geöffnet mit langem Druck auf das Hologramm. Sie zeigt alle gemessenen Kontakte mit Ort und Pfeil, die Stationen und die eigene Bahn über einer wählbaren Bezugsebene (Umlaufbahn, Ekliptik oder Schiff). Der Flug geht darunter weiter. Vereinfacht: Pfeile und kleinster Abstand gelten geradeaus, höchstens zehn Minuten voraus
- **Markierungen im Flug (AP-38):** Unter jeder Entfernung zeigt ein Balken, ob etwas näher kommt (blau, nach links) oder sich entfernt (grün, nach rechts). Reicht auf Kollisionskurs der Weg zum Bremsen nur noch knapp, warnt er in Orange, reicht er nicht mehr, in Rot. Eine Markierung lässt sich anpeilen, der Bordcomputer dreht den Bug dorthin (AP-43). Vereinfacht: Der Kurs gilt geradeaus, Stationen und Schiffe sind dafür Kugeln
- **Cockpit (AP-16, E-032):** dieselbe Reise in 3D aus dem Pilotensitz, mit echtem Himmel, Anzeigen, Schaltern und Hologramm
- **Startseite (AP-35, E-051):** alles auf einer Seite. Oben der Zustand des Schiffs, darunter seine Umgebung oder Umlaufbahn in 3D (Tippen öffnet die Karte), dann die Türen: Brücke oder Außenansicht. Darunter Frachtfahrt, Simulator (allein oder zusammen) und das Universum mit Einladung. Die Frachtfahrt hat eigene Seiten für Reise, Logbuch und Schiff
- Morgenbericht (Text und Sprache), Logbuch, Reisebericht
- Sensor-Lagebild, Radar-Scans beauftragen, Sondenbefehle
- Funk und Nachrichten (lichtverzögert), Crew-Chat
- Erinnerungen über den Kalender (AP-14, ohne Server), später Push-Benachrichtigungen, Homescreen-Widgets, Live Activity für die letzten Stunden vor Wende und Ankunft, Watch-Komplikation
- **Sprachassistent des Systems:** „Wie geht es meinem Schiff?“ über App Intents (in Expo SDK 58 als Alpha verfügbar)
- **Am PC als zusätzliches Cockpit-Display** (Touch-Panel für Navigation oder Funk), zuerst per Kopplung im Heimnetz
- **Himmelskompass** (vorgezogen): Handy in den Himmel halten und sehen, wo das eigene Schiff gerade ist, neben dem echten Mond oder Mars. Die einfache Fassung braucht nur Lagesensoren und Kamerabild und kommt in Stufe 2. Die volle AR-Fassung folgt später.

### 7.2 KI-Bordcomputer in vier Stufen

| Stufe | Was | Kosten | Zweck |
|---|---|---|---|
| **0 Deterministisch** | Autopilot, Standing Orders, Regel-Engine, Vorlagen für Berichte | keine | Das Spiel funktioniert vollständig ohne Sprachmodell |
| **1 Auf dem Gerät** | Eingebautes Sprachmodell des Telefons (Apple Foundation Models ab iOS 26, auf Geräten mit Apple Intelligence) mit Tool-Calling | keine, offline, privat | Befehle in natürlicher Sprache, Formulierung von Berichten und Nachrichten |
| **2 Cloud, klein** | Kleines, schnelles Modell über das Gateway | gering | Längere Gespräche, Crew-Chat, bessere Sprache auf Geräten ohne Stufe 1 |
| **3 Cloud, groß** | Großes Modell | spürbar | Story-Dialoge, Reiseberichte, besondere Momente |
| **Selbsthoster** | Eigener OpenAI-kompatibler Endpunkt (z. B. Ollama) | eigene Hardware | Für Bastler und für die Entwicklung |

- **Ein Werkzeugkatalog für alle Stufen.** Die Funktionen (`plan_course`, `get_system_status`, `set_standing_order`, `schedule_scan`, `draft_reply` …) werden einmal aus den Typen des Kerns erzeugt und von jedem Modell, vom Sprachassistenten und von der Oberfläche gleich benutzt.
- **Vorschau vor jeder Aktion:** „Damit erreichst du die Station um 18:20 Uhr. Verbrauch: 8 % mehr Reaktionsmasse. Kurs übernehmen?“
- **Gedächtnis pro Schiff:** Logbuch, Crew-Beziehungen, Vorlieben des Kapitäns.
- **Erzählung bleibt kontrolliert:** Quests folgen designter Struktur, das Modell liefert Formulierung und Persönlichkeit.
- **Stimme:** am PC Sprechtaste („Computer, …“), am Handy Sprachnachrichten und der gesprochene Morgenbericht. Spracherkennung und Sprachausgabe laufen bevorzugt auf dem Gerät.
- **Persönlichkeit:** Der Bordcomputer ist eine entworfene Figur mit festem Ton. Er weiß, dass er ein Sprachmodell mit Werkzeugen ist, und behauptet nie etwas über Bahnen, das der Kern nicht berechnet hat (Designregel 7).

### 7.3 Die Companion ist ein eigenes Spiel (neu)

- Die App ist ohne PC vollständig spielbar: als Kapitän, der delegiert (Designregel 10), oder später als Disponent mit mehreren Schiffen.
- Sie ist das erste fertige Produkt und kann vor dem PC-Client öffentlich getestet werden (§10). Das bringt früh Spieler, Rückmeldung und eine Gemeinschaft.
- Der PC-Client fügt hinzu, was das Handy nicht kann: Dasein, Handarbeit, Schönheit.
- Freunde ohne PC können Teil der Welt sein, etwa als Sensoroffizier auf dem Schiff eines anderen (später).

---

## 8. Architektur und Tech-Stack

### 8.1 Stack v2

| Baustein | v1 | v2 (Empfehlung) | Begründung |
|---|---|---|---|
| **Sim-Kern** (beschlossen) | C++20 | **Rust** (stable), eine Bibliothek ohne Laufzeit-Abhängigkeiten außer `libm` | Der Compiler ist eine zusätzliche Leitplanke für KI-Agenten: keine Speicherfehler, kein undefiniertes Verhalten, Einheiten als Typen. Ein Build-Werkzeug (Cargo) für alle Ziele. `libm` rechnet sin/cos in Software und schließt damit die bekannte Determinismus-Lücke zwischen Plattformen. Der Kern ist noch klein (AP-01/02), jetzt ist der Wechsel billig. |
| **PC-Client** | Godot 4 | **Godot 4.7.x**, Version festgeschrieben, Forward+, HDR-Ausgabe, GDScript für Szenenlogik, Kern über **godot-rust (gdext)** | 4.6 brachte Jolt als Standardphysik, 4.7 HDR-Ausgabe und `AreaLight3D` (Flächenlicht, ideal für Cockpit-Displays). Textbasierte Projektdateien, headless testbar, viele MCP-Brücken für Agenten. |
| **Companion** | PWA, dann Expo | **Expo SDK 58** (React Native 0.88, iOS 27), TypeScript, `expo-widgets`, Live Activities, lokale Benachrichtigungen, React Native Skia für Instrumente | Beschlossen am 27.11.2026 (E-010). Neu: Skia für scharfe 2D-Instrumente, 3D-Karte zunächst mit Three.js über `expo-gl`. WebGPU in React Native (`react-native-wgpu`) beobachten. |
| **Kern in der App** | WASM, Nitro-Modul | **UniFFI → Turbo-Modul** (`uniffi-bindgen-react-native`). Dieselben Annotationen erzeugen auch die WASM-Anbindung fürs Web. | Eine Schnittstellenbeschreibung für iOS, Android und Web, TypeScript-Typen werden erzeugt. Rückfallebene: Rust mit C-Schnittstelle hinter einem dünnen C++-Modul (Nitro). |
| **Backend** 🧑 | FastAPI + PostgreSQL | **Bis AP-08 keins.** Danach Cloudflare Workers + Durable Objects: ein Objekt pro Schiff mit SQLite-Protokoll und Wecker (Alarm) zum nächsten Ereignis, Kern als WASM | Das Event-Modell aus 8.6 passt eins zu eins: Der Server wacht nur auf, wenn ein Ereignis fällig ist. Kein Betrieb, skaliert auf null. Alternative B: kleiner Rust-Server (axum) mit SQLite oder Postgres in Docker auf einem VPS. Gleicher Kern, vertrautere Umgebung, aber dauernd laufend. |
| **KI im Spiel** | LLM-Gateway | **Vier Stufen** (7.2), Gateway als Worker | Kosten nur dort, wo sie Wert bringen |
| **Daten** | SPICE | SPICE, JPL Small-Body Database, NASA DONKI und NOAA SWPC, NASA-Sternkarten | Siehe 8.4 und 8.10 |
| **Werkzeuge** | Python | **Python bleibt** für `tools/` und Auswertungen | Passt zu vorhandenen Kenntnissen, gute Bibliotheken (`spiceypy`) |

**Engine-Alternativen (Stand 11/2026):**

| Engine | Einschätzung |
|---|---|
| **Unreal Engine 5.7/5.8** | Höchste Grafik-Obergrenze. Das KI-Werkzeug-Ökosystem hat stark aufgeholt (eingebauter Assistent, MCP-Plugins mit hunderten Editor-Werkzeugen, auch für Blueprints). Dagegen sprechen weiterhin binäre Assets, lange Iterationszeiten, hohe Hardware-Anforderungen und dass Cloud-Sessions die Engine nicht ausführen können. Bleibt Fallback. |
| **Bevy** (Rust) | Alles ist Code, also ideal für Agenten, und dieselbe Sprache wie der Kern. Aber kein Editor, und jede Version bricht Schnittstellen. Beobachten, nicht einsetzen. |
| **Eigene Engine** | Ausgeschlossen. |

Die Engine wird nach der **Andockprobe** (§10) endgültig bestätigt. Ein späterer Wechsel betrifft nur den Client.

**Zu prüfen bei der Umsetzung:** Reifegrad von gdext (Version 0.5, vor 1.0) und `uniffi-bindgen-react-native` (vor 1.0; *für Web und Node in AP-06a geprüft, trägt mit einer Einschränkung, siehe E-016*), Größenlimit für WASM in Workers, ob Godot in Cloud-Sessions mit Software-Rendering für Screenshots ausreicht.

### 8.2 Komponenten

```
                ┌───────────────────────────────────────────┐
                │   SIM-KERN (Rust, deterministisch)         │
                │ Ephemeriden · Integrator · Planer ·        │
                │ Schiff · Crew · Sensorik · Kommunikation · │
                │ Events · Regeln · Regisseur · Instrumente  │
                └──────┬───────────────┬──────────────┬──────┘
                 gdext │        UniFFI │         WASM │
                       ▼               ▼              ▼
   ┌───────────────────────┐ ┌──────────────────┐ ┌─────────────────────┐
   │ PC-Client (Godot 4.7) │ │ Companion (Expo) │ │ Server (ab AP-08)   │
   │ Cockpit, Brücke,      │◄┤ Karte, Planer,   ├►│ ein Akteur je Schiff│
   │ 6DOF, HOTAS, Stimme   │ │ Lagebild, Bericht│ │ Protokoll + Wecker  │
   └───────────┬───────────┘ │ Widgets, Himmel  │ │ Sync, Push, Echos   │
               │ Heimnetz    └────────┬─────────┘ └──────────┬──────────┘
               └──────────────────────┘                      │
                                                   ┌─────────▼─────────┐
          KI-Stufe 0/1 auf dem Gerät               │ KI-Gateway        │
          (Regeln, On-Device-Modell)               │ Stufe 2/3, Selbst-│
                                                   │ hoster-Endpunkt   │
                                                   └───────────────────┘
   Labor (CI): Zeitraffer-Läufe · Ereignis-Linter · Golden-Tests · Screenshots
```

### 8.3 Module des Sim-Kerns

| Modul | Inhalt |
|---|---|
| `ephemeris` | Planeten und Monde *on rails* aus vorverarbeiteten JPL-Daten |
| `integrator` | Eingeschränktes N-Körper-Problem: Gravitation aller Körper plus Schub. Dormand-Prince (RK45, adaptiv), feste Schritte während Brennphasen |
| `planner` | Brachistochrone und Brennen-Gleiten-Brennen zum *zukünftigen* Zielort, iterative Ankunftszeit, Verfeinerung per Shooting-Methode, Erreichbarkeitsberechnung |
| `ship` | Antrieb, Reaktionsmasse, Masse/Fracht, Energie, Wärme, Verschleiß |
| `crew` | g-Belastung, Gesundheit, Schichten, Bedürfnisse |
| `sensors` | Transponder, passive Ortung, Radar-Gleichung, Tracks mit Kalman-Filter, Signaturen |
| `comms` | Lichtlaufzeit, Sichtlinie, Abschattung, Laser vs. Funk |
| `events` | Geseedete Zufallsereignisse, Priority Queue |
| `rules` | Regel-Engine für Standing Orders, EMCON und Sondenautonomie |
| `director` (neu) | Regisseur: Spielfenster, Dramaturgie-Budget, Absichten der NPCs (6.6) |
| `sky` (neu) | Himmelsereignisse, Weltraumwetter aus eingespeisten Daten, Position am Beobachterhimmel |
| `instruments` (neu) | Anzeige-Modelle für Karten und Lagebilder (8.8) |
| `report` (neu) | Morgenbericht, Logbuch und Reisebericht als strukturierte Daten |

### 8.4 Ephemeriden und Datenquellen

- Quelle: **JPL-SPICE-Kernels**. Planeten: `de440s.bsp` (~32 MB, gültig ca. 1849–2150). Monde über zusätzliche, teils deutlich größere Satelliten-Kernels.
- **Vorverarbeitung** in ein eigenes kompaktes Tschebyschow-Format mit Spielgenauigkeit, das mitgeliefert wird (SGEPH, `FORMATE.md`). Das Format bleibt beim Sprachwechsel unverändert.
- Validierung gegen **JPL Horizons**.
- Echte Kleinkörper aus der **JPL Small-Body Database** als Ziele für Bergbau und Erkundung.
- **Weltraumwetter:** NASA DONKI (Flares, Massenauswürfe mit Richtung und Geschwindigkeit), NOAA SWPC. Der Server oder die App holt die Daten, der Kern bekommt sie als Eingabe und bleibt ohne Netzwerk.
- **Sternhimmel:** NASA „Deep Star Maps 2020“ (aus 1,7 Mrd. Sternen der Kataloge Hipparcos, Tycho und Gaia, bis 64k Auflösung). NASA-Material ist in der Regel gemeinfrei, Quellenangabe erwünscht. Lizenz je Asset prüfen.

### 8.5 Bezugsrahmen und Präzision

| Ebene | Rahmen | Präzision |
|---|---|---|
| Sonnensystem | Baryzentrisch/heliozentrisch (ICRF/J2000) | `f64` (~1 mm Auflösung bei 30 AE; `f32` hätte dort ~500 km) |
| Lokale Begegnung | Relativ zu Schiff oder Station | Kollisionsphysik, Andocken |
| Innenraum | Schiffsfest | Cockpit, Interaktion, Schubschwerkraft |

Rendering relativ zur Kamera (Floating Origin), Simulation immer in doppelter Genauigkeit im Kern. Der Client zieht die Kameraposition in doppelter Genauigkeit ab, bevor er Werte an die Engine gibt. Ein Godot-Sonderbuild mit doppelter Genauigkeit ist damit nicht nötig.

### 8.6 Persistenz und Offline-Simulation

- **Eventbasiert statt Tick:** Ein Schiff mit festem Burn-Plan braucht keinen Tick, seine Position ist jederzeit berechenbar.
- Pro Schiff gespeichert: Plan (Liste von Burn-Segmenten), Checkpoints, **Priority Queue fälliger Events** (Wende, Ankunft, Nachrichteneingang mit Lichtlaufzeit, geseedete Ausfälle, Begegnungen, Sensor-Detektionen).
- **Ausbau in drei Schritten:**
  1. **Nur das Handy** (Stufe 1): Weil alles deterministisch und geseedet ist, berechnet das Handy die Reise selbst und plant Benachrichtigungen lokal. Kein Server.
  2. **Handy und PC im Heimnetz** (Andockprobe, Beginn Stufe 2): Kopplung per QR-Code, direkter Abgleich. Immer noch kein Server.
  3. **Server** (ab AP-08): Abgleich von unterwegs, Push vom Server, Echos. Empfehlung: ein Akteur pro Schiff mit Protokoll und Wecker. Der Server wacht nur auf, wenn ein Event fällig ist. Zehntausende Schiffe laufen auf kleiner Infrastruktur.
- Autoritativ ist der Server erst, wenn Mitspieler dazukommen (gemeinsames Register, geteilter Himmel).

### 8.7 Befehlssicherheit und Determinismus

- PC und Handy schicken Befehle an **dieselbe Autorität**.
- **Eindeutige Befehls-IDs** (Idempotenz) und **Zustandsversionen** verhindern doppelte Ausführung und Konflikte.
- Determinismus: feste Schrittweiten an Synchronisationspunkten, keine plattformabhängigen Mathe-Intrinsics, autoritativer State-Sync.
- Mit Rust und `libm` wird bitgleiche Rechnung auf allen Plattformen erreichbar. Sie wird durch einen Vergleichstest nativ ↔ WASM ↔ iOS abgesichert. Der State-Sync bleibt als Sicherheitsnetz. *Stand AP-06a (28.11.2026): x86_64 und wasm32 liefern bitgleiche Ergebnisse. Die CI prüft nativ Linux, macOS (aarch64) und Windows und dazu wasm32 in Node über die Bindungen. iOS folgt mit AP-06b.*
- Das Ereignisprotokoll ist die Wahrheit. Zustand entsteht durch Wiederabspielen. Das erlaubt Fehleranalyse, Zeitraffer-Läufe im Labor und Reiseberichte aus denselben Daten.

### 8.8 Instrumente sind Daten (neu)

Cockpit-Displays am PC und Ansichten am Handy zeigen dasselbe: Karte, Bahnen, Kontakte mit Unsicherheitsellipsen, Radarkegel. Der Kern liefert dafür fertige **Anzeige-Modelle** (Linienzüge, Marker, Ellipsen, Beschriftungen in Bildschirm-unabhängigen Koordinaten). Godot und die App zeichnen sie nur noch.

- Ein Instrument wird einmal im Kern entworfen und getestet.
- Das Handy als zusätzliches Cockpit-Display ergibt sich von selbst.
- Agenten können Instrumente ohne Grafik prüfen (Schnappschuss-Tests auf den Anzeige-Modellen).
- Erste Umsetzung: `sim::scene` (AP-13) liefert der 3D-Ansicht Positionen, Ausrichtungen, Radien und Bahnlinien. Die App zeichnet nur und interpoliert zwischen Abfragen im Sekundentakt.

### 8.9 KI-Schicht

- Der Werkzeugkatalog wird aus den Schnittstellentypen des Kerns erzeugt (ein Schema, 7.2).
- Stufe 0 und 1 laufen auf dem Gerät. Stufe 2 und 3 gehen über das Gateway, das Modelle auswählt, Kosten begrenzt und Selbsthoster-Endpunkte durchreicht.
- Jede Modellantwort, die etwas bewirken soll, ist ein Werkzeugaufruf mit Vorschau. Freier Text bewirkt nichts.
- Für iOS gibt es fertige Brücken zum On-Device-Modell für React Native und Expo. Auswahl bei der Umsetzung prüfen.

### 8.10 Grafik- und Asset-Strategie

Der Wunsch nach toller Grafik wird nicht über Masse erfüllt, sondern über Echtheit und Licht.

- **Dokumentarischer Look:** hartes Sonnenlicht, tiefe Schatten, physikalische Belichtung wie in echten Raumfahrtaufnahmen. Sterne sieht man erst, wenn kein helles Objekt im Bild ist und die Cockpitbeleuchtung gedimmt wird. HDR-Ausgabe nutzen.
- **Echte Daten als Kulisse:** Texturen und Höhendaten von NASA-Missionen für Erde, Mond, Mars und die großen Monde. Echter Sternhimmel (8.4).
- **Ein Hero-Cockpit** als einziges großes handgemachtes Asset (gekauftes Kit als Basis, bei Bedarf beauftragter 3D-Artist). Displays als Flächenlichter.
- **Stationen** aus wenigen modularen Bauteilen, prozedural zusammengesetzt.
- **Licht an Bord** wird vorher ausgerechnet, aus den Leuchten, die man sieht, und liegt als Datei bei (E-062).
- **Kleinteile** aus KI-3D-Generatoren (Stand 2026 brauchbar für Requisiten, mit Nacharbeit in Blender), siehe §9.
- **Antriebsflamme, Atmosphärenrand, Belichtung** als Shader, per Screenshot-Schleife entwickelt.
- **Ton (E-072, Designregel 13):** Zu hören ist nur, was die Figur an ihrem Ort hört, durch Luft oder durch die Hülle. Das Bild von außen klingt genauso wie die Brücke.

| Quelle | Klingt an Bord |
|---|---|
| eigenes Triebwerk | dumpfes Brummen, mit dem Schub lauter und höher |
| eigene kleine Düsen | kurzes Zischen und Stoßen in der Hülle |
| eigene PDCs und Raketenrohre | Rattern, Schlag und Fauchen durch die Hülle |
| Treffer, Splitter, Rammen, Klammern am Dock | Schlag, ächzendes Metall, Prasseln |
| Loch in der Hülle | Luft strömt aus, danach wird es dort still |
| fremde Schiffe, fremde Waffen, Explosionen draußen | nichts, solange nichts die Hülle trifft |
| Bordcomputer | Warnungen und Meldungen aus dem Lautsprecher |
| zu Fuß | Schritte, Schüsse, Türen, soweit Luft da ist. In der Station klingt die Station |
| im Anzug ohne Luft | Atem, Funk, was man berührt |

---

## 9. Entwicklung mit KI

**Grundsatz 1:** Die KI kann nur dort eigenständig arbeiten, wo sie ihr Ergebnis selbst prüfen kann.

**Grundsatz 2 (neu):** Was sie noch nicht prüfen kann, machen wir prüfbar. Jede neue Art von Arbeit bekommt zuerst ihre Prüfschleife.

### 9.1 Eignung

| Komponente | Eignung für KI-Entwicklung |
|---|---|
| Sim-Kern, Server, App-Logik | ★★★★★ |
| KI-Bordcomputer, Werkzeugkatalog | ★★★★ |
| Shader (Atmosphäre, Sterne, Antriebsflamme, Planeten) | ★★★★ (mit Screenshot-Schleife) |
| Engine-Integration (Godot) | ★★★★ |
| Ereignisse und Texte | ★★★★ (mit Ereignis-Linter und Lektorat) |
| 3D-Requisiten | ★★★ (Generatoren plus Nacharbeit) |
| Tempo, Last, Balancing | ★★★ (mit Zeitraffer-Labor) |
| Hero-Assets | ★★ |
| Spielgefühl | ★ (das bist du am Joystick) |

### 9.2 Vier Prüfschleifen

| Schleife | Prüft | Mittel |
|---|---|---|
| **Logik** | Rechnet es richtig? | Golden-Tests gegen JPL Horizons, Determinismus-Tests, eigenschaftsbasierte Tests (Erhaltungsgrößen, Raketengleichung, „gleicher Seed, gleiches Ergebnis“), Vergleich nativ ↔ WASM ↔ iOS |
| **Zeit** | Fühlt sich eine Reise über Tage richtig an? | **Zeitraffer-Labor:** Der Kern spielt tausende Reisen in Sekunden durch. Bots mit Spielerprofilen (schaut zweimal täglich, schaut nie, Vielspieler) treffen Entscheidungen. Ergebnis: Ereignisse pro Tag, Leerlaufstrecken, Benachrichtigungen pro Tag, Anteil sicherer Ausgänge, Verteilung von Reaktionsmasse und Crew-Gesundheit. |
| **Bild** | Sieht es richtig aus? | Szenario-Runner in Godot mit Screenshots aus festen Kamerapositionen und Vergleich mit Referenzbildern. MCP-Brücke zum laufenden Editor auf dem Heim-Runner. App: Web-Export mit Screenshots in der Cloud, iOS-Simulator auf dem Mac. |
| **Inhalt** | Hält ein Ereignis die Designregeln ein? | **Ereignis-Linter:** Jedes Ereignis ist eine Datei mit Schema. Geprüft wird automatisch: mindestens zwei echte Optionen, sicherer Default, Fenster in Stunden, kein Zwang. Dazu ein **Persona-Lektorat:** Ein Modell liest Ereignisketten aus Sicht verschiedener Spielertypen und markiert, was sich wie Pflicht anfühlt. |

Das Labor ersetzt den Spaß-Test mit Menschen nicht. Es fängt Tempo- und Lastfehler ab, bevor Tester ihre Zeit damit verbringen.

### 9.3 Arbeitsorganisation

| Ort | Rolle | Werkzeug |
|---|---|---|
| **Leitstand** | Denken, entscheiden, planen, Docs pflegen | Chats in diesem Projekt |
| **Werkbank** | Ein Arbeitspaket pro Sitzung, Ergebnis ist ein Pull Request | Claude-Code-Cloud-Sessions, bei Bedarf der Heim-Runner |
| **Labor** | Zeitraffer-Läufe, Linter, Golden-Tests, Screenshots | CI bei jedem Pull Request |
| **Nachtschicht** | Wiederkehrende Aufgaben ohne Anstoß | Geplante Cloud-Aufgaben (Routines): nächtlicher Langlauf des Labors, Abgleich Repo ↔ Projekt-Docs, Abhängigkeiten prüfen, Entwurf des wöchentlichen Devlogs |

- **Parallel arbeiten über Verträge:** Die Schnittstelle des Kerns (Typen, Werkzeugkatalog, Anzeige-Modelle) ist der Vertrag. Liegt er fest, können Sessions für Kern, App und Client gleichzeitig laufen.
- **Kleine Arbeitspakete** mit maschinell prüfbarer Abnahme. Pakete, die Jojos Urteil brauchen, sind mit 🧑 markiert und enden mit einem Build auf dem Handy oder einem Video.
- **Zweites Paar Augen:** Vor dem Merge prüft ein eigener Review-Lauf den Pull Request, der die Entstehung nicht gesehen hat.

Details zu Geräten, Cloud-Sessions, Remote Control und iOS-Tests: `archiv/EINRICHTUNG.md` (dort auch Abschnitt 13 zur KI-gestützten Entwicklung).

### 9.4 Das Repo als Arbeitsplatz für Agenten

- **`CLAUDE.md` und Architektur-Dokumente** (Schichtgrenzen, Konventionen, Bezugsrahmen, „der Kern ist autoritativ“).
- **Skills im Repo** für wiederkehrende Abläufe: „neues Ereignis anlegen“, „neues Kern-Modul anlegen“, „Ephemeriden bauen“, „Szenario fürs Labor schreiben“.
- **Hooks:** Formatierung, Tests und Linter laufen automatisch, bevor eine Session ihr Ergebnis abgibt.
- **Inhalte und Balancing sind Daten:** Ereignisse, Schiffsteile, Kurven und Preise liegen als Dateien mit Schema vor, nicht im Code. Änderungen daran sind klein, prüfbar und von der App per Over-the-Air-Update lieferbar.
- **Monorepo:** `core/`, `client/`, `server/`, `app/`, `content/`, `lab/`, `tests/`, `tools/`, `docs/`. CI auf jedem Commit.

### 9.5 Asset-Pipeline

1. Konzeptbild und Maßvorgaben (Abmessungen, Polygonbudget, Texturgröße).
2. 3D-Generator für Requisiten. Stand 2026: gehostete Dienste wie Meshy, Tripo und Rodin, dazu offene Modelle wie TRELLIS.2 (MIT-Lizenz), die auf dem Gaming-PC laufen können.
3. Nacharbeit in Blender per Skript oder MCP: Maßstab, Drehpunkt, Kollisionskörper, Detailstufen.
4. Export als glTF, Import in Godot, Prüfung per Screenshot.
5. Lizenzbedingungen je Dienst festhalten.

### 9.6 Was die KI nicht übernimmt

- **Hero-Assets:** das Cockpit.
- **Spielgefühl** und **Designentscheidungen**.
- **Die Stimme des Spiels:** Ton der Texte, Persönlichkeit des Bordcomputers, Namen. Die KI schlägt vor, Jojo wählt.

### 9.7 Öffentlich bauen

Ein wöchentlicher Devlog, von der Nachtschicht aus den gemergten Pull Requests entworfen und von Jojo freigegeben. Ziel: früh Wunschlisten-Einträge und Tester. Das Projekt hat eine eigene Geschichte, die sich gut erzählen lässt: ein Weltraumspiel, das überwiegend von einer KI gebaut wird, mit dem echten Himmel als Kalender.

---

## 10. Roadmap

*Grobe Schätzungen für ein Nebenprojekt mit KI-Entwicklung. Die Zielmarken folgen dem Himmel (4.8). Sie sind Ansporn, keine Zusagen.*

| Stufe | Meilenstein | Zeitraum | Inhalt | Frage, die er beantwortet |
|---|---|---|---|---|
| 1 | **M0 Zündung** | Nov–Dez 2026 | Entscheidungen aus §13, Infrastruktur (AP-00), Kern nach Rust (AP-00b), erste Web-Version der App (AP-06a, AP-07a), danach genaue Ephemeriden mit Monden (AP-03) | Läuft die Entwicklung vom Handy aus? |
| 1 | **M1 Erste Nacht** | Jan–Mär 2027 | Companion v0 im Start-Revier: Reiseplaner mit Ankunftszeit, Reisen über Nacht, lokale Benachrichtigungen, Widget, Morgenbericht, 5–10 Ereignisse, Zeitraffer-Labor, Ereignis-Linter. Zielmarke: **Mars-Opposition am 20.02.2027** für die erste Marsfahrt. | Schauen Spieler freiwillig nach ihrem Schiff? |
| 1 | **M1b Andockprobe** | parallel, 2–3 Wochen | Graybox in Godot: Andocken von Hand, Wende, Brennstart, Handy als zweites Display im Heimnetz | Macht das Fliegen am PC Spaß? Trägt Godot? |
| 1 | **Spaß-Test** (AP-10) | Mär–Apr 2027 | 5–10 Testspieler, je drei Reisen über mehrere Tage | Trägt der Kern-Loop? |
| 2 | **M2 Die Jagd** | Frühjahr–Sommer 2027 | Signaturszenario komplett in der Companion: Kontakte mit Unsicherheit, EMCON, eine Sonde, Radarstation, Regisseur mit Spielfenstern, Himmelskompass. Steam-Seite, Devlog, erster Trailer, im Windschatten von *The Expanse: Osiris Reborn* (Frühjahr 2027). Live-Ereignis für Tester: Sonnenfinsternis am 02.08.2027. | Funktioniert der Thriller in Zeitlupe? |
| 2 | **M3 Offene Companion-Beta** | Herbst–Winter 2027 | Server (AP-08), Echos, Berufe Frachter und Kurier, KI-Stufen 1 und 2, öffentlicher Test über TestFlight | Bleiben fremde Spieler über Wochen? |
| 2 | **M4 Cockpit-Vertikalschnitt** | 2028 | Hero-Cockpit, Start-Revier mit 8–12 Zielen, Andocken, Brücke, Sprachsteuerung, Simulator, Handy als Cockpit-Display | Ist das PC-Spiel für sich ein Kaufgrund? |
| 2 | **M5 Early Access** | Winter 2028/29 | PC und Companion zusammen, inneres System, persistente Solo-Welt mit Echos | |
| 3 | **Tiefe** | ab **13.04.2029** (Apophis, einen Tag nach der Jupiter-Opposition) | Zweites Revier Jupiter, Landungen auf luftlosen Körpern, mietbares Radarnetz, Datenmarkt, Kopfgelder, Täuschkörper, Kampf auf Distanz, Crew mit Persönlichkeiten, Innenraum, EVA, gemeinsames Register, volle AR | |
| 4 | **Geteilter Himmel** | 2030+ | Begegnungen in Echtzeit, Konvois, Spielerstationen, Fraktionen, VR-Cockpit. Ab hier Team oder Finanzierung nötig. | |

Gegenüber v1 verschoben: Cockpit-Prototyp, Himmelskompass und asynchrone Nähe nach vorn, Early Access realistischer nach hinten. Landungen auf luftlosen Körpern sind der erste Kandidat, um aus Stufe 3 vorgezogen zu werden, weil sie die beste Handarbeit am PC liefern.

**Reihenfolge innerhalb der Stufen (E-074):** erst Spaß und geschlossener Kreislauf, dann Tiefe, dann Umfang und strengerer Realismus. Die offenen Pakete in dieser Reihenfolge stehen in [`STUFE-1.md`](STUFE-1.md).

### Bewusst ausgeklammert (vorerst oder dauerhaft)

- Landungen auf Planeten mit Atmosphäre (Erde, Mars, Venus). 🧑 Jojo möchte das überdenken, Vorschlag mit Optionen in [`KONZEPT-LANDUNG.md`](KONZEPT-LANDUNG.md)
- Prozedurale Planetenoberflächen zum Herumlaufen
- Echtzeit-Multiplayer vor Stufe 4, außer dem gemeinsamen Universum um die Erde (E-041, E-049, bewusst vorgezogen)
- Zeitraffer in der persistenten Welt
- Megastädte. Begehbar sind nur Schiffe und die Räume an den Docks (6.4)

---

## 11. Markt, Abgrenzung, Recht

### Wettbewerb (Stand November 2026)

- **Realistische Space-Sims:** Final Orbit (Cockpit, Newtonsche Physik, laut Steam weiterhin für 2026 geplant), PowerCorp (Survival mit echter Orbitalmechanik, geplant 2027), Kitten Space Agency (kostenlose Pre-Alpha seit November 2025, eigene Engine, Nachfolger im Geist von KSP), Space Manager, Orbit One, Flight of Nova, Ostranauts, Children of a Dead Earth, KSP, Delta-V: Rings of Saturn.
- **The Expanse: Osiris Reborn** (Owlcat): Action-RPG, Frühjahr 2027. Keine Flugsimulation, aber Aufmerksamkeit für das Thema.
- **Vorbilder für asynchrones Spiel:** Lifeline, EVE Online, The Longing, Fallout-4-Pip-Boy-App.
- Eine Suche im November 2026 hat kein Spiel gefunden, das Echtzeit-Reisen über Tage, ein offline weiterfliegendes Schiff und eine Companion-App verbindet. Das ist kein Beweis, dass es keines gibt.

### Zielgruppe

Elite-Dangerous-, X4-, KSP- und Hard-Sci-Fi-Fans, Simulationsspieler mit Job und wenig Zeit. Neu: Menschen, die nur am Handy spielen und den echten Himmel mögen.

### Geschäftsmodell (vorläufig) 🧑

- PC-Spiel: Buy-to-Play über Steam Early Access.
- Companion: für Käufer des PC-Spiels enthalten. Eigenständiges Spielen am Handy mit kostenlosem Einstieg und einmaliger Freischaltung.
- KI: Stufe 0 und 1 kostenlos. Cloud-KI (Stufe 2 und 3) als optionales Abo, weil sie laufende Kosten hat. Selbsthoster-Modus kostenlos.
- Nie: Verkauf von Zeit, Boostern oder Vorteilen (Designregel 9).
- Einplanen: Provision der App-Stores auf Käufe in der App.

### Recht und IP

Keine Begriffe aus *The Expanse* (Namen von Antrieben, Schiffen, Orten, Kreolsprache, Protomolekül usw.). Eigene Fraktionen, Begriffe und Lore. „Inspiriert von Hard-Sci-Fi“ ist frei. Datenquellen und Assets mit Lizenz dokumentieren.

---

## 12. Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| **Downtime-Paradox:** Reisen fühlen sich wie Warten an | Designregeln, Morgenbericht, Reviere, früher Spaß-Test, Zeitraffer-Labor |
| **Scope und Ausdauer** eines Solo-Projekts | Meilensteine, die jeweils ein spielbares Ding liefern. Companion als eigenes Produkt. Öffentlicher Devlog. Bewusst Ausgeklammertes. |
| **Cockpit trägt nicht** | Andockprobe in Stufe 1 statt in Stufe 2 |
| 3D-Assets als Engpass | Echte Daten als Kulisse, ein Hero-Cockpit, modulare Stationen, Generatoren für Requisiten |
| Regisseur wirkt wie Manipulation | Verändert nur Absichten, abschaltbar, Budget sichtbar |
| LLM-Kosten und Fehlverhalten | Spiel funktioniert ohne LLM, On-Device-Stufe, Werkzeugaufrufe mit Vorschau |
| Rust-Anbindungen vor Version 1.0 | Rückfallebene C-Schnittstelle hinter dünnem C++-Modul, Versionen festschreiben, Vergleichstests |
| Determinismus über Plattformen | Ein Kern, `libm`, Golden- und Vergleichstests, State-Sync als Netz |
| Abhängigkeit von Cloud-Anbietern | Kern ist unabhängig. Server-Hülle austauschbar (Alternative B in 8.1). |
| Zugänglichkeit | Flight-Assist-Stufen, Simulator als Tutorial, Reiseplaner mit Vorschau, Sprache |
| Echte Daten fallen aus oder ändern sich | Daten werden zwischengespeichert, der Kern läuft mit dem letzten Stand weiter |

---

## 13. Offene Entscheidungen

Entschieden sind unter anderem: Rust-Kern, „Parallele Gegenwart“, Start-Revier Erde–Mond, Expo, Regisseur, Designregeln 9–12, Arbeitstitel *Lichtminuten* und die Ortsnamen Highwatch, Moorings, Fulcrum und Selene (beide vorerst, englisch seit E-048). Startwerte der Orte: Highwatch 400 km bei 51,6°, Moorings geostationär über 10° Ost, Fulcrum im Lagrange-Punkt L1, Selene 100 km über dem Mond auf polarer Bahn. Dazu kommt die große Mondstation *Tidewater* (Arbeitstitel) 3.000 km über dem Mond, 30° geneigt (E-066). Vor einer Veröffentlichung braucht der Titel eine Markenrecherche bei DPMA und EUIPO. Wortlaut und verworfene Alternativen: [`archiv/KONZEPT-ENTSCHIEDEN.md`](archiv/KONZEPT-ENTSCHIEDEN.md), technische Entscheidungen: [`ENTSCHEIDUNGEN.md`](ENTSCHEIDUNGEN.md).

**Offen:**

- [ ] **Namen der Crew und des Schiffs:** Ilka Brandt, Tomás Reyes und Yuna Sato sind vorläufig. Das Schiff benennt der Spieler beim Start.

**Später:**

- [ ] Namen der Akteure und des Bordcomputers (2.5, 7.2)
- [ ] Startwert für v_e und Massenverhältnisse von Standard-Schiffen (AP-76, je Klasse AP-83)
- [ ] g-Gesundheitsmodell (Kurven, Erholung, Medikamente)
- [ ] Geschäftsmodell im Detail (§11)
- [ ] Endgültige Engine-Entscheidung nach der Andockprobe (Godot bestätigen oder UE5)
- [ ] Heimrechner für Claude Code: In Stufe 1 nur für die Andockprobe nötig (Gaming-PC unter Linux), sonst wie in `archiv/EINRICHTUNG.md` §4.1
- [ ] Landungen auf luftlosen Körpern vorziehen: ja/nein
- [ ] Landungen auf Planeten mit Luft: Weg, erster Ort, Landeschiff ([`KONZEPT-LANDUNG.md`](KONZEPT-LANDUNG.md))

---

## Anhang: Ideen-Backlog (noch nicht eingeplant)

- Verfolgungsjagden über Tage als eigener Missionstyp (jetzt als „Die Jagd“ in 6.5 eingeplant)
- Wärme-Tarnung mit Wärmespeichern und Abschaltmanövern (jetzt AP-76 und AP-77)
- Flotte mit NPC-Kapitänen, billiger Gleitflug für Massengut als passives Einkommen (Disponent-Modus)
- Echte Raumsonden an ihren echten Positionen als geschützte Denkmäler
- Datengetriebene Schiffsdesigns als Basis für Modding
- Support für Button-Boxen, Stream Deck, Head-Tracking
- Freund als Sensoroffizier auf dem eigenen Schiff, nur mit Handy
- Tägliche Simulator-Aufgabe mit Bestenliste
- Reisebericht als kurzes Video aus Kartenfahrt und Schlüsselszenen
- Bordradio: echte Lichtlaufzeit auch für Nachrichten aus der Spielwelt
- Meteorströme als Risiko auf echten Bahnen
- CarPlay: Morgenbericht auf dem Weg zur Arbeit
