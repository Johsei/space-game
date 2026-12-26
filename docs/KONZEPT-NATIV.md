# Browser oder native App?

Stand 25.12.2026, Recherche auf Jojos Wunsch. **Status: Das Spiel bleibt vorerst im Browser (Jojo, 25.12.2026).** Von den anderen Wegen ist nichts gebaut. Was nicht sicher belegt ist, steht dabei.

## Kurz

**Im Browser bleiben, und zwar noch lange.** Der Grafikchip ist im Browser derselbe wie in einer App, und was wir heute zeigen, bremst er nicht aus. Eine native App bringt etwas bei der Rechenarbeit neben der Grafik, beim Speicher, bei 120 Bildern pro Sekunde und bei allem rund um das Spiel (App Store, Vibration, Mitteilungen). Dafür kostet sie das, was gerade am meisten hilft: ein Link, ein Stand für alle Geräte, jede Änderung in Minuten bei allen.

Der Weg dorthin ist schon offen. Spielregeln, Physik und Netz stecken im Rust-Kern und laufen ohne Änderung auch in einer nativen App. Neu wäre nur das Bild. Deshalb eilt die Entscheidung nicht, und sie wird durch Warten nicht teurer, solange im Client keine Regeln landen (Architekturregel 1).

## Was der Browser heute kann und wo er endet

| Thema | Browser | Native App |
|---|---|---|
| Grafikschnittstelle | WebGPU in Chrome, Edge, Firefox und Safari ab iOS 26; auf Android in Chrome ab Android 12 [1]. Firefox auf Android fehlt noch [2] | Metal und Vulkan direkt |
| Arbeit des Grafikchips | gleich: dieselben Dreiecke, dieselben Shader | gleich, dazu Hochskalieren durch Apple (MetalFX) |
| Arbeit des Prozessors je gezeichnetem Teil | spürbar mehr. In einem einzelnen Test auf dem Mac schaffte dieselbe Rechenaufgabe nativ etwa das Doppelte von Chrome [3]. Für das iPhone fanden wir keine Messung | weniger, und auf mehrere Kerne verteilbar |
| Bilder pro Sekunde | 60. Im Stromsparmodus höchstens 30, von Apple so gewollt [4] | 120 möglich, im Stromsparmodus höchstens 60 (aus dem Gedächtnis, nicht geprüft) |
| Speicher | Safari beendet Seiten, die zu viel brauchen. Eine feste Grenze nennt Apple nicht, Entwickler berichten von deutlich weniger als auf Android [5] | mehr, und die App erfährt es vorher |
| Fehler im Unterbau | WebGPU ist auf dem iPhone jung, es gibt offene Berichte über Abstürze und Flackern in iOS 26 [5] | reifer |
| Mitteilungen, Vibration | Mitteilungen nur, wenn das Spiel auf dem Home-Bildschirm liegt, Vibration auf dem iPhone gar nicht (aus dem Gedächtnis) | beides |
| Verteilen | ein Link, sofort überall, auch auf dem PC | Prüfung durch Apple und Google, Aktualisierung in Stunden bis Tagen |

## Wo wir stehen

- Gemessen auf Jojos iPhone (22.12.): 60 Bilder pro Sekunde auf allen Stufen. Seitdem kamen Brücken, Menschen, Schiffe und begehbare Räume dazu, eine neue Messung steht aus.
- Dass „Automatisch“ auf die niedrigste Stufe fiel, lag nicht am Browser, sondern an unserer Messung (behoben in AP-40).
- Unser Engpass ist eher der Prozessor als der Grafikchip: three.js braucht mit WebGPU je Teil etwa doppelt so viel Rechenzeit wie mit der älteren Schnittstelle [6]. Das lässt sich im Browser verbessern, siehe unten.

## Wege

