// The sounds of a flight, made on the spot. What is heard, and by which way, says hearing.ts; here it only gets its sound.
import type { Cue, Heard, Hum, Sound, Through } from "./hearing";

/** So loud is everything together. */
const LOUD = 0.5;
/** More at once is only noise, and costs time. */
const MOST = 24;

interface Way {
  in: GainNode;
  tone: BiquadFilterNode;
}

export class FlightSound {
  private readonly out: GainNode;
  private readonly noise: AudioBuffer;
  private readonly ways: Record<Through, Way>;
  private readonly hums: Record<keyof Hum, (level: number, t: number) => void>;
  private way: Way;
  private busy = 0;
  private readonly led = new Map<AudioParam, number>();

  /** Browsers only allow sound that starts from a tap: create this in its handler. A test brings its own context. */
  constructor(private readonly ctx: BaseAudioContext = new AudioContext()) {
    const limit = ctx.createDynamicsCompressor();
    this.out = ctx.createGain();
    this.out.gain.value = LOUD;
    this.out.connect(limit).connect(ctx.destination);
    // Long enough that nobody hears it begin anew. Any noise will do, it only has to sound rough.
    this.noise = ctx.createBuffer(1, 4 * ctx.sampleRate, ctx.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const way = (): Way => {
      const [g, tone] = [ctx.createGain(), ctx.createBiquadFilter()];
      // Shut until it is known what comes through.
      g.gain.value = 0;
      tone.type = "lowpass";
      tone.frequency.value = 16_000;
      g.connect(tone).connect(this.out);
      return { in: g, tone };
    };
    this.ways = { air: way(), hull: way(), radio: way() };
    this.way = this.ways.hull;
    this.hums = this.engines();
    this.resume();
  }

  /** Safari begins only when a finger has been lifted, not when it goes down. */
  resume(): void {
    if (this.ctx instanceof AudioContext && this.ctx.state !== "running") void this.ctx.resume();
  }

  /** Everything that goes on without a break. */
  private engines(): FlightSound["hums"] {
    const { hull, air } = this.ways;
    // The engine: a deep rumble, and above it what a small loudspeaker can still play.
    const deep = this.loop("lowpass", 90, 0.9, hull);
    const body = this.loop("bandpass", 190, 0.8, hull);
    // Thrusters hiss and knock at the hull they sit on.
    const hiss = this.loop("bandpass", 700, 0.6, hull);
    const knock = this.loop("lowpass", 140, 0.8, hull);
    const fans = this.loop("lowpass", 420, 0.4, air);
    const pumps = this.tone([58, 116.6], hull);
    const ring = this.tone([41, 82.4, 123], hull);
    const hall = this.loop("bandpass", 260, 0.5, air);
    const wind = this.loop("bandpass", 520, 0.35, air);
    const gusts = this.sway(wind.level.gain, 0.13);
    const motor = this.tone([94, 188.7, 283], hull);
    const rail = this.loop("bandpass", 340, 0.9, hull);
    const cutter = this.loop("highpass", 3200, 0.7, hull);
    const sparks = this.loop("bandpass", 480, 2, hull);
    const leak = this.loop("bandpass", 2600, 1.2, air);
    // The point defence rattles: chop its noise 28 times a second.
    const chopped = this.ctx.createGain();
    chopped.gain.value = 0.5;
    const chop = this.ctx.createOscillator();
    chop.type = "square";
    chop.frequency.value = 28;
    const half = this.ctx.createGain();
    half.gain.value = 0.5;
    chop.connect(half).connect(chopped.gain);
    chopped.connect(hull.in);
    chop.start();
    const guns = this.loop("bandpass", 420, 1, { in: chopped, tone: hull.tone });
    const set = (g: GainNode, x: number, t: number, s = 0.08) => this.lead(g.gain, x, t, s);
    return {
      engine: (g, t) => {
        // A gentle push is there at once, and at 6 g nothing drowns.
        const x = g <= 0 ? 0 : Math.min(1, 0.3 + 0.7 * Math.sqrt(g / 6));
        set(deep.level, 1.1 * x, t);
        set(body.level, 0.42 * x * x, t);
        this.lead(deep.filter.frequency, 75 + 24 * Math.min(g, 8), t, 0.15);
        this.lead(body.filter.frequency, 170 + 22 * Math.min(g, 8), t, 0.15);
      },
      jets: (x, t) => {
        set(hiss.level, 0.1 * x, t, 0.03);
        set(knock.level, 0.5 * x, t, 0.03);
      },
      guns: (x, t) => set(guns.level, 1.2 * x, t, 0.02),
      fans: (x, t) => {
        set(fans.level, 0.075 * x, t, 0.4);
        set(pumps, 0.028 * x, t, 0.4);
      },
      station: (x, t) => {
        set(ring, 0.03 * x, t, 0.6);
        set(hall.level, 0.05 * x, t, 0.6);
      },
      park: (x, t) => {
        set(wind.level, 0.05 * x, t, 0.6);
        set(gusts, 0.02 * x, t, 0.6);
      },
      motor: (x, t) => set(motor, 0.07 * x, t, 0.12),
      rail: (x, t) => {
        set(rail.level, 0.3 * x, t, 0.2);
        this.lead(rail.filter.frequency, 200 + 300 * x, t, 0.3);
      },
      cutter: (x, t) => {
        set(cutter.level, 0.16 * x, t, 0.05);
        set(sparks.level, 0.3 * x, t, 0.05);
      },
      leak: (x, t) => set(leak.level, 0.16 * x, t, 0.2),
    };
  }

  /** Softly to a new value. Asked in every picture, so it only bothers the browser when something has changed. */
  private lead(what: AudioParam, x: number, t: number, s: number): void {
    const was = this.led.get(what);
    if (was !== undefined && Math.abs(x - was) <= 0.01 * Math.abs(was)) return;
    this.led.set(what, x);
    what.setTargetAtTime(x, t, s);
  }

  private loop(type: BiquadFilterType, hz: number, q: number, way: Way): { level: GainNode; filter: BiquadFilterNode } {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    src.loop = true;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = hz;
    filter.Q.value = q;
    const level = this.ctx.createGain();
    level.gain.value = 0;
    src.connect(filter).connect(level).connect(way.in);
    // Two loops that begin at the same place would sound like one.
    src.start(0, Math.random() * 3.9);
    return { level, filter };
  }

  /** A steady hum of a few tones, the higher the softer. */
  private tone(hz: readonly number[], way: Way): GainNode {
    const level = this.ctx.createGain();
    level.gain.value = 0;
    hz.forEach((f, i) => {
      const o = this.ctx.createOscillator();
      o.frequency.value = f;
      const g = this.ctx.createGain();
      g.gain.value = 1 / (1 + i);
      o.connect(g).connect(level);
      o.start();
    });
    level.connect(way.in);
    return level;
  }

  /** Lets a level rise and fall by as much as the node it answers says; at first not at all. */
  private sway(what: AudioParam, hz: number): GainNode {
    const [o, by] = [this.ctx.createOscillator(), this.ctx.createGain()];
    o.frequency.value = hz;
    by.gain.value = 0;
    o.connect(by).connect(what);
    o.start();
    return by;
  }

  private burst(seconds: number, hz: number, loud: number, delay = 0, type: BiquadFilterType = "lowpass", to = 40): void {
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = type;
    f.frequency.setValueAtTime(hz, t);
    f.frequency.exponentialRampToValueAtTime(to, t + seconds);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(loud, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    src.connect(f).connect(g).connect(this.way.in);
    this.play(src, t, seconds, Math.random() * (3.9 - Math.min(3.8, seconds)));
  }

  private play(src: AudioBufferSourceNode, t: number, seconds: number, from: number): void {
    this.busy++;
    src.onended = () => this.busy--;
    src.start(t, from, seconds);
  }

  /** Noise that swells and dies away: breath, a door. */
  private sigh(seconds: number, hz: number, loud: number, delay = 0): void {
    const t = this.ctx.currentTime + delay;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = hz;
    f.Q.value = 0.9;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(loud, t + seconds * 0.45);
    g.gain.linearRampToValueAtTime(0, t + seconds);
    src.connect(f).connect(g).connect(this.way.in);
    this.play(src, t, seconds, Math.random() * 2);
  }

  private beep(hz: number, seconds: number, loud: number, delay = 0): void {
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.frequency.value = hz;
    o.type = "triangle";
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(loud, t);
    g.gain.setTargetAtTime(0, t + seconds * 0.6, seconds * 0.15);
    o.connect(g).connect(this.way.in);
    o.start(t);
    o.stop(t + seconds * 2);
  }

  /** A blow against the hull: a low thud. */
  private thud(loud: number, hz: number, seconds: number, delay = 0): void {
    const t = this.ctx.currentTime + delay;
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(hz, t);
    o.frequency.exponentialRampToValueAtTime(hz * 0.35, t + seconds);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(loud, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + seconds);
    o.connect(g).connect(this.way.in);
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
      o.connect(g).connect(this.way.in);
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
      src.connect(f).connect(g).connect(this.way.in);
      this.play(src, t, 0.07, Math.random() * 3.8);
    }
  }

  private readonly recipes: Record<Sound, (loud: number) => void> = {
    hit: (l) => {
      this.burst(1.3, 900, 1.6 * l);
      this.thud(1.4 * l, 95, 0.9);
      this.groan(0.5 * l, 0.15);
      this.patter(14, 0.9, 0.7 * l);
    },
    round: (l) => {
      this.burst(0.12, 2400, 0.5 * l);
      this.thud(0.35 * l, 160, 0.14);
    },
    ram: (l) => {
      this.burst(0.7, 500, 1.2 * l);
      this.thud(1.3 * l, 70, 0.8);
      this.groan(0.7 * l, 0.05);
    },
    wreck: (l) => {
      this.burst(3.2, 1400, 2 * l);
      this.thud(1.6 * l, 80, 2.2);
      this.groan(0.9 * l, 0.3);
      this.groan(0.6 * l, 1.2);
      this.patter(30, 2.2, 0.8 * l);
    },
    crack: (l) => this.thud(0.7 * l, 180, 0.2),
    burst: (l) => this.burst(1.4, 2600, 0.5 * l),
    groan: (l) => this.groan(0.45 * l, 0),
    launch: (l) => {
      this.thud(0.8 * l, 120, 0.22);
      this.burst(0.8, 1600, 0.4 * l);
    },
    pod: (l) => {
      this.thud(0.9 * l, 90, 0.4);
      this.burst(1.2, 1100, 0.4 * l);
    },
    latch: (l) => {
      this.thud(1.4 * l, 68, 0.6);
      this.groan(0.35 * l, 0.1);
    },
    through: (l) => {
      this.burst(1.1, 1800, 1.1 * l);
      this.thud(1.2 * l, 110, 0.5);
      this.patter(10, 0.7, 0.6 * l);
    },
    // Four claws, one after the other, then all lock.
    clamp: (l) => {
      for (const [i, hz] of [150, 138, 160, 144].entries()) this.thud(0.35 * l, hz, 0.12, 0.09 * i);
      this.thud(0.75 * l, 82, 0.45, 0.42);
      this.burst(0.25, 1500, 0.3 * l, 0.42);
      this.groan(0.2 * l, 0.5);
    },
    release: (l) => {
      this.thud(0.9 * l, 105, 0.3);
      this.burst(0.7, 2200, 0.25 * l, 0.05);
    },
    bump: (l) => {
      this.thud(1.2 * l, 74, 0.5);
      this.groan(0.35 * l, 0.03);
    },
    lift: (l) => this.thud(0.5 * l, 130, 0.16),
    step: (l) => {
      this.thud(0.45 * l, 125, 0.07);
      this.burst(0.05, 1500, 0.2 * l, 0, "lowpass", 300);
    },
    // A magnet lets go and takes hold.
    boot: (l) => {
      this.thud(0.4 * l, 190, 0.06);
      this.beep(610, 0.02, 0.05 * l);
      this.burst(0.05, 3000, 0.12 * l, 0, "lowpass", 600);
    },
    grass: (l) => this.sigh(0.13, 1900, 0.13 * l),
    rung: (l) => {
      this.thud(0.3 * l, 240, 0.08);
      this.beep(830, 0.03, 0.04 * l);
    },
    door: (l) => {
      this.sigh(0.42, 900, 0.3 * l);
      this.thud(0.35 * l, 150, 0.09, 0.4);
    },
    shot: (l) => {
      this.burst(0.16, 3800, 0.9 * l);
      this.thud(0.8 * l, 210, 0.09);
    },
    recoil: (l) => this.thud(0.4 * l, 150, 0.08),
    chip: (l) => this.patter(1, 0.02, 0.5 * l),
    magazine: (l) => this.patter(2, 0.05, 0.6 * l),
    struck: (l) => this.thud(1.1 * l, 120, 0.18),
    breath: (l) => {
      this.sigh(0.9, 1150, 0.13 * l);
      this.sigh(1.1, 620, 0.15 * l, 1);
    },
    "tone-hit": () => this.beep(1320, 0.09, 0.2),
    "tone-kill": () => {
      this.beep(880, 0.12, 0.2);
      this.beep(1320, 0.3, 0.2, 0.13);
    },
    "tone-fault": () => this.beep(520, 0.22, 0.12),
    "tone-air": () => this.beep(760, 0.5, 0.14),
    "tone-crew": () => this.beep(330, 0.4, 0.16),
    "tone-boarding": () => this.beep(560, 0.4, 0.2),
    // Two tones, unlike those for missiles
    "tone-boarders": () => {
      this.beep(392, 0.16, 0.12);
      this.beep(294, 0.2, 0.12, 0.18);
    },
    "tone-missile": () => this.beep(620, 0.3, 0.2),
    "tone-near": () => this.beep(880, 0.07, 0.16),
    "tone-near-late": () => this.beep(1150, 0.07, 0.16),
    "tone-taken": () => [660, 880, 1320].forEach((hz, i) => this.beep(hz, 0.22, 0.2, 0.16 * i)),
    "tone-lost": () => [520, 390, 260].forEach((hz, i) => this.beep(hz, 0.22, 0.2, 0.16 * i)),
    "tone-hull": () => this.beep(440, 0.16, 0.09),
    "tone-aim": () => this.beep(1320, 0.05, 0.14, 0.03),
    "tone-down": () => this.beep(1760, 0.05, 0.14, 0.03),
    "tone-struck": () => this.beep(1500, 0.03, 0.08),
  };

  cue({ sound, through, loud }: Cue): void {
    if (loud < 0.02 || (this.busy > MOST && loud < 0.5)) return;
    this.way = this.ways[through];
    this.recipes[sound](loud);
  }

  update({ ways, hum, cues }: Heard): void {
    const t = this.ctx.currentTime;
    for (const [k, w] of Object.entries(ways) as [Through, Heard["ways"][Through]][]) {
      this.lead(this.ways[k].in.gain, w.gain, t, 0.15);
      this.lead(this.ways[k].tone.frequency, w.hz, t, 0.15);
    }
    for (const k of Object.keys(hum) as (keyof Hum)[]) this.hums[k](hum[k], t);
    for (const c of cues) this.cue(c);
  }

  setOn(on: boolean): void {
    this.out.gain.setTargetAtTime(on ? LOUD : 0, this.ctx.currentTime, 0.02);
  }

  dispose(): void {
    if (this.ctx instanceof AudioContext) void this.ctx.close();
  }
}
