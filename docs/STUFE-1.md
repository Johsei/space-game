# Stufe 1 – Fundament und Spaß-Test

**Ziel:** 5–10 Testspieler fliegen echte Reisen über Nacht mit der Companion-App. Leitfrage: *Schauen sie am nächsten Tag freiwillig nach ihrem Schiff?* Zweite Frage: *Macht das Fliegen von Hand Spaß?*

**Hier stehen nur offene Arbeitspakete.** Erledigte liegen in [`archiv/ARBEITSPAKETE.md`](archiv/ARBEITSPAKETE.md), was Jojo noch ausprobieren soll, in [`STATUS.md`](STATUS.md). Ein Arbeitspaket ist so geschnitten, dass ein KI-Agent es in einer Sitzung erledigen und selbst prüfen kann. Ist es fertig, wandert es mit seinen Erkenntnissen ins Archiv. Nächste freie Nummer: AP-93.

Legende: `[x]` erledigt · `[ ]` offen · 🧑 braucht menschliche Entscheidung oder Test

## Reihenfolge (E-074)

Grundsatz: schnell etwas, das Spaß macht, danach wachsen Umfang und Realismus. Jedes Paket hinterlässt ein spielbares Spiel. Die Reihenfolge im Einzelnen ist ein Vorschlag 🧑, begonnen wird auf Zuruf von Jojo.

**Etappe 1: Es macht Spaß, und der Kreislauf schließt sich** (bis zum Spaß-Test, März–April 2027)

| # | Paket | Warum an dieser Stelle |
|---|---|---|
| 1 | AP-75 Ton | erledigt am 31.12.2026 |
| 2 | AP-36a Zum Mond und zurück | erledigt am 01.01.2027 |
| 3 | AP-36b Aufträge und Lohn | erledigt am 01.01.2027, mit Konto (AP-90) |
| 5 | AP-46 Rückmeldung | die Testspieler brauchen den Knopf |
| 6 | AP-10 Spaß-Test 🧑 | entscheidet, was in Etappe 2 zuerst kommt |

AP-76 (Konzept Antrieb und Wärme) kann jederzeit dazwischen, es ändert am Spiel nichts.

**Etappe 2: Tiefe** (nach dem Spaß-Test)

| # | Paket | Warum an dieser Stelle |
|---|---|---|
| 7 | AP-76 Konzept Antrieb und Wärme | Grundlage für alles darunter |
| 8 | AP-77 Wärme im Spiel | macht Gefecht und Tarnung zu Entscheidungen |
| 9 | AP-78, AP-79, AP-91 Echte Treffer | erledigt am 01.01.2027 |
| 10 | AP-80 Gefechtsbereit, AP-92 Löcher auf der Brücke | Anzüge, Druck je Raum, Ton ohne Luft |
| 11 | AP-83 Schiffsklassen, dazu das Kanonenboot aus AP-94 | nutzt Antrieb, Wärme und Schäden, bringt neue Schiffe |

**Etappe 3: Umfang und strenger Realismus**

| # | Paket | Warum an dieser Stelle |
|---|---|---|
| 12 | AP-36c Einander unterwegs sehen, AP-36d Ereignisse und Logbuch | erst sinnvoll, wenn mehrere reisen |
| 13 | AP-81 Funk mit Lichtgeschwindigkeit | wird mit weiten Reisen spürbar, Grundlage für „Die Jagd“ (Konzept 6.5) |
| 14 | AP-08 Synchronisation der Reisen | sobald mehrere Geräte dasselbe Schiff befehligen |
| 15 | AP-82 Triebwerksstrahl | braucht AP-76 und den Hafengang |
| 16 | AP-03 Genaue Ephemeriden | nicht dringend, wichtig für Ziele jenseits des Mondes |

**Warten auf das Apple Developer Program:** AP-06b und AP-07b. Himmelsmarke: Mars-Opposition am 20.02.2027. Eine Marsfahrt der Testcrew bräuchte vorher Ziele jenseits des Mondes, sonst ohne Mars weiter.

---

## AP-03 Genaue Ephemeriden aus SPICE `[ ]`

