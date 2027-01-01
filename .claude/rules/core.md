---
paths:
  - "core/**"
  - "lab/**"
  - "apps/**"
  - "bindings/**"
  - "content/**"
---

# Konventionen im Kern

- **Einheiten:** SI überall. An öffentlichen Schnittstellen Newtypes aus `sim::units` (`Meters`, `Seconds`, …), innen `f64` über `.0`. Umrechnung nur an den Rändern über benannte Helfer (`Meters::from_km`). Konstanten in `core/src/constants.rs`.
- **Zeit:** Intern nur `Et` (TDB-Sekunden seit J2000). UTC nur an den Rändern über `sim::time`. Neue Schaltsekunden in `LEAP_TABLE`.
- **Bezugsrahmen:** Sonnensystem heliozentrisch, äquatorial, ICRF/J2000. Lokale Rahmen ausdrücklich benennen. Flug um die Erde: Mitte der Erde, x-y ist die Bahnebene der Station.
- **Präzision:** Niemals `f32`.
- **Zufall:** Nur geseedete, übergebene Generatoren.
- **Determinismus:** Winkel-, Exponential- und Logarithmusfunktionen aus `libm`, nie aus `std` (auch in Tests, `clippy.toml` prüft das). `sqrt`, `floor`, `abs` aus `std` sind erlaubt. `mul_add` nur bewusst. Iterationen mit fester Obergrenze. Ändert sich ein Rechenweg bewusst, den Fingerabdruck in `core/tests/determinism.rs` neu setzen und den Grund im Commit nennen; unbeabsichtigt ist es ein Fehler.
- **Fehler:** Unmögliche Anfragen liefern `Err` mit Begründung, keine Panik. `unwrap`/`expect` nur in Tests oder mit Begründung.
- **Ereignisse oder Spielregeln geändert?** `RULES_VERSION` in `core/src/game/mod.rs` erhöhen, zusammen mit dem Fingerabdruck.
- **Tests:** Integrationstests in `core/tests/`. Erwartete Werte unabhängig herleiten (Formel im Kommentar), nie vom Code abschreiben. Erste Prüfung: `cargo test -p sim-core --test <name>`.
- **Schnittstelle:** `bindings/sim-ffi` übersetzt nur Typen. Keine `u64`-Rückgaben (E-016).

## Wege durch mehrere Schichten

- **Neue Flugoption:** `helm::Rules` → `HelmRules` in `bindings/sim-ffi/src/combat.rs` → `tools/dev/wasm.sh` → `HelmSetup`, `DEFAULT_SETUP`, `rulesOf`, `MENU` in `app/src/flight/setup.ts` → Vorgabe in `app/src/combat/session.ts`.
- **Neuer Anzeigewert im Flug:** `sortie::State` → `SortieView` in `bindings/sim-ffi/src/sortie.rs` → `tools/dev/wasm.sh` → `app/src/app/flug.tsx`, Text in `app/src/flight/words.ts`.
- **Mehrere Schiffe (E-042):** `fight.crafts[i]` und `flights[i]` gehören zusammen; hinein und hinaus nur über `sortie::State::enter`, `begin`, `leave`. Testschiffe brauchen Bahngeschwindigkeit (`around.reference`), sonst fliegt die Station mit 7,7 km/s in sie hinein. Neue Regeln dürfen nur Abstände und Tempo-Unterschiede benutzen (Test `a_fight_does_not_know_how_fast_it_moves`).
- **Neues ziviles Schiff oder neue Strecke:** `sim::civil` (Fahrplan), `VESSELS` und `BUILD` in `app/src/probe3d/vessels.ts`. `core/tests/civil.rs` sagt, wo sich Wege zu nahe kommen.
- **Reisen zum Mond (`passage.rs`, E-075):** Gespeichert und gesendet wird nur `Passage`, den Weg (`Course`) rechnet jeder selbst aus. Ändert sich an `Voyage`, `plan_course` oder den Zahlen in `passage.rs` etwas, fliegen Schiffe, die gerade unterwegs sind, danach einen anderen Weg. Ansehen ohne Warten: `tools/dev/passage.mjs` stellt die Uhr vor.
- **Wer steuert gerade?** `sortie::State::travel` wählt: Ablegen, Andockhilfe und Autopilot (`dock_step`, Physik aus `pilot`) oder freier Flug (`free_step`, Physik aus `helm`). Fernab der Station gilt nur `helm`.
- **Neue Waffe (E-060):** Daten in `arsenal.rs` (`Make` für Gelenktes, `Shot` für Geradeausfliegendes), Wirkung kommt von selbst aus `condition::pierce`. Teile am Rumpf (`Layout`) müssen zum Modell passen (`gunRing`, Rohre in `app/src/probe3d`).
- **Zielen im Gefecht erst, wenn beide sich bewegt haben:** In `combat::State::others` ziehen Schiffe, Drohnen und Lenkwaffen nacheinander weiter. Ein Schritt bei 7,7 km/s sind 128 m, wer dazwischen zielt, schießt daneben.
- **Computerpiloten** merken sich nichts. Was sie abstimmen (gemeinsame Salve), folgt aus Uhr und Stand. Wer `bots.rs` ändert, prüft auch Schleichfahrt (`tests/stealth.rs`) und Klassen (`tests/class.rs`), beide fliegen mit denselben Piloten.
- **Gefecht ausbalancieren:** `core/tests/weapons.rs` prüft Physik, nicht Fairness. Dafür ein Wegwerf-Programm in `core/examples` mit 40 Seeds je Paarung. PDC-Schüsse gehen als ganze Zahl in ein Bündel (Rate × 0,2 s), kleine Änderungen an der Rate tun deshalb nichts. Duelle entscheidet der Umgang mit Hitze, erst dort drehen.
- **Kapsel und Hülle (E-065):** Sie darf nie in den Rumpf hinein, sonst sieht jede Ansicht falsch aus. Wer an `steer`, `HALT` oder `DRAW_IN` in `boarding.rs` dreht, lässt `core/tests/boarding.rs` laufen und wiegt danach neu ab, wie viele ankommen: Langsam vor der Hülle heißt länger im Feuer der PDCs.
- **Achsen an Bord:** Räume und Menschen rechnen in Deckachsen (y = zur Nase, −x = oben am Rumpf), nicht in Rumpfachsen. `inside::DECKS` dreht vom Deck in den Rumpf. Stationen haben beides gleich. Wer schwebt, dessen `Person.r` liegt 1 m unter der Körpermitte (`MIDDLE`).
- **Körper (`limbs.rs`, AP-88):** nur fürs Bild, wirkt nie auf `State` zurück und steht nicht im Fingerabdruck. Zahlen dort nach dem Auge ändern, aber `core/tests/limbs.rs` muss halten (Füße rutschen nicht, Knochen bleiben gleich lang).
- **Drehen wirft Leute um:** 0,3 rad/s auf der Brücke der Albatross sind mehr, als Magnetschuhe halten. Alles, was ein Schiff von selbst dreht, geht über `flies_gently` und `soft_turn`.
- **Aufträge und Geld (`trade`, E-077):** `Business` rechnet nichts von selbst, es muss ihm gemeldet werden: angelegt über `catch_up` (auch wenn das Schiff allein ankommt), vorbeigeflogen über `passed`, verloren über `lost`. Ein verlorenes Schiff steht sofort als neues an *Carillon*, deshalb immer zuerst `lost`, sonst gilt die Ladung als abgeliefert. Ändern sich Waren, Plätze oder Löhne in `jobs.rs`, ändern sich auch die Angebote, die gerade aushängen; angenommene Aufträge bleiben, wie sie waren.
