---
paths:
  - "server/**"
  - "net/**"
---

# Server und Netzlogik

- Spielregeln und Physik gehören in den Kern. Der Server bleibt eine austauschbare Hülle (E-041).
- Veröffentlichen kann nur die CI, dort liegen `CLOUDFLARE_API_TOKEN` und `CLOUDFLARE_ACCOUNT_ID`. In der Cloud-Umgebung sind beide Adressen und `developers.cloudflare.com` freigegeben, `api.cloudflare.com` nicht. Doku-Seiten gibt es als Text unter `<seite>/index.md`.
- Raumcodes enthalten kein O, 0, I und 1, auch in Tests.
- Ein Durable Object, dessen Klasse umbenannt oder gelöscht wird, braucht einen neuen Eintrag in `migrations`, in beiden Umgebungen von `wrangler.jsonc`.
- Nach einer Veröffentlichung läuft ein Raum mit Spielern bis zu fünf Minuten auf dem alten Stand weiter, dann trennt Cloudflare alle Verbindungen. Handys müssen von selbst wieder beitreten.
- Der Gratis-Plan kostet nie etwas: Ist das Tageskontingent verbraucht, antworten die Räume bis 0 Uhr UTC mit Fehlern.
- Nach Änderungen an `core/`, `net/` oder `bindings/` erst `tools/dev/wasm.sh`, sonst prüft `npm test` im Server die alte Fassung.
- Mit neuem `compatibility_date` liefert `message` einen `Blob`, wenn `binaryType` nicht gesetzt ist.
- **Aufgabe des Tages** (`net/src/trial.rs`): Auf dem Band steht nur `sortie::Input`. Alles andere, was den Flug ändert, muss in der Aufgabe gesperrt sein (`Sortie::after`), sonst rechnet der Server etwas anderes aus.
- **Vorhersage** (`net/src/client.rs`): Nur das eigene Schiff geht mit vollen Zahlen über die Leitung. Bekommt `combat::Craft` oder `sortie::Flight` ein Feld, das den Flug beeinflusst, gehört es in `write_own` und `read_own`; sonst schlägt `both_sides_calculate_the_same_to_the_last_bit` an.
- Orte immer gegen das eigene Schiff oder die Station senden: Ein Schritt mehr oder weniger sind bei 7,7 km/s schon 128 m.
- **Universum** (`src/universe.ts`, E-051): Jede geschriebene Zeile zählt gegen 100.000 am Tag, auch ein `setAlarm`. Was wann gespeichert wird, sagt Rust (`Host::saves`), der Server fragt nur. `allowUnconfirmed: true`, sonst wartet jede Nachricht auf die Festplatte.
- Seiten, die nur etwas anzeigen, fragen mit `GET` und halten keine Verbindung: Eine offene Verbindung hält das Universum wach und verbraucht das Tageskontingent.
- Erste Prüfung: `cargo test -p sim-net` (unter einer Sekunde).
- **Verlassene Schiffe docken von selbst:** Nahe einer Station übernimmt nach drei Sekunden Stille der Bordcomputer und ist aus 40 m in etwa einer Minute wieder am Liegeplatz. Tests, die ein Schiff vor Carillon zurücklassen, müssen gleich danach nachsehen.
- **Messwerte (`src/lab.ts`, E-058):** Alles, was dort ankommt, lesen später Agenten. Deshalb nur Zahlen und kurze Wörter ohne Leerzeichen (`plain`), nie freien Text zulassen.
- **Lichtlaufzeit kommt noch (E-073, AP-81).** Neue Nachrichten im Netz bekommen Ort und Zeit ihrer Entstehung mit, und ein Handy bekommt nur, was sein Schiff schon wissen kann.
