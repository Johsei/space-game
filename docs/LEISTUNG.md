# Leistung: messen, finden, vermeiden

*Ziel (Jojo, 25.12.2026): die schönste Grafik, die ein Handy flüssig zeigen kann. Entscheidung: E-058. Regeln für den Code: `.claude/rules/app.md`.*

**Grundsatz:** Erst messen, dann ändern, dann wieder messen. Eine Verbesserung ohne Zahl davor und danach zählt nicht.

## 1. Was ein Handy bremst

Für ein flüssiges Bild (60 pro Sekunde) sind 16,7 ms da. Rechenkern und Grafikchip arbeiten nebeneinander, der langsamere bestimmt das Tempo. Weil das Handy warm wird, planen wir mit **höchstens 11 ms**, der Rest ist Luft.

| Bremse | Woran man sie merkt | Womit man sie findet | Was hilft |
|---|---|---|---|
| **Bandbreite:** Bildpuffer zwischen Grafikchip und Speicher | überall langsam, Handy wird warm, weniger Bildpunkte helfen sofort | `perf.mjs`: „MB moved“; Messflug: „Hälfte der Bildpunkte“ | weniger Durchgänge, kleinere Formate, Tiefe nicht speichern, wenn sie niemand liest |
| **Rechnen je Bildpunkt:** aufwendige Oberflächen, vieles übereinander | langsam bei bestimmten Blicken (Erde, Rauch) | Messflug: Effekte einzeln weglassen | ausrechnen und in Karten malen, halbe Auflösung, Verdecktes nicht zeichnen |
| **Zeichenaufträge:** jeder kostet den Rechenkern etwa 10 µs | weniger Bildpunkte helfen nicht, „Rechnen“ ist hoch | „draws“, „uploads“, „ms scripts“ | feste Teile zu einem Netz, gleiche Teile als `InstancedMesh`, Kleinteile ausblenden |
| **Speicher:** Safari schließt Seiten um 1 GB | das Spiel ist plötzlich weg | „MB textures“, „MB pictures“ | kleinere Karten, `handOver`, nur bauen, was man braucht |
| **Lecks:** Weggeworfenes bleibt liegen | nach Minuten langsamer oder Absturz | `leaks.mjs` | `forget`, `dispose`, Vorrat statt Neubau |
| **Ruckler:** neue Shader, große Uploads, Müllabfuhr | es hakt kurz, die Bildrate ist sonst gut | `hitch.mjs`; „ms slow“, „pipelines“, „kB garbage“; Messflug: „im Stocken“ | Werkzeuge behalten, vorab bauen (`rehearse`), Objekte wiederverwenden |
| **Wärme:** das Handy drosselt sich selbst | erst nach Minuten langsamer | Messflug: Dauertest | weniger von allem, vor allem Bandbreite; Auflösung senken wirkt am stärksten |

