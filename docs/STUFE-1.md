# Stufe 1 – Fundament und Spaß-Test

**Ziel:** 5–10 Testspieler fliegen echte Reisen über Nacht mit der Companion-App. Leitfrage: *Schauen sie am nächsten Tag freiwillig nach ihrem Schiff?* Zweite Frage: *Macht das Fliegen von Hand Spaß?*

**Hier stehen nur offene Arbeitspakete.** Erledigte liegen in [`archiv/ARBEITSPAKETE.md`](archiv/ARBEITSPAKETE.md), was Jojo noch ausprobieren soll, in [`STATUS.md`](STATUS.md). Ein Arbeitspaket ist so geschnitten, dass ein KI-Agent es in einer Sitzung erledigen und selbst prüfen kann. Ist es fertig, wandert es mit seinen Erkenntnissen ins Archiv. Nächste freie Nummer: AP-45.

Legende: `[x]` erledigt · `[ ]` offen · 🧑 braucht menschliche Entscheidung oder Test

**Reihenfolge:** AP-36 (Reisen im Universum), dann AP-10 (Spaß-Test). AP-06b und AP-07b warten auf das Apple Developer Program, AP-03 ist nicht dringend. Zielmarke für die erste Marsfahrt der Testcrew: Mars-Opposition am 20.02.2027.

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

## AP-58 bis AP-65 Schwere, Turm-Schiffe und Mondstation (E-066)

Der Reihe nach, jedes als eigener PR. AP-58 ist fertig. AP-59 bis AP-62 zuerst, AP-63 und AP-64 in einer ersten begehbaren Fassung, AP-65 zuletzt.

- **AP-59 Physik der Schwere** `[ ]`: örtliche Beschleunigung für jeden Ort an Bord aus Schub, Drehung und Rotation, im Kern und im Netz. *Abnahme:* Tests gegen unabhängig nachgerechnete Werte.
- **AP-60 Menschen in Schwerelosigkeit** `[ ]`: schweben, abstoßen, hangeln, Magnetschuhe, Haltungen, Steuerung, Crew und Kampf. *Abnahme:* 🧑 Man kommt ohne Anleitung schwerelos durch ein Schiff.
- **AP-61 Schiffe als Turm** `[ ]`: Decks quer zum Schub, Leiter und Aufzug, Griffe, Gurte. Alte Stationen bekommen Griffe, Carillon Kapseln für den weiten Weg.
- **AP-62 Mond als Ort** `[ ]`: Flug unter Mondschwerkraft, Mond aus der Nähe, Schnellreise in der Karte.
- **AP-63 Mondstation außen** `[ ]`: Werft mit halbfertigen Schiffen und Schweißlicht, Docks, Zylinder, Solarfelder, Verkehr.
- **AP-64 Mondstation innen** `[ ]`: Docks, Kapselbahn, Nabe, Aufzüge, Grünfläche, Wohnebenen. Von der Werft zuerst nur Zugänge und Gänge.
- **AP-65 Weniger Arbeit pro Bild** `[ ]`: Kontaktschatten vorab ausgerechnet, sparsameres Leuchten, weniger Dreiecke.

## AP-36 Reisen im selben Universum `[ ]` (E-049)

- Die Reise zum Mond beginnt mit dem echten Ablegen von Carillon und endet an einem Liegeplatz, mit demselben Schiff, Tank und derselben Brücke
- Karte, Brücke, Außenansicht und Logbuch zeigen einen Stand. Das alte Cockpit (`/cockpit`) geht in der Brücke auf
- Schiffe auf Reise sehen einander auf der Karte. Später wird das Lagebild zum echten Gefecht unterwegs, vorerst nur gegen Piraten

**Abnahme:** 🧑 Ablegen, Auftrag annehmen, Reise starten, am nächsten Morgen am Mond andocken, ohne das Schiff zu wechseln.

## AP-46 Rückmeldung aus dem Spiel `[ ]` (Wunsch von Jojo, 25.12.2026, noch nicht umsetzen)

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
