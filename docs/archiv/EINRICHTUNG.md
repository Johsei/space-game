> **Archiv (Stand 14.11.2026, ergänzt bis 22.12.2026).** Vergleich der Werkzeuge, Anleitung zur Einrichtung, Begriffe und Quellen. Wie heute gearbeitet wird, steht kurz in `docs/ARBEITSWEISE.md`. Die Abschnittsnummern sind unverändert.

# Arbeitsweise und Entwicklungs-Setup

*Stand: 14.11.2026 · erarbeitet im Projekt-Chat zu Arbeitsweise und Tech-Setup (12.11.), ergänzt um Abkapselung (4.1), Diagramm (6), Code-Tab (7.0) und Begriffe (12) · am 14.11. ergänzt um Abschnitt 13 „KI-gestützte Entwicklung v2“ und Hinweise zum Stack v2 (Abschnitte 2, 3, 5, 9) · Status: beschlossen am 27.11.2026 (Abschnitt 9 und Konzept §13) · am 27.11. Anleitung für die Cloud-Umgebung ergänzt (8 B) · Fakten zu Claude Code, Expo, Apple und GitHub recherchiert im November 2026*

## 1. Ziel

1. Ein Rechner zu Hause (MacBook Pro oder Gaming-PC mit Windows/Linux) entwickelt mit Claude Code.
2. Unterwegs mit Claude per Handy kommunizieren: Aufgaben anstoßen, Rückfragen beantworten, Ergebnisse prüfen, koordinieren.
3. Unterwegs jederzeit die neueste Version der iOS-Companion-App aufs iPhone holen und testen.

## 2. Ergebnis in Kürze

- **Machbar, ohne Bastelei.** Alle drei Ziele lassen sich mit Claude Code, GitHub und Expo/EAS abdecken.
- **Wichtigste Erkenntnis:** Der Heimrechner ist nicht der Motor, sondern ein Spezialwerkzeug. Der Großteil von Stufe 1 (Sim-Kern, WASM, App-Code, Backend) läuft in **Cloud-Sessions**. Sie werden vom Handy gestartet und laufen weiter, auch wenn kein Rechner an ist. Der Heimrechner wird nur für das gebraucht, was die Cloud nicht kann: macOS/Xcode/iOS-Simulator, GPU-Rendering (Godot), Windows-Tests.
- **Heimrechner (aktualisiert am 12.11.):** Für Stufe 1 ist keiner nötig, iOS wird über EAS in der Cloud gebaut. Wenn ein Heimrechner gebraucht wird, dann der **Gaming-PC unter Linux**: Dort liegt nichts Wichtiges, er ist also der unkritische Runner. Das MacBook mit privaten Daten nur optional und nur abgekapselt in einem eigenen Benutzer (Abschnitt 4.1), z. B. wenn Claude die App im iOS-Simulator selbst testen soll. *Ergänzung 14.11.: Wird die Andockprobe (AP-11) in Stufe 1 aufgenommen, braucht sie den Gaming-PC als Runner mit GPU.*
- **Companion-App:** Empfehlung, von „PWA zuerst“ auf **Expo (React Native) mit EAS** umzuschwenken. Eine iOS-PWA kann keine lokalen Benachrichtigungen planen, genau die braucht aber der Kern-Loop (Wende, Ankunft). Expo baut iOS ohne Mac in der Cloud, bringt JS-Änderungen per Over-the-Air-Update in Minuten aufs Handy und unterstützt Widgets und Live Activities.
- **Drehscheibe:** ein privates GitHub-Repo. Alles läuft über Branches und Pull Requests, die du in der GitHub-App am Handy prüfst und mergst.
- **Neu am 14.11.:** Die Entwicklung bekommt vier Prüfschleifen (Logik, Zeit, Bild, Inhalt), eine Nachtschicht aus geplanten Cloud-Aufgaben und eine Asset-Pipeline. Das steht in Abschnitt 13 und im Konzept §9.

---

## 3. Wo läuft Claude Code? Die Optionen

| Option | Läuft auf | Rechner muss an? | Stärken | Grenzen | Rolle |
|---|---|---|---|---|---|
| **Cloud-Session** (Code-Tab der Claude-App, claude.ai/code, `claude --cloud`) | VM bei Anthropic: Linux, ca. 4 vCPU, 16 GB RAM, 30 GB, keine GPU | nein | Start vom Handy, läuft nach dem Schließen weiter, mehrere parallel, pusht Branches, öffnet PRs, Auto-Fix bei CI-Fehlern und Review-Kommentaren | kein macOS, keine GPU, Netz nur über Allowlist, zählt auf die Plan-Limits | **Standard für Stufe 1** |
| **Routines** (geplante Cloud-Aufgaben, `/schedule`, claude.ai/code/routines) | Cloud-Session, frisch geklontes Repo | nein | laufen nach Zeitplan, per API-Aufruf oder bei GitHub-Ereignissen, auch nachts | Research Preview, keine Rückfragen während des Laufs, kein Zugriff auf lokale Dateien | **Nachtschicht** (Abschnitt 13.3) |
| **Remote Control** (`claude remote-control`) | eigener Rechner | ja, wach und Prozess läuft | volle lokale Umgebung (Xcode, Godot, GPU, MCP-Server), Steuerung von Handy oder Browser, Push bei Rückfragen, nur ausgehende HTTPS-Verbindungen | Rechner darf nicht schlafen. Der Server-Modus beendet sich nach ca. 10 min Netzausfall. | **für Mac- und GPU-Aufgaben** |
| **Claude-Code-Projekte** (Beta) | Cloud-Threads, auf Wunsch einzelne Threads per Remote Control auf dem eigenen Rechner | nur für lokale Threads | ein Gespräch verteilt Aufgaben auf parallele Sessions, Übersicht „wartet auf dich / bereit zum Review“, Steuerung vom Handy | öffentliche Beta auf Pro/Max, wird schrittweise freigeschaltet | **idealer Leitstand, sobald verfügbar** |
| **Dispatch** (Claude-Desktop) | eigener Rechner | ja, Desktop-App offen | eine durchgehende Unterhaltung vom Handy, startet Claude-Code-Sessions | begrenzte Beta, nicht für neue Nutzer, nur ein Thread | optional |
| **Channels** (Telegram, Discord, iMessage) | eigener Rechner (CLI) | ja | Chat-Brücke, Webhooks (z. B. CI-Fehler) landen in der laufenden Session | Research Preview, Session muss dauerhaft laufen | optional |
| **GitHub Actions `@claude`** | GitHub-Runner | nein | aus Issues und PRs in der GitHub-App auslösbar | eher für Reviews und Kleinkram | optional |
| **SSH + tmux** | eigener Rechner | ja | volle Kontrolle | Terminal am Handy unbequem, durch Remote Control überflüssig | Notlösung |
| **Self-hosted Environments** | eigene Runner für Cloud-Sessions | – | Cloud-Komfort auf eigener Hardware | nur Team- und Enterprise-Pläne | entfällt |

