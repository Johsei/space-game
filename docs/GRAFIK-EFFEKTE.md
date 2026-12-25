# Gas, Rauch, Explosionen, Erde und Himmel auf dem Handy

*Recherche und Beschluss vom 23.12.2026 (E-039). Hier steht, wie wir alles darstellen, was kein fester Körper ist. Technik: three.js mit WebGPU, WebGL 2 als Rückfall, Ziel ist ein iPhone mit 60 Bildern pro Sekunde.*

## Was auf dem Handy teuer ist

1. **Fläche mal Schichten.** Durchsichtiges kostet für jeden Bildpunkt und jede Schicht. Handy-Grafikchips sortieren verdeckte undurchsichtige Flächen vorab aus, bei Überblendung geht das nicht ([Mozilla](https://wiki.mozilla.org/Platform/GFX/MobileGPUs)). Viele große, fast leere Partikelbilder übereinander sind der klassische Fehler ([Imagination](https://docs.imgtec.com/performance-guides/graphics-recommendations/html/topics/optimal-particle-rendering-on-powervr.html)).
2. **Zusätzliche Bilddurchgänge.** Handy-Chips rechnen in Kacheln im eigenen Speicher. Jedes Auslagern und Zurücklesen kostet viel ([Apple](https://developer.apple.com/videos/play/wwdc2020/10632), [Khronos](https://docs.vulkan.org/guide/latest/tile_based_rendering_best_practices.html)). Weiche Partikel, die die Tiefe lesen, und ein eigener halb so großer Partikelpuffer brauchen genau das.
3. **Compute-Shader** sind auf dem iPhone noch wackelig: Im three.js-Forum gibt es Berichte über Fehler ([Thread](https://discourse.threejs.org/t/learning-compute-shaders-in-tsl/90013)). Messwerte haben wir keine gefunden.

Belegt ist das nur über Suchauszüge, die Seiten selbst waren aus der Cloud-Umgebung nicht erreichbar.

## Wie Gas im Vakuum aussieht

- Ohne Luft weitet sich der Strahl sofort zu einem breiten Fächer und wird mit dem Quadrat des Abstands dünner. Ein kleiner Teil fliegt sogar rückwärts ([Studie](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC5421759/)).
- Er leuchtet kaum selbst. Man sieht ihn, weil die Sonne Eiskristalle darin trifft ([Smithsonian](https://www.smithsonianmag.com/air-space-magazine/plume-power-193559/)).
- Explosionen sind ein kurzer Blitz und eine Schale aus Gas und Splittern, die geradeaus weiterfliegt. Kein Feuerball, kein Rauchpilz, keine Druckwelle ([Sky at Night](https://www.skyatnightmagazine.com/space-science/explosions-in-space)).

## Verfahren im Vergleich

| Verfahren | Aussehen | Kosten | Wofür |
|---|---|---|---|
| Kegel mit Farbverlauf (bis E-038) | hart, künstlich | sehr klein | nichts mehr |
| **Gerechnete Gasstrahlen** (`plumes.ts`) | weich, aus jeder Richtung richtig, Fäden und Stöße | klein: 1 Zeichenaufruf, 6 Texturzugriffe je Bildpunkt, 1 Schicht je Düse | alle Düsen, Triebwerke, Lecks |
| Leuchtpunkte (`Glows` in `effects.ts`) | Glühen | klein | ferne Triebwerke, Funken, Blitze |
| Gerechnete Gaskugeln und -schalen | weich, ohne Struktur; mit Rauschen gut | klein | **Explosionen im Vakuum**, Trümmerwolken, Nebel |
| Bildfolgen mit Bewegungsvektoren | sehr reich, vorgerechnet | klein im Bild, einige MB Daten | Feuer und Rauch **in Luft** (Landung), Staub |
| Abtasten eines Volumens (Raymarching) | am schönsten | groß: 16 bis 64 Schritte je Bildpunkt | höchstens ein Effekt zugleich, klein im Bild |
| Tausende Partikel per Compute | lebendig | mittel bis groß | später, erst messen |

## Beschluss

1. **Rechnen statt stapeln.** Für einen Strahl mit der Dichte `cosᵏ(Winkel) / r²` ist die Gasmenge entlang eines Blickstrahls `Mᵏ · √(2π/k) / D` (D: Abstand des Strahls von der Düse, M: Kosinus des kleinsten Winkels zur Achse; Näherung für nicht zu kleines k). Drei Stützstellen um die dichteste Richtung bringen Fäden, Klumpen und Anfang und Ende eines Stoßes hinein. Die Näherung ist unsere eigene Herleitung, die Idee stammt von [Nebel in Kugeln](https://iquilezles.org/articles/spheredensity/).
2. **Eine Schicht je Quelle,** gezeichnet in einer eng anliegenden Hülle. Alle Quellen einer Art in einem Aufruf.
3. **Licht mal Deckung statt nur addieren** (vormultipliziertes Alpha): So sieht man Gas vor dem schwarzen All und vor hellen Wolken. Farbe und Stärke kommen vom Sonnenlicht der Szene (`Stage.gases`).
4. **Kein Lesen der Tiefe,** kein eigener Partikelpuffer, solange die Bildrate hält. Wenn doch nötig: halbe Auflösung für Weiches, volle für Splitter, Ränder mit der größten von vier Tiefen ([GPU Gems 3](https://developer.nvidia.com/gpugems/gpugems3/part-iv-image-effects/chapter-23-high-speed-screen-particles)).
5. **Explosionen** (`blasts.ts`, seit AP-28): Blitz aus `Glows`, dazu eine gerechnete Schale, deren Radius mit fester Geschwindigkeit wächst und deren Deckung mit 1/Radius² fällt, mit demselben Rauschbild wie die Düsen, dazu gerade fliegende Splitter aus `Streaks`.
6. **Feuer in der Atmosphäre** (Landung): Bildfolge mit Bewegungsvektoren, etwa 6 × 6 Bilder statt 11 × 11 bei doppelter Auflösung je Bild, Licht aus vier Richtungen in den Farbkanälen ([Beispiel](https://loronsodev.github.io/posts/explosion-fx)).

## Kosten der Düsen

Gemessen ohne Grafikkarte (Software-Rendering, 420 × 520), Kamera nah am Schiff, etwa zehn offene Düsen: 590 ms mit und 560 ms ohne Gas, also rund 5 % mehr. Am iPhone noch nicht gemessen.

## Prüfen

`node tools/dev/flight.mjs fight 'hold:{"up":1,"forward":-1}' 'look:{"yaw":1.2,"zoom":0.6}' wait:700 shot`

## Erde, Wolken und Himmel (E-056)

*Recherche vom 25.12.2026. Mit * nur als Suchauszug gelesen.*

| Verfahren | Stand bei uns |
|---|---|
| Karte im Blickfeld, neu gemalt, wenn das Schiff weiterzieht | `earth-maps.ts`: Tag, Wolken und Wolkenschatten je einmal gerechnet, das Bild liest nur noch |
| Wolken mit Höhe: einige Schritte entlang des Blicks durch die Karte | 4 bis 11 Schritte, auf Niedrig flach |
| Luft nach [Hillaire 2020](https://diglib.eg.org/handle/10.1111/cgf14050)* (vorgerechnete Tabellen) | noch nicht: Unsere einfache Lufthülle reicht aus 400 km Höhe, für Landungen wäre es der Weg |
| Volumenwolken ([three-geospatial](https://github.com/takram-design-engineering/three-geospatial), [Fassung für WebGPU](https://github.com/johnfewell/three-clouds-webgpu)) | nicht genutzt: teuer, auf dem Handy nicht erprobt |
| Bild aus mehreren Bildern zusammensetzen (TAAU, in three.js enthalten) | möglicher nächster Schritt: feineres Bild bei weniger Punkten |
| Texturen, die im Grafikspeicher klein bleiben ([KTX2](https://www.donmccurdy.com/2024/02/11/web-texture-formats/)*) | möglicher nächster Schritt für Schiffe und Räume |

## Speicher

Safari auf dem iPhone beendet eine Seite, die zu viel Speicher nimmt, ohne Fehlermeldung ([Bericht](https://dev.to/speaking-plus/webkits-1-gb-wall-what-on-device-ai-in-a-web-app-runs-into-on-iphone-7n1)*). Ultra lag bei rund 1 GB für Zwischenbilder, Schatten und Texturen, jetzt bei etwa der Hälfte. Weitere Hinweise: [three.js auf dem Handy](https://threejsresources.com/guides/mobile-performance)*. Wer eine Stufe teurer macht, misst vorher und nachher mit `flight.mjs … 'say:Math.round(R.gl.info.memory.texturesSize/1e6)'`.

## Was flimmert und blendet

- **Dünne leuchtende Kästen** werden in der Ferne schmaler als ein Bildpunkt und zerfallen in Striche. Leuchtkanten sind deshalb Linien, die nie schmaler als 1,6 Punkte werden (`lines.ts`).
- **Ein einziger überlaufender Bildpunkt** macht über den Lichthof das halbe Bild weiß. Das Bild wird davor auf 60 begrenzt.
