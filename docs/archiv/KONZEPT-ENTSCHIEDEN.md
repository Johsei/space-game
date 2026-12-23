# Konzept: Überprüfung von v1 und getroffene Entscheidungen

*Archiv. Aus `docs/KONZEPT.md` Abschnitt 1.4 und 13 herausgenommen am 23.12.2026, Wortlaut unverändert. Verweise „(2.5)“ meinen Abschnitte im Konzept.*

### 1.4 Was die Überprüfung von v1 ergeben hat

| Annahme in v1 | Urteil | Konsequenz in v2 |
|---|---|---|
| 1:1-Echtzeit mit echten Ephemeriden | Trägt. Das ist der Kern. | Bleibt. Wird durch den Himmelskalender (4.8) vom Feature zur Inhaltsquelle. |
| Sechs Säulen | Richtig, aber eine Systemliste. Es fehlte, was der Spieler *fühlt* und was er in einer Sitzung *tut*. | Drei Versprechen, vier Zeitskalen, vier Motoren (§2). |
| „Am PC gibt es immer etwas zu tun“ | Behauptet, nicht entworfen. Mit Fackelantrieb zählt Handarbeit nur an den Enden einer Reise. | Reviere mit dichten Zielen, Aufbau einer PC-Sitzung, Simulator (2.4, 6.4). |
| Cockpit-Spielspaß wird erst in Stufe 2 geprüft | Zu spät. Erfolgskriterium 1 bliebe ein Jahr ungetestet. | Graybox „Andockprobe“ parallel in Stufe 1 (§10). |
| Piraten als emergente Dynamik | Stark, aber nur beschrieben. | Wird als Signaturerlebnis „Die Jagd“ ausgearbeitet und früh gebaut (6.5). |
| Ereignisse passieren, wann sie passieren | Höhepunkte verpuffen, wenn sie um 3 Uhr nachts liegen. | Regisseur mit Spielfenstern (6.6). |
| Kein Langzeitziel benannt | Lücke. | Berufe, Fortschritt ohne Levelbalken, Havarie statt Game Over (6.7, 6.8). |
| Multiplayer erst in Stufe 4 | Echtzeit-Netcode ja. Asynchrone Nähe ist billig und früh möglich. | „Echos“ ab Stufe 2, geteilter Himmel in Stufen (6.9). |
| Spieljahr als Etikett (z. B. 2390) über heutiger Astronomie | Erzeugt einen Widerspruch, den Hard-Sci-Fi-Fans bemerken. | „Parallele Gegenwart“: Spieldatum = echtes Datum (2.5). |
| Companion ist Zubehör zum PC-Spiel | Unterschätzt. Sie ist das erste fertige Produkt. | Companion als eigenständig spielbares Spiel (7.3). |
| Sim-Kern in C++ | Gewählt für die direkte Anbindung an Engine und Emscripten. Mit gdext, UniFFI und WASM-Server ist dieser Vorteil weg, und für KI-Entwicklung spricht mehr für Rust. | Wechsel beschlossen, solange der Kern klein ist (8.1). |
| Backend FastAPI + PostgreSQL | Braucht einen dauernd laufenden Server und einen Scheduler. Das Event-Modell passt besser zu Akteuren mit Weckern. | Bis AP-08 kein Server. Danach Durable Objects oder kleiner Rust-Server (8.6) 🧑. |
| LLM-Gateway in der Cloud | 2026 gibt es brauchbare On-Device-Modelle mit Tool-Calling. | KI in vier Stufen, die unterste ohne LLM, die zweite kostenlos auf dem Gerät (7.2). |
| Balancing und Spielgefühl sind nur von Hand prüfbar | Stimmt für das Gefühl, nicht für Tempo und Last. | Zeitraffer-Labor und Ereignis-Linter (§9). |


## 13 Entschiedenes

**Beschlossen am 27.11.2026:**

- [x] **1. Sim-Kern in Rust statt C++.** AP-01/02 werden in AP-00b portiert (Tests und Zahlen bleiben), E-008 ersetzt E-002. (8.1)
- [x] **2. Setting „Parallele Gegenwart“.** Spieldatum = echtes Datum. (2.5)
- [x] **3. Start-Revier Erde–Mond.** Der Erdmond hat in AP-03 Vorrang, Jupiter wird das zweite Revier. (2.4)
- [x] **4. Companion-Stack Expo/React Native** mit SDK 58 und UniFFI (E-010). (8.1)
- [x] **5. AP-00 „Infrastruktur“ und M1b „Andockprobe“ (AP-11)** sind Teil von Stufe 1. Reihenfolge: AP-00 → AP-00b → AP-03. (§10, `Stufe-1-Arbeitspakete.md`) *Am 28.11.2026 geändert: Web-Version der App vor AP-03 (E-015).*
- [x] **6. Regisseur mit Spielfenstern,** abschaltbar, Umsetzung ab Stufe 2. Der Kern sieht das Modul `director` vor. (6.6)

**Beschlossen am 28.11.2026:**

- [x] **7. Vertikalschnitt „Erste Reise“** im Revier Erde–Mond vor der nativen App (E-018). In v0 ist die Gravitation vernachlässigt, die Crew hat ein einfaches Modell mit Komfort-g, und die Orte tragen vorläufige Namen: Station Hochwacht, Werft Ankerring, Depot Waage, Station Selene. (`Stufe-1-Arbeitspakete.md`, AP-12)

