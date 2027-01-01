# Entscheidungen

Register: eine Zeile je Entscheidung. Begründung und Einzelheiten stehen in der verlinkten Datei, öffne nur, was du brauchst.

**Neue Entscheidung:** Datei `docs/entscheidungen/E-0NN.md` anlegen (Kopf wie in den anderen: Datum, Status, Entscheidung, Begründung) und hier eine Zeile eintragen. Eine Entscheidung wird nicht gelöscht: Ersetzt eine neue die alte, wandert deren Zeile nach „Überholt“. Ohne Vermerk ist sie beschlossen. „Status: vorgeschlagen“ gilt erst mit Jojos Bestätigung.

## Architektur und Kern

- [E-001](entscheidungen/E-001.md) Spielzeit ist UTC 1:1, Planeten stehen dort, wo sie heute stehen
- [E-005](entscheidungen/E-005.md) Interne Zeit: Sekunden seit J2000 in TDB (`f64`)
- [E-006](entscheidungen/E-006.md) Ephemeriden im eigenen Format SGEPH statt SPICE zur Laufzeit
- [E-007](entscheidungen/E-007.md) Bis AP-03 kommen die Planeten aus der JPL-Näherung
- [E-008](entscheidungen/E-008.md) Sim-Kern in Rust, einzige Abhängigkeit `libm`
- [E-016](entscheidungen/E-016.md) Schnittstelle einmal in UniFFI, für Web und Node als `wasm2`; keine `u64`-Rückgaben
- [E-017](entscheidungen/E-017.md) Der Kern liefert Zahlen in SI, die App formatiert auf Deutsch
- [E-013](entscheidungen/E-013.md) Karten und Lagebilder kommen als fertige Anzeige-Daten aus dem Kern
- [E-020](entscheidungen/E-020.md) Spielstand ist ein Protokoll, Zustand entsteht durch Abspielen; Zufall mit Seed im Kern; Mond nach Meeus
- [E-023](entscheidungen/E-023.md) Reisen unter Schwerkraft: Dormand-Prince und Shooting
- [E-025](entscheidungen/E-025.md) Ereignisse sind Dateien, `RULES_VERSION` schützt laufende Spielstände

## Plattform und Server

- [E-010](entscheidungen/E-010.md) Companion mit Expo SDK 58, native App über UniFFI
- [E-009](entscheidungen/E-009.md) PC-Client später mit Godot 4.7, Bestätigung nach der Andockprobe
- [E-011](entscheidungen/E-011.md) Kein Server bis AP-08, danach ein Akteur pro Schiff; Plattform: E-041
- [E-041](entscheidungen/E-041.md) Mehrspieler: Server rechnet mit unserem Kern, auf Cloudflare Durable Objects
- [E-042](entscheidungen/E-042.md) Eine Welt für beliebig viele Schiffe, der Einzelflug ist dieselbe mit einem
- [E-043](entscheidungen/E-043.md) Netzlogik: alle Schiffe in der Gegenwart, Raumregeln im Kern
- [E-044](entscheidungen/E-044.md) Räume in der App: Beitritt per Link ohne Konto, ein Unterbau für alle Flüge, zwei Browser in der CI
- [E-045](entscheidungen/E-045.md) Der Kern führt durch den ersten Flug: sechs Schritte, keine eigene Übungswelt
- [E-046](entscheidungen/E-046.md) Bestenliste nur mit nachgeflogenen Zeiten: Die App schickt Eingaben, der Server rechnet
- [E-047](entscheidungen/E-047.md) Das Repo ist öffentlich, alle Prüfungen laufen einmal je PR, vorerst keine Lizenz
- [E-012](entscheidungen/E-012.md) KI im Spiel in vier Stufen, die unterste ohne Sprachmodell

## Spiel

