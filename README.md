# Lichtminuten 🚀

*Arbeitstitel*

Ein Raumschiffspiel im echten Sonnensystem, in echter Zeit. Die Planeten stehen dort, wo sie heute wirklich stehen. Eine Reise zum Mars dauert Tage, und dein Schiff fliegt weiter, während du schläfst. Vor Ort fliegst du selbst: ablegen, andocken, kämpfen, die Umlaufbahn ändern. Das Spiel läuft im Browser, vor allem auf dem Handy.

![Die Albatross liegt an der Station Carillon, 400 Kilometer über der Erde](docs/bilder/carillon.jpg)

![Gefecht in der Umlaufbahn, zwei Drohnen kommen näher](docs/bilder/gefecht.jpg)

## Was es schon gibt

- **Reisen in Echtzeit** zwischen Erde und Mond, mit Aufträgen, Ereignissen und einem Bericht am Morgen
- **Ein Schiff, das bleibt:** Es wartet, wo du es verlassen hast, im selben Universum wie die Schiffe deiner Freunde
- **Selbst fliegen** in der Umlaufbahn der Erde, mit echter Bahnmechanik, drei Schiffen zur Wahl und drei Stationen, zwischen denen Fähren und Frachter verkehren
- **Von außen oder von der Brücke:** Jedes Schiff hat eine eigene, mit Crew an den Pulten und dem wahren Blick nach draußen
- **Gefechte** gegen Drohnen und andere Schiffe
- **Zusammen fliegen:** bis zu acht Spieler in einem Raum, gegeneinander oder gemeinsam gegen Wellen
- **Aufgabe des Tages:** Andocken auf Zeit, mit Bestenliste
- **Einstieg in drei Minuten** für alle, die noch nie geflogen sind

Das Spiel ist früh in der Entwicklung, vieles ändert sich noch. Der Weg dorthin steht im [Konzept](docs/KONZEPT.md), der aktuelle Stand im [Status](docs/STATUS.md).

## Mitspielen

Es gibt eine spielbare Fassung im Browser. Sie läuft auf einem kleinen Server, deshalb steht der Link hier nicht. **Wer sie testen möchte, fragt Jojo ([@Johsei](https://github.com/Johsei)) danach.** Auf dem eigenen Rechner läuft das Spiel auch ohne Link, siehe unten.

## 100 % vibecoded 🤖

Den Code in diesem Repo schreiben KI-Agenten ([Claude Code](https://claude.com/claude-code)), auch Tests und Dokumentation. Jojo gibt die Richtung vor, trifft die Designentscheidungen und testet das Spiel.

Damit das gut geht, hängt viel an automatischen Prüfungen:

- Die Bahnen von Planeten und Mond werden gegen Daten der NASA (JPL Horizons) geprüft.
- Die CI testet jeden Pull Request auf Linux und Windows und fliegt das Spiel im Browser durch. macOS folgt jede Nacht.
- Sind alle Prüfungen grün, geht die Änderung von selbst online.

Wie die Agenten arbeiten, steht in [`CLAUDE.md`](CLAUDE.md). Warum etwas so ist, wie es ist, steht im [Entscheidungsregister](docs/ENTSCHEIDUNGEN.md).

## Technik

Alle Physik und alle Spielregeln stecken in einem Kern in Rust. App und Server rechnen mit demselben Kern, übersetzt nach WebAssembly. So kommt überall bis aufs letzte Bit dasselbe heraus.

| Ordner | Inhalt |
|---|---|
| `core/` | Spielkern: Physik, Bahnen, Regeln (Rust) |
| `net/` | Netzlogik für den Mehrspieler (Rust) |
| `bindings/` | Verbindung vom Kern zu App und Server (WebAssembly) |
| `app/` | das Spiel im Browser (Expo, three.js) |
| `server/` | Universen, Räume und Bestenliste (Cloudflare Workers) |
| `content/` | Ereignisse als Dateien |
| `lab/`, `apps/` | Zeitraffer-Labor mit Bots, Reiseplaner für die Kommandozeile |
| `tools/` | Daten und Bilder erzeugen, Werkzeuge für die Entwicklung |
| `docs/` | Konzept, Status, Entscheidungen |

Konzept, Doku und Spieltexte sind auf Deutsch, Code und Kommentare auf Englisch.

## Selbst starten

Du brauchst [rustup](https://rustup.rs) und Node ab 22.18. Die passende Rust-Version installiert sich beim ersten Aufruf selbst.

Abhängigkeiten installieren und den Kern bauen:

```bash
(cd bindings/sim-ffi/js && npm ci) && (cd app && npm ci) && (cd server && npm ci) && tools/dev/wasm.sh
```

Den Server für den Mehrspieler starten:

```bash
cd server && npm run dev
```

In einem zweiten Terminal das Spiel starten, verbunden mit dem eigenen Server:

```bash
cd app && EXPO_PUBLIC_SERVER=ws://localhost:8787 npm start
```

Nur eine Reise durchrechnen, ganz ohne Browser, hier in 72 Stunden zum Mars mit höchstens 1 g:

```bash
cargo run --release -p simplan -- --from earth --to mars --arrive-in-h 72 --max-g 1
```

Alle Prüfungen laufen mit `tools/dev/check.sh`.

## Nutzung

Das Projekt ist öffentlich einsehbar, steht aber derzeit unter keiner Lizenz. Alle Rechte bleiben vorbehalten. Die Bilder von Erde, Mond und Planeten und die Menschen an Bord haben eigene Quellen und Lizenzen, siehe [`CREDITS.md`](app/public/textures/CREDITS.md).