**Seit 22.12.2026 (E-019) läuft alles im Claude-Code-Projekt „Spacegame“** (Abschnitt 7.0a). Wo dieses Dokument vom „Projekt-Chat“ oder „claude.ai-Projekt“ spricht, ist jetzt das Gespräch mit dem Koordinator gemeint.

---

## 4. Heimrechner: MacBook Pro oder Gaming-PC

| Kriterium | MacBook Pro (Apple Silicon) | Gaming-PC (Windows/Linux) |
|---|---|---|
| iOS bauen, signieren, Simulator | ✔ Xcode und iOS-Simulator. In Claude Desktop startet, bedient und prüft Claude die App im Simulator selbst. | ✘ |
| Godot 4 | ✔ (Metal-Renderer) | ✔ (Vulkan/D3D12), mehr GPU-Leistung |
| Windows-Build, VR | ✘ (Windows-Build übernimmt die CI) | ✔ |
| Strom im 24/7-Betrieb (Überschlag) | wenige Watt im Leerlauf, ca. 1–2 €/Monat | ca. 60–100 W im Leerlauf, ca. 15–25 €/Monat bei 0,35 €/kWh |
| Dauerbetrieb | gut (am Netzteil, Ruhezustand aus) | möglich, sinnvoller per Wake-on-LAN bei Bedarf |
| Fernbetrieb | gut | unter Linux deutlich angenehmer als unter Windows |

**Empfehlung (aktualisiert am 12.11.2026, weil auf dem MacBook private Daten liegen):**
- **Stufe 1:** Kein Heimrechner nötig. Cloud-Sessions bauen Kern, WASM und App, EAS baut iOS in der Cloud, getestet wird auf dem echten iPhone.
- **Heim-Runner bei Bedarf: Gaming-PC unter Linux.** Darauf liegt nichts Wichtiges. Per Wake-on-LAN (z. B. über die Router-App) einschalten, ab Stufe 2 für GPU, Godot, Windows und VR. Unter Windows läuft die Bash-Sandbox von Claude Code nicht nativ (nur in WSL2), deshalb Linux.
- **MacBook nur optional,** etwa damit Claude die App im iOS-Simulator selbst testen kann. Dann ausschließlich abgekapselt nach Abschnitt 4.1.

### 4.1 Claude auf dem eigenen Rechner abkapseln

**Was schiefgehen kann:** Dateien außerhalb des Projekts löschen oder ändern, global installieren (brew, `npm -g`), Shell-Konfiguration verbiegen, Zugangsdaten lesen (SSH-Keys, Tokens) und nach einer Prompt-Injection aus Web-Inhalten nach außen senden.

| Schicht | Schützt vor | Aufwand |
|---|---|---|
| **Berechtigungsmodus:** nie „Bypass permissions“ (in der App ohnehin nicht wählbar). „Manual“, „Accept edits“ oder „Auto“. Rückfragen kommen per Push aufs Handy. | ungeprüften Aktionen | keiner |
| **Bash-Sandbox von Claude Code** (`/sandbox`; macOS: Seatbelt, Linux: bubblewrap). Shell-Befehle schreiben nur im Projektordner und im Temp-Verzeichnis, ins Netz nur über eine Allowlist. Strikter Modus mit `"allowUnsandboxedCommands": false`, Lesesperre außerhalb des Projekts mit `permissions.blockReadsOutsideWorkingDirectories`. | Shell-Befehlen außerhalb des Projekts, Datenabfluss | gering |
| **Eigener macOS-Benutzer** „claude“, Standardkonto ohne Adminrechte | allem, was die Bash-Sandbox nicht abdeckt: Datei-Tools (Read/Edit/Write), MCP-Server, Hooks. Eigener Schlüsselbund, kein Zugriff auf deine Dokumente, Fotos und Mails. | gering bis mittel |
| **macOS-VM** (z. B. Tart oder UTM) mit Xcode | allem, eigener Kernel | hoch: 50+ GB, viel RAM. Push im Simulator ist in VMs unzuverlässig. |
| **Separater Rechner** (Gaming-PC, Linux) | allem, physisch getrennt | vorhanden |

**Wichtig:** Die Bash-Sandbox deckt nur Shell-Befehle ab. Datei-Tools, MCP-Server und Hooks laufen außerhalb. Auf dem MacBook gehört deshalb der eigene Benutzer dazu.

**MacBook-Setup, falls genutzt:**
1. Im Admin-Konto Xcode 26.x und Homebrew installieren. Programme unter `/Applications` sind für alle Benutzer nutzbar.
2. Neuen Standardbenutzer „claude“ anlegen. Dort keine Apple-ID, kein iCloud, kein Browser-Login. Für Simulator-Builds braucht er keine Apple-ID, signiert wird bei EAS.
3. Im Konto „claude“ Claude Code installieren und mit dem claude.ai-Konto anmelden, Repo klonen, `/sandbox` einschalten (strikter Modus).
4. Über schnellen Benutzerwechsel bleibt das Konto im Hintergrund angemeldet. Dort läuft `claude remote-control --spawn worktree`.
5. Die Standardordner deines eigenen Kontos (Schreibtisch, Dokumente, Downloads, Bilder, Library) sind für andere Benutzer gesperrt. Zusätzlich lässt sich das ganze Home-Verzeichnis mit `chmod 700 ~` sperren.
6. Sicherheitsnetz: Arbeit immer committen und pushen, je Session ein Worktree, Time Machine aktiv.

**Gaming-PC-Setup:** Linux als Standard-Boot (wichtig bei Dual-Boot, sonst startet Wake-on-LAN Windows), eigener Linux-Benutzer ohne sudo, `bubblewrap` und `socat` für die Sandbox, `claude remote-control --spawn worktree` als systemd-User-Dienst (mit `loginctl enable-linger`) in einer tmux-Sitzung.

---

## 5. Companion-App: Tech-Varianten

