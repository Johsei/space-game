// To the Moon in some minutes (AP-36a): one phone and a world of the core in this process whose
// clock can be put forward, so that every part of a passage of hours can be looked at. Needs fresh
// `npx expo export -p web` and tools/dev/wasm.sh. Run from app/:
//
//   (cd app && node --import tsx ../tools/dev/passage.mjs [--size 390x700] [--graphics low] [--pace 0|1|2] [--view bridge] [--only half,braking | home])
import { createRequire } from "node:module";
import path from "node:path";

import { draw, drawn, grab, launch, phone, serve, shots } from "./browser.mjs";

const app = path.resolve(import.meta.dirname, "../../app");
const from = createRequire(path.join(app, "test/x.ts"));
const { initCore } = from("../src/core/index.ts");
const { CORE } = from("./core-file.ts");
const { RoomHost } = from("../src/core/generated/index.ts");

const args = process.argv.slice(2);
const arg = (name, or) => (args.includes(name) ? args[args.indexOf(name) + 1] : or);
const [width, height] = arg("--size", "390x700").split("x").map(Number);
const pace = Number(arg("--pace", "0"));
const only = arg("--only")?.split(",");
await initCore(CORE);

/** So far the clock is put forward, s. */
let ahead = 0;
let host = RoomHost.universe(7, Date.now() / 1000, []);
const lines = new Map();
let count = 0;
setInterval(() => {
  host.tick();
  for (const l of host.letters()) lines.get(l.line)?.send(Buffer.from(l.bytes));
}, 50);

const { origin, close } = await serve();
const browser = await launch();
const errors = [];
const page = await phone(browser, { width, height, graphics: arg("--graphics", "low"), dpr: 2, onError: (t) => errors.push(t) });
page.setDefaultTimeout(40_000);
await page.routeWebSocket(/\/universe\//, (ws) => {
  const id = ++count;
  lines.set(id, ws);
  ws.onMessage((m) => void host.receive(id, new Uint8Array(m).buffer));
  ws.onClose(() => {
    lines.delete(id);
    host.hangUp(id);
  });
});
await page.route(/\/universe\/\w+$/, (route) => route.fulfill({
  status: 200, headers: { "Access-Control-Allow-Origin": "*" }, contentType: "application/json", body: JSON.stringify({ ships: host.members(), there: host.present() }),
}));

/** The server starts anew so much later; the phone finds its way back by itself. */
async function later(seconds) {
  const kept = host.members();
  ahead += seconds;
  for (const ws of lines.values()) await ws.close();
  lines.clear();
  host = RoomHost.universe(7, Date.now() / 1000 + ahead, kept);
  await page.waitForFunction(() => S.line === "on" || S.line === "lost");
  await page.waitForTimeout(1500);
}
const tap = (id) => page.getByTestId(id).first().click();
async function shot(name) {
  if (only && !only.includes(name)) return;
  await draw(page, true);
  await page.waitForTimeout(5000);
  await page.screenshot({ path: path.join(shots, `passage-${name}-${width}.png`) });
  await draw(page, false);
  console.log(name, (performance.now() / 1000).toFixed(0), "s", JSON.stringify(await page.evaluate(() => ({ leg: S.now.passage?.leg, kmPerS: S.view.speedMPerS / 1000, g: S.view.engineMPerS2, jumps: S.jumps, fuel: S.view.fuel }))));
}

try {
  await page.goto(origin);
  await page.getByTestId("player-name").fill("Ada");
  await page.getByTestId("newcomer-go").click();
  await tap(arg("--view") === "bridge" ? "board-bridge" : "board-chase");
  await page.getByTestId("flight-menu").waitFor();
  await grab(page);
  await drawn(page);
  await tap("universe-passage");
  await shot("offers");
  await tap(`passage-go-${pace}`);
  await page.getByTestId("passage-leg").waitFor();
  await page.waitForTimeout(25_000);
  await shot("leaving");
  if (only?.includes("home")) {
    // The start page while the ship is under way. Its clock is that of the browser: the passage has just begun.
    await page.goto(origin);
    await page.waitForTimeout(15_000);
    await page.screenshot({ path: path.join(shots, `passage-home-${width}.png`), fullPage: true });
    await browser.close();
    process.exit();
  }
  const left = (what) => page.evaluate((what) => S.now.passage[what], what);
  await later(await left("ignitionS") + 90);
  await shot("burn");
  await later(0.45 * await left("arriveS"));
  await shot("half");
  await draw(page, false);
  await tap("flight-menu");
  await tap("flight-map");
  await page.waitForTimeout(3000);
  if (!only || only.includes("map")) await page.screenshot({ path: path.join(shots, `passage-map-${width}.png`) });
  await tap("flight-map-close");
  await later(await left("arriveS") - 240);
  await shot("braking");
  await later(await left("arriveS") - 6);
  await page.waitForFunction(() => S.now.passage === undefined);
  await page.waitForTimeout(3000);
  await shot("there");
  const [v0, t0] = await page.evaluate(() => [S.view.speedMPerS, S.now.timeS]);
  await page.waitForTimeout(8000);
  console.log("afterwards", v0, await page.evaluate(() => [S.view.speedMPerS, S.now.timeS, S.now.approach.distanceM]), t0);
  console.log(errors.length ? errors.join("\n") : "no errors");
} catch (e) {
  console.log(e.stack, errors.join("\n"));
  await page.screenshot({ path: path.join(shots, "passage-failed.png") });
  process.exitCode = 1;
} finally {
  await browser.close();
  close();
  process.exit();
}
