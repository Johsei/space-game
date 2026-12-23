---
paths:
  - "server/**"
---

# Server

- Spielregeln und Physik gehören in den Kern. Der Server bleibt eine austauschbare Hülle (E-041).
- Veröffentlichen kann nur die CI, dort liegen `CLOUDFLARE_API_TOKEN` und `CLOUDFLARE_ACCOUNT_ID`. In der Cloud-Umgebung sind beide Adressen und `developers.cloudflare.com` freigegeben, `api.cloudflare.com` nicht. Doku-Seiten gibt es als Text unter `<seite>/index.md`.
- Raumcodes enthalten kein O, 0, I und 1, auch in Tests.
- Ein Durable Object, dessen Klasse umbenannt oder gelöscht wird, braucht einen neuen Eintrag in `migrations`, in beiden Umgebungen von `wrangler.jsonc`.
- Nach einer Veröffentlichung läuft ein Raum mit Spielern bis zu fünf Minuten auf dem alten Stand weiter, dann trennt Cloudflare alle Verbindungen. Handys müssen von selbst wieder beitreten.
- Der Gratis-Plan kostet nie etwas: Ist das Tageskontingent verbraucht, antworten die Räume bis 0 Uhr UTC mit Fehlern.
