# Weltraumspiel – Zentrales Konzeptdokument

*Stand: 13.10.2026 · Arbeitstitel offen · Konsolidiert aus mehreren Konzept-Chats und dem Alternativkonzept (KONZEPT.md) · Zahlen in 4.3/4.4 durch Tests im Sim-Kern abgesichert*

Dieses Dokument ist die Single Source of Truth für Vision, Designregeln, Physik, Architektur und Roadmap. Es dient gleichzeitig als Grundlage für die `CLAUDE.md` des Repositories.

---

## 1. Vision

> **Ein persistentes Sonnensystem in Echtzeit und echtem Maßstab – mit dem echten Planetenstand von heute. Du lebst als Kapitän auf deinem Schiff: Du fliegst selbst im Cockpit, steuerst dein Schiff unterwegs per Handy und kämpfst um das knappste Gut im All – Information, die sich nur mit Lichtgeschwindigkeit bewegt.**

**Elevator Pitch:** Hard-Sci-Fi-Raumschiffsimulation im Stil von *The Expanse*. Ein Flug zum Mars dauert real zwei bis vier Tage. Das Schiff fliegt weiter, während du arbeitest oder schläfst – und über die Companion-App bleibst du per KI-Bordcomputer mit ihm verbunden.

**Alleinstellungsmerkmal:** Hard-Sci-Fi-Sims gibt es mehrere. Neu ist die Kombination aus
1. Reisen in Echtzeit über Stunden bis Tage,
2. einem persistenten Schiff, das offline weiterfliegt,
3. einem Bordcomputer auf dem Smartphone,
4. echten Ephemeriden – der Mars steht im Spiel dort, wo er heute Nacht am Himmel steht.

**Zentrales Erfolgskriterium (an jedem Feature messen):**
1. Macht das Fliegen am PC Spaß?
2. Schauen Spieler am nächsten Tag *freiwillig* nach ihrem Schiff?
3. Verbessert eine Entscheidung am Handy die nächste PC-Sitzung?

---

## 2. Die sechs Säulen

| # | Säule | Kern |
|---|---|---|
| 1 | **Das echte Sonnensystem, jetzt** | 1:1-Echtzeit, JPL-Ephemeriden, echte Asteroiden, echtes Weltraumwetter |
| 2 | **Dein Schiff, dein Zuhause** | Cockpit, Innenraum, Crew, Verschleiß, Logbuch, Geschichte |
| 3 | **Reisen ist Planung** | Ankunftszeit vs. Treibstoff vs. Crew-Gesundheit |
| 4 | **Information ist Licht** | Lichtlaufzeit, Sensoren, Transponder, Sonden, Täuschung |
| 5 | **Ein zweites Leben** | Companion-App, Standing Orders, asynchrones Spielen |
| 6 | **Eine lebendige Welt** | Wirtschaft, Fraktionen, NPC-Verkehr, später Mitspieler |

Säule 4 verbindet die anderen: Sie macht aus Reisezeit Spannung und gibt der Companion-App Tiefe.

---

## 3. Unverhandelbare Designregeln

1. **Offline sein wird nie bestraft.** Der Bordcomputer handelt nach Standing Orders. Ohne Eingriff endet jede Reise sicher (Haltepunkt oder Warteorbit).
2. **Entscheidungsfenster dauern Stunden, nicht Minuten.** Echte Notfälle mit kurzer Frist sind selten und haben eine vernünftige Default-Reaktion.
3. **Ereignisse sind echte Abwägungen**, keine Klick-Pflichten („tippe jetzt, sonst verlierst du dein Schiff“ ist verboten).
4. **Keine Dark Patterns:** kein FOMO-Spam, Ruhezeiten respektieren, Benachrichtigungen fein konfigurierbar.
5. **Am PC gibt es immer etwas zu tun** – auch mitten in einer Reise.
6. **Eine einzige bewusste Magie:** der Fusionsantrieb. Alles andere folgt echter Physik.
7. **Das LLM ist nie autoritativ.** Es erklärt und bedient die Simulation über validierte Funktionen. Bahnen berechnet der Simulationskern.
8. **Jedes System entsteht zuerst im Sim-Kern** (testbare Logik ohne Grafik), danach wird es visualisiert.

