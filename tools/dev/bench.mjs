// The test flight of the app (AP-44, page "Messflug") as a phone would do it: does it get to its end? The times mean
// nothing without a graphics chip. Needs a fresh `npx expo export -p web` in app/.
//
//   node tools/dev/bench.mjs [free,port,fight,bridge,hall] [--size 390x844] [--graphics low]
import fs from "node:fs";
import path from "node:path";

import { launch, phone, serve, shots } from "./browser.mjs";

const args = process.argv.slice(2);
const option = (name, or) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? or : args.splice(i, 2)[1];
};
const [width, height] = option("size", "390x844").split("x").map(Number);
const graphics = option("graphics", "low");
const scenes = args[0] ?? "free,port,fight,bridge,hall";
const { origin, close } = await serve();
const browser = await launch();
let failed = false;
try {
  const page = await phone(browser, { width, height, graphics, onError: (t) => {
    console.log("PAGE ERROR", t);
    failed = true;
  } });
  await page.goto(`${origin}/messen?szenen=${scenes}`);
  // Impatient: three taps before anything can have happened must still be one run.
  await page.getByTestId("bench-start").evaluate((b) => {
    for (let i = 0; i < 3; i++) b.click();
  });
  let last = "";
  const end = Date.now() + 900_000;
  for (;;) {
    const said = await page.evaluate(() => ["bench-problem", "bench-found", "bench-doing"].map((t) => document.querySelector(`[data-testid=${t}]`)?.innerText));
    if (said[0]) throw new Error(said[0]);
    if (said[1]) break;
    if (said[2] && said[2] !== last) console.log(last = said[2]);
    if (Date.now() > end) throw new Error("the test flight does not end");
    await page.waitForTimeout(500);
  }
  fs.mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: path.join(shots, "bench.png"), fullPage: true });
  for (const scene of scenes.split(",")) console.log((await page.getByTestId(`bench-${scene}`).innerText()).replace(/\n/g, " | "));
} catch (e) {
  console.log(`FAILED: ${e.message}`);
  failed = true;
} finally {
  await browser.close();
  close();
}
if (failed) process.exitCode = 1;