| Kriterium | PWA | **Expo (React Native) + EAS** | Capacitor (PWA in nativer Hülle) | SwiftUI nativ | Flutter |
|---|---|---|---|---|---|
| iOS-Build ohne Mac | ✔ (kein Build) | ✔ EAS Build in der Cloud | ◐ nur über Cloud-CI | ◐ nur über Xcode Cloud oder CI | ◐ nur über Cloud-CI |
| Neue Version unterwegs aufs iPhone | ✔ neu laden | ✔ JS: Over-the-Air-Update in Minuten. Nativ: TestFlight. | ✔ Live-Update (Drittanbieter), nativ über CI | ◐ jedes Mal TestFlight | ◐ jedes Mal TestFlight |
| Lokal geplante Benachrichtigungen (Wende, Ankunft) | ✘ iOS kann nur Server-Push | ✔ | ✔ per Plugin | ✔ | ✔ |
| Widgets, Live Activities | ✘ | ✔ `expo-widgets`, stabil seit SDK 56 | ◐ Swift-Erweiterung nötig | ✔ beste Integration | ◐ |
| Anbindung C++-Sim-Kern | ✔ WASM | ✔ Nitro-Modul (C++), im Web-Export WASM | ✔ WASM im WebView | ✔ direkte Swift-C++-Interop | ◐ FFI |
| AR-Himmelsmodus (Stufe 3) | ◐ WebXR auf iOS schwach | ◐ über native Module | ◐ | ✔ ARKit | ◐ |
| Android-Tester | ✔ | ✔ | ✔ | ✘ | ✔ |
| KI prüft selbst (Vibe-Coding) | ✔ Playwright-Screenshots in der Cloud | ◐ Web-Export und Tests in der Cloud, native UI über den iOS-Simulator auf dem Mac | ◐ | ✘ nur mit Mac | ◐ |
| Laufende Kosten | 0 € | Apple 99 €/Jahr, EAS-Free reicht | Apple 99 €/Jahr | Apple 99 €/Jahr | Apple 99 €/Jahr |

**Warum nicht PWA zuerst?** Web Push funktioniert auf iOS nur für zum Home-Bildschirm hinzugefügte Web-Apps und muss von einem Server gesendet werden. Zeitgesteuerte lokale Benachrichtigungen gibt es nicht. (In der EU hat Apple die Home-Bildschirm-Web-Apps im März 2024 doch beibehalten. Das ist also kein Hindernis.) Die MVP-Idee aus Konzept 8.6, dass das Handy die Benachrichtigungen selbst plant, funktioniert deshalb mit einer iOS-PWA nicht. Eine PWA bräuchte ab dem ersten Tag einen Push-Server. Der spätere Umstieg PWA → React Native wäre ohnehin ein Neubau der App.

**Warum nicht SwiftUI?** Die Integration wäre die beste (ARKit, Widgets, Watch). Aber jeder Build braucht macOS, die Cloud-Sessions können nichts prüfen, und Android fällt weg. Das widerspricht dem Vibe-Coding-Grundsatz „die KI arbeitet dort eigenständig, wo sie selbst prüfen kann“.

**Godot als Companion-Export:** verworfen. Xcode ist nötig, es gibt keine Widgets, und die App wäre schwergewichtig.

### Kern-Anbindung je Plattform

| Ziel | Anbindung (Stand 12.11., C++-Kern) | Vorschlag v2 (14.11., Rust-Kern, E-008/E-010) |
|---|---|---|
| PC-Client (Godot) | GDExtension | godot-rust (gdext) |
| iOS/Android (Expo) | **Nitro-Modul** mit C++-HybridObject, Bindings aus TypeScript-Spezifikation generiert | **UniFFI → Turbo-Modul** (`uniffi-bindgen-react-native`), TypeScript-Typen werden erzeugt |
| Web-Export, Node-Tests | WASM per Emscripten (AP-06) | WASM aus denselben UniFFI-Annotationen |
| Server | nativ gelinkt | WASM im Worker oder nativ |

WebAssembly direkt in der Hermes-JS-Engine ist angekündigt, aber noch keine verlässliche Grundlage. Deshalb ein natives Modul.

**Stand Expo am 14.11.2026:** Aktuell ist SDK 58 (Oktober 2026) mit React Native 0.88 und iOS-27-Unterstützung. Neu und für die Companion interessant: `expo-app-intents` (Alpha) für Siri, Kurzbefehle und Spotlight, außerdem Home-Bildschirm-Widgets für Android. Ein Modul mit nativem Rust- oder C++-Kern braucht weiterhin einen Development Build, Expo Go reicht nicht.

**3D in der App:** React Native Skia für 2D-Instrumente. Für die 3D-Karte zunächst Three.js über `expo-gl`. WebGPU in React Native (`react-native-wgpu`) funktioniert mit Three.js, React Three Fiber braucht dafür noch einen Patch. Beobachten.

---

## 6. Zielbild

```
 UNTERWEGS (iPhone)                         CLOUD                                 ZU HAUSE
┌───────────────────────┐   startet/     ┌───────────────────────────┐        ┌────────────────────────┐
│ Claude-App            │──steuert──────►│ Claude Code Cloud-Sessions│        │ Heim-Runner (Bedarf)   │
│  · Projekt „Spacegame“│                │ (Kern, WASM, App, Backend)│        │ claude remote-control  │
│  · Code-Tab           │◄──Push─────────┤                           │        │ Gaming-PC (Linux)      │
│ GitHub-App (PR, Merge)│                └─────────────┬─────────────┘        │ opt. MacBook, eigener  │
│ TestFlight            │                              │ Branch/PR            │   Benutzer (Simulator) │
│ Spacegame-Dev-App     │                ┌─────────────▼─────────────┐  Push  └───────────┬────────────┘
└──────────▲────────────┘                │ GitHub: Repo, CI, PRs     │◄───────────────────┘
           │                             └─────────────┬─────────────┘    (Remote Control vom Handy)
           │  OTA-Update (Minuten)                     │ Workflow
           │  TestFlight-Build (nativ)   ┌─────────────▼─────────────┐
           └─────────────────────────────┤ EAS: Update · Build ·     │
                                         │ Submit → TestFlight       │
                                         └───────────────────────────┘
 Stufe 1 braucht keinen Heimrechner, iOS-Builds laufen bei EAS in der Cloud.
```

---

### Ablauf als Diagramm

```mermaid
flowchart TD
  A[Projekt-Chat Spacegame<br/>Konzept, Entscheidungen, APs] --> B1[Cloud-Session<br/>Code-Tab, ohne PC]
  A -.-> B2[Heim-Runner<br/>Remote Control, bei Bedarf]
  B1 --> C[Pull Request auf GitHub<br/>CI-Tests, Review am Handy]
  B2 -.-> C
  C --> D1[EAS Update<br/>JS-Änderung, Minuten]
  C --> D2[EAS Build<br/>nativ, dann TestFlight]
  D1 --> E[iPhone<br/>Dev-App oder TestFlight]
  D2 --> E
  E -- Feedback mit Screenshot --> B1
  E -- passt --> M[Merge auf main<br/>automatisch bei grüner CI]
```

---

## 7. Abläufe im Alltag

### 7.0 Code-Tab einrichten und Projektkontext

**Warum der Code-Tab leer ist:** Er zeigt nur Cloud-Sessions und Remote-Control-Sessions. Solange GitHub nicht verbunden ist und keine Session läuft, bleibt er leer.

