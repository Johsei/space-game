// A flight with others, in a room or in the universe. The world on the server decides, the core
// here (net::client) shows it without delay; this hands on input and messages and keeps up the
// connection.
import type { Moment } from "@/combat/session";
import type { CrewGear, ScarView } from "@/core/combat";
import { RoomClient, type RoomEntry, RoomPilot, type RoomSetup, type RoomSky, type RoomView } from "@/core/room";
import { type PassageOffer, type PassagePace, type ShipModel, SortieBody, type SortieOrbit, type SortieStation, type SortieView, type Troupe } from "@/core/sortie";
import { business, type BusinessView, jobBoard, type JobOffer, supplies, type SupplyOffer, type TradeWare } from "@/core/trade";
import { stationKey } from "@/flight/contacts";
import { Flight, surroundings } from "@/flight/flight";

import type { Player } from "./link";
import { botName } from "./words";

export type Line = "joining" | "on" | "lost" | "refused";
/** Makes the connection; tests put their own there. */
export type Open = (url: string) => WebSocket;

/** Nothing heard for so long: the connection is dead even if nobody has said so, ms. */
const DEAD = 5000;
/** Waiting before the next try, ms. */
const TRIES = [300, 1000, 2000, 4000];
/** Between two pictures nothing gets this far on its own, m, and no more time passes, s. */
const JUMP = 3000;
const GAP = 2;
/** So long the server has to answer before a wish is sent again, s. */
const ASK_S = 0.5;

/** Who comes: also in which ship, and as which figure (see `FIGURES`). */
export type Pilot = Player & { model: ShipModel; figure?: number };

function join(who: Pilot, client: ReturnType<typeof RoomClient.join>): ReturnType<typeof RoomClient.join> {
  client.lookLike(who.figure ?? 0);
  return client;
}

/** Whether the ship is suddenly somewhere else, or some time has been left out. */
function jumped(a: SortieView, b: SortieView): boolean {
  if (Math.abs(b.timeS - a.timeS) > GAP || a.body !== b.body) return true;
  // On a passage it gets far between two pictures by flying.
  if (a.passage && b.passage) return false;
  const [p, q] = [a, b].map((v) => (v.body === SortieBody.Moon ? v.tidewater : v.carillon));
  return Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) > JUMP;
}

export abstract class OnlineSession extends Flight {
  override readonly alone = false;
  line: Line = "joining";
  /** The player is not at the sticks yet: the ship's computer goes on as without them. */
  waiting = true;
  room: RoomView;
  /** Round trip as measured by the number of steps under way, s; smoothed. */
  delay = 0;
  private socket?: WebSocket;
  private heard = 0;
  private tries = 0;
  private again?: ReturnType<typeof setTimeout>;
  private readonly watch: ReturnType<typeof setInterval>;
  private left = false;

  constructor(readonly code: string, private readonly url: string, protected readonly client: ReturnType<typeof RoomClient.join>,
    private readonly open: Open = (u) => new WebSocket(u)) {
    super();
    this.room = client.room();
    this.watch = setInterval(() => this.look(), 500);
    this.connect();
  }

  /** The server has told about the ship: from here on there is something to draw. */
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

  override figureAt(id: number): number {
    return this.entry(id)?.look ?? 0;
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

  protected send(): void {
    if (this.socket?.readyState !== 1) return;
    for (const bytes of this.client.letters()) this.socket.send(bytes);
  }

  private stop(): void {
    clearTimeout(this.again);
    const s = this.socket;
    this.socket = undefined;
    s?.close();
  }

  /** Gone for good; the ship's computer takes over. */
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
    this.picked = stationKey(station);
    this.onChange();
  }

  ask(station: SortieStation): void {
    this.client.ask(station);
    this.picked = stationKey(station);
    this.onChange();
  }

  board(model: ShipModel): void {
    this.client.board(model);
    this.onChange();
  }

  dressCrew(gear: CrewGear): void {
    this.client.dress(gear);
  }

  dose(): void {
    this.client.dose();
  }

  getUp(): void {
    this.client.getUp();
    this.wish = { left: 3, again: ASK_S };
    this.onChange();
  }

  /** The player wants to get up, for so long yet, and asks again in so many seconds. On the server the ship may push harder at
   *  that moment than it does here, and then it says no without a word. */
  private wish?: { left: number; again: number };

  private insist(dt: number): void {
    const { wish } = this;
    if (!wish) return;
    wish.left -= dt;
    wish.again -= dt;
    if (wish.left <= 0) this.wish = undefined;
    else if (wish.again <= 0 && this.now.foot.canStand) {
      wish.again = ASK_S;
      this.client.getUp();
    }
  }

  sitDown(): void {
    this.wish = undefined;
    this.client.sitDown();
    this.onChange();
  }

  toHelm(): void {
    this.wish = undefined;
    this.client.toHelm();
    this.onChange();
  }

  ride(up: boolean): void {
    this.client.ride(up);
  }

  rideTo(deck: number): void {
    this.client.rideTo(deck);
  }

  getIn(stop: number): void {
    this.client.getIn(stop);
  }

  goOver(target: number, pod: boolean): void {
    this.client.goOver(target, pod);
    this.onChange();
  }

  protected launch(target: number): void {
    this.client.launch(target);
  }

