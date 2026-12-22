// Sounds of the fight, made on the spot. Space is silent: this is what comes through the hull.
import { type CombatEvent, CombatHappening, type CombatView } from "@/core/combat";

const G = 9.80665;

export class CombatSound {
  private readonly ctx = new AudioContext();
  private readonly out = this.ctx.createGain();
  private readonly noise: AudioBuffer;
  private readonly rumble: GainNode;
  private readonly rumbleTone: BiquadFilterNode;
  private readonly guns: GainNode;
  private warnAt = 0;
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
    // The point defence rattles: chop its noise 28 times a second.
    const chop = this.ctx.createOscillator();
    chop.type = "square";
    chop.frequency.value = 28;
    chop.connect(this.guns.gain);
    this.guns.gain.value = 0;
    chop.start();
    chop.disconnect();
    this.chop = chop;
    void this.ctx.resume();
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

  private beep(hz: number, seconds: number, loud: number): void {
    const t = this.ctx.currentTime;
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

  update(v: CombatView, events: readonly CombatEvent[], running: boolean): void {
    const t = this.ctx.currentTime;
    const g = Math.hypot(v.thrust.x, v.thrust.y, v.thrust.z) / G;
    this.rumble.gain.setTargetAtTime(running ? Math.min(0.9, 0.05 + g * 0.16) : 0, t, 0.08);
    this.rumbleTone.frequency.setTargetAtTime(70 + 45 * g, t, 0.1);
    const firing = running && v.defending !== undefined;
    this.guns.gain.setTargetAtTime(firing ? 0.35 : 0, t, 0.02);
    if (firing) this.chop.connect(this.guns.gain);
    else this.chop.disconnect();
    for (const e of events) {
      if (e.what === CombatHappening.MissileHit) this.burst(1.3, 900, 1.6);
      else if (e.what === CombatHappening.RoundHit) this.burst(0.12, 2400, 0.5);
      else if (e.what === CombatHappening.DroneDown || e.what === CombatHappening.MissileDown) this.burst(0.5, 300, 0.45);
      else if (e.what === CombatHappening.Struck) this.beep(1500, 0.03, 0.08);
      else if (e.what === CombatHappening.MissilesLaunched) this.beep(620, 0.3, 0.2);
    }
    // The nearer the missile, the faster the warning.
    const first = Math.min(...v.missiles.filter((m) => m.flag).map((m) => m.timeToGoS ?? 99));
    if (running && first < 9 && t > this.warnAt) {
      this.beep(first < 3 ? 1150 : 880, 0.07, 0.16);
      this.warnAt = t + Math.max(0.1, first * 0.11);
    }
  }

  setOn(on: boolean): void {
    this.on = on;
    this.out.gain.setTargetAtTime(on ? 0.5 : 0, this.ctx.currentTime, 0.02);
  }

  dispose(): void {
    void this.ctx.close();
  }
}