**Einrichtung:**
1. Privates Repo `space-game` auf GitHub anlegen und den Inhalt des Zips pushen. Alternative: Zip in einem Chat dieses Projekts hochladen. Ist GitHub verbunden, pusht Claude es ins leere Repo.
2. claude.ai/code öffnen (geht auch im Handy-Browser), GitHub verbinden, die Claude-GitHub-App für `space-game` installieren. Dabei entsteht eine Standard-Umgebung.
3. Umgebung anpassen (Abschnitt 8 B).
4. Im Code-Tab eine neue Session starten: Repo `space-game`, Branch `main`, Aufgabe eingeben, z. B. „Lies CLAUDE.md und erledige AP-03.“

**Wie der Kontext in die Code-Sessions kommt:** Code-Sessions sehen die Docs dieses claude.ai-Projekts nicht. Ihr Kontext ist das Repo: `CLAUDE.md` wird automatisch geladen, Konzept, Stufe 1, Entscheidungen und Arbeitsweise liegen unter `docs/`. Deshalb werden Projekt-Docs und `docs/` gespiegelt (Leitfaden, Regel 5). Umgekehrt können Chats in diesem Projekt nach der GitHub-Verbindung das Repo klonen, Docs abgleichen und PRs öffnen.

**Arbeitsteilung:**
- **Projekt-Chat = Leitstand:** denken, entscheiden, planen, Docs pflegen.
- **Code-Tab = Werkbank:** eine Session pro Arbeitspaket, Ergebnis ist ein PR.
- Wenn Claude-Code-Projekte (Beta) für den Account freigeschaltet werden, können sie mit Projektanweisungen und Dateien die Rolle eines Leitstands für die Sessions übernehmen.

### 7.0a Claude-Code-Projekt (seit 22.12.2026, E-019)

Jojo schreibt nur noch in das Projektgespräch. Der Koordinator startet pro Aufgabe einen Thread (eine Cloud-Session), der Thread öffnet einen PR und bearbeitet CI-Fehler selbst. Jojo beantwortet Designfragen und testet die App. Gemergt wird automatisch, sobald die CI grün ist (E-022).

Einstellungen: Repo `Johsei/space-game`, Umgebung `spacegame` (Project settings → Environment). Project instructions:

```text
Spacegame: Hard-Sci-Fi-Spiel, Repo Johsei/space-game. Regeln: CLAUDE.md. Stand: docs/STATUS.md. Plan: docs/STUFE-1.md. Konzept: docs/KONZEPT.md. Entscheidungen: docs/ENTSCHEIDUNGEN.md. Lies vor inhaltlichen Antworten die betroffenen Docs.
- Sprich Deutsch.
- Ein Thread pro Arbeitspaket, Branch von main, ein PR pro Thread, Beschreibung nach der PR-Regel in CLAUDE.md.
- Baut ein Arbeitspaket auf einem anderen auf, erst nach dessen Merge starten.
- Fertig heißt: CI grün, Abnahme aus STUFE-1 erfüllt, Docs im selben PR aktualisiert. Bei App-Änderungen den Vorschau-Link nennen.
- Designfragen und alles mit 🧑 nicht selbst entscheiden: fragen, Empfehlung mitliefern, warten.
- Nicht von Hand mergen. Die CI merged PRs von `claude/`-Branches, wenn alle Prüfungen grün sind (E-022). Was Jojo vorher sehen soll, als Entwurf öffnen und im Gespräch fragen.
- Fehlt ein Zugang, Secret oder eine Domain: genau benennen und stoppen, nicht improvisieren.
- Höchstens zwei Threads gleichzeitig. Updates nur, wenn etwas fertig oder blockiert ist.
```

### 7.1 Unterwegs ein Feature bauen lassen (Cloud)

1. Claude-App → Code → Repo `space-game` → z. B. „Lies CLAUDE.md und erledige AP-07.“
2. Die Session arbeitet, pusht einen Branch und öffnet einen PR. Die CI testet, EAS veröffentlicht ein Preview-Update für diesen Branch.
3. Push-Nachricht → PR in der GitHub-App: Diff, Testergebnisse, Link oder QR-Code zum Preview-Update.
4. Spacegame-Dev-App auf dem iPhone öffnen, das Branch-Update laden und testen.
5. Feedback mit Screenshot in die Session schicken → Claude korrigiert → mergen.

### 7.2 Die Aufgabe braucht den Heim-Runner

- Auf dem Heim-Runner (Gaming-PC unter Linux, optional das MacBook im Benutzer „claude“) läuft `claude remote-control --spawn worktree` im Repo-Ordner. Jede Session bekommt ein eigenes Git-Worktree, parallele Aufgaben überschreiben sich nicht.
- Vom Handy: Code-Tab → Session auf dem Heim-Runner. Claude arbeitet mit der lokalen Umgebung und meldet sich per Push, wenn es eine Entscheidung braucht.
- Typische Aufgaben: Godot-Szenarien und Screenshot-Schleife für Shader (Gaming-PC), nur auf dem Mac: nativer iOS-Build lokal (`eas build --local`, schont das Cloud-Kontingent) und Claude testet die App selbst im iOS-Simulator.
- Den Simulator bedient Claude in Sessions der Desktop-App. Desktop-Sessions lassen sich ebenfalls per Remote Control vom Handy steuern. Diese Kombination im Setup einmal ausprobieren.
- Mit Claude-Code-Projekten: „Work locally“ wählen, dann läuft dieser Thread auf dem Heim-Runner. Solche Threads laufen im Auto-Modus, deshalb nur auf einem abgekapselten Rechner (Abschnitt 4.1).

### 7.3 Native Änderung → TestFlight

- Ein Fingerprint des nativen Projekts zeigt, ob sich nativer Code geändert hat (Kern, natives Modul, Widget, Berechtigungen).
- **Keine native Änderung** (der Normalfall): nur ein OTA-Update, in Minuten auf dem Handy.
- **Native Änderung:** Der Workflow baut iOS in der EAS-Cloud und reicht den Build automatisch bei TestFlight ein. Interne Tester bekommen ihn direkt nach Apples Verarbeitung, ohne Beta-Review. TestFlight meldet den neuen Build per Push.

### 7.4 Konzept und Planung

- In Chats im claude.ai-Projekt „Spacegame“: Ideen, Design, Entscheidungen, Arbeitspakete.
- Ergebnisse landen in den Projekt-Docs und, sobald das Repo auf GitHub liegt, als PR in `docs/` (Regeln: `00-Projekt-Leitfaden.md`).

### 7.5 Abends am Rechner

- Spielgefühl, Joystick, Godot-Szenen, Balancing, Designentscheidungen. Claude Code läuft lokal, dieselbe Session lässt sich später per Remote Control am Handy weiterführen.

---

## 8. Einrichtung (einmalig)