| | Weg | Aufwand | Was es bringt | Haken |
|---|---|---|---|---|
| **A** | **Browser, weiter verbessern** | laufend | alles bleibt, wie es ist | Grenzen oben |
| **B** | Hülle: dasselbe Spiel, verpackt als App | ein bis zwei Pakete | Store, Mitteilungen, Vibration. Läuft genauso schnell wie im Browser | Apple lehnt Apps ab, die nur eine verpackte Webseite sind (Regel 4.2 [7]). Wir bräuchten echte App-Funktionen |
| **C** | Native App mit unserem heutigen Bild: `react-native-webgpu` führt three.js direkt auf Metal und Vulkan aus [8] | drei bis sechs Pakete, geschätzt | weniger Last, mehr Speicher, 120 Bilder, Kern als echter Maschinencode. Fast der ganze Bildcode bleibt | Bildschirme, Beschriftungen und Texturen, die heute im Browser gezeichnet werden, müssen neu gelöst werden. Ein Weg mit wenig Verbreitung |
| **D** | Neues Bild in Rust mit Bevy [9] oder in Godot | zehn und mehr Pakete | volle Kontrolle, am schnellsten | alle Modelle, Räume, Menschen und Effekte neu. Lange zwei Fassungen |
| **E** | Unity oder Unreal | wie D | beste Werkzeuge für Menschen | schlecht geeignet, wenn vor allem KI-Agenten bauen: vieles entsteht dort mit der Maus im Editor |

## Nachgefragt: Godot, oder Rust statt three.js?

Jojo, 26.12.2026. Anlass waren Berichte aus einem Forum. **Entschieden: beides vorerst nicht** (Jojo, 26.12.2026).

- **Godot im Browser wäre ein Rückschritt.** Dort gibt es nur den einfachsten der drei Renderer über WebGL 2, WebGPU unterstützt Godot nicht, und für Safari nennt die Anleitung selbst Probleme [13]. Die schönen Dinge (indirektes Licht in Echtzeit, Nebel mit Volumen, Spiegelungen) hat nur „Forward+“, gedacht für den PC; der Renderer für Handys kann sie nicht und erlaubt acht Lampen je Netz [14].
- **Godot auf dem PC könnte schöner sein** als heute der Browser. Wer nur für Steam baut, wechselt mit gutem Grund. Wir verlören den Link, der überall läuft.
- **Ruckler** nimmt Godot einem zum Teil ab: Es übersetzt Shader beim Laden und hat Ersatz-Shader für den Rest [15]. Unsere hatten Ursachen im eigenen Code und ließen sich beheben (`LEISTUNG.md`).
- **Rust für das Bild im Browser** (wgpu, Bevy) spart Rechenarbeit erst bei Tausenden einzelnen Teilen [16]. Wir zeichnen 60 bis 240. Gerechnet wird bei uns schon in Rust, und auf Jojos iPhone bremst an Bord der Grafikchip, für den es gleich ist, wer die Aufträge schreibt. Bevy nennt WebGPU im Browser selbst noch einen Versuch.
- **Wird ein Wechsel später schwerer?** Nur beim Bild. Regeln, Physik und Netz sind davon unabhängig, die Modelle entstehen im Code und ließen sich als glTF ausgeben. Räume, Menschen, Shader und Bedienung müssten neu gebaut werden, heute wie später.
- **Wer es genau wissen will:** eine begrenzte Probe, eine Station und eine Brücke in Godot auf dem PC, daneben dasselbe im Browser. Für einen PC-Client ist Godot ohnehin vorgemerkt (E-009).

## Vorschlag

1. **Jetzt: A.** Zuerst auf zwei, drei echten Handys messen, in Flug, Brücke und Halle, je 15 Minuten, auch auf Wärme. Dann die günstigen Verbesserungen: unbewegte Teile als Bündel zeichnen (dafür gebaut, spart Rechenarbeit), kleinere Bildformate im Grafikspeicher, das Bild in einem eigenen Thread.
2. **Wenn mehr Leute mitspielen sollen: B** für Android und iPhone, mit Mitteilungen („Dein Schiff ist angekommen“) und Vibration als Gründen für die App. Der Browser bleibt daneben.
3. **C als kleiner Versuch,** nur wenn eine Messung es verlangt: eine Woche begrenzt, eine Brücke auf einem echten iPhone, gleicher Vergleich wie im Browser.
4. **D und E nicht,** solange A bis C reichen. Für den PC reicht der Browser oder eine Hülle ebenso.

