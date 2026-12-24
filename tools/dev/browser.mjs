// The web export of the app in a browser, for the scripts next to this file: a little web server
// for app/dist and Chromium with WebGPU in software.
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";

const here = path.resolve(import.meta.dirname, "../..");
const root = path.join(here, "app/dist");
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

/** Playwright from the machine (here) or from this repository (CI). */
export function launch() {
  let playwright;
  for (const from of ["/", import.meta.url]) {
    try {
      playwright ??= createRequire(from)("playwright");
    } catch {
      // Try the next place.
    }
  }
  if (!playwright) throw new Error("Playwright is missing: npm install --no-save playwright");
  return playwright.chromium.launch({ args: [
    "--disable-gpu-watchdog", "--enable-unsafe-webgpu", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan", "--use-angle=vulkan",
    "--use-vulkan=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist",
  ] });
}

/** A phone of its own, with nothing saved yet. */
export async function phone(browser, { width = 390, height = 700, graphics = "high", onError = (t) => console.log("PAGE ERROR", t) } = {}) {
  const context = await browser.newContext({
    viewport: { width, height }, hasTouch: true, isMobile: true, locale: "de-DE", timezoneId: "Europe/Berlin",
  });
  // Without a graphics chip the best picture takes half a second; by itself the app would go down to
  // a lower level, and build a new picture, in the middle of a test.
  if (graphics !== "auto") {
    await context.addInitScript((g) => {
      const key = "spacegame.settings.v1";
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key) ?? "{}"), graphics: g }));
    }, graphics);
  }
  const page = await context.newPage();
  // A picture taken away while its shaders are still being compiled; slow machines see it a lot.
  const report = (t) => !t.includes("Instance dropped in popErrorScope") && onError(t.slice(0, 500));
  page.on("pageerror", (e) => report(e.message));
  page.on("console", (m) => m.type() === "error" && report(m.text()));
  return page;
}

/** Waits until the picture is complete: shaders are compiled one after another, and what has none
 *  yet is left out. After `grab`. Compared with the last picture but one, because in a hurry some
 *  shadows are drawn only in every other. */
export const drawn = (page) => page.evaluate(async () => {
  const end = performance.now() + 90_000;
  const seen = [];
  for (let same = 0; same < 6;) {
    await new Promise((r) => requestAnimationFrame(r));
    const now = R.gl.info.render.drawCalls;
    same = now > 20 && Math.abs(now - seen.at(-2)) < 4 ? same + 1 : 0;
    seen.push(now);
    if (performance.now() > end) throw new Error(`the picture is not complete after ${seen.length} frames, draw calls: ${seen.slice(-20).join()}`);
  }
});

/** Session and renderer live in hooks of the screen: walks up from the menu button to find them.
 *  They become `S` and `R` in the page. */
export const grab = (page, from = "flight-menu") => page.evaluate((from) => {
  const el = document.querySelector(`[data-testid=${from}]`);
  let f = el[Object.keys(el).find((k) => k.startsWith("__reactFiber"))];
  for (; f; f = f.return) {
    for (const g of [f, f.alternate]) {
      for (let m = g?.memoizedState; m && typeof m === "object"; m = m.next) {
        const v = m.memoizedState;
        if (v?.current?.zoomMap) window.R = v.current;
        if (v?.advance && v.scene && v.running) window.S = v;
      }
    }
  }
}, from);