**A. GitHub**
- [x] Privates Repo `Johsei/space-game` angelegt, Stand AP-01/02 und Docs gepusht (27.11.2026)
- [x] GitHub mit Claude verbunden, Claude-GitHub-App für das Repo installiert (nötig für private Repos, Auto-Fix und Claude-Code-Projekte)
- [x] CI zuschneiden: Linux bei jedem Push, macOS und Windows nur für PRs auf `main`. Im privaten Repo zählen macOS-Minuten 10-fach und Windows-Minuten 2-fach gegen die 2.000 freien Minuten im Monat. *Erledigt in der ersten Cloud-Session (Schritt B5) am 28.11.2026.*

**B. Cloud-Umgebung „spacegame“** (Anleitung Stand 27.11.2026, geprüft gegen die Doku zu Cloud-Umgebungen)

Fakten aus der Doku:
- Die VM läuft mit Ubuntu 24.04 (x86_64), ca. 4 vCPU, 16 GB RAM und 30 GB Platte. Vorinstalliert sind Rust (rustc, cargo), GCC, Clang, cmake, ninja, Python 3 mit pip, Node 20–22, Docker und `gh`.
- Die Standardliste („Trusted“) enthält schon GitHub, crates.io, `static.rust-lang.org`, `rustup.rs`, PyPI, npm, CocoaPods und `storage.googleapis.com`. Die JPL-Domains und die Expo-Domains fehlen.
- Das Setup-Skript läuft als root, bevor Claude startet. Es muss mit 0 enden, sonst startet die Session nicht. Läuft es in etwa 5 Minuten durch, wird das Dateisystem gecacht. Neu gebaut wird der Cache, wenn sich das Skript oder die erlaubten Domains ändern, sonst nach etwa 7 Tagen.
- Umgebungsvariablen kann jeder lesen, der die Umgebung nutzt. Schlüssel gehören deshalb in ein **Netzwerk-Secret**: Der Proxy hängt sie an Anfragen an die eingetragenen Hosts an, die Session sieht sie nie. Ausnahmen: Anfragen aus dem Setup-Skript bekommen kein Secret, ebenso die öffentlichen Paketquellen (PyPI, npm, `index.crates.io` usw.).
- Für GitHub braucht es weder Token noch Secret, das übernimmt der GitHub-Proxy. Er lässt keine GraphQL-Aufrufe durch, deshalb funktionieren `gh pr` und `gh issue` in der Session nicht. PRs legt Claude mit seinen eingebauten GitHub-Werkzeugen an.

Schritte:
- [x] **B1 Dialog öffnen:** claude.ai/code im Browser öffnen (am Handy geht Safari). Im Startbildschirm für eine neue Session das erste Bedienelement unter dem Eingabefeld antippen (die Umgebungsauswahl), ganz unten **New environment**. Eine bestehende Umgebung bearbeitet man über das Zahnrad in ihrer Zeile.
- [x] **B2 Name und Netzwerk:** Name `spacegame`. **Network access** auf **Custom** stellen, unter **Allowed domains** eine Domain pro Zeile eintragen:
  ```
  ssd.jpl.nasa.gov
  naif.jpl.nasa.gov
  ```
  Haken bei **Also include default list of common package managers** setzen, sonst fehlen crates.io und PyPI. Die Expo-Domains kommen erst mit AP-07 dazu.
- [x] **B3 Umgebungsvariablen:** vorerst keine.
- [x] **B4 Setup-Skript** *(B1–B4 am 28.11.2026 erledigt)*: den Inhalt von `tools/cloud-setup.sh` ins Feld **Setup script** kopieren. Das Skript aktualisiert Rust auf die aktuelle stabile Version und installiert `clippy`, `rustfmt` und die Ziele `wasm32-unknown-unknown`, `aarch64-apple-ios` und `aarch64-apple-ios-sim`. Die iOS-Ziele dienen nur der Compile-Prüfung, gelinkt wird bei EAS oder auf einem Mac. Dazu kommen `numpy` und `spiceypy`. Fehler meldet das Skript als `SETUP WARNING`, ohne den Start zu blockieren. Mit **Add environment** speichern. *Kein emsdk mehr, seit der Rust-Kern beschlossen ist (E-008).*
- [x] **B5 Erste Session** *(28.11.2026 erledigt: Umgebung entspricht dem Setup-Skript, CI zugeschnitten, Golden-Daten eingecheckt; Golden-Test nach Anheben der Toleranzen für Jupiter und Saturn grün, Befund in `STUFE-1.md` AP-02)*: Bevor sie startet, den PR `docs/beschluesse-2026-11-27` mergen, damit die Session die Beschlüsse sieht. Dann im Code-Tab Repo `space-game`, Branch `main` und Umgebung `spacegame` wählen und diesen Auftrag geben:
  > Lies CLAUDE.md. Erledige den Repo-Teil von AP-00 aus docs/STUFE-1.md:
  > 1. Prüfe die Umgebung: `rustup target list --installed`, und ob `https://ssd.jpl.nasa.gov/api/horizons.api` erreichbar ist. Melde Abweichungen von `tools/cloud-setup.sh`.
  > 2. CI zuschneiden: Linux bei jedem Push, macOS und Windows nur bei Pull Requests auf `main`.
  > 3. `python3 tools/fetch_horizons.py` ausführen, `tests/golden/horizons_planets.csv` einchecken, `ctest` grün. Toleranzen nicht still lockern. Schlägt der Golden-Test fehl, berichte die Abweichungen.
  > 4. docs/STUFE-1.md (AP-00, AP-02) und docs/ARBEITSWEISE.md §8 abhaken.
  > 5. PR auf `main` öffnen, geänderte Docs in der Beschreibung nennen.
- [ ] **B6 Abnahme AP-00:** Ist der PR aus B5 gemergt, startet AP-00b als nächste Cloud-Session vom Handy. Für die AP-00-Abnahme zählt AP-03 (Reihenfolge E-014).

**Expo-Zugang (erst mit AP-07):** *Stand AP-07a (28.11.2026): Deployen läuft nur über die CI mit dem GitHub-Secret `EXPO_TOKEN`. In der Session braucht `npx expo install` `EXPO_OFFLINE=1`, weil `api.expo.dev` gesperrt ist.* Bevorzugt baut EAS Workflows direkt aus GitHub (Expo-GitHub-App), dann braucht die Cloud-Umgebung gar keinen Expo-Token. Braucht eine Session doch `eas-cli`, kommt ein Netzwerk-Secret für `api.expo.dev` dazu (Typ Bearer). Dann ist zu testen, ob `eas-cli` ohne sichtbare Variable `EXPO_TOKEN` arbeitet. Die Session sieht den Schlüssel nicht, `eas-cli` prüft aber womöglich, ob die Variable gesetzt ist. Dazu die Expo-Domains in die Allowlist eintragen.

*Der Hinweis vom 14.11. (Sessions ermitteln Abhängigkeiten und Schlüssel selbst und speichern die Umgebung) steht nicht in der Doku vom 27.11. und entfällt. Die Umgebung wird wie oben von Hand angelegt.*