- [E-014](entscheidungen/E-014.md) Setting „Parallele Gegenwart“, Start im Revier Erde–Mond, Regisseur ab Stufe 2 *(Reihenfolge überholt)*
- [E-031](entscheidungen/E-031.md) Gefecht: Lagebild, die entscheidenden Minuten auf Wunsch von Hand
- [E-035](entscheidungen/E-035.md) Flug nach Newton, Steuerung zum Einstellen
- [E-060](entscheidungen/E-060.md) Waffen, Treffer und Schäden nach echter Physik, Anzüge und Stim (Zahlen 🧑)
- [E-061](entscheidungen/E-061.md) Schleichfahrt: selbst fliegen, das eigene Licht verrät (vorgeschlagen 🧑)
- [E-036](entscheidungen/E-036.md) Ein Flug um die Erde für Umlaufbahn, Andocken und Gefecht (`sim::sortie`)
- [E-038](entscheidungen/E-038.md) Bedienung im Flug: runde Anzeige, Menü, vier Arten Gas zu geben (Standard offen 🧑)
- [E-039](entscheidungen/E-039.md) Feinsteuerung an Stationen; Gas wird gerechnet statt gestapelt
- [E-048](entscheidungen/E-048.md) Hauptstation Carillon, drei Schiffe, ziviler Verkehr nach Fahrplan, englische Namen
- [E-049](entscheidungen/E-049.md) Ein Schiff, ein Stand: ein persistentes Universum und ein Simulator an Bord
- [E-051](entscheidungen/E-051.md) Das Universum auf dem Server, die Startseite als Eingang, eigene Symbole

## Bild

- [E-021](entscheidungen/E-021.md) 3D im Browser mit three.js, der Kern liefert die Szene
- [E-024](entscheidungen/E-024.md) Echte Bilder, Sterne und sieben große Monde
- [E-026](entscheidungen/E-026.md) Übersichtskarte kommt aus dem Kern, der Mond steht oben
- [E-028](entscheidungen/E-028.md) Grafikrichtung realistisch, WebGPU, Handy zuerst
- [E-030](entscheidungen/E-030.md) Scharfe Erde in Kacheln auf der Karte
- [E-032](entscheidungen/E-032.md) Cockpit zeigt den echten Spielstand
- [E-037](entscheidungen/E-037.md) Aufbau der Station Highwatch (früher Hochwacht)
- [E-050](entscheidungen/E-050.md) Brücken als eigener Raum über dem Bild von draußen, Menschen aus Microsoft Rocketbox, Grafikstufe automatisch
- [E-052](entscheidungen/E-052.md) Eine Karte für alles: im Flug dieselbe wie sonst, mit Bezugsebene
- [E-053](entscheidungen/E-053.md) Eine Gestaltung für App und Flug: gekappte Ecken, Symbole, der Hebel zeigt das Triebwerk
- [E-056](entscheidungen/E-056.md) Erde und Himmel aus echten Daten, scharf nur dort, wo man hinsieht
- [E-057](entscheidungen/E-057.md) Andocken mit Freigabe, Klammern und Leitstrahl; Warnungen nach dem Bremsweg
- [E-058](entscheidungen/E-058.md) Leistung: im Container zählen, auf dem Handy messen (Messflug), nachts gegen Grenzen prüfen
- [E-059](entscheidungen/E-059.md) Gröber zeichnen und an den Kanten entlang hochrechnen, volle Auflösung auf Wunsch 🧑
- [E-062](entscheidungen/E-062.md) Licht in den Räumen wird vorher ausgerechnet und liegt als Datei bei
- [E-063](entscheidungen/E-063.md) Wellen mit echten Schiffen, die zusammenarbeiten; Drohnen haben PDCs (Zahlen vorgeschlagen 🧑)
- [E-064](entscheidungen/E-064.md) Entern mit Kapsel oder Anzug durch die Hülle, Kampf zu Fuß, Schiffe kapern; Menschen an Bord mit Tagesablauf (Einzelheiten und Zahlen vorgeschlagen 🧑)
- [E-065](entscheidungen/E-065.md) Raketenvorrat je Schiff, Computergegner entern, Kapseln als Ziel, echtes Loch in der Hülle
- [E-066](entscheidungen/E-066.md) Schwerelosigkeit, Schiffe als Turm, Mondstation *Tidewater*, festes Grafikprofil je Gerät
- [E-067](entscheidungen/E-067.md) Aufstehen im Flug: Schub und Kurs bleiben, über 1,5 g bleibt man sitzen
- [E-068](entscheidungen/E-068.md) *Tidewater*: Das Land im Zylinder ist ganz rund und ganz begehbar
- [E-069](entscheidungen/E-069.md) In Schiffen sind Leiter und Aufzug zwei getrennte Wege
- [E-070](entscheidungen/E-070.md) Kapseln fahren im Tunnel und halten auf Höhe des Bodens
- [E-071](entscheidungen/E-071.md) Erst wählen, dann funken; die Kamera hängt am Schiff oder ist frei
- [E-072](entscheidungen/E-072.md) Man hört, was die eigene Figur hört: still im All, Körperschall an Bord, auch in der Außenansicht
- [E-073](entscheidungen/E-073.md) Wärme, Lichtlaufzeit und echte Treffer gehören ins Spiel, Anzug ist im Gefecht Pflicht; erst Konzept, dann Bau
- [E-075](entscheidungen/E-075.md) Reisen zwischen Erde und Mond laufen auf Schienen: einmal geplant, überall gleich gerechnet 🧑
- [E-076](entscheidungen/E-076.md) Körper bewegen sich nach Physik statt nach Aufnahmen 🧑
- [E-077](entscheidungen/E-077.md) Konto, Aufträge und Versorgung: Bretter folgen aus Station und Uhrzeit, Zuspätkommen kostet nur halben Lohn 🧑
- [E-078](entscheidungen/E-078.md) Treffer hinterlassen bleibende Spuren: eine kurze Liste je Schiff für Regeln, Netz und Bild 🧑
- [E-079](entscheidungen/E-079.md) Schüsse treffen alles: Stationen sind Deckung und bekommen Spuren, Türme schonen Eigene und Unbeteiligte 🧑
- [E-080](entscheidungen/E-080.md) Waffen gehen immer: keine Schutzzone mehr, zivile Schiffe als Ziel, Gefechtsmodus im Universum nur gegenseitig 🧑
- [E-074](entscheidungen/E-074.md) Fusionsantrieb, je Schiffsklasse anders; offene Pakete: erst Spaß, dann Tiefe, dann Umfang und Realismus
- [E-055](entscheidungen/E-055.md) Zu Fuß durch Schiffe und Stationen: Personen und Grundrisse im Kern
- [E-054](entscheidungen/E-054.md) Vor dem Merge das Wichtige, nachts alles

