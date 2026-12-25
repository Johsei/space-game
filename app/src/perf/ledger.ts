// What a page asks of the graphics chip, counted at WebGPU itself (AP-44): what lies in memory and who put it there (pictures
// in the main memory too), every pass with its draws and the bytes it moves, uploads, new pipelines, and how long each pass
// took. It knows nothing of the game or of three.js, so it counts everything, and it works on a phone as well as in the
// container. Install it before the first device is asked for. While it runs drawing takes a little longer: never leave it on.

/** One kind of pass within a stretch of time, all of the same target taken together. */
export interface PassSum {
  /** Names of the textures drawn into, as the renderer calls them. */
  name: string;
  width: number;
  height: number;
  samples: number;
  /** Formats, colour first. */
  formats: string;
  times: number;
  draws: number;
  vertices: number;
  /** Bytes that go from and to the main memory for the target alone. On the chips of phones this costs time and heat: they
   *  work in tiles, and whatever is kept is written out. */
  loadedB: number;
  storedB: number;
  /** Time on the graphics chip, ms; missing where the browser does not tell. */
  ms?: number;
}

export interface Take {
  /** Refreshes of the screen, and how many of them showed a new picture. */
  frames: number;
  pictures: number;
  seconds: number;
  passes: PassSum[];
  submits: number;
  bufferWrites: number;
  bufferB: number;
  textureWrites: number;
  textureB: number;
  /** Pictures from the page (canvas, bitmap) copied into a texture. */
  copies: number;
  bindGroups: number;
  /** Made while drawing: each of them can hold up the picture. */
  pipelines: string[];
}

export interface Held {
  /** The first two lie in the memory of the graphics chip. The others are pictures in the main memory: a phone counts both
   *  together when it decides that a page has had enough. */
  kind: "texture" | "buffer" | "bitmap" | "canvas";
  name: string;
  /** Size, format and samples of a texture. */
  what: string;
  bytes: number;
  /** Never leaves the memory of the tiles where the chip has one. */
  transient: boolean;
  /** Where it was made, if `stacks` is on. */
  stack?: string;
}

/** Bytes a texel, for what a renderer uses. Compressed formats by the block of 4 × 4. */
const TEXEL: Record<string, number> = {
  r8unorm: 1, r8uint: 1, r8sint: 1, r8snorm: 1, rg8unorm: 2, rg8snorm: 2, r16uint: 2, r16float: 2, r16unorm: 2, rgba8unorm: 4, "rgba8unorm-srgb": 4, rgba8uint: 4, rgba8snorm: 4,
  bgra8unorm: 4, "bgra8unorm-srgb": 4, rg16float: 4, rg16unorm: 4, r32float: 4, r32uint: 4, rgb10a2unorm: 4, rg11b10ufloat: 4, rgb9e5ufloat: 4, rgba16float: 8, rgba16unorm: 8, rg32float: 8,
  rgba32float: 16, depth16unorm: 2, depth24plus: 4, "depth24plus-stencil8": 4, depth32float: 4, "depth32float-stencil8": 8, stencil8: 1,
};
const texel = (format: string): number => TEXEL[format] ?? (/^(bc1|bc4|etc2-rgb8|eac-r11)/.test(format) ? 0.5 : /^(bc|etc2|eac|astc-4x4)/.test(format) ? 1 : 4);

/** Flags of WebGPU by their numbers: a page without WebGPU has no names for them. */
const TRANSIENT = 0x20;
const [MAP_READ, COPY_SRC, COPY_DST, QUERY_RESOLVE] = [0x1, 0x4, 0x8, 0x200];

interface Sized {
  width: number;
  height: number;
  depthOrArrayLayers: number;
  mipLevelCount: number;
  sampleCount: number;
  format: string;
  usage: number;
}

export function textureBytes(t: Sized): number {
  let texels = 0;
  for (let level = 0; level < t.mipLevelCount; level++) {
    texels += Math.max(1, t.width >> level) * Math.max(1, t.height >> level) * t.depthOrArrayLayers;
  }
  return texels * t.sampleCount * texel(t.format);
}

/** What one attachment moves: it is read before the pass and written after it only if somebody asked for it. */
export function traffic(t: Sized, load: boolean, store: boolean): { loadedB: number; storedB: number } {
  const bytes = t.usage & TRANSIENT ? 0 : t.width * t.height * t.sampleCount * texel(t.format);
  return { loadedB: load ? bytes : 0, storedB: store ? bytes : 0 };
}

