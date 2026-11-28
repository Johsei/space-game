# Stufe 1 – Fundament und Spaß-Test

**Ziel:** 5–10 Testspieler fliegen echte Reisen über Nacht mit der Companion-App. Leitfrage: *Schauen sie am nächsten Tag freiwillig nach ihrem Schiff?* Zweite Frage seit v2: *Macht das Andocken von Hand Spaß?*

Jedes Arbeitspaket (AP) ist so geschnitten, dass ein KI-Agent es in einer Sitzung erledigen und selbst prüfen kann. Reihenfolge einhalten, außer ein AP ist ausdrücklich parallelisierbar.

Legende: `[x]` erledigt · `[ ]` offen · 🧑 braucht menschliche Entscheidung oder Test · 🆕 neu seit der Konzept-Überarbeitung vom 14.11.2026, am 27.11.2026 bestätigt (Konzept §13). Reihenfolge seit 28.11.2026 (E-015, E-018): AP-00 → AP-00b → AP-06a → AP-07a → **AP-12a–d Vertikalschnitt „Erste Reise“** → AP-06b/AP-07b → AP-03 → AP-04/05/09 in voller Fassung, parallel ab AP-04 die Andockprobe AP-11

**Meilensteine der Stufe 1** (Konzept §10): M0 Zündung (AP-00, AP-00b, AP-06a, AP-07a, danach AP-03) · M1 Erste Nacht (AP-12, dann AP-04 bis AP-09) · M1b Andockprobe (AP-11, parallel) · Spaß-Test (AP-10). Zielmarke für die erste Marsfahrt der Testcrew: Mars-Opposition am 20.02.2027.

---

## AP-00 Infrastruktur `[x]` 🆕

- Privates GitHub-Repo, CI (Linux bei jedem Push, macOS und Windows nur für PRs auf `main`), Cloud-Umgebung, Abgleich Repo ↔ Projekt-Docs
- Expo-Konto und Apple Developer Program: verschoben nach AP-07a (Expo) und AP-07b (Apple)
- Details: `Arbeitsweise-und-Setup.md` §8 und §9
- Stand 27.11.2026: privates Repo `Johsei/space-game` angelegt, Claude-GitHub-App installiert, Stand AP-01/02 und alle Docs auf `main`. Offen: CI-Schnitt, Cloud-Umgebung (JPL-Domains, Rust-Toolchain), Horizons-Golden-Daten aus AP-02, später Expo und Apple.
- Stand 28.11.2026: Beschluss-PR #1 gemergt (CI auf allen drei Plattformen grün), Cloud-Umgebung `spacegame` angelegt. Nächster Schritt: erste Cloud-Session mit dem Auftrag aus `ARBEITSWEISE.md` §8 B5.
- Stand 28.11.2026 (erste Cloud-Session, §8 B5): Umgebung geprüft, sie entspricht `tools/cloud-setup.sh` (Rust 1.100.1 stable mit `clippy`, `rustfmt` und den Zielen `wasm32-unknown-unknown`, `aarch64-apple-ios`, `aarch64-apple-ios-sim`; `numpy` 2.5.3, `spiceypy` 8.4.0; Horizons-API erreichbar, ein Wiederholungsversuch war wegen eines abgebrochenen Proxy-Tunnels nötig). `[x]` CI-Schnitt: Linux bei jedem Push, macOS und Windows nur bei PRs auf `main`. `[x]` Horizons-Golden-Daten eingecheckt, Golden-Test grün (siehe AP-02). Offen: Expo und Apple (AP-07), Abnahme über AP-03.

**Abnahme:** ~~AP-03~~ AP-00b wird vom Handy als Cloud-Session gestartet und kommt als grüner PR zurück (geändert am 28.11.2026, E-015). ✔ PR #4, CI auf Linux, macOS (Apple Silicon) und Windows grün.

## AP-00b Kern nach Rust portieren `[x]` 🆕 (E-008, beschlossen am 27.11.2026, umgesetzt am 28.11.2026)

- `[x]` Cargo-Workspace im Repo-Root: Crate `core/` (`sim-core`, Bibliothek `sim`) mit `time`, `planner`, `ephemeris` (analytisch), `chebyshev` (SGEPH lesen und schreiben), CLI `apps/simplan` mit denselben Optionen. Toolchain fest auf Rust 1.100.1 (`rust-toolchain.toml`).
- `[x]` Alle Tests aus AP-01/02 übernommen, Referenzzahlen und Toleranzen unverändert (37 Tests, davon 4 neu: strengerer ISO-Parser, SGEPH-Datei über Pfad, Reisedreieck-Tabelle `compare_accelerations`, plattformübergreifender Fingerabdruck; dazu die Prüfung der Koeffizientenzahl beim Schreiben im bestehenden SGEPH-Test)
- `[x]` `libm` 0.2.16 als einzige Abhängigkeit, Einheiten als Newtypes an den öffentlichen Schnittstellen (`sim::units`)
- `[x]` `CLAUDE.md`, Entscheidungslog und README angepasst. Der C++-Stand liegt im Branch `archive/cpp-kern`, weil der GitHub-Proxy keine Tags zulässt.
- `[x]` Vergleichsskript `tools/compare_simplan.sh`, CI auf Cargo umgestellt (fmt, clippy, test, `cargo check` für wasm32 und iOS)