---

## 4. Physik und Spielregeln

### 4.1 Zeitmodell

- **Spielzeit = Echtzeit (UTC), 1:1.** Planetenpositionen entsprechen dem heutigen Datum.
- Optional im Solo-Modus: Zeitraffer nur am PC (Komfortoption, später entscheiden).
- **Offene Entscheidung:** Das Spieljahr (z. B. „2390“) ist nur ein erzählerisches Etikett. Die Astronomie rechnet mit dem echten heutigen Datum. Das ist Voraussetzung für den AR-Himmelsmodus.

### 4.2 Antrieb (die eine Magie)

- Fusionsantrieb mit sehr hoher Ausströmgeschwindigkeit *v_e*.
- Größenordnung zur Einordnung: Ein 100-t-Schiff bei 1 g mit *v_e* ≈ 2.500 km/s hätte eine Strahlleistung von rund **1,2 TW** (P = F·v_e/2). Abwärme wird bewusst ignoriert bzw. stark vereinfacht.
- **Balancing-Hebel:** *v_e* ist frei wählbar. Ziel: Reaktionsmasse spielt spürbar eine Rolle, verhindert aber keine normale Reise. Startwert zum Testen: **v_e ≈ 2.000 km/s**.
- Raketengleichung gilt: Massenverhältnis = exp(Δv / v_e). Fracht ändert die Masse und damit Beschleunigung und Verbrauch.

### 4.3 Reisezeiten (Brachistochrone)

Formel: *t = 2·√(d/a)* (Hälfte beschleunigen, Wende, Hälfte bremsen; Gravitation vernachlässigt).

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

**Echte Distanzen schwanken stark:** Die Mars-Nahbegegnungen der nächsten Jahre liegen zwischen ~57 Mio. km (Sept. 2035) und ~101 Mio. km (Feb. 2027), mit dem Sim-Kern berechnet. Im Oktober 2026 ist der Mars ~235 Mio. km entfernt. Die 78 Mio. km der Tabelle sind ein mittlerer Nahwert. Genau diese Schwankung macht die echten Ephemeriden spielerisch interessant: Dieselbe Route dauert je nach Jahreszeit doppelt so lang.

**Konsequenz:** Reisen über Nacht (~20 h) sind regional (Erde–Mond-System, Jupitermonde, Nachbarasteroiden). Mars in 20 h würde ~6 g erfordern. Interplanetar dauert es mehrere Tage, das äußere System erfordert 2–3 g.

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

### 4.5 Crew-Gesundheit unter Beschleunigung

- Belastbare reale Daten über mehrere Tage bei 2–3 g gibt es kaum (Zentrifugenstudien laufen über Minuten bis Stunden). Hier besteht **Designfreiheit**.
- Modell: kumulative Belastung, Erholung bei ≤1 g, Druckliegen, Medikamente gegen Nebenwirkungen, Krankenstation.
- Crew-Mitglieder aus Niedrigschwerkraft-Habitaten vertragen weniger.
- Visuell: Tunnelblick, Grey-out, Bewegungseinschränkung im Innenraum.

### 4.6 Schub ist Schwerkraft

- Schiffe sind als Turm gebaut, Decks stehen senkrecht zur Schubachse.
- Beschleunigung → Laufen auf dem Boden. Gleitflug → Schwerelosigkeit, Magnetstiefel.
- **Wendemanöver (Flip)** als Erlebnismoment, auf Wunsch per Benachrichtigung angekündigt.
- Rotierende Stationen mit Coriolis-Effekt beim Andocken und Laufen.