interface Thing extends Held {
  ref: WeakRef<object>;
  /** All of it goes when its device is destroyed. */
  device?: GPUDevice;
}

/** A canvas that shows on the screen by itself has a picture there, one waiting and one being drawn. */
const CHAIN = 3;

interface Page {
  set: GPUQuerySet;
  from: GPUBuffer;
  to: GPUBuffer;
  used: PassSum[];
  busy: boolean;
}

/** Passes that can be timed in one picture, and pictures that may wait for their times. */
const PASSES = 96;
const PAGES = 6;

type Fn = (this: never, ...a: never[]) => unknown;

export class Ledger {
  /** Keep where everything was made. */
  stacks = false;
  /** Nothing reaches the chip any more: whatever still takes time then is the work of the scripts alone. */
  mute = false;
  /** What was dropped without a word: it lay in memory until the garbage collector came. */
  dropped = { count: 0, bytes: 0 };
  private readonly things = new Map<number, Thing>();
  private readonly ids = new WeakMap<object, number>();
  private next = 0;
  private readonly gone = new FinalizationRegistry<number>((id) => {
    const t = this.things.get(id);
    if (!t) return;
    this.dropped.count++;
    this.dropped.bytes += t.bytes;
    this.things.delete(id);
  });
  private readonly views = new WeakMap<GPUTextureView, GPUTexture>();
  private readonly screens = new WeakSet<GPUTexture>();
  private readonly open = new WeakMap<object, PassSum>();
  private sums = new Map<string, PassSum>();
  private take_ = this.fresh();
  private since = 0;
  private shown = false;
  private device?: GPUDevice;
  private readonly pages: Page[] = [];
  private page?: Page;

  private fresh(): Omit<Take, "passes" | "seconds"> {
    return { frames: 0, pictures: 0, submits: 0, bufferWrites: 0, bufferB: 0, textureWrites: 0, textureB: 0, copies: 0, bindGroups: 0, pipelines: [] };
  }