**Abnahme:** `cargo test` reproduziert alle Zahlen aus Konzept 4.3 und 4.4. ✔ `simplan` liefert für die Beispiele dieselben Ausgaben wie die C++-Fassung (Vergleichsskript). ✔ 25 von 25 Fällen sind byte-gleich (Ausgabe, Fehlermeldungen, Exit-Code).

**Erkenntnisse:**
- **libm schließt die sin/cos-Lücke.** `libm` (Rust-Portierung von musl) rechnet sin, cos, exp, log, atan2 und acos rein in Software aus IEEE-Grundrechenarten. Hardwarepfade nutzt es nur für Operationen, die IEEE 754 exakt rundet (sqrt, fma, floor). Rust fasst nichts still zu FMA zusammen. Gegenprobe: glibc und `libm` unterscheiden sich bei rund 3 % aller sin/cos-Werte und 10 % der exp-Werte in der letzten Stelle. Die Lücke war also real. Der Determinismus-Test liefert auf x86_64 (Debug und Release) und wasm32 (in Node) denselben Fingerabdruck. Die CI prüft ihn bei PRs auf macOS (aarch64) und Windows. iOS folgt mit AP-06. Grenzen: Gleiche Bits gibt es nur bei gleicher `libm`-Version (`Cargo.lock`) und gleicher Reihenfolge der Rechenschritte. `clippy.toml` verbietet `f64::sin` und Verwandte, damit niemand versehentlich die Plattformbibliothek nutzt.
- **C++ und Rust rechnen fast bitgleich.** Bei einer Million Vergleichswerten (alle Planeten über 50 Jahre, Planer) sind 91,4 % bitgleich. Der Rest weicht in den letzten Bits ab (glibc gegen `libm`), Positionen um höchstens 2,2 mm. In der `simplan`-Ausgabe (0,1 Mio. km Auflösung) ist das unsichtbar.
- **Bewusste kleine Abweichungen der Rust-Fassung:** Der ISO-8601-Parser akzeptiert nur Ziffern (C++ nahm `-1` als Stunde und `nan` als Sekunde an). `simplan` meldet ungültige Zahlen wie `--max-g abc` als Fehler, statt sie wie `atof` als 0 zu lesen. SGEPH liest Little Endian explizit, auch auf Big-Endian-Rechnern. Malformed SGEPH-Daten reservieren keinen Speicher nach ungeprüften Zählern.
- **Fehler als Werte:** Der Planer liefert `Result<Profile, Infeasible>`, die Ephemeriden `Result<StateVector, EphemerisError>`. Die Begründungstexte sind dieselben wie in C++.
- Der Golden-Test schlägt in der CI fehl, wenn die Daten fehlen (`SIM_REQUIRE_GOLDEN`). Lokal wird er weiter übersprungen.

## AP-01 Repo-Gerüst, Zeit, Reiseplaner (1D) `[x]`

- CMake-Projekt, CTest, CI für Linux/macOS/Windows (seit AP-00b Cargo, siehe dort)
- `sim::time`: UTC ↔ TDB (Sekunden seit J2000), Schaltsekundentabelle
- `sim::planner`: Brachistochrone, Brennen–Gleiten–Brennen bei fester Ankunftszeit, Raketengleichung, Reichweite bei Δv-Budget
- CLI `simplan`

**Abnahme:** Alle Zahlen aus Konzept Abschnitt 4.3 und 4.4 werden durch Tests reproduziert. ✔

**Erkenntnis:** Bei fester Ankunftszeit sinkt der Δv-Bedarf monoton mit der Beschleunigung. Das treibstoffärmste Profil innerhalb eines g-Limits ist daher immer „mit dem Limit brennen, dazwischen gleiten“. Der Planer braucht keine Optimierung, nur eine geschlossene Formel. Der echte Zielkonflikt liegt zwischen Treibstoff und g-Belastung – genau das Reisedreieck.

## AP-02 Analytische Ephemeriden `[x]`

- `sim::AnalyticEphemeris` auf Basis der JPL-Näherung „Approximate Positions of the Planets“, Table 1 (gültig 1800–2050)
- Kepler-Löser, Rotation Ekliptik → ICRF-äquatorial, Position und Geschwindigkeit
- Plausibilitätstests mit unabhängig bekannten Ereignissen (Mars-Opposition 2025, Bahnradien)
- Golden-Test-Rahmen (`tools/fetch_horizons.py`, `tests/test_golden.cpp`, seit AP-00b `core/tests/golden.rs`)

**Erkenntnisse:**
- Präzisionsfalle gefunden und behoben: Die Zeit über das Julianische Datum (~2,46·10⁶ Tage) zu rechnen, quantisiert sie auf ~50 µs. Das sind beim Mars ~1 m Positionsrauschen. Jetzt wird direkt aus `et` gerechnet, ein Regressionstest sichert das ab.
- Konzepttabelle 4.3 korrigiert: Erde → Mars (fern) bei 3 g sind 2,6 d, nicht 2,7 d.
- Echte Nahbegegnungen Erde–Mars 2025–2040 liegen zwischen 57 und 101 Mio. km. Im Oktober 2026 sind es ~235 Mio. km.

