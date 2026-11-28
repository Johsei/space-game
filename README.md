# Weltraumspiel (Arbeitstitel offen)

Hard-Sci-Fi-Raumschiffsimulation im echten Sonnensystem, in Echtzeit und mit dem echten Planetenstand von heute. Du fliegst selbst im Cockpit, dein Schiff reist offline weiter, und ein Bordcomputer auf dem Handy hält dich verbunden.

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
client/    Godot-4-Client (Stufe 2)
server/    Backend (ab AP-08)
```
