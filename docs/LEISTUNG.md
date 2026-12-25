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
| **Ruckler:** neue Shader, große Uploads, Müllabfuhr | es hakt kurz, die Bildrate ist sonst gut | „ms slow“, „pipelines“, „kB garbage“; Messflug: „im Stocken“ | Werkzeuge behalten, vorab bauen (`rehearse`), Objekte wiederverwenden |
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
| `node tools/dev/flight.mjs … cost:name` | Dasselbe wie `perf.mjs` an einer beliebigen Stelle | bei der Suche |

**Messflug: die eigene Methode.** Ein Bildschirm zeigt höchstens 60 Bilder pro Sekunde, deshalb sieht man einem Handy nicht an, wie viel Luft es hat. Der Messflug zeichnet deshalb viele Bilder hintereinander ohne Pause und wartet, bis der Grafikchip fertig ist. Was ein Effekt kostet, ist der Unterschied zwischen mit und ohne ihn. Warum nicht einfach die Zeit jedes Durchgangs ablesen? Safari rundet sie auf ganze Millisekunden ([WebKit](https://github.com/WebKit/WebKit/blob/main/Source/WebGPU/WebGPU/HardwareCapabilities.mm)), und Handychips arbeiten an mehreren Durchgängen zugleich. Jede Messung „ohne“ steht zwischen zwei Messungen „mit“, damit die Wärme nicht als Kosten erscheint. Ein warmes Handy bleibt trotzdem ein langsameres: Vergleiche nur kalte mit kalten.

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

## 5. Stand und Plan

Stufe Hoch, iPhone (975 × 2110), gezählt am 25.12.2026:

| | Freier Flug | Vor der Station | Gefecht | Brücke | Zu Fuß an Bord | Halle |
|---|---|---|---|---|---|---|
| Bewegt je Bild, MB | 218 | 221 | 228 | 263 | 267 | 267 |
| Texturen, MB | 580 | 587 | 580 | 540 | 511 | 513 |
| Bilder im Hauptspeicher, MB | 46 | 45 | 46 | 51 | 52 | 50 |
| Durchgänge | 20 | 20 | 21 | 24 | 24 | 24 |
| Zeichenaufträge | 201 | 460 | 69 | 226 | 240 | 238 |
| Ecken, Tausend | 1715 | 3448 | 813 | 2436 | 2185 | 2165 |
| Uploads | 281 | 869 | 54 | 333 | 332 | 340 |

Der größte Posten ist die Kette vom Szenenbild zum Bildschirm: volle Auflösung, acht Byte je Bildpunkt, mehrfach gespeichert, und für den Raum an Bord alles noch einmal. Der Plan in der Reihenfolge des Gewinns:

1. Eine Kette für draußen und drinnen statt zweier. Zwischenbilder in 4 statt 8 Byte je Bildpunkt, wo man es nicht sieht. Tiefe nur speichern, wo sie jemand liest.
2. Schattenkarte mit 16 statt 32 Bit und nur neu, wenn sich etwas bewegt.
3. An Bord draußen nur dort zeichnen, wo Fenster sind.
4. Stationen aus weniger, größeren Netzen: weniger Aufträge für den Rechenkern.
5. Texturen beim Laden verkleinern (ASTC, mit [spark.js](https://github.com/Ludicon/spark.js/)): ein Viertel des Speichers.
6. Die Erde in niedrigerem Takt zeichnen und dazwischen verschieben. Zeitliches Hochrechnen (TAAU), sobald three.js es gut kann ([PR 35988](https://github.com/mrdoob/three.js/pull/35988)).
7. Selbst abstimmen: Aus den Messwerten des Geräts die Mischung an Effekten wählen, die in 11 ms am schönsten aussieht, statt vier fester Stufen.

## 6. Quellen

- **Handychips und Bandbreite:** Apple [WWDC20 10632](https://developer.apple.com/videos/play/wwdc2020/10632), [WWDC25 236 (WebGPU)](https://developer.apple.com/videos/play/wwdc2025/236/), Arm [Tile-based GPUs](https://support.arm.com/documentation/102662/0100/Tile-based-GPUs) und [Laden und Speichern](https://developer.arm.com/community/arm-community-blogs/b/mobile-graphics-and-gaming-blog/posts/picking-the-most-efficient-load-store-operations)
- **Wärme:** [Netmarble mit ADPF](https://developer.android.com/stories/games/netmarble-got-adpf), [Android: dauerhafte Leistung](https://source.android.com/docs/core/power/performance)
- **three.js:** [Kosten je Auftrag](https://github.com/OccupiedPorcupine/vibe-gp/issues/144), [Lecks finden](https://github.com/waji200/three-leaks), [Leistung auf Handys](https://threejsresources.com/guides/mobile-performance)
- **Speicher in Safari:** [die 1-GB-Wand](https://dev.to/speaking-plus/webkits-1-gb-wall-what-on-device-ai-in-a-web-app-runs-into-on-iphone-7n1)
- **Texturen:** [Formate für WebGPU](https://www.ludicon.com/castano/blog/2026/01/choosing-texture-formats-for-webgpu-applications/)
- **Schönheit pro Millisekunde:** [PercepTune](https://arxiv.org/pdf/2612.40376), [FLIP](https://www.researchgate.net/publication/350329942_FLIP_A_Difference_Evaluator_for_Alternating_Images)