**Beschlossen am 22.12.2026:**

- [x] **8. Designregeln 9–12** (§3)
- [x] **9. Vorschläge aus dem Entscheidungslog:** Godot 4.7.x mit Bestätigung nach der Andockprobe (E-009), kein Server bis AP-08 und danach ein Akteur pro Schiff (E-011), KI in vier Stufen (E-012), Instrumente als Daten (E-013)
- [x] **10. Startwerte der Orte im Revier Erde–Mond:** Hochwacht 400 km bei 51,6°, Ankerring geostationär über 10° Ost, Waage im Lagrange-Punkt L1, Selene 100 km über dem Mond auf polarer Bahn (AP-12a)
- [x] **11. Apple Developer Program** vorerst nicht. Die App bleibt bis auf Weiteres Web-Version, AP-06b/AP-07b warten darauf.

- [x] **12. Arbeitstitel *Lichtminuten*,** vorerst (Jojo: „gerne erstmal deine Vorschläge belassen“).
- [x] **13. Ortsnamen vorerst wie vorgeschlagen:** Station Hochwacht, Werft Ankerring, Depot Waage, Station Selene.

**Hintergrund zu 12 und 13, dazu Offenes:**

- [x] **Arbeitstitel.** Eine schnelle Websuche (22.12.2026) fand kein Spiel unter *Lichtminuten*, *Brennschluss* oder *Freifahrer*. Eine Markenrecherche bei DPMA und EUIPO steht aus und ist vor einer Veröffentlichung nötig.

  | Titel | Für | Gegen |
  |---|---|---|
  | **Lichtminuten** (Empfehlung) | Hard-SF in einem Wort: Entfernung als Zeit, Funkverzögerung, Echtzeit. Unverwechselbar, gut auszusprechen. | Für ein englisches Publikum fremd, dort bräuchte es *Light Minutes* |
  | **Brennschluss** | Klingt nach Raumfahrt und nach Feierabend, passt zur Nacht des Schiffs | Technisch, eher Moment als Welt |
  | **Freifahrer** | Spricht den Spieler direkt an (2.5), trägt das Setting | Sagt nichts über Raum und Zeit |
  | **Sol, heute** | Bringt die „Parallele Gegenwart“ auf den Punkt | Komma im Titel, schwer zu suchen |

  *Wendepunkt* fällt raus: zu viele Bücher, Filme und Firmen tragen den Namen.
- [x] **Namen der Orte im Start-Revier.** Die vorläufigen Namen tragen gut, darum ist der Vorschlag, sie zu behalten und nur die Gattung zu schärfen. Jede Zeile mit einer Alternative, falls ein Name nicht gefällt.

  | Ort | Vorschlag | Bild | Alternative |
  |---|---|---|---|
  | Kreisbahn 400 km | **Station Hochwacht** | Die älteste Station, seit den 1970ern im Dienst, Tor zur Erde | *Station Kranich* |
  | geostationär 10° Ost | **Werft Ankerring** | Ring aus Docks, der über Europa „vor Anker“ liegt | *Werft Meridian* (steht fest über einem Längengrad) |
  | Erde–Mond L1 | **Depot Waage** | Wo sich die Anziehung von Erde und Mond aufwiegt | *Depot Sattel* (L1 ist physikalisch ein Sattelpunkt) |
  | Mondbahn, polar | **Station Selene** | Umsteigepunkt zum Mond, Heimat von Yuna Sato | *Station Peary* (nach dem Krater am Nordpol mit fast ewigem Licht) |

- [x] **Flugmodus im Browser** (E-027): das Schiff am Handy und am PC selbst fliegen, zuerst als kleine Andockprobe. Grafik realistisch mit WebGPU (E-028).
- [x] **Wie fliegt sich ein Gefecht?** Entschieden am 22.12.2026: Option 2 (E-031). Jojos Frage nach dem ersten Flug (22.12.2026): Schnelle Manöver sollen Spaß machen, feste Kurse und Ausweichroutinen wären realistischer. Optionen:
  1. *Lagebild:* wie in 5.8, der Spieler gibt Kurse und Ausweichmuster vor, das Schiff führt aus.
  2. *Lagebild und Handsteuerung (Empfehlung):* Anflug nach Plan, die entscheidenden ein bis zwei Minuten auf Wunsch von Hand. Das Schiff hat dafür eine Gefechtsstufe mit viel mehr Schub und schnellerem Drehen, die Crew und Reaktionsmasse kostet. Wer nicht da ist, wird vom Bordcomputer nach Dauerbefehl vertreten.
  3. *Drohnen:* Das Schiff bleibt schwer, geflogen wird eine unbemannte Drohne ohne Rücksicht auf eine Crew. Passt später zu 2.
  4. *Arcade:* Das Schiff bremst von selbst wie ein Flugzeug. Am zugänglichsten, widerspricht aber dem Kern des Spiels und 5.8.

**Erledigt oder ersetzt:**

- Zeitraffer im Solo-Modus: durch den Simulator an Bord ersetzt (4.1), sofern Jojo nicht widerspricht
- Backend-Sprache (FastAPI vs. TypeScript): entfällt mit Entscheidung 1 und dem Backend-Vorschlag
