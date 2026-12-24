// Quality levels and frame statistics of flight mode and graphics probe (AP-11a). Plain logic, no three.js.

export type QualityKey = "low" | "medium" | "high";

export interface Quality {
  /** Upper limit of the device pixel ratio. */
  maxPixelRatio: number;
  /** Side of the shadow map in texels. */
  shadowMap: number;
  debris: number;
  /** Glow around bright things. */
  bloom: boolean;
  /** Soft contact shadows, costs a normal buffer and gives up hardware anti-aliasing. */
  ambientOcclusion: boolean;
  /** Ships in the other berths throw shadows, and small parts are drawn from this share of the usual distance on. */
  parkedShadows: boolean;
  detail: number;
  /** Fine cloud structure and cloud shadows on the Earth. */
  cloudDetail: boolean;
}

export const QUALITY: Record<QualityKey, Quality> = {
  low: { maxPixelRatio: 1.25, shadowMap: 1024, debris: 120, bloom: false, ambientOcclusion: false, parkedShadows: false, detail: 0.3, cloudDetail: false },
  medium: { maxPixelRatio: 2, shadowMap: 2048, debris: 500, bloom: true, ambientOcclusion: false, parkedShadows: false, detail: 0.7, cloudDetail: true },
  high: { maxPixelRatio: 2.5, shadowMap: 4096, debris: 2000, bloom: true, ambientOcclusion: true, parkedShadows: true, detail: 1, cloudDetail: true },
};

const LEVELS: readonly QualityKey[] = ["low", "medium", "high"];

/** Level to start with. An iPhone with WebGPU holds 60 frames per second at the highest one
 *  (measured in AP-11a); without WebGPU the same picture is much slower, and phones with Android
 *  differ a lot. */
export function bestQuality(webgpu: boolean, android: boolean): QualityKey {
  return LEVELS[1 + (webgpu ? 1 : 0) - (android ? 1 : 0)];
}

/** What to draw at: the level the player has `chosen`, or by itself the `best` one unless this device
 *  has failed there (`held`, see `AdaptiveScale.strained`). */
export function levelFor(chosen: QualityKey | undefined, held: QualityKey | undefined, best: QualityKey): QualityKey {
  if (chosen) return chosen;
  return held && LEVELS.indexOf(held) < LEVELS.indexOf(best) ? held : best;
}

/** The next level down; the lowest stays. */
export const below = (q: QualityKey): QualityKey => LEVELS[Math.max(0, LEVELS.indexOf(q) - 1)];

export interface FrameStats {
  /** Mean frames per second. */
  fps: number;
  /** Frames per second in the slowest 1 % of the frames: what stutter feels like. */
  low: number;
  frames: number;
}

/** Statistics over frame times in ms; undefined without frames. */
export function frameStats(times: readonly number[]): FrameStats | undefined {
  if (times.length === 0) return undefined;
  const mean = (t: readonly number[]) => t.reduce((a, b) => a + b, 0) / t.length;
  const slowest = [...times].sort((a, b) => b - a).slice(0, Math.max(1, Math.round(times.length / 100)));
  return { fps: 1000 / mean(times), low: 1000 / mean(slowest), frames: times.length };
}

const MIN_SCALE = 0.5;
const PATIENCE_S = 4;
/** Below this share of the resolution the next level down looks better, and after so many seconds in
 *  which nothing better held the device is taken for too slow. */
const BLURRED = 0.62;
const TRIED_S = 12;
/** One gap longer than this is a pause: the tab was in the background. More in a row are a device
 *  that is far too slow, ms. */
const PAUSE_MS = 250;
/** Slower than this nobody can steer, ms; after so many seconds of it, coarse as the picture is by
 *  then, there is nothing to wait for. */
const CRAWL_MS = 100;
const CRAWL_S = 3;

/** Lowers the resolution when frames take too long and raises it again carefully. A phone
 *  never draws faster than its screen, so spare power does not show: going up is a trial, and
 *  each failed trial doubles the wait for the next one. */
export class AdaptiveScale {
  scale = 1;
  private sum = 0;
  private count = 0;
  private calm = 0;
  private patience = PATIENCE_S;
  private raised = false;
  private blurred = 0;
  private crawled = 0;
  private long = false;

  /** The level asks for more than this device can do for long. */
  get strained(): boolean {
    return this.blurred >= TRIED_S || this.hopeless;
  }

  /** Nobody can fly like this. */
  get hopeless(): boolean {
    return this.crawled >= CRAWL_S;
  }

  /** Feeds one frame time in ms; true when `scale` has changed. */
  frame(ms: number): boolean {
    const pause = ms > PAUSE_MS && !this.long;
    this.long = ms > PAUSE_MS;
    if (pause) return false;
    this.sum += ms;
    this.count++;
    if (this.sum < 1000) return false;
    const mean = this.sum / this.count;
    // On the way up again after a moment of stutter the picture is coarse too, but that passes.
    if (this.scale >= BLURRED) this.blurred = 0;
    else if (mean > 19 || this.patience > PATIENCE_S) this.blurred += this.sum / 1000;
    this.crawled = this.scale < BLURRED && mean > CRAWL_MS ? this.crawled + this.sum / 1000 : 0;
    this.sum = 0;
    this.count = 0;
    if (mean > 19) {
      if (this.raised) this.patience = Math.min(this.patience * 2, 64);
      this.raised = false;
      this.calm = 0;
      const next = Math.max(MIN_SCALE, this.scale * (mean > 28 ? 0.8 : 0.9));
      if (next === this.scale) return false;
      this.scale = next;
      return true;
    }
    this.calm++;
    if (this.calm < this.patience) return false;
    // What was raised has held: stutter from now on is no failed trial.
    this.raised = false;
    if (this.scale === 1) return false;
    this.calm = 0;
    this.raised = true;
    this.scale = Math.min(1, this.scale * 1.1);
    return true;
  }
}

/** Losses longer ago than this do not count, ms, and so many at most until nothing more is tried. */
const LOSSES_MS = 120_000;
const MOST_LOSSES = 5;

/** The graphics chip can drop a picture at any time: phones short of memory do it, and so does a
 *  driver that crashes. Keeps count of it. */
export class Losses {
  private at: number[] = [];

  /** What to do after a loss at `now`, ms: draw the same again, something plainer, or give up. */
  add(now: number): "again" | "plainer" | "enough" {
    this.at = [...this.at.filter((t) => now - t < LOSSES_MS), now];
    return this.at.length === 1 ? "again" : this.at.length <= MOST_LOSSES ? "plainer" : "enough";
  }
}