  scars(id: number): ScarView[] {
    return this.client.scars(id);
  }

  orbit(points: number): SortieOrbit {
    return this.client.orbit(points)!;
  }

  protected follow(troupe: Troupe, seconds: number): readonly number[] {
    return troupe.followRoom(this.client, seconds);
  }

  /** Since the core has last heard what the player on foot holds, s. */
  private unheard = 0;

  /** What the client shows now. */
  private take(): boolean {
    const next = this.client.view();
    if (next === undefined) return false;
    const phase = this.now?.phase;
    if (this.now && jumped(this.now, next)) this.jumps++;
    this.now = next;
    this.around = surroundings(next, next, 1);
    if (phase !== next.phase) this.arrive();
    return true;
  }

  advance(dt: number): Moment {
    const controls = this.controls(true);
    this.insist(dt);
    if (this.waiting) this.client.rest(dt);
    else {
      this.client.advance(dt, controls, this.rules, this.ordersNow(), this.step());
      // The core takes whole steps of its own: after two of them it has surely heard.
      this.unheard += dt;
      if (this.unheard > 2 * this.scene.stepS) {
        this.unheard = 0;
        this.stepped();
      }
    }
    this.send();
    this.room = this.client.room();
    this.delay += (this.room.aheadS - this.delay) * 0.05;
    const fresh = this.take();
    const { fight } = this.now;
    this.shots = fresh ? this.now.foot.shots : [];
    if (fresh) this.hear(fight.events);
    // The core already shows the very moment of the picture.
    return { view: fight, position: fight.position, attitude: fight.attitude, ahead: 0, events: fresh ? fight.events : [] };
  }
}

export class RoomSession extends OnlineSession {
  constructor(code: string, url: string, player: Pilot, setup: RoomSetup, open?: Open) {
    super(code, url, join(player, RoomClient.join(player.key, player.name, player.model, setup)), open);
    this.figure = player.figure ?? 0;
    this.armed = true;
  }

  restart(setup: RoomSetup): void {
    this.client.restart(setup);
    this.send();
  }
}

/** The one ship of the player among those of everybody else (E-051). It is there without them, too. */
export class UniverseSession extends OnlineSession {
  /** `found` makes a new universe if there is none with this code. The class is for a new ship. */
  constructor(code: string, url: string, player: Pilot, found: boolean, open?: Open) {
    super(code, url, join(player, RoomClient.universe(player.key, player.name, player.model, found)), open);
    this.figure = player.figure ?? 0;
  }

  /** It is the player's ship, also while it lies docked: bridge and hologram stay on. */
  override readonly lasting = true;

  override get manned(): boolean {
    return this.running || this.docked;
  }

  /** Sun, stars and ground as they are right now. */
  override get sky(): RoomSky | undefined {
    return this.client.sky();
  }

  /** The own ship as those outside are going to see it; see `glance` in the core. */
  override get kept(): string | undefined {
    return this.client.member();
  }

  private money?: { at: number; view?: BusinessView };

  /** Money and jobs of the player. Times in it are right to half a second. */
  get business(): BusinessView | undefined {
    const at = Math.floor(Date.now() / 500);
    if (this.money?.at !== at) {
      const { kept } = this;
      this.money = { at, view: kept === undefined ? undefined : business(kept, Date.now() / 1000) };
    }
    return this.money.view;
  }

  /** What a station offers at this moment. */
  jobs(station: SortieStation): JobOffer[] {
    return jobBoard(this.kept ?? "", station, Date.now() / 1000);
  }

  /** What the station sells at whose berth the ship is. */
  supplies(): SupplyOffer[] {
    return supplies(this.kept ?? "", Date.now() / 1000);
  }

  /** The server decides; what has come of it stands in `business`. */
  takeJob(id: number): void {
    this.client.takeJob(id);
  }

  dropJob(id: number): void {
    this.client.dropJob(id);
  }

  buy(ware: TradeWare): void {
    this.client.buy(ware);
  }

  override advance(dt: number): Moment {
    const moment = super.advance(dt);
    // The server may have put the weapons away: whoever is gone for a moment does not fight.
    this.armed = this.now.armed;
    return moment;
  }

  /** Ready to fight, or no longer. Only others who are can hit the ship then, and it can hit only them. */
  arm(on: boolean): void {
    this.client.arm(on);
    this.onChange();
  }

  /** Fills up and mends. For testing it works anywhere. */
  refit(): void {
    this.client.refit();
  }

  /** How the ship could fly to a station of the other body right now. Takes some milliseconds. */
  offers(goal: SortieStation): PassageOffer[] {
    return this.client.offers(goal);
  }

  /** Sets off at once, with the numbers of this moment; `false`: there is no such way any more. */
  depart(goal: SortieStation, pace: PassagePace): boolean {
    const offer = this.offers(goal).find((o) => o.pace === pace);
    if (!offer || offer.hindrance !== undefined) return false;
    this.client.depart(goal, offer);
    this.onChange();
    return true;
  }

  /** Stays after all; only before the engine has ignited. */
  callOff(): void {
    this.client.callOff();
    this.onChange();
  }

  override get travels(): boolean {
    return true;
  }

  override travel(station: SortieStation): void {
    this.client.travel(station);
  }
}