### 4.7 Lichtlaufzeit

| Strecke | Einweg |
|---|---|
| Erde – Mars | 3–22 min |
| Erde – Jupiter | 33–53 min |
| Erde – Saturn | 68–84 min |

- **Handy = Bedienoberfläche deines Charakters an Bord.** Lokale Schiffsbefehle wirken sofort, Nachrichten von anderen Orten unterliegen der Lichtlaufzeit.
- Marktpreise, Nachrichten und Sensordaten sind immer „alt“. Zeitstempel und Vertrauen werden spielrelevant.
- Antworten von Kontakten werden mit wachsender Entfernung spürbar langsamer.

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

### 5.7 Weitere Informationsmechaniken

- **Täuschkörper und gefälschte Transponder** (Fahndungsrisiko).
- **Daten als Handelsware:** Spuren, Scans und Sondendaten verkaufen. Kopfgelder auf Schiffe ohne Transponder.
- **Rettung mit echter Physik:** Havarierte Schiffe treiben auf berechenbaren Bahnen. Position vorhersagen, mit Radar oder Wärmesignatur finden.
- **Weltraumwetter:** Echte Sonnenstürme (NOAA SWPC) verrauschen Radar und Funk und zwingen die Crew in den Schutzraum.

---

## 6. Spielablauf

### 6.1 Kern-Loop einer Reise

1. **Abends am PC:** Auftrag wählen, Fracht laden, **Ankunftszeit festlegen** und den Preis wählen (Treibstoff vs. g-Belastung).
2. Selbst ablegen, erstes Manöver fliegen, an den Autopiloten übergeben.
3. **Standing Orders** setzen: Reserven, erlaubte Umwege, Reparaturbudget, EMCON-Stufe, Weckkriterien.
4. **Unterwegs per Handy (optional):** Ereignisse, Nachrichten, Kurskorrekturen, Sensor-Lagebild, Sonden.
5. **Kurz vor Ankunft:** Ankunft am Handy feinjustieren (Haltepunkt mit angeglichener Geschwindigkeit oder Warteorbit). Ohne Eingriff macht die KI das automatisch.
6. **Nächste PC-Sitzung:** Rendezvous und Andocken von Hand.

### 6.2 Reiseplaner

- **Ankunftszeit als primäre Eingabe** („Ankunft morgen 19:30“). Der Planer berechnet das treibstoffärmste Profil innerhalb des g-Limits.
- Schieberegler mit Live-Anzeige von Treibstoff, g-Belastung und Crew-Risiko.
- **Erreichbarkeitskarte:** „Was erreiche ich bis morgen Abend mit ≤1 g und 40 % Reaktionsmasse?“ Isochrone über dem echten, aktuellen Sonnensystem.

### 6.3 Das zweite Leben

- **Standing Orders und Autonomiestufen** als Herzstück gegen Benachrichtigungsfrust.
- **Crew als Mitbewohner:** Wachschichten, Launen, Beziehungen, Chat in der Mittagspause, mit Gedächtnis.
- **Wiederkehrende Kontakte:** Mechaniker, Händlerin und andere Kapitäne erinnern sich an frühere Begegnungen.
- **Briefe von zu Hause** mit wachsender Verzögerung.
- **KI-Logbuch und Reisebericht** am Ende jeder Reise (teilbar).
- **Schiff mit Geschichte:** sichtbare Reparaturen, persönliche Gegenstände, Kabine.
- **Bordtag** optional synchron zur Zeitzone des Spielers.
- **Fracht mit Konsequenzen:** Masse verändert Verbrauch und Beschleunigung. Dringende Ersatzteile rechtfertigen andere Reisen als Massengut.
- **Reaktionsmasse-Ökonomie:** Wasser ist Treibstoff, Eismonde und Eisasteroiden sind strategisch wertvoll.

### 6.4 Was am PC während einer Reise zu tun ist

