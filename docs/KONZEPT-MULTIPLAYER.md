# Mehrspieler: Optionen und Vorschlag

*Status: vorgeschlagen am 23.12.2026, noch nichts gebaut. 🧑 Jojo entscheidet. Auftrag: zwei Handys, dieselbe Welt, zusammen fliegen und gegeneinander kämpfen, auf einem Fundament, das später das persistente Universum trägt.*

## Was das Netzmodell können muss

| Anforderung | Woher | Folge |
|---|---|---|
| Direkte Steuerung trotz Funkstrecke | Handy, 60 Schritte pro Sekunde | Das eigene Schiff muss sofort reagieren, nicht erst nach der Antwort vom Server |
| Information ist Licht (Konzept §5) | Sensorik, Tarnung, Jagd | Ein Handy darf nur bekommen, was sein Schiff sehen kann |
| Schiffe fliegen offline weiter | Designregel 5 | Die Welt darf an keinem Handy hängen |
| Physik nur im Kern | Architekturregel 1 | Server und Handy rechnen mit demselben Rust-Code |
| Echtzeit 1:1 | E-001 | In der gemeinsamen Welt gibt es keinen Zeitraffer |

## Was wir schon haben

- **Bitgleiche Rechnung** auf x86, ARM und WASM, in der CI geprüft. Das Handy kann deshalb exakt vorausrechnen, was der Server rechnen wird. Viele Spiele können das nicht.
- **Ein sehr billiger Kern.** Gemessen am 23.12.2026 in der Cloud-Umgebung: 0,7 bis 0,8 µs je Schritt und Schiff, nativ wie als WASM, auch im Gefecht mit bis zu 25 Objekten. Ein Schiff mit 60 Schritten pro Sekunde braucht also etwa 0,005 % eines Prozessorkerns.
- **Keine Treffer in Nullzeit.** Lenkwaffen und Geschosse fliegen sichtbar. Die schwierigste Technik aus Shootern, das Zurückspulen der Welt beim Schuss, brauchen wir nicht.

**Was fehlt:** `combat::State` und `sortie::State` kennen genau ein Schiff. Gegner sind eine eigene Sorte Objekt, und das Bezugssystem hängt am Spieler. Das muss sich bei jeder Option ändern.

## Die Optionen

### A. Server rechnet, Handys sagen voraus (Empfehlung)

