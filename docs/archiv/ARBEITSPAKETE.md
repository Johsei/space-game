# Erledigte Arbeitspakete der Stufe 1

*Archiv. Beschreibt, was wann wie gebaut wurde. Was heute gilt, steht im Code, im Konzept und in `docs/entscheidungen/`. Offene Pakete und offene Abnahmen: `docs/STUFE-1.md`. Neue erledigte Pakete unten anfügen.*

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

## AP-04 Integrator und Abfangproblem `[x]` (22.12.2026, E-023)

- `[x]` Dormand-Prince (RK45, adaptiv) für ein Testpartikel im Gravitationsfeld aller Körper plus Schub
- `[x]` Abfangplanung: Startort jetzt, Zielort zur Ankunftszeit, inkl. Angleichen der Bahngeschwindigkeit des Ziels
- `[x]` Verfeinerung per Shooting-Methode, sodass das integrierte Schiff am Haltepunkt (z. B. 500 km vor dem Ziel, Relativgeschwindigkeit ≈ 0) ankommt
- `[x]` 🆕 Zusätzlicher Testfall im Revier: Erde → Mond, wo die Gravitation so groß ist wie der Schub
- `[x]` 🆕 Ersetzt die Vereinfachung „Gravitation vernachlässigt“ aus AP-12a (E-018)

**Abnahme:** Erde → Mars mit Ankunft in 72 h endet im Integrator innerhalb von 1.000 km und 1 m/s vom geplanten Haltepunkt. Determinismus-Test: zweimal integriert → bitgleich. ✔ (`core/tests/flight.rs`)

**Erkenntnisse:**
- **Aufbau:** `sim::flight` (Integrator, Schwerefelder, Shooting nach Broyden mit Newton als Rückfall) und `sim::voyage` (Suche nach Zündung und Ankunft im Revier). `sim::trip::fly_trip` fliegt Planetenreisen. Der Haltepunkt liegt 500 km über dem Ziel oder dort, wo dessen Schwerkraft höchstens halb so stark ist wie der Schub.
- **Schwacher Schub in tiefer Bahn:** Bei 0,15 g ist die Erde an der Hochwacht sechsmal so stark wie das Triebwerk. Ein gerader Brennvorgang schlägt dort ein. Das Schiff steigt deshalb erst tangential, bis die Schwerkraft unter den halben Schub fällt. Der Abstieg ist derselbe Weg rückwärts.
- **Zündung und Ankunft liegen auf vollen 10 Minuten.** So ändert sich ein Angebot nicht, während man es liest.
- **Der Mond als Prüfkörper:** Der Integrator trägt den echten Mond sechs Tage weit und trifft Horizons auf 15 km.
- **Reisezeiten:** nach Selene schonend 10,2 h statt 9,2 h, nach Ankerring 5,3 h statt 3 h. Auf kurzen Strecken ist „Schonend“ manchmal auch die sparsamste Reise, dann sind beide Angebote gleich.
- **Rechenzeit:** eine Reise kostet einige Millisekunden. Die App fragt deshalb ein `GameSession`-Objekt, das den Spielstand einmal öffnet, statt jede Sekunde alles nachzurechnen. Tests des Kerns laufen optimiert (`Cargo.toml`), sonst dauern sie Minuten.
- **Alte Spielstände** (Version 1) passen nicht mehr zu den neuen Bahnen. Die App übernimmt nur den Schiffsnamen.

## AP-05 Reiseereignisse und Standing Orders (Kern) `[x]` (E-025)

- `events`: geseedete Ereignis-Priority-Queue (Wende, Ankunft, Nachrichteneingang mit Lichtlaufzeit, Systemausfall, Begegnung)
- `rules`: minimale Regel-Engine für Standing Orders (Reserven, Weckkriterien, Default-Reaktionen)
- Jedes Ereignis hat eine sichere Default-Reaktion (Designregel 1)
- 🆕 Ereignisprotokoll als Wahrheit: Zustand entsteht durch Wiederabspielen (Konzept 8.7)
- 🆕 `report`: Morgenbericht als strukturierte Daten aus dem Protokoll (Konzept 6.3)
- 🆕 Eine erste, einfache Fassung von Protokoll, Ereignis und Morgenbericht entsteht in AP-12b und AP-12d (E-018). AP-05 baut sie aus.

**Abnahme:** Eine 20-h-Reise ohne Spielereingriff endet bei 1.000 zufälligen Seeds immer sicher ✔. Gleicher Seed → identisches Ereignisprotokoll ✔ (`core/tests/events.rs`).

**Umgesetzt:** ein Ereignis je angefangene 7 Stunden Reise (keines unter 3 Stunden, höchstens vier). Folgen können später eintreffen als die Entscheidung. Statt einer Priority-Queue sortiert `advance` die wenigen Termine einer Reise nach Zeit.

**Vereinfachungen:** Kein Ereignis ändert die Bahn. Die Regel-Engine kennt nur drei Reaktionen je Kategorie und zwei Grenzen, keine Weckkriterien.

## AP-05b Zeitraffer-Labor `[x]` 🆕 (parallel zu AP-06 möglich)

- `lab/`: spielt Reisen im Zeitraffer durch, mit Bots für drei Spielerprofile (schaut zweimal täglich, schaut nie, Vielspieler)
- Bericht je Lauf: Ereignisse pro Tag, längste Leerlaufstrecke, Benachrichtigungen pro Tag, Anteil sicherer Ausgänge, Verbrauch von Reaktionsmasse, Crew-Belastung
- Läuft in der CI und als nächtlicher Langlauf

**Abnahme:** 10.000 Reisen laufen in unter einer Minute. Der Bericht entsteht als Datei im PR. Eine absichtlich eingebaute Regelverletzung (Frist unter einer Stunde) wird gemeldet. Alles erfüllt ✔ (25 s). Der Bericht steht auf der Seite des CI-Laufs und hängt dort als Datei an, nicht im PR. Der nächtliche Langlauf fehlt noch.

**Befund:** Reisen im Revier dauern im Mittel etwa 8 Stunden. Ein Spieler, der nur um 7 und 20 Uhr schaut, trifft die meisten Fragen nicht rechtzeitig, dann gilt der sichere Standard. Längere Fenster ändern daran wenig. Es hilft eine Erinnerung (Kalender, AP-14), später Mitteilungen (AP-08) und der Regisseur mit Spielfenstern (Stufe 2).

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

## AP-12 Vertikalschnitt „Erste Reise“ `[x]` 🆕 🧑 (E-018, beschlossen am 28.11.2026, umgesetzt am 22.12.2026)

**Ziel:** aus dem Rechner ein erstes Spiel machen. Ein dünner Schnitt durch Kern und App im Revier Erde–Mond. Er nimmt einfache Fassungen von AP-04, AP-05, AP-07 und AP-09 vorweg. Testfrage: *Nimmt Jojo abends einen Auftrag an und schaut morgens freiwillig nach?*

**Vereinfachungen in v0 (bewusst, im Code und in der App vermerkt):**
- Gravitation vernachlässigt: geradlinige Brennen–Gleiten–Brennen-Profile zum Zielort zur Ankunftszeit. Das Angleichen der Bahngeschwindigkeit (einige km/s) ist vernachlässigt. AP-04 ersetzt das.
- Einfaches Crew-Modell: Jede Person hat eine Komfort-g-Grenze. Darüber steigt eine sichtbare Belastung, in v0 ohne Verletzungen. Das ausführliche Modell bleibt in Konzept §13.
- Orte und Namen sind vorläufig, Jojo tauscht sie aus. Das Schiff benennt der Spieler.

### AP-12a Revier Erde–Mond (Kern) `[x]`
- `[x]` Mondbahn nach Meeus Kap. 47 (`sim::moon`), mit Präzession vom mittleren Äquinoktium des Datums nach J2000 (Meeus 21.5). Beispiel 47.a des Buchs exakt nachgerechnet. Golden-Test gegen Horizons (Mond relativ zum Erdmittelpunkt, 2000–2050, 3044 Zeilen, `tools/fetch_horizons.py --moon`).
- `[x]` Lokaler Rahmen „Revier Erde“ (`sim::region`): geozentrisch, äquatorial, ICRF/J2000.
- `[x]` Orte mit den am 22.12.2026 bestätigten Startwerten: **Hochwacht** (Kreisbahn 400 km, 51,6°), **Ankerring** (geostationär über 10° Ost, Erddrehwinkel nach IERS), **Waage** (L1, γ = 0,1509 aus der Quintik des eingeschränkten Dreikörperproblems), **Selene** (polare Kreisbahn 100 km um den Mond).
- `[x]` `plan_voyage`: schnellste Reise zum bewegten Ziel (frühester Schnittpunkt, Suche mit fester Schrittzahl) oder Ankunft zu fester Zeit. „Wo ist mein Schiff jetzt?“ (`Voyage::fix`) liefert Position, Geschwindigkeit und Phase (angedockt, Brennen, Gleiten, Wende, Bremsen, angekommen).
- **Abnahme:** Golden-Test Mond grün ✔ (höchstens 14,3″ Richtung, 11,3 km Abstand, 0,14 m/s; Toleranz 20″, 15 km, 0,3 m/s). Hochwacht → Selene bei 0,1 g stimmt mit der unabhängig nachgerechneten Brachistochrone überein ✔ (T = √(t_W² + 4 d/a) auf 1 ms, etwa 10,5–11,4 h je nach Mondabstand). Position zu jedem Zeitpunkt deterministisch ✔ (Determinismus-Szenario erweitert).

### AP-12b Schiff, Crew, Aufträge (Kern) `[x]`
- `[x]` Schiff (`sim::game::crew`): Trockenmasse 600 t, Tank 120 t Reaktionsmasse, v_e = 2.000 km/s, 5.000 Cr Startguthaben, Reaktionsmasse 100 Cr/t. Alle Werte vorläufig, als benannte Konstanten.
- `[x]` Crew: Ilka Brandt (Pilotin, Komfort 0,5 g, höchstens 1,5 g), Tomás Reyes (Ingenieur, 0,3 g / 1,0 g), Yuna Sato (Bordärztin aus einem Mondhabitat, 0,15 g / 0,6 g). Belastung in g-Stunden über Komfort, Erholung 0,25 je Stunde. Stufen: wohlauf, angestrengt (ab 0,5), erschöpft (ab 2).
- `[x]` Auftragsbrett (`sim::game::contracts`): geseedet, 2–3 Aufträge je Ort, Fracht (20–150 t) oder Passagiere (4–24), Frist 1,3- bis 3-mal die schonende Reisedauer, Lohn nach Masse, Strecke und Dringlichkeit. Verspätet gibt es den halben Lohn.
- `[x]` Drei Angebote (`sim::game::offers`): *schnell* (früheste Ankunft bei der Höchstgrenze der Crew), *sparsam* (kurz und hart brennen, eine Stunde vor der Frist da), *schonend* (früheste Ankunft bei der niedrigsten Komfortgrenze). Jeweils Ankunft, Δv, Reaktionsmasse, Kosten, Belastung je Person, Frist eingehalten. Unmögliches kommt als Zahlen (E-017).
- `[x]` Spielzustand als Ereignisprotokoll (`sim::game`): Start und Befehle (annehmen, ablegen, entscheiden) ergeben mit der Zeit den Zustand. Zeit allein bewegt Meilensteine, Ereignisse, Ankunft mit Lohn und Nachtanken und ein neues Auftragsbrett.
- **Abnahme:** Gleiches Protokoll und gleicher Seed → gleicher Zustand ✔. Jede angenommene Reise endet ohne Eingriff sicher am Ziel ✔ (Test über 120 Seeds, dazu 30 Spiele mit je drei Reisen hintereinander).

### AP-12c Brücke und laufende Reise (App) `[x]`
- `[x]` Ansicht Brücke (neuer Start-Tab): Schiff, Ort, Crew, Guthaben, Auftragsbrett, die drei Angebote, Ablegen
- `[x]` Revierkarte Erde–Mond mit Orten, Mond und dem Schiff in Echtzeit (wurzelskaliert), Strecke als Linie. Countdown zum nächsten Schritt (Brennschluss, Wende, Bremsbeginn, Entscheidung, Ankunft), Fortschritt, Geschwindigkeit, Schub. Bei Ankunft Lohn und neue Aufträge.
- `[x]` Spielstand als Protokoll im Browser (`localStorage`), Zustand rechnet der Kern (`app/src/core/game.ts`, Format in `docs/FORMATE.md`)
- `[x]` Die bisherige Sonnensystemkarte bleibt als zweite Ansicht, der Planer als dritte.
- **Abnahme:** 🧑 Jojo nimmt am iPhone einen Auftrag an, schließt die App, öffnet sie Stunden später, und das Schiff steht plausibel auf der Strecke. *Offen: Test durch Jojo mit der Vorschau-Version aus dem PR.* Im Browser (Playwright, iPhone-Format) durchgespielt: neues Spiel, Auftrag, Angebote, Ablegen, nach 30 Stunden Pause angedockt mit Lohn und Bericht.

### AP-12d Ereignis und Morgenbericht `[x]`
- `[x]` Ein Ereignis je Reise ab 3 Stunden (`sim::game::events`), geseedet, ausgelöst bei 20–60 % der Strecke, Fenster bis 4 Stunden (mindestens 1,2 h), sicherer Standard. *Kühlmitteldruck fällt:* unterwegs reparieren (Belastung für den Ingenieur) oder Werft bei Ankunft (1.200 Cr, Standard). *Treibender Container:* bergen (3 t Reaktionsmasse, Belastung für die Pilotin, Bergegut 500–3.000 Cr, Wert erst danach bekannt) oder weiterfliegen (Standard). Keine Option ändert die Bahn (v0).
- `[x]` Morgenbericht aus dem Protokoll: Position, was geschah (mit Uhrzeit), was entschieden wurde (auch vom Bordcomputer per Standard), was offen ist, ein Satz zur Crew. Der Kern liefert das Logbuch, die App formuliert (`app/src/game-text.ts`, E-017). Er erscheint, sobald es Ungelesenes gibt, eigene Befehle zählen nicht.
- **Abnahme:** 🧑 Jojo liest nach einer Nachtreise den Bericht und findet ihn lesenswert. *Offen.*

**Erkenntnisse:**
- **Mond:** Meeus hält mit Präzession die angegebenen 10″ fast ein (14″ im schlechtesten Fall). Ohne Präzession wäre der Fehler 2027 rund 0,37°, also 2.500 km.
- **Bewegtes Ziel:** Die einfache Fixpunkt-Iteration T = f(d(T)) konvergiert nicht immer (Ziel in der niedrigen Erdbahn fliegt 7,7 km/s). Deshalb Suche in 2-Minuten-Schritten plus 60 Bisektionsschritte. Das findet die früheste Ankunft und ist deterministisch.
- **Spielgefühl der Zahlen (Januar 2027, Start Hochwacht):** Nach Selene schnell 4,6 h mit 33 t Reaktionsmasse (3.300 Cr), schonend 9,2 h mit 17 t (1.700 Cr), sparsam rund 18 h mit 4,5 t (450 Cr). Nach Waage etwa 10 % kürzer. Nach Ankerring schnell 1,5 h, schonend 3 h. Eine Reise über Nacht ergibt sich von selbst, sparsam lohnt sich bei langer Frist deutlich. Ein Auftrag bringt nach der Formel etwa 2.000–8.000 Cr.
- **Vereinfachung Geschwindigkeit:** Hochwacht fliegt 7,7 km/s, die Reise beginnt und endet in Ruhe im Revier-Rahmen. Bei Hochwacht → Selene mit 0,1 g wären das zusätzlich etwa 25 % Δv. *Erledigt mit AP-04.*
- **Instrumente als Daten (E-013):** Die Revierkarte projiziert in der App (reine Darstellung, wie die Sonnensystemkarte). Mit AP-04 sollte der Kern die Kartenmodelle liefern.
- Das WASM-Modul ist jetzt 348 kB groß (vorher 237 kB).

## AP-13 3D-Ansicht des Sonnensystems `[x]` 🆕 🧑 (Wunsch von Jojo am 22.12.2026, E-021)

**Ziel:** Das Spiel fängt an, cool auszusehen. Eine zoombare, drehbare 3D-Ansicht mit dem echten Stand von jetzt, standardmäßig auf das eigene Schiff gerichtet. Die Sonne leuchtet und beleuchtet die Planeten. Läuft auf dem Handy.

- `[x]` Kern (`sim::scene`): Erde selbst (Schwerpunkt minus μ*·Mond), Mond heliozentrisch, Ausrichtung nach IAU/WGCCRE (Erde mit dem Erddrehwinkel), Radien nach JPL, Bahnlinien als Kepler-Ellipse der oskulierenden Elemente (funktionieren auch nach 2050), Mondbahn über einen siderischen Monat, Orte des Reviers in der Szene, Saturnringe. 10 Tests gegen unabhängige Werte.
- `[x]` Anbindung: `scene_bodies`, `scene_orbit`, `scene_from_region`, `saturn_rings`. Node-Test ergänzt.
- `[x]` App: Tab „Sonnensystem“ in 3D (three.js, E-021). Fokus-Chips (Schiff, Erde, Mond, Sonne, Übersicht, Planeten), Flug zwischen den Zielen, Antippen eines Namens fokussiert. Route und Triebwerksglühen während der Reise. Shader für Erde, Gasriesen, Mars, Venus, Gesteinskörper, Sonne mit Glühen, Ringe mit Planetenschatten.
- `[x]` Landmaske der Erde aus Natural Earth (`tools/make_earth_texture.py`, `app/public/textures/earth-land.png`).
- **Abnahme:** 🧑 Jojo öffnet die Vorschau am iPhone. Das Schiff ist im Bild, Zoom und Drehen laufen flüssig, und die Ansicht fühlt sich cool an. *Offen.* Im Browser (Playwright, iPhone-Format, Software-Grafik) durchgespielt: Schiff angedockt und unterwegs, Zoom bis an den Rumpf und hinaus bis Saturn, Antippen, alle Chips.

