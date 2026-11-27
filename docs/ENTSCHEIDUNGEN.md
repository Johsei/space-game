# Entscheidungslog

Kurze Architekturentscheidungen mit Begründung. Neue Einträge oben anfügen. Eine Entscheidung wird nicht gelöscht, sondern durch einen neuen Eintrag ersetzt.

---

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

## E-003 · 11.10.2026 · Godot 4 statt Unreal Engine 5 für den Client

**Entscheidung:** Godot 4 (Forward+). UE5 bleibt Fallback.
**Begründung:** Textbasierte Projektdateien, schnelle Iteration, headless testbar – entscheidend für Vibe-Coding. Ein Wechsel betrifft nur den Client.

## E-002 · 11.10.2026 · Sim-Kern in C++

**Entscheidung:** C++20, als GDExtension, WASM (Emscripten) und im Server-Worker.
**Begründung:** Direkte Anbindung an Godot und Emscripten. Rust bleibt Alternative.

## E-001 · 10.10.2026 · Spielzeit = Echtzeit 1:1 mit echten Ephemeriden

**Entscheidung:** Spielzeit ist UTC, Planeten stehen dort, wo sie heute stehen.
**Begründung:** Kern-USP, Voraussetzung für AR-Himmelsmodus und konsistente Mehrspielerwelt.