**Abnahme:** Plausibilitätstests grün. ✔ Golden-Daten `tests/golden/horizons_planets.csv` erzeugt und eingecheckt (28.11.2026, 2000–2050, Schritt 73 d, 2008 Zeilen). ✔ Golden-Test grün ✔, nachdem Jojo am 28.11.2026 die Toleranzen für Jupiter und Saturn angehoben hat (Option a, siehe unten).

**Golden-Test-Befund (28.11.2026):** Schlechteste heliozentrische Richtungsabweichung je Körper gegen Horizons, dazu die Toleranz im Test und JPLs eigener Nennfehler für Table 1 (heliozentrische Länge λ):

| Körper | Abweichung | Toleranz (alt) | JPL-Nennfehler λ | Zeilen über alter Toleranz |
|---|---|---|---|---|
| Merkur | 0,0067° | 0,02° | 15″ | 0 |
| Venus | 0,0075° | 0,02° | 20″ | 0 |
| Erde-Mond-Schwerpunkt | 0,0062° | 0,02° | 20″ | 0 |
| Mars | 0,0274° | 0,03° | 40″ | 0 |
| Jupiter | **0,1434°** (516″) | 0,10° (360″) | 400″ (0,111°) | 17, alle 2046–2049 |
| Saturn | **0,1552°** (558″) | 0,15° (540″) | 600″ (0,167°) | 14, alle 2005–2008 |
| Uranus | 0,0314° | 0,10° | 50″ | 0 |
| Neptun | 0,0161° | 0,05° | 10″ | 0 |

- Der Code ist nicht die Ursache: Eine unabhängige Python-Nachrechnung direkt aus den Table-1-Elementen der JPL-Seite liefert dieselben Werte auf vier Stellen.
- Die Toleranzen für Jupiter und Saturn sind enger als JPLs eigener Nennfehler. Saturn liegt innerhalb des Nennfehlers, Jupiter überschreitet ihn am Rand der Gültigkeit (2046–2049) um rund 30 %.
- Im Spielzeitraum 2026–2031 liegen Jupiter bei höchstens 0,043° und Saturn bei 0,074°, also innerhalb der Toleranzen.
- Nebenbefund: Neptun passt gegen den Schwerpunkt des Sonnensystems (`500@0`) viel besser (11″) als gegen die Sonne (58″). Die äußeren Elemente sind offenbar eher baryzentrisch angepasst, die inneren heliozentrisch. Für Jupiter und Saturn ändert das nichts Wesentliches.
- Optionen waren: (a) Toleranzen anheben, (b) Test auf den Spielzeitraum begrenzen, (c) Test rot lassen bis AP-03.
- **Beschlossen (Jojo, 28.11.2026): Option a.** Neue Richtungstoleranzen: Jupiter 0,15° (vorher 0,10°), Saturn 0,17° (vorher 0,15°, entspricht etwa dem Nennfehler von 600″). Alle übrigen Toleranzen bleiben. Der Testkommentar in `tests/test_golden.cpp` nennt jetzt die richtigen JPL-Nennfehler. Der alte Kommentar sprach von „~10 Bogenminuten von der Erde aus“, JPL gibt die Werte aber heliozentrisch an.

## AP-03 Genaue Ephemeriden aus SPICE `[ ]`

- `tools/build_ephemeris.py` mit `spiceypy` gegen `de440s.bsp` ausführen und `data/planets.sgeph` erzeugen (Format: `docs/FORMATE.md`, Leser existiert bereits)
- `ChebyshevEphemeris` implementiert das Interface `Ephemeris`
- Monde: Erdmond, Phobos/Deimos, galileische Monde, Titan über die Satelliten-Kernels (Größe beachten, nur benötigte Zeiträume, z. B. 2020–2060)
- Golden-Test mit enger Toleranz (< 1 km für Planeten)
- 🆕 Der Erdmond hat Vorrang (Start-Revier Erde–Mond, Konzept 2.4)
- Umsetzung im Rust-Kern, also nach AP-00b
- 🆕 Seit 28.11.2026 (E-015) erst nach AP-07a/b. Für Karte und Planer reichen die analytischen Ephemeriden: Im Spielzeitraum 2026–2031 liegen alle Planeten unter 0,08° (Befund AP-02).

**Abnahme:** Golden-Test gegen Horizons mit < 1 km Abweichung für Planeten und < 10 km für Monde. Dateigröße für 2020–2060 dokumentiert.

## AP-04 Integrator und Abfangproblem `[ ]`

- Dormand-Prince (RK45, adaptiv) für ein Testpartikel im Gravitationsfeld aller Körper plus Schub
- Abfangplanung: Startort jetzt, Zielort zur Ankunftszeit, inkl. Angleichen der Bahngeschwindigkeit des Ziels
- Verfeinerung per Shooting-Methode, sodass das integrierte Schiff am Haltepunkt (z. B. 500 km vor dem Ziel, Relativgeschwindigkeit ≈ 0) ankommt
- 🆕 Zusätzlicher Testfall im Revier: Erde → Mond, wo die Gravitation so groß ist wie der Schub
- 🆕 Ersetzt die Vereinfachung „Gravitation vernachlässigt“ aus AP-12a (E-018)

