// Quality levels and frame statistics of the flight (AP-11a). Plain logic, no three.js.

export type QualityKey = "low" | "medium" | "high" | "ultra";

export interface Quality {
  /** Upper limit of the device pixel ratio the scene is drawn in, unless the player wants all of it. */
  maxPixelRatio: number;
  /** The picture is then enlarged to every pixel of the screen, along its edges. The weakest devices leave that to the
   *  browser, which blurs it. */
  enlarge: boolean;
  /** Side of the shadow map around the ship in texels, and of the wide one for stations and whatever else is near. */
  shadowMap: number;
  wideShadow: number;
  /** Glow around bright things. */
  bloom: boolean;
  /** Soft contact shadows, costs a normal buffer and gives up hardware anti-aliasing. */
  ambientOcclusion: boolean;
  /** Ships in the other berths throw shadows, and small parts are drawn from this share of the usual distance on. */
  parkedShadows: boolean;
  detail: number;
  /** The Earth: side of its maps in texels, looks towards the Sun for the shadows of its clouds, and steps down
   *  through the clouds along the line of sight (0: they lie flat). */
  earth: { size: number; shadows: number; steps: number };
  /** Everything a computer with a real graphics card has time for: contact shadows in full resolution, metal that
   *  mirrors the true Earth, and what a good lens adds. */
  cinema: boolean;
  /** Side of the painted surfaces in texels: outside, inside and people. */
  texels: number;
}

export const QUALITY: Record<QualityKey, Quality> = {
  low: { maxPixelRatio: 1.25, enlarge: false, shadowMap: 1024, wideShadow: 1024, bloom: false, ambientOcclusion: false, parkedShadows: false, detail: 0.3, earth: { size: 1024, shadows: 4, steps: 0 }, cinema: false, texels: 512 },
  medium: { maxPixelRatio: 2, enlarge: true, shadowMap: 2048, wideShadow: 1536, bloom: true, ambientOcclusion: false, parkedShadows: false, detail: 0.7, earth: { size: 1536, shadows: 6, steps: 4 }, cinema: false, texels: 1024 },
  high: { maxPixelRatio: 2.25, enlarge: true, shadowMap: 4096, wideShadow: 2048, bloom: true, ambientOcclusion: true, parkedShadows: true, detail: 1, earth: { size: 2048, shadows: 9, steps: 7 }, cinema: false, texels: 1024 },
  ultra: { maxPixelRatio: 3, enlarge: true, shadowMap: 4096, wideShadow: 3072, bloom: true, ambientOcclusion: true, parkedShadows: true, detail: 2, earth: { size: 2560, shadows: 14, steps: 11 }, cinema: true, texels: 2048 },
};

/** What a phone draws at the highest level: every effect, but pictures of a size it has the memory for. All of it at once
 *  took about 1 GB, and Safari on an iPhone closes a page long before that (25.12.2026). Nobody sees the difference on a
 *  screen that small. */
const PHONE_ULTRA: Partial<Quality> = { maxPixelRatio: 2.5, shadowMap: 3072, wideShadow: 2048, earth: { size: 2048, shadows: 14, steps: 11 }, texels: 1024 };

/** The settings of a level, for this kind of device. */
export const qualityOf = (level: QualityKey, phone = isPhone()): Quality =>
  phone && level === "ultra" ? { ...QUALITY.ultra, ...PHONE_ULTRA } : QUALITY[level];

/** A phone or tablet: fingers, and memory that has to do for everything at once. */
function isPhone(): boolean {
  return typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(pointer: coarse)").matches
    && !window.matchMedia("(any-pointer: fine)").matches;
}

export const LEVELS: readonly QualityKey[] = ["low", "medium", "high", "ultra"];

/** Level to start with; "ultra" is only for those who choose it. An iPhone with WebGPU holds 60 frames per second at the highest one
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
  /** The longest waits for a picture: when, how long, and how much of it were our own scripts; s and ms. */
  worst?: Wait[];
}

