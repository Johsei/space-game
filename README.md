# Lichtminuten (Arbeitstitel)

Hard-Sci-Fi-Raumschiffsimulation im echten Sonnensystem, in Echtzeit und mit dem echten Planetenstand von heute. Du fliegst selbst im Cockpit, dein Schiff reist offline weiter, und ein Bordcomputer auf dem Handy hält dich verbunden.

**Ausprobieren:** [spacegame.expo.app](https://spacegame.expo.app), am besten auf dem Handy.

## 100 % vibecoded 🤖

Den Code in diesem Repo schreiben KI-Agenten ([Claude Code](https://claude.com/claude-code)), auch Tests, Dokumentation und die meisten Pull Requests. Der Mensch dahinter gibt die Richtung vor, trifft die Designentscheidungen und testet das Spiel. Damit das gut geht, hängt viel an automatischen Prüfungen: Die Physik wird gegen echte Bahndaten der NASA getestet, und gemergt wird nur, was alle Prüfungen besteht.

## Mehr dazu

- Vision, Physik, Architektur, Roadmap: [`docs/KONZEPT.md`](docs/KONZEPT.md)
- Aktueller Arbeitsplan: [`docs/STUFE-1.md`](docs/STUFE-1.md)
- Regeln für KI-Agenten: [`CLAUDE.md`](CLAUDE.md)

## Schnellstart

Voraussetzungen: [rustup](https://rustup.rs) (installiert die in `rust-toolchain.toml` festgelegte Rust-Version beim ersten Aufruf selbst), optional Python 3.10+ mit `numpy`.

```bash
cargo test --workspace

# Reise zur Mars-Opposition 2027, Ankunft nach 72 h, höchstens 1 g
cargo run --release -p simplan -- --from earth --to mars --depart 2027-02-19T19:30Z --arrive-in-h 72 --max-g 1

# Ab jetzt, mit fester Ankunftszeit
cargo run --release -p simplan -- --from earth --to venus --arrive 2026-10-20T19:30Z --max-g 2
```

Vor einem Push zusätzlich:

```bash
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
```

## Golden-Daten neu erzeugen

Die Daten sind eingecheckt. Neu laden nur bei Bedarf:

```bash
python3 tools/fetch_horizons.py        # schreibt tests/golden/horizons_planets.csv
cargo test -p sim-core --test golden -- --nocapture
```

## C++-Fassung

Bis AP-00b war der Kern in C++ geschrieben. Dieser Stand liegt im Branch `archive/cpp-kern`. `tools/compare_simplan.sh` baut ihn und vergleicht die Ausgaben von `simplan` mit der Rust-Fassung (braucht CMake und einen C++20-Compiler).

## Struktur

```
core/      Sim-Kern (Rust, nur std und libm) – autoritativ für alle Physik
apps/      Kommandozeilen-Werkzeuge (simplan)
bindings/  Anbindung des Kerns (UniFFI), WASM-Paket für Web und Node mit Node-Test
app/       Companion-App (Expo), Web-Version: spacegame.expo.app
tests/     Golden-Daten (JPL Horizons); die Tests selbst liegen in core/tests/
tools/     Horizons-Abruf, SPICE → Tschebyschow-Konverter, Vergleich mit der C++-Fassung
docs/      Konzept, Arbeitsplan, Entscheidungen, Datenformate
net/       Netzlogik für den Mehrspieler
server/    Server für den Mehrspieler (Cloudflare Workers)
client/    Platzhalter für den Godot-4-Client (Stufe 2)
```

## Nutzung

Das Projekt ist öffentlich einsehbar, steht aber derzeit unter keiner Lizenz. Alle Rechte bleiben vorbehalten. Die Bilder haben eigene Quellen und Lizenzen, siehe [`CREDITS.md`](app/public/textures/CREDITS.md).
