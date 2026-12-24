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
- Neue Einstellungen brauchen eine Vorgabe in `DEFAULT_SETUP`; gespeicherte alte Stände werden darüber ergänzt.

## 3D-Bild (`src/probe3d`)

- **Schiffsklassen:** Alles, was vom Schiff abhängt (Triebwerke, Düsen, Wunden, Kameraabstand), steht in `ShipLook` (`probe3d/ships.ts`). `Stage.dress` zieht dem eigenen Schiff eine Klasse an, `Fleet` den anderen. Nie Maße der Kestrel fest eintragen.
- **Modelle** baut `Kit`. `new Kit(true)` nimmt grobe Rundungen, `build(…, fine)` legt Kleinteile in eigene Netze, die `detail()` in der Ferne ausblendet. `node tools/dev/model.mjs heron,ferry three` zeigt ein Modell allein, `app/test/models.test.ts` prüft Maße und Docks gegen den Kern.
- **Ohne Grafikkarte** dauert ein Bild an Carillon hier über eine Sekunde, und der Flug wartet darauf. `room.mjs` zeichnet deshalb nur, wo ein Bild gebraucht wird (`draw`). An einer Station starten Tests rückwärts, nach vorn hält der Kollisionsschutz fest.
- `View` (Renderer, Nachbearbeitung) → `Stage` (Schiff, Erde, Licht) → `CombatRenderer` → `SortieRenderer`. Markierungen und Hologramm liegen auf einer 2D-Zeichenfläche darüber.
- Gas, Rauch, Explosionen: `docs/GRAFIK-EFFEKTE.md` lesen, `Plumes` und `Glows` wiederverwenden, neues Gas in `Stage.gases` eintragen.
- Der Szenendurchgang schreibt auch Normalen für die Kontaktschatten (`probe3d/normals.ts`). Jedes Material aus Licht, Gas oder Glas braucht `mrtNode: KEEP_NORMALS`, sonst wird schwarz, was dahinter liegt. three.js mischt Normalen nur, weil `sceneOutputs` es verlangt; von sich aus überschreibt es sie. Prüfung: `flight.mjs --graphics high … gas`.
- Text ist überall unmarkierbar (`public/index.html`), Ausnahme: `selectable` und Eingabefelder.
- **Immer ansehen:** `cd app && npx expo export -p web`, dann `node tools/dev/flight.mjs …` (Hochformat und `--size 760x350`). Ohne Grafikkarte dauert ein Bild eine halbe Sekunde, nie zwei Läufe zugleich. Zwei Spieler: `node tools/dev/room.mjs --shots`.
