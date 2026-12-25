// The web export of the app in a browser, for the scripts next to this file: a little web server
// for app/dist and Chromium with WebGPU in software.
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";

const here = path.resolve(import.meta.dirname, "../..");
/** Another export than the usual one: one with readable names, for profiles (`expo export --no-minify`). */
const root = path.join(here, "app", process.env.DIST ?? "dist");
export const shots = path.join(here, "target/shots");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm", ".png": "image/png", ".json": "application/json", ".jpg": "image/jpeg", ".webp": "image/webp" };

/** Serves app/dist like the hosting does; answers origin and `close`. */
export async function serve() {
  if (!fs.existsSync(root)) throw new Error("app/dist is missing: cd app && npx expo export -p web");
  fs.mkdirSync(shots, { recursive: true });
  const server = http.createServer((q, r) => {
    let p = path.join(root, decodeURIComponent(q.url.split("?")[0]));
    if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = fs.existsSync(`${p}.html`) ? `${p}.html` : path.join(root, "index.html");
    r.setHeader("content-type", TYPES[path.extname(p)] ?? "application/octet-stream");
    r.end(fs.readFileSync(p));
  }).listen(0);
  await new Promise((done) => server.once("listening", done));
  return { origin: `http://localhost:${server.address().port}`, close: () => server.close() };
}

const SWITCHES = [
  "--disable-gpu-watchdog", "--enable-unsafe-webgpu", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan",
  "--use-vulkan=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist",
  // Marks and instruments (2D canvases) are drawn sixty times a second. The imitated graphics chip does not keep
  // up and the page is not told: screenshots and leaving the page then wait for a minute. So the processor draws them.
  "--disable-accelerated-2d-canvas", "--disable-gpu-rasterization",
];
/** Which of them works depends on how Chromium was built. With the wrong one everything runs, but the
 *  picture stays empty: until PR 46 the CI looked at nothing and was content. */
const DRAW = ["--use-angle=swiftshader", "--use-angle=vulkan"];

/** Whether a picture made with WebGPU reaches the screen. */
async function draws(browser) {
  const page = await browser.newPage({ viewport: { width: 40, height: 40 } });
  try {
    // WebGPU is for safe places only; an empty page is none.
    await page.route("**/*", (r) => r.fulfill({ contentType: "text/html", body: "<body style='margin:0'><canvas width=40 height=40>" }));
    await page.goto("http://localhost/");
    const works = await page.evaluate(async () => {
      const device = await (await navigator.gpu?.requestAdapter())?.requestDevice();
      if (!device) return false;
      const canvas = document.querySelector("canvas").getContext("webgpu");
      canvas.configure({ device, format: navigator.gpu.getPreferredCanvasFormat() });
      const until = performance.now() + 500;
      let lost = false;
      device.lost.then(() => { lost = true; });
      while (!lost && performance.now() < until) {
        const e = device.createCommandEncoder();
        e.beginRenderPass({ colorAttachments: [{ view: canvas.getCurrentTexture().createView(), clearValue: [0, 1, 0, 1], loadOp: "clear", storeOp: "store" }] }).end();
        device.queue.submit([e.finish()]);
        await new Promise((r) => requestAnimationFrame(r));
      }
      return !lost;
    });
    if (!works) return false;
    const green = await page.evaluate(async (data) => {
      const p = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
      const c = new OffscreenCanvas(p.width, p.height).getContext("2d");
      c.drawImage(p, 0, 0);
      return c.getImageData(20, 20, 1, 1).data;
    }, (await page.screenshot()).toString("base64"));
    return green[1] > 200 && green[0] < 50;
  } catch {
    return false;
  } finally {
    await page.close();
  }
}

/** Playwright from the machine (here) or from this repository (CI). */
export async function launch() {
  let playwright;
  for (const from of ["/", import.meta.url]) {
    try {
      playwright ??= createRequire(from)("playwright");
    } catch {
      // Try the next place.
    }
  }
  if (!playwright) throw new Error("Playwright is missing: npm install --no-save playwright");
  for (const how of DRAW) {
    const browser = await playwright.chromium.launch({ args: [...SWITCHES, how] });
    if (await draws(browser)) return browser;
    await browser.close();
  }
  throw new Error("this Chromium draws nothing with WebGPU");
}

