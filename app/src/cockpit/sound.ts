// The sound of the cabin, made on the spot: air circulation, the engine through the hull, clicks.
export class CabinSound {
  private readonly ctx = new AudioContext();
  private readonly out = this.ctx.createGain();
  private readonly engine: GainNode;

  /** Browsers only allow sound that starts from a tap: create this in its handler. */
  constructor() {
    this.out.gain.value = 0;
    this.out.gain.setTargetAtTime(0.5, this.ctx.currentTime, 0.6);
    this.out.connect(this.ctx.destination);
    const noise = this.ctx.createBuffer(1, 4 * this.ctx.sampleRate, this.ctx.sampleRate);
    const data = noise.getChannelData(0);
    // Any noise will do, it only has to sound like air.
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const loop = (hz: number, q: number, loud: number) => {
      const src = this.ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      const f = this.ctx.createBiquadFilter();
      f.type = "lowpass";
      f.frequency.value = hz;
      f.Q.value = q;
      const g = this.ctx.createGain();
      g.gain.value = loud;
      src.connect(f).connect(g).connect(this.out);
      src.start();
      return g;
    };
    loop(420, 0.4, 0.05);
    this.engine = loop(75, 1.2, 0);
    const hum = this.ctx.createOscillator();
    hum.frequency.value = 58;
    const low = this.ctx.createGain();
    low.gain.value = 0.035;
    hum.connect(low).connect(this.out);
    hum.start();
    void this.ctx.resume();
  }

  /** `g` is the thrust in multiples of the Earth's gravity. */
  update(g: number): void {
    this.engine.gain.setTargetAtTime(g > 0 ? 0.35 + Math.min(0.9, g * 0.8) : 0, this.ctx.currentTime, 0.8);
  }

  click(hz = 1300, loud = 0.12): void {
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator();
    o.type = "triangle";
    o.frequency.setValueAtTime(hz, t);
    o.frequency.exponentialRampToValueAtTime(hz * 0.6, t + 0.05);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(loud, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(g).connect(this.out);
    o.start(t);
    o.stop(t + 0.1);
  }

  dispose(): void {
    void this.ctx.close();
  }
}
