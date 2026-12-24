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

/** Level to start with. An iPhone with WebGPU holds 60 frames per second at the highest one
 *  (measured in AP-11a); without WebGPU the same picture is much slower. */
export function bestQuality(webgpu: boolean): QualityKey {
  return webgpu ? "high" : "medium";
}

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

/** Lowers the resolution when frames take too long and raises it again carefully. A phone
 *  never draws faster than its screen, so spare power does not show: going up is a trial, and
 *  each failed trial doubles the wait for the next one. */
export class AdaptiveScale {
  scale = 1;
  private sum = 0;
  private count = 0;
  private calm = 0;
  private patience = 4;
  private raised = false;

  /** Feeds one frame time in ms; true when `scale` has changed. */
  frame(ms: number): boolean {
    // A pause (tab in the background) says nothing about the speed.
    if (ms > 250) return false;
    this.sum += ms;
    this.count++;
    if (this.sum < 1000) return false;
    const mean = this.sum / this.count;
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
    if (this.scale === 1 || this.calm < this.patience) return false;
    this.calm = 0;
    this.raised = true;
    this.scale = Math.min(1, this.scale * 1.1);
    return true;
  }
}