**Erkenntnisse:**
- **Prüfwerte ohne Grafik:** Die Ausrichtung lässt sich gegen echte Ereignisse testen: Saturns Ringebene stand am 23.03.2025 genau auf der Erde und am 11.08.2009 auf der Sonne. Mittag in Greenwich mit der Zeitgleichung. Schiefe der Planetenachsen gegen ihre Bahn.
- **Konventionen:** Die IAU legt den Nordpol auf die Nordseite der invariablen Ebene. Bei Venus und Uranus zeigt er gegen die Drehachse (Schiefe 180° minus Faktenblatt-Wert). Beim Mars fehlt dem Modell von 2015 ohne seine periodischen Terme 1,3° am Pol, deshalb gilt dort das Modell von 2009. Neptuns Pol schwankt um mehr als 0,5°, dieser Term ist drin.
- **Zahlen im Bild:** Saturns Ringe stehen Ende 2026 nur wenige Grad offen (Durchgang 2025). Das sieht flach aus, ist aber richtig.
- **Offen für später:** native Fassung, kleineres Paket (three.js wird noch ganz geladen).

## AP-13b 3D-Ansicht ausbauen `[x]` 🆕 (Wunsch von Jojo am 22.12.2026, E-024)

- `[x]` Kern: sieben große Monde von Jupiter, Saturn, Uranus und Neptun mit gebundener Rotation, geprüft gegen Horizons 2021–2049 zu anderen Zeitpunkten als denen der Anpassung (`tests/golden/horizons_moons.csv`).
- `[x]` App: Bildkarten für Erde, Merkur, Mars, Mond, Jupiter, Saturn, Uranus, Neptun, Io, Ganymed und Triton. Stadtlichter auf der Nachtseite der Erde, Schatten der Saturnringe auf dem Planeten.
- `[x]` Echter Sternhimmel (`app/public/stars.bin`) und Milchstraße.
- `[x]` Schiff mit Cockpit, Fracht, Tanks, Radiatoren und Düse. Die vier Stationen haben eigene Formen.
- **Abnahme:** Kern gegen Horizons ✔, im Browser durchgesehen ✔. 🧑 Eindruck am iPhone.

**Erkenntnisse:**
- Die Monde erscheinen erst in der Nähe ihres Planeten, sonst verdecken ihre Namen ihn.
- Das angedockte Schiff wird 320 m neben der Stationsmitte gezeichnet. Das ist reine Darstellung.
- Venus, Europa, Kallisto, Titan und Titania bleiben ohne Bild: Die Karten hatten keine geklärte oder keine passende Lizenz, bei der Venus zeigt die Karte die Oberfläche unter den Wolken.

## AP-13c Scharfe Erde und sichtbare Bewegung `[x]` 🆕 (Wunsch von Jojo am 22.12.2026, E-030)

- `[x]` Kern: `PlaceOrbit` nennt das Bahntempo (geprüft gegen √(GM/r): 7,67 km/s bei 400 km).
- `[x]` Weltkarte in Kacheln (`tools/make_earth_region.py world`), geladen je nach Blickpunkt (`app/src/scene3d/earth-tiles.ts`), echte Wolken mit Schatten, Lufthülle am Rand.
- `[x]` Die Kamera dreht mit der Bahn, Striche der Bahn stehen fest, Anzeige „400 km über der Erde · 7,7 km/s“.
- 🧑 Eindruck am iPhone: scharf genug, läuft es flüssig?

## AP-09 Erste Ereignisse und Sensor-Grundlage `[x]` bis auf 🧑 (E-025)

- NPC-Verkehr mit Transpondern, Regel „brennende Schiffe sind sichtbar“
- 5–10 handgeschriebene Ereignisse mit echten Abwägungen (Konzept 3.3), eines davon ein Piratenkontakt
- Lichtlaufzeit für alle Nachrichten
- 🆕 Ereignisse als Dateien mit Schema unter `content/events/`
- 🆕 Das erste Ereignis entsteht in AP-12d (E-018)

**Abnahme:** 🧑 Inhaltliche Durchsicht der Ereignisse. *Offen.*

**Umgesetzt:** zehn Ereignisse, eines davon ein Kontakt ohne Transponder. Neun fremde Schiffe fliegen echte Reisen unter Schwerkraft (`sim::traffic`), gesehen mit Lichtlaufzeit. Eines sendet keinen Transponder und ist nur sichtbar, solange es brennt. **Vereinfachung:** Ereignisse und Verkehr wissen noch nichts voneinander.

## AP-09b Ereignis-Linter `[x]` 🆕

- Prüft jede Ereignisdatei gegen die Designregeln: mindestens zwei echte Optionen, sicherer Default, Entscheidungsfenster in Stunden, kein Zwang, Lichtlaufzeit berücksichtigt
- Persona-Lektorat als optionaler Schritt: Ein Modell liest Ereignisketten aus dem Labor aus Sicht dreier Spielertypen und markiert Pflichtgefühl

**Abnahme:** Der Linter läuft in der CI. Drei absichtlich fehlerhafte Beispielereignisse werden mit verständlicher Begründung abgelehnt ✔ (`core/tests/bad_events/`). Das Persona-Lektorat (optional) ist nicht gebaut.

## AP-14 Bedienung der App und Rüstzeug für den Spaß-Test `[x]` bis auf 🧑 (Wunsch von Jojo am 22.12.2026)

- `[x]` Vier Bereiche: **Brücke** (was jetzt zählt, das Dringendste oben), **Karte** (3D), **Logbuch**, **Schiff** (Crew, Tanks, Dauerbefehle, von dort Reiseplaner und Einstellungen). Ein Punkt an der Brücke zeigt, dass etwas wartet.
- `[x]` Entscheidungen: Antwort antippen, Folgen sehen, bestätigen. Reisen: drei Angebote nebeneinander, ein Knopf zum Ablegen. Unterwegs: Zeit bis zur Ankunft groß, Balken mit den Flugphasen.
- `[x]` Fremde Schiffe auf der Revierkarte, in 3D und als Liste.
- `[x]` Erinnerung über den Kalender mit Ruhezeit, Symbol und Vollbild vom Home-Bildschirm, Sicherung des Spielstands, Testbericht zum Kopieren.
- `[x]` Nach Jojos erster Rückmeldung: Übersichtskarte aus dem Kern (E-026), Umlaufbahnen der Stationen in 3D, Höhe und Umlaufzeit des Schiffs.
- **Abnahme:** 🧑 Jojo spielt eine Reise am iPhone. *Offen.* Im Browser (iPhone-Format) durchgespielt ✔.

## AP-11a Grafikprobe im Browser `[x]` (E-028)

- `[x]` Seite „Grafikprobe“ in den Einstellungen (`app/src/probe3d`): Schiff vor Hochwacht, 400 km über der Erde, frei drehbar, ohne Steuerung
- `[x]` WebGPU mit three.js, umschaltbar auf WebGL 2; drei Qualitätsstufen; drei Lichtstimmungen; Triebwerk
- `[x]` Schiff und Station als detaillierte Modelle im Code, Oberflächen beim Start berechnet, Erde in 4K mit Wolken und Atmosphäre
- `[x]` Messung aller drei Stufen mit kopierbarem Ergebnis, sonst automatische Anpassung der Auflösung
- **Grenzen:** reine Kulisse. Lage, Licht und Drehung sind gestellt und kommen nicht aus dem Kern. Geprüft ist die Probe nur mit Software-Grafik im Testbrowser, über das Tempo auf echten Geräten sagt das nichts.
- **Messung am iPhone (Safari 27, WebGPU):** Niedrig, Mittel und Hoch je 60 Bilder/s, in den langsamsten Momenten 41, 28 und 46. WebGL 2 deutlich langsamer. Standard ist „Hoch“.
- **Abnahme:** `[x]` Jojo: „Die Grafik ist geil“, nur die Erde sollte schärfer sein (umgesetzt in AP-11).

## AP-11 Andockprobe im Browser `[x]` bis auf 🧑 (E-027, E-029)

- `[x]` Kern `sim::pilot`: Flug unter Schwerkraft mit festem Schritt, Triebwerk und Steuerdüsen, Ausrichten, Flughilfe, Kontakt, Andocken, Hinweise, Autopilot. Geprüft gegen die geschlossene Lösung der Clohessy-Wiltshire-Gleichungen und mit Flügen von Dock zu Dock (`core/tests/pilot.rs`, ersetzt den Szenario-Runner)
- `[x]` Seite „Von Hand fliegen“ (Tab Schiff): zwei Daumenfelder, Tastatur, Gamepad, Außen- und Bugkamera, Andockanzeige
- `[x]` Zweite Station „Kontor“ (Arbeitsname), Gasstöße der Steuerdüsen, Sonne und Boden wandern mit der Umlaufbahn
- `[x]` Scharfe Karte von Europa mit echten Wolken
- `[x]` Nach Jojos erstem Flug: Die Kamera bleibt stehen, wo man sie hindreht, dazu Zoom mit zwei Fingern oder Mausrad und „Blick zurücksetzen“. Wolken aus dem feinsten GOES-Kanal (500 m) mit Höhe, Schatten und feiner Struktur
- **Erkenntnis:** Drei Kilometer reichen für einen Flug von rund vier Minuten. Ohne Flughilfe ist die Bahnmechanik schon auf dieser Strecke deutlich zu spüren.
- **Grenzen:** Das Tempo auf echten Geräten ist nur für die Grafikprobe gemessen, nicht für den Flugmodus. Ein Gamepad ist nur im Test mit nachgestellten Werten geprüft.

*Für die spätere PC-Fassung mit Godot bleibt: Kern-Anbindung, Szenario-Runner (`godot --headless --scenario=dock_test`), Screenshot-Schleife, Handy als zweites Display.*

**Abnahme:** 🧑 Du dockst dreimal hintereinander an und willst es ein viertes Mal tun.

## AP-15 Gefechtsprobe `[x]` bis auf 🧑 🆕 (Wunsch von Jojo am 22.12.2026, E-031)

- `[x]` Kern `sim::combat`: Gefechtsleistung, Lenkwaffen, Drohnen, Abwehrkanone, Buggeschütz, Köder, Belastung der Crew, ein Bordpilot zum Vorführen. Geprüft mit Bewegungsgleichungen und Piloten verschiedenen Könnens (`core/tests/combat.rs`)
- `[x]` Seite „Gefechtsprobe“ (Tab Schiff): Daumenflächen, Tastatur, Gamepad, Marken mit Sekunden bis zum Einschlag, Bild mit Leuchtspur und Explosionen, Töne aus dem Schiff
- `[x]` Flugmodus lebendiger abgestimmt, der Autopilot braucht jetzt unter fünf Minuten
- **Erkenntnis (200 Gefechte je Pilot):** Wer nichts tut, verliert immer, nach im Mittel 46 Sekunden. Wer nur stur ausweicht, überlebt etwa jedes zweite Gefecht. Der Bordpilot überlebt alle.
- **Grenzen:** Tempo und Ton sind auf echten Geräten nicht geprüft, hier nur mit Software-Grafik.

**Abnahme:** 🧑 Du willst nach dem ersten Gefecht sofort noch eins, und du weißt, warum du getroffen wurdest.

## AP-16 Cockpit für die Reise `[x]` bis auf 🧑 🆕 (Wunsch von Jojo am 22.12.2026, E-032)

- `[x]` Kabine in 3D mit Fensterfront, Armaturen, Sitz und bewegtem Kleinkram, Sonnenlicht wandert durch den Raum
- `[x]` Echter Himmel vom Schiff aus, mit Marken für Ziel, Mond, Erde und Planeten
- `[x]` Drei Anzeigen (Reise, Schiff und Crew, Radar), Lampenreihe, Schalter für Dauerbefehle, Hebel zum Ablegen
- `[x]` Hologramm der Region mit Vorschau der ganzen Reise
- `[x]` Kabinenlicht hell oder rot, Alarm in Bernstein, Ton auf Wunsch
- **Grenzen:** Tempo auf echten Geräten nicht geprüft. Nur im Browser.

**Abnahme:** 🧑 Du öffnest das Cockpit während einer Reise öfter, als du müsstest.

## AP-17 Hologramm-Karte im Flug und im Gefecht `[x]` bis auf 🧑 🆕 (Wunsch von Jojo am 22.12.2026, E-033)

- `[x]` Kern: Weg voraus ohne Triebwerke (`pilot::coast`), geprüft gegen die geschlossene Lösung
- `[x]` Karte mit Stielen, wechselndem Maßstab, Stationen, Einflugweg (`app/src/probe3d/scope.ts`)
- `[x]` Im Gefecht: Angreifer, Köder, Reichweite der Abwehr, toter Winkel
- **Abnahme:** 🧑 Du schaust beim Fliegen von selbst darauf.

## AP-18 Lagebild für Gefechte `[x]` bis auf 🧑 🆕 (Wunsch von Jojo am 22.12.2026, E-034)

- `[x]` Kern `sim::tactics`: Sensorik, Vermutungen, Befehle, Lenkwaffen mit begrenzter Reserve, Köder, Angreifer, Bordcomputer. Getestet gegen Formeln und mit ganzen Gefechten (`core/tests/tactics.rs`)
- `[x]` Seite „Lagebild“ als Hologramm-Tisch: Tippen setzt den Kurs, Zeitraffer hält bei Entscheidungen an
- `[x]` Übergang in die Handsteuerung und zurück; der Bildschirm der Gefechtsprobe ist dafür ein eigenes Bauteil (`components/fight.tsx`)
- **Erkenntnis:** Schon einfache Sensorregeln reichen für das Katz-und-Maus-Spiel. Köder abwerfen und dunkel werden ist deutlich besser als Weglaufen.
- **Grenzen:** eine Ebene, keine Schwerkraft, kein Bezug zum Spielstand, nur im Browser.
- **Abnahme:** 🧑 Du willst nach dem ersten Gefecht ein zweites.

## AP-19 Steuerung und Hologramm zum Einstellen `[x]` bis auf 🧑 🆕 (Wunsch von Jojo am 23.12.2026, E-035)

- `[x]` Kern `sim::helm`: Schubhebel, sechs Richtungen für die Düsen, Rollen, Drehen ohne Hilfe, Halt, Treibstoff. Geprüft gegen Newton und die Raketengleichung (`core/tests/helm.rs`)
- `[x]` Einstellungsmenü im Flug, das Gefecht hält solange an (`components/helm-menu.tsx`, `flight/setup.ts`)
- `[x]` Schubhebel, drei Arten für den linken Daumen, Rolltasten (`components/helm-controls.tsx`)
- `[x]` Hologramm in der Ecke, drei Ausrichtungen, vier Maßstäbe
- **Grenzen:** Noch ohne Schwerkraft (AP-20). Der Flugmodus zum Andocken hat noch seine eigene Steuerung (AP-21).
- **Abnahme:** 🧑 Du hast eine Einstellung gefunden, bei der du nicht mehr über die Steuerung nachdenkst.

## AP-20 Echte Umlaufbahn `[x]` bis auf 🧑 (E-036)

- **Kern (`sim::sortie`):** Alles fällt um die Erde (Zentralkraft). Bahn mit tiefstem und höchstem Punkt, Umlaufzeit und Weg (`orbit`), Zeitraffer (`coast`), Luft nach der US-Standardatmosphäre 1976, Hitze nach Sutton und Graves, Verglühen über 60 kW/m²
- **Bild:** Die Erde liegt dort, wo sie wirklich ist, Sonne und Tageszeit wandern mit. Karte mit der ganzen Erde und der Bahn (rot, wo sie in die Luft führt), Vorschau beim Schieben, Nase halten (Voraus, Zurück, Außen, Erde, Bremsen, Dock), Zeit bis 1.000-fach. Glut beim Eintauchen
- **Prüfung:** gegen Kepler und Vis-viva: Umlauf 92,6 min, 90 m/s Bremsen senken die andere Seite auf 91 km, Flucht ab dem 1,41-fachen Tempo
- **Grenzen:** runde Erde ohne Mond und Sonne, Luft dreht sich nicht mit der Erde, kein Auftrieb
- **Abnahme:** 🧑 Du hast die Bahn angehoben, gesenkt und einmal das Schiff verglühen lassen und verstanden, warum.

## AP-21 Ein gemeinsamer Flug `[x]` bis auf 🧑 (E-036)

- **Eine Seite `/flug`** ersetzt Flugmodus und Gefechtsprobe. Schnellstarts: Ablegen, Andocken, Gefecht. Andocken füllt Tank, Hülle und Munition auf
- **Andockhilfe:** Der linke Daumen gibt ein Tempo vor, loslassen hält an, die Nase zeigt zum Dock. Der Autopilot dockt aus acht Kilometern allein an oder kämpft
- **Gefecht:** Gegner rufen (Lenkwaffen, Drohnen, Angriff in Wellen), PDCs an und aus, sechs Lenkraketen: Drohne antippen, „Rakete“. Das Buggeschütz ruht
- **Kollisionsschutz:** Unter 30 m/s hält sich das Schiff selbst von Wänden fern, darüber warnt es nur
- **Prüfung:** Tests im Kern für 1, 6 und 20 m/s auf den Ring zu (berührt nicht), Vollschub aus 1.400 m (warnt, zerschellt), Lenkraketen treffen in mindestens 8 von 10 Fällen
- **Abnahme:** 🧑 Ablegen, Gegner abwehren und am Kontor andocken in einem Flug, ohne nachzulesen.

