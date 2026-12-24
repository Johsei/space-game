---
paths:
  - "app/**"
---

# Companion-App

- Die App spricht den Kern nur über `app/src/core` an und rechnet keine Physik. Der Kern liefert Zahlen, die App formatiert auf Deutsch (`src/format.ts`, `src/flight/words.ts`).
- Browser behalten Dateien aus `public/`. Ändert sich dort eine, braucht sie einen neuen Namen (der Kern trägt deshalb seine Prüfsumme im Namen), sonst trifft neuer Code auf alte Daten.
- `src/core/generated` und `public/sim_ffi.<hash>.wasm` sind erzeugt. Nach Änderungen am Kern `tools/dev/wasm.sh`, sonst testet die App den alten Kern.
- Abhängigkeiten mit `EXPO_OFFLINE=1 npx expo install <paket>` (`api.expo.dev` ist gesperrt). Deployen kann nur die CI.
- Zwei Schiff-Achsen: Der Kern hat die Nase auf x, das 3D-Modell auf y (`MODEL_TURN` in `probe3d/stage.ts`).
- Flugseiten teilen sich `components/flight-deck.tsx`. Was der Übungsflug und ein Raum verschieden machen, gehört in `flight/sortie.ts` und `online/session.ts`, nicht in Bild oder Anzeigen.
- Eine leere Eingabe ist kein Stillstand: Mit Steuerung „Assistent“ fliegt das Schiff dann mit Reisetempo. Stillhalten heißt `halt` mit direkter Steuerung. Der Knopf „Stopp“ ist `stop`: Er wird gedrückt, nicht gehalten, siehe `Inputs`.
- **Auf `pointerup` ist kein Verlass:** Browser auf dem Handy verschlucken es. Neue Bedienelemente nehmen `useFinger` in `touch-controls.web.tsx`, nie eigene Pointer-Handler.
- Der Einstieg (`flight/lesson.ts`) nennt Knöpfe und Tasten beim Namen. Wer an der Steuerung etwas umbenennt oder verschiebt, passt die Texte an.
- **Aussehen nach `docs/GESTALTUNG.md`** (E-053): Flächen und Tasten bekommen ihre Form mit `frame(LOOKS.…)` aus `components/frame.ts`, nie mit eigenem `borderRadius` und Hintergrund. Der nächste Schritt ist `main`, Eingeschaltetes `active`. Neue Tasten im Flug haben `icon` und `label`: Das Label erscheint, wenn Namen gewünscht sind (`Named`).
- **Symbole nur aus `components/icon.tsx`** (E-051): flach, ein Strich, 24er-Raster. Nie Emojis oder Zeichen aus der Schrift des Geräts, sie sehen auf jedem Handy anders aus. Neue kommen dort dazu.
- **Neue oder umbenannte Seite:** `EXPO_OFFLINE=1 npx expo customize tsconfig.json` in `app/`, sonst kennt `tsc` die Adresse nicht. Jede Seite braucht einen Eintrag in `_layout.tsx`. Seiten bleiben nach dem Verlassen bestehen: Wer etwas bewegt oder fragt, hört mit `useFocusEffect` auf.
- Was in der Adresse hinter `#` steht, hält der Router in den Parametern unter dem Namen `#` und schreibt es von dort zurück. Entfernen: `router.setParams({ "#": undefined })`.
- Neue Einstellungen brauchen eine Vorgabe in `DEFAULT_SETUP`; gespeicherte alte Stände werden darüber ergänzt.

## 3D-Bild (`src/probe3d`)

