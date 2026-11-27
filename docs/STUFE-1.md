# Stufe 1 – Fundament und Spaß-Test

**Ziel:** 5–10 Testspieler fliegen echte Reisen über Nacht mit der Companion-PWA. Leitfrage: *Schauen sie am nächsten Tag freiwillig nach ihrem Schiff?*

Jedes Arbeitspaket (AP) ist so geschnitten, dass ein KI-Agent es in einer Sitzung erledigen und selbst prüfen kann. Reihenfolge einhalten, außer ein AP ist ausdrücklich parallelisierbar.

Legende: `[x]` erledigt · `[ ]` offen · 🧑 braucht menschliche Entscheidung oder Test

---

## AP-01 Repo-Gerüst, Zeit, Reiseplaner (1D) `[x]`

- CMake-Projekt, CTest, CI für Linux/macOS/Windows
- `sim::time`: UTC ↔ TDB (Sekunden seit J2000), Schaltsekundentabelle
- `sim::planner`: Brachistochrone, Brennen–Gleiten–Brennen bei fester Ankunftszeit, Raketengleichung, Reichweite bei Δv-Budget
- CLI `simplan`

**Abnahme:** Alle Zahlen aus Konzept Abschnitt 4.3 und 4.4 werden durch Tests reproduziert. ✔

**Erkenntnis:** Bei fester Ankunftszeit sinkt der Δv-Bedarf monoton mit der Beschleunigung. Das treibstoffärmste Profil innerhalb eines g-Limits ist daher immer „mit dem Limit brennen, dazwischen gleiten“. Der Planer braucht keine Optimierung, nur eine geschlossene Formel. Der echte Zielkonflikt liegt zwischen Treibstoff und g-Belastung – genau das Reisedreieck.

## AP-02 Analytische Ephemeriden `[x]`

- `sim::AnalyticEphemeris` auf Basis der JPL-Näherung „Approximate Positions of the Planets“, Table 1 (gültig 1800–2050)
- Kepler-Löser, Rotation Ekliptik → ICRF-äquatorial, Position und Geschwindigkeit
- Plausibilitätstests mit unabhängig bekannten Ereignissen (Mars-Opposition 2025, Bahnradien)
- Golden-Test-Rahmen (`tools/fetch_horizons.py`, `tests/test_golden.cpp`)

**Erkenntnisse:**
- Präzisionsfalle gefunden und behoben: Die Zeit über das Julianische Datum (~2,46·10⁶ Tage) zu rechnen, quantisiert sie auf ~50 µs. Das sind beim Mars ~1 m Positionsrauschen. Jetzt wird direkt aus `et` gerechnet, ein Regressionstest sichert das ab.
- Konzepttabelle 4.3 korrigiert: Erde → Mars (fern) bei 3 g sind 2,6 d, nicht 2,7 d.
- Echte Nahbegegnungen Erde–Mars 2025–2040 liegen zwischen 57 und 101 Mio. km. Im Oktober 2026 sind es ~235 Mio. km.

**Abnahme:** Plausibilitätstests grün. ✔ Golden-Test grün, sobald `tests/golden/horizons_planets.csv` lokal erzeugt und eingecheckt ist. `[ ]` 🧑 *Einmal lokal ausführen, die Sandbox hatte keinen Zugriff auf Horizons.*

## AP-03 Genaue Ephemeriden aus SPICE `[ ]`

- `tools/build_ephemeris.py` mit `spiceypy` gegen `de440s.bsp` ausführen und `data/planets.sgeph` erzeugen (Format: `docs/FORMATE.md`, C++-Leser existiert bereits)
- `sim::ChebyshevEphemeris` implementiert das Interface `sim::Ephemeris` auf Basis von `sim::ChebyshevFile`
- Monde: Erdmond, Phobos/Deimos, galileische Monde, Titan über die Satelliten-Kernels (Größe beachten, nur benötigte Zeiträume, z. B. 2020–2060)
- Golden-Test mit enger Toleranz (< 1 km für Planeten)