## AP-22 Neue Station `[x]` bis auf 🧑 (E-037)

- Hochwacht ist jetzt 305 m lang, der Wohnring misst 340 m. Offener, beleuchteter Hangar mit Andockhals und fünf Landeplätzen, Kommandodeck, Wohnring mit Gärten unter Glas, sechs Tanks, Reaktor am Ende eines langen Gitters, vier Radiatoren. Fünf kleine Fähren fliegen feste Runden
- **Kern:** Umrisse für Kollisionen passen zum Modell (`sim::pilot`, `solids`), neu ist der flache Zylinder. Halbe Erdschwere auf dem Ringboden bei 1,6 Umdrehungen je Minute
- **Bild:** neue ruhige Hülle aus großen Platten (`plates`), Kamera bleibt außerhalb der Station
- **Grenzen:** Die Fähren sind nur Bild, man stößt nicht mit ihnen zusammen. In den Hangar kann man nicht hineinfliegen. Kontor ist unverändert
- **Abnahme:** 🧑 Sieht die Station so aus, wie du sie dir gewünscht hast, und läuft es daneben flüssig?

## AP-23 Mehr Bild, bessere Bedienung im Flug `[x]` bis auf 🧑 (Rückmeldung von Jojo am 23.12.2026, E-038)

- **Runde Anzeige** oben in der Ecke statt der Balken: Tempo in der Mitte, darum je ein Bogen für Hülle, Tank, Crew und im Gefecht PDC. Worte erscheinen nur, wenn etwas knapp wird
- **Menü ☰** klappt daneben aus: Karte, Computer, Gefecht, Ton, Einstellungen, Verlassen und die Art, Gas zu geben
- **Hologramm** hat die andere Ecke für sich. Es wird jetzt scharf über das Bild gezeichnet und hängt nicht mehr an der Auflösung der 3D-Szene, die auf dem Handy bei Last sinkt
- **Joysticks** stehen fest und reagieren nur in ihrem Kreis. Daneben dreht der Finger die Kamera. Der linke hält Abstand zum Schubhebel
- **Vier Arten, Gas zu geben:** Frei, Kurs folgt, Tempomat, Assistent (`sim::helm::Steering`)
- **Karte:** näher beim Öffnen, Tasten + und −, zwei Finger oder Mausrad. Nah heran folgt sie dem Schiff
- **Prüfung:** Tests im Kern für die zwei neuen Arten (Bremsweg und Endtempo von Hand gerechnet), Berührungen im Browser nachgestellt
- **Abnahme:** 🧑 Welche Art, Gas zu geben, fühlt sich am Handy am besten an? Ist das Hologramm immer da?

## AP-24 Ruhig an der Station, echtes Gas, besseres Repo `[x]` bis auf 🧑 (Rückmeldung von Jojo am 23.12.2026, E-039, E-040)

- **Kreiseln am Kontor, Ursache:** Der Assistent flog immer mit 130 m/s der Nase nach. Mit erschöpfter Crew bleiben den Düsen 14 m/s², das reicht bei 148 m/s nur für einen Kreis von 1,6 km. Das Schiff kreiste also um die Station
- **Anflugbremse:** Assistent und Tempomat werden vor einer Station langsamer, höchstens ein Zehntel des Abstands pro Sekunde. Sie erschöpfen die Crew nicht mehr von allein
- **Drehen schob das Schiff weg, Ursache:** Schon die erste Berührung brach das Ablegen ab und ließ das Schiff treiben (Frei: 8 m), beim Assistenten gab sie sogar Schub (409 m)
- **Feinsteuerung** näher als 400 m und langsamer als 20 m/s: Die Sticks stellen das Tempo (bis 12 m/s), Loslassen heißt stehen bleiben, die Nase dreht halb so schnell. Abschaltbar
- **Ablegen** dauert unter 12 s statt über 20. Drehen bricht es nicht mehr ab
- **Gas aus den Düsen** neu gerechnet (`app/src/probe3d/plumes.ts`), Recherche und Regeln für Gas und Explosionen in `docs/GRAFIK-EFFEKTE.md`
- **Repo:** kurze `CLAUDE.md`, Regeln pro Bereich, Werkzeuge in `tools/dev/`
- **Prüfung:** `core/tests/near.rs` stellt den Fall vom Handy nach
- **Abnahme:** 🧑 Lässt es sich jetzt ruhig ablegen und andocken? Gefällt das Gas, und bleibt das Bild flüssig?

## AP-25 Welt mit n Schiffen `[x]` (23.12.2026, E-042)

- `combat::State` und `sortie::State` kennen eine Liste von Schiffen. Lenkwaffen, Geschosse und Köder haben Nummer, Besitzer und Seite
- Der Einzelflug läuft auf derselben Welt mit einem Schiff. Vergleich mit der alten Fassung: freier Flug auf den Mikrometer gleich, 400 Gefechte im Rahmen des Zufalls gleich
- **Computergegner** in drei Stärken (`core/src/bots.rs`). Gemessen über 60 Duelle: Mittel gegen Leicht 50:9, Schwer gegen Mittel 31:4 (Rest offen nach fünf Minuten)
- **Erkenntnis:** Einzelne Lenkwaffen kamen nie durch die Nahabwehr, und vor dem Hafen endete jeder Kampf unentschieden. Deshalb sind Lenkwaffen gegen Schiffe wendiger und zäher, und der Treffpunkt liegt 10 km vor der Station
- **Prüfung:** `core/tests/many.rs`: Impuls beim Rammen, gleiche Welt bei 7,7 km/s, Hafen, belegter Port, Nachladen, Abschuss zählt für den Richtigen, Computergegner nach Stärke
- **Abnahme:** erfüllt

## AP-26 Netzlogik `[x]` (23.12.2026, E-043)

- Neues Crate `net/`: Nachrichten, Raum (`host`), Vorhersage und Korrektur (`client`). Kein Netz, kein I/O
- Raumregeln im Kern (`core/src/arena.rs`): jeder gegen jeden, zusammen gegen Wellen, Neustart, Computergegner
- **Prüfung** (`net/tests/net.rs`) mit bis zu 150 ms Verzögerung, unruhiger Leitung und Aussetzern: eigenes Schiff bitgleich, kein Ruck, fremdes Schiff im Mittel 0,4 m daneben, Gefecht über die Leitung endet bei allen gleich, Abbruch und Rückkehr, falsche Fassung, voller Raum, 20.000 kaputte Nachrichten
- **Erkenntnis:** Ein Bild zwischen zwei Rechenschritten muss den Rest des Schritts mitzeigen, sonst zittert alles um bis zu 5 m. Eine Korrektur, die nur abklingt, ruckt; sie muss auch das Tempo stetig halten
- **Abnahme:** erfüllt

## AP-27 Zwei Handys `[x]` bis auf 🧑 (23.12.2026, E-041, E-043, E-044)

- Server: Der Raum aus AP-26 läuft als WASM im Durable Object, App und Server bekommen dasselbe Paket
- App: Seite `raum.tsx` („Zusammen fliegen“): Raum öffnen mit Regeln und Computergegnern, beitreten mit Link, QR-Code oder Code, Tabelle, Neustart durch den ersten Spieler
- Übungsflug und Raum teilen sich Bild, Anzeigen und Steuerung (`flight/flight.ts`, `components/flight-deck.tsx`)
- Fremde Schiffe mit Modell, Flammen, Blinklichtern, Leuchtspuren, Namen und Zeichen im Hologramm (`probe3d/fleet.ts`)
- Bricht die Verbindung ab, verbindet sich die App von selbst wieder, das Schiff wartet zwei Minuten
- **Prüfung:** sieben Tests in der Laufzeit von Cloudflare, die App-Sitzung gegen den Raum des Kerns, zwei echte Browser in einem Raum (`tools/dev/room.mjs`, läuft in der CI), nach jeder Veröffentlichung zwei Spieler über das echte Netz
- **Erkenntnis:** Erst der Test mit zwei Browsern zeigte, dass Schiffe beim Laden von selbst losflogen: Eine leere Eingabe heißt im Kern „mit Reisetempo weiter“
- **Abnahme:** 🧑 Zwei Handys fliegen und kämpfen im selben Raum

## AP-28 Wucht im Gefecht `[x]` bis auf 🧑 (23.12.2026)

- **Explosionen wie im Vakuum** (`blasts.ts`): Blitz, Gasschale mit hellem Rand, Splitter, die geradeaus weiterfliegen, dazu Metallstücke im Sonnenlicht
- **Schäden** (`damage.ts`, `wounds.ts`): aufgerissene Stellen glühen und verlieren Gas, bei allen Schiffen. Wie viele es sind, folgt allein aus dem Wert der Hülle im Kern
- **Wracks** (`wreck.ts`): Ein verlorenes Schiff zerfällt in vierzehn Teile, die trudeln und ausglühen. Nur Bild, niemand stößt dagegen
- **Nach dem Abschuss** zeigt die Kamera erst das eigene Wrack, dann den Schützen. Die Karte nennt Waffe und Entfernung (`combat/fate.ts`)
- **Ton:** dumpfer Schlag und ächzendes Metall bei eigenen Treffern, prasselnde Splitter, eigener Ton für Treffer und Abschuss. Was weit weg passiert, bleibt still
- **Meldungen** unterscheiden jetzt eigene und fremde Treffer. Vorher wackelte das Bild auch, wenn es jemand anderen traf
- **Wellen:** Die ersten gegnerischen Schiffe fliegen eine Stufe schlechter. Gemessen mit Bots statt Spielern: zu zweit etwa eine Welle pro Minute statt Stillstand in Welle 3
- **Abnahme:** 🧑 Fühlt sich ein Treffer nach Treffer an? Läuft das Bild dabei flüssig?

## AP-29 Einstieg in drei Minuten `[x]` bis auf 🧑 (24.12.2026)

- **Geführter Flug** (`sim::school`): ablegen, lenken, Schub geben, anhalten, Übungsdrohne abschießen, andocken. Der Kern entscheidet, wann ein Schritt geschafft ist, die App (`flight/lesson.ts`) findet die Worte und hebt das passende Bedienelement hervor
- **Passt sich an:** eigene Texte für alle vier Arten, Gas zu geben, und für Tastatur
- **Die Übungsdrohne** bleibt neben dem Schiff und schießt nicht. Lenkwaffen gehen nie aus
- **Wege dorthin:** Knopf beim Flug um die Erde und Hinweis auf der Raum-Seite, solange der Einstieg nicht geflogen ist. Wer eingeladen wurde, landet danach in seinem Raum
- **Autopilot verbessert** (`pilot::autopilot`): Er fliegt um die Stationen herum statt hindurch und ist aus drei Kilometern in höchstens fünf Minuten am Dock. Vorher schlich er seitwärts mit 3 m/s, das konnte über zehn Minuten dauern
- **Tests:** Ein folgsamer Schüler ist mit jedem Startwert in drei Minuten durch, wer das Handy weglegt, verliert nichts. Der Autopilot dockt von 60 zufälligen Orten ohne Berührung an. Die CI fliegt den ganzen Einstieg im Browser
- **Abnahme:** 🧑 Kommt jemand, der das Spiel nicht kennt, ohne Hilfe durch?

## AP-30 Aufgabe des Tages `[x]` bis auf 🧑 (24.12.2026)

- **Jeden Tag eine Andock-Aufgabe für alle** (`sim::trial`): Start 350 bis 700 Meter vor einem der beiden Docks, treibend, Nase irgendwohin. Alles folgt aus der Nummer des Tages, sie wechselt um Mitternacht UTC
- **Von Hand:** kein Autopilot, kein Zeitraffer. Die Andockhilfe ist erlaubt. Der Autopilot gibt die Zeit zum Schlagen vor (1:47 bis 2:15 Minuten)
- **Der Server rechnet nach** (`net::trial`): Die App zeichnet jede Eingabe auf, 13 bis 65 KB für einen Flug. Der Server fliegt sie noch einmal, erst dann zählt die Zeit. Rechnet er etwas anderes aus, zählt der Flug nicht
- **Bestenliste** (`server/src/board.ts`): Name und beste Zeit, eigener Platz, höchstens 5.000 Spieler am Tag, nach acht Tagen gelöscht
- **Ohne Netz** bleibt die Zeit auf dem Bildschirm und lässt sich noch einmal senden
- **Nebenbei gefunden:** Mit beiden Daumen auf Anschlag wurde das Schiff mit Andockhilfe so schnell, dass Loslassen es nicht mehr stoppte. Behoben, mit Test
- **Tests:** 122 Tage eines Jahres sind lösbar und verschieden, veränderte Aufzeichnungen zählen nie als besserer Flug, Bestenliste in der Laufzeit von Cloudflare, ganzer Ablauf mit Netzausfall im Browser
- **Abnahme:** 🧑 Macht es Lust auf einen zweiten Versuch?

## AP-31 Stopp und Finger, die hängen bleiben `[x]` bis auf 🧑 (24.12.2026)

- **Stopp** (`helm::stop`) ersetzt „Halt“, in jeder Steuerung, im Flug, im Raum und im Gefecht: Regeln in E-035. Das alte `halt` (nur Düsen) gibt es im Kern weiter, die Bordcomputer benutzen es
- **Ein Daumen, der schon lenkte,** bricht nicht ab, erst eine neue Berührung (`Inputs` in `app/src/combat/session.ts`)
- **Hängender Stick:** Browser auf dem Handy verschlucken manchmal das Ende einer Berührung. Der Stick wartete dann für immer auf diesen Finger. `flight/fingers.ts` merkt es jetzt auf mehreren Wegen, und ein neuer Finger gewinnt immer
- **Tests:** Stopp aus sechs Richtungen, mit vollem und leerem Tank und beiden Düsenarten gegen von Hand gerechnete Zeiten und Wege; kein Schub auf die Station. Die CI verschluckt im Browser absichtlich das Ende einer Berührung
- **Grenze:** Der Fehler ist im Browser nachgestellt, nicht auf Jojos Handy gemessen
- **Abnahme:** 🧑 Hängt der rechte Stick noch? Fühlt sich Stopp richtig an?

## AP-32 Carillon, drei Schiffe und ziviler Verkehr `[x]` bis auf 🧑 (24.12.2026)

- **Hauptstation Carillon** nach der Skizze von CHS: 1,3 km hoch, vier gegenläufige Ebenen, acht Liegeplätze am Fuß. Highwatch und Longshore liegen 5 und 8 km entfernt. Wände, Ebenen und Arme hält der Kern an denselben Stellen fest wie das Bild (`sim::station`)
- **Kestrel, Heron, Albatross** (`sim::class`): Wahl vor dem Ablegen und jedes Mal an Carillon, auch im Raum. Die Karte zeigt das gewählte Schiff am Arm, die anderen eigenen liegen daneben. Computergegner fliegen reihum alle drei
- **Zwölf zivile Schiffe** (`sim::civil`) in sieben Bauarten nach Fahrplan, mit Positionslichtern, Triebwerken und Namen im Bild. Sie benutzen eigene kleine Piere
- **Englische Ortsnamen,** alte Spielstände werden beim Laden umbenannt (`app/src/save.ts`)
- **Autopilot:** fliegt längere Strecken mit dem Haupttriebwerk und dockt aus 12 km an jeder Station an. `pilot::advice` und `pilot::coast` hat niemand mehr benutzt, sie sind samt ihren Tests entfernt
- **Leistung:** Modelle teilen ihre Eckpunkte, Kleinteile fallen in der Ferne weg. Bei Grafik „Mittel“ sind es an Carillon rund 350.000 Dreiecke und 160 Zeichenaufrufe je Bild
- **Tests:** Jede Klasse dockt überall an, Fahrplan auf Abstand zu Wänden, Liegeplätzen und einander geprüft, 3D-Modelle gegen Maße und Docks des Kerns (`app/test/models.test.ts`), im Browser fliegen zwei Handys verschiedene Schiffe im selben Raum
- **Grenzen:** Zivile Schiffe weichen nicht aus, Schüsse gehen durch sie hindurch. Ob es auf Jojos Handy flüssig läuft, ist nicht gemessen. Waffen und Geschütze an den Modellen sind nur Aussehen
- **Abnahme:** 🧑 Fliegen sich die Schiffe verschieden genug? Ist genug los? Läuft es flüssig?

## AP-33 Drei Brücken `[x]` bis auf 🧑 (24.12.2026)