export interface Wait { s: number; ms: number; scripts: number }

/** The `n` longest, longest first. */
export const longest = (waits: readonly Wait[], n = 3): Wait[] => [...waits].sort((a, b) => b.ms - a.ms).slice(0, n);

/** What a frame rate feels like: smooth, playable (also a phone that saves power and shows only 30), or neither. */
export const rateTone = (fps: number): "good" | "warn" | "bad" => (fps >= 50 ? "good" : fps >= 28 ? "warn" : "bad");

/** Statistics over frame times in ms; undefined without frames. */
export function frameStats(times: readonly number[]): FrameStats | undefined {
  if (times.length === 0) return undefined;
  const mean = (t: readonly number[]) => t.reduce((a, b) => a + b, 0) / t.length;
  const slowest = [...times].sort((a, b) => b - a).slice(0, Math.max(1, Math.round(times.length / 100)));
  return { fps: 1000 / mean(times), low: 1000 / mean(slowest), frames: times.length };
}

const MIN_SCALE = 0.5;
/** So many smooth seconds until the resolution goes up again when the view changes anyway, and until it does so while one looks. */
const PATIENCE_S = 4;
const LONG_S = 60;
/** Slower than this is not smooth, ms: 60 pictures a second with some room. */
const SMOOTH_MS = 19;
/** For so many seconds at the coarsest resolution a device has not kept up: then it is taken for too slow. */
const TRIED_S = 12;
/** One gap longer than this is a pause: the tab was in the background. More in a row are a device
 *  that is far too slow, ms. */
const PAUSE_MS = 250;
/** So many times the usual time is a hiccup: something new was built or loaded. */
const HICCUP = 3;
/** Slower than this nobody can steer, ms; after so many seconds of it, coarse as the picture is by
 *  then, there is nothing to wait for. */
const CRAWL_MS = 100;
const CRAWL_S = 3;
/** A quarter of the pixels has to save at least this share of the time, or the pixels are not what is slow. */
const WORTH = 0.15;
/** Up to this a steady picture can be flown with: some phones draw only 30 a second to save power, whatever there is to do. */
const STEADY_MS = 36;

/** Contact shadows that were left out get another try after so many smooth seconds, and after each failed one the wait is four times as long. */
const TRY_CONTACT_S = 60;

/** Lowers the resolution when frames take too long and raises it again carefully. Before that the contact shadows go: they
 *  cost a phone 2 to 3 ms on board and are hardly missed (iPhone 14, 26.12.2026). Every step means new pictures in between,
 *  so there are few of them: down in one go to what should do, up only where the picture changes anyway (`cut`) or after a
 *  long time. A phone never draws faster than its screen, so spare power does not show: going up is a trial, and
 *  each failed trial doubles the wait for the next one. Where a coarser picture does not come any
 *  faster, the screen sets the pace, and the picture goes back to all its pixels (24.12.2026: phones
 *  that save power ended at the lowest level, one flight after the other). */
export class AdaptiveScale {
  scale: number;
  /** Without contact shadows. */
  plain = false;

  /** `least`: with 1 the picture keeps all of its pixels, and the level is what gives way. `most`: what the test of this
   *  device has found right. */
  constructor(private readonly least = MIN_SCALE, public most = 1) {
    this.scale = most;
  }

  /** All of the picture, to measure what it costs. */
  whole(): void {
    this.scale = 1;
    this.plain = false;
  }

  /** As the test has found it, after measuring. */
  back(): void {
    this.scale = this.most;
  }

  /** The picture changes altogether now: nobody sees a new resolution. True when `scale` has changed. */
  cut(): boolean {
    if (this.scale >= this.most || this.calm < this.patience) return false;
    this.calm = 0;
    this.raised = true;
    this.scale = this.most;
    return true;
  }