/** A phone of its own, with nothing saved yet. */
export async function phone(browser, { width = 390, height = 700, graphics = "high", full = process.env.FULL === "1", dpr = 1, webgl = process.env.WEBGL === "1", onError = (t) => console.log("PAGE ERROR", t) } = {}) {
  const context = await browser.newContext({
    viewport: { width, height }, deviceScaleFactor: dpr, hasTouch: true, isMobile: true, locale: "de-DE", timezoneId: "Europe/Berlin",
  });
  // Without a graphics chip the best picture takes half a second; by itself the app would go down to
  // a lower level, and build a new picture, in the middle of a test.
  if (graphics !== "auto") {
    await context.addInitScript(([g, f]) => {
      const key = "spacegame.settings.v1";
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? "{}"), graphics: g, fullResolution: f || undefined }));
      if (!f) return;
      // Without a graphics chip this is far too slow, and the app would soon do without it.
      const keep = Storage.prototype.setItem;
      Storage.prototype.setItem = function (k, v) {
        keep.call(this, k, k === key ? JSON.stringify({ ...JSON.parse(v), fullResolution: true }) : v);
      };
    }, [graphics, full]);
  }
  // Phones without WebGPU draw with WebGL 2: one that is not told about it has to do the same (`WEBGL=1` for every tool, just as `FULL=1`
  // stands for the full resolution).
  if (webgl) await context.addInitScript(() => Object.defineProperty(Navigator.prototype, "gpu", { get: () => undefined }));
  // Without its graphics chip a picture stands still, and everything else goes on.
  await context.addInitScript(() => {
    if (!globalThis.GPUDevice) return;
    const over = new WeakSet();
    const { destroy } = GPUDevice.prototype;
    GPUDevice.prototype.destroy = function () {
      over.add(this);
      destroy.call(this);
    };
    const ask = GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice = async function (...a) {
      const device = await ask.apply(this, a);
      void device.lost.then((i) => over.has(device) || console.error(`the graphics chip is gone: ${i.reason} ${i.message}`));
      return device;
    };
  });
  await context.addInitScript(() => {
    /** The renderers on the page, from the hooks of what is around each canvas. */
    window.pictures = () => [...document.querySelectorAll("canvas")].flatMap(({ parentElement: el }) => {
      const found = [];
      for (let f = el[Object.keys(el).find((k) => k.startsWith("__reactFiber"))]; f; f = f.return) {
        for (let m = f.memoizedState; m && typeof m === "object"; m = m.next) {
          const r = m.memoizedState?.current;
          if (r?.setRunning || (r?.setCamera && r.gl)) found.push(r);
        }
      }
      return found;
    });
    /** See `draw`. */
    window.paint = (on) => {
      // With two phones neither are the marks and gauges on top: without a graphics chip their pictures pile up by
      // the gigabyte. A test that taps them needs them there.
      if (window.crowded) for (const c of R.host.querySelectorAll("canvas")) c.style.visibility = on ? "" : "hidden";
      R.paint ??= R.gl.render;
      R.gl.render = function (scene, camera) {
        if (on || (scene !== R.scene && scene !== R.inner?.scene)) return R.paint.call(this, scene, camera);
      };
      // Without the scene its effects have nothing to do either.
      if (!R.pipeline) return;
      const all = Object.getPrototypeOf(R.pipeline);
      all.paint ??= all.render;
      all.render = on ? all.paint : () => {};
    };
  });
  const page = await context.newPage();
  // A picture taken away while its shaders are still being compiled; slow machines see it a lot.
  const report = (t) => !t.includes("Instance dropped in popErrorScope") && onError(t.slice(0, 500));
  page.on("pageerror", (e) => report(e.message));
  page.on("console", (m) => m.type() === "error" && report(m.text()));
  return page;
}

/** Waits until the picture is complete: shaders are compiled one after another, and what has none
 *  yet is left out. After `grab`. Some shadows are drawn only now and then, so what counts is the
 *  least that four pictures in a row have drawn. */
export const drawn = (page) => page.evaluate(async () => {
  const end = performance.now() + 90_000;
  const seen = [];
  const least = (from, to) => Math.min(...seen.slice(from, to));
  do {
    await new Promise((r) => requestAnimationFrame(r));
    seen.push(R.gl.info.render.drawCalls);
    if (performance.now() > end) throw new Error(`the picture is not complete after ${seen.length} frames, draw calls: ${seen.slice(-20).join()}`);
  } while (seen.length < 8 || least(-4) <= 20 || Math.abs(least(-4) - least(-8, -4)) >= 4);
});

/** Session and renderer live in hooks of the screen: walks up from the menu button to find them.
 *  They become `S` and `R` in the page; from "chart-scale" the renderer of the map becomes `M`.
 *  Answers false when the button is not there, as while a new picture is built. */
export const reach = (page, from = "flight-menu") => page.evaluate((from) => {
  const el = document.querySelector(`[data-testid=${from}]`);
  if (!el) return false;
  let f = el[Object.keys(el).find((k) => k.startsWith("__reactFiber"))];
  for (; f; f = f.return) {
    for (const g of [f, f.alternate]) {
      for (let m = g?.memoizedState; m && typeof m === "object"; m = m.next) {
        const v = m.memoizedState;
        if (v?.current?.setCamera && v.current.gl) window.R = v.current;
        if (v?.current?.setPlane) window.M = v.current;
        if (v?.advance && v.scene && v.now?.fight) window.S = v;
      }
    }
  }
  return true;
}, from);
/** The same where the button has to be there. */
export async function grab(page, from = "flight-menu") {
  if (!await reach(page, from)) throw new Error(`${from} is not on the screen`);
}

/** Whether the flight is drawn. Without a graphics chip a picture takes a second, and the flight
 *  waits for it; between the pictures the flight alone goes on, as fast as on a phone. Light that is
 *  worked out once for many pictures comes from other scenes and stays as it is. */
export const draw = (page, on) => page.evaluate((on) => {
  clearInterval(window.darkening);
  paint(on);
}, on);

/** Before going on board: the flight is not drawn from its first picture on, until `draw`. The first
 *  ones on the bridge take a small machine a minute, and everybody else has to wait meanwhile. */
export const dark = (page) => page.evaluate(() => {
  clearInterval(window.darkening);
  window.darkening = setInterval(() => {
    const r = pictures().find((r) => r.setCamera && r.gl && !r.disposed);
    if (!r) return;
    window.R = r;
    paint(false);
  }, 20);
});

/** Maps stand still until somebody comes to their page again. All pages share one graphics process
 *  here, and a map that nobody looks at would take it away from the others. */
export const still = (page) => page.evaluate(() => pictures().forEach((r) => r.setRunning?.(false)));
