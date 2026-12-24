# Arbeitsweise

*Wie heute gearbeitet wird. Vergleich der Werkzeuge, Einrichtung Schritt für Schritt, Begriffe und Quellen: [`archiv/EINRICHTUNG.md`](archiv/EINRICHTUNG.md).*

## Ablauf

1. Jojo schreibt vom Handy oder Browser in das Claude-Code-Projekt „Spacegame“ (E-019).
2. Eine Cloud-Session arbeitet auf einem `claude/`-Branch, prüft mit `tools/dev/check.sh` und öffnet einen PR.
3. Die CI prüft Kern, WASM und App. Ist alles grün, mergt sie selbst und veröffentlicht die Web-App (E-022).
4. Jojo testet am iPhone und schreibt eine Rückmeldung, gern mit Screenshot.

Designfragen und alles mit 🧑 entscheidet Jojo. Was er vor dem Merge sehen soll, bleibt ein PR im Entwurf.

## Was wo läuft

| Ort | Aufgabe |
|---|---|
| **Cloud-Session** | Kern, WASM, App, Werkzeuge. Linux ohne Grafikkarte, Netz nur über eine Liste erlaubter Hosts |
| **GitHub Actions** | Prüfen, mergen, veröffentlichen. Öffentliches Repo, die Minuten sind kostenlos (E-047). Alle Prüfungen laufen einmal je PR, macOS stattdessen jede Nacht (ein Fehler wird zu einem Issue), nach dem Merge wird nur noch das Veröffentlichte gebaut und getestet |
| **EAS Hosting** | Web-App, je PR eine Vorschau. Nur die CI veröffentlicht, mit dem GitHub-Secret `EXPO_TOKEN` |
| **iPhone** | Testen im Browser. Eine native App über TestFlight braucht das Apple Developer Program (99 €/Jahr) |
| **Eigener Rechner** | Derzeit nicht nötig. Später für Godot, Grafikkarte und Windows |

## Umgebung neu einrichten

Die Cloud-Umgebung heißt `spacegame`. Erlaubt sind die üblichen Paketquellen und dazu `ssd.jpl.nasa.gov` und `naif.jpl.nasa.gov`, das Setup-Skript ist `tools/cloud-setup.sh`. Schritte im Einzelnen: Archiv, Abschnitt 8.

Projektanweisungen für den Koordinator: Archiv, Abschnitt 7.0a.

## Noch nicht genutzt

Geplante Nachtläufe (Labor-Langlauf, Docs-Abgleich, Devlog), Heim-Runner und Asset-Pipeline: Archiv, Abschnitte 4 und 13.
