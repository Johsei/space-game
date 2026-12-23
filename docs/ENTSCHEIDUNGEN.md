# Entscheidungslog

Kurze Architekturentscheidungen mit Begründung. Neue Einträge oben anfügen. Eine Entscheidung wird nicht gelöscht, sondern durch einen neuen Eintrag ersetzt.

**Status:** Einträge ohne Statuszeile sind beschlossen. Einträge mit „Status: vorgeschlagen“ werden erst mit Jojos Bestätigung wirksam (Konzept §13). Bis dahin gilt der beschlossene Stand.

---

## E-040 · 23.12.2026 · Wissen für KI-Agenten: wenig vorab, viel auf Abruf

**Status:** beschlossen (Auftrag von Jojo am 23.12.2026: sinnvolle Ansätze direkt nutzen, große Eingriffe vorher besprechen).
**Kontext:** Bei jeder Frage wurden dieselben Dateien neu gelesen, und Hilfsskripte gingen mit jeder Sitzung verloren.
**Entscheidung:**
- **`CLAUDE.md` bleibt kurz** (Regeln, Wegweiser, Befehle). Die Doku von Claude Code empfiehlt unter 200 Zeilen, weil längere Dateien schlechter befolgt werden ([Quelle](https://code.claude.com/docs/en/memory)).
- **Regeln pro Bereich** in `.claude/rules/` laden erst, wenn dort gearbeitet wird. Hinein kommt nur, was man am Code nicht sieht.
- **Keine erzeugte Übersicht im Repo.** Eine Studie der ETH Zürich findet, dass Repo-Übersichten Agenten nicht helfen und die Kosten um über 20 % steigen, während klare Anweisungen befolgt werden ([Studie](https://www.sri.inf.ethz.ch/publications/gloaguen2026agentsmd), gelesen nur in Auszügen). Stattdessen zeigt `tools/dev/outline.py` die Gliederung frisch aus dem Code, mit rund einem Fünftel des Umfangs.
- **Wiederkehrende Handgriffe sind Skripte** in `tools/dev/`: alles prüfen, WASM bauen, Bilder vom Flug, auf Veröffentlichung warten.
**Verworfen:** Sprachserver-Plugins (laufen laut Doku nicht in Cloud-Sitzungen), Index-Server für den Code (zusätzliche Abhängigkeit, Nutzen nicht belegt).

## E-039 · 23.12.2026 · Feinsteuerung an Stationen und gerechnetes Gas

**Status:** beschlossen (Rückmeldung von Jojo am 23.12.2026), Zahlen sind Startwerte.
**Entscheidung:**
- **An Stationen steuern die Sticks das Tempo statt den Schub** (näher als 400 m, langsamer als 20 m/s, Haupttriebwerk aus), in allen vier Arten Gas zu geben. Mit dem Hebel gilt weiter Newton. In den Einstellungen abschaltbar.
- **Was der Computer an Tempo vorgibt, passt immer in den Abstand** zur Station: höchstens Abstand ÷ 10 pro Sekunde und nie mehr, als 60 % der Düsen noch bremsen. Im Gefecht gilt das nicht.
- **Gas wird gerechnet statt aus Teilchen gestapelt.** Begründung, Vergleich und Regeln für kommende Effekte: `docs/GRAFIK-EFFEKTE.md`.

## E-038 · 23.12.2026 · Flug am Handy: weniger Rahmen, vier Arten Gas zu geben

**Status:** beschlossen, was den Umbau angeht (Rückmeldung von Jojo am 23.12.2026). Welche Art zu fliegen Standard wird, entscheidet Jojo nach dem Ausprobieren. Bis dahin bleibt es „Frei“.
**Entscheidung:**
- **Gas geben:** *Frei* (der Hebel gibt Schub, das Schiff behält Tempo und Richtung), *Kurs folgt* (Düsen bremsen alles quer zur Nase, das Tempo bleibt), *Tempomat* (der Hebel stellt das Tempo, quadratisch bis 400 m/s, Aus heißt anhalten), *Assistent* (wie bisher, ohne Hebel). Umschalten im Menü ☰, auch mitten im Flug.
- **Alle vier folgen Newton.** Es gibt keine Bremse durch die Luft, nur Düsen mit begrenzter Kraft. Wer mit 1.000 m/s die Nase dreht, wartet bei „Kurs folgt“ lange, bis der Kurs nachkommt.
- **Grenze:** Die drei halbautomatischen Arten halten gegen den Bezug (Station oder Kreisbahn) und lenken deshalb gegen geänderte Umlaufbahnen. Die Karte sagt das dazu.
- **Feste Joysticks** statt Flächen, in denen der Stick unter dem Daumen erscheint. Die Flächen nahmen der Kamera die halbe Bildhöhe weg.
- **Hologramm als eigene Zeichnung** auf der Ebene der Markierungen statt in der 3D-Szene.

## E-037 · 23.12.2026 · Hochwacht neu gebaut

**Status:** Richtung beschlossen (Jojo am 23.12.2026: Mischung aus nüchterner Technik und eleganter Zukunft). Das Aussehen ist ein Vorschlag, bis Jojo es gesehen hat.
**Entscheidung:** Jedes Teil hat einen Grund, von vorn nach hinten:
- **Hangar mit Andockhals:** Schiffe docken an der Achse an, dort dreht sich nichts. Kleine Fähren landen im Hangar.
- **Kommandodeck:** die breite Scheibe dahinter, mit Rundumsicht auf den Anflug.
- **Wohnring:** 170 m Radius, 0,17 rad/s. Das gibt 0,52 g am Boden, langsam genug, dass niemandem schwindlig wird. Außen eine Schutzschicht gegen Staub, innen Gärten unter Glas.
- **Tanks** in der Mitte, damit sich der Schwerpunkt beim Leeren kaum verschiebt.
- **Reaktor** 170 m hinter den Menschen, mit Schattenschild. Abstand ist der billigste Strahlenschutz. Deshalb gibt es keine Solarflügel, aber vier große Radiatoren für die Abwärme.
**Umriss für Kollisionen** steht im Kern und folgt dem Modell. Der Hangar gilt als geschlossen.

## E-036 · 23.12.2026 · Ein Flug um die Erde: Umlaufbahn, Andocken und Gefecht zusammen

**Status:** beschlossen (Jojo am 23.12.2026: „ja passt! Leg los!“). Zahlen sind Startwerte.
**Entscheidung:**
- **Ein Kernmodul für alles (`sim::sortie`),** deshalb kommen AP-20 und AP-21 zusammen. Zwei getrennte Flugmodi hätten sonst zweimal dieselbe Physik gebraucht. Es benutzt `helm` (Steuerung), `combat` (Gegner) und `pilot` (Stationen, Andocken) weiter.
- **Rahmen:** Ursprung im Erdmittelpunkt, fest gegen die Sterne. Gefechte und Bilder rechnen in einem mitbewegten Rahmen, denn bei 7,7 km/s bewegt sich das Schiff in einem Schritt weiter, als eine Lenkwaffe groß ist.
- **Tempo:** automatisch gegen die Station (bis 20 km), sonst gegen die Kreisbahn in eigener Höhe. Umstellbar. „Halt“ bremst gegen denselben Bezug.
- **Atmosphäre:** Ab rund 110 km wird es heiß, unter etwa 98 km verglüht das Schiff bei Bahntempo. Gerechnet, nicht gesetzt: Die Grenze ist, was eine Hülle bei 1.070 K abstrahlt.
- **Kollisionsschutz** bis 30 m/s, solange er noch bremsen kann. Schneller gilt: Warnung, dann Bruch. Eine Schadensrechnung gibt es nicht.
- **Zeitraffer** nur ohne Gegner, über 130 km Höhe und ab 3 km Abstand zu den Stationen. Schub beendet ihn.
- **Waffen** sind gesperrt, bis „Gefecht“ an ist. PDCs schießen dann von selbst auf Lenkwaffen.
**Verworfen:** Flug und Gefecht als zwei Seiten weiterzuführen. Die Bindungen `flight_*` sind entfallen, das Lagebild benutzt weiter `Combat`.

## E-035 · 23.12.2026 · Ein Flug nach Newton: Steuerung zum Einstellen, dann ein gemeinsamer Flugmodus

**Status:** beschlossen (Jojo am 23.12.2026 nach dem Spielen der Gefechtsprobe). Zahlen sind Startwerte.
**Entscheidung:**
- **Schubhebel als Standard:** Der Hebel stellt das Haupttriebwerk von 0 bis 5 g. Das Schiff wird schneller, solange es brennt, und behält sein Tempo. Eine Höchstgeschwindigkeit gibt es nicht. Die bisherige Steuerung („fliegt der Nase nach“) bleibt als „Assistent“ wählbar.
- **Alles Weitere stellt der Spieler ein** (Zahnrad im Flug): kleine Schubdüsen auf drei Arten (Seite und Höhe, Seite und vor/zurück, Wischen), Drehung stoppt selbst oder läuft weiter, kräftige oder realistische Düsen, Rollen mit zwei Tasten, Verbrauch, Hologramm.
- **Kräftige Düsen sind nicht echt:** Sie drehen mit 3,2 rad/s², das wären über 10 g am Bug. Realistisch sind 0,32 rad/s² (1 g am Bug), eine Vierteldrehung dauert rund fünf Sekunden.
- **Treibstoff nach der Raketengleichung:** Haupttriebwerk mit 2.000 km/s Ausströmtempo, Schubdüsen mit 4,4 km/s (erhitztes Wasser). Beide aus demselben Tank von 120 t. Das Schiff wird leichter und damit flinker. Faktoren von 0 bis 100, 1 ist echt. Start: Haupttriebwerk 1, Düsen 0,1, denn kräftige Düsen mit echtem Verbrauch leeren den Tank in einer halben Minute.
- **Tempo braucht einen Bezug:** Angezeigt wird das Tempo gegen die Kreisbahn, auf der man gestartet ist, dazu im Bild die Richtung, in die man fliegt (grün), und die Gegenrichtung zum Bremsen (gelb).
- **Hologramm** oben rechts, oben links oder unten, ausgerichtet am Schiff, an der Umlaufbahn oder an der Ekliptik. Tippen wechselt den Maßstab.
- **Danach in drei Schritten:** echte Umlaufbahn mit Bahnansicht und Atmosphäre (AP-20), ein gemeinsamer Flug mit Andocken, Gefechtsmodus und Kollisionsschutz (AP-21), neue Station (AP-22).
**Technik:** `sim::helm` rechnet Steuerung, Schub und Verbrauch für alle Flugmodi. Der Bordpilot fliegt immer mit dem Assistenten.

## E-034 · 23.12.2026 · Lagebild: das Gefecht über 50.000 km

**Status:** beschlossen, was den Bau angeht (Jojo am 22.12.2026: „Mach A auf jeden Fall“). Regeln und Zahlen sind vorläufig.
**Entscheidung:**
- **Aufgabe:** ein Frachter, 50.000 km bis zum Wachschiff, zwei Angreifer unter harmlosen Frachtern, zwei Stunden Frist. Übung neben dem Spielstand (`sim::tactics`, Seite „Lagebild“).
- **Wissen entscheidet:** Ein brennendes Triebwerk sieht jeder. Dunkel gleitend wird man nur aus 5.000 km oder mit Radar gefunden, und Radar verrät den, der es benutzt. Wer nicht gesehen wird, lebt beim Gegner als Vermutung weiter, die mit der Zeit unschärfer wird. Diese Vermutung zeigen wir dem Spieler (gelber Kreis).
- **Befehle statt Steuerknüppel:** Schub (Dunkel, Reise, Voll), Kurs durch Tippen, Haken schlagen, Radar, Köder, Feuer. Die Zeit läuft 20-, 60- oder 180-fach und hält an, wenn eine Entscheidung ansteht. Der Bordcomputer kann alles übernehmen und kommt immer an (Regel 5).
- **Übergang:** Kommen Lenkwaffen durch, geht es in die Handsteuerung (`combat::State::intercept`) oder der Bordcomputer fliegt. Der Zustand der Hülle geht hin und zurück.
- **Schwere Lenkwaffen:** Im Nahkampf nach dem Lagebild sind sie doppelt so wendig und zäh wie in der Gefechtsprobe. Sonst wich der Computer jeder aus.
**Vereinfachungen:** alles in einer Ebene, ohne Schwerkraft und Lichtlaufzeit. Lenkwaffen kommen mit rund 25 km/s an. Dass sie für die letzten Sekunden abbremsen, wird angenommen und nicht gerechnet. Eigene Treffer sind Zufall (55 %, wenn die Lenkwaffe ihr Ziel gefunden hat).
**Messung mit 40 simulierten Gefechten:** Der Bordcomputer kommt immer an, im Schnitt mit 96 % Hülle. Wer nur geradeaus brennt, behält 49 %.
**Offen für Jojo:** Ist das spannend? Sollen solche Gefechte später im echten Spiel vorkommen, und was steht dann auf dem Spiel?

## E-033 · 23.12.2026 · Hologramm-Karte im Flug und im Gefecht

**Status:** beschlossen als Prototyp (Wunsch von Jojo am 22.12.2026), Aussehen und Platz offen, bis Jojo damit geflogen ist.
**Entscheidung:**
- Eine kleine räumliche Karte steht fest im Bild, von schräg hinten oben gesehen. Das Schiff ist in der Mitte, die Nase zeigt nach oben. Dinge stehen auf Stielen: So sieht man, ob etwas über oder unter dem Schiff liegt.
- **Flug:** beide Stationen, der Einflugweg und **wohin das Schiff treibt, wenn alle Triebwerke aus sind** (rechnet der Kern, `pilot::coast`). Grün ist frei oder sauber angedockt, rot stößt an. Der Maßstab wechselt mit dem Abstand.
- **Gefecht:** Lenkwaffen, Drohnen und Köder, dazu die Reichweite der Abwehrkanone und der tote Winkel hinter dem Schiff. Der Maßstab ist gestaucht, damit Nahes und Fernes zugleich zu sehen ist.
- Aus, klein oder groß wählbar, im Flug auch durch Antippen.

## E-032 · 23.12.2026 · Cockpit: das laufende Spiel aus dem Pilotensitz

**Status:** beschlossen, was den Bau angeht (Wunsch von Jojo am 22.12.2026). Aussehen und Aufteilung sind ein Vorschlag, bis Jojo es gesehen hat.
**Entscheidung:**
- **Dieselbe Reise, anderer Blick:** Das Cockpit zeigt den echten Spielstand. Schalter und Hebel geben dieselben Befehle wie die Brücke. Die Brücke bleibt vollständig, niemand muss ins Cockpit.
- **Draußen ist echt:** Erde, Mond, Sonne, Planeten und Sterne stehen dort, wo sie vom Schiff aus gerade stehen (`sim::scene`). Die Nase zeigt, wohin der Kern sie dreht. Wie das Schiff um die Nase gerollt ist, legt der Kern nicht fest: Nahe am Planeten steht er seitlich über dem Fenster. Angedockt dreht sich die Ansicht zum Planeten.
- **Bedienung:** Fünf Drehschalter für die Dauerbefehle, ein Hebel zum Ablegen (ziehen statt tippen, damit nichts aus Versehen passiert), Fragen, Bericht und Aufträge öffnen sich als Blatt mit den Karten der Brücke.
- **Hologramm:** die Übersichtskarte des Kerns (`sim::chart`) räumlich, mit der Reise. „Reise vorspielen“ zeigt den Flug bis zur Ankunft in 24 Sekunden, auch vor dem Fenster. Die Vorschau bedient nichts und verrät keine Ereignisse.
- **Schub ist zu sehen:** Eine Figur an einer Schnur schwebt im Gleitflug und wird unter Schub nach hinten gezogen. „Unten“ ist im Schiff hinten.
**Technik:** `View` als gemeinsamer Unterbau aller WebGPU-Bilder, `probe3d/sky.ts` (Himmel), `cabin.ts` (Kabine), `holo.ts` (Hologramm-Bausteine), Anzeigen als Canvas (`src/cockpit/paint.ts`).

## E-031 · 22.12.2026 · Gefecht: Lagebild und die entscheidenden Minuten von Hand

**Status:** beschlossen (Jojo wählt Option 2 und wünscht eine Gefechtsprobe mit dynamischerer Steuerung). Die Startwerte sind vorläufig.
**Entscheidung:**
- **Aufbau:** Lagebild über tausende Kilometer, dann auf Wunsch ein bis zwei Minuten von Hand (Konzept 5.8). Der bisherige Satz „Kein Dogfight“ entfällt.
- **Gefechtsprobe (AP-15):** `sim::combat`, eigener Zustand mit festem Schritt von 1/60 s und Seed. Zwei Minuten gegen Lenkwaffen und Drohnen. Noch ohne Verbindung zum Spielstand und ohne Lagebild.
- **Steuerung:** Das Schiff fliegt der Nase nach. Dahinter steckt keine Luftreibung, sondern die Flughilfe: Sie schiebt so lange, bis die Bewegung zur Nase passt. „Drift“ schaltet sie ab. Rechter Daumen lenkt, linker gibt Schub und weicht aus. Die Sticks entstehen dort, wo der Daumen aufsetzt. Der Horizont bleibt oben, das Schiff legt sich von selbst in die Kurve.
- **Lenkwaffen** fliegen mit Proportionalnavigation und begrenztem Querschub (46 m/s²). Wer im letzten Moment quer beschleunigt, dem kommen sie nicht nach.
- **Drehen** geht mit bis zu 1,1 rad/s. Für ein 60 m langes Schiff ist das am Bug rund 3,7 g. Das ist die Stelle, an der das Spielgefühl vor dem Realismus steht.
- **Flugmodus:** ebenfalls lebendiger: Triebwerk 8 statt 3 m/s², Steuerdüsen 0,8 statt 0,4 m/s², Drehrate 0,6 statt 0,36 rad/s. Andocken bleibt gleich streng.
**Vereinfacht:** kein Schwerkraftunterschied zwischen den Schiffen (unter 0,5 m/s²), feste Masse, Treffer kosten nur Hülle, keine Systeme. Lenkwaffen sind doppelt so groß gezeichnet, wie sie sind.
**Offen für Jojo:** Fühlt es sich richtig an? Erst danach lohnt sich das Lagebild (Stufe 3).

## E-030 · 22.12.2026 · Karte: scharfe Erde in Kacheln, Schiff bewegt sich sichtbar

**Entscheidung (umgesetzt als AP-13c, Wunsch von Jojo):**
- **Erde:** dieselben Sentinel-2-Bilder wie im Flugmodus, jetzt für die ganze Welt: 288 Kacheln zu 15° mit rund 1,7 km pro Bildpunkt (zusammen 14 MB). Geladen werden nur die Kacheln unter der Kamera. Das Bild der ganzen Kugel entsteht aus denselben Daten, damit beim Heranzoomen keine Farbkante auffällt. Es gilt auch im Flugmodus.
- **Wolken:** ein echtes Wolkenbild, aber nicht das Wetter von heute. Alles unter etwa 10 km ist Rauschen.
- **Bewegung:** Position und Tempo waren schon immer echt (7,7 km/s), man sah es nur nicht: Die Kamera fliegt mit, und der Boden war zu unscharf. Jetzt dreht sich die Kamera mit der Umlaufbahn, der Boden zieht unten durch, und die Striche der Bahn stehen im Raum fest.
- **Nacht:** etwas heller als in Wirklichkeit, damit Land und Wolken erkennbar bleiben.

## E-029 · 22.12.2026 · Flugmodus: Physik im Kern, Flughilfe an, echte Satellitenbilder unter dem Schiff

**Entscheidung (umgesetzt in AP-11, technische Wahl nach Jojos Messwerten und Auftrag):**
- **Physik:** `sim::pilot`, eine reine Funktion mit festem Schritt von 1/60 s. Bezugsrahmen ist Hochwacht auf ihrer Bahn, die Relativbewegung folgt den Clohessy-Wiltshire-Gleichungen. Vereinfacht: feste Masse, gleiche Trägheit um alle Achsen, ein Stoß dreht das Schiff nicht.
- **Startwerte (vorläufig):** Triebwerk 3 m/s², Steuerdüsen 0,4 m/s², Entfernung 3 km, Triebwerkssperre 200 m um jedes Dock. Andocken bis 0,6 m/s, 0,6 m Versatz und 8°. Ab 3 m/s Aufprall ist das Schiff verloren.
- **Flughilfe, abschaltbar:** Der Stick gibt eine Geschwindigkeit vor, Loslassen hält an, nahe am Dock geht es von selbst langsamer. Unterwegs hält sie den Kurs. Ohne sie biegt die Umlaufbahn den Weg in einer Minute um rund 100 m. Dazu Ausrichten auf Knopfdruck, Hinweise je Flugphase und ein Autopilot.
- **Übungsflug:** getrennt vom Spielstand, ein Verlust kostet nichts. Ohne Bild steht der Flug still.
- **Grafik:** Standard ist „Hoch“, wo es WebGPU gibt, sonst „Mittel“. Jojos iPhone hält auf allen Stufen 60 Bilder pro Sekunde (langsamste Momente 41, 28 und 46), mit WebGL 2 ist es deutlich langsamer.
- **Erde:** Karte von Europa und dem Mittelmeer aus Sentinel-2-Bildern mit rund 1 km pro Bildpunkt, etwa zehnmal feiner als die Weltkarte, dazu Wolken aus einer echten GOES-16-Aufnahme (`tools/make_earth_region.py`). Ihre Höhe leitet der Shader aus der Helligkeit ab, das Feinste ist Rauschen. Der Flug beginnt deshalb immer über dem westlichen Mittelmeer. Ort und Sonnenstand sind gestellt, nicht der Stand von jetzt.
**Gegen:** rund 7 MB mehr zu laden und schätzungsweise 170 MB mehr Grafikspeicher. Startet die Grafik nicht, bietet die App die niedrige Stufe ohne diese Karte an.
**Offen für Jojo:** ob der Flugmodus Teil des Spiels wird (z. B. Andocken von Hand am Ende einer Reise) und wie die zweite Station heißt (Arbeitsname „Kontor“).

## E-028 · 22.12.2026 · Grafikrichtung: realistisch, WebGPU mit three.js, Handy zuerst

**Status:** beschlossen (Jojo: „Richtung passt, bau die Grafikprobe“).
**Entscheidung:**
- **Stil:** realistisch und funktional. Sichtbare Technik, Gebrauchsspuren, hartes Sonnenlicht, keine bunten Nebel.
- **Technik:** `WebGPURenderer` von three.js, Materialien in TSL. Läuft WebGPU nicht, zeichnet dasselbe Programm mit WebGL 2. Ziel ist das neueste iOS, auf Android Chrome ab Android 12. Die three.js-Version hält `package-lock.json` fest.
- **Leistung:** Ziel 60 Bilder pro Sekunde, mindestens stabile 30. Die Auflösung passt sich an.
- **Handy zuerst.** Am PC läuft dieselbe Web-Version mit mehr Details. Godot (E-009) bleibt für später, die doppelte Arbeit ist akzeptiert.
- **Modelle:** wenige, dafür hochwertige. Der Weg dorthin (im Code gebaut wie in der Probe, gekauft oder modelliert) ist offen.
**Grundlage:** Die Grafikprobe (AP-11a) misst drei Stufen auf dem Gerät. Welche Stufe Standard wird, entscheiden die Werte von Jojos iPhone.
**Folgen:** Die 3D-Karte bleibt vorerst bei WebGL und GLSL. Weil Karte und Probe sich three.js teilen, lädt die App beim ersten Start rund 200 KB (komprimiert) mehr.

## E-027 · 22.12.2026 · Selbst fliegen im Browser: Flugprobe mit three.js statt Godot-Andockprobe

**Status:** beschlossen am 22.12.2026 (Jojos Idee: das Schiff in 3D selbst steuern, am Handy und am PC, im Browser; doppelte Arbeit mit Godot akzeptiert, Fokus zuerst auf dem Handy)
**Entscheidung:** AP-11 (Andockprobe) entsteht zuerst als Flugmodus in der Web-App. Der Rust-Kern rechnet als WASM die Flugphysik (Schub, Steuerdüsen, Schwerkraft, Kollision), three.js zeichnet. Steuerung mit zwei Daumenfeldern am Handy, Tastatur, Maus oder Gamepad am PC. Umfang der Probe: ablegen, zu einer zweiten Station fliegen, andocken.
**Für:** ein Link für alle Geräte, kein Store, kein Entwicklerprogramm. Kern, Schiff, Erde und Sterne sind schon da. Die Probe beantwortet schnell, ob Fliegen Spaß macht.
**Gegen:** Die Grafik eines großen PC-Titels ist im Browser nicht erreichbar, am Handy begrenzen Speicher und Wärme. Ein zweiter Client neben Godot (E-009) wäre doppelte Arbeit. Jojo akzeptiert das.
**Folgen:** E-009 wird erst nach der Probe entschieden. Der Flugmodus braucht im Kern eine Eingabe mit festem Zeitschritt.

## E-026 · 22.12.2026 · Übersichtskarte kommt aus dem Kern, der Mond steht immer oben

**Entscheidung (technische Wahl nach Jojos Rückmeldung):** `sim::chart` legt jeden Punkt der Übersichtskarte fest. Die Karte dreht sich mit dem Mond, damit eine Reise zum Mond auch dort endet, wo er gezeichnet ist. Abstände sind so gestaucht, dass die niedrige Erdbahn, L1 und die Mondbahn lesbar sind. Die App skaliert und zeichnet nur. Beschriftungen haben feste Plätze.
**Begründung:** Die alte Karte zeigte den Mond von jetzt und die Bahn zum Mond von morgen. Die Linie endete scheinbar im Leeren. Außerdem lagen Selene, Waage und Mond übereinander. Karten als Daten aus dem Kern entsprechen E-013.

## E-025 · 22.12.2026 · Ereignisse als Dateien, Dauerbefehle, Regelversion, App nach Dringlichkeit

**Entscheidung (umgesetzt in AP-05, AP-05b, AP-09, AP-09b und AP-14, technische Wahl):**
- **Ereignisse sind Dateien** unter `content/events/` (einfache TOML-Teilmenge, eigener kleiner Leser im Kern, keine neue Abhängigkeit). Sie werden beim Bauen in den Kern übernommen, damit alle Geräte mit denselben Regeln rechnen. Ihre deutschen Texte reisen mit. Das ist die eine Ausnahme von E-017: Ein Ereignis soll in einer Datei stehen, nicht zur Hälfte in der App.
- **Linter:** `lab lint` lehnt Ereignisse ab, die Designregeln verletzen (Fenster unter einer Stunde, kein sicherer Standard, Scheinwahl).
- **Dauerbefehle:** je Kategorie „Fragen“, „Sicher“ oder „Zugreifen“, dazu Grenzen für Geld und Reaktionsmasse. Anfangs fragt der Bordcomputer immer.
- **Regelversion:** Der Spielstand (Version 3) merkt sich, mit welchen Regeln er entstand. Nach einem Update entfallen alte Entscheidungen, Reisen laufen weiter. Passt auch das nicht, geht es am letzten Hafen mit dem Guthaben von dort weiter. Das Guthaben kann sich leicht verschieben, weil andere Ereignisse gezogen werden.
- **Verkehr** hängt nur an Seed und Zeit, wird nicht gespeichert und beeinflusst das Spiel noch nicht.
- **Erinnerungen** als Kalenderdatei. Der Kern sagt, wann eine Frage kommt, die Datei verrät nicht, welche.
- **Nutzungsstatistik** nur auf dem Gerät, zum Kopieren. Nichts wird verschickt.
**Begründung:** Ein Update darf keine laufende Reise kosten (Designregel 1), deshalb kommt die in E-020 für AP-08 geplante Regelversion schon jetzt. Echte Mitteilungen brauchen einen Server (AP-08), der Kalender auf dem iPhone kann heute schon klingeln.
**Folgen:** Wer Ereignisse oder Regeln ändert, erhöht `RULES_VERSION`. Ein Test erinnert daran.

## E-024 · 22.12.2026 · 3D-Ansicht mit echten Bildern, echten Sternen und den großen Monden

**Entscheidung (umgesetzt in AP-13b, technische Wahl):**
- **Monde:** Io, Europa, Ganymed, Kallisto, Titan, Titania und Triton laufen im Kern (`sim::scene`) auf einfachen Kepler-Bahnen, angepasst an JPL Horizons 2020–2050 (`tools/fit_moons.py`). Fehler höchstens 1,5° auf der Bahn. Das reicht fürs Bild, nicht für Reisen dorthin.
- **Bilder:** kleine JPEG-Karten in `app/public/textures`, zusammen gut 1 MB. Nur Quellen mit freier Lizenz (gemeinfrei, CC BY, MIT), nichts mit NC, SA oder GPL. Nachweis je Datei in `CREDITS.md` dort, in der App verlinkt. Bis ein Bild geladen ist oder wo es keines gibt, zeichnen weiter die Shader.
- **Sterne:** 9.096 Sterne aus dem Yale Bright Star Catalogue statt Zufallspunkten, dazu ein angedeutetes Band der Milchstraße auf der echten galaktischen Ebene.
- **Modelle:** Schiff und Stationen bestehen aus einfachen Formen im Code. Es sind Platzhalter, die Gestaltung bleibt offen.
**Begründung:** Echte Daten machen die Ansicht glaubwürdiger als jeder Shader und kosten wenig. JPL-Störungstheorien für die Monde wären für ein Bild unnötig groß.
**Folgen:** Ersetzt in E-021 „Einzige Textur ist die Landmaske“. Sobald Reisen zu diesen Monden kommen, braucht es genauere Bahnen (AP-03).

## E-023 · 22.12.2026 · Reisen unter Schwerkraft: Integrator, Zündfenster, Spielstand Version 2

**Entscheidung (umgesetzt in AP-04, technische Wahl):**
- **Verfahren:** Dormand-Prince 5(4) mit adaptivem Schritt, eigene Umsetzung im Kern ohne neue Abhängigkeit. Das Abfangproblem löst ein Shooting-Verfahren mit fester Höchstzahl an Schritten.
- **Aufbau einer Reise:** warten auf das Zündfenster, tangentialer Aufstieg, Brennen, Gleiten mit Wende, Bremsen, Abstieg. Der Schub ist immer gleich stark. Zündung und Ankunft liegen auf vollen 10 Minuten UTC, der Planer probiert die Fenster der nächsten Stunden durch.
- **Sicherheit:** Bahnen näher als 200 km an der Erde oder 40 km am Mond werden verworfen.
- **Schnittstelle:** Die App öffnet den Spielstand einmal als `GameSession` und fragt dieses Objekt. Es ändert sich nie, ein neuer Befehl ergibt ein neues.
- **Spielstand Version 2:** Dasselbe Protokoll ergäbe andere Reisen als vorher. Version 1 wird nicht umgerechnet, die App schlägt nur den Schiffsnamen wieder vor.
**Begründung:** Die gerade Strecke war in Erdnähe falsch: 7,7 km/s Bahngeschwindigkeit fehlten in der Rechnung. Ein Umrechner für alte Spielstände lohnt sich nicht, solange nur Jojo testet.
**Folgen:** Reisen dauern im Revier 1 bis 3 h länger als bisher. Der Fingerabdruck des Determinismus-Tests ist bewusst neu gesetzt. Jede spätere Änderung am Rechenweg der Reisen macht laufende Spielstände wieder ungültig, ab AP-08 braucht es dafür eine Regelversion (E-020).

## E-022 · 22.12.2026 · Automatisch mergen, wenn die CI grün ist

**Status:** beschlossen am 22.12.2026 (Jojos Wunsch: „Ich klicke nur auf Merge und gucke nichts an“). Gilt ab dem Merge des PR, der es einführt.
**Entscheidung:** Ein Schritt `automerge` am Ende der CI merged jeden Pull Request von einem `claude/`-Branch, sobald alle Prüfungen grün sind: Kern auf macOS und Windows, WASM mit Node-Test, App-Tests mit Vorschau-Deployment. Danach startet er den Lauf auf `main`, der die App unter `spacegame.expo.app` veröffentlicht. Ein Merge über das Token des Workflows löst keinen eigenen Push-Lauf aus, deshalb der Start per `workflow_dispatch`.
- Entwürfe (Draft-PRs) werden nie gemergt. So hält ein Agent eine Änderung zurück, die Jojo erst sehen soll, etwa bei offenen Designfragen.
- Gemergt wird nur der geprüfte Stand (`--match-head-commit`).
- Routines öffnen PRs nur als Entwurf.
**Begründung:** GitHub bietet für private Repos im kostenlosen Plan weder Branch-Schutz noch eingebautes Auto-Merge (die API antwortet mit 403). Der Klick auf „Merge“ war keine Prüfung, die CI ist es. Fragen und Abnahmen laufen ohnehin im Projektgespräch. Die PRs bleiben als nachvollziehbares Protokoll.
**Folgen:** Was grün ist, ist sofort live. Das Sicherheitsnetz sind die Tests. Ein Fehler wird mit einem neuen PR korrigiert, nicht durch Zurückhalten. Ersetzt die Regel „Jojo merged selbst“.

## E-021 · 22.12.2026 · 3D-Ansicht mit three.js im Browser, Kern liefert die Szene

**Entscheidung (AP-13, auf Jojos Wunsch vorgezogen):**
- **Werkzeug:** three.js (0.188) direkt, ohne React-Three-Fiber. Die Ansicht läuft vorerst nur im Browser (WebGL, auch Safari auf dem iPhone). Die native App bekommt später eine eigene Leinwand (expo-gl oder Skia), der Renderer ist dafür von React getrennt (`app/src/scene3d/`).
- **Kern zuerst (E-013):** `sim::scene` liefert Positionen (die Erde selbst statt des Schwerpunkts Erde–Mond), Pol und Nullmeridian nach IAU, Radien nach JPL und Bahnlinien als Kepler-Ellipsen. Die App rechnet keine Bahnen. Sie fragt den Kern einmal pro Sekunde und interpoliert dazwischen linear (Fehler unter 1 m selbst in der niedrigen Erdbahn).
- **Darstellung:** gleitender Ursprung im fokussierten Objekt (in km, damit float32 auf der GPU genügt), logarithmischer Tiefenpuffer, eigene schlichte Shader statt Texturen. Einzige Textur ist die Landmaske der Erde aus Natural Earth (gemeinfrei, `tools/make_earth_texture.py`).
**Begründung:** Jojo will die Ansicht als ersten „Wow-Moment“ am Handy. three.js ist im Web ausgereift, braucht keine weitere Abhängigkeit im Kern und läuft auf dem iPhone. React-Three-Fiber brächte für zehn Körper kaum Nutzen, aber eine zweite Abstraktion.
**Folgen:** Das Sonnensystem-Paket der App wächst um etwa 900 kB (lädt erst beim Öffnen des Tabs). Die frühere 2D-Karte entfällt, der Planer bleibt.

## E-020 · 22.12.2026 · Erste Reise: Mond nach Meeus, Spielstand als Protokoll, Zufall im Kern

**Entscheidung (umgesetzt in AP-12, technische Wahl ohne Spielfolgen):**
- **Mond:** analytisch nach Meeus Kap. 47 (gekürzte ELP-2000/82, 60 + 60 Terme), mit Präzession nach J2000 (Meeus 21.5). Gegen Horizons 2000–2050: höchstens 14,3″ Richtung, 11,3 km Abstand, 0,14 m/s. AP-03 ersetzt das durch SPICE-Daten.
- **Revier Erde:** eigener Rahmen, geozentrisch, äquatorial ICRF/J2000 (`sim::region`). Orte als idealisierte Bahnen.
- **Zufall:** eigener SplitMix64 im Kern (`sim::rng`, 30 Zeilen), keine neue Abhängigkeit. Jeder Strom hat einen Zweck-Tag, damit Auftragsbrett und Ereignisse sich nicht gegenseitig verschieben.
- **Spielstand:** nur das Protokoll (Start und Befehle mit Zeit), Zustand per `replay` (Konzept 8.7). In der Web-App in `localStorage` (Format in `docs/FORMATE.md`). Das ist auch die Form, die der Akteur pro Schiff ab AP-08 speichert (E-011).
- **Wende:** Jede Reise hat mindestens 10 Minuten Gleitflug für die Drehung des Schiffs. Die schnellste Reise ist damit T = √(t_W² + 4 d/a) statt 2√(d/a).
**Begründung:** Spielbar im Revier Erde–Mond ohne SPICE und ohne Server, deterministisch auf allen Plattformen. Der Determinismus-Fingerabdruck deckt Mond, Orte, Reise und Spiel ab und wurde bewusst neu gesetzt.
**Folgen:** Ein Spielstand bleibt nur gültig, solange Kern und Regeln gleich rechnen. Ändern sich Regeln (Lohnformel, Ereignisse), braucht der Spielstand eine Versionsnummer der Regeln. Das kommt mit AP-08.

## E-019 · 22.12.2026 · Umzug in ein Claude-Code-Projekt, Repo als einzige Quelle

**Entscheidung (Jojo):** Konzept, Planung und Umsetzung laufen künftig in einem Claude-Code-Projekt mit Koordinator. Das Repo ist die einzige Quelle für alle Docs, der Spiegel im claude.ai-Projekt entfällt. Der Leitfaden geht in `CLAUDE.md` (Regeln) und `docs/STATUS.md` (Stand, Historie) auf.
**Begründung:** Bisher hat Jojo Aufträge und Ergebnisse zwischen Projekt-Chat und Code-Sessions kopiert. Im Code-Projekt startet und verfolgt der Koordinator die Sessions selbst. Threads lesen `CLAUDE.md` und die Docs direkt aus dem Repo.
**Folgen:** Designentscheidungen und Merges bleiben bei Jojo. Die Funktion ist eine Beta und verbraucht das Nutzungslimit schneller als einzelne Sessions. Weil alles im Repo liegt, ist ein Rückweg jederzeit möglich.

## E-018 · 28.11.2026 · Vertikalschnitt „Erste Reise“ vor der nativen App

**Entscheidung (Jojo):** Nach AP-07a kommt AP-12, ein Vertikalschnitt durch Kern und App im Revier Erde–Mond: Schiff an einer Station, Crew mit g-Grenzen, Auftragsbrett, drei Angebote aus dem Reisedreieck statt Reglern, Reise in Echtzeit, Ereignis, Morgenbericht, Spielstand im Browser. Erst danach kommen AP-06b/AP-07b (native App) und AP-03. Bestätigt sind auch drei Vereinfachungen für v0: Gravitation vernachlässigt (AP-04 ersetzt das), ein einfaches Crew-Modell mit Komfort-g und sichtbarer Belastung ohne Verletzungen, vorläufige Namen für vier Orte. Das Schiff benennt der Spieler.
**Begründung:** Jojos Feedback zu AP-07a: technisch in Ordnung, aber ohne Spielwert. Die Bedienung war zu manuell, die g-Grenze gehört zur Crew, und statt von Planet zu Planet fliegt das eigene Schiff ein konkretes Ziel an. Der Schnitt prüft früh die Kernfrage aus Konzept §1.3 (Schaut man freiwillig nach dem Schiff?), mit einfachen Fassungen von AP-04, AP-05, AP-07 und AP-09.
**Folgen:** Reihenfolge in `docs/STUFE-1.md` angepasst. Die Vereinfachungen stehen an den Funktionen und in der App. Benachrichtigungen kommen mit der nativen App (AP-07b).

## E-017 · 28.11.2026 · Zahlenformat: Kern liefert Zahlen, die App formatiert auf Deutsch

**Entscheidung (Jojo):** Der Kern liefert an seinen Schnittstellen nur Zahlen in SI-Einheiten, keine fertigen Texte. Die App formatiert selbst auf Deutsch: Dezimalkomma, Tausenderpunkt und sinnvolle Einheiten (km, Mio. km, Mrd. km; s, min, h, d; m/s, km/s; g; Prozent). Tests vergleichen Zahlen, nicht Text. Eine Ausnahme sind Tests der Formatierung selbst. Auch Begründungen kommen als Zahlen: Ist eine Reise unmöglich, liefert der Kern Art, nötige und erlaubte Beschleunigung (`Infeasibility`). Die App formuliert daraus den Satz. Den englischen Text des Kerns gibt es nur noch für Protokolle und `simplan`.
**Begründung:** In AP-06a fiel auf, dass Rust und JavaScript einen exakten Gleichstand unterschiedlich runden (2,625 → „2.62“ bzw. „2.63“). Zahlen sind auf allen Plattformen bitgleich, Texte nicht. Die Formatierung ist Darstellung und gehört an den Rand. So kann die App die Sprache und Einheiten wählen, ohne den Kern zu ändern.
**Folgen:** Die Formatierung liegt in `app/src/format.ts` mit eigenen Tests. Der Textvergleich mit `simplan` aus AP-06a bleibt als Prüfung der CLI-Zahlen bestehen. Neue Schnittstellen liefern Gründe als Aufzählung plus Zahlen, nicht als Text.

## E-016 · 28.11.2026 · Kern-Anbindung über `uniffi-bindgen-react-native`, für Web und Node als `wasm2`

**Entscheidung:** Die Schnittstelle des Kerns steht einmal als UniFFI-Annotationen im Bindungs-Crate `bindings/sim-ffi` (`planArrival`, `bodyState`, `utcToEt`, dazu `etToUtc` und der Determinismus-Fingerabdruck). Für Web und Node erzeugt `uniffi-bindgen-react-native` daraus mit der Variante `wasm2` das WASM-Modul und die TypeScript-Bindungen. AP-06b nutzt dasselbe Crate für iOS und Android über die JSI-Varianten des Werkzeugs. Versionen sind fest: `uniffi` 0.31.2, `uniffi-bindgen-react-native`, `@ubjs/wasm`, `@ubjs/core` und `uniffi-runtime-wasm` je 0.31.0-8. Der Kern bekommt keine neue Abhängigkeit. Die Zusammensetzung aus Ephemeride und Planer, die bisher in `simplan` stand, liegt jetzt im Kern (`sim::trip`). `simplan` und die Bindungen rufen dieselbe Funktion auf.
**Begründung:** Geprüft am 28.11.2026 mit einem lauffähigen Prototyp, der jetzt der Stand des Repos ist. `wasm2` braucht einen einzigen Cargo-Build für wasm32, keine erzeugte Zwischen-Crate und kein `wasm-bindgen`. Die TypeScript-Datei der API (`sim.ts`) ist dieselbe, die auch die JSI-Variante für iOS erzeugt. Damit trägt die WASM-Ausgabe, und AP-06b kann die Schnittstelle unverändert übernehmen (Ziel aus E-010). Die Alternative „`wasm-bindgen` mit dünner Schicht“ hätte für das Handy eine zweite Schnittstellenbeschreibung gebraucht.
**Befunde und Grenzen:**
- Hermes, die JavaScript-Engine von React Native, kennt kein WebAssembly. `wasm2` läuft daher im Browser (Expo Web, AP-07a) und in Node, nicht in der nativen App. Dort gilt AP-06b mit JSI.
- Fehler im Werkzeug: Ein direkt zurückgegebener `u64` kommt in JavaScript als vorzeichenbehafteter Wert an (16 745 672 089 484 082 538 wird zu −1 701 071 984 225 469 078). Der Fingerabdruck geht deshalb als Text über die Schnittstelle. Regel bis zur Behebung: keine `u64`-Rückgabewerte an der Schnittstelle.
- Das Werkzeug ist vor Version 1.0 und kommt nur über npm. Seine Kommandozeile wird beim ersten Aufruf aus den Quellen gebaut, das dauert etwa eine Minute (die CI cachet den Build). Es verlangt ein Feld `repository` in `package.json`.
- Die Erzeugung von `uniffi` verwendet `unsafe` (`extern "C"`). Das Bindungs-Crate erbt deshalb nicht das Workspace-Verbot `unsafe_code = "forbid"`. Es schreibt selbst kein `unsafe`, die `libm`-Regel aus `clippy.toml` gilt auch hier.
- Größe des WASM-Moduls: 237 kB (Release, unkomprimiert).
**Rückfallebene:** `wasm-bindgen` mit dünner Schicht für Web und Node, und für iOS die C-Schnittstelle aus E-010.

## E-015 · 28.11.2026 · Spielbares zuerst: Web-Version der App vor den genauen Ephemeriden

**Entscheidung:** Reihenfolge AP-00 → AP-00b → AP-06a (Kern als WASM) → AP-07a (Expo-App als Web-Version mit Vorschau-Link pro PR über EAS Hosting) → AP-06b/AP-07b (native App über TestFlight) → AP-03. Die Andockprobe AP-11 kann ab AP-04 parallel laufen und wird als Mac-Build in der CI erzeugt. Die Abnahme von AP-00 hängt an AP-00b statt an AP-03. Ersetzt die Reihenfolge aus E-014.
**Begründung:** Jojo möchte möglichst bald etwas am Handy zum Ausprobieren. Die Web-Version braucht weder Apple-Account noch TestFlight und ist derselbe Code wie die spätere native App. Für Karte und Planer reichen die analytischen Ephemeriden (Spielzeitraum 2026–2031 unter 0,08°). Nachteil: Benachrichtigungen kommen erst mit AP-07b.

## E-014 · 27.11.2026 · Setting, Start-Revier, Regisseur und Arbeitsplan

**Entscheidung:** Setting „Parallele Gegenwart“ (Konzept 2.5). Start-Revier Erde–Mond (2.4). Regisseur mit Spielfenstern, abschaltbar, Umsetzung ab Stufe 2 (6.6). AP-00 „Infrastruktur“ und AP-11 „Andockprobe“ gehören zu Stufe 1. Reihenfolge: AP-00 → AP-00b → AP-03 *(Reihenfolge ersetzt durch E-015)*.
**Begründung:** Empfehlungen aus der Überarbeitung vom 14.11.2026, von Jojo bestätigt. Das Setting wirkt sich nicht auf den Code aus, die Astronomie rechnet ohnehin mit dem echten Datum. Das Revier legt fest, dass AP-03 den Erdmond zuerst baut. Der Regisseur braucht vorerst nur einen Platz im Kern (`director`). Die Andockprobe beantwortet Erfolgskriterium 1 ein Jahr früher.

## E-013 · 14.11.2026 · Instrumente als Daten

**Status:** beschlossen am 22.12.2026
**Entscheidung:** Der Kern liefert für Karten und Lagebilder fertige Anzeige-Modelle (Linienzüge, Marker, Ellipsen, Beschriftungen). Godot und die App zeichnen sie nur.
**Begründung:** Ein Instrument wird einmal entworfen und ohne Grafik getestet. Cockpit-Display und Handy zeigen dasselbe. Das Handy als zusätzliches Cockpit-Display ergibt sich von selbst. Konzept 8.8.

## E-012 · 14.11.2026 · KI im Spiel in vier Stufen

**Status:** beschlossen am 22.12.2026
**Entscheidung:** Stufe 0 deterministisch (Regeln, Vorlagen), Stufe 1 Sprachmodell auf dem Gerät, Stufe 2 kleines Cloud-Modell, Stufe 3 großes Cloud-Modell, dazu ein Selbsthoster-Endpunkt. Ein Werkzeugkatalog für alle Stufen, erzeugt aus den Typen des Kerns.
**Begründung:** Das Spiel bleibt ohne Sprachmodell vollständig. Kosten entstehen nur dort, wo sie Wert bringen. On-Device-Modelle mit Tool-Calling sind seit iOS 26 verfügbar. Konzept 7.2 und 8.9.

## E-011 · 14.11.2026 · Kein Server bis AP-08, danach Akteur pro Schiff

**Status:** beschlossen am 22.12.2026. Die Plattform wird bei AP-08 gewählt.
**Entscheidung:** Stufe 1 läuft ohne Server (das Handy rechnet). Die Andockprobe koppelt Handy und PC im Heimnetz. Ab AP-08: ein Akteur pro Schiff mit Ereignisprotokoll und Wecker zum nächsten Ereignis. Empfohlene Plattform: Cloudflare Workers mit Durable Objects (SQLite, Alarme), Kern als WASM. Alternative B: kleiner Rust-Server (axum) mit SQLite oder Postgres in Docker auf einem VPS.
**Begründung:** Das eventbasierte Modell aus Konzept 8.6 braucht keinen dauernd laufenden Server und keinen eigenen Scheduler. Ersetzt die Annahme „FastAPI + PostgreSQL“ aus v1. Der Kern ist von der Hülle unabhängig, ein Wechsel bleibt möglich.

## E-010 · 14.11.2026 · Companion mit Expo SDK 58, Kern über UniFFI

**Status:** beschlossen am 27.11.2026
**Entscheidung:** Expo SDK 58 (React Native 0.88, iOS 27). Der Rust-Kern wird über `uniffi-bindgen-react-native` als Turbo-Modul eingebunden. Dieselben Annotationen erzeugen die WASM-Anbindung für Web-Export und Tests. Instrumente mit React Native Skia.
**Begründung:** Eine Schnittstellenbeschreibung für iOS, Android und Web mit erzeugten TypeScript-Typen. Ersetzt den Vorschlag „Nitro-Modul“ vom 12.11. Rückfallebene: C-Schnittstelle des Kerns hinter einem dünnen C++-Modul (Nitro). Das Werkzeug ist vor Version 1.0, Version festschreiben.

## E-009 · 14.11.2026 · Godot 4.7.x festgeschrieben, Bestätigung nach der Andockprobe

**Status:** beschlossen am 22.12.2026 (präzisiert E-003). Die endgültige Engine-Bestätigung fällt nach der Andockprobe.
**Entscheidung:** Client auf Godot 4.7.x, Version im Repo festgeschrieben. Kern über godot-rust (gdext), Szenenlogik in GDScript. Die endgültige Engine-Bestätigung fällt nach der Graybox „Andockprobe“ in Stufe 1, nicht erst in Stufe 2.
**Begründung:** 4.6 und 4.7 bringen Jolt als Standardphysik, HDR-Ausgabe und Flächenlichter. Das hilft Cockpit und Belichtung. UE 5.7/5.8 hat bei KI-Werkzeugen aufgeholt, bleibt aber wegen binärer Assets, langer Iteration und fehlender Ausführbarkeit in Cloud-Sessions Fallback.

## E-008 · 14.11.2026 · Sim-Kern in Rust

**Status:** beschlossen am 27.11.2026, ersetzt E-002. Umgesetzt in AP-00b am 28.11.2026: Cargo-Workspace, `libm` 0.2.16, Toolchain 1.100.1. Der C++-Stand liegt im Branch `archive/cpp-kern` (Tags lässt der GitHub-Proxy nicht zu). Ergebnis zur Determinismus-Lücke: x86_64 und wasm32 rechnen bitgleich, die CI prüft macOS und Windows (Details in `docs/STUFE-1.md`, AP-00b).
**Entscheidung:** Der Sim-Kern wird in Rust (stable) geschrieben. Einzige Abhängigkeit zur Laufzeit ist `libm`. AP-01 und AP-02 werden portiert, Tests und Referenzzahlen bleiben. Das Format SGEPH bleibt unverändert (E-006).
**Begründung:** Der Compiler ist eine zusätzliche Leitplanke für KI-Agenten (kein undefiniertes Verhalten, Einheiten als Typen). Cargo baut alle Ziele mit einem Werkzeug. `libm` rechnet Winkelfunktionen in Software und schließt die bekannte Determinismus-Lücke von `std::sin`/`cos`. Die Anbindungen existieren: gdext für Godot, UniFFI für die App, WASM für den Server. Der Kern ist klein, der Wechsel ist jetzt billig und später teuer. Risiko: gdext und UniFFI-Generator sind vor Version 1.0. Rückfallebene ist die C-Schnittstelle.

## E-007 · 13.10.2026 · Analytische Ephemeriden als Zwischenschritt

**Entscheidung:** Bis AP-03 liefert `AnalyticEphemeris` (JPL-Näherung Table 1) die Planetenpositionen.
**Begründung:** Sofort lauffähig, ohne Datendateien, genau genug für Karte und Reiseplaner (Bogenminuten). Gültig nur 1800–2050 und ohne Monde, daher kein Endzustand.

## E-006 · 13.10.2026 · Eigenes Tschebyschow-Format statt SPICE zur Laufzeit

**Entscheidung:** SPICE-Kernels werden offline in ein kompaktes eigenes Format (`docs/FORMATE.md`) umgerechnet. Der Kern liest nur dieses Format.
**Begründung:** Keine CSPICE-Abhängigkeit im Kern, funktioniert identisch in Godot, WASM und Server, Dateigröße steuerbar.

## E-005 · 13.10.2026 · Zeit als TDB-Sekunden seit J2000

**Entscheidung:** Interne Zeit ist `double` Sekunden seit J2000 in TDB.
**Begründung:** Gleiche Zeitskala wie JPL-Ephemeriden. `double` hat bei 10⁹ s eine Auflösung von etwa 0,1 µs, mehr als genug.

## E-004 · 13.10.2026 · Kern ohne externe Abhängigkeiten, eigener Mini-Testrahmen

**Entscheidung:** Kein Test-Framework als Abhängigkeit, sondern `tests/check.hpp` plus CTest.
**Begründung:** Build funktioniert offline und auf jeder Plattform, keine Versionspflege. Bei Bedarf später auf doctest wechseln.
*Hinweis 27.11.2026: Mit E-008 übernimmt ab AP-00b der eingebaute Testrahmen von Cargo diese Rolle. Umgesetzt am 28.11.2026, `tests/check.hpp` ist entfernt.*

## E-003 · 11.10.2026 · Godot 4 statt Unreal Engine 5 für den Client

**Entscheidung:** Godot 4 (Forward+). UE5 bleibt Fallback.
**Begründung:** Textbasierte Projektdateien, schnelle Iteration, headless testbar – entscheidend für Vibe-Coding. Ein Wechsel betrifft nur den Client.

## E-002 · 11.10.2026 · Sim-Kern in C++

**Entscheidung:** C++20, als GDExtension, WASM (Emscripten) und im Server-Worker.
**Begründung:** Direkte Anbindung an Godot und Emscripten. Rust bleibt Alternative.
*Ersetzt durch E-008 am 27.11.2026. Seit AP-00b (28.11.2026) nicht mehr in Kraft, der C++-Code liegt nur noch im Branch `archive/cpp-kern`.*

## E-001 · 10.10.2026 · Spielzeit = Echtzeit 1:1 mit echten Ephemeriden

**Entscheidung:** Spielzeit ist UTC, Planeten stehen dort, wo sie heute stehen.
**Begründung:** Kern-USP, Voraussetzung für AR-Himmelsmodus und konsistente Mehrspielerwelt.
