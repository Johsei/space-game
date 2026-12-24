# Skizzen von CHS

Vorlagen für die Hauptstation und zwei Schiffe, gezeichnet von **CHS** (Künstlername). Sie dürfen öffentlich gezeigt werden, mit Namensnennung.

| Skizze | Im Spiel | Modell |
|---|---|---|
| `station.jpg` | Hauptstation *Carillon* (1,3 km hoch, 800 m breit) | `app/src/probe3d/carillon.ts` |
| `schiff-1.jpg` | *Heron* (140 m) | `app/src/probe3d/heron.ts` |
| `schiff-2.jpg` | *Albatross* (215 m) | `app/src/probe3d/albatross.ts` |

**Was Jojo dazu gesagt hat (24.12.2026):** Der Kopf der Station ist geschlossen und hat Fenster. Die dunklen Flächen an den Häusern sind Hangartore. Die Docks liegen am Fuß, der sich nicht dreht. Die Lamellen am Heck von Schiff 2 dürfen anders gedeutet werden, mehrere Triebwerke nebeneinander sind in Ordnung. Schiff 1 soll deutlich breiter sein, als die Seitenansicht vermuten lässt, und beide Schiffe militärischer wirken.

**Ansehen:** `node tools/dev/model.mjs heron side` zeigt ein Modell in derselben Ansicht wie die Skizze, `fleet` alle drei Schiffe, `harbour` den Hafen mit den Schiffen an den Docks.
