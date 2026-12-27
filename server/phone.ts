// A player without a screen: the same client as in the app, for tests and measurements.
import { fileURLToPath } from "node:url";
import {
  HelmMode, RoomClient, RoomMode, type RoomSetup, RoomSkill, ShipModel, Sortie, SortiePhase, SortiePointing, SortieReference, uniffiInitAsync,
} from "./src/generated/index";

export { glance, RoomMode, RoomPilot, RoomRefusal, RoomSkill, roomScene, ShipModel } from "./src/generated/index";

await uniffiInitAsync(new URL(`file://${fileURLToPath(new URL("./src/generated/sim_ffi.wasm", import.meta.url))}`));

export const DUEL: RoomSetup = { mode: RoomMode.Everyone, bots: 0, skill: RoomSkill.Medium };
export const STILL = {
  yaw: 0, pitch: 0, roll: 0, right: 0, up: 0, forward: 0, throttle: 0, halt: false, stop: false, boost: false, brake: false,
  drift: false, decoy: false, fire: false, target: 0, autopilot: false,
};
const RULES = {
  mode: HelmMode.Direct, realisticJets: false, stopTurning: true, manualRoll: false, fine: true, engineBurn: 1, jetBurn: 0.1,
};
const ORDERS = {
  berth: false, autopilot: false, defence: true, reference: SortieReference.Auto, pointing: SortiePointing.Free,
};
/** Nobody walks about. */
const STAY = { ahead: 0, aside: 0, facingRad: 0, pitchRad: 0, sprint: false, jump: false, duck: false, armed: false, aim: false, fire: false, load: false, loose: false };

export class Phone {
  readonly client: ReturnType<typeof RoomClient.join>;
  controls = { ...STILL };
  /** Milliseconds between packets. */
  readonly gaps: number[] = [];
  closed: number | null = null;
  private socket!: WebSocket;
  private last = 0;
  private heard = 0;
  private readonly clock: ReturnType<typeof setInterval>;

  constructor(readonly name: string, setup = DUEL, key = `secret of ${name} ${Math.random()}`, ship = ShipModel.Kestrel,
    client = RoomClient.join(key, name, ship, setup)) {
    this.client = client;
    this.clock = setInterval(() => this.frame(), 16);
  }

  /** In a universe instead of a room; `found` makes a new one of an unknown code. */
  static universe(name: string, key: string, ship: ShipModel, found: boolean): Phone {
    return new Phone(name, DUEL, key, ship, RoomClient.universe(key, name, ship, found));
  }

  /** Joins a room, or comes back after a broken connection. */
  join(url: string): Promise<this> {
    return new Promise((done, fail) => {
      const s = new WebSocket(url);
      this.socket = s;
      this.closed = null;
      s.binaryType = "arraybuffer";
      s.onopen = () => {
        this.client.connected();
        this.last = performance.now();
        done(this);
      };
      s.onmessage = ({ data }) => {
        if (s !== this.socket) return;
        const now = performance.now();
        if (this.heard) this.gaps.push(now - this.heard);
        this.heard = now;
        this.client.receive(data as ArrayBuffer);
      };
      s.onclose = (e) => { if (s === this.socket) this.closed = e.code; };
      s.onerror = () => fail(new Error(`no connection to ${url}`));
    });
  }

  private frame(): void {
    if (this.socket?.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    this.client.advance((now - this.last) / 1000, this.controls, RULES, ORDERS, STAY);
    this.last = now;
    for (const bytes of this.client.letters()) this.socket.send(bytes);
  }

  /** Waits until something is so. */
  async until<T>(what: string, look: (p: this) => T, seconds = 10): Promise<NonNullable<T>> {
    const end = performance.now() + seconds * 1000;
    for (;;) {
      const x = look(this);
      if (x) return x as NonNullable<T>;
      if (performance.now() > end) throw new Error(`${this.name}: not ${what} after ${seconds} s`);
      await new Promise((r) => setTimeout(r, 20));
    }
  }

  /** The connection breaks. */
  drop(): void {
    this.socket.close();
  }

  leave(): void {
    clearInterval(this.clock);
    this.socket?.close();
  }
}

/** Flies the docking task of a day with the docking computer; `hurry` 0 to 1. Answers the tape and its length in steps. */
export function flyTrial(day: number, hurry = 1): { tape: string; steps: number } {
  let s = Sortie.trial(day);
  const limit = (x: number) => Math.max(-1, Math.min(1, x));
  while (s.view().phase === SortiePhase.Free && s.trialTime()! < 290) {
    const { distanceM: d, rightM, upM } = s.view().approach;
    const inLine = Math.hypot(rightM, upM) < 1 + 0.05 * d;
    const forward = inLine ? hurry : limit(0.004 * (d - 150));
    s = s.advance({ ...STILL, right: limit(rightM * 0.03), up: limit(upM * 0.03), forward }, RULES, { ...ORDERS, berth: true }, STAY, 6);
  }
  return { tape: Buffer.from(s.tape()).toString("base64"), steps: Math.round(s.trialTime()! * 60) };
}
