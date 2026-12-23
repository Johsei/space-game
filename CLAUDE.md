# CLAUDE.md – Arbeitsanweisungen für KI-Agenten

Dieses Repo wird überwiegend von KI-Agenten entwickelt. Diese Datei ist der Einstiegspunkt jeder Sitzung. Lies sie vollständig, bevor du Code änderst.

## Projekt in einem Satz

Hard-Sci-Fi-Raumschiffsimulation im echten Sonnensystem in Echtzeit (1:1, echter Planetenstand von heute). Das Schiff fliegt offline weiter, ein Bordcomputer auf dem Handy hält den Spieler verbunden. Details: `docs/KONZEPT.md`. Aktueller Arbeitsplan: `docs/STUFE-1.md`. Stand und Historie: `docs/STATUS.md`.

## Aktueller Stand

**Stufe 1 – Fundament.** Es existiert der Sim-Kern (`core/`, Rust) mit Zeitumrechnung, analytischen Ephemeriden, Mond nach Meeus (`sim::moon`), Tschebyschow-Format, Reiseplaner, Reiseplanung zwischen Körpern (`sim::trip`), dem Revier Erde–Mond mit Orten (`sim::region`), Reisen unter Schwerkraft (`sim::voyage`, Integrator und Abfangproblem in `sim::flight`), dem Darstellungsmodell der 3D-Ansicht (`sim::scene`) und dem ersten Spiel als Ereignisprotokoll (`sim::game`: Schiff, Crew, Aufträge, Angebote, Ereignisse aus `content/events/`, Dauerbefehle, Bericht, `replay`) sowie dem fremden Verkehr (`sim::traffic`) und der Übersichtskarte (`sim::chart`, E-026) und dem Flug von Hand zwischen zwei Stationen (`sim::pilot`, E-029) und der Gefechtsprobe (`sim::combat`, E-031) und dem Gefecht über weite Strecken (`sim::tactics`, E-034). Steuerung, Schub und Treibstoff rechnet `sim::helm` (E-035). Alles zusammen in einem Flug um die Erde, mit Umlaufbahn und Atmosphäre: `sim::sortie` (E-036). Dazu die CLI `apps/simplan`, das Zeitraffer-Labor `lab/`, die Anbindung `bindings/sim-ffi` (UniFFI, als WASM für Web und Node) und die Companion-App `app/` als Web-Version (Expo; Brücke, 3D-Karte mit three.js, Logbuch, Schiff, Planer). `client/` (Godot) und `server/` (ab AP-08) sind noch Platzhalter.

Der Kern wurde in AP-00b von C++ nach Rust portiert (E-008). Der C++-Stand liegt im Branch `archive/cpp-kern` (der GitHub-Proxy lässt keine Tags zu). AP-06a (Kern als WASM), AP-07a (Web-Version der App) AP-12a–d (Vertikalschnitt „Erste Reise“, E-018, E-020), AP-13 (3D-Ansicht, E-021), AP-04 (Schwerkraft, E-023), AP-13b (Bilder, Sterne, Monde, E-024), AP-05/05b/09/09b (Ereignisse, Dauerbefehle, Labor, E-025) und AP-14 (Bedienung) und AP-11a/AP-11 (Grafikprobe und Flugmodus im Browser, E-028, E-029) , AP-15 (Gefechtsprobe, E-031), AP-16 (Cockpit, E-032), AP-17 (Hologramm-Karte, E-033) AP-18 (Lagebild, E-034), AP-19 (einstellbare Steuerung, E-035), AP-20/AP-21 (ein Flug um die Erde, E-036), AP-22 (neue Station, E-037) und AP-23 (Bedienung im Flug, E-038) sind erledigt. Was als Nächstes kommt, steht in `docs/STATUS.md`. Die native App (AP-06b/AP-07b) wartet auf das Apple Developer Program. Nicht vorgreifen: Arbeite das nächste offene Arbeitspaket aus `docs/STUFE-1.md` ab. Anbindungen: WASM in AP-06a, nativ (UniFFI) in AP-06b, Godot (gdext) mit AP-11.

## Architekturregeln (nicht verhandelbar)

