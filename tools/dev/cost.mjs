// What a picture of the game costs, counted in the running page (docs/LEISTUNG.md). For `flight.mjs … cost:name` and
// `perf.mjs`. The page lives through its pictures on a clock of its own, exactly 1/60 s apart, and nothing it draws
// reaches the graphics chip. So this takes seconds instead of minutes without one, and two runs give the same: passes and
// draws, the bytes the chip of a phone would move, memory by texture, uploads, the time of the scripts, their garbage.
import { createRequire } from "node:module";
import path from "node:path";

const app = path.resolve(import.meta.dirname, "../../app");

/** Counts from the first device on: call it before the page is opened. `stacks`: remember where everything was made. */
export async function instrument(page, { stacks = false } = {}) {
  const { buildSync } = createRequire(path.join(app, "package.json"))("esbuild");
  const { outputFiles: [js] } = buildSync({
    stdin: { contents: `import { Ledger } from "./ledger"; globalThis.ledger = new Ledger(); ledger.stacks = ${stacks}; ledger.install();`, resolveDir: path.join(app, "src/perf"), loader: "ts" },
    bundle: true, write: false, format: "iife", target: "es2022",
  });
  await page.addInitScript(js.text);
  // A flight begins with a number by chance, and with it the others around it. The same number each time, so that the same
  // code gives the same count.
  await page.addInitScript(() => {
    const chance = Math.random;
    // Nobody begins a flight in the middle of a picture. A stack for every number of a big model would take ten times as long
    // as the model.
    Math.random = () => (!window.drawing && /\/flug-/.test(new Error().stack ?? "") ? 0.25 : chance());
  });
  // React works in messages the page sends to itself.
  await page.addInitScript(() => {
    const { set } = Object.getOwnPropertyDescriptor(MessagePort.prototype, "onmessage");
    window.pageMs = 0;
    Object.defineProperty(MessagePort.prototype, "onmessage", { set(f) {
      set.call(this, f && ((e) => {
        const from = Performance.prototype.now.call(performance);
        f(e);
        window.pageMs += Performance.prototype.now.call(performance) - from;
      }));
    } });
  });
}

const sum = (list, of = (x) => x) => list.reduce((n, x) => n + of(x), 0);
const where = ({ functionName, lineNumber, columnNumber }) => functionName || `(${lineNumber + 1}:${columnNumber + 1})`;
const sorted = (map) => [...map].sort((a, b) => b[1] - a[1]);

/** Garbage by the function that made it, from a sampled profile of the heap. */
function garbage(profile) {
  const sizes = new Map();
  const walk = (n) => {
    if (n.selfSize) sizes.set(where(n.callFrame), (sizes.get(where(n.callFrame)) ?? 0) + n.selfSize);
    n.children.forEach(walk);
  };
  walk(profile.head);
  return sorted(sizes);
}

/** Time by function, ms, from a profile of the processor: each on its own, and by who was called first. */
function busy({ nodes, samples, timeDeltas }) {
  const name = new Map(nodes.map((n) => [n.id, where(n.callFrame)]));
  const above = new Map(nodes.flatMap((n) => (n.children ?? []).map((c) => [c, n.id])));
  const first = (id) => {
    let at = id;
    while (above.has(at) && name.get(above.get(at)) !== "(root)") at = above.get(at);
    return name.get(at);
  };
  const [own, by] = [new Map(), new Map()];
  samples.forEach((id, i) => {
    const ms = timeDeltas[i] / 1000;
    own.set(name.get(id), (own.get(name.get(id)) ?? 0) + ms);
    by.set(first(id), (by.get(first(id)) ?? 0) + ms);
  });
  return { own: sorted(own), by: sorted(by) };
}

/** Lets the page live through `frames` pictures of `dt` seconds, one right after the other. Times in ms by part of the work. */
export const live = (page, frames, dt = 1 / 60) => page.evaluate(async ([frames, dt]) => {
  const real = Performance.prototype.now.bind(performance);
  window.clock ??= real();
  performance.now = () => window.clock;
  const { port1, port2 } = new MessageChannel();
  const settled = () => new Promise((r) => {
    port1.onmessage = r;
    port2.postMessage(0);
  });
  const pictures = [];
  let time;
  const undo = [];
  const watch = (of, name, as) => {
    const original = of[name];
    const own = Object.hasOwn(of, name);
    of[name] = function (...a) {
      const from = real();
      try {
        return original.apply(this, a);
      } finally {
        time[as] = (time[as] ?? 0) + real() - from;
      }
    };
    undo.push(() => (own ? (of[name] = original) : delete of[name]));
  };
  watch(S, "advance", "flight");
  watch(R, "step", "scene");
  watch(R, "drawMarks", "marks");
  watch(R, "buildEnvironment", "mirror");
  watch(R.pipeline, "render", "draw");
  cancelAnimationFrame(R.raf);
  R.last = window.clock;
  for (let i = 0; i < frames; i++) {
    time = {};
    window.clock += 1000 * dt;
    // three.js draws what lies between scene and screen once in each of its own turns.
    R.gl._nodes.nodeFrame.update(dt);
    let from = real();
    // Nobody tells the renderer in between that a picture is through: it would wait for the chip and leave some out.
    R.queue.under = 0;
    window.drawing = true;
    R.loop(window.clock);
    window.drawing = false;
    cancelAnimationFrame(R.raf);
    time.picture = real() - from;
    // React works between the pictures, and the browser puts the page in order before the next.
    window.pageMs = 0;
    await settled();
    await settled();
    time.page = window.pageMs;
    from = real();
    void document.body.offsetHeight;
    time.layout = real() - from;
    pictures.push(time);
  }
  undo.forEach((f) => f());
  delete performance.now;
  return pictures;
}, [frames, dt]);

