# Gestaltung

Wie App und Anzeigen im Flug aussehen und warum (E-053). Gilt für alles Neue. Die Werte selbst stehen im Code: Farben und Schrift in `app/src/theme.ts`, Formen in `app/src/components/frame.ts`, Symbole in `app/src/components/icon.tsx`.

**Leitgedanke:** Die App ist ein Gerät an Bord, kein Formular. Das Bild gehört dem Weltraum. Darüber liegt nur, was man gerade braucht.

## Formen

- **Zwei gekappte Ecken** (oben links, unten rechts) hat alles, was man drückt, und jede Fläche mit Text. Dünne Linie, an den Kappen heller.
- **Rund ist nur, was steuert oder misst:** Sticks, Tempo-Anzeige, Hologramm, Andockanzeige.
- Der Hebel ist die einzige hohe Form. So findet ihn der Daumen ohne Hinsehen.

## Farben haben Aufgaben

| Farbe | Bedeutung |
|---|---|
| Hellblau auf Dunkel | bereit |
| Blau gefüllt | eingeschaltet oder gewählt; hell gefüllt: der nächste Schritt (nur einer je Fläche) |
| Orange bis Rot am Hebel | das Haupttriebwerk brennt, je stärker, desto röter |
| Gelb | hierhin schauen: Ziel, Hinweis im Einstieg, markiertes Ziel |
| Rötlich umrandet | Waffe, die bereit ist |
| Grün / Blau an Markierungen | entfernt sich / kommt näher (AP-38) |
| Orange / Rot als Text | handeln / Gefahr |

Farbe steht nie allein: Es gibt immer auch Form, Lage oder ein Wort dazu.

## Symbole und Wörter

- Im Flug tragen Tasten **Symbole**. Ein kurzes Wort bleibt, wo es schneller ist: „Stopp“.
- Symbole kommen nur aus dem eigenen Satz: flach, ein Strich, 24er-Raster. Keine Emojis und keine Zeichen aus der Schrift des Geräts (E-051).
- Dasselbe Ding hat überall dasselbe Symbol, auf der Startseite, im Menü und im Flug.
- Wie viele noch da sind, steht als kleine Zahl an der Taste.
- **Namen zum Einblenden:** Im Einstieg stehen sie immer unter den Symbolen, sonst über „Tasten im Flug“ in den Einstellungen. Vorleseprogramme bekommen sie immer.
- In Menüs steht das Symbol neben dem Wort, auf Karten vor und nach dem Flug stehen Wörter.

## Schrift

B612 für Überschriften, Werte und Tasten, die Schrift des Geräts für Text zum Lesen. Im Flug nichts unter 11 Punkt, außer den eingeblendeten Namen.

## Anordnung im Flug

| Ort | Was |
|---|---|
| oben links | Zustand: Tempo, Hülle, Tank, Crew, Waffen; darunter Raketenrohre als Striche und der Vorrat; daneben Menü und Blick |
| oben rechts | Hologramm: tippen ändert den Maßstab, halten öffnet die Karte. Kurz vor dem Dock die Bugkamera. Darunter klein: Kamera am Schiff oder frei |
| oben rechts zu Fuß | Querschnitt des Decks oder der Halle mit leuchtendem Punkt und Blickrichtung, daneben die Decks im Aufriss. Tippen zeigt alles groß |
| links neben dem Hologramm (hochkant darunter) | was gewählt ist: Name, Entfernung, Annäherung, Freigabe. Darunter der Funkknopf, der aufklappt, was man sagen kann (E-071) |
| oben Mitte | Warnungen und Meldungen |
| links unten | Schub: Hebel, darunter „Stopp“, daneben der Stick für die kleinen Düsen |
| rechts unten | Lenken |
| über dem rechten Stick | was der Moment braucht: Andockhilfe, Köder, Rakete. Darüber, was zur Markierung gehört: „Ausrichten“. Im Gefecht ist „Ausrichten“ auch ohne Markierung da und nimmt den Feind, der der Nase am nächsten ist |

Links ist alles, was das Schiff bewegt, rechts alles, was es dreht. Wer das Hologramm nach links legt, bekommt Zustand und Menü rechts.

**Der Hebel zeigt immer die Wahrheit.** Seine Stellung ist, was die Hand verlangt, sein Glühen, was das Triebwerk tut. Bremst oder fliegt das Schiff von selbst, fährt er mit. Wer ihn anfasst, übernimmt dort, wo er steht.

## Noch offen 🧑

- Gefallen Form und Farben? Sollen Namen unter den Symbolen Standard sein?
- Vibration beim Einrasten des Hebels und bei Warnungen (iPhone-Safari kann das nicht, erst die native App)