  /** What counts as keeping up, ms. */
  private pace = SMOOTH_MS;
  private times: number[] = [];
  private sum = 0;
  private calm = 0;
  private patience = PATIENCE_S;
  private raised = false;
  private smooth = 0;
  private untilContact = TRY_CONTACT_S;
  /** Frame time at full resolution, before it went down. */
  private full = 0;
  private tried = 0;
  private crawled = 0;
  private long = false;

  /** The level asks for more than this device can do for long. */
  get strained(): boolean {
    return this.tried >= TRIED_S || this.hopeless;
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
    this.times.push(ms);
    if (this.sum < 1000) return false;
    const usual = [...this.times].sort((a, b) => a - b)[this.times.length >> 1];
    const kept = this.times.filter((t) => t <= HICCUP * usual);
    const mean = kept.reduce((a, b) => a + b, 0) / kept.length;
    const seconds = this.sum / 1000;
    this.sum = 0;
    this.times = [];
    const slow = mean > this.pace;
    this.tried = slow && this.scale === this.least ? this.tried + seconds : 0;
    this.crawled = (this.scale < 0.62 || this.scale === this.least) && mean > CRAWL_MS ? this.crawled + seconds : 0;
    this.smooth = slow ? 0 : this.smooth + seconds;
    if (slow) {
      if (!this.plain) {
        this.plain = true;
        return false;
      }
      if (this.scale === this.most) this.full = mean;
      if (this.raised) this.patience = Math.min(this.patience * 2, 64);
      this.raised = false;
      this.calm = 0;
      if (this.scale === this.least) {
        if (mean > STEADY_MS || mean < this.full * (1 - WORTH) || this.tried < 2) return false;
        this.pace = Math.max(this.pace, mean * 1.12);
        this.tried = 0;
        this.scale = this.most;
        this.plain = false;
        return true;
      }
      this.scale = Math.max(this.least, this.scale * (mean > 1.5 * this.pace ? 0.75 : 0.88));
      return true;
    }
    this.calm += seconds;
    // What was raised has held: stutter from now on is no failed trial.
    if (this.calm > this.patience) this.raised = false;
    if (this.scale >= this.most) {
      if (this.plain && this.smooth >= this.untilContact) {
        this.plain = false;
        this.smooth = 0;
        this.untilContact *= 4;
      }
      return false;
    }
    if (this.calm < LONG_S * (this.patience / PATIENCE_S)) return false;
    this.calm = 0;
    this.raised = true;
    this.scale = Math.min(this.most, this.scale * 1.2);
    return true;
  }
}

/** So long a device that has failed at a level is not asked again, ms: by then there is a newer browser or a newer app. */
const HELD_MS = 3 * 86_400_000;

export interface Held {
  level: QualityKey;
  /** When, ms since 1970. */
  at: number;
}

export const stillHeld = (held: Held | undefined, now: number): QualityKey | undefined =>
  held && now - held.at < HELD_MS ? held.level : undefined;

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

/** What was being drawn when the page was last alive. It is put away when the page is left or covered, so whoever finds it
 *  at the start knows that the browser closed the page in the middle of it. */
export interface Drawing {
  level: QualityKey;
  /** ms since 1970. */
  at: number;
}

export interface GraphicsSettings {
  graphics?: QualityKey;
  graphicsLimit?: Held;
  /** The level that made the browser give up, until the player chooses again. */
  graphicsFell?: QualityKey;
  /** Every pixel of the screen is drawn, whatever it costs. */
  fullResolution?: boolean;
  /** It was that which made the browser give up. */
  fullFell?: boolean;
}

/** The settings after the page has died while it drew `was`: without the full resolution, or else one level lower, whoever
 *  had chosen it. */
export function afterCrash(s: GraphicsSettings, was: Drawing, now: number): GraphicsSettings {
  if (s.fullResolution) return { ...s, fullResolution: undefined, fullFell: true };
  if (was.level === "low") return s;
  return { ...s, graphics: undefined, graphicsLimit: { level: below(was.level), at: now }, graphicsFell: was.level };
}
