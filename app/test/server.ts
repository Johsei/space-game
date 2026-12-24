// The server of the app's tests: a world of the core in the same process, and lines to it that
// behave like a WebSocket.
import assert from "node:assert/strict";

import { RoomHost } from "../src/core/generated/index";

/** A server without a network. */
export class Server {
  up = true;
  private readonly lines = new Map<number, Line>();
  private count = 0;

  constructor(readonly host = RoomHost.open(5)) {}

  open = (): WebSocket => {
    const line = new Line(this, ++this.count);
    this.lines.set(line.id, line);
    return line as unknown as WebSocket;
  };

  tick(): void {
    this.host.tick();
    this.post();
  }

  post(): void {
    for (const l of this.host.letters()) {
      const line = this.lines.get(l.line);
      line?.onmessage?.({ data: l.bytes });
      if (l.last) line?.close();
    }
  }

  drop(id: number): void {
    if (this.lines.delete(id)) this.host.hangUp(id);
  }

  cut(): void {
    this.up = false;
    for (const l of [...this.lines.values()]) l.close();
  }
}

class Line {
  readyState = 0;
  onopen?: () => void;
  onmessage?: (m: { data: ArrayBuffer }) => void;
  onclose?: () => void;

  constructor(private readonly server: Server, readonly id: number) {
    setTimeout(() => {
      if (!server.up) return this.close();
      this.readyState = 1;
      this.onopen?.();
      server.post();
    });
  }

  send(bytes: ArrayBuffer): void {
    assert.ok(this.server.host.receive(this.id, bytes));
  }

  close(): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.server.drop(this.id);
    this.onclose?.();
  }
}