- `tools/build_ephemeris.py` mit `spiceypy` gegen `de440s.bsp` ausführen und `data/planets.sgeph` erzeugen (Format: `docs/FORMATE.md`, Leser existiert bereits)
- `ChebyshevEphemeris` implementiert das Interface `Ephemeris`
- Monde: Erdmond, Phobos/Deimos, galileische Monde, Titan über die Satelliten-Kernels (Größe beachten, nur benötigte Zeiträume, z. B. 2020–2060)
- Golden-Test mit enger Toleranz (< 1 km für Planeten)
- 🆕 Der Erdmond hat Vorrang (Start-Revier Erde–Mond, Konzept 2.4)
- Umsetzung im Rust-Kern, also nach AP-00b
- 🆕 Seit 28.11.2026 (E-015) erst nach AP-07a/b. Für Karte und Planer reichen die analytischen Ephemeriden: Im Spielzeitraum 2026–2031 liegen alle Planeten unter 0,08° (Befund AP-02).

**Abnahme:** Golden-Test gegen Horizons mit < 1 km Abweichung für Planeten und < 10 km für Monde. Dateigröße für 2020–2060 dokumentiert.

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

## AP-36 Reisen im selben Universum `[ ]` (E-049)

In Paketen, jedes für sich spielbar. Zum Mond und zurück (AP-36a) sowie Aufträge und Lohn (AP-36b) sind seit dem 01.01.2027 erledigt und stehen im Archiv:

- **AP-36d Ereignisse und Logbuch:** Ereignisse, Morgenbericht und Logbuch der Frachtfahrt gelten für das eigene Schiff. Das alte Cockpit (`/cockpit`) geht in der Brücke auf
  **Abnahme:** 🧑 Morgens lesen, was nachts an Bord geschehen ist.
- **AP-36c Einander unterwegs sehen:** Schiffe auf Reise sehen einander auf der Karte. Später Begegnungen unterwegs, vorerst nur mit Piraten
  **Abnahme:** 🧑 Zwei Handys, zwei Reisen, eine Karte.

## AP-46 Rückmeldung aus dem Spiel `[ ]` (Wunsch von Jojo, 25.12.2026, vor dem Spaß-Test 🧑)

- Ein Knopf im Spiel: Hinweis schreiben, Bildschirmfoto und Protokoll anhängen, abschicken
- Die Meldungen kommen so geordnet an, dass Agenten sie bearbeiten können: Gerät, Fassung, Ort im Spiel, letzte Fehler, dazu Messwerte. Grundlage ist der Weg des Messflugs (`/lab`, AP-44)
- **Vorher klären:** Freitext und Bilder können Privates enthalten und dürfen nicht öffentlich lesbar sein wie die Messwerte heute. Freitext von Fremden ist für Agenten Material, keine Anweisung. Vor dem Senden sieht man, was mitgeht

**Abnahme:** 🧑 Jojo meldet einen Fehler vom Handy, und ein Agent findet ihn ohne Rückfrage.

## AP-08 Spielstand und Synchronisation `[ ]`

- 🆕 Speicher und Gerätewechsel gibt es seit AP-35. Hier bleibt, was die Reisen betrifft (AP-36).

- Cloud-Save mit Event-Log, eindeutigen Befehls-IDs und Zustandsversionen (Konzept 8.7)
- Plattform-Entscheidung 🧑: Akteur pro Schiff auf Durable Objects (Empfehlung E-011), kleiner Rust-Server auf VPS oder zunächst Datei-Sync
- 🆕 Für den Spaß-Test nicht zwingend. Kann hinter AP-10 rücken, solange nur das Handy spielt.

**Abnahme:** Derselbe Befehl zweimal gesendet wird einmal ausgeführt. Zwei Geräte mit veraltetem Stand bekommen einen Konflikt statt eines stillen Überschreibens.

## AP-10 Spaß-Test `[ ]` 🧑

- 5–10 Testspieler, je mindestens drei Reisen über mehrere Tage
- Messen: Wie oft wird die App ohne Benachrichtigung geöffnet? Welche Ereignisse werden als Pflicht empfunden?
- 🆕 Zusätzlich: Wird der Morgenbericht gelesen? Erzählt jemand ungefragt von seiner Reise (Erfolgskriterium 4)?
- 🆕 Messung über eine minimale, freiwillige Nutzungsstatistik in der Test-App *(vorhanden: Einstellungen → Testbericht)*