/** Lets the time of the flight run a hundred times faster. That needs some room around the ship: first it flies there, sideways: that leaves the height as it is. */
export const quick = (page) => page.evaluate(() => {
  const hands = { yaw: 0, pitch: 0, roll: 0, right: 1, up: 0, forward: 0, throttle: 0, halt: false, stop: false, boost: false, brake: false, drift: false, decoy: false, fire: false, missile: false };
  S.setInput("tool", hands);
  for (let i = 0; i < 4000 && !S.now.canWarp; i++) S.advance(0.05);
  S.setInput("tool", { ...hands, right: 0 });
  S.advance(0.05);
  S.setWarp(100);
  S.advance(0.05);
  if (S.warp !== 100) throw new Error("the time does not run any faster");
});

/** Counts what the flight in sight costs. Needs `R` and `S` (see `grab`), `instrument`, and a picture that is complete. */
export async function cost(page, { frames = 180 } = {}) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("HeapProfiler.enable");
  await cdp.send("Profiler.enable");
  await page.evaluate(async () => {
    cancelAnimationFrame(R.raf);
    R.adaptive.frame = () => false;
    R.adaptive.scale = 1;
    ledger.mute = true;
    R.fit();
  });
  // What is only made once, like the textures of the full size.
  await live(page, 30);
  // What is made ready for later, and a new map of the ground, come once in a while and are nothing a picture costs.
  const left = () => page.evaluate(() => [R.soon.waiting.length, R.backdrop.maps?.settled === false].join());
  for (let i = 0, before; i < 40; i++) {
    const now = await left();
    if (now === before && now.endsWith("false")) break;
    before = now;
    await live(page, 30);
  }
  await cdp.send("HeapProfiler.collectGarbage");
  // Objects, and the arrays outside of them: corners of models, the memory of the core.
  const { usedSize, backingStorageSize = 0 } = await cdp.send("Runtime.getHeapUsage");
  const scriptsB = usedSize + backingStorageSize;
  await page.evaluate(() => void ledger.take());
  const pictures = await live(page, frames);
  const { take, held, size } = await page.evaluate(() => {
    const c = R.gl.domElement;
    return { take: ledger.take(), held: ledger.held(), size: { width: c.width, height: c.height, level: R.opt.quality } };
  });
  await cdp.send("Profiler.setSamplingInterval", { interval: 100 });
  await cdp.send("Profiler.start");
  await live(page, frames);
  const { profile } = await cdp.send("Profiler.stop");
  await cdp.send("HeapProfiler.startSampling", { samplingInterval: 1024, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  await live(page, frames);
  const { profile: heap } = await cdp.send("HeapProfiler.stopSampling");
  await cdp.detach();
  await page.evaluate(() => {
    ledger.mute = false;
    R.raf = requestAnimationFrame(R.loop);
  });
  return { ...size, frames, pictures, take, held, scriptsB, busy: busy(profile), garbage: garbage(heap) };
}

const MB = (b) => (b / 1e6).toFixed(b < 1e6 ? 2 : 1);
const parts = (list, n, digits = 1) => list.slice(0, 18).map(([k, v]) => `${k} ${(v / n).toFixed(digits)}`).join(", ");

/** The few numbers that budgets are about. */
export function totals(c) {
  const n = c.frames;
  const all = c.pictures.map((t) => t.picture + t.page + t.layout).sort((a, b) => a - b);
  const { take } = c;
  return {
    passes: sum(take.passes, (p) => p.times) / n,
    draws: sum(take.passes, (p) => p.draws) / n,
    corners: sum(take.passes, (p) => p.vertices) / n,
    movedB: sum(take.passes, (p) => p.loadedB + p.storedB) / n,
    texturesB: sum(c.held, (h) => (h.kind === "texture" && !h.transient ? h.bytes : 0)),
    buffersB: sum(c.held, (h) => (h.kind === "buffer" ? h.bytes : 0)),
    /** Canvases and decoded pictures in the main memory. */
    picturesB: sum(c.held, (h) => (h.kind === "bitmap" || h.kind === "canvas" ? h.bytes : 0)),
    scriptsB: c.scriptsB,
    uploads: (take.bufferWrites + take.textureWrites + take.copies) / n,
    uploadsB: (take.bufferB + take.textureB) / n,
    pipelines: take.pipelines.length,
    // The middle one: a few wait seconds for the software graphics chip.
    ms: all[Math.floor(n / 2)],
    slowMs: all[Math.floor(0.98 * n)],
    garbageB: sum(c.garbage, ([, b]) => b) / n,
  };
}

/** Everything as text. */
export function report(c) {
  const n = c.frames;
  const { take } = c;
  const t = totals(c);
  const out = [`${c.width} × ${c.height}, ${c.level}, ${n} pictures`];
  const line = (name, size, samples, times, draws, corners, inB, outB) =>
    `${name.slice(0, 57).padEnd(58)} ${size.padStart(11)} ${String(samples).padStart(5)} ${(times / n).toFixed(1).padStart(6)} ${(draws / n).toFixed(0).padStart(6)} ${(corners / n / 1000).toFixed(0).padStart(8)} ${MB(inB / n).padStart(6)} ${MB(outB / n).padStart(7)}`;
  out.push(`${"pass".padEnd(58)} ${"size".padStart(11)} ×MSAA  times  draws  verts/k  MB in  MB out`);
  const passes = [...take.passes].sort((a, b) => b.loadedB + b.storedB - a.loadedB - a.storedB);
  for (const p of passes) out.push(line(p.name, `${p.width}×${p.height}`, p.samples, p.times, p.draws, p.vertices, p.loadedB, p.storedB));
  out.push(line("all", "", "", sum(passes, (p) => p.times), sum(passes, (p) => p.draws), sum(passes, (p) => p.vertices), sum(passes, (p) => p.loadedB), sum(passes, (p) => p.storedB)));
  out.push(`uploads: ${(take.bufferWrites / n).toFixed(0)} buffers ${(take.bufferB / n / 1e3).toFixed(0)} kB, ${(take.textureWrites / n).toFixed(2)} textures ${(take.textureB / n / 1e3).toFixed(0)} kB, ${(take.copies / n).toFixed(2)} canvases; ${(take.bindGroups / n).toFixed(1)} bind groups, ${(take.submits / n).toFixed(1)} submits`);
  out.push(`new pipelines: ${take.pipelines.length}${take.pipelines.length ? ` (${[...new Set(take.pipelines)].slice(0, 6).join(", ")})` : ""}`);
  const keys = [...new Set(c.pictures.flatMap(Object.keys))];
  out.push(`scripts: ${t.ms.toFixed(1)} ms a picture, slowest ones ${t.slowMs.toFixed(1)}: ${keys.map((k) => `${k} ${(sum(c.pictures, (p) => p[k] ?? 0) / n).toFixed(2)}`).join(", ")}`);
  const slow = c.pictures.map((p, i) => ({ i, ms: p.picture + p.page + p.layout, p })).sort((a, b) => b.ms - a.ms).slice(0, 3);
  for (const { i, ms, p } of slow) out.push(`  picture ${i}: ${ms.toFixed(0)} ms (${Object.entries(p).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(", ")})`);
  out.push(`busy: ${parts(c.busy.own, n, 2)}`);
  out.push(`begun by: ${parts(c.busy.by, n, 2)}`);
  out.push(`garbage: ${(t.garbageB / 1e3).toFixed(0)} kB a picture: ${c.garbage.slice(0, 20).map(([k, b]) => `${k} ${(b / n / 1e3).toFixed(1)}`).join(", ")}`);
  const many = (...kinds) => c.held.filter((h) => kinds.includes(h.kind)).length;
  out.push(`memory: ${MB(t.texturesB)} MB in ${many("texture")} textures, ${MB(t.buffersB)} MB in ${many("buffer")} buffers, ${MB(t.picturesB)} MB in ${many("bitmap", "canvas")} pictures of the page, ${MB(t.scriptsB)} MB scripts`);
  const groups = new Map();
  for (const h of c.held) {
    const key = h.kind === "buffer" ? `buffer ${h.name.replace(/\d+/g, "#") || "?"}` : `${h.kind === "texture" ? "" : `${h.kind} `}${h.name || "?"} ${h.what}`;
    const g = groups.get(key) ?? { n: 0, b: 0 };
    g.n++;
    g.b += h.bytes;
    groups.set(key, g);
  }
  for (const [k, g] of [...groups].sort((a, b) => b[1].b - a[1].b).slice(0, 40)) out.push(`  ${MB(g.b).padStart(7)} MB  ${String(g.n).padStart(4)} × ${k}`);
  return out.join("\n");
}
