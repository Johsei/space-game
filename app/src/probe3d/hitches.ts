// Notes every picture that came much too late, and what was going on right before it (AP-58, docs/LEISTUNG.md). A test
// flight measures a calm scene; what makes a real flight stutter only shows in a real flight. Kept until the page is
// closed; on the page "Messflug" the player can send it.

export interface Hitch {
  /** Seconds since this page was opened. */
  s: number;
  /** How long the picture was on the screen, how much of it the scripts of the last one took, and what is usual, ms. */
  ms: number;
  scripts: number;
  usual: number;
  /** What was new in it: shaders, big textures, a change of view … */
  why: string[];
}

/** Longer than this and this many times the usual is one, ms. */
const [LATE_MS, LATE] = [34, 2.2];
/** The page was in the background, ms. */
const AWAY_MS = 2500;
const KEPT = 60;
/** Smaller things are nothing one would notice, bytes. */
const BIG_B = 1_000_000;

export class Hitches {
  readonly list: Hitch[] = [];
  /** Pictures and seconds that were watched. */
  pictures = 0;
  seconds = 0;
  /** What pictures take when nothing happens, ms. */
  usual = 16.7;
  /** A test flight stands still on purpose. */
  paused = false;
  private why = new Map<string, number>();
  private bytes = { texture: 0, upload: 0 };

  /** Something out of the ordinary goes into the next picture. */
  note(what: string, times = 1): void {
    this.why.set(what, (this.why.get(what) ?? 0) + times);
  }

  add(kind: "texture" | "upload", bytes: number): void {
    this.bytes[kind] += bytes;
  }

  /** The last picture was on the screen for `ms`. */
  frame(ms: number, scripts: number, now: number): void {
    const { why, bytes } = this;
    if (ms <= AWAY_MS && !this.paused) {
      this.pictures++;
      this.seconds += ms / 1000;
      if (ms > LATE_MS && ms > LATE * this.usual) {
        const what = [...why].map(([name, n]) => (n > 1 ? `${name}-${n}` : name));
        for (const k of ["texture", "upload"] as const) if (bytes[k] > BIG_B) what.push(`${k}-${Math.round(bytes[k] / 1e6)}MB`);
        this.list.push({ s: now / 1000, ms, scripts, usual: this.usual, why: what });
        // The worst are the most interesting ones.
        if (this.list.length > KEPT) this.list.splice(this.list.indexOf(this.list.reduce((a, b) => (b.ms < a.ms ? b : a))), 1);
      }
      // A phone that always takes this long is slow, it does not stutter.
      this.usual += (Math.min(ms, 3 * this.usual, 100) - this.usual) / 30;
    }
    why.clear();
    bytes.texture = bytes.upload = 0;
  }

  forget(): void {
    this.list.length = 0;
    this.pictures = this.seconds = 0;
  }
}

/** Of this page. */
export const hitches = new Hitches();

type Size = Iterable<number> | GPUExtent3DDict;
const size = (s: Size): number => {
  const { width, height = 1, depthOrArrayLayers = 1 } = Symbol.iterator in Object(s)
    ? (([width, height, depthOrArrayLayers]) => ({ width, height, depthOrArrayLayers }))([...(s as Iterable<number>)]) : (s as GPUExtent3DDict);
  return width * height * depthOrArrayLayers;
};

/** Notes what is asked of the graphics chip besides drawing. */
export function watchChip(device: GPUDevice, to = hitches): void {
  const { queue } = device;
  const texture = device.createTexture.bind(device);
  // Four bytes for a dot is near enough; what counts is whether it was much.
  device.createTexture = (d) => (to.add("texture", 4 * size(d.size)), texture(d));
  for (const make of ["createRenderPipeline", "createRenderPipelineAsync"] as const) {
    const was = device[make].bind(device) as (d: GPURenderPipelineDescriptor) => never;
    device[make] = ((d: GPURenderPipelineDescriptor) => (to.note("shader"), was(d))) as never;
  }
  const buffer = queue.writeBuffer.bind(queue) as (...a: unknown[]) => void;
  queue.writeBuffer = ((...a: unknown[]) => {
    to.add("upload", (a[4] as number | undefined) ?? (a[2] as ArrayBuffer).byteLength);
    buffer(...a);
  }) as typeof queue.writeBuffer;
  const write = queue.writeTexture.bind(queue) as (...a: unknown[]) => void;
  queue.writeTexture = ((...a: unknown[]) => (to.add("upload", 4 * size(a[3] as Size)), write(...a))) as typeof queue.writeTexture;
  const copy = queue.copyExternalImageToTexture.bind(queue) as (...a: unknown[]) => void;
  queue.copyExternalImageToTexture = ((...a: unknown[]) => (to.add("upload", 4 * size(a[2] as Size)), copy(...a))) as typeof queue.copyExternalImageToTexture;
}