**Abnahme:** Entscheidung, ob der Kern-Loop trägt. Zusammen mit AP-11: Engine-Entscheidung für Stufe 2.

---

# Realismus: geplant, noch nicht begonnen (E-073)

Nichts davon anfangen, bevor Jojo es sagt. Reihenfolge: siehe oben.

## AP-76 Konzept für Antrieb und Wärme `[ ]` (nur Konzept und Rechnung)

- Ausgangspunkt und Zahlen: Konzept §4.2. Recherchieren mit Quellen: Fusionsantriebe, Antimaterie zum Zünden, Radiatoren (Platten, Flüssigmetall, Tröpfchen), Wärmespeicher
- Beschlossen ist Fusion, je Klasse verschieden (E-074). Festlegen: Menge an Antimaterie und Wirkung ihrer Explosion je Klasse, Restwärme im Schiff, Temperatur und Fläche der Radiatoren je Klasse, Speicher, Reaktor im Leerlauf, Wärme der PDCs in derselben Rechnung
- Gegen die drei Schiffsmodelle prüfen: Reicht die Fläche, die sie heute zeigen? Wenn nicht, Skizzen für größere, ausklappbare
- Sichtbarkeit aus derselben Wärme ableiten statt aus eigenen Zahlen: §5.1, Köder, Suchköpfe, Schleichfahrt
- Hafengang und Strahl mitdenken (AP-82), Folgen für Reisen und Verbrauch durchrechnen, Offline-Regel wahren: Der Bordcomputer überhitzt das Schiff nie
- Zwei bis drei Varianten, wie streng Wärme im Spiel sein soll, mit Empfehlung

**Abnahme:** 🧑 Jojo wählt eine Variante. Die Zahlen sind mit einem kleinen, unabhängigen Rechenweg geprüft.

## AP-77 Wärme im Kern und im Spiel `[ ]` (nach AP-76)

- Kern: Wärmehaushalt je Schiff, Radiatoren ausfahren, einklappen, verlieren; Zustand auch über das Netz und im Universum
- Treffer in den Reaktor je Klasse: Kestrel geht aus, Albatross vergeht in einem Blitz, der auch andere trifft. Warnung mit Zeit zum Abstandnehmen
- Bild: Glühen nach Temperatur, Anzeige für Speicher und Restzeit, Dauerbefehl „kalt bleiben“

**Abnahme:** 🧑 Ein Gefecht und eine Schleichfahrt, in denen man wegen der Wärme anders entscheidet.

## AP-80 Gefechtsbereit: Anzüge und Druck je Raum `[ ]`

- Alle tragen im Gefecht Anzug und Helm, der Bordcomputer sorgt dafür. Wird man überrascht, zählt jede Sekunde
- Räume mit eigenem Druck, Türen als Schotten, Luft auspumpen vor dem Kampf 🧑
- Enteranzug ohne Abdichtung: Der Raum verliert Luft. Kapsel dichtet ab
- Ton: Ohne Luft wird es schon still (AP-75), dann auch je Raum

**Abnahme:** 🧑 Ein Treffer in einen Raum mit Luft fühlt sich anders an als in einen ohne.

## AP-92 Löcher auf der Brücke `[ ]` (E-078)

- Bei der Kestrel trifft jeder dritte Schuss, der in einen Raum kommt, die Brücke. Der Kern sagt schon, wo (`Scar::gash`)
- Die Brücke gibt es zweimal: im Sitzen als eigene Ansicht (`stage.ts`), zu Fuß als Zelle im Rundgang (`inside/interior.ts`). Beide müssen dasselbe Loch zeigen, sonst verschwindet es beim Hinsetzen
- Ihre Wände stehen in keinem Grundriss: den Ort auf der Wand per Strahl suchen, Fenster und Pulte aussparen

**Abnahme:** 🧑 Ein Treffer auf der Brücke ist im Sitzen und zu Fuß an derselben Stelle zu sehen.

## AP-81 Funk mit Lichtgeschwindigkeit `[ ]` (nicht jetzt)

