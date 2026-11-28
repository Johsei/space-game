# CLAUDE.md – Arbeitsanweisungen für KI-Agenten

Dieses Repo wird überwiegend von KI-Agenten entwickelt. Diese Datei ist der Einstiegspunkt jeder Sitzung. Lies sie vollständig, bevor du Code änderst.

## Projekt in einem Satz

Hard-Sci-Fi-Raumschiffsimulation im echten Sonnensystem in Echtzeit (1:1, echter Planetenstand von heute). Das Schiff fliegt offline weiter, ein Bordcomputer auf dem Handy hält den Spieler verbunden. Details: `docs/KONZEPT.md`. Aktueller Arbeitsplan: `docs/STUFE-1.md`.

## Aktueller Stand

**Stufe 1 – Fundament.** Es existiert nur der Sim-Kern (`core/`, noch C++) mit Zeitumrechnung, analytischen Ephemeriden, Tschebyschow-Format und Reiseplaner. `client/` (Godot), `server/` (ab AP-08) und `app/` (Expo, ab AP-07) sind noch Platzhalter.

**Beschlossen am 27.11.2026:** Der Kern wird in AP-00b nach Rust portiert (E-008), die Companion wird eine Expo-App (E-010). Bis AP-00b abgeschlossen ist, gelten die C++-Konventionen unten. AP-00b schreibt diese Datei auf Rust um. Reihenfolge: AP-00 → AP-00b → AP-03. Nicht vorgreifen: Arbeite das nächste offene Arbeitspaket aus `docs/STUFE-1.md` ab.

## Architekturregeln (nicht verhandelbar)

1. **Der Sim-Kern ist autoritativ.** Alle Physik, Bahnen, Zeiten und Spielregeln leben in `core/`. Client, Server, App und LLM berechnen nichts selbst, sie rufen den Kern auf.
2. **Kern zuerst.** Jedes neue System entsteht zuerst als testbare Logik in `core/` (ohne Grafik, ohne I/O), erst danach wird es visualisiert.
3. **Der Kern hat keine Abhängigkeiten** außer der C++-Standardbibliothek. Kein Netzwerk, keine Dateisystem-Annahmen außer explizit übergebenen Pfaden, keine globalen Zustände, kein `rand()`.
4. **Das LLM ist nie autoritativ.** Es bedient den Kern über validierte Funktionen und zeigt vor jeder Aktion eine Vorschau.
5. **Offline wird nie bestraft.** Jede Reise endet ohne Eingriff sicher (Haltepunkt oder Warteorbit). Features, die das brechen, sind Bugs.

## Konventionen im Kern

- **Sprache:** C++20. Code, Bezeichner und Kommentare auf Englisch. Doku in `docs/` auf Deutsch.
- **Einheiten:** SI überall (m, s, kg, m/s, m/s²). Keine km oder AE in Schnittstellen. Umrechnung nur an den Rändern (CLI, UI). Konstanten in `core/include/sim/constants.hpp`.
- **Zeit:** Intern ausschließlich `double` Sekunden seit J2000 in **TDB** (`et`). UTC nur an den Rändern, Umrechnung über `sim::time`. Neue Schaltsekunden in `core/src/time.cpp` nachtragen.
- **Bezugsrahmen:** Sonnensystem-Zustände sind **heliozentrisch, äquatorial, ICRF/J2000**. Lokale Rahmen (Begegnung, Innenraum) kommen später und werden explizit benannt.
- **Präzision:** Positionen immer `double`. Niemals `float` im Kern.
- **Zufall:** Nur geseedete, explizit übergebene Generatoren. Gleicher Seed → gleiches Ergebnis.
- **Determinismus:** Kein `-ffast-math`, `-ffp-contract=off` ist gesetzt. Iterative Verfahren mit fester Maximalzahl an Schritten. Bekannte Lücke: `std::sin`/`cos` können sich zwischen Plattformen in der letzten Stelle unterscheiden. Plattformübergreifender Determinismus wird deshalb über autoritativen State-Sync gelöst, nicht über bitgleiche Rechnung.
- **Fehler:** Physikalisch unmögliche Anfragen (z. B. Ankunft zu früh für das g-Limit) liefern ein Ergebnis mit Begründung, keine Exception.

## Bauen und Testen

```bash
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build -j
ctest --test-dir build --output-on-failure
./build/apps/simplan/simplan --from earth --to mars --arrive-in-h 72 --max-g 1
```