1. **Der Sim-Kern ist autoritativ.** Alle Physik, Bahnen, Zeiten und Spielregeln leben in `core/`. Client, Server, App und LLM berechnen nichts selbst, sie rufen den Kern auf.
2. **Kern zuerst.** Jedes neue System entsteht zuerst als testbare Logik in `core/` (ohne Grafik, ohne I/O), erst danach wird es visualisiert.
3. **Der Kern hängt nur von `std` und `libm` ab.** Keine weitere Crate in `[dependencies]` von `core/Cargo.toml` ohne Eintrag in `docs/ENTSCHEIDUNGEN.md`. Kein Netzwerk, keine Dateisystem-Annahmen außer explizit übergebenen Pfaden, keine globalen Zustände (`static mut`, `thread_local!`, versteckte Caches), kein ungeseedeter Zufall.
4. **Das LLM ist nie autoritativ.** Es bedient den Kern über validierte Funktionen und zeigt vor jeder Aktion eine Vorschau.
5. **Offline wird nie bestraft.** Jede Reise endet ohne Eingriff sicher (Haltepunkt oder Warteorbit). Features, die das brechen, sind Bugs.

## Konventionen im Kern

- **Sprache:** Rust stable, Edition 2024, Version fest in `rust-toolchain.toml`. Code, Bezeichner und Kommentare auf Englisch. Doku in `docs/` auf Deutsch. `unsafe` ist im ganzen Workspace verboten (`forbid`).
- **Einheiten:** SI überall (m, s, kg, m/s, m/s²). An öffentlichen Schnittstellen als Newtypes aus `sim::units` (`Meters`, `Seconds`, `MetersPerSecond`, `MetersPerSecondSquared`, `Radians`), innen `f64` über `.0`. Keine km oder AE in Schnittstellen. Umrechnung nur an den Rändern (CLI, UI) über ausdrücklich benannte Helfer wie `Meters::from_km` oder `MetersPerSecondSquared::from_g`. Konstanten in `core/src/constants.rs`.
- **Zeit:** Intern ausschließlich `Et` (TDB-Sekunden seit J2000 als `f64`). UTC nur an den Rändern, Umrechnung über `sim::time`. Neue Schaltsekunden in `core/src/time.rs` (`LEAP_TABLE`) nachtragen.
- **Bezugsrahmen:** Sonnensystem-Zustände sind **heliozentrisch, äquatorial, ICRF/J2000**. Lokale Rahmen (Begegnung, Innenraum) kommen später und werden explizit benannt.
- **Präzision:** Positionen immer `f64`. Niemals `f32` im Kern.
- **Zufall:** Nur geseedete, explizit übergebene Generatoren. Gleicher Seed → gleiches Ergebnis.
- **Determinismus:** Winkel-, Exponential- und Logarithmusfunktionen kommen immer aus `libm` (`libm::sin`, `libm::exp`, …), nie aus `std` (`f64::sin` usw.). `clippy.toml` verbietet die `std`-Varianten. `sqrt`, `floor`, `abs` und die Grundrechenarten dürfen aus `std` kommen, IEEE 754 rundet sie exakt. Rust fasst keine Multiplikation und Addition still zu FMA zusammen und kennt kein `-ffast-math`. `mul_add` nur bewusst einsetzen. Iterative Verfahren mit fester Maximalzahl an Schritten. Ergebnis von AP-00b: Der Determinismus-Test (`core/tests/determinism.rs`) liefert auf x86_64 und wasm32 dieselben Bits, die CI prüft ihn zusätzlich auf macOS (aarch64) und Windows. Der autoritative State-Sync bleibt als Sicherheitsnetz.
- **Fehler:** Physikalisch unmögliche Anfragen (z. B. Ankunft zu früh für das g-Limit) liefern `Err` mit Begründung (z. B. `planner::Infeasible`), keine Panik. `unwrap`/`expect` nur in Tests oder wo ein Fehler ein Programmierfehler wäre (mit Begründung im `expect`-Text).

## Bauen und Testen

```bash
cargo build --workspace
cargo test --workspace
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo check -p sim-core --target wasm32-unknown-unknown
cargo check -p sim-core --target aarch64-apple-ios
cargo run --release -p simplan -- --from earth --to mars --arrive-in-h 72 --max-g 1
cargo run --release -p lab -- lint                  # Ereignisdateien gegen die Designregeln
cargo run --release -p lab -- run --voyages 10000   # Zeitraffer-Labor mit Bots
```

Wer Ereignisse oder Spielregeln ändert, erhöht `RULES_VERSION` in `core/src/game/mod.rs` zusammen mit dem Fingerabdruck. Die App bringt alte Spielstände dann selbst auf den neuen Stand (E-025).

WASM-Paket und Node-Test (AP-06a, braucht Node ≥ 22.18; der erste `npm run build` baut die Kommandozeile `ubrn` etwa eine Minute lang):

```bash
cargo build --release -p simplan
cd bindings/sim-ffi/js && npm ci && npm run build && npm test
```

Das Bindungs-Crate `bindings/sim-ffi` übersetzt nur Typen und rechnet nichts selbst (Regel 1). Neue Logik gehört nach `core/`. Keine `u64`-Rückgabewerte an der Schnittstelle (E-016).