**Abnahme:** Erde → Mars mit Ankunft in 72 h endet im Integrator innerhalb von 1.000 km und 1 m/s vom geplanten Haltepunkt. Determinismus-Test: zweimal integriert → bitgleich.

## AP-05 Reiseereignisse und Standing Orders (Kern) `[ ]`

- `events`: geseedete Ereignis-Priority-Queue (Wende, Ankunft, Nachrichteneingang mit Lichtlaufzeit, Systemausfall, Begegnung)
- `rules`: minimale Regel-Engine für Standing Orders (Reserven, Weckkriterien, Default-Reaktionen)
- Jedes Ereignis hat eine sichere Default-Reaktion (Designregel 1)
- 🆕 Ereignisprotokoll als Wahrheit: Zustand entsteht durch Wiederabspielen (Konzept 8.7)
- 🆕 `report`: Morgenbericht als strukturierte Daten aus dem Protokoll (Konzept 6.3)
- 🆕 Eine erste, einfache Fassung von Protokoll, Ereignis und Morgenbericht entsteht in AP-12b und AP-12d (E-018). AP-05 baut sie aus.

**Abnahme:** Eine 20-h-Reise ohne Spielereingriff endet bei 1.000 zufälligen Seeds immer sicher. Gleicher Seed → identisches Ereignisprotokoll.

## AP-05b Zeitraffer-Labor `[ ]` 🆕 (parallel zu AP-06 möglich)

- `lab/`: spielt Reisen im Zeitraffer durch, mit Bots für drei Spielerprofile (schaut zweimal täglich, schaut nie, Vielspieler)
- Bericht je Lauf: Ereignisse pro Tag, längste Leerlaufstrecke, Benachrichtigungen pro Tag, Anteil sicherer Ausgänge, Verbrauch von Reaktionsmasse, Crew-Belastung
- Läuft in der CI und als nächtlicher Langlauf

**Abnahme:** 10.000 Reisen laufen in unter einer Minute. Der Bericht entsteht als Datei im PR. Eine absichtlich eingebaute Regelverletzung (Frist unter einer Stunde) wird gemeldet.

## AP-06a Kern als WASM für Web und Node `[x]` 🆕 (E-015, umgesetzt am 28.11.2026)

- `[x]` Schlanke API (`planArrival`, `bodyState`, `utcToEt`, dazu `etToUtc` und der Determinismus-Fingerabdruck) im Bindungs-Crate `bindings/sim-ffi` als WASM-Paket für Browser und Node. Einheiten SI, im Feldnamen genannt (`distanceM`, `burnTimeS`, `deltaVMPerS` …), Zeiten als `et`.
- `[x]` Schnittstelle als UniFFI-Annotationen. Die WASM-Ausgabe von `uniffi-bindgen-react-native` trägt (Variante `wasm2`, Version 0.31.0-8), AP-06b übernimmt das Crate für iOS (E-016). Kein `wasm-bindgen` nötig.
- `[x]` Kern zuerst: Die Reiseplanung (Strecke, Lichtlaufzeit, empfohlenes Profil, Reisedreieck), bisher in `simplan`, ist jetzt das Kernmodul `sim::trip` mit 6 neuen Tests gegen eine feste Test-Ephemeride. Das Determinismus-Szenario ist von den Tests nach `sim::determinism` umgezogen, damit Node und später iOS es aufrufen können. `simplan` rechnet über `sim::trip`, die Ausgabe ist unverändert (Vergleichsskript gegen C++: 25 von 25 gleich). Der Kern hängt weiter nur an `libm`.
- `[x]` Node-Testskript `bindings/sim-ffi/js/test/core.test.ts` (21 Tests): 16 Konzept-Fälle aus 4.3 und 4.4, dieselben wie in `tools/compare_simplan.sh`, ergeben aus WASM byte-gleich dieselbe Ausgabe wie das native `simplan`. Der Fingerabdruck aus WASM gleicht der nativen Referenz. Dazu kommen Prüfungen der API und der Fehlerfälle.
- `[x]` CI-Job `wasm` (Linux, bei jedem Push): baut das Paket, führt den Node-Test aus und lädt das Paket als Artefakt `sim-wasm` hoch.

**Abnahme:** Das Node-Testskript liefert für die Konzept-Beispiele dieselben Zahlen wie `simplan`. ✔ Die CI baut das WASM-Paket. ✔

**Erkenntnisse:**
- **Fehler im Werkzeug gefunden:** Ein direkt zurückgegebener `u64` kommt in JavaScript als vorzeichenbehafteter BigInt an. Der Fingerabdruck geht deshalb als Text über die Schnittstelle. Bis zur Behebung gibt es keine `u64`-Rückgabewerte an der Schnittstelle (E-016).
- **Rundung beim Formatieren:** Rust rundet bei `{:.2}` einen exakten Gleichstand zur geraden Ziffer (2,625 d wird „2.62 d“), JavaScripts `toFixed` rundet auf („2.63 d“). Die Zahlen sind gleich, nur die Anzeige weicht ab. Der Test-Formatierer rundet wie Rust. Für AP-07a heißt das: Wo Handy und CLI dieselbe Anzeige zeigen sollen, braucht die App diese Rundung, oder der Kern liefert den formatierten Text.
- `wasm2` läuft nicht unter Hermes (kein WebAssembly). Für Expo Web (AP-07a) passt es, für die native App gilt AP-06b mit JSI. Das Werkzeug bietet dafür auch `jsi2` an, einen generischen JSI-Player ohne erzeugten C++-Code. Das ist in AP-06b zu prüfen.
- Das WASM-Modul ist 237 kB groß (Release, unkomprimiert). Die Kommandozeile `ubrn` wird beim ersten Aufruf aus den npm-Quellen gebaut, das dauert etwa eine Minute.

