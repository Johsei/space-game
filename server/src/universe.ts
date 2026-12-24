import { type Host, RoomHost } from "./core";
import { World } from "./world";

/** What is kept of each player begins with this. */
const SHIP = "ship ";
/** A universe that nobody has visited for so long is deleted, ms. */
const FORGOTTEN = 366 * 86_400_000;

/**
 * One universe (E-051). It is calculated while somebody is there; what has to outlast that is kept
 * as one text for each player, and Rust says what and when. The next player to come finds
 * everything as it has become meanwhile, by the clock on the wall.
 */
export class Universe extends World {
  private visited = false;

  /** Without a connection: just who is there. Whoever asks knows the code. */
  override fetch(request: Request): Response {
    if (request.headers.get("Upgrade") === "websocket") return super.fetch(request);
    return Response.json({ there: this.present() }, { headers: { "Access-Control-Allow-Origin": "*" } });
  }

  protected override open(): Host {
    const kept = [...this.ctx.storage.kv.list<string>({ prefix: SHIP })].map(([, text]) => text);
    return RoomHost.universe(crypto.getRandomValues(new Uint32Array(1))[0], Date.now() / 1000, kept);
  }

  protected override keep(host: Host): void {
    // Nobody waits for the disk: at worst the last moments are lost if the machine fails.
    const now = { allowUnconfirmed: true };
    for (const { id, text } of host.saves()) {
      void this.ctx.storage.put(SHIP + id, text, now);
      // A code that somebody has mistyped is never written down, so nothing stays of it.
      if (!this.visited) void this.ctx.storage.setAlarm(Date.now() + FORGOTTEN, now);
      this.visited = true;
    }
  }

  protected override close(host: Host): boolean {
    this.visited = false;
    // Its memory belongs to the core, no garbage collector looks after it.
    (host as RoomHost).uniffiDestroy();
    return false;
  }

  override async alarm(): Promise<void> {
    if (this.present().length) await this.ctx.storage.setAlarm(Date.now() + FORGOTTEN);
    else await this.ctx.storage.deleteAll();
  }
}
