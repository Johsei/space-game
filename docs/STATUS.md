# Status und Historie

*Hier steht, wo das Projekt gerade ist. Wer ein Arbeitspaket abschließt oder eine Entscheidung einträgt, aktualisiert diese Datei im selben PR. Stand: 22.12.2026*

## Aktueller Stand

- **Phase:** Stufe 1 – Fundament und Spaß-Test (Konzept §10).
- **Erledigt:** AP-00, AP-00b, AP-01, AP-02, AP-06a, AP-07a. Die Web-App liegt unter `spacegame.expo.app`.
- **Als Nächstes:** AP-12a bis AP-12d, der Vertikalschnitt „Erste Reise“ (E-018). Danach die native App (AP-06b/AP-07b), dann AP-03.
- **Anlass für AP-12:** Jojos Feedback zu AP-07a: technisch in Ordnung, aber ohne Spielwert. Die g-Grenze soll aus der Crew kommen, und das eigene Schiff fliegt ein konkretes Ziel an.
- **Beschlüsse:** `ENTSCHEIDUNGEN.md` und Konzept §13. Noch Vorschlag sind E-009, E-011 bis E-013, die Designregeln 9–12 und die Punkte unter „Später“ in §13.
- **Expo:** Slug und Project ID stehen in `app/app.json`. `EXPO_TOKEN` liegt als GitHub-Secret vor.
- **Apple Developer Program:** noch nicht abgeschlossen (Stand 28.11.). Empfehlung: erst zahlen, wenn TestFlight gebraucht wird. 🧑
- **Zielmarken:** Mars-Opposition am 20.02.2027, Spaß-Test März–April 2027, Apophis-Vorbeiflug am 13.04.2029.

## Historie

| Zeitraum | Chat | Ergebnis |
|---|---|---|
| bis 10.10.2026 | Konzept-Chats außerhalb des Projekts, dazu ein Alternativkonzept (`KONZEPT.md` im Ordner Projekte/space-game auf Jojos Rechner) | Grundidee, im Konzept-Dokument konsolidiert |
| 10.–13.10.2026 | „Weltraumspiel-Konzept entwickeln“ | Konzept mit 6 Säulen, Sensorik/Radar/Sonden („Information ist Licht“), Wechsel UE5 → Godot 4 für Vibe-Coding, Repo Stufe 1 mit AP-01/02, Entscheidungen E-001 bis E-007 |
| 12.11.2026 | Arbeitsweise und Tech-Setup | Projektkontext vervollständigt (Leitfaden, Entscheidungslog, Datenformate). Evaluation Remote-Workflow und Companion-Stack mit Empfehlung Expo (`Arbeitsweise-und-Setup.md`). Rückfragen geklärt: Abkapselung (Gaming-PC unter Linux als Heim-Runner, MacBook nur im eigenen Benutzer), Einrichtung des Code-Tabs und Projektkontext über das Repo, Begriffe (PWA, Expo, EAS, TestFlight), Ablaufdiagramm. |
| 14.11.2026 | Konzept-Überarbeitung v2 | Alles hinterfragt und neu bewertet. Konzept v2: Gesamtvision, drei Versprechen, vier Zeitskalen, Reviere und Passagen, Setting-Vorschlag „Parallele Gegenwart“, Himmelskalender mit echten Ereignissen, Morgenbericht, Signaturerlebnis „Die Jagd“, Regisseur mit Spielfenstern, Berufe, Havarie, Echos, Companion als eigenes Spiel. Tech-Stack v2 als Vorschlag (Rust-Kern, Godot 4.7, Expo SDK 58 mit UniFFI, Akteur pro Schiff, KI in vier Stufen, Instrumente als Daten; E-008 bis E-013). Entwicklung mit vier Prüfschleifen, Zeitraffer-Labor, Ereignis-Linter, Nachtschicht. Roadmap mit Meilensteinen M0 bis M5 an Himmelsereignissen. Neue APs 00, 00b, 05b, 09b, 11. Sechs Entscheidungen warten auf Jojo. |
| 27.11.2026 | Arbeitsweise und Tech-Setup (Fortsetzung) | Repo aus dem Verlauf vom 13.10. rekonstruiert (Zip fehlte), gebaut und getestet. Zwei Commits vorbereitet: Stand AP-01/02 und Übernahme aller Projekt-Docs nach `docs/` (neu: `docs/ARBEITSWEISE.md`, `docs/README.md`). `CLAUDE.md` um drei Arbeitsregeln ergänzt. Claude-GitHub-App für das private Repo installiert, Push auf `Johsei/space-game` erledigt. Alle sechs Entscheidungen aus Konzept §13 beschlossen (E-008 und E-010 beschlossen, E-014 neu), als PR ins Repo und in die Projekt-Docs übernommen. Schritt-für-Schritt-Anleitung für die Cloud-Umgebung „spacegame“ gegen die aktuelle Doku geprüft und eingetragen: Netzwerk Custom mit JPL-Domains, Setup-Skript mit Rust-Zielen, Auftrag für die erste Session. Expo-Token auf AP-07 verschoben, bevorzugt EAS Workflows ohne Token in der Cloud. 28.11.: PR #1 gemergt, Umgebung angelegt, PR-Workflow als Regel 10 festgelegt. |
| 28.11.2026 | Arbeitsweise und Tech-Setup (Fortsetzung) | Erster Echtbetrieb vom Handy aus: Cloud-Umgebung `spacegame` angelegt, PR-Workflow als Regel 10 festgelegt. Mit Cloud-Sessions erledigt: AP-00 (CI-Zuschnitt, Golden-Daten, Toleranzen nach JPLs Nennfehler), AP-00b (Kern in Rust, `libm` schließt die Determinismus-Lücke, auf dem ARM-Mac bitgleich), AP-06a (WASM über `uniffi-bindgen-react-native`, E-016) und AP-07a (Web-App, E-017). E-015 beschlossen: zuerst etwas Spielbares am Handy (Web-Version), AP-03 danach. Jojos Feedback zu AP-07a („kein Spielwert“) führte zu E-018, dem Vertikalschnitt „Erste Reise“ (AP-12). |
| 22.12.2026 | Arbeitsweise und Tech-Setup (Fortsetzung) | Jojo empfindet den Ablauf mit Kopieren zwischen Projekt-Chat und Code-Sessions als ineffizient. Recherche zum Stand der Technik bei autonomen Coding-Agenten (Dezember 2026). Vorschlag Arbeitsweise v3: Claude-Code-Projekt mit Koordinator statt Kopieren, Rückfallebene `/goal` in einer Cloud-Session. |
| 22.12.2026 | Umzug | Jojo zieht das Projekt in ein Claude-Code-Projekt um (E-019). Der Leitfaden aus dem claude.ai-Projekt ist in `CLAUDE.md` und diese Datei aufgegangen. |