- **Brücke statt Außenbild** auf Knopfdruck oder mit Taste C, allein und in Räumen (`probe3d/bridge`, E-050). Einstellbar ist, womit der Flug beginnt
- **Kestrel:** enges Cockpit für einen, Scheiben ringsum. **Heron:** Gefechtsstand, zwei Piloten vorn, zwei an den Seiten, hinter Panzerglas. **Albatross:** Brücke auf zwei Ebenen, acht Leute, Fenster bis unter die Decke
- **Vor den Fenstern** liegt das wahre Bild von draußen: Station, Verkehr, Gegner, Erde, Leuchtspuren. Sonne und Erde scheinen von dort herein, wo sie stehen
- **Anzeigen** mit Geschwindigkeit, Ziel, Tank, Waffen, Schäden, Umgebung und Bahn, gespeist aus demselben Stand wie die Instrumente außen (`flight/bridge-data.ts`). Tippen auf das Hologramm schaltet es um wie den runden Knopf
- **Bei Alarm** wird das Licht rot, Treffer rütteln an der Kamera
- **Tests:** Ein Strahl je Grad prüft in jedem Raum, dass vorn nichts als Glas ist, Hologramm und Anzeigen frei liegen, die Leute am Boden sitzen und ihre Tasten erreichen (`app/test/bridge.test.ts`). Im Browser wird das Weltall einmal pink gefärbt: Es darf nur durch die Fenster zu sehen sein (`flight.mjs … bridge`, in der CI)
- **Grenzen:** Es werden zwei Bilder gezeichnet statt eines, auf Jojos Handy ist das nicht gemessen. In der Kestrel ist der Pilot nicht zu sehen. Das Cockpit der Reise (`/cockpit`) ist noch der ältere Raum, es geht mit AP-36 in die Brücke auf
- **Abnahme:** 🧑 Gefallen die drei Räume? Läuft es flüssig? Lässt es sich von der Brücke aus fliegen und kämpfen?

## AP-34 Menschen an Bord `[x]` bis auf 🧑 (24.12.2026)

- **Neun Leute** mit fotografierten Gesichtern, eigener Uniform und Streifen je Aufgabe, aus Microsoft Rocketbox (MIT). `tools/make_people.py` zieht ihnen unsere Kleidung an und packt sie, zusammen 3 MB; geladen wird nur, wer an Bord ist
- **Bewegung:** aufgezeichnete Haltungen mit Atem und Lidschlag, dazu rechnet die App Blicke, Tippen und das Gegenlehnen unter Schub. Hände liegen immer auf Tasten oder im Schoß
- **Für später gebaut:** Alle Avatare haben dasselbe Skelett, je eines für Frauen und Männer. Jeder Kopf passt auf jede Uniform, jede Bewegung auf jeden Menschen. Gehen, Stehen, Reden und Hinsetzen gibt es in der Bibliothek, sie müssen nur gepackt werden
- **Grafikstufe:** „Automatisch“, Niedrig, Mittel oder Hoch, wählbar im ☰ während des Flugs, vor dem Flug und in den Einstellungen. Automatisch heißt: erst weniger Auflösung, und wenn das zwölf Sekunden nicht hilft, beim nächsten Flug eine Stufe tiefer. Unter zehn Bildern pro Sekunde wartet sie nicht, sondern wechselt mitten im Flug. Android beginnt eine Stufe tiefer als iPhone und Computer
- **Behobener Fehler (von Jojo gemeldet):** Im Raum hing bei einem Mitspieler das Bild, Lenken ging nicht. Bilder, die länger als eine Viertelsekunde brauchten, hielt die App für Pausen und senkte die Auflösung nie. Jetzt gilt nur eine einzelne Lücke als Pause. Ob das die Ursache war, ist nicht am Gerät geprüft
- **Erkenntnisse:** Die sitzenden Aufnahmen setzen einen Tisch voraus, den es hier nicht gibt, deshalb führen wir die Hände immer. Haare mit weichen Rändern müssen nach allem anderen gezeichnet werden, sonst scheint das Weltall durch den Kopf
- **Tests:** Prüfsummen und Größe der Dateien, keine Sprünge in den Bewegungen, Reichweite der Arme, Grenzen von Hals und Fingern (`app/test/people.test.ts`)
- **Grenzen:** Lippen bewegen sich nicht, niemand steht auf. Namen haben die Leute nicht 🧑
- **Abnahme:** 🧑 Wirken sie echt genug?

## AP-35 Gemeinsames Universum und Startseite `[x]` bis auf 🧑 (24.12.2026)

- **Ein Universum je Einladungscode** (E-051): Jedes Schiff gibt es darin genau einmal. Klasse, Tank, Hülle, Munition und Ort überstehen Pausen, Neustarts des Servers und einen Gerätewechsel. Wer länger als zwei Minuten weg ist, dessen Schiff liegt an einer nahen Station, zieht auf einer sicheren Bahn weiter oder wartet an Carillon (`sim::universe`)
- **Der Himmel ist der von jetzt:** Sonne, Sterne und Boden stehen im Flug, wie sie wirklich gerade stehen. Auf der Nachtseite ist es also dunkel
- **An Bord** (`/universum`): von der Brücke oder von außen, auch angedockt mit laufenden Anzeigen. Ablegen, Versorgen, an Carillon das Schiff wechseln. „Zum Testen“ im ☰ füllt Tank und Hülle und bringt zurück nach Carillon
- **Kein Beschuss** zwischen Spielern, die Waffen sind im Universum gesperrt
- **Startseite** als eine Seite: Zustand, Umgebung oder Umlaufbahn in 3D, Türen an Bord, Frachtfahrt, Simulator, Universum. Quer und am Computer steht das Bild links daneben. Andocken und Gefecht beginnen direkt von dort. Die Frachtfahrt liegt jetzt unter `/reise`
- **Karte:** zeigt das eigene Schiff, die Mitspieler, Carillon, Highwatch und Longshore mit den Modellen aus dem Flug (`scene3d/crafts.ts`), beleuchtet von Sonne und Erde. Auf der Nachtseite hilft ein schwaches Licht neben der Kamera, das es in Wirklichkeit nicht gibt
- **Einstellungen** nach Themen geordnet, eigene Symbole, Schrift B612
- **Erkenntnisse:** Der Router stellt den Teil einer Adresse hinter `#` wieder her, auch wenn man ihn mit `history.replaceState` entfernt. Er steckt in den Parametern unter dem Namen `#` und muss dort weg. Der Browser-Test hat das gefunden, sonst wäre der Schlüssel eines Schiffs in der Adresse geblieben
- **Tests:** Kern und Netz gegen Pausen, Neustart, Ausfall und vertippte Codes (`core/tests/universe.rs`, `net/tests/universe.rs`), der Server mit Speicher (`server/test/universe.test.ts`), die App gegen eine Welt im selben Prozess (`app/test/universe.test.ts`), im Browser drei Handys mit echtem Server (`tools/dev/universe.mjs`, in der CI): einladen, einander sehen, gehen und wiederkommen, Schiff mitnehmen, ohne Netz
- **Grenzen:** Reisen zum Mond gibt es im Universum noch nicht (AP-36). Den Heimweg eines verlassenen Schiffs sieht niemand, und er kostet keinen Treibstoff. Wer den Browser leert, verliert den Zugang zu seinem Schiff, wenn er den Link nicht gesichert hat
- **Abnahme:** 🧑 Mit zwei Handys ins selbe Universum, eines geht und kommt wieder. Findet man sich auf der Startseite zurecht?

## AP-37 Karte für alles `[x]` bis auf 🧑 (24.12.2026)

- **Langer Druck auf das Hologramm** öffnet die Karte, in der Ecke (ein Ring schließt sich solange) und auf der Brücke. Auch über ☰ und Taste M. Kurz tippen ändert weiter den Maßstab. Der Flug geht darunter weiter, sein Bild ruht so lange
- **Dieselbe 3D-Karte wie auf der Startseite** (E-052), im Flug mit dem Stand der Instrumente: eigenes Schiff mit Bahn, Mitspieler, Gegner, Drohnen, Lenkwaffen, zivile Schiffe, die drei Stationen. Pfeile zeigen den Weg der nächsten Sekunden, Lote den Abstand zur Ebene. Jede Art hat ein eigenes flaches Zeichen, Gegner sind rot
- **Antippen** zeigt Name, Entfernung, ob es näher kommt, wie nah es kommt und wann. Von dort in die Mitte holen oder eine Station zum Ziel machen
- **Zoom mit zwei Fingern** vom Rumpf bis zu den Planeten, ohne Knöpfe
- **Bezugsebene zur Wahl:** Umlaufbahn, Ekliptik oder Schiff, mit Ringen, deren Abstand unten steht. Auf der Seite „Karte“ gibt es sie auch
- **Bahn ändern** (Hebel, Nase, Zeitraffer) klappt mit dem Triebwerk-Knopf auf, höchster und tiefster Punkt stehen an der Bahn
- **Kern:** `sim::sight` (kleinster Abstand und wann, höchstens zehn Minuten voraus), Drift gegen das, was am Ort stillsteht (`State::drift`), Datum zu einem gewählten Licht (`universe::lit`)
- **Tests:** Annäherung gegen Handrechnung (`core/tests/sight.rs`). Die Karte gegen unabhängige Größen: Sonnenstand aus den Planetenbahnen, Bahnneigung 51,6° gegen den Pol der Erde, 7,67 km/s, Abstände wie im Flug (`app/test/chart.test.ts`). Im Browser mit echten Fingern (`flight.mjs … map`, in der CI)
- **Grenzen:** Pfeile und kleinster Abstand rechnen geradeaus, ohne Schwerkraft und Schub. Ein Flug im Simulator hat kein Datum: Die Karte nimmt den nächsten Augenblick, an dem die Sonne so steht wie im gewählten Licht. An manchen Tagen wird es auf dieser Bahn nicht so tief Nacht wie im Bild. Frachtfahrt und Universum teilen sich die Karte noch nicht (AP-36)
- **Abnahme:** 🧑 Aus dem Flug die Karte öffnen, einen Gegner und seine Richtung ablesen, bis zum Mars herauszoomen und zurück ins Schiff

## AP-38 Markierungen mit Relativgeschwindigkeit `[x]` bis auf 🧑 (24.12.2026)

- **Balken unter jeder Entfernung:** von der Mitte nach links und blau, wenn etwas näher kommt, nach rechts und grün, wenn es sich entfernt, ohne Länge bei 0. Er wächst bei kleinem Tempo schneller als bei großem: 1 m/s ist schon zu sehen, voll ist er bei 1.000 m/s. Er steht unter Mitspielern, Gegnern, Drohnen, Stationen und zivilen Schiffen
- **Warnung vor dem Aufprall:** Ist etwas auf Kollisionskurs und wird der Weg zum Bremsen knapp, wird der Balken orange und darunter steht „Jetzt bremsen“. Reicht der Weg nicht mehr, wird er rot: „Ausweichen!“. Das gilt auch hinter dem Rücken, dann als Pfeil am Bildrand. Fliegen Autopilot oder Andockhilfe, schweigt die Warnung
- **Antippen** zeigt Tempo, wie nah etwas kommt und wann. Dasselbe Ding ist dann auch auf der Karte gewählt, und umgekehrt. Nochmal oder daneben tippen blendet es wieder aus. Gegner werden wie bisher für die Raketen markiert
- **Stationen und Mitspieler:** Alle drei Stationen haben jetzt Namen im Bild. Mitspieler außerhalb des Blicks stehen mit Name und Entfernung am Bildrand
- **Karte:** dieselben Zeichen und Farben, auch die Warnung. Namen weichen nach links aus, wenn rechts kein Platz ist
- **Kern:** `sight::danger` und `helm::braking`. Der Bremsweg folgt dem Knopf „Stopp“: Nase drehen, dann bremsen, so stark Triebwerk und Crew es zulassen. Gewarnt wird, sobald der Bremsweg zwei Drittel des Abstands braucht
- **Tests:** Bremsweg für alle Schiffe, Düsen und Richtungen von 2 bis 700 m/s gegen wirklich geflogene Stopps (`core/tests/helm.rs`), Warnung vor Highwatch gegen Handrechnung (`core/tests/sortie.rs`), Balken, Worte und Farben (`app/test/signs.test.ts`), im Browser mit echtem Finger (`flight.mjs … marks`, in der CI)
- **Grenzen:** Der Kurs gilt geradeaus, ohne Schwerkraft und Schub. Stationen und Schiffe zählen als Kugeln, die Warnung kommt dort also eher zu früh
- **Abnahme:** 🧑 Beim Anflug ohne Zahlen sehen, ob man näher kommt und wie schnell. Kommt die Warnung zur rechten Zeit?

## AP-39 Bedienung im Flug aus einem Guss `[x]` (Wunsch von Jojo, 24.12.2026)

- Konzept als eigenes Doc: `docs/GESTALTUNG.md`, Regel in E-053
- „Stopp“ sitzt unter dem Gashebel. Bremst oder fliegt das Schiff von selbst, fährt der Hebel mit dem Triebwerk mit (`helm::lever`). Ein Finger darauf beendet Stopp und Autopilot, auch ganz unten
- Der Hebel glüht orange bis rot, je mehr das Triebwerk brennt. Beim Tempomat steht er auf dem gewünschten Tempo und glüht nur, solange Schub anliegt
- Tasten im Flug tragen eigene Symbole, Köder und Raketen mit Zahl. Menü mit Symbol und Wort. Zeichen aus der Schrift des Geräts (☰, ✕, ⟲, ♪) sind überall weg
- Dieselbe Form (zwei gekappte Ecken) für Tasten, Karten und Felder in der ganzen App
- Tests: Hebel gegen Schub je Schiff und Tankfüllung im Kern, Übernehmen in der Sitzung, im Browser mit echtem Finger (`flight.mjs … lever`)

**Erkenntnisse:** Die Form ist ein Rahmenbild (`border-image`) aus einem gezeichneten SVG. Es dehnt nur die geraden Seiten, deshalb bleiben die Kappen bei jeder Größe gleich. Die Fläche selbst muss durchsichtig sein, sonst schaut sie an den Ecken heraus.

**Grenzen:** Im alten Cockpit der Frachtfahrt gilt nur die Form, es geht mit AP-36 in der Brücke auf. Außerhalb des Browsers gibt es statt der Kappen runde Ecken.

**Abnahme:** 🧑 Gefällt es, und findet man ohne Text jeden Knopf?

## AP-40 Grafik: Automatik, Ultra, ruhigere Brücke `[x]` bis auf 🧑 (Wunsch von Jojo, 25.12.2026)

- **„Automatisch“ bleibt oben, wenn es geht.** Bisher zählte jedes langsame Bild als Überlast, auch wenn das Handy den Bildschirm selbst bremst (iPhones im Stromsparmodus zeigen nur 30 Bilder pro Sekunde). Jetzt senkt die App erst probeweise die Auflösung: Hilft das nicht, liegt es nicht an der Grafik, und das Bild wird wieder scharf. Einzelne Ruckler zählen nicht
- **Eine gesenkte Stufe gilt drei Tage,** danach gibt es einen neuen Versuch. Alte Urteile sind verworfen: Alle beginnen wieder mit der Stufe ihres Geräts
- **Ultra** als vierte Stufe, nur von Hand wählbar: doppelt so feine Texturen und Schatten, Kontaktschatten in voller Auflösung, echter Himmel als Spiegelung im Metall, Linsenreflexe, Vignette und feines Korn, alle Menschen fein
- **Brücke und Außenansicht wechseln ohne Pause:** Die Brücke wird im Hintergrund Stück für Stück vorbereitet, sobald der Flug läuft
- **Düsen und Triebwerk** sind von der Brücke aus viel durchsichtiger, die Sicht bleibt frei
- **Tests** auf ein gesundes Maß gebracht (E-054)
- **Tests dazu:** gebremster Bildschirm, Ruckler, Frist (`app/test/probe.test.ts`), im Browser auf langsamer Maschine (`flight.mjs … slow`)
- **Erkenntnisse:** Schatten aus dem Bildraum (SSS) machten beschattete Flächen fleckig und sind nicht dabei. `renderer.compileAsync` kennt die Tiefe des Zielbildes nicht und scheitert: Vorbereitet wird, indem je Bild drei Teile einmal mitgezeichnet werden
- **Abnahme:** 🧑 Bleibt „Automatisch“ auf Hoch? War das Handy im Stromsparmodus? Lohnt sich Ultra?

## AP-41 Schiffe und Stationen von innen `[x]` bis auf 🧑 (Wunsch von Jojo, 25.12.2026)

- **Personen im Kern** (`sim::person`, `sim::inside`): Grundrisse aller drei Schiffe und Stationen, Türen, Aufzüge, Schleusen, Wechsel zwischen Schiff und Station, Besuch auf fremden Schiffen
- **Aus den eigenen Augen:** Hände am Steuer, beim Laufen der eigene Körper. Welcher Mensch man ist, steht in den Einstellungen
- **Bedienung:** „Aufstehen“ auf der Brücke, angedockt auch „Herumlaufen“. Links ein Stick (oder WASD), rechts umsehen, dazu „Nach oben“, „Nach unten“, „Hinsetzen“ und „Zurück ans Steuer“
- **Räume:** Kestrel, Heron und Albatross mit Brücke, Decks und Schleuse. Carillon mit Schleuse, Gang und Halle, Highwatch und Longshore kleiner. In den Stationen stehen Leute
- **Zusammen:** Im Raum und im Universum sieht man einander, geht in dieselbe Station und auf das Schiff des anderen
- **Rümpfe außen angepasst:** Kestrel mit breiterem Dockstutzen und Glaskuppel, Heron mit dickerem Hals, Albatross mit Brückenkopf, damit die Räume wirklich hineinpassen
- **Tests:** Grundrisse und Wege durch jede Schleuse im Kern (`core/tests/inside.rs`), Vorhersage im Netz, zwei Browser treffen sich in der Halle (`room.mjs`, nachts)

**Erkenntnisse:** Zählt jede Person in den Achsen ihres Ortes, braucht das Mitfliegen keine Zeile Code. Der eigene Körper braucht ein eigenes Netz ohne Kragen.

**Grenzen:** Kein Gewicht, auch nicht bei Schub. Personen gehen durcheinander hindurch. Die drehenden Ringe sind zu. Zu tun gibt es noch nichts.