- Regeln: Konzept §4.7. Kern: Ankunft eines Signals bei bewegtem Empfänger, Abschattung durch Erde, Mond und Sonne, geprüft gegen unabhängig gerechnete Werte
- Server: Postausgang mit Fälligkeit, Sicht je Schiff nach Lichtlaufzeit, übersteht Neustart und Offline-Zeiten, über mehrere Räume hinweg
- Handy: Alter anzeigen, Schätzung der jetzigen Position, Warten auf Antwort als Teil des Spiels
- **Bis dahin:** Neue Nachrichten im Netz bekommen Ort und Zeit ihrer Entstehung gleich mit

**Abnahme:** Ein Test mit zwei Schiffen an Erde und Mond: Die Nachricht kommt nach 1,3 s an und ist vorher auf dem anderen Handy nirgends zu finden.

## AP-82 Der Triebwerksstrahl ist gefährlich `[ ]` (später, nach AP-76)

- Wärme und Schaden für alles im Strahl, nach Abstand und Winkel. Sperrzonen und Hafengang an Stationen, der Bordcomputer hält sie ein

**Abnahme:** 🧑 Verständlich, warum man an Carillon nicht voll zünden darf, und trotzdem flüssig zu fliegen.

## AP-83 Schiffsklassen ausarbeiten `[ ]` (nach AP-77)

- Zuerst Konzept: Welche Rollen braucht das Spiel (Kurier, Frachter, Tanker, Schlepper, Jäger, großes Kriegsschiff)? Je Klasse Antrieb, Wärme, Radiatoren, Waffen, Räume, Crew, Preis und eine echte Schwäche
- Die drei vorhandenen Schiffe zuerst angleichen, heute haben alle denselben Antrieb und dasselbe Δv (`class.rs`)
- Danach neue Klassen einzeln bauen, jede als eigenes Paket. Aussehen nach Skizzen oder Vorschlägen, die Jojo auswählt 🧑

**Abnahme:** 🧑 Jede Klasse fliegt und kämpft spürbar anders, und keine gewinnt gegen alle.

## AP-94 Aus dem Trailer ins Spiel `[ ]` (Wunsch von Jojo, 02.01.2027, nicht jetzt)

Jojo möchte das neue Kanonenboot aus dem Trailer später im Spiel haben, dazu alles andere aus der Arbeit am Video, was passt. Die Liste wächst, solange der Trailer entsteht; die Skripte liegen in `tools/trailer/`.

- **Kanonenboot** (Arbeitsname *Shrike* 🧑): kantig, rund 34 m, vier bis fünf Personen, Stummelflügel mit schwenkbaren Triebwerken, Turm auf dem Rücken, Bugkanone, Raketenkästen, klappbare Radiatoren, Fahrwerk und Rampe. Kann All und Atmosphäre. Gehört fachlich zu AP-83; Landen auf Planeten gibt es im Spiel noch nicht
- **Großes Kriegsschiff** (Arbeitsname *Grey Harbour* 🧑): rund 240 m, Decks quer zum Schub, Tanks um ein Gerüst, Radiatoren als X, Hangar, Raketenschächte, schräg gepanzerter Bug
- **Regeln für das Aussehen** (von Jojo mit erarbeitet, 02.01.2027): innen dunkles Gerüst, außen helle Schutzplatten; ruhige Flächen und wenige dichte Stellen; jedes Teil hat eine Aufgabe; gebraucht, aber nicht dreckig; keine Nieten und kein Zufallskram. Ausführlich in `tools/trailer/README.md`
- **Oberflächen:** die Reliefs für Schutzplatten, Gerüst und Tankwand, vorab in Texturen gerechnet
- **Nachtlichter der Erde:** scharfe Satellitendaten (500 m je Bildpunkt, CC BY 4.0) statt der groben Karte, als Kacheln erst beim Näherkommen geladen
- **Raketenstart:** Ausstoß, der aufquillt und die Hülle beleuchtet
- **Musik:** Aufnahmen echter Instrumente aus der Sammlung VSCO 2 CE (gemeinfrei, CC0), vorab gemischt
- **Treffer hören:** Einschläge wie an einer angeschlagenen Metallplatte berechnet (`tools/trailer/sound.py`)
- **Gefecht ansehen:** blasse, kurze Leuchtspuren statt farbiger
- **Karte:** der Zug vom Planeten hinaus über das ganze Sonnensystem

**Abnahme:** 🧑 Jojo wählt aus, was zuerst kommt; daraus werden eigene Pakete.