## AP-06b Kern-Anbindung nativ (iOS/Android) `[ ]` (vormals Teil von AP-06)

- Schlanke API (`planArrival`, `bodyState`, `utcToEt`). Der ursprünglich geplante Emscripten-Build des C++-Kerns entfällt mit dem Rust-Kern.
- 🆕 Mit E-008 und E-010 (beschlossen): Schnittstelle einmal mit UniFFI beschreiben, daraus Turbo-Modul für iOS/Android und WASM-Anbindung für Web und Node erzeugen. Ersetzt das am 12.11. vorgeschlagene AP-06b (Nitro-Modul).
- Determinismus-Vergleich nativ ↔ WASM ↔ iOS auf festen Szenarien (Abweichungen dokumentieren)

**Abnahme:** Dieselben Zahlen wie `simplan` im Development Build auf dem iPhone.

## AP-07 Companion-App, Version 0 `[ ]`

🆕 Seit 28.11.2026 (E-015) in zwei Schritten:
- **AP-07a Web-Version** `[x]` umgesetzt am 28.11.2026, 🧑 Abnahme durch Jojo offen: Karte und Reiseplaner als Expo-App mit Web-Export, Kern über AP-06a. Jeder PR bekommt über EAS Hosting einen Vorschau-Link, den Jojo am Handy öffnet. Voraussetzung: Expo-Konto, `EXPO_TOKEN` als GitHub-Secret. Ohne Benachrichtigungen und Widget. *Abnahme:* 🧑 Jojo öffnet den Vorschau-Link am iPhone, plant eine Reise „Ankunft morgen 19:30“ und sieht die Position auf der Karte plausibel zur Uhrzeit.
  - `[x]` Expo SDK 58.1 (React Native 0.88, Expo Router, TypeScript) unter `app/`, dunkles Design, mobil zuerst. Web-Export als Einzelseite (`web.output: single`). Expo-Projekt `@joseidevs-team/spacegame` in `app/app.json` (das Projekt gehört dem Team `joseidevs-team`, nicht dem persönlichen Konto `joseidev`, sonst bricht `eas deploy` ab).
  - `[x]` Der Kern kommt als WASM-Paket aus `bindings/sim-ffi` (`npm run sync-core` kopiert TypeScript und `sim_ffi.wasm`). Einziger Zugang ist `app/src/core`. Die App rechnet keine Physik. Sie rechnet nur Darstellung: Wurzelskalierung der Karte, Umrechnung des g-Reglers in m/s² und Formatierung.
  - `[x]` Kern zuerst: `sim::distance_between` und `sim::state_ecliptic` für die Karte, in den Bindungen `bodyDistance` und `bodyStateEcliptic`. Unmögliche Reisen liefern ihre Begründung als Zahlen (`Infeasibility`, E-017).
  - `[x]` Karte: Sonne bis Saturn mit den Positionen von jetzt (alle 10 s neu), Blick von Norden auf die Ekliptik, Abstand zur Sonne wurzelskaliert. Antippen zeigt Name, Entfernung zur Erde und zur Sonne.
  - `[x]` Planer: Start und Ziel (Merkur bis Neptun), Ankunft als Datum und Uhrzeit (Standard: morgen 19:30), g-Regler von 0,1 bis 6 g. Live-Anzeige von Reisedauer, Strecke, Lichtlaufzeit, Δv, Brenndauer je Phase, Gleitphase, Spitzengeschwindigkeit, Massenverhältnis und Reaktionsmasse, dazu das Reisedreieck. Unmögliche Wünsche zeigen die Begründung auf Deutsch und die schnellste mögliche Reisedauer. Abflug ist immer „jetzt“, die Abgasgeschwindigkeit ist fest 2.000 km/s (wie `simplan`).
  - `[x]` Tests (`npm test` in `app/`, 10 Tests): Anbindung gegen das echte WASM-Modul in Node, verglichen mit unabhängigen Formeln und veröffentlichten Werten (Mars-Nahbegegnung 2027), dazu die deutsche Formatierung. Typprüfung mit `tsc`.
  - `[x]` Oberfläche im Browser geprüft: Playwright mit Chromium im iPhone-15-Format gegen den Web-Export. Karte, Antippen, Planer, unmögliche Reise, Datumsfeld und Regler funktionieren, ohne Konsolenfehler.
  - `[x]` CI-Job `app`: übernimmt das WASM-Paket aus dem Job `wasm`, prüft Typen und Tests, exportiert mit `expo export -p web` und veröffentlicht mit `eas deploy`. Bei PRs auf `main` als Vorschau mit Link als PR-Kommentar, bei Push auf `main` als Produktion (spacegame.expo.app).
  - **Erkenntnisse:** Die Standardreise „Erde → Mars, Ankunft morgen 19:30“ ist Ende November 2026 bei 1 g unmöglich. Der Mars ist ~180 Mio. km entfernt, dafür bräuchte es ~7,4 g. Mit Ankunft in 5 Tagen geht es mit 1 g (Δv ~935 km/s). Die 20-h-Reisen aus Konzept 4.3 gehen erst zur Opposition im Februar 2027, und auch dann nur mit ~8 g (101 statt 78 Mio. km). In der Cloud-Umgebung ist `api.expo.dev` gesperrt, `npx expo install` braucht dort `EXPO_OFFLINE=1` (die Versionen kommen dann aus dem installierten `expo`-Paket). Deployen kann nur die CI.