  /** Starts counting, from the first device on. Whether there is anything to count. */
  install(): boolean {
    const g = globalThis as { GPUDevice?: { prototype: GPUDevice } };
    if (!g.GPUDevice) return false;
    const self = this;
    /** Runs `then` after the original, with its answer. */
    const after = <T extends object>(of: { prototype: T }, name: keyof T, then: (me: T, a: never[], made: never) => void) => {
      const original = of.prototype[name] as Fn;
      (of.prototype[name] as Fn) = function (this: T, ...a: never[]) {
        const made = original.apply(this as never, a);
        then(this, a, made as never);
        return made;
      } as Fn;
    };
    const count = (key: "submits" | "copies" | "bindGroups") => () => void this.take_[key]++;

    after(GPUDevice, "createTexture", (device, _a, t: GPUTexture) => this.hold(t, {
      kind: "texture", name: t.label, bytes: textureBytes(t), transient: (t.usage & TRANSIENT) !== 0, device,
      what: `${t.width}×${t.height}${t.depthOrArrayLayers > 1 ? `×${t.depthOrArrayLayers}` : ""} ${t.format}${t.sampleCount > 1 ? ` ×${t.sampleCount}` : ""}`,
    }));
    after(GPUDevice, "createBuffer", (device, _a, b: GPUBuffer) => this.hold(b, { kind: "buffer", name: b.label, what: "", bytes: b.size, transient: false, device }));
    after(GPUTexture, "destroy", (t) => this.release(t));
    after(GPUBuffer, "destroy", (b) => this.release(b));
    after(GPUDevice, "destroy", (d) => {
      for (const [id, t] of this.things) if (t.device === d) this.things.delete(id);
    });
    const { createImageBitmap: decode } = globalThis;
    globalThis.createImageBitmap = async (...a: unknown[]) => {
      const b = await (decode as (...a: unknown[]) => Promise<ImageBitmap>)(...a);
      this.hold(b, { kind: "bitmap", name: "", what: `${b.width}×${b.height}`, bytes: 4 * b.width * b.height, transient: false });
      return b;
    };
    after(ImageBitmap, "close", (b) => this.release(b));
    for (const of of [HTMLCanvasElement, OffscreenCanvas] as { prototype: HTMLCanvasElement }[]) {
      after(of, "getContext", (c, [as]: string[]) => {
        if (!this.ids.has(c)) this.hold(c, { kind: "canvas", name: as, what: "", bytes: 0, transient: false });
      });
    }
    after(GPUTexture, "createView", (t, _a, v: GPUTextureView) => void this.views.set(v, t));
    after(GPUCanvasContext, "getCurrentTexture", (_c, _a, t: GPUTexture) => {
      this.screens.add(t);
      this.shown = true;
    });
    after(GPUDevice, "createBindGroup", count("bindGroups"));
    for (const how of ["createRenderPipeline", "createRenderPipelineAsync"] as const) {
      after(GPUDevice, how, (_d, [p]: GPURenderPipelineDescriptor[]) => void this.take_.pipelines.push(p.label || p.fragment?.module.label || "?"));
    }
    const { submit } = GPUQueue.prototype;
    GPUQueue.prototype.submit = function (work) {
      self.take_.submits++;
      if (!self.mute) submit.call(this, work);
    };
    after(GPUQueue, "copyExternalImageToTexture", count("copies"));
    after(GPUQueue, "writeBuffer", (_q, a: unknown[]) => {
      const data = a[2] as ArrayBufferView | ArrayBuffer;
      const unit = "BYTES_PER_ELEMENT" in data ? (data as Uint8Array).BYTES_PER_ELEMENT : 1;
      this.take_.bufferWrites++;
      this.take_.bufferB += a[4] === undefined ? data.byteLength : (a[4] as number) * unit;
    });
    after(GPUQueue, "writeTexture", (_q, a: unknown[]) => {
      this.take_.textureWrites++;
      this.take_.textureB += (a[1] as ArrayBufferView).byteLength;
    });

    const begin = GPUCommandEncoder.prototype.beginRenderPass;
    GPUCommandEncoder.prototype.beginRenderPass = function (d) {
      const sum = self.pass(d);
      const pass = begin.call(this, d.timestampWrites ? d : { ...d, timestampWrites: self.watch(sum) });
      self.open.set(pass, sum);
      return pass;
    };
    const drawn = (n: (a: number[]) => number) => (p: object, a: number[]) => {
      const sum = this.open.get(p);
      if (!sum) return;
      sum.draws++;
      sum.vertices += n(a);
    };
    after(GPURenderPassEncoder, "draw", drawn(([n, times = 1]) => n * times) as never);
    after(GPURenderPassEncoder, "drawIndexed", drawn(([n, times = 1]) => n * times) as never);
    after(GPURenderPassEncoder, "drawIndirect", drawn(() => 0) as never);
    after(GPURenderPassEncoder, "drawIndexedIndirect", drawn(() => 0) as never);

    const ask = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (d) {
      const device = await ask.call(this, d);
      self.open_(device);
      return device;
    };
    this.since = performance.now();
    const loop = () => {
      requestAnimationFrame(loop);
      this.take_.frames++;
      if (this.shown) this.take_.pictures++;
      this.shown = false;
      this.turn();
    };
    requestAnimationFrame(loop);
    return true;
  }

  /** What has been asked for since the last time, and starts anew. Times of the last few pictures come a little later. */
  take(): Take {
    const now = performance.now();
    const taken = { ...this.take_, seconds: (now - this.since) / 1000, passes: [...this.sums.values()].filter((p) => p.times > 0) };
    this.since = now;
    this.take_ = this.fresh();
    this.sums = new Map();
    return taken;
  }

  /** Everything that has not been given back. */
  held(): Held[] {
    return [...this.things.values()].map(({ ref, device: _, ...t }) => {
      if (t.kind !== "canvas") return t;
      // Canvases change their size.
      const c = ref.deref() as HTMLCanvasElement | undefined;
      return { ...t, what: `${c?.width}×${c?.height}`, bytes: c ? 4 * c.width * c.height * (t.name === "2d" ? 1 : CHAIN) : 0 };
    });
  }

  /** Bytes by kind, without what never leaves the memory of the tiles. */
  bytes(): Record<Held["kind"], number> {
    const sums = { texture: 0, buffer: 0, bitmap: 0, canvas: 0 };
    for (const t of this.held()) if (!t.transient) sums[t.kind] += t.bytes;
    return sums;
  }

  private hold(of: object, t: Omit<Thing, "ref" | "stack">): void {
    const id = ++this.next;
    this.ids.set(of, id);
    this.gone.register(of, id);
    this.things.set(id, { ...t, ref: new WeakRef(of), ...(this.stacks && { stack: new Error().stack?.split("\n").slice(4, 16).join("\n") }) });
  }