Companion-App (AP-07a, Expo SDK 58), nach dem WASM-Paket:

```bash
cd app && npm ci && npm run sync-core && npm run typecheck && npm test
npx expo export -p web     # Web-Export nach app/dist
npm start                  # Entwicklungsserver im Browser
```

Die App spricht den Kern nur über `app/src/core` an und rechnet keine Physik. Der Kern liefert Zahlen, die App formatiert auf Deutsch (`app/src/format.ts`, E-017). Abhängigkeiten mit `EXPO_OFFLINE=1 npx expo install <paket>` hinzufügen, `api.expo.dev` ist in der Cloud-Umgebung gesperrt. Deployen kann nur die CI (`EXPO_TOKEN`).

Das Crate heißt `sim-core`, die Bibliothek darin `sim` (`use sim::planner;`). Unit-nahe Tests liegen als Integrationstests in `core/tests/`, gemeinsame Helfer in `core/tests/common/`.

**Definition of Done für jede Änderung:**
1. `cargo test`, `cargo fmt --check` und `cargo clippy -- -D warnings` sind grün, auf keiner Plattform neue Warnungen.
2. Neue Logik hat Tests. Physik wird mit unabhängig nachgerechneten Werten oder Golden-Daten geprüft, nicht mit Werten, die der Code selbst ausgegeben hat.
3. Zahlen im Konzept (`docs/KONZEPT.md`) und im Code stimmen überein. Weicht der Code ab, ist entweder der Code oder das Konzept falsch – kläre das und korrigiere eines von beiden.
4. `docs/STUFE-1.md` ist aktualisiert (Arbeitspaket abgehakt, Erkenntnisse notiert).
5. Architekturentscheidungen stehen in `docs/ENTSCHEIDUNGEN.md`.
6. Ändert sich bewusst ein Rechenweg (Algorithmus, Reihenfolge von Operationen, `libm`-Version), ändert sich der Fingerabdruck im Determinismus-Test. Dann den Wert neu setzen und den Grund im Commit nennen. Ändert er sich unbeabsichtigt, ist das ein Fehler.

## Golden-Tests gegen JPL Horizons

- `python3 tools/fetch_horizons.py` lädt Referenzvektoren nach `tests/golden/horizons_planets.csv` (braucht Internet).
- Fehlt die Datei, wird der Golden-Test übersprungen (er gilt dann als bestanden und meldet `[SKIP]`). Ist `SIM_REQUIRE_GOLDEN` gesetzt, wie in der CI, schlägt er fehl. Die Datei ist eingecheckt.
- Die Toleranzen der analytischen Ephemeriden sind bewusst grob (Spielgenauigkeit, JPL-Näherung „Table 1“, gültig 1800–2050). Die genauen Tschebyschow-Ephemeriden aus SPICE ersetzen sie in Arbeitspaket AP-03.

## Arbeitsweise

- **Ein Arbeitspaket pro Sitzung.** Jedes hat eine Abnahmebedingung in `docs/STUFE-1.md`.
- **Erst Test, dann Code**, wo es sich anbietet: Erwarteten Wert unabhängig herleiten (Formel im Testkommentar), dann implementieren.
- **Keine stillen Annahmen.** Vereinfachungen (z. B. „Gravitation vernachlässigt“) als Kommentar an der Funktion und im Konzept vermerken.
- **Spielgefühl und Designentscheidungen trifft der Mensch.** Bei offenen Designfragen (`docs/KONZEPT.md`, Abschnitt 13) Optionen vorschlagen, nicht still entscheiden.
- **Keine Begriffe aus *The Expanse*** in Code, Daten oder Texten (Schiffs-, Orts-, Antriebsnamen, Kreol usw.).
- **Beschlossen vor vorgeschlagen.** Was in `docs/KONZEPT.md` mit 🧑 oder in `docs/ENTSCHEIDUNGEN.md` mit „Status: vorgeschlagen“ markiert ist gilt erst nach Jojos Bestätigung. Derzeit offen: Namen der Crew und die Punkte unter „Später“ in Konzept §13. Arbeitstitel (*Lichtminuten*) und Ortsnamen gelten vorerst. Im Entscheidungslog ist nichts mehr vorgeschlagen.
- **Zwischenstände committen und pushen,** spätestens nach jedem grünen Testlauf. Cloud-VMs können neu aufgesetzt werden, dann ist Ungepushtes weg.
- **Pull Requests.** Jede Änderung läuft über Branch und PR. Die CI merged PRs von `claude/`-Branches selbst, sobald alle Prüfungen grün sind, und veröffentlicht dann die App (E-022). Niemand klickt „Merge“. Soll Jojo etwas vorher sehen (offene Designfrage, riskante Änderung), den PR als Entwurf öffnen und im Gespräch fragen. Die PR-Beschreibung ist knapp und auch ohne Code-Kenntnis verständlich: was sich ändert, was dabei im Hintergrund passiert (z. B. welche CI-Läufe starten, welche Daten geladen werden) und was Jojo prüfen oder entscheiden soll. Ein PR ist erst fertig, wenn er gemergt ist: CI-Fehler selbst beheben.
- **Docs sind Teil der Arbeit.** Das Repo ist die einzige Quelle (E-019). Was erarbeitet, entschieden oder korrigiert wird, kommt im selben PR in das passende Doc: Konzept und Spielmechanik → `docs/KONZEPT.md`, Arbeitspakete → `docs/STUFE-1.md`, Entscheidungen → neuer Eintrag oben in `docs/ENTSCHEIDUNGEN.md`, Stand → `docs/STATUS.md`. Bestehende Docs aktualisieren statt neue anlegen.
- **Bestätigt Jojo einen Vorschlag,** die Markierung entfernen und den Eintrag im Entscheidungslog auf beschlossen setzen.
- **Aktuelle Fakten prüfen.** Angaben zu Tools, Preisen und Plattformen recherchieren, nicht aus dem Gedächtnis nehmen.
- **Gespräch und Docs auf Deutsch.**

