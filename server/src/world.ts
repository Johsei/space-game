import { DurableObject } from "cloudflare:workers";
import { type Host, ROOM } from "./core";

/** Longest message taken from a player, bytes. */
const LONGEST = 4096;
/** A connection that has said nothing for this long is closed, ms: an open room costs quota. */
const SILENCE = 30_000;
/** Missed ticks are made up for, but not more than this many at once. */
const MOST_TICKS = 5;

interface Line {
  id: number;
  heard: number;
}

/**
 * A world with players in it: holds the connections and keeps time. What happens there, its rules
 * and all messages are Rust (`net/`, E-043).
 *
 * Plain `accept()` instead of the hibernation API: with a running clock the object cannot
 * hibernate anyway. Without players the clock stops and the object goes to sleep.
 */
export abstract class World extends DurableObject {
  private readonly lines = new Map<WebSocket, Line>();
  private host: Host | null = null;
  private clock: ReturnType<typeof setInterval> | null = null;
  private next = 0;
  private count = 0;

  /** The world for the first player to come in. */
  protected abstract open(): Host;
  /** The world has gone on. */
  protected keep(_host: Host): void {}
  /** The last player has left. Answers whether the world stays in memory. */
  protected abstract close(host: Host): boolean;

  /** The names of those who are there. */
  protected present(): string[] {
    return this.host?.present() ?? [];
  }

  override fetch(_request: Request): Response {
    // Somebody whose connection broke may be back before the old one is noticed.
    if (this.lines.size >= 2 * ROOM.seats) return new Response("Room is full", { status: 503 });
    const { 0: theirs, 1: ours } = new WebSocketPair();
    // Since 2026 Cloudflare hands out blobs unless told otherwise.
    ours.binaryType = "arraybuffer";
    ours.accept();
    this.host ??= this.open();
    const line = { id: ++this.count, heard: Date.now() };
    this.lines.set(ours, line);
    ours.addEventListener("message", ({ data }) => {
      if (typeof data === "string" || !this.lines.has(ours)) return this.leave(ours, 1003, "bytes only");
      const bytes = data as ArrayBuffer;
      if (bytes.byteLength > LONGEST) return this.leave(ours, 1009, "message too long");
      line.heard = Date.now();
      const sense = this.host!.receive(line.id, bytes);
      this.post();
      if (!sense) this.leave(ours, 1008, "not understood");
    });
    ours.addEventListener("close", () => this.leave(ours));
    ours.addEventListener("error", () => this.leave(ours));
    if (!this.clock) {
      this.next = Date.now();
      this.clock = setInterval(() => this.turn(), ROOM.tickMs);
    }
    return new Response(null, { status: 101, webSocket: theirs });
  }

  private turn(): void {
    const now = Date.now();
    if (now - this.next > MOST_TICKS * ROOM.tickMs) this.next = now;
    // Timers are uneven; the world is not.
    while (this.next <= now && this.host) {
      this.next += ROOM.tickMs;
      this.host.tick();
      this.keep(this.host);
      this.post();
    }
    for (const [socket, line] of this.lines) if (now - line.heard > SILENCE) this.leave(socket, 1001, "silent");
  }

  /** Sends what the host has written. */
  private post(): void {
    const letters = this.host?.letters() ?? [];
    if (!letters.length) return;
    const sockets = new Map([...this.lines].map(([socket, line]) => [line.id, socket]));
    for (const { line, bytes, last } of letters) {
      const socket = sockets.get(line);
      if (!socket) continue;
      try {
        socket.send(bytes);
      } catch {
        this.leave(socket);
        continue;
      }
      if (last) this.leave(socket, 1000, "refused");
    }
  }

  private leave(socket: WebSocket, code = 1000, why = ""): void {
    const line = this.lines.get(socket);
    if (!line) return;
    this.lines.delete(socket);
    this.host?.hangUp(line.id);
    try {
      socket.close(code, why);
    } catch {
      // Closed already.
    }
    if (!this.host) return;
    this.keep(this.host);
    if (this.lines.size > 0) return;
    clearInterval(this.clock);
    this.clock = null;
    if (!this.close(this.host)) this.host = null;
  }
}
