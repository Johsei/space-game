// Sounds of the fight, made on the spot. Space is silent: this is what comes through the hull.
import { type CombatEvent, CombatHappening, type CombatView } from "@/core/combat";
import type { FootView, GunShot } from "@/core/sortie";

const G = 9.80665;

export class CombatSound {
  private readonly ctx = new AudioContext();
  private readonly out = this.ctx.createGain();
  private readonly noise: AudioBuffer;
  private readonly rumble: GainNode;
  private readonly rumbleTone: BiquadFilterNode;
  private readonly guns: GainNode;
  private readonly cutter: GainNode;
  private loading = false;
  private warnAt = 0;
  private creakAt = 0;
  private tubes = 0;
  /** The next tone for boarders, and whether they hold on to the hull. */
  private boardAt = 0;
  private held = false;
  on = true;

  /** Browsers only allow sound that starts from a tap: create this in its handler. */
  constructor() {
    const limit = this.ctx.createDynamicsCompressor();
    this.out.gain.value = 0.5;
    this.out.connect(limit).connect(this.ctx.destination);
    this.noise = this.ctx.createBuffer(1, this.ctx.sampleRate, this.ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    // Any noise will do, it only has to sound rough.
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    [this.rumble, this.rumbleTone] = this.loop("lowpass", 90);
    [this.guns] = this.loop("bandpass", 420);
    [this.cutter] = this.loop("highpass", 3200);
    // The point defence rattles: chop its noise 28 times a second.
    const chop = this.ctx.createOscillator();
    chop.type = "square";
    chop.frequency.value = 28;
    chop.connect(this.guns.gain);
    this.guns.gain.value = 0;
    chop.start();
    chop.disconnect();
    this.chop = chop;
    this.resume();
  }

  /** Safari begins only when a finger has been lifted, not when it goes down. */
  resume(): void {
    if (this.ctx.state !== "running") void this.ctx.resume();
  }
  private readonly chop: OscillatorNode;

  private loop(type: BiquadFilterType, hz: number): [GainNode, BiquadFilterNode] {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    const g = this.ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(this.out);
    src.start();
    return [g, f];
  }

  private burst(seconds: number, hz: number, loud: number): void {
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.setValueAtTime(hz, t);
    f.frequency.exponentialRampToValueAtTime(40, t + seconds);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(loud, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    src.connect(f).connect(g).connect(this.out);
    src.start(t, 0, seconds);
  }

  private beep(hz: number, seconds: number, loud: number, delay = 0): void {
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.frequency.value = hz;
    o.type = "triangle";
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(loud, t);
    g.gain.setTargetAtTime(0, t + seconds * 0.6, seconds * 0.15);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + seconds * 2);
  }

  /** A blow against the hull: a low thud, and metal that rings after it. */
  private thud(loud: number, hz: number, seconds: number): void {
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(hz, t);
    o.frequency.exponentialRampToValueAtTime(hz * 0.35, t + seconds);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(loud, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + seconds);
  }

  /** Bent metal: a few tones that fit together badly and sink. */
  private groan(loud: number, delay: number): void {
    const t = this.ctx.currentTime + delay;
    for (const [hz, long] of [[131, 1.9], [187, 1.4], [263, 1.1], [419, 0.7]]) {
      const o = this.ctx.createOscillator();
      o.type = "triangle";
      o.frequency.setValueAtTime(hz, t);
      o.frequency.linearRampToValueAtTime(hz * 0.82, t + long);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(loud * 0.25, t + 0.06);
      g.gain.exponentialRampToValueAtTime(0.0008, t + long);
      o.connect(g).connect(this.out);
      o.start(t);
      o.stop(t + long);
    }
  }

  /** Splinters against the hull. */
  private patter(count: number, seconds: number, loud: number): void {
    for (let i = 0; i < count; i++) {
      const t = this.ctx.currentTime + 0.12 + Math.random() * seconds;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noise;
      const f = this.ctx.createBiquadFilter();
      f.type = "bandpass";
      f.Q.value = 9;
      f.frequency.value = 900 + 2600 * Math.random();
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(loud * (0.3 + 0.7 * Math.random()), t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
      src.connect(f).connect(g).connect(this.out);
      src.start(t, Math.random() * 0.8, 0.07);
    }
  }

  /** The ship's own sounds for what happened to it and what it did; the rest of the fight is
   *  silent, except for what goes off close by. */
  private play(e: CombatEvent, v: CombatView): void {
    const ours = e.to === v.id;
    const byUs = e.by === v.id;
    const p = v.position;
    const near = Math.max(0, 1 - Math.hypot(e.at.x - p.x, e.at.y - p.y, e.at.z - p.z) / 900);
    switch (e.what) {
      case CombatHappening.MissileHit:
        if (ours) {
          this.burst(1.3, 900, 1.6);
          this.thud(1.4, 95, 0.9);
          this.groan(0.5, 0.15);
          this.patter(14, 0.9, 0.7);
        } else if (byUs) this.beep(1320, 0.09, 0.2);
        break;
      case CombatHappening.RoundHit:
        if (ours) {
          this.burst(0.12, 2400, 0.5);
          this.thud(0.35, 160, 0.14);
        }
        break;
      case CombatHappening.Rammed:
        if (ours) {
          this.burst(0.7, 500, 1.2);
          this.thud(1.3, 70, 0.8);
          this.groan(0.7, 0.05);
        }
        break;
      case CombatHappening.ShipDown:
        if (ours) {
          this.burst(3.2, 1400, 2);
          this.thud(1.6, 80, 2.2);
          this.groan(0.9, 0.3);
          this.groan(0.6, 1.2);
          this.patter(30, 2.2, 0.8);
        } else {
          if (byUs) {
            this.beep(880, 0.12, 0.2);
            this.beep(1320, 0.3, 0.2, 0.13);
          }
          if (near > 0) {
            this.burst(1.6, 350, 0.9 * near);
            this.patter(Math.round(12 * near), 1.5, 0.4);
          }
        }
        break;
      case CombatHappening.DroneDown:
      case CombatHappening.MissileDown:
      case CombatHappening.Decoyed:
        if (near === 0) break;
        this.burst(0.5, 300, 0.15 + 0.4 * near);
        this.patter(Math.round(6 * near), 0.6, 0.3);
        break;
      case CombatHappening.JetOut:
      case CombatHappening.EngineOut:
      case CombatHappening.GunOut:
      case CombatHappening.TubeOut:
      case CombatHappening.TankHit:
        if (!ours) break;
        this.thud(0.7, 180, 0.2);
        this.beep(520, 0.22, 0.12);
        break;
      case CombatHappening.Breach:
        // Air through a hole
        if (!ours) break;
        this.burst(1.4, 2600, 0.5);
        this.beep(760, 0.5, 0.14);
        break;
      case CombatHappening.CrewHit:
      case CombatHappening.CrewOut:
        if (ours) this.beep(330, 0.4, 0.16);
        break;
      case CombatHappening.Struck:
        if (byUs) this.beep(1500, 0.03, 0.08);
        break;
      case CombatHappening.Boarding:
        // The pod leaves its hangar.
        if (byUs) {
          this.thud(0.9, 90, 0.4);
          this.burst(1.2, 1100, 0.4);
        } else if (ours) this.beep(560, 0.4, 0.2);
        break;
      case CombatHappening.Latched:
        if (!ours && !byUs) break;
        this.thud(1.2, 75, 0.6);
        this.groan(0.35, 0.1);
        break;
      case CombatHappening.BrokenIn:
        if (!ours && !byUs) break;
        this.burst(1.1, 1800, 1.1);
        this.thud(1.2, 110, 0.5);
        this.patter(10, 0.7, 0.6);
        break;
      case CombatHappening.Taken:
        for (const [i, hz] of (ours ? [520, 390, 260] : [660, 880, 1320]).entries()) if (ours || byUs) this.beep(hz, 0.22, 0.2, 0.16 * i);
        break;
      case CombatHappening.MissilesLaunched:
        if (ours) this.beep(620, 0.3, 0.2);
        break;
      default:
    }
  }

  update(v: CombatView, events: readonly CombatEvent[], running: boolean): void {
    const t = this.ctx.currentTime;
    const g = Math.hypot(v.thrust.x, v.thrust.y, v.thrust.z) / G;
    this.rumble.gain.setTargetAtTime(running ? Math.min(0.9, 0.05 + g * 0.16) : 0, t, 0.08);
    this.rumbleTone.frequency.setTargetAtTime(70 + 45 * g, t, 0.1);
    const firing = running && v.guns.some((g) => g.firing);
    this.guns.gain.setTargetAtTime(firing ? 0.35 : 0, t, 0.02);
    if (firing) this.chop.connect(this.guns.gain);
    else this.chop.disconnect();
    for (const e of events) this.play(e, v);
    if (running && v.tubesLeft < this.tubes) {
      // A missile leaves its tube.
      this.thud(0.8, 120, 0.22);
      this.burst(0.8, 1600, 0.4);
    }
    this.tubes = v.tubesLeft;
    // A hull that will not bear another hit complains.
    if (running && v.hull > 0 && v.hull < 0.35 && t > this.creakAt) {
      this.groan(0.18, 0);
      this.beep(440, 0.16, 0.09);
      this.creakAt = t + 3.2;
    }
    // The nearer the missile, the faster the warning.
    const first = Math.min(...v.missiles.filter((m) => m.flag && !m.pod && !m.suit).map((m) => m.timeToGoS ?? 99));
    if (running && first < 9 && t > this.warnAt) {
      this.beep(first < 3 ? 1150 : 880, 0.07, 0.16);
      this.warnAt = t + Math.max(0.1, first * 0.11);
    }
  }

  /** Two tones for boarders, unlike those for missiles: slow on their way, fast at the hull. A blow when they hold on. */
  boarders(b: { burnt?: number } | undefined): void {
    const t = this.ctx.currentTime;
    if (b?.burnt !== undefined && !this.held) {
      this.thud(1.4, 62, 0.5);
      this.groan(0.3, 0.1);
    }
    this.held = b?.burnt !== undefined;
    if (!b || t < this.boardAt) return;
    this.beep(392, 0.16, 0.12);
    this.beep(294, 0.2, 0.12, 0.18);
    this.boardAt = t + (this.held ? 1.1 : 2.2);
  }

  /** Handguns near by, by how far away, and the cutter that eats itself through a hull. */
  onFoot(foot: FootView, shots: readonly GunShot[], cutting: boolean): void {
    const t = this.ctx.currentTime;
    for (const s of shots) {
      const far = s.mine ? 0 : Math.hypot(s.start.x - foot.at.x, s.start.y - foot.at.y, s.start.z - foot.at.z);
      const loud = 1 / (1 + far / 7);
      this.burst(0.16, 3800, 0.9 * loud);
      this.thud(0.8 * loud, 210, 0.09);
      if (s.hitMe) {
        this.thud(1.1, 120, 0.18);
        this.beep(240, 0.12, 0.2);
      } else if (s.mine && s.hit) this.beep(s.down || s.head ? 1760 : 1320, 0.05, 0.14, 0.03);
      else if (!s.hit && far < 14) this.patter(1, 0.02, 0.5 * loud);
    }
    // A click as the magazine goes out, one as it goes in
    const loading = foot.loading !== undefined;
    if (loading !== this.loading) {
      this.patter(2, 0.05, 0.6);
      this.loading = loading;
    }
    this.cutter.gain.setTargetAtTime(cutting ? 0.3 : 0, t, 0.05);
  }

  setOn(on: boolean): void {
    this.on = on;
    this.out.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.02);
  }

  dispose(): void {
    void this.ctx.close();
  }
}