**Abnahme:** 🧑 Gefallen die Räume, stimmt das Tempo? Soll „Zurück ans Steuer“ bleiben? Trefft ihr euch zu zweit in der Station?

## AP-42 Erde, Himmel und Grafikfehler `[x]` bis auf 🧑 (Wunsch von Jojo, 25.12.2026)

- **Ultra stürzte auf dem iPhone ab:** zu viel Speicher, rund 1 GB. Auf Handys behält Ultra alle Effekte und braucht etwa die Hälfte. Bricht eine Seite trotzdem ab, startet das Spiel eine Stufe tiefer
- **Erde (E-056):** scharfe Karte und echte Wolken überall statt nur über Europa, mit Höhe und Schatten
- **Himmel (E-056):** 41.411 echte Sterne, die Milchstraße nach Gaia, richtig ausgerichtet. Die Teilchen im leeren Raum sind weg
- **Brücke der Heron:** kein weißes Blenden mehr. Schuld war ein einziger überlaufender Bildpunkt
- **Highwatch von innen:** Fenster nur noch, wo man wirklich hinaussieht, ruhige Leuchtkanten statt zerfallender Striche
- **Tests:** Sterne gegen bekannte Orte (`app/test/sky.test.ts`), Stufen (`app/test/probe.test.ts`)

**Erkenntnis:** Der Zwei-Spieler-Test brach ab, weil die neue Erdkarte je nachgeladener Kachel Speicher liegen ließ (4 GB nach wenigen Minuten Flugzeit). Kacheln nutzen jetzt zwei feste Texturen.

**Abnahme:** 🧑 Läuft Ultra ohne Absturz? Gefallen Erde und Sterne, ist der Himmel hell genug?

## AP-43 Andocken mit Freigabe `[x]` bis auf 🧑 (Wunsch von Jojo, 25.12.2026)

- **Regeln im Kern (E-057):** Anfrage und Freigabe, Leitstrahl, Klammern, Warnungen nach dem Bremsweg, Ausrichten auf eine Markierung
- **Im Flug:** Tasten „Andocken anfragen“ und „Ausrichten“ über den anderen Tasten rechts, Anfrage auch in der Karte. Die Andockhilfe erscheint erst mit Freigabe und in der Nähe
- **Am Port:** vier Klammern, gelb blinkende Lichter während der Anfrage, grüne Leitlichter nach der Freigabe
- **Bugkamera** oben rechts mit Fadenkreuz, Abstand, Versatz, Tempo und Winkel. Beim Klammern zeigt sie den Port von der Seite
- **Tasten verdecken sich nicht mehr,** auch mit Rolltasten im Querformat
- **Einstieg:** ein Schritt mehr, die Anfrage
- **Tests:** Anfrage, volle Station, Klammern, „nur Vor“ für alle drei Schiffe, später Alarm (`core/tests/sortie.rs`), Markierung im Netz (`net/tests/net.rs`), Wahl der Station (`app/test/sortie.test.ts`)

**Erkenntnisse:** Wer genau vor dem Port nur „Vor“ drückte, trieb durch die Drehung um die Erde mit 5 cm/s zur Seite und zerschellte. Der frühere Port hielt auch Schiffe fest, die ihn nicht als Ziel hatten.

**Abnahme:** 🧑 Klappt das Andocken zuverlässig, auch an Carillon? Kommen die Warnungen zur rechten Zeit? Hilft der Leitstrahl zu viel?

## AP-44 Leistung: messen, finden, vermeiden `[x]` (25.12.2026)

Ziel von Jojo (25.12.2026): die schönste Grafik, die ein Handy flüssig zeigen kann. Dafür regelmäßig anwendbare Methoden statt einzelner Reparaturen.

- `[x]` Bildrate oben rechts, farbig, für die Testphase von Anfang an an
- `[x]` Recherche und Doku (`docs/LEISTUNG.md`, E-058): was ein Handy bremst (Rechenzeit, Bandbreite, Speicher, Ruckler, Wärme), wie man es findet, behebt und vermeidet
- `[x]` Messflug auf dem echten Handy, ohne Kabel und Entwicklerwerkzeug, und so, dass die Werte bei den Agenten ankommen
- `[x]` Labor im Container: was zählbar ist, wird gezählt und nachts gegen feste Grenzen geprüft, dazu eine Suche nach Speicherlecks
- `[x]` Die Methoden auf den heutigen Stand angewendet: halb so viele Daten je Bild, gut 40 % weniger Texturspeicher in der Außenansicht, vor der Station ein Drittel der Zeichenaufträge, dasselbe Bild

**Abnahme:** 🧑 Der Messflug läuft auf Jojos Handy durch. Kein bekanntes Speicherleck, die Grenzen stehen im Nachtlauf.

## AP-45 Ruckler, Standbild und Gashebel `[x]` (Meldung von Jojo, 25.12.2026)

- **Explosion ohne Standbild:** keine neuen Shader mehr mitten im Flug (Ursache und Behebung in `docs/LEISTUNG.md`), ebenso bei Sonnenuntergang, Brücke, Karte und fremden Schiffen
- **Erdkarte in Streifen** statt alle 42 Sekunden in einem Bild
- **Zugang zum Grafikchip:** höchstens drei Bilder im Voraus, bei einer Absage von Safari noch einmal fragen, Hinweis in den Einstellungen, wenn nur WebGL übrig bleibt
- **Gashebel immer da:** Er fehlte, weil „Assistent“ gewählt war. Tasten in Menüs schalteten schon beim Berühren, also auch beim Rollen. Jetzt zählt erst das Tippen, auch der Assistent hat einen Hebel, und wer ihn anfasst, fliegt wieder mit der Hand
- **Messflug kommt an:** Der Server lehnte Berichte ohne Längenangabe ab, ebenso Ergebnisse der Aufgabe des Tages. Ob das beim iPhone der Grund war, zeigt der nächste Versuch
- **Tests:** `hitch.mjs` im Nachtlauf (auch mit WebGL), Rollen und Tippen im Menü (`flight.mjs … touch`), `app/test/chip.test.ts`, `server/test/lab.test.ts`

**Abnahme:** 🧑 Explosion flüssig, Hebel immer da, Messflug kommt mit WebGPU an.

## AP-47 Schatten der Stationen, volle Auflösung `[x]` (Wunsch von Jojo, 25.12.2026)

- **Schatten der Station auf sich selbst:** Der Fehler war systematisch. Schatten gab es nur im Umkreis von 60 m um das eigene Schiff (110 m beim Andocken), auch andere Schiffe hatten weiter weg keine. Jetzt gibt es eine zweite, weite Schattenkarte für die nächste Station, sonst für 250 m um das Schiff
- **Scharfes Bild bei jeder Auflösung:** ab Stufe Mittel wird das fertige Bild an den Kanten entlang hochgerechnet
- **Volle Auflösung** als Schalter neben der Grafikstufe (E-059)
- **Tests:** `shade.test.ts`, `probe.test.ts`. Neu für alle Browser-Werkzeuge: `FULL=1`

**Grenzen:** Die weite Karte zeigt an Carillon etwa 70 cm je Bildpunkt (Hoch), Ränder sind dort weicher als am eigenen Schiff. In der Nähe einer Station gehört sie ganz der Station: Ein anderes Schiff mehr als 60 m entfernt und außerhalb davon bekommt dann keinen Schatten auf sich selbst.

**Abnahme:** 🧑 Schatten beim Vorbeiflug sichtbar, Kanten glatt, volle Auflösung auf dem iPhone brauchbar.

## AP-48 Gefecht nach echter Physik `[x]` (Auftrag von Jojo, 25.12.2026, E-060)

- **Kern:** `arsenal.rs`, `combat.rs`, `condition.rs`: Raketen mit einem Triebwerk und begrenztem Treibstoff, Suchkopf mit Ködern, PDC-Türme mit Bündeln und Glockenkurve, Schäden nach Weg und Tiefe, Luft, Anzüge, Stim. Computergegner und Bordcomputer nutzen alles davon
- **Bild:** Türme und Rohre an allen drei Schiffen drehen und öffnen sich wirklich, Leuchtspuren, Raketen mit eigener Flamme und Spur, ausgefallene Düsen und Triebwerke bleiben dunkel, Luft und Tank strömen sichtbar aus
- **Anzüge und Helme:** aus der vorhandenen Uniform gerechnet (`people/suit.ts`), passen allen neun Personen. Die Crew hebt den Helm mit beiden Händen über den Kopf, wer ausfällt, hängt im Gurt
- **Bedienung:** Taste „PDC feuern“ (Tastatur Z), Rakete (V), Trefferchance am Ziel, „Gefechtsstand“ mit Kleidung, Stim und Schadensbild
- **Tests:** `core/tests/weapons.rs` rechnet Trefferchance, Luftverlust, Bahnen und Köder unabhängig nach, dazu Anzug und Helm in `people.test.ts`

**Erkenntnisse:** Ob ein Duell gewonnen wird, entscheidet vor allem, wer mit der Hitze der PDCs haushaltet. Ohne Anzug verlor der Bordcomputer 5 von 12 Übungsgefechten durch Druckverlust, mit Anzug keines davon, deshalb beginnt die Crew dort angezogen.

**Gemessen:** Wer nichts tut, überlebt das Übungsgefecht nie (0 von 80), der Bordcomputer 75 bis 78 von 80.

**Abnahme:** 🧑 Gefecht fühlt sich echt und verständlich an, Zahlen passen.

## AP-49 Erde auf der Karte und Kamerafahrt `[x]` (Wunsch von Jojo, 25.12.2026)

- **Erde:** Startseite und Karte zeigen dieselbe Erde wie der Flug: Wolken und Boden aus denselben Kacheln, Luft, Dämmerung, Lichter der Städte, Spiegelung auf dem Meer. Boden und Wolken liegen in einem Bild, das in der Mitte so scharf ist wie der Bildschirm und beim Weiterfliegen neu gemalt wird (`scene3d/earth.ts`)
- **Nacht:** heller als im Flug, damit man auf einer Karte Land und Wolken erkennt
- **Startseite:** in der vollen Auflösung des Handys
- **Kamerafahrt:** Vorher führte der Weg vom Schiff zur Umlaufbahn durch die Erde hindurch. Jetzt zieht sich die Kamera erst zurück, bis beides ins Bild passt, und das Schiff bleibt dabei immer zu sehen (`scene3d/journey.ts`, Verfahren von van Wijk und Nuij). Das gilt für jede Fahrt auf der Karte, auch von Planet zu Planet
- **Tests:** `map-camera.test.ts` (Anfang, Ende, Schiff bleibt im Bild, Schärfe). Werkzeug `tools/dev/map.mjs`

**Grenzen:** Die feinste Vorlage hat 1,7 km je Bildpunkt, näher heran wird es weich.

**Abnahme:** 🧑 Erde gefällt, Fahrt ist nachvollziehbar.

## AP-50 Schleichfahrt zum Selberfliegen `[x]` (Wunsch von Jojo, 25.12.2026, E-061)

- **Kern:** `stealth.rs`: Sichtweite aus Schub, Düsen und Größe, Jäger mit drei Stimmungen, Vermutung über den Ort des Schiffs, Köder, Hafen, Hinweis zum Bremsen. Das alte Lagebild (`tactics.rs`) und die schweren Lenkwaffen sind entfernt
- **App:** Seite „Schleichfahrt“ mit der normalen Flugansicht, Startkarte, Anzeige „wie weit sieht man mich“ mit Hinweis zum nächsten Schritt, Stimmung der Jäger an ihren Markierungen, auf der Karte Sichtkreise, Hafen und die Stelle, an der gesucht wird
- **Tests:** `core/tests/stealth.rs` rechnet Sichtweiten und Bremsweg von Hand nach und prüft mit einem Testpiloten, dass leise Fliegen sich lohnt. `app/test/stealth.test.ts`. Bilder mit `flight.mjs sneak`

**Grenzen:** Sonne, Erde im Hintergrund und Stationen im Weg spielen für die Sicht keine Rolle. Mit „Tempomat“ oder „Assistent“ gibt der Computer Gas, dunkel fliegt es sich dann schlecht.

**Abnahme:** 🧑 ohne Erklärung verständlich, spannend, richtig schwer.

## AP-51 Vorab berechnetes Licht `[x]` (Wunsch von Jojo, 25.12.2026, E-062)

- **Licht:** `npm run light` (in `app/`) verfolgt Strahlen von den sichtbaren Leuchten durch alle 41 Räume und Brücken und schreibt eine Datei von 357 kB (`scripts/bake-light.ts`, `light-rooms.ts`, `rays.ts`)
- **Bild:** ein einziges Licht für alles an Bord (`probe3d/inside/light.ts`) statt fünf Punktlampen und Spiegelbild. Menschen, Türen und der eigene Körper bekommen das Licht des Ortes, an dem sie sind
- **Aussehen:** Lichtkegel an Wänden, weiche Schatten, sichtbare Decken, die Kuppel der Halle leuchtet vom Rand her
- **Sonne:** scheint zu Fuß nur noch durch Fenster. Vorher reichte ihre Schattenkarte wenige Meter weit, dahinter kam sie durch die Wände
- **Tests:** `light.test.ts`: Datei gehört zu den heutigen Räumen, kein Raum ist finster oder grell, Punkte landen an der richtigen Stelle, Strahlen treffen die nächste Wand
- **Nachtlauf:** Vier Grenzen der Leistungsprüfung waren seit AP-48 überschritten, der Nachtlauf wäre rot geworden. Die Raumanzüge belegen 3,9 MB im Grafikchip (sie liegen bereit, damit das Anziehen nicht ruckelt), der freie Flug hat 239 statt 209 Zeichenaufträge (Türme und Rohre, dazu der Verkehr am Hafen). Das Gefecht maß ein Schiff ohne Pilot, das jetzt mitten in der Messung stirbt: Dort fliegt nun der Bordcomputer. Die Grenzen sind entsprechend neu gesetzt

**Grenzen:** Licht fällt nicht durch offene Türen, harte Schatten wirft nur die Sonne. Auf dem iPhone gemessen: An Bord 59 und 60 statt 46 Bilder pro Sekunde (`LEISTUNG.md`).

**Abnahme:** 🧑 Räume gefallen, Messflug zeigt an Bord weniger Zeit als vorher.

## AP-52 Gieren ohne Rollen, Gefechtsstand zum Rollen, Messflug-Knopf `[x]` (Hinweise von Jojo, 26.12.2026)

- **Gieren:** Weit weg von Stationen legte sich das Schiff mit bis zu 43 Grad in die Kurve wie ein Flugzeug, das war einmal Absicht. Jetzt bleibt es gerade. Zeigt die Nase schräg nach oben oder unten, dreht es genau so viel mit, dass der Horizont waagerecht bleibt, statt erst zu kippen und sich danach aufzurichten. Nahe am Lot nach oben und unten gibt es keinen Horizont, dort lässt es das (`helm.rs`)
- **Gefechtsstand** und alle anderen Fenster neben der Anzeige lassen sich rollen, wenn sie nicht ganz hinpassen (quer gehalten fehlte das Schadensbild)
- **Messflug:** Das erste Tippen wechselt sofort die Seite, weiteres Tippen startet nichts mehr. Neuer Messflug ausgewertet (`LEISTUNG.md`)
- **Tests:** `yaw_does_not_roll_the_ship`, `bench.mjs` tippt dreimal

**Abnahme:** 🧑 im Flug.

## AP-53 Wellen mit echten Schiffen `[x]` (Wunsch von Jojo, 26.12.2026, E-063)

- **Kern:** `waves.rs` stellt die Wellen zusammen und lässt sie anfliegen, für den Flug allein (`Assault`) und für Räume (`arena.rs`). `bots.rs`: gemeinsame Salven, Auffächern, Rollen je Klasse, Deckung, Ausweichen vor Zusammenstößen, höchstens zwei Raketen je Drohne. `combat.rs`: Turm der Drohnen, Flicken in der Pause. Der Bordcomputer kämpft jetzt auch gegen Schiffe
- **App:** Karte vor dem Gefecht mit Schiff und Stufe, Stand der Wellen unter dem Tempo, Ansagen, Rufnamen der Gegner, überstandene Wellen am Ende. Im freien Flug lassen sich Wellen unter „Gegner rufen“ starten
- **Tests:** `core/tests/waves.rs`: Schiffe werden mehr, Hafen hält sie auf, Salven aus 2,6 bis 4,8 km treffen binnen 2,5 s ein, niemand rammt, eine Lenkwaffe reicht für eine Drohne nicht sicher
- **Ohne Ruckler:** Schiffe jeder Klasse und ihr Bild aus der Ferne werden gebaut, solange die Karte vor dem Gefecht zu sehen ist (`Fleet.prepare`). Vorher stand das Bild beim ersten Gegner einer Klasse 128 ms, hier im Container gemessen, jetzt 24 ms. `hitch.mjs` prüft das jede Nacht (`waves`)
- **Erkenntnis:** Ohne Ausweichen rammten sich Computerpiloten bei 400 m/s ständig, das kostete die Albatross fast jedes Gefecht

**Grenzen:** Angreifer erscheinen plötzlich in 9 km. Die Messszene „Gefecht“ hat jetzt drei Lenkwaffen im Anflug statt zwei, Zahlen von früher sind nur ungefähr vergleichbar.

**Abnahme:** 🧑 Stufen, Länge und Gefühl.

## AP-54 PDCs auf das gewählte Ziel, Ausrichten auf Schiffe `[x]` (Hinweise von Jojo, 26.12.2026)

