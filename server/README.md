# Server

Dünne Hülle um die Räume des Mehrspielers, auf Cloudflare Workers mit Durable Objects (E-041). Sie nimmt Verbindungen an, gibt den Takt und speichert. Spielregeln stehen im Kern, nie hier. Der Raum selbst ist Rust (`net/`, E-043) und kommt als dasselbe WASM-Paket wie in der App hierher, damit beide Seiten dieselbe Fassung haben. Ist der letzte Spieler weg, bleibt die Uhr stehen, und Cloudflare vergisst den Raum.

| | Adresse | veröffentlicht |
|---|---|---|
| Produktion | `spacegame.lichtminuten-gamy.workers.dev` | bei jedem Merge auf `main` |
| Vorschau | `spacegame-preview.lichtminuten-gamy.workers.dev` | bei jedem PR (eine gemeinsame, der letzte gewinnt) |

`/health` antwortet mit der Fassung, `/room/CODE` ist der WebSocket eines Raums, `/trial/TAG` die Bestenliste der Aufgabe des Tages (E-046; Tag = Tage seit 1.1.1970). Ein Flug kommt als Liste von Eingaben, der Kern fliegt sie nach.

Vorher einmal `tools/dev/wasm.sh`, das legt das WASM-Paket nach `src/generated/`. Getestet und gemessen wird mit dem Spieler ohne Bildschirm aus `phone.ts`, das ist derselbe Client wie in der App.

```bash
npm ci && npm run typecheck && npm test   # läuft hier in der echten Laufzeit von Cloudflare, ohne Konto
npm run measure -- wss://spacegame.lichtminuten-gamy.workers.dev 20
```
