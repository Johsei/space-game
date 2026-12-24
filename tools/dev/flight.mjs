// Pictures of the flight without a phone. Needs a fresh `npx expo export -p web` in app/.
//
//   node tools/dev/flight.mjs [--size 390x700] [--name x] [--setup 'json of HelmSetup'] step step …
//
// Steps:  undock | dock | fight        start (docked, before the port, under attack)
//         run:12                       12 s of flight at once, without drawing
//         frames:20                    a second of flight with everything that moves, but no picture of it
//         lose                         guns off until the ship is shot down (after `fight`)
//         hold:{"right":1,"yaw":0.5}   sticks and lever, until the next hold
//         look:{"yaw":1.2,"zoom":0.6}  camera
//         order:{"autopilot":true}     orders to the ship's computer (SortieOrders)
//         tap:flight-map               a button by its testID; opens the menu if it is in there
//         wait:800                     ms of real drawing
//         drawn                        waits until nothing is missing in the picture any more
//         shot | shot:name             picture to target/shots/, listed at the end
//         say:S.now.heightM            prints an expression; S = SortieSession, R = renderer
//
// Example: node tools/dev/flight.mjs fight run:5 'hold:{"up":1}' 'look:{"yaw":1}' wait:700 shot
// The container has no GPU: a picture takes half a second, so never run two of these at once.
import path from "node:path";

import { drawn, grab, launch, phone, serve, shots } from "./browser.mjs";

const args = process.argv.slice(2);
const option = (name, or) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? or : args.splice(i, 2)[1];
};
const [width, height] = option("size", "390x700").split("x").map(Number);
const name = option("name", "flight");
const setup = option("setup");

const { origin, close } = await serve();
const browser = await launch();
let failed = false;
const page = await phone(browser, { width, height, onError: (t) => {
  failed = true;
  console.log("PAGE ERROR", t);
} });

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
      await grab(page);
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
    } else if (what === "frames") {
      await page.evaluate((n) => { for (let i = 0; i < n; i++) { R.time += 0.05; R.frame(0.05); } }, Number(arg));
    } else if (what === "lose") {
      const end = await page.evaluate(() => {
        S.guns = false;
        while (S.running && S.view.hull > 0.5) S.advance(0.05);
        for (let i = 0; i < 4000 && S.running; i++) { R.time += 0.05; R.frame(0.05); }
        return S.now.phase;
      });
      if (end !== 5) throw new Error(`the ship is not lost: ${end}`);
    } else if (what === "drawn") await drawn(page);
    else if (what === "wait") await page.waitForTimeout(Number(arg));
    else if (what === "say") console.log(arg, "=", await page.evaluate((x) => JSON.stringify((0, eval)(x)), arg));
    else if (what === "shot") {
      const file = path.join(shots, `${name}-${arg || pictures.length}.png`);
      await page.screenshot({ path: file });
      pictures.push(file);
    } else throw new Error(`unknown step: ${step}`);
  }
} finally {
  await browser.close();
  close();
  console.log(pictures.join("\n"));
  if (failed) process.exitCode = 1;
}