- **Ursache:** Von Hand schossen die PDCs nur auf das, was der Nase am nächsten war, höchstens 25° daneben und 6 km weit. Sonst feuerten sie geradeaus. Den angetippten Feind kannten nur die Raketen
- **Kern:** `Controls::target` ist das gewählte Ziel, es geht im Mehrspieler mit über die Leitung. Keine Grenze mehr für Winkel und Entfernung, nur jeder Turm für sich kann nicht durch den eigenen Rumpf oder die eigene Flamme schießen. Fliegen die Schüsse länger als 3 s, kommen sie in weniger, größeren Bündeln, damit nie mehr davon unterwegs sind. Computergegner schießen wie bisher
- **App:** Ein Feind wird angetippt, auch über seinen Pfeil am Bildrand, und bleibt gewählt, wenn die Rakete weg ist. „Ausrichten“ (Taste N) dreht die Nase zu Feinden, Drohnen, Freunden und zivilen Schiffen, auch von der Karte aus. Die PDC-Taste leuchtet ab 5 % Trefferchance
- **Tests:** Ziele hinter, neben und über dem Schiff in 8 bis 60 km, während ein anderer Feind vor der Nase steht; Trefferquote aus 7 km gegen die angezeigte Chance

**Abnahme:** 🧑 im Gefecht.

## AP-55 Entern, Kampf zu Fuß, Menschen an Bord `[x]` (Wunsch von Jojo, 26.12.2026, E-064)

- **Kern:** `person.rs` rennen, springen, ducken, Waffe. `folk.rs` Besatzungen und Stationsleute mit Tagesablauf, Ausweichen, Verteidigung. `boarding.rs` Kapsel, Anzug, Loch, Kapern, Schiffswechsel. `inside.rs` Wegfindung, Möbel als Deckung, Einbruchstellen. `Assault::raid` stellt ein treibendes Schiff zum Üben hin
- **Netz:** Gang, Waffe, Kapseln, Löcher und Menschen gehen über die Leitung. Wer sich ans Steuer eines gekaperten Schiffs setzt, wechselt auf dem Server
- **App:** Haltungen für alles, was Menschen tun (`inside/poses.ts`), eigene Hände mit Waffe, Mündungsfeuer, Treffer, Loch in der Wand (`inside/skirmish.ts`), Kapsel und Anzug von außen, Sicht aus der Kapsel (`boarders.ts`), Fadenkreuz und Schaden (`inside/aim.ts`), Tasten, Töne, Start „Entern“ im Simulator. Gegner tragen dunkle Anzüge
- **Bedienung:** Finger auf dem Bild dreht den Kopf, auch der auf der Feuertaste. Am Rechner Maus, WASD, Umschalt rennen, Leertaste springen, C ducken, R nachladen, Q Waffe, E Aufzug und Steuer
- **Tests:** Regeln im Kern (`core/tests/`), Entern und Kapern über die Leitung (`net/tests/net.rs`), Haltungen und Texte in der App. `tools/dev/boarding.mjs` entert zu zweit mit echtem Server, `flight.mjs prey` allein

**Grenzen:** Computergegner verteidigen sich, entern aber nicht selbst (seit AP-56 doch). Kein Entern im Universum.

**Abnahme:** 🧑 allein und zu zweit.

## AP-56 Durchbrennen neu, Raketenvorrat, Gegner entern `[x]` (Hinweise von Jojo, 26.12.2026, E-065)

- **Ursachen:** Die Kapsel flog fast 4 m durch die Hülle hindurch und wieder zurück, und das Loch war nur ein Bild auf der Wand. „Keine Raketen“ und „nur eine PDC feuert“ hatten denselben Grund: Das gekaperte Übungsschiff war zerschossen und blieb es
- **Kern:** Rohre, Vorrat und Lader je Klasse (`arsenal.rs`). Die Kapsel bremst so, dass sie vor der Hülle steht, dann zieht sie sich heran, erst danach brennt sie. Computergegner entern (`State::wants_to_board`). Kapseln sind wählbare Ziele der PDCs. Wer kapert, bekommt ein Schiff, auf dem alles geht
- **App:** `breach.ts` mit Schnitt, Glut, Funken, Rauch und einem wirklich ausgestanzten Loch (`punch`), dahinter die aufgerissene Wand und der Weg in die Kapsel. Wer entert, fliegt mit der Kamera hindurch, Begleiter und Gegner steigen nacheinander nach. Rohre und Vorrat unter der Anzeige oben links, im Bordbildschirm und auf der Startseite. Kapseln in Rosa im Bild, im Hologramm und auf der Karte, mit Warnung und Zeit bis zum Anlegen
- **Tests:** Kapsel und Anzug berühren die Hülle nie, bevor sie anliegen, und kommen bei jeder Klasse durch; Laden, Vorrat, Kapern; das gestanzte Loch hat die richtige Fläche. Angesehen als Bildfolge (`film:`) auf allen drei Schiffen, von beiden Seiten

**Grenzen:** Von außen sieht man im Rumpf nach dem Einbruch kein Loch, nur den Schnitt. Gemessen wurde hier ohne echtes Handy.

**Abnahme:** 🧑 im Gefecht und beim Entern.

## AP-57 Gashebel ohne Höhe, iPhone 14 flüssiger `[x]` (Hinweise von Jojo, 26.12.2026)

- **Gashebel:** Safari nannte eine Fensterhöhe nahe 0. Hebel und Hologramm rechnen damit, alles andere hängt an der Seite selbst. Die App misst jetzt, was wirklich gezeichnet wird (`page-size.web.ts`), auf allen Seiten
- **Quer:** Meldungen wie „Andocken frei“ stehen neben den oberen Tasten statt darüber
- **iPhone 14:** Messflug in `docs/LEISTUNG.md`. Bei Überlast fallen zuerst die Kontaktschatten weg, dann erst Bildpunkte
- **Tests:** Der Browser-Test `touch` täuscht die falsche Höhe vor. Die Anpassung läuft mit den Zahlen des iPhone 14

**Abnahme:** 🧑 auf dem iPhone 14 an Bord.

## AP-58 Ruckeln beseitigen `[x]` (Hinweise von Jojo, 26.12.2026, E-066)

- **Ursachen:** Beim Wechsel zwischen Brücke und außen entstand die größte Schattenkarte jedes Mal neu. Die Karte war ein zweiter Renderer, der bei jedem Öffnen von vorn gebaut wurde. Die Auflösung ging alle paar Sekunden versuchsweise hoch und wieder runter, und jeder Schritt legt alle Zwischenbilder neu an
- **Test je Gerät:** Ohne eigene Wahl probiert das Spiel vor dem ersten Flug ein paar Sekunden aus, was das Gerät schafft, und bleibt dann dabei. „Neu ausprobieren“ in den Einstellungen. Wer eine Stufe wählt, behält sie
- **Karte:** wird nach dem Start in kleinen Stücken vorbereitet und bleibt bestehen, solange man fliegt
- **Ruckler** werden mit ihrer Ursache gemerkt und lassen sich auf der Seite „Messflug“ abschicken
- **Tests:** Profile mit den Messwerten von iPhone 14 und 15 Pro, Regeln der Auflösung, `hitch.mjs` zählt jetzt auch die Programme der Karte, `flight.mjs … slow` prüft den Gerätetest

**Grenzen:** Gezählt und nachgestellt wurde ohne echtes Handy. Ob es sich flüssig anfühlt, zeigt nur das Gerät. Fällt ein Bild unter zehn Bilder pro Sekunde, wechselt die Stufe doch mitten im Flug. Die offene Karte belegt nun die ganze Zeit etwa 30 MB, auf „Niedrig“ wird sie deshalb wie früher erst beim Öffnen gebaut.

**Abnahme:** 🧑 Wechsel zwischen außen, Brücke und Karte ohne Hängen.

## AP-59 bis AP-61 Schwere, Schweben, Schiffe als Turm `[x]` (Wunsch von Jojo, 26.12.2026, E-066)

- **Schwere (Kern, `weight.rs`):** Aus Schub, Drehung und Drehbeschleunigung des Schiffs folgt für jeden Ort, wohin etwas fällt, mit Corioliskraft. Server und Handy rechnen bitgleich
- **Menschen:** gehen, wenn etwas sie auf den Boden drückt oder die Magnetschuhe halten. Reißen sie ab oder sind aus, schweben sie, stoßen an Wände, verletzen sich bei harten Aufschlägen und können sich festhalten, ziehen und abstoßen. Gilt genauso für Crew, Enterer und Verteidiger. Fliegt man ruhig weiter, während drei Enterer an Bord kommen, verliert man die Brücke in 3 (Kestrel), 20 (Heron) und 11 (Albatross) von 60 Fällen. Dreht man das Schiff dabei kräftig, höchstens in 2, weil niemand vorankommt
- **Schonend fliegen:** Der Bordcomputer dreht sachter, wenn beim eigenen Schiff jemand zu Fuß unterwegs ist und niemand angreift. Ohne das warf schon das Andocken Leute von der Brücke
- **Schiffe:** neue Decks quer zum Schub, Kestrel vier, Heron fünf, Albatross sechs, dazu der Gang zur Brücke. Der Schacht führt mit Aufzug und Leiter bis zur Schleuse im Bug und weiter in die Station. Tippt man im Aufzug noch einmal, fährt er ein Deck weiter. Schwebt jemand heran, gehen die Luken in den Decks auf
- **Brücken:** Was hinten war, ist unten. Die Sitze liegen wie in einer Rakete über einem, mit Gurten. Der Kapitän der Albatross sitzt jetzt
- **Bild:** eigener Körper und Haltungen im Schweben und am Haltegriff, Räume in beliebiger Lage zueinander samt Licht, weicher Übergang, wenn „oben“ sich ändert
- **Bedienung:** Unter dem Ort steht das Gewicht. Tasten für Magnetschuhe (am Rechner B), Festhalten und Abstoßen
- **Werkzeug:** `npm run light` rechnet nur noch geänderte Räume und nutzt alle Kerne
- **Tests:** Schwere gegen von Hand nachgerechnete Werte (Schub, Drehung, Coriolis), jeder Ort zu Fuß erreichbar, Weg von der eigenen Brücke auf die eines anderen Schiffs, Entern. Zwei Handys mit echtem Server (`room.mjs --visit`). Angesehen auf allen drei Schiffen, hoch und quer

**Grenzen:** Lose Gegenstände bleiben liegen. Kapseln für den langen Weg durch Carillon kommen mit AP-64. Niemand steigt sichtbar in den Sitz über sich, man wechselt in einer Kamerafahrt. Gemessen wurde ohne echtes Handy.

**Abnahme:** 🧑 Man kommt ohne Anleitung schwerelos durch ein Schiff.

## AP-62 und AP-63 Mond als Ort, Tidewater von außen `[x]` (Wunsch von Jojo, 26.12.2026, E-066)

- **Mond (Kern, `body.rs`):** Ein Schiff fliegt um die Erde oder um den Mond, jeweils unter deren Schwerkraft. Der Mond steht dort, wo er wirklich ist, die Erde auch
- **Tidewater (Kern, `station.rs`):** Umlaufbahn in 3.000 km Höhe, 30° geneigt, 8 h 08 min je Umlauf. Die Längsachse zeigt zum Nordpol der Ekliptik, so folgen die Solarfelder der Sonne mit einer einzigen Drehung. Vier Röhren mit je zwölf Liegeplätzen, Freigabe, Andockcomputer und Kollisionsschutz wie an den alten Stationen, zehn Schiffe Verkehr
- **Mond von nahem (`moon-globe.ts`):** scharfe Schatten, kein Dunst, rückstrahlendes Mondgestein. Die Erde steht als kleine Scheibe am Himmel
- **Tidewater im Bild (`tidewater.ts`):** Werft mit zehn Kammern und acht Schiffen in verschiedenen Baustufen (`halfBuilt` schneidet sie aus den fertigen Modellen und zieht Spanten durch den Rest), Schweißlicht, Docks mit Fracht, drehender Zylinder mit Glasenden und der Landschaft dahinter, drei Reihen Solarfelder
- **Schnellreise:** in der Karte und im Universum unter „Zum Testen“, als Test gekennzeichnet. Nicht unter Beschuss
- **Anzeigen:** Karte, Hologramm, Bordbildschirme, Bahndaten und Startseite kennen den Mond. Ziele sind nur die Stationen an dem Himmelskörper, um den man gerade fliegt
- **Fehler gefunden:** Wer die Karte sofort nach dem Start öffnete, sah nur Beschriftungen ohne Bild (seit AP-58). Behoben
- **Tests:** Umlaufzeit und Bahngeschwindigkeit nach Kepler nachgerechnet, jeder der 48 Ports frei erreichbar, Andocken mit dem Computer, zwei Spieler an Mond und Erde (Kern, Netz), Ports im Bild dort, wo der Kern sie hat. Angesehen hoch und quer: von allen Seiten, bei Tag und Nacht, von der Brücke, in der Karte

**Grenzen:** Die Station ist 4,8 km lang statt der geplanten 4 km, weil die Solarfelder Abstand zum Zylinder brauchen. Hinein kommt man erst mit AP-64. Die Krater aus der Nähe sind zum Teil erfunden: Das Farbbild des Mondes ist echt, die Höhen sind daraus abgeleitet und mit Kratern ergänzt, weil die Höhenkarte der NASA von hier nicht erreichbar war. Von Hand von der Erde zum Mond fliegen geht nicht. Gemessen wurde ohne echtes Handy.

**Abnahme:** 🧑 mit der Schnellreise nach Tidewater, einmal um die Station fliegen und andocken.

## AP-64 Tidewater von innen, erste Fassung `[x]` (Wunsch von Jojo, 26.12.2026, E-066)

- **Station (Kern, `gateway.rs`):** Docks mit 24 Hallen für die 48 Liegeplätze, Verbindungsgänge, Ring zum Zylinder, Gang in seiner Achse, Nabe, ein Park von 80 m Durchmesser unter der mittleren Speiche und darunter drei Ebenen mit Messe, Krankenstation, Lager, Wohnungen und Gärten. Von der Werft der Leitstand und eine Galerie mit Blick auf die Schiffe im Bau
- **Schwere:** In den Docks schwebt man, im Park zieht es mit 0,93 g nach außen, in den Ebenen darunter etwas stärker. Der Weg durch den Ring wechselt vom ruhenden in den drehenden Teil
- **Kapselbahn (Kern, `rail.rs`):** 27 Halte. Beschleunigt mit 0,8 g, höchstens 140 m/s, in der Speiche 20 m/s. Am längsten dauert es vom entferntesten Liegeplatz bis in den Park, 68 s. Von der Werft sind es 57 s. Auf Carillon fährt in jedem der acht Arme eine Kapsel, neun Sekunden statt eines langen Wegs
- **Bedienung:** Neben einer Kapsel erscheint die Taste „Kapsel“ mit den Zielen und der Fahrzeit, das eigene Schiff zuerst. Unterwegs kann man sich umsehen
- **Tag und Nacht:** Die Röhre in der Achse leuchtet von 6 bis 21 Uhr Weltzeit. Nachts bleibt ein schwaches Licht, in den Häusern leuchten Fenster
- **Bild:** Hinter dem Park geht die Landschaft des Zylinders weiter und wölbt sich über einem. Sie wird nur von der Röhre beleuchtet, nicht von der Sonne. Gleiche Räume werden einmal gebaut und einmal beleuchtet: 123 Räume der Docks aus 16 Vorlagen
- **Weniger Arbeit:** Wo keine Sonne hereinkommt, entsteht ihre Schattenkarte nur noch selten. Das spart im Park gut ein Drittel der Eckpunkte
- **Zusammen:** Andere sieht man in ihren Kapseln vorbeifahren
- **Fehler gefunden:** Die wartende Kapsel hing in der Nabe in Kopfhöhe, Wege liefen über den Aufzug, die Wiesen leuchteten nachts
- **Tests:** Fahrzeiten von Hand nachgerechnet, jeder Halt und jeder Raum erreichbar, keine Sprünge beim Übergang in den drehenden Teil, Schwere im Zylinder, Zahl der Raumvorlagen, Ziele der Kapsel. Angesehen hoch und quer, bei Tag und Nacht

**Grenzen:** Es gibt ein Wohnviertel, der Rest des Zylinders ist Kulisse (seit AP-69 begehbar und rund). An jedem Halt wartet immer eine Kapsel. Laufende Griffe für kurze Wege fehlen noch. In die Kammern der Werft kommt man nicht, man sieht sie durch Fenster. Andere in schnellen Kapseln können im Bild etwas nachhinken. Gemessen wurde ohne echtes Handy.

**Abnahme:** 🧑 vom Schiff ohne Anleitung in den Park und zurück.

## AP-65 Weniger Arbeit pro Bild `[x]` (Wunsch von Jojo, 26.12.2026, E-066)