- **AP-07b Native App:** derselbe Code als Development Build über TestFlight, mit AP-06b, Benachrichtigungen, Widget und Morgenbericht. Voraussetzung: Apple Developer Program. Abnahme wie unten.


- 2D-Karte des aktuellen Sonnensystems (echte Positionen von heute), Schiff, Route
- Reiseplaner mit **Ankunftszeit als Eingabe** und Schieberegler für das g-Limit, Live-Anzeige von Δv, Reaktionsmasse, Brenndauer und Gleitphase
- Lokale Benachrichtigungen für Wende und Ankunft
- 🆕 Als Expo-App (E-010), mit Home-Bildschirm-Widget (ETA) und Morgenbericht als Text
- 🆕 Karte und Bahn kommen als Anzeige-Modell aus dem Kern (bei Bestätigung von E-013)

**Abnahme:** 🧑 Du planst auf dem Handy eine Reise „Ankunft morgen 19:30“, bekommst die Wende als Benachrichtigung, liest am Morgen den Bericht, und die Karte zeigt die Position plausibel zur Uhrzeit.

## AP-12 Vertikalschnitt „Erste Reise“ `[ ]` 🆕 🧑 (E-018, beschlossen am 28.11.2026)

**Ziel:** aus dem Rechner ein erstes Spiel machen. Ein dünner Schnitt durch Kern und App im Revier Erde–Mond. Er nimmt einfache Fassungen von AP-04, AP-05, AP-07 und AP-09 vorweg. Testfrage: *Nimmt Jojo abends einen Auftrag an und schaut morgens freiwillig nach?*

**Vereinfachungen in v0 (bewusst, im Code und in der App vermerkt):**
- Gravitation vernachlässigt: geradlinige Brennen–Gleiten–Brennen-Profile zum Zielort zur Ankunftszeit. Das Angleichen der Bahngeschwindigkeit (einige km/s) ist vernachlässigt. AP-04 ersetzt das.
- Einfaches Crew-Modell: Jede Person hat eine Komfort-g-Grenze. Darüber steigt eine sichtbare Belastung, in v0 ohne Verletzungen. Das ausführliche Modell bleibt in Konzept §13.
- Orte und Namen sind vorläufig, Jojo tauscht sie aus. Das Schiff benennt der Spieler.

### AP-12a Revier Erde–Mond (Kern) `[x]` (umgesetzt am 28.11.2026, E-019)
- Mondbahn analytisch nach Meeus, *Astronomical Algorithms*, Kap. 47 (Genauigkeit etwa 10″), geozentrisch. Golden-Test gegen Horizons (Mond relativ zur Erde).
- Lokaler Rahmen „Revier Erde“: geozentrisch, äquatorial, ICRF/J2000, ausdrücklich benannt.
- Orte im Revier, Positionen und Geschwindigkeiten aus dem Kern, Namen vorläufig: **Station Hochwacht** (Erdorbit, 400 km), **Werft Ankerring** (geostationär), **Depot Waage** (Lagrange-Punkt L1 zwischen Erde und Mond), **Station Selene** (niedriger Mondorbit, 100 km).
- `voyage`: Reise von Ort A zu Ort B mit Abflugzeit und Profil. „Wo ist mein Schiff jetzt?“ liefert Position, Geschwindigkeit und Phase (angedockt, Brennen, Gleiten, Wende, Bremsen, angekommen).
- **Abnahme:** Golden-Test Mond grün. Für Hochwacht → Selene bei 0,1 g stimmt die Dauer mit der unabhängig nachgerechneten Brachistochrone überein. Position zu jedem Zeitpunkt deterministisch.