**C. Apple und Expo** 🧑
- [ ] Apple Developer Program (99 €/Jahr), Voraussetzung für TestFlight
- [x] Expo-Konto `joseidev`, EAS-Projekt `spacegame` im Team `joseidevs-team` (Owner in `app/app.json`, Projekt-ID `9d2cfd76-0b5d-4612-aa66-15528dc6e458`, eingetragen in `app/app.json`). Das GitHub-Secret `EXPO_TOKEN` ist hinterlegt. *Erledigt mit AP-07a am 28.11.2026.*
- [x] Web-Vorschau: Der CI-Job `app` (GitHub Actions) exportiert die App und veröffentlicht sie mit `eas deploy` auf EAS Hosting. Bei PRs auf `main` als Vorschau mit Link im PR-Kommentar, bei Push auf `main` als Produktion unter spacegame.expo.app. Die Cloud-Umgebung braucht dafür keinen Expo-Zugang, `api.expo.dev` bleibt gesperrt.
- [ ] Für AP-07b: Profile `development`, `preview`, `production` in `eas.json`, Runtime-Version per Fingerprint, Builds und TestFlight-Einreichung (EAS Workflows oder GitHub Actions).
- [ ] Development-Build einmal über TestFlight aufs iPhone holen

**D. Heim-Runner (erst bei Bedarf, Details in Abschnitt 4.1)**
- [ ] Gaming-PC: Linux als Standard-Boot, eigener Benutzer ohne sudo, Claude Code mit Sandbox, Wake-on-LAN, Remote Control als systemd-Dienst
- [ ] Optional MacBook, nur im Standardbenutzer „claude“: Claude Code (CLI und Desktop-App), Xcode 26.x (die Simulator-Ansicht in Claude Desktop unterstützt Xcode 27 noch nicht), Node, Godot
- [ ] Repo-Ordner einmal interaktiv als vertrauenswürdig bestätigen, dann `claude remote-control --spawn worktree` dauerhaft starten (tmux-Sitzung plus Anmeldeobjekt)
- [ ] In `/config` „Push when actions required“ und „Push when Claude decides“ einschalten
- [ ] Ruhezustand am Netzteil verhindern (Systemeinstellungen → Batterie → Optionen). Mit geschlossenem Deckel nur per `sudo pmset -a disablesleep 1`, zurück mit `0`.

**E. iPhone**
- [ ] Claude-App (Code-Tab), GitHub-App, TestFlight, Spacegame-Dev-Build

**F. Optional**
- [ ] Claude-Code-Projekte nutzen, sobald sie für den Account freigeschaltet sind

**G. Nachtschicht und Labor (neu, nach AP-05b)**
- [ ] Routine „Labor-Langlauf“ (nächtlich), Routine „Docs-Abgleich“ (wöchentlich), Routine „Devlog-Entwurf“ (wöchentlich). Siehe Abschnitt 13.3.

---

## 9. Auswirkungen auf Konzept und Arbeitsplan (beschlossen am 27.11.2026)

*Stand 14.11.2026: Die Punkte sind in das Konzept v2 (§8, §10, §13) und in `Stufe-1-Arbeitspakete.md` eingearbeitet. Am 27.11.2026 von Jojo bestätigt (Konzept §13, E-008, E-010, E-014).*

1. **Companion-Stack:** Expo statt „PWA zuerst“. Betrifft Konzept 8.1 (Tabelle) und 8.6 (MVP: Mit Expo plant das Handy Benachrichtigungen tatsächlich lokal).
2. **Neues AP-00 „Infrastruktur“ vor AP-03:** GitHub, CI-Schnitt, Cloud-Umgebung, Remote Control, Doku-Abgleich zwischen Repo und Projekt. *Abnahme:* AP-03 wird vom Handy als Cloud-Session gestartet und kommt als grüner PR zurück.
3. **AP-06 bleibt** (WASM für Web-Export und Node-Tests). **Neues AP-06b:** Kern als Nitro-Modul für iOS/Android, Determinismus-Vergleich nativ ↔ Nitro. *Mit Rust-Kern ersetzt durch die UniFFI-Anbindung in AP-06.*
4. **AP-07 wird „Companion-App v0 (Expo)“:** gleicher Inhalt, Abnahme über Dev-Build/TestFlight, zusätzlich ein Home-Bildschirm-Widget mit ETA.
5. **Live Activity** für Wende und Ankunft in Stufe 2. Live Activities sind zeitlich auf einige Stunden begrenzt, für Reisen über mehrere Tage ist das Widget zuständig.
6. **Heimrechner:** In Stufe 1 keiner nötig (Ausnahme: Andockprobe AP-11). Bei Bedarf der Gaming-PC unter Linux als Runner, das MacBook nur optional im eigenen Benutzer (aktualisiert am 12.11.2026).

---

## 10. Laufende Kosten

| Posten | Kosten |
|---|---|
| Apple Developer Program | 99 €/Jahr (Pflicht für TestFlight) |
| EAS Free | 0 € – bis zu 15 iOS- und 15 Android-Builds pro Monat in der Warteschlange mit niedriger Priorität, OTA-Updates bis 1.000 aktive Nutzer. Bei Bedarf Starter für 19 $/Monat. |
| GitHub Free | 0 € – 2.000 Linux-Minuten pro Monat für private Repos |
| Strom Heim-Runner | Stufe 1: 0 €. Gaming-PC per Wake-on-LAN nur bei Bedarf, im Dauerbetrieb ca. 15–25 €/Monat. |
| Claude-Abo | Cloud-Sessions ohne Extrakosten, zählen aber auf die Plan-Limits. Routines ebenso. |
| Server (ab AP-08) | Durable Objects sind im kostenlosen Workers-Plan nutzbar, SQLite-Speicher wird seit Januar 2026 abgerechnet. Preise bei AP-08 prüfen. |
| 3D-Generatoren (ab Stufe 2) | Gehostete Dienste im Abo oder offene Modelle auf dem Gaming-PC ohne laufende Kosten |

---

## 11. Grenzen und Risiken

| Risiko | Gegenmaßnahme |
|---|---|
| Plan-Limits bei vielen parallelen Sessions | Arbeitspakete klein halten, Parallelität bewusst einsetzen, Nachtschicht sparsam planen |
| EAS-Free-Warteschlange zu Spitzenzeiten ≥ 90 min, Timeout 45 min | Native Builds selten halten (Fingerprint), lokal auf dem Mac bauen |
| TestFlight-Builds laufen nach 90 Tagen ab, externe Tester brauchen für den ersten Build jeder Version ein Beta-Review (ca. 1 Tag) | Tester des Spaß-Tests als interne Tester ins Team aufnehmen (bis 100) |
| Cloud-VMs pausieren im Leerlauf, bei einem Neuaufbau fehlen ungepushte Änderungen | In CLAUDE.md: Zwischenstände regelmäßig committen und pushen |
| Heim-Runner schläft oder ist offline | Ruhezustand aus, Remote-Control-Server automatisch neu starten. Cloud-Sessions als Rückfallebene. |
| Remote Control: Transkripte liegen bei Anthropic, ausgeführt wird lokal | Keine Secrets im Repo, Worktrees statt Arbeitsordner |
| Hermes-WASM noch nicht verlässlich | Natives Modul als Kern-Anbindung |
| Routines laufen ohne Rückfragen | Nur Aufgaben, die nichts zerstören können: Berichte, Entwürfe, PRs als Entwurf. Kein Mergen. |
| Anbindungen vor Version 1.0 (gdext, UniFFI-Generator) | Versionen festschreiben, Rückfallebene C-Schnittstelle |

