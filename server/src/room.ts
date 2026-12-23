import { DurableObject } from "cloudflare:workers";

/** Milliseconds between two packets to the players. */
const TICK = 50;
/** Most players in one room. */
const SEATS = 8;
/** Longest message taken from a player, bytes. */
const LONGEST = 1024;
/** A connection that has said nothing for this long is closed, ms: an open room costs quota. */
const SILENCE = 30_000;

/**
 * One room: holds the connections and keeps time. For now it only counts ticks and echoes
 * messages, to measure the real network. The world in it follows with AP-27.
 *
 * Plain `accept()` instead of the hibernation API: with a running clock the object cannot
 * hibernate anyway. Without players the clock stops and the object goes to sleep.
 */
export class Room extends DurableObject {
  private heard = new Map<WebSocket, number>();
  private clock: ReturnType<typeof setInterval> | null = null;
  private tick = 0;

  override fetch(): Response {
    if (this.heard.size >= SEATS) return new Response("Room is full", { status: 503 });
    const { 0: theirs, 1: ours } = new WebSocketPair();
    ours.accept();
    this.heard.set(ours, Date.now());
    ours.addEventListener("message", ({ data }) => {
      const length = typeof data === "string" ? data.length : (data as ArrayBuffer).byteLength;
      if (length > LONGEST) return this.leave(ours, 1009, "message too long");
      this.heard.set(ours, Date.now());
      ours.send(data);
    });
    ours.addEventListener("close", () => this.leave(ours));
    ours.addEventListener("error", () => this.leave(ours));
    this.clock ??= setInterval(() => this.turn(), TICK);
    return new Response(null, { status: 101, webSocket: theirs });
  }

  private turn(): void {
    const packet = new Uint8Array(4);
    new DataView(packet.buffer).setUint32(0, this.tick++);
    const now = Date.now();
    for (const [socket, last] of this.heard) {
      if (now - last > SILENCE) this.leave(socket, 1001, "silent");
      else socket.send(packet);
    }
  }

  private leave(socket: WebSocket, code = 1000, why = ""): void {
    if (!this.heard.delete(socket)) return;
    try {
      socket.close(code, why);
    } catch {
      // Closed already.
    }
    if (this.heard.size === 0) {
      clearInterval(this.clock);
      this.clock = null;
    }
  }
}