Umsetzung:
- `[x]` `sim::moon`: 60 + 60 Terme aus Meeus' Tabellen 47.A und 47.B, Präzession der Ekliptik nach Meeus 21.5 auf J2000. Das Rechenbeispiel 47.a des Buchs stimmt auf alle angegebenen Stellen. `tools/fetch_horizons.py --only moon` lädt `tests/golden/horizons_moon.csv` (301 @399, 2024–2034, Schritt 61 h, 1.438 Zeilen). ✔ Golden-Test grün: höchstens 10,9″ Länge, 4,5″ Breite, 10,2 km Entfernung, 0,14 m/s Geschwindigkeit. Toleranzen 12″, 5″, 20 km, 0,3 m/s, aus Meeus' Angabe begründet (siehe `core/tests/golden_moon.rs`).
- `[x]` `sim::region`: Rahmen „Revier Erde“ (`EarthRegionState`), Umrechnung zum heliozentrischen Rahmen über den Erdmittelpunkt (Schwerpunkt minus Mondanteil).
- `[x]` `sim::places`: Hochwacht, Ankerring, Waage, Selene mit Position und Geschwindigkeit. Bahnlagen und Begründung in E-019. Tests prüfen Bahnradius, Geschwindigkeit, Bahnneigung, Umlaufzeit, Erdrotationswinkel (280,46° zu J2000) und das Kräftegleichgewicht am L1.
- `[x]` `sim::voyage`: `plan_voyage` (feste Ankunft, Brennen mit der g-Grenze) und `plan_fastest_voyage` (Brachistochrone zum bewegten Ziel, Fixpunkt-Iteration). `Voyage::ship_at(t)` liefert Position, Geschwindigkeit, Phase und Phasengrenzen. Die Wende belegt die letzten 5 Minuten der Gleitphase. Gravitation und das Angleichen der Bahngeschwindigkeit sind vernachlässigt, das steht im Modul und an den Funktionen.
- `[x]` ✔ Hochwacht → Selene bei 0,1 g dauert 11,0 h (Abflug 01.12.2026 18:00 UTC). Das stimmt mit 2·√(d/a) aus den Ortszuständen auf 10⁻¹¹ überein, die Grenze setzt die Zeitauflösung von `et`. ✔ Phasenwechsel, Stetigkeit und Geschwindigkeit als Ableitung sind getestet. ✔ Determinismus: Das Referenzszenario enthält jetzt Mond, Orte und eine Reise. Der Fingerabdruck ist neu gesetzt, er ist in Debug und Release gleich und gleich in WASM (Node-Test). macOS und Windows prüft die CI.
- `[x]` Über `sim-ffi` für die App: `moonState`, `placeState`, `planVoyage` (feste Ankunft oder schnellste Reise, unmögliche Wünsche mit Gründen als Zahlen) und `shipAt` (Phase, Zustand, Phasengrenzen). Dazu 3 neue Node-Tests. Die App ist unverändert, sie kommt in AP-12c.

**Erkenntnisse:**
- Reisedauern im Revier (schnellste Reise, Abflug 01.12.2026 18:00 UTC):

  | Strecke | 0,1 g | 0,3 g | 1 g | Δv bei 0,1 g |
  |---|---|---|---|---|
  | Hochwacht → Ankerring (~43.000 km) | 3,8 h | 2,1 h | 1,2 h | 13 km/s |
  | Waage → Selene (~59.000 km) | 4,4 h | 2,5 h | 1,4 h | 15 km/s |
  | Hochwacht → Waage (~326.000 km) | 10,1 h | 5,9 h | 3,2 h | 36 km/s |
  | Hochwacht → Selene (~384.000 km) | 11,0 h | 6,4 h | 3,5 h | 39 km/s |

  Mit 0,1 g sind Erde–Mond-Reisen genau Nachtreisen. Die Zahlen passen zur Tabelle in Konzept 2.4 (Erde → Mond bei 1 g: 3,5 h).
- Vernachlässigtes Angleichen der Bahngeschwindigkeit: Bei kurzen Sprüngen ist es nicht klein. Hochwacht (7,7 km/s) → Ankerring (3,1 km/s) braucht bei 0,1 g 13 km/s Δv. Das Angleichen käme mit etwa 5 km/s dazu, also gut ein Drittel. Bei Erde–Mond (39 km/s) ist es weniger als ein Zehntel. AP-04 muss das ersetzen, bevor Treibstoff knapp wird.
- Zwei numerische Fallen gefunden: (1) Am Brachistochronen-Grenzfall ist die Brenndauer (T − √(T² − 4d/a))/2 schlecht konditioniert, 10⁻¹² Rundung macht 10⁻⁶ relativ. Die schnellste Reise rechnet deshalb direkt mit der Brachistochronen-Formel. (2) `et` um 8,5·10⁸ s löst nur ~1,2·10⁻⁷ s auf. Dauern als Differenz zweier Zeitpunkte sind deshalb nur auf etwa 3·10⁻¹² relativ genau.
- Meeus' Reihe hat in der Länge einen mittleren Versatz von −1,5″ gegen Horizons und keine dominante Einzelperiode. Ein Tippfehler in den Tabellen würde als starke Einzelperiode auffallen.

### AP-12b Schiff, Crew, Aufträge (Kern) `[ ]`
- Schiff: Name, Trockenmasse, Fracht, Reaktionsmasse, Abgasgeschwindigkeit (Startwert 2.000 km/s)
- Crew: drei Personen mit Rolle, Komfort-g und Höchst-g. Die niedrigste Komfortgrenze bestimmt das Standardprofil.
- Aufträge: geseedeter Generator für 2–3 Angebote je Ort (Fracht oder Passagiere, Ziel, Masse, Frist, Lohn)
- Drei Angebote aus dem Reisedreieck: *schnell*, *sparsam*, *schonend*, jeweils mit Ankunft, Δv, Reaktionsmasse, Crew-Belastung und Kosten. Ist ein Angebot unmöglich, liefert der Kern den Grund als Zahlen (E-017).
- Spielzustand als Ereignisprotokoll: Befehle (Auftrag annehmen, ablegen) und Zeit ergeben den Zustand (Konzept 8.7). Einfaches Guthaben.
- **Abnahme:** Gleiches Protokoll und gleicher Seed → gleicher Zustand. Jede angenommene Reise endet ohne Eingriff sicher am Ziel (Designregel 1).