## Verzeichnisse

| Pfad | Inhalt |
|---|---|
| `Cargo.toml` | Cargo-Workspace (`core`, `apps/simplan`, `bindings/sim-ffi`, `lab`), Lints; `rust-toolchain.toml` und `clippy.toml` daneben |
| `core/` | Sim-Kern, Crate `sim-core` (Rust, nur `std` und `libm`); Tests in `core/tests/` |
| `apps/simplan/` | CLI zum Ausprobieren des Reiseplaners |
| `content/events/` | Ereignisse als Dateien mit deutschem Text (Schema in der README dort), in den Kern einkompiliert |
| `lab/` | Zeitraffer-Labor und Ereignis-Linter |
| `bindings/sim-ffi/` | Anbindung des Kerns mit UniFFI (E-016); `js/` erzeugt daraus das WASM-Paket mit TypeScript (`uniffi-bindgen-react-native`, `wasm2`) und enthält den Node-Test |
| `tests/golden/` | Golden-Daten von JPL Horizons |
| `tools/` | Python-Werkzeuge: Horizons-Abruf, SPICE→Tschebyschow-Konverter; `compare_simplan.sh` (Vergleich mit der C++-Fassung aus `archive/cpp-kern`); `make_earth_texture.py` (Landmaske der Erde aus Natural Earth); `make_sky_assets.py` (Planetenbilder und Sternkatalog); `make_probe_assets.py` (4K-Bilder der Erde: Nachtlichter, Wolken); `make_earth_region.py` (scharfe Karte von Europa mit Wolken, Weltkarte in Kacheln); `fit_moons.py` (Mondbahnen); `entry_study.py` (Überschlag zum Atmosphäreneintritt für `docs/KONZEPT-LANDUNG.md`); `cloud-setup.sh` (Kopie des Setup-Skripts der Cloud-Umgebung) |
| `docs/` | Konzept, Arbeitsplan Stufe 1, Entscheidungslog, Datenformate, Arbeitsweise (Übersicht in `docs/README.md`) |
| `client/` | Godot-4-Client (ab Stufe 2) |
| `server/` | Backend (ab AP-08) |
| `app/` | Companion-App mit Expo SDK 58 und Expo Router (Web-Version: Brücke, 3D-Karte in `src/scene3d`, Grafikprobe und Flugmodus mit WebGPU in `src/probe3d` (E-028, E-029), der Flug um die Erde (Seite `/flug`, E-036): Sitzung, Einstellungen (`setup.ts`) und Texte in `src/flight`, Bild in `src/probe3d/sortie.ts` und `orbit-map.ts`; Gefecht in `src/combat` (E-031), Lagebild in `src/tactics` und `src/probe3d/tactics.ts` (E-034), Cockpit in `src/cockpit` und `src/probe3d/cockpit.ts` (E-032), Logbuch, Schiff mit Dauerbefehlen, Planer, Einstellungen); Kern-Zugang in `src/core`, Formatierung in `src/format.ts`, Spieltexte in `src/game-text.ts`, Spielstand in `src/save.ts`, Kalender in `src/calendar.ts`, Teststatistik in `src/test-stats.ts`, Tests in `test/` |
