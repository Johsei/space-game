// One flight near the Earth, alone: hands the player's input to the core in whole steps and
// gives the picture a moment between the last two. No physics here.
import type { Moment } from "@/combat/session";
import type { CombatEvent, CrewGear, ScarView } from "@/core/combat";
import { type HuntLevel, LessonStep, ShipModel, Sortie, SortieBody, type SortieAttack, type SortieOrbit, type SortieOrders, SortieStart, type SortieStation, type SortieView, type Troupe, type Waves } from "@/core/sortie";

import type { RoomSkill, RoomSky } from "@/core/room";
import { botName } from "@/online/words";

import { blend, turn } from "./blend";
import { stationKey } from "./contacts";
import { Flight, surroundings } from "./flight";

/** Steps of the time-lapse. */
export const WARPS = [1, 10, 100, 1000] as const;

type Handle = ReturnType<typeof Sortie.start>;

export class SortieSession extends Flight {
  private flight: Handle;
  private before: SortieView;
  private rest = 0;
  /** How the waves of attackers stand, once there are some (E-063). */
  waves?: Waves;

  override readonly alone: boolean;
  override readonly pilot: boolean;

  /** `start` undefined: the docking task of the day `seed`. School and task are for the Kestrel.
   *  With `level` the stealth practice, wherever `start` is. */
  constructor(seed: number, start?: SortieStart, model = ShipModel.Kestrel, level?: HuntLevel) {
    super();
    this.pilot = this.alone = start !== undefined;
    this.flight = level !== undefined ? Sortie.sneak(seed, model, level)
      : start === undefined ? Sortie.trial(seed) : Sortie.start(seed, start, model).dated(Date.now() / 1000);
    this.now = this.before = this.flight.view();
    this.around = surroundings(this.now, this.now, 1);
    this.lesson = this.flight.lesson();
    this.hunt = this.flight.hunt();
    this.armed = start === SortieStart.Raid || level !== undefined;
    this.expected();
  }

  /** A fight against wave after wave of real ships. */
  static raid(seed: number, model: ShipModel, skill: RoomSkill): SortieSession {
    const s = new SortieSession(seed, SortieStart.Raid, model);
    s.assail(skill, 3);
    return s;
  }

  /** Unseen past hunters into the harbour of Carillon (AP-50). */
  static sneak(seed: number, model: ShipModel, level: HuntLevel): SortieSession {
    return new SortieSession(seed, SortieStart.Approach, model, level);
  }

  /** The docking task of a day: nothing but hands on the controls, and no time-lapse. */
  static trial(day: number): SortieSession {
    return new SortieSession(day);
  }

  /** Seconds flown in the docking task. */
  get trialTime(): number {
    return this.flight.trialTime() ?? 0;
  }

  /** Everything done in the docking task, for the server. */
  tape(): ArrayBuffer {
    return this.flight.tape();
  }

  override order(o: Partial<SortieOrders>): void {
    super.order(this.pilot ? o : { ...o, autopilot: false });
  }

  /** At the Moon there is only the real sky, or one could not tell where the Earth is. */
  override get sky(): RoomSky | undefined {
    return this.now.body === SortieBody.Moon ? this.flight.sky() : undefined;
  }

  override get travels(): boolean {
    return this.pilot && !this.lesson && !this.hunt && !this.waves;
  }

  override travel(station: SortieStation): void {
    this.jumps++;
    this.become(this.flight.travel(station));
    this.arrive();
  }

  undock(): void {
    this.become(this.flight.undock());
  }

  aimFor(station: SortieStation): void {
    this.picked = stationKey(station);
    this.become(this.flight.aimFor(station));
  }

  ask(station: SortieStation): void {
    this.picked = stationKey(station);
    this.become(this.flight.ask(station));
  }

  board(model: ShipModel): void {
    this.become(this.flight.board(model));
  }

  call(attack: SortieAttack): void {
    this.armed = true;
    this.warp = 1;
    this.become(this.flight.call(attack));
  }