---

## 12. Begriffe (iOS- und App-Welt)

| Begriff | Bedeutung |
|---|---|
| **PWA** (Progressive Web App) | Eine Website mit Manifest und Service Worker, die sich wie eine App installieren lässt (Safari → Teilen → Zum Home-Bildschirm). Läuft offline, kommt ohne App Store aus, Updates per Neuladen. Beispiel: die Indian-Spirit-Festival-App. Grenzen auf iOS: keine lokal geplanten Benachrichtigungen, keine Widgets oder Live Activities, Push nur per Server und nur bei installierter Web-App. |
| **React Native** | Framework von Meta. Die App wird in TypeScript/React geschrieben, die Oberfläche besteht aus echten nativen iOS- und Android-Bausteinen. Der JS-Code läuft in der App in der Hermes-Engine. |
| **Expo** | Standard-Werkzeugkasten für React Native: fertige Module (Benachrichtigungen, Widgets, Sensoren …) und automatisch erzeugte native Xcode- und Android-Projekte aus einer Konfiguration. Nativen Code fasst man dadurch selten selbst an. |
| **EAS** (Expo Application Services) | Cloud-Dienste von Expo. **Build:** kompiliert und signiert die iOS-App auf Macs von Expo. **Update:** OTA-Updates. **Submit:** Upload zu App Store Connect und TestFlight. **Workflows:** CI. |
| **Natives Binary vs. JS-Bundle** | Eine Expo-App besteht aus einer signierten nativen Hülle und einem JS-Bundle. Ändert sich nur das Bundle (UI, Logik in TypeScript), reicht ein OTA-Update. Ändert sich die Hülle (neues natives Modul, Sim-Kern, Widget, Berechtigung), braucht es einen neuen Build über TestFlight. |
| **OTA-Update** (Over the Air) | Ein neues JS-Bundle, das die App beim Start nachlädt, ohne App Store und ohne TestFlight. Ist in Minuten auf dem Handy. |
| **Development Build** | Deine eigene Debug-Version der App mit allen nativen Modulen. Einmal installiert, lädt sie neuen JS-Code vom Dev-Server oder von einem EAS-Update-Branch. **Expo Go**, die generische Test-App aus dem App Store, reicht hier nicht, weil der Sim-Kern und `expo-widgets` eigene native Teile sind. |
| **TestFlight** | Apples offizieller Beta-Kanal. Neue Builds kommen per Push in die TestFlight-App auf dem iPhone. Builds sind 90 Tage gültig. |
| **Apple Developer Program** | 99 €/Jahr. Nötig, um Apps für echte Geräte zu signieren und sie über TestFlight und den App Store zu verteilen. |
| **Signieren** | Apple lässt auf dem iPhone nur Apps laufen, die mit einem Zertifikat des Developer-Accounts signiert sind. EAS verwaltet Zertifikate und Profile automatisch. |
| **UniFFI** | Werkzeug von Mozilla, das aus einer annotierten Rust-Bibliothek Anbindungen für andere Sprachen erzeugt. Mit `uniffi-bindgen-react-native` entstehen ein Turbo-Modul für React Native und eine WASM-Anbindung fürs Web. |
| **Turbo-Modul** | Die aktuelle Art, nativen Code in React Native einzubinden. Aufrufe gehen direkt über die JS-Schnittstelle der Engine, ohne Umweg über eine Nachrichtenbrücke. |
| **Routine** | Eine gespeicherte Claude-Code-Aufgabe (Auftrag, Repo, Umgebung), die in der Cloud nach Zeitplan oder auf ein Ereignis hin läuft. |
| **MCP** (Model Context Protocol) | Standard, über den ein KI-Agent Werkzeuge anderer Programme bedient, etwa einen laufenden Godot-Editor oder Blender. |

---

## 13. KI-gestützte Entwicklung v2 (14.11.2026)

Ergänzt Konzept §9. Dort stehen Grundsätze und Übersicht, hier die praktische Umsetzung.

### 13.1 Vier Orte

| Ort | Wer | Was | Ergebnis |
|---|---|---|---|
| **Leitstand** | Jojo und Claude im Projekt-Chat | Denken, entscheiden, Arbeitspakete schneiden, Docs pflegen | Aktualisierte Docs, ein klar formuliertes AP |
| **Werkbank** | Claude Code in Cloud-Sessions, bei Bedarf auf dem Heim-Runner | Ein AP pro Session | Pull Request mit grüner CI |
| **Labor** | CI | Tests, Zeitraffer-Läufe, Linter, Screenshots | Bericht im Pull Request |
| **Nachtschicht** | Routines | Wiederkehrendes ohne Anstoß | Bericht oder Entwurfs-PR am Morgen |

### 13.2 Vier Prüfschleifen in der Praxis

| Schleife | Wo sie läuft | Was im PR steht |
|---|---|---|
| **Logik** | Cloud-Session und CI | Testergebnis, Abweichung zu Golden-Daten, Vergleich nativ ↔ WASM |
| **Zeit** | CI (Kurzlauf), Nachtschicht (Langlauf) | Tabelle aus dem Zeitraffer-Labor: Ereignisse pro Tag, Leerlauf, Benachrichtigungen, sichere Ausgänge. Abweichung zum letzten Stand. |
| **Bild** | App: Web-Export mit Screenshots in der Cloud. Client: Heim-Runner mit GPU. | Vorher-Nachher-Bilder, Abweichung zu Referenzbildern |
| **Inhalt** | CI | Ergebnis des Ereignis-Linters, auf Wunsch Persona-Lektorat |

Für Godot gibt es mehrere MCP-Brücken, über die ein Agent den laufenden Editor sieht, Szenen bearbeitet und das Spiel startet (z. B. godot-ai, Beckett, godot-mcp). Auswahl bei AP-11 treffen. Sie laufen auf dem Heim-Runner, nicht in der Cloud. Zu prüfen: ob Godot in Cloud-Sessions mit Software-Rendering für einfache Screenshots reicht.

### 13.3 Nachtschicht: sinnvolle Routines

