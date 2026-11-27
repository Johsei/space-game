# Weltraumspiel (Arbeitstitel offen)

Hard-Sci-Fi-Raumschiffsimulation im echten Sonnensystem, in Echtzeit und mit dem echten Planetenstand von heute. Du fliegst selbst im Cockpit, dein Schiff reist offline weiter, und ein Bordcomputer auf dem Handy hält dich verbunden.

- Vision, Physik, Architektur, Roadmap: [`docs/KONZEPT.md`](docs/KONZEPT.md)
- Aktueller Arbeitsplan: [`docs/STUFE-1.md`](docs/STUFE-1.md)
- Regeln für KI-Agenten: [`CLAUDE.md`](CLAUDE.md)

## Schnellstart

Voraussetzungen: CMake ≥ 3.20, ein C++20-Compiler (GCC 11+, Clang 14+, MSVC 2022), optional Python 3.10+ mit `numpy`.

```bash
cmake -S . -B build -DCMAKE_BUILD_TYPE=Release
cmake --build build -j
ctest --test-dir build --output-on-failure

# Reise zur Mars-Opposition 2027, Ankunft nach 72 h, höchstens 1 g
./build/apps/simplan/simplan --from earth --to mars --depart 2027-02-19T19:30Z --arrive-in-h 72 --max-g 1

# Ab jetzt, mit fester Ankunftszeit
./build/apps/simplan/simplan --from earth --to venus --arrive 2026-10-20T19:30Z --max-g 2
```

## Golden-Daten einmalig erzeugen

```bash
python3 tools/fetch_horizons.py        # schreibt tests/golden/horizons_planets.csv
ctest --test-dir build -R golden --output-on-failure
git add tests/golden/horizons_planets.csv
```

## Struktur

```
core/      Sim-Kern (C++20, keine Abhängigkeiten) – autoritativ für alle Physik
apps/      Kommandozeilen-Werkzeuge (simplan)
tests/     Unit-, Determinismus- und Golden-Tests
tools/     Horizons-Abruf, SPICE → Tschebyschow-Konverter
docs/      Konzept, Arbeitsplan, Entscheidungen, Datenformate
client/    Godot-4-Client (Stufe 2)
server/    Backend (ab AP-08)
app/       Companion-PWA (ab AP-07)
```