Wartung, EVA-Reparatur, Crew, Fracht, Sensor-Programmierung, Sondenplanung, Simulator-Training, Erkundung von Nebenzielen.

---

## 7. Companion-App und KI-Bordcomputer

### 7.1 Funktionen

- Schiffsstatus, 2D-/3D-Karte, Reiseplaner, Kurskorrekturen, Ankunft feinjustieren
- Sensor-Lagebild, Radar-Scans beauftragen, Sondenbefehle
- Funk und Nachrichten (lichtverzögert), Crew-Chat
- Push-Benachrichtigungen, Homescreen-Widgets, Watch-Komplikation („ETA Ceres: 1 d 7 h · 0,94 g“)
- **Am PC als zusätzliches Cockpit-Display** (Touch-Panel für Navigation oder Funk)
- **AR-Himmelsmodus:** Handy in den Nachthimmel halten und sehen, wo das eigene Schiff gerade ist, neben dem echten Mars

### 7.2 KI-Bordcomputer

- **Funktioniert zuerst ohne LLM:** Autopilot, Standing Orders und Bedienung sind deterministische Spiellogik. Chat ist eine zusätzliche Ebene.
- **Tool-Calling:** Das LLM ruft validierte Funktionen auf (`plan_course(target, arrival, max_g)`, `get_system_status()`, `draft_reply(msg_id)`, `set_standing_order(...)`, `schedule_scan(...)`).
- **Vorschau vor jeder Aktion:** „Damit erreichst du die Station um 18:20 Uhr. Verbrauch: 8 % mehr Reaktionsmasse. Kurs übernehmen?“
- **Gedächtnis pro Schiff:** Logbuch, Crew-Beziehungen, Vorlieben des Kapitäns.
- **Kostensteuerung:** kleines Modell für Routine, großes Modell für Story-Dialoge. Optionaler Selbsthoster-Modus (Ollama / OpenAI-kompatibler Endpoint).
- **Erzählung bleibt kontrolliert:** Quests folgen designter Struktur, das LLM liefert Formulierung und Persönlichkeit.
- **Stimme** am PC (STT/TTS).

---

## 8. Architektur und Tech-Stack

### 8.1 Stack (optimiert für Vibe-Coding)

| Baustein | Wahl | Begründung |
|---|---|---|
| PC-Client | **Godot 4** (Forward+) | Alle Projektdateien als Text, schnelle Iteration, headless testbar, mehrere MCP-Server, exportiert von jedem OS nach Windows/macOS/Linux |
| Sim-Kern | **C++** (engine-unabhängige Bibliothek) | Als GDExtension in Godot, per Emscripten als WASM in der App, im Server-Worker gelinkt. Alternative: Rust (Compiler als zusätzliche Leitplanke) |
| Backend-API | **Python/FastAPI** oder TypeScript | Rechenarbeit liegt im C++-Worker |
| Datenbank | **PostgreSQL** | |
| Companion | **PWA** (Three.js/react-three-fiber), später **React Native/Expo** | Native Push, Widgets, Watch |
| KI | LLM-Gateway mit Tool-Calling | Cloud oder lokal |

**Fallback Unreal Engine 5:** höhere Grafik-Obergrenze, offizielles (experimentelles) MCP-Plugin, aber binäre Assets, langsamere Iteration, und Windows-Builds sowie VR brauchen einen Windows-Rechner. Ein späterer Wechsel betrifft nur den Client. Kern, Backend und App bleiben.

### 8.2 Komponenten