| Routine | Takt | Auftrag | Ergebnis |
|---|---|---|---|
| **Labor-Langlauf** | nächtlich | Zeitraffer-Labor mit großem Seed-Umfang, Vergleich mit dem Vortag | Bericht, bei Auffälligkeit ein Issue |
| **Docs-Abgleich** | wöchentlich | `docs/` im Repo gegen den Stand der Projekt-Docs prüfen, Widersprüche zwischen Konzeptzahlen und Tests suchen | Entwurfs-PR oder Liste offener Punkte |
| **Devlog-Entwurf** | wöchentlich | Gemergte PRs der Woche in verständlicher Sprache zusammenfassen | Entwurf zur Freigabe durch Jojo |
| **Abhängigkeiten** | monatlich | Neue Versionen von Godot, Expo, gdext, UniFFI prüfen, Änderungsnotizen lesen | Bericht mit Empfehlung, kein automatisches Update |
| **Himmelskalender** | monatlich | Kommende Himmelsereignisse und Weltraumwetter-Datenquellen prüfen | Aktualisierte Tabelle für Konzept 4.8 |

Regeln: Routines mergen nie selbst und öffnen PRs nur als Entwurf, damit die automatische Zusammenführung (E-022) nicht greift. Sie laufen ohne Rückfragen, deshalb nur Aufgaben mit Bericht oder Entwurf als Ergebnis.

### 13.4 Das Repo für Agenten einrichten

- **`CLAUDE.md`** bleibt der Einstieg. Sie nennt die Prüfschleifen und die Definition of Done.
- **Skills** unter `.claude/skills/`: „neues Ereignis anlegen“, „neues Kern-Modul anlegen“, „Ephemeriden bauen“, „Labor-Szenario schreiben“, „Instrument hinzufügen“. Ein Skill beschreibt Schritte, Dateien und Abnahme.
- **Hooks:** Formatierung und schnelle Tests laufen automatisch, bevor eine Session ihr Ergebnis abgibt.
- **Verträge zuerst:** Ändert ein AP die Schnittstelle des Kerns, kommt zuerst ein kleiner PR nur mit der Schnittstelle. Danach können Sessions für Kern, App und Client parallel arbeiten.
- **Inhalte als Daten** unter `content/` mit Schema. Balancing-Werte in Dateien, nicht im Code.
- **Review durch ein zweites Paar Augen:** Vor dem Merge ein eigener Review-Lauf, der die Entstehung nicht gesehen hat. Bei Kernänderungen Pflicht.

### 13.5 Asset-Pipeline

| Schritt | Werkzeug | Prüfung |
|---|---|---|
| Vorgabe | Kurzbeschreibung mit Maßen, Polygonbudget, Texturgröße | Jojo |
| Erzeugen | Gehostete 3D-Generatoren (Stand 2026 u. a. Meshy, Tripo, Rodin) oder offene Modelle wie TRELLIS.2 (MIT-Lizenz) auf dem Gaming-PC | Sichtprüfung |
| Nacharbeit | Blender per Skript oder MCP: Maßstab, Drehpunkt, Kollision, Detailstufen | Skript-Checks |
| Import | glTF nach Godot | Screenshot-Schleife |
| Kulisse | NASA-Texturen, Höhendaten, Sternkarte, per `tools/` aufbereitet | Lizenz notiert |

Das Cockpit bleibt Handarbeit (Kit oder beauftragter Artist).

### 13.6 Messen statt raten

- Die Test-App erfasst freiwillig und sparsam: App-Öffnungen mit und ohne Benachrichtigung, gelesene Morgenberichte, getroffene Entscheidungen. Das sind die Zahlen zu Erfolgskriterium 2.
- Dieselben Kennzahlen liefert das Labor für Bots. Der Vergleich Bot gegen Mensch zeigt, wo das Labor danebenliegt.

### 13.7 Reihenfolge der Einführung

1. Mit AP-00: Repo, CI, Cloud-Umgebung, `CLAUDE.md` mit Definition of Done.
2. Mit AP-05b: Zeitraffer-Labor, danach Routine „Labor-Langlauf“.
3. Mit AP-09b: Ereignis-Linter.
4. Mit AP-11: Screenshot-Schleife und MCP-Brücke auf dem Heim-Runner.
5. Ab Stufe 2: Asset-Pipeline, Devlog-Routine.

---

## Quellen
- Claude Code – Bash-Sandbox: https://code.claude.com/docs/en/sandboxing
- Claude Code – Isolationsvarianten im Vergleich: https://code.claude.com/docs/en/sandbox-environments
- Claude Code – Mobile und Code-Tab: https://code.claude.com/docs/en/mobile
- Claude Code – Remote Control: https://code.claude.com/docs/en/remote-control
- Claude Code – Cloud-Sessions: https://code.claude.com/docs/en/claude-code-on-the-web
- Claude Code – Cloud-Umgebungen (Netzwerk, Tools, Ressourcen): https://code.claude.com/docs/en/cloud-environments
- Claude Code – Projekte (Beta): https://code.claude.com/docs/en/claude-projects
- Claude Code – Plattformen und Arbeiten von unterwegs: https://code.claude.com/docs/en/platforms
- Claude Code – Channels: https://code.claude.com/docs/en/channels
- Claude Code Desktop – iOS-Simulator: https://code.claude.com/docs/en/desktop-ios-simulator
- Claude Code – Routines: https://code.claude.com/docs/en/routines.md
- Claude Code – Änderungsprotokoll: https://code.claude.com/docs/en/changelog
- Dispatch: https://support.claude.com/en/articles/13947068
- Expo-Preise: https://expo.dev/pricing
- Expo SDK 58: https://expo.dev/changelog/sdk-58
- Expo Widgets und Live Activities (SDK 56 stabil): https://expo.dev/blog/ios-widgets-and-live-activities-in-expo
- Nitro Modules: https://nitro.margelo.com/docs/how-to-build-a-nitro-module
- UniFFI für React Native: https://jhugman.github.io/uniffi-bindgen-react-native
- godot-rust, Entwicklungsstand März 2026: https://godot-rust.github.io
- Godot 4.7: https://godotengine.org/releases/4.7/
- React Native WebGPU: https://github.com/wcandillon/react-native-webgpu
- React Native 0.84 (Hermes V1): https://reactnative.dev/blog/2026/02/11/react-native-0.84
- Cloudflare Durable Objects: https://developers.cloudflare.com/durable-objects/
- Xcode Cloud (25 h/Monat inklusive): https://developer.apple.com/xcode-cloud/get-started
- GitHub-Actions-Abrechnung: https://docs.github.com/en/billing/managing-billing-for-github-actions/about-billing-for-github-actions
- iOS-Web-Push, Grenzen von PWAs: https://developer.apple.com/forums/thread/735402
- Apple behält Home-Bildschirm-Web-Apps in der EU: https://www.engadget.com/apple-backtracks-on-plans-to-get-rid-of-web-apps-on-iphones-in-the-eu-195232177.html