**Definition of Done für jede Änderung:**
1. `ctest` ist grün, auf keiner Plattform neue Warnungen.
2. Neue Logik hat Tests. Physik wird mit unabhängig nachgerechneten Werten oder Golden-Daten geprüft, nicht mit Werten, die der Code selbst ausgegeben hat.
3. Zahlen im Konzept (`docs/KONZEPT.md`) und im Code stimmen überein. Weicht der Code ab, ist entweder der Code oder das Konzept falsch – kläre das und korrigiere eines von beiden.
4. `docs/STUFE-1.md` ist aktualisiert (Arbeitspaket abgehakt, Erkenntnisse notiert).
5. Architekturentscheidungen stehen in `docs/ENTSCHEIDUNGEN.md`.

## Golden-Tests gegen JPL Horizons

- `python3 tools/fetch_horizons.py` lädt Referenzvektoren nach `tests/golden/horizons_planets.csv` (braucht Internet).
- Fehlt die Datei, wird der Golden-Test übersprungen (nicht als Fehler gewertet). Im CI muss die Datei eingecheckt sein.
- Die Toleranzen der analytischen Ephemeriden sind bewusst grob (Spielgenauigkeit, JPL-Näherung „Table 1“, gültig 1800–2050). Die genauen Tschebyschow-Ephemeriden aus SPICE ersetzen sie in Arbeitspaket AP-03.

## Arbeitsweise

- **Ein Arbeitspaket pro Sitzung.** Jedes hat eine Abnahmebedingung in `docs/STUFE-1.md`.
- **Erst Test, dann Code**, wo es sich anbietet: Erwarteten Wert unabhängig herleiten (Formel im Testkommentar), dann implementieren.
- **Keine stillen Annahmen.** Vereinfachungen (z. B. „Gravitation vernachlässigt“) als Kommentar an der Funktion und im Konzept vermerken.
- **Spielgefühl und Designentscheidungen trifft der Mensch.** Bei offenen Designfragen (`docs/KONZEPT.md`, Abschnitt 13) Optionen vorschlagen, nicht still entscheiden.
- **Keine Begriffe aus *The Expanse*** in Code, Daten oder Texten (Schiffs-, Orts-, Antriebsnamen, Kreol usw.).
- **Beschlossen vor vorgeschlagen.** Was in `docs/KONZEPT.md` mit 🧑 oder in `docs/ENTSCHEIDUNGEN.md` mit „Status: vorgeschlagen“ markiert ist (derzeit E-009 und E-011 bis E-013), gilt erst nach Jojos Bestätigung.
- **Zwischenstände committen und pushen,** spätestens nach jedem grünen Testlauf. Cloud-VMs können neu aufgesetzt werden, dann ist Ungepushtes weg.
- **Pull Requests.** Jede Änderung läuft über Branch und PR, Jojo merged selbst. Die PR-Beschreibung ist knapp und auch ohne Code-Kenntnis verständlich: was sich ändert, was dabei im Hintergrund passiert (z. B. welche CI-Läufe starten, welche Daten geladen werden) und was Jojo prüfen oder entscheiden soll.
- **Docs-Spiegel.** `docs/` und diese Datei werden im claude.ai-Projekt „Spacegame“ gespiegelt (Zuordnung in `docs/README.md`). Änderst du Docs, nenne die Dateien in der PR-Beschreibung, damit der Spiegel nachgezogen wird.

## Verzeichnisse

| Pfad | Inhalt |
|---|---|
| `core/` | Sim-Kern (C++20, ohne Abhängigkeiten; Portierung nach Rust in AP-00b) |
| `apps/simplan/` | CLI zum Ausprobieren des Reiseplaners |
| `tests/` | Unit-, Determinismus- und Golden-Tests (CTest) |
| `tools/` | Python-Werkzeuge: Horizons-Abruf, SPICE→Tschebyschow-Konverter; `cloud-setup.sh` (Kopie des Setup-Skripts der Cloud-Umgebung) |
| `docs/` | Konzept, Arbeitsplan Stufe 1, Entscheidungslog, Datenformate, Arbeitsweise (Übersicht in `docs/README.md`) |
| `client/` | Godot-4-Client (ab Stufe 2) |
| `server/` | Backend (ab AP-08) |
| `app/` | Companion-App mit Expo (ab AP-07) |
