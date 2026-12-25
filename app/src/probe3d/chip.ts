// Getting at the graphics chip through WebGPU, and not losing it. Since version 27 Safari resets the chip when a command
// has waited for more than three seconds, even if it only stood behind others, and then says no to the whole page for a
// while (WebKit bug 333642). three.js takes the first no for an answer and draws with the much slower WebGL.

type Gpu = { requestAdapter(options?: object): Promise<unknown> };

/** Pauses before asking again, ms. */
const AGAIN = [300, 700, 1500];
/** Pictures the chip may be behind. With fewer it would wait for us, with more commands grow old. */
const BEHIND = 3;

/** What has happened on this page. */
export const chip: {
  /** Drawn with, last time. */
  backend?: "WebGPU" | "WebGL 2";
  /** Has WebGPU ever worked here? Then a no is not the last word. */
  had: boolean;
  /** So often the chip has dropped a picture, and what the browser said last. */
  losses: number;
  why: string;
} = { had: false, losses: 0, why: "" };

/** Whether there is a chip for WebGPU; asks again where a no may be only for now. */
export async function granted(gpu: Gpu | undefined, safari: boolean, wait: (ms: number) => Promise<unknown> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<boolean> {
  if (!gpu) return false;
  for (const pause of [0, ...(chip.had || safari ? AGAIN : [])]) {
    if (pause) await wait(pause);
    if (await gpu.requestAdapter({ featureLevel: "compatibility" }).catch(() => null)) return true;
  }
  return false;
}

export const isSafari = (agent: string): boolean => /Version\/\S+ .*Safari\//.test(agent) && !/Chrome|Chromium|Android/.test(agent);

/** Counts the pictures that are under way. */
export class Queue {
  private under = 0;
  /** So many pictures were left out because the chip was behind. */
  skipped = 0;
  get full(): boolean {
    return this.under >= BEHIND;
  }
  /** `done`: when everything handed over so far is through. */
  add(done: Promise<unknown>): void {
    this.under++;
    const less = () => void this.under--;
    done.then(less, less);
  }
}