- **Schiffsklassen:** Alles, was vom Schiff abhängt (Triebwerke, Düsen, Wunden, Kameraabstand), steht in `ShipLook` (`probe3d/ships.ts`). `Stage.dress` zieht dem eigenen Schiff eine Klasse an, `Fleet` den anderen. Nie Maße der Kestrel fest eintragen.
- **Modelle** baut `Kit`. `new Kit(true)` nimmt grobe Rundungen, `build(…, fine)` legt Kleinteile in eigene Netze, die `detail()` in der Ferne ausblendet. `node tools/dev/model.mjs heron,ferry three` zeigt ein Modell allein, `app/test/models.test.ts` prüft Maße und Docks gegen den Kern.
- **Ohne Grafikkarte** dauert ein Bild an Carillon hier über eine Sekunde, und der Flug wartet darauf. `room.mjs` zeichnet deshalb nur, wo ein Bild gebraucht wird (`draw`). Alle Test-Handys teilen sich einen Grafikprozess: Karten, die niemand ansieht, hält `still` an, und `dark` vor dem Einsteigen erspart die ersten Bilder. Lädt ein Handy, kann das andere Sekunden stehen, dann übernimmt auf dem Server sein Bordcomputer: erst alle an Bord, dann fliegen. Nachstellen lässt sich die kleine CI-Maschine mit `taskset -c 0,1`. An einer Station starten Tests rückwärts, nach vorn hält der Kollisionsschutz fest.
- **Tippen im Test:** Chrome gibt einen Finger bis etwa 10 Pixel neben einer Taste der Taste, obwohl `elementFromPoint` das Bild nennt. Wer ins Bild tippt, hält 30 Pixel Abstand (`marks` in `flight.mjs`).
- `View` (Renderer, Nachbearbeitung) → `Stage` (Schiff, Erde, Licht) → `CombatRenderer` → `SortieRenderer`. Markierungen und Hologramm liegen auf einer 2D-Zeichenfläche darüber.
- **Brücke (`probe3d/bridge`, E-050):** eine eigene Szene in Metern (x Steuerbord, y oben, Bug −z), die `setInner` nach ihrer Deckung (Alpha) über das Bild von draußen legt. Alles darin muss Alpha 1 schreiben oder es in Ruhe lassen, sonst scheint das Weltall durch: Licht nimmt `ADDED` (`normals.ts`), weiche Ränder (Haare) werden nach allem Festen gezeichnet. Die Zahl der Lampen bleibt gleich, sonst werden alle Materialien neu übersetzt.
- **Räume ansehen:** `node tools/dev/bridge.mjs heron seat,left,back` (15 s, ohne Spiel), im Flug `flight.mjs --setup '{"view":"bridge"}' …`. Hologramm und Hauptanzeige liegen 8° und 25° unter der Geradeausrichtung, der Bug liegt bei 0°: Dort darf kein Fensterholm sein. `app/test/bridge.test.ts` prüft das mit Strahlen.
- **Menschen (`probe3d/people`):** ansehen mit `node tools/dev/people.mjs f1,m1 face,seat`, neu erzeugen mit `tools/make_people.py` (Kopf der Datei). In den Aufnahmen sitzen alle an einem Tisch, den es hier nicht gibt: Hände brauchen immer ein Ziel (`places.ts`). `boundingSphere` nie von three.js berechnen lassen, sie gälte für die Ruhepose.
- **Verlorene Grafik:** Der Grafikchip kann ein Bild jederzeit fallen lassen (wenig Speicher, abgestürzter Treiber). `requestAnimationFrame` läuft dann weiter, das Bild steht. three.js schweigt dazu, wenn der Grund „destroyed“ heißt, und genau das meldet Chromium. `View.lose` merkt es, `useQuality` baut das Bild neu (`picture` ist der `key` jeder Bildkomponente, `lost` gehört an ihr `onLost`). Prüfung: `flight.mjs … chip`.
- **Prüf-Browser:** `launch()` in `browser.mjs` probiert, mit welchen Schaltern dieses Chromium wirklich zeichnet. Hier im Container ist es ein angepasstes; das unveränderte, das die CI nimmt, startet man mit `CHROMIUM_HEADLESS_SHELL=playwright`.
- **Grafikstufe:** Seiten nehmen `useQuality(fliegt gerade)`, nie die Einstellung selbst. Ohne Wahl des Spielers geht es bei Überlast von selbst eine Stufe tiefer, mitten im Flug nur, wenn sonst niemand mehr lenken könnte (unter zehn Bildern pro Sekunde). `phone()` in `browser.mjs` stellt für Tests immer eine feste Stufe ein. Ein Handy im Stromsparmodus zeigt höchstens 30 Bilder: `AdaptiveScale` erkennt das daran, dass weniger Pixel nichts sparen.
- **Räume vorbereiten:** Was erst später sichtbar wird, zeichnet `Stage.rehearse` nach und nach unsichtbar mit. `renderer.compileAsync` scheitert hier an der Tiefe.
- Gas, Rauch, Explosionen: `docs/GRAFIK-EFFEKTE.md` lesen, `Plumes` und `Glows` wiederverwenden, neues Gas in `Stage.gases` eintragen.
- Der Szenendurchgang schreibt auch Normalen für die Kontaktschatten (`probe3d/normals.ts`). Jedes Material aus Licht, Gas oder Glas braucht `mrtNode: KEEP_NORMALS`, sonst wird schwarz, was dahinter liegt. three.js mischt Normalen nur, weil `sceneOutputs` es verlangt; von sich aus überschreibt es sie. Prüfung: `flight.mjs --graphics high … gas`.
- Text ist überall unmarkierbar (`public/index.html`), Ausnahme: `selectable` und Eingabefelder.
- **Immer ansehen:** `cd app && npx expo export -p web`, dann `node tools/dev/flight.mjs …` (Hochformat und `--size 760x350`). Ohne Grafikkarte dauert ein Bild eine halbe Sekunde, nie zwei Läufe zugleich. Zwei Spieler: `node tools/dev/room.mjs --shots`, Startseite und Universum: `node tools/dev/universe.mjs --shots`, beide auf `phones.mjs`.
- **Karte im Flug (E-052):** `flight/chart.ts` dreht den Stand des Flugs in die Achsen der Karte, `scene3d/chart-lines.ts` malt Ebene, Bahnen und Zeichen. Solange sie offen ist, ruht das Bild des Flugs (`resting` in `stage.ts`): Was je Bild zu tun ist, gehört in `rest` oder `onFrame`, sonst bleibt es stehen. Prüfung: `flight.mjs … map`.
- **Markierungen (AP-38):** Zeichen, Balken und Farben stehen nur in `flight/signs.ts`, für Bild und Karte gemeinsam. Worte im Bild schreibt `words()` in `combat/hud.ts`: mit dunklem Rand, im Bild und neben dem Hologramm statt darunter. Ob etwas gefährlich ist, sagt der Kern (`Passing.danger`), die App blendet es höchstens aus. Was gewählt ist, steht in `Flight.picked`. Prüfung: `flight.mjs … marks`.
- **Langer Druck** nur über `PressArea` oder `onceHeld` (`flight/fingers.ts`): Dauert ein Bild länger als der Druck, wartet das Ende der Berührung dahinter, und aus Tippen würde Halten.
- **Karte (`src/scene3d`):** zeichnet mit dem einfachen `three` (WebGL), der Flug mit `three/webgpu`. Modelle (`Kit`, `ships.ts`) importieren deshalb nur aus `three` und laufen in beiden. Stoffe und Licht der Karte stehen in `crafts.ts`.
