// Pictures of the flight without a phone. Needs a fresh `npx expo export -p web` in app/.
//
//   node tools/dev/flight.mjs [--size 390x700] [--name x] [--setup 'json of HelmSetup'] step step …
//
// Steps:  undock | dock | fight        start (docked, before the port, under attack)
//         run:12                       12 s of flight at once, without drawing
//         hold:{"right":1,"yaw":0.5}   sticks and lever, until the next hold
//         look:{"yaw":1.2,"zoom":0.6}  camera
//         order:{"autopilot":true}     orders to the ship's computer (SortieOrders)
//         tap:flight-map               a button by its testID; opens the menu if it is in there
//         wait:800                     ms of real drawing
//         shot | shot:name             picture to target/shots/, listed at the end
//         say:S.now.heightM            prints an expression; S = SortieSession, R = renderer
//
// Example: node tools/dev/flight.mjs fight run:5 'hold:{"up":1}' 'look:{"yaw":1}' wait:700 shot
// The container has no GPU: a picture takes half a second, so never run two of these at once.
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";

const here = path.resolve(import.meta.dirname, "../..");
const root = path.join(here, "app/dist");
const out = path.join(here, "target/shots");
const { chromium } = createRequire("/")("playwright");
if (!fs.existsSync(root)) throw new Error("app/dist is missing: cd app && npx expo export -p web");
fs.mkdirSync(out, { recursive: true });

const args = process.argv.slice(2);
const option = (name, or) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? or : args.splice(i, 2)[1];
};
const [width, height] = option("size", "390x700").split("x").map(Number);
const name = option("name", "flight");
const setup = option("setup");

const TYPES = { ".html": "text/html", ".js": "text/javascript", ".wasm": "application/wasm", ".png": "image/png", ".json": "application/json", ".jpg": "image/jpeg" };
const server = http.createServer((q, r) => {
  let p = path.join(root, decodeURIComponent(q.url.split("?")[0]));
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) p = fs.existsSync(`${p}.html`) ? `${p}.html` : path.join(root, "index.html");
  r.setHeader("content-type", TYPES[path.extname(p)] ?? "application/octet-stream");
  r.end(fs.readFileSync(p));
}).listen(0);
await new Promise((done) => server.once("listening", done));
const origin = `http://localhost:${server.address().port}`;

const browser = await chromium.launch({ args: [
  "--disable-gpu-watchdog", "--enable-unsafe-webgpu", "--use-webgpu-adapter=swiftshader", "--enable-features=Vulkan", "--use-angle=vulkan",
  "--use-vulkan=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist",
] });
const context = await browser.newContext({ viewport: { width, height }, hasTouch: true, isMobile: true, locale: "de-DE", timezoneId: "Europe/Berlin" });
const page = await context.newPage();
page.on("pageerror", (e) => console.log("PAGEERROR", e.message));
page.on("console", (m) => m.type() === "error" && console.log("CONSOLE", m.text().slice(0, 500)));

const STARTS = { undock: "flight-start", dock: "flight-start-dock", fight: "flight-start-fight" };
const pictures = [];
try {
  await page.goto(`${origin}/flug`);
  if (setup) {
    await page.evaluate((j) => localStorage.setItem("spacegame.settings.v1", JSON.stringify({ helm: JSON.parse(j) })), setup);
    await page.reload();
  }
  await page.getByTestId("flight-start").waitFor({ timeout: 60_000 });
  await page.waitForTimeout(1000);
  for (const step of args) {
    const [what, ...rest] = step.split(":");
    const arg = rest.join(":");
    if (STARTS[what]) {
      await page.getByTestId(STARTS[what]).click();
      await page.waitForTimeout(700);
      // Session and renderer live in hooks of the screen: walk up from a button to find them.
      await page.evaluate(() => {
        const el = document.querySelector("[data-testid=flight-menu]");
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
      });
    } else if (what === "run") {
      await page.evaluate((n) => { const end = S.now.timeS + n; while (S.running && S.now.timeS < end) S.advance(0.05); }, Number(arg));
    } else if (what === "hold") {
      await page.evaluate((o) => S.setInput("tool", { yaw: 0, pitch: 0, roll: 0, right: 0, up: 0, forward: 0, throttle: 0, halt: false,
        boost: false, brake: false, drift: false, decoy: false, fire: false, ...o }), JSON.parse(arg));
    } else if (what === "look") await page.evaluate((o) => void Object.assign(R.look, { yaw: 0, pitch: 0, zoom: 1 }, o), JSON.parse(arg));
    else if (what === "order") await page.evaluate((o) => S.order(o), JSON.parse(arg));
    else if (what === "tap") {
      if (!await page.getByTestId(arg).count()) await page.getByTestId("flight-menu").click();
      await page.getByTestId(arg).click();
    } else if (what === "wait") await page.waitForTimeout(Number(arg));
    else if (what === "say") console.log(arg, "=", await page.evaluate((x) => JSON.stringify((0, eval)(x)), arg));
    else if (what === "shot") {
      const file = path.join(out, `${name}-${arg || pictures.length}.png`);
      await page.screenshot({ path: file });
      pictures.push(file);
    } else throw new Error(`unknown step: ${step}`);
  }
} finally {
  await browser.close();
  server.close();
  console.log(pictures.join("\n"));
}