## Arbeitsweise

- [E-019](entscheidungen/E-019.md) Das Repo ist die einzige Quelle
- [E-022](entscheidungen/E-022.md) Grüne PRs von `claude/`-Branches mergen sich selbst
- [E-040](entscheidungen/E-040.md) Wissen für KI-Agenten: wenig vorab, viel auf Abruf

## Überholt oder erledigt

- [E-002](entscheidungen/E-002.md) Sim-Kern in C++ → ersetzt durch E-008
- [E-003](entscheidungen/E-003.md) Godot statt Unreal → festgeschrieben in E-009
- [E-004](entscheidungen/E-004.md) Eigener Mini-Testrahmen → seit E-008 der von Cargo
- [E-015](entscheidungen/E-015.md) Web-Version vor den genauen Ephemeriden → umgesetzt
- [E-018](entscheidungen/E-018.md) Vertikalschnitt „Erste Reise“ → umgesetzt
- [E-027](entscheidungen/E-027.md) Flugprobe im Browser statt in Godot → umgesetzt, weiter in E-036
- [E-029](entscheidungen/E-029.md) Flugmodus als eigene Seite → aufgegangen in E-036; `sim::pilot` rechnet weiter das Andocken
- [E-033](entscheidungen/E-033.md) Hologramm-Karte → heutige Form in E-035 und E-038
- [E-034](entscheidungen/E-034.md) Lagebild über 50.000 km → ersetzt durch die geflogene Schleichfahrt, E-061