  private release(of: object): void {
    const id = this.ids.get(of);
    if (id !== undefined) this.things.delete(id);
  }

  private pass(d: GPURenderPassDescriptor): PassSum {
    const textures: { t: GPUTexture; load: boolean; store: boolean; resolve?: boolean }[] = [];
    const from = (v: GPUTextureView | GPUTexture) => ("format" in v ? v : this.views.get(v));
    for (const c of d.colorAttachments) {
      if (!c) continue;
      const t = from(c.view);
      if (t) textures.push({ t, load: c.loadOp === "load", store: c.storeOp === "store" });
      const r = c.resolveTarget && from(c.resolveTarget);
      if (r) textures.push({ t: r, load: false, store: true, resolve: true });
    }
    const z = d.depthStencilAttachment;
    const depth = z && from(z.view);
    if (depth) textures.push({ t: depth, load: z.depthLoadOp === "load", store: z.depthStoreOp === "store" });
    const first = textures[0]?.t;
    const name = textures.filter((x) => !x.resolve).map(({ t }) => (this.screens.has(t) ? "screen" : t.label || "?")).join(" + ");
    const key = `${name} ${first?.width}×${first?.height}`;
    let sum = this.sums.get(key);
    if (!sum) {
      sum = {
        name, width: first?.width ?? 0, height: first?.height ?? 0, samples: first?.sampleCount ?? 1, formats: textures.filter((x) => !x.resolve).map(({ t }) => t.format).join(" "),
        times: 0, draws: 0, vertices: 0, loadedB: 0, storedB: 0,
      };
      this.sums.set(key, sum);
    }
    sum.times++;
    for (const { t, load, store } of textures) {
      const b = traffic(t, load, store);
      sum.loadedB += b.loadedB;
      sum.storedB += b.storedB;
    }
    return sum;
  }

  // --- time ------------------------------------------------------------------------------

  private open_(device: GPUDevice): void {
    if (this.device || !device.features.has("timestamp-query")) return;
    this.device = device;
    void device.lost.then(() => {
      this.device = undefined;
      this.pages.length = 0;
      this.page = undefined;
    });
  }

  /** Where the chip shall write when it begins and ends a pass. */
  private watch(sum: PassSum): GPURenderPassTimestampWrites | undefined {
    const { device } = this;
    if (!device) return undefined;
    this.page ??= this.pages.find((p) => !p.busy) ?? this.newPage(device);
    const { page } = this;
    if (!page || page.used.length === PASSES) return undefined;
    const at = 2 * page.used.length;
    page.used.push(sum);
    return { querySet: page.set, beginningOfPassWriteIndex: at, endOfPassWriteIndex: at + 1 };
  }

  private newPage(device: GPUDevice): Page | undefined {
    if (this.pages.length === PAGES) return undefined;
    const size = 16 * PASSES;
    const page: Page = {
      set: device.createQuerySet({ type: "timestamp", count: 2 * PASSES }), used: [], busy: false,
      from: device.createBuffer({ label: "ledger", size, usage: QUERY_RESOLVE | COPY_SRC }),
      to: device.createBuffer({ label: "ledger", size, usage: COPY_DST | MAP_READ }),
    };
    this.pages.push(page);
    return page;
  }

  /** A picture is done: sends its times on their way. */
  private turn(): void {
    const { page, device } = this;
    if (!page || !device || page.used.length === 0) return;
    this.page = undefined;
    page.busy = true;
    const { used } = page;
    page.used = [];
    const e = device.createCommandEncoder({ label: "ledger" });
    e.resolveQuerySet(page.set, 0, 2 * used.length, page.from, 0);
    e.copyBufferToBuffer(page.from, 0, page.to, 0, 16 * used.length);
    device.queue.submit([e.finish()]);
    page.to.mapAsync(1, 0, 16 * used.length).then(() => {
      const t = new BigUint64Array(page.to.getMappedRange(0, 16 * used.length));
      used.forEach((sum, i) => {
        // Safari rounds to 1 ms with a random shift, so only the mean over many pictures says something.
        const ms = Number(t[2 * i + 1] - t[2 * i]) / 1e6;
        if (ms >= 0 && ms < 10_000) sum.ms = (sum.ms ?? 0) + ms;
      });
      page.to.unmap();
      page.busy = false;
    }, () => {});
  }
}