**Abnahme:** Golden-Test gegen Horizons mit < 1 km Abweichung für Planeten und < 10 km für Monde. Dateigröße für 2020–2060 dokumentiert.

## AP-04 Integrator und Abfangproblem `[ ]`

- Dormand-Prince (RK45, adaptiv) für ein Testpartikel im Gravitationsfeld aller Körper plus Schub
- Abfangplanung: Startort jetzt, Zielort zur Ankunftszeit, inkl. Angleichen der Bahngeschwindigkeit des Ziels
- Verfeinerung per Shooting-Methode, sodass das integrierte Schiff am Haltepunkt (z. B. 500 km vor dem Ziel, Relativgeschwindigkeit ≈ 0) ankommt

**Abnahme:** Erde → Mars mit Ankunft in 72 h endet im Integrator innerhalb von 1.000 km und 1 m/s vom geplanten Haltepunkt. Determinismus-Test: zweimal integriert → bitgleich.

## AP-05 Reiseereignisse und Standing Orders (Kern) `[ ]`

- `events`: geseedete Ereignis-Priority-Queue (Wende, Ankunft, Nachrichteneingang mit Lichtlaufzeit, Systemausfall, Begegnung)
- `rules`: minimale Regel-Engine für Standing Orders (Reserven, Weckkriterien, Default-Reaktionen)
- Jedes Ereignis hat eine sichere Default-Reaktion (Designregel 1)

**Abnahme:** Eine 20-h-Reise ohne Spielereingriff endet bei 1.000 zufälligen Seeds immer sicher. Gleicher Seed → identisches Ereignisprotokoll.

## AP-06 Kern als WebAssembly `[ ]` (parallel zu AP-05 möglich)

- Emscripten-Build des Kerns mit schlanker JS-API (`planArrival`, `bodyState`, `utcToEt`)
- Determinismus-Vergleich nativ vs. WASM auf festen Szenarien (Abweichungen dokumentieren)

**Abnahme:** Node-Testskript liefert für die Konzept-Beispiele dieselben Zahlen wie `simplan`.

## AP-07 Companion-PWA, Version 0 `[ ]`

- 2D-Karte des aktuellen Sonnensystems (echte Positionen von heute), Schiff, Route
- Reiseplaner mit **Ankunftszeit als Eingabe** und Schieberegler für das g-Limit, Live-Anzeige von Δv, Reaktionsmasse, Brenndauer und Gleitphase
- Lokale Benachrichtigungen für Wende und Ankunft

**Abnahme:** 🧑 Du planst auf dem Handy eine Reise „Ankunft morgen 19:30“, bekommst die Wende als Benachrichtigung, und die Karte zeigt die Position plausibel zur Uhrzeit.

## AP-08 Spielstand und Synchronisation `[ ]`

- Cloud-Save mit Event-Log, eindeutigen Befehls-IDs und Zustandsversionen (Konzept 8.7)
- Minimales Backend (FastAPI + PostgreSQL) oder zunächst Datei-Sync – Entscheidung 🧑

**Abnahme:** Derselbe Befehl zweimal gesendet wird einmal ausgeführt. Zwei Geräte mit veraltetem Stand bekommen einen Konflikt statt eines stillen Überschreibens.

## AP-09 Erste Ereignisse und Sensor-Grundlage `[ ]`

- NPC-Verkehr mit Transpondern, Regel „brennende Schiffe sind sichtbar“
- 5–10 handgeschriebene Ereignisse mit echten Abwägungen (Konzept 3.3), eines davon ein Piratenkontakt
- Lichtlaufzeit für alle Nachrichten

**Abnahme:** 🧑 Inhaltliche Durchsicht der Ereignisse.

## AP-10 Spaß-Test `[ ]` 🧑

- 5–10 Testspieler, je mindestens drei Reisen über mehrere Tage
- Messen: Wie oft wird die App ohne Benachrichtigung geöffnet? Welche Ereignisse werden als Pflicht empfunden?

**Abnahme:** Entscheidung, ob der Kern-Loop trägt, und Engine-Entscheidung für Stufe 2 bestätigen.
