// A flight in a room with others. The room on the server decides, the core here (net::client)
// shows it without delay; this hands on input and messages and keeps up the connection.
import { IDLE, type Moment } from "@/combat/session";
import { HelmMode } from "@/core/combat";
import { RoomClient, type RoomEntry, RoomPilot, type RoomSetup, type RoomView } from "@/core/room";
import type { ShipModel, SortieOrbit, SortieStation } from "@/core/sortie";
import { Flight, surroundings } from "@/flight/flight";

import { botName } from "./words";

export type Line = "joining" | "on" | "lost" | "refused";

/** Nothing heard for so long: the connection is dead even if nobody has said so, ms. */
const DEAD = 5000;
/** Waiting before the next try, ms. */
const TRIES = [300, 1000, 2000, 4000];

export class RoomSession extends Flight {
  override readonly alone = false;
  line: Line = "joining";
  /** Before the player has started: the ship stays where it is. */
  waiting = true;
  room: RoomView;
  /** Round trip as measured by the number of steps under way, s; smoothed. */
  delay = 0;
  private readonly client: ReturnType<typeof RoomClient.join>;
  private socket?: WebSocket;
  private heard = 0;
  private tries = 0;
  private again?: ReturnType<typeof setTimeout>;
  private readonly watch: ReturnType<typeof setInterval>;
  private left = false;

  /** `open` makes the connection; tests put their own there. */
  constructor(readonly code: string, private readonly url: string, player: { key: string; name: string; model: ShipModel }, setup: RoomSetup,
    private readonly open: (url: string) => WebSocket = (u) => new WebSocket(u)) {
    super();
    this.armed = true;
    this.client = RoomClient.join(player.key, player.name, player.model, setup);
    this.room = this.client.room();
    this.watch = setInterval(() => this.look(), 500);
    this.connect();
  }

  /** The room has told about the ship: from here on there is something to draw. */
  get ready(): boolean {
    return this.now !== undefined;
  }

  /** Points of the own ship. */
  get own(): RoomEntry | undefined {
    return this.entry(this.room.me);
  }

  entry(id: number | undefined): RoomEntry | undefined {
    return this.room.entries.find((e) => e.id === id);
  }

  override nameOf(id: number): string {
    const e = this.entry(id);
    return e === undefined ? "" : e.pilot === RoomPilot.Bot ? botName(id) : e.name;
  }

  private connect(): void {
    clearTimeout(this.again);
    if (this.left) return;
    this.socket?.close();
    let s: WebSocket;
    try {
      s = this.open(this.url);
    } catch {
      this.retry();
      return;
    }
    this.socket = s;
    this.heard = performance.now();
    s.binaryType = "arraybuffer";
    s.onopen = () => {
      if (s !== this.socket) return;
      this.client.connected();
      this.send();
    };
    s.onmessage = ({ data }) => {
      if (s === this.socket && data instanceof ArrayBuffer) this.receive(data);
    };
    s.onclose = () => {
      if (s === this.socket) this.lose();
    };
    s.onerror = () => {};
  }

  private receive(data: ArrayBuffer): void {
    this.heard = performance.now();
    this.client.receive(data);
    this.room = this.client.room();
    if (this.room.refused !== undefined) {
      this.line = "refused";
      this.stop();
      this.onChange();
      return;
    }
    if (!this.ready) this.take();
    if (this.room.me !== undefined && this.line !== "on") {
      this.line = "on";
      this.tries = 0;
      this.onChange();
    }
  }

  private lose(): void {
    this.socket = undefined;
    if (this.left || this.line === "refused") return;
    if (this.line === "on") this.line = "lost";
    this.onChange();
    this.retry();
  }

  private retry(): void {
    clearTimeout(this.again);
    this.again = setTimeout(() => this.connect(), TRIES[Math.min(this.tries, TRIES.length - 1)]);
    this.tries++;
  }

  /** A line that says nothing is dead; phones do not always notice. */
  private look(): void {
    if (this.socket === undefined || performance.now() - this.heard < DEAD) return;
    const s = this.socket;
    this.lose();
    s.close();
  }

  /** The app is back in front, or the network is: do not wait any longer. */
  wake(): void {
    if (this.left || this.line === "refused" || this.line === "on") {
      this.look();
      return;
    }
    if (this.socket?.readyState === undefined || this.socket.readyState > 1) this.connect();
  }

  private send(): void {
    if (this.socket?.readyState !== 1) return;
    for (const bytes of this.client.letters()) this.socket.send(bytes);
  }

  private stop(): void {
    clearTimeout(this.again);
    const s = this.socket;
    this.socket = undefined;
    s?.close();
  }

  /** Out of the room for good; the ship's computer takes over. */
  leave(): void {
    this.left = true;
    clearInterval(this.watch);
    this.stop();
  }

  undock(): void {
    this.client.undock();
  }

  aimFor(station: SortieStation): void {
    this.client.aimFor(station);
    this.onChange();
  }

  board(model: ShipModel): void {
    this.client.board(model);
    this.onChange();
  }

  restart(setup: RoomSetup): void {
    this.client.restart(setup);
    this.send();
  }

  protected launch(target: number): void {
    this.client.launch(target);
  }

  orbit(points: number): SortieOrbit {
    return this.client.orbit(points)!;
  }

  /** What the client shows now. */
  private take(): boolean {
    const next = this.client.view();
    if (next === undefined) return false;
    const phase = this.now?.phase;
    this.now = next;
    this.around = surroundings(next, next, 1);
    if (phase !== next.phase) this.arrive();
    return true;
  }

  advance(dt: number): Moment {
    const controls = this.controls(true);
    this.client.advance(dt, this.waiting ? { ...IDLE, halt: true, autopilot: false } : controls,
      this.waiting ? { ...this.rules, mode: HelmMode.Direct } : this.rules, this.ordersNow());
    this.send();
    this.room = this.client.room();
    this.delay += (this.room.aheadS - this.delay) * 0.05;
    const fresh = this.take();
    const { fight } = this.now;
    if (fresh) this.hear(fight.events);
    // The core already shows the very moment of the picture.
    return { view: fight, position: fight.position, attitude: fight.attitude, ahead: 0, events: fresh ? fight.events : [] };
  }
}
