# Stufe 1 – Fundament und Spaß-Test

**Ziel:** 5–10 Testspieler fliegen echte Reisen über Nacht mit der Companion-App. Leitfrage: *Schauen sie am nächsten Tag freiwillig nach ihrem Schiff?* Zweite Frage: *Macht das Fliegen von Hand Spaß?*

**Hier stehen nur offene Arbeitspakete.** Erledigte liegen in [`archiv/ARBEITSPAKETE.md`](archiv/ARBEITSPAKETE.md), was Jojo noch ausprobieren soll, in [`STATUS.md`](STATUS.md). Ein Arbeitspaket ist so geschnitten, dass ein KI-Agent es in einer Sitzung erledigen und selbst prüfen kann. Ist es fertig, wandert es mit seinen Erkenntnissen ins Archiv. Nächste freie Nummer: AP-84.

Legende: `[x]` erledigt · `[ ]` offen · 🧑 braucht menschliche Entscheidung oder Test

## Reihenfolge (E-074)

Grundsatz: schnell etwas, das Spaß macht, danach wachsen Umfang und Realismus. Jedes Paket hinterlässt ein spielbares Spiel. Die Reihenfolge im Einzelnen ist ein Vorschlag 🧑, begonnen wird auf Zuruf von Jojo.

**Etappe 1: Es macht Spaß, und der Kreislauf schließt sich** (bis zum Spaß-Test, März–April 2027)

| # | Paket | Warum an dieser Stelle |
|---|---|---|
| 1 | AP-75 Ton | klein, wirkt sofort in jedem Flug |
| 2 | AP-36a Zum Mond und zurück | das eigene Schiff reist wirklich, auch über Nacht |
| 3 | AP-36b Aufträge und Lohn | gibt einen Grund zu fliegen: annehmen, reisen, andocken, verdienen |
| 4 | AP-78 Probe Löcher | größter sichtbarer Gewinn im Gefecht. Klappt die Probe nicht, kostet sie wenig |
| 5 | AP-46 Rückmeldung | die Testspieler brauchen den Knopf |
| 6 | AP-10 Spaß-Test 🧑 | entscheidet, was in Etappe 2 zuerst kommt |

AP-76 (Konzept Antrieb und Wärme) kann jederzeit dazwischen, es ändert am Spiel nichts.

**Etappe 2: Tiefe** (nach dem Spaß-Test)

| # | Paket | Warum an dieser Stelle |
|---|---|---|
| 7 | AP-76 Konzept Antrieb und Wärme | Grundlage für alles darunter |
| 8 | AP-77 Wärme im Spiel | macht Gefecht und Tarnung zu Entscheidungen |
| 9 | AP-79 Schüsse treffen alles | baut auf AP-78 |
| 10 | AP-80 Gefechtsbereit | Anzüge, Druck je Raum, Ton ohne Luft |
| 11 | AP-83 Schiffsklassen | nutzt Antrieb, Wärme und Schäden, bringt neue Schiffe |

**Etappe 3: Umfang und strenger Realismus**

| # | Paket | Warum an dieser Stelle |
|---|---|---|
| 12 | AP-36c Einander unterwegs sehen | erst sinnvoll, wenn mehrere reisen |
| 13 | AP-81 Funk mit Lichtgeschwindigkeit | wird mit weiten Reisen spürbar, Grundlage für „Die Jagd“ (Konzept 6.5) |
| 14 | AP-08 Synchronisation der Reisen | sobald mehrere Geräte dasselbe Schiff befehligen |
| 15 | AP-82 Triebwerksstrahl | braucht AP-76 und den Hafengang |
| 16 | AP-03 Genaue Ephemeriden | nicht dringend, wichtig für Ziele jenseits des Mondes |

**Warten auf das Apple Developer Program:** AP-06b und AP-07b. Himmelsmarke: Mars-Opposition am 20.02.2027. Eine Marsfahrt der Testcrew geht bis dahin nur, wenn AP-36a früh fertig ist, sonst ohne Mars weiter.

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

In drei Paketen, jedes für sich spielbar:

- **AP-36a Zum Mond und zurück:** Die Reise beginnt mit dem echten Ablegen von Carillon und endet an einem Liegeplatz von *Tidewater*, mit demselben Schiff, Tank und derselben Brücke. Sie läuft offline weiter und endet immer sicher. Die Schnellreise bleibt als Test
  **Abnahme:** 🧑 Abends ablegen und Reise starten, am nächsten Morgen am Mond andocken, ohne das Schiff zu wechseln.
- **AP-36b Aufträge und Lohn:** Aufträge, Ereignisse, Morgenbericht und Logbuch der Frachtfahrt gelten für das eigene Schiff. Karte, Brücke, Außenansicht und Logbuch zeigen einen Stand. Das alte Cockpit (`/cockpit`) geht in der Brücke auf
  **Abnahme:** 🧑 Auftrag annehmen, abliefern, Geld bekommen und es für etwas Sinnvolles ausgeben (Tank, Reparatur).
- **AP-36c Einander unterwegs sehen:** Schiffe auf Reise sehen einander auf der Karte. Später Begegnungen unterwegs, vorerst nur mit Piraten
  **Abnahme:** 🧑 Zwei Handys, zwei Reisen, eine Karte.

## AP-75 Ton nach echten Regeln `[ ]` (Wunsch von Jojo, 31.12.2026, E-072)

- **Falsch heute:** Explosionen fremder Schiffe, Drohnen und Lenkwaffen sind bis 900 m zu hören (`combat/sound.ts`, `near`). Zu hören sein darf nur, was die eigene Hülle trifft
- **Fehlt:** kleine Düsen, Lüftung und Grundbrummen im Flug, Klammern am Dock, Schritte, Türen, Aufzug, Kapseln, Klang der Stationen
- **Ort der Figur:** In der Station hört man nicht das eigene Schiff. Schüsse zu Fuß brauchen Luft, im Vakuum bleiben Atem und was man berührt
- **Gleich in allen Ansichten:** Brücke, Außenansicht und Bugkamera klingen gleich
- Alles eigene Klänge im Browser wie bisher. Welche Geräusche es gibt, entscheidet eine prüfbare Liste (Ereignis, Ort, Luft), Tests sichern die Stille ab

**Abnahme:** 🧑 Gefecht von der Brücke und von außen: Draußen explodiert es lautlos, das eigene Schiff dröhnt.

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

## AP-78 Probe: Löcher, wo es trifft `[ ]`

- Eine *Kestrel* mit der Schadenskarte aus Konzept §5.8, dazu feine Schusslöcher und ein aufgerissenes Stück mit Spanten darunter
- Vergleichen mit dem Loch der Enterkapsel, das es schon gibt (E-065), und mit einfachen Aufklebern
- Messen auf dem iPhone 14 und 15 Pro mit 0, 20 und 200 Löchern, dazu Speicher und Datenmenge im Netz

**Abnahme:** 🧑 Sieht echt aus und kostet höchstens 1 ms je Bild. Sonst die einfachere Variante.

## AP-79 Schüsse treffen alles `[ ]` (nach AP-78)

- Stationen, zivile Schiffe, eigene Schiffe und Leute sind im Weg und nehmen Schaden. Türme schießen nicht, wenn Eigene in der Schusslinie sind
- Löcher in allen Schiffen und Stationen, außen und innen dieselben, dauerhaft im Universum
- **Vorher klären 🧑:** Wer flickt Stationen, wie schnell? Was droht dem, der sie trifft? Mitspieler bleiben im Universum unverwundbar (E-049)

**Abnahme:** 🧑 Zwei Handys sehen dieselben Löcher, auch nach dem Wiederkommen und von innen.

## AP-80 Gefechtsbereit: Anzüge und Druck je Raum `[ ]`

- Alle tragen im Gefecht Anzug und Helm, der Bordcomputer sorgt dafür. Wird man überrascht, zählt jede Sekunde
- Räume mit eigenem Druck, Türen als Schotten, Luft auspumpen vor dem Kampf 🧑
- Enteranzug ohne Abdichtung: Der Raum verliert Luft. Kapsel dichtet ab
- Ton passt sich an (AP-75): Ohne Luft wird es still

**Abnahme:** 🧑 Ein Treffer in einen Raum mit Luft fühlt sich anders an als in einen ohne.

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