### AP-12c Brücke und laufende Reise (App) `[ ]`
- Ansicht Brücke: Schiff, Ort, Crew, Guthaben, Auftragsbrett, die drei Angebote, Ablegen
- Revierkarte Erde–Mond mit Orten und dem Schiff in Echtzeit, Countdown zu Wende und Ankunft, bei Ankunft Lohn und neue Aufträge
- Spielstand als Protokoll im Browser gespeichert, Zustand rechnet der Kern
- Die bisherige Sonnensystemkarte bleibt als zweite Ansicht.
- **Abnahme:** 🧑 Jojo nimmt am iPhone einen Auftrag an, schließt die App, öffnet sie Stunden später, und das Schiff steht plausibel auf der Strecke.

### AP-12d Ereignis und Morgenbericht `[ ]`
- Ein Ereignis unterwegs mit echter Abwägung, Entscheidungsfenster in Stunden und sicherem Standard (Designregeln 1–3), aus dem Kern geseedet
- Morgenbericht als Text aus dem Protokoll: Position, was geschah, was entschieden wurde, was offen ist, ein Satz zur Crew. Der Kern liefert Daten, die App formuliert (E-017).
- **Abnahme:** 🧑 Jojo liest nach einer Nachtreise den Bericht und findet ihn lesenswert.

## AP-08 Spielstand und Synchronisation `[ ]`

- Cloud-Save mit Event-Log, eindeutigen Befehls-IDs und Zustandsversionen (Konzept 8.7)
- Plattform-Entscheidung 🧑: Akteur pro Schiff auf Durable Objects (Empfehlung E-011), kleiner Rust-Server auf VPS oder zunächst Datei-Sync
- 🆕 Für den Spaß-Test nicht zwingend. Kann hinter AP-10 rücken, solange nur das Handy spielt.

**Abnahme:** Derselbe Befehl zweimal gesendet wird einmal ausgeführt. Zwei Geräte mit veraltetem Stand bekommen einen Konflikt statt eines stillen Überschreibens.

## AP-09 Erste Ereignisse und Sensor-Grundlage `[ ]`

- NPC-Verkehr mit Transpondern, Regel „brennende Schiffe sind sichtbar“
- 5–10 handgeschriebene Ereignisse mit echten Abwägungen (Konzept 3.3), eines davon ein Piratenkontakt
- Lichtlaufzeit für alle Nachrichten
- 🆕 Ereignisse als Dateien mit Schema unter `content/events/`
- 🆕 Das erste Ereignis entsteht in AP-12d (E-018)

**Abnahme:** 🧑 Inhaltliche Durchsicht der Ereignisse.

## AP-09b Ereignis-Linter `[ ]` 🆕

- Prüft jede Ereignisdatei gegen die Designregeln: mindestens zwei echte Optionen, sicherer Default, Entscheidungsfenster in Stunden, kein Zwang, Lichtlaufzeit berücksichtigt
- Persona-Lektorat als optionaler Schritt: Ein Modell liest Ereignisketten aus dem Labor aus Sicht dreier Spielertypen und markiert Pflichtgefühl

**Abnahme:** Der Linter läuft in der CI. Drei absichtlich fehlerhafte Beispielereignisse werden mit verständlicher Begründung abgelehnt.

## AP-10 Spaß-Test `[ ]` 🧑

- 5–10 Testspieler, je mindestens drei Reisen über mehrere Tage
- Messen: Wie oft wird die App ohne Benachrichtigung geöffnet? Welche Ereignisse werden als Pflicht empfunden?
- 🆕 Zusätzlich: Wird der Morgenbericht gelesen? Erzählt jemand ungefragt von seiner Reise (Erfolgskriterium 4)?
- 🆕 Messung über eine minimale, freiwillige Nutzungsstatistik in der Test-App

**Abnahme:** Entscheidung, ob der Kern-Loop trägt. Zusammen mit AP-11: Engine-Entscheidung für Stufe 2.

## AP-11 Andockprobe (Graybox) `[ ]` 🆕 🧑 (parallel ab AP-04, braucht den Heim-Runner mit GPU)

- Godot-Projekt mit Kern-Anbindung, ein Schiff als Quader mit Steuerdüsen, eine Station als Quader mit Andockring, echte Erde und echter Mond als Kugeln mit NASA-Texturen
- Andocken von Hand mit Relativanzeige, Wendemanöver, Brennstart, Übergabe an den Autopiloten
- Szenario-Runner (`godot --headless --scenario=dock_test`) und erste Screenshot-Schleife
- Handy als zweites Display im Heimnetz (Kopplung per QR-Code), sofern AP-07 steht

**Abnahme:** 🧑 Du dockst dreimal hintereinander an und willst es ein viertes Mal tun. Der Szenario-Runner fliegt dasselbe Manöver skriptgesteuert und besteht in der CI. Danach: Godot bestätigen oder UE5 prüfen.