  /** From now on waves of attackers come, the first after `firstS`. */
  assail(skill: RoomSkill, firstS = 8): void {
    this.armed = true;
    this.warp = 1;
    this.become(this.flight.assail(skill, firstS));
    this.waves = this.flight.waves();
  }

  /** The attackers have call signs, as in the rooms. */
  override nameOf(id: number): string {
    return this.waves && id !== this.view.id ? botName(id) : "";
  }

  dressCrew(gear: CrewGear): void {
    this.become(this.flight.dress(gear));
  }

  dose(): void {
    this.become(this.flight.dose());
  }

  getUp(): void {
    this.setWarp(1);
    this.become(this.flight.getUp());
  }

  sitDown(): void {
    this.become(this.flight.sitDown());
  }

  toHelm(): void {
    this.become(this.flight.toHelm());
  }

  ride(up: boolean): void {
    this.become(this.flight.ride(up));
  }

  rideTo(deck: number): void {
    this.become(this.flight.rideTo(deck));
  }

  getIn(stop: number): void {
    this.become(this.flight.getIn(stop));
  }

  /** Lame ships come, one after the other, to be boarded (E-064). */
  static prey(seed: number, model: ShipModel, skill: RoomSkill): SortieSession {
    const s = new SortieSession(seed, SortieStart.Raid, model);
    s.become(s.flight.raid(skill, 3));
    s.waves = s.flight.waves();
    return s;
  }

  goOver(target: number, pod: boolean): void {
    this.setWarp(1);
    this.become(this.flight.goOver(target, pod));
  }

  protected launch(target: number): void {
    this.become(this.flight.launch(target));
  }

  scars(id: number): ScarView[] {
    return this.flight.scars(id);
  }

  orbit(points: number): SortieOrbit {
    return this.flight.orbit(points);
  }

  advance(dt: number): Moment {
    const step = this.scene.stepS;
    const events: CombatEvent[] = [];
    let t = 1;
    this.shots = [];
    if (!this.paused && !this.waiting) {
      if (this.warp > 1 && !this.now.canWarp) this.setWarp(1);
      if (this.warp > 1) {
        this.rest = 0;
        this.become(this.flight.coast(dt * this.warp));
        if (!this.now.canWarp) this.setWarp(1);
      } else {
        this.rest += dt;
        const steps = Math.floor(this.rest / step);
        this.rest -= steps * step;
        const controls = this.controls(steps > 0);
        const orders = this.ordersNow();
        // The last step separately: the picture lies between it and the one before.
        for (const n of [steps - 1, Math.min(steps, 1)]) {
          if (n <= 0) continue;
          const phase = this.now.phase;
          this.become(this.flight.advance(controls, this.rules, orders, this.step(), n), true);
          this.shots.push(...this.now.foot.shots);
          this.stepped();
          events.push(...this.view.events);
          this.hear(this.view.events);
          if (this.now.phase !== phase) this.arrive();
        }
        t = this.rest / step;
      }
    }
    const [a, b] = [this.before, this.now];
    this.around = surroundings(a, b, t);
    return {
      view: b.fight,
      position: blend(a.fight.position, b.fight.position, t),
      attitude: turn(a.fight.attitude, b.fight.attitude, t),
      ahead: (1 - t) * step,
      events,
    };
  }

  protected follow(troupe: Troupe, seconds: number): readonly number[] {
    return troupe.follow(this.flight, seconds);
  }

  private become(next: Handle, smooth = false): void {
    (this.flight as { uniffiDestroy?: () => void }).uniffiDestroy?.();
    this.flight = next;
    const view = next.view();
    this.before = smooth ? this.now : view;
    this.now = view;
    if (this.hunt) this.hunt = next.hunt();
    if (this.waves) this.waves = next.waves();
    if (this.lesson) {
      const step = this.lesson.step;
      this.lesson = next.lesson();
      if (this.lesson!.step !== step) {
        this.armed = this.lesson!.step === LessonStep.Shoot;
        if (this.lesson!.step === LessonStep.Ask) this.picked = stationKey(this.now.goal);
      }
    }
    if (!smooth && this.warp === 1) this.onChange();
  }
}