Zur Größenordnung: Ein Gigabyte pro Sekunde zwischen Grafikchip und Speicher kostet rund 120 mW ([Arm](https://developer.arm.com/community/arm-community-blogs/b/mobile-graphics-and-gaming-blog/posts/how-low-can-you-go-building-low-power-low-bandwidth-arm-mali-gpus)). 200 MB je Bild sind bei 60 Bildern 12 GB/s, also etwa 1,4 W: Das allein macht ein Handy warm.

## 2. Unsere Werkzeuge

| Werkzeug | Frage | Wann |
|---|---|---|
| Bildrate oben rechts | Ist es gerade flüssig? | immer, beim Spielen |
| **Messflug** (Einstellungen → Grafik) | Wie viele Millisekunden kostet ein Bild auf *diesem* Handy, und wofür? | nach jeder größeren Änderung am Bild, von Jojo |
| **Dauertest** ebenda | Wird das Handy warm und langsamer? | vor größeren Fassungen |
| `node tools/dev/lab.mjs` | Was haben echte Handys gemessen? | vor und nach Arbeit an der Leistung |
| `node tools/dev/perf.mjs` | Was kostet jede Szene in zählbaren Dingen? | vor und nach jeder Änderung am Bild |
| `node tools/dev/leaks.mjs` | Bleibt etwas liegen? | nachts, und nach Neuem, das kommt und geht |
| `node tools/dev/hitch.mjs` | Steht das Bild, wenn im Flug etwas zum ersten Mal passiert (Explosion, Sonnenuntergang, Brücke)? | nachts, und nach Neuem, das plötzlich erscheint |
| `WEBGL=1` vor jedem Browser-Werkzeug | Dasselbe auf dem Weg über WebGL, den Geräte ohne WebGPU gehen | nach Änderungen an Shadern |
| `node tools/dev/flight.mjs … cost:name` | Dasselbe wie `perf.mjs` an einer beliebigen Stelle | bei der Suche |

**Messflug: die eigene Methode.** Ein Bildschirm zeigt höchstens 60 Bilder pro Sekunde, deshalb sieht man einem Handy nicht an, wie viel Luft es hat. Der Messflug zeichnet deshalb viele Bilder hintereinander ohne Pause und wartet, bis der Grafikchip fertig ist. Was ein Effekt kostet, ist der Unterschied zwischen mit und ohne ihn. Warum nicht einfach die Zeit jedes Durchgangs ablesen? Safari rundet sie auf ganze Millisekunden ([WebKit](https://github.com/WebKit/WebKit/blob/main/Source/WebGPU/WebGPU/HardwareCapabilities.mm)), und Handychips arbeiten an mehreren Durchgängen zugleich. Jede Messung „ohne“ steht zwischen zwei Messungen „mit“, damit die Wärme nicht als Kosten erscheint. Ein warmes Handy bleibt trotzdem ein langsameres: Vergleiche nur kalte mit kalten.

**Nur ohne Stromsparmodus messen.** Er deckelt Safari auf 30 Bilder pro Sekunde ([WebKit](https://bugs.webkit.org/show_bug.cgi?id=215745)) und bremst Rechenkern und Grafikchip. Der Messflug misst deshalb zuerst, wie viele Bilder der Browser ohne jede Arbeit erlaubt (`hz`), und warnt. „left out“ in `lab.mjs` zählt Bilder, die wir selbst ausließen, weil der Chip im Rückstand war (`Queue`). Beides zusammen sagt, wer bremst.

**Senden ist freiwillig.** Es gehen nur Zahlen, Art des Geräts, Chip und Browser an unseren Server (`/lab`), kein Name und keine genaue Kennung. Der Server nimmt nur Zahlen und kurze Wörter an, die Liste ist öffentlich lesbar.

**Zählen statt stoppen.** Im Container gibt es keinen Grafikchip, Zeiten sind dort wertlos. `perf.mjs` zählt deshalb an der Schnittstelle zum Grafikchip (`perf/ledger.ts`), was auf jedem Gerät gleich ist: bewegte Megabytes, Texturen, Aufträge, Uploads. Die Grenzen stehen in `tools/dev/perf-limits.json`, der Nachtlauf prüft sie.

**Lecksuche in zwei Hälften.** `leaks.mjs` geht jeden Weg (an Bord, Karte, Schiffswechsel, Gefecht …) mehrmals und sieht dreimal nach. Als Leck gilt nur, was in *beiden* Hälften wächst und wirklich noch erreichbar ist. Dazu nennt es, wer es festhält.

## 3. So geht man vor

1. `perf.mjs --save vorher` und die letzten Messflüge (`lab.mjs`) ansehen: Was ist die größte Zahl?
2. Eine Sache ändern. `perf.mjs --against vorher`.
3. Bilder vorher und nachher vergleichen, hoch und quer. Weniger Kosten bei schlechterem Bild ist eine Entscheidung für Jojo.
4. Kommt oder geht etwas im Spiel: `leaks.mjs --ways …`.
5. Grenze in `perf-limits.json` nachziehen, damit es so bleibt.
6. Nach der Veröffentlichung ein Messflug auf dem Handy.

## 4. Was wir gefunden haben

| Datum | Fund | Behebung |
|---|---|---|
| 25.12.2026 | **Leck:** Jede Kopie eines Schiffs, einer Lenkwaffe oder eines Menschen ließ beim Entfernen ihre Daten im Grafikchip liegen. three.js hört auf das Material, und das teilen sich alle Kopien. 778 kB je Schiffswechsel | `forget(kopie)`, Lenkwaffen und Drohnen aus einem Vorrat |
| 25.12.2026 | **Leck:** Chromium behält etwa 12 MB je Kachel, wenn Bilder ständig in neue Texturen gehen | feste Texturen, die neu gefüllt werden |
| 25.12.2026 | **Ruckler** bis zu einer Sekunde mitten im Gefecht: Die Spiegelung auf Metall baute ihre Werkzeuge jedes Mal neu | `Mirror` behält Werkzeuge und Ziel |
| 25.12.2026 | **Doppelter Speicher:** Bilder blieben nach dem Hochladen auch im Hauptspeicher | `handOver` lässt sie los |
| 25.12.2026 | **Bandbreite:** Der Weg vom Szenenbild zum Bildschirm war doppelt da (draußen und drinnen), speicherte 8 Byte je Bildpunkt und Tiefen, die niemand liest | eine Kette (`compose` in `stage.ts`), kleine Formate (`thrift.ts`): von 218 auf 105 MB je Bild, das Bild ist dasselbe |
| 25.12.2026 | **Schatten:** Die Schattenkarte war mit 67 MB das größte Bild und wurde immer neu gezeichnet, auch wenn alles stand | 16 Bit, neu nur bei einer Bewegung um mehr als einen halben Bildpunkt der Karte (`shade.ts`), an Bord halb so fein |
| 25.12.2026 | **Zeichenaufträge:** Ferne Schiffe kosteten je 7 bis 17, die große Station 96, auch wenn sie wenige Bildpunkte groß waren | in der Ferne ein einziges Netz je Modell (`far.ts`), das Material steht als Nummer an jeder Ecke: vor der Station 163 statt 460 |
| 25.12.2026 | **Standbild von Sekunden bei der Explosion** (Jojo, iPhone und Pixel): Mit dem Schiff verschwand auch das Licht seiner Triebwerke. three.js baut alle Shader neu, sobald sich die Zahl der Lichter ändert, 19 auf einmal. Dazu kamen die Shader der Trümmer. Beim Sonnenuntergang dasselbe | Lichter gehen nie an oder aus, sie werden nur dunkel. Was plötzlich erscheint, wird vorher einmal unsichtbar klein gezeichnet (`Ready`). Auf allen Wegen von `hitch.mjs` null neue Shader |
| 25.12.2026 | **Kurzer Ruckler alle 42 Sekunden:** Die Karte der Erde unter dem Schiff entstand in einem einzigen Bild neu | in Streifen, einer je Bild, mit fertigem Tausch am Ende |
| 25.12.2026 | **Kein Schatten der Station auf sich selbst** (Jojo): Die einzige Schattenkarte reichte 60 m um das eigene Schiff, also fehlten Schatten überall sonst | eine zweite, weite Karte für die nächste Station, sonst 250 m um das Schiff. Stationen werfen ihren Schatten als ein einziges Netz (`Afar.cast`), die Karte entsteht höchstens jedes zweite Bild neu |
| 25.12.2026 | **Pixelige Kanten** (Jojo): Bei zu wenig Tempo sank die Auflösung bis auf die Hälfte, und der Browser zog das Bild einfach groß | Hochrechnen an den Kanten entlang (`enlarged` in `thrift.ts`, der erste Teil von AMDs FSR 1) auf jeden Bildpunkt des Displays. Hoch zeichnet dafür mit 2,25 statt 2,5: Das Bild ist schärfer und kostet trotzdem nicht mehr (108 statt 110 MB je Bild, beides mit der zweiten Schattenkarte) |
| 25.12.2026 | **Jeder Mensch, der neu ins Bild kam,** brachte eigene Material-Knoten mit. three.js schrieb und prüfte dafür jedes Mal drei neue Shader, auf dem iPhone rund 60 ms in einem Bild | alle teilen sich dieselben Knoten, was zu einer Person gehört, steht in `userData` des Materials (`skin.ts`, Test `skin.test.ts`). Gang durch die Halle im Container: 9 Personen mit neuen Shadern vorher, danach nur die ersten |
| 25.12.2026 | **Bordanzeigen** wurden vom Grafikchip zurückgelesen, auch wenn sich nichts geändert hatte | Leinwand im Hauptspeicher (`willReadFrequently`), Lampen, Schiff und Verkehr nur neu, wenn sie etwas anderes sagen |
| 25.12.2026 | **Kontaktschatten** lasen je Bildpunkt 36-mal die volle Tiefe und rechneten jedes Mal mit einer ganzen Matrix | erst eine kleine Karte der Entfernungen, dann 24 Blicke mit je einem Lesen und wenigen Produkten (`contact.ts`). Karten verglichen: mittlere Helligkeit Brücke 240,9 und 242,0, Halle 250,3 und 250,7 von 255 |
| 25.12.2026 | **An Bord wurde draußen alles gezeichnet,** auch hinter den Wänden | der Raum kommt zuerst, seine Wände decken das Bild von draußen ab (`wallsOf` in `stage.ts`). Wie viel das auf dem Handy bringt, zeigt der nächste Messflug |
| 25.12.2026 | **Scharf hochrechnen** kostete auch im leeren Himmel | wo benachbarte Bildpunkte fast gleich sind, reicht die einfache Rechnung (`enlarged`) |
| 25.12.2026 | **WebGL statt WebGPU auf dem iPhone,** obwohl WebGPU eingeschaltet ist: siehe unten | Warteschlange (`Queue`), mehrmals fragen (`granted`), Hinweis in den Einstellungen |
| 26.12.2026 | **Räume an Bord** rechneten für jeden Bildpunkt fünf Lampen und ein Spiegelbild der Umgebung aus | Licht vorab gerechnet, je Bildpunkt zwei Blicke in eine kleine Textur (`inside/light.ts`, E-062). Auf dem Handy: Brücke 18 statt 30 % der Zeit für den Raum, Brücke und Halle jetzt mit 59 und 60 statt 46 Bildern (neunter Messflug) |
| 26.12.2026 | **Ruckler beim ersten Gegner einer Klasse:** Rumpf, Löcher, Trümmer und das Netz für die Ferne entstanden erst, als das Schiff auftauchte, dazu ein neuer Shader. 128 ms Skripte in einem Bild (Container) | `Fleet.prepare` baut alle drei Klassen, solange die Karte vor dem Gefecht zu sehen ist, und jede Kopie kommt vom fertigen Muster: 24 ms. Kostet 8 MB Puffer |
| 27.12.2026 | **Zu viele Dreiecke draußen:** Modelle kannten nur ganz fein oder ganz fern, und das für das ganze Schiff oder die ganze Station auf einmal. Runde Teile hatten so viele Ecken, wie der Bauplan sagte, nicht wie man sieht | Jeder Abschnitt einer Station für sich und eine Stufe dazwischen mit halb so vielen Dreiecken (`coarse` in `kit.ts`, `Afar.show`). Schattenkarten und Bugkamera nehmen die einfache Form. Vor der Station 1,8 statt 4,0 Millionen Ecken je Bild, Schatten an *Tidewater* 0,55 statt 1,9 Millionen |
| 27.12.2026 | **Kontaktschatten in den Räumen** (3 ms in der Halle) für etwas, das sich kaum ändert | vorab ausgerechnet: für je 8 cm Boden ein Byte (`floors.ts`), Wände und Möbel werden zum Boden hin dunkler, unter Menschen liegt ein weicher Fleck. Auf Hoch entfällt die Rechnung in Räumen ganz, Mittel und Niedrig haben jetzt zum ersten Mal solche Schatten |
| 27.12.2026 | **Leuchten:** Von seinen fünf Stufen hat die erste drei Viertel aller Bildpunkte | die zweite zählt doppelt, die erste entfällt (`glow` in `thrift.ts`): 6 MB weniger je Bild, kein sichtbarer Unterschied |
| 27.12.2026 | **Knapp 100 MB Speicher durch eine Zeile** (nie veröffentlicht): Ein kleiner Bauplan je rundem Teil merkte sich nebenbei den ganzen Baukasten mit allen Teilen | der Baukasten leert sich nach dem Bauen. Gefunden nur, weil `perf.mjs --against` den Speicher der Skripte mitzählt |

**Safari nimmt den Grafikchip weg.** Neuere Fassungen von Safari setzen den Grafikchip zurück, wenn ein Auftrag drei Sekunden nach dem Abschicken nicht fertig ist, auch wenn er nur hinter anderen wartete ([WebKit-Fehler 333642](https://github.com/WebKit/WebKit/pull/82725), Anfang Dezember behoben, in welcher Fassung das ankommt, ist offen). Danach bekommt die Seite eine Weile keinen Zugang mehr ([Bericht](https://github.com/microsoft/playwright/issues/44434), [Safari 27.2](https://github.com/go-wasmcontainers/gpu/issues/32)), und three.js wechselt still zum langsameren WebGL. Dass Jojos Messflug vom 25.12.2026 ohne Zugang lief, ist gemessen, dass ein Standbild der Auslöser war, ist eine Vermutung. Ein Entwickler von WebKit nennt dort noch eine zweite Grenze: Jeder Auftrag kann rund 1 MB belegen, etwa 250 gleichzeitig reichen auf iOS, damit das System den Grafikprozess beendet. Ein Bild von uns sind rund 20 Aufträge. Die Regel gilt in jedem Fall: **nie mehr als drei Bilder im Voraus, nie Arbeit für mehr als etwa eine Sekunde am Stück abschicken.** Der Messflug meldet seitdem, womit gezeichnet wurde (`backend`), ob Safari absagt (`refused`) und wie oft der Chip aufgab (`losses`).

**Erster Messflug eines echten Handys** (iPhone, iOS 27.0, Stufe Hoch, 2130 × 982, ohne WebGPU, Fassung von PR #57):

| | Freier Flug | Vor der Station | Gefecht | Brücke | Halle |
|---|---|---|---|---|---|
| ms je Bild | 13,7 | 10,3 | 7,8 | 27,2 | 22,8 |
| Bilder pro Sekunde | 2,9 (Start) | 60 | 59 | 26 | 31 |
| davon Bildpunkte, ms (halbe Zahl spart) | 5,3 | 4,1 | 3,3 | 9,5 | 7,1 |
| davon Raum, ms | – | – | – | 8,4 | 10,3 |

Draußen ist also Luft, drinnen nicht: Dort lohnt sich Arbeit am meisten. Die 2,9 Bilder am Anfang sind vermutlich das Übersetzen der Shader, das WebGL nicht nebenher kann.

**Zweiter Messflug, mit WebGPU** (dasselbe iPhone, Stufe Hoch, 1917 × 884, PR #59, 25.12.2026 abends): WebGPU läuft, kein Verlust des Chips. Das Handy war aber im **Stromsparmodus** (Jojo), die Zeiten sind deshalb mit der Tabelle oben nicht vergleichbar. 20,4 / 16,8 / 11,2 / 29,4 / 26,4 ms, fast überall genau 30 Bilder pro Sekunde. Was sich trotzdem ablesen lässt: An Bord ist der Raum der größte Posten (11,1 und 9,3 ms), und die halbe Zahl Bildpunkte spart dort die Hälfte der Zeit. Es sind also die Bildpunkte, nicht die Zeichenaufträge.

**Dritter Messflug** (dasselbe iPhone, Stufe Hoch, 1917 × 884, PR #60, 25.12.2026, 59 Hz, also ohne Stromsparmodus, Akku bei 5 %): Der Chip gab einmal auf, danach zeichnete WebGL. Die Zeiten gehören also neben die erste Tabelle, nicht zu WebGPU. Der Akkustand kann sie verfälscht haben.

| | Freier Flug | Vor der Station | Gefecht | Brücke | Halle |
|---|---|---|---|---|---|
| ms je Bild | 10,2 | 12,3 | 9,1 | 22,0 | 20,2 |
| Bilder pro Sekunde | 60 | 60 | 60 | 26 | 31 |
| davon Bildpunkte, ms (halbe Zahl spart) | 3,1 | 3,4 | 3,1 | 7,9 | 7,3 |
| davon Raum, ms | – | – | – | 6,2 | 7,5 |
| davon Hochrechnen, ms | 1,5 | 2,5 | 2,1 | 3,1 | 1,8 |
| davon Menschen, ms | – | – | – | 1,5 | 1,2 |

Die Skripte brauchen auf der Brücke 9,8 ms, in der Halle 5,7 ms.

**Vermutete Ursache des Verlusts:** Der Messflug schickte viele Bilder auf einmal los und damit einige hundert Aufträge. Bewiesen ist das nicht, der Bericht nannte weder Grund noch Zeitpunkt. Seitdem hält auch der Messflug höchstens drei Bilder im Voraus, wartet, solange die Seite nicht zu sehen ist, und meldet Grund (`why`) und Zeitpunkt (`lost`). Fällt die App auf WebGL zurück, fragt sie bis zu dreimal nach, ob WebGPU wieder da ist, und wechselt zurück, sobald gerade nicht geflogen wird.

**Vierter bis sechster Messflug: WebGPU, wie es sein soll** (dasselbe iPhone, PR #61, 25.12.2026, 59 Hz, abgesteckt, Akku am Ende bei 20 %, kein Verlust, kein ausgelassenes Bild). Gemessen in dieser Reihenfolge, alle in vier Minuten:

| ms je Bild (Bilder pro Sekunde) | Freier Flug | Vor der Station | Gefecht | Brücke | Halle |
|---|---|---|---|---|---|
| Hoch, 1917 × 884 | 8,3 (60) | 6,4 (60) | 7,8 (60) | 16,2 (54) | 18,6 (45) |
| Hoch mit voller Auflösung, 2556 × 1179 | 15,0 (52) | 11,3 (60) | 8,5 (60) | 20,6 (41) | 23,4 (40) |
| Mittel, 1704 × 786 | 11,2 (60) | 8,4 (60) | 5,6 (60) | 14,5 (60) | 15,1 (60) |

Für 60 Bilder müssen es unter 16,7 ms sein. Woraus die Zeit an Bord besteht (Stufe Hoch):

| ms | Brücke | Halle |
|---|---|---|
| Raum | 3,4 | 5,9 |
| Kontaktschatten | 3,3 (voll: 6,9) | 4,4 (voll: 7,3) |
| Scharf hochrechnen | 2,4 | 2,6 |
| Draußen | 2,0 | 0,5 |
| Leuchten, Sonnenschatten, Menschen (nur das Bild) | 1,4 | 0,9 |
| Rest: Kantenglättung, Farben und was sich nicht einzeln weglassen lässt | rund 4 | rund 4 |
| Skripte, daneben auf dem Prozessor | 8,3 | 4,9 |

Was daraus folgt:

- **Draußen ist mit WebGPU alles gut,** auch die volle Auflösung hält fast 60. An Bord fehlen auf Hoch 2 bis 4 ms.
- **Kontaktschatten** waren für das, was man von ihnen sieht, am teuersten. Seit PR #62 eigene, sparsamere Rechnung (`contact.ts`), siehe Tabelle in Abschnitt 4. Wie viel sie auf dem Handy spart, muss der nächste Messflug zeigen.
- **Skripte:** Die Brücke braucht rund 3 ms mehr als die Halle. Verdacht: die Bordanzeigen, die gut 20-mal pro Sekunde neu gemalt und hochgeladen werden. Der Messflug misst jetzt, was sie und die Menschen an Skripten kosten (`work`).
- **Einzelne lange Bilder:** Im ersten Lauf dauerten die langsamsten 1 % auf der Brücke im Mittel 111 ms und in der Halle 77 ms, in den Läufen danach nur 20 bis 38 ms. Es ist also etwas, das nur beim ersten Mal passiert. Der Messflug nennt jetzt die drei längsten Wartezeiten mit Zeitpunkt und Anteil der Skripte (`worst`).
- **Mittel ist draußen nicht schneller als Hoch.** Entweder war das Handy im dritten Lauf schon warm, oder die vierfache Kantenglättung der Stufe Mittel kostet mehr, als ihre kleinere Auflösung spart. Zum Unterscheiden einmal Mittel zuerst messen.

**Siebter und achter Messflug** (dasselbe iPhone, PR #62, 25.12.2026 gegen Mitternacht, 59 Hz, WebGPU, kein Verlust), zuerst Mittel, dann Hoch, dazu fünf Minuten Dauertest auf Hoch:

| ms je Bild (Bilder pro Sekunde) | Freier Flug | Vor der Station | Gefecht | Brücke | Halle |
|---|---|---|---|---|---|
| Mittel | 13,4 (60) | 10,1 (60) | 6,1 (60) | 14,9 (53) | 13,5 (57) |
| Hoch | 14,9 (50) | 13,0 (60) | 8,5 (59) | 17,2 (46) | 19,4 (46) |

- **Das Handy war diesmal langsamer:** Draußen ist am Bild nichts geändert, trotzdem dauerte derselbe Flug auf Hoch 14,9 statt 8,3 ms. Zeiten verschiedener Läufe lassen sich so nicht vergleichen, nur Posten innerhalb eines Laufs. Seit PR #63 rechnet der Messflug nach jeder Szene ein **Eichmaß** mit: immer dieselbe Arbeit für Grafikchip und Prozessor (`gauge.ts`).
- **Kontaktschatten:** Ihr Anteil am Bild sank auf der Brücke von 20 auf 17 %, in der Halle von 24 auf 13 %.
- **Mittel gegen Hoch:** Direkt nacheinander gemessen ist Mittel überall schneller. Der Verdacht gegen die vierfache Kantenglättung ist damit nicht bestätigt.
- **Bordanzeigen:** 1,7 (Hoch) und 3,1 ms (Mittel) Skripte je Bild, auf der Brücke nach dem Raum der größte Posten. Safari holt eine gemalte Leinwand erst vom Grafikchip zurück, bevor es sie als Textur übergibt.
- **Ruckler in der Halle:** drei Bilder hintereinander mit 47 bis 60 ms Skripten, wenn Menschen neu ins Bild kommen. Beides behoben, siehe Tabelle in Abschnitt 4.
- **Dauertest:** fünf Minuten vor der Station ohne Einbruch, 4 bis 9 ms je Bild und fast immer 60 Bilder. Auf Dauer wird das Handy also nicht zu langsam.

**Neunter Messflug, mit vorab berechnetem Licht** (dasselbe iPhone, PR #67, 26.12.2026 vormittags, Stufe Hoch, 1917 × 884, 59 Hz, WebGPU, kein Verlust, kein ausgelassenes Bild):

| | Freier Flug | Vor der Station | Gefecht | Brücke | Halle |
|---|---|---|---|---|---|
| ms je Bild | 9,3 | 9,7 | 7,3 | 14,7 | 17,0 |
| Bilder pro Sekunde (vorher) | 60 (50) | 60 (60) | 60 (59) | 59 (46) | 60 (46) |
| langsamste 1 %, Bilder pro Sekunde (vorher) | 56 (23) | 53 (48) | 59 (24) | 38 (22) | 50 (29) |
| davon Raum, ms (vorher) | – | – | – | 2,6 (5,2) | 6,0 (7,7) |
| Eichmaß Grafikchip, ms | 70 | 130 | 134 | 144 | 177 |

- **An Bord läuft es jetzt flüssig.** Der Raum kostet auf der Brücke noch 18 statt 30 % der Zeit, in der Halle 35 statt 40 %.
- **Das Eichmaß stieg im Lauf von 70 auf 177 ms:** Für dieselbe Arbeit brauchte der Chip am Ende zweieinhalbmal so lange wie am Anfang. Ob das Wärme ist oder iOS den Takt senkt, sagt die Zahl nicht. Szenen eines Laufs sind also auch untereinander nicht vergleichbar, die späten sehen zu teuer aus. Verlässlich sind nur Anteile innerhalb einer Szene und die Bilder pro Sekunde.
- **Mehrfaches Tippen auf „Messen“** hat nichts verfälscht: Es kam ein Bericht mit fünf Szenen an, ältere Läufe brechen ab, sobald ein neuer beginnt. Seitdem wechselt die Seite beim ersten Tippen sofort, ein zweiter Lauf kann nicht mehr starten. Dass Szenen neu beginnen (jede Messung soll dasselbe zeichnen) und das Bild dabei flackert (Effekte werden reihum weggelassen), gehört zur Methode und steht jetzt dabei.

**Zehnter Messflug, iPhone 14** (390 × 844, PR #74, 26.12.2026 abends, Stufe Hoch, 1899 × 877, 59 Hz, WebGPU, kein Verlust, kein ausgelassenes Bild). „Es hängt etwas“:

| | Freier Flug | Vor der Station | Gefecht | Brücke | Halle |
|---|---|---|---|---|---|
| ms je Bild | 10,9 | 9,1 | 7,3 | 17,3 | 20,0 |
| Bilder pro Sekunde | 56 | 60 | 60 | 42 | 46 |
| langsamste 1 %, Bilder pro Sekunde | 41 | 53 | 56 | 21 | 27 |
| davon Kontaktschatten, ms | 1,0 | 0,3 | 0,3 | 2,0 | 3,2 |
| davon Bildpunkte, ms (halbe Zahl spart) | 2,0 | 1,8 | 1,7 | 5,3 | 5,5 |
| Eichmaß Grafikchip / Rechnen, ms | 108 / 27 | 123 / 26 | 123 / 30 | 232 / 42 | 209 / 35 |

- **Draußen reicht es, an Bord nicht.** Das Eichmaß verdoppelt sich im Lauf wieder, auf der Brücke war das Handy schon gedrosselt.
- **Folge:** Kommt ein Handy nicht mit, fallen jetzt zuerst die Kontaktschatten weg, ohne Neuaufbau des Bildes, und erst danach Bildpunkte (`AdaptiveScale.plain`). Nach einer flüssigen Minute gibt es einen neuen Versuch, danach immer seltener. Der Messflug selbst misst weiter das volle Bild, sieht die Anpassung also nicht.

**Elfter Messflug, iPhone 15 Pro** (PR #80, 27.12.2026 vormittags, Stufe Hoch, 1917 × 884, 59 Hz, WebGPU, kein Verlust, kein ausgelassenes Bild), nach AP-65:

| | Freier Flug | Vor der Station | Gefecht | Brücke | Halle |
|---|---|---|---|---|---|
| ms je Bild | 7,6 | 5,7 | 4,3 | 16,6 | 15,0 |
| Bilder pro Sekunde | 60 | 60 | 60 | 48 | 60 |
| davon Kontaktschatten, ms | – | – | – | 2,1 | 0,2 |
| Eichmaß Grafikchip, ms | 70 | 71 | 143 | 182 | 179 |

- **Die Halle läuft jetzt mit vollen 60 Bildern,** die vorab gerechneten Schatten sparen dort gut 2 ms.
- **Die Brücke ist die letzte Stelle unter 60.** Dort kosten die Skripte 8,7 ms und die Kontaktschatten 2,1 ms.
- Jojo: „Das Ruckeln bei der Karte ist echt weg!“

**Danach, AP-72:** Gezählt wurde auf der Brücke der *Heron* (Hoch, `perf.mjs`), was ein Bild braucht:

| | Vorher | Jetzt |
|---|---|---|
| Zeichenaufträge | 263 | 192 |
| Ecken, Tausend | 2547 | 2023 |
| Bewegt je Bild, MB | 135 | 111 |
| Uploads | 330 | 274 |
| Müll, kB | 1111 | 839 |

- **Gezeichnet, obwohl es niemand sieht:** der eigene Rumpf um die Brücke und die Klappen des Schachts auf allen Decks. Gefunden mit einem Zähler an `onBeforeRender` jedes Teils.
- **Kontaktschatten im Raum** entstehen nur jedes zweite Bild, solange die Kamera im Raum stillsteht, der Schatten des Schiffs draußen von innen nur jedes dritte.
- Auf dem iPhone noch nicht gemessen.

### Ruckler im echten Flug (AP-58, 26.12.2026)

Der Messflug zeigt, was ein ruhiges Bild kostet. Ruckler entstehen, wenn etwas Neues dazukommt. Gezählt wurde deshalb, was ein Wechsel an den Grafikchip schickt:

| Wechsel | Vorher | Jetzt |
|---|---|---|
| Brücke ↔ außen | Schattenkarte jedes Mal neu (17 oder 67 MB), dazu alle Bilder des Raums | nichts Neues. Die Bilder des Raums bleiben 30 s |
| Auflösung eine Stufe hoch oder runter | 18 bis 24 Bilder und rund 115 Verknüpfungen neu, nach vier ruhigen Sekunden wieder als Versuch nach oben | runter in einem Schritt, hoch nur, wo das Bild ohnehin wechselt, oder nach einer Minute |
| Karte öffnen | ganzer zweiter Renderer: Modelle, Bilder, 10 Programme, hier 3,2 s am Stück | vorab in kleinen Stücken gebaut, bleibt bestehen, 0 Programme |
| Stufe wechseln | alles neu, mitten im Flug | nur vor dem ersten Flug |

- **Profil je Gerät (`profile.ts`, E-066):** Ohne eigene Wahl misst das Spiel vor dem ersten Flug die Brücke und stellt sie auf 12 ms ein: erst weniger Bildpunkte, dann keine Kontaktschatten in Räumen, dann die nächste Stufe. Für das iPhone 14 heißt das rechnerisch „Hoch“ mit etwa 84 % Auflösung und ohne Kontaktschatten an Bord, für das iPhone 15 Pro 92 %.
- **Aufzeichnung (`hitches.ts`):** Jedes Bild, das mehr als doppelt so lang wie üblich steht, wird mit dem gemerkt, was gerade los war (`shader`, `texture-67MB`, `resize`, `inside`, `chip` für „Grafikchip kommt nicht nach“). Auf der Seite „Messflug“ lässt es sich abschicken, `node tools/dev/lab.mjs` zeigt es.
- **Kleinkram wartet:** Die Karte der Erde malt ihr nächstes Stück nur, wenn das letzte Bild pünktlich war, spätestens nach zwölf Bildern.

## 5. Stand und Plan

Stufe Hoch, iPhone (gezeichnet 877 × 1899, gezeigt 1170 × 2532), gezählt am 25.12.2026 mit PR #59:

| | Freier Flug | Vor der Station | Gefecht | Brücke | Halle |
|---|---|---|---|---|---|
| Bewegt je Bild, MB | 108 | 75 | 70 | 110 | 106 |
| Texturen, MB | 336 | 337 | 337 | 367 | 408 |
| Bilder im Hauptspeicher, MB | 52 | 52 | 52 | 56 | 66 |
| Durchgänge | 21 | 20 | 19 | 24 | 21 |
| Zeichenaufträge | 209 | 203 | 57 | 224 | 192 |
| Ecken, Tausend | 2387 | 3567 | 728 | 2743 | 2873 |
| Uploads | 277 | 366 | 52 | 330 | 231 |

Seit AP-53 zeigt die Szene „Gefecht“ drei Lenkwaffen im Anflug statt zwei, ihre Zahlen sind mit früheren nur ungefähr vergleichbar.

Am Morgen desselben Tages waren es noch 218 bis 263 MB je Bild, 540 bis 590 MB Texturen und 460 Aufträge vor der Station. Was als Nächstes am meisten bringt:

1. An Bord: Bildpunkte in der Halle (6 ms), das Hochrechnen (2 bis 3 ms). Die Kontaktschatten in der Halle (3 ms) sind seit AP-65 weg.
2. Texturen beim Laden verkleinern (ASTC, mit [spark.js](https://github.com/Ludicon/spark.js/)): ein Viertel des Speichers. Braucht eine Entscheidung für die neue Abhängigkeit.
3. Kontaktschatten auch auf den Brücken vorab ausrechnen. In den Räumen ist das erledigt (AP-65), eine Brücke hat zu viele Ecken in Augenhöhe für eine Karte des Bodens.
4. Die Erde in niedrigerem Takt zeichnen und dazwischen verschieben. Zeitliches Hochrechnen (TAAU) würde auch das Flimmern dünner Streben in der Bewegung beruhigen, das Hochrechnen eines einzelnen Bildes kann das nicht. Sinnvoll, sobald three.js es gut kann ([PR 35988](https://github.com/mrdoob/three.js/pull/35988)).
5. Weniger Müll je Bild auf der Brücke (rund 0,9 MB, vor allem die Bewegung der Menschen).
6. Messen, was Knöpfe, Markierungen und Hologramm über dem Bild kosten. Andere berichten von starken Einbrüchen auf Handys; unser Messflug zeichnet ohne sie und sieht das nicht.

## 6. Quellen

- **Handychips und Bandbreite:** Apple [WWDC20 10632](https://developer.apple.com/videos/play/wwdc2020/10632), [WWDC25 236 (WebGPU)](https://developer.apple.com/videos/play/wwdc2025/236/), Arm [Tile-based GPUs](https://support.arm.com/documentation/102662/0100/Tile-based-GPUs) und [Laden und Speichern](https://developer.arm.com/community/arm-community-blogs/b/mobile-graphics-and-gaming-blog/posts/picking-the-most-efficient-load-store-operations)
- **Wärme:** [Netmarble mit ADPF](https://developer.android.com/stories/games/netmarble-got-adpf), [Android: dauerhafte Leistung](https://source.android.com/docs/core/power/performance)
- **three.js:** [Kosten je Auftrag](https://github.com/OccupiedPorcupine/vibe-gp/issues/144), [Lecks finden](https://github.com/waji200/three-leaks), [Leistung auf Handys](https://threejsresources.com/guides/mobile-performance)
- **Speicher in Safari:** [die 1-GB-Wand](https://dev.to/speaking-plus/webkits-1-gb-wall-what-on-device-ai-in-a-web-app-runs-into-on-iphone-7n1)
- **Texturen:** [Formate für WebGPU](https://www.ludicon.com/castano/blog/2026/01/choosing-texture-formats-for-webgpu-applications/)
- **Schönheit pro Millisekunde:** [PercepTune](https://arxiv.org/pdf/2612.40376), [FLIP](https://www.researchgate.net/publication/350329942_FLIP_A_Difference_Evaluator_for_Alternating_Images)