- **Weniger Dreiecke:** Schiffe und Stationen haben jetzt drei Stufen statt zwei: nah, mittel mit gut der Hälfte der Dreiecke, fern als ein einziges Netz. Jeder Abschnitt einer großen Station entscheidet für sich, ebenso jeder drehende Teil. Schattenkarten und die kleine Bugkamera nehmen die einfache Form, solange der Port weiter als 160 m weg ist. Sterne sind Dreiecke statt Vierecke
- **Weiche Schatten in Räumen vorab ausgerechnet:** eine Karte aller Böden (365 kB, `scripts/bake-floors.ts`, läuft mit `npm run light`). In Räumen rechnet Hoch sie nicht mehr in jedem Bild, Ultra weiterhin. Mittel und Niedrig hatten bisher keine
- **Sparsameres Leuchten:** ein Viertel der Größe, gleich im Bild
- **Schatten der Sonne an Bord:** werden für einen, der nur dasteht und atmet, nicht mehr in jedem Bild neu gezeichnet, sondern in jedem dritten
- **Gemessen** (Hoch, iPhone-Größe, gezählt, gegen den Stand vor dem Paket): vor der Station 55 % weniger Ecken, 7 % weniger bewegte Daten, 10 % weniger Puffer. In der Halle 8 % weniger Ecken und Daten, zwei Durchgänge weniger. Speicher gleich
- **Fehler im Kampf gefunden:** Seit dem Entern (PR #73) flogen die Geschosse der Drohnen durch jedes Schiff hindurch, ohne zu treffen: „von niemandem geentert“ und „gehört zu keiner Seite“ waren dieselbe Zahl. Aufgefallen ist es, weil im Rucklertest ein Schiff nicht mehr untergehen wollte. Behoben, mit Test (`combat.rs`). Drohnen sind damit wieder so gefährlich wie am 26.12. morgens
- **Fehler gefunden:** Werte, die für alle Dinge zugleich gelten, kommen bei ruhenden Dingen nur an, wenn sie zum Bild gehören (`setGroup(renderGroup)`)
- **Tests:** Stufen und Abstände (`far.test.ts`), Bodenkarte passt zu den Räumen und ist an den Wänden dunkel (`light.test.ts`). Alt und neu nebeneinander angesehen: Anflug, Docks, Zylinder, Triebwerk, Halle, Räume

**Grenzen:** Auf den Brücken rechnet Hoch die Kontaktschatten weiter in jedem Bild. Neben dem drehenden Zylinder von *Tidewater* entsteht die nahe Schattenkarte weiter in jedem Bild, kostet aber nur noch ein Viertel. Gemessen wurde ohne echtes Handy. TAAU und verkleinerte Texturen kommen später.

**Abnahme:** 🧑 Messflug auf einem iPhone, dazu ein Blick auf Schiffe und Räume.

## AP-66 Aufstehen im Flug `[x]` (Rückmeldung von Jojo, 27.12.2026, E-067)

- **Schub und Kurs bleiben**, wenn man aufsteht (`Watch` in `sortie.rs`). Vorher bremste der Bordcomputer jedes Schiff ohne Steuermann bis zum Stillstand, daher die 0,2 g bei 200 m/s
- **Ab 1,5 g bleibt man sitzen:** Knopf rot, mit der Zahl darauf
- **Der Bordcomputer übernimmt rechtzeitig** vor Stationen, Atmosphäre, Mondboden und leerem Tank
- **Autopilot bremst mit dem Haupttriebwerk,** wenn er zu schnell für einen Port ist. Bisher nahm er nur die Steuerdüsen und fuhr bei 300 m/s in eine Station (gefunden beim Testen)
- **Brücke:** Beim Aufstehen tauchten hinter einem Leute auf, weil die Crew erst dann verteilt wurde. Wer gerade noch auf seiner Brücke saß, findet sie jetzt, wie sie war
- **Startseite an *Tidewater*:** Die Kamera steht quer zu den Docks auf der Sonnenseite, näher am Schiff, und hält vor der Wand des Zylinders an. Die Wiese im Zylinder leuchtet auf der Karte nicht mehr
- **Tests:** Schub bleibt über 10 s, ohne Schub bremst nichts, bei 40 und 300 m/s auf eine Station zu bleibt das Schiff heil (`weight.rs`). Hoch und quer angesehen: Brücke der Heron, Startseite an drei Liegeplätzen

**Abnahme:** 🧑 mit Schub aufstehen, durch das Schiff gehen, wieder hinsetzen.

## AP-69 Das ganze Land in Tidewater `[x]` (Rückmeldung von Jojo, 27.12.2026, E-068)

- **Rund und überall begehbar:** 990 m lang, 2.337 m einmal herum. 72 Flächen mit 330 Häusern in Dörfern, Wäldern, Seen, Obstgärten, Feldern und gut 2.000 Bäumen, dazwischen Wege. Vorher war der Park eine ebene Scheibe von 42 m, um die sich am Rand die gekrümmte Umgebung hob
- **Kern:** Karte und Dinge in `country.rs`, einmal beim Übersetzen erzeugt. Wege, Bänke und Hindernisse gelten auch über die Linie hinweg, an der die Karte endet und neu beginnt. Menschen folgen den Spielern
- **Bild:** Boden, Wasser, Häuser, Bäume und Laternen rund (`inside/country.ts`), nahe Bäume und Bänke fein, ferne grob. Nachts leuchten Fenster und Wege. Oben steht, wo man ist (Dorf, Wald, Am See)
- **Kein Warten bei der Ankunft:** Das Land wird während der Kapselfahrt fertig gemacht. Ab dann im Rucklertest kein neuer Shader und höchstens 33 ms Rechenzeit je Bild (`hitch.mjs --ways park`)
- **Nebenbei behoben:** Wer von einer leeren Brücke aufstand, wartete beim ersten Menschen, dem er begegnete, auf dessen Shader
- **Tests:** einmal rundherum und zurück am Start, nichts steht auf einem Weg, überall ist jemand (`gateway.rs`), Aufrollen und Zurück (`roll.test.ts`). Angesehen hoch und quer, Tag und Nacht, mit WebGPU und WebGL, am Glas, im Dorf, am See und von außen

**Grenzen:** Der Absturz am Rand des alten Parks ließ sich im Container nicht nachstellen. Seine wahrscheinliche Ursache, die Kante selbst, gibt es nicht mehr; ob er weg ist, zeigt erst das iPhone. Häuser im Land haben kein Inneres. Ferne Menschen sieht man nicht.

**Abnahme:** 🧑 im Park losgehen, bis an ein Ende und einmal rundherum.

## AP-67 Leiter und Aufzug getrennt `[x]` (Rückmeldung von Jojo, 27.12.2026, E-069)

- **Zwei Wege:** Der runde Schacht in der Mitte gehört der Leiter, mit einer Luke in jedem Deck. *Heron* und *Albatross* haben daneben eine geschlossene Kabine mit Türen, die *Kestrel* ist dafür zu klein. Vorher fuhr eine Plattform im Leiterschacht
- **Klettern statt Schweben:** Hände und Füße greifen Sprosse für Sprosse, bei anderen und in der eigenen Sicht. Tempo nach Gewicht (`CLIMB` in `person.rs`), der Stick kehrt auf halbem Weg um. Wer mit gehaltenem Stick durch den Port kommt, klettert weiter hinein statt wieder hinaus (`universe.rs`)
- **Kern:** `Shaft` für beide Wege, Wände der Kabine als Hindernis, Wegsuche wägt Leiter und Aufzug ab. Im Raum mit anderen übertragen
- **Bild:** Luken, Türen, Kabine mit eigenem Licht. Ist sie unterwegs, ruhen die Räume dahinter
- **Tests:** Klettern und Fahren (`weight.rs`), Kabine erreichbar und dicht (`inside.rs`), Hände und Füße auf Sprossen (`inside.test.ts`), im Rucklertest kein neuer Shader (`hitch.mjs --ways decks`). Angesehen in allen drei Schiffen, hoch und quer, mit WebGPU und WebGL

**Grenzen:** Die Kabine wartet auf jedem Deck, zwei Menschen können also gleichzeitig auf verschiedenen Decks einsteigen.

**Abnahme:** 🧑 in der *Heron* einmal mit der Leiter und einmal mit dem Aufzug von der Brücke zur Luke.

## AP-68 Kapseln zum Einsteigen `[x]` (Rückmeldung von Jojo, 27.12.2026, E-070)

- **Auf dem Boden statt an der Decke:** An jedem Halt steht eine mannshohe Kapsel mit zwei Sitzen und Türen auf beiden Seiten. Vorher hing eine flache Schale unter der Decke, in die niemand passte
- **Fahrt:** einsteigen, hinsetzen, Türen zu, durch die Luke in den Tunnel sinken, fahren, auftauchen, aufstehen. Der Sitz dreht sich auf halber Strecke, der Schub drückt immer in die Lehne
- **In den Zylinder** geht es außen an der Speiche hinunter, mit Blick über das Land
- **Kern (`rail.rs`):** eine Strecke aus geraden Stücken, je mit Tempo, Schub und Drehung. Wartende Kapseln sind Hindernisse, um die alle herumgehen
- **Bild (`inside/rail.ts`):** Kapsel, Luke und Tunnel sind einmal gebaut und werden auf Vorrat gezeichnet. Andere sieht man in ihren Kapseln sitzen
- **Fehler gefunden:** Zwischen Kapsel und Gangwand blieben 5 cm frei, dort wollten Menschen hindurch und hingen fest. Die Wegsuche nimmt solche Spalte jetzt nicht mehr. Zivile Schiffe wurden nicht vorab fertig gemacht, das erste nahe ließ das Bild kurz stehen
- **Tests:** Fahrzeit in *Carillon* von Hand nachgerechnet, Schub von jedem Halt zu jedem anderen immer im Rücken, keine Sprünge, Halte frei erreichbar (`gateway.rs`, `inside.rs`). Angesehen hoch und quer in *Tidewater* und *Carillon*

**Grenzen:** An jedem Halt wartet immer eine leere Kapsel, sie begegnen einander nie. Der Tunnel führt gerade durch die Stelle, an der sich der Zylinder zu drehen beginnt.

**Abnahme:** 🧑 von den Docks in den Park und zurück, dazu einmal durch einen Arm von *Carillon*.

## AP-70 Auswahl, Funk und Kamera im Flug `[x]` (Rückmeldung von Jojo, 27.12.2026, E-071)

- **Lenken gleich nach dem Ablegen:** Bis das Schiff frei war (an *Tidewater* 17 s), galt der rechte Stick nicht. Jetzt dreht es sich, sobald rundum Platz ist: *Kestrel* nach 1,4 s, *Albatross* nach gut der Hälfte des Weges
- **Nichts ist vorgewählt:** Nach dem Ablegen ist kein Ziel markiert. Antippen wählt, nochmal antippen oder ins Leere tippen wählt ab. Vorher war das Ziel des Autopiloten immer eingeblendet, und neben einer nahen Station galt fast das ganze Bild als Station. Jetzt zählt nur noch ihr Rumpf
- **Infos zum Gewählten** stehen neben dem Hologramm, im Hochformat darunter: Name, Entfernung, Annäherung, Freigabe. Darunter der Funkknopf, der die Möglichkeiten ausklappt, vorerst „Andocken anfragen“
- **Kamera frei oder am Schiff:** kleiner Knopf unter dem Hologramm. Frei behält die Kamera ihre Richtung, das Schiff dreht sich unter ihr. Zurück schwenkt sie weich
- **Tests:** Drehen beim Ablegen (`tidewater.rs`, `near.rs`), Wählen und Abwählen (`sortie.test.ts`), Lektion, Markierungen und Karte im Browser. Angesehen hoch und quer

**Grenzen:** Schiffe antworten noch nicht auf Funk.

**Abnahme:** 🧑 ablegen und sofort drehen, Station antippen, anfragen, ins Leere tippen, Kamera umschalten.

## AP-71 Milchstraße und Sterne nach dem Foto der NASA `[x]` (Rückmeldung von Jojo, 27.12.2026)

- **Ursache des braunen Nebels:** Helle Stellen waren warm eingefärbt, die Karte stark weichgezeichnet. Dazwischen fehlten schwache Sterne
- **Jetzt:** kühles Blaugrau, zur Mitte hin leicht violett, schmaleres Band, feinere Staubbänder. Die Karte aus den Zählungen von *Gaia* ist schärfer (4096 × 2048, 250 kB)
- **Körnung:** Tausende schwache Sterne, dichter in der Milchstraße. Ihre Orte sind ausgedacht, die 41.411 hellen und die Dichte sind echt
- **Überall gleich:** Flug und Karte nutzen dieselben Zahlen (`app/src/star-field.ts`). Die Karte hatte bisher eine ausgedachte Milchstraße
- **Vereinfacht:** So hell sieht sie nur eine Kamera mit langer Belichtung, nicht das Auge

**Abnahme:** 🧑 im Flug von der Sonne weg und auf der Karte.

## AP-72 Brücke mit weniger Arbeit pro Bild `[x]` (Messflug vom 27.12.2026)

- **Eigener Rumpf** wird von der Brücke aus nicht mehr gezeichnet, er warf dort nur Balken vor die Fenster des *Kestrel*. Seinen Schatten behält er
- **Klappen des Schachts** auf anderen Decks wurden immer gezeichnet, auch unter dem Boden
- **Kontaktschatten** im Raum nur noch jedes zweite Bild, solange der Blick stillsteht. Schatten des Schiffs draußen nur jedes dritte
- **Anzeigen** mit 0,6 statt 0,75 der Schärfe, mehr zeigt das Handy ohnehin nicht. Bewegung der Menschen mit weniger Müll
- **Ruckler:** Klappen des Schachts, Becher und Pistole werden jetzt sicher vorab fertig gemacht. Becher und Pistole waren es nur, wenn man zufällig in ihre Richtung sah (`hitch.mjs`: 0 neue Shader)
- **Gemessen (`perf.mjs`, Hoch, *Heron*):** Zeichenaufträge 263 → 192, Ecken −21 %, bewegte Daten −18 %, Müll −24 %, Skriptzeit hier −14 %

**Grenzen:** Ob es auf dem iPhone für 60 Bilder reicht, zeigt erst ein neuer Messflug.

**Abnahme:** 🧑 Messflug auf beiden iPhones.

## AP-73 Wer lenkt, behält die Nase `[x]` (Rückmeldung von Jojo, 27.12.2026)

- **Ursache:** „Nase: Voraus“ (Bordcomputer oder Karte) blieb eingeschaltet. Der Stick unterbrach es nur, nach dem Loslassen drehte das Schiff zurück auf den Bewegungsvektor. Zu sehen war davon im Flug nichts
- **Jetzt** beendet der rechte Stick das Ausrichten, wie er schon den Autopiloten beendet. Das gilt auch für „Ausrichten“ auf ein Ziel. Neben dem Tempo steht „Nase: …“, solange der Computer sie hält
- **Ausgeschlossen:** Kern und Server. Mit Vollschub gedreht und losgelassen bleibt die Nase stehen, mit und ohne Rollen von Hand, für *Kestrel* und *Heron*, auch über einen Host
- **Nebenbei:** Hochkant lag die Warnung unter der Kamerataste, sie weicht ihr jetzt aus
- **Tests:** `sortie.test.ts`

**Abnahme:** 🧑 mit Vollgas drehen und loslassen, dann dasselbe nach „Nase: Voraus“.

## AP-74 Eine Sonne, die blendet `[x]` (Rückmeldung von Jojo, 27.12.2026)

- **Vorher** war sie so groß wie in echt (0,53°) mit einem kleinen Schein und sah aus wie ein heller Stern
- **Jetzt** wie im Foto: ausgebrannter Kern, weiter Schein, acht ungleich lange Strahlen und viele feine (`probe3d/sun.ts`). Der Schein entsteht in der Linse und liegt deshalb auch über dem Rand der Erde
- **Untergang:** Die Luft färbt sie dicht über dem Boden erst golden, dann rot, gerechnet mit derselben Luft wie der Rand der Erde. Hinter der Erde ist sie weg
- **Sterne** werden blasser, solange man in die Sonne schaut
- **Weit draußen** schrumpfen Scheibe und Schein mit der Entfernung. Das gilt im Cockpit der Reise, der Flug bleibt bei Erde und Mond
- **Tests:** Verdeckung und Farbe (`sun.test.ts`). Angesehen hoch und quer, mit WebGPU und WebGL, von außen und von der Brücke

**Grenzen:** Schiff und Station schneiden den Schein hart ab. Das eigene Schiff blendet nicht, wenn es die Sonne spiegelt.

**Abnahme:** 🧑 zur Sonne schauen, hoch am Himmel und beim Untergang. Stärke, Strahlen, Farbe?

## AP-75 Ton nach echten Regeln `[x]` (Wunsch von Jojo, 31.12.2026, E-072)

- **Still:** Was fremde Schiffe, Drohnen und Lenkwaffen trifft, hört man nicht mehr, egal wie nah. Auch die eigene Enterkapsel hört man nur beim Ablegen und wenn man selbst darin sitzt
- **Eine Liste entscheidet** (`app/src/combat/hearing.ts`): wo die Figur ist, wie viel Luft es dort gibt, ob der Helm zu ist. Jedes Geräusch kommt durch die Luft, durch die Hülle oder aus dem Lautsprecher. `sound.ts` macht daraus nur noch Klang. Die Liste kennt keine Kamera, darum klingen alle Ansichten gleich
- **Neu zu hören:** Lüftung und Pumpen, kleine Düsen, Klammern am Dock, Anstoßen, eigene Schritte und die anderer, Magnetschuhe, Sprossen, Türen, Aufzug, Kapseln, Wind im Zylinder von *Tidewater*, Atem im Helm, entweichende Luft
- **Wer woanders ist:** In der Station klingt die Station, auch die Meldungen des eigenen Schiffs schweigen. Auf einem geenterten Schiff hört man dessen Triebwerk und dessen Treffer
- **Ohne Luft** bleibt, was man berührt, und nur das Tiefe davon
- **Triebwerk** hat jetzt auch Töne, die ein Handylautsprecher spielen kann, vorher lag fast alles unter 100 Hz
- **Tests:** `hearing.test.ts` geht alle Ereignisse durch. Die Klänge sind im Browser gerechnet und auf Pegel geprüft, angehört hat sie noch niemand

**Grenzen:** Die Luft gilt für das ganze Schiff, noch nicht je Raum (AP-80). Stimmengewirr und Durchsagen in Stationen fehlen, ebenso Hall und Richtung. Das Cockpit der Frachtfahrt behält seinen eigenen, einfacheren Ton.

**Abnahme:** 🧑 Gefecht von der Brücke und von außen: Draußen explodiert es lautlos, das eigene Schiff dröhnt.

## AP-36a Zum Mond und zurück `[x]` (Auftrag von Jojo, 31.12.2026, E-075)

- **Im Universum** steht am Liegeplatz und im Flugmenü „Reise“. Drei Arten stehen zur Wahl, mit Dauer, Ankunft, Schub und Tank: *Schnell* (rund 4 h, 31–40 t von 120 t), *Schonend* (6–8 h, rund 20 t), *Sparsam* (höchstens 11 h, 7–9 t, die meiste Zeit schwerelos). Zurück geht es zu jeder der drei Stationen an der Erde
- **Ein Tippen genügt:** Das Schiff legt ab, gewinnt Abstand, zündet im richtigen Moment, dreht um, bremst und hält vor der Station. Bis zur Zündung lässt sich abbrechen. Unten steht, was es gerade tut und wie lange noch
- **Echt bleibt:** Ort, Tempo und Lage jede Sekunde, der echte Stand des Mondes, Verbrauch nach der Raketengleichung, Schwere an Bord nach Schub. Erde und Mond wachsen und schrumpfen im Bild, die Karte zeigt die Linie
- **Läuft ohne App weiter:** Die Startseite zeigt Ziel und Ankunft. Zwei Minuten nach der Ankunft dockt der Bordcomputer an, wenn niemand da ist
- **Kern:** `sim::passage`. Eine Reise sind wenige Zahlen, daraus rechnen alle denselben Weg in rund 2 ms
- **Tests:** `core/tests/passage.rs` (Weg, Abstände, Verbrauch, kein Sprung in Ort und Tempo), `net/tests/universe.rs` (ablegen, Server startet neu, morgens am Mond), `app/test/universe.test.ts`. Angesehen mit `tools/dev/passage.mjs`, das die Uhr vorstellt

**Grenzen:** Unterwegs steuert niemand, ausgewichen wird nicht. Schiffe auf Reise sieht man noch nicht auf der Karte der anderen (AP-36c). Ereignisse, Lohn und Morgenbericht folgen mit AP-36b.

**Abnahme:** 🧑 Abends ablegen und Reise starten, am nächsten Morgen am Mond andocken, ohne das Schiff zu wechseln.

## AP-84 Aufzug fährt wirklich `[x]` (Rückmeldung von Jojo, 01.01.2027, E-069)

- **Vorher** schloss sich nichts, und die Kabine war während der Fahrt nicht da: Man sah das eine Deck und dann das andere
- **Jetzt** steigt man ein, wählt das Deck, die Türen schließen, die Kabine fährt weich an, Lichter und Deckkanten ziehen am Schacht vorbei, am Ziel gehen die Türen auf. Andere sieht man in ihrer Kabine fahren
- **Kern:** `Person.shut` (Türen), `ride_to`, `cab_of`. Befehl `Order::RideTo` auch im Mehrspieler
- **Ton:** Türen, Ruck beim Anfahren und Halten, Motor je nach Tempo

**Grenzen:** Auf jedem Deck wartet immer eine Kabine. Zwei Menschen in einer Kabine fahren nur zusammen, wenn beide dasselbe Deck wählen.

**Abnahme:** 🧑 in der *Heron* mit dem Aufzug ganz hinunter und wieder hinauf.

## AP-85 Kleine Karte zu Fuß `[x]` (Wunsch von Jojo, 01.01.2027)

- **Oben rechts** ein Querschnitt des Decks oder der Halle mit leuchtendem Punkt und Blickrichtung, im Schiff daneben alle Decks übereinander. Tippen macht sie groß
- **Gezeichnet aus dem Plan des Kerns** (`core/src/inside.rs`), nach dem man auch läuft. Neue Räume erscheinen von selbst (`app/src/flight/foot-map.ts`)

**Abnahme:** 🧑 im Schiff, in *Carillon* und im Park von *Tidewater* ansehen.

## AP-86 Kapseln mit Plattform und ausgebautem Tunnel `[x]` (Rückmeldung von Jojo, 01.01.2027, E-070)

- **Nichts geht mehr durch den Boden:** Ein Deckel öffnet sich, die Kapsel steht auf einer Plattform zwischen zwei Masten und sinkt darauf durch den Schacht, mit 1,1 statt 2 m/s
- **Unter jedem Halt** liegt ein beleuchteter Raum mit Pumpen, Tür und Leiter
- **Tunnel:** Ringe, Laufsteg, Kabel, Schienen und Antrieb in der Wand. In der Kabine Lampen, Streckenanzeige, Feuerlöscher

**Abnahme:** 🧑 eine Fahrt in *Carillon* und eine in *Tidewater* von den Docks in den Park.

## AP-87 Verzeichnis der Karte `[x]` (Wunsch von Jojo, 01.01.2027)

- **„Verzeichnis“ statt der Reihe von Knöpfen,** hochkant unten, quer links. Fächer zum Auf- und Zuklappen: Gegner (nur wenn welche da sind), Stationen, Schiffe nach Entfernung, Himmelskörper mit ihren Monden
- **Jede Zeile** mit kleinem Bild, Art, Entfernung und ob es näher kommt. Ein Tippen schaut dorthin und klappt auf, was man weiß: ein Satz, Größe, Schwere, Tag, Umlauf, Lichtlaufzeit, bei Schiffen Klasse, Länge und Weg. Dazu Ausrichten, Ziel und Andocken anfragen
- **Die Karte rückt zur Seite,** damit das Gewählte neben dem Verzeichnis in der Mitte steht
- **Kern:** `scene::facts` und `scene::ways` (Schwere, Tag, Jahr, Entfernung, Licht), `civil::Vessel.way`. Geprüft gegen die Datenblätter der NASA
- **Bilder:** `node tools/dev/minis.mjs` rendert die 32 kleinen Bilder aus den echten Modellen auf einen Bogen von 101 kB. Neues Modell: Namen in `app/src/flight/minis.ts` ergänzen und neu rendern

**Grenzen:** Auf der Karte der Startseite fehlt der zivile Verkehr. Die Texte sind vorläufig 🧑.

**Abnahme:** 🧑 in der Karte einen Frachter, *Tidewater* und einen Mond des Jupiter finden.

## AP-88 Körper, die sich physikalisch bewegen `[x]` (Wunsch von Jojo, 01.01.2027, E-076)

- **Kern:** `limbs` rechnet für jeden Menschen Hüfte, Rumpf, Kopf, Arme und Beine aus Tempo, Gewicht und Boden aus. `troupe` tut das für alle, die man gerade um sich hat
- **Zu sehen:** Füße rutschen nicht, Schritte passen zu Tempo und Schwere, man lehnt sich in Kurven und Anlauf, federt beim Landen ab und fängt sich vor Wänden mit den Händen. Getroffene zucken dort, wo sie getroffen wurden. Wer außer Gefecht ist, sackt zusammen oder treibt in der Schwerelosigkeit davon
- **Der eigene Körper** ebenso: Der Blick wippt mit der berechneten Hüfte, Schritte klingen genau dann, wenn ein Fuß aufkommt, auch bei anderen
- **Bänke** haben keine Lehne mehr, weil man sich von beiden Seiten daraufsetzt, und Leute sitzen jetzt wirklich darauf statt davor
- **Tests:** `core/tests/limbs.rs`, `app/test/people.test.ts`. Ansehen: `flight.mjs … watch:me|walker|doesN,Abstand,Grad,Höhe`

**Grenzen:** Körper stoßen nicht gegeneinander. Klettern, Sitzen und Handgriffe sind weiter vorgegeben, nicht berechnet.

**Abnahme:** 🧑 im Park von *Tidewater* und schwerelos im Schiff gehen, rennen, springen, und jemandem beim Gehen zusehen.

## AP-89 Karte: Bahnen sehen, Himmelskörper im Verzeichnis, Versetzen `[x]` (Wunsch von Jojo, 01.01.2027)

- **Bahn des Gewählten:** Station, Schiff, Mond oder Planet zeigt seine Umlaufbahn aus jeder Entfernung, auch wenn die Kamera direkt davor steht. Vorher verschwand die Linie in der Nähe, und für Stationen gab es auf der Startseite gar keine
- **„Ganze Bahn“** unter jedem Eintrag fährt so weit zurück, dass der ganze Umlauf im Bild ist, mit dem Himmelskörper in der Mitte
- **Klein unter jeder Station:** „Orbit: Erde“ oder „Orbit: Mond der Erde“. Aufgeklappt Höhe, Umlauf und Tempo aus dem Kern (`station_ways`, `station_orbit`), Entfernungen jetzt auch auf der Karte der Startseite
- **Stationen stehen auch unter ihrem Himmelskörper,** neben den Monden
- **„Versetzen“** rechts in jeder Zeile einer Station, nur zum Testen: im Flug und von der Startseite aus, ohne an Bord zu gehen (`moveShip`). Unter Beschuss bleibt das Schiff, wo es ist. Ersetzt die Knöpfe „Test: nach …“

**Grenzen:** Ziviler Verkehr und Drohnen haben keine Bahn auf der Karte.

**Abnahme:** 🧑 eine Station wählen, ihre Bahn finden, und sich dorthin versetzen.

## AP-90 Konto `[x]` (Wunsch von Jojo, 01.01.2027, E-077)

- **Saldo** auf der Startseite und im Menü an Bord, dahinter die letzten 40 Buchungen. Eine Bank, 2.000 Cr zum Start, nie unter null
- **Versorgen** kostet jetzt: Treibstoff, Reparatur, Lenkwaffen, Köder, mit Preisen je Station. Ein Viertel von Tank und Hülle ist umsonst, damit niemand strandet
- **Privat:** Nur das Gerät mit dem Schlüssel bekommt Geld und Aufträge zu sehen, auch beim Abruf der Startseite

**Grenzen:** eine Bank, keine Kredite, keine Zahlungen unter Spielern.

**Abnahme:** 🧑 etwas kaufen und die Buchung finden.

## AP-36b Aufträge und Lohn `[x]` (E-049, E-077)

- **Kern:** `sim::trade`. Bretter folgen aus Station und Uhrzeit, ein Auftrag ist eine Liste von Etappen
- **An Bord:** Am Liegeplatz öffnet „Aufträge“ das Brett. „Ziel“ an einem Auftrag richtet das Schiff aus oder öffnet die Reise zum anderen Himmelskörper. Wer anlegt, hat abgeliefert, auch wenn das Schiff allein angekommen ist
- **Karte:** Im Verzeichnis steht bei einer Station, was dorthin soll
- **Startseite:** nächster Auftrag mit Restzeit, dahinter Konto, eigene Aufträge und Angebote der Station
- **Ansehen:** `node tools/dev/trade.mjs --shots` spielt einen Auftrag durch

**Grenzen:** Annehmen geht nur an Bord. Ladung sieht man nicht und wiegt im Flug nichts. Ereignisse, Morgenbericht und Logbuch der Frachtfahrt sind noch nicht im Universum (jetzt AP-36d).

**Abnahme:** 🧑 Auftrag annehmen, abliefern, Geld bekommen und es für Tank oder Reparatur ausgeben.

## AP-78 Löcher, wo es trifft `[x]` (E-073, E-078)

- **Kern:** `sim::wear` führt je Schiff höchstens 24 Spuren (Kerbe, Durchschuss, Krater, Delle, Brandfleck). Offene Stellen schützen nicht mehr, ein zerschossenes Gerippe trägt weniger Schub, Reparieren schließt die größten zuerst
- **Netz:** Alle sehen dieselben Spuren, auch wer später dazukommt. Im Universum bleiben sie gespeichert
- **Bild:** `probe3d/scars.ts` (Oberflächen mit Spuren), `skin.ts` (welche Platte man dort sieht), `pit.ts` (Hohlraum mit Spanten). Gas strömt aus den Löchern, der Rand glüht und kühlt ab
- **Ansehen:** `node tools/dev/flight.mjs --ship heron fight bare frames:30 scars:24,20 spot:7,12 wait:500 shot`

**Grenzen:** Stationen, zivile Schiffe und Innenräume fehlen noch (AP-79). Geparkte Schiffe Abwesender zeigen keine Spuren. Nicht auf einem iPhone gemessen.

**Abnahme:** 🧑 Nach einem Gefecht das eigene Schiff von außen ansehen: Sieht es echt aus, und läuft es flüssig?

## AP-79 Schüsse treffen alles `[x]` (E-073, E-079)

- **Kern:** `sim::scenery` kennt alles, was Schüssen im Weg steht: Stationen, zivile und geparkte Schiffe. Geschosse treffen auch die eigene Seite. Türme und Computergegner prüfen vorher die Linie
- **Spuren:** `sim::wear` führt sie auch für jedes Bauteil einer Station, das sich als Ganzes dreht, und für zivile Schiffe. Nach 20 Minuten sind sie geflickt
- **Bild:** `probe3d/worn.ts`. Nur getroffene Flächen bekommen die teurere Oberfläche
- **Ansehen:** `node tools/dev/flight.mjs undock bare struck:0,0,78,520,0,26 shot` (Schritt `struck`), auf Ruckler prüfen: `node tools/dev/hitch.mjs --ways struck`

**Grenzen:** Der Umriss im Kern ist gröber als das Bild, in Lücken des Modells bleibt kein Loch zurück. Nichts davon gibt es im Universum, dort wird nicht geschossen. Von innen sieht man noch nichts (AP-91). Nicht auf einem iPhone gemessen.

**Abnahme:** 🧑 Im Simulator an *Carillon* einmal mit den Geschützen auf die Station und auf einen Frachter halten, dann Deckung hinter der Station suchen.

## AP-91 Löcher von innen `[x]` (E-078)

- **Kern:** `Plan::pierced` und `Scar::gash` sagen, an welcher Wand ein Treffer in einen Raum kommt und wie dick die Hülle dort ist. Einschuss und Ausschuss ergeben dieselbe Stelle
- **Bild:** `inside/skirmish.ts` (`buildGash`) und `inside/interior.ts` (`tear`, `cut`). Die Wand wird wirklich durchschnitten, auch mit Schränken davor, mit demselben Verfahren wie beim Entern. Höchstens die zwölf größten Löcher je Schiff
- **Gemessen:** In zwei von drei Gefechten über fünf Minuten mit Kestrel und Heron am Autopiloten reißt mindestens ein Raum auf, bei der Albatross in einem von fünf. Die übrigen Treffer enden zwischen Hülle und Räumen. Ein Loch kostet hier ein Bild mit 25 bis 40 ms, keine neuen Shader (`hitch.mjs --ways gash`)
- **Ansehen:** `node tools/dev/flight.mjs --graphics high stay stroll:0.9,0.6 gash:1,0.9,24.2,-1.5,0,0,-1,0.5 eyes:95 shot`

**Grenzen:** Die Brücke hat eigene Wände und bekommt noch keine Löcher, obwohl bei der Kestrel jeder dritte Treffer in einen Raum dort ankommt (AP-92). Räume von Stationen bleiben heil, auch wenn außen ein Loch ist. Über ein Loch im Boden kann man noch laufen. Sterne sieht man nur durch Wände nahe an der Hülle, unter Böden und hinter Tanks ist es dunkel. Druck je Raum kommt mit AP-80. Nicht auf einem iPhone gemessen.

**Abnahme:** 🧑 Nach ein paar Treffern aufstehen, durchs Schiff gehen und durch ein Loch nach draußen sehen.

## AP-93 Waffen gehen immer `[x]` (E-080, Wunsch von Jojo, 01.01.2027)

- **Ursache:** Gegner im Umkreis von 2,5 km um eine Station waren unangreifbar, die Knöpfe grau. Der Schutz gilt jetzt nur am Dock und nach dem Ablegen (`sortie::State::shelter`)
- **Kern:** Rakete ohne Ziel (`launch(i, 0)`), zivile Schiffe als Ziel (`combat::Bystander`, `Harmed`, `Kind::harm`), Ersatz nach 20 Minuten (`replace_lost`), `Order::Arm` im Universum (`arm`, `can_disarm`, `truce`)
- **App:** Raketen- und PDC-Knopf nur noch gesperrt, wenn leer oder überhitzt. Im Gefecht lassen sich zivile Schiffe antippen, mit Zustand in Prozent. Schalter „Gefecht“ im Menü des Universums, „Waffen frei“ am Namen anderer
- **Ansehen:** `flight.mjs` mit `near:picked`: Kamera neben dem gewählten zivilen Schiff, auch nachdem es zerstört ist

**Grenzen:** Keine Strafe und kein Ausweichen ziviler Schiffe. Angedockte zivile Schiffe sind ebenfalls Ziele. Im geführten Flug und in der Schleichfahrt startet ohne Ziel weiterhin keine Rakete. Ein Kampf zwischen zwei Handys im Universum ist im Netztest geprüft, nicht von Hand gespielt.

**Abnahme:** 🧑 Im Simulator nahe Carillon kämpfen und ein ziviles Schiff abschießen. Im Universum zu zweit den Gefechtsmodus einschalten.
