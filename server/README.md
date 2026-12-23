# Server

Dünne Hülle um die Räume des Mehrspielers, auf Cloudflare Workers mit Durable Objects (E-041). Sie nimmt Verbindungen an, gibt den Takt und speichert. Spielregeln stehen im Kern, nie hier. Im Moment zählt ein Raum nur Takte und schickt Nachrichten zurück, damit sich das Netz messen lässt. Die Welt kommt mit AP-27 hinein.

| | Adresse | veröffentlicht |
|---|---|---|
| Produktion | `spacegame.lichtminuten-gamy.workers.dev` | bei jedem Merge auf `main` |
| Vorschau | `spacegame-preview.lichtminuten-gamy.workers.dev` | bei jedem PR (eine gemeinsame, der letzte gewinnt) |

`/health` antwortet, `/room/CODE` ist der WebSocket eines Raums.

```bash
npm ci && npm run typecheck && npm test   # läuft hier in der echten Laufzeit von Cloudflare, ohne Konto
npm run measure -- wss://spacegame.lichtminuten-gamy.workers.dev 20
```