**Woran wir merken, dass es Zeit für C ist** (eins davon genügt, auf einem höchstens drei Jahre alten Handy):

- unter 60 Bilder pro Sekunde auf „Mittel“, und der Prozessor ist schuld, nicht der Grafikchip
- Safari beendet das Spiel wegen Speicher, obwohl wir gespart haben
- das Handy drosselt nach 15 Minuten wegen Wärme
- ein Fehler in WebGPU auf dem iPhone, den wir nicht umgehen können

## Was eine App drumherum kostet

- **Apple:** Mit kostenlosem Konto läuft eine App nur auf bis zu drei eigenen Geräten und muss alle sieben Tage neu aufgespielt werden [10]. Für andere braucht es das Entwicklerprogramm (99 US-Dollar im Jahr, aus dem Gedächtnis).
- **Google:** Neue private Konten müssen eine App erst 14 Tage mit mindestens zwölf Testern erproben, bevor sie in den Store darf [11].
- **Bauen ohne Mac:** geht über Expo in der Cloud, kostenlos 15 iPhone-Fassungen im Monat [12].

## Noch offen 🧑

1. Ist dir der App Store wichtig, auch ohne Leistungsgewinn? Dann ziehen wir B vor.
2. Welche Handys sollen flüssig laufen? Davon hängt ab, wann es Zeit für C ist.

## Quellen

Abgerufen am 25.12.2026. Mit * nur als Suchergebnis gelesen, die Seite selbst war von hier nicht erreichbar.

1. [web.dev: WebGPU in allen großen Browsern](https://web.dev/blog/webgpu-supported-major-browsers) *
2. [gpuweb: Stand der Umsetzung](https://github.com/gpuweb/gpuweb/wiki/Implementation-Status) *
3. [dev.to: gleicher Shader nativ und in Chrome](https://dev.to/barisgunaydin/i-fused-1500-gpu-dispatches-into-one-heres-what-happened-39op) *, ein Entwickler, eine Aufgabe
4. [WebKit 215745: 30 Bilder im Stromsparmodus](https://bugs.webkit.org/show_bug.cgi?id=215745) *
5. [WebKit 300782: Speichergrenze](https://bugs.webkit.org/show_bug.cgi?id=300782) *, [WebKit 301627](https://bugs.webkit.org/show_bug.cgi?id=301627) *
6. [three.js-Forum: WebGPURenderer im Vergleich](https://discourse.threejs.org/t/webgpurenderer-2x-slower-cpu-and-5-10x-slower-first-frame-than-webglrenderer-on-many-mesh-scenes-r183-same-on-both-backends/91904) *, Messung eines Nutzers
7. [Apple: Regeln für Apps, 4.2 und 4.7](https://developer.apple.com/app-store/review/guidelines/)
8. [react-native-webgpu](https://github.com/wcandillon/react-native-webgpu), [Shopify dazu](https://shopify.engineering/webgpu-skia-web-graphics) *
9. [Bevy 0.19](https://bevy.org/news/bevy-0-19/) *
10. [Apple: Konten im Vergleich](https://developer.apple.com/support/compare-memberships/)
11. [Google Play: Test vor der Freigabe](https://support.google.com/googleplay/android-developer/answer/14151465) *
12. [Expo: Preise](https://expo.dev/pricing) *
13. [Godot 4.7: Export ins Web](https://docs.godotengine.org/en/4.7/tutorials/export/exporting_for_web.html), 26.12.2026
14. [Godot 4.7: Renderer im Vergleich](https://docs.godotengine.org/en/4.7/tutorials/rendering/renderers.html), 26.12.2026
15. [Godot 4.7: Ruckler durch Shader](https://docs.godotengine.org/en/4.7/tutorials/performance/pipeline_compilations.html), 26.12.2026
16. [web3d-benchmarks](https://github.com/pepsipu/web3d-benchmarks), 26.12.2026, ein Entwickler, Gerät nicht genannt: bei 2.048 Würfeln wgpu weit vorn, bei 32 ist Bevy das langsamste