```
                ┌──────────────────────────────────────┐
                │   SIM-KERN (C++, deterministisch)     │
                │ Ephemeriden · Integrator · Planer ·   │
                │ Schiffssysteme · Crew · Sensorik ·    │
                │ Kommunikation · Events · Regel-Engine │
                └──────┬──────────────┬──────────────┬──┘
           GDExtension │       native │         WASM │
                       ▼              ▼              ▼
   ┌───────────────────────┐ ┌────────────────┐ ┌─────────────────────┐
   │ PC-Client (Godot 4)   │ │ Backend        │ │ Companion-App       │
   │ Cockpit, Rendering,   │◄┤ API + Sim-     ├►│ PWA → React Native  │
   │ 6DOF, HOTAS, (VR)     │ │ Worker + Event-│ │ Karte, Planer,      │
   └───────────────────────┘ │ Scheduler, PG  │ │ Lagebild, Push, AR  │
                             └───────┬────────┘ └─────────────────────┘
                                     │
                             ┌───────▼────────┐
                             │ LLM-Gateway    │
                             │ Tool-Calling   │
                             └────────────────┘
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

### 8.4 Ephemeriden

- Quelle: **JPL-SPICE-Kernels**. Planeten: `de440s.bsp` (~32 MB, gültig ca. 1849–2150). Monde über zusätzliche, teils deutlich größere Satelliten-Kernels.
- **Vorverarbeitung** in ein eigenes kompaktes Tschebyschow-Format mit Spielgenauigkeit, das mitgeliefert wird.
- Validierung gegen **JPL Horizons**.
- Später: echte Kleinkörper aus der **JPL Small-Body Database** als Ziele für Bergbau und Erkundung.

### 8.5 Bezugsrahmen und Präzision

| Ebene | Rahmen | Präzision |
|---|---|---|
| Sonnensystem | Baryzentrisch/heliozentrisch (ICRF/J2000) | `double` (~1 mm Auflösung bei 30 AE; `float` hätte dort ~500 km) |
| Lokale Begegnung | Relativ zu Schiff oder Station | Kollisionsphysik, Andocken |
| Innenraum | Schiffsfest | Cockpit, Interaktion, Schubschwerkraft |

Rendering relativ zur Kamera (Floating Origin), Simulation immer in `double` im Kern.

### 8.6 Persistenz und Offline-Simulation

- **Eventbasiert statt Tick:** Ein Schiff mit festem Burn-Plan braucht keinen Tick, seine Position ist jederzeit berechenbar.
- Pro Schiff gespeichert: Plan (Liste von Burn-Segmenten), Checkpoints, **Priority Queue fälliger Events** (Wende, Ankunft, Nachrichteneingang mit Lichtlaufzeit, geseedete Ausfälle, Begegnungen, Sensor-Detektionen).
- Der Server wacht nur auf, wenn ein Event fällig ist. Zehntausende Schiffe laufen auf kleiner Hardware.
- **MVP-Variante ohne eigenen Server:** Weil alles deterministisch und geseedet ist, kann das Handy die Reise selbst berechnen und Benachrichtigungen lokal planen. Synchronisation über Cloud-Save mit Event-Log. Autoritativer Server erst für Multiplayer.

### 8.7 Befehlssicherheit und Determinismus

- PC und Handy schicken Befehle an **dieselbe Autorität**.
- **Eindeutige Befehls-IDs** (Idempotenz) und **Zustandsversionen** verhindern doppelte Ausführung und Konflikte.
- Determinismus: feste Schrittweiten an Synchronisationspunkten, keine plattformabhängigen Mathe-Intrinsics, autoritativer State-Sync.

---

## 9. Vibe-Coding-Setup

**Grundsatz:** Die KI kann nur dort eigenständig arbeiten, wo sie ihr Ergebnis selbst prüfen kann.

| Komponente | Eignung für KI-Entwicklung |
|---|---|
| Sim-Kern, Backend, Companion-PWA | ★★★★★ |
| KI-Bordcomputer | ★★★★ |
| Shader (Atmosphäre, Sterne, Antriebsflamme, Planeten) | ★★★★ (mit Screenshot-Schleife) |
| Engine-Integration (Godot) | ★★★★ |
| 3D-Assets | ★★ |
| Spielgefühl und Balancing | ★ (das bist du am Joystick) |

**Pflicht-Infrastruktur:**
- **Golden-Tests** gegen JPL Horizons, **Determinismus-Tests** (gleicher Seed → gleiches Ergebnis).
- **Szenario-Runner:** `godot --headless --scenario=dock_test` fliegt skriptgesteuert und schreibt Ergebnisse in ein Log.
- **Screenshot-Schleife:** Szenarien rendern Bilder aus festen Kamerapositionen. Die KI prüft sie und vergleicht mit Referenzbildern (visuelle Regression).
- **`CLAUDE.md` und Architektur-Dokumente** im Repo (Schichtgrenzen, Konventionen, Bezugsrahmen, „der Kern ist autoritativ“).
- **Monorepo:** `core/`, `client/`, `server/`, `app/`, `tests/`, `docs/`. CI auf jedem Commit.
- **Kleine Arbeitspakete:** ein Feature pro Sitzung mit klarer Abnahmebedingung.
- **Lokal arbeiten:** Claude Code auf dem Rechner mit Engine und GPU.

**Was die KI nicht übernimmt:**
- **Hero-Assets:** gekauftes Sci-Fi-Cockpit-Kit als Basis, Blender per MCP/Python für prozedurale Teile, KI-3D-Generatoren für Kleinkram, ggf. beauftragter 3D-Artist nur für das Cockpit.
- **Spielgefühl** und **Designentscheidungen**.

---

## 10. Roadmap

*Grobe Schätzungen für Vibe-Coding als Nebenprojekt.*

### Stufe 1 – Fundament und Spaß-Test (0–6 Monate)

- Sim-Kern: Ephemeriden, Integrator, Reiseplaner (inkl. Ankunftszeit-Eingabe und Reisedreieck), Golden-Tests
- Companion-PWA: 2D-Karte, Ankunftszeit-Planer, Reisen über Nacht mit Ereignissen
- Sensor-Grundlage: NPC-Verkehr über Transponder, Regel „brennende Schiffe sind sichtbar“, erste Piraten-Ereignisse
- **Abnahme:** 5–10 Testspieler. Schauen sie freiwillig nach ihrem Schiff?

### Stufe 2 – Early Access (6–18 Monate)

- Godot-Client: ein Cockpit, manuelles Andocken, Erde–Mond-System, Mars, innerer Gürtel
- Aufträge, Fracht, Standing Orders, g-Gesundheit, Reaktionsmasse
- Phased-Array-Radar mit einfacher Scan-Programmierung, Kontakte mit Unsicherheit
- Transponder an/aus mit rechtlichen Folgen, EMCON-Stufen
- Ein Sondentyp mit regelbasierter Autonomie und lichtverzögerten Berichten
- Companion: Sensor-Lagebild, Sondenbefehle, KI-Chat, Push, Widgets
- **Abnahme:** Early Access auf Steam als persistente Solo-Welt

### Stufe 3 – Tiefe (18–36 Monate)

- Mietbares Netz aus Radarstationen, Relais, Datenmarkt, Kopfgelder
- Täuschkörper, Antriebssignaturen, Laserkommunikation, Abschattung
- Crew mit Persönlichkeiten, begehbarer Innenraum, EVA
- Landungen auf luftlosen Körpern (Mond, Phobos, Ceres, Asteroiden)
- Kampf auf Distanz, äußeres System
- AR-Himmelsmodus, Weltraumwetter aus NOAA-Daten

### Stufe 4 – Endziel

- Geteilte persistente Welt mit Mitspielern: Konvois, Spielerstationen und Sensornetze, Fraktionen, Flotten, Funk mit echter Lichtlaufzeit
- VR-Cockpit
- Ab hier Team-Projekt bzw. Finanzierung nötig

### Bewusst ausgeklammert (vorerst oder dauerhaft)

- Landungen auf Planeten mit Atmosphäre (Erde, Mars, Venus)
- Prozedurale Planetenoberflächen zum Herumlaufen
- Multiplayer vor Stufe 4

---

## 11. Markt, Abgrenzung, Recht

### Wettbewerb (Stand Oktober 2026)

- **Realistische Space-Sims:** Final Orbit (Cockpit, Newtonsche Physik, Planeten und Stationen; geplant 2026), PowerCorp (Survival mit echter Orbitalmechanik; geplant 2027), Space Manager (Trophy Games), Orbit One (N-Body), Flight of Nova, Ostranauts, Children of a Dead Earth, KSP, Delta-V: Rings of Saturn.
- **The Expanse: Osiris Reborn** (Owlcat): Action-RPG im Stil von Mass Effect, Frühjahr 2027. Keine Flugsimulation, aber Aufmerksamkeit für das Setting. Timing für Early Access beachten.
- **Vorbilder für asynchrones Spiel:** Lifeline, EVE Online, The Longing, Fallout-4-Pip-Boy-App.

### Zielgruppe

Elite-Dangerous-, X4-, KSP- und Expanse-Fans, Hard-Sci-Fi-Leser, Simulationsspieler mit Job und wenig Zeit.

### Geschäftsmodell (vorläufig)

Buy-to-Play plus optionales Bordcomputer-Abo für Cloud-KI (laufende Kosten). Selbsthoster-Modus für lokale Modelle kostenlos.

### Recht und IP

Keine Begriffe aus *The Expanse* (Namen von Antrieben, Schiffen, Orten, Kreolsprache, Protomolekül usw.). Eigene Fraktionen, Begriffe und Lore. „Inspiriert von Hard-Sci-Fi“ ist frei.

---

## 12. Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| **Downtime-Paradox:** Reisen fühlen sich wie Warten an | Designregeln aus Abschnitt 3, früher Spaß-Test in Stufe 1 |
| Scope | Stufenplan, bewusst ausgeklammerte Features |
| 3D-Assets als Engpass | Asset-Kits, prozedurale Teile, Fokus auf ein Hero-Cockpit |
| LLM-Kosten | Spiel funktioniert ohne LLM, Modell-Routing, Selbsthoster-Modus |
| Determinismus über Plattformen | Ein gemeinsamer Kern, Golden- und Determinismus-Tests, autoritativer Sync |
| Zugänglichkeit | Flight-Assist-Stufen, Reiseplaner mit Vorschau, gute Instrumente |

---

## 13. Offene Entscheidungen

- [ ] Arbeitstitel
- [ ] Spieljahr-Etikett (z. B. 2390) bei echter heutiger Astronomie
- [ ] Startwert für v_e und Massenverhältnisse von Standard-Schiffen
- [ ] g-Gesundheitsmodell (Kurven, Erholung, Medikamente)
- [ ] Sim-Kern in C++ oder Rust (Standard: C++)
- [ ] Backend-Sprache (FastAPI vs. TypeScript)
- [ ] Zeitraffer im Solo-Modus: ja/nein
- [ ] Geschäftsmodell im Detail
- [ ] Endgültige Engine-Entscheidung nach Stufe 1 (Godot bestätigen oder UE5)

---

## Anhang: Ideen-Backlog (noch nicht eingeplant)

- Verfolgungsjagden über Tage als eigener Missionstyp
- Wärme-Tarnung mit Wärmespeichern und Abschaltmanövern
- Lichtverzögerte „Postkarten“ (Screenshots an Freunde)
- Flotte mit NPC-Kapitänen, billiger Gleitflug für Massengut als passives Einkommen
- Echte Raumfahrt-Ereignisse als Easter Eggs
- Ironman-Modus
- Datengetriebene Schiffsdesigns als Basis für Modding
- Support für Button-Boxen, Stream Deck, Head-Tracking
- Sounddesign: im Vakuum nur Körperschall