Der Server rechnet die Welt. Handys schicken nur Eingaben. Jedes Handy rechnet das eigene Schiff mit demselben Kern sofort voraus. Kommt der Stand vom Server, wird er übernommen und die noch unbestätigten Eingaben darauf neu gerechnet. Andere Schiffe zeigt es rund eine Zehntelsekunde verzögert und geglättet. Das ist das übliche Verfahren für Actionspiele ([Überblick](https://docs.colyseus.io/netcode), [Fiedler](https://gafferongames.com/categories/networked-physics/)).

- **Für:** passt zu allen Anforderungen. Nur der Server kennt alles, jedes Handy bekommt nur seine Sicht. Schummeln ist schwer. Fällt ein Handy aus, fliegt der Bordcomputer auf dem Server weiter.
- **Gegen:** braucht einen Server und saubere Vorhersage.

### B. Handy zu Handy, eines ist der Server

Verbindung per WebRTC, sonst wie A.

- **Für:** keine Serverkosten.
- **Gegen:** Die Welt endet, wenn das eine Handy die Seite schließt. Rund ein Fünftel der Verbindungen braucht trotzdem einen Vermittlungsserver ([Schätzungen](https://www.metered.ca/blog/what-is-a-turn-server/)). Für ein persistentes Universum eine Sackgasse.

### C. Nur Eingaben tauschen, alle rechnen alles (Lockstep, Rollback)

- **Für:** verlockend, weil unser Kern bitgleich rechnet. Winzige Datenmengen.
- **Gegen:** Jedes Handy kennt die ganze Welt, damit sind Sensorik und Tarnung ausgehebelt. Gedacht ist das für wenige Spieler, Fiedler nennt zwei bis vier. Wer später dazukommt, braucht den ganzen Stand.

### D. Fertige Plattform

- **SpacetimeDB:** Datenbank und Spielserver in einem, Module in Rust. Eine Datenbank rechnet in einem einzigen Strang, die Lizenz beschränkt den Eigenbetrieb auf eine Instanz ([Analyse](https://telosmachina.ai/en/blog/spacetimedb-2-0-real-time-database/)). Das ganze Spiel hinge an einem Anbieter.
- **Colyseus:** ausgereifte Räume für Node ([0.17](https://colyseus.io/blog/colyseus-017-is-here/)). Der Spielzustand lebt dort in TypeScript, bei uns lebt er in Rust. Wir hätten ihn doppelt.
- **Fazit:** Beide lösen vor allem, was bei uns klein ist (Räume, Verbindungen), und nicht, was schwer ist (Vorhersage mit unserer Physik).

## Wo der Server läuft (für A)

| | **A1 Cloudflare Durable Objects** (Empfehlung) | **A2 Eigener Rust-Server auf einem VPS** |
|---|---|---|
| Passt zu | E-011, schon als Richtung beschlossen | Alternative aus E-011 |
| Betrieb | keiner, die CI veröffentlicht | Updates, Zertifikat, Überwachung selbst |
| Kosten im Test | 0 €: Ein Raum darf im Gratis-Plan rund um die Uhr laufen, zwei Handys mit je 20 Nachrichten/s etwa 14 Stunden am Tag ([Preise](https://developers.cloudflare.com/durable-objects/platform/pricing/), eigene Rechnung) | etwa 6 € im Monat ([Hetzner](https://costgoat.com/pricing/hetzner), Sekundärquelle) |
| Kosten später | je laufendem Raum rund 0,6 Cent pro Stunde, schlafende Schiffe fast nichts | fest, sehr günstig pro Spieler |
| Persistenz | Speicher und Wecker eingebaut | Datenbank und Scheduler selbst |
| Verbindung | WebSocket | WebSocket, später auch WebTransport |
| Grenzen | ein Strang und 128 MB je Raum ([Limits](https://developers.cloudflare.com/durable-objects/platform/limits/)); Taktgenauigkeit im echten Betrieb muss der Test zeigen | ein Standort, ein Ausfallpunkt |

**Ausprobiert:** Unser Kern läuft als WASM in einem lokalen Durable Object. Bei 20 Paketen pro Sekunde an zwei Verbindungen lag der Abstand bei 51 ms (99 % unter 53 ms), das Echo bei 1 bis 2 ms. Der Mehrspieler lässt sich damit in Sitzung und CI ohne Cloudflare-Konto testen. Über das echte Netz sagt das nichts.

**WebSocket oder etwas Schnelleres?** WebTransport kann Pakete ohne Reihenfolge senden und wäre bei schlechtem Netz besser. Auf dem iPhone fehlt dieser Teil laut einem [Entwicklerbericht](https://github.com/djosh34/t3-optimizations/issues/2) noch. Deshalb zuerst WebSocket. Bei Paketverlust ruckeln dann andere Schiffe kurz, das eigene nicht.

## Vorschlag: A mit A1, Räume aus reinem Rust

```
 Handy A                       Server                         Handy B
┌──────────────┐  Eingaben  ┌───────────────────────┐      ┌──────────────┐
│ Kern (WASM)  │──20-mal/s─►│ dünne Hülle           │◄─────│ Kern (WASM)  │
│ eigenes      │            │  WebSocket, Takt,     │      │              │
│ Schiff voraus│◄──Sicht A──│  Speicher             │─────►│              │
└──────────────┘  20-mal/s  │ ┌───────────────────┐ │      └──────────────┘
                            │ │ Raum (reines Rust)│ │
                            │ │ Welt mit n Schiffen│ │
                            │ └───────────────────┘ │
                            └───────────────────────┘
```

1. **Eine Welt mit n Schiffen im Kern.** Schiffe, Lenkwaffen und Geschosse haben Nummer, Besitzer und Ziel. Der heutige Einzelflug ist dieselbe Welt mit einem Schiff. Es gibt nie zwei Spiellogiken.
2. **Netzlogik als reines Rust ohne Netz.** Nachrichten, Raum, Vorhersage und Korrektur in einem eigenen Crate. Tests spielen zwei Handys mit künstlicher Verzögerung und Paketverlust durch, in Sekunden und wiederholbar.
3. **Die Hülle ist dünn und austauschbar.** Sie nimmt Verbindungen an, gibt den Takt und speichert. Ein Umzug auf einen eigenen Server ersetzt nur sie.
4. **Datenmenge:** Schiff etwa 40 Byte, anderes etwa 20 Byte (Schätzung). Im vollen Gefecht rund 12 KB/s je Handy.

### Wie daraus das persistente Universum wird

| Ebene | Was sie tut | Wann sie rechnet |
|---|---|---|
| **Schiff** (E-011) | Plan, Protokoll, Wecker zum nächsten Ereignis. Die Bahn ist jederzeit berechenbar | nur wenn etwas fällig ist |
| **Begegnung** | der Raum von oben: Schiffe, die einander nahe sind, in Echtzeit mit 60 Schritten/s | nur solange jemand da ist |
| **Register** | wer ist wo, welche Bahnen kommen sich nahe, wann beginnt eine Begegnung | bei Kursänderungen |

Ein Schiff wechselt von der Reise in eine Begegnung und zurück, sein Zustand wandert mit. Der Raum im Test ist also schon der spätere Baustein. *EVE Online* teilt sein Universum ähnlich auf: Rechenlast entsteht nur dort, wo Schiffe beieinander sind ([Beschreibung](https://ng.cs.ucl.ac.uk/?p=101)).

### Arbeitspakete

| Paket | Inhalt | Abnahme |
|---|---|---|
| **AP-25 Welt mit n Schiffen** | Umbau im Kern, der Einzelflug läuft darauf | Der Einzelflug verhält sich wie bisher, zwei Bots tragen ein Gefecht aus |
| **AP-26 Netzlogik** | Nachrichten, Raum, Vorhersage, Korrektur | Mit 150 ms Verzögerung und Aussetzern bleibt das eigene Schiff ruckelfrei, beide Seiten enden im selben Stand |
| **AP-27 Zwei Handys** | Hülle für Cloudflare, Veröffentlichung über die CI, Beitritt per Link, fremde Schiffe im Bild | 🧑 Zwei Handys fliegen und kämpfen im selben Raum |

### Spielregeln für den Test 🧑

Vorschläge, solange Jojo nichts anderes sagt:

- **Beitritt per Link oder QR-Code,** ohne Konto. Bis zu acht Schiffe in einem Raum.
- **Übungsgefecht ohne Folgen:** Wer verliert, startet nach zehn Sekunden wieder an der Station.
- **Gleiche Waffen für alle:** Lenkwaffen auf markierte Ziele, automatische Nahabwehr, Köder. In der Nähe der Stationen wird nicht geschossen.
- **Verbindung weg:** Der Bordcomputer übernimmt. Nach zwei Minuten verlässt das Schiff den Raum.
- **Kein Zeitraffer** im gemeinsamen Raum, im Einzelflug bleibt er.

### Was sich im Konzept ändern würde

Konzept 6.9 und §10 legen Begegnungen in Echtzeit in Stufe 4 und klammern Echtzeit-Mehrspieler vorher aus. Der Test zieht nur das Fundament vor. Der Spaß-Test (AP-10) bleibt der nächste Meilenstein.

## Offen und unsicher

- Seiten von Cloudflare waren aus der Cloud-Umgebung nur über Suchauszüge lesbar. Preise und Grenzen vor AP-27 noch einmal prüfen.
- Ob ein laufender Raum eine Veröffentlichung übersteht, ist unklar. Wiederverbinden gehört deshalb von Anfang an dazu.
- App und Server müssen dieselbe Fassung des Kerns haben. Passt sie nicht, lädt die App neu.
- EAS Hosting reicht für den Server nach heutigem Wissen nicht, deshalb ein eigenes Cloudflare-Konto.
